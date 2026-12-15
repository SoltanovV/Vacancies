import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {selectSources} from "../lib/source-selection.mjs";
import {enabledSearchKeywords,matchingSearchKeywords,validateSearchKeywords} from "../lib/search-keywords.mjs";

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),"otklik-sources-"));
const {ensureSources,runCollection,saveJobs}=await import("../build/collector.mjs");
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

test("reposts cannot replace an official posting with the same stored identity",async()=>{
  const owner="posting-owner";
  const direct={id:"stable",url:"https://acme.ru/jobs/backend-17",source:"acme.ru",title:"C# разработчик",company:"Acme",description:"Официальное описание",status:"new",tags:["C#"],foundAt:"2026-12-09T10:00:00Z"};
  assert.equal(await saveJobs(owner,[direct],"2026-12-09T10:00:00Z"),1);
  assert.equal(await saveJobs(owner,[{...direct,source:"Talanto",description:"Текст агрегатора",aggregatorUrl:"https://talanto.work/jobs/17"}],"2026-12-09T10:15:00Z"),0);
  const saved=JSON.parse(db.prepare("SELECT data FROM records WHERE id=?").get(owner+":stable").data);
  assert.equal(saved.source,"acme.ru");
  assert.equal(saved.description,direct.description);
  assert.equal(saved.lastSeenAt,"2026-12-09T10:00:00Z");
  assert.equal(saved.aggregatorUrl,"https://talanto.work/jobs/17");
});

test("keywords distinguish disabled technologies and match literal phrases and aliases",()=>{
  const entries=validateSearchKeywords([{text:"  C++ ",enabled:true},{text:".NET",enabled:false},{text:" ASP.NET ",enabled:true}]);
  assert.deepEqual(enabledSearchKeywords(entries),["C++","ASP.NET"]);
  assert.deepEqual(matchingSearchKeywords("Junior C++ engineer, ASP.NET and .NET 9",enabledSearchKeywords(entries)),["C++","ASP.NET"]);
  assert.deepEqual(matchingSearchKeywords("Junior C engineer using .NET Core",enabledSearchKeywords(entries)),[]);
  assert.deepEqual(matchingSearchKeywords("csharp; ASP.NET",["C#",".NET"]),["C#"]);
  assert.throws(()=>validateSearchKeywords([{text:"C#",enabled:true},{text:"c#",enabled:false}]),/уже есть/);
});

test("manual and scheduled collection use the owner's enabled keywords; an empty set skips requests",async()=>{
  const owner="keyword-owner";
  insert(owner,"system","sources-v6",{initialized:true});
  insert(owner,"source","talanto",{id:"talanto",name:"Talanto",kind:"board",url:"https://talanto.work/"});
  insert(owner,"settings","search-keywords",{items:[{text:"PostgreSQL",enabled:true},{text:".NET",enabled:false}]});
  const update=db.prepare("UPDATE records SET data=? WHERE id=?");
  const queryTerms=[];
  const fixtures=[
    {id:"96db26fe-eeda-4941-b1ba-aadc4fe77a22",title:"Backend developer",skills:["PostgreSQL"]},
    {id:"c9b6848b-132e-4ab1-b64f-65ad57064fc3",title:".NET разработчик",skills:[".NET","Kafka","TeamCity"]},
    {id:"c9b6848b-132e-4ab1-b64f-65ad57064fc4",title:"PHP-разработчик",skills:["SQL",".NET"]},
    {id:"c9b6848b-132e-4ab1-b64f-65ad57064fc5",title:"Java-разработчик",skills:["SQL"]}
  ].map(item=>({...item,company:"Пример",published_at:new Date().toISOString(),is_active:true,location:"Россия"}));
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(input);
    assert.equal(url.origin,"https://talanto.work");
    if(url.pathname==="/api/jobs/"){
      queryTerms.push(url.searchParams.get("skill"));
      return Response.json({items:fixtures,total:fixtures.length});
    }
    return Response.json(fixtures.find(item=>url.pathname.endsWith("/"+item.id)));
  };
  try{
    const manual=await runCollection(owner,"manual","boards");
    assert.deepEqual(manual.run.keywords,["PostgreSQL"]);
    assert.equal(manual.run.added,1);
    assert.deepEqual(db.prepare("SELECT json_extract(data,'$.title') AS title FROM records WHERE kind='job' AND owner=?").all(owner).map(row=>row.title),["Backend developer"]);
    update.run(JSON.stringify({items:[{text:"PostgreSQL",enabled:false},{text:".NET",enabled:true},{text:"SQL",enabled:true}]}),owner+":search-keywords");
    const scheduled=await runCollection(owner,"schedule");
    assert.deepEqual(scheduled.run.keywords,[".NET"]);
    assert.equal(scheduled.run.added,1);
    assert.equal(scheduled.run.totalJobs,1);
    assert.equal(scheduled.run.results[0].count,1);
    const netJob=db.prepare("SELECT data FROM records WHERE kind='job' AND owner=? AND json_extract(data,'$.title')=?").get(owner,".NET разработчик");
    assert.deepEqual(JSON.parse(netJob.data).tags,[".NET","Kafka","TeamCity"]);
    update.run('{"items":[{"text":".NET","enabled":false}]}',owner+":search-keywords");
    const skipped=await runCollection(owner,"schedule");
    assert.equal(skipped.run.sources,0);
    assert.match(skipped.run.skipReason,/отключены/);
    assert.deepEqual(queryTerms,["PostgreSQL",".NET"]);
    const items=[{text:"SQL",enabled:true,group:"primary"},{text:".NET",enabled:true,group:"secondary"}];
    update.run(JSON.stringify({items}),owner+":search-keywords");
    const custom=await runCollection(owner,"schedule");
    assert.deepEqual(custom.run.keywords,["SQL"]);
    assert.equal(custom.run.added,2);
    items[0].enabled=false;
    update.run(JSON.stringify({items}),owner+":search-keywords");
    assert.equal((await runCollection(owner,"manual","boards")).run.sources,0);
    assert.deepEqual(queryTerms,["PostgreSQL",".NET","SQL"]);
  }finally{globalThis.fetch=originalFetch;}
});
