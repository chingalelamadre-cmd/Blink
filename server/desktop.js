import {spawn} from 'node:child_process'
import {origin,prod} from './db.js'
if(prod)throw Error('Use the server entry point in production.')
const {server}=await import('./index.js')
function open(){
 console.log('Open '+origin+' in your browser. Press Ctrl+C to stop.')
 if(process.platform==='win32'&&process.env.BLINK_NO_OPEN!=='1')spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin],{windowsHide:true,stdio:'ignore'}).on('error',()=>console.log('Open the address above manually.'))
}
if(server.listening)open()
else server.once('listening',open)
