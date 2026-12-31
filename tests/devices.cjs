'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {_electron}=require('../tools/test-launch.cjs')
const path=require('node:path')
const {summarize,postcard}=require('../src/preflight.cjs')
const catalog=require('../src/catalog.cjs')
const target=path.resolve('tests/results')
const report={models:catalog.length,cameras:catalog.filter(x=>x.type==='Camera').length,printers:catalog.filter(x=>x.type==='Printer').length}
function offline(){
  assert.ok(catalog.length>=3121)
  assert.equal(new Set(catalog.map(d=>d.model.toLowerCase().replace(/[^a-z0-9]/g,''))).size,catalog.length)
  for(const entry of catalog){
    assert.ok(entry.route&&entry.brand&&entry.source&&entry.help)
    assert.equal(new URL(entry.url).protocol,'https:')
  }
  assert.ok(postcard(394,583)&&postcard(600,400)&&!postcard(827,1169))
  const p='Example',q={queues:[{Name:p,PortName:'USB001',Status:0,JobCount:0}]}
  const page={width:400,height:600,landscape:false,color:true,supportsColor:true}
  const check=(patch,extra={})=>summarize({page:{...page,...patch},...extra},p,q).warnings.join(' ')
  assert.equal(check({}),'')
  assert.match(check({landscape:true}),/portrait/)
  assert.match(check({width:827,height:1169},{forms:[{Width:394,Height:583,PaperName:'P borderless'}]}),/P borderless/)
  assert.match(check({width:827,height:1169}),/4 × 6 or 100 × 148/)
  assert.match(check({color:false}),/Choose color/)
  assert.match(check({supportsColor:false}),/no color/)
  assert.match(summarize({page},p,{queues:[{...q.queues[0],Status:128}]}).warnings.join(' '),/offline/)
  assert.match(summarize({page},p,{queues:[{...q.queues[0],DriverName:'Canon SELPHY CP1000'}],cp1000:false}).warnings.join(' '),/USB connection/)
  assert.match(summarize(null,p,null).warnings.join(' '),/could not verify/)
  assert.match(summarize({cameras:[{ConfigManagerErrorCode:28}]},'',null).cameras[0].status,/28/)
  console.log('Model and print checks passed',report)
}
async function run(){
  offline()
  await fs.mkdir(target,{recursive:true})
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],timeout:25000})
  try{
    const p=await app.firstWindow()
    const errors=[]
    p.on('pageerror',err=>errors.push(err.message))
    const shot=async name=>{
      await p.waitForTimeout(350)
      const data=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
      await fs.writeFile(path.join(target,name+'.png'),data,'base64')
    }
    p.setDefaultTimeout(18000)
    await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await p.evaluate(()=>{config=copyConfig(defaults);goHome()})
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,800))
    await p.click('#settingsBtn')
    await p.click('[data-tab="cameraTab"]')
    await p.waitForFunction(()=>!scanning&&$('printerHealth').textContent&&!$('printerHealth').textContent.includes('Checking'))
    const detected=await p.evaluate(()=>[$('cameraHardware').textContent,$('paperSize').textContent,$('printerHealth').textContent])
    console.log('Driver check',detected)
    await shot('preflight')
    await p.selectOption('#cameraHeight','720')
    assert.ok(await p.evaluate(()=>draft.cameraHeight===720&&!('cameraHeight' in JSON.parse(designPayload(draft)).design)))
    await p.click('#testCamera')
    await p.waitForFunction(()=>/ \d+ fps/.test($('deviceMsg').textContent))
    report.syntheticFeed=await p.innerText('#deviceMsg')
    assert.match(report.syntheticFeed,/[1-9]\d* fps/)
    const requested=await p.evaluate(()=>setupStream.getVideoTracks()[0].getConstraints().height)
    console.log('Camera height constraint',requested)
    assert.equal(requested.ideal??requested,720)
    console.log('Synthetic feed',report.syntheticFeed)
    await p.evaluate(()=>setupStream.getVideoTracks()[0].stop())
    await p.waitForFunction(()=>!setupStream&&$('deviceMsg').textContent.includes('disconnected'))
    await p.selectOption('#cameraHeight','1080')
    await p.click('#testCamera')
    await p.waitForFunction(()=>setupStream&&$('testFeed').videoWidth>0)
    await p.evaluate(()=>{$('testFeed').getVideoPlaybackQuality=()=>({totalVideoFrames:0})})
    await p.waitForFunction(()=>!setupStream&&$('deviceMsg').textContent.includes('stopped arriving'))
    await p.evaluate(()=>{delete $('testFeed').getVideoPlaybackQuality})
    await p.click('#testCamera')
    await p.waitForFunction(()=>setupStream&&$('testFeed').videoWidth>0)
    await p.click('[data-tab="boothTab"]')
    assert.ok(await p.evaluate(()=>!setupStream&&!$('testFeed').srcObject))
    report.disconnected=report.stalled=report.recovered=report.released=true
    console.log('Disconnect, stalled feed and release passed')
    await p.click('[data-tab="cameraTab"]')
    await p.click('#driverGuide summary')
    await p.waitForFunction(()=>$('foundModels').options.length>100)
    const count=await p.evaluate(()=>{
      const ids=[]
      for(;;) {
        ids.push(...[...$('foundModels').options].map(o=>Number(o.value)))
        if($('modelNext').disabled)break
        if(ids.length>directory.length)throw Error('Pagination failed')
        $('modelNext').click()
      }
      return new Set(ids).size
    })
    assert.equal(count,catalog.length)
    await p.click('#modelPrev')
    for(const [q,model] of [['DNP DS620A','DNP DS620A'],['CP1000','Canon SELPHY CP1000'],['S600L','EMEET SmartCam S600L'],['Epson EcoTank L8050','Epson L8050'],['Canon Pixma G3770','Canon G3770'],['Logitech C920','Logitech HD Pro Webcam C920'],['HiTi P525L','HiTi P525L']]){
      await p.fill('#modelSearch',q)
      assert.ok((await p.locator('#foundModels option').allTextContents()).some(s=>s.endsWith(' · '+model)),q)
      if(q==='DNP DS620A')assert.equal(await p.locator('#foundModels option').count(),1)
    }
    await p.fill('#modelSearch','unknown-device-9999')
    assert.ok(await p.isDisabled('#modelSite'))
    await p.fill('#modelSearch','')
    await p.selectOption('#modelRoute','Photo printer')
    await p.selectOption('#modelBrand','HiTi')
    assert.ok((await p.locator('#foundModels option').allTextContents()).every(s=>s.startsWith('Printer · HiTi ')))
    await p.selectOption('#foundModels',{label:'Printer · HiTi P525L'})
    await p.evaluate(()=>$('driverGuide').scrollIntoView({block:'start'}))
    await shot('device-guide')
    await p.selectOption('#modelRoute','HDMI capture')
    assert.equal(await p.inputValue('#modelBrand'),'')
    assert.match(await p.innerText('#setupGuide'),/capture card/)
    assert.deepEqual(errors,[])
    report.reachable=count
    report.errors=errors
    await fs.writeFile(path.join(target,'devices.json'),JSON.stringify(report,null,2))
    console.log('PASS',report)
  }finally{await app.close()}
}
run().catch(err=>{console.error(err);process.exitCode=1})
