# Changelog

Versions follow plug-in convention: 1.0.1 for fixes, 1.1 for new features, 2.0 for big changes.
Micro.blog offers an update when `version` in `plugin.json` goes up.

## 1.1.0

- New: Micro.blog's reply box. Turn on **Design → Add reply text box on post page** and readers can
  sign in with Micro.blog, Mastodon or Bluesky and reply under a post, including posts with no
  replies yet. Nothing changes when the checkbox is off.

## 1.0.3

- Landing page Listening box shows your last plays right away on repeat visits (kept in the
  visitor's browser for up to 7 days), then updates when fresh data arrives. It waits up to
  20 seconds for ListenBrainz instead of 8 before giving up.
- Listening Worker (`extras/listening-proxy.js`): keeps the last good ListenBrainz answers in
  the optional KV store and serves them instantly while it refreshes in the background, so a
  slow ListenBrainz no longer holds up your page. Redeploy the Worker to get this.

## 1.0.2

- Added `screenshot.png` (the theme's preview image for the plug-in directory and README).

## 1.0.1

- A brand-new blog shows "No posts yet." on the home page (stream or landing), the Blog page
  and the Archive, and "No photos yet." on Photos, instead of a blank page.
- New setting **Header: hide your avatar** (off by default).
- Fixed: headings inside posts on the home stream, Blog page and category pages were as big as
  the post titles. They now match headings on the post page.
- Fixed: a one-line landing page introduction showed in the sans font instead of the serif.

## 1.0.0

First public release, renamed from the Inscho.org theme (0.3.4).

- Renamed to 1917. Files moved from `/inscho/` to `/1917/`; settings renamed to `t1917_*`.
- One look: Lab notebook. The Classic style and its palette and blue settings are gone.
- Nothing personal in defaults: every feature that needs an outside account is off until set up.
- New settings: closing note under posts (with `{email}` for reply-by-email), footer text,
  footer start year (defaults to the oldest post), About, reading and listening page addresses,
  listening year links, activity API URL, and a profile link label and URL for Moving.
- Moving (latest workout) has its own setting instead of reusing the listening proxy.
- Bluesky Author badge detects the post's own account instead of a fixed handle.
- Fixed: the Blog page address setting was ignored (it always used `/blog/`).
- Works on Hugo 0.117 as well as 0.158.
- Worker moved to `extras/`; its user and allowed sites are now Worker variables
  (`LB_USER`, `ALLOWED_ORIGINS`).
- Added LICENSE (MIT), this changelog, and a check that `plugin.json` and `config.json` are valid JSON.
