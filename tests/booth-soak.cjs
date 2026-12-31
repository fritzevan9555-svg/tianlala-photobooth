'use strict'
// Accelerated integration run. Electron generates video. No camera, microphone
// or physical print dispatch. Every job must produce one new local PDF proof.
const {_electron}=require('../tools/test-launch.cjs')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const {unpack}=require('../src/album.cjs')
const cycles=Number(process.env.FLASHBOX_SOAK_CYCLES||100)
const qrEvery=Number(process.env.FLASHBOX_SOAK_QR_EVERY||0)
const hours=Number(process.env.FLASHBOX_SOAK_HOURS||0)
async function soak(){
  assert(Number.isSafeInteger(cycles)&&cycles>0)
  assert(Number.isSafeInteger(qrEvery)&&qrEvery>=0)
  assert(Number.isFinite(hours)&&hours>=0&&hours<=168&&(!hours||cycles>=2))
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
    let shots=0,previous='',albums=0,livePhotos=0
    const timeline=[]
    const interval=hours*3600000/Math.max(1,cycles-1)
    console.log('Proof directory',cwd)
    const checkpoint=async sessions=>{
      const metrics=await app.evaluate(({app})=>app.getAppMetrics().map(p=>p.memory.workingSetSize))
      timeline.push({sessions,seconds:(Date.now()-started)/1000,processes:metrics.length,
        workingSetMiB:Math.round(metrics.reduce((a,b)=>a+b,0)/1024)})
      await fs.writeFile(path.join(cwd,'progress.json'),JSON.stringify({cycles,hours,qrEvery,sessions,shots,albums,livePhotos,timeline,errors},null,2))
    }
    await checkpoint(0)
    for(let i=0;i<cycles;i++){
      const pause=started+i*interval-Date.now()
      if(pause>0)await new Promise(resolve=>setTimeout(resolve,pause))
      const kind=['strip','single','grid','strip'][i%4]
      const count=[6,1,4,6][i%4]
      const qr=qrEvery>0&&i%qrEvery===0
      await w.evaluate(({kind,session,qr})=>{
        if(page!=='home'||liveStream||saved||photos.length||$('printer').open)throw Error('Session did not clear')
        // The synthetic camera restarts at frame zero. Two consecutive 6-grids
        // can have identical pixels, so give every proof a distinct caption.
        config.eventName='Proof '+session
        config.shareMode=qr?'local':'off'
        config.delay=qr?1:0
        choose(kind);start()
      },{kind,session:i+1,qr})
      await w.waitForFunction(()=>!$('shutter').disabled||!$('failure').hidden)
      const result=await w.evaluate(async qr=>{
        const tracks=liveStream?.getTracks()
        if(!tracks||!/fake_device/.test(tracks[0].label))throw Error('Synthetic input unavailable')
        await $('shutter').onclick()
        if(page!=='review'||liveStream||$('video').srcObject||tracks.some(t=>t.readyState!=='ended'))throw Error('Camera not released')
        const captured=photos.length
        await printPreview($('result'))
        if(!$('printer').open||$('destination').value!=='Flashbox Test Queue')throw Error('Unexpected print target')
        await Promise.all([$('sendPrint').onclick(),$('sendPrint').onclick()])
        const name=saved
        if(qr&&page==='review'&&submitted&&saved&&!$('printer').open){
          if(!$('print').hidden)throw Error('Print remained enabled after submission')
          await $('save').onclick()
        }
        return {captured,name,done:page==='home'&&!printing&&!$('printer').open,reason:$('printInfo').textContent}
      },qr)
      assert.equal(result.captured,count)
      assert(result.done,result.reason)
      if(qr){
        const base=path.join(output,'Flashbox')
        const files=unpack(await fs.readFile(path.join(base,'.albums',result.name+'.zip')))
        assert(files['Booth.jpg'].equals(await fs.readFile(path.join(base,result.name))))
        assert.equal(Object.keys(files).length,count===1?4:3+2*count)
        if(count>1)assert(files['Loop.gif']?.length>1000)
        assert((files['Video.mp4']||files['Video.webm'])?.length>1000)
        for(let j=1;j<=count;j++){
          assert(files['Photo-0'+j+'.jpg']?.length>1000)
          assert.equal(files['Live-0'+j+'.gif']?.subarray(0,3).toString(),'GIF')
        }
        albums++
        livePhotos+=count
      }
      const pdf=path.join(output,'sheet.pdf')
      const data=await fs.readFile(pdf,'latin1')
      assert.equal((data.match(/\/Type\s*\/Page\b/g)||[]).length,1)
      assert.match(data,/\/MediaBox\s*\[\s*0\s+0\s+288\s+432\s*\]/)
      const proof=data.replace(/\/(?:CreationDate|ModDate)\s*\(D:[^)]*\)/g,'')
      assert.notEqual(proof,previous,'new session reused the previous proof')
      previous=proof
      await fs.unlink(pdf)
      shots+=count
      assert.deepEqual(errors,[])
      if((i+1)%25===0||i+1===cycles||interval>=10000)await checkpoint(i+1)
      if((i+1)%25===0)console.log('Sessions',i+1,'frames',shots,'seconds',Math.round((Date.now()-started)/1000))
    }
    const originals=(await fs.readdir(path.join(output,'Flashbox'))).filter(n=>n.endsWith('.jpg'))
    assert.equal(originals.length,cycles)
    assert.deepEqual(errors,[])
    const log=await fs.readFile(path.join(output,'profile','operations.log'),'utf8')
    assert.doesNotMatch(log,/failed print|renderer-stopped|Camera disconnected|album-unavailable/)
    const report={sessions:cycles,shots,onePageProofs:cycles,originals:originals.length,albums,livePhotos,seconds:(Date.now()-started)/1000,errors}
    assert(report.seconds>=hours*3600)
    await fs.writeFile(path.join(cwd,'report.json'),JSON.stringify(report,null,2))
    console.log('PASS',report)
  }finally{await app.close()}
}
soak().catch(err=>{console.error(String(err).slice(0,500),err.stack?.split('\n').filter(l=>l.includes('booth-soak')).join('\n'));process.exitCode=1})
