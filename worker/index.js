// Agent Terrarium on Cloudflare.
//
// GET  /       the page (only after a Cloudflare Access login)
// GET  /live   a WebSocket that gets every update (Access login too)
// GET  /manifest.webmanifest, /icon-192.png, /icon-512.png
//              the home-screen app's name and icons, for Android
//
// The Mac sends updates to a second Worker (push.js), which hands them to the
// Room here.
//
// One Durable Object keeps the latest state and passes each update to every
// open page. It uses WebSocket hibernation, so it costs nothing while idle.

import { DurableObject } from "cloudflare:workers";
import page from "../index.html";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Everything here is only for you, after the Access login. The Mac pushes through push.js.
    if (!(await accessOk(request, env))) return new Response("Not allowed", { status: 403 });
    const room = env.ROOM.get(env.ROOM.idFromName("main"));

    if (url.pathname === "/") {
      return new Response(page, {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }
    if (url.pathname === "/manifest.webmanifest") {
      return new Response(JSON.stringify(manifest("")), {
        headers: { "content-type": "application/manifest+json", "cache-control": "no-store" },
      });
    }
    const icon = url.pathname.match(/^\/icon-(\d+)\.png$/);
    if (icon && icons[icon[1]]) {
      return new Response(icons[icon[1]], { headers: { "content-type": "image/png", "cache-control": "max-age=86400" } });
    }
    if (url.pathname === "/live") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("websocket only", { status: 426 });
      return room.fetch(request);
    }
    return new Response("Not found", { status: 404 });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Pages send "ping" to keep the connection open; answered without waking us up.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/push") {
      const body = await request.text();
      await this.ctx.storage.put("state", body);
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(body);
        } catch {
          // a closed page, it will reconnect by itself
        }
      }
      return new Response("ok");
    }

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    const last = await this.ctx.storage.get("state");
    if (last) pair[1].send(last);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  webSocketMessage() {}

  webSocketClose(ws, code) {
    try {
      ws.close(code, "bye");
    } catch {}
  }
}

// ---------- the home-screen app ----------
// Its default name; people can still change it when they add it. The Mac
// serves the same manifest (agent_terrarium.py), with its key in the links.
function manifest(query) {
  return {
    name: "Agent Terrarium",
    short_name: "Terrarium",
    start_url: "/" + query,
    scope: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#000000",
    icons: [192, 512].map((n) => ({ src: "/icon-" + n + ".png" + query, sizes: n + "x" + n, type: "image/png" })),
  };
}
// the icons are the ones inside the page, so there is one copy of each
const icons = {};
for (const m of page.matchAll(/sizes="(\d+)x\1" href="data:image\/png;base64,([^"]+)"/g)) {
  icons[m[1]] = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
}

// ---------- Cloudflare Access ----------
// The login page is Access's job, but the Worker
// also checks the signed token Access adds, so a missing Access app means
// "Not allowed", never an open page.

let certs = null;

async function accessOk(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return false;
  try {
    const [head, body, sig] = token.split(".");
    const header = JSON.parse(b64(head));
    const claims = JSON.parse(b64(body));
    const issuer = "https://" + env.ACCESS_TEAM_DOMAIN;
    const aud = [].concat(claims.aud);
    const now = Date.now() / 1000;
    if (header.alg !== "RS256" || claims.iss !== issuer || !aud.includes(env.ACCESS_AUD)) return false;
    if (claims.exp < now || (claims.nbf && claims.nbf > now)) return false;

    if (!certs || certs.expires < Date.now()) {
      const res = await fetch(issuer + "/cdn-cgi/access/certs");
      if (!res.ok) return false;
      certs = { keys: (await res.json()).keys, expires: Date.now() + 15 * 60 * 1000 };
    }
    const jwk = certs.keys.find((k) => k.kid === header.kid);
    if (!jwk || !sig) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(b64(sig), (c) => c.charCodeAt(0));
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(head + "." + body));
  } catch {
    return false;
  }
}

function b64(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return atob(s);
}
