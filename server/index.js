import http from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {origin,port,prod} from './db.js'
import {firebaseEnabled} from './firebase.js'
import {account,session,token,check} from './auth.js'
import {realTime} from './realtime.js'
import {social,upload,download} from './social.js'

const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.webmanifest':'application/manifest+json'}
const limits=new Map()
function limit(key,n,ms=60000){
 let entry=limits.get(key)
 if(!entry||entry.end<Date.now()){entry={count:0,end:Date.now()+ms};limits.set(key,entry)}
 check(++entry.count<=n,'Slow down and try again shortly.',429)
}
setInterval(()=>{for(const [k,v] of limits)if(Date.now()>v.end)limits.delete(k)},60000).unref()
async function body(req,max){
 let size=0,chunks=[]
 for await(const chunk of req){size+=chunk.length;check(size<=max,'File or request too large.',413);chunks.push(chunk)}
 return Buffer.concat(chunks)
}
let uploads=0
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cross-Origin-Resource-Policy','same-origin')
 res.setHeader('Permissions-Policy','camera=(self), microphone=(self), geolocation=(self), display-capture=(self)')
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self' "+origin.replace('http','ws')+"; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")
 res.setHeader('Cache-Control','no-store')
 if(prod)res.setHeader('Strict-Transport-Security','max-age=31536000')
 const json=(x,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(x))}
 try{
  const path=req.url.split('?')[0],type=req.headers['content-type']||''
  if(path==='/health')return json({ok:true})
  if(!prod)check(req.headers.host==='localhost:'+port,'Use '+origin,400)
  const ip=prod&&process.env.TRUST_PROXY==='true'?String(req.headers['x-forwarded-for']||'').split(',').at(-1).trim():req.socket.remoteAddress
  if(req.method==='GET'&&!path.startsWith('/media/')){
    const file=path==='/'?'/index.html':path
    check(/^\/(assets\/)?[\w-]+\.\w+$/.test(file)&&Object.hasOwn(types,extname(file)),'Not found',404)
    const bytes=await readFile(new URL('../public'+file,import.meta.url))
    res.setHeader('Content-Type',types[extname(file)])
    if(file.startsWith('/assets/'))res.setHeader('Cache-Control','public, max-age=3600')
    return res.end(bytes)
  }
  const me=session(token(req))
  limit('ip'+ip,1200)
  if(path.startsWith('/media/')&&req.method==='GET'){
    check(me,'Sign in first.',401)
    const {bytes,mime}=download(me.id,path.slice(7)),size=bytes.length
    res.setHeader('Content-Type',mime);res.setHeader('Accept-Ranges','bytes')
    const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if(range){
     const a=Number(range[1]),b=range[2]?Math.min(size-1,Number(range[2])):size-1
     check(a<=b,'Invalid range',416)
     res.statusCode=206;res.setHeader('Content-Range','bytes '+a+'-'+b+'/'+size)
     res.setHeader('Content-Length',b-a+1);return res.end(bytes.subarray(a,b+1))
    }
    res.setHeader('Content-Length',size);return res.end(bytes)
  }
  check(req.method==='POST'&&path.startsWith('/api/')&&req.headers.origin===origin&&req.headers['x-blink']==='1')
  const op=path.slice(5)
  if(op==='upload'){
   check(me,'Sign in first.',401);limit('uploads'+me.id,20)
   check(uploads<4,'Upload queue full. Try again.',503)
   uploads++
   try{return json(upload(me.id,await body(req,24*1024*1024),type))}finally{uploads--}
  }
  check(type==='application/json','JSON required.',415)
  const b=JSON.parse((await body(req,48000)).toString())
  check(b&&typeof b==='object'&&!Array.isArray(b),'Invalid data',400)
  if(['login','register','logout','verify','resend','forgot','reset'].includes(op)){
    limit('auth'+ip,30,600000)
    if(['forgot','resend'].includes(op))limit('mail'+String(b.email).toLowerCase(),4,900000)
    return json(await account(op,b,req,res,rt.kick))
  }
  if(op==='state'&&!me)return json({me:null,local:!prod,firebase:firebaseEnabled})
  check(me,'Please sign in again.',401)
  limit('user'+me.id,650)
  if(['report','friend','search','send','deleteAccount','post','group','ice'].includes(op))limit(op+me.id,({report:5,friend:25,search:40,deleteAccount:4,post:15,group:8,ice:12})[op]||90)
  return json(await social(op,b,me,rt))
 }catch(e){
  let status=e.status||(e.code==='ENOENT'?404:e instanceof SyntaxError||e instanceof TypeError?400:500)
  if(status===500)console.error('Request failed',e.code||e.name)
  if(!res.headersSent)json({error:e.status?e.message:status===500?'Server error. Please retry.':'Invalid request.'},status)
  else res.destroy()
 }
})
const rt=realTime(server)
server.requestTimeout=90000
server.listen(port,prod?'0.0.0.0':'127.0.0.1',()=>console.log('Blink ready at '+origin))

export {server}

