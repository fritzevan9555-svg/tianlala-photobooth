'use strict'
const {_electron}=require('../tools/test-launch.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')

async function run(){
  const root=path.resolve('tests/results')
  await fs.mkdir(root,{recursive:true})
  const cwd=await fs.mkdtemp(path.join(root,'default-qr-'))
  const app=await _electron.launch({cwd,executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],timeout:20000})
  try{
    const w=await app.firstWindow()
    w.setDefaultTimeout(10000)
    const ready=()=>w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    const settings=async mode=>{
      await ready()
      assert.equal(await w.evaluate(()=>config.shareMode),mode)
      await w.click('#settingsBtn')
      await w.click('[data-tab=sharingTab]')
      assert.equal(await w.inputValue('#shareMode'),mode)
    }
    await settings('online')
    assert.equal(await w.textContent('#shareMode option:checked'),'Mobile data only')
    await w.click('#testQR')
    await w.waitForFunction(()=>$('qrStatus').textContent.includes('not paired'))
    assert(await w.isHidden('#qrImage'),'An unavailable cloud service must not silently issue a local link')
    await w.click('#qrBack')
    console.log('PASS clean profile selects Mobile data only and never falls back to booth Wi-Fi')
    for(const mode of ['local','off','auto','online']){
      await w.selectOption('#shareMode',mode)
      await w.click('#saveSettings')
      await w.waitForSelector('#settings',{state:'hidden'})
      await w.reload()
      await settings(mode)
    }
    assert.equal(await w.evaluate(()=>Object.hasOwn(JSON.parse(designPayload(config)).design,'shareMode')),false)
    console.log('PASS all four saved choices survive reload and stay out of exported designs')
  }finally{await app.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
