// Focused provider-contract tests. No external calls and no real credentials.
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
Object.assign(process.env,{
 NODE_ENV:'production',PUBLIC_URL:'https://blink.example.invalid',DATA_DIR:mkdtempSync(join(tmpdir(),'blink-provider-')),
 MEDIA_KEY:randomBytes(32).toString('hex'),FIREBASE_API_KEY:'unit-test',CF_TURN_KEY_ID:'relay-test',CF_TURN_KEY_SECRET:'not-a-real-key'
})
let verified=false,credential='Initial password 123!',deleted=false,failRelay=false,relayRequests=0
const ops=[]
global.fetch=async(url,options)=>{
 const origin=new URL(url).origin
 const payload=JSON.parse(options.body)
 if(origin==='https://rtc.live.cloudflare.com'){
  relayRequests++
  assert.equal(options.headers.Authorization,'Bearer not-a-real-key')
  if(failRelay)return Response.json({}, {status:503})
  return Response.json({iceServers:[{urls:['stun:example.invalid:3478']},{urls:['turns:example.invalid:443?transport=tcp'],username:'short-user',credential:'short-password'}]},{status:201})
 }
 assert.equal(origin,'https://identitytoolkit.googleapis.com')
 const op=new URL(url).pathname.split(':').at(-1);ops.push(op)
 const res={localId:'firebase-unit-id',email:'alice@example.test',idToken:'mock-id-token'}
 switch(op){
  case 'signUp':return Response.json(res)
  case 'sendOobCode':return Response.json({email:res.email})
  case 'signInWithPassword':return payload.password===credential&&!deleted?Response.json(res):Response.json({error:{message:'INVALID_LOGIN_CREDENTIALS'}},{status:400})
  case 'lookup':return Response.json({users:[{...res,emailVerified:verified}]})
  case 'update':verified=true;return Response.json({...res,emailVerified:true})
  case 'resetPassword':credential=payload.newPassword;return Response.json({email:res.email})
  case 'delete':deleted=true;return Response.json({})
  default:throw Error('Unknown operation '+op)
 }
}
const {account,deleteManagedAccount,ice,token,session}=await import('../server/auth.js')
const {one}=await import('../server/db.js')
let cookieHeader='',kicked=[]
const request={headers:{}}
const response={setHeader:(_key,value)=>{cookieHeader=value}}
const kick=id=>kicked.push(id)
const act=(op,b)=>account(op,b,request,response,kick)
const data={username:'alice',name:'Alice',email:'alice@example.test',password:credential,age:true}
assert.deepEqual(await act('register',data),{verify:true})
const user=one('SELECT * FROM users WHERE username=?','alice')
assert.equal(user.firebase_id,'firebase-unit-id')
assert.equal(user.password,'')
assert.equal(cookieHeader,'')
assert.deepEqual(await act('login',{login:'alice',password:credential}),{verify:true})
await assert.rejects(act('login',{login:'alice',password:'incorrect password'}),e=>e.status===401)
assert.deepEqual(await act('resend',{email:data.email,password:credential}),{localMail:false})
await act('verify',{code:'mock-verification-code'})
assert.equal(verified,true)
assert.deepEqual(await act('login',{login:'alice',password:credential}),{id:user.id})
assert.match(cookieHeader,/HttpOnly; SameSite=Strict; Secure/)
request.headers.cookie=cookieHeader.split(';')[0]
assert.equal(session(token(request)).id,user.id)
await act('forgot',{email:data.email})
await act('reset',{code:'mock-reset-token',password:'New secure password 456!'})
assert.equal(session(token(request)),undefined)
assert.deepEqual(kicked,[user.id])
assert.deepEqual(await act('login',{login:'alice',password:credential}),{id:user.id})
const relay=await ice(user.id)
assert.equal(relay.iceTransportPolicy,'relay')
assert.ok(!JSON.stringify(relay).includes(process.env.CF_TURN_KEY_SECRET))
assert.deepEqual(await ice(user.id),relay)
assert.equal(relayRequests,1)
failRelay=true
await assert.rejects(ice('other'),e=>e.status===503)
failRelay=false
assert.equal((await ice('other')).iceTransportPolicy,'relay')
await deleteManagedAccount(user,credential)
assert.equal(deleted,true)
assert.ok(ops.includes('delete'))
console.log('PASS mocked Firebase register, verify, login, reset, deletion and TURN credential contracts')
