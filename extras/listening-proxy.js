/* 1917 listening proxy: an optional Cloudflare Worker that reads ListenBrainz for the theme.
   Why: ListenBrainz's bot check sometimes answers browsers without CORS headers, so
   direct reads from your blog can fail at random. The Worker reads server-side and adds CORS.

   Setup (Cloudflare dashboard, free plan):
   1. Workers & Pages > Create > Worker ("Hello World"), name it e.g. my-listening, Deploy.
   2. Edit code: replace everything with this file, Deploy.
   3. Settings > Variables and Secrets, add two Text variables:
        LB_USER          your ListenBrainz username
        ALLOWED_ORIGINS  your blog's address(es), comma separated, e.g.
                         https://example.com,https://www.example.com,https://you.micro.blog
   4. Optional: add Secret LB_TOKEN = your ListenBrainz user token (listenbrainz.org/settings).
      Sent as "Authorization: Token ..." to ListenBrainz. Needed for cover art of plays
      ListenBrainz hasn't matched to MusicBrainz yet (its lookup endpoint requires a token).
   5. Recommended: Storage & Databases > KV > Create a namespace (e.g. my-listening), then
      Worker > Settings > Bindings > Add > KV namespace, variable name ART. The Worker keeps
      the last good ListenBrainz answers and cover lookups there, so visitors get an instant
      answer even when ListenBrainz is slow (it refreshes in the background). Without it the
      Worker still works, but often has to wait on ListenBrainz.
   6. Copy the Worker URL (https://my-listening.<you>.workers.dev) into the theme's
      plug-in setting "Listening: proxy URL".
   7. Optional: latest workout for the landing page, see README-activity.md.

   Only GET requests for one user's playing-now, listens and stats are passed through,
   plus /art (below), which serves small Cover Art Archive images, and /activity/latest
   (at the end of this file), the newest workout from intervals.icu for the home page. */

/* set from the Worker's variables on each request (see setup step 3) */
let USER = '';
let ALLOWED_ORIGINS = [];
let ROUTES = [];
function configure(env) {
  const user = String((env && env.LB_USER) || '').trim();
  const origins = String((env && env.ALLOWED_ORIGINS) || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (user === USER && origins.join() === ALLOWED_ORIGINS.join()) return;
  USER = user;
  ALLOWED_ORIGINS = origins;
  const u = USER.replace(/[^A-Za-z0-9_.-]/g, '');
  ROUTES = u ? [
    // [pattern, seconds an answer counts as fresh, seconds a stale answer may still be served]
    [new RegExp('^/1/user/' + u + '/playing-now$'), 20, 10 * 60],
    [new RegExp('^/1/user/' + u + '/listens$'), 60, 7 * DAY],
    [new RegExp('^/1/stats/user/' + u + '/(artists|recordings|releases)$'), 3600, 30 * DAY],
  ] : [];
}
const UPSTREAM = 'https://api.listenbrainz.org';
const ALLOWED_PARAMS = ['count', 'range', 'min_ts', 'max_ts', 'offset'];
const CAA = 'https://coverartarchive.org';
const UA = 'theme-1917-listening-proxy/1.0 (+https://github.com/jinscho/theme-1917)';
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YEAR = 365 * 24 * 3600, DAY = 24 * 3600;

/* in-memory cache: the Cache API does nothing on workers.dev, so keep recent answers per isolate */
const memo = new Map();

function cors(origin) {
  const ok = ALLOWED_ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : (ALLOWED_ORIGINS[0] || 'null'),
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
}

export default {
  async fetch(request, env, ctx) {
    configure(env);
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors(origin) });

    const url = new URL(request.url);
    if (url.pathname === '/art') return art(url, env, ctx, origin);
    if (url.pathname === '/activity/latest') return latestActivity(env, ctx, origin);
    const route = ROUTES.find(([re]) => re.test(url.pathname));
    if (!route) return new Response('Not found', { status: 404, headers: cors(origin) });
    const ttl = route[1], maxStale = route[2];

    const q = new URLSearchParams();
    for (const k of ALLOWED_PARAMS) if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k).slice(0, 32));
    const target = UPSTREAM + url.pathname + (q.toString() ? '?' + q : '');

    /* 1. fresh copy in this isolate's memory */
    const hit = memo.get(target);
    if (hit && Date.now() - hit.t < ttl * 1000) return reply(hit.status, hit.body, ttl, origin, 'HIT');

    /* 2. stale-while-revalidate: ListenBrainz can take 5-25 s to answer, so if there's a
          recent-enough last good answer (this isolate's memory, else the ART KV namespace),
          serve it right away and refresh from ListenBrainz in the background. */
    let stale = hit;
    if (!stale && env && env.ART) stale = await env.ART.get(kvData(target), 'json').catch(() => null);
    if (stale && Date.now() - stale.t < maxStale * 1000) {
      ctx.waitUntil(refresh(target, ttl, env).catch(() => {}));
      return reply(stale.status, stale.body, 15, origin, 'STALE');
    }

    /* 3. nothing usable yet: wait for ListenBrainz */
    const fresh = await refresh(target, ttl, env).catch(() => null);
    if (fresh) return reply(fresh.status, fresh.body, ttl, origin, 'MISS');
    /* ListenBrainz is down: an old list beats nothing, but an old "now playing" would be wrong */
    if (stale && maxStale > 3600) return reply(stale.status, stale.body, 15, origin, 'STALE');
    return new Response('Upstream unavailable', { status: 502, headers: cors(origin) });
  },
};

