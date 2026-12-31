'use strict'
// Exercise the production IPC handler in plain Node. The window and printer
// responses are fixtures. Nothing in this process can submit a hardware job.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const vm=require('node:vm')
const fs=require('node:fs/promises')
const {pathToFileURL}=require('node:url')
const {createRequire}=require('node:module')

async function booth(selfTest=false,platform='win32'){
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/dispatch-'))
  const src=path.resolve(process.env.FLASHBOX_TEST_SOURCE||'src')
  const load=createRequire(path.join(src,'main.cjs'))
  const name='Simulated Photo Printer'
  const queue={Name:name,DriverName:'Dye sub',PortName:'USB001',JobCount:0,Status:0}
  const system={queue,page:{width:400,height:600,landscape:false,color:true,supportsColor:true},
    listed:true,requests:[],reply:done=>done(true)}
  const noop=()=>{}
  const frame={url:pathToFileURL(path.join(src,'assets/index.html')).href}
  const wc={mainFrame:frame,setWindowOpenHandler:noop,on:noop,
    getPrintersAsync:async()=>system.enumerate?system.enumerate():system.listed?[{name}]:[],
    print:(options,done)=>{system.requests.push(options);system.reply(done)}
  }
  let invoke
  const electron={
    app:{getPath:()=>root,setPath:noop,commandLine:{appendSwitch:noop},on:noop,setAppUserModelId:noop,getVersion:()=>'',requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve()},
    Menu:{setApplicationMenu:noop},ipcMain:{handle:(channel,handler)=>{invoke=handler}},
    session:{defaultSession:{setPermissionCheckHandler:noop,setPermissionRequestHandler:noop,webRequest:{onBeforeRequest:noop}}},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1280,height:720}})},
    powerSaveBlocker:{start:()=>1,stop:noop},
    BrowserWindow:class {constructor(){this.webContents=wc} on(){} setKiosk(){} setMinimizable(){} isDestroyed(){return false} loadFile(){return Promise.resolve()} show(){}}
  }
  const fixture=id=>{
    if(id==='electron')return electron
    if(id==='./mac-printer.cjs')return {...load(id),listMacPrinters:()=>system.cups()}
    if(id==='node:fs')return {existsSync:()=>false}
    if(id==='./sharing.cjs')return {Downloads:class{cancel(){}}}
    if(id==='./health.cjs')return {...load(id),log:noop,
      within:(task,ms,message)=>load(id).within(task,system.timeout??ms,message),
      queryPrinters:async q=>{system.lastCheck=q;return {queues:[system.queue]}}}
    if(id==='./preflight.cjs')return {...load(id),preflight:async(q,copies)=>{
      const report=load(id).summarize({page:system.page},q,{queues:[system.queue]},copies)
      if(system.afterCheck)await system.afterCheck()
      return report
    }}
    return load(id)
  }
  vm.runInNewContext(await fs.readFile(path.join(src,'main.cjs'),'utf8'),{
    require:fixture,__dirname:src,process:{platform,argv:selfTest?['--self-test']:[],env:{LOCALAPPDATA:root},execPath:path.join(root,'booth.exe')},
    console,Buffer,setTimeout,clearTimeout,setImmediate
  },{filename:'main.cjs'})
  await new Promise(resolve=>setImmediate(resolve))
  const call=(action,value)=>invoke({sender:wc,senderFrame:frame},action,value)
  if(selfTest)await call('guest',true)
  else await call('operator',{action:'create',pin:'039519'})
  return Object.assign(system,{call,print:(copies=1,printer=name)=>call('print',{printer,copies})})
}
test('Mac lookup uses CUPS, shares overlapping calls and keeps the self-test isolated',async()=>{
  const b=await booth(false,'darwin')
  let queries=0
  b.enumerate=()=>{throw Error('Unexpected Electron printer enumeration')}
  b.cups=async()=>{queries++;return [{name:'Canon_SELPHY'}]}
  const [a,c]=await Promise.all([b.call('printers'),b.call('printers')])
  assert.deepEqual([...a],['Canon_SELPHY'])
  assert.deepEqual([...c],['Canon_SELPHY'])
  assert.equal(queries,1)
  b.cups=async()=>{throw Error('Printer offline')}
  await assert.rejects(b.call('printers'),/Printer offline/)
  b.cups=async()=>[]
  assert.equal((await b.call('printers')).length,0)
  const simulated=await booth(true,'darwin')
  simulated.cups=()=>{throw Error('Self-test reached CUPS')}
  assert.match((await simulated.call('printers'))[0],/Simulated/)
})
test('the self-test profile never probes the installed printers or their settings',async()=>{
  const b=await booth(true)
  b.enumerate=()=>{throw Error('Native printer enumeration reached')}
  b.afterCheck=()=>{throw Error('Windows driver check reached')}
  await b.call('guest',false)
  const printers=await b.call('printers')
  assert.equal(printers.length,1)
  assert.match(printers[0],/simulated/i)
  const report=await b.call('preflight',printers[0])
  assert.match(report.cameras[0].name,/simulated/i)
  assert.equal(report.jobs,0)
  assert.equal((await b.call('check',printers[0])).jobs,0)
  assert.equal(b.lastCheck,undefined)
})
test('a guest job has a named destination and exactly one sheet',async()=>{
  const b=await booth()
  await assert.rejects(b.print(2))
  await assert.rejects(b.print(1,''))
  await assert.rejects(b.print(1,'Another printer'))
  assert.equal(b.requests.length,0)
  assert.equal(await b.print(),true)
  assert.equal(b.requests.length,1)
  const [req]=b.requests
  assert.equal(req.deviceName,'Simulated Photo Printer')
  assert.equal(b.lastCheck,req.deviceName)
  assert.equal(req.silent,true)
  assert.equal(req.copies,1)
  assert.ok(req.usePrinterDefaultPageSize&&!req.pageSize)
})
test('resetMedia cannot raise guest copy limit without a payment or bypass entitlement',async()=>{
  const b=await booth()
  await b.call('resetMedia',{digitalOnly:false,copies:3})
  await assert.rejects(b.print(3))
  assert.equal(await b.print(1),true)
  assert.equal(b.requests[0].copies,1)
})
test('repeated attempts during a hung driver lookup share one native request and recover',async()=>{
  const b=await booth()
  let lookups=0,finish
  b.timeout=25
  b.enumerate=()=>{lookups++;return new Promise(resolve=>{finish=resolve})}
  for(let i=0;i<3;i++)await assert.rejects(b.print(),/timed out/)
  assert.equal(lookups,1)
  assert.equal(b.requests.length,0)
  finish([{name:'Wrong printer'}])
  await new Promise(resolve=>setImmediate(resolve))
  b.enumerate=()=>{lookups++;return [{name:b.queue.Name}]}
  assert.equal(await b.print(),true)
  assert.equal(lookups,2)
  assert.equal(b.requests.length,1)
})
test('a fault between the driver check and dispatch prevents output',async()=>{
  const b=await booth()
  b.afterCheck=()=>{b.queue.Status=8}
  await assert.rejects(b.print(),/jam/)
  assert.equal(b.requests.length,0)
  b.queue.Status=0;b.afterCheck=null
  assert.equal(await b.print(),true)
  assert.equal(b.requests.length,1)
})
test('wrong media, missing hardware and loss of the session block dispatch',async()=>{
  const b=await booth()
  b.listed=false
  await assert.rejects(b.print(),/unavailable/)
  b.listed=true
  b.page.width=827;b.page.height=1169
  await assert.rejects(b.print(),/paper/)
  b.page.width=394;b.page.height=583
  b.afterCheck=()=>b.call('resetMedia')
  await assert.rejects(b.print(),/session/)
  assert.equal(b.requests.length,0)
})
test('a late callback after guest reset cannot authorize a second print',async()=>{
  const b=await booth()
  b.reply=done=>b.call('resetMedia').then(()=>done(true))
  await assert.rejects(b.print(),/unconfirmed/)
  await assert.rejects(b.print(),/unconfirmed/)
  assert.equal(b.requests.length,1)
})
