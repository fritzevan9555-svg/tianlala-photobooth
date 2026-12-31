'use strict'
const {_electron}=require('../tools/test-launch.cjs')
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
    assert.deepEqual(await w.evaluate(()=>all('#layouts button').map(b=>b.dataset.layout)),['vstrip','strip','grid','single'])
    assert.deepEqual(await w.evaluate(()=>all('#fixed option').map(o=>o.value)),['','strip','grid','single','vstrip'])
    assert.equal(await w.locator('#microphone,#duration').count(),0)
    await w.evaluate(async()=>{
      guest=true;await call('guest',true)
      config={...copyConfig(defaults),delay:1,sounds:false,shareMode:'local'}
      const old=JSON.parse(designPayload(config))
      for(const key of ['duration','skin','templates','stickers','frameArt'])delete old.design[key]
      await parseDesign(JSON.stringify(old),config)
      for(const fixed of ['video','gif','single']){
        old.design.fixed=fixed
        const imported=await parseDesign(JSON.stringify(old),config)
        if(imported.fixed!==(fixed==='single'?'single':''))throw Error('Invalid imported format')
      }
      goHome()
    })
    await resize(1366,768)
    await screenshot('velvet-welcome')
    await w.evaluate(async()=>{$('enter').click();await checkSalePrinter();$('choosePrint').click();await $('copyConfirm').onclick()})
    for(const [x,y] of [[1366,768],[1280,720],[940,620],[768,1024],[1080,1920],[1920,1080],[1024,768],[680,520]]){
      await resize(x,y)
      const metrics=await w.evaluate(()=>{
        const el=$('start').getBoundingClientRect()
        const boxes=all('#layouts button:not([hidden])').map(b=>b.getBoundingClientRect())
        if(boxes.length!==3||Math.abs(boxes[0].left+boxes[2].right-innerWidth)>2)throw Error('Photo cards are not centered')
        return [innerWidth,innerHeight,Math.ceil(el.bottom),document.documentElement.scrollWidth,document.body.scrollHeight,
          boxes.every(b=>b.height>=44&&b.width>=44&&b.x>=0&&b.right<=innerWidth&&b.bottom<=innerHeight),
          getComputedStyle(document.body).backgroundImage.includes('velvet.png')]
      })
      console.log(metrics)
      assert(metrics[2]<=metrics[1]&&metrics[3]<=metrics[0]&&metrics[5]&&metrics[6])
      if(x===1366||x===768||x===680)await screenshot('formats-'+x)
    }
    await resize(1366,768)
    await w.evaluate(()=>{config.skin='noir';paintHome(config,true);choose('grid')})
    await screenshot('noir')
    await w.evaluate(async()=>{
      config.skin='match';config.sampleMode=true;goHome();$('enter').click();await checkSalePrinter();$('choosePrint').click();await $('copyConfirm').onclick();choose('strip')
      draft=copyConfig(config);$('previewLayout').value='strip'
      await $('reuseLogo').onclick()
      if(draft.logo.width!==968)throw Error('Missing brand logo')
      config.logo=draft.logo
      start()
    })
    await screenshot('velvet-capture')
    await w.evaluate(()=>{photos=demoShots.slice(0,6);stopCamera();review()})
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
    await w.evaluate(()=>{$('endPreview').click();$('settings').close();config.skin='studio';goHome();$('enter').click();$('chooseDigital').click()})
    await screenshot('light')
    assert.deepEqual(errors,[])
    console.log('PASS themes, preview modes, older design import and viewport checks')
  }finally{await a.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
