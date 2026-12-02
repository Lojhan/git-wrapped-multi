# Multi Wrapped

A self-contained bookmarklet for [Git Wrapped](https://git-wrapped.com/). Combine several GitHub accounts and GitLab.com contribution calendars in the site's **actual story and downloadable card**, not a separate chart.

**[Install Multi Wrapped →](https://lojhan.github.io/git-wrapped-multi/)**

## Install & use

1. Open the **[installer](https://lojhan.github.io/git-wrapped-multi/)** (or `docs/index.html` offline) and drag **Multi Wrapped** onto your bookmarks bar. Or paste the entire contents of `bookmarklet.txt` into a bookmark's **URL** field. No build, extension, or server is needed.
2. Open Git Wrapped (an already-loaded summary works) and click your saved bookmark.
3. Enter GitHub usernames separated by commas or whitespace. The first supplies the card's identity; case variants of a GitHub name are counted only once.
4. For each GitLab.com account, choose **Add GitLab account**, enter its username, then **Open calendar**. Copy the JSON object from the new tab, e.g. `{"2026-11-30":12,"2026-12-01":3}`, and paste it into that account's **Calendar JSON** field. In Chrome on Mac: click the JSON, then **⌘A, ⌘C**. Use a fresh copy from the named account, not a token, events export, or profile URL. `{}` is valid for a calendar with no activity.
5. Select **Open combined Wrapped**. Use **Edit accounts** to change the mix or **Close** to get your original page back. Closing/reloading discards the inputs. Use the native **Save image** action to share the combined card. Public URLs, README embeds and server-rendered cards still represent only the primary GitHub account.

## What is counted

| Field | Rule |
| --- | --- |
| Calendar / streak / active days | Sum counts on each provider-reported ISO date. Fill every date from January 1 through today (UTC), including zero days; keep a provider's positive count if its local date is already tomorrow. Wrapped calculates its usual stats from this calendar. |
| “Commits” | The site's label for **contributions**; these aren't necessarily commit objects on either provider. Per-account counts are additive. Mirrored work can't be deduplicated without event IDs. |
| Stars | Sum the `stars` reported by Wrapped for the distinct GitHub accounts. GitLab stars are not included. |
| Name, avatar, languages | From the primary GitHub account. Wrapped returns already-truncated language shares, not the byte totals needed for a weighted merge. |
| Previous year | If Wrapped requests the previous year for a GitHub-only mix, it also gets combined data. The site normally hides its comparison button in shared-summary mode; this bookmarklet does not force it on. No prior-year data is supplied for GitLab mixes. |

GitLab's [profile calendar](https://docs.gitlab.com/user/profile/contributions_calendar/) covers the last 12 months. Its `https://gitlab.com/users/<username>/calendar.json` response does **not** currently allow cross-origin reads from Git Wrapped. The explicit paste step avoids a proxy, credentials, or substituting a different activity metric. Raw JSON has no owner or export timestamp; only paste a calendar you just opened and are comfortable using on Git Wrapped. GitLab imports support the current calendar year only.

## Why the original recap can already be open

Wrapped caches successful recap queries for the life of the page. Patching `window.fetch` after the summary loads wouldn't change it, and reloading would remove the bookmarklet. Instead:

- `src/preview.js` opens the real **home page** in a fresh same-origin iframe and waits for its hydrated router. No account has been requested yet.
- `src/override.js` wraps **only that frame's** `fetch`, then the site selects the primary account via its native client router. The exact `GET /api/github/wrapped?username=…&year=…` receives the native-shaped merged JSON. Other requests pass through. The parent page and the server response are never modified.
- `src/merge.js` validates all sources before returning a dense calendar; failed loads are reported, not silently dropped. Nothing is stored by the bookmarklet. The site still makes its normal requests.

This targets the 2026 Git Wrapped client. Changes to its entry form, endpoint, response shape or framing policy may require an update.

## Rebuild & test

```sh
npm ci
npm run build
npm test
npm run test:browser
```

The browser test uses a local fixture in an isolated Playwright context and launches installed Google Chrome (`CHROME_PATH` can specify another Chromium executable). `npm run build` produces `docs/index.html` for Pages, an identical `install.html` for local use, and the plain bookmark URL. GitHub Pages publishes `main` → `/docs`; commit the regenerated `docs/index.html` and `bookmarklet.txt` with source changes. There is no hosted JavaScript dependency at run time.
