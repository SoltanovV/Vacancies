import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-visit-"));
const {db}=await import("../server/storage.mjs");
const {visitFeed,getViewedJobs,markJobViewed}=await import("../server/feed.mjs");
const add=(owner,id,status="new")=>db.prepare("INSERT INTO records VALUES (?,?,?,?)").run(owner+":"+id,owner,"job",JSON.stringify({id,status}));

test("visits track new cards per account and retain them across reloads",()=>{
  const gap=30*60*1000;
  add("alice","old"); add("bob","a");
  assert.deepEqual(visitFeed("alice",0).freshIds,[]);
  add("alice","a");
  assert.deepEqual(visitFeed("alice",gap).freshIds,["a"]);
  assert.deepEqual(visitFeed("alice",gap+1).freshIds,["a"]);
  assert.deepEqual(visitFeed("bob",gap+2).freshIds,[]);
  add("alice","b"); add("alice","hidden","hidden");
  const next=visitFeed("alice",gap*2+2);
  assert.deepEqual(next.freshIds,["b"]);
  assert.equal(next.jobs.length,4);
});


test("opening a card persists for its owner and only for that owner",()=>{
  add("alice","common");
  add("bob","common");
  add("alice","private");
  assert.equal(markJobViewed("bob","private"),false);
  assert.equal(markJobViewed("alice","common"),true);
  assert.equal(markJobViewed("alice","common"),true);
  assert.deepEqual(getViewedJobs("alice"),["common"]);
  assert.deepEqual(getViewedJobs("bob"),[]);
});

test("background refresh shows new vacancies without counting as a new visit",()=>{
  const owner="background";
  const gap=30*60*1000;
  add(owner,"old");
  assert.deepEqual(visitFeed(owner,0).freshIds,[]);
  add(owner,"during-visit");
  assert.deepEqual(visitFeed(owner,gap+1,{background:true}).freshIds,["during-visit"]);
  add(owner,"after-visit");
  assert.deepEqual(visitFeed(owner,gap+2).freshIds,["after-visit"]);
});
