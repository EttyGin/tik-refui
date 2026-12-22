// chat-push: שולחת התראה (Firebase Cloud Messaging HTTP v1) לשאר המשתמשים כשנוספת הודעה בצ'אט.
// נקראת רק מהטריגר chat_push_notify במסד הנתונים, עם סוד שנשמר ב-Vault (לכן verify_jwt=false).
// מפתח השירות של Firebase נמצא בסוד FCM_SERVICE_ACCOUNT בלבד (תוכן קובץ ה-JSON המלא).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const ASSISTANT = "assistant@tik-refui.local";

const b64url = (b: Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b;
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
let cached: { token: string; exp: number } | null = null;
async function accessToken(sa: { client_email: string; private_key: string }) {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp > now + 60) return cached.token;
  const unsigned = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64url(JSON.stringify({
    iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: unsigned + "." + b64url(sig) }) });
  if (!r.ok) throw new Error("google token " + r.status);
  const j = await r.json();
  cached = { token: j.access_token, exp: now + (j.expires_in || 3600) };
  return cached.token;
}
// טוקן מת: המכשיר הסיר את האפליקציה, או שהטוקן לא תקין / שייך לפרויקט אחר
function isDead(status: number, e: any) {
  const details = e?.error?.details || [];
  const code = details.find((d: any) => d.errorCode)?.errorCode;
  if (status === 404 || code === "UNREGISTERED" || code === "SENDER_ID_MISMATCH") return true;
  return code === "INVALID_ARGUMENT" && /registration token/i.test(e?.error?.message || "");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return reply(405, { error: "method" });
  const { data: ok } = await db.rpc("check_push_secret", { p: req.headers.get("x-push-secret") || "" });
  if (ok !== true) return reply(401, { error: "unauthorized" });
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!raw) return reply(503, { error: "FCM_SERVICE_ACCOUNT not set" });
  try {
    const sa = JSON.parse(raw);
    const { message_id } = await req.json();
    const { data: m } = await db.from("family_chat").select("id,email,body,deleted_at").eq("id", message_id).maybeSingle();
    if (!m || m.deleted_at) return reply(200, { sent: 0 });
    const { data: users } = await db.from("allowed_emails").select("email,display_name").eq("active", true);
    const active = new Set((users || []).map((u) => u.email));
    const { data: rows } = await db.from("push_tokens").select("token,email,platform").neq("email", m.email);
    const targets = (rows || []).filter((t) => active.has(t.email));
    if (!targets.length) return reply(200, { sent: 0 });
    const title = m.email === ASSISTANT ? "Claude – העוזר הממוחשב" : (users || []).find((u) => u.email === m.email)?.display_name || m.email.split("@")[0];
    const text = m.body.replace(/\s+/g, " ").trim();
    const chars = [...text];
    const body = chars.length > 140 ? chars.slice(0, 140).join("") + "…" : text;
    const at = await accessToken(sa);
    const dead: string[] = [];
    const res = await Promise.all(targets.map(async (t) => {
      try {
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: "POST", headers: { Authorization: "Bearer " + at, "Content-Type": "application/json" },
          body: JSON.stringify({ message: { token: t.token, data: { title, body, tag: "chat-" + m.id, url: "/#/chat" },
            ...(t.platform === "web" ? { webpush: { headers: { TTL: "86400", Urgency: "high" } } } : { android: { priority: "HIGH", ttl: "86400s" } }) } }) });
        if (r.ok) { await r.body?.cancel(); return true; }
        const e = await r.json().catch(() => null);
        if (isDead(r.status, e)) dead.push(t.token); else console.error("fcm", r.status, e?.error?.status);
      } catch (e) { console.error("fcm send", String(e)); }
      return false;
    }));
    if (dead.length) await db.from("push_tokens").delete().in("token", dead);
    return reply(200, { sent: res.filter(Boolean).length, removed: dead.length });
  } catch (e) {
    console.error(String(e));
    return reply(500, { error: "failed" });
  }
});
