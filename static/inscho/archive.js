/* Inscho.org theme: Archive page.
   1. Category and Year dropdowns filter the list together (every post is already on the page).
      ?category=Music&year=2017 preselects them, so old category links can point here.
   2. Search reads Micro.blog's /archive/index.json once, then matches titles and full text.
      Results appear under the search box and push the page down, as before. ?q= runs a search
      on load (the 404 page's search box sends people here). Results are built as text only. */
{
  const $ = (id) => document.getElementById(id);
  const cat = $('cat-select'), yr = $('year-select'), status = $('filter-status'), empty = $('no-match');
  const rows = [...document.querySelectorAll('.h-feed .rows li')];
  const secs = [...document.querySelectorAll('.h-feed .year')];
  const params = new URLSearchParams(location.search);

  function apply() {
    const c = cat ? cat.value : '', y = yr ? yr.value : '';
    let n = 0;
    for (const li of rows) {
      const show = (!c || li.dataset.cats.split('|').includes(c)) && (!y || li.dataset.year === y);
      li.hidden = !show; if (show) n++;
    }
    for (const s of secs) {
      const v = s.querySelectorAll('li:not([hidden])').length;
      s.hidden = !v;
      s.querySelector('h2 span').textContent = v + (v === 1 ? ' post' : ' posts');
    }
    empty.hidden = n > 0;
    status.textContent = (c || y) ? n + ' ' + (c ? c + ' ' : '') + (n === 1 ? 'post' : 'posts') + (y ? ' from ' + y : '') : '';
  }
  for (const [sel, key] of [[cat, 'category'], [yr, 'year']]) {
    if (!sel) continue;
    const v = params.get(key);
    if (v && [...sel.options].some(o => o.value === v)) sel.value = v;
    sel.addEventListener('change', apply);
  }
  apply();

  /* ---------- search ---------- */
  const form = $('archive-search'), input = $('q'), box = $('results'), label = $('results-label'), list = $('results-list');
  const MAX = 100;
  let index = null;
  const load = () => index || (index = fetch(form.dataset.index).then(r => r.json()).then(j => (j.items || []).map(i => ({
    url: i.url, title: i.title || '', text: i.content_text || '', date: i.date_published,
    hay: ((i.title || '') + ' ' + (i.content_text || '')).toLowerCase(),
  }))));
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const snippet = (t) => { t = t.replace(/\s+/g, ' ').trim(); return t.length > 100 ? t.slice(0, 100).replace(/\s\S*$/, '') + '…' : t; };

  function show(q, found) {
    list.textContent = '';
    for (const it of found.slice(0, MAX)) {
      const li = el('li');
      const d = new Date(it.date);
      const time = el('time', null, d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }));
      time.dateTime = it.date;
      const a = el('a'); a.href = it.url;
      if (it.title) { a.append(el('b', null, it.title), ' ', el('span', null, snippet(it.text))); }
      else a.append(snippet(it.text) || 'Photo post');
      li.append(time, a); list.append(li);
    }
    const n = found.length;
    label.textContent = (n === 0 ? 'No results' : n === 1 ? '1 result' : n.toLocaleString('en-US') + ' results') +
      ' for “' + q + '”' + (n > MAX ? ' (showing the newest ' + MAX + ')' : '');
    box.hidden = false;
  }
  function run(q) {
    q = q.trim();
    if (!q) { box.hidden = true; return; }
    const words = q.toLowerCase().split(/\s+/);
    label.textContent = 'Searching…'; list.textContent = ''; box.hidden = false;
    load().then(items => show(q, items.filter(i => words.every(w => i.hay.includes(w)))))
      .catch(() => { label.textContent = 'Search isn’t available right now.'; });
  }
  if (form) {
    form.addEventListener('submit', e => {
      e.preventDefault(); run(input.value);
      const u = new URL(location.href);
      input.value.trim() ? u.searchParams.set('q', input.value.trim()) : u.searchParams.delete('q');
      history.replaceState(null, '', u);
    });
    input.addEventListener('input', () => { if (!input.value.trim()) box.hidden = true; });
    const q0 = params.get('q');
    if (q0) { input.value = q0; run(q0); }
  }
}
