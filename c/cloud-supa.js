// (6 ديسمبر) نسخة Supabase من cloud-fast.js — نفس الشكل ونفس البيانات (getData / ORD / meta)، القراية من Supabase بالكود:
// factory_session = الدخول، factory_orders = الطلبات (كلها أول مرة وبعد كده اللي اتغيّر بس)، وRealtime إشارة «فيه تغيير» من غير بيانات.
// الحفظ لسه بيروح لنفس دوال السيرفر. أي غلطة في Supabase = يرجع للسيرفر زي cloud-fast بالظبط.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

const EXEC = window.CLOUD_EXEC;
const P = new URLSearchParams(location.search);
const K = (P.get('k') || '').trim();
let NAME = P.get('n') || '', ROLE = P.get('r') || '';
let LEAD = P.get('l') || '';
function tellTop(m) { try { window.top.postMessage(m, '*'); } catch (e) {} }
const MKEY = 'cm2_' + K, OKEY = 'sb_ord_' + K;
const KEEP_DAYS = 35;
function perfRecord(fn,ms,ok,cache){try{const key='ma_perf_'+K;let rows=JSON.parse(localStorage.getItem(key)||'[]');rows.push({fn,ms,ok,cache:!!cache,at:Date.now()});localStorage.setItem(key,JSON.stringify(rows.slice(-80)));}catch(e){}}

async function server(fn, args) {
  const begun=performance.now();try {
  const r = await fetch(EXEC, { method: 'POST', body: JSON.stringify({ fn, args: args || [] }), redirect: 'follow' });
  const j = await r.json();
  if (!j.ok) throw new Error(j.err || 'خطأ');
  perfRecord(fn,performance.now()-begun,true);return j.res;
  }catch(e){perfRecord(fn,performance.now()-begun,false);throw e;}
}

/* ---------- إعادة الرسم (نفس cloud-fast) ---------- */
let DIRTY = false, kickT = null;
function kick() {
  clearTimeout(kickT);
  kickT = setTimeout(function run() {
    if (typeof window.load !== 'function') return;
    if (document.hidden) { DIRTY = true; return; }
    let busy = false;
    try { busy = (typeof loading !== 'undefined' && loading) || (typeof QPEND !== 'undefined' && QPEND > 0); } catch (e) {}
    if (busy) { kickT = setTimeout(run, 1200); return; }
    DIRTY = false;
    window.load(true);
  }, 250);
}

/* ---------- تواريخ وحالة الطلب (نفس حسبة السيرفر) ---------- */
function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date()); }
function days(a, b) { const x = a.split('-').map(Number), y = b.split('-').map(Number); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 864e5); }
function shift(s, n) { const p = s.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); }
function status(o, t) {
  o.late = 0; o.load = o.whLoaded ? 'تم التحميل' : '';
  if (o.cancelled) { o.status = 'ملغي'; return; }
  if (o.done) o.status = o.whLoaded ? 'اتحمّل من المستودع' : 'في المستودع – مستني تحميل';
  else if (!o.due) o.status = 'مستني موعد الورشة';
  else if (o.due < t) { o.status = 'متأخر'; o.late = days(o.due, t); }
  else o.status = days(t, o.due) <= 2 ? 'قرّب ميعاده' : 'في الميعاد';
}

/* ---------- بيانات المستخدم ---------- */
function readMeta() { try { return JSON.parse(localStorage.getItem(MKEY) || 'null'); } catch (e) { return null; } }
function keepMeta(full, fromCode) {
  if (!full || !full.user) return null;
  const old=readMeta();
  const m = Object.assign({}, full); delete m.orders; m._at = Date.now();
  m._serverAt=fromCode?((old&&old._serverAt)||0):Date.now();
  if(fromCode&&old){['online','now','welcome'].forEach(key=>{if(old[key]!==undefined)m[key]=old[key];});}
  try { localStorage.setItem(MKEY, JSON.stringify(m)); } catch (e) {}
  return m;
}
function metaGap(m) { return m && m.user && m.user.role === 'admin' ? 300000 : 1200000; }
let metaBusy = null, metaTimer = null;
function refreshMeta() {
  if (!metaBusy) metaBusy = server('appGetData', [K]).then(keepMeta).finally(() => { metaBusy = null; });
  return metaBusy;
}

/* ---------- Supabase ---------- */
let ORD = null, firstSnap = null, FALLBACK = false, SBC = null, CODEMETA = null, LAST = null;
const MAP = new Map();
const ordersReady = new Promise((r) => { firstSnap = r; });

