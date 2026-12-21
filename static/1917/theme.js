/* 1917 theme: header behavior (dark mode toggle, mobile menu).
   The pre-paint part lives inline in <head> so the page never flashes the wrong theme. */
(function () {
  var KEY = '1917-theme';   /* inscho-theme was the key before 1.0; head.html still reads it once */
  var root = document.documentElement;
  var dark = window.matchMedia('(prefers-color-scheme: dark)');

  function isDark() {
    var t = root.getAttribute('data-theme');
    return t ? t === 'dark' : dark.matches;
  }
  function sync(btn) {
    var d = isDark();
    btn.setAttribute('aria-pressed', String(d));
    btn.setAttribute('aria-label', d ? 'Switch to light mode' : 'Switch to dark mode');
  }

  var toggle = document.querySelector('.theme-toggle');
  if (toggle) {
    sync(toggle);
    toggle.addEventListener('click', function () {
      var next = isDark() ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) {}
      sync(toggle);
    });
    dark.addEventListener('change', function () { sync(toggle); });
  }

  var header = document.querySelector('.site');
  var navBtn = document.querySelector('.nav-toggle');
  var narrow = window.matchMedia('(max-width: 44rem)');
  function setMenu(open) {
    header.classList.toggle('open', open);
    root.classList.toggle('menu-open', open);
    navBtn.setAttribute('aria-expanded', String(open));
    navBtn.setAttribute('aria-label', open ? 'Close menu' : 'Menu');
    if (open) { var first = header.querySelector('.menu a'); if (first) first.focus(); }
  }
  if (header && navBtn) {
    navBtn.addEventListener('click', function () { setMenu(!header.classList.contains('open')); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && header.classList.contains('open')) { setMenu(false); navBtn.focus(); }
    });
    /* following a link to this same page, or growing the window, closes the overlay */
    header.querySelector('nav').addEventListener('click', function (e) {
      if (e.target.closest('a')) setMenu(false);
    });
    narrow.addEventListener('change', function () { if (!narrow.matches) setMenu(false); });
  }
})();
