const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_RE = /^\d+$/;
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)+$/i;

export function isSameHost(url: string, rootHost: string): boolean {
  try {
    return new URL(url).host === rootHost;
  } catch {
    return false;
  }
}

export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = '';
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return url;
  }
}

export function classifyPathPattern(pathname: string): string {
  const segments = pathname.split('/').filter(Boolean);
  const classified = segments.map((seg) => {
    if (UUID_RE.test(seg)) return '{uuid}';
    if (NUMERIC_RE.test(seg)) return '{n}';
    if (SLUG_RE.test(seg) || seg.length > 20) return '{slug}';
    return seg;
  });
  return '/' + classified.join('/');
}
