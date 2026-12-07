// Netlify Function: reads Business Control's Kimirica order Google Sheet for kimirica.html.
// - Only signed-in, verified @moustachescapes.com Google accounts can call it.
// - It downloads the whole sheet (all tabs) as .xlsx, so each property's tab can be read.
// - The Google Sheet must be shared as "Anyone with the link → Viewer".
const FIREBASE_API_KEY = "AIzaSyAyIf3HFpSKt9F17H82rBkIvqdgqRVW2HI"; // public web key, same as in the page
const COMPANY_DOMAIN = "moustachescapes.com";
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function verifyUser(req) {
  const h = req.headers.get("authorization") || "";
  const idToken = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!idToken) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }),
  });
  if (!r.ok) return null;
  const u = ((await r.json()).users || [])[0];
  if (!u || !u.email || u.emailVerified !== true) return null;
  return u.email.toLowerCase().endsWith("@" + COMPANY_DOMAIN) ? u.email.toLowerCase() : null;
}

export default async (req) => {
  if (req.method !== "POST") return json(405, { error: "Use POST" });
  let email = null;
  try { email = await verifyUser(req); } catch (e) { email = null; }
  if (!email) return json(401, { error: "Sign in with a company account" });
  let q; try { q = await req.json(); } catch (e) { return json(400, { error: "Bad request" }); }
  const url = String(q.url || "").trim();
  const m = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(url) || /^([a-zA-Z0-9_-]{20,})$/.exec(url);
  if (!m) return json(400, { error: "That doesn't look like a Google Sheet link" });
  try {
    const r = await fetch(`https://docs.google.com/spreadsheets/d/${m[1]}/export?format=xlsx`, { redirect: "follow" });
    const ct = r.headers.get("content-type") || "";
    if (!r.ok || ct.includes("text/html")) return json(403, { error: "Google didn't allow access. Share the sheet as 'Anyone with the link → Viewer'" });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 4_400_000) return json(413, { error: "The sheet is too large to fetch; download it as .xlsx and upload it instead" });
    return json(200, { ok: true, b64: buf.toString("base64"), bytes: buf.length, by: email });
  } catch (e) {
    return json(502, { error: "Could not reach Google: " + e.message });
  }
};
export const config = { path: "/api/sheet" };
