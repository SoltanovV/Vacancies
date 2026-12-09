import {useEffect,useState} from "react";
import {Plus,X} from "lucide-react";
import {isBoard} from "../lib/source-selection.mjs";
import {defaultSearchKeywords,maxSearchKeywordLength,maxSearchKeywords,validateSearchKeywords} from "../lib/search-keywords.mjs";

type Keyword={text:string;enabled:boolean};
type Source={name:string;url:string;kind?:string;enabled?:boolean};
type SearchKeywordSettingsProps={
  settings?:Keyword[];
  sources:Source[];
  lastRun?:{keywords?:string[];skipReason?:string};
  autoSearch:boolean;
  disabled:boolean;
  onSave:(items:Keyword[])=>Promise<boolean>;
  onSources:()=>void;
  onSchedule:()=>void;
};

export default function SearchKeywordSettings({settings=defaultSearchKeywords,sources,lastRun,autoSearch,disabled,onSave,onSources,onSchedule}:SearchKeywordSettingsProps){
  const [draft,setDraft]=useState(settings);
  const [newWord,setNewWord]=useState("");
  const [error,setError]=useState("");
  useEffect(()=>setDraft(settings),[settings]);
  const enabled=settings.filter(item=>item.enabled);
  const active=sources.filter(source=>source.enabled!==false);
  const boards=active.filter(isBoard);
  const changed=JSON.stringify(draft)!==JSON.stringify(settings);

  function add(){
    try {
      const next=validateSearchKeywords([...draft,{text:newWord,enabled:true}]);
      setDraft(next);
      setNewWord("");
      setError("");
    }catch(error){setError((error as Error).message);}
  }

  function update(index:number,change:Partial<Keyword>){
    setDraft(current=>current.map((item,itemIndex)=>itemIndex===index?{...item,...change}:item));
    setError("");
  }

  async function save(){
    try{
      const items=validateSearchKeywords(draft);
      setError("");
      if(await onSave(items))setDraft(items);
    }catch(error){setError((error as Error).message);}
  }

  return <section className="panel keyword-settings" aria-labelledby="keyword-heading">
    <h2 id="keyword-heading">Как ищем вакансии</h2>
    <p className="muted">Поиск по России сохраняет вакансии разработчиков, в которых встречается хотя бы одно включённое слово или фраза.</p>
    <div className="keyword-settings-grid">
      <div>
        <h3>Ключевые слова</h3>
        <form className="keyword-add" onSubmit={event=>{event.preventDefault();add();}}>
          <label htmlFor="new-search-keyword">Слово или фраза</label>
          <input id="new-search-keyword" maxLength={maxSearchKeywordLength} value={newWord}
            onChange={event=>setNewWord(event.target.value)} placeholder="Например, SQL" disabled={disabled}/>
          <button type="submit" className="secondary" disabled={disabled||!newWord.trim()||draft.length>=maxSearchKeywords}><Plus size={16}/>Добавить</button>
        </form>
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
                onClick={()=>{setDraft(current=>current.filter((_,itemIndex)=>index!==itemIndex));setError("");}}><X size={17}/></button>
            </li>)}
          </ul>:<p className="muted">Список пуст.</p>}
          {error&&<p className="keyword-error" role="alert">{error}</p>}
          <div className="keyword-controls">
            <button type="submit" className="primary" disabled={disabled||!changed}>Сохранить слова</button>
            {changed&&<button type="button" className="text-button" disabled={disabled} onClick={()=>{setDraft(settings);setError("");}}>Отменить правки</button>}
          </div>
        </form>
      </div>
      <div className="keyword-method">
        <h3>Действующий поиск</h3>
        <p>{enabled.length?enabled.map(item=>item.text).join(" · "):"Все слова отключены. Ручной поиск и автопоиск на паузе."}</p>
        <dl>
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
