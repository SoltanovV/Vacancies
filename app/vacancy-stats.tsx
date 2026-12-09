import {useMemo,useState} from "react";
import {vacancyStats} from "../lib/vacancy-stats.mjs";
import type {Job} from "../lib/jobs";

type Entry = {label:string; count:number};
const number=(value:number)=>value.toLocaleString("ru-RU");

function Ranking({title,entries}:{title:string; entries:Entry[]}){
  return <section className="panel stats-panel">
    <h2>{title}</h2>
    {!entries.length?<p className="muted">Пока нет данных.</p>:<ol className="stats-ranking">
      {entries.map(item=><li key={item.label}>
        <div><span>{item.label}</span><strong>{number(item.count)}</strong></div>
        <span className="stats-track" aria-hidden="true"><span style={{width:100*item.count/entries[0].count+"%"}}/></span>
      </li>)}
    </ol>}
  </section>;
}

export default function VacancyStats({jobs,timeZone}:{jobs:Job[]; timeZone?:string}){
  const [days,setDays]=useState(30);
  const stats=useMemo(()=>vacancyStats(jobs,days,timeZone),[jobs,days,timeZone]);
  const peak=Math.max(1,...stats.buckets.map(bucket=>bucket.count));
  const channels=[
    {label:"Прямой отклик",count:stats.direct,kind:"direct"},
    {label:"Ссылка на агрегатор",count:stats.board,kind:"board"},
    {label:"Другие публикации",count:stats.other,kind:"other"}
  ];
  return <div className="vacancy-stats">
    <dl className="stats-totals">
      {[
        ["В ленте",stats.active],["С удалёнкой",stats.remote],
        ["Работодатели в ленте",stats.companies],["В архиве",stats.archived]
      ].map(([label,count])=><div key={label} className="panel stats-total"><dt>{label}</dt><dd>{number(Number(count))}</dd></div>)}
    </dl>
    <div className="stats-grid">
      <section className="panel stats-panel stats-history">
        <div className="stats-heading">
          <div><h2>Когда найдены вакансии</h2><p className="muted">Добавлено за период · <strong>{number(stats.newCount)}</strong></p></div>
          <div className="pills" role="group" aria-label="Период статистики">
            {[7,30,90].map(period=><button type="button" className={period===days?"pill selected":"pill"} key={period}
              aria-pressed={period===days} onClick={()=>setDays(period)}>{period} дней</button>)}
          </div>
        </div>
        {!stats.newCount?<p className="stats-empty muted">За выбранный период вакансий нет.</p>:<ol className="stats-timeline" aria-label="Вакансии по дате добавления"
          style={{gridTemplateColumns:"repeat("+stats.buckets.length+", minmax(0, 1fr))"}}>
          {stats.buckets.map((bucket,index)=><li key={bucket.start} title={bucket.range+" · "+number(bucket.count)}
            aria-label={bucket.range+" — "+number(bucket.count)}>
            <div className="stats-timeline-track" aria-hidden="true">
              {!!bucket.count&&<div className="stats-timeline-bar" style={{height:100*bucket.count/peak+"%"}}>
                <span>{number(bucket.count)}</span>
              </div>}
            </div>
            <time className="stats-timeline-date" aria-hidden="true" data-minor={index!==0&&index!==stats.buckets.length-1&&index%3!==0}>{bucket.label}</time>
          </li>)}
        </ol>}
      </section>
      <section className="panel stats-panel">
        <h2>Ссылки на отклик</h2><p className="muted">По вакансиям в ленте</p>
        {stats.active>0?<div className="stats-channel-track" aria-hidden="true">{channels.filter(item=>item.count>0).map(item=>
          <span key={item.kind} className="stats-channel-color" data-kind={item.kind} style={{width:100*item.count/stats.active+"%"}}/>)}</div>:
          <p className="muted">Лента пока пуста.</p>}
        <ul className="stats-channel-list">
          {channels.map(item=><li key={item.kind}><i className="stats-channel-color" data-kind={item.kind} aria-hidden="true"/>
            <span>{item.label}</span><strong>{number(item.count)}</strong></li>)}
        </ul>
      </section>
      <Ranking title="Компании с вакансиями" entries={stats.topCompanies}/>
      <Ranking title="Частые технологии" entries={stats.topTech}/>
    </div>
  </div>;
}
