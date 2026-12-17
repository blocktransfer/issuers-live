import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {meetingServer} from "./server.mjs";

const now = () => Date.parse("2030-06-11T16:00:00.000Z");
const record = (id, issuerCik, startsAt) => ({id,issuerCik,startsAt,title:id, status:"scheduled",
 issuerPage:"https://issuers.info/"+issuerCik+"/",noticeUrl:"https://issuers.info/"+issuerCik+"/doc/notice.pdf"});
const player = "https://public.example/live", replay = "https://public.example/replay";
const event = {...record("upcoming-sooner","0000001","2030-06-12T16:00:00.000Z"), issuerName:"Synthetic & Company",ticker:"SYN.A"};
const archive = {...record("archive-approved","0000001","2030-06-08T16:00:00.000Z"),endsAt:"2030-06-08T17:00:00.000Z",
 status:"ended",publication:"public",replayUrl:replay};
const feed = {schemaVersion:1,source:"https://issuers.info/meetings/v1.json",updatedAt:"2030-06-10T17:00:00.000Z",
 meetings:[record("upcoming-later","0000002","2030-06-13T00:00:00Z"),event,
 {...record("live-now","0000001","2030-06-11T15:00:00Z"), endsAt:"2030-06-11T17:00:00Z",watchUrl:player},
 {...event,id:"cancelled-notice",status:"cancelled"}],
 archive:{schemaVersion:1,records:[archive,{...archive,id:"archive-hidden",issuerCik:"0000002",
 issuerPage:"https://issuers.info/0000002/",noticeUrl:"https://issuers.info/0000002/doc/notice.pdf"}]}};

async function withServer(fn, input = () => feed) {
 const server = meetingServer({meetings:[],now, researchLoad:input,
  approvedIssuers:{"0000001":{publication:"public"}}, approvedMedia:[player,replay]});
 server.listen(0,"127.0.0.1");
 await once(server,"listening");
 try {await fn(path => fetch("http://127.0.0.1:"+server.address().port+path));}
 finally {await new Promise(resolve=>server.close(resolve));}
}
test("research sorts upcoming meetings, filters exact CIK and renders clearly labeled mobile controls", async () => {
 await withServer(async request => {
  const all = await (await request("/research")).text();
  assert.ok(all.indexOf("upcoming-sooner") < all.indexOf("upcoming-later"));
  assert.match(all, /<label for="issuer-query">/);
  assert.match(all, /viewport/);
  assert.match(all, /@media\(max-width:28rem\)/);
  assert.doesNotMatch(all,/archive-hidden|cancelled-notice/);
  const filtered = await (await request("/research?cik=0000001")).text();
  assert.match(filtered,/upcoming-sooner/); assert.doesNotMatch(filtered,/upcoming-later/);
 });
});
test("record pages offer canonical notices, financial disclosures and only approved media", async () => {
 await withServer(async request => {
  const live = await (await request("/research/0000001/live-now")).text();
  assert.match(live,/Open approved player/); assert.match(live,/Issuer financial disclosures/);
  const past = await (await request("/research/0000001/archive-approved")).text();
  assert.match(past,/Watch approved replay/); assert.match(past,/Official meeting notice/);
  const hidden = await request("/research/0000002/archive-hidden");
  assert.equal(hidden.status,404); assert.equal(hidden.headers.get("x-robots-tag"),"noindex, nofollow");
 });
});
test("missing/stale/unpublished or cross-issuer records are not shown", async () => {
 for (const [input,expected] of [
  [()=>{throw Error("network")},/unavailable/], [()=>({...feed,updatedAt:"2000-01-01T00:00:00Z"}),/out of date/],
  [()=>({...feed,updatedAt:null,meetings:[],archive:undefined}),/No approved/],
  [()=>({...feed,meetings:[{...event,noticeUrl:"https://issuers.info/0000003/doc/notice.pdf"}]}),/could not be verified/],
 ]) await withServer(async request => {
  const html = await (await request("/research")).text();
  assert.match(html,expected); assert.doesNotMatch(html,/href="[^"]*(archive-approved|upcoming-sooner)/);
 },input);
});

test("research matches canonical company names and exact tickers, but not archive identity or event titles", async () => {
 const fixture = {...feed, archive:{schemaVersion:1,records:[{...archive,issuerName:"Archived Name",ticker:"ARCH"}]}};
 await withServer(async request => {
  for (const query of ["synthetic", " SYN.A ", "1", "0000001"]) {
   const html = await (await request("/research?q="+encodeURIComponent(query))).text();
   assert.match(html,/upcoming-sooner/);
   assert.match(html,/Synthetic &amp; Company \(SYN.A\)/);
   assert.doesNotMatch(html,/upcoming-later/);
  }
  for (const query of ["ARCH","Archived Name","SYN.","upcoming-sooner"]) {
   const html = await (await request("/research?q="+encodeURIComponent(query))).text();
   assert.match(html,/No public meetings match/);
   assert.doesNotMatch(html,/href="[^"]*(archive-approved|upcoming-sooner)/);
  }
  const detail = await (await request("/research/0000001/archive-approved")).text();
  assert.doesNotMatch(detail,/Archived Name|\(ARCH\)/);
 }, () => fixture);
});

test("research fails closed if the source has invalid search metadata", async () => {
 const bad = {...feed, meetings:[{...event,ticker:"?wrong"}]};
 await withServer(async request => {
  const html = await (await request("/research?q=synthetic")).text();
  assert.match(html,/could not be verified/);
  assert.doesNotMatch(html,/upcoming-sooner/);
 }, () => bad);
});
