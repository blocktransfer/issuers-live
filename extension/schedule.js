"use strict";

const canonicalSchedule = "https://issuers.info/meetings/v1.json";
const maxAgeMs = 7 * 24 * 60 * 60 * 1000;
function scheduleDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return NaN;
  const amount = Date.parse(value);
  return Number.isFinite(amount) && new Date(amount).toISOString().replace(/\.000Z$/, "Z") === value.replace(/\.000Z$/, "Z") ? amount : NaN;
}

function readSchedule(record, now = Date.now()) {
  const unavailable = {status:"unverified", meetings:[]};
  if (!record || record.source !== canonicalSchedule || record.schemaVersion !== 1 || !Array.isArray(record.meetings)
    || record.meetings.length > 100) return unavailable;
  if (record.updatedAt === null) return record.meetings.length ? unavailable : {status:"unpublished", meetings:[]};
  const updated = scheduleDate(record.updatedAt);
  if (!Number.isFinite(updated) || updated > now + 300_000) return unavailable;
  const identifiers = new Set();
  const meetings = [];
  for (const meeting of record.meetings) {
    if (!meeting || typeof meeting.issuerCik !== "string" || !/^\d{7,10}$/.test(meeting.issuerCik)
      || typeof meeting.id !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(meeting.id) || identifiers.has(meeting.id)
      || typeof meeting.title !== "string" || !meeting.title.trim() || meeting.title.length > 180
      || !["scheduled", "cancelled"].includes(meeting.status)) return unavailable;
    identifiers.add(meeting.id);
    const issuerPage = "https://issuers.info/" + meeting.issuerCik + "/";
    const starts = scheduleDate(meeting.startsAt);
    let notice;
    try { notice = new URL(meeting.noticeUrl); } catch { return unavailable; }
    if (!Number.isFinite(starts) || meeting.issuerPage !== issuerPage || notice.href !== meeting.noticeUrl
      || notice.origin !== "https://issuers.info" || !notice.href.startsWith(issuerPage)
      || notice.username || notice.password || notice.search || notice.hash || /%/.test(notice.pathname)
      || notice.href === issuerPage) return unavailable;
    if (meeting.status === "scheduled" && starts >= now) meetings.push({title:meeting.title, startsAt:meeting.startsAt, noticeUrl:notice.href});
  }
  if (now - updated > maxAgeMs) return {status:"stale", meetings:[]};
  return {status:"current", meetings:meetings.sort((a,b) => scheduleDate(a.startsAt) - scheduleDate(b.startsAt))};
}

const scheduleButton = document.getElementById("check-schedule");
const scheduleStatus = document.getElementById("schedule-status");
const scheduleResults = document.getElementById("schedule-results");

scheduleButton.addEventListener("click", async () => {
  scheduleButton.disabled = true;
  scheduleResults.replaceChildren();
  scheduleStatus.textContent = "Checking the published schedule…";
  try {
    const response = await fetch(canonicalSchedule, {
      credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", cache:"no-store",
      signal:AbortSignal.timeout(6000),
    });
    if (!response.ok || response.url !== canonicalSchedule || !/^application\/json(?:;|$)/i.test(response.headers.get("Content-Type") ?? "")) throw new Error("Schedule unavailable");
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8", {fatal:true});
    let raw = "", size = 0;
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 128_000) { await reader.cancel(); throw new Error("Schedule too large"); }
      raw += decoder.decode(value, {stream:true});
    }
    const {status, meetings} = readSchedule(JSON.parse(raw + decoder.decode()));
    scheduleStatus.textContent = ({
      current: meetings.length ? "Upcoming notices published by Issuers.info." : "Issuers.info lists no upcoming meetings.",
      stale:"The published schedule is out of date. No notices shown.",
      unverified:"The schedule could not be verified. No notices shown.",
      unpublished:"Issuers.info has not published any approved meeting notices yet.",
    })[status];
    for (const meeting of meetings) {
      const li = document.createElement("li");
      const link = document.createElement("a");
      link.href = meeting.noticeUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = meeting.title;
      li.append(link, " · " + new Date(meeting.startsAt).toLocaleString());
      scheduleResults.append(li);
    }
  } catch {
    scheduleStatus.textContent = "The official schedule is unavailable. Check Issuers.info separately.";
  } finally {
    scheduleButton.disabled = false;
  }
});