/* One ListenBrainz read per URL at a time per isolate; good answers go to memory, and to KV
   (if bound) at most every 5 minutes per URL so the free plan's 1,000 writes a day are plenty. */
const inflight = new Map();
const KV_EVERY = 5 * 60 * 1000;
function kvData(target) { return 'lb|' + target.slice(UPSTREAM.length); }
function refresh(target, ttl, env) {
  if (inflight.has(target)) return inflight.get(target);
  const p = (async () => {
    const headers = { 'User-Agent': UA, 'Accept': 'application/json' };
    if (env && env.LB_TOKEN) headers.Authorization = 'Token ' + env.LB_TOKEN;
    const res = await fetch(target, { headers, signal: AbortSignal.timeout(25000) });
    const type = res.headers.get('Content-Type') || '';
    /* bot check page, overload or rate limit: not an answer worth keeping */
    if ((res.status === 200 && !type.includes('json')) || res.status >= 500 || res.status === 429) {
      throw new Error('upstream ' + res.status);
    }
    const body = res.status === 204 ? '' : await res.text();
    const entry = { status: res.status, body, t: Date.now() };
    if (res.status === 200 || res.status === 204) {
      memo.set(target, entry);
      if (memo.size > 200) memo.delete(memo.keys().next().value);
      if (env && env.ART) {
        const k = kvData(target);
        const old = await env.ART.get(k, 'json').catch(() => null);
        if (!old || entry.t - old.t > KV_EVERY) await env.ART.put(k, JSON.stringify(entry), { expirationTtl: 31 * DAY }).catch(() => {});
      }
    }
    return entry;
  })();
  inflight.set(target, p);
  p.finally(() => inflight.delete(target)).catch(() => {});
  return p;
}

function reply(status, body, ttl, origin, state) {
  const h = cors(origin);
  if (status !== 204) h['Content-Type'] = 'application/json; charset=utf-8';
  h['Cache-Control'] = 'public, max-age=' + Math.min(ttl, 60);
  h['X-Listening-Cache'] = state;
  return new Response(status === 204 ? null : body, { status, headers: h });
}

/* ---------- /art: album covers, small and cached ----------
   /art?rel=<release MBID>&caa=<image id>&s=250   a cover ListenBrainz already matched
   /art?rel=<release MBID>&s=250                  that release's front cover
   /art?artist=..&track=..&release=..&s=250       a play ListenBrainz hasn't matched yet:
                                                  looked up with ListenBrainz's mapper
   Answers the image itself (or 404, which the theme shows as the ♪ tile). Browsers keep a
   found cover for a year, and Cloudflare keeps the Cover Art Archive answer too, so
   Cover Art Archive's slow redirects are paid once, not on every page view. */
