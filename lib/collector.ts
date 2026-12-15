import {groupVacancies,isBoardJob} from "./vacancy-records.mjs";
import { isAlfaCatalog, searchAlfa } from "./alfa";
import { hash, Job, parseJob, plain, publicHtml, safeUrl, tags, vacancyLinks, dotnet, emailPattern } from "./jobs";
import { isDeveloper, inlineJobs } from "./source-parsers";
import { russianJobsUrl, russianSkillsUrl, searchHabr, searchHabrKeywords, searchRussianJobs, searchRussianSkills } from "./market-search";
import { talantoUrl, searchTalanto } from "./talanto";
import { get, put, rows, runtime } from "./store";
import { isBoard, selectSources } from "./source-selection.mjs";
import {careerSitemap,linkedJobs,structuredCareerJobs} from "./career-pages";
import {postingUrl} from "./vacancy-records.mjs";
import {extraSearchTerms} from "./search-keywords.mjs";
import {matchesPlan,searchPlan} from "./job-match.mjs";
export const baseSources=[
 {name:"Хабр Карьера · .NET",url:"https://career.habr.com/vacancies/skills/net",kind:"board"},
 {name:"Хабр Карьера · C#",url:"https://career.habr.com/vacancies/programmist_c_sharp",kind:"board"},
 {name:"IBS",url:"https://ibs.ru/career/jobs/",kind:"company"},
 {name:"ЭОС",url:"https://eos.ru/vakansii/",kind:"inline"},
 {name:"MalahitSoft",url:"https://www.malahitsoft.ru/karera-u-nas/",kind:"inline"},
 {name:"CTI Soft",url:"https://www.ctisoft.ru/vacancy",kind:"inline"},
 {name:"Лаборатория Касперского",url:"https://careers.kaspersky.ru/vacancies?category=32645",kind:"company"},
 {name:"Directum",url:"https://career.directum.ru/vacancy",kind:"company"},
 {name:"Контур",url:"https://kontur.ru/career/vacancies",kind:"company"},
];
const additionalSources = [
 {name:"Работа России · C# и .NET по всей РФ",url:russianJobsUrl,kind:"board"},
 {name:"Хабр Карьера · поиск .NET",url:"https://career.habr.com/vacancies?q=.NET",kind:"board"},
 {name:"Хабр Карьера · поиск C#",url:"https://career.habr.com/vacancies?q=C%23",kind:"board"},
 {name:"Chibbis",url:"https://job.chibbis.ru/dir",kind:"inline"},
 {name:"КриптоПро",url:"https://cryptopro.ru/job",kind:"inline"},
 {name:"Элисофт",url:"https://elisoft.spb.ru/Jobs/DeveloperNetFullStack",kind:"detail"},
 {name:"Pyrus",url:"https://pyrus.com/ru/jobs/backend-developer-integrations",kind:"detail"},
 {name:"АВ Софт",url:"https://avsw.ru/about/vacancies/developers/web-backend-razrabotchik",kind:"detail"},
 {name:"Ozon Tech",url:"https://ozon.tech/vacancies/139297446/",kind:"detail"},
 {name:"Т-Банк",url:"https://www.tbank.ru/career/it/vacancy/achinsk/net-developer/1dbc9d58-d24c-434c-9d67-547d6b85c322/",kind:"detail"}
];
async function ensureOriginalSources(owner:string){
 if(await get(owner,"source-ids-v4"))return;
 for(const [marker,sources] of [["sources-v2",baseSources],["sources-v3",additionalSources]] as const){
  if(await get(owner,marker))continue;
  for(const s of sources){
   const id=await hash(s.url);
   if(!await get(owner,id))await put(owner,"source",id,{...s,id,lastScan:null,enabled:true});
  }
  await put(owner,"system",marker,{initialized:true});
 }
 // Source and vacancy URLs can coincide for a single-role career page.
 await runtime.DB.prepare("UPDATE records SET id=? || ':source-' || json_extract(data,'$.id'), data=json_set(data,'$.id','source-' || json_extract(data,'$.id')) WHERE owner=? AND kind='source' AND json_extract(data,'$.id') NOT LIKE 'source-%'").bind(owner,owner).run();
 await put(owner,"system","source-ids-v4",{initialized:true});
}
async function ensureBoardSources(owner: string) {
 if (await get(owner,"sources-v5")) return;
 await ensureOriginalSources(owner);
 for (const [name,url] of [["Работа России · C# в описаниях и навыках",russianSkillsUrl],["Talanto · вакансии разработчиков по России",talantoUrl]]) {
  const id="source-"+await hash(url);
  if (!await get(owner,id)) await put(owner,"source",id,{id,name,url,kind:"board",enabled:true,lastScan:null});
 }
 await put(owner,"system","sources-v5",{initialized:true});
}
const newSources = [
 {name:"Галактика",url:"https://galaktika.ru/career",kind:"company"},
 {name:"РадарИТ",url:"https://www.radarit.ru/career/",kind:"inline"},
 {name:"SimbirSoft",url:"https://www.simbirsoft.com/vacancies/",kind:"company"},
 {name:"МТС Банк",url:"https://job.mtsbank.ru/vacancies",kind:"company"},
 {name:"Синтеллект (TESSA)",url:"https://www.mytessa.ru/company/career/",kind:"company"},
 {name:"ICL",url:"https://icl.ru/career/jobs/",kind:"company"},
 {name:"Контур · Хабр Карьера",url:"https://career.habr.com/companies/skbkontur/vacancies",kind:"board"},
 {name:"Ozon Tech · Хабр Карьера",url:"https://career.habr.com/companies/ozon/vacancies",kind:"board"},
];
export async function ensureSources(owner:string) {
 if(await get(owner,"sources-v6"))return;
 await ensureBoardSources(owner);
 const insert=runtime.DB.prepare("INSERT OR IGNORE INTO records (id,owner,kind,data) VALUES (?,?,?,?)");
 const changes=[];
 for(const source of newSources){
  const id="source-"+await hash(source.url);
  changes.push(insert.bind(owner+":"+id,owner,"source",JSON.stringify({...source,id,lastScan:null,enabled:true})));
 }
 const oldUrl=additionalSources.find(s=>s.name==="Т-Банк")!.url;
 const oldKey=owner+":source-"+await hash(oldUrl);
 const url="https://www.tbank.ru/career/vacancies/it/?tcareer_it_specialization=net";
 const id="source-"+await hash(url);
 changes.push(runtime.DB.prepare("INSERT OR IGNORE INTO records SELECT ?,owner,kind,json_set(json_remove(data,'$.status','$.error','$.lastCount','$.lastAdded'),'$.url',?,'$.id',?,'$.kind','company','$.lastScan',NULL) FROM records WHERE id=? AND owner=? AND kind='source' AND json_extract(data,'$.url')=?").bind(owner+":"+id,url,id,oldKey,owner,oldUrl));
 changes.push(runtime.DB.prepare("DELETE FROM records WHERE id=? AND owner=? AND kind='source' AND json_extract(data,'$.url')=?").bind(oldKey,owner,oldUrl));
 changes.push(insert.bind(owner+":sources-v6",owner,"system",'{"initialized":true}'));
 await runtime.DB.batch(changes);
}
export async function saveJobs(owner:string,jobs:Job[],observedAt=new Date().toISOString()){
 const unique=[...new Map(jobs.map(job=>[job.id,job])).values()];
 const inserted=new Set<string>();
 const insert=runtime.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,'job',?) ON CONFLICT(id) DO NOTHING");
 const existing=runtime.DB.prepare("SELECT data FROM records WHERE id=? AND owner=? AND kind='job'");
 const refresh=runtime.DB.prepare("UPDATE records SET data=json_patch(data,json(?)) WHERE id=? AND owner=? AND kind='job'");
 for(const job of unique){
  const key=owner+":"+job.id;
  const stamp={lastSeenAt:observedAt,checkedAt:observedAt,availability:"open"};
  if(insert.bind(key,owner,JSON.stringify({...job,...stamp})).run().meta.changes){
   inserted.add(job.id);
   continue;
  }
  const row=existing.bind(key,owner).first();
  if(!row)continue;
  const old=JSON.parse(row.data) as Job;
  const links={
   ...(job.originUrl?{originUrl:job.originUrl}:{}),
   ...(job.employerProfileUrl?{employerProfileUrl:job.employerProfileUrl}:{}),
   ...(job.referenceUrl?{referenceUrl:job.referenceUrl}:{}),
   ...(job.aggregatorUrl?{aggregatorUrl:job.aggregatorUrl,aggregatorSource:job.aggregatorSource||job.source}:{})
  };
  if((old.checkedAt??"")>observedAt || (isBoardJob(job)&&!isBoardJob(old))){
   if(Object.keys(links).length)refresh.bind(JSON.stringify(links),key,owner).run();
   continue;
  }
  refresh.bind(JSON.stringify({...links,...stamp,description:job.description,source:job.source,tags:job.tags,
   ...(job.pageKind?{pageKind:job.pageKind}:{})}),key,owner).run();
 }
 if(!inserted.size)return 0;
 return groupVacancies(await rows(owner,"job")).filter(group=>group.memberIds.every(id=>inserted.has(id))).length;
}
function sourceError(cause:unknown){
 const error=cause as Error & {code?:string};
 if(error.message.includes("HTTP 403"))return "Сайт отказал в автоматическом доступе (HTTP 403). Откройте ссылку работодателя вручную.";
 if(error.name==="AbortError"||error.code==="ECONNRESET"||error.code==="ERR_STREAM_PREMATURE_CLOSE")return "Сайт прервал загрузку страницы. Повторите проверку позже.";
 return error.message;
}
export async function savedSearchKeywords(owner:string):Promise<{text:string;enabled:boolean;group?:"primary"|"secondary"}[]|undefined>{
 return (await get(owner,"search-keywords"))?.items;
}

