import {execFile} from "node:child_process";
import {db} from "./storage.mjs";
import {extractSkills} from "../lib/job-match.mjs";

const cache = new Map();

async function parseResume(key) {
  const file = db.prepare("SELECT content FROM files WHERE key=?").get(key);
  if (!file) return {state:"unreadable",skills:[]};
  const text = await new Promise((resolve,reject)=>{
    const child = execFile("pdftotext",["-enc","UTF-8","-","-"],{timeout:10000,maxBuffer:4_000_000,windowsHide:true},
      (error,stdout)=>error?reject(error):resolve(stdout));
    child.stdin.on("error",reject);
    child.stdin.end(file.content);
  });
  const skills = extractSkills(text);
  return {state:skills.length?"ready":text.trim()?"no-skills":"unreadable",skills};
}

export function resumeMatch(owner,profile) {
  const key=profile?.resumeKey;
  if (!key) return {state:"missing",skills:[]};
  // Legacy imports may retain the file key of the original account.
  const prior=cache.get(owner);
  if (prior?.key===key) return prior.result;
  const result=parseResume(key).catch(()=>({state:"unreadable",skills:[]}));
  cache.set(owner,{key,result});
  return result;
}
