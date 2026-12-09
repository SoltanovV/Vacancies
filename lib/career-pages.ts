import {fetchPublicPage} from "../server/public-page";
import {hash, plain, safeUrl, tags, type Job} from "./jobs";
import {isBoard} from "./source-selection.mjs";
import {isDeveloper} from "./source-parsers";
import {hasClosedNotice} from "./vacancy-closure.mjs";
import {isDeveloperTitle} from "./search-keywords.mjs";

const careerText = /(?:ваканси[ияй]|карьер[аыуе]|работа (?:у нас|в |с нами)|присоединяй(?:тесь|ся)|в команду|careers?|job openings?|open positions|join (?:us|our team))/i;
const careerPath = /(?:^|[./_-])(?:careers?|jobs?|rabota|vacanc(?:ies|y)|vakansi[yi]|kar[ie]ra|recruitment|openings|positions)(?:[./_-]|$)/i;
const social = /(?:^|\.)(?:habr\.com|t\.me|telegram\.me|vk\.com|vk\.ru|ok\.ru|linkedin\.com|youtube\.com|dzen\.ru|rutube\.ru|tenchat\.ru|tiktok\.com|facebook\.com|instagram\.com|himalayas\.app|grnh\.se)$/i;

export function careerUrl(raw:string,base?:string):URL|null {
  try {
    const url=new URL(raw.replace(/&amp;|&#38;/gi,"&"),base);
    if(url.protocol==="http:")url.protocol="https:";
    safeUrl(url.href);
    if(isBoard({url:url.href})||social.test(url.hostname))return null;
    url.hash="";
    for(const key of url.searchParams.keys().toArray()){
      if(/^(?:utm_.+|yclid|gclid|fbclid)$/i.test(key))url.searchParams.delete(key);
    }
    return url;
  } catch {return null;}
}

export function careerKey(raw:string) {
  const url=careerUrl(raw);
  if(!url)return raw;
  url.searchParams.sort();
  return url.hostname.replace(/^www\./,"")+url.pathname.replace(/\/+$/,"")+url.search;
}

function related(a:URL,b:URL) {
  const left=a.hostname.replace(/^www\./,""),right=b.hostname.replace(/^www\./,"");
  return left===right||left.endsWith("."+right)||right.endsWith("."+left);
}

export function anchors(html:string) {
  return html.matchAll(/<a\b([^>]*?)\bhref\s*=\s*["']([^"']+)["']([^>]*)>([\s\S]*?)<\/a>/gi)
    .map(match=>({url:match[2],attrs:match[1]+" "+match[3],text:plain(match[4])})).toArray();
}

export function hasCareerPath(url:URL) {
  return careerPath.test(url.hostname)||careerPath.test(url.pathname);
}

export function careerTitle(html:string) {
  return plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"").slice(0,160);
}

export function isCareerCatalog(html:string,url:URL) {
  return hasCareerPath(url)||careerText.test(careerTitle(html));
}

export function careerLinks(html:string,url:URL) {
  const found=new Map<string,URL>();
  const links=anchors(html);
  for(const anchor of links){
    const next=careerUrl(anchor.url,url.href);
    const named=careerText.test(anchor.text);
    if(!next||careerKey(next.href)===careerKey(url.href)||(!named&&!(related(next,url)&&hasCareerPath(next))))continue;
    if(isDeveloper(anchor.text)||/\.(?:pdf|zip|jpg|png|svg|docx?)$/i.test(next.pathname))continue;
    found.set(careerKey(next.href),next);
  }
  return [...found.values()].sort((a,b)=>a.pathname.split("/").length-b.pathname.split("/").length).slice(0,4);
}

export function linkedJobs(html:string,page:URL,keywords?:readonly string[]) {
  const links=new Set<string>();
  const optional=new Set<string>();
  for(const anchor of anchors(html)){
    const relevant=isDeveloper(anchor.text,"",keywords);
    if(!relevant&&!(keywords?.length&&isDeveloperTitle(anchor.text)))continue;
    const url=careerUrl(anchor.url,page.href);
    if(url&&related(url,page)&&careerKey(url.href)!==careerKey(page.href))(relevant?links:optional).add(url.href);
  }
  return [...new Set([...links,...[...optional].slice(0,8)])];
}

function sitemapLinks(xml:string,root:URL,section:"sitemap"|"url"){
  const found=new Map<string,URL>();
  const sections=new RegExp("<"+section+"\\b[^>]*>[\\s\\S]*?</"+section+">","gi");
  for(const [item] of xml.matchAll(sections)){
    const value=item.match(/<loc\b[^>]*>\s*([\s\S]*?)\s*<\/loc>/i)?.[1];
    if(!value)continue;
    const url=careerUrl(value,root.href);
    if(!url||!related(url,root))continue;
    if(section==="url"&&!hasCareerPath(url))continue;
    found.set(careerKey(url.href),url);
    if(found.size>=60)break;
  }
  return [...found.values()];
}

const xmlTypes=["application/xml","text/xml","application/xml+sitemap"];

export async function careerSitemap(root:URL,signal:AbortSignal){
  try{
    const map=await fetchPublicPage(new URL("/sitemap.xml",root.origin),xmlTypes,signal);
    if(map.status!==200)return [];
    const links=sitemapLinks(map.html,root,"url");
    if(links.length)return links;
    const maps=sitemapLinks(map.html,root,"sitemap");
    const next=maps.filter(url=>hasCareerPath(url));
    const chosen=(next.length?next:maps).slice(0,2);
    const nested=await Promise.allSettled(chosen.map(url=>fetchPublicPage(url,xmlTypes,signal)));
    return nested.flatMap(result=>result.status==="fulfilled"?sitemapLinks(result.value.html,root,"url"):[]).slice(0,60);
  }catch{return [];}
}

type SchemaNode = {
  "@type"?:string|string[]; "@graph"?:unknown; mainEntity?:unknown; itemListElement?:unknown; item?:unknown;
  title?:string; name?:string; description?:string; url?:string; validThrough?:string; jobLocationType?:string;
  jobLocation?: {address?:{addressLocality?:string;addressCountry?:string|{name?:string}}} |
    {address?:{addressLocality?:string;addressCountry?:string|{name?:string}}}[];
};

function postingNodes(value:unknown,depth=0):SchemaNode[] {
  if(!value||typeof value!=="object"||depth>5)return [];
  if(Array.isArray(value))return value.slice(0,100).flatMap(item=>postingNodes(item,depth+1));
  const node=value as SchemaNode;
  const types=[node["@type"]].flat();
  if(types.some(type=>typeof type==="string"&&/(?:^|\/)JobPosting$/.test(type)))return [node];
  return [node["@graph"],node.mainEntity,node.itemListElement,node.item].flatMap(item=>postingNodes(item,depth+1));
}

export async function structuredCareerJobs(html:string,page:URL,company:string,now=Date.now(),keywords?:readonly string[]):Promise<Job[]> {
  const jobs=new Map<string,Job>();
  for(const match of html.matchAll(/<script\b(?=[^>]*\btype\s*=\s*["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script\s*>/gi)){
    let data:unknown;
    try {data=JSON.parse(match[1]);} catch {continue;}
    for(const node of postingNodes(data)){
      const title=plain(String(node.title||node.name||"")).slice(0,200);
      const description=plain(String(node.description||"")).slice(0,14000);
      if(!isDeveloper(title,description,keywords)||hasClosedNotice(description,plain)||Date.parse(node.validThrough??"")<=now)continue;
      const places=[node.jobLocation].flat();
      const countries=places.map(item=>item?.address?.addressCountry).map(item=>typeof item==="string"?item:item?.name).filter(Boolean);
      if(countries.length&&!countries.some(country=>/^(?:RU|RUS|Russia|Russian Federation|Россия|Российская Федерация)$/i.test(country??"")))continue;
      const explicit=typeof node.url==="string"?careerUrl(node.url,page.href):null;
      const url=explicit&&related(explicit,page)?explicit.href:page.href;
      const id=await hash(url===page.href&&title!==careerTitle(html)?url+"::"+title.toLowerCase():url);
      jobs.set(id,{id,title,description,company,url,email:"",source:new URL(url).hostname,status:"new",
        pageKind:url===page.href&&title!==careerTitle(html)?"listing":"detail",
        foundAt:new Date(now).toISOString(),location:places.map(item=>item?.address?.addressLocality).filter(Boolean).join(", ")||"Россия · уточнить условия",
        salary:"Зарплата не указана",remote:/TELECOMMUTE/i.test(node.jobLocationType??"")||/удал[её]н(?:н|к)/i.test(description),tags:tags(title+" "+description,keywords)});
    }
  }
  return [...jobs.values()];
}
