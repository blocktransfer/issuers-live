# Issuers Live

Starter public viewing page for issuer annual meetings. The bundled data is fictional. Nothing is uploaded, published as a live stream, or stored on-chain by this app.

## Run locally

Requires Node 22+. Run `node server.mjs` and open http://127.0.0.1:3000. Run `node --test` to exercise the HTTP entry point with simulated meeting times. The sample uses issuer ID `0000000` and intentionally has no outbound disclosure or video links.

## Publishing interface

`meetingServer({meetings, approvedIssuers, approvedMedia})` takes validated meeting records, a separate issuer approval map, and exact approved public HTTPS player/replay URLs. Repository configuration deliberately approves nothing. Production integration should supply these values from a trusted publish process, not from the viewer or OBS. Approve a CIK only after confirming the issuer is public and its disclosure page is intended for discovery. The path must be exactly `/<CIK>/index.html` on Issuers.info, not an input URL. Archived or noindex records are never routed or linked, and this starter sends `noindex, nofollow` on all routes.

A reviewed Web3 replay integration can pass a public gateway URL as the replay URL once distribution is approved. This interface does not pin, upload, record, or operate a streaming provider. Store or transmit stream keys only with your approved provider, never in these records.

For the host setup, see [OBS Studio Quick Start Guide](https://obsproject.com/kb/quick-start-guide). This page is watch-only, not an attendance, voting, registration, or meeting-compliance system.
