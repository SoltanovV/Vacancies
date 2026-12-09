"use client";
import { useState } from "react";
import { Building2, Search, ExternalLink } from "lucide-react";
import type {Job} from "../lib/jobs";
export default function Companies({jobs,onOpen}: {jobs:Job[];onOpen:(j:Job)=>void}){
 const [q,setQ]=useState("");const grouped=new Map<string,Job[]>();for(const j of jobs){const key=j.company.trim().toLowerCase();grouped.set(key,[...grouped.get(key)||[],j]);}
 const companies=[...grouped.values()].sort((a,b)=>a[0].company.localeCompare(b[0].company,"ru")).filter(js=>(js[0].company+" "+js.map(j=>j.title).join(" ")).toLowerCase().includes(q.toLowerCase()));
 return <section className="panel"><div className="section-title"><div><h2>Работодатели с вакансиями .NET <span>{grouped.size}</span></h2><p className="muted">Список составлен по найденным объявлениям. У каждой компании есть ссылки на вакансии и источник.</p></div></div><div className="search-input companies-search"><Search size={19}/><input aria-label="Поиск компаний" placeholder="Название компании или вакансия" value={q} onChange={e=>setQ(e.target.value)}/></div><div className="company-grid">{companies.map(js=><article className="employer-card" key={js[0].company}><div className="employer-heading"><span className="company-logo">{js[0].company.slice(0,2).toUpperCase()}</span><div><h3>{js[0].company}</h3><span>{js.length} вакансий · {[...new Set(js.map(j=>j.source))].join(", ")}</span></div></div><div className="employer-jobs">{js.map(j=><button key={j.id} onClick={()=>onOpen(j)}>{j.title}<ExternalLink size={14}/></button>)}</div></article>)}</div>{companies.length===0&&<div className="empty compact"><Building2 size={35}/><h3>{q?"Компания не найдена":"Список появится после поиска"}</h3><p>Нажми «Найти на сайтах компаний» в разделе вакансий.</p></div>}</section>;
}
