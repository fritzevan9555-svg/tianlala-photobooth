'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const {_electron}=require('../tools/test-launch.cjs')
const job={printer:'Canon SELPHY CP1000',copies:1}
async function workspace(){
  await fs.mkdir('tests/results',{recursive:true})
  return fs.mkdtemp(path.resolve('tests/results/print-'))
}
async function launch(cwd){
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],timeout:18000,cwd})
  const w=await app.firstWindow()
  await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
  return {app,w}
}
test('restart after a lost print response blocks a duplicate until an operator resolves it',async()=>{
  const cwd=await workspace()
  const profile=path.join(cwd,'tests/results/profile')
  await fs.mkdir(profile,{recursive:true})
  const interrupted={id:'interrupted-test',printer:'',copies:1,started:Date.now()}
  await fs.writeFile(path.join(profile,'pending-print.json'),JSON.stringify(interrupted))
  const {app,w}=await launch(cwd)
  try{
    const submit=()=>w.evaluate(()=>call('print',{printer:'',copies:1}))
    await assert.rejects(submit,/previous print/i)
    await assert.rejects(fs.stat(path.join(cwd,'tests/results/sheet.pdf')),{code:'ENOENT'})
    await w.evaluate(()=>call('guest',true))
    await assert.rejects(w.evaluate(id=>call('resolvePrint',id),interrupted.id),/guest mode/i)
    await w.evaluate(()=>call('guest',false))
    await w.evaluate(()=>{settings();activateTab('cameraTab')})
    await w.waitForSelector('#resolvePrint',{timeout:5000})
    await w.click('#resolvePrint')
    await w.waitForSelector('#resolvePrint',{state:'hidden'})
    await w.evaluate(()=>$('settings').close())
    assert.equal(await submit(),true)
    assert.ok((await fs.stat(path.join(cwd,'tests/results/sheet.pdf'))).size>0)
    assert.equal(await w.evaluate(()=>call('pendingPrint')),null)
  }finally{await app.close()}
})
test('a slow printer list cannot open the last guest’s preview in a new session',async()=>{
  const {app,w}=await launch(await workspace())
  try{
    const result=await w.evaluate(async()=>{
      config={...copyConfig(defaults),sampleMode:true,delay:1,sounds:false}
      choose('single');start();await $('shutter').onclick()
      const preview=printPreview($('result'))
      goHome()
      start()
      photos=[demoShots[1]]
      review()
      await preview
      return $('printer').open
    })
    assert.equal(result,false)
  }finally{await app.close()}
})
test('ambiguous automatic selection never silently chooses between two SELPHY queues',async()=>{
  const {app,w}=await launch(await workspace())
  try{
    await app.evaluate(({BrowserWindow})=>{
      const wc=BrowserWindow.getAllWindows()[0].webContents
      wc.getPrintersAsync=async()=>[{name:'Canon SELPHY CP1000'},{name:'Canon SELPHY CP1000 (Copy 1)'}]
    })
    assert.equal(await w.evaluate(async()=>{
      guest=true
      config={...copyConfig(defaults),guest:true,pickPrinter:'auto',sampleMode:true}
      start()
      photos=demoShots.slice(0,6)
      review()
      await printPreview($('result'))
      return $('printer').open
    }),false)
  }finally{await app.close()}
})
test('uncertain or late driver callbacks never clear a hold after timeout or crash',async()=>{
  const {PrintGuard}=require('../src/print-guard.cjs')
  const root=await workspace()
  const guard=new PrintGuard(root,60)
  let finish
  await assert.rejects(guard.submit(job,cb=>{finish=cb}),/timed out/i)
  const restarted=new PrintGuard(root)
  const pending=await restarted.pending()
  assert.equal(pending.printer,job.printer)
  finish(true)
  await assert.rejects(restarted.submit(job,cb=>cb(true)),/previous print/i)
  await assert.rejects(restarted.resolve('stale',async()=>0))
  await assert.rejects(restarted.resolve(pending.id,async()=>1),/queue/i)
  assert.equal((await restarted.pending()).id,pending.id)
  await restarted.resolve(pending.id,async()=>0)
  assert.equal(await restarted.pending(),null)
  await assert.rejects(restarted.submit(job,cb=>cb(false,'Print job failed')),/queue/i)
  assert.ok(await restarted.pending())
})
test('only one request can reach the driver and definite cancellation is retryable',async()=>{
  const {PrintGuard}=require('../src/print-guard.cjs')
  const guard=new PrintGuard(await workspace())
  let dispatched
  const started=new Promise(resolve=>{dispatched=resolve})
  const task=guard.submit(job,cb=>dispatched(cb))
  const done=await started
  assert.equal((await guard.pending()).copies,1)
  await assert.rejects(guard.submit(job,cb=>cb(true)),/progress/)
  done(false,'Print job canceled')
  assert.equal(await task,false)
  assert.equal(await guard.pending(),null)
  await assert.rejects(guard.submit(job,cb=>cb(false,'Invalid printer settings')),/settings/)
  assert.equal(await guard.pending(),null)
  assert.equal(await guard.submit(job,cb=>cb(true)),true)
  assert.equal(await guard.pending(),null)
})
test('a stuck guest screen still recovers when a long print crosses the watchdog deadline',async()=>{
  const {app,w}=await launch(await workspace())
  try{
    await app.evaluate(({BrowserWindow})=>{
      const win=BrowserWindow.getAllWindows()[0],wc=win.webContents
      const timeout=global.setTimeout
      // Simulate a frozen window without crashing the app under test. Observe
      // exactly when it requests recovery relative to the print callback.
      global.recoveries=0
      wc.forcefullyCrashRenderer=()=>{global.recoveries++}
      wc.getPrintersAsync=async()=>[{name:'Flashbox Test Queue'}]
      wc.printToPDF=async()=>{
        global.setTimeout=(fn,ms,...args)=>timeout(fn,ms===45000?120:ms,...args)
        try{win.emit('unresponsive')}finally{global.setTimeout=timeout}
        await new Promise(resolve=>timeout(resolve,380))
        return Buffer.from('fake print spool')
      }
    })
    await w.evaluate(()=>call('guest',true))
    assert(await w.evaluate(()=>call('print',{printer:'Flashbox Test Queue',copies:1})))
    assert.equal(await app.evaluate(()=>global.recoveries),0)
    const deadline=Date.now()+4200
    while(Date.now()<deadline&&!await app.evaluate(()=>global.recoveries))await new Promise(r=>setTimeout(r,80))
    assert.equal(await app.evaluate(()=>global.recoveries),1)
  }finally{await app.close()}
})
