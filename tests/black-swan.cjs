'use strict'
// Pure Node black-swan tests for rescue vouchers, print circuit breaker, and pre-payment guards.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const vm=require('node:vm')
const {pathToFileURL}=require('node:url')
const {createRequire}=require('node:module')

async function makeRoot(){
  await fs.mkdir('tests/results',{recursive:true})
  return fs.mkdtemp(path.resolve('tests/results/bswan-'))
}

test('RescueStore creates idempotent R-XXXX tickets, persists atomically, and survives corrupt JSON',async()=>{
  const {RescueStore}=require('../src/rescue.cjs')
  const root=await makeRoot()
  const store=new RescueStore(root)
  const first=await store.recordRescue({referenceId:'PB-123',fluxpayId:'FPX1',savedFile:'Flashbox-20261231-000001-aaaaaaaa.jpg',copies:2,reason:'out of paper',source:'qris'})
  assert.match(first.ticketId,/^R-[A-HJ-NP-Z2-9]{4}$/)
  assert.equal(first.status,'open')
  assert.equal(first.copies,2)
  // Retrying same failed paid order updates the existing open ticket instead of duplicating
  const second=await store.recordRescue({referenceId:'PB-123',fluxpayId:'FPX1',savedFile:'Flashbox-20261231-000001-aaaaaaaa.jpg',copies:2,reason:'printer offline',source:'qris'})
  assert.equal(second.ticketId,first.ticketId)
  assert.equal(second.reason,'printer offline')
  const reloaded=new RescueStore(root)
  assert.equal((await reloaded.list()).length,1)
  await reloaded.mark(first.ticketId,'reprinted')
  assert.equal((await reloaded.list())[0].status,'reprinted')
  assert.equal((await reloaded.open()).length,0)
  // Corrupt JSON must fail gracefully without crashing startup
  await fs.writeFile(path.join(root,'print-rescue.json'),'{corrupt')
  const recovered=new RescueStore(root)
  assert.deepEqual(await recovered.list(),[])
})

test('RescueStore print circuit breaker trips after 2 consecutive faults, ignores cancels, and resets on success',async()=>{
  const {RescueStore}=require('../src/rescue.cjs')
  const root=await makeRoot()
  const store=new RescueStore(root)
  await store.recordPrintOutcome(false,'Printer canceled',{canceled:true})
  await store.recordPrintOutcome(false,'Printer canceled',{canceled:true})
  assert.equal((await store.breaker()).tripped,false)
  await store.recordPrintOutcome(false,'Printer reports out of paper.')
  assert.equal((await store.breaker()).tripped,false)
  assert.equal((await store.breaker()).failures,1)
  await store.recordPrintOutcome(false,'Printer reports paper jam.')
  const tripped=await store.breaker()
  assert.equal(tripped.tripped,true)
  assert.equal(tripped.failures,2)
  assert.match(tripped.reason,/paper jam/i)
  // Persists across restart
  const reloaded=new RescueStore(root)
  assert.equal((await reloaded.breaker()).tripped,true)
  // Passing test print or operator reset clears breaker
  await reloaded.recordPrintOutcome(true,'')
  assert.deepEqual(await reloaded.breaker(),{failures:0,tripped:false,reason:'',trippedAt:null})
})