async function getData() {
  await ordersReady;
  if (FALLBACK) return server('appGetData', [K]).then((x) => { keepMeta(x); return x; });
  let m = readMeta();
  if (CODEMETA) m = Object.assign({}, m||{}, CODEMETA, {online:m&&m.online,now:m&&m.now,welcome:m&&m.welcome});
  if (!m) m = await refreshMeta();
  else if(!document.hidden && Date.now()-((readMeta()||{})._serverAt||0)>metaGap(m) && !metaTimer && !metaBusy){metaTimer=setTimeout(()=>{metaTimer=null;refreshMeta().then(()=>kick()).catch(()=>{});},4000);}
  const t = today(), cutoff = shift(t, -(m.settings?.keepDays || KEEP_DAYS));
  const orders = [];
  ORD.forEach((o0) => {
    if (o0.cancelled) return;
    if (ROLE === 'rep' && !(m.user && m.user.lead) && o0.rep !== NAME) return;
    const ref = o0.loadDate || o0.actual || o0.due;
    if (o0.whLoaded && ref && ref < cutoff) return;
    const o = Object.assign({}, o0);
    status(o, t); orders.push(o);
  });
  orders.sort((a, b) => b.row - a.row);
  const out = Object.assign({}, m, { orders, today: t });
  delete out._at;
  return out;
}

let lastPoke = 0;
function poke() { if (Date.now() - lastPoke < 20000) return; lastPoke = Date.now(); server('cloudPoke', []).catch(() => {}); }

/* (11 ديسمبر) دوال السيرفر دي فاضية (بترجع قيمة ثابتة) — نرد عليها هنا من غير ما نروح للسيرفر */
const NOOP = { appAnnPopup: null, appAnnSeen: true, appWelcomeSeen: true, appFlush: true, appNotificationDeliveryNotice: null, appPresence: { on: [], off: [] } };
const api = {
  call(fn, args) {
    if (Object.prototype.hasOwnProperty.call(NOOP, fn)) return Promise.resolve(JSON.parse(JSON.stringify(NOOP[fn])));
    if (fn === 'appGetData') return (args && args[0] && args[0] !== K) ? server(fn, args) : getData(); // «جرّب كـ» من السيرفر
    const undo = fn === 'appQuick' ? optimistic(args && args[3]) : null;
    return server(fn, args).then((res) => {
      if (res && res.user && Array.isArray(res.orders)) keepMeta(res);
      if (!FALLBACK) setTimeout(pull, 400); // السيرفر كتب في Supabase: نسحب التغيير على طول
      return res;
    }, (e) => { if (undo) undo(); throw e; });
  }
};

/* الحفظ الفوري للمدير: الطلب المتعدّل يتكتب في Supabase في نفس اللحظة، والسيرفر يأكد بعدها */
function optimistic(rows) {
  try {
    if (!SBC || ROLE !== 'admin' || FALLBACK || !Array.isArray(rows) || typeof D === 'undefined' || !D || !D.orders) return null;
    const before = [];
    rows.forEach((r) => {
      const o = D.orders.find((x) => x.row === Number(r)); if (!o || !o.wid) return;
      const orig = MAP.get(o.wid); if (orig) before.push(orig);
      put(o);
    });
    return () => before.forEach((o) => put(o));
  } catch (e) { return null; }
}
function put(o) {
  const c = Object.assign({}, o, { photos: (o.photos || []).filter((p) => !/^(data:|blob:)/.test(String(p))) });
  MAP.set(o.wid, c); ORD = Array.from(MAP.values());
  SBC.rpc('factory_quick_put', { p_code: K, p_order: c }).then(({ error }) => { if (error) console.log('optimistic', error.message); });
}

