import {statfsSync} from 'node:fs'
import {one,run,all,tx,id,day,encrypt,decrypt,prod,dir} from './db.js'
import {check,str,ice,matches} from './auth.js'
import {validate} from './validation.js'

const person='id,name,username,avatar,photo,presence'
const whenLive='(expires=0 OR expires>? OR EXISTS(SELECT 1 FROM saved WHERE m=seq))'
export const member=(r,u)=>one('SELECT * FROM members WHERE r=? AND u=?',r,u)
export const people=r=>all('SELECT u FROM members WHERE r=?',r).map(x=>x.u)
export const friends=u=>all('SELECT CASE WHEN a=? THEN b ELSE a END AS uid FROM friends WHERE accepted=1 AND (a=? OR b=?)',u,u,u).map(x=>x.uid)
const blocked=(a,b)=>one('SELECT 1 FROM blocks WHERE (a=? AND b=?) OR (a=? AND b=?)',a,b,b,a)
const linked=(u,v)=>one('SELECT * FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)',u,v,v,u)
const publicUser=u=>one('SELECT '+person+' FROM users WHERE id=? AND disabled=0',u)
const owner=(u,m)=>one('SELECT id,mime,vault,created FROM media WHERE u=? AND id=?',u,m||'')
function audience(u,s){
 if(!s || s.created<=Date.now()-day) return false
 if(s.u===u)return true
 if(blocked(u,s.u)||!publicUser(s.u))return false
 if(s.audience==='discover')return !!s.approved
 return !!linked(u,s.u)?.accepted && (s.audience==='friends'|| (s.audience.startsWith('[')&&JSON.parse(s.audience).includes(u)))
}
function stories(u,feed=false){
 const list=all('SELECT stories.*,mime FROM stories JOIN media ON stories.media=media.id WHERE stories.created>? '+(feed?"AND audience='discover' AND approved=1":"AND (stories.u=? OR audience!='discover')")+' ORDER BY stories.created DESC',Date.now()-day,...(feed?[]:[u]))
 return list.filter(s=>audience(u,s)).slice(0,100).map(s=>({...s,audience:s.audience.startsWith('[')?'custom':s.audience,author:s.audience==='discover'&&!linked(u,s.u)&&u!==s.u?{...publicUser(s.u),photo:null}:publicUser(s.u),
 viewed:!!one('SELECT 1 FROM viewers WHERE s=? AND u=?',s.id,u),
 viewers:s.u===u?all('SELECT u FROM viewers WHERE s=?',s.id).filter(x=>!blocked(u,x.u)).map(x=>publicUser(x.u)).filter(Boolean):undefined}))
}
function streak(r){
 const days=all('SELECT d FROM active_days WHERE r=? GROUP BY d HAVING count(*)>=2 ORDER BY d DESC',r)
 let i=0
 if(days[0]?.d>=Math.floor(Date.now()/day)-1) while(days[i]?.d===days[0].d-i)i++
 return i
}
function getState(me,online){
 const u=me.id,fl=friends(u),byId=v=>{
  const p=publicUser(v)
  if(!p||blocked(u,v))return null
  return {...p,online:!!p.presence&&fl.includes(v)&&online(v)}
 }
 const rooms=all('SELECT rooms.*,members.wall,members.seen FROM rooms JOIN members ON rooms.id=members.r WHERE members.u=?',u)
 for(const r of rooms){
   r.members=people(r.id).map(byId).filter(Boolean)
   r.last=one('SELECT seq,u,created,media IS NOT NULL AS file,kind FROM messages WHERE r=? AND '+whenLive+' ORDER BY seq DESC LIMIT 1',r.id,Date.now())
   r.receipts=all('SELECT u,delivered,seen FROM members WHERE r=? AND u!=?',r.id,u)
   r.unread=one('SELECT count(*) n FROM messages WHERE r=? AND u!=? AND seq>? AND '+whenLive,r.id,u,r.seen,Date.now()).n
   r.streak=r.title?0:streak(r.id)
 }
 rooms.sort((a,b)=>(b.last?.created||b.created)-(a.last?.created||a.created))
 const requests=all('SELECT a FROM friends WHERE b=? AND accepted=0',u).map(x=>byId(x.a)).filter(Boolean)
 const sent=all('SELECT b FROM friends WHERE a=? AND accepted=0',u).map(x=>byId(x.b)).filter(Boolean)
 const suggest=[...new Set(fl.flatMap(v=>friends(v)))].filter(v=>v!==u&&!linked(u,v)).map(byId).filter(v=>v&&one('SELECT discoverable FROM users WHERE id=?',v.id)?.discoverable).slice(0,10).map(v=>({...v,photo:null}))
 return {me:{...publicUser(u),email:me.email,verified:me.verified,discoverable:me.discoverable},local:!prod,rooms,requests,sent,suggest,stories:stories(u),friends:fl.map(byId).filter(Boolean),blocked:all('SELECT b FROM blocks WHERE a=?',u).map(x=>publicUser(x.b)).filter(Boolean)}
}
function history(u,r,before){
 check(member(r,u))
 const messages=all('SELECT messages.*,mime FROM messages LEFT JOIN media ON messages.media=media.id WHERE r=? AND seq<? AND '+whenLive+' ORDER BY seq DESC LIMIT 80',r,Number(before)||Number.MAX_SAFE_INTEGER,Date.now()).reverse()
 return messages.map(m=>{
  const timed=m.seconds&&m.u!==u
  const opened=timed&&one('SELECT until FROM opens WHERE m=? AND u=?',m.seq,u)
  return {...m,media:timed?null:m.media,body:timed?'':m.body,opened:!!opened,author:publicUser(m.u),
    saved:all('SELECT u FROM saved WHERE m=?',m.seq).map(x=>x.u),reactions:all('SELECT u,emoji FROM reactions WHERE m=?',m.seq)}
 })
}
export function sendMessage(u,r,body,media=null,reply=null,seconds=0,kind='chat'){
 const room=one('SELECT * FROM rooms WHERE id=?',r)
 check(room&&member(r,u))
 if(reply)check(one('SELECT 1 FROM messages WHERE r=? AND seq=? AND '+whenLive,r,reply,Date.now()))
 const now=Date.now(),ttl=kind==='location'?900:room.ttl
 const seq=run('INSERT INTO messages(r,u,body,media,reply,created,expires,seconds,kind) VALUES(?,?,?,?,?,?,?,?,?)',r,u,body,media,reply,now,ttl?now+ttl*1000:0,seconds,kind).lastInsertRowid
 if(kind==='chat')run('INSERT OR IGNORE INTO active_days VALUES(?,?,?)',r,u,Math.floor(now/day))
 return seq
}
function depart(r,u){
 run('DELETE FROM members WHERE r=? AND u=?',r,u)
 run('DELETE FROM messages WHERE r=? AND u=?',r,u)
 run('DELETE FROM reactions WHERE u=? AND m IN (SELECT seq FROM messages WHERE r=?)',u,r)
 run('DELETE FROM saved WHERE u=? AND m IN (SELECT seq FROM messages WHERE r=?)',u,r)
 run('UPDATE rooms SET owner=?,icon=NULL WHERE id=? AND owner=?',people(r)[0]||null,r,u)
}
function disconnect(u,v,block){
 run('DELETE FROM friends WHERE (a=? AND b=?) OR (a=? AND b=?)',u,v,v,u)
 for(const {id:r,title} of all('SELECT * FROM rooms WHERE id IN(SELECT r FROM members WHERE u=? INTERSECT SELECT r FROM members WHERE u=?)',u,v)){
   if(!title)run('DELETE FROM rooms WHERE id=?',r)
   else if(block)depart(r,u)
 }
 if(block)run('INSERT OR IGNORE INTO blocks VALUES(?,?)',u,v)
}
export function upload(u,bytes,type){
 const mime=type.split(';')[0].trim(),head=bytes.subarray(0,64),hex=head.toString('hex')
 const ok={'image/png':hex.startsWith('89504e470d0a1a0a0000000d49484452'),'image/jpeg':hex.startsWith('ffd8ff'),
 'image/webp':hex.startsWith('52494646')&&head.toString('ascii',8,12)==='WEBP','video/webm':hex.startsWith('1a45dfa3'),
 'audio/webm':hex.startsWith('1a45dfa3'),'audio/ogg':hex.startsWith('4f676753'),
 'video/mp4':head.toString('ascii',4,8)==='ftyp','audio/mp4':head.toString('ascii',4,8)==='ftyp'}
 check(Object.hasOwn(ok,mime)&&ok[mime]&&validate(bytes,mime),'Choose a valid JPG, PNG, WebP, MP4, WebM or Ogg file.',415)
 check(one('SELECT coalesce(sum(length(bytes)),0) n FROM media WHERE u=?',u).n+bytes.length<=512*1024*1024,'Storage full. Remove some saved files.',413)
 const disk=statfsSync(dir)
 const cap=Number(process.env.MEDIA_BUDGET_MB||0)*1024*1024
 check(disk.bavail*disk.bsize>bytes.length*3+64*1024*1024,'Storage is low. Contact the site operator.',507)
 if(cap>0)check(one('SELECT coalesce(sum(length(bytes)),0) n FROM media').n+bytes.length<=cap,'The server media limit has been reached.',507)
 const m=id()
 run('INSERT INTO media(id,u,mime,created,vault,bytes) VALUES(?,?,?,?,0,?)',m,u,mime,Date.now(),encrypt(bytes,m))
 return {id:m,mime}
}
export function download(u,m){
 const row=one('SELECT u,mime,vault,created,attached FROM media WHERE id=?',m)
 check(row,'File unavailable',404)
 const allow=row.u===u && (row.vault || (!row.attached&&row.created>Date.now()-3600000)) ||
  one('SELECT id FROM users WHERE photo=? AND id=?',m,u) ||
  (one('SELECT id FROM users WHERE photo=?',m)&& !blocked(u,row.u) && (linked(u,row.u)||one('SELECT r FROM members WHERE u=? INTERSECT SELECT r FROM members WHERE u=?',u,row.u))) ||
  one('SELECT 1 FROM rooms JOIN members ON rooms.id=members.r WHERE icon=? AND members.u=?',m,u) ||
  one('SELECT 1 FROM messages JOIN members ON messages.r=members.r WHERE media=? AND members.u=? AND (messages.u=? OR seconds=0 OR EXISTS(SELECT 1 FROM opens WHERE m=seq AND u=? AND until>?)) AND '+whenLive,m,u,u,u,Date.now(),Date.now()) ||
  all('SELECT * FROM stories WHERE media=?',m).some(s=>audience(u,s))
 check(allow,'File unavailable',404)
 return {mime:row.mime,bytes:decrypt(one('SELECT bytes FROM media WHERE id=?',m).bytes,m)}
}

