import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const file = name => readFileSync(new URL("./extension/" + name, import.meta.url), "utf8");
const element = () => ({children:[], events:{}, addEventListener(name, cb){this.events[name]=cb;},
  replaceChildren(...items){this.children=items;}, append(...items){this.children.push(...items);}, focus(){this.focused=true;}});
const setup = (script, additional = {}) => {
  const nodes = new Map();
  const get = name => {if (!nodes.has(name)) nodes.set(name, element()); return nodes.get(name);};
  const context = vm.createContext({document:{getElementById:get, createElement:element}, URL, ...additional});
  vm.runInContext(file(script), context);
  return {get,context};
};
const canonical = "https://issuers.info/meetings/v1.json";
const now = new Date();
const meeting = {id:"sample",issuerCik:"0000000",title:"Fictional issuer",status:"scheduled",startsAt:new Date(+now+86400000).toISOString(),
 issuerPage:"https://issuers.info/0000000/",noticeUrl:"https://issuers.info/0000000/doc/meeting.pdf"};
const record = {schemaVersion:1,source:canonical,updatedAt:now.toISOString(),meetings:[meeting]};
test("package uses local MV3 assets and requests zero browser permissions", () => {
 const manifest=JSON.parse(file("manifest.json"));
 assert.equal(manifest.manifest_version,3);
 for (const key of ["permissions","host_permissions","optional_permissions","optional_host_permissions","content_scripts","background"])
   assert.ok(!(key in manifest),key);
 const html=file(manifest.action.default_popup);
 for (const asset of ["wizard.css","wizard.js","schedule.js"]) assert.ok(html.includes(asset) && file(asset).length);
});
test("wizard advances, returns and restarts without requesting browser access", () => {
 const {get} = setup("wizard.js");
 const next=()=>get("next").events.click();
 assert.match(get("heading").textContent,/Practice/);
 next(); assert.equal(get("handoff").hidden,false);
 next(); assert.match(get("heading").textContent,/20-second/);
 get("back").events.click(); assert.match(get("heading").textContent,/Open OBS/);
 next(); next(); next(); assert.match(get("heading").textContent,/producer/);
 next(); assert.match(get("heading").textContent,/Practice/);
});
test("schedule parser hides stale, unverified, unpublished and cancelled meetings", () => {
 const {context} = setup("schedule.js");
 const read=context.readSchedule;
 assert.equal(read(record).meetings.length,1);
 assert.equal(read({...record, updatedAt:null, meetings:[]}).status,"unpublished");
 assert.equal(read({...record, source:"https://other.example/"}).status,"unverified");
 assert.equal(read({...record, updatedAt:"2000-01-01T00:00:00Z"}).status,"stale");
 assert.equal(read({...record, meetings:[{...meeting,noticeUrl:"https://issuers.info/1111111/doc/meeting.pdf"}]}).status,"unverified");
 assert.equal(read({...record, meetings:[{...meeting,status:"cancelled"}]}).meetings.length,0);
});
test("schedule loads only on click, rejects redirects, and preserves a fallback link", async () => {
 let calls=0;
 const {get} = setup("schedule.js",{AbortSignal,TextDecoder,fetch:async (url, options)=>{
   calls++; assert.equal(url,canonical); assert.equal(options.redirect,"error"); assert.equal(options.credentials,"omit");
   return {url,ok:true,headers:new Headers({"Content-Type":"application/json"}),body:new Response(JSON.stringify(record)).body};
 }});
 assert.equal(calls,0);
 await get("check-schedule").events.click();
 assert.equal(calls,1);
 assert.equal(get("schedule-results").children.length,1);
 assert.match(file("index.html"),/Open the official record separately/);
});
