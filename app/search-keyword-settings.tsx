import {useEffect,useMemo,useState} from "react";
import {ArrowLeft,ArrowRight,FileText,GripVertical,LoaderCircle,Plus,X} from "lucide-react";
import {isBoard} from "../lib/source-selection.mjs";
import {defaultSearchKeywords,maxSearchKeywordLength,maxSearchKeywords,searchKeywordKey,validateSearchKeywords} from "../lib/search-keywords.mjs";
import {vacancyKeywordSuggestions} from "../lib/vacancy-keywords.mjs";
import {searchPlan} from "../lib/job-match.mjs";
import type {Job} from "../lib/jobs";

const groups=["primary","secondary"] as const;
type Group=typeof groups[number];
const labels={primary:"Основной стек",secondary:"Дополнительные навыки"};
const hints={
  primary:"В вакансии должно встретиться хотя бы одно из этих слов.",
  secondary:"При равном проценте совпадения поднимают вакансию выше."
};
type Keyword={text:string;enabled:boolean;group:Group};
type Source={name:string;url:string;kind?:string;enabled?:boolean};
type SearchKeywordSettingsProps={
  settings?:Keyword[];
  hasSaved:boolean;
  sources:Source[];
  jobs:Job[];
  hasResume:boolean;
  lastRun?:{keywords?:string[];skipReason?:string};
  autoSearch:boolean;
  disabled:boolean;
  onSave:(items:Keyword[])=>Promise<boolean>;
  onSources:()=>void;
  onSchedule:()=>void;
};

