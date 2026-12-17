import {changeApplication,getApplications} from "../../../server/application-board.mjs";
import {groupVacancies} from "../../../lib/vacancy-records.mjs";
import {checkOwnerVacancy} from "../../../lib/vacancy-availability";
import {getViewedJobs, markJobViewed, visitFeed} from "../../../server/feed.mjs";
import {resumeMatch,resumeSearchKeywords,resumeKeywordDraft} from "../../../server/resume-match.mjs";
import {groupedKeywords,matchJob,matchesPlan,searchPlan,visibleVacancies} from "../../../lib/job-match.mjs";
import { runtime as env } from "../../../server/storage.mjs";

import { hash, Job, parseJob, plain, safeUrl, tags } from "../../../lib/jobs";
import { ensureSources, runCollection, savedSearchKeywords, saveJobs, scanSource } from "../../../lib/collector";
import { defaultSchedule, validateSchedule } from "../../../lib/schedule";
import { discoverCareerSources } from "../../../lib/career-discovery";
import { careerKey, careerUrl } from "../../../lib/career-pages";
import {validateSearchKeywords} from "../../../lib/search-keywords.mjs";
const E=env as any;
const careerSearches=new Set<string>();
export const dynamic="force-dynamic";
const json=(data:any,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function put(owner:string,kind:string,id:string,data:any){await E.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.owner=excluded.owner").bind(owner+":"+id,owner,kind,JSON.stringify(data)).run();}
async function rows(owner:string,kind:string){return (await E.DB.prepare("SELECT data FROM records WHERE owner=? AND kind=?").bind(owner,kind).all()).results.map((r:any)=>JSON.parse(r.data));}
async function get(owner:string,id:string){const r=await E.DB.prepare("SELECT data FROM records WHERE id=? AND owner=?").bind(owner+":"+id,owner).first();return r?JSON.parse(r.data):null;}

function updateProfile(owner:string,patch:Record<string,string>){
 return E.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,'profile',?) "+
   "ON CONFLICT(id) DO UPDATE SET data=json_patch(records.data,excluded.data) WHERE records.owner=excluded.owner")
  .bind(owner+":profile",owner,JSON.stringify(patch));
}

