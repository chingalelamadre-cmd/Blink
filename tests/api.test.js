import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtempSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {setTimeout as wait} from 'node:timers/promises'
const port=process.env.TEST_PORT||'4480'
const dir=mkdtempSync(join(tmpdir(),'blink-api-')),origin='http://localhost:'+port
const pass=randomUUID()
let proc
async function start(){
 proc=spawn(process.execPath,['server/index.js'],{env:{...process.env,NODE_ENV:'test',PORT:port,DATA_DIR:dir,RESEND_API_KEY:'',MEDIA_KEY:''},stdio:['ignore','pipe','inherit']})
 await once(proc.stdout,'data')
}
async function stop(){const exited=once(proc,'exit');proc.kill();await exited}
const user=name=>({name,email:name+'@example.test',username:name,age:true,password:pass})
async function post(a,op,b={},code=200,type='application/json'){
 const r=await fetch(origin+'/api/'+op,{method:'POST',headers:{Origin:origin,Cookie:a.cookie||'','Content-Type':type,'X-Blink':'1'},body:type==='application/json'?JSON.stringify(b):b})
 const value=await r.json()
 assert.equal(r.status,code,op+' '+r.status+' '+(value.error||''))
 if(r.headers.get('set-cookie'))a.cookie=r.headers.get('set-cookie').split(';')[0]
 return value
}
async function get(a,f,status=200,range){
 const res=await fetch(origin+'/media/'+f,{headers:{Cookie:a.cookie||'',...(range?{Range:range}:{})}})
 assert.equal(res.status,status,'media status')
 return Buffer.from(await res.arrayBuffer())
}
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')
const reg=async name=>{const a={};a.id=(await post(a,'register',user(name))).id;return a}
const state=a=>post(a,'state')
async function friend(a,b){
 await post(a,'friend',{user:b.id,action:'add'})
 await post(b,'friend',{user:a.id,action:'accept'})
 return (await state(a)).rooms.find(r=>!r.title&&r.members.some(u=>u.id===b.id)).id
}
const mail=(a,purpose)=>readFileSync(join(dir,a.id+'-'+purpose+'.mail'),'utf8').split('=')[1].split('\n')[0]
test('Blink HTTP and persistent database',{timeout:50000},async t=>{
 await start()
 const db=new DatabaseSync(join(dir,'blink.sqlite'))
 t.after(async()=>{db.close();await stop()})
 const a=await reg('alphacamera'),b=await reg('bravoriver'),c=await reg('celestecat'),d=await reg('deltastar')
 await t.test('signup uniqueness, minimum age, login failure, origin and session guards',async()=>{
  await post({},'register',{...user('samename'),username:'ALPHACAMERA'},409)
  await post({},'register',{...user('toosmall'),age:false},400)
  await post({},'login',{login:'alphacamera',password:'incorrect password'},401)
  await post({},'messages',{room:'absent'},401)
  assert.equal((await fetch(origin+'/api/state',{method:'POST',headers:{Origin:'https://invalid.example','X-Blink':'1','Content-Type':'application/json'},body:'{}'})).status,403)
  assert.equal((await fetch(origin+'/data/blink.sqlite')).status,404)
  assert.equal((await state(a)).me.verified,0)
  const code=mail(a,'verify')
  await post(a,'verify',{code});await post(a,'verify',{code},400)
  assert.equal((await state(a)).me.verified,1)
 })
 const room=await friend(a,b)
 await t.test('exact search, profile opt in, friendship and group role enforcement',async()=>{
  assert.equal((await post(c,'search',{q:'alpha'})).length,0)
  assert.equal((await post(c,'search',{q:'alphacamera'}))[0].email,undefined)
  await post(a,'profile',{name:'Alpha',avatar:'3,2,1,0',presence:true,discoverable:true})
  assert.equal((await post(c,'search',{q:'alpha'})).length,1)
  await post(c,'messages',{room},403);await post(c,'send',{room,body:'no'},403)
  await post(c,'friend',{user:b.id,action:'accept'},403)
  await post(a,'group',{title:'invalid',users:[b.id,c.id]},400)
  await friend(a,c)
  const g=(await post(a,'group',{title:'team',users:[b.id,c.id]})).id
  await post(b,'room',{room:g,title:'not owner',wall:'ocean',ttl:0})
  const group=(await state(b)).rooms.find(x=>x.id===g)
  assert.equal(group.title,'team');assert.equal(group.ttl,86400);assert.equal(group.wall,'ocean')
  await post(c,'room',{room:g,leave:true});await post(c,'messages',{room:g},403)
 })
 let seq
 await t.test('editing permissions, saving past expiry, replies, reactions and deletion',async()=>{
  await post(a,'room',{room,ttl:60})
  seq=(await post(a,'send',{room,body:'remember'})).seqs[0]
  const action=(who,action,more={},expected=200)=>post(who,'message',{seq,room,action,...more},expected)
  await action(b,'edit',{body:'no'},403);await action(b,'delete',{},403)
  await action(b,'save');await action(a,'edit',{body:'updated'});await action(b,'react',{emoji:'❤️'})
  const reply=(await post(b,'send',{room,body:'reply',reply:seq})).seqs[0]
  db.prepare('UPDATE messages SET expires=? WHERE seq IN (?,?)').run(Date.now()-60000,seq,reply)
  const messages=await post(a,'messages',{room})
  assert.equal(messages.length,1);assert.equal(messages[0].body,'updated');assert.equal(messages[0].reactions[0].emoji,'❤️')
  await action(b,'unsave')
  assert.equal((await post(a,'messages',{room})).length,0)
  seq=(await post(a,'send',{room,body:'durable'})).seqs[0]
 })
 await t.test('upload type, authenticated media, timed replay protection, vault and encrypted bytes',async()=>{
  await post(a,'upload',Buffer.alloc(120),415,'image/png')
  await post(a,'upload',png.subarray(0,50),415,'image/png')
  await post(a,'upload',png,415,'text/html')
  const f=(await post(a,'upload',png,200,'image/png')).id
  await post(a,'store',{media:f,save:true})
  assert.equal((await post(b,'vault')).length,0)
  assert.ok(!Buffer.from(db.prepare('SELECT bytes FROM media WHERE id=?').get(f).bytes).equals(png))
  await get(b,f,404);await get({},f,401)
  await post(b,'send',{room,media:f},400)
  const seq=(await post(a,'send',{room,media:f,seconds:3})).seqs[0]
  assert.equal((await post(b,'messages',{room})).at(-1).media,null)
  await get(b,f,404)
  await post(b,'message',{action:'open',room,seq})
  assert.deepEqual(await get(b,f),png)
  assert.deepEqual(await get(b,f,206,'bytes=2-8'),png.subarray(2,9))
  await get(c,f,404)
  await post(b,'message',{action:'open',room,seq},410)
  db.prepare('UPDATE opens SET until=1 WHERE m=?').run(seq)
  await get(b,f,404)
 })
 await t.test('custom, private, public moderation gate and 24-hour story expiration',async()=>{
  const media=(await post(a,'upload',png,200,'image/png')).id
  const s=(await post(a,'post',{media,audience:[b.id]})).id
  await get(b,media);await get(c,media,404)
  await post(c,'view',{story:s},403)
  await post(b,'view',{story:s});assert.equal((await state(a)).stories[0].viewers[0].id,b.id)
  db.prepare('UPDATE stories SET created=? WHERE id=?').run(Date.now()-86500000,s)
  assert.equal((await state(b)).stories.length,0);await get(b,media,404)
  await post(a,'post',{media,audience:'private'});await get(b,media,404)
  const publicId=(await post(a,'post',{media,audience:'discover'})).id
  assert.equal((await post(d,'discover')).length,0)
  const moderate=(...args)=>execFileSync(process.execPath,['server/moderate.js',...args],{encoding:'utf8',env:{...process.env,NODE_ENV:'test',DATA_DIR:dir,MEDIA_KEY:''}})
  assert.ok(moderate('list').includes(publicId))
  assert.ok(moderate('review',publicId).includes('Review file'))
  assert.ok(moderate('approve',publicId).includes('Published'))
  assert.equal((await post(d,'discover')).length,1);await get(d,media)
  await post(a,'removeStory',{story:publicId});await get(d,media,404)
  const ownId=(await state(a)).stories[0].id;await post(a,'removeStory',{story:ownId});await get(a,media,404)
 })
 await t.test('restart restores database, session and vault decryption',async()=>{
  await stop();await start()
  assert.equal((await state(a)).me.name,'Alpha')
  assert.equal((await post(b,'messages',{room}))[0].seq,seq)
  assert.deepEqual(await get(a,(await post(a,'vault'))[0].id),png)
 })
 await t.test('single-use password reset, session revocation and logout',async()=>{
  await post({},'forgot',{email:user('deltastar').email});await wait(50)
  const code=mail(d,'reset'),password=randomUUID()
  await post({},'reset',{code,password})
  assert.equal((await state(d)).me,null)
  await post({},'reset',{code,password},400)
  await post(d,'login',{login:'deltastar',password})
  assert.ok((await state(d)).me)
  await post(d,'logout');assert.equal((await state(d)).me,null)
 })
 await t.test('report, block, revocation, search hiding, account removal',async()=>{
  await post(b,'report',{user:a.id,reason:'Test report'})
  assert.equal(db.prepare('SELECT count(*) n FROM reports').get().n,1)
  await post(b,'friend',{user:a.id,action:'block'})
  assert.equal((await post(a,'search',{q:'bravoriver'})).length,0)
  await post(a,'send',{room,body:'blocked'},403)
  await post(a,'friend',{user:b.id,action:'add'},409)
  await post(b,'deleteAccount',{password:pass})
  assert.equal((await state(b)).me,null)
 })
 await t.test('search throttling',async()=>{
   for(let i=0;i<40;i++)await post(a,'search',{q:'zzz'},i===39?429:200)
 })
})
