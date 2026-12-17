import {useState} from "react";
import {Download, ExternalLink, GripVertical, X} from "lucide-react";
import {applicationStages} from "../lib/application-board.mjs";
import "./application-board.css";

export type Stage = "applied"|"invited"|"interviewed"|"rejected"|"no_reply";
export type ApplicationEntry = {
  job:{id:string;title:string;company:string;url:string};
  stage:Stage;
  appliedAt:string;
  updatedAt:string;
};

const columns: {id:string; title:string; stages:Stage[]}[] = [
  {id:"applied",title:applicationStages.applied,stages:["applied"]},
  {id:"invited",title:applicationStages.invited,stages:["invited"]},
  {id:"interviewed",title:applicationStages.interviewed,stages:["interviewed"]},
  {id:"closed",title:"Закрыто",stages:["rejected","no_reply"]},
];

function publicLink(raw:string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export default function ApplicationBoard({entries,loaded,disabled,onMove,onJobs,onExport}:{
  entries:ApplicationEntry[];loaded:boolean;disabled:boolean;
  onMove:(id:string,stage:Stage|null)=>void;onJobs:()=>void;onExport:()=>void;
}) {
  const [dragged,setDragged] = useState<string|null>(null);
  const [target,setTarget] = useState<Stage|null>(null);
  const sorted = [...entries].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
  function clearDrag(){setDragged(null);setTarget(null);}
  return <section className="application-board" aria-label="Доска откликов">
    <div className="section-title"><h2>Доска откликов <span>{entries.length}</span></h2>
      <button className="secondary small" onClick={onExport}><Download size={16}/>Экспорт данных</button>
    </div>
    {!loaded ? <p role="status">Загружаем отклики…</p> : <>
      {!entries.length && <div className="application-board-intro">
        <p>Откликнись на сайте работодателя, затем нажми «Отметить отклик» на вакансии.</p>
        <button className="secondary small" onClick={onJobs}>Перейти к вакансиям</button>
      </div>}
      <div className="application-columns">
        {columns.map(column=><section className="application-column" data-column={column.id} key={column.id}>
          <h3>{column.title}<span>{sorted.filter(e=>column.stages.includes(e.stage)).length}</span></h3>
          {column.stages.map(stage=>{
            const cards=sorted.filter(entry=>entry.stage===stage);
            const canDrop=!disabled&&dragged&&sorted.some(e=>e.job.id===dragged&&e.stage!==stage);
            return <div key={stage} className="application-lane" data-target={target===stage||undefined}
              onDragOver={event=>{if(canDrop){event.preventDefault();event.dataTransfer.dropEffect="move";setTarget(stage);}}}
              onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setTarget(current=>current===stage?null:current);}}
              onDrop={event=>{if(canDrop){event.preventDefault();onMove(dragged!,stage);}clearDrag();}}>
              {column.id==="closed"&&<h4>{applicationStages[stage]}</h4>}
              {!cards.length&&<p className="application-lane-empty">Пока пусто</p>}
              {cards.map(entry=>{
                const {id,title,company,url}=entry.job;
                const link=publicLink(url);
                return <article className="application-card" key={id} data-dragged={dragged===id||undefined}
                  draggable={!disabled}
                  onDragStart={event=>{event.dataTransfer.effectAllowed="move";event.dataTransfer.setData("text/plain",id);setDragged(id);}}
                  onDragEnd={clearDrag}>
                  <div className="application-card-top"><span>{company}</span><GripVertical size={16} aria-hidden="true"/></div>
                  <strong>{link?<a href={link} target="_blank" rel="noopener noreferrer">{title} <ExternalLink size={13} aria-hidden="true"/></a>:title}</strong>
                  <small>Отклик: <time dateTime={entry.appliedAt}>{new Date(entry.appliedAt).toLocaleDateString("ru-RU")}</time></small>
                  <div className="application-card-controls">
                    <select aria-label={"Статус отклика: "+company+", "+title} value={entry.stage} disabled={disabled}
                      onChange={event=>onMove(id,event.target.value as Stage)}>
                      {Object.entries(applicationStages).map(([value,label])=><option key={value} value={value}>{label}</option>)}
                    </select>
                    <button className="text-button" type="button" disabled={disabled} title="Убрать с доски"
                      aria-label={"Убрать с доски: "+title} onClick={()=>onMove(id,null)}><X size={15}/></button>
                  </div>
                </article>;
              })}
            </div>;
          })}
        </section>)}
      </div>
    </>}
  </section>;
}
