export const $=(s,root=document)=>root.querySelector(s)
export const $$=(s,root=document)=>Array.from(root.querySelectorAll(s))
export const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]))
const paths={
 camera:'M3 8Q3 6 6 6H8L10 3H14L16 6H18Q21 6 21 9V17Q21 20 18 20H6Q3 20 3 17ZM16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13Z',
 add:'M13 8A4 4 0 1 1 5 8A4 4 0 1 1 13 8M2 20Q2 14 9 14Q12 14 13 15M18 12V20M14 16H22',
 chat:'M12 4H7Q3 4 3 8V15Q3 19 7 19H12L17 22V19Q21 19 21 15V12M18 2V10M14 6H22',
 chats:'M8 4H16Q21 4 21 9V13Q21 18 16 18H13L8 22V18Q3 18 3 13V9Q3 4 8 4M7 10H17M7 14H13',
 search:'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L21 21',
 close:'M6 6L18 18M18 6L6 18',back:'M15 5L8 12L15 19',next:'M9 5L16 12L9 19',
 gallery:'M8 3H16Q21 3 21 8V16Q21 21 16 21H8Q3 21 3 16V8Q3 3 8 3M4 17L9 12L13 16L17 12L21 16M16 8A1 1 0 1 1 14 8A1 1 0 1 1 16 8',
 mic:'M8 6A4 4 0 0 1 16 6V11A4 4 0 0 1 8 11ZM5 11A7 7 0 0 0 19 11M12 18V22',
 video:'M6 6H12Q15 6 15 9V15Q15 18 12 18H6Q3 18 3 15V9Q3 6 6 6M15 10L21 6V18L15 14',
 phone:'M7 3L10 8L8 11Q9 14 13 16L16 14L21 17Q20 23 14 20Q5 17 3 8Q2 3 7 3Z',
 send:'M3 4L22 12L3 20L6 12ZM6 12H14',more:'M5 12h.1M12 12h.1M19 12h.1',
 sparkle:'M10 4Q11 13 19 13Q11 13 10 22Q9 13 1 13Q9 13 10 4M18 2V8M15 5H21',
 sun:'M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5',
 moon:'M20 15A9 9 0 1 1 9 4Q8 16 20 15Z',
 save:'M6 4Q6 3 8 3H16Q18 3 18 5V21L12 17L6 21Z',
 flip:'M4 9Q7 0 17 5L20 9M20 4V9H15M20 15Q17 24 7 19L4 15M4 20V15H9',
 pen:'M4 16L16 4Q20 2 21 7L8 20L3 21ZM14 6L18 10',
 screen:'M3 4H21V17H3ZM12 17V21M8 21H16M12 14V7L9 10M12 7L15 10',
 pip:'M2 4H22V20H2ZM12 11H19V17H12Z',plus:'M12 4V20M4 12H20',
 smile:'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M8 9h.4M16 9h-.4M8 14Q12 19 16 14',
 group:'M12 8A4 4 0 1 1 4 8A4 4 0 1 1 12 8M2 20Q2 14 8 14Q14 14 14 20M15 5A4 4 0 0 1 15 12M16 14Q22 14 22 20',
 play:'M6 3L21 12L6 21Z',pause:'M8 4V20M16 4V20',check:'M4 12L10 18L21 6',
 location:'M12 22Q4 13 4 10A8 8 0 1 1 20 10Q20 13 12 22M15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10',
 bell:'M4 17L6 14V9A6 6 0 0 1 18 9V14L20 17ZM10 20Q12 23 14 20M12 2V3',
 eye:'M2 12Q12 -3 22 12Q12 27 2 12M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
 lock:'M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17',
 expand:'M3 9V3H9M15 3H21V9M21 15V21H15M9 21H3V15'
}
export const icon=(name,size=21)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name==='more'?3.6:1.9}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
export const btn=(i,label,act=i,style='',data='')=>`<button type="button" class="round ${style}" title="${esc(label)}" aria-label="${esc(label)}" data-do="${act}" ${data}>${icon(i)}</button>`
export const file=id=>'/media/'+id
export const age=t=>{const n=Math.max(0,(Date.now()-t)/1000);return n<60?'now':n<3600?Math.floor(n/60)+'m':n<86400?Math.floor(n/3600)+'h':Math.floor(n/86400)+'d'}
export const duration=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')
export function avatar(user,size=44){
 const [a,b,c,d]=(user?.avatar||'0,0,0,0').split(',').map(Number)
 const bg=['#b1a4ff','#f58f94','#71d9d2','#ffb65e','#72aafa','#ffb2de'][a]
 const skin=['#ffdfbd','#f7b789','#d88a59','#a15c3a','#774635','#543126'][b]
 const hair=['#24181b','#884e33','#ebaf54','#5e3b9a','#9b2b45','#1c202c'][c]
 const face=`<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="30" fill="${bg}"/><ellipse cx="30" cy="64" rx="24" ry="17" fill="${hair}"/><rect x="12" y="10" width="36" height="40" rx="17" fill="${skin}"/><path d="${['M10 28Q5 3 29 5Q53 3 50 28Q39 26 31 14Q23 25 10 28','M8 43Q3 5 30 5Q57 4 52 44L46 33 35 15Q15 23 14 34Z','M8 25Q-1 15 11 12Q12 0 24 5Q32 -2 38 5Q54 4 51 18Q57 27 45 25L37 20 26 24 18 20Z'][d%3]}" fill="${hair}"/><g stroke="#281921" stroke-width="2.8" stroke-linecap="round" fill="none"><path d="M22 30v3M38 30v3M25 40q5 5 10 0"/>${d>=3?'<circle cx="21" cy="31" r="7"/><circle cx="39" cy="31" r="7"/><path d="M28 30H32"/>':''}</g></svg>`
 return `<span class="avatar" style="width:${size}px;height:${size}px">${user?.photo?`<img src="${file(user.photo)}" alt="">`:face}${user?.online?'<i></i>':''}</span>`
}
let toastTimer
export function toast(msg){const t=$('#toast');t.hidden=false;t.textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3800)}
export async function api(op,data={}){
 const binary=data instanceof Blob
 const r=await fetch('/api/'+op,{method:'POST',headers:{'X-Blink':'1','Content-Type':binary?data.type:'application/json'},body:binary?data:JSON.stringify(data)})
 const res=await r.json()
 if(!r.ok)throw Error(res.error||'Please retry')
 return res
}
export function close(){const el=$('#overlay');el.hidden=true;el.replaceChildren()}
export function modal(title,body,wide=false){
 const el=$('#overlay');el.hidden=false
 el.innerHTML=`<div role="dialog" aria-modal="true" aria-label="${esc(title)}" class="panel ${wide?'wide':''}"><header><h2>${esc(title)}</h2>${btn('close','Close','dismiss')}</header><div class="panelBody">${body}</div></div>`
 $('input:not([type=checkbox]),textarea',el)?.focus()
 return el
}
export function showMedia(m,controls=true){
 const url=file(m.media||m.id)
 return m.mime.startsWith('image')?`<img src="${url}" alt="Shared photo">`:`<${m.mime.split('/')[0]} src="${url}" preload="metadata" playsinline ${controls?'controls':''}></${m.mime.split('/')[0]}>`
}
export const guard=fn=>async(...args)=>{try{return await fn(...args)}catch(e){toast(e.message||'Please retry')}}
