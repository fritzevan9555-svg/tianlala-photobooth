'use strict'
const {_electron,chromium}=require('../tools/test-launch.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const crypto=require('node:crypto')
const assert=require('node:assert/strict')
const {emulator}=require('./cloud.cjs')
const {decode}=require('./media.cjs')
async function main(){
  const token=crypto.randomBytes(32).toString('base64url')
  const mf=emulator(token)
  let a,browser
  try{
    const origin=(await mf.ready).origin
    const cwd=path.resolve('tests/results/timing-'+crypto.randomUUID())
    await fs.mkdir(cwd,{recursive:true})
    a=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd})
    const w=await a.firstWindow()
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await a.evaluate(({app},pair)=>{
      const {Downloads}=process.mainModule.require('./sharing.cjs')
      Downloads.prototype.pair=async()=>pair
      const real=global.fetch
      global.posts=[]
      global.fetch=async(url,opts)=>{
        global.posts.push(new URL(url).pathname)
        if(url.endsWith('/upload'))await new Promise(r=>setTimeout(r,2000))
        return real(url,opts)
      }
    },{origin,token})
    const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const phone=await browser.newPage()
    let pending=false
    phone.on('response',r=>{if(r.status()===202)pending=true})
    await w.evaluate(async()=>{
      guest=false;await call('guest',false)
      config={...copyConfig(defaults),sounds:false,sampleMode:true}
      if(config.shareMode!=='online')throw Error('Expected the mobile-only default')
      goHome();$('enter').click();$('chooseDigital').click()
      edit=copyConfig(config);layout='grid';sessionDate=new Date()
      for(let i=0;i<4;i++){
        const c=sample(i)
        photos.push(c)
        liveShots.set(c,Array.from({length:15},(_,j)=>liveFrame(c,false,1+.02*Math.sin(j*Math.PI/15))))
      }
      review()
    })
    await w.waitForTimeout(Number(process.env.REVIEW_MS||0))
    assert.deepEqual(await a.evaluate(()=>global.posts),[])
    const start=Date.now()
    assert.deepEqual(await w.locator('#review .actions button:visible').evaluateAll(nodes=>nodes.map(n=>n.id)),['sharePhoto'])
    assert.equal(await w.textContent('#sharePhoto'),'Save to phone')
    await w.click('#sharePhoto')
    await w.waitForFunction(()=>!$('qrImage').hidden||!$('qrBack').disabled&&$('qrTime').textContent.includes('saved on'))
    const scan=Date.now()-start
    const state=await w.evaluate(()=>({qr:$('qrImage').src,status:$('qrStatus').textContent,waiting:$('qrDone').hidden}))
    assert(state.qr,state.status)
    assert(await w.evaluate(()=>$('save').hidden&&$('qrRestart').hidden&&getComputedStyle($('qrImage')).boxShadow!=='none'))
    const url=await decode(w,state.qr)
    assert.equal(new URL(url).origin,origin)
    await phone.goto(url)
    await w.waitForFunction(()=>!$('qrDone').hidden)
    const done=Date.now()-start
    await phone.waitForSelector('#all',{timeout:20000})
    console.log({scan,done,phone:Date.now()-start,pending,requests:await a.evaluate(()=>global.posts)})
    const [download]=await Promise.all([phone.waitForEvent('download'),phone.click('#all')])
    const name=await w.evaluate(()=>saved)
    const zip=await fs.readFile(path.join(cwd,'tests/results/Flashbox/.albums',name+'.zip'))
    assert(zip.equals(await fs.readFile(await download.path())))
    assert.equal(Object.keys(require('../src/album.cjs').unpack(zip)).length,11)
    if(!process.env.BASELINE){
      assert(state.waiting&&pending)
      assert.deepEqual(await a.evaluate(()=>global.posts),['/reserve','/upload'])
      assert.equal(await w.evaluate(()=>$('qrImage').src),state.qr)
      assert(await w.evaluate(()=>$('qrTime').textContent.includes('h ')))
      let attempts=0
      await phone.route('**/file/*',route=>{
        attempts++
        if(attempts===1)return route.abort('connectionreset')
        if(attempts===2)return route.fulfill({status:503,body:'Busy'})
        return route.continue()
      })
      await phone.reload()
      await phone.waitForSelector('#all',{timeout:15000})
      assert.equal(attempts,3)
      console.log('PASS automatic phone recovery after connection reset and HTTP 503')
      await w.click('#qrBack')
      await w.waitForFunction(()=>!$('qrImage').hasAttribute('src'))
      assert(await w.isHidden('#save'))
      await w.evaluate(()=>offerDownload())
      assert.equal(await w.evaluate(()=>$('qrImage').src),state.qr)
      assert.deepEqual(await a.evaluate(()=>global.posts),['/reserve','/upload'])
      await w.click('#qrDone')
      await w.waitForFunction(()=>page==='home'&&!preparedLive&&!saved&&!activeLink&&!$('qrImage').hasAttribute('src'))
      console.log('PASS QR reuse and post-session cleanup')
    }
    console.log('PASS phone downloaded the entire unchanged album')
  }finally{await browser?.close();await a?.close();await mf.dispose()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
