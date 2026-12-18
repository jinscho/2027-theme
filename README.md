# Inscho.org theme (Micro.blog plug-in)

The 2027 design for inscho.org: system sans, one blue, light/dark with a header toggle,
filterable Archive and Photos, and replies from Micro.blog, Bluesky and the fediverse.
No build step, no third-party scripts. Browser calls go only to Micro.blog, Bluesky's public API,
ListenBrainz's public API, the Cover Art Archive, and Wikidata/Wikimedia Commons (artist photos).

## Install (test blog first)
1. Design → Theme: pick **Blank**. Set Hugo version to **0.158**.
2. Plug-ins → Find Plug-ins → New Plug-in → Clone URL: `https://github.com/jinscho/2027-theme.git`
3. Plug-in settings: **Style** (`lab-notebook` by default, or `classic`). The palette and blue settings only apply to `classic`.
4. Uninstall the "Photos page" plug-in if present: it also provides `list.photoshtml.html`.
5. Leave the custom theme layer empty, except `rss.xml`, `list.json`, `index.json` (keep those as they are).

## Styles
- **lab-notebook** (default, 0.2.8): lavender paper with a 5 mm dot grid (Leuchtturm-style) and fine paper grain,
  navy ink, apricot accents. Bricolage Grotesque headlines, Newsreader body, mono dates/nav/labels, apricot underlines
  on links in posts. Inspired by Nieman Lab's Predictions 2027 pages. Fonts are self-hosted in
  `static/inscho/fonts/` (SIL Open Font License, texts alongside) and only download when this style is on.
  Textures are small inline SVGs in `site.css`.
- **classic**: the December 2026 look (system sans, one blue, Light/Dark palette settings).

## Listening (ListenBrainz)
- Plug-in setting **ListenBrainz username** (default `jinscho`; blank turns it off).
- The band above the footer shows "Now playing" or "Last played" with album art, and links to `/listening/`.
- `/listening/` is a normal page (Design → Pages, URL `listening`) whose text ends with
  `<div id="listening"></div>`. `static/inscho/listening.js` fills it with top artists, top tracks
  (last week / month / year, all time) and recent plays. Artist photos come from Wikidata/Wikimedia Commons
  by MusicBrainz artist ID (cached 30 days in the browser), else the cover of their top album.
  No API key: these read endpoints are public.
- ListenBrainz's bot check sometimes answers browsers without CORS headers, so direct reads can fail.
  `worker/listening-proxy.js` is a Cloudflare Worker (free plan) that reads ListenBrainz server-side,
  caches briefly and adds CORS for inscho.org. Setup steps are at the top of that file; put its URL in
  the plug-in setting **Listening proxy URL**. Blank = read ListenBrainz directly.

## Files
| Path | What |
|---|---|
| `layouts/_default/baseof.html` | Page shell; loads other plug-ins' JS |
| `layouts/partials/head.html` | Meta/OG tags, pre-paint theme script, CSS, `microblog_head.html` |
| `layouts/partials/accent.html` | Writes the plug-in's blue settings into `--blue` |
| `layouts/partials/header.html` | Avatar + title, flat menu from Design → Pages, toggle, hamburger |
| `layouts/index.html` | Home stream + Older/Newer pager |
| `layouts/post/single.html` | Post: title (if any), date, content, Thanks note, replies |
| `layouts/_default/single.html` | Pages (About, Newsletter) |
| `layouts/_default/list.html` | Category pages |
| `layouts/reply/single.html` | Replies Jeffrey posts to others |
| `layouts/list.archivehtml.html` | `/archive/`: search + Category/Year filters |
| `layouts/list.photoshtml.html` | `/photos/`: grid + Year filter |
| `layouts/partials/footer.html` | Listening band (hidden until it has data) + footer |
| `layouts/404.html` | Not found page |
| `static/inscho/*.css, *.js` | Styles and small vanilla scripts |
| `static/inscho/fonts/` | Newsreader + Bricolage Grotesque (Lab notebook style) |

Bump `version` in `plugin.json` for every change so Micro.blog offers the update.
