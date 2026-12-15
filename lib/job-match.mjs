import {defaultSearchKeywords,matchingSearchKeywords} from "./search-keywords.mjs";

export const stacks=[
  ["C#",".NET","ASP.NET","F#","VB.NET","Blazor","WPF","WinForms","Avalonia","Unity","Entity Framework","Dapper","LINQ"],
  ["Java","Kotlin","Spring Boot","Spring","Android"],
  ["TypeScript","JavaScript","Node.js","NestJS","React","Angular","Vue"],
  ["Python","Django","FastAPI","Flask"],
  ["C++","Qt","Unreal Engine"],
  ["Go"],["Rust"],["Swift"],["PHP","Laravel","Symfony"],["Ruby","Ruby on Rails"],["1С"]
];
const family=new Map(stacks.flatMap(group=>group.map(skill=>[skill,group[0]])));
const coreSkills=skills=>skills.filter(skill=>family.has(skill));

// Aliases collapse to one requirement: repeated mentions never increase the score.
const vocabulary = {
  "C#": "[cс]\\s*#|c[- ]?sharp", ".NET": "\\.\\s*net(?:\\s*(?:core|framework))?|net (?:core|framework)|dotnet|asp\\.?net",
  "ASP.NET": "asp\\.?net(?:\\s+core)?", "Entity Framework": "entity framework(?: core)?|ef\\s*(?:core|6)",
  SQL: "sql|t-sql|tsql", PostgreSQL: "postgres(?:ql)?|постгрес", "SQL Server":"(?:ms\\s*)?sql server|ms\\s?sql",
  MySQL:"mysql", Oracle:"oracle", MongoDB:"mongo(?:db)?", Redis:"redis", ClickHouse:"clickhouse",
  Docker:"docker|докер", Kubernetes:"kubernetes|k8s|кубернетес", Kafka:"kafka|кафк[аи]", RabbitMQ:"rabbit\\s?mq",
  REST:"rest(?:ful)?", gRPC:"grpc", GraphQL:"graphql", Git:"git", "CI/CD":"ci\\s*[/&-]\\s*cd",
  Linux:"linux|линукс", WPF:"wpf", WinForms:"winforms|windows forms", Avalonia:"avalonia", Unity:"unity",
  Blazor:"blazor", Dapper:"dapper", LINQ:"linq", "C++":"c\\+\\+", Python:"python", Java:"java(?!\\s+script)", Go:"golang|go(?=$|[,;/|)]|[- ]+(?:developer|engineer|language|разработ))",
  JavaScript:"javascript|java script|js", TypeScript:"typescript|ts", React:"react(?:js)?", Angular:"angular", Vue:"vue(?:\\.js)?",
  "F#":"f#", "VB.NET":"vb\\.net", Kotlin:"kotlin", "Spring Boot":"spring\\s+boot", Spring:"spring(?!\\s+boot)",
  Android:"android", "Node.js":"node\\.?js", NestJS:"nestjs", Django:"django", FastAPI:"fastapi", Flask:"flask",
  Qt:"qt", "Unreal Engine":"unreal\\s+engine", Rust:"rust", Swift:"swift", PHP:"php", Laravel:"laravel",
  Symfony:"symfony", Ruby:"ruby", "Ruby on Rails":"ruby\\s+on\\s+rails|rails", "1С":"1[cс]",
  Azure:"azure", AWS:"aws", Elasticsearch:"elastic\\s?search", Prometheus:"prometheus", Grafana:"grafana",
  "Микросервисы":"microservices?|микросервис[\\p{L}]*", "Модульные тесты":"unit[ -]?tests?|unit[ -]?testing|юнит[ -]?тест[\\p{L}]*|модульн[\\p{L}]*\\s+тест[\\p{L}]*",
  xUnit:"xunit", NUnit:"nunit", "ООП":"ооп|oop", SOLID:"solid"
};
const patterns = Object.entries(vocabulary).map(([skill, pattern]) =>
  [skill, new RegExp("(?<![\\p{L}\\p{N}_])(?:" + pattern + ")(?![\\p{L}\\p{N}_])", "iu")]);
const mentionPatterns=patterns.map(([label,pattern])=>[label,new RegExp(pattern.source,"giu")]);

const cleanSkillText=text=>text.normalize("NFKC").replace(/[\u00ad\u200b]/g, "").replace(/[\r\n]+/g," ");

export function extractSkills(text) {
  const clean=cleanSkillText(text);
  return patterns.filter(([,pattern]) => pattern.test(clean)).map(([skill]) => skill);
}

