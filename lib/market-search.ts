import { emailPattern, hash, plain, publicHtml, tags, type Job } from "./jobs";
import { parseBoard } from "./source-parsers";
import {matchingSearchKeywords} from "./search-keywords.mjs";

type Contact = { contact_type?: string; contact_value?: string };
type Vacancy = {
  "job-name"?: string; vac_url?: string; company?: { name?: string };
  region?: { name?: string }; workPlaceType?: { workPlaceForeign?: boolean };
  duty?: string; requirement?: { qualification?: string }; requirements?: string;
  qualification?: string; schedule?: string; salary?: string; currency?: string;
  contact_list?: Contact[]; termVacancy?: string; skills?: string[];
};
type Page = { status: string; meta: { total: number }; results?: { vacancies?: {vacancy: Vacancy}[] } };
type Scan = { jobs: Job[]; warning: string };
export const russianJobsUrl = "https://trudvsem.ru/vacancy/search";
const developer = /разработ(?:чик|к[иеу])|программист|developer|software engineer/i;
const stack = /[cс]\s*#|c[- ]?sharp|dotnet|(?<![\w@])(?:asp\s*)?\.\s*net\b|\bnet\s+(?:core|framework)\b/i;
const otherRole = /преподавател|тестировщик|\bQA\b|SDET|менеджер|рекрутер/i;
export const russianSkillsUrl = "https://opendata.trudvsem.ru/api/v1/vacancies?text=C%23";

export async function russianVacancy(v: Vacancy,keywords?:readonly string[]): Promise<Job | null> {
  const title = plain(v["job-name"] || "");
  const company = v.company?.name?.trim();
  if (!company || !developer.test(title) || otherRole.test(title) || v.workPlaceType?.workPlaceForeign) return null;
  if (v.termVacancy && Date.parse(v.termVacancy) < Date.now() - 86400000) return null;
  const description = [v.duty, v.requirements, v.qualification, v.requirement?.qualification].filter(Boolean).map(s => plain(String(s))).join("\n");
  const skills = (v.skills || []).filter(s => typeof s === "string").join(", ");
  const technology = [title, description, skills].join(" ");
  const relevant=keywords===undefined?stack.test(technology)||/\b(?:Blazor|WPF|Entity Framework)\b/i.test(technology):matchingSearchKeywords(technology,keywords).length>0;
  if(!relevant)return null;
  let url: URL;
  try { url = new URL(v.vac_url || ""); } catch { return null; }
  if (url.origin !== "https://trudvsem.ru" || !/^\/vacancy\/card\/[\w-]+\/[\w-]+\/?$/.test(url.pathname)) return null;
  url.search = ""; url.hash = "";
  const emails = (v.contact_list || []).filter(c => /почт|email|e-mail/i.test(c.contact_type || ""))
    .map(c => c.contact_value?.trim().toLowerCase()).filter((e): e is string => !!e && e.match(emailPattern)?.[0] === e);
  const candidates = [...new Set(emails)];
  return {
    id: await hash(url.href), title, company, url: url.href,
    description: description.slice(0, 14000), location: v.region?.name || "Россия",
    salary: v.salary && /[1-9]/.test(v.salary) ? [v.salary, v.currency?.replace(/[«»]/g, "")].filter(Boolean).join(" ") : "Зарплата не указана",
    tags: tags(technology,keywords,v.skills), email: candidates.length === 1 ? candidates[0] : "",
    emailCandidates: candidates, source: "Работа России", status: "new", foundAt: new Date().toISOString(),
    remote: /удал[её]н|дистанционн/i.test(v.schedule || "")
  };
}

async function russianPage(term: string, page: number, signal=AbortSignal.timeout(14000)): Promise<Page> {
  const url = new URL("https://opendata.trudvsem.ru/api/v1/vacancies");
  url.search = new URLSearchParams({ text: term, limit: "100", offset: String(page) }).toString();
  const response = await fetch(url, {redirect: "manual",signal});
  if (!response.ok) throw Error("HTTP " + response.status);
  const data = await response.json() as Page;
  if (String(data.status) !== "200" || !Number.isFinite(data.meta?.total)) throw Error("Неизвестный ответ API");
  return data;
}

