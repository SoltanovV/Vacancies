import {execFile} from "node:child_process";
import {db} from "./storage.mjs";
import {extractSkills} from "../lib/job-match.mjs";
import {primaryResumeKeywords,resumeKeywordItems} from "../lib/resume-keywords.mjs";

const cache = new Map();
const empty=(state)=>({state,skills:[],keywords:[]});

async function parseResume(key) {
  const file = db.prepare("SELECT content FROM files WHERE key=?").get(key);
  if (!file) return empty("unreadable");
  const text = await new Promise((resolve,reject)=>{
    const child = execFile("pdftotext",["-enc","UTF-8","-","-"],{timeout:10000,maxBuffer:4_000_000,windowsHide:true},
      (error,stdout)=>error?reject(error):resolve(stdout));
    child.stdin.on("error",reject);
    child.stdin.end(file.content);
  });
  const skills = extractSkills(text);
  return {state:skills.length?"ready":text.trim()?"no-skills":"unreadable",skills,keywords:primaryResumeKeywords(text)};
}

function resumeAnalysis(owner,profile) {
  const key=profile?.resumeKey;
  // Legacy imports may retain the file key of the original account.
  const prior=cache.get(owner);
  if (prior?.key===key) return prior.result;
  const result=parseResume(key).catch(()=>empty("unreadable"));
  cache.set(owner,{key,result});
  return result;
}

export function resumeMatch(owner,profile) {
  if(!profile?.resumeKey)return {state:"missing",skills:[]};
  return resumeAnalysis(owner,profile).then(({state,skills})=>({state,skills}));
}

export async function resumeSearchKeywords(owner,profile){
  if(!profile?.resumeKey)return {state:"missing",keywords:[]};
  const {state,keywords}=await resumeAnalysis(owner,profile);
  return {state,keywords};
}

export async function resumeKeywordDraft(owner,profile){
  if(!profile?.resumeKey)return {state:"missing",items:[]};
  const {state,keywords,skills}=await resumeAnalysis(owner,profile);
  return {state,items:resumeKeywordItems(keywords,skills)};
}
