# Strava for the home page

The listening Worker (`listening-proxy.js`) also serves your latest public Strava activity at
`/strava/latest`. The home page's Moving box reads it. You only set this up once, and the
Worker refreshes the Strava tokens by itself after that.

What it shares: the activity's name, sport, start time, distance, moving time and a link to
it on Strava. It only reads activities visible to **Everyone**: Followers-only and Only You
activities are skipped. It never reads or passes on maps, routes or locations.

## 1. Create a Strava API app

1. Go to <https://www.strava.com/settings/api> and create an app.
2. Use any name and website (for example `Inscho.org`, `https://inscho.org`).
3. Set **Authorization Callback Domain** to your Worker's host, without `https://`. For
   example: `inscho-listening.jeffrey-74d.workers.dev`
4. Keep the page open. You need the **Client ID** and **Client Secret** in step 3.

## 2. Make a KV namespace for the tokens

1. Cloudflare dashboard > **Storage & Databases > KV > Create**. Name it `inscho-strava`.
2. Open the Worker > **Settings > Bindings > Add > KV namespace**. Variable name `STRAVA`,
   namespace `inscho-strava`.

## 3. Add the settings to the Worker

Worker > **Settings > Variables and Secrets**:

| Name | Type | Value |
| --- | --- | --- |
| `STRAVA_CLIENT_ID` | Text | the Client ID from step 1 |
| `STRAVA_CLIENT_SECRET` | Secret | the Client Secret from step 1 |
| `SETUP_KEY` | Secret | any long random string you make up (a password manager can generate one) |

## 4. Deploy the new code

Worker > **Edit code**, replace everything with the new `listening-proxy.js`, then **Deploy**.

## 5. Connect your Strava account (once)

Open this in your browser, with your own setup key:

`https://inscho-listening.jeffrey-74d.workers.dev/strava/connect?key=YOUR_SETUP_KEY`

Approve on Strava's screen, leaving "View data about your activities" ticked. The page should
say **Connected**.

## 6. Check it

Open `https://inscho-listening.jeffrey-74d.workers.dev/strava/latest`. You should see your
newest public activity as JSON. It updates at most every 10 minutes.

## Notes

- To disconnect: Strava > Settings > My Apps > Revoke Access. Then `/strava/latest` answers
  "not connected" and the home page hides the Moving box.
- Strava's API moves to `https://api-v3.strava.com` from 4 January 2027. If the old address
  stops working, add a Text variable `STRAVA_API` = `https://api-v3.strava.com` (no code change).
- Strava's API rules (September 2026) limit showing a user's data to other people. You've
  accepted the risk that Strava may cut the app off; if it does, the Moving box hides itself.
