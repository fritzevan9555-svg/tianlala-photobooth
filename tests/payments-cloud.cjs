'use strict'
const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const path=require('node:path')
const source=name=>fs.readFileSync(path.resolve(__dirname,'../src/service',name),'utf8')

function createMockFluxpay(){
  const tx=new Map()
  const byRef=new Map()
  const calls=[]
  let nextSeq=1
  let cancelReturnsAlreadyPaid=false
  let failNextCreate=null
  const api={
    tx,byRef,calls,
    setCancelAlreadyPaid(v){cancelReturnsAlreadyPaid=v},
    setFailNextCreate(err){failNextCreate=err},
    async handle(req){
      const url=new URL(req.url)
      const bodyText=req.method==='POST'||req.method==='PUT'?await req.text():''
      const body=bodyText?JSON.parse(bodyText):null
      calls.push({method:req.method,url:url.href,path:url.pathname,headers:Object.fromEntries(req.headers.entries()),body})
      if(req.method==='POST'&&url.pathname==='/v1/charges/qris'){
        if(failNextCreate){const e=failNextCreate;failNextCreate=null;return Response.json({success:false,error:e},{status:e.http||502})}
        if(byRef.has(body.reference_id)){
          const existing=tx.get(byRef.get(body.reference_id))
          if(existing.status==='pending'||existing.status==='paid'){
            return Response.json({success:false,error:{code:'duplicate_reference_id',message:'Duplicate',transaction_id:existing.id}},{status:409})
          }
        }
        const id='FPX261230Q7M2K9W'+String(nextSeq++).padStart(5,'0')
        const fee=body.amount>100000?Math.round(body.amount*0.011):Math.round(body.amount*0.007)+320
        const record={
          id,reference_id:body.reference_id,type:'qris',status:'pending',
          amount:body.amount,fee,total_payment:body.amount,net_amount:body.amount-fee,
          fee_bearer:'merchant',method:'qris',
          payment:{qr_string:'00020101021226680016ID.CO.FLUXPAY.WWW011893600999'+id+'520459995303360540'+String(body.amount).length+body.amount+'5802ID5916TIANLALA SERPONG6007SERPONG6304ABCD'},
          expires_at:new Date(Date.now()+30*60000).toISOString()
        }
        tx.set(id,record);byRef.set(body.reference_id,id)
        return Response.json({success:true,data:record},{status:201})
      }
      const getMatch=/^\/v1\/transactions\/(FPX[0-9A-Z]+)$/.exec(url.pathname)
      if(req.method==='GET'&&getMatch){
        const record=tx.get(getMatch[1])
        if(!record)return Response.json({success:false,error:{code:'transaction_not_found'}},{status:404})
        return Response.json({success:true,data:record})
      }
      const cancelMatch=/^\/v1\/transactions\/(FPX[0-9A-Z]+)\/cancel$/.exec(url.pathname)
      if(req.method==='POST'&&cancelMatch){
        const record=tx.get(cancelMatch[1])
        if(!record)return Response.json({success:false,error:{code:'transaction_not_found'}},{status:404})
        if(cancelReturnsAlreadyPaid){
          cancelReturnsAlreadyPaid=false
          record.status='paid';record.paid_at=new Date().toISOString()
          return Response.json({success:false,error:{code:'transaction_already_paid'}},{status:409})
        }
        if(record.status!=='pending')return Response.json({success:false,error:{code:'transaction_not_cancellable'}},{status:409})
        record.status='cancelled';record.cancelled_at=new Date().toISOString()
        return Response.json({success:true,data:record})
      }
      return Response.json({success:false,error:{code:'not_found'}},{status:404})
    }
  }
  return api
}

function makeWorker(bindings,fluxpay,shortThrottle=false){
  const raw=source('worker.mjs')
  const code=shortThrottle?raw.replace('const pollThrottleMs=10000','const pollThrottleMs=150'):raw
  return new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1',
    workers:[{
      name:'tianlala-booth-pay',
      compatibilityDate:'2026-12-01',
      ...(fluxpay?{outboundService:req=>fluxpay.handle(req)}:{}),
      modules:[
        {type:'ESModule',path:'worker.mjs',contents:code},
        {type:'Text',path:'mobile.html',contents:source('mobile.html')},
        {type:'Text',path:'phone.txt',contents:source('phone.js')}
      ],
      bindings,
      durableObjects:{KEEPSAKES:{className:'Keepsake',useSQLite:true}}
    }]
  }))
}

