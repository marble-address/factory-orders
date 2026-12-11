// visits-push — إرسال إشعارات «قسم المشاريع» (Web Push عادي، من غير جوجل/FCM)
// GET ?pub=1 → المفتاح العام · POST → يبعت الإشعارات اللي لسه ما اتبعتتش (بينادى من trigger على notifs ومن التطبيق)
// المفتاح الخاص بيتعمل هنا أول مرة ويتحفظ في app_secrets (k='vapid') — مش مكتوب في أي مكان تاني
// منشورة من لوحة Supabase (Edge Functions ← visits-push) و«Verify JWT» مقفول
import webpush from "npm:web-push@3.6.7";
import postgres from "npm:postgres@3.4.4";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 2 });
const APP = "https://marble-address.github.io/factory-orders/visits/";
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Content-Type": "application/json" };
const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });

let K: { publicKey: string; privateKey: string } | null = null;
async function keys() {
  if (K) return K;
  let r = await sql`select v from app_secrets where k = 'vapid'`;
  if (!r.length) {
    await sql`insert into app_secrets (k, v) values ('vapid', ${JSON.stringify(webpush.generateVAPIDKeys())}) on conflict (k) do nothing`;
    r = await sql`select v from app_secrets where k = 'vapid'`;
  }
  K = JSON.parse(r[0].v);
  webpush.setVapidDetails("mailto:abosif215@gmail.com", K!.publicKey, K!.privateKey);
  return K!;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  try {
    const k = await keys();
    if (new URL(req.url).searchParams.has("pub")) return out({ pub: k.publicKey });
    let sent = 0, fail = 0, total = 0;
    for (let round = 0; round < 5; round++) {
      const [{ l }] = await sql`select push_claim() as l`;
      if (!l || !l.length) break;
      total += l.length;
      await Promise.all(l.map(async (n: any) => {
        const url = APP + (n.kind === "pwreq" && n.reqId ? "?pwreq=" + n.reqId : n.customerId ? "?c=" + encodeURIComponent(n.customerId) : "");
        const payload = JSON.stringify({ title: n.title || "قسم المشاريع", body: n.body || "", url, tag: n.id });
        await Promise.all((n.subs || []).map(async (s: any) => {
          try { await webpush.sendNotification(s.sub, payload, { TTL: 86400, urgency: "high" }); sent++; }
          catch (e: any) {
            fail++;
            if (e && (e.statusCode === 404 || e.statusCode === 410)) await sql`delete from push_subs where endpoint = ${s.endpoint}`;
            else console.log("push fail", e && e.statusCode, e && (e.body || e.message));
          }
        }));
      }));
    }
    return out({ ok: true, total, sent, fail });
  } catch (e: any) {
    console.log(e);
    return out({ ok: false, err: String(e && e.message || e) }, 500);
  }
});
