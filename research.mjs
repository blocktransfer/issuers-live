const SOURCE = "https://issuers.info/meetings/v1.json";
const ageLimit = 7 * 864e5;
const isCik = value => typeof value === "string" && /^\d{1,10}$/.test(value) && /[1-9]/.test(value);
const normalizeSearch = value => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const bareCik = value => value.replace(/^0+/, "");
const date = value => {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) return NaN;
  const result = Date.parse(value);
  return Number.isFinite(result) && new Date(result).toISOString().replace(/\.000Z$/, "Z") === value.replace(/\.000Z$/, "Z") ? result : NaN;
};
const esc = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const safeLink = (raw, origin, prefix) => {
  if (typeof raw !== "string" || raw.length > 500) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
      || url.href !== raw || /%/.test(url.pathname) || (origin && url.origin !== origin)
      || (prefix && (!url.pathname.startsWith(prefix) || url.pathname === prefix))) return null;
    return url.href;
  } catch { return null; }
};

export async function fetchSchedule() {
  const response = await fetch(SOURCE, {redirect:"error", credentials:"omit", signal:AbortSignal.timeout(3000)});
  if (!response.ok || response.url !== SOURCE || !/^application\/json(?:;|$)/i.test(response.headers.get("content-type") ?? "")) throw new Error("Schedule unavailable");
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let bytes = 0, text = "";
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    if (bytes > 128_000) throw new Error("Schedule too large");
    text += decoder.decode(chunk, {stream:true});
  }
  return JSON.parse(text + decoder.decode());
}

export function publicDirectory(feed, now, approvedIssuers = {}, approvedMedia = []) {
  const out = status => ({status,records:[]});
  if (!feed || feed.schemaVersion !== 1 || feed.source !== SOURCE || !Array.isArray(feed.meetings) || feed.meetings.length > 100) return out("unverified");
  if (feed.archive !== undefined && (feed.archive?.schemaVersion !== 1 || !Array.isArray(feed.archive.records) || feed.archive.records.length > 200)) return out("unverified");
  const history = feed.archive?.records ?? [];
  if (feed.updatedAt === null) return out(feed.meetings.length || history.length ? "unverified" : "unpublished");
  const updated = date(feed.updatedAt);
  if (!Number.isFinite(updated) || updated > now + 300_000) return out("unverified");
  if (now - updated > ageLimit) return out("stale");
  const records = [], keys = new Set();
  for (const [archive, values] of [[false,feed.meetings],[true,history]]) {
    for (const item of values) {
      if (!item || !isCik(item.issuerCik) || !/^[a-z0-9][a-z0-9_-]{0,119}$/i.test(item.id ?? "")
        || typeof item.id !== "string" || typeof item.title !== "string" || !item.title.trim() || item.title.length > 180
        || !Number.isFinite(date(item.startsAt))) return out("unverified");
      const key = item.issuerCik + "/" + item.id;
      if (keys.has(key)) return out("unverified");
      keys.add(key);
      const issuerRoot = "/" + item.issuerCik + "/";
      const issuerPage = "https://issuers.info" + issuerRoot;
      const noticeUrl = safeLink(item.noticeUrl, "https://issuers.info", issuerRoot);
      if (item.issuerPage !== issuerPage || !noticeUrl || (!archive && !["scheduled","cancelled"].includes(item.status))
        || (archive && (item.status !== "ended" || !Number.isFinite(date(item.endsAt)) || date(item.endsAt) <= date(item.startsAt) || date(item.endsAt) > now))) return out("unverified");
      const approval = Object.hasOwn(approvedIssuers, item.issuerCik) ? approvedIssuers[item.issuerCik] : null;
      if (approval && approval.publication !== "public") continue;
      if (archive && (item.publication !== "public" || approval?.publication !== "public")) continue;
      const issuerName = archive ? undefined : item.issuerName;
      const ticker = archive ? undefined : item.ticker;
      if ((issuerName !== undefined && (typeof issuerName !== "string" || !issuerName
        || issuerName !== issuerName.trim() || issuerName.length > 140))
        || (ticker !== undefined && (!issuerName || typeof ticker !== "string" || !/^[A-Z][A-Z0-9.-]{0,15}$/.test(ticker)))) return out("unverified");
      const starts = date(item.startsAt), end = date(item.endsAt);
      const media = safeLink(archive ? item.replayUrl : item.watchUrl);
      const approvedUrl = media && approvedMedia.includes(media) ? media : null;
      const active = !archive && Number.isFinite(end) && end > now && starts <= now;
      if (!archive && (item.status === "cancelled" || (!active && starts < now))) continue;
      records.push({key, title:item.title, issuerCik:item.issuerCik, issuerName, ticker, issuerPage, noticeUrl,
        startsAt:item.startsAt, group:archive ? "archive" : active ? "live" : "upcoming",
        mediaUrl:archive || active ? approvedUrl : null});
    }
  }
  return {status:"current", records};
}

