// النسخة السحابية بنفس التصميم القديم:
// القراية من Firestore (فورية ولحظية)، والحفظ بيروح لنفس دوال السيرفر (الشيت + السحابة مع بعض)
// android1 (3 ديسمبر): مفيش سؤال للسيرفر كل دقيقتين، الطلب المتغير بس هو اللي بيتقرا، ومفيش رسم والتطبيق في الخلفية
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, getDoc, getDocFromCache, setDoc, collection, query, where, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const EXEC = window.CLOUD_EXEC;
const P = new URLSearchParams(location.search);
const K = (P.get('k') || '').trim();
let NAME = P.get('n') || '', ROLE = P.get('r') || '';
let LEAD = P.get('l') || ''; // مدير قسم: بيشوف طلبات قسمه كله
const DIRECT = !P.get('r'); // اتفتح مباشرة من صفحة GitHub (من غير السيرفر): الاسم والدور من codes/{k}
function tellTop(m) { try { window.top.postMessage(m, '*'); } catch (e) {} }
const MKEY = 'cm2_' + K;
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

/* ---------- إعادة الرسم: مرة واحدة لكل دفعة تغييرات، ومش والتطبيق في الخلفية ---------- */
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

/* ---------- بيانات المستخدم (من السحابة codes/{k}، والسيرفر احتياطي نادر) ---------- */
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
// المدير بيشوف قايمة الأونلاين: تتحدث من السيرفر كل 5 دقايق. الباقي: كل 20 دقيقة (والصلاحيات بتوصل لحظيًا من السحابة)
function metaGap(m) { return m && m.user && m.user.role === 'admin' ? 300000 : 1200000; }
let metaBusy = null, metaTimer = null;
function refreshMeta() {
  if (!metaBusy) metaBusy = server('appGetData', [K]).then(keepMeta).finally(() => { metaBusy = null; });
  return metaBusy;
}

/* ---------- Firestore ---------- */
let ORD = null, firstSnap = null, FALLBACK = false, DB = null, DEPT = {}, CODEMETA = null;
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

const api = {
  call(fn, args) {
    if (fn === 'appGetData') return (args && args[0] && args[0] !== K) ? server(fn, args) : getData(); // «جرّب كـ» من السيرفر
    const undo = fn === 'appQuick' ? optimistic(args && args[3]) : null;
    return server(fn, args).then((res) => {
      if (res && res.user && Array.isArray(res.orders)) keepMeta(res); // دوال بترجّع البيانات كلها
      return res;
    }, (e) => { if (undo) undo(); throw e; });
  }
};

/* الحفظ الفوري: الطلب المتعدّل يتكتب في السحابة في نفس اللحظة (الكل يشوفه)، والسيرفر يأكد بعدها */
function optimistic(rows) {
  try {
    if (!DB || ROLE !== 'admin' || FALLBACK || !Array.isArray(rows) || typeof D === 'undefined' || !D || !D.orders) return null;
    const before = [];
    rows.forEach((r) => {
      const o = D.orders.find((x) => x.row === Number(r)); if (!o || !o.wid) return;
      const orig = MAP.get(o.wid) || (ORD || []).find((x) => x.wid === o.wid); if (orig) before.push(orig);
      put(o, true);
    });
    return () => before.forEach((o) => put(o, false));
  } catch (e) { return null; }
}
function put(o, opt) {
  // الصور اللي لسه بترفع (data:) ما تتكتبش في السحابة — بتفضل معاينة على الجهاز بس
  const c = Object.assign({}, o, { photos: (o.photos || []).filter((p) => !/^(data:|blob:)/.test(String(p))) });
  setDoc(doc(DB, 'orders', o.wid), { j: JSON.stringify(c), n: o.row, rep: o.rep || '', dept: DEPT[o.wid] || ((readMeta()||{}).depts||{})[o.rep] || '', cancelled: !!o.cancelled, syncedAt: new Date(), opt: !!opt })
    .catch((e) => console.log('optimistic', e));
}

