import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const env={...process.env,BLINK_NO_OPEN:'1',DATA_DIR:mkdtempSync(join(tmpdir(),'blink-launch-'))}
const child=spawn(process.execPath,['server/desktop.js'],{env,stdio:['ignore','pipe','inherit']})
try{
 await once(child.stdout,'data')
 const home=await fetch('http://localhost:4380/')
 assert.ok(home.ok)
 assert.match(await home.text(),/Blink/)
 const res=await fetch('http://localhost:4380/api/state',{method:'POST',headers:{'Content-Type':'application/json','X-Blink':'1',Origin:'http://localhost:4380'},body:'{}'})
 assert.deepEqual(await res.json(),{me:null,local:true})
 console.log('PASS offline desktop startup, index and clean SQLite state')
}finally{child.kill()}
