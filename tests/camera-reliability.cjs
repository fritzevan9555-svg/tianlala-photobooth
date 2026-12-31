'use strict'
// Electron simulated-camera and printer-UI reliability tests (no physical hardware).
const {_electron}=require('../tools/test-launch.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
const assert=require('node:assert/strict')
const {test,before,after,beforeEach,afterEach}=require('node:test')

let app,w
const errors=[]
before(async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const cwd=await fs.mkdtemp(path.resolve('tests/results/camrel-'))
  app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd,timeout:20000})
  w=await app.firstWindow()
  w.setDefaultTimeout(13000)
  w.on('pageerror',e=>errors.push(e.message))
  await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
})
after(async()=>{await app?.close();assert.deepEqual(errors,[])})
beforeEach(async()=>{
  await w.evaluate(()=>{
    config={...copyConfig(defaults),delay:1,sounds:false,guest:true,shareMode:'local'}
    guest=true
    paidSession=null
    goHome()
  })
})
afterEach(async()=>w.evaluate(()=>{
  goHome()
  delete navigator.mediaDevices.getUserMedia
  delete navigator.mediaDevices.enumerateDevices
}))

test('openCamera cascades from NotReadableError at 1080p to 720p in Auto mode while keeping deviceId',async()=>{
  const calls=await w.evaluate(async()=>{
    const seen=[],media=navigator.mediaDevices
    media.getUserMedia=async opts=>{
      seen.push(opts)
      if(seen.length<=2)throw new DOMException('busy','NotReadableError')
      return {getTracks:()=>[],getVideoTracks:()=>[],active:true}
    }
    await openCamera('cam-a',false,0)
    return seen
  })
  assert.equal(calls.length,3)
  assert.ok(calls.every(c=>c.video.deviceId.exact==='cam-a'))
  assert.equal(calls[1].video.height.ideal,1080)
  assert.equal(calls[2].video.height.ideal,720)
})

test('openCamera retries manual mode once on NotReadableError without changing resolution',async()=>{
  const calls=await w.evaluate(async()=>{
    const seen=[],media=navigator.mediaDevices
    media.getUserMedia=async opts=>{
      seen.push(opts)
      if(seen.length===1)throw new DOMException('releasing','NotReadableError')
      return {getTracks:()=>[],getVideoTracks:()=>[],active:true}
    }
    await openCamera('cam-b',false,1080)
    return seen
  })
  assert.equal(calls.length,2)
  assert.equal(calls[0].video.height.ideal,1080)
  assert.equal(calls[1].video.height.ideal,1080)
  assert.equal(calls[1].video.deviceId.exact,'cam-b')
})

test('resolveCameraDevice rebinds a rotated deviceId only when exactly one camera matches label',async()=>{
  const res=await w.evaluate(async()=>{
    navigator.mediaDevices.enumerateDevices=async()=>[
      {kind:'videoinput',deviceId:'new-id',label:'Sony ZV-E10 HDMI'},
      {kind:'videoinput',deviceId:'dup-1',label:'USB Camera'},
      {kind:'videoinput',deviceId:'dup-2',label:'USB Camera'}
    ]
    return {
      same:await resolveCameraDevice('new-id','Other'),
      unique:await resolveCameraDevice('old-id','  sony zv-e10 hdmi  '),
      ambiguous:await resolveCameraDevice('old-dup','USB Camera'),
      missing:await resolveCameraDevice('old-x','Nikon Z30'),
      defaultCam:await resolveCameraDevice('','Sony ZV-E10 HDMI')
    }
  })
  assert.deepEqual(res,{same:'new-id',unique:'new-id',ambiguous:'old-dup',missing:'old-x',defaultCam:''})
})

test('preferredQueue auto-selects a single CP1300/CP1500 queue and refuses ambiguous pairs',async()=>{
  const res=await w.evaluate(()=>({
    cp1000:preferredQueue('auto',['Canon SELPHY CP1000']),
    cp1300:preferredQueue('auto',['Canon SELPHY CP1300 (USB)']),
    cp1500:preferredQueue('auto',['SELPHY CP1500']),
    ambiguous:preferredQueue('auto',['Canon SELPHY CP1000','Canon SELPHY CP1300']),
    other:preferredQueue('auto',['DNP DS620'])
  }))
  assert.deepEqual(res,{
    cp1000:'Canon SELPHY CP1000',
    cp1300:'Canon SELPHY CP1300 (USB)',
    cp1500:'SELPHY CP1500',
    ambiguous:'',
    other:''
  })
})