test('main.cjs black-swan hooks: disk-space guard, breaker pause, rescue voucher on paid failure, and operator-only access',async()=>{
  const root=await makeRoot()
  await fs.writeFile(path.join(root,'payment-settings.json'),JSON.stringify({enabled:true}))
  const src=path.resolve('src')
  const load=createRequire(path.join(src,'main.cjs'))
  const noop=()=>{}
  const name='Simulated Photo Printer'
  const queue={Name:name,DriverName:'Dye sub',PortName:'USB001',JobCount:0,Status:0}
  const state={freeBytes:500*1024*1024,printFail:true}
  const frame={url:pathToFileURL(path.join(src,'assets/index.html')).href}
  const wc={mainFrame:frame,setWindowOpenHandler:noop,on:noop,
    getPrintersAsync:async()=>[{name}],
    print:(_opts,done)=>done(!state.printFail,state.printFail?'Print job failed':'')
  }
  let invoke
  const electron={
    app:{getPath:()=>root,setPath:noop,commandLine:{appendSwitch:noop},on:noop,setAppUserModelId:noop,getVersion:()=>'',requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve()},
    Menu:{setApplicationMenu:noop},ipcMain:{handle:(_c,h)=>{invoke=h}},
    session:{defaultSession:{setPermissionCheckHandler:noop,setPermissionRequestHandler:noop,webRequest:{onBeforeRequest:noop}}},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1280,height:720}})},
    powerSaveBlocker:{start:()=>1,stop:noop},
    dialog:{showMessageBox:async()=>({response:1})},
    safeStorage:{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()},
    BrowserWindow:class{constructor(){this.webContents=wc} on(){} setKiosk(){} setMinimizable(){} isDestroyed(){return false} loadFile(){return Promise.resolve()} show(){}}
  }
  const fixture=id=>{
    if(id==='electron')return electron
    if(id==='node:fs')return {existsSync:()=>false}
    if(id==='./sharing.cjs')return {Downloads:class{cancel(){} pair(){return null} automatic(){return false}}}
    if(id==='./health.cjs')return {...load(id),log:noop,freeSpace:async()=>state.freeBytes,queryPrinters:async()=>({queues:[queue]})}
    if(id==='./preflight.cjs')return {...load(id),preflight:async(q,c)=>load(id).summarize({page:{width:400,height:600,landscape:false,color:true,supportsColor:true}},q,{queues:[queue]},c)}
    return load(id)
  }
  vm.runInNewContext(await fs.readFile(path.join(src,'main.cjs'),'utf8'),{
    require:fixture,__dirname:src,process:{argv:[],env:{LOCALAPPDATA:root},execPath:path.join(root,'booth.exe')},
    console,Buffer,setTimeout,clearTimeout,setImmediate
  },{filename:'main.cjs'})
  await new Promise(r=>setImmediate(r))
  const call=(cmd,val)=>invoke({sender:wc,senderFrame:frame},cmd,val)

  await call('operator',{action:'create',pin:'039519'})
  // Low disk space blocks payStart before charging
  state.freeBytes=80*1024*1024
  await assert.rejects(call('payStart',{delivery:'digital',copies:1}),/storage is nearly full/i)
  state.freeBytes=500*1024*1024

  // Unlock operator to grant a cash bypass session (payBypass re-locks automatically)
  await call('operator',{action:'verify',pin:'039519'})
  const plan={delivery:'print',copies:2,source:'cash',printer:name}
  queue.Status=128
  assert.equal((await call('printReady',plan)).ready,false)
  await assert.rejects(call('payStart',plan),/Printer error.*offline/i)
  await assert.rejects(call('payBypass',plan),/Printer error.*offline/i)
  assert.equal((await call('breakerStatus')).failures,0)
  queue.Status=0
  assert.equal((await call('printReady',plan)).ready,true)
  await call('payBypass',plan)
  await assert.rejects(call('print',{printer:name,copies:2}),/R-[A-HJ-NP-Z2-9]{4}/)
  // Operator-only commands must be rejected while guest/locked
  await assert.rejects(call('rescueList'),/guest mode/i)
  await assert.rejects(call('breakerReset'),/guest mode/i)
  // Unlock operator to inspect rescue ticket
  await call('operator',{action:'verify',pin:'039519'})
  const tickets=await call('rescueList')
  assert.equal(tickets.length,1)
  assert.equal(tickets[0].copies,2)
  assert.equal(tickets[0].status,'open')
  // Resolve pending print, trigger second failure to trip breaker
  const pending=await call('pendingPrint')
  await call('resolvePrint',pending.id)
  state.printFail=true
  await assert.rejects(call('print',{printer:name,copies:2}))
  assert.equal((await call('breakerStatus')).tripped,true)
  // payStart for Print + QR is blocked while breaker is tripped
  await assert.rejects(call('payStart',{delivery:'print',copies:1,printer:name}),/temporarily paused/i)
  // Pending print must be cleared before breakerReset succeeds
  await assert.rejects(call('breakerReset'),/interrupted/i)
  await call('resolvePrint',(await call('pendingPrint')).id)
  queue.Status=128
  await assert.rejects(call('breakerReset',{printer:name}),/offline/i)
  assert.equal((await call('breakerStatus')).tripped,true)
  queue.Status=0
  assert.equal((await call('printReady',{printer:name})).ready,false)
  await call('breakerReset',{printer:name})
  assert.equal((await call('breakerStatus')).tripped,false)
})
