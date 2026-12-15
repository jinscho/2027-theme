/* Inscho.org listening proxy: a Cloudflare Worker that reads ListenBrainz for the theme.
   Why: ListenBrainz's bot check sometimes answers browsers without CORS headers, so
   direct reads from inscho.org fail at random. The Worker reads server-side and adds CORS.

   Setup (Cloudflare dashboard, free plan):
   1. Workers & Pages > Create > Worker ("Hello World"), name it e.g. inscho-listening, Deploy.
   2. Edit code: replace everything with this file, Deploy.
   3. Optional: Settings > Variables and Secrets > add Secret LB_TOKEN = your ListenBrainz
      user token (listenbrainz.org/settings). Sent as "Authorization: Token ..." to ListenBrainz.
   4. Copy the Worker URL (https://inscho-listening.<you>.workers.dev) into the theme's
      plug-in setting "Listening proxy URL".

   Only GET requests for one user's playing-now, listens and stats are passed through. */

const USER = 'jinscho';
const ALLOWED_ORIGINS = ['https://inscho.org', 'https://www.inscho.org', 'https://jinscho-test.micro.blog'];
const UPSTREAM = 'https://api.listenbrainz.org';
const ROUTES = [
  // [pattern, seconds to cache]
  [new RegExp('^/1/user/' + USER + '/playing-now$'), 20],
  [new RegExp('^/1/user/' + USER + '/listens$'), 60],
  [new RegExp('^/1/stats/user/' + USER + '/(artists|recordings|releases)$'), 3600],
];
const ALLOWED_PARAMS = ['count', 'range', 'min_ts', 'max_ts', 'offset'];

/* in-memory cache: the Cache API does nothing on workers.dev, so keep recent answers per isolate */
const memo = new Map();

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors(origin) });

    const url = new URL(request.url);
    const route = ROUTES.find(([re]) => re.test(url.pathname));
    if (!route) return new Response('Not found', { status: 404, headers: cors(origin) });
    const ttl = route[1];

    const q = new URLSearchParams();
    for (const k of ALLOWED_PARAMS) if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k).slice(0, 32));
    const target = UPSTREAM + url.pathname + (q.toString() ? '?' + q : '');

    const hit = memo.get(target);
    if (hit && Date.now() - hit.t < ttl * 1000) return reply(hit.status, hit.body, ttl, origin, 'HIT');

    const headers = { 'User-Agent': 'inscho.org-listening/1.0 (+https://inscho.org/listening/)', 'Accept': 'application/json' };
    if (env && env.LB_TOKEN) headers.Authorization = 'Token ' + env.LB_TOKEN;
    let res;
    try {
      res = await fetch(target, { headers });
    } catch (e) {
      if (hit) return reply(hit.status, hit.body, 30, origin, 'STALE');
      return new Response('Upstream unreachable', { status: 502, headers: cors(origin) });
    }
    const type = res.headers.get('Content-Type') || '';
    if ((res.status === 200 && !type.includes('json')) || res.status >= 500 || res.status === 429) {
      /* bot check page, overload or rate limit: serve the last good answer if there is one */
      if (hit) return reply(hit.status, hit.body, 30, origin, 'STALE');
      return new Response('Upstream error ' + res.status, { status: 502, headers: cors(origin) });
    }
    const body = res.status === 204 ? '' : await res.text();
    if (res.status === 200 || res.status === 204) {
      memo.set(target, { status: res.status, body, t: Date.now() });
      if (memo.size > 200) memo.delete(memo.keys().next().value);
    }
    return reply(res.status, body, ttl, origin, 'MISS');
  },
};

function reply(status, body, ttl, origin, state) {
  const h = cors(origin);
  if (status !== 204) h['Content-Type'] = 'application/json; charset=utf-8';
  h['Cache-Control'] = 'public, max-age=' + Math.min(ttl, 60);
  h['X-Listening-Cache'] = state;
  return new Response(status === 204 ? null : body, { status, headers: h });
}
