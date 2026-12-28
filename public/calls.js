import {$,$$,btn,icon,esc,avatar,duration,toast,api,guard} from './ui.js'
export function createCalls(ctx){
 const pane=$('#call')
 const peers=new Map(),pending=new Map()
 let current,local,screen,rtc,ring,tick,started=0,front=true,muted=false,audio,setup=false,epoch=0,waiting
 const release=s=>s?.getTracks().forEach(t=>t.stop())
 function send(op,extra={}){if(current)ctx.sendLive({op,room:current.room,call:current.call,...extra})}
 function tone(frequency,ms){
  try{
   audio??=new AudioContext()
   const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime
   o.type='sine';o.frequency.value=frequency;o.frequency.exponentialRampToValueAtTime(frequency*1.15,t+ms/1000)
   g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.08,t+.015);g.gain.exponentialRampToValueAtTime(.0001,t+ms/1000)
   o.connect(g).connect(audio.destination);o.start();o.stop(t+ms/1000)
  }catch{}
 }
 function status(t){if($('#callState'))$('#callState').textContent=t}
 function remove(u){
  const p=peers.get(u)
  if(!p)return
  p.onconnectionstatechange=null;p.close();peers.delete(u);pending.delete(u)
  $('#user-'+u)?.remove()
 }
 function finish(signal=true){
  epoch++;clearTimeout(waiting)
  if(signal&&current?.call)try{send(current.incoming?'decline':'leave')}catch{}
  current=null;clearInterval(ring);clearInterval(tick)
  for(const u of peers.keys())remove(u)
  pending.clear();release(local);release(screen);local=screen=null
  muted=false;setup=false;started=0;pane.hidden=true;pane.replaceChildren()
 }
 async function devices(video){
  if(!navigator.mediaDevices||!window.RTCPeerConnection)throw Error('Calling requires a supported browser on localhost or HTTPS.')
  const ticket=epoch
  const media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:video?{facingMode:front?'user':'environment',width:{ideal:960},height:{ideal:540},frameRate:{ideal:24}}:false})
  if(ticket!==epoch){release(media);return false}
  local=media
  rtc=await api('ice')
  return ticket===epoch
 }
 function stage(){
  const r=ctx.state.rooms.find(x=>x.id===current.room)
  if(!r)return finish()
  pane.hidden=false
  const name=ctx.title(r)
  pane.innerHTML=`<div class="callBox"><header><h2 class="cut">${esc(name)}</h2><b id="callState"></b></header>
  <div class="tiles"><div id="caller">${avatar(r.members.find(p=>p.id===current.from)||r.members.find(p=>p.id!==ctx.state.me.id),106)}<h2>${esc(name)}</h2></div>
  <video id="local" muted autoplay playsinline></video></div>
  <div class="callControls">${current.incoming?`<button class="primary" data-call="accept">${icon(current.video?'video':'phone')} Accept</button>`:
   btn('mic','Mute microphone','mute')+btn('video','Toggle camera','toggle')+btn('flip','Switch camera','switch')+
   (navigator.mediaDevices?.getDisplayMedia?btn('screen','Share screen','share'):'')+
   (document.pictureInPictureEnabled?btn('pip','Picture in picture','pip'):'')}
   <button class="hang" data-call="hang" aria-label="${current.incoming?'Decline':'End call'}">${icon('phone')}${current.incoming?'Decline':''}</button>
  </div></div>`
  status(current.incoming?'Incoming '+(current.video?'video':'voice')+' call':'Calling…')
  update()
 }
 function update(){
  if(!$('#local'))return
  const track=screen?.getVideoTracks()[0]||local?.getVideoTracks()[0]
  $('#local').srcObject=screen||local||null;$('#local').hidden=!track||!track.enabled
  $('[data-do=mute]',pane)?.classList.toggle('off',muted)
  $('[data-do=toggle]',pane)?.classList.toggle('off',!track||!track.enabled)
  $('[data-do=share]',pane)?.classList.toggle('blue',!!screen)
 }
 function ringing(){
  clearInterval(ring)
  const play=()=>{tone(430,250);setTimeout(()=>{if(current&&!started)tone(635,320)},270)}
  play();ring=setInterval(play,2600)
 }
 async function start(room,video){
  if(current||setup)return
  setup=true
  try{
   if(!await devices(video))return
   current={room,video};stage();send('dial',{video});ringing()
   waiting=setTimeout(()=>{if(!current?.call)finish()},10000)
  }catch(e){finish();throw e}
  finally{setup=false}
 }
 async function offer(u,p,restart=false){
  const d=await p.createOffer({iceRestart:restart})
  if(p.signalingState!=='stable')return
  await p.setLocalDescription(d)
  send('signal',{to:u,data:{description:p.localDescription}})
 }
 function peer(u){
  remove(u)
  const p=new RTCPeerConnection(rtc)
  peers.set(u,p)
  const streams=new MediaStream()
  const div=document.createElement('div');div.id='user-'+u;div.className='tile'
  const member=ctx.state.rooms.find(x=>x.id===current.room)?.members.find(x=>x.id===u)
  div.innerHTML=avatar(member,88)+'<video autoplay playsinline></video><b>'+esc(member?.name)+'</b>'
  $('.tiles').append(div)
  const v=$('video',div);v.srcObject=streams
  p.ontrack=e=>{
   streams.addTrack(e.track)
   if(e.track.kind==='video'){
    e.track.onunmute=()=>v.hidden=false;e.track.onmute=()=>v.hidden=true;v.hidden=e.track.muted
   }
   v.play().catch(()=>{div.onclick=()=>v.play()})
  }
  p.addTrack(local.getAudioTracks()[0],local)
  const outgoing=screen||local,track=outgoing.getVideoTracks()[0]
  const sender=p.addTransceiver(track||'video',{direction:'sendrecv',streams:[outgoing],sendEncodings:[{maxBitrate:current&&ctx.state.rooms.find(x=>x.id===current.room)?.title?480000:1500000}]}).sender
  p.videoSender=sender
  p.onicecandidate=e=>{if(e.candidate&&peers.get(u)===p)try{send('signal',{to:u,data:{candidate:e.candidate}})}catch{}}
  let restarts=0
  p.onconnectionstatechange=()=>{
   if(p.connectionState==='connected'){
    clearInterval(ring);$('#caller').hidden=true;restarts=0
    if(!started){started=Date.now();tone(815,155);status('0:00');tick=setInterval(()=>{if([...peers.values()].some(p=>p.connectionState==='connected'))status(duration((Date.now()-started)/1000))},500)}
   }
   if(['failed','disconnected'].includes(p.connectionState)){
    status('Reconnecting…')
    setTimeout(guard(async()=>{
     if(peers.get(u)!==p||p.connectionState==='connected')return
     if(ctx.state.me.id<u&&restarts++<2)await offer(u,p,true)
    }),1900)
    setTimeout(()=>{if(peers.get(u)===p&&p.connectionState!=='connected'){remove(u);if(!peers.size){toast('Connection lost');finish()}}},18000)
   }
  }
  setTimeout(()=>{if(peers.get(u)===p&&!started){toast('Could not establish a media connection.');finish()}},30000)
  return p
 }
 async function event(x){
  if(x.op==='invite'){
   if(current||setup||!ctx.state.rooms.some(r=>r.id===x.room)){
    ctx.sendLive({op:'decline',call:x.call,room:x.room});return
   }
   current={...x,incoming:true};stage();ringing();return
  }
  if(x.op==='ringing'){
   if(!current||current.room!==x.room){ctx.sendLive({op:'leave',room:x.room,call:x.call});return}
   current.call=x.call;return
  }
  if(!current||x.call!==current.call)return
  if(x.op==='end')return finish(false)
  if(x.op==='left')return remove(x.from)
  if(x.op==='joined'){
   status('Connecting…')
   for(const u of x.peers)await offer(u,peer(u))
  }
  if(x.op==='signal'&&local){
   clearInterval(ring)
   if(!started)status('Connecting…')
   const u=x.from,{description,candidate}=x.data
   let p=peers.get(u)
   if(description){
    if(!p&&description.type==='offer')p=peer(u)
    if(!p)return
    await p.setRemoteDescription(description)
    if(description.type==='offer'){
     await p.setLocalDescription(await p.createAnswer())
     send('signal',{to:u,data:{description:p.localDescription}})
    }
    for(const c of pending.get(u)||[])await p.addIceCandidate(c)
    pending.delete(u)
   }else if(candidate){
    if(p?.remoteDescription)await p.addIceCandidate(candidate)
    else pending.set(u,[...(pending.get(u)||[]),candidate].slice(-100))
   }
  }
 }
 async function replace(){
  const track=(screen||local)?.getVideoTracks()[0]||null
  await Promise.all([...peers.values()].map(p=>p.videoSender.replaceTrack(track)))
  update()
 }
 async function changeCamera(toggle){
  const old=local.getVideoTracks()[0]
  if(toggle&&old){
   old.stop();local.removeTrack(old);await replace();return
  }
  if(!toggle)front=!front
  const ticket=epoch
  const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:front?'user':'environment',width:{ideal:960}}})
  if(ticket!==epoch)return release(s)
  if(old){old.stop();local.removeTrack(old)}
  local.addTrack(s.getVideoTracks()[0]);await replace()
 }
 pane.onclick=guard(async e=>{
  const b=e.target.closest('button'),a=b?.dataset.call||b?.dataset.do
  if(!a)return
  if(a==='hang')return finish()
  if(a==='accept'){
   b.disabled=true;clearInterval(ring)
   try{
    if(!await devices(current.video))return
    current.incoming=false;stage();status('Connecting…');send('join')
   }catch(e){finish();throw e}
   return
  }
  if(!local)return
  if(a==='mute'){muted=!muted;local.getAudioTracks().forEach(t=>t.enabled=!muted);update()}
  if(a==='switch'||a==='toggle')await changeCamera(a==='toggle')
  if(a==='share'){
    if(screen){release(screen);screen=null}
    else{
     const ticket=epoch,s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false})
     if(ticket!==epoch)return release(s)
     screen=s;screen.getVideoTracks()[0].onended=guard(async()=>{screen=null;await replace()})
    }
    await replace()
  }
  if(a==='pip'){
   const v=$$('.tile video').find(v=>v.videoWidth>0&&!v.hidden)
   if(document.pictureInPictureElement)await document.exitPictureInPicture()
   else if(v)await v.requestPictureInPicture()
   else toast('Wait for incoming video.')
  }
 })
 function resume(){
  if(current?.call&&!current.incoming){
   for(const u of peers.keys())remove(u)
   status('Reconnecting…');send('resume')
  }else if(current?.incoming)finish(false)
 }
 window.addEventListener('pagehide',()=>finish())
 return {start,event,resume,fail:()=>finish(false)}
}
