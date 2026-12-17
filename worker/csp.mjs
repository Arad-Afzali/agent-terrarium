// The page's Content Security Policy, the same as the Mac's page_csp():
// only the page's own inline script (by hash) runs, styles are inline only,
// and nothing loads from anywhere else. The WebSocket host is named as well,
// for browsers whose 'self' does not cover wss://.

export async function pageCsp(page, host) {
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const hashes = [];
  for (const text of scripts) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    hashes.push("'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'");
  }
  const connect = host ? " wss://" + host : "";
  return "default-src 'none'; script-src " + hashes.join(" ") + "; style-src 'unsafe-inline'; " +
    "img-src 'self' data:; media-src data:; connect-src 'self'" + connect + "; manifest-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
}

export const SAFE_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
