/* 1917 theme: the landing page's live parts.
   1. Dates: "Today" / "Yesterday" by the visitor's own calendar day; older dates keep the
      text Hugo wrote (Micro.blog builds the page when you post, not when someone visits).
   2. Listening: what's playing and the last few plays, from ListenBrainz (through the
      listening proxy when one is set). The last plays seen are kept in this browser
      (localStorage "1917-home-listening", up to 7 days) and shown at once on the next
      visit, then replaced when fresh data arrives. Hidden until there's something to show.
   3. Moving: the newest workout, from <activity API>/activity/latest (the Worker in extras/,
      which reads intervals.icu). Hidden if there's none or it can't be reached.
   Everything fetched goes in with textContent, never as HTML. */
(function () {
  var home = document.querySelector('main.home');
  if (!home) return;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function dayKey(d) { return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  /* "Today", "Yesterday" or '' */
  function relDay(d) {
    var now = new Date();
    if (dayKey(d) === dayKey(now)) return 'Today';
    if (dayKey(d) === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday';
    return '';
  }
  function getJSON(url, ms) {
    var ctl = window.AbortController ? new AbortController() : null;
    var t = ctl && setTimeout(function () { ctl.abort(); }, ms || 8000);
    return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) {
      clearTimeout(t);
      if (r.status === 204) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }, function (e) { clearTimeout(t); throw e; });
  }

  /* ---------- 1. dates ---------- */
  function relabel(root) {
    root.querySelectorAll('time[datetime]').forEach(function (t) {
      var d = new Date(t.getAttribute('datetime'));
      if (isNaN(d)) return;
      var r = relDay(d);
      if (r) t.textContent = r;
    });
  }
  relabel(home);

  /* ---------- 2. listening ---------- */
  var ls = document.getElementById('home-listening');
  if (ls) {
    var proxy = ls.getAttribute('data-lb-api');
    var API = (proxy || 'https://api.listenbrainz.org') + '/1/';
    var u = encodeURIComponent(ls.getAttribute('data-lb-user'));
    var ART = proxy ? proxy + '/art?' : '';
    var artURL = function (m) {
      var map = (m && m.mbid_mapping) || {};
      if (map.caa_id && map.caa_release_mbid) {
        return ART ? ART + 'rel=' + map.caa_release_mbid + '&caa=' + map.caa_id + '&s=250'
          : 'https://coverartarchive.org/release/' + map.caa_release_mbid + '/' + map.caa_id + '-250.jpg';
      }
      if (ART && m && m.artist_name && m.track_name) {
        return ART + 'artist=' + encodeURIComponent(m.artist_name) + '&track=' + encodeURIComponent(m.track_name) +
          (m.release_name ? '&release=' + encodeURIComponent(m.release_name) : '') + '&s=250';
      }
      return '';
    };
    var ago = function (sec) {
      var s = Math.max(0, Date.now() / 1000 - sec);
      if (s < 3600) return Math.max(1, Math.round(s / 60)) + 'm';
      if (s < 86400) return Math.round(s / 3600) + 'h';
      return Math.round(s / 86400) + 'd';
    };
    var row = function (m, when) {
      var li = el('li');
      var art = el('span', 'art');
      art.setAttribute('aria-hidden', 'true');
      art.textContent = '\u266A';
      var src = artURL(m);
      if (src) {
        var img = new Image();
        img.onload = function () { art.textContent = ''; art.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")'; };
        img.src = src;
      }
      var t = el('span', 't');
      t.appendChild(el('b', '', m.track_name || ''));
      t.appendChild(el('span', '', m.artist_name || ''));
      t.title = (m.track_name || '') + (m.artist_name ? ' \u2014 ' + m.artist_name : '');
      var tm = el('time', '', when === 'now' ? 'Now' : ago(when));
      if (when !== 'now') tm.setAttribute('datetime', new Date(when * 1000).toISOString());
      li.appendChild(art); li.appendChild(t); li.appendChild(tm);
      return li;
    };
    var KEY = '1917-home-listening', KEEP = 7 * 86400;
    var label = ls.querySelector('.np-now'), list = ls.querySelector('.plays');
    var show = function (items) {
      label.textContent = '';
      list.textContent = '';
      if (items[0][1] === 'now') {
        var eq = el('span', 'eq');
        eq.setAttribute('aria-hidden', 'true');
        eq.appendChild(el('i')); eq.appendChild(el('i')); eq.appendChild(el('i'));
        label.appendChild(eq);
        label.appendChild(document.createTextNode(' Now playing'));
      } else {
        label.textContent = 'Recently played';
      }
      items.forEach(function (it) { list.appendChild(row(it[0], it[1])); });
      ls.hidden = false;
    };
    /* last visit's plays first: "Now" becomes the time it was seen, since it may have ended */
    try {
      var saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved && saved.u === u && Date.now() / 1000 - saved.t < KEEP && saved.items && saved.items.length) {
        show(saved.items.map(function (it) { return [it[0], it[1] === 'now' ? saved.t : it[1]]; }));
      }
    } catch (e) { /* storage blocked or bad JSON: wait for the network */ }
    var slim = function (m) {
      var map = m.mbid_mapping || {};
      return {
        track_name: m.track_name, artist_name: m.artist_name, release_name: m.release_name,
        mbid_mapping: map.caa_id ? { caa_id: map.caa_id, caa_release_mbid: map.caa_release_mbid } : undefined
      };
    };
    Promise.all([
      getJSON(API + 'user/' + u + '/playing-now', 20000).catch(function () { return null; }),
      getJSON(API + 'user/' + u + '/listens?count=6', 20000).catch(function () { return null; })
    ]).then(function (r) {
      var now = r[0] && r[0].payload && r[0].payload.listens && r[0].payload.listens[0];
      var plays = (r[1] && r[1].payload && r[1].payload.listens) || [];
      var items = [];
      if (now && now.track_metadata) items.push([now.track_metadata, 'now']);
      plays.forEach(function (l) {
        var m = l.track_metadata || {};
        /* the track playing now is usually also the newest listen: show it once */
        if (items.length && items[0][1] === 'now' && items.length === 1 &&
            m.track_name === items[0][0].track_name && m.artist_name === items[0][0].artist_name) return;
        items.push([m, l.listened_at]);
      });
      items = items.slice(0, 5);
      if (!items.length) return; /* nothing new (or unreachable): keep what's shown */
      show(items);
      try {
        localStorage.setItem(KEY, JSON.stringify({
          u: u, t: Math.round(Date.now() / 1000),
          items: items.map(function (it) { return [slim(it[0]), it[1]]; })
        }));
      } catch (e) { /* storage full or blocked */ }
    });
  }

  /* ---------- 3. moving ---------- */
  var mv = document.getElementById('home-moving');
  if (mv) {
    getJSON(mv.getAttribute('data-api') + '/activity/latest').then(function (j) {
      var a = j && j.activity;
      if (!a || !a.start) return;
      /* a start without a zone is the workout's own local time: show it as written */
      var zoned = /(Z|[+-]\d\d:?\d\d)$/.test(a.start);
      var d = new Date(zoned ? a.start : a.start.replace(' ', 'T'));
      if (isNaN(d)) return;
      var nm = mv.querySelector('.act-name');
      nm.textContent = nm.title = a.name || a.sport || 'Workout';
      var when = mv.querySelector('.when');
      when.setAttribute('datetime', zoned ? d.toISOString() : a.start);
      when.textContent = relDay(d) || d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      var mi = (a.distance_m || 0) / 1609.344;
      var dist = mv.querySelector('.act-dist');
      if (mi >= 0.05) { dist.textContent = mi.toFixed(1); dist.appendChild(el('small', '', ' mi')); }
      else dist.parentNode.remove();
      var s = Math.round(a.moving_s || 0), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      mv.querySelector('.act-time').textContent = h ? h + ':' + pad(m) + ':' + pad(sec) : m + ':' + pad(sec);
      mv.hidden = false;
    }).catch(function (e) {
      if (window.console) console.warn('[home] latest activity failed: ' + (e && e.message));
    });
  }
})();