export default function SearchKeywordSettings({settings=defaultSearchKeywords,hasSaved,sources,jobs,hasResume,lastRun,autoSearch,disabled:busy,onSave,onSources,onSchedule}:SearchKeywordSettingsProps){
  const [draft,setDraft]=useState<Keyword[]>(settings);
  const [inputs,setInputs]=useState({primary:"",secondary:""});
  const [target,setTarget]=useState<Group>("secondary");
  const [dragged,setDragged]=useState<number|null>(null);
  const [error,setError]=useState("");
  const [expanded,setExpanded]=useState(false);
  const [status,setStatus]=useState("");
  const [readingResume,setReadingResume]=useState(false);
  useEffect(()=>setDraft(settings),[settings]);
  const disabled=busy||readingResume;
  const active=sources.filter(source=>source.enabled!==false);
  const boards=active.filter(isBoard);
  const changed=JSON.stringify(draft)!==JSON.stringify(settings);
  const full=draft.length>=maxSearchKeywords;
  const plan=searchPlan(settings);
  const suggestions=useMemo(()=>vacancyKeywordSuggestions(jobs),[jobs]);
  const byKey=new Map(draft.map((item,index)=>[searchKeywordKey(item.text),index]));
  const available=suggestions.filter(({text})=>!byKey.has(searchKeywordKey(text)));

  function edit(items:Keyword[],message=""){
    setDraft(items);
    setError("");
    setStatus(message);
  }
  function update(index:number,change:Partial<Keyword>,message=""){
    edit(draft.map((item,i)=>i===index?{...item,...change}:item),message);
  }
  function move(index:number,group:Group){
    if(disabled||!draft[index]||draft[index].group===group)return;
    update(index,{group},"«"+draft[index].text+"» теперь в группе «"+labels[group]+"».");
  }
  function add(text:string,group:Group){
    try{
      const items=validateSearchKeywords([...draft,{text,group,enabled:true}]);
      edit(items,"«"+text.trim()+"» добавлено в группу «"+labels[group]+"».");
      return true;
    }catch(error){setStatus("");setError((error as Error).message);return false;}
  }
  async function save(){
    try{
      const items=validateSearchKeywords(draft);
      setError("");
      if(await onSave(items))edit(items);
    }catch(error){setError((error as Error).message);}
  }
  async function pickFromResume(){
    setReadingResume(true);
    setError("");
    setStatus("");
    try{
      const response=await fetch("/api/workspace",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"resumeKeywords"})
      });
      if(response.status===401){location.assign("/login");return;}
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Не удалось подобрать слова из резюме.");
      const items:Keyword[]=result.items;
      if(!items.length){
        setError(result.state==="unreadable"?"Для подбора нужен PDF с выделяемым текстом.":"В резюме не найдены знакомые технологии.");
        return;
      }
      const keep=hasSaved||changed||!items.some(item=>item.group==="primary");
      const base=keep?draft:[];
      const missing=items.filter(item=>!keep||!byKey.has(searchKeywordKey(item.text)));
      const additions=missing.slice(0,maxSearchKeywords-base.length);
      if(!missing.length){setStatus("Все найденные в резюме слова уже есть в списке.");return;}
      if(!additions.length){setError("Чтобы добавить слова из резюме, освободи место в списке.");return;}
      edit([...base,...additions],"Из резюме добавлено слов — "+additions.length+
        (additions.length<missing.length?". Остальные не поместились.":". Проверь группы и сохрани изменения."));
    }catch(error){setError((error as Error).message);}
    finally{setReadingResume(false);}
  }

  return <section className="panel keyword-settings" aria-labelledby="keyword-heading">
    <div className="keyword-list-heading">
      <h2 id="keyword-heading">Как ищем вакансии</h2>
      {hasResume&&<button type="button" className="secondary small" disabled={disabled} onClick={()=>void pickFromResume()}>
        {readingResume?<LoaderCircle className="spin" size={15}/>:<FileText size={15}/>}
        {readingResume?"Читаю резюме…":"Подобрать из резюме"}
      </button>}
    </div>
    <p className="muted">Перетаскивай слова между группами или нажимай на стрелки. Сними галочку, чтобы временно отключить слово.</p>
    <div className="keyword-settings-grid keyword-editor">
      {groups.map(group=>{
        const other=group==="primary"?"secondary":"primary";
        const members=draft.map((item,index)=>({item,index})).filter(({item})=>item.group===group);
        const destination=dragged!==null&&draft[dragged]?.group!==group;
        return <section key={group} className="keyword-group" data-group={group} data-target={destination}
          aria-labelledby={"group-"+group}
          onDragOver={event=>{if(destination){event.preventDefault();event.dataTransfer.dropEffect="move";}}}
          onDrop={event=>{
            event.preventDefault();
            if(dragged!==null)move(dragged,group);
            setDragged(null);
          }}>
          <h3 id={"group-"+group}>{labels[group]} <span>{members.filter(({item})=>item.enabled).length}</span></h3>
          <p className="muted">{hints[group]}</p>
          <form className="keyword-add" onSubmit={event=>{
            event.preventDefault();
            if(add(inputs[group],group))setInputs({...inputs,[group]:""});
          }}>
            <input aria-label={"Новое слово в группе «"+labels[group]+"»"} maxLength={maxSearchKeywordLength} value={inputs[group]}
              onChange={event=>setInputs({...inputs,[group]:event.target.value})} placeholder={group==="primary"?"Например, C#":"Например, Docker"} disabled={disabled||full}/>
            <button type="submit" className="secondary small" aria-label={"Добавить в группу «"+labels[group]+"»"} disabled={disabled||!inputs[group].trim()||full}>
              <Plus size={16}/>Добавить
            </button>
          </form>
          {members.length?<ul>
            {members.map(({item,index})=>{
              const transfer="Перенести «"+item.text+"» в группу «"+labels[other]+"»";
              return <li key={index} data-enabled={item.enabled} data-dragged={dragged===index}>
                <span className="keyword-grip" title="Перетащить в другую группу" draggable={!disabled}
                  onDragStart={event=>{
                    event.dataTransfer.effectAllowed="move";
                    event.dataTransfer.setData("application/x-vacancy-keyword",String(index));
                    event.dataTransfer.setDragImage(event.currentTarget.parentElement!,12,16);
                    setDragged(index);
                  }} onDragEnd={()=>setDragged(null)}><GripVertical size={16}/></span>
                <input type="checkbox" checked={item.enabled} onChange={event=>update(index,{enabled:event.target.checked})}
                  aria-label={"Искать по слову "+item.text} disabled={disabled}/>
                <input aria-label={"Ключевое слово "+(index+1)} value={item.text} maxLength={maxSearchKeywordLength}
                  onChange={event=>update(index,{text:event.target.value})} disabled={disabled}/>
                <button type="button" className="icon-button keyword-move" title={transfer} aria-label={transfer}
                  disabled={disabled} onClick={()=>move(index,other)}>
                  {group==="primary"?<ArrowRight size={16}/>:<ArrowLeft size={16}/>}
                </button>
                <button type="button" className="icon-button keyword-remove" aria-label={"Удалить "+item.text} disabled={disabled}
                  onClick={()=>edit(draft.filter((_,i)=>index!==i))}><X size={16}/></button>
              </li>;
            })}
          </ul>:<div className="keyword-empty">Добавь слово или перенеси его из другой группы</div>}
        </section>;
      })}
    </div>
    <section className="keyword-suggestions" aria-labelledby="keyword-suggestions-heading">
      <div className="keyword-suggestions-heading">
        <h3 id="keyword-suggestions-heading">Из вакансий</h3>
        <div className="keyword-target" role="group" aria-label="Куда добавлять слова из вакансий">
          {groups.map(group=><button key={group} type="button" className={"pill"+(target===group?" selected":"")}
            disabled={disabled} aria-pressed={target===group} onClick={()=>setTarget(group)}>
            {group==="primary"?"В основной стек":"В дополнительные"}
          </button>)}
        </div>
      </div>
      {available.length?<ul className="keyword-suggestion-list" id="keyword-suggestion-list">
        {(expanded?available:available.slice(0,8)).map(({text,count})=><li key={searchKeywordKey(text)}>
          <button type="button" className="secondary small keyword-suggestion"
            aria-label={"Добавить "+text+" в группу «"+labels[target]+"», вакансий "+count}
            disabled={disabled||full} onClick={()=>add(text,target)}>
            <Plus size={14} aria-hidden="true"/><span>{text}</span><span className="keyword-suggestion-count" aria-hidden="true">{count}</span>
          </button>
        </li>)}
        {available.length>8&&<li><button type="button" className="text-button" aria-expanded={expanded} aria-controls="keyword-suggestion-list"
          onClick={()=>setExpanded(!expanded)}>{expanded?"Свернуть":"Показать все"}</button></li>}
      </ul>:<p className="muted">{suggestions.length?"Все найденные технологии уже в списке.":"Подсказки появятся после поиска вакансий."}</p>}
    </section>
    {status&&<p className="keyword-suggestion-status" role="status">{status}</p>}
    {!draft.some(item=>item.group==="primary"&&item.enabled)&&<p className="keyword-error" role="status">
      {changed?"После сохранения поиск встанет на паузу.":"Поиск на паузе."} Включи хотя бы одно слово в основном стеке.
    </p>}
    {error&&<p className="keyword-error" role="alert">{error}</p>}
    <div className="keyword-controls">
      <button type="button" className="primary" disabled={disabled||!changed} onClick={()=>void save()}>Сохранить слова</button>
      {changed&&<button type="button" className="text-button" disabled={disabled} onClick={()=>{edit(settings);setInputs({primary:"",secondary:""});}}>Отменить правки</button>}
      <span className="muted">{full?"Достигнут лимит · ":""}{draft.length} из {maxSearchKeywords}</span>
    </div>
    <details className="keyword-method">
      <summary>Действующий поиск</summary>
      <dl>
        <dt>Основной стек</dt>
        <dd>{plan.required.join(" · ")||"Поиск на паузе"}</dd>
        {plan.optional.length>0&&<><dt>Дополнительные навыки</dt><dd>{plan.optional.join(" · ")}</dd></>}
        <dt>Совпадение с резюме</dt>
        <dd>До 70 баллов за основной стек резюме и до 30 за другие навыки. Без совпадения по стеку можно получить до 25 баллов.</dd>
        <dt>Сайты компаний · {active.length-boards.length}</dt>
        <dd>Просматриваем карьерные страницы, заголовки и доступные описания.</dd>
        <dt>Агрегаторы · {boards.length}</dt>
        <dd>Проверяем выдачу включённых площадок, навыки и описания. Поиск по сайтам и у агрегаторов можно запускать отдельно.</dd>
        <dt>Автопоиск · {!autoSearch?"выключен":plan.required.length?"включён":"на паузе"}</dt>
        <dd>По расписанию проверяем все включённые источники с теми же словами. Объединяем повторные публикации при подтверждённом совпадении.</dd>
        {lastRun?.keywords&&<><dt>Слова в последнем запуске</dt><dd>{lastRun.skipReason??lastRun.keywords.join(" · ")}</dd></>}
      </dl>
      <div className="keyword-controls">
        <button type="button" className="secondary small" onClick={onSources}>Источники поиска</button>
        <button type="button" className="secondary small" onClick={onSchedule}>Настроить расписание</button>
      </div>
    </details>
  </section>;
}
