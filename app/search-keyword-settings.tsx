import {useEffect,useMemo,useState} from "react";
import {FileText,LoaderCircle,Plus,X} from "lucide-react";
import {isBoard} from "../lib/source-selection.mjs";
import {defaultSearchKeywords,maxSearchKeywordLength,maxSearchKeywords,searchKeywordKey,validateSearchKeywords} from "../lib/search-keywords.mjs";
import {vacancyKeywordSuggestions} from "../lib/vacancy-keywords.mjs";
import {searchPlan} from "../lib/job-match.mjs";
import type {Job} from "../lib/jobs";

type Keyword={text:string;enabled:boolean};
type Source={name:string;url:string;kind?:string;enabled?:boolean};
type SearchKeywordSettingsProps={
  settings?:Keyword[];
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

export default function SearchKeywordSettings({settings=defaultSearchKeywords,sources,jobs,hasResume,lastRun,autoSearch,disabled:busy,onSave,onSources,onSchedule}:SearchKeywordSettingsProps){
  const [draft,setDraft]=useState(settings);
  const [newWord,setNewWord]=useState("");
  const [error,setError]=useState("");
  const [expandedSuggestions,setExpandedSuggestions]=useState(false);
  const [suggestionStatus,setSuggestionStatus]=useState("");
  const [readingResume,setReadingResume]=useState(false);
  useEffect(()=>setDraft(settings),[settings]);
  const disabled=busy||readingResume;
  const enabled=settings.filter(item=>item.enabled);
  const plan=searchPlan(enabled.map(item=>item.text));
  const active=sources.filter(source=>source.enabled!==false);
  const boards=active.filter(isBoard);
  const changed=JSON.stringify(draft)!==JSON.stringify(settings);
  const suggestions=useMemo(()=>vacancyKeywordSuggestions(jobs),[jobs]);
  const draftByKey=new Map(draft.map((item,index)=>[searchKeywordKey(item.text),{item,index}]));
  const available=suggestions.filter(({text})=>!draftByKey.get(searchKeywordKey(text))?.item.enabled);
  const visibleSuggestions=expandedSuggestions?available:available.slice(0,8);

  function add(){
    try {
      const next=validateSearchKeywords([...draft,{text:newWord,enabled:true}]);
      setDraft(next);
      setNewWord("");
      setError("");
      setSuggestionStatus("");
    }catch(error){setError((error as Error).message);}
  }

  function update(index:number,change:Partial<Keyword>){
    setDraft(current=>current.map((item,itemIndex)=>itemIndex===index?{...item,...change}:item));
    setError("");
    setSuggestionStatus("");
  }

  function chooseSuggestion(text:string){
    const existing=draftByKey.get(searchKeywordKey(text));
    if(existing)update(existing.index,{enabled:true});
    else setDraft(current=>[...current,{text,enabled:true}]);
    setError("");
    setSuggestionStatus("Ключевое слово «"+text+"» "+(existing?"включено":"добавлено")+". Сохрани слова, чтобы применить изменения.");
  }

  async function save(){
    try{
      const items=validateSearchKeywords(draft);
      setError("");
      if(await onSave(items)){setDraft(items);setSuggestionStatus("");}
    }catch(error){setError((error as Error).message);}
  }

  async function pickFromResume(){
    setReadingResume(true);
    setError("");
    setSuggestionStatus("");
    try{
      const response=await fetch("/api/workspace",{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"resumeKeywords"})
      });
      if(response.status===401){location.assign("/login");return;}
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Не удалось подобрать слова из резюме.");
      if(!result.keywords.length){
        setError(result.state==="unreadable"
          ?"Для подбора нужен PDF с выделяемым текстом."
          :"В резюме не найдены основные языки или фреймворки.");
        return;
      }
      setDraft(result.keywords.map((text:string)=>({text,enabled:true})));
      setSuggestionStatus("Список заполнен из резюме. Проверь слова и сохрани изменения.");
    }catch(error){setError((error as Error).message);}
    finally{setReadingResume(false);}
  }

  return <section className="panel keyword-settings" aria-labelledby="keyword-heading">
    <h2 id="keyword-heading">Как ищем вакансии</h2>
    <p className="muted">Ищем вакансии по России. Если в названии указан другой стек, одного упоминания нужной технологии в описании недостаточно. Если оставить только дополнительные слова, поиск пойдёт по любому из них.</p>
    <div className="keyword-settings-grid">
      <div>
        <div className="keyword-list-heading">
          <h3>Ключевые слова</h3>
          {hasResume&&<button type="button" className="secondary small" disabled={disabled} onClick={()=>void pickFromResume()}>
            {readingResume?<LoaderCircle className="spin" size={15}/>:<FileText size={15}/>}
            {readingResume?"Читаю резюме…":"Подобрать из резюме"}
          </button>}
        </div>
        <form className="keyword-add" onSubmit={event=>{event.preventDefault();add();}}>
          <label htmlFor="new-search-keyword">Слово или фраза</label>
          <input id="new-search-keyword" maxLength={maxSearchKeywordLength} value={newWord}
            onChange={event=>setNewWord(event.target.value)} placeholder="Например, SQL" disabled={disabled}/>
          <button type="submit" className="secondary" disabled={disabled||!newWord.trim()||draft.length>=maxSearchKeywords}><Plus size={16}/>Добавить</button>
        </form>
        <section className="keyword-suggestions" aria-labelledby="keyword-suggestions-heading">
          <div className="keyword-suggestions-heading">
            <h4 id="keyword-suggestions-heading">Из вакансий</h4>
            {available.length>8&&<button type="button" className="text-button" aria-expanded={expandedSuggestions} aria-controls="keyword-suggestion-list"
              onClick={()=>setExpandedSuggestions(current=>!current)}>{expandedSuggestions?"Свернуть":"Показать все"}</button>}
          </div>
          {visibleSuggestions.length>0?<ul className="keyword-suggestion-list" id="keyword-suggestion-list">
            {visibleSuggestions.map(({text,count})=>{
              const existing=draftByKey.get(searchKeywordKey(text));
              const action=existing?"Включить":"Добавить";
              return <li key={searchKeywordKey(text)}>
                <button type="button" className="secondary small keyword-suggestion"
                  aria-label={action+" "+text+", вакансий: "+count}
                  disabled={disabled||(!existing&&draft.length>=maxSearchKeywords)} onClick={()=>chooseSuggestion(text)}>
                  <Plus size={14} aria-hidden="true"/><span>{text}</span><span className="keyword-suggestion-count" aria-hidden="true">{count}</span>
                </button>
              </li>;
            })}
          </ul>:<p className="muted">{suggestions.length?"Все найденные технологии уже включены.":"Подсказки появятся, когда найдутся вакансии с технологиями."}</p>}
        </section>
        {suggestionStatus&&<p className="keyword-suggestion-status" role="status">{suggestionStatus}</p>}
        <form className="keyword-editor" onSubmit={event=>{event.preventDefault();void save();}}>
          {draft.length>0?<ul>
            {draft.map((item,index)=><li key={index}>
              <input aria-label={"Ключевое слово "+(index+1)} value={item.text} maxLength={maxSearchKeywordLength}
                onChange={event=>update(index,{text:event.target.value})} disabled={disabled}/>
              <label className="check-label">
                <input type="checkbox" checked={item.enabled} onChange={event=>update(index,{enabled:event.target.checked})}
                  aria-label={"Искать по слову "+item.text} disabled={disabled}/>
                <span>{item.enabled?"Включено":"Отключено"}</span>
              </label>
              <button type="button" className="icon-button keyword-remove" aria-label={"Удалить "+item.text} disabled={disabled}
                onClick={()=>{setDraft(current=>current.filter((_,itemIndex)=>index!==itemIndex));setError("");setSuggestionStatus("");}}><X size={17}/></button>
            </li>)}
          </ul>:<p className="muted">Список пуст.</p>}
          {error&&<p className="keyword-error" role="alert">{error}</p>}
          <div className="keyword-controls">
            <button type="submit" className="primary" disabled={disabled||!changed}>Сохранить слова</button>
            {changed&&<button type="button" className="text-button" disabled={disabled} onClick={()=>{setDraft(settings);setError("");setSuggestionStatus("");}}>Отменить правки</button>}
          </div>
        </form>
      </div>
      <div className="keyword-method">
        <h3>Действующий поиск</h3>
        {!enabled.length&&<p>Все слова отключены. Ручной поиск и автопоиск на паузе.</p>}
        <dl>
          {enabled.length>0&&<>
            <dt>{plan.groups.size?"Основной стек":"Слова поиска"} · нужно хотя бы одно совпадение</dt>
            <dd>{plan.required.join(" · ")}</dd>
            {plan.optional.length>0&&<>
              <dt>Дополнительные слова</dt>
              <dd>{plan.optional.join(" · ")}</dd>
              <dd>При равном проценте выше будут вакансии, где встречается больше этих слов.</dd>
            </>}
            <dt>Совпадение с резюме</dt>
            <dd>До 70 баллов за основной стек и до 30 за остальные навыки. Без совпадения по стеку можно получить до 25 баллов.</dd>
          </>}
          <dt>Сайты компаний · {active.length-boards.length}</dt>
          <dd>Просматриваем карьерные страницы, заголовки и доступные описания.</dd>
          <dt>Агрегаторы · {boards.length}</dt>
          <dd>Проверяем выдачу включённых площадок, навыки и описания, если они доступны. Поиск по сайтам и поиск у агрегаторов можно запускать отдельно.</dd>
          <dt>Автопоиск · {autoSearch?"включён":"выключен"}</dt>
          <dd>{autoSearch?"По расписанию проверяем все включённые источники с теми же словами.":"Сейчас поиск можно запустить вручную."}</dd>
          <dt>Повторные публикации</dt>
          <dd>Объединяем карточки при подтверждённом совпадении.</dd>
          {lastRun?.keywords&&<><dt>Слова в последнем запуске</dt><dd>{lastRun.skipReason??lastRun.keywords.join(" · ")}</dd></>}
        </dl>
        <div className="keyword-controls">
          <button type="button" className="secondary small" onClick={onSources}>Источники поиска</button>
          <button type="button" className="secondary small" onClick={onSchedule}>Настроить расписание</button>
        </div>
      </div>
    </div>
  </section>;
}
