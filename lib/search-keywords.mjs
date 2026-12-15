export const defaultSearchKeywords=["C#",".NET","ASP.NET","Entity Framework","WPF","Blazor","Unity"].map(text=>({text,enabled:true,group:"primary"}));
export const maxSearchKeywords=15;
export const maxSearchKeywordLength=40;

const normalize=value=>value.normalize("NFKC").trim().replace(/\s+/g," ");
export const searchKeywordKey=value=>normalize(value).toLowerCase();

export function normalizeSearchKeyword(value){
  if(typeof value!=="string")return null;
  const word=normalize(value);
  return word.length<=maxSearchKeywordLength&&/^[\p{L}\p{N} .+#/_-]+$/u.test(word)&&/\p{L}/u.test(word)?word:null;
}

export function validateSearchKeywords(input){
  if(!Array.isArray(input)||input.length>maxSearchKeywords)throw Error("Можно добавить до "+maxSearchKeywords+" ключевых слов.");
  const found=new Map();
  for(const item of input){
    if(typeof item?.text!=="string"||typeof item.enabled!=="boolean")throw Error("У каждого слова должен быть текст и статус.");
    const word=normalizeSearchKeyword(item.text);
    if(!word)
      throw Error("Укажи название технологии или фразу до "+maxSearchKeywordLength+" символов.");
    const normalized=searchKeywordKey(word);
    if(found.has(normalized))throw Error("Ключевое слово «"+word+"» уже есть.");
    if(item.group!==undefined&&item.group!=="primary"&&item.group!=="secondary")
      throw Error("Выбери основной стек или дополнительные навыки.");
    found.set(normalized,{text:word,enabled:item.enabled,...(item.group?{group:item.group}:{})});
  }
  return [...found.values()];
}

const aliases=new Map([
  ["c#",/(?<![\p{L}\p{N}_])(?:[cс]\s*#|c[- ]?sharp)(?![\p{L}\p{N}_])/u],
  [".net",/(?<![\p{L}\p{N}_])(?:\.\s*net|dotnet|net (?:core|framework))(?![\p{L}\p{N}_])/u],
  ["asp.net",/(?<![\p{L}\p{N}_])asp\s*\.?\s*net(?![\p{L}\p{N}_])/u],
  ["entity framework",/(?<![\p{L}\p{N}_])(?:entity framework|ef\s*(?:core|6))(?![\p{L}\p{N}_])/u],
  ["go",/(?<![\p{L}\p{N}_])(?:golang|go)(?![\p{L}\p{N}_])/u],
  ["1с",/(?<![\p{L}\p{N}_])1[cс](?![\p{L}\p{N}_])/u],
  ["node.js",/(?<![\p{L}\p{N}_])node\.?js(?![\p{L}\p{N}_])/u]
]);

export function matchingSearchKeywords(text,keywords){
  if(!keywords?.length)return [];
  const value=searchKeywordKey(text);
  return keywords.filter(word=>{
    const normalized=searchKeywordKey(word);
    if(aliases.has(normalized))return aliases.get(normalized).test(value);
    const escaped=normalized.replace(/[.*+?^$\{\}()|[\]\\]/g,"\\$&");
    const pattern=new RegExp("(?<![\\p{L}\\p{N}_])"+escaped+"(?![\\p{L}\\p{N}_+#])","u");
    return pattern.test(value);
  });
}

export function extraSearchTerms(defaults,keywords){
  const existing=new Set(defaults.map(searchKeywordKey));
  return keywords.filter(word=>!existing.has(searchKeywordKey(word)));
}

export function enabledSearchKeywords(settings){
  return settings?.filter(item=>item.enabled).map(item=>item.text);
}

export function isDeveloperTitle(title){
  return !/преподавател|тренер|курс|обучени|стажировк[аи] для|вакансии|карьера|открытые позиции|карьер|тестиров|SDET|\bQA\b|департамент|отдел/i.test(title)&&
    /разработ|программист|developer|engineer|инженер|team.?lead|лидер|руководител/i.test(title);
}
