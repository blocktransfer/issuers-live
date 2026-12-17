# Issuers Live

Starter public viewing page for issuer annual meetings. The bundled data is fictional. Nothing is uploaded, published as a live stream, or stored on-chain by this app.

## Run locally

Requires Node 22+. Run `node server.mjs` and open http://127.0.0.1:3000. Run `node --test` to exercise the HTTP entry point with simulated meeting times. The sample uses issuer ID `0000000` and intentionally has no outbound disclosure or video links.

## Publishing interface

`meetingServer({meetings, approvedIssuers, approvedMedia})` takes validated meeting records, a separate issuer approval map, and exact approved public HTTPS player/replay URLs. Repository configuration deliberately approves nothing. Production integration should supply these values from a trusted publish process, not from the viewer or OBS. Approve a CIK only after confirming the issuer is public and its disclosure page is intended for discovery. The path must be exactly `/<CIK>/index.html` on Issuers.info, not an input URL. Archived or noindex records are never routed or linked, and this starter sends `noindex, nofollow` on all routes.

A reviewed Web3 replay integration can pass a public gateway URL as the replay URL once distribution is approved. This interface does not pin, upload, record, or operate a streaming provider. Store or transmit stream keys only with your approved provider, never in these records.

For the host setup, see [OBS Studio Quick Start Guide](https://obsproject.com/kb/quick-start-guide). This page is watch-only, not an attendance, voting, registration, or meeting-compliance system.

## Host rehearsal extension (Chrome or Brave)

Unzip the extension package, open `chrome://extensions` or `brave://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select the `extension` folder. Open **Issuers Live · Host rehearsal** from the toolbar. Follow the demo for a local OBS recording. The extension never launches OBS, captures devices, requests credentials, or starts a stream.

The optional **Check Issuers.info** button reads the canonical public schedule only when clicked, without browser host permissions. The endpoint must allow cross-origin reads; if unavailable, open the official record separately. Cached or sample content is not presented as an official notice. This starter does not publish a store listing or install the extension.

## Public meeting research

Open http://127.0.0.1:3000/research to filter by exact SEC CIK and open an approved meeting record. This directory does not read the sample meeting or crawl legacy issuer pages. The canonical Issuers.info v1 feed is the only production source. Its absence, invalid data, unpublished state, or a snapshot older than seven days yields no listings. Approved upcoming records appear when the publisher updates the feed; time-bounded active records may include an approved player.

For a future archive publisher, v1 supports a separate optional `archive: {schemaVersion: 1, records: [...]}` field containing the usual issuer-CIK, title, notice URL, issuer page and start timestamp, plus `status: "ended"`, `publication: "public"`, `endsAt` and optionally `replayUrl`. This is an extension seam, not a claim that Issuers.info currently publishes archives. The directory also requires an explicit public issuer approval for each archived record; set a revoked or noindex approval to remove the listing. Links for media only appear when their exact HTTPS URL is present in the trusted server `approvedMedia` configuration. The server never collects private notices or archives media itself.
