import https from "node:https";
import {lookup} from "node:dns/promises";
import ipaddr from "ipaddr.js";

export async function fetchPublicPage(url:URL){
  const addresses=await lookup(url.hostname,{all:true,family:4});
  if(!addresses.length||addresses.some(({address})=>ipaddr.parse(address).range()!=="unicast"))throw Error("Нужен сайт с публичным адресом.");
  // Connect directly to the checked address, keeping the original hostname for TLS.
  const address=addresses[0].address;
  return new Promise<{status:number;location?:string;html:string}>((resolve,reject)=>{
    const request=https.get(url,{hostname:address,servername:url.hostname,agent:false,signal:AbortSignal.timeout(12000),
      headers:{host:url.host,"user-agent":"PersonalDotnetJobFinder/1.0","accept-encoding":"identity"}},response=>{
      const status=response.statusCode||500;
      if(status>=300&&status<400){response.destroy();return resolve({status,location:response.headers.location,html:""});}
      if(status!==200||!response.headers["content-type"]?.includes("text/html")){
        response.destroy();return reject(Error("Страница недоступна (HTTP "+status+")."));
      }
      const chunks:Buffer[]=[];let size=0;
      response.on("error",reject);
      response.on("data",chunk=>{
        size+=chunk.length;
        if(size>1500000){response.destroy();reject(Error("Страница слишком большая."));}
        else chunks.push(chunk);
      });
      response.on("end",()=>resolve({status,html:Buffer.concat(chunks).toString("utf8")}));
    });
    request.on("error",reject);
  });
}
