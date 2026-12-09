import https from "node:https";
import {lookup} from "node:dns/promises";
import {rootCertificates} from "node:tls";
import {createGunzip} from "node:zlib";
import {pipeline} from "node:stream/promises";
import {Writable} from "node:stream";
import bankRoot from "./russian-trusted-root.crt";
import ipaddr from "ipaddr.js";

// https://gu-st.ru/content/lending/russian_trusted_root_ca_pem.crt
const bankHosts = new Set(["www.tbank.ru", "job.mtsbank.ru", "job.alfabank.ru"]);
const bankAuthorities = [...rootCertificates, bankRoot];
export async function fetchPublicPage(url:URL,contentType:string|string[]="text/html",signal?:AbortSignal){
  signal?.throwIfAborted();
  const addresses=await lookup(url.hostname,{all:true,family:4});
  signal?.throwIfAborted();
  if(!addresses.length||addresses.some(({address})=>ipaddr.parse(address).range()!=="unicast"))throw Error("Нужен сайт с публичным адресом.");
  // Connect directly to the checked address, keeping the original hostname for TLS.
  const address=addresses[0].address;
  return new Promise<{status:number;location?:string;html:string}>((resolve,reject)=>{
    const timeout=AbortSignal.timeout(20000);
    const request=https.get(url,{hostname:address,servername:url.hostname,agent:false,ca:bankHosts.has(url.hostname)?bankAuthorities:undefined,signal:signal?AbortSignal.any([signal,timeout]):timeout,
      headers:{host:url.host,"user-agent":"PersonalDotnetJobFinder/1.0","accept-encoding":"gzip"}},response=>{
      const status=response.statusCode||500;
      if(status>=300&&status<400){response.destroy();return resolve({status,location:response.headers.location,html:""});}
      const actualType=response.headers["content-type"]?.toLowerCase()??"";
      if(status!==200||![contentType].flat().some(type=>actualType.includes(type))){
        response.destroy();return reject(Object.assign(Error("Страница недоступна (HTTP "+status+")."),{httpStatus:status,pageUrl:url.href}));
      }
      const chunks:Buffer[]=[];
      let size=0;
      const sink=new Writable({write(chunk:Buffer,_encoding,done){
        size+=chunk.length;
        if(size>2500000)return done(Error("Страница слишком большая."));
        chunks.push(chunk);
        done();
      }});
      const encoding=response.headers["content-encoding"]?.toLowerCase();
      if(encoding && encoding!=="identity" && encoding!=="gzip"){
        response.destroy();
        return reject(Error("Сайт вернул неподдерживаемый формат сжатия."));
      }
      const body=encoding==="gzip"?pipeline(response,createGunzip(),sink):pipeline(response,sink);
      body.then(()=>resolve({status,html:Buffer.concat(chunks).toString("utf8")}),reject);
    });
    request.on("error",reject);
  });
}
