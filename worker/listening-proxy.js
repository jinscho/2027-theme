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

   5. For cover art of plays ListenBrainz hasn't matched to MusicBrainz yet, the LB_TOKEN
      secret from step 3 is needed (ListenBrainz's lookup endpoint requires a token).
   6. Optional, for a cache that survives restarts: Storage & Databases > KV > Create a
      namespace (e.g. inscho-art), then Worker > Settings > Bindings > Add > KV namespace,
      variable name ART. Without it the Worker still works, it just looks things up again
      more often.

   Only GET requests for one user's playing-now, listens and stats are passed through,
   plus /art (below), which serves small Cover Art Archive images, and /strava/ (at the
   end of this file), which serves the latest public Strava activity for the home page. */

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
const CAA = 'https://coverartarchive.org';
const UA = 'inscho.org-listening/1.0 (+https://inscho.org/listening/)';
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YEAR = 365 * 24 * 3600, DAY = 24 * 3600;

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
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405, headers: cors(origin) });

    const url = new URL(request.url);
    if (url.pathname === '/art') return art(url, env, ctx, origin);
    if (url.pathname.startsWith('/strava/')) return strava(url, env, ctx, origin);
    const route = ROUTES.find(([re]) => re.test(url.pathname));
    if (!route) return new Response('Not found', { status: 404, headers: cors(origin) });
    const ttl = route[1];

    const q = new URLSearchParams();
    for (const k of ALLOWED_PARAMS) if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k).slice(0, 32));
    const target = UPSTREAM + url.pathname + (q.toString() ? '?' + q : '');

    const hit = memo.get(target);
    if (hit && Date.now() - hit.t < ttl * 1000) return reply(hit.status, hit.body, ttl, origin, 'HIT');

    const headers = { 'User-Agent': UA, 'Accept': 'application/json' };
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

/* ---------- /strava/: the latest public Strava activity, for the home page ----------
   GET /strava/latest     {"activity":{name, sport, start, distance_m, moving_s, url}} or
                          {"activity":null}. Only activities visible to Everyone; no map,
                          route or location is ever read or passed on.
   GET /strava/connect?key=<SETUP_KEY>   one-time: sends you to Strava to approve the app
   GET /strava/callback                  Strava sends you back here; the Worker keeps the
                                         tokens in KV and refreshes them by itself.

   Setup (once; details in worker/README-strava.md):
   1. strava.com/settings/api: create an app. Authorization Callback Domain =
      the Worker's host, e.g. inscho-listening.<you>.workers.dev
   2. Worker > Settings > Variables and Secrets: STRAVA_CLIENT_ID (text),
      STRAVA_CLIENT_SECRET (secret), SETUP_KEY (secret: any long random string).
   3. Storage & Databases > KV > Create namespace (e.g. inscho-strava), then Worker >
      Settings > Bindings > KV namespace, variable name STRAVA.
   4. Open https://<worker>/strava/connect?key=<SETUP_KEY> and approve. Done. */

const STRAVA_WEB = 'https://www.strava.com';
/* Strava's API moves to https://api-v3.strava.com from 4 Jan 2027; set the optional
   STRAVA_API variable to switch without editing this file. */
const STRAVA_API_DEFAULT = 'https://www.strava.com/api/v3';
const STRAVA_TTL = 600;            // ask Strava at most every 10 minutes
const STRAVA_SCOPE = 'activity:read';

async function strava(url, env, ctx, origin) {
  if (!env || !env.STRAVA || !env.STRAVA_CLIENT_ID || !env.STRAVA_CLIENT_SECRET) {
    return json({ error: 'strava not configured' }, 503, origin, 60);
  }
  if (url.pathname === '/strava/latest') return stravaLatest(env, ctx, origin);
  if (url.pathname === '/strava/connect') return stravaConnect(url, env);
  if (url.pathname === '/strava/callback') return stravaCallback(url, env);
  return new Response('Not found', { status: 404, headers: cors(origin) });
}

/* The setup key keeps anyone else from linking their own Strava account to this Worker. */
async function stravaConnect(url, env) {
  const key = url.searchParams.get('key') || '';
  if (!env.SETUP_KEY || !(await same(key, env.SETUP_KEY))) return page(403, 'Wrong or missing setup key.');
  const state = crypto.randomUUID();
  await env.STRAVA.put('state:' + state, '1', { expirationTtl: 600 });
  const q = new URLSearchParams({
    client_id: env.STRAVA_CLIENT_ID,
    redirect_uri: url.origin + '/strava/callback',
    response_type: 'code',
    approval_prompt: 'force',
    scope: STRAVA_SCOPE,
    state,
  });
  return Response.redirect(STRAVA_WEB + '/oauth/authorize?' + q, 302);
}

