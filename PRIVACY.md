# Intent privacy

Intent runs in your browser. It has no application server and collects no analytics or telemetry.

**Local data:** Your learning profile, unfinished interview, saved study path, completion choices, focus preferences, and optional API keys are stored in `chrome.storage.local`. They are not synced by Intent. Keys are not encrypted. Chrome storage access is restricted to trusted extension contexts; the YouTube content script receives only the learning path and focus settings through a validated message bridge. Uninstalling the extension removes its local data. In Connections, you can clear learning data and remove saved keys separately.

**YouTube/Google:** Without an API connection, opening a lesson search sends the search terms to YouTube like an ordinary search. With a YouTube Data API connection, building a path sends stage queries, language preferences, and your API key to Google's API. The extension retrieves public video metadata, including available view, like, and comment counts. It does not read comment text or collect YouTube watch history. API metadata is discarded after 30 days on the next state read; profile and completed-stage progress are retained. YouTube and Google handle their requests under their own terms and privacy policies.

**Anthropic:** If you opt in by saving an Anthropic key, building a path sends your topic, prior knowledge, struggles, goal, level, language, and length preference to Anthropic to suggest curriculum stages. Usage may incur charges. The extension does not send your YouTube account, watch history, or transcripts. Anthropic handles these requests under its own terms and privacy policies.

**Permissions:** YouTube site access supports distraction controls and the learning dock. Storage supports local preferences and progress. Google and Anthropic host access is requested only when you save the corresponding connection. Removing a saved connection also removes that host permission. The content script cannot initiate paid or credentialed planning requests.

Avoid putting sensitive information in learning prompts. Use dedicated, restricted, revocable provider keys. Browser-local storage is not a credential vault. Only install an extension from a source you trust.
