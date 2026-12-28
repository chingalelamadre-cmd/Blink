import {$,$$,btn,icon,guard,toast,api,modal,close,avatar,esc,duration} from './ui.js'
const effects=['none','sepia(.35) saturate(1.42) contrast(1.1)','hue-rotate(305deg) saturate(1.3)','grayscale(1) contrast(1.2)']
const names=['Original','Ember','Orchid','Silver']
const release=stream=>stream?.getTracks().forEach(t=>t.stop())
function record(stream){
 const audio=!stream.getVideoTracks().length
 const mime=(audio?['audio/webm;codecs=opus','audio/mp4']:['video/webm;codecs=vp8,opus','video/webm','video/mp4']).find(t=>MediaRecorder.isTypeSupported(t))
 const rec=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),videoBitsPerSecond:2600000})
 let chunks=[]
 const data=new Promise((resolve,reject)=>{
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  rec.onstop=()=>resolve(new Blob(chunks,{type:rec.mimeType.split(';')[0]}))
  rec.onerror=()=>reject(Error('Recording failed. Try another browser.'))
 })
 rec.start(250)
 return {rec,data,finish:()=>{if(rec.state!=='inactive')rec.stop();return data}}
}
export function createCamera(ctx){
 const pane=$('#studio')
 let stream,mediaUrl,frame,session=0,dispose,front=true,pending=null
 function stop(){
  session++;release(stream);stream=null;cancelAnimationFrame(frame);dispose?.();dispose=null
  if(mediaUrl)URL.revokeObjectURL(mediaUrl)
  mediaUrl=null;pane.hidden=true;pane.replaceChildren()
 }
 async function start(target,fx=0){
  stop();const ticket=session
  pane.hidden=false
  pane.innerHTML=`<div class="shoot"><video autoplay muted playsinline></video>
  <div class="controls">${btn('close','Close camera','stop','darkBtn')}<span id="clock">Opening camera…</span>${btn('flip','Switch camera','flip','darkBtn')}</div>
  <div class="shutterArea"><label class="row">Zoom <input type="range" id="zoom" min="1" step=".1" max="4" value="1"></label>
  <div class="row center">${names.map((n,i)=>`<button class="fx ${i===fx?'active':''}" data-lens="${i}">${n}</button>`).join('')}</div>
  <div class="row center">${btn('gallery','Upload instead','upload','darkBtn')}<button id="shutter" disabled aria-label="Take photo or hold to record"></button>${btn('flip','Switch lens','flip','darkBtn')}</div>
  <small>Tap for a photo · Hold for video</small></div></div>`
  const v=$('video',pane),shutter=$('#shutter'),clock=$('#clock'),zoom=$('#zoom')
  const update=()=>{v.style.filter=effects[fx];v.style.transform='scale('+(front?-1:1)*zoom.value+','+zoom.value+')'}
  zoom.oninput=update;update()
  $$('[data-lens]',pane).forEach(b=>b.onclick=()=>{fx=+b.dataset.lens;update();$$('[data-lens]',pane).forEach(x=>x.classList.toggle('active',b===x))})
  $('[data-do=stop]',pane).onclick=stop
  $$('[data-do=flip]',pane).forEach(b=>b.onclick=()=>{front=!front;start(target,fx)})
  try{
   const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:front?'user':'environment',width:{ideal:1280},height:{ideal:960}},audio:false})
   if(ticket!==session)return release(s)
   stream=s;v.srcObject=s;await v.play()
  }catch{
   if(ticket!==session)return
   clock.textContent='No camera access'
   $('.shoot').insertAdjacentHTML('afterbegin','<div class="cameraError"><h2>Camera unavailable</h2><p>Allow camera access in your browser or pick a photo or video.</p><button class="primary" data-do="upload">Choose a file</button><button id="again" class="secondary">Try again</button></div>')
   $('#again').onclick=()=>start(target,fx);$('.shutterArea').hidden=true;return
  }
  clock.textContent='';shutter.disabled=false
  const c=document.createElement('canvas'),ratio=$('.shoot').clientWidth/$('.shoot').clientHeight
  c.height=Math.min(1440,Math.max(v.videoHeight,720));c.width=Math.round(c.height*ratio/2)*2
  const g=c.getContext('2d')
  function paint(){
   const scale=Math.max(c.width/v.videoWidth,c.height/v.videoHeight)*+zoom.value
   g.save();g.translate(c.width/2,c.height/2);g.scale(front?-scale:scale,scale);g.drawImage(v,-v.videoWidth/2,-v.videoHeight/2);g.restore()
  }
  let held=false,started=false,recording,hold,limit,clockTimer,output
  dispose=()=>{clearTimeout(hold);clearTimeout(limit);clearInterval(clockTimer);recording?.finish();release(output)}
  async function finish(){
   if(!recording)return
   const rec=recording;recording=null;shutter.disabled=true
   const blob=await rec.finish()
   if(ticket===session)edit(blob,target,fx)
  }
  function down(){
   if(held||shutter.disabled)return
   held=true
   hold=setTimeout(guard(async()=>{
    started=true
    if(!window.MediaRecorder||!c.captureStream){started=false;held=false;return toast('Video recording is unavailable. Upload a file instead.')}
    shutter.classList.add('recording');clock.textContent='Starting…'
    output=c.captureStream(24)
    try{
     const mic=await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true,echoCancellation:true}})
     if(ticket!==session||!held){release(mic);return}
     output.addTrack(mic.getAudioTracks()[0])
    }catch{toast('Microphone unavailable. Recording without sound.')}
    if(ticket!==session||!held)return
    const run=()=>{paint();frame=requestAnimationFrame(run)};run()
    recording=record(output);const t=Date.now()
    clockTimer=setInterval(()=>clock.textContent=duration((Date.now()-t)/1000)+' / 0:45',150)
    limit=setTimeout(finish,45000)
   }),330)
  }
  function up(){
   if(!held)return
   held=false;clearTimeout(hold)
   if(started){
    if(!recording){shutter.classList.remove('recording');clock.textContent='Hold to start recording';release(output);started=false;return}
    return finish()
   }
   paint();c.toBlob(b=>{if(ticket===session&&b)edit(b,target,fx)},'image/jpeg',.94)
  }
  shutter.onpointerdown=e=>{shutter.setPointerCapture(e.pointerId);down()}
  shutter.onpointerup=shutter.onpointercancel=up;shutter.oncontextmenu=e=>e.preventDefault()
  shutter.onkeydown=e=>{if([' ','Enter'].includes(e.key))down()};shutter.onkeyup=up
 }
 async function voice(room){
  if(!window.MediaRecorder||!navigator.mediaDevices)return toast('Voice recording is unavailable in this browser.')
  const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}})
  stop();stream=mic;pane.hidden=false
  pane.innerHTML='<div class="panel"><header><h2>Voice message</h2><b id="length">0:00</b></header><div class="panelBody"><button class="primary" id="finishVoice">Stop and preview</button><button class="secondary" id="cancelVoice">Cancel</button></div></div>'
  const rec=record(mic),t=Date.now(),ticket=session
  const interval=setInterval(()=>{const s=(Date.now()-t)/1000;$('#length').textContent=duration(s);if(s>90)$('#finishVoice').click()},250)
  dispose=()=>{clearInterval(interval);rec.finish()}
  $('#cancelVoice').onclick=stop
  $('#finishVoice').onclick=guard(async()=>{
   clearInterval(interval)
   const blob=await rec.finish();release(mic)
   if(ticket!==session)return
   mediaUrl=URL.createObjectURL(blob)
   $('#finishVoice').insertAdjacentHTML('beforebegin','<audio controls src="'+mediaUrl+'"></audio>')
   $('#finishVoice').textContent='Send voice message'
   $('#finishVoice').onclick=guard(async e=>{
    const button=e.currentTarget;button.disabled=true
    try{const x=await api('upload',blob);await api('send',{room,media:x.id});stop();await ctx.refresh()}finally{button.disabled=false}
   })
  })
 }
 function edit(blob,target,fx=0){
  stop()
  if(!blob||blob.size>24*1024*1024)return toast('Choose media up to 24 MB.')
  const video=blob.type.startsWith('video')
  if(!video&&!blob.type.startsWith('image'))return toast('Choose an image or video.')
  const ticket=session
  pane.hidden=false;mediaUrl=URL.createObjectURL(blob)
  pane.innerHTML=`<div class="editor"><div class="previewBox"><canvas></canvas></div>
   <div class="editTools stack"><header><h2>Edit Blink</h2>${btn('close','Close editor','stopEdit')}</header>
   <input id="caption" maxlength="120" placeholder="Add a caption" aria-label="Caption">
   <div class="row"><select id="filter" aria-label="Filter">${names.map((n,i)=>'<option value="'+i+'" '+(fx===i?'selected':'')+'>'+n+'</option>').join('')}</select>
   ${btn('pen','Draw on media','draw')}<input id="ink" aria-label="Ink color" type="color" value="#ff385e"><button class="pill" id="undo">Undo</button></div>
   <div class="row spread" id="stickers">${['❤️','✨','😆','🐱','🌙','🔥'].map(x=>'<button>'+x+'</button>').join('')}${'FaceDetector' in window?'<button id="face" title="Track a face">👓</button>':''}</div>
   <small id="hint">Pick a sticker and tap the preview to place it.</small>
   ${video?'<div id="trim"><div class="row"><button class="pill" id="playClip">Play</button><input type="range" id="seek" min="0" step=".05" value="0" aria-label="Seek"></div><div class="row"><label>Start (s)<input type="number" id="from" min="0" step=".1" value="0"></label><label>End (s)<input type="number" min=".1" step=".1" id="toClip"></label></div><small>Edited clips export in real time, up to 45 seconds.</small></div>':''}
   <label class="field">In chat<select id="seconds"><option value="0">Normal chat expiry</option><option value="3">View once · 3s</option><option value="5">View once · 5s</option><option value="10">View once · 10s</option><option value="30">View once · 30s</option></select></label>
   <button id="continue" class="primary" disabled>Send to…</button><div class="actions"><button id="store" class="secondary" disabled>Save to vault</button><button id="post" class="secondary" disabled>My story</button></div>
   </div></div>`
  $('[data-do=stopEdit]').onclick=stop
  const src=document.createElement(video?'video':'img'),c=$('canvas',pane),g=c.getContext('2d'),caption=$('#caption')
  const ink=$('#ink'),filter=$('#filter'),seek=$('#seek'),begin=$('#from'),end=$('#toClip')
  let drawings=[],pen=false,sticker='',line,face=false,box,detecting=false,detector,sound,active,rendering=false
  src.playsInline=true;src.preload='auto'
  dispose=()=>{if(video){src.pause();src.removeAttribute('src');src.load()}sound?.close();release(active)}
  function paint(){
   if(ticket!==session||!c.width)return
   g.save();g.filter=effects[+filter.value];g.drawImage(src,0,0,c.width,c.height);g.restore()
   g.lineWidth=c.width*.009;g.lineCap='round';g.lineJoin='round';g.textAlign='center';g.textBaseline='middle'
   for(const d of drawings){
    if(d.sticker){g.font=(c.width*.15)+'px "Segoe UI Emoji",sans-serif';g.fillText(d.sticker,d.x,d.y)}
    else{g.beginPath();g.strokeStyle=d.color;for(const p of d.points)g.lineTo(...p);g.stroke()}
   }
   if(face&&!detecting){
    detecting=true
    detector.detect(src).then(x=>box=x[0]?.boundingBox).catch(()=>{face=false;toast('Face detection unavailable')}).finally(()=>{detecting=false})
   }
   if(face&&box){
    const k=c.width/(src.videoWidth||src.naturalWidth)
    g.font=(box.width*k*.85)+'px sans-serif';g.fillText('👓',(box.x+box.width/2)*k,(box.y+box.height*.4)*k)
   }
   if(caption.value){
    const size=c.width*.047
    g.font='bold '+size+'px sans-serif'
    const lines=['']
    for(const ch of caption.value){
     if(g.measureText(lines.at(-1)+ch).width>c.width*.92)lines.push('')
     lines[lines.length-1]+=ch
    }
    const h=(lines.length*1.26+.5)*size,y=Math.min(c.height*.75,c.height-h)
    g.fillStyle='#0009';g.fillRect(0,y,c.width,h);g.fillStyle='white'
    lines.forEach((l,i)=>g.fillText(l,c.width/2,y+(.88+i*1.26)*size))
   }
   if(video&&!rendering)seek.value=src.currentTime
  }
  function ready(){
   if(ticket!==session)return
   const w=src.videoWidth||src.naturalWidth,h=src.videoHeight||src.naturalHeight,k=Math.min(1,1600/Math.max(w,h))
   if(!w||!h)return
   c.width=Math.max(2,Math.round(w*k/2)*2);c.height=Math.max(2,Math.round(h*k/2)*2)
   if(video){
    const time=Number.isFinite(src.duration)?src.duration:45
    seek.max=time;begin.max=end.max=time;end.value=Math.min(45,time).toFixed(2)
    src.onended=()=>$('#playClip')&&($('#playClip').textContent='Play')
    $('#playClip').onclick=guard(async()=>{
     if(src.paused){if(src.currentTime>=+end.value||src.currentTime<+begin.value)src.currentTime=+begin.value;await src.play()}
     else src.pause()
     $('#playClip').textContent=src.paused?'Play':'Pause'
    })
    seek.oninput=()=>src.currentTime=+seek.value
    begin.onchange=()=>src.currentTime=+begin.value
   }
   const loop=()=>{
    if(ticket!==session)return
    if(video&&!rendering&&!src.paused&&src.currentTime>=+end.value){src.pause();$('#playClip').textContent='Play'}
    paint();frame=requestAnimationFrame(loop)
   }
   loop()
   for(const name of ['continue','store','post'])$('#'+name).disabled=false
  }
  src.onerror=()=>{if(ticket===session)toast('Unable to open this file. Try a JPEG or MP4.')}
  if(video)src.onloadeddata=ready;else src.onload=ready
  src.src=mediaUrl
  $('[data-do=draw]').onclick=e=>{sticker='';pen=!pen;e.currentTarget.classList.toggle('blue',pen);$('#hint').textContent=pen?'Draw directly on the preview.':'Choose a sticker, then tap the preview.'}
  $$('#stickers button').forEach(el=>el.onclick=()=>{
   if(el.id==='face'){face=!face;if(face)detector=new FaceDetector({fastMode:true,maxDetectedFaces:1});return}
   pen=false;$('[data-do=draw]').classList.remove('blue');sticker=el.textContent;$('#hint').textContent='Tap the preview to place '+sticker
  })
  $('#undo').onclick=()=>drawings.pop()
  const xy=e=>{const rect=c.getBoundingClientRect();return [(e.clientX-rect.left)*c.width/rect.width,(e.clientY-rect.top)*c.height/rect.height]}
  c.onpointerdown=e=>{
   const [x,y]=xy(e)
   if(sticker)drawings.push({x,y,sticker})
   if(pen){c.setPointerCapture(e.pointerId);line={color:ink.value,points:[[x,y],[x+.01,y]]};drawings.push(line)}
  }
  c.onpointermove=e=>{if(line)line.points.push(xy(e))};c.onpointerup=c.onpointercancel=()=>line=null
  async function output(){
   if(!video)return new Promise(resolve=>{paint();c.toBlob(resolve,'image/jpeg',.93)})
   if(+begin.value<0||+end.value<=+begin.value||+end.value-Number(begin.value)>45.01||+end.value>src.duration+.1)throw Error('Pick a valid clip up to 45 seconds.')
   if(!drawings.length&&!face&&!caption.value&&!+filter.value&&!+begin.value&&(!Number.isFinite(src.duration)||Math.abs(+end.value-src.duration)<.02))return blob
   if(!c.captureStream||!window.MediaRecorder)throw Error('This browser cannot export video edits.')
   src.pause();src.currentTime=+begin.value
   if(src.seeking)await new Promise(resolve=>src.addEventListener('seeked',resolve,{once:true}))
   active=c.captureStream(24)
   if(!sound){
    sound=new AudioContext()
    const node=sound.createMediaElementSource(src)
    sound.out=sound.createMediaStreamDestination()
    node.connect(sound.out);node.connect(sound.destination)
   }
   await sound.resume();active.addTrack(sound.out.stream.getAudioTracks()[0].clone())
   const rec=record(active)
   rendering=true
   try{
    await src.play()
    await new Promise(resolve=>{const t=setInterval(()=>{if(ticket!==session||src.ended||src.currentTime>=+end.value){clearInterval(t);resolve()}},40)})
    src.pause();return await rec.finish()
   }finally{rendering=false;release(active)}
  }
  for(const name of ['continue','post','store'])$('#'+name).onclick=guard(async()=>{
    if(!ctx.state.me){
     const guestOutput=await output()
     if(ticket!==session)return
     pending={blob:guestOutput,target,fx:0}
     stop();$('#nav [data-do=inbox]').click();toast('Sign in to save or send. This file stays in this tab.');return
    }
    const seconds=+$('#seconds').value
    const controls=$$('.editTools button,.editTools input,.editTools select')
    controls.forEach(el=>el.disabled=true)
    $('#'+name).textContent='Preparing…'
    try{
     const result=await output()
     if(ticket!==session)return
     if(!result||result.size>24*1024*1024)throw Error('File too large. Shorten your clip.')
     const media=(await api('upload',result)).id
     if(ticket!==session)return
     if(name==='store'){
      await api('store',{media,save:true});toast('Saved to your private vault')
     }else sendTo(media,name==='post',seconds,target)
    }finally{
     controls.forEach(el=>el.disabled=false)
     if(ticket===session)$('#'+name).textContent={continue:'Send to…',store:'Save to vault',post:'My story'}[name]
    }
  })
 }
 function sendTo(media,post,seconds,target){
   const s=ctx.state
   const rows=(post?s.friends:s.rooms).map(x=>{
    const p=post?x:x.title?{photo:x.icon}:x.members.find(v=>v.id!==s.me.id)
    return `<label class="person">${avatar(p,38)}<b class="grow cut">${esc(post?x.name:ctx.title(x))}</b><input type="checkbox" value="${x.id}" ${!post&&x.id===target?'checked':''}></label>`
   }).join('')
   modal(post?'My story':'Send to',`${post?`<p>Stories expire after 24 hours.</p><select id="audience"><option value="friends">Friends only</option><option value="private">Only me</option><option value="custom">Selected friends</option><option value="discover">Public Discover · review required</option></select><input id="storyCaption" maxlength="300" placeholder="Story description">`:seconds?'<p>Timed media can still be recorded or copied by the recipient.</p>':''}
   <div id="targets" ${post?'hidden':''}>${rows||'<p>Add friends to share privately.</p>'}</div>
   ${!post&&!rows?'<button id="saveOnly" class="primary">Save to vault instead</button>':'<button id="deliver" class="primary">'+(post?'Post story':'Send')+'</button>'}`)
   if(post)$('#audience').onchange=e=>$('#targets').hidden=e.target.value!=='custom'
   if($('#saveOnly'))$('#saveOnly').onclick=guard(async()=>{await api('store',{media,save:true});stop();close();toast('Saved to your private vault')})
   else $('#deliver').onclick=guard(async e=>{
    const ids=$$('#targets input:checked').map(el=>el.value),a=$('#audience')?.value,b=e.currentTarget
    if((!post||a==='custom')&&!ids.length)return toast('Choose at least one person.')
    if(a==='discover'&&!confirm('Submit for review? If approved, everyone on Blink can see your username and post.'))return
    b.disabled=true
    try{
     if(post)await api('post',{media,caption:$('#storyCaption').value,audience:a==='custom'?ids:a})
     else await api('send',{rooms:ids,media,seconds})
     stop();close();toast(post?a==='discover'?'Submitted for review':'Story posted':'Sent')
     await ctx.refresh()
    }finally{b.disabled=false}
   })
 }
 return {start,edit,stop,voice,resume:()=>{if(pending){const p=pending;pending=null;edit(p.blob,p.target,p.fx)}}}
}
