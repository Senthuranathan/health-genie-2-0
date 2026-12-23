import { DatabaseSync } from 'node:sqlite';
import { mkdirSync,chmodSync } from 'node:fs';
import {dirname,resolve} from 'node:path';
export function openDatabase(file){
 if(file!==':memory:'){mkdirSync(dirname(resolve(file)),{recursive:true,mode:0o700});}
 const db=new DatabaseSync(file);if(file!==':memory:')chmodSync(file,0o600);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS member(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL,password_hash TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS invite(token_hash TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS session(token_hash TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS session_expiry ON session(expires);
 CREATE TABLE IF NOT EXISTS object(key TEXT PRIMARY KEY,value BLOB NOT NULL,metadata TEXT);
 CREATE TABLE IF NOT EXISTS attempt(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires INTEGER NOT NULL);`);
 return db;
}
export function recordsAdapter(db){return {
 async put(k,v,o){const bytes=typeof v==='string'?Buffer.from(v):Buffer.from(v);db.prepare('INSERT INTO object(key,value,metadata) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,metadata=excluded.metadata').run(k,bytes,o?.customMetadata?JSON.stringify(o.customMetadata):null);},
 async get(k){const r=db.prepare('SELECT value,metadata FROM object WHERE key=?').get(k);return r?{body:new Uint8Array(r.value),customMetadata:r.metadata?JSON.parse(r.metadata):undefined,json:()=>JSON.parse(Buffer.from(r.value).toString('utf8'))}:null;},
 async delete(k){db.prepare('DELETE FROM object WHERE key=?').run(k);},
 async list({prefix,limit=100}){const rows=db.prepare('SELECT key,metadata FROM object WHERE substr(key,1,?)=? ORDER BY key LIMIT ?').all(prefix.length,prefix,limit);return {objects:rows.map(r=>({key:r.key,customMetadata:r.metadata?JSON.parse(r.metadata):undefined}))};}
};}
