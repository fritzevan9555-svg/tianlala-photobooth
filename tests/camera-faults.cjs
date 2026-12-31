'use strict'
const {_electron}=require('../tools/test-launch.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const assert=require('node:assert/strict')
const {test,before,after,beforeEach,afterEach}=require('node:test')

let app,w
const errors=[]
before(async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const cwd=await fs.mkdtemp(path.resolve('tests/results/camera-'))
  app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd,timeout:20000})
  await app.evaluate(({app})=>{
    if(!app.commandLine.hasSwitch('self-test')||!app.commandLine.hasSwitch('use-fake-device-for-media-stream'))throw Error('Synthetic camera required')
  })
  w=await app.firstWindow()
  w.setDefaultTimeout(13000)
  w.on('pageerror',e=>errors.push(e.message))
  await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
})
after(async()=>{await app?.close();assert.deepEqual(errors,[])})
beforeEach(async()=>{
  await w.evaluate(()=>{
    config={...copyConfig(defaults),delay:1,sounds:false,guest:true,shareMode:'off'}
    guest=true
    goHome()
    choose('single')
    window.freezeFeed=()=>{
      const v=$('video'),time=performance.now()
      const {totalVideoFrames,droppedVideoFrames}=v.getVideoPlaybackQuality()
      // The device remains live and its media clock ticks, but no new pictures arrive.
      v.getVideoPlaybackQuality=()=>({totalVideoFrames,droppedVideoFrames})
      Object.defineProperty(v,'currentTime',{configurable:true,get:()=>(performance.now()-time)/1000})
    }
  })
})
afterEach(async()=>w.evaluate(()=>{
  goHome()
  delete $('video').getVideoPlaybackQuality
  delete $('video').currentTime
  delete navigator.mediaDevices.getUserMedia
  if(window.originalTake){take=window.originalTake;delete window.originalTake}
}))
async function open(layout='single'){
  await w.evaluate(kind=>{choose(kind);start()},layout)
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  assert.match(await w.evaluate(()=>liveStream.getVideoTracks()[0].label),/fake_device/)
}
test('a frozen preview with a moving clock cannot become an approved photo',async()=>{
  await open()
  const status=await w.evaluate(async()=>{
    freezeFeed()
    await $('shutter').onclick()
    return [page,photos.length,$('failure').hidden,!!liveStream,busy]
  })
  assert.deepEqual(status,['capture',0,false,false,false])
})
test('a camera that never delivers frames leaves the shutter disabled',async()=>{
  await w.evaluate(()=>{freezeFeed();start()})
  await w.waitForFunction(()=>!$('shutter').disabled||!$('failure').hidden)
  assert(await w.evaluate(()=>$('shutter').disabled&&!$('failure').hidden&&!liveStream))
})
test('a frozen GIF recording cannot be offered as a finished clip',async()=>{
  await open('gif')
  const state=await w.evaluate(async()=>{
    freezeFeed()
    await $('shutter').onclick()
    return [page,!!clip,!!liveStream,$('failure').hidden]
  })
  assert.deepEqual(state,['capture',false,false,false])
})
test('a freeze just after the shutter cannot produce a successful QR burst',async()=>{
  await w.evaluate(()=>{config.shareMode='local'})
  await open()
  const state=await w.evaluate(async()=>{
    window.originalTake=take
    take=n=>{const still=originalTake(n);freezeFeed();return still}
    await $('shutter').onclick()
    return [page,photos.length,$('failure').hidden,!!liveStream,busy]
  })
  assert.deepEqual(state,['capture',0,false,false,false])
})
test('QR retake keeps the approved photo and its motion together through a disconnect',async()=>{
  await w.evaluate(()=>{config.shareMode='local'})
  await open()
  await w.evaluate(async()=>{
    await $('shutter').onclick()
    window.firstStill=photos[0]
    window.firstBurst=liveShots.get(firstStill)
    await capture(0)
    window.originalTake=take
    take=n=>{const still=originalTake(n);liveStream.getVideoTracks()[0].stop();return still}
    await $('shutter').onclick()
    take=originalTake
  })
  assert(await w.evaluate(()=>firstBurst?.length===liveCount&&page==='capture'&&!liveStream&&photos[0]===firstStill&&liveShots.get(photos[0])===firstBurst))
  await w.evaluate(()=>navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  assert(await w.evaluate(async()=>{
    await $('shutter').onclick()
    const burst=liveShots.get(photos[0])
    return page==='review'&&photos[0]!==firstStill&&burst!==firstBurst&&burst?.length===liveCount&&new Set(burst).size>1&&!liveStream
  }))
})
test('dead video tracks interrupt the countdown even when the ended event is lost',async()=>{
  await open()
  await w.evaluate(()=>{$('shutter').click();liveStream.getVideoTracks()[0].stop()})
  await w.waitForFunction(()=>!$('failure').hidden)
  assert(await w.evaluate(()=>!busy&&!liveStream&&photos.length===0&&$('shutter').disabled))
})
test('canceling an open releases every track returned late without reopening the preview',async()=>{
  await w.evaluate(async()=>{
    const media=navigator.mediaDevices,stream=await media.getUserMedia({video:true})
    window.late=stream
    media.getUserMedia=()=>new Promise(resolve=>{window.finishOpen=()=>resolve(stream)})
    start()
    $('captureBack').click()
    finishOpen()
  })
  await w.waitForFunction(()=>!late.active)
  assert(await w.evaluate(()=>page==='home'&&!liveStream&&!$('video').srcObject))
})
test('a canceled countdown cannot take a picture in the replacement session',async()=>{
  await open()
  await w.evaluate(()=>{window.oldShot=$('shutter').onclick();$('cancelRun').click()})
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  assert(await w.evaluate(async()=>{await oldShot;return page==='capture'&&!busy&&photos.length===0}))
})
test('a failed retake preserves the approved photo and successful reconnection needs a new shutter press',async()=>{
  await open()
  await w.evaluate(async()=>{
    await $('shutter').onclick()
    window.acceptedPhoto=photos[0]
    await capture(0)
    liveStream.getVideoTracks()[0].dispatchEvent(new Event('ended'))
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  assert(await w.evaluate(()=>page==='capture'&&retaking===0&&!busy&&photos[0]===acceptedPhoto))
  await w.evaluate(()=>$('captureBack').click())
  assert(await w.evaluate(()=>page==='review'&&photos[0]===acceptedPhoto&&!liveStream))
})
test('a mid-strip disconnect resumes with the missing shot only after the shutter is pressed',async()=>{
  await open('strip')
  await w.evaluate(()=>{$('shutter').click()})
  await w.waitForFunction(()=>$('progress').querySelectorAll('.taken').length===1)
  await w.evaluate(()=>{
    liveStream.getVideoTracks()[0].dispatchEvent(new Event('ended'))
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
  })
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  assert.deepEqual(await w.evaluate(()=>[photos.length,busy,$('progress').querySelectorAll('.taken').length]),[1,false,1])
  assert(await w.evaluate(async()=>{
    const first=photos[0]
    await $('shutter').onclick()
    return page==='review'&&photos.length===6&&photos[0]===first&&!liveStream
  }))
})
test('an idle reset after a camera failure forgets a partially captured strip',async()=>{
  await open('strip')
  await w.evaluate(()=>{$('shutter').click()})
  await w.waitForFunction(()=>$('progress').querySelectorAll('.taken').length===1)
  assert(await w.evaluate(()=>{
    liveStream.getVideoTracks()[0].dispatchEvent(new Event('ended'))
    const count=photos.length
    lastActive=Date.now()-999000;idleCheck()
    return count===1&&page==='home'&&!liveStream&&!photos.length&&!$('video').srcObject
  }))
})
