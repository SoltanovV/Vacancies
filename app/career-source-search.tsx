import {useState} from "react";
import {ExternalLink,LoaderCircle,Plus,Search} from "lucide-react";
import type {CareerSuggestion} from "../lib/career-discovery";

const reasons={
  vacancies:"Найдены объявления C# / .NET",
  career:"Найден раздел вакансий",
  review:"Нужна ручная проверка"
};

export default function CareerSourceSearch({onAdded}:{onAdded:()=>Promise<void>}) {
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<CareerSuggestion[]|null>(null);
  const [searching,setSearching]=useState(false);
  const [adding,setAdding]=useState("");
  const [warning,setWarning]=useState("");
  const [error,setError]=useState("");

  async function request(payload:Record<string,string>) {
    const response=await fetch("/api/workspace",{
      method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)
    });
    const data=await response.json();
    if(response.status===401)location.assign("/login");
    if(!response.ok)throw Error(data.error||"Не удалось выполнить запрос.");
    return data;
  }

  async function search(){
    setSearching(true);
    setError("");
    setWarning("");
    setResults(null);
    try{
      const data=await request({action:"discoverCareerSources",query});
      setResults(data.suggestions);
      setWarning(data.warning);
    }catch(error){setError((error as Error).message);}
    finally{setSearching(false);}
  }

  async function add(site:CareerSuggestion){
    setAdding(site.url);
    setError("");
    try{
      await request({action:"source",kind:"career",name:site.name,url:site.url});
      setResults(current=>current?.map(item=>item.url===site.url?{...item,tracked:true}:item)??null);
      await onAdded();
    }catch(error){setError((error as Error).message);}
    finally{setAdding("");}
  }

  return <section className="career-discovery" aria-label="Поиск карьерных сайтов">
    <form onSubmit={event=>{event.preventDefault();void search();}} className="career-discovery-form">
      <label>Компания, адрес сайта или технология
        <input value={query} onChange={event=>setQuery(event.target.value)} maxLength={500}
          placeholder="Название, company.ru или ASP.NET"/>
      </label>
      <button className="primary" type="submit" disabled={searching||!!adding}>
        {searching?<LoaderCircle className="spin" size={17}/>:<Search size={17}/>}
        {searching?"Ищу сайты…":"Найти сайты"}
      </button>
    </form>
    <p className="muted">Оставь поле пустым, чтобы поискать работодателей по объявлениям C# и .NET.</p>
    {error&&<p className="career-discovery-error" role="alert">{error}</p>}
    {warning&&<p className="muted" role="status">{warning}</p>}
    {results?.length===0&&<p role="status">Карьерные сайты не найдены. Попробуй другое название или ссылку на главную.</p>}
    {!!results?.length&&<ul className="career-suggestions">
      {results.map(site=><li key={site.url}>
        <div>
          <strong>{site.name}</strong>
          <a className="career-site-link" href={site.url} target="_blank" rel="noreferrer">{site.url}<ExternalLink size={14} aria-hidden="true"/></a>
          <small>{reasons[site.level]}{site.evidence&&" · "+site.evidence}</small>
          {site.evidenceUrl&&<a className="source-link" href={site.evidenceUrl} target="_blank" rel="noreferrer">Проверить публикацию<ExternalLink size={13} aria-hidden="true"/></a>}
        </div>
        {site.tracked?<span className="badge green">В источниках</span>:site.level!=="review"&&
          <button type="button" className="secondary small" disabled={!!adding} onClick={()=>void add(site)}>
            {adding===site.url?<LoaderCircle className="spin" size={15}/>:<Plus size={15}/>}Добавить
          </button>}
      </li>)}
    </ul>}
  </section>;
}
