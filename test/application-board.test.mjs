import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-board-"));
const {db}=await import("../server/storage.mjs");
const {getApplications,changeApplication}=await import("../server/application-board.mjs");
const add=(owner,id,url="https://example.com/vacancies/"+id)=>db.prepare("INSERT INTO records VALUES (?,?,?,?)")
 .run(owner+":"+id,owner,"job",JSON.stringify({id,title:"C# разработчик",company:"Компания",url,email:"private@example.com",status:"new",source:"Работодатель",foundAt:"2026-12-01"}));
const appliedAt="2026-12-17T10:00:00.000Z";
const updatedAt="2026-12-18T10:00:00.000Z";

test("manual applications are independent of mail and owner-scoped",()=>{
 add("alice","job1");
 assert.equal(changeApplication("bob",{id:"job1",stage:"applied"}).status,404);
 assert.equal(changeApplication("alice",{id:"job1",stage:"constructor"}).status,400);
 const added=changeApplication("alice",{id:"job1",stage:"applied"},appliedAt);
 assert.deepEqual(added.entries,[{job:{id:"job1",title:"C# разработчик",company:"Компания",url:"https://example.com/vacancies/job1"},stage:"applied",appliedAt,updatedAt:appliedAt}]);
 assert.equal(db.prepare("SELECT count(*) AS total FROM applications").get().total,0);
 assert.deepEqual(getApplications("bob"),[]);
 assert.equal(changeApplication("bob",{id:"job1",stage:"rejected",move:true}).status,404);
});

test("moves persist, repeated mark preserves progress, and removal does not delete the job",()=>{
 add("carol","job2");
 changeApplication("carol",{id:"job2",stage:"applied"},appliedAt);
 for(const stage of ["invited","interviewed","rejected","no_reply"]){
  const moved=changeApplication("carol",{id:"job2",stage,move:true},updatedAt);
  assert.equal(moved.entries[0].stage,stage);
 }
 const entry=changeApplication("carol",{id:"job2",stage:"applied"}).entries[0];
 assert.equal(entry.stage,"no_reply");
 assert.equal(entry.appliedAt,appliedAt);
 assert.equal(entry.updatedAt,updatedAt);
 assert.equal(changeApplication("carol",{id:"job2",stage:"applied",move:true}).entries[0].stage,"applied");
 db.prepare("DELETE FROM records WHERE id=?").run("carol:job2");
 assert.equal(changeApplication("carol",{id:"job2",stage:"invited",move:true}).entries[0].job.title,"C# разработчик");
 assert.deepEqual(changeApplication("carol",{id:"job2",stage:null}).entries,[]);
});

test("two listings that resolve to the same vacancy produce one card",()=>{
 add("dana","aaa","https://example.com/vacancies/same");
 add("dana","bbb","https://example.com/vacancies/same");
 assert.equal(changeApplication("dana",{id:"bbb",stage:"applied"}).entries.length,1);
 assert.equal(changeApplication("dana",{id:"aaa",stage:"applied"}).entries.length,1);
});
