import { hash, Job, plain, safeUrl, tags, matchesJobTechnology, emailPattern } from "./jobs";
import {isDeveloperTitle,matchingSearchKeywords} from "./search-keywords.mjs";
export function isDeveloper(title:string,context="",keywords?:readonly string[]){
 return isDeveloperTitle(title)&&(keywords!==undefined||!/\bVB\.?Net\b/i.test(title))&&matchesJobTechnology(title+" "+context,keywords);
}
function classContents(html:string,name:string){const start=html.search(new RegExp('<div\\b[^>]*class=["\\\'][^"\\\']*\\b'+name+'\\b[^"\\\']*["\\\'][^>]*>','i'));if(start<0)return "";const fragment=html.slice(start);let depth=0;for(const m of fragment.matchAll(/<\/?div\b[^>]*>/gi)){depth+=m[0][1]==="/"?-1:1;if(depth===0)return fragment.slice(0,(m.index||0)+m[0].length);}return fragment;}
function safeJobURL(s:string,base:string){const u=safeUrl(new URL(s.replace(/&amp;/g,"&"),base).href);if(u.hostname!==new URL(base).hostname)throw Error("Внешняя ссылка");return u.href;}
export async function parseBoard(html:string,base:string,keywords?:readonly string[]):Promise<Job[]>{
 const out:Job[]=[];
 for(const card of html.split(/<div\b[^>]*class=["']vacancy-card(?:\s[^"']*)?["'][^>]*>/i).slice(1)){
  const a=card.match(/<a\b[^>]*class=["'][^"']*vacancy-card__title-link[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
  if(!a)continue;const title=plain(a[2]);if(!isDeveloper(title,plain(classContents(card,"vacancy-card__skills")),keywords))continue;
  const companyBlock=card.match(/class=["']vacancy-card__company["'][^>]*>([\s\S]*?)<\/div>/i)?.[1]||"";
  const company=plain(companyBlock.match(/<a[^>]*>([\s\S]*?)<\/a>/i)?.[1]||"");if(!company)continue;
  const employerPath=companyBlock.match(/href=["'](\/companies\/[\w-]+)\/?["']/i)?.[1];
  const employerProfileUrl=employerPath?new URL(employerPath,base).href:undefined;
  const url=safeJobURL(a[1],base);if(!/\/vacancies\/\d+$/.test(new URL(url).pathname))continue;
  const meta=plain(classContents(card,"vacancy-card__meta"));
  if(new URL(base).searchParams.has("q")&&!/Россия|Москва|Санкт-Петербург|Екатеринбург|Новосибирск|Казань|Пермь|Самара|Уфа|Челябинск|Краснодар|Калининград|Нижний Новгород|Воронеж|Томск|Омск|Тула|Ростов-на-Дону/i.test(meta))continue;
  if(/Беларус|Казахстан|Тбилиси|Грузия|Бишкек|Ереван|Серби|Кипр|Дубай|Армени|Ташкент|Узбекис/i.test(meta)&&!/Россия|Москва|Петербург|РФ/.test(meta))continue;
  const skillText=plain(classContents(card,"vacancy-card__skills"));
  const salary=meta.match(/(?:от\s*)?[\d\s]+(?:₽|руб\.?|\$|€)/)?.[0]?.trim()||"Зарплата не указана";
  const location=(meta.match(/(?:Москва|Санкт-Петербург|Пермь|Екатеринбург|Новосибирск|Казань|Тула|Челябинск|Уфа|Самара|Нижний Новгород|Россия)(?:[^•·]*)/i)?.[0]||"Россия · уточнить условия").slice(0,160);
  out.push({id:await hash(url),title,company,url,location,salary,tags:tags(title+" "+skillText,keywords),email:"",description:`${title}. ${meta}. Технологии: ${skillText}. Полное описание и способ отклика — на странице работодателя на Хабр Карьере.`,source:"Хабр Карьера",status:"new",employerProfileUrl,foundAt:new Date().toISOString(),remote:/удал[её]н/i.test(meta)});
 }return out.filter((j,i,a)=>a.findIndex(x=>x.id===j.id)===i);
}
export async function inlineJobs(html:string,url:string,company:string,keywords?:readonly string[]){
 const out:Job[]=[];const headings=[...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map(m=>({index:m.index||0,title:plain(m[2]),level:Number(m[1])}));
 for(const m of html.matchAll(/<a\b[^>]*class=["'][^"']*elementor-toggle-title[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi))headings.push({index:m.index||0,title:plain(m[1]),level:3});headings.sort((a,b)=>a.index-b.index);
 const emails=[...new Set((plain(html)+" "+[...html.matchAll(/href=["']mailto:([^"'?]+)/gi)].map(x=>x[1]).join(" ")).match(emailPattern)||[])].filter(x=>!/(privacy|support|press|info@|sales|legal|security|example|sentry|noreply)/i.test(x));
 for(let i=0;i<headings.length;i++){const title=headings[i].title;const start=headings[i].index;const end=headings.slice(i+1).find(h=>h.level<=headings[i].level)?.index||Math.min(html.length,start+22000);const description=plain(html.slice(start,end)).slice(0,14000);
  if(!isDeveloper(title,"",keywords)&&!(isDeveloperTitle(title)&&matchingSearchKeywords(description,keywords).length))continue;
  const region=headings.slice(0,i).reverse().find(h=>h.level<=2&&/вакансии в|минск|москв|ковров|уф[ае]/i.test(h.title))?.title||"";
  if(/Минск|Беларус|Казахстан|Тбилиси|Грузия|Бишкек|Ереван|Серби|Кипр|Дубай|Армени|Ташкент|Узбекис/i.test(region))continue;
  const host=new URL(url).hostname.replace(/^www\./,"");const scoped=[...new Set(description.match(emailPattern)||[])];const candidates=scoped.length?scoped:emails.filter(e=>e.toLowerCase().split("@")[1]===host||e.toLowerCase().split("@")[1].endsWith("."+host));
  const key=await hash(url.split("#")[0]+"::"+title.toLowerCase()+"::"+region);
  const location=region?"Россия · "+region.replace(/^Вакансии в\s*/i,""):"Россия · уточнить в вакансии";
  out.push({id:key,title,company,pageKind:"listing",url:url.split("#")[0],location,salary:"Зарплата не указана",tags:tags(title+" "+description,keywords),email:candidates.length===1?candidates[0].toLowerCase():"",emailCandidates:candidates,description,source:new URL(url).hostname,status:"new",foundAt:new Date().toISOString(),remote:/удал[её]н/i.test(description)} as Job);
 }return out;
}
