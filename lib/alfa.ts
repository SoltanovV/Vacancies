import { hash, hiringEmails, plain, tags, type Job } from "./jobs";
import { isDeveloper } from "./source-parsers";
import { fetchPublicPage } from "../server/public-page";

const origin = "https://job.alfabank.ru";

export function isAlfaCatalog(raw: string) {
  const page = new URL(raw);
  return page.origin === origin && /^\/vacancies\/digital\/?$/.test(page.pathname) && page.searchParams.has("businessLine");
}

type Listing = {
  id: string; slug: string; name: string; description?: string; descriptionText?: string;
  isInternal: boolean; isHidden: boolean; expirationDate?: string; minSalary?: number;
};

async function toJob(item: Listing,keywords?:readonly string[]): Promise<Job | null> {
  const title = item.name;
  if (!title || !item.slug?.startsWith("/") || item.isInternal !== false || item.isHidden !== false) return null;
  if (item.expirationDate && Date.parse(item.expirationDate) <= Date.now()) return null;
  const content = item.description || item.descriptionText || "";
  const description = plain(content);
  if (!isDeveloper(title, description,keywords)) return null;
  const url = new URL("/vacancies" + item.slug, origin);
  if (url.origin !== origin || !url.pathname.startsWith("/vacancies/")) return null;
  const emails = hiringEmails(content);
  return {
    id: await hash(url.href), url: url.href, title, company: "Альфа-Банк", source: url.hostname, pageKind:"detail",
    description: description.slice(0,18000), tags: tags(title + " " + description,keywords),
    email: emails.length === 1 ? emails[0] : "", emailCandidates: emails,
    salary: item.minSalary && item.minSalary > 0 ? "от " + item.minSalary.toLocaleString("ru-RU") + " ₽" : "Зарплата не указана",
    location: item.slug.startsWith("/moskva/") ? "Москва" : "Россия · уточнить в вакансии",
    remote: item.slug.includes("/remote-job/"), status: "new", foundAt: new Date().toISOString()
  };
}

export async function searchAlfa(raw: string,keywords?:readonly string[]) {
  const api = new URL("/api/vacancies", origin);
  const filters = new URL(raw).searchParams;
  for (const [key,value] of filters) {
    if (["archetype","businessLine","city","experience","text","tag","jobType","specialty"].includes(key)) api.searchParams.append(key,value);
  }
  const jobs: Job[] = [];
  api.searchParams.set("take","50");
  let offset = 0;
  for (let page = 0; page < 40; page++) {
    api.searchParams.set("skip",String(offset));
    const response = await fetchPublicPage(api,"application/json");
    if (response.status !== 200) throw Error("Банк не вернул каталог вакансий.");
    const data = JSON.parse(response.html);
    if (!Array.isArray(data.items) || !Number.isInteger(data.total)) throw Error("Банк изменил формат каталога вакансий.");
    for (const item of data.items) {
      const job = await toJob(item,keywords);
      if (job) jobs.push(job);
    }
    offset += data.items.length;
    if (offset >= data.total) return {jobs,warning:""};
    if (!data.items.length) break;
  }
  return {jobs,warning:"Каталог Альфа-Банка просмотрен частично."};
}

