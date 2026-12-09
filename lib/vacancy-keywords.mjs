import {extractSkillMentions} from "./job-match.mjs";
import {matchingSearchKeywords,normalizeSearchKeyword,searchKeywordKey} from "./search-keywords.mjs";

export function vacancyKeywordSuggestions(jobs){
  const suggestions=new Map();
  for(const job of jobs){
    if(job.status==="hidden"||job.availability==="closed")continue;
    const words=new Map();
    const add=value=>{
      const text=normalizeSearchKeyword(value);
      if(text&&!words.has(searchKeywordKey(text)))words.set(searchKeywordKey(text),text);
    };
    const description=[job.title,job.description].filter(Boolean).join(" ");
    for(const {label,mention} of extractSkillMentions(description)){
      const match=matchingSearchKeywords(mention,[label]).length?label:mention;
      add(match);
    }
    for(const tag of job.tags??[])add(tag);
    for(const [key,text] of words){
      const item=suggestions.get(key);
      if(item)item.count++;
      else suggestions.set(key,{text,count:1});
    }
  }
  return [...suggestions.values()].sort((a,b)=>b.count-a.count||a.text.localeCompare(b.text,"ru"));
}
