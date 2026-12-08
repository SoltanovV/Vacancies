import {createHash,createHmac,randomBytes,randomInt,randomUUID,timingSafeEqual} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {normalize,createAccount} from "./auth.mjs";
import {db} from "./storage.mjs";

const minute=60_000;
const codeLifetime=10*minute;
const challengeLifetime=60*minute;
const invalidCode="Код неверный или срок его действия истёк. Запросите новый код.";
const badRequest=(message,status=400)=>Object.assign(Error(message),{status});

db.exec("CREATE TABLE IF NOT EXISTS registration_challenges (id TEXT PRIMARY KEY,email TEXT NOT NULL,digest BLOB,expires INTEGER NOT NULL,next_send INTEGER NOT NULL,created INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0)");
db.exec("CREATE INDEX IF NOT EXISTS registration_email ON registration_challenges(email)");
let secret;
function codeDigest(id,code){
  if(!secret){
    const path=join(process.env.DATA_DIR||"data","registration.key");
    try{writeFileSync(path,randomBytes(32),{flag:"wx",mode:0o600});}
    catch(error){if(error.code!=="EEXIST")throw error;}
    secret=readFileSync(path);
  }
  return createHmac("sha256",secret).update(id+":"+code).digest();
}

export function pendingRegistration(id,now=Date.now()){
  return db.prepare("SELECT email FROM registration_challenges WHERE id=? AND created>?").get(id,now-challengeLifetime);
}

export async function requestRegistrationCode({email,id,ip},deliver,now=Date.now()){
  const pending=id && pendingRegistration(id,now);
  if(id && !pending)throw badRequest("Начните регистрацию заново.");
  const address=pending?.email ?? normalize(email);
  if(address.length>120 || !/^[a-z0-9][a-z0-9._+-]*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(address))
    throw badRequest("Введите корректный адрес электронной почты.");
  const challenge=id || randomUUID();
  const code=String(randomInt(1_000_000)).padStart(6,"0");
  const existing=db.prepare("SELECT 1 FROM accounts WHERE login=?").get(address);
  const digest=existing ? null : codeDigest(challenge,code);
  const key=value=>createHash("sha256").update(value).digest("hex");
  const limits=[["registration/all",60],["registration/ip/"+key(ip),10],["registration/email/"+key(address),5]];
  db.exec("BEGIN IMMEDIATE");
  try{
    db.prepare("DELETE FROM registration_challenges WHERE created<=?").run(now-challengeLifetime);
    db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
    if(db.prepare("SELECT 1 FROM registration_challenges WHERE id=? AND (next_send>? OR attempts>=6)").get(challenge,now) ||
      limits.some(([key,max])=>(db.prepare("SELECT failures FROM attempts WHERE key=?").get(key)?.failures||0)>=max))
      throw badRequest("Слишком много попыток. Попробуйте позже.",429);
    for(const [key] of limits)
      db.prepare("INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET failures=failures+1").run(key,now+challengeLifetime);
    db.prepare("INSERT INTO registration_challenges(id,email,digest,expires,next_send,created) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,next_send=excluded.next_send")
      .run(challenge,address,digest,now+codeLifetime,now+minute,now);
    db.exec("COMMIT");
  }catch(error){db.exec("ROLLBACK");throw error;}
  if(!existing){
    try{await deliver(address,code);}
    catch{
      db.prepare("UPDATE registration_challenges SET expires=0 WHERE id=? AND digest=?").run(challenge,digest);
      throw badRequest("Не удалось отправить письмо. Попробуйте позже.",503);
    }
  }
  return {id:challenge,email:address};
}

export function confirmRegistration(id,code,password,now=Date.now()){
  if(!/^\d{6}$/.test(code))throw badRequest("Введите шестизначный код из письма.");
  const pending=db.prepare("UPDATE registration_challenges SET attempts=attempts+1 WHERE id=? AND expires>? AND attempts<6 RETURNING email,digest").get(id,now);
  if(!pending?.digest || !timingSafeEqual(Buffer.from(pending.digest),codeDigest(id,code)))throw badRequest(invalidCode);
  db.exec("BEGIN IMMEDIATE");
  try{
    const consumed=db.prepare("DELETE FROM registration_challenges WHERE id=? AND digest=? AND expires>?").run(id,pending.digest,now);
    if(!consumed.changes || db.prepare("SELECT 1 FROM accounts WHERE login=?").get(pending.email))throw badRequest(invalidCode);
    const owner=createAccount(pending.email,password,{verifiedEmail:true});
    db.prepare("DELETE FROM registration_challenges WHERE email=?").run(pending.email);
    db.exec("COMMIT");
    return owner;
  }catch(error){db.exec("ROLLBACK");throw error;}
}

