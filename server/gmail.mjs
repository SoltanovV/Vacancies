import {db} from "./storage.mjs";

// Keep existing connections manageable after moving applications to employer sites.
db.exec(`CREATE TABLE IF NOT EXISTS gmail (owner TEXT PRIMARY KEY, token BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS oauth_states (state TEXT PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL);`);
export const connected=owner=>Boolean(db.prepare("SELECT 1 FROM gmail WHERE owner=?").get(owner));
export function disconnect(owner){
  db.prepare("DELETE FROM gmail WHERE owner=?").run(owner);
  db.prepare("DELETE FROM oauth_states WHERE owner=?").run(owner);
}
