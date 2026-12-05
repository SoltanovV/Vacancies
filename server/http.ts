import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {db} from "./storage.mjs";
import {sessionCookie,sessionFor,verify,setPassword} from "./auth.mjs";
import * as gmail from "./gmail.mjs";
import {GET,POST} from "../app/api/workspace/route";
import {tick} from "./scheduler";

const origin=new URL(process.env.PUBLIC_ORIGIN || "http://127.0.0.1:3086").origin;
const secure=origin.startsWith("https://");
if(!secure && !/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin))throw Error("Публичный адрес должен использовать HTTPS.");
const asset=(file:string)=>readFileSync(new URL("../public/"+file,import.meta.url));
const assets=new Map([["/app.js",["application/javascript",asset("app.js")]],["/app.css",["text/css",asset("app.css")]],["/favicon.svg",["image/svg+xml",asset("favicon.svg")]],["/activate.js",["application/javascript",Buffer.from('const token=location.hash.slice(1);history.replaceState(null,"","/activate");document.querySelector("[name=token]").value=token;')]]] as const);
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const doc=(title:string,body:string)=>'<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+' · Мой отклик</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/app.css"></head><body>'+body+'</body></html>';
const card=(title:string,body:string)=>doc(title,'<main class="auth-page"><section class="auth-card"><a class="auth-brand" href="/">мой отклик.</a><h1>'+title+'</h1>'+body+'</section></main>');
const input=(label:string,name:string,type:string,autocomplete:string,extra="")=>'<label>'+label+'<input required name="'+name+'" type="'+type+'" autocomplete="'+autocomplete+'" '+extra+'></label>';
const newPassword=input("Новый пароль","password","password","new-password",'minlength="12" maxlength="256"')+input("Повтори пароль","repeat","password","new-password",'minlength="12" maxlength="256"');
function login(error=""){return card("Вход в кабинет",(error?'<p role="alert">'+escape(error)+'</p>':'')+'<form method="post" action="/login">'+input("Логин","login","text","username")+input("Пароль","password","password","current-password")+'<button>Войти</button></form>');}
function accountPage(account:any){return card("Мой аккаунт",'<p>Логин <strong>'+escape(account.login)+'</strong></p><p><a href="/">Вернуться в кабинет</a></p><h2>Почта для откликов</h2>'+(gmail.connected(account.id)?'<p>Gmail подключён к этому кабинету.</p><form method="post" action="/gmail/disconnect"><button>Отключить Gmail</button></form>':gmail.available()?'<form method="post" action="/gmail/connect"><button>Подключить свой Gmail</button></form>':'<p>Для отправки писем администратору нужно настроить OAuth-клиент Google на сервере.</p>')+'<h2>Сменить пароль</h2><form method="post" action="/password">'+input("Текущий пароль","current","password","current-password")+newPassword+'<button>Сохранить пароль</button></form><form method="post" action="/logout"><button>Выйти</button></form>');}
async function body(req:any,max:number){
  const chunks=[];let size=0;
  for await (const chunk of req){size+=chunk.length;if(size>max)throw Object.assign(Error("Слишком большой запрос."),{status:413});chunks.push(chunk);}
  return Buffer.concat(chunks);
}
db.exec("CREATE TABLE IF NOT EXISTS invitations (digest TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL)");
const server=createServer(async(req,res)=>{
  const url=new URL(req.url||"/",origin);
  const {pathname}=url;
  const method=req.method;
  const html=(body:string,status=200)=>{res.writeHead(status,{"Content-Type":"text/html; charset=utf-8"});res.end(body);};
  const json=(data:any,status:number)=>{res.writeHead(status,{"Content-Type":"application/json"});res.end(JSON.stringify(data));};
  const go=(location:string)=>{res.writeHead(303,{Location:location});res.end();};
  res.setHeader("Cache-Control","private, no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  // Native same-origin POST forms need their Origin for the check below.
  res.setHeader("Referrer-Policy","same-origin");
  res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
  try{
    if(url.origin!==origin)return json({error:"Недопустимый адрес."},400);
    if(method==="GET"&&pathname==="/healthz"){db.prepare("SELECT 1").get();res.writeHead(200,{"Content-Type":"text/plain"});res.end(process.env.RELEASE_SHA||"ready");return;}
    if(method==="POST"&&req.headers.origin!==origin)return json({error:"Недопустимый источник запроса."},403);
    if(method==="GET"&&assets.has(pathname as any)){
      const [type,data]=assets.get(pathname as any)!;res.writeHead(200,{"Content-Type":type as string});res.end(data);return;
    }
    const account=sessionFor(req.headers.cookie);
    if(method==="GET"&&pathname==="/login")return account?go("/"):html(login());
    if(method==="GET"&&pathname==="/activate")return html(card("Создай пароль",'<form method="post" action="/activate"><input type="hidden" name="token">'+newPassword+'<button>Активировать кабинет</button></form><script src="/activate.js"></script>'));
    const ip=String(req.headers["x-real-ip"]||req.socket.remoteAddress||"");
    if(method==="POST"&&(pathname==="/activate"||pathname==="/login"||pathname==="/password")){
      const form=new URLSearchParams((await body(req,4096)).toString());
      const pass=form.get("password")||"";
      if(pathname==="/login"){
        const found=await verify(form.get("login"),pass,ip);
        if(!found)return html(login("Неверный логин или пароль."),401);
        res.setHeader("Set-Cookie",sessionCookie(found.id,secure));return go("/");
      }
      if(pass!==form.get("repeat"))throw Error("Пароли не совпадают.");
      let owner:string;
      if(pathname==="/activate"){
        const token=createHash("sha256").update(form.get("token")||"").digest("hex");
        const invite=db.prepare("SELECT owner FROM invitations WHERE digest=? AND expires>?").get(token,Date.now());
        if(!invite)throw Error("Ссылка уже использована или срок её действия истёк.");
        owner=String(invite.owner);
      }else{
        if(!account)return go("/login");
        if(!await verify(account.login,form.get("current"),ip))throw Error("Текущий пароль неверен.");
        owner=account.id;
      }
      db.exec("BEGIN IMMEDIATE");
      try{setPassword(owner,pass);db.prepare("DELETE FROM invitations WHERE owner=?").run(owner);db.exec("COMMIT");}
      catch(error){db.exec("ROLLBACK");throw error;}
      res.setHeader("Set-Cookie",sessionCookie(owner,secure));return go("/account");
    }
    if(!account)return pathname.startsWith("/api/")?json({error:"Войдите в личный кабинет."},401):go("/login");
    if(method==="POST"&&pathname==="/logout"){db.prepare("DELETE FROM sessions WHERE digest=?").run(account.digest);res.setHeader("Set-Cookie",sessionCookie(null,secure));return go("/login");}
    if(method==="GET"&&pathname==="/account")return html(accountPage(account));
    if(method==="POST"&&pathname==="/gmail/connect")return go(gmail.begin(account.id,origin));
    if(method==="GET"&&pathname==="/gmail/callback"){await gmail.finish(account.id,url);return go("/account");}
    if(method==="POST"&&pathname==="/gmail/disconnect"){gmail.disconnect(account.id);return go("/account");}
    if(method==="GET"&&pathname==="/")return html(doc("Кабинет",'<div id="root"></div><script src="/app.js" defer></script>'));
    if(pathname==="/api/workspace"&&(method==="GET"||method==="POST")){
      const user={userId:String(account.id)};
      const response=method==="GET"?await GET(user):await POST(new Request(url,{method,headers:{"origin":origin,"content-type":String(req.headers["content-type"]||"")},body:await body(req,8000000)}),user);
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    json({error:"Страница не найдена."},404);
  }catch(error:any){
    if(res.headersSent){res.end();return;}
    const message=error.message||"Не удалось выполнить запрос.";
    html(card("Не удалось выполнить действие",'<p>'+escape(message)+'</p><p><a href="/account">В личный кабинет</a></p>'),error.status||400);
  }
}).listen(Number(process.env.PORT||3086),"127.0.0.1",()=>{
  console.log("Личный кабинет запущен на локальном порту.");
  if(process.env.DISABLE_SCHEDULER!=="1"){void tick();setInterval(()=>void tick(),60000);}
});

process.once("SIGTERM",()=>{
  server.close(()=>{db.close();process.exit(0);});
  setTimeout(()=>process.exit(0),8000).unref();
});
