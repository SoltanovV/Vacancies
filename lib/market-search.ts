import { emailPattern, hash, plain, publicHtml, tags, type Job } from "./jobs";
import { parseBoard } from "./source-parsers";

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

export async function russianVacancy(v: Vacancy): Promise<Job | null> {
  const title = plain(v["job-name"] || "");
  const company = v.company?.name?.trim();
  if (!company || !developer.test(title) || otherRole.test(title) || v.workPlaceType?.workPlaceForeign) return null;
  if (v.termVacancy && Date.parse(v.termVacancy) < Date.now() - 86400000) return null;
  const description = [v.duty, v.requirements, v.qualification, v.requirement?.qualification].filter(Boolean).map(s => plain(String(s))).join("\n");
  const skills = (v.skills || []).filter(s => typeof s === "string").join(", ");
  const technology = [title, description, skills].join(" ");
  if (!stack.test(technology) && !/\b(?:Blazor|WPF|Entity Framework)\b/i.test(technology)) return null;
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
    tags: tags(technology), email: candidates.length === 1 ? candidates[0] : "",
    emailCandidates: candidates, source: "Работа России", status: "new", foundAt: new Date().toISOString(),
    remote: /удал[её]н|дистанционн/i.test(v.schedule || "")
  };
}

async function russianPage(term: string, page: number): Promise<Page> {
  const url = new URL("https://opendata.trudvsem.ru/api/v1/vacancies");
  url.search = new URLSearchParams({ text: term, limit: "100", offset: String(page) }).toString();
  const response = await fetch(url, {redirect: "manual", signal: AbortSignal.timeout(14000)});
  if (!response.ok) throw Error("HTTP " + response.status);
  const data = await response.json() as Page;
  if (String(data.status) !== "200" || !Number.isFinite(data.meta?.total)) throw Error("Неизвестный ответ API");
  return data;
}

export async function searchRussianSkills(startPage: number): Promise<Scan & {nextPage: number}> {
  const unique = new Map<string, Job>();
  const deadline = Date.now() + 55000;
  const first = await russianPage("C#", 0);
  const pages = Math.ceil(first.meta.total / 100);
  let next = Math.max(1, startPage < pages ? startPage : 1);
  let warning = "";
  async function collect(data: Page) {
    for (const entry of data.results?.vacancies || []) {
      const job = await russianVacancy(entry.vacancy);
      if (job) unique.set(job.id, job);
    }
  }
  await collect(first);
  while (next < pages && Date.now() < deadline) {
    const indices = Array.from({length: Math.min(3, pages - next)}, (_, n) => next + n);
    const results = await Promise.allSettled(indices.map(index => russianPage("C#", index)));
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

export async function searchRussianJobs(): Promise<Scan> {
  const unique = new Map<string, Job>();
  const warnings: string[] = [];
  for (const term of [".NET", "ASP.NET", "разработчик C#", "программист C#", "Entity Framework", "WPF", "Blazor", "Unity"]) {
    try {
      for (let page = 0; page < 8; page++) {
        const data = await russianPage(term, page);
        const entries = data.results?.vacancies || [];
        for (const entry of entries) {
          const job = await russianVacancy(entry.vacancy);
          if (job) unique.set(job.id, job);
        }
        if ((page + 1) * 100 >= data.meta.total) break;
        if (!entries.length || page === 7) { warnings.push(term + " — выдача просмотрена частично"); break; }
      }
    } catch (e) { warnings.push(term + " — " + (e as Error).message); }
  }
  return {jobs: [...unique.values()], warning: warnings.join(". ")};
}

export async function searchHabr(html: string, url: string): Promise<Scan> {
  const jobs = new Map<string, Job>();
  const pageSize = 25;
  for (let page = 1; page <= 8; page++) {
    const parsed = await parseBoard(html, url);
    for (const job of parsed) jobs.set(job.id, job);
    const cards = html.match(/class=["']vacancy-card__title-link["']/gi)?.length || 0;
    if (cards < pageSize) break;
    if (page === 8) return {jobs: [...jobs.values()], warning: "Просмотрено первых 8 страниц."};
    const next = new URL(url);
    next.searchParams.set("page", String(page + 1));
    try { html = (await publicHtml(next.href)).html; }
    catch (e) { return {jobs: [...jobs.values()], warning: "Страница " + (page + 1) + " — " + (e as Error).message}; }
  }
  return {jobs: [...jobs.values()], warning: ""};
}