export function extractSkillMentions(text){
  const clean=cleanSkillText(text);
  return mentionPatterns.flatMap(([label,pattern])=>
    [...new Set(clean.match(pattern)??[])].map(mention=>({label,mention})));
}

function jobText(job){
  const raw=job.description??"";
  // Some company pages include recommendations inside the job's <main>.
  const description=raw.split(/(?:похожие|другие|рекомендуемые)\s+вакансии|(?:similar|related)\s+(?:jobs|vacancies)/i,1)[0]
    .replace(/(?:будет плюсом|как преимущество|nice to have|будет преимуществом)\s*[:—-]\s*.*?(?=\.\s|[;\n]|$)/gi,"")
    .replace(/(?:знание|опыт (?:работы )?с)\s+[^;\n]{1,60}?\s+(?:будет плюсом|будет преимуществом|не требуется)/gi,"");
  // Legacy tags were also generated from the entire text, including the footer.
  const tags=description===raw?job.tags??[]:(job.tags??[]).filter(tag=>!matchingSearchKeywords(raw,[tag]).length);
  return [job.title,...tags,description].join("\n");
}
const families=skills=>new Set(coreSkills(skills).map(skill=>family.get(skill)));

// Upgrade old lists on read. A legacy search for PostgreSQL alone stays active.
export function groupedKeywords(settings=defaultSearchKeywords){
  const items=settings.map(item=>typeof item==="string"?{text:item,enabled:true}:item);
  if(items.every(item=>item.group))return items;
  const core=items.map(item=>coreSkills(extractSkills(item.text)).length>0);
  const hasPrimary=items.some((item,index)=>item.enabled&&(item.group?item.group==="primary":core[index]));
  return items.map((item,index)=>item.group?item:{
    ...item,group:core[index]||!hasPrimary?"primary":"secondary"
  });
}

export function searchPlan(settings=defaultSearchKeywords){
  const groups=new Map();
  const optional=[];
  for(const {text,enabled,group} of groupedKeywords(settings)){
    if(!enabled)continue;
    if(group==="secondary")optional.push(text);
    else groups.set(text,families(extractSkills(text)));
  }
  return {required:[...groups.keys()],optional,groups};
}

export function matchesPlan(job,plan){
  const hits=matchingSearchKeywords(jobText(job),plan.required);
  if(!hits.length)return false;
  // An explicitly promoted keyword like SQL can qualify a role on its own.
  if(hits.some(word=>!plan.groups.get(word).size))return true;
  // An explicit role wins over a secondary technology mentioned in the body.
  const title=families(extractSkills(job.title??""));
  return !title.size||hits.some(word=>[...plan.groups.get(word)].some(key=>title.has(key)));
}

// Re-evaluate old cards without modifying records, views or closed vacancies.
export function visibleVacancies(jobs,plan){
  if(!plan.required.length)return jobs;
  return jobs.filter(job=>job.availability==="closed"||matchesPlan(job,plan));
}

export function matchJob(job, resumeSkills, primary=resumeSkills, optional=[]) {
  const text=jobText(job);
  const skills = extractSkills(text);
  const matched = skills.filter(skill => resumeSkills.includes(skill));
  const missing = skills.filter(skill => !resumeSkills.includes(skill));
  const preferred=matchingSearchKeywords(text,optional);
  const title=coreSkills(extractSkills(job.title??""));
  const main=title.length?title:coreSkills(skills);
  const focus=families(primary);
  const aligned=main.filter(skill=>focus.has(family.get(skill))&&matched.includes(skill));
  let percent=null;
  if(skills.length&&resumeSkills.length){
    // Reserve most points for the role. A short title alone is weak evidence
    // for a perfect fit. Repeated terms and aliases cannot add points.
    const extras=skills.filter(skill=>!main.includes(skill));
    const covered=extras.filter(skill=>matched.includes(skill)).length;
    percent=aligned.length
      ? Math.round((title.length?70:60)*aligned.length/main.length+30*covered/Math.max(2,extras.length))
      : Math.round(25*matched.length/skills.length);
  }
  return {percent,matched,missing,aligned,preferred};
}

export function compareJobs(a,b,scores,viewed) {
  const score = id => scores.get(id)?.percent ?? -1;
  const preferred=id=>scores.get(id)?.preferred?.length??0;
  return score(b.id)-score(a.id) || preferred(b.id)-preferred(a.id) || Number(viewed.has(a.id))-Number(viewed.has(b.id)) ||
    b.foundAt.localeCompare(a.foundAt) || a.id.localeCompare(b.id);
}
