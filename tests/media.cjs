'use strict'
const {_electron,chromium}=require('playwright-core')
const crypto=require('node:crypto')
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {PNG}=require('pngjs')
const jsQR=require('jsqr')
const {online}=require('../src/sharing.cjs')
const {emulator}=require('./cloud.cjs')
const target=path.resolve('tests/results')
async function decode(p,src){
  const data=await p.evaluate(async src=>{
    const image=new Image()
    image.src=src
    await image.decode()
    const c=document.createElement('canvas')
    c.width=image.width;c.height=image.height
    c.getContext('2d').drawImage(image,0,0)
    return c.toDataURL().split(',')[1]
  },src)
  const img=PNG.sync.read(Buffer.from(data,'base64'))
  const read=jsQR(new Uint8ClampedArray(img.data),img.width,img.height)
  assert(read,'Unreadable QR code')
  return read.data
}
async function verifyPhone(phone,url,bytes,ext){
  await phone.goto(url)
  await phone.waitForSelector('#download',{timeout:9000})
  if(ext==='mp4'||ext==='webm'){
    await phone.waitForFunction(()=>document.querySelector('video').readyState>=1)
    await phone.evaluate(()=>document.querySelector('video').play())
    await phone.waitForFunction(()=>document.querySelector('video').currentTime>.12)
  }else await phone.waitForFunction(()=>document.querySelector('#pic').naturalWidth>0)
  const [download]=await Promise.all([phone.waitForEvent('download'),phone.click('#download')])
  assert(download.suggestedFilename().endsWith('.'+ext))
  assert(bytes.equals(await fs.readFile(await download.path())))
}
async function main(){
  await fs.mkdir(target,{recursive:true})
  const a=await _electron.launch({executablePath:path.resolve('Flashbox/Flashbox.exe'),args:['--self-test'],timeout:20000})
  let browser,mf
  const w=await a.firstWindow()
  const errors=[]
  w.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  w.on('console',m=>{if(m.type()==='error')console.error(m.text())})
  w.setDefaultTimeout(18000)
  const click=selector=>w.locator(selector).click()
  const shot=async file=>{
    await w.waitForTimeout(310)
    await fs.writeFile(path.join(target,file+'.png'),await a.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')),'base64')
  }
  try{
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await w.evaluate(async()=>{
      guest=false;await call('guest',false)
      config={...copyConfig(defaults),sounds:false,delay:1,eventName:'Tianlala Serpong'}
      goHome()
    })
    await a.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setContentSize(1280,800))
    await click('#settingsBtn');await click('[data-tab=sharingTab]')
    await w.waitForFunction(()=>$('pairState').textContent.includes('Unpaired'))
    assert(await w.isHidden('#enableMobile'))
    assert((await w.innerText('#pairState')).includes('.boothlink'))
    await shot('sharing')
    await w.fill('#ssid','Tianlala Guest')
    await click('#saveSettings')
    const token=crypto.randomBytes(32).toString('base64url')
    mf=emulator(token)
    const origin=(await mf.ready).origin
    const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,acceptDownloads:true})
    await click('#settingsBtn');await click('[data-tab=sharingTab]')
    const before=await w.evaluate(async()=>(await call('list',0)).total)
    await w.selectOption('#shareMode','off')
    assert(await w.isDisabled('#testQR'))
    await w.selectOption('#shareMode','online')
    await click('#testQR')
    await w.waitForFunction(()=>$('qrStatus').textContent.includes('not paired'))
    await click('#qrBack')
    await w.selectOption('#shareMode','local')
    await click('#testQR')
    await w.waitForSelector('#qrImage')
    assert(await w.isHidden('#qrDone'))
    assert.match(await w.innerText('#qrStatus'),/Wi-Fi test/)
    const testUrl=await decode(w,await w.evaluate(()=>$('qrImage').src))
    await verifyPhone(phone,testUrl,await fs.readFile(path.resolve('src/assets/qr-check.jpg')),'jpg')
    await click('#qrBack')
    assert(await w.isVisible('#settings'))
    assert.equal(await w.evaluate(async()=>(await call('list',0)).total),before)
    await w.selectOption('#shareMode','auto')
    await click('#saveSettings')
    await w.waitForSelector('#settings',{state:'hidden'})
    console.log('PASS operator QR test, no gallery changes, disabled and unpaired states')
    phone.setDefaultTimeout(9000)
    phone.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
    let previous=''
    for(const kind of ['gif','video','single','audio']){
      console.log('Recording',kind)
      await w.evaluate(async mic=>{config.microphone=mic;guest=true;await call('guest',true);goHome()},kind==='audio')
      await click('#enter')
      await click('[data-layout="'+(kind==='audio'?'video':kind)+'"]')
      await click('#start')
      await w.waitForFunction(()=>!$('shutter').disabled)
      assert.equal(await w.evaluate(()=>liveStream.getAudioTracks().length),kind==='audio'?1:0)
      if(kind==='video'){
        await click('#shutter');await w.waitForTimeout(1650);await click('#cancelRun')
        await w.waitForFunction(()=>!$('shutter').disabled&&!busy)
      }
      await click('#shutter')
      await w.waitForSelector(kind==='single'?'#review':'#motion')
      assert(await w.evaluate(()=>!liveStream&&!busy))
      if(kind==='video')await shot('video-review')
      await click(kind==='single'?'#sharePhoto':'#shareClip')
      await w.waitForSelector('#qrImage')
      if(kind==='gif')await shot('qr')
      const {name,qr}=await w.evaluate(()=>({name:saved,qr:$('qrImage').src}))
      const location=path.join(target,'Flashbox',name)
      const data=await fs.readFile(location)
      const ext=name.split('.').pop()
      assert.equal(ext,kind==='single'?'jpg':kind==='gif'?'gif':'mp4')
      const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,codec_type,width,height,duration,nb_frames','-of','json',location],{windowsHide:true})).streams
      console.log(kind,data.length,probe)
      if(kind==='gif'){assert.equal(probe[0].nb_frames,'30');assert.equal(+probe[0].duration,3)}
      if(ext==='mp4'){
        // MediaRecorder can mux the audio track first. Check both tracks by type.
        const video=probe.filter(t=>t.codec_type==='video'),audio=probe.filter(t=>t.codec_type==='audio')
        assert.equal(video.length,1)
        assert.equal(video[0].codec_name,'h264')
        assert.equal(video[0].width,1280)
        assert.equal(video[0].height,720)
        assert(Math.abs(+video[0].duration-5)<1)
        assert.equal(audio.length,kind==='audio'?1:0)
        if(kind==='audio'){
          assert.equal(audio[0].codec_name,'aac')
          assert(Math.abs(+audio[0].duration-5)<1)
        }
      }
      const url=await decode(w,qr)
      assert(url.startsWith('http://127.0.0.1:'))
      assert.ok(url.endsWith('.zip'))
      const archive=await fs.readFile(path.join(target,'Flashbox','.albums',name+'.zip'))
      const all=require('../src/album.cjs').unpack(archive)
      assert(all['Loop.gif']&&all['Booth.jpg']&&all['Photo-01.jpg']&&all['Video.mp4'])
      assert.equal(Object.keys(all).length,kind==='single'?4:6)
      await verifyPhone(phone,url,data,ext)
      const secure=await online({origin,token},archive,'zip',new AbortController().signal)
      const privateUrl=await decode(w,secure.qr)
      const ciphertext=await fetch(origin+'/file/'+new URL(privateUrl).hash.slice(1,33))
      assert.equal(ciphertext.status,200)
      assert.equal((await ciphertext.arrayBuffer()).byteLength,archive.length+28)
      await verifyPhone(phone,privateUrl,data,ext)
      const [download]=await Promise.all([phone.waitForEvent('download'),phone.click('#all')])
      assert(archive.equals(await fs.readFile(await download.path())))
      assert.equal(await phone.locator('#items button').count(),Object.keys(all).length)
      for(const [i,key] of Object.keys(all).entries()){
        await phone.locator('#items button').nth(i).click()
        const [file]=await Promise.all([phone.waitForEvent('download'),phone.click('#download')])
        assert.equal(file.suggestedFilename(),key)
        assert(all[key].equals(await fs.readFile(await file.path())))
      }
      if(kind==='gif'){
        await phone.locator('button[aria-label="Booth photo"]').click()
        await phone.screenshot({path:path.join(target,'album-phone.png'),fullPage:true})
      }
      if(kind==='single')await phone.screenshot({path:path.join(target,'phone.png')})
      await click('#qrDone')
      await w.waitForSelector('#enter')
      assert(await w.evaluate(()=>!playbackUrl&&!clip&&!saved))
      assert(await w.evaluate(async name=>{try{await call('share',{name,mode:'local'});return false}catch{return true}},name))
      previous=name
      console.log('PASS local and encrypted mobile download',kind)
    }
    await w.evaluate(async()=>{guest=false;await call('guest',false);goHome()})
    await click('#galleryBtn')
    await click('#galleryGrid button:first-child')
    await w.waitForSelector('#savedVideo')
    assert(await w.locator('#reprint').isHidden())
    await click('#shareDetail')
    await w.waitForSelector('#qrImage')
    assert.equal(await w.evaluate(()=>detailName),previous)
    await click('#qrBack');await click('#toGallery');await click('#galleryBack')
    assert.deepEqual(errors,[])
    console.log('PASS guest reset, recording cancellation, gallery playback and sharing')
  }catch(e){
    await shot('media-error')
    console.error(await w.evaluate(()=>({page,toast:$('toast').textContent,text:document.body.innerText.slice(-360)})))
    throw e
  }finally{
    await browser?.close();await mf?.dispose();await a.close()
  }
}
module.exports={decode,verifyPhone}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1})