const messages = {
  unavailable:"The official meeting directory is unavailable. Try again later.",
  unverified:"The official meeting directory could not be verified. No records are shown.",
  stale:"The official meeting directory is out of date. No records are shown.",
  unpublished:"No approved meeting records have been published yet.",
};
const labels = {live:"Active meetings",upcoming:"Upcoming meetings",archive:"Public meeting archive"};
const formatDate = value => new Intl.DateTimeFormat("en", {dateStyle:"medium",timeStyle:"short",timeZone:"UTC"}).format(new Date(value)) + " UTC";
const identityLabel = item => (item.issuerName ? esc(item.issuerName) + (item.ticker ? " (" + esc(item.ticker) + ")" : "") + " · " : "") + "CIK " + item.issuerCik;
const layout = (title, body) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Issuers Live</title><style>
:root{color-scheme:dark;background:#0b1622;color:#eef6ff;font:1rem/1.55 system-ui}*{box-sizing:border-box}
body{margin:0}header,main,footer{padding:1.25rem;max-width:62rem;margin:auto}main{display:grid;gap:1rem}h1{font-size:clamp(1.9rem,5vw,3rem);line-height:1.15;margin:0}h2{margin-top:0}
a{color:#98e6ff}a:focus-visible,button:focus-visible,input:focus-visible{outline:3px solid #fff;outline-offset:3px}
section,form{background:#17293b;padding:1rem;border:1px solid #45617b;border-radius:.75rem;overflow-wrap:anywhere}
label{display:block;font-weight:700}input,button{font:inherit;margin:.3rem .25rem .25rem 0;padding:.35rem .6rem}input{min-width:0;width:min(100%,16rem)}li+li{margin-top:.7rem}
@media(max-width:28rem){header,main,footer{padding:.75rem}form button{display:block}}
</style><body><header><a href="/research">Issuers Live · Meeting research</a></header><main>${body}</main><footer>Public records only · No voting or registration</footer></body></html>`;

export async function renderResearch(url, {load = fetchSchedule, now = Date.now, approvedIssuers = {}, approvedMedia = []} = {}) {
  let data;
  try { data = publicDirectory(await load(), now(), approvedIssuers, approvedMedia); }
  catch { data = {status:"unavailable", records:[]}; }
  const detail = /^\/research\/(\d{1,10})\/([a-z0-9_-]{1,120})$/i.exec(url.pathname);
  if (url.pathname !== "/research" && !detail) return {status:404,body:layout("Not found","<h1>Record not found</h1>")};
  if (detail) {
    const item = data.records.find(record => record.key === detail[1] + "/" + detail[2]);
    if (!item) return {status:data.status === "unavailable" || data.status === "stale" || data.status === "unverified" ? 503 : 404,
      body:layout("Record unavailable",`<h1>Record unavailable</h1><p>${messages[data.status] ?? "This public meeting record was not found."}</p>`)};
    return {status:200, body:layout(item.title,`<h1>${esc(item.title)}</h1><p>${identityLabel(item)} · <time datetime="${esc(item.startsAt)}">${esc(formatDate(item.startsAt))}</time></p>
<section aria-labelledby="documents"><h2 id="documents">Meeting materials</h2><ul><li><a href="${esc(item.noticeUrl)}">Official meeting notice</a></li>
<li><a href="${esc(item.issuerPage)}">Issuer financial disclosures</a></li>${item.mediaUrl ? `<li><a href="${esc(item.mediaUrl)}">${item.group === "archive" ? "Watch approved replay" : "Open approved player"}</a></li>` : ""}</ul></section>`)};
  }
  const legacy = !url.searchParams.has("q") && url.searchParams.has("cik");
  const query = (url.searchParams.get(legacy ? "cik" : "q") ?? "").trim();
  const normalized = normalizeSearch(query);
  const numeric = /^\d+$/.test(normalized);
  const invalid = query.length > 140 || (!!query && (legacy || numeric) && !isCik(normalized));
  const records = invalid ? [] : data.records.filter(item => {
    if (!query) return true;
    if (numeric) return bareCik(item.issuerCik) === bareCik(normalized);
    return (item.issuerName && normalizeSearch(item.issuerName).includes(normalized))
      || (item.ticker && normalizeSearch(item.ticker) === normalized);
  });
  const sections = ["live","upcoming","archive"].map(group => {
    const sorted = records.filter(r => r.group === group).sort((a,b) =>
      (group === "archive" ? date(b.startsAt)-date(a.startsAt) : date(a.startsAt)-date(b.startsAt)) || a.key.localeCompare(b.key));
    const list = sorted.map(item => `<li><a href="/research/${esc(item.key)}">${esc(item.title)}</a> · ${identityLabel(item)}
<time datetime="${esc(item.startsAt)}">${esc(formatDate(item.startsAt))}</time></li>`).join("");
    return `<section aria-labelledby="${group}"><h2 id="${group}">${labels[group]}</h2>${list ? "<ul>"+list+"</ul>" : "<p>No public records in this section.</p>"}</section>`;
  }).join("");
  return {status:200,body:layout("Research directory",`<h1>Public meeting research</h1><p>Find upcoming meetings and approved public replays. Search official Issuers.info meeting records by company name, exact ticker, or SEC CIK.</p>
<form method="get" action="/research"><label for="issuer-query">Company name, ticker, or CIK</label><input id="issuer-query" name="q" type="search" maxlength="140" value="${esc(query.slice(0,140))}"><button type="submit">Search</button> <a href="/research">Clear filter</a></form>
${messages[data.status] ? `<p role="status">${messages[data.status]}</p>` : invalid
  ? "<p role=\"status\">Enter a company name, a ticker, or a CIK of 1 to 10 digits.</p>"
  : query && !records.length ? "<p role=\"status\">No public meetings match this search.</p>" : sections}
<p><a href="${SOURCE}">Open the official Issuers.info schedule</a></p>`)};
}
