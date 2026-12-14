export interface KvNamespaceLike {
  get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
}

export interface Env {
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
  SITE_ASSETS?: KvNamespaceLike;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function getContentType(key: string): string {
  const dot = key.lastIndexOf('.');
  const ext = dot >= 0 ? key.slice(dot) : '.html';
  return CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

function applySecurityAndCacheHeaders(headers: Headers, key: string): void {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  if (key.startsWith('/assets/')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (key === '/index.html' || key.endsWith('.html')) {
    headers.set('Cache-Control', 'public, max-age=300');
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: { waitUntil(p: Promise<unknown>): void }): Promise<Response> {
    const start = Date.now();
    const url = new URL(request.url);
    const key = url.pathname === '/' || !url.pathname.includes('.') ? '/index.html' : url.pathname;

    // Mode 1: Cloudflare Static Assets binding (Wrangler assets deployment)
    if (env.ASSETS) {
      let response = await env.ASSETS.fetch(request);
      if (response.status === 404 && !url.pathname.includes('.')) {
        const indexUrl = new URL('/index.html', url.origin);
        response = await env.ASSETS.fetch(new Request(indexUrl, request));
      }
      const headers = new Headers(response.headers);
      applySecurityAndCacheHeaders(headers, key);

      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          method: request.method,
          path: url.pathname,
          key,
          status: response.status,
          source: 'assets',
          durationMs: Date.now() - start,
        }),
      );

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    // Mode 2: Dedicated KV namespace + Edge Cache (Direct API deployment)
    if (env.SITE_ASSETS) {
      const cacheStorage = caches as unknown as { default: Cache };
      const cache = cacheStorage.default;
      const cacheKey = new Request(url.origin + key, { method: 'GET' });
      let source = 'edge-cache';
      let response = await cache.match(cacheKey);

      if (!response) {
        source = 'kv';
        const bytes = await env.SITE_ASSETS.get(key, 'arrayBuffer');
        if (!bytes) {
          console.log(
            JSON.stringify({
              ts: new Date().toISOString(),
              method: request.method,
              path: url.pathname,
              key,
              status: 404,
              source: 'miss',
              durationMs: Date.now() - start,
            }),
          );
          return new Response('Not Found', { status: 404 });
        }

        const headers = new Headers();
        headers.set('Content-Type', getContentType(key));
        applySecurityAndCacheHeaders(headers, key);

        response = new Response(bytes, { status: 200, headers });
        ctx?.waitUntil(cache.put(cacheKey, response.clone()));
      }

      console.log(
        JSON.stringify({
          ts: new Date().toISOString(),
          method: request.method,
          path: url.pathname,
          key,
          status: response.status,
          source,
          durationMs: Date.now() - start,
        }),
      );

      if (request.method === 'HEAD') {
        return new Response(null, { status: response.status, headers: response.headers });
      }
      return response;
    }

    return new Response('Storage binding not configured', { status: 500 });
  },
};
