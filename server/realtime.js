import WebSocket from 'faye-websocket'
import {token,session} from './auth.js'
import {people,member,friends,sendMessage} from './social.js'
import {id,one,origin} from './db.js'

export function realTime(server){
 const clients=new Set(),calls=new Map()
 const tell=(ws,data)=>{if(ws?.readyState===1)ws.send(JSON.stringify(data))}
 const online=u=>[...clients].some(ws=>ws.uid===u)
 const emit=(ids,data)=>{for(const ws of clients)if(ids.includes(ws.uid))tell(ws,data)}
 const kick=(uid,t)=>{for(const ws of clients)if(ws.uid===uid||ws.token===t)ws.close(4001,'Sign in again')}
 const roomEvent=(c,op,extra={})=>({kind:'call',op,call:c.id,room:c.room,video:c.video,from:c.from,...extra})
 function end(c,missed=false){
  if(!calls.delete(c.id))return
  clearTimeout(c.timer)
  emit(c.ids,roomEvent(c,'end'))
  if(missed&&member(c.room,c.from)){
    const seq=sendMessage(c.from,c.room,'Missed '+(c.video?'video':'voice')+' call',null,null,0,'missed')
    emit(people(c.room),{kind:'message',room:c.room,seq,from:c.from})
  }
 }
 function leave(c,u){
   if(!c.active.has(u))return
   c.active.delete(u)
   for(const peer of c.active.values())tell(peer,roomEvent(c,'left',{from:u}))
   if(c.active.size<2)end(c,!c.answered)
 }
 function signal(ws,b){
  const u=ws.uid,r=b.room
  if(!member(r,u))return tell(ws,{kind:'error',message:'Chat unavailable'})
  if(b.op==='typing'){emit(people(r).filter(v=>v!==u),{kind:'typing',room:r,from:u});return}
  if(b.op==='dial'){
    const ids=people(r)
    if(ids.length<2||[...calls.values()].some(c=>c.room===r||c.active.has(u)))return tell(ws,{kind:'error',message:'This call is unavailable.'})
    const c={id:id(),room:r,ids,from:u,video:!!b.video,active:new Map([[u,ws]]),declined:new Set()}
    calls.set(c.id,c)
    c.timer=setTimeout(()=>{c.closed=true;if(!c.answered)end(c,true);else emit(c.ids.filter(v=>!c.active.has(v)),roomEvent(c,'end'))},35000)
    tell(ws,roomEvent(c,'ringing'))
    emit(ids.filter(v=>v!==u),roomEvent(c,'invite'))
    return
  }
  const c=calls.get(b.call)
  if(!c||c.room!==r||!c.ids.includes(u))return tell(ws,{kind:'call',call:b.call,op:'end'})
  if(b.op==='join'&&!c.closed&&!c.active.has(u)&&!c.declined.has(u)){
    if([...calls.values()].some(x=>x.active.has(u)))return tell(ws,roomEvent(c,'end'))
    c.answered=true
    for(const client of clients)if(client!==ws&&client.uid===u)tell(client,roomEvent(c,'end'))
    c.active.set(u,ws)
    tell(ws,roomEvent(c,'joined',{peers:[...c.active.keys()].filter(v=>v!==u)}))
    return
  }
  if(b.op==='decline'&&!c.active.has(u)){
   c.declined.add(u);emit([u],roomEvent(c,'end'))
   if(!c.answered&&c.declined.size===c.ids.length-1)end(c,true)
   return
  }
  if(b.op==='resume'){
    if(!c.active.has(u)||c.active.get(u)?.readyState===1)return tell(ws,roomEvent(c,'end'))
    c.active.set(u,ws)
    for(const [v,peer] of c.active)if(v!==u)tell(peer,roomEvent(c,'left',{from:u}))
    tell(ws,roomEvent(c,'joined',{peers:[...c.active.keys()].filter(v=>v!==u)}));return
  }
  if(c.active.get(u)!==ws)return
  if(b.op==='leave')leave(c,u)
  if(b.op==='signal'&&c.active.has(b.to)&&b.to!==u)tell(c.active.get(b.to),roomEvent(c,'signal',{from:u,data:b.data}))
 }
 function recheck(){
  for(const c of calls.values())if(c.ids.some(v=>!member(c.room,v)))end(c)
  for(const ws of clients)tell(ws,{kind:'sync'})
 }
 server.on('upgrade',(req,socket,head)=>{
   const t=token(req),user=session(t)
   if(req.url!=='/live'||req.headers.origin!==origin||!user||!WebSocket.isWebSocket(req)||[...clients].filter(w=>w.uid===user.id).length>=8)return socket.destroy()
   const ws=new WebSocket(req,socket,head,null,{ping:20,maxLength:64000})
   ws.uid=user.id;ws.token=t
   let count=0,start=Date.now()
   ws.on('open',()=>{
     clients.add(ws)
     if(user.presence)emit(friends(user.id),{kind:'sync'})
     tell(ws,{kind:'ready'})
   })
   ws.on('message',e=>{
     if(start<Date.now()-10000){start=Date.now();count=0}
     if(++count>400||!session(t))return ws.close(4001)
     try{signal(ws,JSON.parse(e.data))}catch{tell(ws,{kind:'error',message:'Could not process call event.'})}
   })
   ws.on('error',()=>ws.close())
   ws.on('close',()=>{
     clients.delete(ws)
     for(const c of calls.values())if(c.active.get(ws.uid)===ws)setTimeout(()=>{if(calls.has(c.id)&&c.active.get(ws.uid)===ws)leave(c,ws.uid)},12000)
     if(!online(ws.uid))emit(friends(ws.uid),{kind:'sync'})
   })
 })
 setInterval(()=>{for(const ws of clients)if(!session(ws.token))ws.close(4001)},30000).unref()
 return {emit,online,kick,recheck}
}
