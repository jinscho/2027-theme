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
   Reply box: shown when the blog has Design > "Add reply text box on post page" on. The setting
             isn't in the JSON feed, only in Micro.blog's plain conversation.js, so that file is
             read as text (never run) for its sign-in links, and the form is built here.
             Signing in and posting both happen on micro.blog. Coming back from sign-in, the
             address ends in #microblog_reply=<one-time token>&username=<name>.
   No API key, nothing secret in the page. Reply text is inserted as plain text only
   (never HTML). If every request fails, nothing is shown. */
{
  /* back from sign-in: keep the token for the form and take it out of the address bar */
  const back = new URLSearchParams(location.hash.slice(1));
  const token = /^[a-f0-9]{32}$/.test(back.get('microblog_reply') || '') ? back.get('microblog_reply') : '';
  const username = (token && back.get('username')) || '';
  if (back.has('microblog_reply')) history.replaceState(history.state, '', location.pathname + location.search);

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

  const get = (url, as = 'json') => {
    const ctl = new AbortController();
    setTimeout(() => ctl.abort(), 8000);
    return fetch(url, { signal: ctl.signal, headers: { accept: as === 'json' ? 'application/json' : '*/*' } })
      .then(r => r.ok ? r[as]() : Promise.reject());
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

  const conversation = 'https://micro.blog/conversation.js?url=' + encodeURIComponent(permalink);
  const fromMicroblog = get(conversation + '&format=jsonfeed')
    .then(feed => ({ page: safeUrl(feed.home_page_url), items: (feed.items || []).map(i => ({
      id: i.id, url: safeUrl(i.url), date: i.date_published,
      name: (i.author && i.author.name) || (i.author && i.author._microblog && i.author._microblog.username) || 'Someone',
      avatar: safeUrl(i.author && i.author.avatar),
      mine: !!(i.author && ((ME && i.author._microblog && i.author._microblog.username === ME) ||
        (safeUrl(i.author.url) && new URL(i.author.url).hostname.replace(/^www\./, '') === location.hostname.replace(/^www\./, '')))),
      paras: paragraphs(i.content_html),
      source: sourceOf(i.url, i.author && i.author._microblog && i.author._microblog.username),
    })) }));

  /* null when the blog's reply box is off. Only the part after the form's own tag is read, so
     links inside replies can't pass for sign-in links. */
  const fromReplyBox = get(conversation, 'text').then(js => {
    const at = js.lastIndexOf('class="microblog_reply_form"');
    if (at < 0) return null;
    const ways = [...js.slice(at).matchAll(/<a href="(https:\/\/micro\.blog\/account\/comments\/\d+\/)[a-z]+">([^<]+)<\/a>/g)];
    return { action: ways.length ? ways[0][1] + 'post' : '', ways: ways.map(w => ({ url: w[0].split('"')[1], name: w[2] })) };
  });

  const fromBluesky = m
    ? get('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?depth=10&parentHeight=0&uri=' +
        encodeURIComponent('at://' + m[1] + '/app.bsky.feed.post/' + m[2]))
    : Promise.reject();

  Promise.allSettled([fromMicroblog, fromBluesky, fromReplyBox]).then(([mb, bs, rb]) => {
    const items = mb.status === 'fulfilled' ? mb.value.items.filter(i => i.paras.length) : [];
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
    const box = rb.status === 'fulfilled' ? rb.value : null;
    const page = (mb.status === 'fulfilled' && mb.value.page) || '';   /* the post on micro.blog */
    const canReply = !!box && !!(box.action || page);
    const any = items.length || likes || reposts;
    if (!any && !canReply) return;

    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
    const plural = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
    const initials = (n) => n.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase() || '?';

    const sec = el('section', 'replies');
    sec.setAttribute('aria-labelledby', 'replies-h');
    const h = el('h2', null, any ? 'Replies & Likes' : 'Leave a reply'); h.id = 'replies-h'; sec.append(h);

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

    const form = canReply ? el(username && box.action ? 'form' : 'div', 'reply-box') : null;
    if (form) {
      if (any) form.append(el('h3', null, 'Leave a reply'));
      if (!box.action) {
        /* Micro.blog's form changed and can't be read: link to the conversation instead */
        const a = el('a', 'pill', 'Reply on Micro.blog'); a.href = page; form.append(a);
      } else if (!username) {
        form.append(el('p', 'reply-as', 'Sign in with'));
        const ul = el('ul', 'reply-ways');
        for (const w of box.ways) {
          const li = el('li'), a = el('a', 'pill', w.name);
          a.href = w.url; a.setAttribute('aria-label', 'Sign in with ' + w.name + ' to reply'); li.append(a); ul.append(li);
        }
        form.append(ul);
      } else {
        form.method = 'POST'; form.action = box.action;
        const label = el('label', 'reply-as', 'Replying as @' + username); label.htmlFor = 'reply-text';
        const text = el('textarea'); text.id = 'reply-text'; text.name = 'text'; text.rows = 5; text.required = true;
        const post = el('button', 'pill', 'Post reply'); post.type = 'submit';
        for (const [name, value] of [['token', token], ['username', username]]) {
          const i = el('input'); i.type = 'hidden'; i.name = name; i.value = value; form.append(i);
        }
        form.append(label, text, post);
      }
      sec.append(form);
    }
    (document.querySelector('.thanks') || document.querySelector('.e-content')).after(sec);
    /* just signed in: go straight to the text box */
    if (form && form.elements) { form.scrollIntoView({ block: 'center' }); form.elements.text.focus({ preventScroll: true }); }
  });
}
