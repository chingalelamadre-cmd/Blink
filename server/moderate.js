// Operator access is local to the server and its private data volume.
import {one,all,run,dir,day,decrypt} from './db.js'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
const [command='list',key]=process.argv.slice(2)
const story=key&&one("SELECT * FROM stories WHERE id=? AND audience='discover' AND created>?",key,Date.now()-day)
if(command==='list'){
 console.table(all("SELECT stories.id,username,caption,approved FROM stories JOIN users ON users.id=stories.u WHERE audience='discover' AND stories.created>?",Date.now()-day))
 console.table(all('SELECT reports.id,users.username AS reported,subject,reason FROM reports JOIN users ON users.id=reports.target'))
}else if(command==='review'&&story){
 const {bytes,mime}=one('SELECT bytes,mime FROM media WHERE id=?',story.media)
 const path=join(dir,'review-'+story.id+'.'+mime.split('/')[1])
 writeFileSync(path,decrypt(bytes,story.media),{mode:0o600,flag:'wx'})
 console.log('Review file saved privately in the data directory. Remove it after review.',path)
}else if(command==='approve'&&story){
 run('UPDATE stories SET approved=1 WHERE id=?',key)
 console.log('Published for the remainder of the original 24 hours.')
}else if(command==='reject'&&story){
 run('DELETE FROM stories WHERE id=?',key)
 console.log('Story removed.')
}else if(command==='resolve'&&key){
 console.log('Reports resolved',run('DELETE FROM reports WHERE id=?',key).changes)
}else if((command==='suspend'||command==='restore')&&key){
 const person=one('SELECT id FROM users WHERE username=?',key)
 if(!person)throw Error('Unknown username')
 run('UPDATE users SET disabled=? WHERE id=?',Number(command==='suspend'),person.id)
 if(command==='suspend'){
  run('DELETE FROM sessions WHERE u=?',person.id)
  run('UPDATE stories SET approved=0 WHERE u=?',person.id)
 }
 console.log('Account status updated')
}else{
 console.error('Usage: list | review/approve/reject STORY_ID | resolve REPORT_ID | suspend/restore USERNAME')
 process.exitCode=1
}
