export const MAX_SETTINGS_BODY = 8192;
export const MAX_PENDING_SETTINGS = 100;

const SETTING_KEYS = new Set([
  "weather", "calendar", "calendar_countdown", "github", "nowplaying", "workdays", "birthday",
]);

export function sameOrigin(request) {
  const url = new URL(request.url);
  const site = request.headers.get("Sec-Fetch-Site");
  if (site && site !== "same-origin") return false;
  const origin = request.headers.get("Origin");
  if (origin) return origin === url.origin;
  return site === "same-origin";
}

export async function readBodyLimited(request, limit) {
  const declared = request.headers.get("Content-Length");
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > limit)) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export function parseSettingBody(body) {
  if (typeof body !== "string" || new TextEncoder().encode(body).length > MAX_SETTINGS_BODY) return null;
  let setting;
  try {
    setting = JSON.parse(body);
  } catch {
    return null;
  }
  if (!setting || typeof setting !== "object" || Array.isArray(setting) ||
      Object.keys(setting).length !== 2 || !Object.hasOwn(setting, "key") ||
      !Object.hasOwn(setting, "value") || !SETTING_KEYS.has(setting.key)) return null;
  return setting;
}

export function validPlaceQuery(value) {
  return typeof value === "string" && value.trim().length > 0 && value.length <= 100;
}

export function parseCoords(latRaw, lonRaw) {
  if (latRaw == null || lonRaw == null) return null;
  const latStr = String(latRaw).trim();
  const lonStr = String(lonRaw).trim();
  if (!latStr || !lonStr) return null;
  const lat = Number(latStr);
  const lon = Number(lonStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat: Number(lat.toFixed(2)), lon: Number(lon.toFixed(2)) };
}

export function pickPlaceName(data) {
  const addr = data && typeof data.address === "object" && data.address ? data.address : {};
  for (const key of ["city", "town", "village", "municipality", "hamlet", "county", "state"]) {
    const value = addr[key];
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 100);
  }
  if (data && typeof data.name === "string" && data.name.trim()) return data.name.trim().slice(0, 100);
  return "";
}

export function enqueueSetting(pending, setting, id) {
  if (pending.length >= MAX_PENDING_SETTINGS) return null;
  return [...pending, { id, ...setting }];
}

export function acknowledgeSettings(pending, acknowledgements) {
  const acked = new Set(acknowledgements.filter((id) => typeof id === "string"));
  return pending.filter((setting) => !acked.has(setting.id));
}
