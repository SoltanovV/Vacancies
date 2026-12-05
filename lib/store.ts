import { runtime as local } from "../server/storage.mjs";
export const runtime=local as any;
export async function put(owner:string,kind:string,id:string,data:any){await runtime.DB.prepare("INSERT INTO records (id,owner,kind,data) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE records.owner=excluded.owner").bind(owner+":"+id,owner,kind,JSON.stringify(data)).run();}
export async function rows(owner:string,kind:string){return (await runtime.DB.prepare("SELECT data FROM records WHERE owner=? AND kind=?").bind(owner,kind).all()).results.map((r:any)=>JSON.parse(r.data));}
export async function get(owner:string,id:string){const r=await runtime.DB.prepare("SELECT data FROM records WHERE id=? AND owner=?").bind(owner+":"+id,owner).first();return r?JSON.parse(r.data):null;}
