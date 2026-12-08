import {DatabaseSync} from "node:sqlite";
import {mkdirSync, readFileSync} from "node:fs";
import {resolve} from "node:path";

process.umask(0o077);
const directory = resolve(process.env.DATA_DIR || "data");
mkdirSync(directory, {recursive:true, mode:0o700});
export const db = new DatabaseSync(resolve(directory, "workspace.sqlite"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=10000; PRAGMA foreign_keys=ON");
db.exec("BEGIN IMMEDIATE");
try {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'").get())
    db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, login TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL, mail_owner INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, failures INTEGER NOT NULL, until INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS files (key TEXT PRIMARY KEY, content BLOB NOT NULL);
    CREATE INDEX IF NOT EXISTS by_owner_kind ON records(owner,kind);
  `);
  if(!db.prepare("PRAGMA table_info(accounts)").all().some(column=>column.name==="email_verified_at"))
    db.exec("ALTER TABLE accounts ADD COLUMN email_verified_at INTEGER");
  db.exec("COMMIT");
} catch (error) { db.exec("ROLLBACK"); throw error; }

function prepared(sql, params = []) {
  const statement = db.prepare(sql);
  return {
    bind: (...values) => prepared(sql,values),
    first: () => statement.get(...params),
    all: () => ({results:statement.all(...params)}),
    run: () => ({meta:{changes:Number(statement.run(...params).changes)}})
  };
}
export const runtime = {
  ...process.env,
  DB: {prepare:prepared, batch(statements) {
    db.exec("BEGIN IMMEDIATE");
    try {const results=statements.map(s=>s.run());db.exec("COMMIT");return results;}
    catch(error){db.exec("ROLLBACK");throw error;}
  }},
  BUCKET: {
    put(key,buf){db.prepare("INSERT INTO files VALUES (?,?)").run(key,Buffer.from(buf));},
    delete(key){db.prepare("DELETE FROM files WHERE key=?").run(key);},
    get(key){const row=db.prepare("SELECT content FROM files WHERE key=?").get(key);return row?new Blob([row.content]):null;}
  }
};
