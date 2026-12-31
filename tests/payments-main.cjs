'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const vm=require('node:vm')
const {pathToFileURL}=require('node:url')
const {createRequire}=require('node:module')
const {PNG}=require('pngjs')
const jsqr=require('jsqr')

const {Payments,encodeQRIS}=require('../src/payments.cjs')

function decodeDataUrl(url){
  assert.match(url,/^data:image\/(gif|png|bmp);base64,/)
  // qrcode.cjs emits GIF data URLs; use createImgTag or raw modules test via helper.
  return url
}

function makeFakeDownloads(pairToken='t'.repeat(43),origin='https://tianlala-serpong-booth.tianlala-serpong.workers.dev'){
  return {
    pair:async()=>({origin,token:pairToken}),
    automatic:async()=>false,
    activate:async()=>({origin,token:pairToken})
  }
}

function makeSafeStorage(){
  return {
    isEncryptionAvailable:()=>true,
    encryptString:s=>Buffer.from('ENC:'+s,'utf8'),
    decryptString:b=>{
      const s=b.toString('utf8')
      if(!s.startsWith('ENC:'))throw Error('bad enc')
      return s.slice(4)
    }
  }
}

function makeFetchMock(routes){
  return async(url,opts)=>{
    const u=new URL(url)
    const key=(opts?.method||'GET')+' '+u.pathname
    if(routes[key])return routes[key](u,opts)
    for(const [pattern,fn] of Object.entries(routes)){
      if(pattern.includes('*')){
        const re=new RegExp('^'+pattern.replaceAll('*','[^/]+')+'$')
        if(re.test(key))return fn(u,opts)
      }
    }
    return new Response(JSON.stringify({error:'not found'}),{status:404})
  }
}

async function setupPayments(routes,opts={}){
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/paymain-'))
  const logs=[]
  const pay=new Payments({
    root,
    testing:false,
    safeStorage:makeSafeStorage(),
    downloads:opts.downloads||makeFakeDownloads(),
    fetchImpl:makeFetchMock(routes),
    log:(tag,msg)=>logs.push({tag,msg})
  })
  return {root,pay,logs}
}

test('encodeQRIS generates a scannable EMVCo QRIS matrix matching the input string',()=>{
  const qris='00020101021226680016ID.CO.FLUXPAY.WWW011893600999FPX261230Q7M2K9W000015204599953033605405750005802ID5916TIANLALA SERPONG6007SERPONG6304ABCD'
  const {matrix,dataUrl}=encodeQRIS(qris)
  decodeDataUrl(dataUrl)
  const scale=4,pad=16
  const size=matrix.length*scale+pad*2
  const data=new Uint8ClampedArray(size*size*4).fill(255)
  for(let r=0;r<matrix.length;r++){
    for(let c=0;c<matrix.length;c++){
      if(!matrix[r][c])continue
      for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
        const i=((pad+r*scale+dy)*size+(pad+c*scale+dx))*4
        data[i]=data[i+1]=data[i+2]=0
      }
    }
  }
  const decoded=jsqr(data,size,size)
  assert.ok(decoded,'Expected jsqr to decode the QRIS matrix')
  assert.equal(decoded.data,qris)
})

