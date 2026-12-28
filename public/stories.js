import {$,esc,btn,icon,avatar,age,api,modal,showMedia,guard,toast} from './ui.js'
export function createStories(ctx){
 const pane=$('#story')
 let list=[],pos=0,timer,paused=false,elapsed=0,started
 function stop(){
  clearInterval(timer);pane.hidden=true;pane.replaceChildren();ctx.layout()
 }
 function move(d){
   if(pos+d<0||pos+d>=list.length)return stop()
   pos+=d;draw()
 }
 function draw(){
  clearInterval(timer)
  const s=list[pos],me=s.u===ctx.state.me.id,room=ctx.dm(s.u)
  if(!s||s.created+86400000<=Date.now())return stop()
  pane.hidden=false;ctx.layout()
  const video=s.mime.startsWith('video')
  pane.innerHTML=`<header><div class="row">${avatar(s.author,36)}<span class="cut"><b>${esc(s.author.name)}</b><br>${age(s.created)} · ${esc(s.audience)}${s.audience==='discover'&&!s.approved?' · Pending review':''}</span></div>
   ${btn('close','Close story','stopStory','darkBtn')}</header>
   <div class="viewer">${showMedia(s,false)}<progress value="0" max="1"></progress><div class="caption" ${s.caption?'':'hidden'}>${esc(s.caption)}</div></div>
   <div class="row center">${btn('back','Previous','prev','darkBtn')}${btn('pause','Pause','pause','darkBtn')}${video?btn('mic','Toggle sound','sound','darkBtn'):''}
   ${me?`<button data-do="views" class="pill darkBtn">${s.viewers.length} viewers</button><button data-do="removeStory" class="pill darkBtn">Delete</button>`:
     room?`<input maxlength="500" placeholder="Reply privately" id="storyReply"><button data-do="heart" aria-label="Send a heart">❤️</button>${btn('send','Send reply','replyStory','blue')}`:''}
   ${!me?btn('more','Report story','flag','darkBtn'):''}${btn('next','Next','next','darkBtn')}</div>`
  const v=$('video',pane),img=$('img:not(.avatar img)',pane),bar=$('progress',pane)
  elapsed=0;paused=false;started=performance.now()
  function pause(value){
   paused=value
   const button=$('[data-do=pause]',pane)
   if(!button)return
   button.innerHTML=icon(value?'play':'pause')
   button.setAttribute('aria-label',value?'Play':'Pause')
   if(v){if(value)v.pause();else v.play().catch(()=>toast('Tap play to resume'))}
  }
  const view=guard(async()=>{if(!me){await api('view',{story:s.id});s.viewed=true}})
  if(v){v.muted=true;v.onplaying=()=>{v.onplaying=null;view()};v.play().catch(()=>pause(true));v.onended=()=>move(1)}
  else if(img.complete&&img.naturalWidth)view();else img.onload=view
  timer=setInterval(()=>{
   const now=performance.now()
   if(s.created+86400000<=Date.now())return stop()
   if(!paused&&!document.hidden&&(!img||img.complete))elapsed+=now-started
   started=now
   bar.value=v?(v.currentTime/v.duration||0):elapsed/7000
   if(!v&&bar.value>=1)move(1)
  },80)
  const input=$('#storyReply')
  if(input){input.onfocus=()=>pause(true);input.onkeydown=e=>{if(e.key==='Enter')$('[data-do=replyStory]',pane).click()}}
  pane.onclick=guard(async e=>{
   const op=e.target.closest('button')?.dataset.do
   if(op==='stopStory')stop()
   if(op==='pause'||e.target.closest('.viewer'))pause(!paused)
   if(op==='sound')v.muted=!v.muted
   if(op==='prev'||op==='next')move(op==='prev'?-1:1)
   if(op==='views'){pause(true);modal('Viewers',s.viewers.map(p=>'<div class="row">'+avatar(p,32)+esc(p.name)+'</div>').join('')||'<p>No views yet.</p>')}
   if(op==='flag'){pause(true);ctx.report(s.u,'story-'+s.id)}
   if(op==='removeStory'&&confirm('Delete this story?')){await api('removeStory',{story:s.id});stop();await ctx.refresh()}
   if(op==='heart'||op==='replyStory'){
    const text=op==='heart'?'❤️':input.value.trim()
    if(!text)return
    await api('send',{room:room.id,body:'Replied to your story · '+text})
    input.value='';toast('Reply sent');pause(false)
   }
  })
 }
 async function discover(){
  list=await api('discover');pos=0
  if(!list.length){stop();modal('Discover',ctx.empty('play','No featured stories yet','Posts appear here after moderator review.',ctx.act('capture','Make a story','primary')));return}
  draw()
 }
 function open(id){
  list=[...ctx.state.stories].reverse();pos=list.findIndex(s=>s.id===id)
  if(pos>=0)draw()
 }
 return {open,discover,stop}
}
