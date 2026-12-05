import {randomBytes,createHash,privateDecrypt,createDecipheriv,randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
import {db} from "./storage.mjs";
import {createAccount,normalize} from "./auth.mjs";
const [action,loginArg,envelope,keyFile]=process.argv.slice(2);
const login=normalize(loginArg);
function invite(){
  const origin=new URL(process.env.PUBLIC_ORIGIN).origin;
  const account=db.prepare("SELECT id FROM accounts WHERE login=?").get(login);
  if(action==="invite"&&account)throw Error("Этот логин уже существует. Для восстановления используйте reset.");
  if(action==="reset"&&!account)throw Error("Аккаунт не найден.");
  const owner=account?.id||createAccount(login,randomBytes(32).toString("base64url"));
  db.exec("CREATE TABLE IF NOT EXISTS invitations (digest TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL)");
  const token=randomBytes(32).toString("hex");
  db.exec("BEGIN IMMEDIATE");
  try{
    db.prepare("DELETE FROM invitations WHERE owner=?").run(owner);
    db.prepare("INSERT INTO invitations VALUES (?,?,?)").run(createHash("sha256").update(token).digest("hex"),owner,Date.now()+48*3600000);
    db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
  console.log(origin+"/activate#"+token);
}
function restore(){
  const a=db.prepare("SELECT id FROM accounts WHERE login=?").get(login);
  if(!a)throw Error("Сначала создайте аккаунт.");
  const f=JSON.parse(readFileSync(envelope,"utf8"));
  const key=privateDecrypt({key:readFileSync(keyFile),oaepHash:"sha256"},Buffer.from(f.key,"base64"));
  const dec=createDecipheriv("aes-256-gcm",key,Buffer.from(f.iv,"base64")),bytes=Buffer.from(f.sealed,"base64");
  dec.setAuthTag(bytes.subarray(-16));
  const data=JSON.parse(Buffer.concat([dec.update(bytes.subarray(0,-16)),dec.final()]));
  if(data.format!==1||!Array.isArray(data.records)||!Array.isArray(data.applications))throw Error("Неверный формат экспорта.");
  const owner=a.id;
  const records=data.records.filter(r=>!["scheduler-service","collector-lock"].includes(r.id.slice(data.owner.length+1)));
  const insert=db.prepare("INSERT INTO records VALUES (?,?,?,?)");
  db.exec("BEGIN IMMEDIATE");
  try{
    if(db.prepare("SELECT 1 FROM records WHERE owner=? LIMIT 1").get(owner))throw Error("Импорт доступен только в пустой кабинет.");
    for (const r of records){
      if(!r.id.startsWith(data.owner+":"))throw Error("Некорректный владелец записи.");
      const id=r.id.slice(data.owner.length+1),json=JSON.parse(r.data);
      if(r.kind==="profile"&&json.resumeKey){
        const pdf=Buffer.from(data.resume||"","base64");
        if(pdf.subarray(0,5).toString()!=="%PDF-")throw Error("В выгрузке отсутствует резюме.");
        json.resumeKey=owner+"/resume/"+randomUUID()+".pdf";
        db.prepare("INSERT INTO files VALUES (?,?)").run(json.resumeKey,pdf);
      }
      insert.run(owner+":"+id,owner,r.kind,JSON.stringify(json));
    }
    for(const r of data.applications)db.prepare("INSERT INTO applications VALUES (?,?,?,?,?,?,?,?)").run(r.id,owner,r.recipient,r.company,r.job_id,r.status,r.created_at,r.data);
    db.exec("COMMIT");
  }catch(e){db.exec("ROLLBACK");throw e;}
  console.log(JSON.stringify({jobs:records.filter(r=>r.kind==="job").length,sources:records.filter(r=>r.kind==="source").length,applications:data.applications.length,resume:!!data.resume}));
}
if(action==="invite"||action==="reset")invite();
else if(action==="restore")restore();
else throw Error("Команды: invite LOGIN, reset LOGIN, restore LOGIN ENVELOPE PRIVATE_KEY");
