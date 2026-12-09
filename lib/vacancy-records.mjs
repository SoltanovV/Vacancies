import {isBoard} from "./source-selection.mjs";

const boardLabels = new Set(["talanto","хабр карьера","работа россии","hh.ru"]);
const tracking = /^(?:utm_.+|hhtmFrom|yclid|gclid|fbclid)$/i;
const sections = /^(?:vacancy|vacancies|jobs?|careers?|vacancy-details|position|positions)$/i;
const catalogs = /^(?:digital|all|search|openings|vacan(?:cy|cies)|jobs?|careers?)$/i;
const statusRank = {sent:4,interview:3,rejected:2,hidden:1};

export function isBoardJob(job) {
  return isBoard(job) || boardLabels.has(job.source?.toLowerCase());
}

export function postingUrl(raw) {
  try {
    const url = new URL(raw);
    if(url.protocol!=="https:" || url.port || url.username || url.password) return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if(!parts.slice(0,-1).some(part=>sections.test(part)) || catalogs.test(parts.at(-1) || "")) return null;
    if(/(^|\.)hh\.ru$/.test(url.hostname) && /^\/vacancy\/\d+\/?$/.test(url.pathname)) url.hostname="hh.ru";
    url.pathname=url.pathname.replace(/\/+$/,"");
    for(const key of [...url.searchParams.keys()]) if(tracking.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    return url.href;
  } catch {
    return null;
  }
}

export function normalizeVacancyText(text) {
  return String(text??"").normalize("NFKC").toLowerCase().replace(/ё/g,"е")
    .replace(/[–‑—]/g,"-").replace(/[^\p{L}\p{N}+#.]+/gu," ").trim();
}

function contentKey(job) {
  const description = normalizeVacancyText(job.description);
  const title = normalizeVacancyText(job.title);
  const company = normalizeVacancyText(job.company).replace(/^(?:ооо|ао|пао|зао) +/,"");
  if(description.length<180 || !title || !company || company==="компания") return null;
  return JSON.stringify([company,title,description]);
}

function compatibleLocation(a,b) {
  const clean=value=>normalizeVacancyText(value).replace(/^(?:россия|рф)(?:\s+|$)/i,"").replace(/^уточнить.*$/i,"");
  const x=clean(a.location),y=clean(b.location);
  return !x || !y || x.includes(y) || y.includes(x);
}

export function groupVacancies(jobs) {
  const parents=jobs.map((_,index)=>index);
  function representative(index) {
    while(parents[index]!==index) {
      parents[index]=parents[parents[index]];
      index=parents[index];
    }
    return index;
  }
  function join(a,b) { parents[representative(a)]=representative(b); }
  const exact=new Map();
  const byContent=new Map();
  for(const [index,job] of jobs.entries()) {
    const urls=job.pageKind==="listing" ? [] : [postingUrl(job.url),postingUrl(job.originUrl),postingUrl(job.referenceUrl)].filter(Boolean);
    for(const url of urls) {
      if(exact.has(url)) join(index,exact.get(url));
      else exact.set(url,index);
    }
    const key=contentKey(job);
    if(!key) continue;
    if(!byContent.has(key))byContent.set(key,[]);
    byContent.get(key).push(index);
  }
  const officialRoots=new Set(jobs.flatMap((job,index)=>isBoardJob(job)?[]:[representative(index)]));
  for(const matches of byContent.values()) {
    const official=new Set(matches.filter(index=>!isBoardJob(jobs[index])).map(representative));
    if(official.size!==1)continue;
    const [main]=official;
    const direct=jobs[matches.find(index=>!isBoardJob(jobs[index]))];
    const boardBySource=new Map();
    for(const index of matches) {
      const job=jobs[index];
      if(!isBoardJob(job) || job.originUrl || officialRoots.has(representative(index)) || !compatibleLocation(job,direct))continue;
      if(!boardBySource.has(job.source))boardBySource.set(job.source,new Set());
      boardBySource.get(job.source).add(representative(index));
    }
    for(const alternatives of boardBySource.values()) {
      if(alternatives.size!==1)continue;
      const [copy]=alternatives;
      join(copy,main);
    }
  }

  const groups=new Map();
  for(const [index,job] of jobs.entries()) {
    const key=representative(index);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(job);
  }
  return [...groups.values()].map(members=>{
    const sorted=[...members].sort((a,b)=>
      Number(isBoardJob(a))-Number(isBoardJob(b)) ||
      (b.checkedAt??b.lastSeenAt??"").localeCompare(a.checkedAt??a.lastSeenAt??"") || a.id.localeCompare(b.id));
    const main=sorted[0];
    const ordered=members.toSorted((a,b)=>(statusRank[b.status]??0)-(statusRank[a.status]??0));
    const actionable=statusRank[ordered[0].status] ? ordered[0] : main;
    const links=[...new Map(members.flatMap(job=>[
      {url:job.url,source:job.source},
      ...(job.aggregatorUrl ? [{url:job.aggregatorUrl,source:job.aggregatorSource||job.source}] : [])
    ]).map(link=>[link.url,link])).values()].filter(link=>link.url!==main.url);
    return {
      ...main,id:actionable.id,status:actionable.status==="queued"?"new":actionable.status,
      email:main.email||actionable.email,
      emailCandidates:[...new Set([...(main.emailCandidates??[]),...(actionable.emailCandidates??[])])],
      foundAt:members.map(job=>job.foundAt).filter(Boolean).sort()[0],
      memberIds:members.map(job=>job.id),verificationId:main.id,alternateLinks:links
    };
  });
}


export function getApplicationLink(job) {
  if(job.availability==="closed")return null;
  try {
    const link=new URL(job.url);
    if(link.protocol!=="https:"||link.username||link.password||link.port)return null;
    if(!isBoardJob(job))return {url:link.href,label:"Откликнуться"};
    const original=postingUrl(job.originUrl);
    if(original&&!isBoard({url:original}))return {url:original,label:"Откликнуться"};
    return {url:link.href,label:"Открыть публикацию"};
  } catch {
    return null;
  }
}
