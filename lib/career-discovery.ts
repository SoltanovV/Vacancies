import {anchors,careerKey,careerLinks,careerSitemap,careerTitle,careerUrl,isCareerCatalog,linkedJobs,structuredCareerJobs} from "./career-pages";
import {dotnet,plain,publicHtml,type Job} from "./jobs";
import {isDeveloper,parseBoard} from "./source-parsers";
import {isBoard} from "./source-selection.mjs";
import {isBoardJob,postingUrl} from "./vacancy-records.mjs";
import {talantoDiscoveryJobs} from "./talanto";

type Lead = {name:string; url?:string; profile?:string; evidence?:string; evidenceUrl?:string};
export type CareerSuggestion = {
  name:string; url:string; level:"vacancies"|"career"|"review"; evidence?:string; evidenceUrl?:string; tracked:boolean;
};
type KnownSource = {name:string; url:string};
const habr="https://career.habr.com";
const nameKey=(name:string)=>name.toLowerCase().replace(/ё/g,"е").replace(/^(?:ооо|ао|пао|зао)\s+/,"").replace(/[^\p{L}\p{N}]+/gu,"");
const profilePath=/^\/companies\/[\w-]+\/?$/;
const pageTimeout=(signal:AbortSignal)=>AbortSignal.any([signal,AbortSignal.timeout(4500)]);

async function load(url:string,signal:AbortSignal){
  try{
    const page=await publicHtml(url,pageTimeout(signal));
    const verified=careerUrl(page.url);
    return verified?{url:verified,html:page.html}:null;
  }catch{return null;}
}

function companyProfiles(html:string){
  return anchors(html).flatMap(link=>profilePath.test(link.url)&&link.text&&/\btitle\b/.test(link.attrs)
    ? [{name:link.text,profile:habr+link.url}] : []);
}

async function habrSearch(path:string,query:string,signal:AbortSignal){
  const url=new URL(path,habr);
  url.searchParams.set("q",query);
  const page=await publicHtml(url.href,pageTimeout(signal));
  if(new URL(page.url).origin!==habr)throw Error("Хабр Карьера перенаправил запрос.");
  return page.html;
}

async function employerHomepage(profile:string,signal:AbortSignal){
  const url=new URL(profile);
  if(url.origin!==habr||!profilePath.test(url.pathname))return null;
  try{
    const page=await publicHtml(url.href,pageTimeout(signal));
    if(new URL(page.url).origin!==habr)return null;
    for(const link of anchors(page.html)){
      const website=/branded-profile-hero-links-and-icons/.test(link.attrs);
      const candidate=/^https?:\/\//i.test(link.url)?careerUrl(link.url):null;
      if(candidate&&(website||link.text.trim().replace(/^www\./i,"")===candidate.hostname.replace(/^www\./i,"")))return candidate;
    }
  }catch{/* Saved and directly provided addresses remain available. */}
  return null;
}

function fromJob(job:Job):Lead|null{
  if(job.status==="hidden"||job.availability==="closed"||!job.company||!isDeveloper(job.title,job.description))return null;
  const direct=job.originUrl??(!isBoardJob(job)?job.url:undefined);
  return {name:job.company,url:direct&&careerUrl(direct)?direct:undefined,profile:job.employerProfileUrl,
    evidence:job.title,evidenceUrl:job.url};
}

async function inspectLead(lead:Lead,signal:AbortSignal):Promise<Omit<CareerSuggestion,"tracked">|null>{
  const provided=lead.url?careerUrl(lead.url):null;
  const official=lead.profile?await employerHomepage(lead.profile,signal):null;
  const preferred=official??provided;
  if(!preferred)return null;
  const home=await load(preferred.origin,signal);
  const start=preferred.pathname!=="/" ? await load(preferred.href,signal) : home;
  const reference=home?.url??preferred;
  const candidates=new Map<string,URL>();
  const add=(url:URL|null|undefined)=>{
    if(url&&!postingUrl(url.href))candidates.set(careerKey(url.href),url);
  };
  if(start&&isCareerCatalog(start.html,start.url))add(start.url);
  if(home)for(const link of careerLinks(home.html,home.url))add(link);
  if(provided&&postingUrl(provided.href)){
    const parent=careerUrl(".",provided.href.replace(/\/$/,""));
    add(parent);
  }
  const check=async (urls:URL[])=>{
    const pages=await Promise.all(urls.map(url=>{
      if(start?.url.href===url.href)return start;
      if(home?.url.href===url.href)return home;
      return load(url.href,signal);
    }));
    for(const page of pages){
      if(!page||isDeveloper(careerTitle(page.html)))continue;
      const jobs=await structuredCareerJobs(page.html,page.url,lead.name);
      const match=jobs[0]?.url??linkedJobs(page.html,page.url)[0];
      const inline=page.html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi).some(item=>isDeveloper(plain(item[1])));
      if(match||inline)return {url:page.url.href,level:"vacancies" as const,match};
    }
    const catalog=pages.find(page=>page&&isCareerCatalog(page.html,page.url)&&!isDeveloper(careerTitle(page.html))
      &&(page.url.href===home?.url.href||page.html!==home?.html));
    return catalog ? {url:catalog.url.href,level:"career" as const} : null;
  };
  let result=await check([...candidates.values()].slice(0,4));
  if(!result){
    const map=await careerSitemap(reference,pageTimeout(signal));
    const sections=map.filter(url=>!postingUrl(url.href));
    const commonPaths=["/career","/vacancies","/jobs"].flatMap(path=>{
      const url=careerUrl(path,reference.origin);
      return url&&!candidates.has(careerKey(url.href))?[url]:[];
    });
    result=await check([...sections,...commonPaths].slice(0,4));
    if(!result&&map.length&&home)result={url:home.url.href,level:"career"};
  }
  const name=lead.name||reference.hostname;
  if(!result)return {name,url:preferred.href,level:"review",evidence:lead.evidence,evidenceUrl:lead.evidenceUrl};
  return {name,url:result.url,level:result.level,
    evidence:result.match?undefined:lead.evidence,evidenceUrl:result.match||lead.evidenceUrl};
}

