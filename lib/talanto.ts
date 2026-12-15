import { postingUrl } from "./vacancy-records.mjs";
import {isBoard} from "./source-selection.mjs";
import { emailPattern, hash, plain, tags, type Job } from "./jobs";
import {matchingSearchKeywords} from "./search-keywords.mjs";

export const talantoUrl = "https://talanto.work/";
type Listing = {
  id: string; title: string; company?: string; location?: string; skills?: string[];
  published_at?: string; is_locked?: boolean; freshness_status?: string;
};
type Detail = Listing & {
  description?: string; url?: string; is_active?: boolean; lifecycle_state?: string;
  closed_at?: string; moved_to_id?: string; valid_through?: string; expires_at?: string;
  job_locations?: {country_code?: string}[]; work_eligibility?: {countries?: string[]};
  salary_min?: number; salary_max?: number; salary_currency?: string; salary_unit?: string;
  salary_is_from_source?: boolean; remote_type?: string; contacts?: unknown;
};
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const stack = /[cс]\s*#|c[- ]?sharp|\.\s*net\b|\bdotnet\b|\bblazor\b|\bwpf\b/i;
const developer = /разработчик|программист|developer|software engineer|backend engineer|full.?stack engineer|team.?lead|техлид|тимлид/i;
function candidate(item: Listing,keywords?:readonly string[],description="") {
  const date = Date.parse(item.published_at || "");
  const title = item.title || "";
  const skills = (item.skills || []).join(" ");
  const text=title+" "+skills+" "+description;
  const relevant=keywords===undefined?stack.test(text):matchingSearchKeywords(text,keywords).length>0;
  return uuid.test(item.id) && !item.is_locked && !!item.company?.trim() && !/[•]{2,}/.test(item.company)
    && date >= Date.now() - 45 * 86400000 && developer.test(title) && relevant
    && !/\bQA\b|SDET|тестиров|преподавател|рекрутер/i.test(title);
}
async function api<T>(url: URL, signal=AbortSignal.timeout(11000)): Promise<T> {
  const response = await fetch(url, {redirect:"manual", signal});
  if (!response.ok) throw Error("HTTP " + response.status);
  return response.json() as Promise<T>;
}
export async function talantoJob(item: Detail,keywords?:readonly string[]): Promise<Job | null> {
  if (!candidate(item,keywords,keywords?plain(item.description??""):"") || !item.is_active || item.closed_at || item.moved_to_id ||
      /closed|archiv|expir|removed/i.test([item.lifecycle_state, item.freshness_status].join(" ")) ||
      [item.valid_through,item.expires_at].some(s => s && Date.parse(s) <= Date.now())) return null;
  const codes = (item.job_locations || []).map(loc => loc.country_code);
  const countries = item.work_eligibility?.countries || [];
  if (!codes.includes("RU") && !countries.some(c => /^(?:RU|Russia|Россия)$/i.test(c)) &&
      !/(?:россия|москва|санкт-петербург|\bRussia\b|(?:^|\s)РФ(?:\s|$))/i.test(item.location || "")) return null;
  const detailUrl = new URL("/jobs/" + item.id, talantoUrl).href;
  let url = detailUrl, identity = detailUrl, originUrl: string|undefined;
  if (item.url) {
    try {
      const source = new URL(item.url);
      if (source.protocol === "https:" && /^(?:[\w-]+\.)?hh\.ru$/.test(source.hostname) && /^\/vacancy\/\d+\/?$/.test(source.pathname)) {
        url = identity = "https://hh.ru" + source.pathname.replace(/\/$/, "");
      } else if (source.origin === "https://career.habr.com" && /^\/vacancies\/\d+$/.test(source.pathname)) {
        url = identity = source.origin + source.pathname;
      } else if (["t.me","telegram.me"].includes(source.hostname) && /^\/[\w]+\/\d+$/.test(source.pathname)) {
        identity = "https://t.me" + source.pathname;
      } else if(!isBoard({url:source.href})) {
        originUrl=postingUrl(source.href)??undefined;
      }
    } catch { /* The public listing remains the canonical fallback. */ }
  }
  const emails = typeof item.contacts === "string" ? [...new Set((item.contacts.match(emailPattern) || []).map(e => e.toLowerCase()))] : [];
  const salary = item.salary_is_from_source && [item.salary_min,item.salary_max].some(n => n && n > 0)
    ? [item.salary_min && "от " + item.salary_min, item.salary_max && "до " + item.salary_max, item.salary_currency, item.salary_unit].filter(Boolean).join(" ")
    : "Зарплата не указана";
  return {id:await hash(identity), url, title:item.title, company:item.company!.trim(), source:"Talanto", originUrl, aggregatorUrl:detailUrl, aggregatorSource:"Talanto",
    location:item.location || "Россия", description:plain(item.description || item.title).slice(0,14000),
    tags:tags([item.title,...item.skills || [],...(keywords?[plain(item.description??"")]:[])].join(" "),keywords,item.skills), email:emails.length === 1 ? emails[0] : "", emailCandidates:emails,
    salary, status:"new", remote:item.remote_type === "remote", foundAt:new Date().toISOString()};
}
export async function talantoDiscoveryJobs(skill:string,signal:AbortSignal){
  const url=new URL("/api/jobs/",talantoUrl);
  url.search=new URLSearchParams({regions:"Russia",skill,limit:"30",offset:"0"}).toString();
  const page=await api<{items:Listing[]}>(url,signal);
  const companies=new Map<string,Listing>();
  for(const item of page.items??[]){
    const company=item.company?.trim().toLowerCase();
    if(company&&candidate(item)&&!companies.has(company))companies.set(company,item);
    if(companies.size>=5)break;
  }
  const details=await Promise.allSettled([...companies.values()].map(item=>
    api<Detail>(new URL("/api/jobs/"+item.id,talantoUrl),signal).then(talantoJob)));
  return details.flatMap(result=>result.status==="fulfilled"&&result.value?[result.value]:[]);
}