async function stravaCallback(url, env) {
  const p = url.searchParams, state = p.get('state') || '';
  if (p.get('error')) return page(400, 'Strava said: ' + p.get('error') + '. Nothing was saved.');
  if (!state || !(await env.STRAVA.get('state:' + state))) return page(400, 'This link has expired. Start again from /strava/connect.');
  await env.STRAVA.delete('state:' + state);
  if (!(p.get('scope') || '').split(/[ ,]/).includes(STRAVA_SCOPE)) {
    return page(400, 'Please leave "View data about your activities" ticked on Strava\u2019s screen. Start again from /strava/connect.');
  }
  const t = await tokenCall(env, { grant_type: 'authorization_code', code: p.get('code') || '' });
  if (!t) return page(502, 'Strava didn\u2019t accept the code. Start again from /strava/connect.');
  await env.STRAVA.delete('latest');
  return page(200, 'Connected' + (t.athlete && t.athlete.firstname ? ' as ' + t.athlete.firstname : '') + '. The home page can now show your latest public activity.');
}

/* POST /oauth/token, then keep the newest refresh token: Strava retires the old one at once. */
async function tokenCall(env, params) {
  let res;
  try {
    res = await fetch(STRAVA_WEB + '/oauth/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
      body: new URLSearchParams(Object.assign({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET }, params)),
    });
  } catch (e) { return null; }
  if (!res.ok) return null;
  const t = await res.json();
  if (!t.access_token || !t.refresh_token) return null;
  await env.STRAVA.put('tokens', JSON.stringify({ access: t.access_token, refresh: t.refresh_token, expires: t.expires_at }));
  return t;
}

async function accessToken(env) {
  const tok = await env.STRAVA.get('tokens', 'json');
  if (!tok) return null;
  if (tok.expires - Date.now() / 1000 > 300) return tok.access;
  const t = await tokenCall(env, { grant_type: 'refresh_token', refresh_token: tok.refresh });
  return t ? t.access_token : null;
}

async function stravaLatest(env, ctx, origin) {
  const m = memo.get('strava:latest');
  if (m && Date.now() - m.t < STRAVA_TTL * 1000) return json(m.v, 200, origin, 300, 'HIT');
  const kv = await env.STRAVA.get('latest', 'json');
  if (kv && Date.now() - kv.t < STRAVA_TTL * 1000) { memo.set('strava:latest', kv); return json(kv.v, 200, origin, 300, 'KV'); }

  const stale = (kv || m) ? (kv || m).v : null;
  const token = await accessToken(env);
  if (!token) return stale ? json(stale, 200, origin, 60, 'STALE') : json({ error: 'not connected' }, 503, origin, 60);
  let list;
  try {
    const res = await fetch((env.STRAVA_API || STRAVA_API_DEFAULT) + '/athlete/activities?per_page=10', {
      headers: { Authorization: 'Bearer ' + token, 'User-Agent': UA, Accept: 'application/json' },
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    list = await res.json();
  } catch (e) {
    return stale ? json(stale, 200, origin, 60, 'STALE') : json({ error: 'strava unreachable' }, 502, origin, 60);
  }
  /* newest first; skip anything not visible to everyone */
  const a = (Array.isArray(list) ? list : []).find(x => x && !x.private && (x.visibility || 'everyone') === 'everyone');
  const v = { activity: a ? {
    name: String(a.name || '').slice(0, 120),
    sport: String(a.sport_type || a.type || ''),
    start: String(a.start_date || ''),            // UTC instant; the browser shows it in the visitor's time zone
    distance_m: Math.round(Number(a.distance) || 0),
    moving_s: Math.round(Number(a.moving_time) || 0),
    url: STRAVA_WEB + '/activities/' + (a.id_str || a.id),
  } : null };
  const entry = { v, t: Date.now() };
  memo.set('strava:latest', entry);
  ctx.waitUntil(env.STRAVA.put('latest', JSON.stringify(entry)).catch(() => {}));
  return json(v, 200, origin, 300, 'MISS');
}

function json(obj, status, origin, maxAge, state) {
  const h = cors(origin);
  h['Content-Type'] = 'application/json; charset=utf-8';
  h['Cache-Control'] = 'public, max-age=' + maxAge;
  if (state) h['X-Strava-Cache'] = state;
  return new Response(JSON.stringify(obj), { status, headers: h });
}
function page(status, text) {
  const esc = text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return new Response('<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Strava</title><p style="font:1.1rem/1.5 system-ui;margin:3rem auto;max-width:32rem;padding:0 1rem">' + esc + '</p>',
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
/* constant-time compare for the setup key */
async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([a, b].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  const u = new Uint8Array(x), w = new Uint8Array(y);
  let d = 0;
  for (let i = 0; i < u.length; i++) d |= u[i] ^ w[i];
  return d === 0;
}