async function art(url, env, ctx, origin) {
  const p = url.searchParams;
  const size = p.get('s') === '500' ? '500' : '250';
  let rel = p.get('rel') || '', caa = p.get('caa') || '', rg = '';
  if (rel && !MBID.test(rel)) return notFound(origin);
  if (caa && !/^\d{1,15}$/.test(caa)) return notFound(origin);
  if (!rel) {
    const artist = (p.get('artist') || '').slice(0, 200), track = (p.get('track') || '').slice(0, 200);
    if (!artist || !track) return notFound(origin);
    const found = await lookup(artist, track, (p.get('release') || '').slice(0, 200), env, ctx);
    if (!found) return notFound(origin);
    ({ rel, caa, rg } = found);
  }
  const tries = [];
  if (rel && caa) tries.push(CAA + '/release/' + rel + '/' + caa + '-' + size + '.jpg');
  if (rel) tries.push(CAA + '/release/' + rel + '/front-' + size);
  if (rg) tries.push(CAA + '/release-group/' + rg + '/front-' + size);
  for (const src of tries) {
    const img = await cover(src, env, ctx);
    if (img) return img;
  }
  return notFound(origin);
}

/* One cover: Cloudflare's cache, then KV, then Cover Art Archive. null when there's none. */
async function cover(src, env, ctx) {
  const kvKey = 'img:' + src.slice(CAA.length);
  if (env && env.ART) {
    const hit = await env.ART.getWithMetadata(kvKey, 'arrayBuffer');
    if (hit && hit.value) return image(hit.value, (hit.metadata && hit.metadata.type) || 'image/jpeg', 'KV');
  }
  let res;
  try {
    res = await fetch(src, { headers: { 'User-Agent': UA }, redirect: 'follow', cf: { cacheTtl: YEAR, cacheEverything: true } });
  } catch (e) { return null; }
  const type = res.headers.get('Content-Type') || '';
  if (!res.ok || !type.startsWith('image/')) return null;
  const body = await res.arrayBuffer();
  if (env && env.ART && body.byteLength < 1e6) ctx.waitUntil(env.ART.put(kvKey, body, { metadata: { type } }).catch(() => {}));
  return image(body, type, 'MISS');
}

/* ListenBrainz's mapper: artist + track (+ album) -> release with cover art. Needs LB_TOKEN.
   Answers are kept (memory, and KV if bound): found for a year, not found for a week. */
async function lookup(artist, track, release, env, ctx) {
  if (!env || !env.LB_TOKEN) return null;
  const k = 'map:' + [artist, track, release].join('\u0001').toLowerCase();
  const m = memo.get(k);
  if (m && Date.now() - m.t < (m.v ? YEAR : 7 * DAY) * 1000) return m.v;
  if (env.ART) {
    const kv = await env.ART.get(k, 'json');
    if (kv) { memo.set(k, kv); if (Date.now() - kv.t < (kv.v ? YEAR : 7 * DAY) * 1000) return kv.v; }
  }
  const q = new URLSearchParams({ artist_name: artist, recording_name: track, metadata: 'true', inc: 'release' });
  if (release) q.set('release_name', release);
  let j;
  try {
    const res = await fetch(UPSTREAM + '/1/metadata/lookup/?' + q, {
      headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Authorization': 'Token ' + env.LB_TOKEN },
    });
    if (!res.ok || !(res.headers.get('Content-Type') || '').includes('json')) return null;  /* don't remember errors */
    j = await res.json();
  } catch (e) { return null; }
  const r = (j && ((j.metadata && j.metadata.release) || j.release)) || {};
  let v = null;
  if (j && MBID.test(j.release_mbid || '')) {
    v = {
      rel: MBID.test(r.caa_release_mbid || '') ? r.caa_release_mbid : j.release_mbid,
      caa: r.caa_id ? String(r.caa_id) : '',
      rg: MBID.test(r.release_group_mbid || '') ? r.release_group_mbid : '',
    };
  }
  const entry = { v, t: Date.now() };
  memo.set(k, entry);
  if (memo.size > 500) memo.delete(memo.keys().next().value);
  if (env.ART) ctx.waitUntil(env.ART.put(k, JSON.stringify(entry), { expirationTtl: v ? YEAR : 7 * DAY }).catch(() => {}));
  return v;
}