async function uploadResume(owner:string,file:File){
 if(file.size>5_000_000||file.size<1||!file.name.toLowerCase().endsWith(".pdf"))throw Error("Загрузите резюме в PDF до 5 МБ.");
 const contents=Buffer.from(await file.arrayBuffer());
 if(contents.subarray(0,5).toString()!=="%PDF-")throw Error("Файл не является PDF.");
 const profileId=owner+":profile";
 const resumeKey=owner+"/resume/"+crypto.randomUUID()+".pdf";
 const resumeName=file.name.replace(/[\r\n"\\]/g,"_").slice(0,120);
 await E.DB.batch([
  E.DB.prepare("INSERT INTO files (key,content) VALUES (?,?)").bind(resumeKey,contents),
  E.DB.prepare("DELETE FROM files WHERE key=(SELECT json_extract(data,'$.resumeKey') FROM records WHERE id=? AND owner=?) "+
    "AND NOT EXISTS (SELECT 1 FROM records WHERE kind='profile' AND id<>? AND json_extract(data,'$.resumeKey')=files.key)")
   .bind(profileId,owner,profileId),
  updateProfile(owner,{resumeKey,resumeName})
 ]);

 if((await savedSearchKeywords(owner))!==undefined)return json({ok:true,message:"Резюме загружено."});
 const {state,items}=await resumeKeywordDraft(owner,{resumeKey});
 const keywords=searchPlan(items).required;
 if(!keywords.length)return json({ok:true,message:state==="unreadable"
  ?"Резюме загружено. Для автоподбора нужен PDF с выделяемым текстом."
  :"Резюме загружено. Основные технологии в нём не распознаны."});

 validateSearchKeywords(items);
 const seeded=await E.DB.prepare("INSERT INTO records (id,owner,kind,data) "+
   "SELECT ?,?,'settings',? WHERE EXISTS (SELECT 1 FROM records WHERE id=? AND owner=? AND json_extract(data,'$.resumeKey')=?) "+
   "ON CONFLICT(id) DO NOTHING")
  .bind(owner+":search-keywords",owner,JSON.stringify({items}),profileId,owner,resumeKey).run();
 return json({ok:true,message:seeded.meta.changes
  ?"Резюме загружено. Основной стек — "+keywords.join(" · ")+". Дополнительных навыков — "+(items.length-keywords.length)+"."
  :"Резюме загружено."});
}

export async function GET(u:{userId:string}){if(!u)return json({error:"Войдите в личный кабинет."},401);try{await ensureSources(u.userId);
 const saved=await savedSearchKeywords(u.userId);
 const searchKeywords=groupedKeywords(saved);
 const jobs=visibleVacancies(groupVacancies(await rows(u.userId,"job")),searchPlan(searchKeywords));
 return json({schedule:{...defaultSchedule,...await get(u.userId,"search-schedule")},searchKeywords,hasSavedKeywords:saved!==undefined,searchRun:await get(u.userId,"search-run"),scheduler:await get(u.userId,"scheduler-service"),profile:await get(u.userId,"profile")||{},jobs,sources:await rows(u.userId,"source"),manualApplications:getApplications(u.userId)});}catch{return json({error:"Не удалось загрузить данные. Попробуйте обновить страницу."},503);}}
export async function POST(request:Request,u:{userId:string}){
 if(!u)return json({error:"Войдите в личный кабинет."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Недопустимый источник запроса."},403);
 try{
  if(Number(request.headers.get("content-length")||0)>8_000_000)throw Error("Слишком большой запрос.");
  if(request.headers.get("content-type")?.includes("multipart/form-data")){
   const file=(await request.formData()).get("file");
   if(!(file instanceof File))throw Error("Загрузите резюме в PDF до 5 МБ.");
   return await uploadResume(u.userId,file);
  }
  const b=await request.json() as any;
  if(b.action==="resumeKeywords"){
   return json(await resumeKeywordDraft(u.userId,await get(u.userId,"profile")));
  }
  if(b.action==="searchKeywords"){
   const items=groupedKeywords(validateSearchKeywords(b.items));
   await put(u.userId,"settings","search-keywords",{items});
   return json({ok:true,message:"Ключевые слова сохранены."});
  }
  if(b.action==="exportJobs"){
   const owner=u.userId;
   return json({jobs:await rows(owner,"job"),sources:await rows(owner,"source"),manualApplications:getApplications(owner),
    applications:(await E.DB.prepare("SELECT * FROM applications WHERE owner=? ORDER BY created_at DESC").bind(owner).all()).results});
  }
  if(b.action==="manualApplication"){
   const result=changeApplication(u.userId,b);
   return result.error?json({error:result.error},result.status):json({ok:true,entries:result.entries});
  }

  if(b.action==="visitFeed"){
   const owner=u.userId;
   const profile=await get(owner,"profile");
   const [ranking,primary,settings]=await Promise.all([
    resumeMatch(owner,profile),resumeSearchKeywords(owner,profile),savedSearchKeywords(owner)
   ]);
   const plan=searchPlan(settings);
   const feed=visitFeed(owner,Date.now(),plan);
   const scores=ranking.state==="ready"||plan.optional.length
    ? feed.jobs.map(job=>[job.id,matchJob(job,ranking.skills,primary.keywords,plan.optional)])
    : [];
   const viewed=new Set(getViewedJobs(owner));
   const viewedIds=feed.jobs.filter(job=>job.memberIds.some(id=>viewed.has(id))).map(job=>job.id);
   return json({...feed,viewedIds,scores,matchState:ranking.state});
  }
  if(b.action==="checkVacancy"){
   const state=await checkOwnerVacancy(u.userId,String(b.id));
   return json({ok:true,message:state==="closed"?"Набор закрыт. Вакансия в архиве.":state==="open"?"Вакансия открыта.":"Не удалось подтвердить статус вакансии."});
  }
  if(b.action==="viewJob"){
   if(typeof b.id!=="string"||!markJobViewed(u.userId,b.id))return json({error:"Вакансия не найдена."},404);
   return json({ok:true});
  }
  if(b.action==="profile"){
   await updateProfile(u.userId,{name:String(b.name||"").slice(0,120),email:String(b.email||"").trim().slice(0,160),
    level:String(b.level||"any").slice(0,30),city:String(b.city||"").slice(0,120)}).run();
   return json({ok:true});
  }
  if(b.action==="discoverCareerSources"){
   const query=typeof b.query==="string"?b.query.trim().slice(0,500):"";
   const owner=u.userId;
   if(careerSearches.has(owner))return json({error:"Поиск карьерных сайтов уже выполняется."},409);
   careerSearches.add(owner);
   try{
    await ensureSources(owner);
    return json(await discoverCareerSources(query,await rows(owner,"job"),await rows(owner,"source")));
   }finally{careerSearches.delete(owner);}
  }
  if(b.action==="source"){
   const owner=u.userId;
   await ensureSources(owner);
   const discovered=b.kind==="career";
   const address=discovered?careerUrl(String(b.url)):safeUrl(String(b.url));
   if(!address)throw Error("Укажи публичный адрес сайта работодателя.");
   const url=address.href,id="source-"+await hash(url);
   const sources=await rows(owner,"source");
   if(sources.some(source=>source.id===id || (discovered&&careerKey(source.url)===careerKey(url))))return json({ok:true,message:"Этот источник уже в списке."});
   if(sources.length>=200)throw Error("Можно добавить до 200 источников.");
   await put(owner,"source",id,{id,url,name:String(b.name||address.hostname).trim().slice(0,120)||address.hostname,lastScan:null,
    ...(discovered?{kind:"career",enabled:true}:{})});
   return json({ok:true,message:"Сайт добавлен в автопоиск."});
  }
  if(b.action==="deleteSource"){await E.DB.prepare("DELETE FROM records WHERE id=? AND owner=? AND kind='source'").bind(u.userId+":"+b.id,u.userId).run();return json({ok:true});}
  if(b.action==="import"){
   const settings=await savedSearchKeywords(u.userId);
   const plan=searchPlan(settings);
   const j=await parseJob(String(b.url),String(b.company||""),undefined,settings&&plan.required.length?plan.required:undefined);
   if(plan.required.length&&!matchesPlan(j,plan))throw Error("Вакансия не подходит под выбранные технологии.");
   await saveJobs(u.userId,[j]);return json({ok:true,message:"Вакансия добавлена. Отклик доступен на странице источника."});}
  if(b.action==="scan"){const source=await get(u.userId,String(b.id));if(!source?.url)throw Error("Источник не найден.");const result=await scanSource(u.userId,source);return json({ok:true,result,message:`${result.name}: найдено ${result.count}, новых ${result.added}. ${result.error}`});}
  if(b.action==="searchCompanies")return json(await runCollection(u.userId,"manual","companies"));
  if(b.action==="searchBoards")return json(await runCollection(u.userId,"manual","boards"));
  if(b.action==="searchAll")return json(await runCollection(u.userId));
  if(b.action==="searchSchedule"){const validated=validateSchedule(b);const previous=await get(u.userId,"search-schedule")||{};await put(u.userId,"settings","search-schedule",{...previous,...validated,revision:crypto.randomUUID(),lastSlot:undefined});return json({ok:true,message:validated.enabled?"Расписание поиска сохранено.":"Автоматический поиск выключен."});}
  if(b.action==="toggleSource"){const source=await get(u.userId,String(b.id));if(!source?.url)throw Error("Источник не найден.");await put(u.userId,"source",source.id,{...source,enabled:b.enabled===true});return json({ok:true});}
  if(b.action==="search"){
   const settings=await savedSearchKeywords(u.userId);
   const plan=searchPlan(settings);
   const keywords=settings?plan.required:undefined;
   if(!plan.required.length)return json({ok:true,message:"Поиск пропущен. Включи хотя бы одно слово в основном стеке."});
   const expression=keywords?plan.required.map(word=>'"'+word+'"').join(" OR "):"C# OR .NET";
   const q=new URLSearchParams({text:expression,area:"113",per_page:"30",order_by:"publication_time",search_field:"name"});
   if(["noExperience","between1And3","between3And6","moreThan6"].includes(b.experience))q.set("experience",b.experience);
   if(b.remote)q.set("schedule","remote");
   const headers:Record<string,string>={"HH-User-Agent":"PersonalDotnetJobFinder/1.0"};if(E.HH_ACCESS_TOKEN)headers.Authorization="Bearer "+E.HH_ACCESS_TOKEN;
   const r=await fetch("https://api.hh.ru/vacancies?"+q,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("Поиск hh.ru сейчас недоступен ("+r.status+"). Используйте поиск по сайтам компаний; для hh.ru может потребоваться подключение API.");const payload=await r.json() as any;let added=0;
   for(const v of payload.items||[]){const id=await hash(v.alternate_url);if(await get(u.userId,id))continue;const sal=v.salary;const j:Job={id,title:v.name,company:v.employer?.name||"Компания",url:v.alternate_url,location:v.area?.name||"Россия",salary:sal?`${sal.from?"от "+Number(sal.from).toLocaleString("ru-RU"):""}${sal.to?" до "+Number(sal.to).toLocaleString("ru-RU"):""} ${sal.currency==="RUR"?"₽":sal.currency}`:"Зарплата не указана",tags:tags(v.name+" "+(v.snippet?.requirement||""),keywords),email:v.contacts?.email||"",description:plain((v.snippet?.requirement||"")+" "+(v.snippet?.responsibility||"")),source:"hh.ru",status:"new",foundAt:new Date().toISOString(),remote:v.schedule?.id==="remote"};
    if(!matchesPlan(j,plan))continue;
    await put(u.userId,"job",id,j);added++;}return json({ok:true,message:`Найдено на hh.ru: ${payload.found}. Добавлено новых: ${added}.`});
  }
  throw Error("Неизвестное действие.");
 }catch(e){return json({error:(e as Error).message||"Не удалось выполнить действие."},400);}
}
