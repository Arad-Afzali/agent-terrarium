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
import { SAFE_HEADERS, pageCsp } from "./csp.mjs";
import {
  MAX_SETTINGS_BODY, acknowledgeSettings, enqueueSetting, parseCoords, parseSettingBody, pickPlaceName,
  readBodyLimited, sameOrigin, validPlaceQuery,
} from "./settings.mjs";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Everything here is only for you, after the Access login. The Mac pushes through push.js.
    if (!(await accessOk(request, env))) return new Response("Not allowed", { status: 403 });
    const room = env.ROOM.get(env.ROOM.idFromName("main"));

    if (url.pathname === "/") {
      return new Response(page, {
        headers: {
          "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SAFE_HEADERS,
          "content-security-policy": await pageCsp(page, url.host),
        },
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
      // the login cookie alone is not enough: another site must not open this
      if (!sameOrigin(request)) return new Response("same-origin only", { status: 403 });
      return room.fetch(request);
    }
    if (url.pathname === "/settings") {
      if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
      if (!sameOrigin(request)) return new Response("same-origin only", { status: 403 });
      if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        return new Response("JSON only", { status: 415 });
      }
      const body = await readBodyLimited(request, MAX_SETTINGS_BODY);
      if (body === null) return new Response("too big", { status: 413 });
      const setting = parseSettingBody(body);
      if (!setting) return new Response("bad setting", { status: 400 });
      return room.fetch("https://room/settings", { method: "POST", body: JSON.stringify(setting) });
    }
    if (url.pathname === "/place") {
      if (request.method !== "GET") return new Response("method not allowed", { status: 405 });
      if (!sameOrigin(request)) return new Response("same-origin only", { status: 403 });
      if (url.searchParams.has("lat") || url.searchParams.has("lon")) {
        const coords = parseCoords(url.searchParams.get("lat"), url.searchParams.get("lon"));
        if (!coords) return new Response("bad coordinates", { status: 400 });
        try {
          const rev = new URL("https://nominatim.openstreetmap.org/reverse");
          rev.search = new URLSearchParams({
            format: "jsonv2", lat: String(coords.lat), lon: String(coords.lon),
            zoom: "10", "accept-language": "en",
          });
          const response = await fetch(rev, { headers: { "User-Agent": "agent-terrarium" } });
          if (!response.ok) return new Response("place lookup unavailable", { status: 502 });
          const name = pickPlaceName(await response.json());
          return new Response(JSON.stringify({ name, lat: coords.lat, lon: coords.lon }), {
            headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
          });
        } catch {
          return new Response("place lookup unavailable", { status: 502 });
        }
      }
      const query = (url.searchParams.get("q") || "").trim();
      if (!validPlaceQuery(query)) return new Response("bad place query", { status: 400 });
      try {
        const search = new URL("https://geocoding-api.open-meteo.com/v1/search");
        search.search = new URLSearchParams({ name: query, count: "5", language: "en", format: "json" });
        const response = await fetch(search);
        if (!response.ok) return new Response("place search unavailable", { status: 502 });
        const found = (await response.json()).results || [];
        return new Response(JSON.stringify(found.slice(0, 5).map((place) => ({
          name: typeof place.name === "string" ? place.name : "",
          admin1: typeof place.admin1 === "string" ? place.admin1 : "",
          country: typeof place.country === "string" ? place.country : "",
          latitude: Number.isFinite(place.latitude) ? place.latitude : null,
          longitude: Number.isFinite(place.longitude) ? place.longitude : null,
        }))), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
      } catch {
        return new Response("place search unavailable", { status: 502 });
      }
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
    if (url.pathname === "/settings") {
      if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
      const setting = parseSettingBody(await request.text());
      if (!setting) return new Response("bad setting", { status: 400 });
      const pending = (await this.ctx.storage.get("settings")) || [];
      const queued = enqueueSetting(pending, setting, crypto.randomUUID());
      if (!queued) return new Response("queue full", { status: 429 });
      await this.ctx.storage.put("settings", queued);
      return new Response(JSON.stringify({ queued: true }), {
        status: 202, headers: { "content-type": "application/json; charset=utf-8" },
      });
    }
    if (url.pathname === "/push") {
      if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
      const body = await request.text();
      let data;
      try {
        data = JSON.parse(body);
      } catch {
        return new Response("bad json", { status: 400 });
      }
      if (!data || typeof data !== "object" || Array.isArray(data)) return new Response("bad state", { status: 400 });
      const acknowledgements = Array.isArray(data._settings_ack) ? data._settings_ack : [];
      delete data._settings_ack;
      const pending = (await this.ctx.storage.get("settings")) || [];
      const remaining = acknowledgeSettings(pending, acknowledgements);
      if (remaining.length !== pending.length) await this.ctx.storage.put("settings", remaining);
      await this.ctx.storage.put("state", JSON.stringify(data));
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.send(JSON.stringify(data));
        } catch {
          // a closed page, it will reconnect by itself
        }
      }
      return new Response(JSON.stringify({ settings: remaining }), {
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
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