test('cameraRetry uses progressive backoff and auto-retries paid sessions even outside kiosk mode',async()=>{
  const res=await w.evaluate(async()=>{
    guest=false
    edit=copyConfig(config);page='capture'
    paidSession={referenceId:'PB-TEST-1',delivery:'digital',copies:1,source:'qris'}
    const delays=[]
    const origSetTimeout=window.setTimeout
    window.setTimeout=(fn,ms,...args)=>{
      if(ms>=2000&&ms<=15000)delays.push(ms)
      return origSetTimeout(fn,ms,...args)
    }
    try{
      for(let i=0;i<4;i++)cameraFailed(new DOMException('gone','NotFoundError'))
      return delays
    }finally{window.setTimeout=origSetTimeout;stopCamera()}
  })
  assert.deepEqual(res,[3000,6000,12000,12000])
})

test('printPreview distinguishes a transient printers lookup error from a missing printer',async()=>{
  await app.evaluate(({ipcMain})=>{
    const orig=ipcMain._invokeHandlers.get('booth')
    ipcMain._invokeHandlers.set('booth',(event,cmd,val)=>{
      if(cmd==='printers')return Promise.reject(Error('Printer list timed out.'))
      return orig(event,cmd,val)
    })
    global.__origBooth=orig
  })
  try{
    const msg=await w.evaluate(async()=>{
      let seen=''
      const origToast=toast
      toast=t=>{seen=t}
      try{
        config={...copyConfig(defaults),sampleMode:true,pickPrinter:'Canon SELPHY CP1000',guest:true}
        guest=true
        edit=copyConfig(config);layout='single';photos=demoShots.slice(0,1);sessionDate=new Date();review()
        await printPreview($('result'))
        return seen
      }finally{toast=origToast}
    })
    assert.match(msg,/could not check the printer/i)
  }finally{
    await app.evaluate(({ipcMain})=>{
      if(global.__origBooth){ipcMain._invokeHandlers.set('booth',global.__origBooth);delete global.__origBooth}
    })
  }
})

test('non-kiosk paid session marks submitted after print so Print button hides cleanly',async()=>{
  await app.evaluate(({ipcMain})=>{
    const orig=ipcMain._invokeHandlers.get('booth')
    ipcMain._invokeHandlers.set('booth',(event,cmd,val)=>{
      if(cmd==='printers')return Promise.resolve(['Simulated SELPHY CP1000'])
      if(cmd==='print')return Promise.resolve(true)
      if(cmd==='save')return Promise.resolve('Flashbox-20261231-000000-aaaaaaaa.jpg')
      return orig(event,cmd,val)
    })
    global.__origBooth=orig
  })
  try{
    const state=await w.evaluate(async()=>{
      config={...copyConfig(defaults),sampleMode:true,pickPrinter:'Simulated SELPHY CP1000',guest:false,shareMode:'local'}
      guest=false
      delivery='print';selectedCopies=2
      paidSession={referenceId:'PB-TEST-PAID',delivery:'print',copies:2,source:'qris'}
      edit=copyConfig(config);photos=demoShots.slice(0,6);layout='strip';sessionDate=new Date();saved='Flashbox-20261231-000000-aaaaaaaa.jpg'
      review()
      await printPreview($('result'))
      await $('sendPrint').onclick()
      return {submitted,printHidden:$('print').hidden}
    })
    assert.deepEqual(state,{submitted:true,printHidden:true})
  }finally{
    await app.evaluate(({ipcMain})=>{
      if(global.__origBooth){ipcMain._invokeHandlers.set('booth',global.__origBooth);delete global.__origBooth}
    })
  }
})

test('cameraWatch ignores a single delayed tick while busy and still fails on a real freeze',async()=>{
  await w.evaluate(()=>{choose('single');start()})
  await w.waitForFunction(()=>liveStream&&!$('shutter').disabled)
  const res=await w.evaluate(async()=>{
    const v=$('video'),origQ=v.getVideoPlaybackQuality.bind(v)
    const snap=origQ()
    busy=true
    // Freeze frame count temporarily for ~1900ms (single JS encode stall margin), verify still live
    v.getVideoPlaybackQuality=()=>snap
    await wait(1900)
    const aliveAt1900=!!liveStream&&$('failure').hidden
    // Continue freeze past 2600ms + 2 ticks -> must fail closed
    await wait(1400)
    const failedAfterFreeze=!liveStream&&!$('failure').hidden
    v.getVideoPlaybackQuality=origQ
    return {aliveAt1900,failedAfterFreeze}
  })
  assert.deepEqual(res,{aliveAt1900:true,failedAfterFreeze:true})
})