function image(body, type, state) {
  return new Response(body, { status: 200, headers: {
    'Content-Type': type,
    'Cache-Control': 'public, max-age=' + YEAR + ', immutable',
    'Access-Control-Allow-Origin': '*',
    'X-Listening-Cache': state,
  } });
}
function notFound(origin) {
  const h = cors(origin);
  h['Cache-Control'] = 'public, max-age=' + DAY;
  return new Response('No cover', { status: 404, headers: h });
}

/* ---------- /activity/latest: the newest workout, for the home page ----------
   COROS syncs to intervals.icu (free); the Worker reads intervals.icu with your personal
   API key and passes on only: name, sport, start time, distance and moving time.
   Never maps, routes, locations, heart rate or anything else.
   Answer: {"activity":{name, sport, start, distance_m, moving_s}} or {"activity":null}.

   Setup (details in worker/README-activity.md): intervals.icu > Settings > connect COROS;
   same page > Developer Settings > API key. Worker > Settings > Variables and Secrets >
   Secret INTERVALS_API_KEY = that key. */

const INTERVALS = 'https://intervals.icu/api/v1';
const ACTIVITY_TTL = 600;          // ask intervals.icu at most every 10 minutes

async function latestActivity(env, ctx, origin) {
  if (!env || !env.INTERVALS_API_KEY) return json({ error: 'not configured' }, 503, origin, 60);
  const m = memo.get('activity:latest');
  if (m && Date.now() - m.t < ACTIVITY_TTL * 1000) return json(m.v, 200, origin, 300, 'HIT');

  /* the last 45 days, newest first */
  const day = d => d.toISOString().slice(0, 10);
  const now = new Date();
  const q = new URLSearchParams({ oldest: day(new Date(now - 45 * 864e5)), newest: day(new Date(+now + 864e5)) });
  let list;
  try {
    const res = await fetch(INTERVALS + '/athlete/0/activities?' + q, {
      headers: { Authorization: 'Basic ' + btoa('API_KEY:' + env.INTERVALS_API_KEY), Accept: 'application/json', 'User-Agent': UA },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    list = await res.json();
  } catch (e) {
    return m ? json(m.v, 200, origin, 60, 'STALE') : json({ error: 'intervals.icu unreachable' }, 502, origin, 60);
  }
  const when = a => Date.parse(a.start_date || ((a.start_date_local || '') + 'Z')) || 0;
  /* skip Strava stubs (intervals.icu may not pass Strava data on) and anything without a sport */
  const a = (Array.isArray(list) ? list : [])
    .filter(x => x && x.type && String(x.source || '').toUpperCase() !== 'STRAVA')
    .sort((x, y) => when(y) - when(x))[0];
  const v = { activity: a ? {
    name: String(a.name || '').slice(0, 120),
    sport: String(a.type),
    /* UTC instant when intervals.icu gives one; otherwise the local wall time, no zone */
    start: String(a.start_date || a.start_date_local || ''),
    distance_m: Math.round(Number(a.distance) || 0),
    moving_s: Math.round(Number(a.moving_time) || 0),
  } : null };
  memo.set('activity:latest', { v, t: Date.now() });
  return json(v, 200, origin, 300, 'MISS');
}

function json(obj, status, origin, maxAge, state) {
  const h = cors(origin);
  h['Content-Type'] = 'application/json; charset=utf-8';
  h['Cache-Control'] = 'public, max-age=' + maxAge;
  if (state) h['X-Activity-Cache'] = state;
  return new Response(JSON.stringify(obj), { status, headers: h });
}
