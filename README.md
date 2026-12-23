# 1917

![1917 on a landing home page in dark mode](screenshot.png)

A dot-grid notebook theme for [Micro.blog](https://micro.blog). Lavender paper with a 5 mm dot grid,
navy ink, apricot accents, Bricolage Grotesque headlines and a Newsreader serif for reading.
The name is a nod to Leuchtturm1917 dotted notebooks.

Docs, a showcase and release notes live at **[1917.micro.blog](https://1917.micro.blog/)**.

- Light and dark mode, following the visitor's system, with a toggle in the header
- Archive page with search and Category + Year filters
- Photos page: a square grid with a Year filter
- Replies, likes and reposts under each post, from Micro.blog, Bluesky and the fediverse
- Optional reply box under each post, using Micro.blog's own sign-in
- Optional landing home page: intro, recent writing, latest note, current book, recent photos
- Optional extras: what you're listening to (ListenBrainz) and your latest workout (intervals.icu)
- No build step, no tracking, no third-party scripts. Fonts are self-hosted.

## Install

1. **Design → Theme:** choose **Blank**.
2. **Design → Edit Custom Themes → Hugo version:** 0.117 or newer works; 0.158 is what 1917 is developed on.
3. **Plug-ins → Find Plug-ins:** search for **1917** and install it.
   (Before it's listed: **Design → Edit Custom Themes → New Plug-in**, Clone URL
   `https://github.com/jinscho/theme-1917.git`.)
4. Remove plug-ins that supply the same pages, such as **Photos page** (it also provides `/photos/`).
5. If your blog has a custom theme layer, delete template overrides there (they beat the plug-in).
   Keep feed templates such as `rss.xml` if you rely on them.
6. Open the plug-in's **Settings** to set it up (all optional, see below).

To get updates, use the **Upgrade** button on the Plug-ins page when one appears.

## Pages the theme uses

| Page | How to get it |
|---|---|
| `/archive/` | Built in. Search reads Micro.blog's `/archive/index.json`. |
| `/photos/` | Built in. Lists the first photo of every post. |
| `/about/` | A normal page (Design → Pages). |
| Blog page (landing layout only) | Create a page at `/blog/` (or the address in settings), with no text or a short intro. The theme fills it with your newest posts. |
| Listening page (optional) | Create a page at `/listening/` whose text ends with `<div id="listening"></div>`. |

## Settings

Everything is optional. Blank settings use the defaults shown. Settings are grouped by the word
before the colon in their label.

| Setting | Default | What it does |
|---|---|---|
| Header: hide your avatar | off | Shows only the blog title in the header. |
| Home: layout | `stream` | `stream` lists your posts. `landing` shows the landing page and moves the post list to your Blog page. |
| Home: Blog page address | `/blog/` | Where the post list lives with the landing layout. Older posts continue at `/page/2/`. |
| Home: posts per page | `10` | Home stream and Blog page. |
| Home (landing): heading | "Hi, I'm" + first name | |
| Home (landing): introduction | blank | Markdown. |
| Home (landing): About page address | `/about/` | For the "More about me" button. |
| Home (landing): bookshelf | `currentlyreading` | Micro.blog bookshelf shown under Reading. The page source lists your shelf names in a `bookshelves:` comment. |
| Home (landing): "Last finished" shelf | blank (off) | |
| Home (landing): reading page address | blank (no link) | Adds a "Bookshelf →" link. |
| Posts: closing note heading | blank | For example "Thanks for reading." |
| Posts: closing note | blank (no note) | Markdown under every post. `{email}` becomes Micro.blog's reply-by-email link when that's turned on for your blog. |
| Footer: text | blank | Markdown under the © line. |
| Footer: start year | oldest post's year | First year in "© 2004 – 2026". |
| Listening: ListenBrainz username | blank (off) | Turns on the now-playing card, the landing page's Listening box and the listening page. |
| Listening: proxy URL | blank | Your Worker from `extras/listening-proxy.js`, if ListenBrainz reads fail or are slow in the browser. |
| Listening: page address | `/listening/` | |
| Listening: year links | blank | Extra links on the listening page: `2026 = /2026-in-music/, 2025 = /2025-in-music/`. |
| Moving: activity API URL | blank (off) | Your Worker with intervals.icu set up (see `extras/README-activity.md`). Shows your latest workout on the landing page. |
| Moving: link label / URL | blank (no link) | A profile link next to Moving, e.g. Strava. |

## Replies

1917 always shows a post's replies, whether or not **Design → Include conversation on post page**
is checked. To let readers reply from your blog, check **Design → Add reply text box on post page**.
Readers sign in with Micro.blog, Mastodon or Bluesky on micro.blog, then come back to write.
The box only appears on posts that are in the Micro.blog timeline.

## Privacy

The theme loads nothing from other sites until you turn a feature on, with two exceptions that
Micro.blog itself relies on:

- **Every post:** Micro.blog's conversation feed (replies). If the post was crossposted to Bluesky,
  Bluesky's public API for likes, reposts and replies.
- **Photos and Recent photos:** thumbnails from Micro.blog's image resizer.

Only when you set them up:

- **Listening:** ListenBrainz's public API (or your Worker), Cover Art Archive for album art, and
  Wikidata / Wikimedia Commons for artist photos (cached in the visitor's browser for 30 days).
- **Moving:** your Worker.
- **Reading:** Open Library covers, when a book has no cover from Micro.blog.

The browser stores only the light/dark choice and a small cache for the listening features
(localStorage). No cookies.

## Extras (optional)

`extras/` holds a Cloudflare Worker (free plan) for the listening and workout features. You don't
need it for anything else. Setup steps are at the top of `extras/listening-proxy.js` and in
`extras/README-activity.md`. Secrets (your ListenBrainz token, your intervals.icu key) stay in the
Worker and never reach the browser.

## Files

| Path | What |
|---|---|
| `plugin.json` | Name, version, settings screen |
| `config.json` | Setting defaults |
| `layouts/_default/baseof.html` | Page shell; loads other plug-ins' JS |
| `layouts/partials/head.html` | Meta and social tags, pre-paint theme script, CSS, `microblog_head.html` |
| `layouts/partials/header.html` | Avatar and title, menu from Design → Pages, toggle, mobile menu |
| `layouts/index.html` | Home: stream or landing page, pager |
| `layouts/partials/home.html` | Landing page |
| `layouts/post/single.html` | Post: title, date, content, closing note, replies |
| `layouts/_default/single.html` | Pages, and the Blog page |
| `layouts/_default/list.html` | Category pages |
| `layouts/list.archivehtml.html` | `/archive/` |
| `layouts/list.photoshtml.html` | `/photos/` |
| `layouts/partials/footer.html` | Listening card (hidden until it has data) and footer |
| `static/1917/` | Stylesheet, small vanilla scripts, fonts |
| `extras/` | Optional Cloudflare Worker |

## Contributing and support

Questions and bugs: [GitHub Issues](https://github.com/jinscho/theme-1917/issues).
Changes are listed in [CHANGELOG.md](CHANGELOG.md). Every release bumps `version` in `plugin.json`.

## License

The theme is MIT licensed (see [LICENSE](LICENSE)). The fonts are under the SIL Open Font License 1.1:
Newsreader (The Newsreader Project Authors) and Bricolage Grotesque (The Bricolage Grotesque Project Authors), with their license texts in
`static/1917/fonts/`. Leuchtturm1917 is a trademark of its owner; this theme isn't affiliated with it.

Made by [Jeffrey Inscho](https://inscho.org/).
