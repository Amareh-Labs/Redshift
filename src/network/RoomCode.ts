/**
 * Compact room-code encoder/decoder for offline Wi-Fi & Hotspot LAN play.
 * Encodes standard private IPv4 addresses into short 5–7 char codes so two
 * players can join quickly without typing long IP strings.
 *
 * Examples:
 *   192.168.43.1  -> R2B01
 *   192.168.1.42  -> R012A
 *   10.0.0.15     -> T00000F
 *   172.16.4.8    -> P100408
 *   Raw IPv4 strings (e.g. "192.168.43.1") are also accepted directly.
 */

function toHex2(n: number): string {
  return Math.max(0, Math.min(255, n)).toString(16).toUpperCase().padStart(2, '0');
}

export function encodeIpToRoomCode(ip: string): string {
  const parts = ip.trim().split('.').map((p) => Number.parseInt(p, 10));
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
    return ip.trim().toUpperCase();
  }
  const [a, b, c, d] = parts as [number, number, number, number];
  if (a === 192 && b === 168) {
    return `R${toHex2(c)}${toHex2(d)}`;
  }
  if (a === 10) {
    return `T${toHex2(b)}${toHex2(c)}${toHex2(d)}`;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return `P${toHex2(b)}${toHex2(c)}${toHex2(d)}`;
  }
  return `X${toHex2(a)}${toHex2(b)}${toHex2(c)}${toHex2(d)}`;
}

export function decodeRoomCodeToIp(raw: string): string | null {
  const clean = raw.trim().toUpperCase().replace(/[^A-Z0-9.]/g, '');
  if (!clean) return null;

  // Accept direct raw IPv4 input (fallback)
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) {
    const octets = clean.split('.').map((x) => Number.parseInt(x, 10));
    if (octets.every((n) => n >= 0 && n <= 255)) {
      return octets.join('.');
    }
    return null;
  }

  // Strip optional hyphen or spaces already handled; decode prefix formats
  if (clean.startsWith('R') && clean.length === 5 && /^R[0-9A-F]{4}$/.test(clean)) {
    const c = Number.parseInt(clean.slice(1, 3), 16);
    const d = Number.parseInt(clean.slice(3, 5), 16);
    return `192.168.${c}.${d}`;
  }
  if (clean.startsWith('T') && clean.length === 7 && /^T[0-9A-F]{6}$/.test(clean)) {
    const b = Number.parseInt(clean.slice(1, 3), 16);
    const c = Number.parseInt(clean.slice(3, 5), 16);
    const d = Number.parseInt(clean.slice(5, 7), 16);
    return `10.${b}.${c}.${d}`;
  }
  if (clean.startsWith('P') && clean.length === 7 && /^P[0-9A-F]{6}$/.test(clean)) {
    const b = Number.parseInt(clean.slice(1, 3), 16);
    const c = Number.parseInt(clean.slice(3, 5), 16);
    const d = Number.parseInt(clean.slice(5, 7), 16);
    return `172.${b}.${c}.${d}`;
  }
  if (clean.startsWith('X') && clean.length === 9 && /^X[0-9A-F]{8}$/.test(clean)) {
    const a = Number.parseInt(clean.slice(1, 3), 16);
    const b = Number.parseInt(clean.slice(3, 5), 16);
    const c = Number.parseInt(clean.slice(5, 7), 16);
    const d = Number.parseInt(clean.slice(7, 9), 16);
    return `${a}.${b}.${c}.${d}`;
  }

  return null;
}
