# Latest workout for the landing page (via intervals.icu)

The listening Worker (`listening-proxy.js`) also serves your newest workout at
`/activity/latest`. The landing page's Moving box reads it when the plug-in setting
**Moving: activity API URL** is your Worker's address. You don't need ListenBrainz for this:
`LB_USER` can stay blank, but `ALLOWED_ORIGINS` must list your blog.

How it flows: your watch syncs to **intervals.icu** (free), and the Worker reads
intervals.icu with your personal API key. The key stays in the Worker as a secret and never
reaches the browser.

What it shares: the workout's name, sport, start time, distance and moving time. It never
passes on maps, routes, locations, heart rate or anything else.

## 1. Connect your watch to intervals.icu

1. Sign up or sign in at <https://intervals.icu>.
2. In **Settings**, connect your watch's service directly (for example COROS or Garmin) and
   approve on its screen.
3. Connect it **directly**. Activities that arrive through Strava can't be read through
   intervals.icu's API.

## 2. Get your intervals.icu API key

**Settings > Developer Settings** (near the bottom) > generate an **API key**, then copy it.

## 3. Add the key to the Worker

Cloudflare > the Worker > **Settings > Variables and Secrets > Add**:
type **Secret**, name `INTERVALS_API_KEY`, value = the key.

## 4. Deploy the code

If you haven't yet, set up the Worker as described at the top of `listening-proxy.js`
(Worker > **Edit code**, paste the file, **Deploy**).

## 5. Check it

Open `https://<your-worker>.workers.dev/activity/latest`. You should see your
newest workout as JSON. It updates at most every 10 minutes and looks back 45 days.

## Notes

- If the key is ever exposed, regenerate it in intervals.icu and update the secret.
- To stop sharing, delete the `INTERVALS_API_KEY` secret. The landing page then hides the Moving box.
