import {randomBytes,scrypt,timingSafeEqual,createHmac} from 'node:crypto'
import {promisify} from 'node:util'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import {one,run,id,hash,dir,day,prod,origin,tx} from './db.js'

export function check(ok,msg='Access denied',status=403){
 if(!ok) throw Object.assign(Error(msg),{status})
}
export function str(x,max=2000,min=1){
 check(typeof x==='string' && x.trim().length>=min && x.length<=max,'Check the length of your entry.',400)
 return x.trim()
}
const secret=()=>randomBytes(32).toString('hex')
const derive=(p,s)=>promisify(scrypt)(p,s,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})
async function password(p){
 check(typeof p==='string' && p.length>=12 && p.length<=128,'Use 12–128 characters for your password.',400)
 const salt=secret()
 return salt+':'+(await derive(p,salt)).toString('hex')
}
export async function matches(p,stored){
 const [salt,digest]=(stored||'unused').split(':')
 return typeof p==='string' && p.length<=128 && timingSafeEqual(await derive(p,salt),digest?Buffer.from(digest,'hex'):Buffer.alloc(64)) && !!stored
}
export function token(req){return hash(req.headers.cookie?.match(/(?:^|;\s*)blink=([a-f0-9]{64})(?:;|$)/)?.[1]||'')}
export const session=t=>one('SELECT users.* FROM users JOIN sessions ON u=id WHERE token=? AND expires>? AND disabled=0',t,Date.now())
function cookie(res,value,age){
 res.setHeader('Set-Cookie','blink='+value+'; Path=/; Max-Age='+age+'; HttpOnly; SameSite=Strict'+(prod?'; Secure':''))
}
async function mail(u,purpose){
 const code=secret(), link=origin+'/#'+purpose+'='+code
 run('INSERT OR REPLACE INTO codes VALUES(?,?,?,?)',hash(code),u.id,purpose,Date.now()+1800000)
 const subject=purpose==='verify'?'Verify your Blink email':'Reset your Blink password'
 const text=subject+' using this single-use link within 30 minutes.\n'+link+'\nIf you did not request this, ignore it.'
 if(!prod && !process.env.RESEND_API_KEY){
   writeFileSync(join(dir,u.id+'-'+purpose+'.mail'),text,{mode:0o600})
   return
 }
 const r=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(10000),
 headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json'},
 body:JSON.stringify({from:process.env.MAIL_FROM,to:[u.email],subject,text})})
 check(r.ok,'Email delivery failed. Try again in a moment.',503)
}
export function ice(u){
 const servers=[]
 if(process.env.STUN_URL) servers.push({urls:process.env.STUN_URL})
 if(process.env.TURN_URLS && process.env.TURN_SECRET){
   const username=(Math.floor(Date.now()/1000)+7200)+':'+u
   servers.push({urls:process.env.TURN_URLS.split(','),username,credential:createHmac('sha1',process.env.TURN_SECRET).update(username).digest('base64')})
 }
 return {iceServers:servers,iceTransportPolicy:process.env.RELAY_ONLY==='true'||(prod && process.env.RELAY_ONLY!=='false')?'relay':'all'}
}
export async function account(op,b,req,res,kick){
 const email=String(b.email||'').trim().toLowerCase()
 if(op==='logout'){run('DELETE FROM sessions WHERE token=?',token(req));cookie(res,'',0);setTimeout(()=>kick(null,token(req)),300);return {}}
 if(op==='forgot' || op==='resend'){
   const u=one('SELECT * FROM users WHERE email=? AND disabled=0',email)
   if(u && (op==='forgot'|| !u.verified)) mail(u,op==='forgot'?'reset':'verify').catch(()=>console.warn('Mail delivery failed'))
   return {localMail:!prod&&!process.env.RESEND_API_KEY}
 }
 if(op==='reset'||op==='verify'){
   const pass=op==='reset'?await password(b.password):null
   const c=one('SELECT * FROM codes WHERE token=? AND purpose=? AND expires>?',hash(str(b.code,64,64)),op,Date.now())
   check(c,'The link expired or was already used. Request a new one.',400)
   tx(()=>{
    run('DELETE FROM codes WHERE token=?',c.token)
    if(pass){run('UPDATE users SET password=? WHERE id=?',pass,c.u);run('DELETE FROM sessions WHERE u=?',c.u)}
    else run('UPDATE users SET verified=1 WHERE id=?',c.u)
   })
   if(pass) kick(c.u)
   return {}
 }
 let user
 if(op==='register'){
   const username=str(b.username,24,3).toLowerCase(),name=str(b.name,36)
   check(/^[a-z0-9_]{3,24}$/.test(username),'Use letters, digits and underscores.',400)
   check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&email.length<=254,'Enter a valid email.',400)
   check(b.age===true,'Blink is for ages 13 and up.',400)
   const pass=await password(b.password),uid=id()
   check(run('INSERT OR IGNORE INTO users(id,username,name,email,password,created) VALUES(?,?,?,?,?,?)',uid,username,name,email,pass,Date.now()).changes,'That username or email is in use.',409)
   run('UPDATE users SET avatar=? WHERE id=?',[...randomBytes(4)].map(x=>x%6).join(','),uid)
   user=one('SELECT * FROM users WHERE id=?',uid)
   await mail(user,'verify')
   if(prod) return {verify:true}
 } else {
   const login=str(b.login,254).toLowerCase()
   user=one('SELECT * FROM users WHERE email=? OR username=?',login,login)
   check(await matches(b.password,user?.password) && !user.disabled,'Incorrect sign-in details.',401)
   if(prod&&!user.verified) return {verify:true}
 }
 const t=secret()
 run('INSERT INTO sessions VALUES(?,?,?)',hash(t),user.id,Date.now()+day*30)
 cookie(res,t,2592000)
 return {id:user.id}
}
