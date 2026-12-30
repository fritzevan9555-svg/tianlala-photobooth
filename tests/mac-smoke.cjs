'use strict'
const {_electron}=require('playwright-core')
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
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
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
    await w.waitForSelector('#themePicker');await tap('applyArt')
    await tap('print');await tap('sendPrint')
    await w.waitForSelector('#printer',{state:'hidden',timeout:60000})
    assert((await fs.stat(path.join(cwd,'tests/results/sheet.pdf'))).size>1000)
    assert.deepEqual(errors,[])
    console.log('PASS packaged app launch, animated Strip, 4-Grid, 6-Grid, local QR and simulated PDF print')
  }finally{await app.close()}
}
smoke().catch(e=>{console.error(e);process.exitCode=1})
