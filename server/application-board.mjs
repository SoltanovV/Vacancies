import {db} from "./storage.mjs";
import {groupVacancies} from "../lib/vacancy-records.mjs";
import {applicationRecordId,applicationSnapshot,findApplication,isApplicationStage} from "../lib/application-board.mjs";

const kind="manual-application";
export function getApplications(owner){
 return db.prepare("SELECT data FROM records WHERE owner=? AND kind=?").all(owner,kind).map(row=>JSON.parse(row.data));
}

export function changeApplication(owner,{id,stage,move},now=new Date().toISOString()){
 if(typeof id!=="string"||!/^[a-zA-Z0-9_-]{1,200}$/.test(id)||(stage!==null&&!isApplicationStage(stage)))
  return {status:400,error:"Недопустимый статус или идентификатор вакансии."};
 const key=owner+":"+applicationRecordId(id);
 if(stage===null){
  db.prepare("DELETE FROM records WHERE id=? AND owner=? AND kind=?").run(key,owner,kind);
 }else if(move===true){
  const current=db.prepare("SELECT data FROM records WHERE id=? AND owner=? AND kind=?").get(key,owner,kind);
  if(!current)return {status:404,error:"Отклик не найден."};
  const entry=JSON.parse(current.data);
  if(entry.stage!==stage)db.prepare("UPDATE records SET data=? WHERE id=? AND owner=? AND kind=?")
   .run(JSON.stringify({...entry,stage,updatedAt:now}),key,owner,kind);
 }else{
  if(stage!=="applied")return {status:400,error:"Новый отклик должен быть в статусе «Откликнулся»."};
  const entries=getApplications(owner);
  if(!entries.some(entry=>entry.job.id===id)){
   const records=db.prepare("SELECT data FROM records WHERE owner=? AND kind='job'").all(owner).map(row=>JSON.parse(row.data));
   const job=groupVacancies(records).find(job=>job.id===id||job.memberIds.includes(id));
   if(!job)return {status:404,error:"Вакансия не найдена."};
   if(!findApplication(entries,job)){
    const row={job:applicationSnapshot(job),stage,appliedAt:now,updatedAt:now};
    db.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,?,?) ON CONFLICT(id) DO NOTHING")
     .run(owner+":"+applicationRecordId(job.id),owner,kind,JSON.stringify(row));
   }
  }
 }
 return {status:200,entries:getApplications(owner)};
}
