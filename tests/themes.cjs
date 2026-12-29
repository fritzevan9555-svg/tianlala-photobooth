'use strict'
const {_electron}=require('playwright-core')
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
async function check(){
  const a=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],timeout:18000})
  const w=await a.firstWindow()
  const errors=[]
  w.on('pageerror',e=>errors.push(e.message))
  const screenshot=async name=>{
    await w.waitForTimeout(330)
    const data=await a.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
    await fs.writeFile(path.resolve('tests/results',name+'.png'),data,'base64')
  }
  const resize=async(width,height)=>{
    await a.evaluate(({BrowserWindow},size)=>BrowserWindow.getAllWindows()[0].setContentSize(...size),[width,height])
    await w.waitForTimeout(120)
  }
  try{
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await w.evaluate(async()=>{
      guest=true;await call('guest',true)
      config={...copyConfig(defaults),delay:1,sounds:false}
      const old=JSON.parse(designPayload(config))
      for(const key of ['duration','skin','templates','stickers','frameArt'])delete old.design[key]
      await parseDesign(JSON.stringify(old),config)
      goHome()
    })
    await resize(1366,768)
    await screenshot('velvet-welcome')
    await w.evaluate(()=>$('enter').click())
    for(const [x,y] of [[1366,768],[1280,720],[940,620],[768,1024],[1080,1920],[1920,1080],[1024,768],[680,520]]){
      await resize(x,y)
      const metrics=await w.evaluate(()=>{
        const el=$('start').getBoundingClientRect()
        const boxes=all('[data-layout]').map(b=>b.getBoundingClientRect())
        return [innerWidth,innerHeight,Math.ceil(el.bottom),document.documentElement.scrollWidth,document.body.scrollHeight,
          boxes.every(b=>b.height>=44&&b.width>=44&&b.x>=0&&b.right<=innerWidth&&b.bottom<=innerHeight),
          getComputedStyle(document.body).backgroundImage.includes('velvet.png')]
      })
      console.log(metrics)
      assert(metrics[2]<=metrics[1]&&metrics[3]<=metrics[0]&&metrics[5]&&metrics[6])
      if(x===1366||x===768||x===680)await screenshot('formats-'+x)
    }
    await resize(1366,768)
    await w.evaluate(()=>{config.skin='noir';paintHome(config,true);choose('video')})
    await screenshot('noir')
    await w.evaluate(async()=>{
      config.skin='match';config.sampleMode=true;goHome();$('enter').click()
      draft=copyConfig(config);$('previewLayout').value='strip'
      await $('reuseLogo').onclick()
      if(draft.logo.width!==968)throw Error('Missing brand logo')
      config.logo=draft.logo
      start()
    })
    await screenshot('velvet-capture')
    await w.evaluate(()=>{photos=demoShots.slice(0,3);stopCamera();review()})
    await screenshot('velvet-review')
    console.log('Save / print bottom',await w.evaluate(()=>[$('save').getBoundingClientRect().bottom,$('print').getBoundingClientRect().bottom,innerHeight]))
    await w.evaluate(()=>offerDownload())
    await screenshot('velvet-qr')
    await w.evaluate(()=>{$('qrDone').click()})
    await w.waitForFunction(()=>page==='home')
    await w.evaluate(async()=>{
      config=copyConfig(defaults);guest=false;await call('guest',false);goHome();settings()
    })
    await screenshot('velvet-settings')
    await w.evaluate(()=>{activateTab('startTab');$('previewFormats').click()})
    await w.waitForFunction(()=>previewing&&!document.querySelector('.welcome').hidden)
    await w.evaluate(()=>{$('endPreview').click();$('settings').close();config.skin='studio';goHome();$('enter').click()})
    await screenshot('light')
    assert.deepEqual(errors,[])
    console.log('PASS themes, preview modes, older design import and viewport checks')
  }finally{await a.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
