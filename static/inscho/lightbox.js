/* Inscho.org 2027 theme: full-screen photo viewer.
   Tap or click a photo in a post to open it full screen. (Tiles on /photos/ link to their post.)
   Arrow keys or swipe move through the photos in the same post;
   Esc, the close button or a tap on the backdrop closes it. Without JS, photos and
   tiles behave as plain images and links. */
{
  const SEL = '.e-content img, .e-content .photo';
  const dlg = document.createElement('dialog');
  dlg.className = 'lightbox';
  dlg.setAttribute('aria-label', 'Photo viewer');
  dlg.innerHTML =
    '<figure class="lb-stage"></figure>' +
    '<button type="button" class="lb-btn lb-close" aria-label="Close">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' +
    '<button type="button" class="lb-btn lb-prev" aria-label="Previous photo">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
    '<button type="button" class="lb-btn lb-next" aria-label="Next photo">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' +
    '<div class="lb-bar"><span class="lb-count"></span><a class="lb-post" href="#">Open post →</a></div>';
  document.body.appendChild(dlg);
  const stage = dlg.querySelector('.lb-stage'), count = dlg.querySelector('.lb-count'), post = dlg.querySelector('.lb-post');
  let group = [], i = 0, opener = null;

  /* skip hidden images and small inline ones (icons, emoji, badges) */
  const ok = (x) => !x.closest('[hidden]') && !(x.matches('img') && x.getBoundingClientRect().width < 100);
  function groupFor(el) {
    const scope = el.closest('.e-content');
    return [...scope.querySelectorAll(SEL)].filter(ok);
  }
  function show() {
    const el = group[i];
    stage.textContent = '';
    const img = el.matches('img') ? el : el.querySelector('img');
    if (img) {
      const big = new Image();
      big.src = img.dataset.full || img.currentSrc || img.src;   /* theme: full-size URL in data-full */
      big.alt = img.alt;
      stage.appendChild(big);
    } else {                                                      /* mock placeholder */
      const ph = document.createElement('div');
      ph.className = 'lb-placeholder';
      ph.textContent = 'Photo';
      stage.appendChild(ph);
    }
    const n = group.length;
    count.textContent = n > 1 ? (i + 1) + ' of ' + n : '';
    dlg.classList.toggle('single', n < 2);
    /* "Open post" goes to the post's permalink; hidden when already on that post */
    const entry = el.closest('.h-entry');
    const link = entry && entry.querySelector('a.u-url');
    const here = location.href.split('#')[0];
    post.hidden = !link || link.href === here;
    if (link) post.href = link.href;
  }
  function open(el) {
    opener = el; group = groupFor(el); i = Math.max(0, group.indexOf(el));
    show(); dlg.showModal();
  }
  function step(d) { if (group.length > 1) { i = (i + d + group.length) % group.length; show(); } }

  document.addEventListener('click', e => {
    const el = e.target.closest(SEL);
    if (!el || !ok(el) || e.metaKey || e.ctrlKey || e.shiftKey) return;   /* modified clicks still open the post */
    e.preventDefault(); open(el);
  });
  /* make post photos reachable by keyboard */
  for (const el of document.querySelectorAll('.e-content img, .e-content .photo')) {
    el.tabIndex = 0; el.setAttribute('role', 'button');
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'View photo full screen');
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(el); } });
  }
  dlg.querySelector('.lb-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.lb-prev').addEventListener('click', () => step(-1));
  dlg.querySelector('.lb-next').addEventListener('click', () => step(1));
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target === stage) dlg.close(); });
  dlg.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  dlg.addEventListener('close', () => { if (opener) opener.focus(); });
  let x0 = null;
  dlg.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
  dlg.addEventListener('touchend', e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
  });
}
