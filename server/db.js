import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv } from 'node:crypto'

const env=process.env
export const prod=env.NODE_ENV==='production', port=Number(env.PORT||4380)
export const origin=prod ? env.PUBLIC_URL : 'http://localhost:'+port
const mailReady=!!env.FIREBASE_API_KEY || (!!env.MAIL_FROM && !!env.RESEND_API_KEY)
const relayReady=(!!env.CF_TURN_KEY_ID && !!env.CF_TURN_KEY_SECRET) || (!!env.TURN_SECRET && !!env.TURN_URLS && !!env.STUN_URL)
if(prod && (!/^https:\/\/[^/]+$/.test(origin||'') || !mailReady || !env.MEDIA_KEY || !relayReady)) throw Error('Set HTTPS origin, email delivery, media key and TURN configuration before launch.')
export const dir=resolve(env.DATA_DIR||'data')
mkdirSync(dir,{recursive:true,mode:0o700})
const keyfile=join(dir,'media.key')
if(!env.MEDIA_KEY && !existsSync(keyfile)) writeFileSync(keyfile,randomBytes(32),{mode:0o600,flag:'wx'})
const key=env.MEDIA_KEY ? Buffer.from(env.MEDIA_KEY,'hex') : readFileSync(keyfile)
if(key.length!==32) throw Error('MEDIA_KEY needs 32 bytes')
export function encrypt(bytes,id){
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv)
  c.setAAD(Buffer.from(id))
  return Buffer.concat([iv,c.update(bytes),c.final(),c.getAuthTag()])
}
export function decrypt(bytes,id){
  const c=createDecipheriv('aes-256-gcm',key,bytes.slice(0,12))
  c.setAAD(Buffer.from(id));c.setAuthTag(bytes.slice(-16))
  return Buffer.concat([c.update(bytes.slice(12,-16)),c.final()])
}
export const id=randomUUID, hash=str=>createHash('sha256').update(str).digest('hex'),day=86400000
export const db=new DatabaseSync(join(dir,'blink.sqlite'))
export const run=(s,...v)=>db.prepare(s).run(...v), one=(s,...v)=>db.prepare(s).get(...v), all=(s,...v)=>db.prepare(s).all(...v)
export function tx(fn){db.exec('BEGIN IMMEDIATE');try{const v=fn();db.exec('COMMIT');return v}catch(e){db.exec('ROLLBACK');throw e}}
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA secure_delete=ON;
PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, username TEXT UNIQUE, name TEXT, email TEXT UNIQUE, password TEXT,
 verified INTEGER DEFAULT 0, avatar TEXT DEFAULT '0,1,0,0', photo TEXT, presence INTEGER DEFAULT 0,
 discoverable INTEGER DEFAULT 0, created INTEGER, disabled INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY,u TEXT REFERENCES users ON DELETE CASCADE,expires INTEGER);
