'use strict'
// node tools/check-mobile.cjs --emulate
// node tools/check-mobile.cjs <workers.dev subdomain label> [--pair]
// Always use a generated, non-personal test card. Never send guest media in a setup test.
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {_electron,chromium}=require('./test-launch.cjs')
const {validatePair,online}=require('../src/sharing.cjs')
const {decode,verifyPhone}=require('../tests/media.cjs')
const {emulator}=require('../tests/cloud.cjs')
const project=path.resolve(__dirname,'..')
const label=process.argv[2],dry=label==='--emulate'
const linkFile=path.join(process.env.LOCALAPPDATA,'.private','TianlalaBooth','Tianlala-'+label+'.boothlink')
const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
async function connect(){
  // Use the actual packaged app's encrypted credential store. The pairing secret stays in this process.
  // Windows encryption keys are profile-specific. Always pair in the real app profile.
  const booth=await _electron.launch({executablePath:path.join(project,'Flashbox','Flashbox.exe'),cwd:project,args:dry?['--self-test']:[]})
  try{
    return await booth.evaluate(async({app,safeStorage,BrowserWindow},file)=>{
      await app.whenReady()
      BrowserWindow.getAllWindows()[0]?.hide()
      const path=process.getBuiltinModule('node:path')
      const fs=process.getBuiltinModule('node:fs/promises')
      const load=process.getBuiltinModule('node:module').createRequire(path.join(app.getAppPath(),'main.cjs'))
      const {Downloads,validatePair}=load('./sharing.cjs')
      if(!safeStorage.isEncryptionAvailable()||app.getName()!=='Flashbox')throw Error('Windows credential storage is unavailable')
      if(!file){
        const test='Flashbox storage check'
        if(safeStorage.decryptString(safeStorage.encryptString(test))!==test)throw Error('Credential storage check failed')
        return 'Verified encrypted storage without writing a connection'
      }
      const root=app.getPath('userData')
      if(root!==path.join(app.getPath('appData'),app.getName()))throw Error('Unexpected Flashbox profile')
      const pair=validatePair(JSON.parse(await fs.readFile(file,'utf8')))
      await fs.mkdir(root,{recursive:true})
      const client=new Downloads({root,safeStorage,testing:false})
      try{
        const existing=await fs.stat(client.connection).catch(e=>{if(e.code!=='ENOENT')throw e})
        if(existing){
          const old=await client.pair()
          if(!old||old.origin!==pair.origin||old.token!==pair.token)throw Error('Existing connection left unchanged. Use Settings > Sharing to replace it.')
        }else await client.configure(file)
        const check=await client.pair()
        if(check?.origin!==pair.origin||check?.token!==pair.token||!(await client.status()).online)throw Error('Failed to read back the connection')
        return 'Verified encrypted Flashbox pairing for this Windows account'
      }finally{client.close()}
    },dry?null:linkFile)
  }finally{await booth.close()}
}
async function main(){
  if(!dry&&!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label||''))throw Error('Specify a workers.dev subdomain label or --emulate')
  const target=path.join(project,'.build',dry?'test-qr':'mobile-'+label)
  await fs.mkdir(target,{recursive:true})
  let mf,browser
  try{
    let pair
    if(dry){
      const token=randomBytes(32).toString('base64url')
      mf=emulator(token)
      pair={origin:(await mf.ready).origin,token}
    }else{
      pair=validatePair(JSON.parse(await fs.readFile(linkFile,'utf8')))
      if(pair.origin!=='https://tianlala-serpong-booth.'+label+'.workers.dev')throw Error('Unexpected origin')
    }
    const req=(route,auth)=>fetch(pair.origin+route,{method:'POST',redirect:'error',signal:AbortSignal.timeout(16000),headers:auth?{authorization:'Bearer '+pair.token}:{}})
    assert.equal((await req('/upload',false)).status,401)
    const r=await req('/ready',true)
    assert.equal(r.status,200)
    if(await r.text()!=='Flashbox v1')throw Error('Unexpected server version')
    console.log('Verified server, authorized booth and blocked anonymous upload')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const phone=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,acceptDownloads:true})
    const sample=await phone.evaluate(()=>{
      const c=document.createElement('canvas')
      c.width=960;c.height=1120
      const g=c.getContext('2d')
      g.fillStyle='#570a10';g.fillRect(0,0,c.width,c.height)
      g.lineWidth=3;g.strokeStyle='#f6c76a';g.strokeRect(35,35,890,1050)
      g.textAlign='center'
      g.fillStyle='#fff9ef';g.font='bold 62px Arial';g.fillText('TIANLALA',480,160)
      g.fillStyle='#ffce7c';g.font='bold 25px Arial';g.fillText('P H O T O B O O T H',480,215)
      g.beginPath();g.arc(480,468,120,0,Math.PI*2);g.fill()
      g.strokeStyle='#570a10';g.lineCap='round';g.lineJoin='round';g.lineWidth=23
      g.beginPath();g.moveTo(424,465);g.lineTo(468,508);g.lineTo(540,427);g.stroke()
      g.fillStyle='#fff9ef';g.font='bold 75px Arial';g.fillText('Your QR works!',480,757)
      g.font='38px Arial';g.fillText('Save this image to test the download.',480,846)
      g.fillStyle='#ffce7c';g.font='bold 26px Arial';g.fillText('SERPONG    /    TEST PHOTO',480,1010)
      return c.toDataURL('image/jpeg',.94).split(',')[1]
    })
    const bytes=Buffer.from(sample,'base64')
    if(dry)await fs.writeFile(path.join(target,'qr-check.jpg'),bytes)
    const info=await online(pair,bytes,'jpg',new AbortController().signal)
    const url=await decode(phone,info.qr)
    if(new URL(url).origin!==pair.origin||info.local||info.expiry<Date.now())throw Error('Unexpected QR service or expiry')
    const encrypted=await fetch(pair.origin+'/file/'+new URL(url).hash.slice(1,33),{redirect:'error',signal:AbortSignal.timeout(20000)})
    assert.equal(encrypted.status,200)
    const payload=Buffer.from(await encrypted.arrayBuffer())
    assert.equal(payload.length,bytes.length+28)
    assert(!payload.includes(bytes))
    await verifyPhone(phone,url,bytes,'jpg')
    await phone.screenshot({path:path.join(target,'Phone.png'),fullPage:true})
    await fs.writeFile(path.join(target,'Scan-test.gif'),Buffer.from(info.qr.split(',')[1],'base64'))
    console.log('Verified QR decoding, repeat retrieval, phone preview and exact JPEG download. Expires',new Date(info.expiry).toISOString())
    if(process.argv.includes('--clips')){
      const {execFileSync}=require('node:child_process')
      const scanner=await browser.newPage()
      for(const ext of ['gif','mp4']){
        const video=ext==='mp4'
        const clip=execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-f','lavfi','-i',
          video?'testsrc2=size=1280x720:rate=30:duration=5':'testsrc2=size=480x270:rate=10:duration=3',
          ...(video?['-c:v','libx264','-preset','veryfast','-b:v','3200k','-movflags','frag_keyframe+empty_moov']:[]),
          '-f',ext,'pipe:1'],{windowsHide:true,timeout:30000,maxBuffer:15*1024*1024})
        const result=await online(pair,clip,ext,new AbortController().signal)
        const dest=await decode(scanner,result.qr)
        if(new URL(dest).origin!==pair.origin||result.local)throw Error('Unexpected clip URL')
        await verifyPhone(phone,dest,clip,ext)
        console.log('Verified synthetic',ext,clip.length,'bytes via QR and phone download')
      }
    }
    if(dry||process.argv.includes('--pair'))console.log(await connect())
  }finally{await browser?.close();await mf?.dispose()}
}
main().catch(e=>{console.error(String(e.message).replace(/#[\w.-]+/g,'#…').replace(/[\w-]{43,}/g,'…').slice(0,420));process.exitCode=1})