if (K && window.FB_CONFIG) {
  const app = initializeApp(window.FB_CONFIG);
  const auth = getAuth(app);
  let db;
  try { db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch (e) { db = initializeFirestore(app, {}); }
  DB = db;
  window.__cloudResolve(api);
  let started = false, orderUnsubscribe=null, streamIdentity='';
  function fallback(reason, revoke){
    console.log('cloud fallback',reason&&reason.code||String(reason));
    FALLBACK=true;ORD=[];firstSnap();
    if(revoke){try{localStorage.removeItem(MKEY);}catch(e){}if(typeof window.__maDiscardBootCache==='function')window.__maDiscardBootCache();}
    if(typeof window.load==='function')window.load(true);
  }
  function parseDoc(d){ const x=d.data(); DEPT[d.id]=x.dept||''; try{return JSON.parse(x.j);}catch(e){return null;} }
  function subscribeOrders(){
    const identity=NAME+'|'+ROLE+'|'+LEAD;
    if(orderUnsubscribe)return;
    streamIdentity=identity;
    const qy=(ROLE==='rep'&&LEAD)?query(collection(db,'orders'),where('dept','==',LEAD)):ROLE==='rep'?query(collection(db,'orders'),where('rep','==',NAME)):collection(db,'orders');
    let first=true;
    // من غير تغييرات «الحالة بس» (metadata): التطبيق بيتحدث لما بيانات طلب تتغير فعلًا
    orderUnsubscribe=onSnapshot(qy,snap=>{
      // An empty SDK cache is not a confirmed empty factory.
      const bootOrders=first&&snap.metadata.fromCache&&typeof D!=='undefined'&&D&&Array.isArray(D.orders)?D.orders:null;
      if(first&&snap.metadata.fromCache&&snap.docs.length===0&&!bootOrders)return;
      // نقرا الطلبات اللي اتغيّرت بس
      let changed=false;
      snap.docChanges().forEach(ch=>{
        if(ch.type==='removed'){MAP.delete(ch.doc.id);changed=true;return;}
        const o=parseDoc(ch.doc); if(o){MAP.set(ch.doc.id,o);changed=true;}
      });
      if(first){
        first=false;
        ORD=bootOrders||Array.from(MAP.values());
        perfRecord('وصول أول بيانات الطلبات',performance.now(),true,snap.metadata.fromCache);firstSnap();setTimeout(poke,2000);
        return;
      }
      if(!changed)return;
      ORD=Array.from(MAP.values());
      kick();
    },e=>fallback(e,e&&e.code==='permission-denied'));
  }
  function receiveCode(snap){
    if(!snap.exists()||snap.data().active===false){fallback(new Error('الدخول موقوف'),true);return;}
    const c=snap.data(),name=c.name||'',role=c.role||'',lead=c.lead?(c.dept||''):'';
    const identity=name+'|'+role+'|'+lead;
    if(streamIdentity&&identity!==streamIdentity){
      if(orderUnsubscribe)orderUnsubscribe();
      try{localStorage.removeItem(MKEY);}catch(e){}
      if(typeof window.__maDiscardBootCache==='function')window.__maDiscardBootCache();
      location.reload();return;
    }
    NAME=name;ROLE=role;LEAD=lead;
    let metaChanged=false;
    try{if(c.m){const before=CODEMETA?JSON.stringify(CODEMETA):'';CODEMETA=JSON.parse(c.m);keepMeta(CODEMETA,true);metaChanged=before!==c.m;}}catch(e){}
    tellTop({ma:'cloudok',k:K});
    subscribeOrders();
    if(ORD&&metaChanged)kick();
  }
  onAuthStateChanged(auth,async user=>{
    if(!user){signInAnonymously(auth).catch(e=>fallback(e,false));return;}
    if(started)return;started=true;
    try{
      const bref=doc(db,'bindings',user.uid);
      let b=null;try{b=await getDocFromCache(bref);}catch(e){}
      const warm=!!(b&&b.exists()&&b.data().code===K);
      if(!b){b=await getDoc(bref);}
      if(b&&b.exists()&&b.data().code!==K){started=false;await auth.signOut();return;}
      if(!b||!b.exists())await setDoc(bref,{code:K,at:serverTimestamp()});
      // Reused devices: orders and code validation run in parallel.
      const hint=readMeta();
      if(warm&&hint&&hint.user){NAME=hint.user.name||'';ROLE=hint.user.role||'';LEAD=hint.user.lead?(hint.user.dept||''):'';CODEMETA=hint;subscribeOrders();}
      onSnapshot(doc(db,'codes',K),receiveCode,e=>fallback(e,e&&e.code==='permission-denied'));
    }catch(e){fallback(e,false);}
  });
  // رجوع للتطبيق: لو حاجة اتغيّرت وهو في الخلفية، نرسم مرة واحدة
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { poke(); if (DIRTY) kick(); } });
} else {
  // من غير إعدادات: نرجع للسيرفر في كل حاجة
  window.__cloudResolve({ call: (fn, args) => server(fn, args) });
}
