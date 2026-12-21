// Resolves a stored upload path (/uploads/…) to a URL. Same-origin by default.
const BASE = import.meta.env.VITE_UPLOADS_URL || import.meta.env.VITE_API_BASE_URL || '';

export function imgUrl(url) {
  if (!url) return null;
  if (/^(https?:|data:|blob:)/.test(url)) return url;
  return `${BASE}${url}`;
}
