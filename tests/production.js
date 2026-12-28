import {spawnSync} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const env={NODE_ENV:'production',DATA_DIR:mkdtempSync(join(tmpdir(),'blink-config-'))}
const invalid=spawnSync(process.execPath,['server/index.js'],{env,encoding:'utf8',timeout:3000})
assert.match(invalid.stderr,/Set HTTPS origin/)
Object.assign(process.env,env,{
 PUBLIC_URL:'https://example.invalid',MEDIA_KEY:randomBytes(32).toString('hex'),
 MAIL_FROM:'test@example.invalid',RESEND_API_KEY:randomBytes(32).toString('hex'),
 STUN_URL:'stun:relay.example.invalid:3478',TURN_URLS:'turns:relay.example.invalid:5349',
 TURN_SECRET:randomBytes(32).toString('hex')
})
const {ice}=await import('../server/auth.js')
const cfg=ice('test')
assert.equal(cfg.iceTransportPolicy,'relay')
assert.equal(cfg.iceServers.length,2)
assert.ok(cfg.iceServers[1].credential.length>16)
assert.ok(!JSON.stringify(cfg).includes(process.env.TURN_SECRET))
console.log('PASS production configuration guard and temporary relay credential generation')