function isGeneralHabr(raw:string){
 try{
  const url=new URL(raw);
  return url.origin==="https://career.habr.com"&&/^\/vacancies(?:\/skills\/[^/]+|\/programmist_c_sharp)?\/?$/.test(url.pathname);
 }catch{return false;}
}

function habrKeywordIsEnabled(raw:string,keywords?:readonly string[]){
 if(!keywords||!isGeneralHabr(raw))return true;
 const url=new URL(raw);
 const fixed=url.pathname.includes("/skills/net")?".net":
  url.pathname.includes("/programmist_c_sharp")?"c#":url.searchParams.get("q")?.toLowerCase();
 return !fixed||!["c#",".net","asp.net"].includes(fixed)||keywords.some(word=>word.toLowerCase()===fixed);
}

type SourceSearchOptions={plan:ReturnType<typeof searchPlan>;keywords?:readonly string[];habrTerms?:readonly string[];extraRussia?:boolean};

export async function scanSource(owner:string,source:any,options?:SourceSearchOptions){
 const configured=options?undefined:await savedSearchKeywords(owner);
 const plan=options?.plan??searchPlan(configured);
 const keywords=options?options.keywords:configured?plan.required:undefined;
 if(!plan.required.length)return {name:source.name,status:"empty",count:0,added:0,error:"Включи хотя бы одно слово в основном стеке."};
 const failed=(reason:any)=>reason?.code!=="VACANCY_KEYWORDS_MISMATCH";
 const started=Date.now();let count=0;let added=0;let detailsFailed=0;
 try{
  let jobs:Job[]=[],warning="",nextPage=source.nextPage,nextKeyword=source.nextKeyword;
  if(source.url===russianJobsUrl)({jobs,warning}=await searchRussianJobs(keywords));
  else if(source.url===russianSkillsUrl){
   nextKeyword=keywords?.find(word=>word.toLowerCase()==="c#")??keywords?.[0]??"C#";
   const page=(source.nextKeyword??"C#")===nextKeyword?Number(source.nextPage)||1:1;
   ({jobs,warning,nextPage}=await searchRussianSkills(page,nextKeyword,keywords));
   if(keywords&&(!options||options.extraRussia)){
    const remaining=keywords.filter(word=>word!==nextKeyword);
    const additional=await searchRussianJobs(remaining);
    jobs.push(...additional.jobs);
    warning=[warning,additional.warning].filter(Boolean).join(" ");
   }
  }
  else if(source.url===talantoUrl)({jobs,warning}=await searchTalanto(keywords));
  else if(isAlfaCatalog(source.url))({jobs,warning}=await searchAlfa(source.url,keywords));
  else if(source.kind==="detail"){
   const parsed=await parseJob(source.url,source.name,undefined,keywords).catch(error=>{if(failed(error))throw error;});
   if(parsed&&isDeveloper(parsed.title,parsed.description,keywords)&&!/вакансия (?:закрыта|в архиве)|приём откликов завершён/i.test(parsed.description))jobs=[parsed];
  }else if(keywords&&!habrKeywordIsEnabled(source.url,keywords)){
   ({jobs,warning}=await searchHabrKeywords(keywords,options?.habrTerms??keywords));
  }else{
  const {html,url}=await publicHtml(source.url);
  if(!isBoard(source)&&isBoard({url}))throw Error("Карьерная страница перенаправляет на агрегатор.");
  if(new URL(url).hostname==="career.habr.com"){
   ({jobs,warning}=await searchHabr(html,url,keywords));
   const terms=options?options.habrTerms:isGeneralHabr(url)?keywords:undefined;
   if(keywords?.length&&terms?.length){
    const additional=await searchHabrKeywords(keywords,terms);
    jobs.push(...additional.jobs);
    warning=[warning,additional.warning].filter(Boolean).join(" ");
   }
  }
  else if(source.kind==="inline")jobs=await inlineJobs(html,url,source.name,keywords);
  else if(source.kind==="career"){
   const page=new URL(url);
   jobs=await structuredCareerJobs(html,page,source.name,Date.now(),keywords);
   const links=new Set([...vacancyLinks(html,url,keywords),...linkedJobs(html,page,keywords)]);
   const signal=AbortSignal.timeout(18000);
   if(!jobs.length&&!links.size){
    for(const entry of await careerSitemap(page,signal))if(postingUrl(entry.href))links.add(entry.href);
   }
   const remaining=[...links].filter(link=>!jobs.some(job=>job.url===link)).slice(0,12);
   for(let i=0;i<remaining.length&&!signal.aborted;i+=3){
    const batch=await Promise.allSettled(remaining.slice(i,i+3).map(async link=>{
     const detail=await publicHtml(link,signal);
     if(isBoard({url:detail.url}))return [];
     const structured=await structuredCareerJobs(detail.html,new URL(detail.url),source.name,Date.now(),keywords);
     if(structured.length)return structured;
     const job=await parseJob(link,source.name,detail,keywords);
     return isDeveloper(job.title,job.description,keywords)?[job]:[];
    }));
    for(const item of batch)if(item.status==="rejected")detailsFailed+=Number(failed(item.reason));else jobs.push(...item.value);
   }
   if(!jobs.length)jobs=await inlineJobs(html,url,source.name,keywords);
   if(signal.aborted)warning="Не все страницы удалось проверить за один проход.";
  }
  else {
   const links=vacancyLinks(html,url,keywords).slice(0,40);
   for(let i=0;i<links.length;i+=3){const batch=await Promise.allSettled(links.slice(i,i+3).map(link=>parseJob(link,source.name,undefined,keywords)));for(const r of batch)if(r.status==="rejected"){detailsFailed+=Number(failed(r.reason));}else if(isDeveloper(r.value.title,r.value.description,keywords))jobs.push(r.value);}
   if(!jobs.length)jobs=await inlineJobs(html,url,source.name,keywords);
  }
  }
  if(!isBoard(source))jobs=jobs.filter(job=>!isBoard(job));
  jobs=jobs.filter(job=>matchesPlan(job,plan));
  count=new Set(jobs.map(j=>j.id)).size;added=await saveJobs(owner,jobs,new Date(started).toISOString());
  const error=warning||(detailsFailed?`Не удалось разобрать страниц: ${detailsFailed}`:"");
  const status=error?(count?"partial":"error"):count?"ok":"empty";
  await put(owner,"source",source.id,{...source,nextPage,nextKeyword,lastScan:new Date().toISOString(),lastCount:count,lastAdded:added,status,error,durationMs:Date.now()-started});return {name:source.name,status,count,added,error};
 }catch(e){const error=sourceError(e);await put(owner,"source",source.id,{...source,lastScan:new Date().toISOString(),lastCount:null,lastAdded:0,status:"error",error,durationMs:Date.now()-started});return {name:source.name,status:"error",count:0,added:0,error};}
}
export async function runCollection(owner:string,trigger="manual",scope:"all"|"companies"|"boards"="all"){
 await ensureSources(owner);
 const runId=crypto.randomUUID(),now=new Date().toISOString();const lock=await runtime.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE json_extract(records.data,'$.expires') < ?").bind(owner+":collector-lock",owner,"lock",JSON.stringify({runId,expires:Date.now()+600000}),Date.now()).run();
 if(!lock.meta.changes)return {ok:false,running:true,message:"Поиск уже выполняется. Дождитесь завершения."};
 const results:any[]=[];const run:any={id:runId,trigger,scope,startedAt:now,status:"running",sources:0,added:0,companies:0,results:[]};await put(owner,"search-run","search-run",run);
 try{
  const configured=await savedSearchKeywords(owner);
  const plan=searchPlan(configured);
  const keywords=configured?plan.required:undefined;
  run.keywords=plan.required;
  if(keywords?.length===0){
   Object.assign(run,{status:"completed",finishedAt:new Date().toISOString(),skipReason:plan.optional.length?"Основной стек отключён.":"Все ключевые слова отключены."});
   await put(owner,"search-run","search-run",run);
   return {ok:true,run,message:"Поиск пропущен. Включи хотя бы одно слово в основном стеке."};
  }
  const enabledSources=selectSources(await rows(owner,"source"),scope);
  const habr=enabledSources.filter((s:any)=>isGeneralHabr(s.url));
  const retained=habr.filter((s:any)=>habrKeywordIsEnabled(s.url,keywords));
  const carrier=retained[0]??habr[0];
  const sources=enabledSources.filter((s:any)=>s.id===carrier?.id||habrKeywordIsEnabled(s.url,keywords));
  const habrTerms=keywords?extraSearchTerms(retained.map((s:any)=>new URL(s.url).searchParams.get("q")).filter(Boolean),keywords):undefined;
  const extraRussia=!sources.some((s:any)=>s.url===russianJobsUrl);
  for(let i=0;i<sources.length;i+=2){
   const batch=await Promise.all(sources.slice(i,i+2).map((s:any)=>scanSource(owner,s,{plan,keywords,habrTerms:s.id===carrier?.id?habrTerms:undefined,extraRussia})));
   results.push(...batch);run.results=results;run.sources=results.length;run.added=results.reduce((n,r)=>n+r.added,0);await put(owner,"search-run","search-run",run);
  }
  const all=groupVacancies(await rows(owner,"job")).filter(job=>job.status!=="hidden"&&job.availability!=="closed"&&matchesPlan(job,plan));
  const key=(j:any)=>String(j.company).trim().toLowerCase();
  run.companies=new Set(all.map(key)).size;run.totalJobs=all.length;run.companiesWithEmail=new Set(all.filter((j:any)=>j.email).map(key)).size;run.finishedAt=new Date().toISOString();run.status=results.some(r=>r.status==="error"||r.status==="partial")?"partial":"completed";await put(owner,"search-run","search-run",run);
  return {ok:true,run,message:`Проверено источников: ${results.length}. Новых вакансий: ${run.added}. Компаний в списке: ${run.companies}.`+(run.status==="partial"?" Есть недоступные страницы — подробности в разделе «Сайты компаний».":"")};
 }catch(e){run.status="error";run.error=(e as Error).message;run.finishedAt=new Date().toISOString();await put(owner,"search-run","search-run",run);throw e;}finally{await runtime.DB.prepare("DELETE FROM records WHERE id=? AND json_extract(data,'$.runId')=?").bind(owner+":collector-lock",runId).run();}
}
