/**
 * Extracts a JWT from an `Authorization: Bearer <token>` header value.
 * Returns null for anything that is not exactly one well-formed bearer token,
 * so a malformed header falls back to the cookie session instead of failing.
 */
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\s*$/i.exec(header.trim());
  if (!match) return null;
  const token = match[1];
  return token.length <= 8192 ? token : null;
}
