import {extractSkills,stacks} from "./job-match.mjs";
import {isDeveloperTitle,maxSearchKeywords} from "./search-keywords.mjs";

const stackSkills=new Set(stacks.flat());

export function resumeKeywordItems(primary,skills){
  // Keep old languages out of the search and leave room for manual additions.
  const tools=skills.filter(skill=>!stackSkills.has(skill)).slice(0,Math.min(7,maxSearchKeywords-primary.length));
  return [
    ...primary.map(text=>({text,enabled:true,group:"primary"})),
    ...tools.map(text=>({text,enabled:true,group:"secondary"}))
  ];
}

const skillsHeading=/^(?:ключевые\s+)?(?:технические\s+навыки|навыки|технологии|стек(?:\s+технологий)?|языки\s+программирования|технический\s+стек|(?:technical|core|key)\s+skills|skills|(?:tech|technology)\s+stack|programming\s+languages)(?:\s*[:–—-]\s*|$)/i;
const sectionHeading=/^(?:опыт(?:\s+работы)?|образование|проекты|обо\s+мне|контакты|достижения|work\s+experience|experience|education|projects|about\s+me|contacts|certifications)\s*:?\s*$/i;

function coreSkills(line,skillsSection){
  const found=new Set(extractSkills(line));
  if(skillsSection && /(?:^|[,;/|])\s*Go\s*(?:[,;/|]|$)/i.test(line))found.add("Go");
  return found;
}

export function primaryResumeKeywords(text){
  const lines=text.normalize("NFKC").split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const evidence=stacks.map(()=>({title:0,weight:0,first:Infinity,terms:new Map()}));
  let skillsUntil=-1;
  let titleArea=true;

  for(const [index,line] of lines.entries()){
    const heading=skillsHeading.exec(line);
    const newSection=sectionHeading.test(line);
    if(heading||newSection)titleArea=false;
    if(heading)skillsUntil=index+8;
    else if(newSection)skillsUntil=-1;
    const body=heading?line.slice(heading[0].length):line;
    if(!body)continue;
    const inSkills=index<=skillsUntil;
    const inTitle=titleArea&&index<10&&isDeveloperTitle(body)&&body.length<=100;
    const points=inTitle?7:inSkills?4:1;
    const found=coreSkills(body,inSkills);
    for(const [stackIndex,words] of stacks.entries()){
      const skills=words.filter(word=>found.has(word));
      if(!skills.length)continue;
      const group=evidence[stackIndex];
      group.first=Math.min(group.first,index);
      if(inTitle)group.title+=points;
      group.weight+=points;
      for(const word of skills){
        const prior=group.terms.get(word);
        group.terms.set(word,{weight:(prior?.weight??0)+points,first:prior?.first??index});
      }
    }
  }

  const main=evidence.sort((a,b)=>b.title-a.title||b.weight-a.weight||a.first-b.first)[0];
  const terms=[...main.terms.entries()];
  const hasCoreEvidence=terms.some(([,term])=>term.weight>=4);
  return terms.filter(([,term])=>!hasCoreEvidence||term.weight>=2)
    .sort(([,a],[,b])=>b.weight-a.weight||a.first-b.first)
    .slice(0,5).map(([word])=>word);
}