export async function searchRussianSkills(startPage: number,term="C#",keywords?:readonly string[]): Promise<Scan & {nextPage: number}> {
  const unique = new Map<string, Job>();
  const deadline = Date.now() + 55000;
  const first = await russianPage(term, 0);
  const pages = Math.ceil(first.meta.total / 100);
  let next = Math.max(1, startPage < pages ? startPage : 1);
  let warning = "";
  async function collect(data: Page) {
    for (const entry of data.results?.vacancies || []) {
      const job = await russianVacancy(entry.vacancy,keywords);
      if (job) unique.set(job.id, job);
    }
  }
  await collect(first);
  while (next < pages && Date.now() < deadline) {
    const indices = Array.from({length: Math.min(3, pages - next)}, (_, n) => next + n);
    const results = await Promise.allSettled(indices.map(index => russianPage(term, index)));
    let failed = -1;
    for (const [n, result] of results.entries()) {
      if (result.status === "fulfilled") await collect(result.value);
      else if (failed < 0) { failed = indices[n]; warning = String(result.reason); }
    }
    if (failed >= 0) { next = failed; break; }
    next += indices.length;
  }
  if (next < pages) warning = [warning, `Следующий проход продолжится со страницы ${next + 1} из ${pages}.`].filter(Boolean).join(" ");
  return {jobs: [...unique.values()], warning, nextPage: next < pages ? next : 1};
}

export async function searchRussianJobs(keywords?:readonly string[]): Promise<Scan> {
  const unique = new Map<string, Job>();
  const warnings: string[] = [];
  const terms=keywords??[".NET", "ASP.NET", "разработчик C#", "программист C#", "Entity Framework", "WPF", "Blazor", "Unity"];
  const pageLimit=keywords?2:8;
  const signal=keywords?AbortSignal.timeout(55000):undefined;
  const scan=async (term:string)=>{
    try {
      for (let page = 0; page < pageLimit; page++) {
        const data = await russianPage(term,page,signal?AbortSignal.any([signal,AbortSignal.timeout(14000)]):undefined);
        const entries = data.results?.vacancies || [];
        for (const entry of entries) {
          const job = await russianVacancy(entry.vacancy,keywords);
          if (job) unique.set(job.id, job);
        }
        if ((page + 1) * 100 >= data.meta.total) break;
        if (!entries.length || page === pageLimit-1) { warnings.push(term + " — выдача просмотрена частично"); break; }
      }
    } catch (e) { warnings.push(term + " — " + (e as Error).message); }
  };
  const batchSize=keywords?3:1;
  for(let i=0;i<terms.length;i+=batchSize)await Promise.all(terms.slice(i,i+batchSize).map(scan));
  return {jobs: [...unique.values()], warning: warnings.join(". ")};
}

export async function searchHabr(html: string, url: string, keywords?:readonly string[],maxPages=8,signal?:AbortSignal): Promise<Scan> {
  const jobs = new Map<string, Job>();
  const pageSize = 25;
  for (let page = 1; page <= maxPages; page++) {
    const parsed = await parseBoard(html, url,keywords);
    for (const job of parsed) jobs.set(job.id, job);
    const cards = html.match(/class=["']vacancy-card__title-link["']/gi)?.length || 0;
    if (cards < pageSize) break;
    if (page === maxPages) return {jobs: [...jobs.values()], warning: "Проверено страниц: "+maxPages+"."};
    const next = new URL(url);
    next.searchParams.set("page", String(page + 1));
    try { html = (await publicHtml(next.href,signal)).html; }
    catch (e) { return {jobs: [...jobs.values()], warning: "Страница " + (page + 1) + " — " + (e as Error).message}; }
  }
  return {jobs: [...jobs.values()], warning: ""};
}

export async function searchHabrKeywords(keywords:readonly string[],terms:readonly string[]=keywords):Promise<Scan>{
  const jobs=new Map<string,Job>();
  const warnings:string[]=[];
  const deadline=AbortSignal.timeout(35000);
  for(let i=0;i<terms.length;i+=3){
    if(deadline.aborted){warnings.push("Часть ключевых слов не проверена за этот проход.");break;}
    await Promise.all(terms.slice(i,i+3).map(async term=>{
      const url=new URL("https://career.habr.com/vacancies");
      url.searchParams.set("q",term);
      try{
        const signal=AbortSignal.any([deadline,AbortSignal.timeout(12000)]);
        const page=await publicHtml(url.href,signal);
        const result=await searchHabr(page.html,page.url,keywords,2,signal);
        for(const job of result.jobs)jobs.set(job.id,job);
        if(result.warning)warnings.push(term+" — "+result.warning);
      }catch(error){warnings.push(term+" — "+(error as Error).message);}
    }));
  }
  return {jobs:[...jobs.values()],warning:warnings.join(" ")};
}
