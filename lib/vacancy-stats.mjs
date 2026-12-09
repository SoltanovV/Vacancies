import {getApplicationLink,normalizeVacancyText} from "./vacancy-records.mjs";

const dayMs=86400000;
const periods={7:1,30:3,90:7};

function dayInZone(value,formatter){
 const date=new Date(value);
 if(!Number.isFinite(date.getTime()))return null;
 const parts=Object.fromEntries(formatter.formatToParts(date).map(({type,value})=>[type,value]));
 return Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day));
}

function topEntries(items,keyFor,labelFor,max){
 const counts=new Map();
 for(const item of items){
  const key=keyFor(item);
  if(!key)continue;
  const previous=counts.get(key);
  counts.set(key,{label:previous?.label??labelFor(item),count:(previous?.count??0)+1});
 }
 return [...counts.values()].sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,"ru")).slice(0,max);
}

export function vacancyStats(jobs,days,timeZone="Europe/Kaliningrad",now=Date.now()){
 const formatter=new Intl.DateTimeFormat("en-CA",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
 const calendar=new Intl.DateTimeFormat("ru-RU",{timeZone:"UTC",day:"numeric",month:"short"});
 const lastDay=dayInZone(now,formatter);
 const firstDay=lastDay-(days-1)*dayMs;
 const step=periods[days]??1;
 const buckets=Array.from({length:Math.ceil(days/step)},(_,index)=>{
  const start=firstDay+index*step*dayMs;
  const end=Math.min(lastDay,start+(step-1)*dayMs);
  return {start,label:calendar.format(start),range:end===start?calendar.format(start):calendar.formatRange(start,end),count:0};
 });
 let newCount=0;
 const shown=jobs.filter(job=>job.status!=="hidden");
 for(const job of shown){
  const found=dayInZone(job.foundAt,formatter);
  if(found===null||found<firstDay||found>lastDay)continue;
  buckets[Math.floor((found-firstDay)/(dayMs*step))].count++;
  newCount++;
 }
 const active=shown.filter(job=>job.availability!=="closed");
 const companyKey=job=>normalizeVacancyText(job.company).replace(/^(?:ооо|ао|пао|зао) +/,"");
 const tech=active.flatMap(job=>[...new Set((job.tags??[]).map(tag=>tag.toLowerCase()))]
  .map(key=>({key,label:job.tags.find(tag=>tag.toLowerCase()===key)})));
 const direct=active.filter(job=>getApplicationLink(job)?.label==="Откликнуться").length;
 const board=active.filter(job=>getApplicationLink(job)?.label==="Открыть публикацию").length;
 return {buckets,newCount,active:active.length,remote:active.filter(job=>job.remote).length,
  archived:shown.length-active.length,companies:new Set(active.map(companyKey).filter(Boolean)).size,
  direct,board,other:active.length-direct-board,
  topCompanies:topEntries(active,companyKey,job=>job.company,7),
  topTech:topEntries(tech,item=>item.key,item=>item.label,7)};
}
