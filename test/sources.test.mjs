import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {selectSources} from "../lib/source-selection.mjs";

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-sources-"));
const {ensureSources,runCollection}=await import("../build/collector.mjs");
const {db}=await import("../server/storage.mjs");
const hash=url=>createHash("sha256").update(url).digest("hex").slice(0,32);
function insert(owner,kind,id,data){
  db.prepare("INSERT INTO records VALUES (?,?,?,?)").run(owner+":"+id,owner,kind,JSON.stringify(data));
}
function sources(owner){
  return db.prepare("SELECT data FROM records WHERE owner=? AND kind='source'").all(owner).map(row=>JSON.parse(row.data));
}

test("company and board searches respect enabled sources, including legacy custom URLs",()=>{
  const direct={url:"https://employer.ru/jobs"};
  const board={url:"https://career.habr.com/vacancies"};
  const boardByKind={kind:"board",url:"https://other.ru/jobs"};
  const disabled={...direct,enabled:false};
  const items=[direct,board,boardByKind,disabled];
  assert.deepEqual(selectSources(items,"companies"),[direct]);
  assert.deepEqual(selectSources(items,"boards"),[board,boardByKind]);
  assert.deepEqual(selectSources(items,"all"),[direct,board,boardByKind]);
});
test("existing accounts retain preferences and vacancies; migration runs once",async()=>{
  const owner="existing";
  insert(owner,"system","sources-v5",{initialized:true});
  const old="https://www.tbank.ru/career/it/vacancy/achinsk/net-developer/1dbc9d58-d24c-434c-9d67-547d6b85c322/";
  const id="source-"+hash(old);
  insert(owner,"source",id,{id,url:old,name:"Т-Банк",enabled:false,kind:"detail",lastCount:2,status:"error"});
  insert(owner,"job","saved",{source:"Talanto",status:"queued"});
  await ensureSources(owner);
  let rows=sources(owner);
  const bank=rows.find(s=>s.name==="Т-Банк");
  assert.equal(bank.enabled,false);
  assert.equal(bank.kind,"company");
  assert.equal(bank.id,"source-"+hash(bank.url));
  assert.equal(bank.lastScan,null);
  assert.equal(bank.lastCount,undefined);
  assert.ok(rows.some(s=>s.name==="Галактика"));
  db.prepare("DELETE FROM records WHERE id=?").run(owner+":"+bank.id);
  await ensureSources(owner);
  assert.equal(sources(owner).length,rows.length-1);
  assert.equal(JSON.parse(db.prepare("SELECT data FROM records WHERE id=?").get(owner+":saved").data).status,"queued");
});
test("manual scopes and scheduled runs use the selected sources",async()=>{
  const owner="fresh";
  await ensureSources(owner);
  assert.ok(sources(owner).some(s=>s.name==="РадарИТ"));
  db.prepare("UPDATE records SET data=json_set(data,'$.enabled',json('false')) WHERE owner=? AND kind='source'").run(owner);
  for(const kind of ["company","board"])insert(owner,"source",kind,{id:kind,name:kind,kind,url:"https://invalid.test/"});
  for(const [scope,trigger,names] of [["companies","manual",["company"]],["boards","manual",["board"]],["all","schedule",["board","company"]]]){
    const {run}=await runCollection(owner,trigger,scope);
    assert.deepEqual(run.results.map(s=>s.name).sort(),names);
  }
  assert.equal(sources(owner).find(s=>s.id==="company").lastCount,null);
});
