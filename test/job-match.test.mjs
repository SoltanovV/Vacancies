import test from "node:test";
import assert from "node:assert/strict";
import {extractSkills,matchJob,compareJobs,matchesPlan,searchPlan,visibleVacancies} from "../lib/job-match.mjs";
import {vacancyKeywordSuggestions} from "../lib/vacancy-keywords.mjs";

test("scores count distinct recognized requirements and use views to break ties",()=>{
  const resume=extractSkills("С# / .NET Core. Postgres.");
  assert.deepEqual(resume,["C#",".NET","PostgreSQL"]);
  const high={id:"high",title:"C# .NET",description:"PostgreSQL, C# и Postgres",foundAt:"1"};
  const tie={...high,id:"tie",foundAt:"0"};
  const lower={id:"lower",title:".NET разработчик",description:"Docker",foundAt:"2"};
  const unknown={id:"unknown",title:"Разработчик",description:"Работа в команде",foundAt:"3"};
  assert.deepEqual(matchJob(lower,resume),{percent:70,matched:[".NET"],missing:["Docker"],aligned:[".NET"],preferred:[]});
  assert.equal(matchJob(unknown,resume).percent,null);
  const items=[lower,high,unknown,tie];
  const scores=new Map(items.map(job=>[job.id,matchJob(job,resume)]));
  const viewed=new Set(["high"]);
  assert.deepEqual(items.sort((a,b)=>compareJobs(a,b,scores,viewed)).map(job=>job.id),["tie","high","lower","unknown"]);
});

test("shared tools and passing mentions cannot turn other roles into .NET matches",()=>{
  const plan=searchPlan(["C#",".NET","ASP.NET","SQL","Docker","Kafka"]);
  const profile=extractSkills("C# .NET ASP.NET SQL PostgreSQL Docker Kubernetes RabbitMQ Git Kafka Java");
  assert.deepEqual(plan.required,["C#",".NET","ASP.NET"]);
  assert.deepEqual(plan.optional,["SQL","Docker","Kafka"]);
  for(const title of ["Ведущий разработчик python (ии-агенты)/Middle+","PHP-разработчик","Java-разработчик Middle/Senior","Junior Java разработчик","Go-разработчик"]){
    const job={title,tags:["SQL","PostgreSQL","Docker","Kubernetes","RabbitMQ","Git","Kafka"]};
    assert.equal(matchesPlan(job,plan),false,title);
    job.description="Знакомство с C# и .NET будет плюсом";
    assert.equal(matchesPlan(job,plan),false,title);
    assert.ok(matchJob(job,profile,["C#",".NET"]).percent<=25,title);
  }
  assert.equal(matchesPlan({title:"Backend developer",tags:["SQL","Kafka"]},plan),false);
  assert.equal(matchesPlan({title:"Backend developer",tags:["C#"],description:"Python. Знание C# будет плюсом."},plan),false);
  assert.equal(matchesPlan({title:"Backend developer",tags:[".NET"],description:"Java. Похожие вакансии: .NET developer"},plan),false);
  assert.equal(matchesPlan({title:"Backend developer",description:"Будет плюсом: SQL. Требования: .NET Core"},plan),true);
  assert.equal(matchesPlan({title:"Backend developer",description:"Продукт на ASP.NET Core"},plan),true);
  assert.equal(matchesPlan({title:"Разработчик С#"},plan),true);
  assert.equal(matchesPlan({title:"Java / .NET developer"},plan),true);
  assert.equal(matchesPlan({title:"Java developer",description:"Разработка C#"},searchPlan(["JavaScript","C#"])),false);
  assert.equal(matchesPlan({title:"JavaScript developer",description:"Сервисы Java"},searchPlan(["Java","SQL"])),false);
  assert.equal(matchesPlan({title:"Python developer"},searchPlan(["Python","SQL"])),true);
  assert.equal(matchesPlan({title:"Backend engineer",tags:["PostgreSQL"]},searchPlan(["PostgreSQL"])),true);
});

test("title evidence and extra skills affect ordering without a perfect score for a single term",()=>{
  const skills=extractSkills("C# .NET SQL Docker Git");
  const jobs=[
    {id:"generic",title:"Backend developer",description:"C#"},
    {id:"short",title:"C# developer"},
    {id:"extra",title:"C# developer",tags:["Git","SQL"]},
    {id:"preferred",title:"C# developer",tags:["Docker","SQL"]}
  ].map(job=>({...job,foundAt:"1"}));
  const scores=new Map(jobs.map(job=>[job.id,matchJob(job,skills,["C#"],["Docker"])]));
  assert.deepEqual(jobs.map(job=>scores.get(job.id).percent),[60,70,100,100]);
  assert.deepEqual(jobs.sort((a,b)=>compareJobs(a,b,scores,new Set())).map(job=>job.id),["preferred","extra","short","generic"]);
});

test("saved vacancies reappear when keywords change and the archive stays accessible",()=>{
  const jobs=[{title:"C# developer"},{title:"PHP developer"},{title:"Java developer",availability:"closed"}];
  assert.deepEqual(visibleVacancies(jobs,searchPlan(["C#","SQL"])),[jobs[0],jobs[2]]);
  assert.deepEqual(visibleVacancies(jobs,searchPlan(["PHP"])),[jobs[1],jobs[2]]);
  assert.deepEqual(visibleVacancies(jobs,searchPlan([])),jobs);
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
