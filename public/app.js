import {$,$$,esc,icon,btn,avatar,file,age,toast,api,modal,close,showMedia,guard} from './ui.js'
import {createCamera} from './camera.js'
import {createCalls} from './calls.js'
import {createStories} from './stories.js'

let state={},roomId='',inbox=false,ws,delay=500,retry,queued=false,refreshing=false,query='',reply=0,history=[],actionSeq=0,mode='login',typingTimer,lastTyped=0,authCode='',lens=0
const rail=$('#rail'),home=$('#home'),chat=$('#chat'),nav=$('#nav'),app=$('#app')
const room=()=>state.rooms?.find(r=>r.id===roomId)
const other=r=>r.members.find(p=>p.id!==state.me.id)
const title=r=>r.title||other(r)?.name||'Chat'
const portrait=r=>r.title?{photo:r.icon,avatar:'2,1,5,3'}:other(r)
const dm=u=>state.rooms.find(r=>!r.title&&other(r)?.id===u)
const act=(a,text,c='secondary',data='')=>`<button type="button" class="${c}" data-do="${a}" ${data}>${text}</button>`
const empty=(i,h,p,action='')=>`<div class="empty">${icon(i,38)}<h2>${esc(h)}</h2><p>${esc(p)}</p>${action}</div>`
const brand='<img class="mark" src="/assets/mark.svg" alt="">'
const ctx={get state(){return state},room,title,dm,act,refresh,openChat,showHome,layout,sendLive,empty,report,
 compose:(blob,targets)=>camera.edit(blob,targets),viewStory:(id)=>stories.open(id)}