test('isBlankFrame catches solid black/blue no-signal frames and accepts real content',async()=>{
  const res=await w.evaluate(()=>{
    const solid=color=>{
      const c=document.createElement('canvas');c.width=320;c.height=180
      const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,320,180)
      Object.defineProperty(c,'videoWidth',{value:320})
      Object.defineProperty(c,'videoHeight',{value:180})
      return c
    }
    const lit=solid('#101010')
    const lg=lit.getContext('2d');lg.fillStyle='#e5e5e5';lg.fillRect(80,40,120,80)
    return {
      black:isBlankFrame(solid('#000000')),
      blue:isBlankFrame(solid('#0000ff')),
      real:isBlankFrame(lit)
    }
  })
  assert.deepEqual(res,{black:true,blue:true,real:false})
})

test('capture fails over to explicit backup camera when primary is missing, never on permission denial',async()=>{
  const res=await w.evaluate(async()=>{
    const tried=[]
    const fakeStream=label=>({
      active:true,
      getTracks:()=>[{readyState:'live',label,muted:false,onended:null,stop(){this.readyState='ended'}}],
      getVideoTracks:()=>[{readyState:'live',label,muted:false,onended:null,stop(){this.readyState='ended'}}],
      getAudioTracks:()=>[]
    })
    navigator.mediaDevices.enumerateDevices=async()=>[
      {kind:'videoinput',deviceId:'backup-1',label:'Backup Webcam'}
    ]
    let deny=false
    navigator.mediaDevices.getUserMedia=async opts=>{
      const id=opts.video.deviceId?.exact||''
      tried.push(id)
      if(id==='primary-1')throw new DOMException('sim',deny?'NotAllowedError':'NotFoundError')
      return fakeStream('Backup Webcam')
    }
    config={...copyConfig(defaults),devices:'primary-1',deviceLabel:'Sony ZV-E10',backupDevices:'backup-1',backupDeviceLabel:'Backup Webcam',guest:false,shareMode:'local'}
    guest=false;edit=copyConfig(config)
    const origPlay=HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play=async()=>{}
    try{
      await capture(-1)
      const switched=usingBackupCamera
      stopCamera()
      tried.length=0;deny=true
      await capture(-1)
      return {switched,failedOver:switched,deniedStopped:tried.length===1&&tried[0]==='primary-1'}
    }finally{HTMLMediaElement.prototype.play=origPlay;stopCamera()}
  })
  assert.deepEqual(res,{switched:true,failedOver:true,deniedStopped:true})
})

test('openPaymentCheckout blocks charging when cameraFailStreak hit circuit breaker threshold',async()=>{
  const msg=await w.evaluate(async()=>{
    let seen=''
    const origToast=toast
    toast=t=>{seen=t}
    try{
      config={...copyConfig(defaults),sampleMode:false,pickPrinter:'Simulated SELPHY CP1000',guest:true}
      cameraFailStreak=3
      await openPaymentCheckout('digital',1)
      return seen
    }finally{cameraFailStreak=0;toast=origToast}
  })
  assert.match(msg,/no payment was taken/i)
})

test('print failure with claim code shows #printRescueBox with code, copies, and QR rescue button',async()=>{
  await app.evaluate(({ipcMain})=>{
    const orig=ipcMain._invokeHandlers.get('booth')
    ipcMain._invokeHandlers.set('booth',(event,cmd,val)=>{
      if(cmd==='printers')return Promise.resolve(['Simulated SELPHY CP1000'])
      if(cmd==='print')return Promise.reject(Error('Printer reports out of paper. [Claim code R-7K9P]'))
      if(cmd==='save')return Promise.resolve('Flashbox-20261231-000000-bbbbbbbb.jpg')
      return orig(event,cmd,val)
    })
    global.__origBooth=orig
  })
  try{
    const ui=await w.evaluate(async()=>{
      config={...copyConfig(defaults),sampleMode:true,pickPrinter:'Simulated SELPHY CP1000',guest:true,shareMode:'local'}
      guest=true;delivery='print';selectedCopies=2
      paidSession={referenceId:'PB-RESCUE',delivery:'print',copies:2,source:'qris'}
      edit=copyConfig(config);photos=demoShots.slice(0,6);layout='strip';sessionDate=new Date();saved='Flashbox-20261231-000000-bbbbbbbb.jpg'
      review()
      await printPreview($('result'))
      await $('sendPrint').onclick()
      return {
        visible:!$('printRescueBox').hidden,
        code:$('printRescueCode').textContent,
        copies:$('printRescueCopies').textContent,
        qrVisible:!$('rescueQrBtn').hidden
      }
    })
    assert.deepEqual(ui,{visible:true,code:'R-7K9P',copies:'2 copies',qrVisible:true})
    await w.evaluate(()=>{if($('printer').open)$('printer').close()})
  }finally{
    await app.evaluate(({ipcMain})=>{
      if(global.__origBooth){ipcMain._invokeHandlers.set('booth',global.__origBooth);delete global.__origBooth}
    })
  }
})
