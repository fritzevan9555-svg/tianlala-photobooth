'use strict'
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {_electron,chromium}=require('../tools/test-launch.cjs')
const {PNG}=require('pngjs')
const jsQR=require('jsqr')
async function check(){
  const root=path.resolve('tests/results')
  const temp=await fs.mkdtemp(path.join(root,'guest-'))
  const a=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd:temp,timeout:18000})
  let browser
  try{
    const w=await a.firstWindow()
    w.setDefaultTimeout(24000)
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    const qr=await w.evaluate(async()=>{
      guest=true;await call('guest',true)
      config={...copyConfig(defaults),guest:true,sounds:false,sampleMode:true,delay:1,shareMode:'online'}
      draft=copyConfig(config)
      $('previewLayout').value='strip'
      await $('reuseLogo').onclick()
      config.logo=draft.logo
      goHome()
      $('enter').click();$('chooseDigital').click();start()
      await $('shutter').onclick()
      await offerDownload()
      if(!$('qrImage').hidden||!saved||!$('qrStatus').textContent.includes('not paired'))throw Error('Offline recovery failed')
      if($('qrRestart').hidden||!$('qrDone').hidden)throw Error('Missing QR error recovery')
      const original=saved
      $('transfer').close()
      await wait(150)
      config.shareMode='auto'
      await offerDownload()
      if(original!==saved)throw Error('Duplicate save')
      if(!$('qrRestart').hidden||$('qrDone').hidden)throw Error('QR completion not restored')
      await $('qrImage').decode()
      const image=$('qrImage')
      const c=makeCanvas(image.naturalWidth,image.naturalHeight)
      c.getContext('2d').drawImage(image,0,0)
      lastActive=Date.now()-200000
      idleCheck()
      await wait(150)
      if(page!=='home'||image.hasAttribute('src')||activeLink||$('transfer').open||saved||photos.length)throw Error('Incomplete privacy reset')
      return c.toDataURL().split(',')[1]
    })
    const img=PNG.sync.read(Buffer.from(qr,'base64'))
    const url=jsQR(new Uint8ClampedArray(img.data),img.width,img.height).data
    assert(url.startsWith('http://127.0.0.1:'))
    const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    await phone.goto(url)
    await phone.waitForFunction(()=>document.getElementById('pic').naturalWidth===1800)
    await phone.screenshot({path:path.join(root,'phone-strip.png')})
    console.log('PASS unpaired recovery, single saved copy, QR privacy reset, link retrieval after reset')
    const name=await w.evaluate(async()=>{
      config.duration=15;config.sampleMode=false;goHome()
      // Exercise the legacy clip reader with a generated fixture. No picker option exposes it.
      choose('video');start()
      for(let n=0;n<120&&$('shutter').disabled;n++)await wait(100)
      await $('shutter').onclick()
      if(page!=='motion')throw Error('Video capture failed')
      await saveMotion()
      const name=saved
      goHome()
      return name
    })
    const file=path.join(temp,'tests/results/Flashbox',name)
    const duration=Number(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=duration','-of','csv=p=0',file],{windowsHide:true}))
    assert(Math.abs(duration-15)<1)
    assert((await fs.stat(file)).size<16*1024*1024-28)
    console.log('PASS maximum video length',duration)
  }finally{await browser?.close();await a.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1})
