# Inscho.org theme (Micro.blog plug-in)

The 2027 design for inscho.org: system sans, one blue, light/dark with a header toggle,
filterable Archive and Photos, a photo lightbox, and replies from Micro.blog, Bluesky and the fediverse.
No build step, no third-party scripts beyond Micro.blog and Bluesky's public API.

## Install (test blog first)
1. Design → Theme: pick **Blank**. Set Hugo version to **0.158**.
2. Plug-ins → Find Plug-ins → New Plug-in → Clone URL: `https://github.com/jinscho/2027-theme.git`
3. Plug-in settings: the two blues (defaults #0066cc light, #2a8cf0 dark).
4. Uninstall the "Photos page" plug-in if present: it also provides `list.photoshtml.html`.
5. Leave the custom theme layer empty, except `rss.xml`, `list.json`, `index.json` (keep those as they are).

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
| `layouts/404.html` | Not found page |
| `static/inscho/*.css, *.js` | Styles and small vanilla scripts |

Bump `version` in `plugin.json` for every change so Micro.blog offers the update.
