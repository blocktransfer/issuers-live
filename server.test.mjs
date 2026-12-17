import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {once} from "node:events";
import {meetingServer} from "./server.mjs";

const [demo] = JSON.parse(readFileSync(new URL("./meetings.json", import.meta.url), "utf8"));
const player = "https://player.example/approved";
const replay = "https://replay.example/public-recording";
const approvedIssuers = {"0000000": {publication: "public", path: "/0000000/index.html"}};
const event = {...demo, publication: "public", liveUrl: player, replayUrl: replay};

async function request(meetings, when, options = {}, path = "/") {
  const server = meetingServer({meetings, now: () => Date.parse(when), ...options});
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const response = await fetch("http://127.0.0.1:" + server.address().port + path);
    return {status: response.status, robots: response.headers.get("x-robots-tag"), html: await response.text()};
  } finally { await new Promise(resolve => server.close(resolve)); }
}

test("HTTP renders synthetic upcoming, live and ended without active links", async () => {
  for (const [when, state] of [[ "2030-06-11T15:59Z", "Upcoming"], ["2030-06-11T16:00Z", "Live"], ["2030-06-11T17:00Z", "Ended"]]) {
    const {status, html, robots} = await request([demo], when);
    assert.equal(status, 200);
    assert.equal(robots, "noindex, nofollow");
    assert.ok(html.includes(state + " · Sample meeting"));
    assert.match(html, /Host with OBS Studio/);
    assert.doesNotMatch(html, /href="https:\/\/issuers.info/);
  }
});

test("public record shows only the approved player or replay when appropriate", async () => {
  const options = {approvedIssuers, approvedMedia: [player, replay]};
  for (const [when, expected, withheld] of [["2030-06-11T16:00Z", player, replay], ["2030-06-11T17:00Z", replay, player]]) {
    const {html, status} = await request([event], when, options, "/meetings/sample-annual-meeting");
    assert.equal(status, 200);
    assert.ok(html.includes(expected));
    assert.ok(!html.includes(withheld));
    assert.match(html, /https:\/\/issuers\.info\/0000000\/index\.html/);
  }
  const unapproved = await request([event], "2030-06-11T16:00Z", {approvedIssuers});
  assert.match(unapproved.html, /Awaiting stream/);
  assert.ok(!unapproved.html.includes(player));
});

test("archived/noindex, missing or mismatched issuer approvals stay private", async () => {
  for (const [records, rules] of [
    [[event], {}],
    [[event], {"0000000": {publication:"public", path:"/1984803/index.html"}}],
    [[event], {"0000000": {publication:"noindex", path:"/0000000/index.html"}}],
    [[{...event, publication:"archived"}], approvedIssuers],
    [[{...event, publication:"noindex"}], approvedIssuers],
  ]) {
    const result = await request(records, "2030-06-11T16:00Z", {approvedIssuers: rules}, "/meetings/sample-annual-meeting");
    assert.equal(result.status, 404);
    assert.equal(result.html, "Meeting not found");
  }
});

test("invalid fixtures or credential-bearing media fail closed and text is escaped", async () => {
  for (const bad of [{...demo, startsAt:"2030-02-31T16:00:00.000Z"}, {...event, liveUrl:"https://person:secret@example.com/video"}, {...event, liveUrl:player+"?token=secret"}]) {
    assert.throws(() => meetingServer({meetings:[bad]}));
  }
  const result = await request([{...demo, title:"<script>alert(1)</script>"}], "2030-06-11T16:00Z");
  assert.match(result.html, /&lt;script&gt;/);
  assert.doesNotMatch(result.html, /<script>/);
});
