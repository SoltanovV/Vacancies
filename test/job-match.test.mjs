import test from "node:test";
import assert from "node:assert/strict";
import {extractSkills,matchJob,compareJobs} from "../lib/job-match.mjs";
import {vacancyKeywordSuggestions} from "../lib/vacancy-keywords.mjs";

test("scores count distinct recognized requirements and use views to break ties",()=>{
  const resume=extractSkills("С# / .NET Core. Postgres.");
  assert.deepEqual(resume,["C#",".NET","PostgreSQL"]);
  const high={id:"high",title:"C# .NET",description:"PostgreSQL, C# и Postgres",foundAt:"1"};
  const tie={...high,id:"tie",foundAt:"0"};
  const lower={id:"lower",title:".NET разработчик",description:"Docker",foundAt:"2"};
  const unknown={id:"unknown",title:"Разработчик",description:"Работа в команде",foundAt:"3"};
  assert.deepEqual(matchJob(lower,resume),{percent:50,matched:[".NET"],missing:["Docker"]});
  assert.equal(matchJob(unknown,resume).percent,null);
  const items=[lower,high,unknown,tie];
  const scores=new Map(items.map(job=>[job.id,matchJob(job,resume)]));
  const viewed=new Set(["high"]);
  assert.deepEqual(items.sort((a,b)=>compareJobs(a,b,scores,viewed)).map(job=>job.id),["tie","high","lower","unknown"]);
});

test("keyword suggestions count each vacancy once and keep searchable spellings",()=>{
  const found=vacancyKeywordSuggestions([
    {title:"Разработчик C#",description:"Docker, Docker и Postgres / PostgreSQL",tags:["docker","Dapper"]},
    {title:"Backend developer",description:"DOCKER и Postgres",tags:["TeamCity"]},
    {title:"В архиве",description:"Linux и Docker",availability:"closed"},
    {title:"Скрыта",description:"Redis и Postgres",status:"hidden"}
  ]);
  const counts=Object.fromEntries(found.map(({text,count})=>[text,count]));
  assert.deepEqual(counts,{Docker:2,Postgres:2,"C#":1,Dapper:1,PostgreSQL:1,TeamCity:1});
  assert.equal(found[0].text,"Docker");
});
