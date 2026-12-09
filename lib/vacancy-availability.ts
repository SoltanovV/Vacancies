import {plain,publicHtml,type Job} from "./jobs";
import {groupVacancies,normalizeVacancyText,postingUrl} from "./vacancy-records.mjs";
import {hasClosedNotice} from "./vacancy-closure.mjs";
import {fetchPublicPage} from "../server/public-page";
import {get,rows,runtime} from "./store";

type Availability = "open" | "closed" | "unverified";

const hour = 3600000;
const pending = new Map<string,Promise<Availability>>();

export function canVerifyVacancy(job:Job) {
  return job.pageKind!=="listing" && Boolean(postingUrl(job.url));
}

async function fromKnownApi(url:URL):Promise<Availability|null> {
  const alfaId=url.hostname==="job.alfabank.ru" && /_(\d+)\/?$/.exec(url.pathname)?.[1];
  if(alfaId){
    const page=await fetchPublicPage(new URL("/api/vacancies/"+alfaId,url.origin),"application/json");
    if(page.status!==200)return "unverified";
    const item=JSON.parse(page.html);
    if(String(item.id)!==alfaId)return "unverified";
    if(item.expirationDate && Date.parse(item.expirationDate)<=Date.now())return "closed";
    return item.isInternal===false && item.isHidden===false && item.name ? "open" : "unverified";
  }
  const talantoId=url.hostname==="talanto.work" && /^\/jobs\/([a-f0-9-]{36})\/?$/i.exec(url.pathname)?.[1];
  if(talantoId){
    const response=await fetch(new URL("/api/jobs/"+talantoId,url.origin),{redirect:"manual",signal:AbortSignal.timeout(11000)});
    if(response.status===410)return "closed";
    if(!response.ok)return "unverified";
    const item=await response.json() as any;
    if(item.id!==talantoId)return "unverified";
    if(item.closed_at || /^(?:closed|archived|expired|removed)$/i.test(item.lifecycle_state??""))
      return "closed";
    return item.is_active===true && !item.moved_to_id ? "open" : "unverified";
  }
  return null;
}

export async function inspectVacancy(job:Job):Promise<Availability>{
  const expected=postingUrl(job.url);
  if(!expected || !canVerifyVacancy(job))return "unverified";
  try{
    const apiStatus=await fromKnownApi(new URL(expected));
    if(apiStatus)return apiStatus;
    const {html,url}=await publicHtml(job.url);
    if(postingUrl(url)!==expected)return "unverified";
    if(hasClosedNotice(html,plain))return "closed";
    const expectedTitle=normalizeVacancyText(job.title);
    const heading=normalizeVacancyText(plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??""));
    const title=normalizeVacancyText(plain(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]??""));
    const matchingTitle=expectedTitle.length>=6 &&
      (heading===expectedTitle || (" "+title+" ").includes(" "+expectedTitle+" "));
    return matchingTitle?"open":"unverified";
  }catch(e){
    const error=e as Error & {httpStatus?:number,pageUrl?:string};
    return error.httpStatus===410 && postingUrl(error.pageUrl)===expected ? "closed":"unverified";
  }
}

export function checkVacancy(owner:string,job:Job){
  const key=owner+":"+job.id;
  const previous=pending.get(key);
  if(previous)return previous;
  const startedAt=new Date().toISOString();
  const result=inspectVacancy(job).then(state=>{
    const checkedAt=new Date().toISOString();
    runtime.DB.prepare(`UPDATE records
      SET data=json_patch(data, json_object('checkedAt',?,'availability',
        CASE WHEN ?='unverified' AND json_extract(data,'$.availability')='closed' THEN 'closed' ELSE ? END,
        'lastSeenAt',CASE WHEN ?='open' THEN ? ELSE json_extract(data,'$.lastSeenAt') END))
      WHERE id=? AND owner=? AND kind='job' AND json_extract(data,'$.url')=?
        AND COALESCE(json_extract(data,'$.checkedAt'),'')<=?`)
      .bind(checkedAt,state,state,state,checkedAt,key,owner,job.url,startedAt).run();
    return state;
  }).finally(()=>pending.delete(key));
  pending.set(key,result);
  return result;
}

export async function checkSavedVacancies(owner:string,now=Date.now()){
  const jobs=await rows(owner,"job") as Job[];
  const byId=new Map(jobs.map(job=>[job.id,job]));
  const due=groupVacancies(jobs)
    .filter(group=>group.status!=="hidden")
    .map(group=>byId.get(group.verificationId)!)
    .filter(job=>canVerifyVacancy(job) &&
      (!job.checkedAt || now-Date.parse(job.checkedAt)>=(job.availability==="closed"?168:job.availability==="unverified"?6:24)*hour))
    .sort((a,b)=>(a.checkedAt??"").localeCompare(b.checkedAt??""))
    .slice(0,3);
  await Promise.all(due.map(job=>checkVacancy(owner,job)));
}

export async function checkOwnerVacancy(owner:string,id:string){
  const job=await get(owner,id) as Job|null;
  if(!job?.title || !canVerifyVacancy(job))throw Error("Для проверки нужна отдельная страница вакансии.");
  if(job.checkedAt && Date.now()-Date.parse(job.checkedAt)<60000)return job.availability??"unverified";
  return checkVacancy(owner,job);
}

