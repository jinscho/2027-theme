/* Inscho.org theme: Photos year filter. Progressive enhancement: without JS every photo shows.
   ?year=2017 preselects a year. */
{
  const sel = document.getElementById('photo-year');
  const items = [...document.querySelectorAll('.photo-grid li')];
  const out = document.getElementById('photo-count');
  function apply(announce) {
    const y = sel.value; let n = 0;
    for (const li of items) { const show = !y || li.dataset.year === y; li.hidden = !show; if (show) n++; }
    if (announce) out.textContent = n + (n === 1 ? ' photo' : ' photos') + (y ? ' from ' + y : '');
  }
  if (sel) {
    const y0 = new URLSearchParams(location.search).get('year');
    if (y0 && [...sel.options].some(o => o.value === y0)) sel.value = y0;
    sel.addEventListener('change', () => apply(true));
    apply(false);
  }
}
