"use client";
import { compareJobs } from "../lib/job-match.mjs";
import { isBoard } from "../lib/source-selection.mjs";
import {isBoardJob,postingUrl} from "../lib/vacancy-records.mjs";
import { useEffect, useRef, useState } from "react";
import { Search, BriefcaseBusiness, Send, FileText, Settings2, Building2, Plus, SlidersHorizontal, Globe2, ShieldCheck, Mail, Check, X, ExternalLink, RefreshCw, MapPin, Layers, CircleHelp, Download, Pause, Bookmark, ChevronRight, Upload, LoaderCircle } from "lucide-react";
import Companies from "./companies";
import SearchSchedule from "./search-schedule";
import VacancyPagination from "./vacancy-pagination";
import AppearanceControls, {readAppearance,setAppearance} from "./appearance";
import type {Layout,Palette,Theme} from "./appearance";
import type { Job } from "../lib/jobs";
const defaults={name:"",email:"",city:"",level:"any",dailyLimit:10,subject:"Отклик на вакансию {vacancy} — {name}",letter:"Здравствуйте!\n\nМеня зовут {name}. Хочу откликнуться на вакансию «{vacancy}» в компании {company}. Моё резюме приложено к письму.\n\nБуду рад(а) обсудить задачи и рассказать о своём опыте.\n\nС уважением,\n{name}"};
const nav=[{id:"jobs",name:"Вакансии",icon:BriefcaseBusiness},{id:"queue",name:"Очередь откликов",icon:Send},{id:"tracker",name:"История откликов",icon:Bookmark},{id:"resume",name:"Моё резюме",icon:FileText},{id:"companies",name:"Компании",icon:Building2},{id:"sources",name:"Источники поиска",icon:Globe2},{id:"schedule",name:"Автопоиск",icon:RefreshCw},{id:"settings",name:"Настройки",icon:Settings2}];
const titles:Record<string,string>={jobs:"Найдём твою следующую работу",companies:"Компании, которым нужен .NET",schedule:"Новые вакансии — по расписанию",queue:"Всё готово к знакомству",tracker:"Каждый отклик под контролем",resume:"Твой опыт — в одном файле",sources:"Ближе к работодателю",settings:"Подстроим под тебя"};
const vacanciesPerPage=20;
const wideVacancyView="(min-width: 1080px)";

type MatchScore={percent:number|null;matched:string[];missing:string[]};
type FeedRanking={freshIds:string[];firstVisit:boolean;scores:[string,MatchScore][];matchState:string};

