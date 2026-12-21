/* 1917 theme: listening data from ListenBrainz (public, keyless API).
   1. The band above the footer: what's playing now, or the last play.
   2. The /listening/ page: top artists, top tracks and recent plays (any page with
      <div id="listening"></div> in its content).
   Everything ListenBrainz returns goes in with textContent, never as HTML.
   If ListenBrainz can't be reached the band shows the last play this browser saw (or stays
   hidden), and the page shows a short note. */
(function () {
  var band = document.getElementById('np');
  if (!band) return;
  var USER = band.getAttribute('data-lb-user');
  /* the optional proxy (worker/listening-proxy.js) mirrors ListenBrainz's paths */
  var API = (band.getAttribute('data-lb-api') || 'https://api.listenbrainz.org') + '/1/';
  var u = encodeURIComponent(USER);

  /* One retry after 2 s, and an 8 s timeout per try: ListenBrainz sometimes answers
     slowly or not at all. Failures are logged so they can be checked in the console. */
  function once(path) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, 8000);
    return fetch(API + path, ctl ? { signal: ctl.signal } : undefined).then(function (r) {
      clearTimeout(t);
      if (r.status === 204) return null;            // stats not calculated yet
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }
  function get(path) {
    return once(path).catch(function (e) {
      return new Promise(function (ok) { setTimeout(ok, 2000); }).then(function () { return once(path); });
    }).catch(function (e) {
      if (window.console) console.warn('[listening] ListenBrainz ' + path.split('?')[0] + ' failed: ' + (e && (e.name === 'AbortError' ? 'timeout' : e.message)));
      throw e;
    });
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  /* Covers. With the proxy (worker/listening-proxy.js) every cover goes through its /art
     route: small images that browsers keep for a year, and a lookup for plays ListenBrainz
     hasn't matched to MusicBrainz yet. Without it, matched covers come straight from the
     Cover Art Archive and unmatched plays keep the ♪ tile. */
  var PROXY = band.getAttribute('data-lb-api') ? API.slice(0, -3) + '/art?' : '';
  function caa(rel, id, size) {
    if (PROXY) return PROXY + 'rel=' + rel + (id ? '&caa=' + id : '') + '&s=' + size;
    return 'https://coverartarchive.org/release/' + rel + '/' + (id ? id + '-' + size + '.jpg' : 'front-' + size);
  }
  /* a cover ListenBrainz already knows: matched listens and stats carry caa_id + caa_release_mbid;
     unmatched listens may carry a release MBID sent by Navidrome */
  function artURL(m, size) {
    var map = (m && m.mbid_mapping) || m || {};
    if (map.caa_id && map.caa_release_mbid) return caa(map.caa_release_mbid, map.caa_id, size);
    var rel = m && m.additional_info && m.additional_info.release_mbid;
    if (rel && /^[0-9a-f-]{36}$/i.test(rel)) return caa(rel, '', size);
    return '';
  }
  /* a cover found by name (proxy only): for plays ListenBrainz hasn't matched */
  function lookupURL(m, size) {
    if (!PROXY || !m || !m.artist_name || !m.track_name) return '';
    return PROXY + 'artist=' + encodeURIComponent(m.artist_name) + '&track=' + encodeURIComponent(m.track_name) +
      (m.release_name ? '&release=' + encodeURIComponent(m.release_name) : '') + '&s=' + size;
  }
  function anyArt(m, size) { return artURL(m, size) || lookupURL(m, size); }
  /* Art is a background image (not <img>) so it never triggers the photo lightbox.
     The image is preloaded first, so a missing cover simply keeps the ♪ tile. */
  function setArt(box, url) {
    box.style.backgroundImage = '';
    box.classList.remove('has-art');
    if (!url) return;
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      box.style.backgroundImage = 'url("' + url.replace(/"/g, '%22') + '")';
      box.classList.add('has-art');
    };
    img.src = url;
  }
  var RTF = window.Intl && Intl.RelativeTimeFormat;
  var rtfLong = RTF ? new RTF('en', { numeric: 'auto' }) : null,
      rtfShort = RTF ? new RTF('en', { numeric: 'auto', style: 'short' }) : null;
  function ago(sec, short) {
    var rtf = short ? rtfShort : rtfLong;
    var d = Date.now() / 1000 - sec, units = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month'], [Infinity, 'year']];
    for (var i = 0, n = d; i < units.length; i++) {
      if (Math.abs(n) < units[i][0]) {
        var v = -Math.round(n);
        return rtf ? rtf.format(v, units[i][1]) : Math.round(n) + ' ' + units[i][1] + 's ago';
      }
      n /= units[i][0];
    }
    return '';
  }
  function key(m) { return ((m.artist_name || '') + '\u0001' + (m.release_name || '')).toLowerCase(); }

  /* ---------- 1. band above the footer ---------- */
  var art = band.querySelector('.np-art'), label = band.querySelector('.np-label'),
      track = band.querySelector('.np-track'), by = band.querySelector('.np-by');
  var shown = '';

  function render(m, playing, when, artUrl) {
    var id = (playing ? 'now' : when) + key(m) + m.track_name;
    if (id === shown) return;
    shown = id;
    label.textContent = '';
    if (playing) {
      var eq = el('span', 'eq');
      eq.setAttribute('aria-hidden', 'true');
      eq.appendChild(el('i')); eq.appendChild(el('i')); eq.appendChild(el('i'));
      label.appendChild(eq);
      label.appendChild(document.createTextNode(' Now playing'));
    } else {
      label.appendChild(document.createTextNode('Last played '));
      var t = el('time', '', '· ' + ago(when));
      t.setAttribute('datetime', new Date(when * 1000).toISOString());
      label.appendChild(t);
    }
    track.textContent = m.track_name || '';
    by.textContent = [m.artist_name, m.release_name].filter(Boolean).join(' · ');
    setArt(art, artUrl);
    band.hidden = false;
    try { localStorage.setItem(NP_KEY, JSON.stringify({ m: m, p: playing, w: when, a: artUrl, t: Date.now() })); } catch (e) {}
  }

  /* Show the last thing this browser saw straight away (if under a day old), then refresh.
     A track that was playing more than 10 minutes ago is shown as last played. */
  var NP_KEY = '1917-np';
  try {
    var c = JSON.parse(localStorage.getItem(NP_KEY));
    if (c && c.m && Date.now() - c.t < 864e5) {
      if (c.p && Date.now() - c.t > 6e5) { c.p = false; c.w = Math.round(c.t / 1000); }
      render(c.m, c.p, c.w, c.a);
    }
  } catch (e) {}

  function refresh() {
    /* each request may fail on its own: now playing alone, or recent plays alone, is enough */
    var failed = {};
    return Promise.all([
      get('user/' + u + '/playing-now').catch(function () { failed.now = 1; return null; }),
      get('user/' + u + '/listens?count=25').catch(function () { failed.recent = 1; return null; })
    ]).then(function (r) {
      if (failed.now && failed.recent) throw new Error('ListenBrainz unreachable');
      var now = r[0] && r[0].payload && r[0].payload.listens && r[0].payload.listens[0];
      var recent = (r[1] && r[1].payload && r[1].payload.listens) || [];
      if (now && now.track_metadata) {
        var m = now.track_metadata, url = artURL(m, 250);
        /* the track playing now isn't matched yet: borrow the cover from an earlier play of the same album */
        if (!url) for (var i = 0; i < recent.length; i++) {
          if (key(recent[i].track_metadata) === key(m)) { url = artURL(recent[i].track_metadata, 250); if (url) break; }
        }
        render(m, true, 0, url || lookupURL(m, 250));
      } else if (recent.length) {
        render(recent[0].track_metadata, false, recent[0].listened_at, anyArt(recent[0].track_metadata, 250));
      }
      return failed.recent ? null : recent;
    });
  }

  /* refresh every 60 s while the tab is visible; after 15 minutes, every 5 minutes */
  var started = Date.now(), timer = null;
  function tick() {
    timer = null;
    if (document.visibilityState !== 'visible') return;   /* resumes on visibilitychange */
    refresh().catch(function () {});
    timer = setTimeout(tick, (Date.now() - started > 15 * 60 * 1000 ? 5 : 1) * 60 * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && !timer) tick();
  });
  var first = refresh().catch(function () { return null; });
  timer = setTimeout(tick, 60 * 1000);

  /* ---------- 2. the /listening/ page ---------- */
  var page = document.getElementById('listening');
  if (!page) return;
  var more = band.querySelector('.np-more');
  if (more) more.hidden = true;   /* no link to the page you're on */
  /* the previous full calendar week (Mon-Sun) and month, so a Monday never shows an empty page.
     (Last year and All time were dropped in 0.3.2: ListenBrainz often fails to return them.) */
  var RANGES = [['week', 'Last week'], ['month', 'Last month']];
  /* Extra links after the range buttons, from the plug-in setting "Listening: year links":
     "2026 = /2026-in-music/, 2025 = /2025-in-music/" (label = address, comma or line separated). */
  var YEARS = (band.getAttribute('data-years') || '').split(/[,\n]/).map(function (x) {
    var i = x.indexOf('=');
    return i > 0 ? [x.slice(0, i).trim(), x.slice(i + 1).trim()] : null;
  }).filter(function (y) { return y && y[0] && /^(\/|https?:\/\/)/.test(y[1]); });
  var profile = 'https://listenbrainz.org/user/' + u + '/';

  var root = el('div', 'lb');
  var seg = el('div', 'lb-range');
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', 'Time range');
  var note = el('p', 'lb-note');
  note.setAttribute('aria-live', 'polite');
  var hA = el('h2', '', 'Top artists'), listA = el('ol', 'lb-tiles');
  var hT = el('h2', '', 'Top tracks'), listT = el('ol', 'rows');
  var hR = el('h2', '', 'Recent plays'), listR = el('ol', 'rows');
  [seg, note, hA, listA, hT, listT, hR, listR].forEach(function (n) { root.appendChild(n); });
  page.textContent = '';
  page.appendChild(root);

  function row(list, rank, artUrl, title, sub, right, rightAttr) {
    var li = el('li');
    if (rank) li.appendChild(el('span', 'lb-rank', rank));
    if (artUrl !== null) { var a = el('span', 'lb-art'); a.setAttribute('aria-hidden', 'true'); li.appendChild(a); setArt(a, artUrl); }
    var main = el('span', 'lb-main');
    main.appendChild(el('b', '', title));
    if (sub) main.appendChild(el('span', '', sub));
    li.appendChild(main);
    var r = el(rightAttr ? 'time' : 'span', 'lb-count', right);
    if (rightAttr) r.setAttribute('datetime', rightAttr);
    li.appendChild(r);
    list.appendChild(li);
    return li;
  }
  function empty(list, text) { list.textContent = ''; var li = el('li', 'lb-empty', text); list.appendChild(li); }
  function plays(n) { return n === 1 ? '1 play' : n.toLocaleString('en-US') + ' plays'; }
  function fail() {
    note.textContent = 'Couldn’t reach ListenBrainz just now. ';
    var a = el('a', '', 'See my listening there instead.');
    a.href = profile;
    note.appendChild(a);
  }

  /* Artist photos: MusicBrainz artist IDs -> Wikidata (P434) -> Wikimedia Commons image (P18).
     One query for all artists; answers are kept in localStorage for 30 days. */
  var PHOTO_KEY = '1917-artist-photos', MONTH = 30 * 24 * 3600 * 1000;
  function photoCache() { try { return JSON.parse(localStorage.getItem(PHOTO_KEY)) || {}; } catch (e) { return {}; } }
  function artistPhotos(ids) {
    var cache = photoCache(), out = {}, need = [];
    ids.forEach(function (id) {
      var c = cache[id];
      if (c && Date.now() - c.t < MONTH) out[id] = c.u; else if (/^[0-9a-f-]{36}$/i.test(id)) need.push(id);
    });
    if (!need.length) return Promise.resolve(out);
    var q = 'SELECT ?mbid ?img WHERE { VALUES ?mbid { ' + need.map(function (id) { return '"' + id + '"'; }).join(' ') +
            ' } ?a wdt:P434 ?mbid . OPTIONAL { ?a wdt:P18 ?img } }';
    return fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q))
      .then(function (r) { if (!r.ok) throw new Error('Wikidata ' + r.status); return r.json(); })
      .then(function (j) {
        need.forEach(function (id) { out[id] = ''; });
        j.results.bindings.forEach(function (b) {
          var id = b.mbid.value, img = b.img && b.img.value;
          if (img && !out[id] && /^https?:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\//.test(img)) {
            out[id] = img.replace(/^http:/, 'https:') + '?width=320';
          }
        });
        need.forEach(function (id) { cache[id] = { u: out[id], t: Date.now() }; });
        try { localStorage.setItem(PHOTO_KEY, JSON.stringify(cache)); } catch (e) {}
        return out;
      })
      .catch(function () { return out; });
  }

  var current = 'week', seq = 0;
  function load(range) {
    current = range;
    var mine = ++seq;
    seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.value === range)); });
    note.textContent = 'Loading…';
    Promise.all([
      get('stats/user/' + u + '/artists?range=' + range + '&count=5'),
      get('stats/user/' + u + '/recordings?range=' + range + '&count=100'),
      get('stats/user/' + u + '/releases?range=' + range + '&count=100').catch(function () { return null; })
    ]).then(function (r) {
      if (mine !== seq) return;
      var A = r[0] && r[0].payload, T = r[1] && r[1].payload;
      listA.textContent = ''; listT.textContent = '';
      if (!A || !A.artists || !A.artists.length) empty(listA, 'No stats for this period yet. ListenBrainz updates them about once a day.');
      else {
        /* fallback picture: the cover of that artist's most-played album in this period */
        var covers = {}, rel = (r[2] && r[2].payload && r[2].payload.releases) || [];
        rel.forEach(function (x) { var k = (x.artist_name || '').toLowerCase(), c = artURL(x, 500); if (c && !covers[k]) covers[k] = c; });
        /* no matched album: look up the cover of that artist's most-played track */
        ((T && T.recordings) || []).forEach(function (x) { var k = (x.artist_name || '').toLowerCase(), c = lookupURL(x, 500); if (c && !covers[k]) covers[k] = c; });
        /* Wikidata photo first (cached for 30 days, so usually instant), else the cover:
           each tile loads one picture, not a cover and then a photo */
        var tiles = A.artists.map(function (x, i) {
          var li = el('li', 'lb-tile'), box = el('span', 'lb-art lb-photo');
          box.setAttribute('aria-hidden', 'true');
          li.appendChild(box);
          li.appendChild(el('span', 'lb-tile-rank', String(i + 1)));
          li.appendChild(el('b', '', x.artist_name));
          li.appendChild(el('span', 'lb-tile-n', plays(x.listen_count)));
          listA.appendChild(li);
          return { box: box, id: x.artist_mbid, cover: covers[(x.artist_name || '').toLowerCase()] || '' };
        });
        artistPhotos(tiles.map(function (t) { return t.id; }).filter(Boolean)).then(function (found) {
          if (mine !== seq) return;
          tiles.forEach(function (t) { setArt(t.box, (t.id && found[t.id]) || t.cover); });
        });
      }
      if (!T || !T.recordings || !T.recordings.length) empty(listT, 'No stats for this period yet.');
      else T.recordings.slice(0, 10).forEach(function (x, i) { row(listT, String(i + 1), anyArt(x, 250), x.track_name, x.artist_name, plays(x.listen_count)); });
      note.textContent = '';
    }).catch(function () { if (mine === seq) fail(); });
  }
  RANGES.forEach(function (r) {
    var b = el('button', '', r[1]);
    b.type = 'button';
    b.value = r[0];
    b.addEventListener('click', function () { if (current !== b.value || !listA.firstChild) load(b.value); });
    seg.appendChild(b);
  });
  /* styled like the range buttons, but a link: it opens that year's Year in Music page */
  YEARS.forEach(function (y) {
    var a = el('a', 'lb-year', y[0]);
    a.href = y[1];
    a.setAttribute('aria-label', y[0] + ' listening');
    seg.appendChild(a);
  });
  load(current);

  first.then(function (recent) {
    listR.textContent = '';
    if (!recent) { empty(listR, 'Couldn’t load recent plays.'); return; }
    if (!recent.length) { empty(listR, 'Nothing played yet.'); return; }
    recent.slice(0, 10).forEach(function (l) {
      var m = l.track_metadata;
      row(listR, '', anyArt(m, 250), m.track_name, m.artist_name, ago(l.listened_at, true), new Date(l.listened_at * 1000).toISOString());
    });
  });
})();