async function activateBooth(root,edition){
  const token=crypto.randomBytes(32).toString('base64url')
  const hash=crypto.createHash('sha256').update(token).digest('hex')
  const r=await fetch(new URL('/activate',root),{method:'POST',headers:{'x-booth-edition':edition},body:hash})
  assert.equal(r.status,201)
  return token
}

function signWebhook(apiKey,body,ts=Math.floor(Date.now()/1000)){
  const sig=crypto.createHmac('sha256',apiKey).update(ts+'.'+body).digest('hex')
  return {'content-type':'application/json','x-fluxpay-timestamp':String(ts),'x-fluxpay-signature':sig}
}

async function test(){
  const adminToken=crypto.randomBytes(32).toString('base64url')
  const edition='e'.repeat(43)
  const baseHashes={
    UPLOAD_HASH:crypto.createHash('sha256').update(adminToken).digest('hex'),
    EDITION_HASH:crypto.createHash('sha256').update(edition).digest('hex')
  }

  // 1. Unconfigured Worker safety
  {
    const mf=makeWorker(baseHashes)
    try{
      const root=await mf.ready
      const booth=await activateBooth(root,edition)
      const h={authorization:'Bearer '+booth}
      assert.equal((await fetch(new URL('/pay/config',root))).status,401)
      const cfg=await (await fetch(new URL('/pay/config',root),{headers:h})).json()
      assert.equal(cfg.ready,false)
      assert.equal(cfg.env,'unconfigured')
      assert.deepEqual(cfg.prices,{digital:5000,print:25000})
      const create=await fetch(new URL('/pay/create',root),{method:'POST',headers:{...h,'content-type':'application/json'},body:JSON.stringify({delivery:'digital',copies:1})})
      assert.equal(create.status,503)
      // Existing routes unaffected
      assert.equal((await fetch(new URL('/ready',root),{method:'POST',headers:h})).status,200)
      console.log('PASS unconfigured worker fails closed without affecting sharing routes')
    }finally{await mf.dispose()}
  }

  // 2. Prefix mismatch fails closed
  {
    const mf=makeWorker({...baseHashes,FLUXPAY_ENV:'live',FLUXPAY_SLUG:'tianlala',FLUXPAY_API_KEY:'fp_test_wrongprefix1234567890'})
    try{
      const root=await mf.ready
      const cfg=await (await fetch(new URL('/pay/config',root),{headers:{authorization:'Bearer '+adminToken}})).json()
      assert.equal(cfg.ready,false)
      console.log('PASS key prefix mismatch fails closed')
    }finally{await mf.dispose()}
  }

  // 3. Optional PAYMENT_HASH restricts /pay/* away from auto-activated booths
  {
    const payToken=crypto.randomBytes(32).toString('base64url')
    const mf=makeWorker({...baseHashes,PAYMENT_HASH:crypto.createHash('sha256').update(payToken).digest('hex'),FLUXPAY_ENV:'sandbox',FLUXPAY_SLUG:'tianlala',FLUXPAY_API_KEY:'fp_test_sandboxkey1234567890'})
    try{
      const root=await mf.ready
      const booth=await activateBooth(root,edition)
      assert.equal((await fetch(new URL('/pay/config',root),{headers:{authorization:'Bearer '+booth}})).status,401)
      assert.equal((await fetch(new URL('/pay/config',root),{headers:{authorization:'Bearer '+payToken}})).status,200)
      console.log('PASS optional PAYMENT_HASH restricts /pay/* exclusively')
    }finally{await mf.dispose()}
  }

  // 4. Sandbox flow: pricing, idempotency, ownership, 10s poll throttle, cancel-already-paid, rate limit
  {
    const mock=createMockFluxpay()
    const apiKey='fp_test_sandboxkey1234567890'
    const mf=makeWorker({...baseHashes,FLUXPAY_ENV:'sandbox',FLUXPAY_SLUG:'tianlala-sb',FLUXPAY_API_KEY:apiKey},mock,true)
    try{
      const root=await mf.ready
      const boothA=await activateBooth(root,edition)
      const boothB=await activateBooth(root,edition)
      const hA={authorization:'Bearer '+boothA,'content-type':'application/json'}
      const hB={authorization:'Bearer '+boothB,'content-type':'application/json'}

      const cfg=await (await fetch(new URL('/pay/config',root),{headers:hA})).json()
      assert.deepEqual(cfg,{env:'sandbox',ready:true,prices:{digital:5000,print:25000},maxCopies:5,checkoutTimeoutMs:300000})

      // Invalid payloads rejected
      for(const bad of [{delivery:'digital',copies:2},{delivery:'print',copies:0},{delivery:'print',copies:6},{delivery:'print',copies:1.5},{delivery:'vip',copies:1}]){
        const r=await fetch(new URL('/pay/create',root),{method:'POST',headers:hA,body:JSON.stringify(bad)})
        assert.equal(r.status,400,'Should reject '+JSON.stringify(bad))
      }

      // Ignores client-supplied amount; uses sandbox base URL & slug/key headers
      const c1=await fetch(new URL('/pay/create',root),{method:'POST',headers:hA,body:JSON.stringify({delivery:'print',copies:3,amount:1000,clientRequestId:'req_print_001'})})
      assert.equal(c1.status,201)
      const p1=await c1.json()
      assert.equal(p1.amount,75000)
      assert.equal(p1.copies,3)
      assert.equal(p1.env,'sandbox')
      assert.equal(p1.status,'pending')
      assert.match(p1.qrString,/^000201/)
      assert.equal(mock.calls[0].url,'https://sandbox.fluxpay.id/v1/charges/qris')
      assert.equal(mock.calls[0].headers['x-project-slug'],'tianlala-sb')
      assert.equal(mock.calls[0].headers['authorization'],'Bearer '+apiKey)
      assert.equal(mock.calls[0].body.amount,75000)

      // Idempotent retry returns same charge without extra FluxPay call
      const createsBefore=mock.calls.length
      const c1b=await fetch(new URL('/pay/create',root),{method:'POST',headers:hA,body:JSON.stringify({delivery:'print',copies:3,clientRequestId:'req_print_001'})})
      assert.equal(c1b.status,200)
      assert.equal((await c1b.json()).referenceId,p1.referenceId)
      assert.equal(mock.calls.length,createsBefore)

      // Booth B cannot read or cancel Booth A's payment
      assert.equal((await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:hB})).status,404)
      assert.equal((await fetch(new URL('/pay/cancel/'+p1.referenceId,root),{method:'POST',headers:hB})).status,404)

      // Poll throttle: immediate poll uses cache from create; after throttle window polls FluxPay once; back-to-back uses cache
      const beforePoll=mock.calls.length
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:hA})).json()).status,'pending')
      assert.equal(mock.calls.length,beforePoll)
      await new Promise(r=>setTimeout(r,200))
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:hA})).json()).status,'pending')
      assert.equal(mock.calls.length,beforePoll+1)
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:hA})).json()).status,'pending')
      assert.equal(mock.calls.length,beforePoll+1)

      // Cancel hitting 409 transaction_already_paid refreshes and returns paid
      mock.setCancelAlreadyPaid(true)
      const cancelPaid=await (await fetch(new URL('/pay/cancel/'+p1.referenceId,root),{method:'POST',headers:hA})).json()
      assert.equal(cancelPaid.status,'paid')
      assert.equal(cancelPaid.qrString,undefined)

      // Webhook rejected in sandbox
      const wb=JSON.stringify({id:'evt_sb_1',event:'transaction.paid',data:{reference_id:p1.referenceId,amount:75000}})
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,wb),'x-fluxpay-event-id':'evt_sb_1'},body:wb})).status,403)

      // Digital 5000 charge + normal cancel
      const p2=await (await fetch(new URL('/pay/create',root),{method:'POST',headers:hA,body:JSON.stringify({delivery:'digital',copies:1})})).json()
      assert.equal(p2.amount,5000)
      const c2=await (await fetch(new URL('/pay/cancel/'+p2.referenceId,root),{method:'POST',headers:hA})).json()
      assert.equal(c2.status,'cancelled')

      // Recent lists only Booth A's payments for Booth A, empty for Booth B
      const rA=await (await fetch(new URL('/pay/recent',root),{headers:hA})).json()
      const rB=await (await fetch(new URL('/pay/recent',root),{headers:hB})).json()
      assert.equal(rA.items.length,2)
      assert.equal(rB.items.length,0)

      // Per-booth rate limit (10 creates/min -> 11th returns 429)
      let hit429=false
      for(let i=0;i<12;i++){
        const res=await fetch(new URL('/pay/create',root),{method:'POST',headers:hA,body:JSON.stringify({delivery:'digital',copies:1})})
        if(res.status===429){hit429=true;break}
      }
      assert(hit429,'Expected 429 after exceeding per-booth create limit')
      console.log('PASS sandbox pricing, idempotency, ownership, throttle, cancel-paid race, recent, and rate limit')
    }finally{await mf.dispose()}
  }

  // 5. Live webhooks: HMAC, skew, dedup, amount mismatch, paid_late, no downgrade
  {
    const mock=createMockFluxpay()
    const apiKey='fp_live_productionkey1234567890'
    const mf=makeWorker({...baseHashes,FLUXPAY_ENV:'live',FLUXPAY_SLUG:'tianlala-live',FLUXPAY_API_KEY:apiKey},mock)
    try{
      const root=await mf.ready
      const booth=await activateBooth(root,edition)
      const h={authorization:'Bearer '+booth,'content-type':'application/json'}
      const p1=await (await fetch(new URL('/pay/create',root),{method:'POST',headers:h,body:JSON.stringify({delivery:'print',copies:5})})).json()
      assert.equal(p1.amount,125000)
      assert.equal(p1.env,'live')
      assert.equal(mock.calls[0].url,'https://api.fluxpay.id/v1/charges/qris')

      // Bad signature & stale timestamp rejected
      const payload1=JSON.stringify({id:'evt_1',event:'transaction.paid',data:{reference_id:p1.referenceId,id:p1.fluxpayId,amount:125000,fee:1375,total_payment:125000,net_amount:123625,fee_bearer:'merchant',status:'paid',paid_at:new Date().toISOString()}})
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{'content-type':'application/json','x-fluxpay-timestamp':String(Math.floor(Date.now()/1000)),'x-fluxpay-signature':'0'.repeat(64),'x-fluxpay-event-id':'evt_1'},body:payload1})).status,401)
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,payload1,Math.floor(Date.now()/1000)-400),'x-fluxpay-event-id':'evt_1'},body:payload1})).status,401)

      // Mismatched amount rejected (still 200 or 400 — must NOT mark paid!)
      const badAmt=JSON.stringify({id:'evt_bad_amt',event:'transaction.paid',data:{reference_id:p1.referenceId,id:p1.fluxpayId,amount:5000,status:'paid'}})
      await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,badAmt),'x-fluxpay-event-id':'evt_bad_amt'},body:badAmt})
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:h})).json()).status,'pending')

      // Valid webhook marks paid; duplicate event id returns 200 no-op; delayed expired does NOT downgrade
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,payload1),'x-fluxpay-event-id':'evt_1'},body:payload1})).status,200)
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:h})).json()).status,'paid')
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,payload1),'x-fluxpay-event-id':'evt_1'},body:payload1})).status,200)
      const exp=JSON.stringify({id:'evt_exp',event:'transaction.expired',data:{reference_id:p1.referenceId,id:p1.fluxpayId,amount:125000,status:'expired'}})
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,exp),'x-fluxpay-event-id':'evt_exp'},body:exp})).status,200)
      assert.equal((await (await fetch(new URL('/pay/status/'+p1.referenceId,root),{headers:h})).json()).status,'paid')

      // Late paid after cancel -> paid_late
      const p2=await (await fetch(new URL('/pay/create',root),{method:'POST',headers:h,body:JSON.stringify({delivery:'digital',copies:1})})).json()
      assert.equal((await (await fetch(new URL('/pay/cancel/'+p2.referenceId,root),{method:'POST',headers:h})).json()).status,'cancelled')
      const late=JSON.stringify({id:'evt_late',event:'transaction.paid',data:{reference_id:p2.referenceId,id:p2.fluxpayId,amount:5000,fee:355,total_payment:5000,net_amount:4645,status:'paid',paid_at:new Date().toISOString()}})
      assert.equal((await fetch(new URL('/webhooks/fluxpay',root),{method:'POST',headers:{...signWebhook(apiKey,late),'x-fluxpay-event-id':'evt_late'},body:late})).status,200)
      assert.equal((await (await fetch(new URL('/pay/status/'+p2.referenceId,root),{headers:h})).json()).status,'paid_late')

      // Admin token sees all rows in /pay/recent
      const recent=await (await fetch(new URL('/pay/recent',root),{headers:{authorization:'Bearer '+adminToken}})).json()
      assert.equal(recent.items.length,2)
      assert.equal(recent.items.find(x=>x.referenceId===p2.referenceId).status,'paid_late')
      console.log('PASS live webhooks: HMAC, skew, amount guard, dedup, no downgrade, paid_late')
    }finally{await mf.dispose()}
  }
}

test().catch(e=>{console.error(e);process.exitCode=1})