test('Payments starts disabled, syncs server config, enables only when Worker ready, and runs full QRIS flow',async()=>{
  let status='pending'
  const ref='PB-20261230-AAAABBBB1111'
  const qris='00020101021226680016ID.CO.FLUXPAY.WWW011893600999TEST5802ID63041234'
  const {pay}=await setupPayments({
    'GET /pay/config':()=>Response.json({env:'sandbox',ready:true,prices:{digital:5000,print:25000},maxCopies:5,checkoutTimeoutMs:300000}),
    'POST /pay/create':async(_,o)=>{
      const body=JSON.parse(o.body)
      assert.equal(body.delivery,'print')
      assert.equal(body.copies,3)
      assert.equal(body.amount,undefined)
      return Response.json({referenceId:ref,fluxpayId:'FPX261230Q7M2K9W00001',env:'sandbox',delivery:'print',copies:3,amount:75000,fee:845,totalPayment:75000,feeBearer:'merchant',status:'pending',qrString:qris,boothExpiresAt:Date.now()+300000},{status:201})
    },
    'GET /pay/status/*':()=>Response.json({referenceId:ref,fluxpayId:'FPX261230Q7M2K9W00001',env:'sandbox',delivery:'print',copies:3,amount:75000,fee:845,totalPayment:75000,feeBearer:'merchant',status}),
    'POST /pay/cancel/*':()=>Response.json({referenceId:ref,fluxpayId:'FPX261230Q7M2K9W00001',env:'sandbox',delivery:'print',copies:3,amount:75000,status:'paid'}),
    'GET /pay/recent':()=>Response.json({items:[{referenceId:ref,fluxpayId:'FPX261230Q7M2K9W00001',delivery:'print',copies:3,amount:75000,status:'paid',createdAt:Date.now()}]})
  })
  const initial=await pay.info()
  assert.equal(initial.enabled,false)
  assert.equal(initial.configured,true)
  assert.equal(initial.env,'sandbox')
  assert.deepEqual(initial.prices,{digital:5000,print:25000})

  await pay.setEnabled(true)
  assert.equal(pay.enabled,true)

  const checkout=await pay.start({delivery:'print',copies:3})
  assert.equal(checkout.referenceId,ref)
  assert.match(checkout.qr,/^data:image\//)
  assert.equal(pay.active,null)

  const check1=await pay.check(ref)
  assert.equal(check1.status,'pending')
  assert.equal(pay.active,null)

  // Cancel-returns-paid race unlocks entitlement
  const cancelRes=await pay.cancel(ref)
  assert.equal(cancelRes.status,'paid')
  assert.equal(pay.active.delivery,'print')
  assert.equal(pay.active.copies,3)

  // Entitlement enforcement
  assert.throws(()=>pay.authorizePrint(2))
  assert.throws(()=>pay.authorizePrint(4))
  assert.doesNotThrow(()=>pay.authorizePrint(3))
  assert.doesNotThrow(()=>pay.authorizeFulfill())
  await pay.recordPrinted(3)
  assert.throws(()=>pay.authorizePrint(3),'Cannot print twice on one paid session')
  await pay.complete()
  assert.equal(pay.active,null)
})

test('startup fails closed on unconsumed active-entitlement.json and records crash_interrupted entry',async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/paycrash-'))
  await fs.writeFile(path.join(root,'active-entitlement.json'),JSON.stringify({
    referenceId:'PB-20261230-CRASH1111111',fluxpayId:'FPX261230CRASH0000001',
    delivery:'print',copies:2,amount:50000,totalPayment:50000,source:'qris',env:'live',
    startedAt:Date.now()-60000,printedCopies:0,consumedAt:null
  }))
  const logs=[]
  const pay=new Payments({root,testing:false,safeStorage:makeSafeStorage(),downloads:makeFakeDownloads(),log:(t,m)=>logs.push({t,m})})
  assert.equal(pay.active,null)
  await pay.ready
  assert.equal(logs.length,1)
  assert.equal(logs[0].t,'payment-interrupted')
  await assert.rejects(fs.access(path.join(root,'active-entitlement.json')))
  const journal=JSON.parse(await fs.readFile(path.join(root,'payment-journal.json'),'utf8'))
  assert.equal(journal[0].status,'crash_interrupted')
  assert.equal(journal[0].fluxpayId,'FPX261230CRASH0000001')
})

