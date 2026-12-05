import {randomBytes,createHash,createCipheriv,createDecipheriv} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {db} from "./storage.mjs";
db.exec(`CREATE TABLE IF NOT EXISTS gmail (owner TEXT PRIMARY KEY, token BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL);`);
const keyPath=join(process.env.DATA_DIR||"data","mail.key");
function key(){
  try {return readFileSync(keyPath);}catch(e){if(e.code!=="ENOENT")throw e;}
  try {writeFileSync(keyPath,randomBytes(32),{mode:0o600,flag:"wx"});}catch(e){if(e.code!=="EEXIST")throw e;}
  return readFileSync(keyPath);
}
const hash=s=>createHash("sha256").update(s).digest("hex");
const scope="https://www.googleapis.com/auth/gmail.send";
export const available=()=>Boolean(process.env.GMAIL_CLIENT_ID&&process.env.GMAIL_CLIENT_SECRET);
export const connected=owner=>available()&&Boolean(db.prepare("SELECT 1 FROM gmail WHERE owner=?").get(owner));
export function disconnect(owner){db.prepare("DELETE FROM gmail WHERE owner=?").run(owner);db.prepare("DELETE FROM oauth_states WHERE owner=?").run(owner);}
export function begin(owner,origin){
  if(!available())throw Error("Администратор ещё не настроил OAuth-клиент Google.");
  const state=randomBytes(32).toString("base64url");
  db.prepare("DELETE FROM oauth_states WHERE expires<=? OR owner=?").run(Date.now(),owner);
  db.prepare("INSERT INTO oauth_states VALUES (?,?,?)").run(hash(state),owner,Date.now()+600000);
  const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search=new URLSearchParams({client_id:process.env.GMAIL_CLIENT_ID,redirect_uri:origin+"/gmail/callback",response_type:"code",scope,access_type:"offline",prompt:"consent",state}).toString();
  return url.href;
}
export async function finish(owner,url){
  const state=url.searchParams.get("state")||"";
  const consumed=db.prepare("DELETE FROM oauth_states WHERE state=? AND owner=? AND expires>?").run(hash(state),owner,Date.now());
  if(!consumed.changes||!url.searchParams.get("code"))throw Error("Подключение Gmail не завершено. Начните заново.");
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",signal:AbortSignal.timeout(12000),body:new URLSearchParams({client_id:process.env.GMAIL_CLIENT_ID,client_secret:process.env.GMAIL_CLIENT_SECRET,grant_type:"authorization_code",code:url.searchParams.get("code"),redirect_uri:url.origin+"/gmail/callback"})});
  const token=await response.json();
  if(!response.ok||!token.refresh_token||!token.scope?.split(" ").includes(scope))throw Error("Google не предоставил разрешение на отправку.");
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(),iv);
  cipher.setAAD(Buffer.from(owner));
  const body=Buffer.concat([cipher.update(token.refresh_token,"utf8"),cipher.final()]);
  db.prepare("INSERT OR REPLACE INTO gmail VALUES (?,?)").run(owner,Buffer.concat([iv,cipher.getAuthTag(),body]));
}
export function refreshToken(owner){
  const bytes=Buffer.from(db.prepare("SELECT token FROM gmail WHERE owner=?").get(owner).token);
  const dec=createDecipheriv("aes-256-gcm",key(),bytes.subarray(0,12));
  dec.setAAD(Buffer.from(owner));dec.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([dec.update(bytes.subarray(28)),dec.final()]).toString("utf8");
}
