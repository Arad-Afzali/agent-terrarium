// Agent Terrarium's door for the Mac.
//
// POST /push   the Mac sends the latest state here, with its secret token.
//
// The page Worker sits behind Cloudflare Access, which would stop the Mac too,
// so the Mac uses this second Worker instead. It has no page and no login; it
// only checks the token and hands the update to the page Worker's Room.

const MAX_PUSH = 65536;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/push") return new Response("Not found", { status: 404 });
    if (request.method !== "POST") return new Response("no", { status: 405 });
    if (!(await tokenOk(request, env))) return new Response("no", { status: 401 });

    const body = await request.text();
    if (body.length > MAX_PUSH) return new Response("too big", { status: 413 });
    try {
      JSON.parse(body);
    } catch {
      return new Response("bad json", { status: 400 });
    }
    const room = env.ROOM.get(env.ROOM.idFromName("main"));
    return room.fetch("https://room/push", { method: "POST", body });
  },
};

async function tokenOk(request, env) {
  if (!env.PUSH_TOKEN) return false;
  const given = (request.headers.get("Authorization") || "").replace(/^Bearer /, "");
  // compare hashes so the check takes the same time whatever the input
  const a = await sha256(given);
  const b = await sha256(env.PUSH_TOKEN);
  return a === b;
}

async function sha256(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}