export async function searchTalanto(keywords?:readonly string[]) {
  const candidates = new Set<string>();
  const errors: string[] = [];
  const skills=keywords??[".NET","C#","ASP.NET"];
  const limit=keywords?30:100;
  const query=async (skill:string)=>{
    try {
      for (let offset=0; ; offset+=limit) {
        const url = new URL("/api/jobs/", talantoUrl);
        url.search = new URLSearchParams({regions:"Russia",skill,limit:String(limit),offset:String(offset)}).toString();
        const page = await api<{items:Listing[];total:number}>(url);
        if (!Array.isArray(page.items) || !Number.isFinite(page.total)) throw Error("Неизвестный ответ API");
        for (const item of page.items) if (candidate(item,keywords)) candidates.add(item.id);
        if (!page.items.length || offset + page.items.length >= page.total || page.items.every(item => Date.parse(item.published_at || "") < Date.now() - 45 * 86400000)) break;
        if (keywords||offset >= 400) { errors.push(skill + " — проверено " + (offset+page.items.length) + " результатов"); break; }
      }
    } catch (e) { errors.push(skill + " — " + (e as Error).message); }
  };
  const batchSize=keywords?3:1;
  for(let i=0;i<skills.length;i+=batchSize)await Promise.all(skills.slice(i,i+batchSize).map(query));
  const ids = [...candidates].slice(0,keywords?180:candidates.size);
  if(ids.length<candidates.size)errors.push("За один запуск проверено до "+ids.length+" карточек.");
  const jobs: Job[] = [];
  let failures = 0;
  const deadline=keywords?AbortSignal.timeout(45000):undefined;
  for (let i=0;i<ids.length;i+=4) {
    if(deadline?.aborted){errors.push("Часть карточек не проверена за этот проход.");break;}
    const signal=deadline?AbortSignal.any([deadline,AbortSignal.timeout(11000)]):undefined;
    const batch = await Promise.allSettled(ids.slice(i,i+4).map(async id => talantoJob(await api<Detail>(new URL("/api/jobs/"+id,talantoUrl),signal),keywords)));
    for (const result of batch) {
      if (result.status === "rejected") failures++;
      else if (result.value) jobs.push(result.value);
    }
  }
  if (failures) errors.push(`Недоступно карточек: ${failures}`);
  return {jobs,warning:errors.join(". ")};
}