export default function Dashboard(){
 const [tab,setTab]=useState("jobs"),[data,setData]=useState<any>({jobs:[],sources:[],applications:[],profile:{},gmailReady:false}),[profile,setProfile]=useState<any>(defaults),[busy,setBusy]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loaded,setLoaded]=useState(false),[query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[remote,setRemote]=useState(false),[experience,setExperience]=useState("any"),[modal,setModal]=useState(""),[url,setUrl]=useState(""),[company,setCompany]=useState(""),[selected,setSelected]=useState<Job|null>(null),[email,setEmail]=useState(""),[running,setRunning]=useState(false);
 const [appearance,setCurrentAppearance]=useState(readAppearance);
 const [wideView,setWideView]=useState(()=>matchMedia(wideVacancyView).matches);
 const inlineJob=tab==="jobs"&&appearance.layout==="list"&&wideView;
 useEffect(()=>{
  const media=matchMedia(wideVacancyView);
  const update=()=>setWideView(media.matches);
  media.addEventListener("change",update);
  return ()=>media.removeEventListener("change",update);
 },[]);
 useEffect(()=>setSelected(null),[tab]);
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
  setEmail(job.email);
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
 const stop=useRef(false),fileInput=useRef<HTMLInputElement>(null);
 async function load(){const r=await fetch("/api/workspace",{cache:"no-store"});if(r.status===401){location.assign("/login");throw Error("Войдите в аккаунт");}const d:any=await r.json();if(!r.ok)throw Error(d.error||"Не удалось загрузить данные");setData(d);setProfile({...defaults,...d.profile});setLoaded(true);}
 useEffect(()=>{load().catch(e=>{setError(e.message);setLoaded(true);});},[]);
 useEffect(()=>{const on=(e:KeyboardEvent)=>{if(e.key==="Escape"){setModal("");setSelected(null);}};window.addEventListener("keydown",on);return()=>window.removeEventListener("keydown",on);},[]);
 async function action(payload:any,label="Сохраняю",body?:FormData){setBusy(label);setError("");setNotice("");try{const r=await fetch("/api/workspace",{method:"POST",headers:body?{}:{"Content-Type":"application/json"},body:body||JSON.stringify(payload)}),d:any=await r.json();if(!r.ok)throw Error(d.error||"Не удалось выполнить действие");await load();if(tab==="jobs")await refreshFeed();setNotice(d.message||"Сохранено");return true;}catch(e){setError((e as Error).message);return false;}finally{setBusy("");}}
 async function batch(){stop.current=false;setRunning(true);for(const j of queued){if(stop.current)break;if(!await action({action:"send",id:j.id},"Отправляю письмо"))break;await new Promise(r=>setTimeout(r,1500));}setRunning(false);}
 const jobs:Job[]=data.jobs;
 const activeJobs=jobs.filter(j=>j.availability!=="closed");
 const archives=jobs.filter(j=>j.availability==="closed"&&j.status!=="hidden");
 const queued=activeJobs.filter(j=>j.status==="queued");
 const sent=data.applications.filter((a:any)=>a.status==="sent").length;
 const activeJob=selected&&(jobs.find(j=>j.id===selected.id||j.memberIds?.includes(selected.id))??selected);
 const ready=Number(Boolean(profile.name))+Number(Boolean(profile.resumeName))+Number(data.gmailReady);
 const scores=new Map(feed?.scores);
 const selectedMatch=activeJob?scores.get(activeJob.id):undefined;
 const freshIds=new Set(feed?.freshIds||[]);
 const fresh=activeJobs.filter(j=>freshIds.has(j.id)&&j.status!=="hidden");
 const direct=(j:Job)=>!isBoardJob(j);
 // Keep the open vacancy on its current page until its details are closed.
 const viewedForSorting=new Set(viewed);
 if(selected&&newlyOpened.current===selected.id)viewedForSorting.delete(selected.id);
 const shown=(tab==="queue"?queued:filter==="archive"?archives:activeJobs).filter(j=>j.status!=="hidden").filter(j=>(j.title+" "+j.company+" "+j.location+" "+j.tags.join(" ")).toLowerCase().includes(query.toLowerCase())).filter(j=>!remote||j.remote).filter(j=>filter==="all"||filter==="archive"||filter==="email"&&j.email||filter==="direct"&&direct(j)||filter==="fresh"&&freshIds.has(j.id)).filter(j=>tab!=="jobs"||viewFilter==="all"||viewed.has(j.id)===(viewFilter==="viewed"))
  .sort((a,b)=>filter==="archive"?(b.checkedAt??"").localeCompare(a.checkedAt??""):tab==="jobs"?compareJobs(a,b,scores,viewedForSorting):b.foundAt.localeCompare(a.foundAt));
 const pageCount=Math.max(1,Math.ceil(shown.length/vacanciesPerPage));
 const page=Math.min(vacancyPage,pageCount);
 const pageStart=(page-1)*vacanciesPerPage;
 const cardsOnPage=tab==="jobs"?shown.slice(pageStart,pageStart+vacanciesPerPage):shown;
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
 const disabled=Boolean(busy)||running;
 const jobDetails=activeJob && <>
   <span className="eyebrow">{activeJob.company}</span>
   <h2>{activeJob.title}</h2><p className="muted">{activeJob.location} · {activeJob.salary}</p>
   <a className="source-link" href={activeJob.url} target="_blank" rel="noreferrer">Открыть исходную вакансию <ExternalLink size={15}/></a>
   {!!activeJob.alternateLinks?.length&&<details className="vacancy-links"><summary>Другие публикации ({activeJob.alternateLinks.length})</summary>
     <ul>{activeJob.alternateLinks.map(link=><li key={link.url}><a href={link.url} target="_blank" rel="noreferrer">{link.source} <ExternalLink size={13}/></a></li>)}</ul>
   </details>}
   <div className="vacancy-check">
     <VacancyStatus job={activeJob}/>
     {activeJob.pageKind!=="listing"&&postingUrl(activeJob.url)&&<button type="button" className="secondary small" disabled={disabled}
       onClick={()=>action({action:"checkVacancy",id:activeJob.verificationId??activeJob.id},"Проверяю статус вакансии")}>Проверить статус</button>}
   </div>
   {selectedMatch?.percent!=null&&<section className="match-detail"><strong>{selectedMatch.percent}% совпадение с резюме</strong>
     {selectedMatch.matched.length>0&&<p>Есть в резюме: {selectedMatch.matched.join(", ")}</p>}
     {selectedMatch.missing.length>0&&<p>Не найдено в резюме: {selectedMatch.missing.join(", ")}</p>}
   </section>}
   <p className="job-description">{activeJob.description.slice(0,5000)}</p>
   {activeJob.availability!=="closed"&&<form onSubmit={async e=>{
     e.preventDefault();
     if(await action({action:"job",id:activeJob.id,email,status:"queued"}))setSelected(null);
   }}>
     <label>Почта работодателя из вакансии<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="hr@company.ru"/></label>
     {!!activeJob.emailCandidates?.length&&<div className="email-candidates"><span>Адреса, найденные на странице:</span>
       {activeJob.emailCandidates.map(x=><button type="button" className="secondary small" key={x} onClick={()=>setEmail(x)}>{x}</button>)}
     </div>}
     <p className="muted">Проверь, что адрес предназначен для резюме на эту вакансию. Текст письма и PDF берутся из раздела «Моё резюме».</p>
     <div className="modal-actions"><button className="primary" disabled={disabled||activeJob.status==="sent"}><Send size={16}/>Добавить в очередь</button>
       <button type="button" className="secondary" disabled={disabled} onClick={async()=>{if(await action({action:"job",id:activeJob.id,status:"hidden"}))setSelected(null);}}>Скрыть вакансию</button>
     </div>
   </form>}
 </>;
 return <div className="app-shell" data-section={tab}>
  <aside className="sidebar"><a href="/" className="brand" aria-label="Мой отклик — главная"><span className="brand-mark"><Layers size={23}/></span><span>мой отклик<span className="brand-dot">.</span></span></a><div className="workspace-label">ЛИЧНОЕ ПРОСТРАНСТВО</div><nav>{nav.map(n=><button key={n.id} aria-label={n.name} title={n.name} className={tab===n.id?"nav-item active":"nav-item"} onClick={()=>{setTab(n.id);setQuery("");setFilter("all");}}><n.icon size={20}/><span>{n.name}</span>{n.id==="queue"&&queued.length>0&&<b className="nav-count">{queued.length}</b>}</button>)}</nav><div className="sidebar-bottom"><div className="user"><span className="avatar" aria-hidden="true">{profile.name?.trim().charAt(0).toUpperCase()||"Я"}</span><div className="user-name"><strong>{profile.name?.trim()||"Мой профиль"}</strong><small>C# / .NET разработчик</small></div><button type="button" aria-label="Открыть настройки" onClick={()=>setTab("settings")}><Settings2 size={18}/></button></div></div></aside>
  <div className="workspace"><header className="topbar"><div className="breadcrumb">Моё пространство <ChevronRight size={14}/><strong>{nav.find(n=>n.id===tab)?.name}</strong></div><AppearanceControls layout={appearance.layout} palette={appearance.palette} theme={appearance.theme} changeLayout={changeLayout} changePalette={changePalette} changeTheme={changeTheme}/><div className="account-links"><a href="/account">Мой аккаунт</a><form method="post" action="/logout"><button type="submit">Выйти</button></form></div></header>
  <main><div className="page-heading"><div className="eyebrow">РАБОТА, КОТОРАЯ ПОДХОДИТ ТЕБЕ</div><h1>{tab==="jobs"?"Вакансии":titles[tab]}</h1><p>{tab==="jobs"?"C# / .NET · Россия":tab==="queue"?"Проверь получателей и письма, затем запусти отправку всей очереди.":tab==="schedule"?"Настрой время поиска. Новые вакансии сохранятся, даже если ты не открываешь сайт.":tab==="companies"?"Работодатели из реальных объявлений C# и .NET по России.":tab==="sources"?"Карьерные страницы компаний и общие ленты вакансий — в одном списке.":tab==="tracker"?"Здесь сохраняются реальные попытки отправки и их результат.":tab==="resume"?"Резюме и сопроводительное письмо для твоих будущих откликов.":"Параметры поиска, дневной лимит и подключение почты."}</p></div>
   {error&&<div role="alert" className="notice error"><CircleHelp size={19}/><span>{error}</span><button aria-label="Закрыть сообщение" onClick={()=>setError("")}><X size={17}/></button></div>}{notice&&<div role="status" className="notice success"><Check size={19}/><span>{notice}</span><button aria-label="Закрыть сообщение" onClick={()=>setNotice("")}><X size={17}/></button></div>}
   {busy&&<div className="working" role="status"><LoaderCircle size={16} className="spin"/>{busy}…</div>}
   {(tab==="jobs"||tab==="queue")&&<>
    {ready<3&&<section className="onboarding"><div className="onboarding-icon"><FileText size={25}/></div><div><h2>Первый отклик начинается с тебя</h2><p>Добавь резюме и подключи Gmail, чтобы отправлять письма из кабинета.</p><div className="setup-steps"><span className={profile.name?"complete":""}><Check size={13}/> Профиль</span><span className={profile.resumeName?"complete":""}><Check size={13}/> PDF-резюме</span><span className={data.gmailReady?"complete":""}><Check size={13}/> Gmail</span></div></div><div className="onboarding-end"><span>{ready} из 3 шагов</span><button className="primary" onClick={()=>setTab(profile.resumeName?"settings":"resume")}>Настроить профиль</button></div></section>}
    {tab==="jobs"&&feed&&<section className="visit-summary" aria-label="Новое с прошлого визита"><div><h2>Новое с прошлого визита <span>{fresh.length}</span></h2><p>{fresh.length ? "С сайтов компаний: "+fresh.filter(direct).length+" · Удалённо: "+fresh.filter(j=>j.remote).length : feed.firstVisit?"Отсчёт начался. Здесь появятся вакансии, найденные после этого визита.":"Новых вакансий пока нет."}</p></div>{(fresh.length>0||filter==="fresh")&&<button className="secondary" aria-pressed={filter==="fresh"} onClick={()=>{setFilter(filter==="fresh"?"all":"fresh");setQuery("");setRemote(false);setViewFilter("all");}}>{filter==="fresh"?"Все вакансии":"Показать новые"}</button>}</section>}
    {tab==="queue"&&<div className="stats"><Stat name="Сохранено вакансий" value={jobs.filter(j=>j.status!=="hidden").length} icon={BriefcaseBusiness}/><Stat name="Есть почта для отклика" value={jobs.filter(j=>j.email&&j.status!=="hidden").length} icon={Mail}/><Stat name="В очереди" value={queued.length} icon={Send}/><Stat name="Отправлено писем" value={sent} icon={Check}/></div>}
    <div className={tab==="jobs"?"content-grid vacancy-content":"content-grid"}><section className="results"><div className="section-title"><h2 ref={resultsTop} tabIndex={-1} className="vacancy-list-heading">{tab==="jobs"?filter==="archive"?"Архив вакансий":"Все вакансии":"Очередь откликов"}<span>{tab==="jobs"?filter==="archive"?archives.length:activeJobs.filter(j=>j.status!=="hidden").length:queued.length}</span></h2><button className="text-button" disabled={disabled} onClick={()=>openModal("import")}><Plus size={17}/>Добавить ссылку</button>{tab==="jobs"&&<button type="button" className="schedule-shortcut" onClick={()=>setTab("schedule")}><RefreshCw size={15}/>{data.schedule?.enabled!==false?"Автопоиск":"Автопоиск выключен"}</button>}</div>
     <div className="discovery-row"><button className="primary" disabled={disabled} onClick={()=>action({action:"searchCompanies"},"Проверяю сайты компаний")}><Search size={16}/>Найти на сайтах компаний</button><button className="secondary" disabled={disabled} onClick={()=>action({action:"searchBoards"},"Проверяю агрегаторы")}>Искать у агрегаторов</button></div><div className="search-row"><div className="search-input"><Search size={19}/><input aria-label="Поиск по сохранённым вакансиям" placeholder="Должность, компания или технология" value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="icon-button" aria-label="Параметры поиска" onClick={()=>setModal("filters")}><SlidersHorizontal size={19}/></button></div>
     {tab==="jobs"&&<div className="ranking-controls">
      <label>Просмотр <select value={viewFilter} onChange={event=>setViewFilter(event.target.value)}><option value="all">Все карточки</option><option value="unread">Непросмотренные</option><option value="viewed">Просмотренные</option></select></label>
      {feed?.matchState==="ready"?<span>По совпадению с резюме</span>:
        feed&&<span>{feed.matchState==="missing"?"Для оценки загрузи PDF в разделе «Моё резюме».":feed.matchState==="no-skills"?"В резюме не распознаны технологии.":"Нужен PDF с выделяемым текстом."}</span>}
     </div>}
     <div className="filter-row"><div className="pills">{[["all","Все вакансии"],["email","С почтой"],["direct","С сайтов компаний"],...(tab==="jobs"?[["archive","Архив"]]:[])].map(([id,name])=><button className={filter===id?"pill selected":"pill"} key={id} onClick={()=>setFilter(id)}>{name}</button>)}</div><label className="check-label"><input type="checkbox" checked={remote} onChange={e=>setRemote(e.target.checked)}/> Удалённо</label></div>
     {tab==="queue"&&queued.length>0&&<div className="queue-toolbar"><span>PDF-резюме прикрепляется автоматически</span>{running?<button className="secondary" onClick={()=>{stop.current=true;}}><Pause size={16}/>Остановить после текущего</button>:<button className="primary" disabled={disabled||!data.gmailReady||!profile.resumeName} onClick={batch}><Send size={16}/>Отправить очередь</button>}</div>}
     <div className={inlineJob?"vacancy-split":"vacancy-results"}><div className="vacancy-list-column">
     {!loaded?<div className="empty"><LoaderCircle size={30} className="spin"/><h3>Загружаем твой кабинет</h3></div>:shown.length===0?<div className="empty"><div className="empty-art"><div className="art-paper"><span/><span/><span/><span/></div><span className="art-search"><Search size={32}/></span><span className="art-chip">C#</span></div><h3>{filter==="archive"&&!query&&!remote&&viewFilter==="all"?"Архив пока пуст":query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all")?"Под этот фильтр ничего не найдено":tab==="queue"?"Твоя очередь пока пуста":"Твоя следующая команда — где-то рядом"}</h3><p>{filter==="archive"&&!query&&!remote&&viewFilter==="all"?"Здесь появятся вакансии с закрытым набором.":query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all")?"Измени условия или сбрось фильтры.":tab==="queue"?"Открой вакансию, проверь почту работодателя и добавь её в очередь.":"Выбери, где искать вакансии C# и .NET: на сайтах работодателей или у агрегаторов."}</p>{tab==="jobs"&&filter!=="archive"&&<button className="primary" disabled={disabled} onClick={()=>action({action:"searchCompanies"},"Проверяю сайты компаний")}><Search size={17}/>Найти вакансии C# / .NET</button>}{(query||filter!=="all"||remote||(tab==="jobs"&&viewFilter!=="all"))&&<button className="text-button" onClick={()=>{setQuery("");setFilter("all");setRemote(false);setViewFilter("all");}}>Сбросить фильтры</button>}</div>:<div className={tab==="jobs"?"job-list vacancy-list":"job-list"}>{cardsOnPage.map(j=><article className={tab==="jobs"&&viewed.has(j.id)?"job-card job-card-viewed":"job-card"} data-selected={inlineJob&&selected?.id===j.id ? true : undefined} key={j.id}><div className="job-top"><span className="company-logo">{j.company.slice(0,2).toUpperCase()}</span><div className="job-title"><span>{j.company}{tab==="jobs"&&freshIds.has(j.id)&&<b className="fresh-label">Новая</b>}{tab==="jobs"&&viewed.has(j.id)&&<b className="viewed-label">Просмотрена</b>}</span><button aria-pressed={inlineJob?selected?.id===j.id:undefined} onClick={()=>openJob(j)}>{j.title}</button></div><div className="job-indicators">{j.availability==="closed"&&<span className="badge">Набор закрыт</span>}{tab==="jobs"&&j.availability!=="closed"&&scores.get(j.id)?.percent!=null&&<span className="badge match-score">{scores.get(j.id)?.percent}% совпадение</span>}<span className={j.email?"badge green":"badge"}>{j.email?"Есть почта":"Без почты"}</span></div></div><div className="job-meta"><span><MapPin size={14}/>{j.location}</span>{j.remote&&<span>Удалённо</span>}<strong>{j.salary}</strong></div><div className="tags">{j.tags.slice(0,5).map(t=><span key={t}>{t}</span>)}</div><div className="job-bottom"><span>{j.source} · {new Date(j.foundAt).toLocaleDateString("ru-RU")}{j.availability==="unverified"&&<VacancyStatus job={j}/>}</span><button className="secondary small" onClick={()=>openJob(j)}>{j.status==="queued"?"В очереди":j.status==="sent"?"Отправлено":"Посмотреть"}</button></div></article>)}</div>}
     {tab==="jobs"&&loaded&&pageCount>1&&<VacancyPagination page={page} pageCount={pageCount} first={pageStart+1} last={pageStart+cardsOnPage.length} total={shown.length} onChange={goToVacancyPage}/>}
     </div>
     {inlineJob&&<aside className="vacancy-preview panel" aria-label="Детали вакансии">
      {selected?<><button type="button" className="close-modal" aria-label="Закрыть детали вакансии" onClick={()=>setSelected(null)}><X size={18}/></button>{jobDetails}</>:
        <div className="preview-empty"><BriefcaseBusiness size={26} aria-hidden="true"/><h3>Детали вакансии</h3><p>Выбери вакансию из списка.</p></div>}
     </aside>}
     </div>
    </section>{tab==="queue"&&<aside className="right-rail"><section className="search-profile"><button className="schedule-shortcut" onClick={()=>setTab("schedule")}><RefreshCw size={15}/>{data.schedule?.enabled!==false?"Автопоиск: "+(data.schedule?.frequency==="interval"?"каждые "+data.schedule.interval+" ч":String(data.schedule?.hour??9).padStart(2,"0")+":00"):"Автопоиск выключен"}</button><span className="rail-kicker">ТВОЙ ФОКУС</span><div className="focus-icon">C<span>#</span></div><h3>C# / .NET</h3><p>Разработка, которая тебе близка</p><div className="focus-lines"><span><MapPin size={17}/>Россия</span><span><BriefcaseBusiness size={17}/>{experience==="any"?"Любой опыт":experience==="noExperience"?"Без опыта":experience==="between1And3"?"1–3 года":experience==="between3And6"?"3–6 лет":"Более 6 лет"}</span><span><Globe2 size={17}/>{remote?"Только удалённо":"Любой формат работы"}</span></div><button className="secondary" onClick={()=>setModal("filters")}><SlidersHorizontal size={15}/>Изменить поиск</button><button className="primary" disabled={disabled} onClick={()=>action({action:"search",experience,remote},"Ищу вакансии по России")}><RefreshCw size={15}/>Обновить с hh.ru</button></section><section className="rail-info"><span className="info-icon"><Mail size={21}/></span><h3>Напрямую в компанию</h3><p>Отправляй резюме на почту, указанную в вакансии. Без повторных писем одному работодателю.</p><button className="text-button" onClick={()=>setTab("sources")}>Добавить сайт компании</button></section></aside>}</div>
   </>}
   {tab==="resume"&&<div className="form-grid"><section className="panel"><h2>Резюме</h2><p className="muted">PDF будет приложен к каждому отправленному письму.</p><button className="upload-zone" disabled={disabled} onClick={()=>fileInput.current?.click()}><Upload size={30}/><strong>{profile.resumeName||"Загрузить своё резюме"}</strong><span>PDF до 5 МБ · нажми, чтобы выбрать файл</span></button><input ref={fileInput} hidden type="file" accept="application/pdf,.pdf" onChange={async e=>{const f=e.target.files?.[0];if(f){const body=new FormData();body.set("file",f);await action({},"Загружаю резюме",body);}e.target.value="";}}/><form onSubmit={e=>{e.preventDefault();action({action:"profile",...profile});}}><label>Имя и фамилия<input required value={profile.name} onChange={e=>setProfile({...profile,name:e.target.value})} placeholder="Как представить тебя работодателю"/></label><label>Контактный email<input type="email" value={profile.email} onChange={e=>setProfile({...profile,email:e.target.value})} placeholder="you@gmail.com"/></label><p className="muted">Письмо отправляется из подключённого Gmail. Этот адрес можно добавить в текст письма.</p><button className="primary" disabled={disabled}>Сохранить профиль</button></form></section><section className="panel"><h2>Сопроводительное письмо</h2><p className="muted">Текст подставляется автоматически для каждой вакансии.</p><form onSubmit={e=>{e.preventDefault();action({action:"profile",...profile});}}><label>Тема письма<input required value={profile.subject} onChange={e=>setProfile({...profile,subject:e.target.value})}/></label><label>Текст письма<textarea rows={13} required value={profile.letter} onChange={e=>setProfile({...profile,letter:e.target.value})}/></label><div className="variable-hint"><code>{"{name}"}</code> твоё имя <code>{"{company}"}</code> компания <code>{"{vacancy}"}</code> вакансия</div><button className="primary" disabled={disabled}>Сохранить письмо</button></form></section></div>}
   {tab==="sources"&&<section className="panel"><div className="section-title"><div><h2>Источники поиска <span>{data.sources.length}</span></h2><p className="muted">По расписанию проверяются все включённые источники. В ленте можно запустить поиск отдельно по работодателям или агрегаторам.</p></div><button className="primary" disabled={disabled} onClick={()=>openModal("source")}><Plus size={17}/>Добавить компанию</button></div>{data.sources.length===0?<div className="empty compact"><Building2 size={42}/><h3>Собери свой список компаний</h3><p>Вставь ссылку на раздел вакансий. Страницы, которые требуют вход или загружаются скриптами, можно разбирать по прямым ссылкам.</p><button className="primary" onClick={()=>openModal("source")}><Plus size={16}/>Добавить первый источник</button></div>:data.sources.map((s:any)=><div className="source-row" key={s.id}><span className="company-logo"><Building2 size={23}/></span><div><strong>{s.name}</strong><a href={s.url} target="_blank" rel="noreferrer">{s.url}</a><small>{s.lastScan?"Проверено "+new Date(s.lastScan).toLocaleString("ru-RU"):"Ещё не проверяли"} · {isBoard(s)?"Лента разных компаний":"Сайт работодателя"}</small>{s.status&&<small className={s.status==="error"?"source-error":""}>{({ok:"Проверен",empty:"Нет подходящих вакансий",partial:"Проверен частично",error:"Недоступен"} as any)[s.status]}{s.status!=="error"&&" · найдено "+(s.lastCount??0)}{s.error?" · "+s.error:""}</small>}</div><label className="source-toggle"><input type="checkbox" checked={s.enabled!==false} disabled={disabled} onChange={e=>action({action:"toggleSource",id:s.id,enabled:e.target.checked})}/>В поиске</label><button className="secondary" disabled={disabled} onClick={()=>action({action:"scan",id:s.id},"Проверяю сайт компании")}><RefreshCw size={16}/>Проверить</button><button className="icon-button" disabled={disabled} aria-label={"Удалить источник "+s.name} onClick={()=>action({action:"deleteSource",id:s.id})}><X size={17}/></button></div>)}</section>}
   {tab==="companies"&&<Companies jobs={activeJobs} onOpen={openJob}/>}
   {tab==="schedule"&&<SearchSchedule config={data.schedule} scheduler={data.scheduler} run={data.searchRun} busy={disabled} onSave={action} onSearch={()=>action({action:"searchAll"},"Проверяю все источники")}/>}
   {tab==="tracker"&&<section className="panel"><div className="section-title"><h2>История отправки <span>{data.applications.length}</span></h2><button className="secondary" onClick={download}><Download size={16}/>Экспорт данных</button></div>{data.applications.length===0?<div className="empty compact"><Send size={42}/><h3>Первое письмо ещё впереди</h3><p>После отправки здесь появятся компания, адрес, время и подтверждённый результат Gmail.</p><button className="primary" onClick={()=>setTab("jobs")}>Перейти к вакансиям</button></div>:<div className="table-wrap"><table><thead><tr><th>Компания / вакансия</th><th>Получатель</th><th>Дата</th><th>Результат</th></tr></thead><tbody>{data.applications.map((a:any)=>{const d=JSON.parse(a.data);return <tr key={a.id}><td><strong>{d.company}</strong><small>{d.title}</small></td><td>{a.recipient}</td><td>{new Date(a.created_at).toLocaleString("ru-RU")}</td><td><span className={a.status==="sent"?"badge green":"badge"}>{({sent:"Принято Gmail",sending:"Отправка начата",unknown:"Нужна проверка Gmail",error:"Ошибка отправки"} as any)[a.status]||a.status}</span></td></tr>;})}</tbody></table></div>}</section>}
   {tab==="settings"&&<div className="form-grid"><section className="panel"><h2>Отправка через Gmail</h2><div className="connection"><span className="gmail-logo">M</span><div><strong>Google Gmail</strong><small>{data.gmailReady?"Серверное подключение настроено":"Нужно настроить подключение"}</small></div><span className={data.gmailReady?"badge green":"badge"}>{data.gmailReady?"Настроен":"Не подключён"}</span></div><p className="muted">Сайт уже содержит отправку через Gmail API с PDF-вложением. Для её включения нужно один раз настроить доступ к твоей почте.</p><p><a href="/account">Управлять подключением Gmail</a></p><div className="soft-note"><ShieldCheck size={19}/><p>До подключения Gmail кнопка массовой отправки недоступна. Ни одного письма сайт ещё не отправлял, если история пуста.</p></div></section><section className="panel"><h2>Лимит отправки</h2><form onSubmit={e=>{e.preventDefault();action({action:"profile",...profile});}}><label>Не больше писем за день<input type="number" min="1" max="30" required value={profile.dailyLimit} onChange={e=>setProfile({...profile,dailyLimit:Number(e.target.value)})}/></label><p className="muted">От 1 до 30. Дневной счётчик обновляется по московскому времени. Повторные отклики в одну компанию блокируются.</p><button className="primary" disabled={disabled}>Сохранить настройки</button></form><hr/><h3>Как работает очередь</h3><p className="muted">После запуска письма отправляются по одному, пока эта вкладка открыта. Автопоиск настраивается в разделе «Автопоиск» и работает в облаке. Отправка писем запускается отдельно из очереди.</p><button className="secondary" onClick={download}><Download size={16}/>Выгрузить мои данные</button></section></div>}

  </main></div>
  {(modal||selected&&!inlineJob)&&<div className="modal-backdrop" onClick={()=>{if(!busy){setModal("");setSelected(null);}}}><section role="dialog" aria-modal="true" aria-label={selected&&!inlineJob?selected.title:modal==="filters"?"Параметры поиска":"Добавить ссылку"} className="modal" onClick={e=>e.stopPropagation()}><button className="close-modal" aria-label="Закрыть" onClick={()=>{setModal("");setSelected(null);}}><X size={21}/></button>
   {selected&&!inlineJob?jobDetails:modal==="filters"?<><h2>Параметры поиска</h2><p className="muted">Страна — Россия. Направление — C# и .NET.</p><label>Опыт работы<select value={experience} onChange={e=>setExperience(e.target.value)}><option value="any">Любой опыт</option><option value="noExperience">Без опыта</option><option value="between1And3">От 1 до 3 лет</option><option value="between3And6">От 3 до 6 лет</option><option value="moreThan6">Более 6 лет</option></select></label><label className="check-label"><input type="checkbox" checked={remote} onChange={e=>setRemote(e.target.checked)}/> Только удалённая работа</label><p className="muted">Опыт применяется при новом поиске на hh.ru. Фильтр удалённой работы применяется и к текущей ленте.</p><button className="primary" onClick={()=>setModal("")}>Применить</button></>:<><h2>{modal==="source"?"Добавить сайт компании":"Добавить вакансию"}</h2><p className="muted">{modal==="source"?"Укажи раздел карьеры с ссылками на вакансии C#/.NET.":"Укажи прямую ссылку на вакансию C# или .NET. Сайт попробует найти описание и адрес для резюме."}</p><form onSubmit={async e=>{e.preventDefault();if(await action({action:modal==="source"?"source":"import",url,name:company,company},"Проверяю ссылку"))setModal("");}}><label>Название компании<input value={company} onChange={e=>setCompany(e.target.value)} placeholder="Например, название работодателя"/></label><label>Ссылка на страницу<input autoFocus type="url" required value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://company.ru/career"/></label><button className="primary" disabled={disabled}><Plus size={17}/>Добавить</button></form></>}
  </section></div>}
 </div>;
}
function Stat({name,value,icon:Icon}:any){return <div className="stat"><div><span>{name}</span><strong>{value}</strong></div><span className="stat-icon"><Icon size={20}/></span></div>;}

function VacancyStatus({job}:{job:Job}){
 const seen=job.lastSeenAt??job.foundAt;
 const date=seen?new Date(seen).toLocaleDateString("ru-RU"):"";
 if(job.availability==="closed")return <span className="vacancy-status">Набор закрыт</span>;
 if(job.availability==="unverified")return <span className="vacancy-status">Статус не подтверждён{date&&` · ${job.lastSeenAt?"Последняя успешная проверка":"Найдена"} ${date}`}</span>;
 if(job.availability==="open"&&date)return <span className="vacancy-status">Последняя успешная проверка {date}</span>;
 return null;
}
