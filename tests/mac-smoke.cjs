'use strict'
const {_electron}=require('../tools/test-launch.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {unpack}=require('../src/album.cjs')

async function smoke(){
  const cwd=await fs.mkdtemp(path.resolve('.build/mac-smoke-'))
  const app=await _electron.launch({executablePath:process.env.FLASHBOX_EXE,args:['--self-test'],cwd,timeout:40000})
  try{
    const w=await app.firstWindow(),errors=[]
    w.on('pageerror',e=>errors.push(e.message))
    // Electron may expose about:blank before the deferred renderer scripts
    // have been evaluated, particularly on a mounted universal disk image.
    await w.waitForSelector('body:not(.booting) #app:not([inert])',{state:'attached',timeout:60000})
    assert.equal(await w.evaluate(()=>demoShots.length),6)
    const info=await w.evaluate(()=>call('init'))
    assert.equal(info.mac,process.platform==='darwin')
    assert.equal(await app.evaluate(({app})=>app.getVersion()),require('../src/package.json').version)
    if(info.mac)assert(await w.isHidden('#install'))
    await w.evaluate(async()=>{
      guest=true;await call('guest',true)
      config={...copyConfig(defaults),guest:true,sampleMode:true,sounds:false,delay:0,shareMode:'local'}
      goHome()
    })
    const tap=id=>w.locator('#'+id).click()
    await tap('enter')
    await w.waitForSelector('#choosePrint:enabled')
    await tap('choosePrint')
    // Pull a queue while choosing copies, then check that ordinary recovery
    // requires a positive device check and preserves the delivery screen.
    await app.evaluate(({BrowserWindow})=>{
      const wc=BrowserWindow.getAllWindows()[0].webContents
      globalThis.testPrinterList=wc.getPrintersAsync
      wc.getPrintersAsync=async()=>[]
    })
    await w.waitForFunction(()=>$('choosePrint').disabled&&$('printSoon').textContent==='Printer error'&&!$('copyPicker').open)
    assert(await w.isEnabled('#chooseDigital'))
    await app.evaluate(({BrowserWindow})=>{
      BrowserWindow.getAllWindows()[0].webContents.getPrintersAsync=globalThis.testPrinterList
    })
    await w.waitForSelector('#choosePrint:enabled')
    await tap('changeDelivery')
    for(const [kind,count] of [['vstrip',9],['grid',11],['strip',15]]){
      await tap('enter');await tap('chooseDigital');await w.click('[data-layout='+kind+']')
      await tap('start');await tap('applyArt');await tap('shutter')
      await w.waitForSelector('#themePicker')
      await tap('applyArt')
      await w.waitForSelector('#review')
      assert.deepEqual(await w.locator('#review .actions button:visible').allTextContents(),['Save to phone'])
      await tap('sharePhoto');await w.waitForSelector('#qrDone',{timeout:60000})
      const name=await w.evaluate(()=>saved)
      const items=unpack(await fs.readFile(path.join(cwd,'tests/results/Flashbox/.albums',name+'.zip')))
      assert.equal(Object.keys(items).length,count)
      const loop=items['Loop.gif'],width=loop.readUInt16LE(6)
      assert.equal(loop.readUInt16LE(8),kind==='vstrip'?width*3:width*2/3)
      await tap('qrDone')
    }
    await tap('enter');await tap('choosePrint');await tap('copyConfirm')
    await w.click('[data-layout=single]');await tap('start');await tap('applyArt');await tap('shutter')
    await w.waitForSelector('#themePicker')
    await w.locator('[data-sticker]').first().click()
    const preview=await w.locator('#artPreview').boundingBox()
    const sticker=await w.locator('#artPreview .current').boundingBox()
    await w.mouse.move(sticker.x+sticker.width/2,sticker.y+sticker.height/2)
    await w.mouse.down()
    await w.mouse.move(preview.x+preview.width*.52,preview.y+preview.height*.57,{steps:8})
    assert(await w.evaluate(()=>getSelection().isCollapsed&&getComputedStyle($('artPreview')).userSelect==='none'&&
      Math.abs(selected().x-.52)<.03),'Sticker should move without selecting the photo')
    await w.mouse.up()
    await tap('applyArt')
    await tap('print');await tap('sendPrint')
    await w.waitForSelector('#printer',{state:'hidden',timeout:60000})
    assert((await fs.stat(path.join(cwd,'tests/results/sheet.pdf'))).size>1000)
    assert.deepEqual(errors,[])
    console.log('PASS packaged app launch, offline banner and recovery, sticker drag, animated Strip, 4-Grid, 6-Grid, local QR and simulated PDF print')
  }finally{await app.close()}
}
smoke().catch(e=>{console.error(e);process.exitCode=1})