const camera=createCamera(ctx),calls=createCalls(ctx),stories=createStories(ctx)
document.documentElement.classList.toggle('light',localStorage.blinkTheme==='light')
const themeBtn=()=>btn(document.documentElement.classList.contains('light')?'moon':'sun','Change theme','theme')
const emojis=['❤️','😂','🔥','😭','🥲','🥳','💛','✨','😆','🌙','🎧','💯','😮','✌️','🤍','🫶','🌸','💔','👀','🤔','🙃','🐈','📸','🙌']
const emojiBar=(a,n=24)=>`<div class="emojis">${emojis.slice(0,n).map(e=>act(a,e,'plain','data-val="'+e+'"')).join('')}</div>`
function layout(){
 const logged=!!state.me,watching=!$('#story').hidden
 app.classList.toggle('inbox',inbox)
 home.hidden=!!roomId||watching
 chat.hidden=!roomId
 nav.hidden=false
 nav.innerHTML=[['chats',logged?'Chats':'Sign in','inbox',inbox||roomId&&!watching],['camera','Camera','home',!inbox&&!roomId&&!watching],['play','Discover','discover',watching],['save','Vault','vault',false]].map(([i,t,a,on])=>act(a,icon(i,23)+t,on?'on':'')).join('')
}
function showHome(){stories.stop();roomId='';inbox=false;reply=0;chat.innerHTML='';layout();if(state.me)contacts()}
function renderHome(){
 home.innerHTML=`<img class="hero" alt="" src="/assets/hero.webp">
 <div class="cameraCard"><button class="launch" data-do="capture"><span class="glass"><svg viewBox="0 0 100 92" fill="white"><path fill-rule="evenodd" d="M31 13Q34 4 43 4H57Q66 4 69 13L71 17Q94 17 96 36Q100 55 94 75Q90 87 64 88H36Q10 87 6 75Q0 55 4 36Q6 17 29 17ZM73 50a23 23 0 1 0-46 0a23 23 0 1 0 46 0M63 50a13 13 0 1 1-26 0a13 13 0 1 1 26 0"/></svg></span><span>Open the camera<br>to send a Blink</span></button>
 <div class="lenses">${['Original','Ember','Orchid','Silver'].map((l,i)=>`<button class="lens ${lens===i?'selected':''}" data-do="lens" data-val="${i}" aria-label="${l} filter" title="${l}"></button>`).join('')}</div></div>
 <div class="tools">${btn('gallery','Upload media','upload')}${btn('save','Private vault','vault')}${btn('expand','Fullscreen','fullscreen')}</div>`
}
function auth(next=mode){
 mode=next
 const reg=mode==='register',sign=mode==='login',reset=mode==='reset',mail=!sign&&!reset
 const heading={login:'Welcome back',register:'Join Blink',forgot:'Reset password',resend:'Verify email',reset:'New password'}[mode]
 rail.innerHTML=`<header class="authHeader"><div class="brand">${brand}Blink</div>${themeBtn()}</header>
 <div class="auth"><div><h1>${heading}</h1><p>${sign?'Sign in to catch up with your friends.':reg?'Create your account to chat and share.':reset?'Choose a new password for your account.':'Enter your email to request a new link.'}</p></div>
 <form id="authForm" class="stack">
 ${reg?'<label>Display name<input required name="name" maxlength="36" autocomplete="nickname" placeholder="Your name"></label><label>Username<input required name="username" minlength="3" maxlength="24" pattern="[a-zA-Z0-9_]{3,24}" autocomplete="username" placeholder="Pick a username"></label>':''}
 ${mail?'<label>Email<input required type="email" name="email" autocomplete="email" placeholder="you@example.com"></label>':''}
 ${sign?'<label>Username or email<input required name="login" autocomplete="username" placeholder="Username or email"></label>':''}
 ${reg||sign||reset||(mode==='resend'&&state.firebase)?`<label>Password<span class="pass"><input required type="password" name="password" minlength="12" maxlength="128" placeholder="${sign?'Password':'At least 12 characters'}" autocomplete="${sign?'current-password':'new-password'}">${btn('eye','Show or hide password','reveal','plain')}</span></label>`:''}
 ${reg?'<label class="checkbox"><input type="checkbox" required name="age"> I’m at least 13 years old</label>':''}
 ${sign?act('forgot','Forgot password?','link'):''}
 <button class="primary">${sign?'Sign in':reg?'Create account':reset?'Change password':'Send link'}${icon('next',18)}</button>
 </form>${sign?`<div class="or">or</div>${act('register','Create account')}`:act('login','Back to sign in','link')}
 ${sign?act('resend','Resend verification email','link'):''}</div>
 <div class="row authFoot">${icon('lock',16)}${state.local?'Local workspace':'Private by default'}</div>`
 $('#authForm').onsubmit=guard(async e=>{
  e.preventDefault()
  const f=e.currentTarget,b=Object.fromEntries(new FormData(f)),button=$('button.primary',f)
  button.disabled=true;button.textContent='One moment…'
  try{
   const result=await api(mode,{...b,age:!!b.age,code:authCode})
   if(result.id){await boot();return}
   if(reset){mode='login';authCode='';state.me=null}
   auth('login')
   toast(reset?'Password updated. Sign in again.':result.localMail?'Check the local development mailbox in the data folder.':'Check your email for a link if the address is registered.')
  }finally{button.disabled=false;button.textContent=sign?'Sign in':reg?'Create account':reset?'Change password':'Send link'}
 })
 layout()
}
function sidebar(){
 rail.innerHTML=`<header class="topbar"><button aria-label="Profile and privacy" data-do="profile">${avatar(state.me,38)}</button>
 <button class="logo" aria-label="Camera home" data-do="home">${brand}</button>
 <div class="tools">${btn('add','Add friends','friends')}${btn('chat','New chat','new','blue')}</div></header>
 <div id="prompt"></div><div class="search">${icon('search',18)}<input type="search" aria-label="Search chats" placeholder="Search" id="q" value="${esc(query)}">${btn('play','Discover stories','discover','plain')}</div>
 <div class="stories"></div><div id="contacts" class="scroll"></div>`
 $('#q').oninput=e=>{query=e.target.value;contacts()}
 contacts()
}
function contacts(){
 if(!$('#contacts'))return
 const s=state,requests=s.requests.length
 $('#prompt').innerHTML=requests?`<button class="banner" style="width:100%" data-do="friends">${icon('add',25)}${requests} friend request${requests===1?'':'s'}${icon('next')}</button>`:
 !localStorage.blinkDismissed&&window.Notification?.permission==='default'?`<div class="banner">${icon('bell',29)}<button class="grow" data-do="notify"><b>Keep up with your friends</b><small><u>Enable notifications</u> for new messages and incoming calls</small></button>${btn('close','Dismiss','dismissBanner','plain')}</div>`:''
 const groups=new Map()
 for(const story of s.stories)if(!groups.has(story.u)||!story.viewed)groups.set(story.u,story)
 $('.stories').innerHTML=act('capture','<span class="addStory">'+icon('plus')+'</span>My story','storyChip')+
 [...groups.values()].map(st=>act('story',avatar(st.author,49)+'<span class="cut">'+esc(st.u===s.me.id?'My posts':st.author.name)+'</span>','storyChip '+(st.viewed?'seen':''),'data-val="'+st.id+'"')).join('')+
 act('friends','<span class="addStory">'+icon('add')+'</span>Friends','storyChip')+act('discover','<span class="addStory">'+icon('play')+'</span>Discover','storyChip')
 $('#contacts').innerHTML=s.rooms.filter(r=>(title(r)+' '+r.members.map(x=>x.username).join(' ')).toLowerCase().includes(query.toLowerCase())).map(r=>{
  const x=r.last,own=x?.u===s.me.id
  const status=!x?(r.title?r.members.length+' members':'Say hello'):own?receipt(r,x.seq):r.unread?(x.kind==='missed'?'Missed call':x.file?'New media':'New chat'):'Opened'
  return `<div class="contact ${r.id===roomId?'active':''}"><button class="grow" data-do="chat" data-val="${r.id}">${avatar(portrait(r),51)}
  <span class="grow"><strong class="cut">${esc(title(r))}</strong><span class="status ${r.unread?'unread':''}">${icon(own?'send':'chats',15)}${status} · ${age(x?.created||r.created)} ${r.streak?' · '+r.streak+' 🔥':''}</span></span>
  ${r.unread?'<span class="badge">'+r.unread+'</span>':''}</button>${btn('camera','Send a Blink','quick','plain','data-val="'+r.id+'"')}</div>`
 }).join('')||empty('chats',query?'No matching chats':'Your chats start here',query?'Try another name or search for a friend.':'Add someone by username to start a chat or a call.',act('friends','Add friends','primary'))
}
function receipt(r,m){
 const n=r.receipts.filter(x=>x.seen>=m).length
 return n?'Read'+(r.title?' by '+n:''):r.receipts.some(x=>x.delivered>=m)?'Delivered':'Sent'
}
function sendLive(payload){
 if(ws?.readyState!==1)throw Error('Reconnecting. Try again in a moment.')
 ws.send(JSON.stringify(payload))
}
function alertUser(text){
 if(document.hidden&&window.Notification?.permission==='granted')try{new Notification('Blink',{body:text,icon:'/assets/mark.svg'})}catch{}
 else toast(text)
}
function connect(){
 clearTimeout(retry)
 if(ws){ws.onclose=null;ws.close()}
 ws=new WebSocket(location.origin.replace('http','ws')+'/live')
 ws.onopen=()=>{delay=500;$('#offline').hidden=true;calls.resume();refresh()}
 ws.onclose=e=>{
   if(e.code===4001)return location.reload()
   $('#offline').hidden=false;retry=setTimeout(connect,delay);delay=Math.min(delay*1.7,12000)
 }
 ws.onmessage=guard(async e=>{
  const x=JSON.parse(e.data)
  if(x.kind==='ready')return
  if(x.kind==='call'){if(x.op==='invite'&&document.hidden)alertUser('Incoming call');return calls.event(x)}
  if(x.kind==='error'){calls.fail();return toast(x.message)}
  if(x.kind==='typing'){
   if(roomId===x.room&&$('#typing')){
    $('#typing').textContent=(room()?.members.find(p=>p.id===x.from)?.name||'Someone')+' is typing…'
    clearTimeout(typingTimer);typingTimer=setTimeout(()=>{if($('#typing'))$('#typing').textContent=''},2200)
   }
   return
  }
  if(x.kind==='request'&&x.from!==state.me.id)alertUser('New friend request')
  if(x.kind==='message'&&x.from!==state.me.id&&(document.hidden||x.room!==roomId))alertUser('You have a new message')
  await refresh()
 })
}
async function boot(){
 const params=new URLSearchParams(location.hash.slice(1)), managed=new URLSearchParams(location.search)
 if(managed.get('mode')==='verifyEmail'&&managed.get('oobCode'))params.set('verify',managed.get('oobCode'))
 if(managed.get('mode')==='resetPassword'&&managed.get('oobCode'))params.set('reset',managed.get('oobCode'))
 if(params.has('verify')||params.has('reset')){
  window.history.replaceState(null,'','/')
  if(params.has('verify'))await guard(async()=>{await api('verify',{code:params.get('verify')});toast('Email verified')})()
  else{authCode=params.get('reset');mode='reset'}
 }
 state=await api('state')
 renderHome()
 if(!state.me||mode==='reset'){inbox=true;auth(mode);return}
 inbox=false;sidebar();layout();connect();camera.resume()
}
async function refresh(){
 if(!state.me)return
 if(refreshing){queued=true;return refreshing}
 refreshing=(async()=>{
  do{
   queued=false
   const next=await api('state')
   if(!next.me||next.me.id!==state.me.id)return location.reload()
   state=next
   if(roomId&&!room())showHome()
   contacts()
   for(const r of state.rooms)if(r.last&&r.last.u!==state.me.id&&r.unread&&r.id!==roomId&&delivered.get(r.id)!==r.last.seq){
    delivered.set(r.id,r.last.seq);api('receipt',{room:r.id,seq:r.last.seq}).catch(()=>delivered.delete(r.id))
   }
   if(roomId)await loadChat()
  }while(queued)
 })()
 try{await refreshing}finally{refreshing=null}
}
const delivered=new Map()
function friendRow(p,buttons=''){
 return `<div class="person">${avatar(p,39)}<span class="grow cut"><b>${esc(p.name)}</b><small class="cut">@${esc(p.username)}</small></span>${buttons}</div>`
}
function friendBtn(p,a,text){return act('friend',text,'pill','data-val="'+p.id+'" data-op="'+a+'"')}
function friends(){
 const s=state
 const show=p=>friendRow(p,dm(p.id)?act('chat','Chat','pill','data-val="'+dm(p.id).id+'"'):s.sent.some(q=>q.id===p.id)?friendBtn(p,'remove','Cancel'):s.requests.some(q=>q.id===p.id)?friendBtn(p,'accept','Accept')+friendBtn(p,'remove','Ignore'):friendBtn(p,'add','Add'))
 const section=(h,ls)=>ls.length?'<h3>'+h+'</h3>'+ls.map(show).join(''):''
 modal('Add friends','<div class="search">'+icon('search')+'<input id="lookup" placeholder="Search by exact username" maxlength="24"></div><div id="matches"></div><div id="friendList">'+(section('Added me',s.requests)+section('People you may know',s.suggest)+section('Sent requests',s.sent)+section('My friends',s.friends)||empty('add','Find your people','Share your username @'+s.me.username+' with friends.'))+'</div>')
 let timer
 $('#lookup').oninput=e=>{
  clearTimeout(timer)
  const q=e.target.value.trim()
  $('#friendList').hidden=!!q
  $('#matches').textContent=q?'Type at least three letters.':''
  if(q.length>=3)timer=setTimeout(guard(async()=>{
   const results=await api('search',{q})
   if($('#lookup')?.value.trim()===q)$('#matches').innerHTML=results.map(show).join('')||'<p>No matches. Check the spelling.</p>'
  }),250)
 }
}
function newChat(){
 const s=state
 if(!s.friends.length)return friends()
 modal('New chat','<div class="search">'+icon('search')+'<input id="to" placeholder="To…"></div><div id="choose">'+s.friends.map(p=>`<label class="row">${friendRow(p)}<input type="checkbox" value="${p.id}"></label>`).join('')+'</div><input id="groupName" maxlength="45" hidden placeholder="Group name"><button id="startChat" class="primary">Chat</button>')
 $('#to').oninput=e=>$$('#choose label').forEach(l=>l.hidden=!l.textContent.toLowerCase().includes(e.target.value.toLowerCase()))
 $('#choose').onchange=()=>{$('#groupName').hidden=$$('#choose input:checked').length<2;$('#startChat').textContent=$('#groupName').hidden?'Chat':'Create group'}
 $('#startChat').onclick=guard(async()=>{
  const users=$$('#choose input:checked').map(n=>n.value)
  if(!users.length)return toast('Choose a friend first.')
  const rid=users.length===1?dm(users[0]).id:(await api('group',{title:$('#groupName').value,users})).id
  await refresh();await openChat(rid)
 })
}
function profile(){
 const p=state.me
 let avatarData=p.avatar.split(',').map(Number),photo=p.photo
 modal('Profile & privacy',`<div class="spread"><div class="row"><div id="portrait">${avatar(p,65)}</div><div><b>@${esc(p.username)}</b><small class="cut">${p.verified?'Email verified':'Email unverified'}</small></div></div>${themeBtn()}</div>
 <label class="field">Display name<input id="display" maxlength="36" value="${esc(p.name)}"></label>
 <div class="actions"><button class="pill" id="picture">Upload photo</button><button class="pill" id="custom">Use avatar</button></div>
 <div class="actions">${['Color','Skin','Hair','Style'].map((v,i)=>`<button class="pill" style="padding:0 5px" data-part="${i}">${v}</button>`).join('')}</div>
 <label class="checkbox"><input id="presence" type="checkbox" ${p.presence?'checked':''}> Show friends when I’m online</label>
 <label class="checkbox"><input id="findable" type="checkbox" ${p.discoverable?'checked':''}> Allow partial search and suggestions</label>
 <small>Friends can find your exact username. Location is off unless you share it in a chat.</small>
 <button class="primary" id="saveProfile">Save changes</button>
 <h3>Milestones</h3><p>${state.friends.length?'✓ First connection':'Add your first friend to unlock a milestone'}${state.rooms.some(r=>r.streak>=3)?' · ✓ Three days together':''}${state.rooms.some(r=>r.title)?' · ✓ Group starter':''}</p>
 ${state.blocked.length?'<h3>Blocked</h3>'+state.blocked.map(q=>friendRow(q,friendBtn(q,'unblock','Unblock'))).join(''):''}
 ${act('notify','Browser notifications')}${act('logout','Sign out')}${act('deleteAccount','Delete account','danger')}`)
 const update=()=>$('#portrait').innerHTML=avatar({avatar:avatarData.join(','),photo},65)
 $('#picture').onclick=()=>pickPhoto(x=>{photo=x;update()})
 $('#custom').onclick=()=>{photo=null;update()}
 $$('[data-part]').forEach(el=>el.onclick=()=>{const i=el.dataset.part;photo=null;avatarData[i]=(avatarData[i]+1)%6;update()})
 $('#saveProfile').onclick=guard(async()=>{
  await api('profile',{name:$('#display').value,avatar:avatarData.join(','),photo,presence:$('#presence').checked,discoverable:$('#findable').checked})
  close();await refresh();sidebar();toast('Profile saved')
 })
}
function pickPhoto(done){
 const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/webp,image/png'
 input.onchange=guard(async()=>{const blob=input.files[0];if(blob){if(blob.size>4000000)return toast('Choose a photo under 4 MB');done((await api('upload',blob)).id)}})
 input.click()
}
function report(user,subject='profile'){
 modal('Report',`<p>Describe what happened. Your report goes to the site moderator.</p><textarea id="reason" maxlength="600" rows="4" placeholder="What should we review?"></textarea><button id="reportSubmit" class="danger">Submit report</button>`)
 $('#reportSubmit').onclick=guard(async()=>{await api('report',{user,subject,reason:$('#reason').value});close();toast('Report submitted')})
}
function settings(){
 const r=room(),p=other(r),admin=r.owner===state.me.id
 let photo=r.icon
 const options=(obj,val)=>Object.entries(obj).map(([k,v])=>`<option value="${k}" ${k==val?'selected':''}>${v}</option>`).join('')
 modal(title(r),`${admin?`<input id="groupTitle" maxlength="45" value="${esc(r.title)}"><button class="pill" id="setIcon">Change group picture</button>`:''}
 <label class="field">Chat wallpaper<select id="wall">${options({midnight:'Night cats',velvet:'Velvet',ocean:'Ocean',plain:'Plain'},r.wall)}</select></label>
 <label class="field">New messages expire after<select id="ttl" ${r.title&&!admin?'disabled':''}>${options({60:'1 minute',3600:'1 hour',86400:'24 hours',604800:'7 days',0:'Keep until deleted'},r.ttl)}</select></label>
 <small>Expiration applies to everyone. Saving a message keeps it in this conversation until everyone unsaves it.</small><button class="primary" id="saveSettings">Save settings</button>
 ${r.members.filter(q=>q.id!==state.me.id).map(q=>friendRow(q,act('report','Report','link','data-val="'+q.id+'"')+friendBtn(q,'block','Block'))).join('')}
 ${r.title?act('leave','Leave group','danger'):friendBtn(p,'remove','Remove friend')}`)
 if(admin)$('#setIcon').onclick=()=>pickPhoto(x=>{photo=x;$('#setIcon').textContent='New photo selected'})
 $('#saveSettings').onclick=guard(async()=>{await api('room',{room:r.id,wall:$('#wall').value,ttl:+$('#ttl').value,title:$('#groupTitle')?.value,icon:photo});close();await refresh()})
}

