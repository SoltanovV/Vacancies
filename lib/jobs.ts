import {isBoard} from "./source-selection.mjs";
import {postingUrl} from "./vacancy-records.mjs";
import {hasClosedNotice} from "./vacancy-closure.mjs";
import { fetchPublicPage } from "../server/public-page";
import {isDeveloperTitle,matchingSearchKeywords,normalizeSearchKeyword} from "./search-keywords.mjs";
export type Job = {id:string;title:string;company:string;url:string;location:string;salary:string;tags:string[];email:string;description:string;source:string;status:string;foundAt:string;remote:boolean;emailCandidates?:string[];lastSeenAt?:string;checkedAt?:string;availability?:"open"|"closed"|"unverified";pageKind?:"detail"|"listing";originUrl?:string;referenceUrl?:string;aggregatorUrl?:string;aggregatorSource?:string;employerProfileUrl?:string;memberIds?:string[];verificationId?:string;alternateLinks?:{url:string;source:string}[]};
export const emailPattern = /[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)+/g;
export const dotnet = /[cс]\s*#|csharp|c-sharp|\.net\b|dotnet|asp\.net/i;
export function matchesJobTechnology(text:string,keywords?:readonly string[]){
 return keywords===undefined?dotnet.test(text):matchingSearchKeywords(text,keywords).length>0;
}
export function hiringEmails(html:string){const text=plain(html);const all=[...new Set((text+" "+[...html.matchAll(/href=["']mailto:([^"'?]+)/gi)].map(x=>x[1]).join(" ")).match(emailPattern)||[])];return all.filter(email=>{if(/privacy|support|press|info@|sales|legal|security|example|sentry|noreply|no-reply/i.test(email))return false;if(/^(?:hr|jobs?|careers?|resume|recruit|talent|cv)(?:[._+-]|@)/i.test(email))return true;let index=text.indexOf(email);while(index>=0){if(/резюме|отдел кадров|отклик|recruit|send.{0,30}cv/i.test(text.slice(Math.max(0,index-160),index+email.length+80)))return true;index=text.indexOf(email,index+email.length);}return false;});}
export function vacancyLinks(html:string,base:string,keywords?:readonly string[]){
 const links=new Set<string>();
 const optional=new Set<string>();
 const origin=new URL(base);
 function add(href:string,target:Set<string>){
  try{
   const url=safeUrl(new URL(href.replace(/&amp;/g,"&"),origin).href);
   if(url.origin!==origin.origin||! /\/(?:vacancy|vacancies|jobs?|careers?)\//i.test(url.pathname))return;
   url.hash="";
   if(url.href!==origin.href)target.add(url.href);
  }catch{}
 }
 for(const a of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const title=plain(a[2]);
  if(matchesJobTechnology(title,keywords))add(a[1],links);
  else if(keywords?.length&&isDeveloperTitle(title))add(a[1],optional);
 }
 // Some career sites place an unlabelled link beside the title in each vacancy card.
 for(const article of html.matchAll(/<article\b[^>]*>([\s\S]*?)<\/article>/gi)){
  const heading=article[1].match(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i);
  if(!heading)continue;
  const title=plain(heading[1]);
  const relevant=matchesJobTechnology(title,keywords);
  if(!relevant&&!(keywords?.length&&isDeveloperTitle(title)))continue;
  const targets=[...article[1].matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)];
  if(targets.length===1)add(targets[0][1],relevant?links:optional);
 }
 return [...new Set([...links,...[...optional].slice(0,8)])];
}
export function plain(s:string){return s.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&laquo;/g,"«").replace(/&raquo;/g,"»").replace(/&ndash;/g,"–").replace(/&mdash;/g,"—").replace(/&#(?:x([a-f0-9]+)|(\d+));/gi,(_,h,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(h||n,h?16:10)))).replace(/\s+/g," ").trim();}
export function tags(s:string,keywords:readonly string[]=[],sourceSkills:readonly string[]=[]){
 const available=["C#",".NET","ASP.NET","SQL","PostgreSQL","Docker","Kubernetes","RabbitMQ","Entity Framework","Unity","WPF"];
 const found=matchingSearchKeywords(s,available);
 for(const keyword of matchingSearchKeywords(s,keywords))if(!found.some(tag=>tag.toLowerCase()===keyword.toLowerCase()))found.push(keyword);
 // A board may supply additional technologies only in its structured skills.
 for(const raw of sourceSkills.slice(0,50)){
  const skill=normalizeSearchKeyword(raw);
  if(skill&&!found.some(tag=>tag.toLowerCase()===skill.toLowerCase()))found.push(skill);
 }
 return found;
}
export async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("").slice(0,32);}
export function safeUrl(s:string){const u=new URL(s);if(u.protocol!=="https:"||u.username||u.password||u.port||!u.hostname.includes(".")||/[\[\]:]/.test(u.hostname)||/^[\d.]+$/.test(u.hostname)||/(^|\.)(localhost|local|internal|test|invalid)$/.test(u.hostname))throw Error("Нужна публичная HTTPS-ссылка на сайт компании.");return u;}
export async function publicHtml(raw:string,signal?:AbortSignal){
 let url=safeUrl(raw);
 const visited=new Set<string>();
 for(let i=0;i<5;i++){
  if(visited.has(url.href))throw Error("Сайт перенаправляет по кругу. Откройте страницу работодателя вручную.");
  visited.add(url.href);
  const page=await fetchPublicPage(url,"text/html",signal);
  if(page.status===200)return {html:page.html,url:url.href};
  if(!page.location)throw Error("Пустое перенаправление.");
  url=safeUrl(new URL(page.location,url).href);
 }
 throw Error("Сайт не выдал страницу после пяти перенаправлений. Откройте ссылку работодателя вручную.");
}
export async function parseJob(raw:string,company:string,page?:{html:string;url:string},keywords?:readonly string[]):Promise<Job>{
 const {html,url}=page??await publicHtml(raw);
 if(hasClosedNotice(html,plain))throw Error("Работодатель закрыл набор на эту вакансию.");
 const heading=plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"Вакансия");
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||html.slice(Math.max(0,html.search(/<h1\b/i)));const description=plain(main).slice(0,18000);
 if(!matchesJobTechnology(heading+" "+description,keywords))
  throw Object.assign(Error("На странице нет вакансии с выбранными ключевыми словами."),{code:"VACANCY_KEYWORDS_MISMATCH"});
 const emails=hiringEmails(main);
 const references=new Set<string>();
 if(!isBoard({url})){
  for(const anchor of main.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
   if(!/^(?:откликнуться|подать заявку)(?: на (?:hh\.ru|хабр карьере))?$/i.test(plain(anchor[2])))continue;
   try {
    const link=postingUrl(new URL(anchor[1].replace(/&amp;/g,"&"),url).href);
    if(link&&isBoard({url:link}))references.add(link);
   }catch{}
  }
 }
 return {id:await hash(url),title:heading.slice(0,200),company:company||new URL(url).hostname,url,description,email:emails.length===1?emails[0].toLowerCase():"",emailCandidates:emails,location:"Россия · уточнить в вакансии",salary:"Зарплата не указана",tags:tags(heading+" "+description,keywords),source:new URL(url).hostname,pageKind:"detail",referenceUrl:references.size===1?[...references][0]:undefined,availability:"open",status:"new",foundAt:new Date().toISOString(),remote:/удал[её]н|remote/i.test(description)};
}
