"use client";
import { compareJobs,searchPlan } from "../lib/job-match.mjs";
import { isBoard } from "../lib/source-selection.mjs";
import {getApplicationLink,isBoardJob,postingUrl} from "../lib/vacancy-records.mjs";
import { useEffect, useRef, useState } from "react";
import { Search, BriefcaseBusiness, FileText, Settings2, Building2, Plus, SlidersHorizontal, Globe2, Check, X, ExternalLink, RefreshCw, MapPin, Layers, CircleHelp, Download, Bookmark, ChevronRight, Upload, LoaderCircle, ChartNoAxesColumnIncreasing } from "lucide-react";
import ApplicationBoard, {type ApplicationEntry,type Stage} from "./application-board";
import {applicationStages,findApplication} from "../lib/application-board.mjs";
import Companies from "./companies";
import CareerSourceSearch from "./career-source-search";
import VacancyStats from "./vacancy-stats";
import SearchKeywordSettings from "./search-keyword-settings";

import SearchSchedule from "./search-schedule";
import VacancyPagination from "./vacancy-pagination";
import AppearanceControls, {readAppearance,setAppearance} from "./appearance";
import type {Layout,Palette,Theme} from "./appearance";
import type { Job } from "../lib/jobs";
const defaults={name:"",email:""};
const nav=[{id:"jobs",name:"Вакансии",icon:BriefcaseBusiness},{id:"tracker",name:"Отклики",icon:Bookmark},{id:"resume",name:"Моё резюме",icon:FileText},{id:"companies",name:"Компании",icon:Building2},{id:"stats",name:"Статистика",icon:ChartNoAxesColumnIncreasing},{id:"sources",name:"Источники поиска",icon:Globe2},{id:"schedule",name:"Автопоиск",icon:RefreshCw},{id:"settings",name:"Настройки",icon:Settings2}];
const titles:Record<string,string>={jobs:"Найдём твою следующую работу",companies:"Компании с вакансиями",schedule:"Новые вакансии — по расписанию",tracker:"Отклики",resume:"Твой опыт — в одном файле",sources:"Ближе к работодателю",stats:"Статистика вакансий",settings:"Настройки"};
const vacanciesPerPage=20;
const wideVacancyView="(min-width: 1080px)";

type MatchScore={percent:number|null;matched:string[];missing:string[];aligned:string[];preferred:string[]};
type FeedRanking={freshIds:string[];firstVisit:boolean;scores:[string,MatchScore][];matchState:string};

function initialTab(){
 const view=new URLSearchParams(location.search).get("view");
 return view==="tracker"||view==="stats"||view==="sources"||view==="settings"?view:"jobs";
}

