# Changelog

Versions follow plug-in convention: 1.0.1 for fixes, 1.1 for new features, 2.0 for big changes.
Micro.blog offers an update when `version` in `plugin.json` goes up.

## 1.0.0 (unreleased)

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
