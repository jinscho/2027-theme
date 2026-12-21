/* 1917 theme: replies, likes and reposts under a post.
   One list, each reply tagged with where it came from: Bluesky, Micro.blog, Fediverse or Web.

   Replies:  Micro.blog's conversation feed (JSON), which already gathers Micro.blog replies,
             webmentions and, when the blog's "get replies" settings are on, Bluesky and
             Mastodon replies.
   Fallback: if that feed can't be read from the browser, Bluesky replies still come straight
             from Bluesky's public API, and the rest are skipped.
   Counts:   likes and reposts from Bluesky's public API, using the post's hidden
             u-syndication link (the crosspost). Micro.blog writes that link as an
             at:// address; a bsky.app link works too.
   No login, no API key, nothing secret in the page. Reply text is inserted as plain text only
   (never HTML). If every request fails, nothing is shown. */
{
  const permalink = (document.querySelector('link[rel="canonical"]') || {}).href || location.href.split('#')[0];
  const article = document.querySelector('article.h-entry');
  const ME = (article && article.dataset.author) || '';   /* Micro.blog username, from the template */
  const syn = [...document.querySelectorAll('.u-syndication')].find(a => /^at:\/\/|bsky\.app\/profile\//.test(a.getAttribute('href')));
  const href = syn ? syn.getAttribute('href') : '';
  const m = href.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/?#]+)/) || href.match(/bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/);
  /* the crosspost's author (a DID from at://, or a handle from a bsky.app link): their own
     replies in the thread get the Author badge */
  const OWNER = m ? m[1] : '';
  const bskyPage = m ? 'https://bsky.app/profile/' + m[1] + '/post/' + m[2] : '';

  const get = (url) => {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 8000);
    return fetch(url, { signal: ctl.signal, headers: { accept: 'application/json' } })
      .then(r => r.ok ? r.json() : Promise.reject());
  };
  const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; } };
  const rkeyOf = (u) => (String(u).split('/').pop() || '');

  /* where a reply came from: Mastodon and other fediverse accounts have user@server
     usernames in Micro.blog's feed; otherwise go by the reply's own address */
  function sourceOf(url, username) {
    if (/@/.test(username || '')) return 'Fediverse';
    try {
      const u = new URL(url), h = u.hostname;
      if (h === 'bsky.app' || h.endsWith('.bsky.app')) return 'Bluesky';
      if (h === 'micro.blog') return 'Micro.blog';
      if (/^\/@[^/]+\/\d+/.test(u.pathname) || /^\/users\/[^/]+\/statuses\//.test(u.pathname) ||
          /^\/(notice|notes|objects)\//.test(u.pathname)) return 'Fediverse';
    } catch (e) {}
    return 'Web';
  }
  /* turn reply HTML into plain paragraphs (no markup survives) */
  function paragraphs(html) {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    for (const x of doc.querySelectorAll('script,style,template,noscript')) x.remove();
    for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');
    const blocks = [...doc.body.querySelectorAll('p')];
    const parts = blocks.length ? blocks.map(p => p.textContent) : [doc.body.textContent];
    return parts.map(t => t.trim()).filter(Boolean);
  }

  const fromMicroblog = get('https://micro.blog/conversation.js?format=jsonfeed&url=' + encodeURIComponent(permalink))
    .then(feed => (feed.items || []).map(i => ({
      id: i.id, url: safeUrl(i.url), date: i.date_published,
      name: (i.author && i.author.name) || (i.author && i.author._microblog && i.author._microblog.username) || 'Someone',
      avatar: safeUrl(i.author && i.author.avatar),
      mine: !!(i.author && ((ME && i.author._microblog && i.author._microblog.username === ME) ||
        (safeUrl(i.author.url) && new URL(i.author.url).hostname.replace(/^www\./, '') === location.hostname.replace(/^www\./, '')))),
      paras: paragraphs(i.content_html),
      source: sourceOf(i.url, i.author && i.author._microblog && i.author._microblog.username),
    })));

  const fromBluesky = m
    ? get('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?depth=10&parentHeight=0&uri=' +
        encodeURIComponent('at://' + m[1] + '/app.bsky.feed.post/' + m[2]))
    : Promise.reject();

  Promise.allSettled([fromMicroblog, fromBluesky]).then(([mb, bs]) => {
    const items = mb.status === 'fulfilled' ? mb.value.filter(i => i.paras.length) : [];
    const thread = bs.status === 'fulfilled' ? bs.value.thread : null;
    const post = thread && thread.post;

    /* A long post crossposts to Bluesky as a thread: the root plus the author's own replies
       that continue it. Those parts repeat the post, so they are not replies. Walk that chain;
       replies from others to any part of it count as replies to the post. */
    const isPost = (r) => r && r.$type === 'app.bsky.feed.defs#threadViewPost' && r.post && r.post.record;
    const rootDid = post && post.author && post.author.did;
    const parts = new Set(), direct = [];
    (function walk(node) {
      for (const r of node.replies || []) {
        if (!isPost(r)) continue;
        if (r.post.author.did === rootDid) { parts.add(rkeyOf(r.post.uri)); walk(r); }
        else direct.push(r);
      }
    })(thread || {});
    for (let i = items.length - 1; i >= 0; i--) if (items[i].source === 'Bluesky' && parts.has(rkeyOf(items[i].url))) items.splice(i, 1);

    /* add Bluesky replies Micro.blog didn't have (or all of them, if its feed was unreadable) */
    const seen = new Set(items.filter(i => i.source === 'Bluesky').map(i => rkeyOf(i.url)));
    for (const r of direct) {
      if (r.$type !== 'app.bsky.feed.defs#threadViewPost' || !r.post || !r.post.record || !r.post.record.text) continue;
      if (seen.has(rkeyOf(r.post.uri))) continue;
      const a = r.post.author;
      items.push({
        id: r.post.uri, url: 'https://bsky.app/profile/' + a.handle + '/post/' + rkeyOf(r.post.uri),
        date: r.post.record.createdAt, name: a.displayName || a.handle, avatar: safeUrl(a.avatar),
        mine: !!OWNER && (a.did === OWNER || a.handle === OWNER), paras: r.post.record.text.split(/\n{2,}/).map(t => t.trim()).filter(Boolean),
        source: 'Bluesky',
      });
    }
    items.sort((a, b) => new Date(a.date) - new Date(b.date));
    const likes = (post && post.likeCount) || 0, reposts = (post && post.repostCount) || 0;
    if (!items.length && !likes && !reposts) return;

    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const plural = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
    const initials = (n) => n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';

    const sec = el('section', 'replies');
    sec.setAttribute('aria-labelledby', 'replies-h');
    const h = el('h2', null, 'Replies & Likes'); h.id = 'replies-h'; sec.append(h);

    if (likes || reposts) {
      const bits = [];
      if (likes) bits.push(plural(likes, 'like', 'likes'));
      if (reposts) bits.push(plural(reposts, 'repost', 'reposts'));
      const p = el('p', 'likes');
      p.append(bits.join(' · ') + ' on ');
      const a = el('a', null, 'Bluesky'); a.href = bskyPage; p.append(a);
      sec.append(p);
    }
    if (items.length) {
      const ol = el('ol');
      for (const it of items) {
        const li = el('li', 'reply');
        const av = el('span', 'avatar'); av.setAttribute('aria-hidden', 'true');
        const fallback = () => { av.textContent = initials(it.name); };
        if (it.avatar) {
          const img = new Image(40, 40);
          img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.src = it.avatar;
          img.addEventListener('error', () => { img.remove(); fallback(); });
          av.append(img);
        } else fallback();
        li.append(av);
        const body = el('div'), who = el('p', 'who');
        who.append(el('b', null, it.name));
        if (it.mine) who.append(' ', el('span', 'src me', 'Author'));
        if (it.date) {
          const when = el('a', 'when', new Date(it.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }));
          if (it.url) when.href = it.url;
          who.append(when);
        }
        const src = el(it.url ? 'a' : 'span', 'src', it.source);
        if (it.url) { src.href = it.url; src.setAttribute('aria-label', 'View this reply on ' + it.source); }
        who.append(' ', src);
        body.append(who);
        for (const t of it.paras) body.append(el('p', 'reply-text', t));
        li.append(body);
        ol.append(li);
      }
      sec.append(ol);
    }
    (document.querySelector('.thanks') || document.querySelector('.e-content')).after(sec);
  });
}
