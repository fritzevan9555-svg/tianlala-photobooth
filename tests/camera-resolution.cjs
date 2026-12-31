'use strict'
// No hardware access. Exercise the normal resolution selector and album writer.
const {_electron}=require('../tools/test-launch.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const assert=require('node:assert/strict')
const {unpack}=require('../src/album.cjs')

async function run(){
  await fs.mkdir('tests/results',{recursive:true})
  const cwd=await fs.mkdtemp(path.resolve('tests/results/resolution-'))
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd,timeout:25000})
  try{
    const p=await app.firstWindow()
    await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    const requests=await p.evaluate(async()=>{
      const calls=[],media=navigator.mediaDevices
      let fail=''
      media.getUserMedia=async opts=>{
        calls.push(opts)
        if(fail){const name=fail;fail='';throw new DOMException('simulated',name)}
        return {}
      }
      try{
        await openCamera('chosen')
        await openCamera('chosen',false,2160)
        fail='OverconstrainedError'
        await openCamera('chosen')
        fail='NotReadableError'
        await openCamera('chosen')
        fail='NotAllowedError'
        try{await openCamera('chosen');throw Error('Permission denial was retried')}
        catch(e){if(e.name!=='NotAllowedError')throw e}
        return calls
      }finally{delete media.getUserMedia}
    })
    assert.equal(requests.length,7)
    for(const r of requests){
      assert.deepEqual(r.video.deviceId,{exact:'chosen'})
      assert.equal(r.audio,false)
    }
    assert.equal(requests[0].video.resizeMode.exact,'none')
    assert(requests[0].video.width.ideal>=7680&&requests[0].video.height.ideal>=4320)
    assert.deepEqual([1,3,5].map(i=>requests[i].video.width.ideal),[3840,3840,1920])
    // Simulate a previous installation, then a deliberate manual override.
    await p.evaluate(async()=>{
      const old={...serialized(defaults),cameraHeight:1080}
      await new Promise((ok,no)=>{
        const tx=db.transaction('preferences','readwrite')
        tx.oncomplete=ok;tx.onabort=no
        tx.objectStore('preferences').put(old,'settings')
      })
    })
    async function reload(height){
      await p.reload()
      await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
      assert.equal(await p.evaluate(()=>config.cameraHeight),height)
    }
    await reload(0)
    await p.evaluate(()=>storeConfig({...config,cameraHeight:1080}))
    await reload(1080)
    await p.evaluate(()=>storeConfig({...config,cameraHeight:0}))
    await reload(0)
    const report=await p.evaluate(async()=>{
      config={...copyConfig(defaults),shareMode:'local',sounds:false}
      goHome()
      edit=copyConfig(config);layout='grid';sessionDate=new Date()
      // Synthetic 4K stills with independently moving subjects for each loop.
      for(let n=0;n<4;n++){
        const c=makeCanvas(3840,2160),g=c.getContext('2d'),burst=[]
        g.drawImage(demoShots[n],0,0,c.width,c.height)
        for(let i=0;i<liveCount;i++){
          g.fillStyle='#0e0e0e';g.fillRect(0,0,3840,88)
          g.fillStyle='#ffc640';g.fillRect(50+i*180,10,120,60)
          burst.push(liveFrame(c))
        }
        photos.push(c);liveShots.set(c,burst)
      }
      review()
      const small={stills:photos.map(s=>shotJPEG(s))}
      const original=small.stills.reduce((sum,s)=>sum+s.length,0)
      fitAlbumPhotos(small,photos,Math.floor(original*.70))
      const fitted=await Promise.all(small.stills.map(async data=>{
        const im=await decodeImage(data)
        return [im.width,im.height]
      }))
      await saveCopy()
      return {saved,fitted,original,compact:small.stills.reduce((sum,s)=>sum+s.length,0)}
    })
    assert(report.compact<report.original)
    assert.deepEqual(report.fitted,Array(4).fill([3840,2160]))
    const zip=await fs.readFile(path.join(cwd,'tests/results/Flashbox/.albums',report.saved+'.zip'))
    assert(zip.length+28<=16*1024*1024)
    const items=unpack(zip)
    assert.equal(Object.keys(items).length,11)
    const sizes=await app.evaluate(({nativeImage},data)=>data.map(b=>nativeImage.createFromBuffer(Buffer.from(b,'base64')).getSize()),
      Object.entries(items).filter(([k])=>k.startsWith('Photo-')).map(([,b])=>b.toString('base64')))
    assert.deepEqual(sizes,Array(4).fill({width:3840,height:2160}))
    console.log('PASS native preference, driver fallback, saved override and four 4K JPEGs in an eleven-file album',zip.length,'bytes')
  }finally{await app.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})
