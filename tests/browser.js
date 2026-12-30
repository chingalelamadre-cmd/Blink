import {chromium} from 'playwright'
import {mkdtempSync,mkdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
process.env.NODE_ENV='test'
process.env.PORT=process.env.TEST_PORT||'4481'
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'blink-ui-'))
delete process.env.RESEND_API_KEY
const origin='http://localhost:'+process.env.PORT
await import('../server/index.js')
mkdirSync('test-results',{recursive:true})
const browser=await chromium.launch({...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{channel:process.env.BROWSER||'chrome'}),headless:true,args:['--disable-crash-reporter','--disable-breakpad','--no-first-run','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required','--disable-background-timer-throttling']})
const errors=[],pages=[]
const password=randomUUID()
const wait=(p,s)=>p.locator(s).first().waitFor({state:'visible',timeout:9000})
const act=(p,a)=>p.locator('[data-do="'+a+'"]:visible').first().click()
const shot=(p,name)=>p.screenshot({path:'test-results/'+name+'.png',animations:'disabled'})
async function make(name,mobile=false){
 const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:830},reducedMotion:'reduce'})
 const p=await c.newPage();pages.push(p);p.setDefaultTimeout(8500)
 p.on('pageerror',e=>{console.log('ERROR',e.stack);errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error')console.log('Console',m.text().slice(0,210))})
 await p.addInitScript(()=>{
  const Base=window.WebSocket
  window.WebSocket=class extends Base{constructor(...args){super(...args);window.testSocket=this}}
 })
 await p.goto(origin)
 await wait(p,'#authForm')
 if(mobile)await shot(p,'mobile-signin')
 await act(p,'register')
 for(const [key,v] of Object.entries({name,username:name,email:name+'@example.test',password}))await p.fill('[name='+key+']',v)
 await p.check('[name=age]');await p.click('#authForm button.primary')
 await p.waitForSelector('.topbar',{state:'attached'})
 if(mobile){await shot(p,'mobile-home');await act(p,'inbox')}
 return p
}
async function link(p,q,name){
 await act(p,'friends');await p.fill('#lookup',name);await p.click('[data-op=add]')
 await q.waitForSelector('#prompt [data-do=friends]');await q.click('#prompt [data-do=friends]')
 await q.click('[data-op=accept]')
 await wait(p,'.contact');await wait(q,'.contact')
 for(const page of [p,q])if(await page.isVisible('#overlay'))await act(page,'dismiss')
}
const packets=async(p,kinds,peerCount=1)=>{
 await p.waitForFunction(async({kinds,peerCount})=>{
 const pcs=window.pcs.filter(x=>x.connectionState==='connected')
 if(pcs.length!==peerCount)return false
 for(const pc of pcs){
  const stats=[...(await pc.getStats()).values()].filter(r=>r.type==='inbound-rtp'&&r.bytesReceived>0)
  if(!kinds.every(k=>stats.some(r=>r.kind===k&&(k==='audio'?r.totalSamplesReceived>0:r.framesDecoded>0))))return false
 }
 return true
 },{kinds,peerCount},{timeout:22000})
}
async function monitor(p){
 await p.evaluate(()=>{
 window.pcs=[]
 const Base=window.RTCPeerConnection
 window.RTCPeerConnection=class extends Base{constructor(...args){super(...args);window.pcs.push(this)}}
 })
}
const end=async p=>{await p.click('[data-call=hang]');await p.waitForSelector('#call',{state:'hidden'})}
async function run(){
 const a=await make('indigofox'),b=await make('coralbird',true)
 await link(a,b,'coralbird')
 await shot(a,'desktop-home')
 await act(a,'chat');await act(b,'chat')
 await a.fill('#text','Across two browser sessions')
 await wait(b,'#typing:not(:empty)');await a.press('#text','Enter')
 await wait(b,'.msg');await a.waitForFunction(()=>document.querySelector('.receipt')?.textContent==='Read')
 await shot(b,'mobile-chat')
 await act(b,'messageMenu');await act(b,'react');await a.waitForSelector('.msg button[data-do=messageMenu].plain')
 await act(a,'messageMenu');await act(a,'edit');await a.fill('#edit','Edited text');await act(a,'update')
 await b.getByText('Edited text',{exact:true}).waitFor()
 console.log('PASS registration, friend request, typing, messaging, read receipt, reaction, edit')
 await act(a,'capture');await a.waitForSelector('#shutter:enabled');await a.click('#shutter')
 await a.waitForSelector('#continue:enabled');await a.fill('#caption','test image');await a.click('#stickers button:first-child');await a.click('canvas')
 await a.selectOption('#seconds','3')
 await a.click('#continue');await a.click('#deliver')
 await wait(b,'[data-do=timed]');await act(b,'timed');await b.waitForFunction(()=>document.querySelector('#overlay img')?.naturalWidth>0)
 await b.waitForSelector('#overlay',{state:'hidden'})
 await act(a,'capture');await a.waitForSelector('#shutter:enabled');await a.click('#shutter');await a.click('#post');await a.click('#deliver')
 await act(b,'inbox');await wait(b,'.storyChip[data-do=story]');await act(b,'story');await wait(b,'.viewer img')
 await b.click('[data-do=heart]');await wait(a,'.msg:not(.mine)');await b.click('[data-do=stopStory]');await act(b,'inbox');await act(b,'chat')
 await act(a,'voice');await a.waitForTimeout(950);await a.click('#finishVoice');await a.waitForSelector('#studio audio');await a.click('#finishVoice')
 await wait(b,'#log audio')
 await b.evaluate(()=>document.querySelector('#log audio').play())
 await b.waitForFunction(()=>document.querySelector('#log audio').currentTime>0)
 console.log('PASS camera, timed photo, story, story reply and audio recording/playback')
 await monitor(a);await monitor(b)
 await act(a,'videoCall');await b.click('[data-call=accept]')
 await Promise.all([a,b].map(p=>packets(p,['audio','video'])))
 await shot(a,'video-call')
 await b.evaluate(()=>window.testSocket.close())
 await wait(b,'#offline')
 await b.waitForSelector('#offline',{state:'hidden'})
 await b.waitForFunction(()=>window.pcs.length>=2)
 await Promise.all([a,b].map(p=>packets(p,['audio','video'])))
 console.log('PASS active call signaling reconnect and renegotiation')
 await act(a,'mute');assert.equal(await a.evaluate(()=>pcs.at(-1).getSenders().find(s=>s.track?.kind==='audio').track.enabled),false)
 await act(a,'mute');await act(a,'toggle');await act(a,'toggle');await act(a,'switch')
 await end(b);await a.waitForSelector('#call',{state:'hidden'})
 console.log('PASS bidirectional WebRTC decoded video frames and audio samples, mute, camera toggle, hangup')
 await act(b,'voiceCall');await a.click('[data-call=accept]');await Promise.all([a,b].map(p=>packets(p,['audio'])));await end(a)
 console.log('PASS bidirectional audio-only call')
 await act(a,'voiceCall');await wait(b,'[data-call=hang]');await end(b);await a.waitForSelector('#call',{state:'hidden'})
 await a.getByText('Missed voice call').first().waitFor()
 await b.evaluate(()=>window.testSocket.close())
 await wait(b,'#offline')
 await b.waitForSelector('#offline',{state:'hidden'})
 await a.fill('#text','After reconnection');await a.press('#text','Enter')
 await b.getByText('After reconnection',{exact:true}).waitFor()
 console.log('PASS WebSocket reconnect and message delivery without reload')
 await b.reload()
 await act(b,'inbox');await act(b,'chat');await b.getByText('Edited text',{exact:true}).waitFor()
 console.log('PASS declined call log, reload, session persistence')
 await act(a,'capture');await a.waitForSelector('#shutter:enabled')
 const box=await a.locator('#shutter').boundingBox()
 await a.mouse.move(box.x+20,box.y+20);await a.mouse.down();await a.waitForTimeout(2200);await a.mouse.up()
 await a.waitForSelector('#continue:enabled');await a.fill('#toClip','1');await a.fill('#caption','Clip');await a.click('#continue');await a.click('#deliver')
 await b.waitForSelector('#log video')
 await b.evaluate(()=>document.querySelector('#log video').play());await b.waitForFunction(()=>document.querySelector('#log video').currentTime>0)
 console.log('PASS recorded, captioned and trimmed video playback')
 const c=await make('limewave');await link(a,c,'limewave')
 await monitor(b);await monitor(c)
 await act(a,'new');for(const box of await a.locator('#choose input').all())await box.check()
 await a.fill('#groupName','Studio test');await a.click('#startChat')
 await a.waitForSelector('#chatName:has-text("Studio test")')
 await act(a,'videoCall');await b.click('[data-call=accept]');await c.click('[data-call=accept]')
 await Promise.all([a,b,c].map(p=>packets(p,['audio','video'],2)))
 await end(c);await end(a)
 console.log('PASS group video, 3 users, decoded audio and video per remote peer')
 await act(a,'roomSettings');await a.fill('#groupTitle','Room two');await a.selectOption('#wall','ocean');await a.click('#saveSettings')
 await a.waitForSelector('#chatName:has-text("Room two")')
 await a.waitForSelector('.wall.ocean')
 await act(a,'home');await act(a,'profile')
 await a.fill('#display','Test profile')
 await a.check('#presence');await a.check('#findable')
 await a.click('[data-part="2"]');await act(a,'theme')
 await a.click('#saveProfile');await a.waitForSelector('#overlay',{state:'hidden'})
 await act(a,'profile');assert.equal(await a.inputValue('#display'),'Test profile');await act(a,'dismiss')
 await a.setViewportSize({width:820,height:1024});await shot(a,'tablet-light')
 for(const width of [320,390,768,1024,1440,1700]){
  await a.setViewportSize({width,height:830})
  assert.ok(await a.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight))
 }
 await act(a,'discover');await wait(a,'#overlay');await act(a,'dismiss')
 await act(a,'capture');await a.waitForSelector('#shutter:enabled');await a.click('#shutter')
 await a.selectOption('#filter','2');await a.click('[data-do=draw]')
 const surface=await a.locator('canvas').boundingBox()
 await a.mouse.move(surface.x+15,surface.y+15);await a.mouse.down();await a.mouse.move(surface.x+55,surface.y+55);await a.mouse.up()
 await a.click('#undo');await a.click('#store');await a.getByText('Saved to your private vault').waitFor()
 await a.click('[data-do=stopEdit]');await act(a,'vault');await a.click('[data-file="0"]');await a.waitForSelector('#overlay img')
 await a.click('#removeFile');await a.getByText('Save a moment').waitFor();await act(a,'dismiss')
 await act(a,'profile');await act(a,'logout');await wait(a,'#authForm')
 await a.fill('[name=login]','indigofox');await a.fill('[name=password]',password);await a.click('#authForm button.primary');await wait(a,'.topbar')
 console.log('PASS group settings, profile, theme, responsive widths, Discover, vault, sign out and sign in')
 const picked=a.waitForEvent('filechooser');await a.click('#home [data-do=upload]')
 await (await picked).setFiles('public/assets/hero.webp')
 await a.click('#continue')
 await wait(a,'#targets input');assert.ok(await a.locator('#targets input').count()>=2)
 for(const box of (await a.locator('#targets input').all()).slice(0,2))await box.check()
 await a.click('#deliver')
 await a.waitForSelector('#studio',{state:'hidden'})
 await act(a,'chat');await a.fill('#text','Saved note');await a.press('#text','Enter');await a.getByText('Saved note',{exact:true}).waitFor()
 const menu=a.locator('.msg').last().locator('[data-do=messageMenu]').first()
 await menu.click();await act(a,'save');await a.waitForSelector('.msg:has-text("Saved")')
 await menu.click();await act(a,'reply');await a.fill('#text','Thread reply');await a.press('#text','Enter')
 await a.waitForSelector('.quote');await menu.click();await act(a,'delete')
 await a.waitForSelector('.quote',{state:'detached'})
 console.log('PASS local file upload, multi-recipient send, reply, save and delete')
 assert.deepEqual(errors,[])
}
let code=0
try{await run()}catch(e){
 console.error(e);code=1
 for(const [i,p] of pages.entries()){
  await shot(p,'issue'+i).catch(()=>{})
  console.log('Session',i,await p.locator('#toast').textContent().catch(()=>'unavailable'))
 }
}finally{await browser.close();process.exit(code)}
