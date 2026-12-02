export function parseCookies(header = "") {
  const result = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    result[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

export function setSessionCookie(res, token, ttlMs) {
  const maxAge = Math.floor(ttlMs / 1000);
  res.append("Set-Cookie", `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`);
}

export function clearSessionCookie(res) {
  res.append("Set-Cookie", "session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
}
