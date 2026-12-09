export const defaultSearchKeywords=["C#",".NET","ASP.NET","Entity Framework","WPF","Blazor","Unity"].map(text=>({text,enabled:true}));
export const maxSearchKeywords=15;
export const maxSearchKeywordLength=40;

const normalize=value=>value.normalize("NFKC").trim().replace(/\s+/g," ");
const key=value=>normalize(value).toLowerCase();

export function validateSearchKeywords(input){
  if(!Array.isArray(input)||input.length>maxSearchKeywords)throw Error("Можно добавить до "+maxSearchKeywords+" ключевых слов.");
  const found=new Map();
  for(const item of input){
    if(typeof item?.text!=="string"||typeof item.enabled!=="boolean")throw Error("У каждого слова должен быть текст и статус.");
    const word=normalize(item.text);
    if(word.length>maxSearchKeywordLength||!/^[\p{L}\p{N} .+#/_-]+$/u.test(word)||!/\p{L}/u.test(word))
      throw Error("Укажи название технологии или фразу до "+maxSearchKeywordLength+" символов.");
    const normalized=key(word);
    if(found.has(normalized))throw Error("Ключевое слово «"+word+"» уже есть.");
    found.set(normalized,{text:word,enabled:item.enabled});
  }
  return [...found.values()];
}

const aliases=new Map([
  ["c#",/(?<![\p{L}\p{N}_])(?:[cс]\s*#|c[- ]?sharp)(?![\p{L}\p{N}_])/u],
  [".net",/(?<![\p{L}\p{N}_])(?:\.\s*net|dotnet|net (?:core|framework))(?![\p{L}\p{N}_])/u],
  ["asp.net",/(?<![\p{L}\p{N}_])asp\s*\.\s*net(?![\p{L}\p{N}_])/u]
]);

export function matchingSearchKeywords(text,keywords){
  if(!keywords?.length)return [];
  const value=key(text);
  return keywords.filter(word=>{
    const normalized=key(word);
    if(aliases.has(normalized))return aliases.get(normalized).test(value);
    const escaped=normalized.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&");
    const pattern=new RegExp("(?<![\\p{L}\\p{N}_])"+escaped+"(?![\\p{L}\\p{N}_+#])","u");
    return pattern.test(value);
  });
}

export function extraSearchTerms(defaults,keywords){
  const existing=new Set(defaults.map(key));
  return keywords.filter(word=>!existing.has(key(word)));
}

export function enabledSearchKeywords(settings){
  return settings?.filter(item=>item.enabled).map(item=>item.text);
}

export function isDeveloperTitle(title){
  return !/преподавател|тренер|курс|обучени|стажировк[аи] для|вакансии|карьера|открытые позиции|карьер|тестиров|SDET|\bQA\b|департамент|отдел/i.test(title)&&
    /разработ|программист|developer|engineer|инженер|team.?lead|лидер|руководител/i.test(title);
}
