import {mapRequest, DIRECT, isOSSTarget, rewriteURL, rewriteAbsoluteURLs,
  rewriteCSS, rewriteCookie, upstreamHeaders} from './policy.js';

const ATTRS = ['href','src','action','formaction','poster','background','data-src','data-href','data-url','data-original'];
const SCRIPT_URL_ATTRS = ['onclick','onchange','onsubmit','onload','onmouseover'];

function rewriteHTML(response, base, origin, defaultProxy) {
  class Attrs {
    element(el) {
      for (const a of ATTRS) {
        const value = el.getAttribute(a);
        if (value !== null) {
          const result = rewriteURL(value, base, origin, defaultProxy);
          if (result !== value) el.setAttribute(a, result);
        }
      }
      const style = el.getAttribute('style');
      if (style) el.setAttribute('style', rewriteCSS(style, base, origin, defaultProxy));
      for (const a of SCRIPT_URL_ATTRS) {
        const value = el.getAttribute(a);
        if (value) el.setAttribute(a, rewriteAbsoluteURLs(value, base, origin, defaultProxy));
      }
      // Simple srcset candidates. Data URLs are left intact (commas are ambiguous).
      const srcset = el.getAttribute('srcset');
      if (srcset && !/data:/i.test(srcset)) {
        el.setAttribute('srcset', srcset.split(',').map(s =>
          s.trim().replace(/^\S+/, u => rewriteURL(u, base, origin, defaultProxy))).join(', '));
      }
      if (el.tagName === 'meta' && /^refresh$/i.test(el.getAttribute('http-equiv') || '')) {
        const value = el.getAttribute('content');
        if (value) el.setAttribute('content', value.replace(/(url\s*=\s*)(.*)/i,
          (_, prefix, raw) => prefix + rewriteURL(raw.replace(/^['"]|['"]$/g,''), base, origin, defaultProxy)));
      }
      // Existing RSS URL in a value attribute (never other user input values).
      if (el.tagName === 'input') {
        const value = el.getAttribute('value');
        if (value && /^(?:https?:)?\/\/byr\.pt\/torrentrss\.php(?:\?|$)/i.test(value)) {
          el.setAttribute('value', rewriteURL(value, base, origin, defaultProxy));
        }
      }
    }
  }
  class RawText {
    constructor(fn) { this.fn = fn; this.buffer = ''; }
    text(t) {
      this.buffer += t.text;
      if (!t.lastInTextNode) return t.remove();
      const result = this.fn(this.buffer);
      this.buffer = '';
      t.replace(result, {html:true});
    }
  }
  return new HTMLRewriter().on('*', new Attrs())
    .on('script:not([src])', new RawText(s => rewriteAbsoluteURLs(s, base, origin, defaultProxy)))
    .on('style', new RawText(s => rewriteCSS(s, base, origin, defaultProxy))).transform(response);
}

function outgoingHeaders(upstream, target, publicOrigin, defaultProxy, sharedDomain) {
  const h = new Headers(upstream.headers);
  const location = h.get('location');
  if (location) {
    try { h.set('location', rewriteURL(new URL(location, target).href, target, publicOrigin, defaultProxy)); } catch { /* preserve malformed redirect */ }
  }
  h.delete('set-cookie');
  const cookies = upstream.headers.getSetCookie?.() ?? upstream.headers.getAll?.('Set-Cookie') ?? [];
  for (const c of cookies) {
    const mapped = rewriteCookie(c, sharedDomain);
    if (mapped) h.append('set-cookie', mapped);
  }
  // Preserve security policy; translate explicit origin references only.
  for (const name of ['content-security-policy','content-security-policy-report-only','access-control-allow-origin','link','refresh']) {
    const v = h.get(name);
    if (v) h.set(name, rewriteAbsoluteURLs(v, target, publicOrigin, defaultProxy));
  }
  h.set('cache-control','private, no-store');
  h.set('referrer-policy','no-referrer');
  return h;
}

function transformedHeaders(h) {
  for (const k of ['content-length','content-encoding','etag','content-md5','digest','content-digest','accept-ranges']) h.delete(k);
}

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function ossError(message, status = 502) {
  return new Response(message, {status, headers:{'cache-control':'private, no-store','referrer-policy':'no-referrer'}});
}

async function followOSSRedirect(request, upstream, target, fetcher) {
  // Do not forward any original cookies, Authorization, Access headers, Referer,
  // Origin, or other application-specific headers to the object host.
  const location = upstream.headers.get('location');
  if (!location) return ossError('Missing OSS redirect location');
  let destination;
  try { destination = new URL(location, target); }
  catch { return ossError('Invalid OSS redirect'); }
  if (!isOSSTarget(destination)) {
    // Return a legitimate same-site redirect (e.g. login) to ordinary handling,
    // but never fetch an unexpected destination in forced mode.
    if (destination.origin === target.origin && !destination.username && !destination.password) return null;
    return ossError('Unexpected OSS redirect destination');
  }
  if (upstream.body) await upstream.body.cancel().catch(()=>{});
  return fetchOSSObject(request, destination, fetcher);
}

async function fetchOSSObject(request, destination, fetcher) {
  if (!isOSSTarget(destination)) return ossError('Unexpected OSS destination');
  const headers = new Headers({'cache-control':'no-store'});
  for (const name of ['accept','range','if-range']) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name,value);
  }
  let res;
  try {
    res = await fetcher(destination.href,{method:request.method,headers,redirect:'manual',cache:'no-store'});
  } catch { return ossError('OSS unavailable'); }
  // Exactly one cross-origin hop. Never follow a further redirect.
  if (REDIRECT_STATUS.has(res.status)) {
    if (res.body) await res.body.cancel().catch(()=>{});
    return ossError('Additional OSS redirect refused');
  }
  // Treat OSS as untrusted object storage. Only forward representation metadata.
  // In particular, no Set-Cookie / Clear-Site-Data / Refresh / Location can be
  // applied to the main site's proxy origin. Sandbox active documents such as SVG.
  const outgoing = new Headers();
  for (const name of ['content-type','content-length','content-encoding','content-disposition','content-language','content-range','accept-ranges','etag','last-modified']) {
    const value = res.headers.get(name);
    if (value !== null) outgoing.set(name,value);
  }
  const type = (outgoing.get('content-type') || '').split(';')[0].trim().toLowerCase();
  // User-uploaded HTML/JS/XML must not acquire the authenticated main origin.
  if (!/^(?:image\/|audio\/|video\/|font\/)/.test(type) && type !== 'application/octet-stream') {
    outgoing.set('content-disposition','attachment');
  }
  outgoing.set('cache-control','private, no-store');
  outgoing.set('referrer-policy','no-referrer');
  outgoing.set('content-security-policy',"sandbox; default-src 'none'");
  outgoing.set('x-content-type-options','nosniff');
  const body = request.method === 'HEAD' || [204,205,304].includes(res.status) ? null : res.body;
  return new Response(body,{status:res.status,statusText:res.statusText,headers:outgoing});
}

export function createHandler(workerFetch = fetch) {
  return async (request, env) => {
    const publicURL = new URL(request.url);
    const main = env.PUBLIC_HOST;
    const direct = env.DIRECT_HOST;
    if (!main || !direct || direct !== 'direct.' + main || ![main,direct].includes(publicURL.host) || publicURL.protocol !== 'https:') {
      return new Response('Unknown proxy host', {status:421});
    }
    // Explicit deployment switch; never forward while disabled.
    if (env.PROXY_ENABLED !== 'true') return ossError('Proxy disabled',503);
    const origin = publicURL.origin;
    const defaultProxy = publicURL.host === main;
    const route = mapRequest(publicURL,defaultProxy);
    if ((route.oss || route.ossObject) && !['GET','HEAD'].includes(request.method)) {
      return ossError('OSS resource route only accepts GET/HEAD',405);
    }
    if (route.direct) {
      if (!['GET','HEAD'].includes(request.method)) return new Response('Direct endpoint only accepts GET/HEAD', {status:405});
      return new Response(null,{status:302,headers:{location:route.upstream.href,'cache-control':'private, no-store','referrer-policy':'no-referrer'}});
    }
    // All proxied requests use one explicit transport, including both OSS hops.
    // Do not silently fall back or replay potentially non-idempotent requests.
    const transport = env.UPSTREAM_TRANSPORT ?? 'gateway';
    let fetcher;
    if (transport === 'gateway' && typeof env.EGRESS?.fetch === 'function') {
      fetcher = (url, options) => env.EGRESS.fetch(url, options);
    } else if (transport === 'worker') {
      fetcher = workerFetch;
    } else {
      return ossError('Upstream transport unavailable',503);
    }
    if (route.ossObject) return fetchOSSObject(request,route.upstream,fetcher);
    let upstream;
    try {
      const opt = {method:request.method,headers:upstreamHeaders(request,origin),redirect:'manual',cache:'no-store'};
      if (!['GET','HEAD'].includes(request.method)) { opt.body = request.body; opt.duplex = 'half'; }
      upstream = await fetcher(route.upstream.href,opt);
    } catch {
      return new Response('Upstream unavailable', {status:502,headers:{'cache-control':'no-store'}});
    }
    if (route.oss && route.forced && REDIRECT_STATUS.has(upstream.status)) {
      const resolved = await followOSSRedirect(request,upstream,route.upstream,fetcher);
      if (resolved) return resolved;
    }
    // A default-direct OSS resolver must return the original Location, not
    // turn it into the internal object route (even on the forced host).
    const h = outgoingHeaders(upstream,route.upstream,origin,(route.oss || DIRECT.has(route.upstream.pathname)) ? route.forced : defaultProxy,main);
    const init = {status:upstream.status,statusText:upstream.statusText,headers:h};
    if (request.method === 'HEAD' || [204,205,304].includes(upstream.status)) return new Response(null,init);
    const type = (h.get('content-type') || '').toLowerCase();
    const attachment = /attachment/i.test(h.get('content-disposition') || '');
    // Download payload must remain binary-identical. Redirects still handled above.
    if (route.upstream.pathname === '/download.php' || attachment || upstream.status === 206) return new Response(upstream.body,init);
    if (route.upstream.pathname === '/torrentrss.php') return new Response(upstream.body,init);
    if (type.includes('text/html')) {
      transformedHeaders(h);
      return rewriteHTML(new Response(upstream.body,init),route.upstream,origin,defaultProxy);
    }
    if (type.includes('text/css') || /(?:javascript|ecmascript)/.test(type)) {
      const raw = await upstream.text();
      const result = type.includes('text/css') ? rewriteCSS(raw,route.upstream,origin,defaultProxy) : rewriteAbsoluteURLs(raw,route.upstream,origin,defaultProxy);
      transformedHeaders(h);
      return new Response(result,init);
    }
    // JSON, fonts, images and other opaque bodies pass through unchanged.
    return new Response(upstream.body,init);
  };
}
export default {fetch: createHandler()};