CREATE TABLE IF NOT EXISTS codes (token TEXT PRIMARY KEY,u TEXT REFERENCES users ON DELETE CASCADE,purpose TEXT,expires INTEGER, UNIQUE(u,purpose));
CREATE TABLE IF NOT EXISTS friends (a TEXT REFERENCES users ON DELETE CASCADE,b TEXT REFERENCES users ON DELETE CASCADE,accepted INTEGER DEFAULT 0,PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS blocks (a TEXT REFERENCES users ON DELETE CASCADE,b TEXT REFERENCES users ON DELETE CASCADE,PRIMARY KEY(a,b));
CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY,title TEXT,owner TEXT,ttl INTEGER DEFAULT 86400,created INTEGER,icon TEXT);
CREATE TABLE IF NOT EXISTS members (r TEXT REFERENCES rooms ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,wall TEXT DEFAULT 'midnight',seen INTEGER DEFAULT 0,delivered INTEGER DEFAULT 0,PRIMARY KEY(r,u));
CREATE INDEX IF NOT EXISTS foruser ON members(u);
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY,u TEXT REFERENCES users ON DELETE CASCADE,mime TEXT,created INTEGER,vault INTEGER DEFAULT 0,bytes BLOB);
CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY AUTOINCREMENT,r TEXT REFERENCES rooms ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,body TEXT,media TEXT,reply INTEGER,created INTEGER,expires INTEGER,edited INTEGER DEFAULT 0,seconds INTEGER DEFAULT 0,kind TEXT DEFAULT 'chat');
CREATE INDEX IF NOT EXISTS history ON messages(r,seq);
CREATE TABLE IF NOT EXISTS reactions (m INTEGER REFERENCES messages ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,emoji TEXT,PRIMARY KEY(m,u));
CREATE TABLE IF NOT EXISTS saved (m INTEGER REFERENCES messages ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,PRIMARY KEY(m,u));
CREATE TABLE IF NOT EXISTS opens (m INTEGER REFERENCES messages ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,until INTEGER,PRIMARY KEY(m,u));
CREATE TABLE IF NOT EXISTS stories (id TEXT PRIMARY KEY,u TEXT REFERENCES users ON DELETE CASCADE,media TEXT,caption TEXT,audience TEXT,created INTEGER,approved INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS viewers (s TEXT REFERENCES stories ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,PRIMARY KEY(s,u));
CREATE TABLE IF NOT EXISTS reports (id TEXT PRIMARY KEY,u TEXT REFERENCES users ON DELETE CASCADE,target TEXT REFERENCES users ON DELETE CASCADE,reason TEXT,subject TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS active_days (r TEXT REFERENCES rooms ON DELETE CASCADE,u TEXT REFERENCES users ON DELETE CASCADE,d INTEGER,PRIMARY KEY(r,u,d));
`)
if(!all('PRAGMA table_info(users)').some(c=>c.name==='firebase_id'))run('ALTER TABLE users ADD COLUMN firebase_id TEXT')
run('CREATE UNIQUE INDEX IF NOT EXISTS firebase_account ON users(firebase_id) WHERE firebase_id IS NOT NULL')
if(!all('PRAGMA table_info(media)').some(c=>c.name==='attached'))run('ALTER TABLE media ADD COLUMN attached INTEGER NOT NULL DEFAULT 0')
db.exec(`
CREATE TRIGGER IF NOT EXISTS link_message AFTER INSERT ON messages WHEN NEW.media IS NOT NULL
BEGIN UPDATE media SET attached=1 WHERE id=NEW.media; END;
CREATE TRIGGER IF NOT EXISTS link_story AFTER INSERT ON stories
BEGIN UPDATE media SET attached=1 WHERE id=NEW.media; END;
CREATE TRIGGER IF NOT EXISTS link_avatar AFTER UPDATE OF photo ON users WHEN NEW.photo IS NOT NULL
BEGIN UPDATE media SET attached=1 WHERE id=NEW.photo; END;
CREATE TRIGGER IF NOT EXISTS link_icon AFTER UPDATE OF icon ON rooms WHEN NEW.icon IS NOT NULL
BEGIN UPDATE media SET attached=1 WHERE id=NEW.icon; END;
CREATE INDEX IF NOT EXISTS shared_files ON messages(media);
CREATE INDEX IF NOT EXISTS posted_files ON stories(media);
`)
export function sweep(){
 const now=Date.now()
 run('DELETE FROM sessions WHERE expires<=?',now)
 run('DELETE FROM codes WHERE expires<=?',now)
 run('DELETE FROM stories WHERE created<=?',now-day)
 run('DELETE FROM messages WHERE expires>0 AND expires<=? AND NOT EXISTS (SELECT 1 FROM saved WHERE m=seq)',now)
 run('DELETE FROM rooms WHERE NOT EXISTS (SELECT 1 FROM members WHERE r=rooms.id)')
 run(`DELETE FROM media WHERE vault=0 AND (attached=1 OR created<?) AND NOT EXISTS(SELECT 1 FROM messages WHERE media=media.id)
 AND NOT EXISTS(SELECT 1 FROM stories WHERE media=media.id) AND NOT EXISTS(SELECT 1 FROM users WHERE photo=media.id)
 AND NOT EXISTS(SELECT 1 FROM rooms WHERE icon=media.id)`,now-3600000)
}
sweep()
setInterval(sweep,30000).unref()
