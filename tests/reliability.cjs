'use strict'
const { _electron }=require('../tools/test-launch.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const {inspectPrinter}=require('../src/health.cjs')
const catalog=require('../src/catalog.cjs')
const fs=require('node:fs/promises')
const report={started:new Date().toISOString(),catalog:new Set(catalog.map(c=>c.model)).size}
const target=path.resolve('tests/results')
async function test() {
  assert.ok(report.catalog>=100)
  const name='Canon SELPHY CP1000'
  const queue=(Status,JobCount=0)=>({queues:[{Name:name,Status,JobCount,PortName:'USB001'}],cp1000:true})
  assert.equal(inspectPrinter(queue(0),name).jobs,0)
  for(const q of [null,queue(1),queue(2),queue(8),queue(16),queue(128),queue(4194304),queue(0,5),{...queue(0),cp1000:false},{queues:[]}]){
    assert.ok(inspectPrinter(q,name).error)
  }
  report.printerFaults=10
  const a=await _electron.launch({executablePath:path.resolve('Flashbox/Flashbox.exe'),args:['--self-test'],timeout:20000})
  try {
    const w=await a.firstWindow()
    const errors=[]
    w.on('pageerror',e=>errors.push(e.message))
    w.setDefaultTimeout(15000)
    const ready=()=>w.waitForFunction(()=>typeof config!=='undefined'&&!$('app').inert&&demoShots.length===6)
    await ready()
    const initial=await w.evaluate(async()=>{
      config={...copyConfig(defaults),delay:1,sounds:false,guest:true}
      await storeConfig(config)
      guest=true
      await call('guest',true)
      goHome()
      return await call('list',0).then(()=>false,()=>true)
    })
    assert(initial)
    await w.evaluate(()=>{start()})
    await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
    const dropped=await w.evaluate(()=>{
      const track=liveStream.getVideoTracks()[0]
      track.dispatchEvent(new Event('ended'))
      return !liveStream&&track.readyState==='ended'&&!$('failure').hidden&&$('shutter').disabled
    })
    assert.ok(dropped)
    await w.evaluate(()=>navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
    await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
    report.disconnectAndReconnect=true
    await w.evaluate(()=>{lastActive=Date.now()-999000;idleCheck()})
    assert(await w.evaluate(()=>page==='home'&&!liveStream&&!$('velvet').hidden))
    await w.reload()
    await ready()
    assert(await w.evaluate(()=>guest&&$('homeTools').hidden))
    await w.keyboard.press('Control+Shift+G')
    await w.waitForFunction(()=>!guest)
    report.guestPrivacy=true
    const checks=await w.evaluate(async()=>{
      let rejected=0
      for(const [cmd,value] of [['save','bad'],['open','../data'],['print',{printer:'no such printer',copies:1}],['print',{printer:'',copies:999}]]){
        try{await call(cmd,value)}catch{rejected++}
      }
      return rejected
    })
    assert.equal(checks,4)
    report.invalidRequests=checks
    const before=await w.evaluate(async fast=>{
      config={...copyConfig(defaults),sounds:false,delay:1,sampleMode:true,shareMode:fast?'off':'auto'}
      goHome()
      // The optional fast run skips only the 1 s countdown and 500 ms gap for sample stills.
      if(fast){
        const timeout=window.setTimeout
        window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===500||ms===1000?0:ms,...args)
      }
      return (await call('list',0)).total
    },process.argv.includes('--fast'))
    const n=Number(process.env.FLASHBOX_CYCLES||100)
    const sizes=[]
    for(let i=0;i<n;i++) {
      const result=await w.evaluate(async i=>{
        const kind=['strip','single','grid','strip'][i%4]
        config.eventName='Test '+i
        applyTheme(config,i%themes.length)
        config.decoration=decorations[i%decorations.length]
        choose(kind)
        start()
        await $('shutter').onclick()
        if(page!=='review'||busy||liveStream)throw Error('Invalid post-shutter state at '+i)
        const expected=geometry(config,kind)
        if(photos.length!==expected.count)throw Error('Frame count changed')
        filter=Object.keys(looks)[i%5]
        modified()
        makeSheet($('result'))
        if(i===0) {
          const c=$('sheet').getContext('2d')
          const src=$('result').getContext('2d').getImageData(0,0,1800,1200).data
          const dst=c.getImageData(0,0,1200,1800).data
          for(const [x,y] of [[10,10],[900,600],[1790,1190]]){
            const s=(y*1800+x)*4,d=(x*1200+(1199-y))*4
            if(src[s]!==dst[d]||src[s+1]!==dst[d+1]||src[s+2]!==dst[d+2])throw Error('Grid print mismatch')
          }
        }
        if(i%9===0) {
          await capture(0);await $('shutter').onclick()
          if(photos.length!==expected.count)throw Error('Retake changed layout')
        }
        await saveCopy()
        const original=saved
        await saveCopy()
        if(original!==saved)throw Error('Duplicate save')
        if(i%10===0) {
          const im=await decodeImage(await call('open',saved))
          if(im.width!==expected.w||im.height!==expected.h)throw Error('Output dimensions changed')
          await decodeImage(await call('thumb',saved))
        }
        goHome()
        return {reset:page==='home'&&photos.length===0&&!liveStream&&!$('velvet').hidden,heap:performance.memory?.usedJSHeapSize}
      },i)
      assert(result.reset)
      if(i%10===9){sizes.push(result.heap);console.log('Cycles',i+1)}
    }
    const after=await w.evaluate(async()=>(await call('list',0)).total)
    assert.equal(after-before,n)
    report.sessions=n;report.galleryGrowth=after-before;report.heapSamples=sizes
    const results=await w.evaluate(()=>[themes.length,decorations.length-1])
    assert.deepEqual(results,[120,43])
    report.presets=results
    report.errors=errors
    assert.deepEqual(errors,[])
    await w.evaluate(async()=>{await storeConfig(copyConfig(defaults))})
    report.finished=new Date().toISOString()
    await fs.writeFile(path.join(target,'reliability.json'),JSON.stringify(report,null,2))
    console.log('PASS',report)
  } finally {await a.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