export async function social(op,b,me,rt){
 const u=me.id,v=b.user||'',r=b.room||'',m=Number(b.seq)||0
 const notify=(ids,kind='sync',extra={})=>rt.emit([...new Set(ids)],{kind,...extra})
 const refresh=()=>notify(people(r),'sync',{room:r})
 const own=(file,image=false)=>{
   const o=owner(u,file)
   check(o&&(!image||o.mime.startsWith('image/')),'File unavailable',400)
   return o
 }
 switch(op){
 case 'state':return getState(me,rt.online)
 case 'ice':return ice(u)
 case 'search':{
  const q=str(b.q,24).toLowerCase().replace(/^@/,'')
  if(q.length<3)return []
  return all('SELECT '+person+' FROM users WHERE disabled=0 AND id!=? AND (username=? OR (discoverable=1 AND (instr(username,?)=1 OR instr(lower(name),?)=1))) LIMIT 25',u,q,q,q).filter(p=>!blocked(u,p.id)).map(p=>({...p,photo:linked(u,p.id)?p.photo:null}))
 }
 case 'profile':{
  check(/^([0-5],){3}[0-5]$/.test(b.avatar),'Invalid avatar.',400)
  if(b.photo) own(b.photo,true)
  run('UPDATE users SET name=?,avatar=?,photo=?,discoverable=?,presence=? WHERE id=?',str(b.name,36),b.avatar,b.photo||null,+!!b.discoverable,+!!b.presence,u)
  notify([u,...friends(u)]);break
 }
 case 'deleteAccount':{
  check(await matches(b.password,me.password),'Incorrect password.')
  const allRooms=all('SELECT r FROM members WHERE u=?',u),others=allRooms.flatMap(x=>people(x.r))
  tx(()=>{
   for(const {r} of allRooms){
    if(one('SELECT title FROM rooms WHERE id=?',r)?.title)depart(r,u)
    else run('DELETE FROM rooms WHERE id=?',r)
   }
   run('DELETE FROM users WHERE id=?',u)
  })
  rt.kick(u);notify(others);break
 }
 case 'friend':{
  check(v!==u&&publicUser(v))
  const edge=linked(u,v)
  switch(b.action){
   case 'add':
    check(!blocked(u,v)&&!edge,'Request unavailable.',409)
    run('INSERT INTO friends(a,b) VALUES(?,?)',u,v);break
   case 'accept':{
    check(edge?.b===u&&!edge.accepted&&!blocked(u,v))
    const rid=id()
    tx(()=>{
     run('UPDATE friends SET accepted=1 WHERE a=? AND b=?',v,u)
     run('INSERT INTO rooms(id,created) VALUES(?,?)',rid,Date.now())
     for(const w of [u,v])run('INSERT INTO members(r,u) VALUES(?,?)',rid,w)
    });break
   }
   case 'remove':case 'block':tx(()=>disconnect(u,v,b.action==='block'));rt.recheck();break
   case 'unblock':run('DELETE FROM blocks WHERE a=? AND b=?',u,v);break
   default:check(false)
  }
  notify([u,v],b.action==='add'?'request':'sync',{from:u});break
 }
 case 'report':
  check(publicUser(v)&&v!==u)
  run('INSERT INTO reports VALUES(?,?,?,?,?,?)',id(),u,v,str(b.reason,600),str(b.subject||'profile',80),Date.now());break
 case 'group':{
  check(Array.isArray(b.users))
  const ids=[...new Set([u,...b.users])],rid=id()
  check(ids.length>=3&&ids.length<=6 && ids.slice(1).every(w=>linked(u,w)?.accepted),'Select 2 to 5 friends.',400)
  check(!ids.some(a=>ids.some(z=>blocked(a,z))),'This group is unavailable.')
  tx(()=>{
   run('INSERT INTO rooms(id,title,owner,created) VALUES(?,?,?,?)',rid,str(b.title,45),u,Date.now())
   for(const w of ids)run('INSERT INTO members(r,u) VALUES(?,?)',rid,w)
  })
  notify(ids);return {id:rid}
 }
 case 'room':{
  check(member(r,u))
  const room=one('SELECT * FROM rooms WHERE id=?',r),ids=people(r)
  if(b.leave){check(room.title);depart(r,u);rt.recheck()}
  else{
   if(b.wall){check(['midnight','velvet','ocean','plain'].includes(b.wall));run('UPDATE members SET wall=? WHERE r=? AND u=?',b.wall,r,u)}
   if(room.owner===u&&room.title&&b.title){if(b.icon)own(b.icon,true);run('UPDATE rooms SET title=?,icon=? WHERE id=?',str(b.title,45),b.icon||null,r)}
   if([60,3600,86400,604800,0].includes(b.ttl)&&(!room.owner||room.owner===u))run('UPDATE rooms SET ttl=? WHERE id=?',b.ttl,r)
  }
  notify(ids);break
 }
 case 'messages':return history(u,r,b.before)
 case 'receipt':{
  check(member(r,u)&&one('SELECT 1 FROM messages WHERE r=? AND seq=?',r,m))
  const changed=run('UPDATE members SET seen=max(seen,?),delivered=max(delivered,?) WHERE r=? AND u=? AND (seen<? OR delivered<?)',b.read?m:0,m,r,u,b.read?m:0,m)
  if(changed.changes)refresh();break
 }
 case 'send':{
  const file=b.media||null,body=str(b.body||'',3000,0),seconds=[3,5,10,30].includes(b.seconds)&&file?b.seconds:0
  check(file||body,'Write a message first.',400)
  if(file)own(file)
  const targets=Array.isArray(b.rooms)?[...new Set(b.rooms)]:[r]
  check(targets.length&&targets.length<=20)
  const seqs=tx(()=>targets.map(to=>sendMessage(u,to,body,file,Number(b.reply)||null,seconds,b.location?'location':'chat')))
  targets.forEach((room,i)=>notify(people(room),'message',{room,seq:seqs[i],from:u}))
  return {seqs}
 }
 case 'message':{
  const x=one('SELECT * FROM messages WHERE seq=? AND r=? AND '+whenLive,m,r,Date.now())
  check(member(r,u)&&x,'Message unavailable.',404)
  switch(b.action){
   case 'open':{
    check(x.seconds&&x.u!==u&&!one('SELECT 1 FROM opens WHERE m=? AND u=?',m,u),'Already opened.',410)
    const until=Date.now()+x.seconds*1000
    run('INSERT INTO opens VALUES(?,?,?)',m,u,until)
    refresh();return {media:x.media,body:x.body,until}
   }
   case 'edit':check(x.u===u&&x.kind==='chat'&&!x.seconds);run('UPDATE messages SET body=?,edited=1 WHERE seq=?',str(b.body,3000),m);break
   case 'delete':check(x.u===u);run('DELETE FROM messages WHERE seq=?',m);break
   case 'save':check(!x.seconds&&x.kind!=='location');run('INSERT OR IGNORE INTO saved VALUES(?,?)',m,u);break
   case 'unsave':run('DELETE FROM saved WHERE m=? AND u=?',m,u);break
   case 'react':
    if(!b.emoji)run('DELETE FROM reactions WHERE m=? AND u=?',m,u)
    else run('INSERT OR REPLACE INTO reactions VALUES(?,?,?)',m,u,str(b.emoji,12))
    break
   default:check(false)
  }
  refresh();break
 }
 case 'vault':return all('SELECT id,mime,created FROM media WHERE u=? AND vault=1 ORDER BY created DESC',u)
 case 'store':own(b.media);run('UPDATE media SET vault=?,attached=1 WHERE id=? AND u=?',+!!b.save,b.media,u);break
 case 'post':{
  const file=own(b.media)
  check(!file.mime.startsWith('audio/'))
  let a=b.audience
  if(Array.isArray(a)){check(a.length>0&&a.every(v=>linked(u,v)?.accepted));a=JSON.stringify(a)}
  else check(['friends','private','discover'].includes(a))
  const s=id()
  run('INSERT INTO stories(id,u,media,caption,audience,created) VALUES(?,?,?,?,?,?)',s,u,b.media,str(b.caption||'',300,0),a,Date.now())
  notify([u,...friends(u)]);return {id:s}
 }
 case 'discover':return stories(u,true)
 case 'view':{
  const s=one('SELECT * FROM stories WHERE id=?',b.story)
  check(audience(u,s))
  if(u!==s.u&&s.audience!=='discover'&&run('INSERT OR IGNORE INTO viewers VALUES(?,?)',s.id,u).changes)notify([s.u])
  break
 }
 case 'removeStory':run('DELETE FROM stories WHERE id=? AND u=?',b.story,u);notify([u,...friends(u)]);break
 default:check(false,'Unknown action.',404)
 }
 return {}
}
