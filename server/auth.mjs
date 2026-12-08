import {randomBytes,randomUUID,scrypt,scryptSync,timingSafeEqual,createHash} from "node:crypto";
import {promisify} from "node:util";
import {db} from "./storage.mjs";
const derive=promisify(scrypt);
const cost={N:65536,r:8,p:1,maxmem:96*1024*1024};
const sessionAge=7*86400;
const digest=value=>createHash("sha256").update(value).digest("hex");
export const normalize=login=>String(login||"").trim().toLowerCase();
function passwordFields(password) {
  if (typeof password!=="string"||password.length<12||Buffer.byteLength(password)>256) throw Error("Пароль должен содержать минимум 12 символов и занимать до 256 байт.");
  const salt=randomBytes(16).toString("hex");
  const hash=scryptSync(password,salt,64,cost).toString("hex");
  return {salt,hash};
}
export function setPassword(id,password) {
  const {salt,hash}=passwordFields(password);
  db.prepare("UPDATE accounts SET salt=?,hash=? WHERE id=?").run(salt,hash,id);
  db.prepare("DELETE FROM sessions WHERE owner=?").run(id);
}
export function createAccount(login,password,{verifiedEmail=false}={}) {
  login=normalize(login);
  if(!/^[a-z0-9][a-z0-9@._+-]{1,119}$/.test(login))throw Error("Логин должен содержать от 2 до 120 латинских букв, цифр или знаков @ . _ + -.");
  const id=randomUUID();
  const {salt,hash}=passwordFields(password);
  db.prepare("INSERT INTO accounts(id,login,salt,hash,mail_owner,email_verified_at) VALUES (?,?,?,?,(SELECT ? AND COUNT(*)=0 FROM accounts),?)")
    .run(id,login,salt,hash,Number(!verifiedEmail),verifiedEmail?Date.now():null);
  return id;
}
const dummySalt=randomBytes(16).toString("hex");
const dummyHash=randomBytes(64);
let inFlight=0;
export async function verify(login,password,ip){
  if(typeof password!=="string"||Buffer.byteLength(password)>256)return null;
  const now=Date.now();
  db.prepare("DELETE FROM attempts WHERE until<=?").run(now);
  const keys=["ip/"+digest(ip),"name/"+digest(normalize(login))];
  if(inFlight>=2||keys.some(k=>(db.prepare("SELECT failures FROM attempts WHERE key=?").get(k)?.failures||0)>=10)) throw Object.assign(Error("Слишком много попыток. Попробуйте позже."),{status:429});
  const account=db.prepare("SELECT * FROM accounts WHERE login=?").get(normalize(login));
  inFlight++;
  try {
    const bytes=await derive(password,account?.salt||dummySalt,64,cost);
    if(!timingSafeEqual(bytes,account?Buffer.from(account.hash,"hex"):dummyHash)||!account) {
      for(const k of keys)db.prepare("INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET failures=failures+1").run(k,now+15*60000);
      return null;
    }
    db.prepare("DELETE FROM attempts WHERE key=?").run(keys[1]);return account;
  } finally {inFlight--;}
}
export function sessionFor(cookie=""){
  const token=/(?:^|;\s*)otklik_session=([\da-f]{64})(?:;|$)/.exec(cookie)?.[1];
  if(!token)return null;
  return db.prepare("SELECT a.id,a.login,a.mail_owner,s.digest FROM sessions s JOIN accounts a ON a.id=s.owner WHERE s.digest=? AND s.expires>?").get(digest(token),Date.now()) || null;
}
export function sessionCookie(id,secure=true){
  const token=randomBytes(32).toString("hex");
  db.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
  if(id)db.prepare("INSERT INTO sessions VALUES (?,?,?)").run(digest(token),id,Date.now()+sessionAge*1000);
  return "otklik_session="+(id?token:"")+"; Path=/; HttpOnly; SameSite=Lax; Max-Age="+(id?sessionAge:0)+(secure?"; Secure":"");
}
