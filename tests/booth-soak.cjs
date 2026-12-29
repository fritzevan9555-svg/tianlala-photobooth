'use strict'
// Accelerated integration run. Electron generates video. No camera, microphone
// or physical print dispatch. Every job must produce one new local PDF proof.
const {_electron}=require('playwright-core')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const cycles=Number(process.env.FLASHBOX_SOAK_CYCLES||100)
async function soak(){
  assert(Number.isSafeInteger(cycles)&&cycles>0)
  await fs.mkdir('tests/results',{recursive:true})
  const cwd=await fs.mkdtemp(path.resolve('tests/results/soak-'))
  const output=path.join(cwd,'tests/results')
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd,timeout:20000})
  const errors=[]
  try{
    const w=await app.firstWindow()
    w.setDefaultTimeout(16000)
    w.on('pageerror',e=>errors.push(e.message))
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await app.evaluate(({BrowserWindow,app})=>{
      if(!app.commandLine.hasSwitch('self-test')||!app.commandLine.hasSwitch('use-fake-device-for-media-stream'))throw Error('Simulation required')
      const wc=BrowserWindow.getAllWindows()[0].webContents
      wc.print=()=>{throw Error('Native print dispatch is forbidden in this test')}
      wc.getPrintersAsync=async()=>[{name:'Flashbox Test Queue'}]
    })
    await w.evaluate(async()=>{
      config={...copyConfig(defaults),guest:true,sampleMode:false,shareMode:'off',delay:0,sounds:false,pickPrinter:'Flashbox Test Queue'}
      guest=true;await call('guest',true)
      // Keep the real video pipeline and shutter. Accelerate only the inter-shot pause.
      const timeout=window.setTimeout
      window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===500?5:ms,...args)
      goHome()
    })
    const started=Date.now()
    let shots=0,previous=''
    for(let i=0;i<cycles;i++){
      const kind=['strip','single','grid','strip'][i%4]
      const count=[3,1,4,4][i%4]
      await w.evaluate(({kind,count})=>{
        if(page!=='home'||liveStream||saved||photos.length||$('printer').open)throw Error('Session did not clear')
        config.stripCount=count===4?4:3
        choose(kind);start()
      },{kind,count})
      await w.waitForFunction(()=>!$('shutter').disabled||!$('failure').hidden)
      const result=await w.evaluate(async()=>{
        const tracks=liveStream?.getTracks()
        if(!tracks||!/fake_device/.test(tracks[0].label))throw Error('Synthetic input unavailable')
        await $('shutter').onclick()
        if(page!=='review'||liveStream||$('video').srcObject||tracks.some(t=>t.readyState!=='ended'))throw Error('Camera not released')
        const captured=photos.length
        await printPreview($('result'))
        if(!$('printer').open||$('destination').value!=='Flashbox Test Queue')throw Error('Unexpected print target')
        await Promise.all([$('sendPrint').onclick(),$('sendPrint').onclick()])
        return {captured,done:page==='home'&&!printing&&!$('printer').open,reason:$('printInfo').textContent}
      })
      assert.equal(result.captured,count)
      assert(result.done,result.reason)
      const pdf=path.join(output,'sheet.pdf')
      const data=await fs.readFile(pdf,'latin1')
      assert.equal((data.match(/\/Type\s*\/Page\b/g)||[]).length,1)
      assert.match(data,/\/MediaBox\s*\[\s*0\s+0\s+288\s+432\s*\]/)
      assert.notEqual(data,previous,'new session reused the previous proof')
      previous=data
      await fs.unlink(pdf)
      shots+=count
      if((i+1)%25===0)console.log('Sessions',i+1,'frames',shots,'seconds',Math.round((Date.now()-started)/1000))
    }
    const originals=(await fs.readdir(path.join(output,'Flashbox'))).filter(n=>n.endsWith('.jpg'))
    assert.equal(originals.length,cycles)
    assert.deepEqual(errors,[])
    const log=await fs.readFile(path.join(output,'profile','operations.log'),'utf8')
    assert.doesNotMatch(log,/failed print|renderer-stopped|Camera disconnected/)
    const report={sessions:cycles,shots,onePageProofs:cycles,originals:originals.length,seconds:(Date.now()-started)/1000,errors}
    await fs.writeFile(path.join(cwd,'report.json'),JSON.stringify(report,null,2))
    console.log('PASS',report)
  }finally{await app.close()}
}
soak().catch(err=>{console.error(String(err).slice(0,500),err.stack?.split('\n').filter(l=>l.includes('booth-soak')).join('\n'));process.exitCode=1})
