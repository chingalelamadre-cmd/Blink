import {chownSync, lstatSync} from 'node:fs'
// Adjust only the app's dedicated mount point. Never change unrelated directories or file trees.
if(process.getuid?.()===0){
 if(process.env.DATA_DIR!=='/data'||!lstatSync('/data').isDirectory())throw Error('Expected the dedicated /data volume')
 chownSync('/data',1000,1000)
 process.setgroups([])
 process.setgid(1000)
 process.setuid(1000)
}
await import('./index.js')