function saveCache() { try { localStorage.setItem(OKEY, JSON.stringify({ at: LAST, orders: Array.from(MAP.values()) })); } catch (e) {} }
let pulling = null, again = false;
async function pull() {
  if (!SBC || FALLBACK) return;
  if (pulling) { again = true; return pulling; }
  pulling = (async () => {
    const t0 = performance.now();
    const { data, error } = await SBC.rpc('factory_orders', { p_code: K, p_since: LAST });
    if (error) throw error;
    const list = (data && data.orders) || [];
    list.forEach((o) => { if (o && o.wid) MAP.set(o.wid, o); });
    LAST = data.at;
    perfRecord(LAST && list.length < MAP.size ? 'Supabase: التغييرات' : 'Supabase: كل الطلبات', performance.now() - t0, true);
    if (list.length || ORD === null) { ORD = Array.from(MAP.values()); saveCache(); return true; }
    return false;
  })();
  try { const changed = await pulling; if (changed && firstDone) kick(); }
  catch (e) { console.log('supa pull', e); if (!firstDone) fallback(e, e && /denied/.test(e.message || '')); }
  finally { pulling = null; if (again) { again = false; setTimeout(pull, 50); } }
}
let firstDone = false;
function fallback(reason, revoke) {
  console.log('supa fallback', reason && (reason.message || reason.code) || String(reason));
  FALLBACK = true; ORD = []; firstDone = true; firstSnap();
  if (revoke) { try { localStorage.removeItem(MKEY); localStorage.removeItem(OKEY); } catch (e) {} if (typeof window.__maDiscardBootCache === 'function') window.__maDiscardBootCache(); }
  if (typeof window.load === 'function') window.load(true);
}
function applySession(s) {
  const name = s.name || '', role = s.role || '', lead = s.lead ? (s.dept || '') : '';
  const identity = name + '|' + role + '|' + lead, before = NAME + '|' + ROLE + '|' + LEAD;
  if (firstDone && NAME && identity !== before) {
    try { localStorage.removeItem(MKEY); localStorage.removeItem(OKEY); } catch (e) {}
    if (typeof window.__maDiscardBootCache === 'function') window.__maDiscardBootCache();
    location.reload(); return false;
  }
  NAME = name; ROLE = role; LEAD = lead;
  let metaChanged = false;
  if (s.meta && s.meta.user) { const b = CODEMETA ? JSON.stringify(CODEMETA) : ''; CODEMETA = s.meta; keepMeta(CODEMETA, true); metaChanged = b !== JSON.stringify(s.meta); }
  return metaChanged;
}
async function session() {
  const { data, error } = await SBC.rpc('factory_session', { p_code: K });
  if (error) throw error;
  return data;
}

if (K && window.SB_CONFIG && window.SB_CONFIG.url && window.SB_CONFIG.key) {
  SBC = createClient(window.SB_CONFIG.url, window.SB_CONFIG.key, { auth: { persistSession: false, autoRefreshToken: false } });
  window.__cloudResolve(api);
  (async () => {
    try {
      // تشغيل سريع: آخر نسخة محفوظة على الجهاز تظهر فورًا، والتغييرات تتسحب بعدها
      const hint = readMeta();
      let cache = null; try { cache = JSON.parse(localStorage.getItem(OKEY) || 'null'); } catch (e) {}
      if (hint && hint.user && cache && Array.isArray(cache.orders) && cache.at) {
        NAME = hint.user.name || ''; ROLE = hint.user.role || ''; LEAD = hint.user.lead ? (hint.user.dept || '') : '';
        cache.orders.forEach((o) => { if (o && o.wid) MAP.set(o.wid, o); });
        ORD = Array.from(MAP.values()); LAST = cache.at;
        firstDone = true; firstSnap(); perfRecord('وصول أول بيانات الطلبات', performance.now(), true, true);
        session().then((s) => { if (applySession(s) !== false) { tellTop({ ma: 'cloudok', k: K }); pull(); } }).catch((e) => fallback(e, /denied/.test(e.message || '')));
      } else {
        const s = await session();
        applySession(s);
        tellTop({ ma: 'cloudok', k: K });
        await pull();
        if (!FALLBACK) { firstDone = true; perfRecord('وصول أول بيانات الطلبات', performance.now(), true, false); firstSnap(); }
      }
      setTimeout(poke, 2000);
      // Realtime: إشارة بس، والتغيير بيتسحب بالكود
      let rt = null;
      SBC.channel('factory-v1').on('broadcast', { event: 'changed' }, (msg) => {
        const t = msg && msg.payload && msg.payload.t;
        clearTimeout(rt);
        rt = setTimeout(() => {
          if (t === 'users') session().then((s) => { if (applySession(s)) kick(); }).catch((e) => { if (/denied/.test(e.message || '')) fallback(e, true); });
          else pull();
        }, 300);
      }).subscribe();
      // أمان: سحب خفيف كل دقيقة والتطبيق قدامك (لو إشارة فاتت)
      setInterval(() => { if (!document.hidden) pull(); }, 60000);
    } catch (e) { fallback(e, e && /denied/.test(e.message || '')); }
  })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { poke(); pull(); if (DIRTY) kick(); } });
} else {
  window.__cloudResolve({ call: (fn, args) => server(fn, args) });
}
