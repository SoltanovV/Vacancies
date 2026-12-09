import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
import {vacancyStats} from "../lib/vacancy-stats.mjs";

test("statistics use the chosen timezone and group active, archived and hidden listings correctly",()=>{
  const jobs=[
    {url:"https://example.ru/jobs/dotnet",company:"ООО Пример",foundAt:"2026-12-08T22:10:00Z",tags:["C#","c#"],remote:true},
    {url:"https://talanto.work/jobs/second",company:"Пример",foundAt:"2026-12-09T01:00:00Z",tags:["C#",".NET"]},
    {url:"https://example.ru/jobs/closed",company:"Архив",foundAt:"2026-12-03T22:10:00Z",tags:[],availability:"closed"},
    {url:"https://example.ru/jobs/hidden",company:"Скрыто",foundAt:"2026-12-09T01:00:00Z",tags:["C#"],status:"hidden"},
    {url:"https://example.ru/jobs/older",company:"Компания",foundAt:"2026-12-02T10:00:00Z",tags:["SQL"]}
  ];
  const stats=vacancyStats(jobs,7,"Europe/Kaliningrad",Date.parse("2026-12-09T09:00:00Z"));
  assert.equal(stats.newCount,3);
  assert.equal(stats.buckets[6].count,2);
  assert.equal(stats.buckets[1].count,1);
  assert.equal(stats.active,3);
  assert.equal(stats.archived,1);
  assert.equal(stats.remote,1);
  assert.equal(stats.companies,2);
  assert.equal(stats.direct,2);
  assert.equal(stats.board,1);
  assert.deepEqual(stats.topTech[0],{label:"C#",count:2});
});

test("career discovery recognizes employer-linked hiring pages and filters expired or foreign structured postings",async()=>{
  const {outputFiles} = await build({entryPoints:["lib/career-pages.ts"],write:false,
    bundle:true,platform:"node",format:"esm",loader:{".crt":"text"}});
  const {careerLinks,structuredCareerJobs}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
  const home=new URL("https://example.ru/");
  const links=careerLinks(
    '<a href="https://hiring.example.net/team">Работа у нас</a><a href="https://hh.ru/employer/123">Вакансии</a>'+
    '<a href="/career/vacancies/dotnet">C# разработчик</a><a href="/company">О нас</a>',home);
  assert.deepEqual(links.map(url=>url.href),["https://hiring.example.net/team"]);
  const job={title:"Разработчик C#",description:"ASP.NET",url:"/jobs/backend",jobLocation:{address:{addressCountry:"RU",addressLocality:"Москва"}},"@type":"JobPosting"};
  const html='<script type="application/ld+json">'+JSON.stringify({"@graph":[job,
    {...job,url:"/jobs/closed",validThrough:"2020-01-01"},
    {...job,url:"/jobs/foreign",jobLocation:{address:{addressCountry:"US"}}}]})+'</script>';
  const jobs=await structuredCareerJobs(html,home,"Пример",Date.parse("2026-12-09"));
  assert.equal(jobs.length,1);
  assert.equal(jobs[0].url,"https://example.ru/jobs/backend");
  assert.equal(jobs[0].location,"Москва");
});
