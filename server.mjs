import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {renderResearch} from "./research.mjs";

const escape = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);
const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const slug = value => typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const issuerId = value => typeof value === "string" && /^[0-9]{7,10}$/.test(value);
const media = value => {
  if (value === null) return null;
  if (typeof value !== "string") throw new Error("Expected public media URL or null");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.origin !== value.slice(0, url.origin.length)) {
    throw new Error("Expected a clean public HTTPS media URL");
  }
  return url.href;
};

export function meetingServer({meetings, approvedIssuers = {}, approvedMedia = [], now = Date.now, researchLoad}) {
  const allowedMedia = new Set(approvedMedia.map(media));
  const records = new Map();
  if (!Array.isArray(meetings)) throw new Error("Expected a meeting list");
  for (const event of meetings) {
    if (!event || !slug(event.id) || records.has(event.id) || !issuerId(event.issuerId)
      || typeof event.title !== "string" || !event.title.trim() || event.title.length > 180
      || !date(event.startsAt) || !date(event.endsAt) || event.startsAt >= event.endsAt
      || !["demo", "public", "archived", "noindex"].includes(event.publication)) throw new Error("Invalid meeting record");
    const live = media(event.liveUrl);
    const replay = media(event.replayUrl);
    const approval = Object.hasOwn(approvedIssuers, event.issuerId) ? approvedIssuers[event.issuerId] : null;
    const expectedPath = "/" + event.issuerId + "/index.html";
    const disclosure = approval?.publication === "public" && approval.path === expectedPath
      ? new URL(expectedPath, "https://issuers.info").href : null;
    if (event.publication === "public" && !disclosure) continue;
    if (event.publication === "archived" || event.publication === "noindex") continue;
    records.set(event.id, {...event, disclosure: event.publication === "public" ? disclosure : null,
      live: event.publication === "public" && allowedMedia.has(live) ? live : null,
      replay: event.publication === "public" && allowedMedia.has(replay) ? replay : null});
  }
  return createServer(async (req, res) => {
    const pathname = (req.url ?? "").split("?")[0];
    if (/^\/research(?:\/|$)/.test(pathname) && (req.method === "GET" || req.method === "HEAD")) {
      const url = new URL("http://localhost" + req.url);
      const {status, body} = await renderResearch(url, {load:researchLoad, now, approvedIssuers, approvedMedia});
      res.writeHead(status, {"Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store",
        "Referrer-Policy":"no-referrer", "X-Content-Type-Options":"nosniff",
        "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
        ...(status !== 200 ? {"X-Robots-Tag":"noindex, nofollow"} : {})});
      res.end(req.method === "HEAD" ? undefined : body);
      return;
    }
    const id = pathname === "/" && records.size === 1 ? records.keys().next().value
      : /^\/meetings\/([a-z0-9-]+)$/.exec(pathname)?.[1];
    const event = records.get(id);
    const allowed = req.method === "GET" || req.method === "HEAD";
    res.writeHead(!allowed ? 405 : event ? 200 : 404, {
      "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      ...(!allowed ? {Allow: "GET, HEAD"} : {}),
    });
    if (req.method === "HEAD") { res.end(); return; }
    if (!allowed) { res.end("Method not allowed"); return; }
    res.end(event ? render(event, now()) : "Meeting not found");
  });
}

function render(event, now) {
  const status = now < Date.parse(event.startsAt) ? "Upcoming"
    : now < Date.parse(event.endsAt) ? (event.live || event.publication === "demo" ? "Live" : "Awaiting stream")
    : event.replay ? "Replay available" : "Ended";
  const activeMedia = status === "Live" ? event.live : status === "Replay available" ? event.replay : null;
  const utc = value => new Intl.DateTimeFormat("en", {dateStyle:"full", timeStyle:"short", timeZone:"UTC"}).format(new Date(value));
  const copy = status === "Upcoming" ? "The public viewing link will appear when the meeting goes live."
    : status === "Replay available" ? "The approved recording is ready to watch."
    : status === "Ended" ? "The meeting has ended. No public replay is available yet."
    : status === "Awaiting stream" ? "The scheduled start has passed. The viewing link is not available yet."
    : activeMedia ? "Open the public player to watch." : "Demo only: no live stream is connected.";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(event.title)} · Issuers Live</title><style>
:root{color-scheme:dark;font:16px/1.55 system-ui;background:#0c1622;color:#edf5fc}*{box-sizing:border-box}
body{margin:0}header,main,footer{max-width:62rem;margin:auto;padding:1.25rem}header{font-weight:800;letter-spacing:.08em}
main{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);gap:1rem}
section,aside{background:#162739;border:1px solid #36516a;border-radius:1rem;padding:clamp(1rem,4vw,2.5rem)}
h1{font-size:clamp(2rem,5vw,3.5rem);line-height:1.08;margin:.5rem 0 1rem}h2{font-size:1.25rem}
a{color:#a9edff}a:focus-visible{outline:3px solid #fff;outline-offset:3px}.tag{color:#a9edff;font-weight:700}
li+li{margin-top:.65rem}@media(max-width:42rem){main{grid-template-columns:1fr}}
</style><body><header>ISSUERS LIVE</header><main><section aria-labelledby="meeting"><p class="tag">${escape(status)}${event.publication === "demo" ? " · Sample meeting" : ""}</p>
<h1 id="meeting">${escape(event.title)}</h1><p><time datetime="${event.startsAt}">${escape(utc(event.startsAt))} UTC</time></p><p>${copy}</p>
${activeMedia ? `<p><a href="${escape(activeMedia)}">${status === "Live" ? "Open public player" : "Watch replay"}</a></p>` : ""}
<h2>Financial disclosures</h2>${event.disclosure ? `<p><a href="${escape(event.disclosure)}">View issuer disclosures on Issuers.info</a></p>`
: "<p>Sample issuer only. No public disclosure page is linked.</p>"}</section>
<aside aria-labelledby="host"><h2 id="host">Host with OBS Studio</h2><ol>
<li>Run the Auto-Configuration Wizard, then add your presentation, camera and microphone as needed.</li>
<li>In Settings → Stream, choose the approved provider. Enter its stream settings privately in OBS, never on this page.</li>
<li>Run a short private test. Check audio levels and the viewer experience before starting the public broadcast.</li>
<li>Start streaming in OBS when ready. Afterward, stop the stream and hand off the approved public replay URL.</li></ol>
<p><a href="https://obsproject.com/kb/quick-start-guide">OBS Studio Quick Start Guide</a></p></aside></main>
<footer>Watch-only. This page does not handle voting or registration.</footer></body></html>`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const meetings = JSON.parse(readFileSync(new URL("./meetings.json", import.meta.url), "utf8"));
  const approvals = {approvedIssuers: {}, approvedMedia: []};
  meetingServer({meetings, ...approvals}).listen(3000, "127.0.0.1", () => console.log("http://127.0.0.1:3000"));
}