test('main.cjs enforces payment entitlement even in windowed mode and preserves entitlement across resetMedia',async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/payipc-'))
  const src=path.resolve('src')
  const load=createRequire(path.join(src,'main.cjs'))
  const printerName='Simulated Photo Printer'
  const queue={Name:printerName,DriverName:'Dye sub',PortName:'USB001',JobCount:0,Status:0}
  const page={width:400,height:600,landscape:false,color:true,supportsColor:true}
  const requests=[]
  const noop=()=>{}
  const frame={url:pathToFileURL(path.join(src,'assets/index.html')).href}
  const wc={mainFrame:frame,setWindowOpenHandler:noop,on:noop,getPrintersAsync:async()=>[{name:printerName}],print:(opts,done)=>{requests.push(opts);done(true)}}
  let invoke
  const electron={
    app:{getPath:()=>root,setPath:noop,commandLine:{appendSwitch:noop},on:noop,setAppUserModelId:noop,getVersion:()=>'',requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve()},
    Menu:{setApplicationMenu:noop},ipcMain:{handle:(_,h)=>{invoke=h}},
    session:{defaultSession:{setPermissionCheckHandler:noop,setPermissionRequestHandler:noop,webRequest:{onBeforeRequest:noop}}},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1280,height:720}})},
    powerSaveBlocker:{start:()=>1,stop:noop},
    safeStorage:makeSafeStorage(),
    BrowserWindow:class{constructor(){this.webContents=wc}on(){}setKiosk(){}setMinimizable(){}setFullScreen(){}isFullScreen(){return false}isDestroyed(){return false}loadFile(){return Promise.resolve()}show(){}}
  }
  const fakeFetch=makeFetchMock({
    'GET /pay/config':()=>Response.json({env:'sandbox',ready:true,prices:{digital:5000,print:25000},maxCopies:5,checkoutTimeoutMs:300000}),
    'GET /pay/recent':()=>Response.json({items:[]})
  })
  const fixture=id=>{
    if(id==='electron')return electron
    if(id==='node:fs')return {existsSync:()=>false}
    if(id==='./sharing.cjs')return {Downloads:class{constructor(){this.pair=async()=>({origin:'https://tianlala-serpong-booth.tianlala-serpong.workers.dev',token:'t'.repeat(43)});this.automatic=async()=>false}cancel(){}close(){}}}
    if(id==='./payments.cjs'){
      const mod=load(id)
      return {...mod,Payments:class extends mod.Payments{constructor(opts){super({...opts,fetchImpl:fakeFetch})}}}
    }
    if(id==='./health.cjs')return {...load(id),log:noop,queryPrinters:async()=>({queues:[queue]})}
    if(id==='./preflight.cjs')return {...load(id),preflight:async(q,copies)=>load(id).summarize({page},q,{queues:[queue]},copies)}
    return load(id)
  }
  vm.runInNewContext(await fs.readFile(path.join(src,'main.cjs'),'utf8'),{
    require:fixture,__dirname:src,process:{argv:[],env:{LOCALAPPDATA:root},execPath:path.join(root,'booth.exe')},
    console,Buffer,setTimeout,clearTimeout,setImmediate,fetch:fakeFetch
  },{filename:'main.cjs'})
  await new Promise(r=>setImmediate(r))
  const call=(cmd,val)=>invoke({sender:wc,senderFrame:frame},cmd,val)

  // Setup operator PIN (keeps kiosk mode ON), then switch kiosk OFF (windowed mode, restricted() still true!)
  await call('operator',{action:'create',pin:'123456'})
  await call('operator',{action:'verify',pin:'123456'})
  await call('operator',{action:'kiosk',enabled:false})
  await call('paySetEnabled',true)
  await call('operator',{action:'lock'})

  // Windowed mode + restricted(): unpaid print MUST be blocked, renderer copies override MUST be ignored
  await call('resetMedia',{digitalOnly:false,copies:3})
  await assert.rejects(call('print',{printer:printerName,copies:1}),/payment/i)
  await assert.rejects(call('print',{printer:printerName,copies:3}),/payment/i)
  await assert.rejects(call('payBypass',{delivery:'print',copies:2,source:'cash'}),/guest mode/i)

  // Pending print hold blocks payStart for Print + QR
  await fs.writeFile(path.join(root,'pending-print.json'),JSON.stringify({id:'hold1',printer:printerName,started:Date.now(),copies:1}))
  await assert.rejects(call('payStart',{delivery:'print',copies:1,printer:printerName}),/print|interrupted/i)
  await fs.unlink(path.join(root,'pending-print.json'))

  // Operator PIN bypass grants single-session entitlement (2 copies) and re-locks immediately
  await call('operator',{action:'verify',pin:'123456'})
  const bypass=await call('payBypass',{delivery:'print',copies:2,source:'cash',printer:printerName})
  assert.equal(bypass.copies,2)
  assert.equal(bypass.source,'cash')
  // Confirm operator auto-locked back!
  await assert.rejects(call('payRecent'),/guest mode/i)

  // resetMedia() (camera Back / start) preserves entitlement!
  await call('resetMedia',{digitalOnly:false})
  await assert.rejects(call('print',{printer:printerName,copies:1}))
  assert.equal(await call('print',{printer:printerName,copies:2}),true)
  assert.equal(requests.length,1)
  assert.equal(requests[0].copies,2)
  // Cannot print a second time
  await assert.rejects(call('print',{printer:printerName,copies:2}))
  await call('endSession')
})