export async function discoverCareerSources(query:string,jobs:Job[],sources:KnownSource[]){
  const text=query.trim();
  const skillName=/^(?:[cс]\s*#|c[- ]?sharp|(?:asp\s*)?\.?\s*net(?:\s+(?:core|framework))?|dotnet|blazor|wpf)$/i.test(text);
  const isAddress=!skillName&&/^(?:https?:\/\/|[\p{L}\p{N}][\p{L}\p{N}.-]*\.[\p{L}]{2,}(?:[\/?#]|$))/iu.test(text);
  const signal=AbortSignal.timeout(24000);
  const leads:Lead[]=[];
  let warning="";
  if(isAddress){
    const url=careerUrl(/^https?:\/\//i.test(text)?text:"https://"+text);
    if(!url)throw Error("Укажи публичный адрес сайта работодателя.");
    const equalHost=(address:string)=>careerUrl(address)?.hostname.replace(/^www\./,"")===url.hostname.replace(/^www\./,"");
    const name=sources.find(source=>equalHost(source.url))?.name??jobs.find(job=>equalHost(job.originUrl??job.url))?.company;
    leads.push({name:name??url.hostname,url:url.href});
  }else{
    const skill=skillName||dotnet.test(text);
    const key=nameKey(text);
    if(text&&!skill&&!key)throw Error("Укажи название компании или адрес её сайта.");
    const matching=(name:string)=>!text||skill||nameKey(name).includes(key);
    const trackedNames=new Set(sources.filter(source=>!isBoard(source)).map(source=>nameKey(source.name)));
    const saved=jobs.map(fromJob).filter((lead):lead is Lead=>!!lead&&matching(lead.name));
    const lookups=text&&!skill
      ? [habrSearch("/companies",text,signal).then(html=>companyProfiles(html).filter(profile=>matching(profile.name)).slice(0,5))]
      : (text?[text]:["C#",".NET","ASP.NET"]).map(term=>
        habrSearch("/vacancies",term,signal).then(async html=>{
          const base=new URL("/vacancies",habr);base.searchParams.set("q",term);
          return (await parseBoard(html,base.href)).map(fromJob).filter((lead):lead is Lead=>!!lead);
        }));
    const talantoSkill=/asp\s*\.\s*net/i.test(text)?"ASP.NET":/\.\s*net|dotnet/i.test(text)?".NET":"C#";
    const talanto=!text||skill?talantoDiscoveryJobs(talantoSkill,pageTimeout(signal)):Promise.resolve([]);
    const [found,talantoResult]=await Promise.all([Promise.allSettled(lookups),talanto.catch(()=>null)]);
    if(found.some(item=>item.status==="rejected"))warning="Часть запросов к Хабр Карьере недоступна. Использованы доступные результаты и сохранённые вакансии.";
    if(talantoResult===null)warning=[warning,"Свежая выдача Talanto недоступна."].filter(Boolean).join(" ");
    const online=found.flatMap(item=>item.status==="fulfilled"?item.value:[]);
    const known=text?sources.filter(source=>!isBoard(source)&&matching(source.name)).map(source=>({name:source.name,url:source.url})):[];
    const groups=new Map<string,Lead>();
    const talantoLeads=(talantoResult??[]).map(fromJob).filter((lead):lead is Lead=>!!lead);
    for(const lead of [...online,...talantoLeads,...saved,...known]){
      const key=nameKey(lead.name);
      if(!text&&trackedNames.has(key))continue;
      const previous=groups.get(key);
      groups.set(key,{...lead,...previous,url:previous?.url??lead.url,profile:previous?.profile??lead.profile,
        evidence:previous?.evidence??lead.evidence,evidenceUrl:previous?.evidenceUrl??lead.evidenceUrl});
    }
    const exact=text&&!skill?groups.get(key):undefined;
    const possible=exact?[exact]:[...groups.values()];
    const unnamed=possible.filter(lead=>!lead.url&&!lead.profile).slice(0,3);
    const recovered=await Promise.allSettled(unnamed.map(async lead=>{
      const profiles=companyProfiles(await habrSearch("/companies",lead.name,signal));
      return {...lead,profile:profiles.find(profile=>nameKey(profile.name)===nameKey(lead.name))?.profile};
    }));
    const documented=possible.filter(lead=>lead.url||lead.profile);
    const direct=documented.filter(lead=>lead.url).slice(0,3);
    leads.push(...new Set([...(text?[]:direct),...documented,
      ...recovered.flatMap(item=>item.status==="fulfilled"&&item.value.profile?[item.value]:[])]));
  }
  const watched=new Set(sources.map(source=>careerKey(source.url)));
  const results=await Promise.allSettled(leads.slice(0,text?5:7).map(lead=>inspectLead(lead,signal)));
  const unique=new Map<string,CareerSuggestion>();
  for(const item of results){
    if(item.status!=="fulfilled"||!item.value)continue;
    const key=careerKey(item.value.url);
    unique.set(key,{...item.value,tracked:watched.has(key)});
  }
  const priority={vacancies:0,career:1,review:2};
  return {suggestions:[...unique.values()].sort((a,b)=>Number(a.tracked)-Number(b.tracked)||priority[a.level]-priority[b.level]),warning};
}
