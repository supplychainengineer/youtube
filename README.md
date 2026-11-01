# Intent — Learn with purpose

A build-free Chrome Manifest V3 extension that turns a learning goal into an ordered YouTube study path and removes distractions while you follow it.

## Install in Chrome

1. Download and extract the extension ZIP, or use this repository folder.
2. Open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked**.
3. Select the folder containing `manifest.json`.
4. Pin **Intent**, click its icon, and open **my learning space**.
5. Refresh existing YouTube tabs after installation or reloading the extension.

No npm install, compilation, server, or account is needed to use the extension. Keep the extracted folder in place. The ZIP is for unpacked installation; it is not a Chrome Web Store release.

## Create a path

The guide asks about your topic, self-reported understanding, existing knowledge, goal, sticking points, preferred lesson length, and language. Your interview draft survives reopening the studio.

For example: Mathematics → know a little → fractions and linear equations → solve quadratic equations → stuck on factoring. The resulting path starts with prerequisites, moves to conceptual explanations and worked examples, and ends with independent practice. Mark lessons **Explored** to save progress. This records your choice; it does not infer understanding or monitor viewing.

- **Without keys:** a local rule-based planner builds four ordered stages with targeted YouTube search links. These are clearly labeled searches, not invented video recommendations. Non-English language preferences add a language cue to the query. There is no AI conversation or automated knowledge assessment in this mode.
- **With YouTube connected:** the official Data API finds videos and retrieves metadata. Each stage shows up to four options. Videos are deduplicated across stages. Empty stages retain search links.
- **With Claude connected:** an optional model creates a more specific curriculum from your profile. It cannot invent video IDs; actual videos still come from YouTube's API. If either service fails, the planner falls back to a usable local/search path with an explanation.

### Optional connections

In **Connections**:

1. For actual video recommendations, create a key in [Google Cloud Console](https://console.cloud.google.com/), enable **YouTube Data API v3**, and restrict the key to that API. Use a dedicated, revocable key. Browser-extension requests do not behave like a normal website's HTTP referrer; verify any application restrictions against your installed extension rather than disabling all key restrictions blindly.
2. Paste it into the **YouTube API key** field and save. Chrome requests permission for `www.googleapis.com` only at this point.
3. Optionally add an [Anthropic API key](https://console.anthropic.com/) for AI curriculum planning. This requests access to `api.anthropic.com`. Model: `claude-sonnet-4-6`.
4. Build a new path, or choose **Edit learning goal** and rebuild an existing one.

Blank fields preserve saved keys. **Remove saved key** removes the key and its host permission. Saving checks permission/storage, not provider authorization; API errors are reported when a path is built. Never put keys in source code or shared screenshots.

A local four-stage path uses four `search.list` calls and one `videos.list` call: roughly **401 YouTube quota units**. AI paths have three to five stages (roughly 301–501 units). Account quotas and charges are controlled by the providers. If you hit a limit, search links remain available.

## How ranking works

Videos are sorted within each lesson stage using an explainable heuristic:

| Signal | Weight |
| --- | ---: |
| Topic and stage relevance in title/description | 55% |
| Educational cues in title | 15% |
| Match to preferred lesson length | 15% |
| Views and normalized like/comment counts | 15% |

Scores describe **discovery fit**, not verified credibility, accuracy, instructor qualifications, or comprehension. Missing counts are shown as unavailable. Comments are counted, not read or sentiment-analyzed. Popularity can be manipulated. The learner should compare sources, especially for consequential subjects. Language and length preferences improve discovery but are not guarantees.

Metadata is a snapshot from path creation. Rebuild a path for fresh results; removed/private videos may no longer play. Stored API video metadata is discarded after 30 days when the extension next reads its state, returning the path to search mode and retaining completed-stage progress. The extension does not scrape YouTube, extract transcripts, bypass access controls, or download videos.

## Focus mode

Individually hide the home feed, related-video sidebar, Shorts, comments, and end-screen suggestions. Changes apply to existing YouTube tabs. The master switch restores hidden sections. Search and ordinary video playback remain accessible. A learning dock shows the next lesson, links back to the studio, and saves progress across tabs.

Supported site: desktop `https://www.youtube.com`. YouTube may change its DOM, affecting individual distraction controls. No integration can guarantee permanent YouTube compatibility.

## Privacy and permissions

See [PRIVACY.md](PRIVACY.md). No backend, analytics, telemetry, history collection, remote scripts, or sign-in. The extension uses `storage` and access to `www.youtube.com`. API hosts are optional permissions.

Goals, interview drafts, focus preferences, and progress live in local extension storage. Keys also live locally, are **not encrypted**, and are not synced. Storage access is restricted to trusted extension contexts. The script inside YouTube communicates through a validated, allowlisted public-state bridge; API keys and unknown fields are never sent to it. Do not treat browser-local storage as a credential vault.

## Development and validation

Node 20+ is needed only for tests. The extension itself uses plain JavaScript, HTML, and CSS.

```sh
npm ci --ignore-scripts
npm run check
npm test
```

The unit suites exercise curriculum/ranking, official API response handling, credential redaction, sender validation, stale-metadata cleanup, and serialized progress changes. API responses are mocked; no credentials or paid calls are required.

For browser tests, install Chromium (or Chrome) and specify its binary if it is not at the default Linux path:

```sh
CHROMIUM_PATH=/path/to/chromium npm run test:browser
```

Browser suites exercise the actual studio/popup/content script in Chromium with **simulated extension APIs and YouTube markup**. They cover the guided interview, draft restoration, search/result rendering, errors, optional permissions, safe text rendering, progress, focus controls, SPA changes, and the learning dock. They do not verify native extension installation or real provider access.

The managed cloud browser blocks unpacked extensions by policy, so native loading could not be verified here. It was left intact. To verify locally:

- Load unpacked, build a no-key path, open search links, and mark a lesson explored.
- On YouTube, toggle each focus control, navigate home/search/watch/Shorts, and check that the dock and progress stay in sync.
- Add your own provider keys, allow the host permissions, rebuild, and check results/error messages. Check actual API quota usage in your provider console.

No live provider calls have been validated without user-supplied keys. Store submission/review and publication are separate steps.

### Files

- `app.html`, `app.css`, `app.js`: full-page interview, path, preferences, connections.
- `popup.*`: toolbar launcher and quick focus switch.
- `background.js`: API calls, trusted state access, and serialized content mutations.
- `learning-engine.js`: pure curriculum, validation, and ranking logic.
- `content.*`: YouTube focus controls and isolated learning dock.
- `tests/`: unit and browser fixture suites.