export default function Dashboard(){
 const [tab,setTab]=useState<string>(initialTab),[data,setData]=useState<any>({jobs:[],sources:[],manualApplications:[],profile:{}}),[profile,setProfile]=useState<any>(defaults),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loaded,setLoaded]=useState(false),[query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[remote,setRemote]=useState(false),[modal,setModal]=useState(""),[url,setUrl]=useState(""),[company,setCompany]=useState(""),[selected,setSelected]=useState<Job|null>(null);
 const [appearance,setCurrentAppearance]=useState(readAppearance);
 const [findingSources,setFindingSources]=useState(false);
 const [wideView,setWideView]=useState(()=>matchMedia(wideVacancyView).matches);
 const inlineJob=tab==="jobs"&&appearance.layout==="list"&&wideView;
 useEffect(()=>{
  const media=matchMedia(wideVacancyView);
  const update=()=>setWideView(media.matches);
  media.addEventListener("change",update);
  return ()=>media.removeEventListener("change",update);
 },[]);
 useEffect(()=>{
  setSelected(null);
  const address=new URL(location.href);
  if(tab==="tracker"||tab==="stats"||tab==="sources"||tab==="settings")address.searchParams.set("view",tab);
  else if(initialTab()!=="jobs")address.searchParams.delete("view");
  if(address.href!==location.href)history.replaceState(null,"",address);
 },[tab]);
 function changeLayout(layout:Layout){
  setAppearance("layout",layout);
  setCurrentAppearance(current=>({...current,layout}));
 }
 function changePalette(palette:Palette){
  setAppearance("palette",palette);
  setCurrentAppearance(current=>({...current,palette}));
 }
 function changeTheme(theme:Theme){
  setAppearance("theme",theme);
  setCurrentAppearance(current=>({...current,theme}));
 }
 const [feed,setFeed]=useState<FeedRanking|null>(null);
 const [viewed,setViewed]=useState<Set<string>>(()=>new Set());
 const [viewFilter,setViewFilter]=useState("all");
 const [vacancyPage,setVacancyPage]=useState(1);
 const resultsTop=useRef<HTMLHeadingElement>(null);
 useEffect(()=>setVacancyPage(1),[tab,query,filter,remote,viewFilter]);

 const pendingViews=useRef(new Set<string>());
 const newlyOpened=useRef<string|null>(null);
 function openJob(job:Job){
  if(selected?.id!==job.id)newlyOpened.current=viewed.has(job.id)?null:job.id;
  setSelected(job);
  recordView(job);
 }
 function recordView(job:Job){
  if(viewed.has(job.id)||pendingViews.current.has(job.id))return;
  pendingViews.current.add(job.id);
  void fetch("/api/workspace",{
   method:"POST",headers:{"Content-Type":"application/json"},
   body:JSON.stringify({action:"viewJob",id:job.id}),keepalive:true
  }).then(response=>{
   if(response.status===401){location.assign("/login");return;}
   if(!response.ok)throw Error("Не удалось сохранить просмотр вакансии.");
   setViewed(current=>new Set([...current,job.id]));
  }).catch(()=>setError("Не удалось сохранить просмотр вакансии. Открой карточку ещё раз."))
    .finally(()=>pendingViews.current.delete(job.id));
 }
 const feedRequest=useRef(0);
 async function refreshFeed(){
  const requestId=++feedRequest.current;
  const response=await fetch("/api/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"visitFeed"})});
  if(response.status===401){location.assign("/login");return;}
  if(!response.ok)throw Error("Не удалось обновить список новых вакансий.");
  const result=await response.json();
  if(requestId!==feedRequest.current)return;
  setData((current:any)=>({...current,jobs:result.jobs}));
  setViewed(current=>new Set([...current,...result.viewedIds]));
  setFeed({freshIds:result.freshIds,firstVisit:result.firstVisit,scores:result.scores,matchState:result.matchState});
 }
 useEffect(()=>{
  if(!loaded||tab!=="jobs")return;
  const refresh=()=>{if(document.visibilityState==="visible")refreshFeed().catch(e=>setError(e.message));};
  refresh();
  document.addEventListener("visibilitychange",refresh);
  return ()=>{++feedRequest.current;document.removeEventListener("visibilitychange",refresh);};
 },[loaded,tab]);
 const fileInput=useRef<HTMLInputElement>(null);
 async function load(){const r=await fetch("/api/workspace",{cache:"no-store"});if(r.status===401){location.assign("/login");throw Error("Войдите в аккаунт");}const d:any=await r.json();if(!r.ok)throw Error(d.error||"Не удалось загрузить данные");setData(d);setProfile({...defaults,...d.profile});setLoaded(true);}
 useEffect(()=>{load().catch(e=>{setError(e.message);setLoaded(true);});},[]);
 useEffect(()=>{const on=(e:KeyboardEvent)=>{if(e.key==="Escape"){setModal("");setSelected(null);}};window.addEventListener("keydown",on);return()=>window.removeEventListener("keydown",on);},[]);
 async function action(payload:any,label="Сохраняю",body?:FormData){setBusy(label);setError("");setNotice("");try{const r=await fetch("/api/workspace",{method:"POST",headers:body?{}:{"Content-Type":"application/json"},body:body||JSON.stringify(payload)}),d:any=await r.json();if(!r.ok)throw Error(d.error||"Не удалось выполнить действие");await load();if(tab==="jobs")await refreshFeed();setNotice(d.message||"Сохранено");return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy("");}}
 const applications:ApplicationEntry[]=data.manualApplications||[];
 const savingApplication=useRef(false);
 async function changeApplication(id:string,stage:Stage|null,move=false){
  if(savingApplication.current||busy)return;
  savingApplication.current=true;
  setBusy("Сохраняю статус отклика");setError("");setNotice("");
  try{
   const r=await fetch("/api/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"manualApplication",id,stage,move})});
   if(r.status===401){location.assign("/login");return;}
   const d=await r.json();
   if(!r.ok)throw Error(d.error||"Не удалось сохранить статус отклика.");
   setData((current:any)=>({...current,manualApplications:d.entries}));
   setNotice(stage===null?"Отклик убран с доски.":stage==="applied"?"Отклик отмечен.":"Статус отклика сохранён.");
  }catch(e){setError((e as Error).message);}finally{savingApplication.current=false;setBusy("");}
 }
 function applicationMark(job:Job,small=false){
  const entry=findApplication(applications,job);
  return entry
   ? <button type="button" className="secondary small application-status" onClick={()=>setTab("tracker")} title="Открыть доску откликов"><Bookmark size={15}/>{entry.stage==="applied"?"На доске":applicationStages[entry.stage as Stage]}</button>
   : <button type="button" className={small?"secondary small":"secondary"} disabled={!loaded||Boolean(busy)}
       onClick={()=>void changeApplication(job.id,"applied")}><Bookmark size={15}/>Отметить отклик</button>;
 }
 const jobs:Job[]=data.jobs;
 const keywordPlan=searchPlan(data.searchKeywords);
 const activeJobs=jobs.filter(j=>j.availability!=="closed");
 const archives=jobs.filter(j=>j.availability==="closed"&&j.status!=="hidden");
 const activeJob=selected&&(jobs.find(j=>j.id===selected.id||j.memberIds?.includes(selected.id))??selected);
 const scores=new Map(feed?.scores);
 const selectedMatch=activeJob?scores.get(activeJob.id):undefined;
 const freshIds=new Set(feed?.freshIds||[]);
 const fresh=activeJobs.filter(j=>freshIds.has(j.id)&&j.status!=="hidden");
 const direct=(j:Job)=>!isBoardJob(j);
 // Keep the open vacancy on its current page until its details are closed.
 const viewedForSorting=new Set(viewed);
 if(selected&&newlyOpened.current===selected.id)viewedForSorting.delete(selected.id);
 const shown=(filter==="archive"?archives:activeJobs).filter(j=>j.status!=="hidden").filter(j=>(j.title+" "+j.company+" "+j.location+" "+j.tags.join(" ")).toLowerCase().includes(query.toLowerCase())).filter(j=>!remote||j.remote).filter(j=>filter==="all"||filter==="archive"||filter==="direct"&&direct(j)||filter==="fresh"&&freshIds.has(j.id)).filter(j=>viewFilter==="all"||viewed.has(j.id)===(viewFilter==="viewed"))
  .sort((a,b)=>filter==="archive"?(b.checkedAt??"").localeCompare(a.checkedAt??""):compareJobs(a,b,scores,viewedForSorting));
 const pageCount=Math.max(1,Math.ceil(shown.length/vacanciesPerPage));
 const page=Math.min(vacancyPage,pageCount);
 const pageStart=(page-1)*vacanciesPerPage;
 const cardsOnPage=shown.slice(pageStart,pageStart+vacanciesPerPage);
 useEffect(()=>setVacancyPage(previous=>Math.min(previous,pageCount)),[pageCount]);
 function goToVacancyPage(nextPage:number){
  if(nextPage===page)return;
  setVacancyPage(nextPage);
  setSelected(null);
  resultsTop.current?.focus({preventScroll:true});
  resultsTop.current?.scrollIntoView({block:"start"});
 }
 function openModal(id:string){setUrl("");setCompany("");setModal(id);}
 async function download(){
  try{
   const response=await fetch("/api/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"exportJobs"})});
   if(!response.ok)throw Error("Не удалось выгрузить данные.");
   const blob=new Blob([JSON.stringify(await response.json(),null,2)],{type:"application/json"});
   const link=document.createElement("a");
   link.href=URL.createObjectURL(blob);
   link.download="my-otklik-export.json";
   link.click();
   setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }catch(e){setError((e as Error).message);}
 }
 const disabled=Boolean(busy);
 const jobDetails=activeJob && <>
   <span className="eyebrow">{activeJob.company}</span>
   <h2>{activeJob.title}</h2><p className="muted">{activeJob.location} · {activeJob.salary}</p>
   {activeJob.availability==="closed"
     ? <a className="source-link" href={activeJob.url} target="_blank" rel="noopener noreferrer">Исходная публикация <ExternalLink size={15}/></a>
     : <ApplicationLink job={activeJob} onOpen={recordView}/>}

   <div className="application-mark">{applicationMark(activeJob)}</div>
   {!!activeJob.alternateLinks?.length&&<details className="vacancy-links"><summary>Другие публикации ({activeJob.alternateLinks.length})</summary>
     <ul>{activeJob.alternateLinks.map(link=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.source} <ExternalLink size={13}/></a></li>)}</ul>
   </details>}
   <div className="vacancy-check">
     <VacancyStatus job={activeJob}/>
     {activeJob.pageKind!=="listing"&&postingUrl(activeJob.url)&&<button type="button" className="secondary small" disabled={disabled}
       onClick={()=>action({action:"checkVacancy",id:activeJob.verificationId??activeJob.id},"Проверяю статус вакансии")}>Проверить статус</button>}
   </div>
   {selectedMatch?.percent!=null&&<section className="match-detail"><strong>{selectedMatch.percent}% совпадение с резюме</strong>
     <p>{selectedMatch.aligned.length?"Совпадение по основному стеку — "+selectedMatch.aligned.join(", ")+".":"Совпадение по основному стеку не подтверждено."} У технологий в названии вакансии самый большой вес.</p>
     {selectedMatch.preferred.length>0&&<p>Дополнительные слова поиска: {selectedMatch.preferred.join(", ")}</p>}
     {selectedMatch.matched.length>0&&<p>Есть в резюме: {selectedMatch.matched.join(", ")}</p>}
     {selectedMatch.missing.length>0&&<p>Не найдено в резюме: {selectedMatch.missing.join(", ")}</p>}
   </section>}
   <p className="job-description">{activeJob.description.slice(0,5000)}</p>
 </>;
 return <div className="app-shell" data-section={tab}>
  <aside className="sidebar"><a href="/" className="brand" aria-label="Мой отклик — главная"><span className="brand-mark"><Layers size={23}/></span><span>мой отклик<span className="brand-dot">.</span></span></a><div className="workspace-label">ЛИЧНОЕ ПРОСТРАНСТВО</div><nav>{nav.map(n=><button key={n.id} aria-label={n.name} title={n.name} className={tab===n.id?"nav-item active":"nav-item"} onClick={()=>{setTab(n.id);setQuery("");setFilter("all");}}><n.icon size={20}/><span>{n.name}</span></button>)}</nav><div className="sidebar-bottom"><div className="user"><span className="avatar" aria-hidden="true">{profile.name?.trim().charAt(0).toUpperCase()||"Я"}</span><div className="user-name"><strong>{profile.name?.trim()||"Мой профиль"}</strong><small>C# / .NET разработчик</small></div><button type="button" aria-label="Открыть настройки" onClick={()=>setTab("settings")}><Settings2 size={18}/></button></div></div></aside>
   <div className="workspace"><header className="topbar"><div className="breadcrumb">Моё пространство <ChevronRight size={14}/><strong>{nav.find(n=>n.id===tab)?.name}</strong></div><div className="account-links"><a href="/account">Мой аккаунт</a><form method="post" action="/logout"><button type="submit" className="secondary">Выйти</button></form></div></header>
   <main><div className="page-heading">{tab!=="settings"&&tab!=="stats"&&<div className="eyebrow">РАБОТА, КОТОРАЯ ПОДХОДИТ ТЕБЕ</div>}<h1>{tab==="jobs"?"Вакансии":titles[tab]}</h1>{tab!=="settings"&&<p>{tab==="jobs"?"Россия":tab==="schedule"?"Настрой время поиска. Новые вакансии сохранятся, даже если ты не открываешь сайт.":tab==="companies"?"Работодатели из найденных объявлений по России.":tab==="sources"?"Карьерные страницы компаний и общие ленты вакансий — в одном списке.":tab==="tracker"?"Отмечай отклики на сайтах работодателей и обновляй их статус вручную.":tab==="stats"?"Сводка по найденным вакансиям в твоём кабинете.":"PDF-резюме для подбора вакансий."}</p>}</div>
   {error&&<div role="alert" className="notice error"><CircleHelp size={19}/><span>{error}</span><button aria-label="Закрыть сообщение" onClick={()=>setError("")}><X size={17}/></button></div>}{notice&&<div role="status" className="notice success"><Check size={19}/><span>{notice}</span><button aria-label="Закрыть сообщение" onClick={()=>setNotice("")}><X size={17}/></button></div>}
   {busy&&<div className="working" role="status"><LoaderCircle size={16} className="spin"/>{busy}…</div>}
   {tab==="jobs"&&<>
    {!profile.resumeName&&<section className="onboarding">
     <div className="onboarding-icon"><FileText size={25}/></div>
     <div><h2>Подбор по резюме</h2><p>Загрузи PDF, чтобы подобрать ключевые слова и увидеть совпадение с вакансией.</p></div>
     <div className="onboarding-end"><button className="primary" onClick={()=>setTab("resume")}>Загрузить резюме</button></div>
    </section>}
    {tab==="jobs"&&feed&&<section className="visit-summary" aria-label="Новое с прошлого визита"><div><h2>Новое с прошлого визита <span>{fresh.length}</span></h2><p>{fresh.length ? "С сайтов компаний: "+fresh.filter(direct).length+" · Удалённо: "+fresh.filter(j=>j.remote).length : feed.firstVisit?"Отсчёт начался. Здесь появятся вакансии, найденные после этого визита.":"Новых вакансий пока нет."}</p></div>{(fresh.length>0||filter==="fresh")&&<button className="secondary" aria-pressed={filter==="fresh"} onClick={()=>{setFilter(filter==="fresh"?"all":"fresh");setQuery("");setRemote(false);setViewFilter("all");}}>{filter==="fresh"?"Все вакансии":"Показать новые"}</button>}</section>}
    <section className="results vacancy-content"><div className="section-title"><h2 ref={resultsTop} tabIndex={-1} className="vacancy-list-heading">{filter==="archive"?"Архив вакансий":"Все вакансии"}<span>{filter==="archive"?archives.length:activeJobs.filter(j=>j.status!=="hidden").length}</span></h2><button className="text-button" disabled={disabled} onClick={()=>openModal("import")}><Plus size={17}/>Добавить ссылку</button>{tab==="jobs"&&<button type="button" className="schedule-shortcut" onClick={()=>setTab("schedule")}><RefreshCw size={15}/>{data.schedule?.enabled!==false?"Автопоиск":"Автопоиск выключен"}</button>}</div>
     <div className="discovery-row"><button className="primary" disabled={disabled} onClick={()=>action({action:"searchCompanies"},"Проверяю сайты компаний")}><Search size={16}/>Найти на сайтах компаний</button><button className="secondary" disabled={disabled} onClick={()=>action({action:"searchBoards"},"Проверяю агрегаторы")}>Искать у агрегаторов</button></div>
     <div className="vacancy-tools" role="group" aria-label="Поиск и фильтры вакансий">
      <div className="search-row">
       <div className="search-input"><Search size={19}/><input aria-label="Поиск по сохранённым вакансиям" placeholder="Должность, компания или технология" value={query} onChange={e=>setQuery(e.target.value)}/></div>
       <button className="icon-button" aria-label="Параметры поиска" onClick={()=>setModal("filters")}><SlidersHorizontal size={19}/></button>
      </div>
      <div className="vacancy-filters">
       <div className="pills" role="group" aria-label="Раздел вакансий">
        {[["all","Все"],["direct","С сайтов компаний"],["archive","Архив"]].map(([id,name])=><button type="button" className={filter===id?"pill selected":"pill"} aria-pressed={filter===id} key={id} onClick={()=>setFilter(id)}>{name}</button>)}
       </div>
       <div className="vacancy-filter-options">
        <label className="vacancy-view-filter">Просмотр
         <select value={viewFilter} onChange={event=>setViewFilter(event.target.value)}>
          <option value="all">Все</option>
          <option value="unread">Непросмотренные</option>
          <option value="viewed">Просмотренные</option>
         </select>
        </label>
        <label className="check-label"><input type="checkbox" checked={remote} onChange={e=>setRemote(e.target.checked)}/> Удалённо</label>
       </div>
       {feed&&<span className="vacancy-sort-note">{feed.matchState==="ready"?"По совпадению с резюме":feed.matchState==="missing"?"Для оценки загрузи PDF в разделе «Моё резюме».":feed.matchState==="no-skills"?"В резюме не распознаны технологии.":"Нужен PDF с выделяемым текстом."}</span>}
      </div>
     </div>
     <div className="vacancy-results"><div className="vacancy-list-column">
     {!loaded?<div className="empty"><LoaderCircle size={30} className="spin"/><h3>Загружаем твой кабинет</h3></div>:shown.length===0?<div className="empty"><div className="empty-art"><div className="art-paper"><span/><span/><span/><span/></div><span className="art-search"><Search size={32}/></span><span className="art-chip">C#</span></div><h3>{filter==="archive"&&!query&&!remote&&viewFilter==="all"?"Архив пока пуст":query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all")?"Под этот фильтр ничего не найдено":"Твоя следующая команда — где-то рядом"}</h3><p>{filter==="archive"&&!query&&!remote&&viewFilter==="all"?"Здесь появятся вакансии с закрытым набором.":query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all")?"Измени условия или сбрось фильтры.":"Выбери, где искать вакансии: на сайтах работодателей или у агрегаторов."}</p>{tab==="jobs"&&filter!=="archive"&&<button className="primary" disabled={disabled} onClick={()=>action({action:"searchCompanies"},"Проверяю сайты компаний")}><Search size={17}/>Найти вакансии</button>}{(query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all"))&&<button className="text-button" onClick={()=>{setQuery("");setFilter("all");setRemote(false);setViewFilter("all");}}>Сбросить фильтры</button>}</div>:<div className={tab==="jobs"?"job-list vacancy-list":"job-list"}>{cardsOnPage.map(j=><article className={tab==="jobs"&&viewed.has(j.id)?"job-card job-card-viewed":"job-card"} data-applied={Boolean(findApplication(applications,j))||undefined} data-selected={inlineJob&&selected?.id===j.id ? true : undefined} key={j.id}><div className="job-top"><span className="company-logo">{j.company.slice(0,2).toUpperCase()}</span><div className="job-title"><span>{j.company}{Boolean(findApplication(applications,j))&&<b className="application-confirmation" title="Отклик отмечен вручную"><Check size={13} aria-hidden="true"/>Уже откликнулся</b>}{tab==="jobs"&&freshIds.has(j.id)&&<b className="fresh-label">Новая</b>}{tab==="jobs"&&viewed.has(j.id)&&<b className="viewed-label">Просмотрена</b>}</span><button aria-pressed={inlineJob?selected?.id===j.id:undefined} onClick={()=>openJob(j)}>{j.title}</button></div><div className="job-indicators">{j.availability==="closed"&&<span className="badge">Набор закрыт</span>}{tab==="jobs"&&j.availability!=="closed"&&scores.get(j.id)?.percent!=null&&<span className="badge match-score">{scores.get(j.id)?.percent}% совпадение</span>}</div></div><div className="job-meta"><span><MapPin size={14}/>{j.location}</span>{j.remote&&<span>Удалённо</span>}<strong>{j.salary}</strong></div><div className="tags">{j.tags.slice(0,5).map(t=><span key={t}>{t}</span>)}</div><div className="job-bottom"><span>{j.source} · {new Date(j.foundAt).toLocaleDateString("ru-RU")}{j.availability==="unverified"&&<VacancyStatus job={j}/>}</span><div className="application-mark"><ApplicationLink job={j} onOpen={recordView} small/>{applicationMark(j,true)}</div></div></article>)}</div>}
     {tab==="jobs"&&loaded&&pageCount>1&&<VacancyPagination page={page} pageCount={pageCount} first={pageStart+1} last={pageStart+cardsOnPage.length} total={shown.length} onChange={goToVacancyPage}/>}
     </div>
     </div>
    </section>
   </>}
   {tab==="resume"&&<div className="form-grid"><section className="panel"><h2>Резюме</h2><p className="muted">Резюме помогает подобрать основные слова для поиска и рассчитать совпадение с вакансиями.</p>{profile.resumeName&&<button type="button" className="secondary small" onClick={()=>setTab("settings")}>Настроить ключевые слова</button>}<button className="upload-zone" disabled={disabled} onClick={()=>fileInput.current?.click()}><Upload size={30}/><strong>{profile.resumeName||"Загрузить своё резюме"}</strong><span>PDF до 5 МБ · нажми, чтобы выбрать файл</span></button><input ref={fileInput} hidden type="file" accept="application/pdf,.pdf" onChange={async e=>{const f=e.target.files?.[0];if(f){const body=new FormData();body.set("file",f);await action({},"Загружаю резюме",body);}e.target.value="";}}/><form onSubmit={e=>{e.preventDefault();action({action:"profile",...profile});}}><label>Имя и фамилия<input required value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})} placeholder="Как представить тебя работодателю"/></label><label>Контактный email<input type="email" value={profile.email} onChange={e=>setProfile({...profile,email:e.target.value})} placeholder="name@example.com"/></label><button className="primary" disabled={disabled}>Сохранить профиль</button></form></section></div>}
   {tab==="sources"&&<section className="panel"><div className="section-title sources-heading"><div><h2>Источники поиска <span>{data.sources.length}</span></h2><p className="muted">По расписанию проверяются все включённые источники. В ленте можно запустить поиск отдельно по работодателям или агрегаторам.</p></div><div className="source-actions"><button type="button" className="primary" aria-expanded={findingSources} onClick={()=>setFindingSources(current=>!current)}><Search size={17}/>Найти карьерные сайты</button><button className="secondary" disabled={disabled} onClick={()=>openModal("source")}><Plus size={17}/>Добавить вручную</button></div></div>{findingSources&&<CareerSourceSearch onAdded={load}/>}{data.sources.length===0?<div className="empty compact"><Building2 size={42}/><h3>Собери свой список компаний</h3><p>Вставь ссылку на раздел вакансий. Страницы, которые требуют вход или загружаются скриптами, можно разбирать по прямым ссылкам.</p><button className="primary" onClick={()=>openModal("source")}><Plus size={16}/>Добавить первый источник</button></div>:data.sources.map((s:any)=><div className="source-row" key={s.id}><span className="company-logo"><Building2 size={23}/></span><div><strong>{s.name}</strong><a href={s.url} target="_blank" rel="noreferrer">{s.url}</a><small>{s.lastScan?"Проверено "+new Date(s.lastScan).toLocaleString("ru-RU"):"Ещё не проверяли"} · {isBoard(s)?"Лента разных компаний":"Сайт работодателя"}</small>{s.status&&<small className={s.status==="error"?"source-error":""}>{({ok:"Проверен",empty:"Нет подходящих вакансий",partial:"Проверен частично",error:"Недоступен"} as any)[s.status]}{s.status!=="error"&&" · найдено "+(s.lastCount??0)}{s.error?" · "+s.error:""}</small>}</div><label className="source-toggle"><input type="checkbox" checked={s.enabled!==false} disabled={disabled} onChange={e=>action({action:"toggleSource",id:s.id,enabled:e.target.checked})}/>В поиске</label><button className="secondary" disabled={disabled} onClick={()=>action({action:"scan",id:s.id},"Проверяю сайт компании")}><RefreshCw size={16}/>Проверить</button><button className="icon-button" disabled={disabled} aria-label={"Удалить источник "+s.name} onClick={()=>action({action:"deleteSource",id:s.id})}><X size={17}/></button></div>)}</section>}
   {tab==="companies"&&<Companies jobs={activeJobs} onOpen={openJob}/>}
   {tab==="stats"&&(loaded?<VacancyStats jobs={jobs} timeZone={data.schedule?.timezone}/>:<p className="muted" role="status">Загружаем статистику…</p>)}
   {tab==="schedule"&&<SearchSchedule config={data.schedule} scheduler={data.scheduler} run={data.searchRun} busy={disabled} onSave={action} onSearch={()=>action({action:"searchAll"},"Проверяю все источники")}/>}
   {tab==="tracker"&&<ApplicationBoard entries={applications} loaded={loaded} disabled={disabled}
     onMove={(id,stage)=>void changeApplication(id,stage,true)} onJobs={()=>setTab("jobs")} onExport={download}/>}
   {tab==="settings"&&<div className="form-grid settings-grid">
    <SearchKeywordSettings hasSaved={data.hasSavedKeywords} settings={data.searchKeywords} sources={data.sources} jobs={jobs} hasResume={Boolean(profile.resumeName)} lastRun={data.searchRun} autoSearch={data.schedule?.enabled!==false} disabled={disabled||!loaded}
     onSave={items=>action({action:"searchKeywords",items})} onSources={()=>setTab("sources")} onSchedule={()=>setTab("schedule")}/>
    <AppearanceControls layout={appearance.layout} palette={appearance.palette} theme={appearance.theme} changeLayout={changeLayout} changePalette={changePalette} changeTheme={changeTheme}/>
    <section className="panel"><h2>Мой аккаунт</h2><a className="secondary" href="/account">Управление аккаунтом</a></section>
    <section className="panel"><h2>Сохранённые данные</h2><button className="secondary" onClick={download}><Download size={16}/>Выгрузить мои данные</button></section>
   </div>}

  </main></div>
  {(modal||selected)&&<div className={selected&&inlineJob?"modal-backdrop vacancy-drawer-backdrop":"modal-backdrop"} onClick={()=>{if(!busy){setModal("");setSelected(null);}}}><section role="dialog" aria-modal="true" aria-label={selected?selected.title:modal==="filters"?"Параметры поиска":"Добавить ссылку"} className={selected&&inlineJob?"modal vacancy-drawer":"modal"} onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Закрыть" onClick={()=>{setModal("");setSelected(null);}}><X size={21}/></button>
   {selected?jobDetails:modal==="filters"?<><h2>Параметры поиска</h2><p className="muted">Страна поиска — Россия.</p><p>{keywordPlan.required.length?"Основной стек — "+keywordPlan.required.join(" · "):"Поиск на паузе. Включи слово в основном стеке."}</p>{keywordPlan.optional.length>0&&<p>Дополнительные навыки — {keywordPlan.optional.join(" · ")}</p>}<button type="button" className="secondary small" onClick={()=>{setModal("");setTab("settings");}}>Настроить ключевые слова</button><label className="check-label"><input type="checkbox" checked={remote} onChange={e=>setRemote(e.target.checked)}/> Только удалённая работа</label><button className="primary" onClick={()=>setModal("")}>Применить</button></>:<><h2>{modal==="source"?"Добавить сайт компании":"Добавить вакансию"}</h2><p className="muted">{modal==="source"?"Укажи адрес карьерного раздела компании.":"Укажи прямую ссылку на вакансию. Сайт загрузит её описание."}</p><form onSubmit={async e=>{e.preventDefault();if(await action({action:modal==="source"?"source":"import",url,name:company,company},"Проверяю ссылку"))setModal("");}}><label>Название компании<input value={company} onChange={e=>setCompany(e.target.value)} placeholder="Например, название работодателя"/></label><label>Ссылка на страницу<input autoFocus type="url" required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://company.ru/career"/></label><button className="primary" disabled={disabled}><Plus size={17}/>Добавить</button></form></>}
  </section></div>}
 </div>;
}

function VacancyStatus({job}:{job:Job}){
 const seen=job.lastSeenAt??job.foundAt;
 const date=seen?new Date(seen).toLocaleDateString("ru-RU"):"";
 if(job.availability==="closed")return <span className="vacancy-status">Набор закрыт</span>;
 if(job.availability==="unverified")return <span className="vacancy-status">Статус не подтверждён{date&&` · ${job.lastSeenAt?"Последняя успешная проверка":"Найдена"} ${date}`}</span>;
 if(job.availability==="open"&&date)return <span className="vacancy-status">Последняя успешная проверка {date}</span>;
 return null;
}

function ApplicationLink({job,onOpen,small=false}:{job:Job;onOpen:(job:Job)=>void;small?:boolean}){
 const destination=getApplicationLink(job);
 if(!destination)return null;
 return <a className={(small?"secondary small":"primary")+" application-link"} href={destination.url} target="_blank" rel="noopener noreferrer" onClick={()=>onOpen(job)}>
  {destination.label}<ExternalLink size={small?14:16} aria-hidden="true"/>
 </a>;
}
