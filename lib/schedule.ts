export type SearchSchedule={enabled:boolean;frequency:"daily"|"weekdays"|"interval";hour:number;interval:number;timezone:string;lastSlot?:string;lastHeartbeat?:string;connected?:boolean;automationId?:string};
export const defaultSchedule:SearchSchedule={enabled:true,frequency:"daily",hour:9,interval:6,timezone:"Europe/Kaliningrad"};
export function validateSchedule(b:any):SearchSchedule{
 if(!["daily","weekdays","interval"].includes(b.frequency))throw Error("Выберите периодичность поиска.");
 if(!Number.isInteger(b.hour)||b.hour<0||b.hour>23)throw Error("Выберите час от 0 до 23.");
 if(![1,3,6,12].includes(b.interval))throw Error("Выберите интервал: 1, 3, 6 или 12 часов.");
 if(!["Europe/Kaliningrad","Europe/Moscow","Asia/Yekaterinburg","Asia/Novosibirsk","Asia/Vladivostok"].includes(b.timezone))throw Error("Выберите часовой пояс из списка.");
 return {enabled:b.enabled===true,frequency:b.frequency,hour:b.hour,interval:b.interval,timezone:b.timezone};
}
export function dueSlot(config:SearchSchedule,now=new Date()):string|null{
 if(!config.enabled)return null;
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:config.timezone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23",weekday:"short"}).formatToParts(now);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));const day=`${p.year}-${p.month}-${p.day}`,hour=Number(p.hour);
 if(config.frequency==="weekdays"&&["Sat","Sun"].includes(p.weekday))return null;
 if(config.frequency!=="interval"&&hour<config.hour)return null;
 const slot=config.frequency==="interval"?`${day}/${Math.floor(hour/config.interval)*config.interval}`:day;
 return slot===config.lastSlot?null:slot;
}
