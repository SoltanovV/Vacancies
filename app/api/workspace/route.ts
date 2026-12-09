import {groupVacancies} from "../../../lib/vacancy-records.mjs";
import {checkOwnerVacancy} from "../../../lib/vacancy-availability";
import {getViewedJobs, markJobViewed, visitFeed} from "../../../server/feed.mjs";
import {resumeMatch} from "../../../server/resume-match.mjs";
import {matchJob} from "../../../lib/job-match.mjs";
import {connected,refreshToken} from "../../../server/gmail.mjs";
import { runtime as env } from "../../../server/storage.mjs";

import { dotnet, hash, Job, parseJob, plain, publicHtml, safeUrl, tags, vacancyLinks } from "../../../lib/jobs";
import { ensureSources, runCollection, saveJobs, scanSource } from "../../../lib/collector";
import { defaultSchedule, validateSchedule } from "../../../lib/schedule";
const E=env as any;
export const dynamic="force-dynamic";
const json=(data:any,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function put(owner:string,kind:string,id:string,data:any){await E.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.owner=excluded.owner").bind(owner+":"+id,owner,kind,JSON.stringify(data)).run();}
async function rows(owner:string,kind:string){return (await E.DB.prepare("SELECT data FROM records WHERE owner=? AND kind=?").bind(owner,kind).all()).results.map((r:any)=>JSON.parse(r.data));}
async function get(owner:string,id:string){const r=await E.DB.prepare("SELECT data FROM records WHERE id=? AND owner=?").bind(owner+":"+id,owner).first();return r?JSON.parse(r.data):null;}
export async function GET(u:{userId:string}){if(!u)return json({error:"Войдите в личный кабинет."},401);try{await ensureSources(u.userId);return json({schedule:{...defaultSchedule,...await get(u.userId,"search-schedule")},searchRun:await get(u.userId,"search-run"),scheduler:await get(u.userId,"scheduler-service"),profile:await get(u.userId,"profile")||{},jobs:groupVacancies(await rows(u.userId,"job")),sources:await rows(u.userId,"source"),applications:(await E.DB.prepare("SELECT * FROM applications WHERE owner=? ORDER BY created_at DESC").bind(u.userId).all()).results,gmailReady:connected(u.userId)});}catch{return json({error:"Не удалось загрузить данные. Попробуйте обновить страницу."},503);}}
export async function POST(request:Request,u:{userId:string}){
 if(!u)return json({error:"Войдите в личный кабинет."},401);
 if(request.headers.get("origin")!==new URL(request.url).origin)return json({error:"Недопустимый источник запроса."},403);
 try{
  if(Number(request.headers.get("content-length")||0)>8_000_000)throw Error("Слишком большой запрос.");
  if(request.headers.get("content-type")?.includes("multipart/form-data")){
   const f=await request.formData(),file=f.get("file");if(!(file instanceof File)||file.size>5_000_000||file.size<1||!file.name.toLowerCase().endsWith(".pdf"))throw Error("Загрузите резюме в PDF до 5 МБ.");
   const buf=await file.arrayBuffer();if(new TextDecoder().decode(buf.slice(0,5))!=="%PDF-")throw Error("Файл не является PDF.");
   const p=await get(u.userId,"profile")||{},key=u.userId+"/resume/"+crypto.randomUUID()+".pdf";await E.BUCKET.put(key,buf,{httpMetadata:{contentType:"application/pdf"}});const old=p.resumeKey;
   await put(u.userId,"profile","profile",{...p,resumeKey:key,resumeName:file.name.replace(/[\r\n"\\]/g,"_").slice(0,120)});if(old)await E.BUCKET.delete(old);return json({ok:true});
  }
  const b=await request.json() as any;
  if(b.action==="exportJobs"){
   const owner=u.userId;
   return json({jobs:await rows(owner,"job"),sources:await rows(owner,"source"),
    applications:(await E.DB.prepare("SELECT * FROM applications WHERE owner=? ORDER BY created_at DESC").bind(owner).all()).results});
  }
  if(b.action==="visitFeed"){
   const owner=u.userId;
   const ranking=await resumeMatch(owner,await get(owner,"profile"));
   const feed=visitFeed(owner);
   const scores=ranking.state==="ready"
    ? feed.jobs.map(job=>[job.id,matchJob(job,ranking.skills)])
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
   const old=await get(u.userId,"profile")||{};await put(u.userId,"profile","profile",{...old,name:String(b.name||"").slice(0,120),email:String(b.email||"").trim().slice(0,160),level:String(b.level||"any").slice(0,30),city:String(b.city||"").slice(0,120),letter:String(b.letter||"").slice(0,10000),subject:String(b.subject||"").slice(0,200),dailyLimit:Math.min(30,Math.max(1,Number(b.dailyLimit)||10))});return json({ok:true});
  }
  if(b.action==="source"){
   await ensureSources(u.userId);const url=safeUrl(String(b.url)).href,id="source-"+await hash(url);if(await get(u.userId,id))return json({ok:true,message:"Этот источник уже в списке."});if((await rows(u.userId,"source")).length>=200)throw Error("Можно добавить до 200 источников.");await put(u.userId,"source",id,{id,url,name:String(b.name||new URL(url).hostname).slice(0,120),lastScan:null});return json({ok:true});
  }
  if(b.action==="deleteSource"){await E.DB.prepare("DELETE FROM records WHERE id=? AND owner=? AND kind='source'").bind(u.userId+":"+b.id,u.userId).run();return json({ok:true});}
  if(b.action==="import"){const j=await parseJob(String(b.url),String(b.company||""));await saveJobs(u.userId,[j]);return json({ok:true,message:j.email?"Вакансия добавлена. Проверьте адрес получателя перед отправкой.":"Вакансия добавлена. Адрес для отклика не найден — укажите его из вакансии."});}
  if(b.action==="scan"){const source=await get(u.userId,String(b.id));if(!source?.url)throw Error("Источник не найден.");const result=await scanSource(u.userId,source);return json({ok:true,result,message:`${result.name}: найдено ${result.count}, новых ${result.added}. ${result.error}`});}
  if(b.action==="searchCompanies")return json(await runCollection(u.userId,"manual","companies"));
  if(b.action==="searchBoards")return json(await runCollection(u.userId,"manual","boards"));
  if(b.action==="searchAll")return json(await runCollection(u.userId));
  if(b.action==="searchSchedule"){const validated=validateSchedule(b);const previous=await get(u.userId,"search-schedule")||{};await put(u.userId,"settings","search-schedule",{...previous,...validated,revision:crypto.randomUUID(),lastSlot:undefined});return json({ok:true,message:validated.enabled?"Расписание поиска сохранено.":"Автоматический поиск выключен."});}
  if(b.action==="toggleSource"){const source=await get(u.userId,String(b.id));if(!source?.url)throw Error("Источник не найден.");await put(u.userId,"source",source.id,{...source,enabled:b.enabled===true});return json({ok:true});}
  if(b.action==="search"){
   const q=new URLSearchParams({text:"C# OR .NET",area:"113",per_page:"30",order_by:"publication_time",search_field:"name"});
   if(["noExperience","between1And3","between3And6","moreThan6"].includes(b.experience))q.set("experience",b.experience);
   if(b.remote)q.set("schedule","remote");
   const headers:Record<string,string>={"HH-User-Agent":"PersonalDotnetJobFinder/1.0"};if(E.HH_ACCESS_TOKEN)headers.Authorization="Bearer "+E.HH_ACCESS_TOKEN;
   const r=await fetch("https://api.hh.ru/vacancies?"+q,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error("Поиск hh.ru сейчас недоступен ("+r.status+"). Используйте поиск по сайтам компаний; для hh.ru может потребоваться подключение API.");const payload=await r.json() as any;let added=0;
   for(const v of payload.items||[]){const id=await hash(v.alternate_url);if(await get(u.userId,id))continue;const sal=v.salary;const j:Job={id,title:v.name,company:v.employer?.name||"Компания",url:v.alternate_url,location:v.area?.name||"Россия",salary:sal?`${sal.from?"от "+Number(sal.from).toLocaleString("ru-RU"):""}${sal.to?" до "+Number(sal.to).toLocaleString("ru-RU"):""} ${sal.currency==="RUR"?"₽":sal.currency}`:"Зарплата не указана",tags:tags(v.name+" "+(v.snippet?.requirement||"")),email:v.contacts?.email||"",description:plain((v.snippet?.requirement||"")+" "+(v.snippet?.responsibility||"")),source:"hh.ru",status:"new",foundAt:new Date().toISOString(),remote:v.schedule?.id==="remote"};await put(u.userId,"job",id,j);added++;}return json({ok:true,message:`Найдено на hh.ru: ${payload.found}. Добавлено новых: ${added}. Почта часто скрыта — её можно указать из вакансии.`});
  }
  if(b.action==="job"){
   const j=await get(u.userId,String(b.id));if(!j?.title)throw Error("Вакансия не найдена.");if(b.email!==undefined){const email=String(b.email).trim().toLowerCase();if(email&&!/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(email))throw Error("Проверьте адрес почты.");j.email=email;}
   if(b.status==="queued"&&await isArchived(u.userId,j.id))throw Error("Набор закрыт.");
   if(b.status==="queued"&&!j.email)throw Error("Укажите почту работодателя из вакансии.");if(["new","queued","hidden","interview","rejected"].includes(b.status))j.status=b.status;await patchJob(u.userId,j.id,{email:j.email,status:j.status});return json({ok:true});
  }
  if(b.action==="send")return await send(u.userId,String(b.id));
  throw Error("Неизвестное действие.");
 }catch(e){return json({error:(e as Error).message||"Не удалось выполнить действие."},400);}
}
async function isArchived(owner:string,id:string){
 const group=groupVacancies(await rows(owner,"job")).find(job=>job.memberIds.includes(id));
 return group?.availability==="closed";
}
async function patchJob(owner:string,id:string,changes:Partial<Job>){
 await E.DB.prepare("UPDATE records SET data=json_patch(data,json(?)) WHERE id=? AND owner=? AND kind='job'").bind(JSON.stringify(changes),owner+":"+id,owner).run();
}
async function send(owner:string,id:string){
 if(!connected(owner))throw Error("Gmail ещё не подключён. Сначала настройте серверное подключение в разделе «Настройки».");
 const job=await get(owner,id) as Job,p=await get(owner,"profile");
 if(!job||job.status!=="queued"||!job.email)throw Error("Добавьте вакансию с почтой в очередь.");
 if(await isArchived(owner,id))throw Error("Набор закрыт. Вакансия в архиве.");
 if(!p?.resumeKey||!p.name||!p.letter||!p.subject)throw Error("Загрузите PDF-резюме и заполните имя, тему и письмо.");
 const date=new Date().toISOString(),day=new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Moscow"}),limit=p.dailyLimit||10;
 const resume=await E.BUCKET.get(p.resumeKey);if(!resume)throw Error("Резюме не найдено. Загрузите файл заново.");
 const token=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({client_id:E.GMAIL_CLIENT_ID,client_secret:E.GMAIL_CLIENT_SECRET,refresh_token:refreshToken(owner),grant_type:"refresh_token"}),signal:AbortSignal.timeout(10000)}).then(r=>r.json()) as any;if(!token.access_token)throw Error("Gmail требует повторного подключения. Письмо не отправлено.");
 if(await isArchived(owner,id))throw Error("Набор закрыт. Вакансия в архиве.");
 const applicationId=crypto.randomUUID(),company=job.company.toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
 const result=await E.DB.prepare("INSERT OR IGNORE INTO applications (id,owner,recipient,company,job_id,status,created_at,data) SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM applications WHERE owner=? AND json_extract(data,'$.day')=?) < ?").bind(applicationId,owner,job.email.toLowerCase(),company,job.id,"sending",date,JSON.stringify({day,title:job.title,company:job.company}),owner,day,limit).run();
 if(!result.meta.changes)throw Error("Отклик этой компании или на этот адрес уже был, либо достигнут дневной лимит.");
 const replace=(s:string)=>s.replace(/\{company\}/g,job.company).replace(/\{vacancy\}/g,job.title).replace(/\{name\}/g,p.name);
 const encode=(s:string)=>Buffer.from(s,"utf8").toString("base64"),boundary="mixed_"+crypto.randomUUID();
 const pdf=Buffer.from(await resume.arrayBuffer()).toString("base64").match(/.{1,76}/g)?.join("\r\n")||"";
 const subject=replace(p.subject).replace(/[\r\n]/g," ");const text=replace(p.letter);
 const mime=[`To: ${job.email}`,`Subject: =?UTF-8?B?${encode(subject)}?=`,`Message-ID: <${applicationId}@personal-otklik.app>`,"MIME-Version: 1.0",`Content-Type: multipart/mixed; boundary="${boundary}"`,"",`--${boundary}`,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",encode(text),`--${boundary}`,'Content-Type: application/pdf; name="resume.pdf"','Content-Disposition: attachment; filename="resume.pdf"',"Content-Transfer-Encoding: base64","",pdf,`--${boundary}--`].join("\r\n");
 let r:Response;try{r=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{Authorization:"Bearer "+token.access_token,"Content-Type":"application/json"},body:JSON.stringify({raw:Buffer.from(mime).toString("base64url")}),signal:AbortSignal.timeout(20000)});}catch{await E.DB.prepare("UPDATE applications SET status='unknown' WHERE id=?").bind(applicationId).run();throw Error("Gmail не подтвердил результат. Проверьте «Отправленные» перед повторным действием; автоматический повтор заблокирован.");}
 const response=await r.json() as any;
 if(!r.ok||!response.id){await E.DB.prepare("UPDATE applications SET status='error' WHERE id=?").bind(applicationId).run();throw Error("Gmail не подтвердил отправку (HTTP "+r.status+"). Запись сохранена для проверки.");}
 await E.DB.prepare("UPDATE applications SET status='sent', data=? WHERE id=?").bind(JSON.stringify({day,title:job.title,company:job.company,gmailId:response.id}),applicationId).run();await patchJob(owner,job.id,{status:"sent"});return json({ok:true,message:"Gmail принял письмо к отправке."});
}
