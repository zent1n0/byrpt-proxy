export const UPSTREAM = 'https://byr.pt';
export const OSS_ORIGIN = 'https://oss.byr.pt';
export const isOSSPath = path => path === '/oss' || path.startsWith('/oss/');
export const isOSSTarget = url => url.origin === OSS_ORIGIN && !url.username && !url.password;
export const SWITCH = 'proxy';
export const DIRECT = new Set(['/download.php', '/torrentrss.php']);
export const TRACKER = /^\/(?:announce|scrape)(?:\.php)?(?:\/|$)/i;
export const isByr = u => u.hostname === 'byr.pt' && !u.port &&
  ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password;

export const OSS_MOUNT = '/__oss';

// Preserve other parameters byte-for-byte, including signed query values.
export function stripSwitch(url) {
  const raw = url.search.slice(1);
  let override;
  const rest = raw.split('&').filter(part => {
    const q = new URLSearchParams(part);
    if (!q.has(SWITCH)) return true;
    const value = q.get(SWITCH);
    if (value === '0' || value === '1') override = value === '1';
    return false;
  });
  const clean = new URL(url);
  clean.search = rest.join('&');
  return { clean, override, enabled: override === true };
}

export function mapRequest(publicURL, defaultProxy = false) {
  if (publicURL.pathname === OSS_MOUNT || publicURL.pathname.startsWith(OSS_MOUNT + '/')) {
    const target = new URL(OSS_ORIGIN);
    target.pathname = publicURL.pathname.slice(OSS_MOUNT.length) || '/';
    target.search = publicURL.search;
    // This reserved path represents the exact OSS URL. Do NOT consume a
    // proxy parameter from a signed object's query, which can be significant.
    return {upstream:target, ossObject:true, direct:false, forced:true};
  }
  const upstream = new URL(UPSTREAM);
  upstream.pathname = publicURL.pathname;
  upstream.search = publicURL.search;
  if (isOSSPath(upstream.pathname)) {
    const { clean, override } = stripSwitch(upstream);
    return { upstream: clean, direct: false, oss: true, forced: override ?? defaultProxy };
  }
  if (!DIRECT.has(upstream.pathname)) {
    return { upstream, direct: TRACKER.test(upstream.pathname), forced: false };
  }
  const { clean, override } = stripSwitch(upstream);
  const forced = override ?? defaultProxy;
  return { upstream: clean, direct: !forced, forced };
}

export function rewriteURL(raw, base, publicOrigin, defaultProxy = false) {
  if (!raw || /^\s*(?:#|data:|blob:|mailto:|javascript:|tel:)/i.test(raw)) return raw;
  let u;
  try { u = new URL(raw, base); } catch { return raw; }
  if (isOSSTarget(u)) {
    return defaultProxy ? publicOrigin + OSS_MOUNT + u.pathname + u.search + u.hash : raw;
  }
  if (!isByr(u)) return raw;
  if (TRACKER.test(u.pathname)) { u.protocol = 'https:'; return u.href; }
  if (isOSSPath(u.pathname)) {
    const { clean, override } = stripSwitch(u);
    const suffix = override === undefined && !defaultProxy ? '' : (clean.search ? '&' : '?') + SWITCH + '=' + Number(override ?? defaultProxy);
    // Keep resolver requests on the current host, which determines default mode.
    return publicOrigin + clean.pathname + clean.search + suffix + clean.hash;
  }
  if (DIRECT.has(u.pathname)) {
    const { clean, override } = stripSwitch(u);
    if (!(override ?? defaultProxy)) { clean.protocol = 'https:'; return clean.href; }
    const suffix = (clean.search ? '&' : '?') + SWITCH + '=1';
    return publicOrigin + clean.pathname + clean.search + suffix + clean.hash;
  }
  if (!/^\s*(?:https?:)?\/\//i.test(raw)) return raw;
  return publicOrigin + u.pathname + u.search + u.hash;
}

export function rewriteAbsoluteURLs(text, base, publicOrigin, defaultProxy = false) {
  return text.replace(/(?:https?:)?\/\/(?:oss\.)?byr\.pt(?=\/|[?#]|[\s"'<>)]|$)(?:[^\s"'<>\\`)\]}]*)/gi,
    value => rewriteURL(value, base, publicOrigin, defaultProxy));
}

export function rewriteCSS(text, base, publicOrigin, defaultProxy = false) {
  return text.replace(/url\(\s*(?:(["'])(.*?)\1|([^)]*?))\s*\)/gi,
    (_, quote, quoted, plain) => {
      const q = quote || '';
      return 'url(' + q + rewriteURL(quoted ?? plain, base, publicOrigin, defaultProxy) + q + ')';
    }).replace(/(@import\s+)(["'])([^"']+)\2/gi,
      (_, p, q, s) => p + q + rewriteURL(s, base, publicOrigin, defaultProxy) + q);
}

export function rewriteCookie(cookie, sharedDomain) {
  const parts = cookie.split(';');
  const domain = parts.find(p => /^\s*domain=/i.test(p));
  if (domain && !/^\s*domain=\.?byr\.pt\s*$/i.test(domain)) return null;
  const filtered = parts.filter(p => !/^\s*domain=/i.test(p));
  // __Host- cookies must remain host-only. Do not change their names or
  // silently make them invalid by assigning Domain.
  if (sharedDomain && !/^\s*__Host-/.test(parts[0])) filtered.push(' Domain=' + sharedDomain);
  return filtered.join(';');
}

export function upstreamHeaders(request, publicOrigin) {
  const h = new Headers(request.headers);
  for (const key of [...h.keys()]) {
    if (/^(?:cf-access-|cf-connecting-|x-forwarded-|true-client-ip$|forwarded$|host$|connection$|proxy-authorization$|authorization$|cdn-loop$|cf-ipcountry$|cf-ray$)/i.test(key)) h.delete(key);
  }
  // Cloudflare Access authentication is for the proxy, not the origin.
  if (h.has('cookie')) {
    const value = h.get('cookie').split(';').filter(p => !/^\s*(?:CF_Authorization|CF_AppSession)=/i.test(p)).join(';');
    if (value.trim()) h.set('cookie', value); else h.delete('cookie');
  }
  for (const name of ['origin', 'referer']) {
    const raw = h.get(name);
    if (!raw) continue;
    try {
      const u = new URL(raw);
      if (u.origin === publicOrigin) h.set(name, UPSTREAM + (name === 'referer' ? u.pathname + u.search : ''));
    } catch { /* retain original non-URL origin */ }
  }
  h.delete('if-none-match'); h.delete('if-modified-since');
  h.set('cache-control', 'no-store');
  return h;
}