async function openChat(rid){
 close();stories.stop()
 if(!state.rooms.some(r=>r.id===rid))await refresh()
 if(!state.rooms.some(r=>r.id===rid))return toast('Chat unavailable')
 roomId=rid;reply=0;inbox=false;history=[];layout();contacts()
 chat.innerHTML=`<header><div class="row">${btn('back','Back to chats','back')}<button id="chatName" class="grow" style="justify-content:flex-start" data-do="roomSettings"></button></div>
 <div class="row callBtns" style="flex:none">Call${btn('video','Video call','videoCall')}${btn('phone','Voice call','voiceCall')}</div>${btn('more','Chat settings','roomSettings')}</header>
 <div class="wall"><div id="log"><div class="skeleton"></div></div><div id="typing" class="sub"></div><div id="reply"></div>
 <form id="composer" class="row composer">${btn('camera','Camera','capture')}${btn('plus','Attachments','attach','plain')}<input autocomplete="off" maxlength="3000" id="text" placeholder="Send a chat" aria-label="Message">${btn('smile','Emoji','emoji','plain')}${btn('mic','Record voice message','voice')}<button class="round blue" aria-label="Send" id="send" hidden>${icon('send')}</button></form></div>`
 const input=$('#text')
 input.oninput=()=>{
  const has=!!input.value.trim()
  $('#send').hidden=!has;$('[data-do=voice]').hidden=has
  if(ws?.readyState===1&&Date.now()-lastTyped>1200&&has){sendLive({op:'typing',room:rid});lastTyped=Date.now()}
 }
 $('#composer').onsubmit=guard(async e=>{
  e.preventDefault()
  const body=input.value.trim()
  if(!body||$('#send').disabled)return
  $('#send').disabled=true
  try{
   await api('send',{body,room:rid,reply})
   if(roomId!==rid)return
   if(input.value.trim()===body)input.value=''
   setReply(0);input.oninput();await refresh();if($('#log'))$('#log').scrollTop=$('#log').scrollHeight
  }finally{if($('#send'))$('#send').disabled=false}
 })
 await loadChat(true)
 if(matchMedia('(min-width:761px)').matches)input.focus()
}
function setReply(seq){
 reply=seq
 $('#reply').innerHTML=seq?`<div class="row composer"><span class="grow cut">Replying to ${esc(history.find(m=>m.seq===seq)?.body||'Media')}</span>${btn('close','Cancel reply','cancelReply')}</div>`:''
}
let historyRequest=0
async function loadChat(first=false,before){
 const r=room(),ticket=++historyRequest
 if(!r)return
 const ms=await api('messages',{room:r.id,before})
 if(roomId!==r.id||ticket!==historyRequest)return
 $('.wall').className='wall '+r.wall
 $('#chatName').innerHTML=avatar(portrait(r),37)+'<span class="cut">'+esc(title(r))+'</span>'
 const log=$('#log'),h=log.scrollHeight,top=log.scrollTop,atEnd=h-top-log.clientHeight<100
 const prev=history
 history=before?ms.concat(history):ms
 if(!first&&!before&&prev.length&&JSON.stringify(history)===JSON.stringify(prev)){
  const receiptEl=$('.receipt',log)
  if(receiptEl&&ms.length)receiptEl.textContent=receipt(r,ms.at(-1).seq)
 }else{
  let lastDay=''
  const html=history.map(x=>{
   const own=x.u===state.me.id,dt=new Date(x.created),date=dt.toLocaleDateString(undefined,{month:'long',day:'numeric'}),day=date===lastDay?'':'<span class="date">'+esc(date.toUpperCase())+'</span>'
   lastDay=date
   const quoted=history.find(y=>y.seq===x.reply),replyHtml=x.reply?'<div class="quote">↳ '+esc(quoted?.body||(quoted?'Media':'Original unavailable'))+'</div>':''
   const media=x.media?(x.mime.startsWith('image')?act('photo',showMedia(x),'plain','data-val="'+x.seq+'"'):showMedia(x)):x.seconds?(x.opened?'<small>Opened</small>':act('timed',icon('eye')+' Open for '+x.seconds+'s','pill','data-val="'+x.seq+'"')):''
   return day+`<article class="msg ${own?'mine':''}" data-seq="${x.seq}"><header><span>${own?'ME':esc(x.author?.name)} ${x.saved.length?' · Saved':''}</span>${act('messageMenu',(x.edited?'Edited · ':'')+dt.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+icon('more',17),'more','data-val="'+x.seq+'" aria-label="Message actions"')}</header>
   <div class="body">${replyHtml}${media}${esc(x.body)}</div>${x.reactions.length?act('messageMenu',x.reactions.map(y=>esc(y.emoji)).join(' '),'plain','data-val="'+x.seq+'"'):''}</article>`
  }).join('')
  const last=history.at(-1)
  log.innerHTML=(ms.length===80?act('older','Load earlier messages','pill'):'')+(html||(empty('chats','Start the conversation','Messages here follow your chat expiry settings.')))+(last?.u===state.me.id?'<span class="receipt">'+receipt(r,last.seq)+'</span>':'')
  if(before)log.scrollTop=log.scrollHeight-h+top
  else if(first||atEnd||!prev.length){log.scrollTop=log.scrollHeight;$$('img,video',log).forEach(el=>el.addEventListener(el.tagName==='IMG'?'load':'loadedmetadata',()=>{log.scrollTop=log.scrollHeight},{once:true}))}
  else log.scrollTop=top
 }
 const last=history.at(-1)
 if(last&&last.seq>r.seen&&!document.hidden&&(!inbox||innerWidth>760)&&($('#story').hidden||innerWidth>1120)&&$('#overlay').hidden&&$('#studio').hidden&&$('#call').hidden)await api('receipt',{room:r.id,seq:last.seq,read:true})
}
function messageMenu(seq){
 const x=history.find(y=>y.seq===seq)
 if(!x)return
 actionSeq=seq
 const own=x.u===state.me.id,saved=x.saved.includes(state.me.id)
 modal('Message',`${emojiBar('react',12)}
 ${x.reactions.length?'<p>'+x.reactions.map(y=>esc(room().members.find(p=>p.id===y.u)?.name)+' '+esc(y.emoji)).join(' · ')+'</p>':''}
 ${act('reply','Reply')}${!x.seconds&&x.kind!=='location'?act(saved?'unsave':'save',saved?'Unsave':'Save in chat'):''}
 ${own?(x.kind==='chat'&&!x.seconds?act('edit','Edit message'):'')+act('delete','Delete for everyone','danger'):act('report','Report message','danger','data-val="'+x.u+'" data-op="message-'+seq+'"')}`)
}
async function message(action,extra={}){
 const out=await api('message',{action,seq:actionSeq,room:roomId,...extra})
 close();await refresh();return out
}
async function viewPhoto(seq,timed){
 const x=history.find(m=>m.seq===seq)
 const data=timed?await api('message',{action:'open',seq,room:roomId}):x
 modal(timed?'Timed Blink':'Photo',showMedia({...x,...data})+'<p>'+esc(data.body)+'</p>',true)
 const el=$('#overlay .panelBody').firstElementChild
 el.style.maxHeight='72dvh';el.style.maxWidth='100%';el.style.objectFit='contain'
 if(timed){if(el.play)el.play().catch(()=>{});setTimeout(()=>{if(el.isConnected)close()},Math.max(0,data.until-Date.now()))}
}
async function vault(){
 const list=await api('vault')
 modal('Private vault',`<p>Only you can open this collection.</p><div class="gallery">${list.map((x,i)=>`<button data-file="${i}">${showMedia(x,false)}</button>`).join('')}</div>${!list.length?empty('save','Save a moment','Use Save to vault in the camera editor.'):''}${act('upload','Upload media','primary')}`,true)
 $$('[data-file]').forEach(el=>el.onclick=()=>{
  const x=list[el.dataset.file]
  modal('Saved media',showMedia(x)+'<button id="reuse" class="primary">Edit and share</button><button class="danger" id="removeFile">Remove from vault</button>',true)
  $('#reuse').onclick=guard(async()=>{const f=await fetch(file(x.id));if(!f.ok)throw Error('File unavailable');close();camera.edit(await f.blob(),roomId)})
  $('#removeFile').onclick=guard(async()=>{await api('store',{media:x.id,save:false});await vault()})
 })
}
function chooseUpload(){
 const el=document.createElement('input');el.type='file';el.accept='image/png,image/webp,image/jpeg,video/webm,video/mp4'
 el.onchange=()=>{if(el.files[0]){close();camera.edit(el.files[0],roomId)}}
 el.click()
}
function shareLocation(){
 if(!navigator.geolocation)return toast('Location is unavailable in this browser.')
 const rid=roomId
 modal('Share approximate location?',`<p>Send a single location rounded to roughly 10 km in ${esc(title(room()))}. Everyone in this chat can see it for 15 minutes and may copy it. No live tracking.</p><button id="locate" class="primary">Allow once and share</button>${act('dismiss','Cancel')}`)
 $('#locate').onclick=()=>{
  $('#locate').disabled=true
  navigator.geolocation.getCurrentPosition(guard(async pos=>{
   if(!$('#locate')||rid!==roomId)return
   const {latitude,longitude}=pos.coords
   await api('send',{room:rid,body:'Approximate location · '+latitude.toFixed(1)+', '+longitude.toFixed(1),location:true});close()
  }),()=>{close();toast('Location unavailable or permission denied.')},{enableHighAccuracy:false,timeout:12000})
 }
}
document.addEventListener('click',guard(async e=>{
 const target=e.target.closest('[data-do]')
 if(e.target===$('#overlay'))return close()
 if(!target)return
 const {do:a,val:v,op}=target.dataset
 if(!state.me&&['vault','discover','friends','new'].includes(a)){inbox=true;auth('login');return toast('Sign in to continue.')}
 switch(a){
 case 'login':case 'register':case 'forgot':case 'resend':auth(a);break
 case 'reveal':{const p=$('input[name=password]');p.type=p.type==='password'?'text':'password';break}
 case 'theme':{
  localStorage.blinkTheme=document.documentElement.classList.toggle('light')?'light':'dark'
  target.outerHTML=themeBtn();break
 }
 case 'fullscreen':if(document.fullscreenElement)await document.exitFullscreen();else if(app.requestFullscreen)await document.documentElement.requestFullscreen();else toast('Use Add to Home Screen for fullscreen mode.');break
 case 'home':showHome();break
 case 'back':case 'inbox':showHome();inbox=true;layout();break
 case 'dismiss':close();break
 case 'notify':if(!window.Notification)return toast('Browser notifications are unavailable.');toast((await Notification.requestPermission())==='granted'?'Notifications enabled while Blink is open.':'Check notification permissions in your browser.');contacts();break
 case 'dismissBanner':localStorage.blinkDismissed='1';contacts();break
 case 'lens':lens=+v;renderHome();camera.start(roomId,lens);break
 case 'capture':case 'quick':close();stories.stop();camera.start(v||roomId,lens);break
 case 'upload':chooseUpload();break
 case 'vault':await vault();break
 case 'story':inbox=false;await stories.open(v);layout();break
 case 'discover':inbox=false;await stories.discover();layout();break
 case 'profile':profile();break
 case 'friends':friends();break
 case 'new':newChat();break
 case 'report':report(v,op);break
 case 'friend':
  if((op==='block'||op==='remove'&&dm(v))&&!confirm(op==='block'?'Block this person? This removes the private chat and leaves shared groups.':'Remove this friend and your shared private chat?'))return
  await api('friend',{user:v,action:op});await refresh();friends();break
 case 'chat':await openChat(v);break
 case 'roomSettings':settings();break
 case 'leave':if(confirm('Leave this group and remove your messages?')){await api('room',{room:roomId,leave:true});close();showHome();await refresh()}break
 case 'older':await loadChat(false,history[0].seq);break
 case 'messageMenu':messageMenu(+v);break
 case 'cancelReply':setReply(0);break
 case 'reply':close();setReply(actionSeq);$('#text').focus();break
 case 'react':await message('react',{emoji:history.find(x=>x.seq===actionSeq)?.reactions.some(y=>y.u===state.me.id&&y.emoji===v)?'':v});break
 case 'save':case 'unsave':case 'delete':await message(a);break
 case 'edit':{
  const x=history.find(y=>y.seq===actionSeq)
  modal('Edit message','<textarea id="edit" rows="4" maxlength="3000">'+esc(x.body)+'</textarea>'+act('update','Update','primary'));break
 }
 case 'update':await message('edit',{body:$('#edit').value});break
 case 'photo':case 'timed':await viewPhoto(+v,a==='timed');break
 case 'attach':modal('Share',act('upload','Photo or video')+act('vault','Private vault')+act('location','Approximate location'));break
 case 'location':shareLocation();break
 case 'emoji':modal('Emoji',emojiBar('insert'));break
 case 'insert':close();$('#text').value+=v;$('#text').oninput();$('#text').focus();break
 case 'voice':await camera.voice(roomId);break
 case 'videoCall':case 'voiceCall':await calls.start(roomId,a==='videoCall');break
 case 'deleteAccount':modal('Delete account','<p>This permanently removes your account, messages and uploads.</p><input id="confirmPass" type="password" placeholder="Enter your password">'+act('destroy','Permanently delete','danger'));break
 case 'destroy':await api('deleteAccount',{password:$('#confirmPass').value});location.reload();break
 case 'logout':if(ws){ws.onclose=null;ws.close()}await api('logout');location.reload();break
 }
}))
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.me)guard(refresh)()})
setInterval(()=>{if(!document.hidden&&state.me)guard(refresh)()},20000)
setInterval(()=>{for(const x of history)if(x.expires&&x.expires<=Date.now()&&!x.saved.length)$('#log [data-seq="'+x.seq+'"]')?.remove()},1000)
let point
app.addEventListener('touchstart',e=>{point=e.target.closest('input,button,video,.stories')?null:e.touches[0]},{passive:true})
app.addEventListener('touchend',e=>{
 if(!point||innerWidth>760)return
 const dx=e.changedTouches[0].clientX-point.clientX,dy=e.changedTouches[0].clientY-point.clientY
 if(Math.abs(dx)<75||Math.abs(dx)<Math.abs(dy)*1.6)return
 if(dx>0)$('#nav [data-do=inbox]').click()
 else if(inbox||roomId)showHome()
 else if(state.me)$('#nav [data-do=discover]').click()
},{passive:true})
document.addEventListener('keydown',e=>{
 if(e.key!=='Escape')return
 if(!$('#overlay').hidden)close()
 else if(!$('#studio').hidden)camera.stop()
 else if(!$('#story').hidden)stories.stop()
 else if(roomId)showHome()
})
boot().catch(e=>{rail.innerHTML=empty('chats','Unable to connect',e.message,'<button id="retry" class="primary">Retry</button>');$('#retry').onclick=()=>location.reload();inbox=true;layout()})

