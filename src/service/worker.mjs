import { DurableObject } from 'cloudflare:workers'
import markup from './mobile.html'
import phoneScript from './phone.txt'

const headers={
  'cache-control':'private, no-store, max-age=0',
  'referrer-policy':'no-referrer',
  'x-content-type-options':'nosniff',
  'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src blob:; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'permissions-policy':'camera=(), microphone=(), geolocation=()'
}
const maxSize=16*1024*1024
const retentionMs=24*60*60*1000
const reservationMs=120000
const uploadTimeoutMs=15*60*1000
function reply(body,status=200,type='text/plain; charset=utf-8') {
  return new Response(body,{status,headers:{...headers,'content-type':type}})
}
function viewerPage(){
  // Ship the viewer with the first response. Mobile content blockers and
  // unreliable networks can otherwise leave a deferred script pending.
  const nonce=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
  const html=markup.replace('<!--FLASHBOX_VIEWER-->',()=>'<script nonce="'+nonce+'">'+phoneScript+'</script>')
  const page=reply(html,200,'text/html; charset=utf-8')
  page.headers.set('content-security-policy',headers['content-security-policy'].replace("script-src 'self'","script-src 'nonce-"+nonce+"'"))
  return page
}
async function digest(value){
  return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
}
function matches(bytes,expected){
  return /^[a-f0-9]{64}$/.test(expected||'')&&crypto.subtle.timingSafeEqual(bytes,Uint8Array.from(expected.match(/../g),x=>parseInt(x,16)))
}
function hex(bytes){return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('')}
async function allowed(req,env,size,reserve){
  const token=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization')||'')?.[1]
  if(!token)return 401
  const hash=await digest(token)
  if(matches(hash,env.UPLOAD_HASH))return 200
  return env.KEEPSAKES.getByName('registry:v1').authorize(hex(hash),size,reserve)
}
// Each upload has its own short-lived object. Only the encrypted bytes leave the booth.
export class Keepsake extends DurableObject {
  // The registry uses a reserved name that cannot match any guest file id.
  registry(){
    const sql=this.ctx.storage.sql
    if(!this.initialized){
      sql.exec('CREATE TABLE IF NOT EXISTS booth (id TEXT PRIMARY KEY, minute INTEGER, uses INTEGER)')
      sql.exec('CREATE TABLE IF NOT EXISTS usage (day INTEGER PRIMARY KEY, activations INTEGER, parts INTEGER)')
      sql.exec('CREATE TABLE IF NOT EXISTS holds (id TEXT PRIMARY KEY, minute INTEGER, uses INTEGER)')
      this.initialized=true
    }
    return sql
  }
  activate(id){
    const sql=this.registry(),day=Math.floor(Date.now()/86400000)
    if(sql.exec('SELECT 1 FROM booth WHERE id=?',id).toArray().length)return 200
    if(sql.exec('SELECT activations FROM usage WHERE day=?',day).toArray()[0]?.activations>=500)return 429
    sql.exec('DELETE FROM usage WHERE day<?',day-1)
    sql.exec('INSERT INTO usage VALUES(?,1,0) ON CONFLICT(day) DO UPDATE SET activations=activations+1',day)
    sql.exec('INSERT INTO booth VALUES(?,0,0)',id)
    return 201
  }
  authorize(id,size,reserve=false){
    const sql=this.registry()
    const booth=sql.exec('SELECT minute,uses FROM booth WHERE id=?',id).toArray()[0]
    if(!booth)return 401
    if(!size&&!reserve)return 200
    const minute=Math.floor(Date.now()/60000),day=Math.floor(minute/1440)
    const uses=booth.minute===minute?booth.uses:0
    const parts=Math.ceil(size/524288)+4
    const spent=sql.exec('SELECT parts FROM usage WHERE day=?',day).toArray()[0]?.parts||0
    if(uses>=12||spent+parts>30000)return 429
    if(reserve){
      const previous=sql.exec('SELECT uses FROM holds WHERE id=? AND minute=?',id,minute).toArray()[0]?.uses||0
      if(previous>=12)return 429
      sql.exec('INSERT OR REPLACE INTO holds VALUES(?,?,?)',id,minute,previous+1)
      return 200
    }
    sql.exec('INSERT INTO usage VALUES(?,0,?) ON CONFLICT(day) DO UPDATE SET parts=parts+excluded.parts',day,parts)
    sql.exec('UPDATE booth SET minute=?,uses=? WHERE id=?',minute,uses+1,id)
    return 200
  }
  async reserve(owner){
    const expiry=Date.now()+reservationMs
    await this.ctx.storage.setAlarm(expiry)
    await this.ctx.storage.put('info',{pending:true,owner,expiry})
  }
  async save(stream,size,owner=null) {
    const storage=this.ctx.storage
    // Keep partial uploads short-lived even if the uploader disconnects.
    const timeout=Date.now()+uploadTimeoutMs
    // Claim exactly once, before reading any bytes. Readers see only
    // pending status until the last part and its metadata are committed.
    if(owner){
      const claimed=await storage.transaction(async tx=>{
        const info=await tx.get('info')
        if(!info?.pending||info.claimed||info.expiry<=Date.now()||info.owner!==owner)return false
        await tx.put('info',{pending:true,claimed:true,expiry:timeout})
        return true
      })
      if(!claimed){
        // Drain the bounded, authenticated request so a large rejected upload
        // gets a normal conflict response instead of a connection reset.
        await stream.pipeTo(new WritableStream())
        return null
      }
    }
    await storage.setAlarm(timeout)
    const reader=stream.getReader()
    let part=new Uint8Array(512*1024),at=0,index=0,total=0
    try {
      for(;;) {
        const {value,done}=await reader.read()
        if(done)break
        total+=value.byteLength
        if(total>size)throw Error('Upload too large')
        for(let offset=0;offset<value.length;) {
          const n=Math.min(part.length-at,value.length-offset)
          part.set(value.subarray(offset,offset+n),at)
          at+=n;offset+=n
          if(at===part.length){
            await storage.put('part'+index++,part)
            part=new Uint8Array(512*1024);at=0
          }
        }
      }
      if(size!==total||Date.now()>=timeout)throw Error('Incomplete upload')
      if(at)await storage.put('part'+index++,part.slice(0,at))
      const expiry=Date.now()+retentionMs
      await storage.setAlarm(expiry)
      await storage.put('info',{count:index,expiry})
      return expiry
    }catch(e){
      await reader.cancel().catch(()=>{})
      await storage.deleteAll()
      throw e
    }
  }
  async read() {
    const storage=this.ctx.storage
    const info=await storage.get('info')
    if(!info)return null
    // Cleanup can run late. The saved time is the hard access cutoff, also
    // for albums uploaded under an earlier retention policy.
    if(info.expiry<=Date.now()){
      await storage.deleteAll()
      return null
    }
    if(info.pending)return reply('Preparing',202)
    let part=0
    const content=new ReadableStream({
      type:'bytes',
      async pull(controller){
        const data=await storage.get('part'+part++)
        if(!data||Date.now()>=info.expiry){controller.error(Error('Expired'));return}
        controller.enqueue(data)
        if(part>=info.count)controller.close()
      }
    })
    const response=reply(content,200,'application/octet-stream')
    response.headers.set('x-flashbox-expires',String(info.expiry))
    response.headers.set('x-flashbox-now',String(Date.now()))
    return response
  }
  async alarm(){
    const storage=this.ctx.storage
    const info=await storage.get('info')
    if(info&&info.expiry>Date.now())return storage.setAlarm(info.expiry)
    await storage.deleteAll()
  }
}
export default {
  async fetch(request,env) {
    const path=new URL(request.url).pathname
    if(request.method==='GET'){
      if(path==='/')return viewerPage()
      if(path==='/phone.js')return reply(phoneScript,200,'text/javascript; charset=utf-8')
      const match=/^\/file\/([a-zA-Z0-9_-]{32})$/.exec(path)
      if(match){
        const response=await env.KEEPSAKES.getByName(match[1]).read()
        return response||reply('Expired',404)
      }
    }
    if(request.method==='POST'&&path==='/activate'){
      const edition=request.headers.get('x-booth-edition')||''
      if(edition.length!==43||!matches(await digest(edition),env.EDITION_HASH))return reply('Unknown release',403)
      if(request.headers.get('content-length')!=='64')return reply('Invalid activation',400)
      const id=await request.text()
      if(!/^[a-f0-9]{64}$/.test(id))return reply('Invalid activation',400)
      const status=await env.KEEPSAKES.getByName('registry:v1').activate(id)
      return reply(status===429?'Try later':'Flashbox v1',status)
    }
    if(request.method==='POST'&&['/upload','/ready','/reserve'].includes(path)){
      const size=Number(request.headers.get('content-length'))
      const valid=Number.isInteger(size)&&size>=28&&size<=maxSize
      const status=await allowed(request,env,path==='/upload'&&valid?size:0,path==='/reserve')
      if(status!==200)return reply(status===429?'Try later':'Unauthorized',status)
      if(path==='/ready')return reply('Flashbox v1')
      const reserved=request.headers.get('x-album-id')
      if(reserved!==null&&(path!=='/upload'||!/^[\w-]{32}$/.test(reserved)))return reply('Invalid reservation',400)
      const id=reserved||btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+','-').replaceAll('/','_')
      const album=env.KEEPSAKES.getByName(id)
      const owner=(reserved||path==='/reserve')?hex(await digest(request.headers.get('authorization'))):null
      if(path==='/reserve'){
        await album.reserve(owner)
        return reply(JSON.stringify({id}),201,'application/json')
      }
      if(!request.body||!valid)return reply('Invalid size',413)
      const expiry=await album.save(request.body,size,owner)
      if(!expiry)return reply('Reservation unavailable',409)
      return reply(JSON.stringify({id,expiry}),201,'application/json')
    }
    return reply('Not found',404)
  }
}
