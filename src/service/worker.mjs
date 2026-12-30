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
const checkoutTimeoutMs=5*60*1000
const maxCopies=5
const pollThrottleMs=10000
const maxWebhookBytes=32*1024
function reply(body,status=200,type='text/plain; charset=utf-8') {
  return new Response(body,{status,headers:{...headers,'content-type':type}})
}
function jsonReply(data,status=200){
  return reply(JSON.stringify(data),status,'application/json')
}
function parsePrice(value,fallback){
  const n=Number(value)
  return Number.isInteger(n)&&n>=1000&&n<=10000000?n:fallback
}
function fluxpayConfig(env){
  const prices={digital:parsePrice(env.PRICE_DIGITAL_IDR,5000),print:parsePrice(env.PRICE_PRINT_IDR,25000)}
  const rawEnv=env.FLUXPAY_ENV==='sandbox'||env.FLUXPAY_ENV==='live'?env.FLUXPAY_ENV:'unconfigured'
  const slug=typeof env.FLUXPAY_SLUG==='string'?env.FLUXPAY_SLUG.trim():''
  const apiKey=typeof env.FLUXPAY_API_KEY==='string'?env.FLUXPAY_API_KEY.trim():''
  const prefixOk=rawEnv==='sandbox'?apiKey.startsWith('fp_test_'):rawEnv==='live'?apiKey.startsWith('fp_live_'):false
  const ready=rawEnv!=='unconfigured'&&!!slug&&prefixOk
  const baseUrl=rawEnv==='sandbox'?'https://sandbox.fluxpay.id/v1':rawEnv==='live'?'https://api.fluxpay.id/v1':''
  return {env:rawEnv,ready,slug,apiKey,baseUrl,prices,maxCopies,checkoutTimeoutMs}
}
async function payAuth(req,env){
  const token=/^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization')||'')?.[1]
  if(!token)return {status:401}
  const bytes=await digest(token)
  const boothId=hex(bytes)
  if(env.PAYMENT_HASH){
    if(matches(bytes,env.PAYMENT_HASH))return {status:200,boothId,admin:true}
    return {status:401}
  }
  if(matches(bytes,env.UPLOAD_HASH))return {status:200,boothId,admin:true}
  const status=await env.KEEPSAKES.getByName('registry:v1').authorize(boothId,0,false)
  return status===200?{status:200,boothId,admin:false}:{status}
}
function sanitizePayment(row){
  if(!row)return null
  const out={
    referenceId:row.reference_id,
    fluxpayId:row.fluxpay_id||null,
    env:row.env,
    delivery:row.delivery,
    copies:row.copies,
    amount:row.amount,
    fee:row.fee??null,
    totalPayment:row.total_payment??row.amount,
    netAmount:row.net_amount??null,
    feeBearer:row.fee_bearer||null,
    status:row.status,
    boothExpiresAt:row.booth_expires_at,
    fluxpayExpiresAt:row.fluxpay_expires_at||null,
    createdAt:row.created_at,
    paidAt:row.paid_at||null,
    cancelledAt:row.cancelled_at||null
  }
  if(row.status==='pending'&&row.qr_string)out.qrString=row.qr_string
  return out
}
async function verifyFluxpaySignature(rawBody,timestamp,signature,apiKey){
  if(!/^\d{9,12}$/.test(timestamp||'')||!/^[a-f0-9]{64}$/.test(signature||''))return false
  if(Math.abs(Math.floor(Date.now()/1000)-Number(timestamp))>300)return false
  const enc=new TextEncoder()
  const key=await crypto.subtle.importKey('raw',enc.encode(apiKey),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(timestamp+'.'+rawBody)))
  const expected=Uint8Array.from(signature.match(/../g),x=>parseInt(x,16))
  return crypto.subtle.timingSafeEqual(mac,expected)
}
async function fluxpayFetch(cfg,route,method='GET',body=null,extraHeaders={}){
  const r=await fetch(cfg.baseUrl+route,{
    method,
    redirect:'manual',
    signal:AbortSignal.timeout(method==='POST'?15000:12000),
    headers:{
      'X-Project-Slug':cfg.slug,
      Authorization:'Bearer '+cfg.apiKey,
      ...(body?{'Content-Type':'application/json'}:{}),
      ...extraHeaders
    },
    ...(body?{body:JSON.stringify(body)}:{})
  })
  if(r.status>=300&&r.status<400)throw Error('Unexpected redirect from payment provider')
  let json=null
  try{json=await r.json()}catch{}
  return {ok:r.ok,status:r.status,json}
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
  payDb(){
    const sql=this.ctx.storage.sql
    if(!this.payInitialized){
      sql.exec(`CREATE TABLE IF NOT EXISTS payments (
        reference_id TEXT PRIMARY KEY,
        booth_id TEXT NOT NULL,
        fluxpay_id TEXT UNIQUE,
        delivery TEXT NOT NULL,
        copies INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        fee INTEGER,
        total_payment INTEGER,
        net_amount INTEGER,
        fee_bearer TEXT,
        status TEXT NOT NULL,
        env TEXT NOT NULL,
        qr_string TEXT,
        fluxpay_expires_at TEXT,
        booth_expires_at INTEGER NOT NULL,
        last_checked_at INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        paid_at TEXT,
        cancelled_at TEXT,
        updated_at INTEGER NOT NULL
      )`)
      sql.exec('CREATE TABLE IF NOT EXISTS webhook_events (event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, reference_id TEXT, received_at INTEGER NOT NULL)')
      sql.exec('CREATE TABLE IF NOT EXISTS pay_rate (scope TEXT NOT NULL, bucket INTEGER NOT NULL, creates INTEGER NOT NULL, PRIMARY KEY (scope, bucket))')
      this.payInitialized=true
    }
    return sql
  }
  payPrune(sql,now){
    const oldBucket=Math.floor(now/60000)-10
    sql.exec('DELETE FROM pay_rate WHERE bucket<?',oldBucket)
    sql.exec('DELETE FROM webhook_events WHERE received_at<?',now-30*86400000)
    sql.exec("DELETE FROM payments WHERE updated_at<? AND status NOT IN ('pending','creating')",now-90*86400000)
  }
  payPrepare({boothId,referenceId,delivery,copies,amount,envMode}){
    const sql=this.payDb(),now=Date.now()
    this.payPrune(sql,now)
    const existing=sql.exec('SELECT * FROM payments WHERE reference_id=?',referenceId).toArray()[0]
    if(existing){
      if(existing.booth_id!==boothId||existing.delivery!==delivery||existing.copies!==copies||existing.amount!==amount){
        return {action:'conflict'}
      }
      if(existing.status==='creating'){
        if(now-existing.updated_at<20000)return {action:'inflight'}
        sql.exec('UPDATE payments SET updated_at=? WHERE reference_id=?',now,referenceId)
        return {action:'create',referenceId}
      }
      return {action:'return',row:sanitizePayment(existing)}
    }
    const bucket=Math.floor(now/60000)
    const boothUses=sql.exec('SELECT creates FROM pay_rate WHERE scope=? AND bucket=?',boothId,bucket).toArray()[0]?.creates||0
    const globalUses=sql.exec('SELECT creates FROM pay_rate WHERE scope=? AND bucket=?','global',bucket).toArray()[0]?.creates||0
    if(boothUses>=10||globalUses>=30)return {action:'limited'}
    sql.exec('INSERT INTO pay_rate VALUES(?,?,1) ON CONFLICT(scope,bucket) DO UPDATE SET creates=creates+1',boothId,bucket)
    sql.exec('INSERT INTO pay_rate VALUES(?,?,1) ON CONFLICT(scope,bucket) DO UPDATE SET creates=creates+1','global',bucket)
    const boothExpiresAt=now+checkoutTimeoutMs
    sql.exec(
      `INSERT INTO payments (reference_id,booth_id,delivery,copies,amount,total_payment,status,env,booth_expires_at,last_checked_at,created_at,updated_at)
       VALUES (?,?,?,?,?,?,'creating',?,?,0,?,?)`,
      referenceId,boothId,delivery,copies,amount,amount,envMode,boothExpiresAt,now,now
    )
    return {action:'create',referenceId,boothExpiresAt}
  }
  payCommit({referenceId,tx}){
    const sql=this.payDb(),now=Date.now()
    const status=tx.status==='paid'?'paid':['cancelled','expired','failed'].includes(tx.status)?tx.status:'pending'
    const qr=status==='pending'?(tx.payment?.qr_string||null):null
    sql.exec(
      `UPDATE payments SET fluxpay_id=?,fee=?,total_payment=?,net_amount=?,fee_bearer=?,status=?,qr_string=?,fluxpay_expires_at=?,paid_at=?,cancelled_at=?,last_checked_at=?,updated_at=?
       WHERE reference_id=?`,
      tx.id,tx.fee??null,tx.total_payment??tx.amount,tx.net_amount??null,tx.fee_bearer||null,
      status,qr,tx.expires_at||null,tx.paid_at||null,tx.cancelled_at||null,now,now,referenceId
    )
    return sanitizePayment(sql.exec('SELECT * FROM payments WHERE reference_id=?',referenceId).toArray()[0])
  }
  payFailCreate(referenceId){
    const sql=this.payDb()
    sql.exec("DELETE FROM payments WHERE reference_id=? AND status='creating'",referenceId)
  }
  payGet(referenceId,boothId,admin=false){
    const sql=this.payDb()
    const row=sql.exec('SELECT * FROM payments WHERE reference_id=?',referenceId).toArray()[0]
    if(!row||row.status==='creating'||(!admin&&row.booth_id!==boothId))return null
    return sanitizePayment(row)
  }
  payBeginCheck(referenceId,boothId,admin=false){
    const sql=this.payDb(),now=Date.now()
    const row=sql.exec('SELECT * FROM payments WHERE reference_id=?',referenceId).toArray()[0]
    if(!row||row.status==='creating'||(!admin&&row.booth_id!==boothId))return {found:false}
    if(row.status==='pending'&&row.fluxpay_id&&now-row.last_checked_at>=pollThrottleMs){
      sql.exec('UPDATE payments SET last_checked_at=? WHERE reference_id=?',now,referenceId)
      return {found:true,poll:true,fluxpayId:row.fluxpay_id,row:sanitizePayment(row)}
    }
    return {found:true,poll:false,row:sanitizePayment(row)}
  }
  payTransition(sql,row,incomingStatus,tx,now,isWebhook){
    let next=row.status
    if(incomingStatus==='paid'){
      if(row.status==='pending'||row.status==='creating')next='paid'
      else if(row.status==='cancelled'||row.status==='expired')next='paid_late'
    }else if(['expired','cancelled','failed'].includes(incomingStatus)){
      if(row.status==='pending')next=incomingStatus
    }
    const fee=tx.fee??row.fee
    const total=tx.total_payment??row.total_payment
    const net=tx.net_amount??row.net_amount
    const bearer=tx.fee_bearer||row.fee_bearer
    const paidAt=tx.paid_at||row.paid_at
    const cancelledAt=tx.cancelled_at||row.cancelled_at
    const qr=next==='pending'?row.qr_string:null
    const checked=isWebhook?row.last_checked_at:now
    sql.exec(
      `UPDATE payments SET status=?,fee=?,total_payment=?,net_amount=?,fee_bearer=?,qr_string=?,paid_at=?,cancelled_at=?,last_checked_at=?,updated_at=?
       WHERE reference_id=?`,
      next,fee??null,total??row.amount,net??null,bearer||null,qr,paidAt||null,cancelledAt||null,checked,now,row.reference_id
    )
    return sql.exec('SELECT * FROM payments WHERE reference_id=?',row.reference_id).toArray()[0]
  }
  payApplyProvider(referenceId,tx){
    const sql=this.payDb(),now=Date.now()
    const row=sql.exec('SELECT * FROM payments WHERE reference_id=?',referenceId).toArray()[0]
    if(!row)return null
    if(Number.isInteger(tx.amount)&&tx.amount!==row.amount)return sanitizePayment(row)
    return sanitizePayment(this.payTransition(sql,row,tx.status,tx,now,false))
  }
  payApplyWebhook({eventId,eventType,tx}){
    const sql=this.payDb(),now=Date.now()
    this.payPrune(sql,now)
    const ref=typeof tx?.reference_id==='string'?tx.reference_id:''
    const seen=sql.exec('SELECT 1 FROM webhook_events WHERE event_id=?',eventId).toArray().length
    if(seen)return {status:'duplicate'}
    sql.exec('INSERT INTO webhook_events VALUES(?,?,?,?)',eventId,eventType,ref||null,now)
    const row=ref?sql.exec('SELECT * FROM payments WHERE reference_id=?',ref).toArray()[0]:null
    if(!row)return {status:'ignored'}
    if(Number(tx.amount)!==row.amount){
      console.warn('fluxpay-amount-mismatch',ref,tx.amount,row.amount)
      return {status:'mismatch'}
    }
    const map={'transaction.paid':'paid','transaction.expired':'expired','transaction.cancelled':'cancelled','transaction.failed':'failed'}
    const incoming=map[eventType]
    if(!incoming)return {status:'ignored'}
    this.payTransition(sql,row,incoming,tx,now,true)
    return {status:'applied'}
  }
  payRecent(boothId,admin=false){
    const sql=this.payDb()
    const rows=admin
      ?sql.exec("SELECT * FROM payments WHERE status!='creating' ORDER BY created_at DESC LIMIT 50").toArray()
      :sql.exec("SELECT * FROM payments WHERE booth_id=? AND status!='creating' ORDER BY created_at DESC LIMIT 50",boothId).toArray()
    return rows.map(row=>{const clean=sanitizePayment(row);delete clean.qrString;return clean})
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
    if(path==='/webhooks/fluxpay'&&request.method==='POST'){
      const cfg=fluxpayConfig(env)
      if(cfg.env!=='live'||!cfg.ready)return reply('Webhooks disabled',403)
      const len=Number(request.headers.get('content-length')||0)
      if(len>maxWebhookBytes)return reply('Payload too large',413)
      const rawBody=await request.text()
      if(rawBody.length>maxWebhookBytes)return reply('Payload too large',413)
      const ok=await verifyFluxpaySignature(rawBody,request.headers.get('x-fluxpay-timestamp'),request.headers.get('x-fluxpay-signature'),cfg.apiKey)
      if(!ok)return reply('Invalid signature',401)
      const eventId=request.headers.get('x-fluxpay-event-id')||''
      if(!eventId||eventId.length>128)return reply('Missing event id',400)
      let event
      try{event=JSON.parse(rawBody)}catch{return reply('Invalid JSON',400)}
      if(!event||typeof event.event!=='string'||typeof event.data!=='object'||!event.data)return reply('Invalid payload',400)
      await env.KEEPSAKES.getByName('payments:v1').payApplyWebhook({eventId,eventType:event.event,tx:event.data})
      return reply('OK',200)
    }
    if(path.startsWith('/pay/')){
      const auth=await payAuth(request,env)
      if(auth.status!==200)return reply(auth.status===429?'Try later':'Unauthorized',auth.status)
      const cfg=fluxpayConfig(env)
      const ledger=env.KEEPSAKES.getByName('payments:v1')
      if(request.method==='GET'&&path==='/pay/config'){
        return jsonReply({env:cfg.env,ready:cfg.ready,prices:cfg.prices,maxCopies:cfg.maxCopies,checkoutTimeoutMs:cfg.checkoutTimeoutMs})
      }
      if(request.method==='GET'&&path==='/pay/recent'){
        return jsonReply({items:await ledger.payRecent(auth.boothId,auth.admin)})
      }
      if(request.method==='POST'&&path==='/pay/create'){
        if(!cfg.ready)return jsonReply({error:'Payment gateway not configured'},503)
        let body
        try{body=await request.json()}catch{return jsonReply({error:'Invalid JSON'},400)}
        const delivery=body?.delivery
        const copies=body?.copies
        if(delivery!=='digital'&&delivery!=='print')return jsonReply({error:'Invalid delivery option'},400)
        if(!Number.isInteger(copies)||(delivery==='digital'&&copies!==1)||(delivery==='print'&&(copies<1||copies>maxCopies))){
          return jsonReply({error:'Invalid copy count'},400)
        }
        const amount=delivery==='digital'?cfg.prices.digital:cfg.prices.print*copies
        const clientReq=typeof body.clientRequestId==='string'?body.clientRequestId:''
        if(clientReq&&!/^[A-Za-z0-9_-]{8,48}$/.test(clientReq))return jsonReply({error:'Invalid request id'},400)
        const referenceId=clientReq
          ?'PB-'+hex(await digest(auth.boothId+':'+clientReq)).slice(0,16).toUpperCase()
          :'PB-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+hex(crypto.getRandomValues(new Uint8Array(6))).toUpperCase()
        const prep=await ledger.payPrepare({boothId:auth.boothId,referenceId,delivery,copies,amount,envMode:cfg.env})
        if(prep.action==='limited')return jsonReply({error:'Too many payment attempts. Wait a minute and try again.'},429)
        if(prep.action==='conflict')return jsonReply({error:'Request conflicts with an earlier payment.'},409)
        if(prep.action==='inflight')return jsonReply({error:'Payment is still being prepared.'},409)
        if(prep.action==='return')return jsonReply(prep.row,200)
        try{
          let res=await fluxpayFetch(cfg,'/charges/qris','POST',{
            reference_id:referenceId,
            amount,
            description:'Tianlala Photobooth · '+(delivery==='digital'?'Digital only':'Print + QR ('+copies+' cop'+(copies===1?'y':'ies')+')'),
            metadata:{delivery,copies}
          },{'Idempotency-Key':referenceId})
          if(!res.ok&&res.json?.error?.code==='duplicate_reference_id'&&/^FPX[0-9A-Z]+$/.test(res.json?.error?.transaction_id||'')){
            res=await fluxpayFetch(cfg,'/transactions/'+res.json.error.transaction_id,'GET')
          }
          if(!res.ok||!res.json?.success||!res.json?.data?.id){
            await ledger.payFailCreate(referenceId)
            return jsonReply({error:'Payment provider unavailable. Please try again.'},502)
          }
          return jsonReply(await ledger.payCommit({referenceId,tx:res.json.data}),201)
        }catch{
          await ledger.payFailCreate(referenceId)
          return jsonReply({error:'Could not reach payment provider.'},502)
        }
      }
      const statusMatch=/^\/pay\/status\/(PB-[A-Z0-9-]{8,40})$/.exec(path)
      if(request.method==='GET'&&statusMatch){
        const ref=statusMatch[1]
        const state=await ledger.payBeginCheck(ref,auth.boothId,auth.admin)
        if(!state.found)return jsonReply({error:'Not found'},404)
        if(state.poll&&cfg.ready){
          try{
            const res=await fluxpayFetch(cfg,'/transactions/'+state.fluxpayId,'GET')
            if(res.ok&&res.json?.success&&res.json?.data){
              return jsonReply(await ledger.payApplyProvider(ref,res.json.data))
            }
          }catch{}
        }
        return jsonReply(state.row)
      }
      const cancelMatch=/^\/pay\/cancel\/(PB-[A-Z0-9-]{8,40})$/.exec(path)
      if(request.method==='POST'&&cancelMatch){
        const ref=cancelMatch[1]
        const current=await ledger.payGet(ref,auth.boothId,auth.admin)
        if(!current)return jsonReply({error:'Not found'},404)
        if(current.status!=='pending'||!current.fluxpayId||!cfg.ready)return jsonReply(current)
        try{
          const res=await fluxpayFetch(cfg,'/transactions/'+current.fluxpayId+'/cancel','POST')
          if(res.ok&&res.json?.success&&res.json?.data){
            return jsonReply(await ledger.payApplyProvider(ref,res.json.data))
          }
          if(res.status===409&&res.json?.error?.code==='transaction_already_paid'){
            const latest=await fluxpayFetch(cfg,'/transactions/'+current.fluxpayId,'GET')
            if(latest.ok&&latest.json?.success&&latest.json?.data){
              return jsonReply(await ledger.payApplyProvider(ref,latest.json.data))
            }
            return jsonReply(await ledger.payApplyProvider(ref,{amount:current.amount,status:'paid'}))
          }
          if(res.status===409){
            const latest=await fluxpayFetch(cfg,'/transactions/'+current.fluxpayId,'GET')
            if(latest.ok&&latest.json?.success&&latest.json?.data){
              return jsonReply(await ledger.payApplyProvider(ref,latest.json.data))
            }
          }
        }catch{}
        return jsonReply(current)
      }
    }
    return reply('Not found',404)
  }
}
