import { fetchPublicPage } from "../server/public-page";
export type Job = {id:string;title:string;company:string;url:string;location:string;salary:string;tags:string[];email:string;description:string;source:string;status:string;foundAt:string;remote:boolean;emailCandidates?:string[];lastSeenAt?:string};
export const emailPattern = /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+/g;
export const dotnet = /[cс]\s*#|csharp|c-sharp|\.net\b|dotnet|asp\.net/i;
export function hiringEmails(html:string){const text=plain(html);const all=[...new Set((text+" "+[...html.matchAll(/href=["']mailto:([^"'?]+)/gi)].map(x=>x[1]).join(" ")).match(emailPattern)||[])];return all.filter(email=>{if(/privacy|support|press|info@|sales|legal|security|example|sentry|noreply|no-reply/i.test(email))return false;if(/^(?:hr|jobs?|careers?|resume|recruit|talent|cv)(?:[._+-]|@)/i.test(email))return true;let index=text.indexOf(email);while(index>=0){if(/резюме|отдел кадров|отклик|recruit|send.{0,30}cv/i.test(text.slice(Math.max(0,index-160),index+email.length+80)))return true;index=text.indexOf(email,index+email.length);}return false;});}
export function vacancyLinks(html:string,base:string){const links=new Set<string>();for(const a of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))if(dotnet.test(plain(a[2]))){try{const u=safeUrl(new URL(a[1].replace(/&amp;/g,"&"),base).href);if(u.hostname===new URL(base).hostname&&/\/(?:vacancy|vacancies|jobs?|careers?)\//i.test(u.pathname)){u.hash="";links.add(u.href);}}catch{}}return [...links];}
export function plain(s:string){return s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&laquo;/g,"«").replace(/&raquo;/g,"»").replace(/&ndash;/g,"–").replace(/&mdash;/g,"—").replace(/&#(?:x([a-f0-9]+)|(\d+));/gi,(_,h,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(h||n,h?16:10)))).replace(/\s+/g," ").trim();}
export function tags(s:string){return ["C#",".NET","ASP.NET","SQL","PostgreSQL","Docker","Kubernetes","RabbitMQ","Entity Framework","Unity","WPF"].filter(t=>s.toLowerCase().includes(t.toLowerCase()));}
export async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,32);}
export function safeUrl(s:string){const u=new URL(s);if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/[\[\]:]/.test(u.hostname)||/^[\d.]+$/.test(u.hostname)||/(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname))throw Error("Нужна публичная HTTPS-ссылка на сайт компании.");return u;}
export async function publicHtml(raw:string){
 let url=safeUrl(raw);
 for(let i=0;i<4;i++){
  const page=await fetchPublicPage(url);
  if(page.status===200)return {html:page.html,url:url.href};
  if(!page.location)throw Error("Пустое перенаправление.");
  url=safeUrl(new URL(page.location,url).href);
 }
 throw Error("Слишком много перенаправлений.");
}
export async function parseJob(raw:string,company:string):Promise<Job>{
 const {html,url}=await publicHtml(raw);
 const heading=plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"Вакансия C# / .NET");
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html.slice(Math.max(0,html.search(/<h1\b/i)));const description=plain(main).slice(0,18000);
 if(!dotnet.test(heading+" "+description))throw Error("На странице не найдена вакансия C#/.NET.");
 const emails=hiringEmails(main);
 return {id:await hash(url),title:heading.slice(0,200),company:company||new URL(url).hostname,url,description,email:emails.length===1?emails[0].toLowerCase():"",emailCandidates:emails,location:"Россия · уточнить в вакансии",salary:"Зарплата не указана",tags:tags(description),source:new URL(url).hostname,status:"new",foundAt:new Date().toISOString(),remote:/удал[её]н|remote/i.test(description)};
}
