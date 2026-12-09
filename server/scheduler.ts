import {db} from "./storage.mjs";
import {get,put} from "../lib/store";
import {dueSlot,defaultSchedule} from "../lib/schedule";
import {runCollection} from "../lib/collector";
import {checkSavedVacancies} from "../lib/vacancy-availability";

let checking=false;
export async function tick(now=new Date()){
  if(checking)return;
  checking=true;
  try{
    for(const {id} of db.prepare("SELECT id FROM accounts").all()){
      try{
        const owner=String(id);
        await put(owner,"system","scheduler-service",{connected:true,lastHeartbeat:now.toISOString()});
        const config={...defaultSchedule,...await get(owner,"search-schedule")};
        if(config.enabled)await checkSavedVacancies(owner,now.getTime());
        const slot=dueSlot(config,now);
        if(!slot)continue;
        const result=await runCollection(owner,"schedule");
        if(!result.ok)continue;
        const current=await get(owner,"search-schedule")||{};
        if(current.revision===config.revision)await put(owner,"settings","search-schedule",{...config,...current,lastSlot:slot,lastScheduledAt:new Date().toISOString()});
      }catch{console.error("Не удалось выполнить запланированный поиск. Следующая проверка через минуту.");}
    }
  }finally{checking=false;}
}
