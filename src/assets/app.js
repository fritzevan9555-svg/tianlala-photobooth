'use strict'
let layout='strip', page='home', fullscreen=false, photos=[], sessionDate, edit, filter='Original', saved='', retaking=-1
let liveStream, sampleRun=false, busy=false, runId=0, audio, galleryOffset=0
let cameraRetry, cameraWatch, cameraAttempts=0, cameraFailStreak=0, printBreaker={tripped:false,reason:''}, activeRescueTicket='', usingBackupCamera=false, lastActive=Date.now(), submitted=false
// This choice belongs to one session. Only the operator's allowPrint setting persists.
let delivery=null, selectedCopies=1, draftCopies=1
const hasDeliveryScreen=c=>c.shareMode!=='off'
const canPrint=()=>config.allowPrint&&(page!=='review'||delivery!=='digital'&&layout!=='vstrip')
const pages=all('.page')
function navigate(target) {
  lastActive=Date.now()
  $('idleNotice').hidden=true
  page=target
  pages.forEach(el=>el.hidden=el.id!==page)
  $('homeTools').hidden=guest||target!=='home'
  $('fullBtn').hidden=guest||!!pinAccess&&target!=='home'
  $('operatorBtn').hidden=!pinAccess||!guest||target!=='home'
  if(target!=='home')$('changeDelivery').hidden=true
  $('demoLabel').hidden=!(target==='home'?config.sampleMode:sampleRun) || !['home','capture','review','motion'].includes(target)
  if(target!=='home') {
    $('backdrop').hidden=true
    document.body.classList.remove('poster-mode','custom-home','velvet-mode')
  }
  window.scrollTo(0,0)
}
async function setFull(on) {
  fullscreen=await call('full',on)
  label($('fullBtn'),fullscreen?'exit':'full')
  const title=fullscreen?'Exit full screen':'Full screen'
  $('fullBtn').title=title+' (F11)';$('fullBtn').setAttribute('aria-label',title)
}
$('fullBtn').onclick=()=>requirePin('fullscreen')
function choose(kind,c=config) {
  layout=kind
  for (const el of all('#layouts [data-layout]'))el.setAttribute('aria-pressed',String(el.dataset.layout===layout))
  const n=geometry(c,layout).count
  if(isMotion())label($('shotStat'),layout==='gif'?'gif':'movie',clipLabel(c))
  else label($('shotStat'),'camera',n+' photo'+(n===1?'':'s'))
  label($('timeStat'),'timer',c.delay+'s timer')
}
all('#layouts [data-layout]').forEach(el=>el.onclick=()=>choose(el.dataset.layout))
// Use small copies of the bundled sample shots. The format picker never loads guest media.
let formatImages
function formatPreviews(){
  if(!formatImages)formatImages=demoShots.map(shot=>{
    const tile=makeCanvas(320,210)
    crop(tile.getContext('2d'),shot,0,0,320,210)
    return tile.toDataURL('image/jpeg',.93)
  })
  for(const el of all('#layouts [data-layout]')){
    const kind=el.dataset.layout
    if(el.querySelector('.format-art'))continue
    const art=document.createElement('span')
    art.className='format-art'
    art.setAttribute('aria-hidden','true')
    const sets={vstrip:[0,1,2],strip:[0,1,2,3,4,5],grid:[3,2,1,5],single:[0]}
    for(const i of sets[kind]){
      const tile=new Image(320,210)
      tile.alt=''
      tile.src=formatImages[i]
      art.append(tile)
    }
    el.prepend(art)
  }
}
function paintHome(c,skipPoster=false) {
  const poster=c.artMode==='poster'&&!skipPoster
  const velvet=c.artMode==='velvet'&&!skipPoster
  const plain=c.artMode==='plain'||skipPoster&&c.artMode!=='velvet'
  document.body.classList.toggle('poster-mode',poster||velvet)
  document.body.classList.toggle('velvet-mode',velvet)
  document.body.classList.add('custom-home')
  const style=document.body.style
  const skin=c.skin==='match'?(c.artMode==='velvet'?'velvet':'studio'):c.skin
  const signature=skin!=='studio'
  document.body.classList.toggle('signature',signature)
  document.body.dataset.skin=skin
  style.setProperty('--action',c.startColor)
  style.setProperty('--on-action',contrast(c.startColor))
  style.setProperty('--title-length',Math.min(1,16/Math.max(1,c.greeting.length+c.highlight.length)))
  // With a fixed layout the frame picker opens over the delivery buttons.
  const ask=!poster&&!velvet&&!previewing&&hasDeliveryScreen(c)&&(!delivery||!!c.fixed)
  if((signature||ask)&&demoShots.length)formatPreviews()
  if(ask&&formatImages)for(const img of all('#delivery img:not([src])'))img.src=formatImages[img.dataset.demo]
  style.setProperty('--home-bg',c.paperColor)
  style.setProperty('--home-ink',c.textColor)
  style.setProperty('--home-accent',c.accent)
  style.setProperty('--home-button',contrast(c.accent))
  $('backdrop').hidden=!velvet&&(!c.background || skipPoster)
  $('backdrop').style.backgroundImage=c.background?'url("'+c.background.src+'")':velvet?'linear-gradient(#42070826,#42070826),url(velvet.png)':'none'
  $('backdrop').style.backgroundSize=c.bgFit
  const wordmark=document.querySelector('.wordmark')
  wordmark.lastChild.textContent=c.brand
  $('mastLogo').hidden=!signature||(!c.startLogo&&c.brand!=='TIANLALA')
  $('mastLogo').src=c.startLogo?.src||'tianlala.svg'
  $('mastLogo').alt=c.brand+' Photobooth'
  wordmark.hidden=!c.brand||!$('mastLogo').hidden
  $('firstLine').textContent=c.greeting
  $('lastLine').textContent=c.highlight
  $('lastLine').parentElement.hidden=!c.highlight
  document.querySelector('h1 br').hidden=!c.greeting||!c.highlight
  document.querySelector('h1').hidden=!c.greeting&&!c.highlight
  const longest=Math.max(c.greeting.length,c.highlight.length,8)
  document.querySelector('h1').style.setProperty('--title-scale',String(8/longest))
  $('eventTag').hidden=!c.eventName;$('eventTag').textContent=c.eventName
  $('sampleTitle').textContent=c.eventName||c.brand
  $('sampleTitle').style.fontSize=Math.min(3.22,40/Math.max(1,$('sampleTitle').textContent.length))+'cqw'
  const next=guest&&!c.allowEdit?'Open camera':'Choose a frame'
  $('start').replaceChildren(skipPoster?next:c.cta,icon('arrow'))
  $('velvet').hidden=!velvet
  $('startMark').hidden=!c.startLogo&&c.brand!=='TIANLALA'
  $('startMark').src=c.startLogo?.src||'tianlala.svg'
  $('startMark').alt=c.brand+' Photobooth'
  $('customMark').hidden=!$('startMark').hidden
  $('customMark').textContent=c.brand
  $('enter').textContent=c.cta
  $('velvet').style.setProperty('--logo-width',c.markSize+'vw')
  $('enter').style.backgroundColor=c.startColor
  $('enter').style.color=contrast(c.startColor)
  $('delivery').hidden=!ask
  paintPrinter(c)
  $('printPrice').textContent=formatRupiah(payPrices().print)+' / sheet'
  $('digitalPrice').textContent=formatRupiah(payPrices().digital)
  $('printPrice').hidden=$('digitalPrice').hidden=!paymentsActive()
  $('changeDelivery').hidden=poster||velvet||previewing||!!paidSession||!(ask?['poster','velvet'].includes(c.artMode):hasDeliveryScreen(c))
  $('deliveryDot').hidden=$('deliveryStat').hidden=previewing||c.shareMode==='off'||ask
  const digital=!c.allowPrint||delivery==='digital'
  const copySuffix=!digital&&delivery==='print'?' · '+selectedCopies+' cop'+(selectedCopies===1?'y':'ies'):''
  label($('deliveryStat'),digital?'qr':'print',digital?'Digital only':'Print + QR'+copySuffix)
  const allowStrip=hasDeliveryScreen(c)&&digital
  const stripCard=document.querySelector('#layouts [data-layout="vstrip"]')
  if(stripCard)stripCard.hidden=!allowStrip
  document.querySelector('.welcome').hidden=poster||velvet||ask
  document.querySelector('.welcome').classList.toggle('simple',plain)
  $('poster').hidden=!poster
  $('layouts').hidden=!!c.fixed;document.querySelector('.lead').hidden=!!c.fixed
  const nextLayout=c.fixed==='vstrip'&&!allowStrip?'strip':(c.fixed||(!allowStrip&&layout==='vstrip'?'strip':layout))
  choose(nextLayout,c)
}
function goHome() {
  endOperator()
  resetPreparation()
  liveShots=new WeakMap()
  stopCamera()
  releaseEditor()
  clearPlayback()
  clearTransfer()
  cameraAttempts=0
  activeRescueTicket=''
  usingBackupCamera=false
  delivery=null
  paidSession=null
  selectedCopies=1
  draftCopies=1
  stopPayTimers()
  if($('copyPicker').open)$('copyPicker').close()
  if($('payment').open)$('payment').close()
  if($('bypass').open)$('bypass').close()
  resetPrinterMonitor()
  call('endSession',{reason:'reset'}).catch(()=>{})
  call('resetMedia',{digitalOnly:!config.allowPrint})
  if(isMotion()||layout==='vstrip')layout='strip'
  photos=[];edit=null;retaking=-1;saved='';busy=false
  $('retakes').replaceChildren();$('filters').replaceChildren()
  $('savedImage').removeAttribute('src')
  for (const id of ['result','sheet','paper']) $(id).getContext('2d').clearRect(0,0,$(id).width,$(id).height)
  navigate('home')
  paintHome(config)
  checkSalePrinter()
}
let pickedBeforeCamera=false
function pickFrame(design=config){
  if(guest&&!config.allowEdit)return start()
  lastActive=Date.now()
  openEditor('frames',false,design)
}
function beginSession(){
  monitorPrinter()
  lastActive=Date.now()
  delivery=null
  selectedCopies=1
  if(config.fixed&&!hasDeliveryScreen(config))pickFrame()
  else paintHome(config,true)
}
$('poster').onclick=$('enter').onclick=beginSession
function paintCopies(){
  const list=$('copyChoices')
  if(!list.children.length){
    for(let n=1;n<=5;n++){
      const b=document.createElement('button')
      b.type='button';b.setAttribute('role','radio');b.dataset.copies=String(n)
      const count=document.createElement('strong');count.textContent=String(n)
      const price=document.createElement('span');price.textContent=formatRupiah(payPrices().print*n)
      b.append(count,price)
      b.onclick=()=>{draftCopies=n;paintCopies()}
      list.append(b)
    }
  }
  for(const b of list.children){
    const n=Number(b.dataset.copies)
    const active=n===draftCopies
    b.setAttribute('aria-checked',String(active))
    b.tabIndex=active?0:-1
    b.lastChild.textContent=formatRupiah(payPrices().print*n)
    b.lastChild.hidden=!paymentsActive()
  }
  const total=formatRupiah(payPrices().print*draftCopies)
  $('copyBreakdown').parentElement.hidden=!paymentsActive()
  $('copyBreakdown').textContent=draftCopies+' cop'+(draftCopies===1?'y':'ies')+' × '+formatRupiah(payPrices().print)
  $('copyTotal').textContent=total
  $('copyConfirm').textContent=paymentsActive()?'Pay '+total:'Continue · '+draftCopies+' cop'+(draftCopies===1?'y':'ies')
}
function openCopyPicker(){
  draftCopies=1
  paintCopies()
  $('copyPicker').showModal()
  $('copyChoices').querySelector('[aria-checked=true]')?.focus({preventScroll:true})
}
function confirmPrintDelivery(copies){
  selectedCopies=copies
  delivery='print'
  if(config.fixed)pickFrame()
  else paintHome(config,true)
}
$('copyConfirm').onclick=async()=>{
  if(!$('copyPicker').open||!printAvailable()||$('copyConfirm').disabled)return
  lastActive=Date.now()
  const copies=draftCopies
  if(paymentsActive()){
    $('copyPicker').close()
    return openPaymentCheckout('print',copies)
  }
  const generation=printerGeneration,printer=salePrinter
  $('copyConfirm').disabled=true
  const result=await call('printReady',{printer,copies}).catch(()=>null)
  $('copyConfirm').disabled=false
  if(!$('copyPicker').open||generation!==printerGeneration)return
  if(!result?.ready||printer!==salePrinter)return setPrintStatus(result?.busy?'busy':'error','',result?.fault||(result?.busy?'busy':''))
  $('copyPicker').close()
  confirmPrintDelivery(copies)
}
$('copyPicker').onkeydown=e=>{
  if(e.key>='1'&&e.key<='5'){
    draftCopies=Number(e.key);paintCopies()
    $('copyChoices').querySelector('[aria-checked=true]')?.focus({preventScroll:true})
  }else if(e.key==='ArrowRight'||e.key==='ArrowUp'){
    e.preventDefault();draftCopies=draftCopies>=5?1:draftCopies+1;paintCopies()
    $('copyChoices').querySelector('[aria-checked=true]')?.focus({preventScroll:true})
  }else if(e.key==='ArrowLeft'||e.key==='ArrowDown'){
    e.preventDefault();draftCopies=draftCopies<=1?5:draftCopies-1;paintCopies()
    $('copyChoices').querySelector('[aria-checked=true]')?.focus({preventScroll:true})
  }else if(e.key==='Enter'&&e.target.closest('#copyChoices')){
    e.preventDefault();$('copyConfirm').click()
  }
}
function chooseDelivery(kind){
  if(page!=='home'||$('delivery').hidden||!hasDeliveryScreen(config)||previewing||studio)return
  if(kind!=='digital'&&!(kind==='print'&&printAvailable()))return
  lastActive=Date.now()
  if(kind==='print'){openCopyPicker();return}
  if(paymentsActive()){openPaymentCheckout('digital',1);return}
  delivery='digital'
  selectedCopies=1
  if(config.fixed)pickFrame()
  else paintHome(config,true)
}
$('choosePrint').onclick=()=>chooseDelivery('print')
$('chooseDigital').onclick=()=>chooseDelivery('digital')
$('changeDelivery').onclick=()=>{
  if(!$('delivery').hidden)goHome()
  else beginSession()
}
$('start').onclick=()=>{if(!document.querySelector('.welcome').hidden)pickFrame()}
function start(design) {
  if(delivery==='digital'||layout==='vstrip')call('resetMedia',{digitalOnly:true})
  else if(delivery==='print')call('resetMedia',{digitalOnly:false})
  submitted=false
  pickedBeforeCamera=!!design
  photos=[];edit=copyConfig(design||config);filter='Original';saved='';sessionDate=new Date()
  sampleRun=config.sampleMode
  capture(-1)
}
function stopCamera() {
  cancelRecording()
  clearTimeout(cameraRetry);clearInterval(cameraWatch)
  runId++;busy=false
  liveStream?.getTracks().forEach(t=>t.stop())
  liveStream=null
  $('video').srcObject=null
  $('countdown').hidden=true
}
async function resolveCameraDevice(id,savedLabel='') {
  if(!id)return ''
  const wanted=typeof savedLabel==='string'?savedLabel.trim().toLowerCase():''
  const devices=await navigator.mediaDevices?.enumerateDevices?.().catch(()=>[])
  const cams=(devices||[]).filter(d=>d.kind==='videoinput'&&d.deviceId)
  if(cams.some(c=>c.deviceId===id))return id
  if(!wanted)return id
  const matches=cams.filter(c=>(c.label||'').trim().toLowerCase()===wanted)
  if(matches.length===1){
    call('report','Camera ID refreshed for '+matches[0].label)
    return matches[0].deviceId
  }
  return id
}
async function openCamera(id,recordAudio=false,preferredHeight=config.cameraHeight) {
  let expired=false, timer
  const device=id?{deviceId:{exact:id}}:{}
  const manual=[480,720,1080,1440,2160].includes(preferredHeight)
  const mode=height=>({width:{ideal:height===480?640:height*16/9},height:{ideal:height}})
  // Ideals above normal sensor sizes rank native modes by resolution. Avoid
  // a frame-rate target in Auto so a 4K/15 camera can outrank its 1080p/30 mode.
  const preferred=manual?{...mode(preferredHeight),frameRate:{ideal:30}}:
    {width:{ideal:16384},height:{ideal:16384},resizeMode:{exact:'none'}}
  const acquire=video=>navigator.mediaDevices.getUserMedia({video:{...device,...video},audio:recordAudio})
  const retryable=error=>!expired&&['NotReadableError','AbortError'].includes(error.name)
  const request=acquire(preferred).catch(async error=>{
    if(expired||error.name==='NotAllowedError')throw error
    if(manual){
      if(!retryable(error))throw error
      await wait(350)
      if(expired)throw error
      return acquire(preferred)
    }
    if(!['OverconstrainedError','NotReadableError','AbortError'].includes(error.name))throw error
    // Some virtual devices require scaling, or fail to start at peak bandwidth.
    // Never switch devices, change audio, or retry a denied permission prompt.
    try{
      return await acquire(mode(error.name==='OverconstrainedError'?2160:1080))
    }catch(next){
      if(!retryable(next))throw next
      await wait(350)
      if(expired)throw next
      return acquire(mode(720))
    }
  })
  request.then(stream=>{if(expired)stream.getTracks().forEach(t=>t.stop())},()=>{})
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('Camera setup timed out'))},12000)})
  try{return await Promise.race([request,timeout])}
  finally{clearTimeout(timer)}
}
// A MediaStream clock can advance even if the driver stops delivering pictures.
// Count displayed frames and require a new one at each shutter boundary.
function deliveredFrames(video) {
  const {totalVideoFrames,droppedVideoFrames}=video.getVideoPlaybackQuality()
  return totalVideoFrames-(droppedVideoFrames||0)
}
function usableFeed(v,stream) {
  const track=stream?.getVideoTracks()[0]
  return v.srcObject===stream&&stream?.active&&track?.readyState==='live'&&!track.muted&&
    !v.paused&&v.readyState>=2&&v.videoWidth>0&&v.videoHeight>0
}
function stalledCamera(){
  return new DOMException('No fresh camera frame','CameraStalled')
}
function blankCamera(){
  return new DOMException('Camera image is blank','CameraBlank')
}
let blankCanvas=null
function isBlankFrame(video){
  try{
    if(!video?.videoWidth||!video?.videoHeight)return false
    if(!blankCanvas){blankCanvas=document.createElement('canvas');blankCanvas.width=16;blankCanvas.height=9}
    const ctx=blankCanvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(video,0,0,16,9)
    const d=ctx.getImageData(0,0,16,9).data
    let minL=255,maxL=0
    for(let i=0;i<d.length;i+=4){
      const lum=(d[i]*299+d[i+1]*587+d[i+2]*114)/1000
      if(lum<minL)minL=lum
      if(lum>maxL)maxL=lum
      if(maxL-minL>2)return false
    }
    return true
  }catch{return false}
}
async function freshFrame(ticket,timeout=1600,initial=deliveredFrames($('video'))) {
  const v=$('video'),stream=liveStream
  const until=performance.now()+timeout
  while(ticket===runId){
    if(!stream?.active||performance.now()>=until)throw stalledCamera()
    if(usableFeed(v,stream)&&deliveredFrames(v)>initial)return true
    await wait(20)
  }
  return false
}
function cameraMessage(err) {
  if(err.name==='CameraBlank')return 'The camera picture is blank. Check the lens cap, camera power, or HDMI input.'
  if(err.name==='CameraStalled')return 'The camera stopped sending pictures. Check the cable, then try again.'
  if(layout==='video'&&edit?.microphone)return 'Check the camera, default microphone and system permissions. The operator can also disable audio in Sharing.'
  if(err.name==='NotAllowedError')return 'Enable camera access for desktop apps in privacy settings.'
  if(['NotFoundError','OverconstrainedError'].includes(err.name))return 'Plug in a camera or choose another camera in Settings → Devices.'
  return 'Close other camera apps and make sure the webcam is connected, then try again.'
}
function cameraFailed(err) {
  stopCamera()
  cameraFailStreak++
  call('report','Camera disconnected or unavailable: '+err.name)
  $('shutter').disabled=true
  $('failure').hidden=false;$('cameraError').textContent=cameraMessage(err)
  $('trySample').hidden=guest||retaking!==-1
  $('cameraStatus').hidden=true
  $('viewfinder').classList.add('error')
  captureButtons()
  if((guest||paidSession)&&err.name!=='NotAllowedError'){
    const delay=Math.min(12000,3000*2**Math.min(cameraAttempts++,2))
    cameraRetry=setTimeout(()=>capture(retaking,true),delay)
  }
}
navigator.mediaDevices?.addEventListener('devicechange',()=>{
  if(page==='capture'&&!$('failure').hidden&&!sampleRun) {
    clearTimeout(cameraRetry)
    cameraRetry=setTimeout(()=>capture(retaking,true),800)
  }
})
function captureButtons(n=retaking<0?photos.length:0) {
  $('liveNotice').hidden=sampleRun||config.shareMode==='off'
  const {count,rects}=geometry(edit,layout)
  const [, ,fw,fh]=rects[retaking>=0?retaking:n]
  $('viewfinder').style.setProperty('--ratio',String(isMotion()?16/9:fw/fh))
  $('mirror').disabled=busy||sampleRun||!liveStream
  $('mirror').setAttribute('aria-pressed',String(edit.flip))
  $('captureBack').disabled=busy
  $('cancelRun').hidden=!busy;$('shutter').hidden=busy
  const msg=retaking>=0?'Retake photo '+(retaking+1):busy||n?'Photo '+(n+1)+' of '+count:'Get ready'
  $('captureTitle').textContent=msg
  label($('shutter'),'camera',retaking>=0?'Retake photo':n?'Continue with photo '+(n+1):count===1?'Take photo':'Take '+count+' photos')
  const dots=[]
  for(let i=0;i<count;i++) {
    const dot=document.createElement('i')
    if (retaking>=0?retaking!==i:i<n)dot.className='taken'
    else if(i===(retaking>=0?retaking:n))dot.className='current'
    dots.push(dot)
  }
  $('progress').replaceChildren(...dots)
  $('video').style.transform=edit.flip?'scaleX(-1)':'none'
  if(isMotion()){
    $('captureTitle').textContent=busy?'Get ready':clipLabel(edit)
    $('progress').textContent=layout==='video'&&edit.microphone&&!sampleRun?'Mic on':'Silent'
    label($('shutter'),layout==='gif'?'gif':'movie',layout==='gif'?'Record GIF':'Record video')
  }
}
function showSample(n) {
  const canvas=$('demo')
  if(canvas.dataset.frame===String(n))return
  canvas.dataset.frame=n
  canvas.width=612;canvas.height=402
  canvas.getContext('2d').drawImage(demoShots[n%6],0,0)
}
async function capture(index,reconnect=false) {
  resetPreparation()
  stopCamera()
  retaking=index
  const ticket=runId
  if(!reconnect)navigate('capture')
  $('shutter').disabled=true
  $('viewfinder').classList.remove('error')
  $('failure').hidden=true
  $('video').hidden=sampleRun;$('demo').hidden=!sampleRun
  $('cameraStatus').hidden=sampleRun
  captureButtons()
  if(sampleRun)showSample(Math.max(0,index))
  else {
    try {
      const targetDevice=config.devices?await resolveCameraDevice(config.devices,config.deviceLabel):''
      if(ticket!==runId)return
      let stream
      usingBackupCamera=false
      try{
        stream=await openCamera(targetDevice,layout==='video'&&edit.microphone)
      }catch(primaryErr){
        if(ticket!==runId||primaryErr.name==='NotAllowedError'||!config.backupDevices||config.backupDevices===config.devices)throw primaryErr
        const backupId=await resolveCameraDevice(config.backupDevices,config.backupDeviceLabel)
        if(ticket!==runId||backupId===targetDevice)throw primaryErr
        stream=await openCamera(backupId,layout==='video'&&edit.microphone)
        usingBackupCamera=true
        call('report','camera-failover Switched to backup camera '+(config.backupDeviceLabel||backupId))
        toast('Using backup camera — primary camera unavailable')
      }
      if(ticket!==runId) {stream.getTracks().forEach(t=>t.stop());return}
      liveStream=stream
      for(const track of stream.getTracks())track.onended=()=>{if(ticket===runId)cameraFailed(new Error())}
      $('video').srcObject=stream
      const v=$('video')
      let lastFrame=-1, lastDelivery=performance.now(), stallTicks=0, blankTicks=0
      cameraWatch=setInterval(()=>{
        if(ticket!==runId)return
        const count=deliveredFrames(v)
        if(usableFeed(v,stream)&&count>lastFrame){
          lastDelivery=performance.now();stallTicks=0
          blankTicks=isBlankFrame(v)?blankTicks+1:0
        }else stallTicks++
        lastFrame=count
        if(!stream.active||stream.getTracks().some(t=>t.readyState==='ended'))return cameraFailed(stalledCamera())
        if(blankTicks>=12)return cameraFailed(blankCamera())
        if(stallTicks>=2&&performance.now()-lastDelivery>(busy?2600:6000))cameraFailed(stalledCamera())
      },250)
      await v.play()
      if(ticket!==runId||!await freshFrame(ticket,5000))return
      cameraAttempts=0
      cameraFailStreak=0
      $('cameraStatus').hidden=true
      captureButtons()
    } catch(e){if(ticket===runId)cameraFailed(e);return}
  }
  $('shutter').disabled=false
  $('shutter').focus({preventScroll:true})
}
$('mirror').onclick=()=>{edit.flip=!edit.flip;captureButtons()}
$('retry').onclick=()=>capture(retaking)
$('trySample').onclick=()=>{photos=[];sampleRun=true;capture(-1)}
$('captureBack').onclick=()=>{
  if(retaking>=0){stopCamera();review();return}
  const previous=pickedBeforeCamera?edit:null
  const choice=delivery
  const activePaid=paidSession
  const activeCopies=selectedCopies
  if(activePaid){
    stopCamera()
    call('resetMedia',{digitalOnly:choice==='digital'})
    navigate('home')
    delivery=choice
    paidSession=activePaid
    selectedCopies=activeCopies
    paintHome(config,true)
    if(previous)pickFrame(previous)
    return
  }
  goHome()
  if(previous){
    delivery=choice
    if(!config.fixed||choice)paintHome(config,true)
    pickFrame(previous)
  }
}
$('cancelRun').onclick=()=>{if(retaking<0)photos=[];capture(retaking)}
function tone(frequency) {
  if(!config.sounds)return
  try {
    if(!audio)audio=new AudioContext()
    if(audio.state==='suspended')audio.resume()
    const oscillator=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime
    oscillator.frequency.value=frequency
    gain.gain.setValueAtTime(.09,now);gain.gain.exponentialRampToValueAtTime(.0001,now+.13)
    oscillator.connect(gain).connect(audio.destination);oscillator.start();oscillator.stop(now+.14)
  }catch{}
}
function take(n) {
  if(sampleRun)return demoShots[n]
  const video=$('video')
  if(!usableFeed(video,liveStream))throw stalledCamera()
  if(isBlankFrame(video))throw blankCamera()
  const canvas=makeCanvas(video.videoWidth,video.videoHeight)
  const g=canvas.getContext('2d')
  if(edit.flip){g.translate(canvas.width,0);g.scale(-1,1)}
  g.drawImage(video,0,0)
  return canvas
}
$('shutter').onclick=async()=>{
  if(busy||$('shutter').disabled)return
  const ticket=runId
  busy=true
  $('cancelRun').hidden=false
  if(isMotion())return recordClip(ticket)
  const sequence=retaking>=0?[retaking]:geometry(edit,layout).rects.map((_,i)=>i).slice(photos.length)
  const batch=photos.slice()
  for (const n of sequence) {
    const frames=config.shareMode!=='off'?[]:null
    captureButtons(n)
    if(sampleRun)showSample(n)
    for(let left=config.delay;left>0;left--) {
      $('countdown').hidden=false;$('countdown').textContent=left
      tone(640)
      if(frames&&!sampleRun&&left===1){
        try{
          const end=performance.now()+1000
          await sampleLiveFrames(frames,2,9,ticket)
          await wait(Math.max(0,end-performance.now()))
        }catch(e){if(ticket===runId)cameraFailed(e);return}
      }else await wait(1000)
      if(ticket!==runId)return
    }
    $('countdown').hidden=true
    try {
      if(!sampleRun&&!await freshFrame(ticket))return
      batch[n]=take(n)
    } catch(e){if(ticket===runId)cameraFailed(e);return}
    tone(1060)
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('flash').animate([{opacity:.86},{opacity:0}],{duration:310})
    if(frames){
      try{
        if(sampleRun){
          // Sample mode never opens a camera. Its preview uses bundled artwork.
          for(let i=0;i<liveCount;i++)frames.push(liveFrame(batch[n],false,1+.045*Math.sin(i*Math.PI/liveCount)))
        }else{
          frames.push(liveFrame(batch[n]))
          await sampleLiveFrames(frames,1,6,ticket)
          if(ticket!==runId)return
        }
        liveShots.set(batch[n],frames)
      }catch(e){if(ticket===runId)cameraFailed(e);return}
    }
    if(n===sequence.at(-1))break
    // Only retain completed shots in this session. A retry resumes this batch,
    // while explicit cancellation or the idle reset clears it.
    photos=batch.slice()
    if(!frames||sampleRun)await wait(500)
    if(ticket!==runId)return
  }
  const isRetake=retaking>=0
  photos=batch;saved=''
  stopCamera()
  review()
  if(!isRetake&&(!guest||config.allowEdit))openEditor('stickers',false,null,true)
}
function refreshReview() {
  compose($('result'),photos,layout,edit,filter,sessionDate)
  const canEdit=!guest||config.allowEdit
  $('personalize').hidden=!canEdit
  $('quickFrame').hidden=!canEdit
  $('reviewColors').parentElement.hidden=!canEdit
  $('changeFrame').value=edit.frame
  $('changeDecor').value=edit.decoration
  $('print').hidden=!canPrint()||((guest||paidSession)&&submitted)
  const preferPrint=!$('print').hidden&&delivery==='print'&&!submitted
  for(const [id,primary] of [['print',preferPrint],['sharePhoto',!preferPrint]]){
    $(id).classList.toggle('primary',primary)
    $(id).classList.toggle('secondary',!primary)
  }
  sharingButtons('sharePhoto','save')
  const qrOnly=!canPrint()&&config.shareMode!=='off'
  const awaitPaidPrint=paymentsActive()&&delivery==='print'&&!submitted&&!$('print').hidden
  $('save').hidden=qrOnly||awaitPaidPrint
  $('discard').hidden=qrOnly||!!saved
  $('sharePhoto').classList.toggle('qr-action',qrOnly||submitted)
  $('saveInfo').textContent=qrOnly?'Scan with your phone to download your album.':saved?'Saved to the gallery.':canPrint()?'Printing also saves a copy.':'Photos are saved on this booth.'
  label($('save'),saved?'check':'save',saved?'Finish':'Save & finish')
  for(const b of $('filters').children)b.setAttribute('aria-pressed',String(b.dataset.filter===filter))
}
function modified(){saved='';refreshReview()}
function colors() {swatches($('reviewColors'),edit,modified)}
$('changeFrame').onchange=e=>{applyTheme(edit,Number(e.target.value));colors();modified()}
$('changeDecor').onchange=e=>{edit.decoration=e.target.value;modified()}
function review() {
  navigate('review')
  $('filters').replaceChildren()
  for(const key in looks) {
    const btn=button(key,()=>{filter=key;modified()})
    btn.dataset.filter=key
    const thumb=makeCanvas(140,102)
    crop(thumb.getContext('2d'),photos[0],0,0,140,102)
    const look=previewImage(thumb)
    look.style.filter=looks[key]
    btn.prepend(look);$('filters').append(btn)
  }
  $('retakes').replaceChildren(...photos.map((photo,i)=>{
    const b=button('',()=>capture(i))
    const thumb=makeCanvas(180,110);crop(thumb.getContext('2d'),photo,0,0,180,110)
    b.setAttribute('aria-label','Retake photo '+(i+1))
    b.append(previewImage(thumb),icon('again'));return b
  }))
  colors();refreshReview()
  if(config.shareMode!=='off'&&photos.length&&photos.every(s=>liveShots.has(s)))prepareLive(photos)
}
$('discard').onclick=()=>{
  $('confirmText').textContent=paidSession?'This ends your paid session. Ask staff if you need help.':'Unsaved photos and clips will be discarded.'
  $('confirm').showModal()
}
$('discardYes').onclick=()=>{$('confirm').close();goHome()}
async function saveCopy() {
  if(saved)return
  const uri=$('result').toDataURL('image/jpeg',.97)
  const album=config.shareMode==='off'?null:{stills:photos.map(s=>shotJPEG(s))}
  if(album&&photos.length&&photos.every(s=>liveShots.has(s))){
    const selected=photos,valid=()=>page==='review'&&photos===selected
    const status=$('transfer').open?$('qrStatus'):$('printer').open?$('printInfo'):$('save')
    const old=status.textContent
    status.textContent='Preparing live photos…'
    try{
      const ready=await prepareLive(selected)
      if(!valid())throw Error('Session ended.')
      const live={...ready,gifs:[...ready.gifs]}
      if(selected.length>1){
        // Leave extra room for the six individual loops on the largest grid.
        const share=selected.length===6 ? .18 : .22
        const limit=Math.floor((albumBudget-live.video.length-Math.ceil(uri.length*.75))*share)
        try{
          live.loop=await layoutLoop(selected,layout,edit,filter,sessionDate,valid,limit)
        }catch(e){
          if(!valid())throw e
          toast((layout==='vstrip'?'Strip':'Grid')+' GIF unavailable. Keeping the other files.')
        }
      }
      try{
        await fitLiveAlbum(live,album,uri,selected,valid)
      }catch(e){
        if(!valid()||!live.loop)throw e
        // A combined animation must never cost a guest the individual clips.
        delete live.loop
        live.gifs=[...ready.gifs]
        await fitLiveAlbum(live,album,uri,selected,valid)
        toast('The combined GIF was too large. Keeping the individual clips.')
      }
      if(!valid())throw Error('Session ended.')
      album.live=live
    }catch(e){
      if(!valid())throw e
      toast('Live clips unavailable. Saving the photos.')
    }finally{
      if(status===$('save'))label(status,'save',old)
      else if(status!==$('qrStatus')||$('qrImage').hidden)status.textContent=old
    }
  }
  if(album&&!album.live)fitAlbumPhotos(album,photos,albumBudget-Math.ceil(uri.length*.75))
  saved=await call('save',{uri,album})
  refreshReview()
}
$('save').onclick=async()=>{
  if($('save').hidden)return
  $('review').inert=true
  try {await saveCopy();await call('payComplete').catch(()=>{});goHome();toast('Saved to gallery')}
  catch(e){showError(e)}
  finally{$('review').inert=false}
}
let printing=false, testPrinting=false, openingPrint=false
function isBoothPrinter(name) {
  return !/PDF|XPS|OneNote|Fax|Generic \/ Text Only/i.test(name)
}
function preferredQueue(preference,choices){
  if(preference!=='auto')return preference
  const matches=choices.filter(name=>/SELPHY[ _-]+CP1\d00/i.test(name))
  return matches.length===1?matches[0]:''
}
async function printPreview(input,test=false,rescueTicket=null) {
  if(printing||openingPrint||$('printer').open||(guest||paidSession)&&submitted||!test&&!rescueTicket&&!canPrint())return
  openingPrint=true
  const from=page,ticket=runId,source=test?draft:edit,detail=detailName
  try {
  testPrinting=test
  activeRescueTicket=rescueTicket?.ticketId||''
  // Keep the original paid destination even when the OS removes its queue.
  // Submission still verifies it and creates a reprint claim if it is missing.
  const paidPrinter=!test&&!rescueTicket&&from==='review'&&paidSession?.delivery==='print'&&paidSession.printer
  let choices
  try{choices=paidPrinter?[paidPrinter]:await call('printers')}
  catch{
    if(ticket===runId&&page===from&&detail===detailName&&source===(test?draft:edit))
      toast('Could not check the printer right now. Please try again in a moment.')
    return
  }
  if(ticket!==runId||page!==from||detail!==detailName||source!==(test?draft:edit)||
    (test||rescueTicket?!$('settings').open:!canPrint()||!!document.querySelector('dialog[open]')))return
  const printers=choices.filter(isBoothPrinter)
  const preferred=test?draft.pickPrinter:config.pickPrinter
  const auto=paidPrinter||preferredQueue(preferred,printers)
  if(guest&&!printers.includes(auto)){
    toast('Printer error. Save your photos and ask staff for a reprint.')
    return
  }
  makeSheet(input)
  fillSelect($('destination'),[['','System print dialog'],...printers.map(p=>[p,p])])
  $('destination').value=printers.includes(auto)?auto:''
  $('copies').value=String(rescueTicket?rescueTicket.copies:delivery==='print'?selectedCopies:1)
  $('printTitle').textContent=test?'Test print':rescueTicket?'Reprint · '+rescueTicket.ticketId:'Print preview'
  $('paperHint').textContent=(input.width<input.height?'Two matching strips. ':'One landscape photo. ')+'Use 4 × 6 inch paper in portrait orientation.'
  $('printInfo').textContent=page==='review'&&!saved&&!rescueTicket?'Printing saves this photo first.':''
  $('printRescueBox').hidden=true
  $('destination').onchange()
  if(rescueTicket)$('copies').disabled=true
  $('destination').parentElement.hidden=guest||!!paidPrinter
  $('printer').showModal()
  } finally {openingPrint=false}
}
$('destination').onchange=()=>{
  const direct=!!$('destination').value
  const lockCopies=delivery==='print'&&(guest||!!paidSession)
  $('copies').disabled=lockCopies
  $('quantity').hidden=!direct||(guest&&delivery!=='print')
  label($('sendPrint'),'print',direct?'Print':'Open print dialog')
}
$('print').onclick=()=>printPreview($('result'))
$('reprint').onclick=()=>printPreview($('savedImage'))
$('printer').oncancel=e=>{if(printing)e.preventDefault()}
$('sendPrint').onclick=async()=>{
  if(printing||!$('printer').open||(guest||paidSession)&&submitted||!testPrinting&&!activeRescueTicket&&!canPrint())return
  printing=true
  const controls=all('#printer button,#printer select')
  controls.forEach(el=>el.disabled=true)
  try {
    if(page==='review'&&!testPrinting&&!activeRescueTicket)await saveCopy()
    const printer=$('destination').value
    $('printInfo').textContent='Preparing print…'
    if(!testPrinting&&!activeRescueTicket&&!canPrint())return
    const ok=await call('print',{printer,copies:printer?Number($('copies').value):1,test:testPrinting,rescueTicketId:activeRescueTicket||undefined})
    const wasRescue=!!activeRescueTicket
    activeRescueTicket=''
    $('printRescueBox').hidden=true
    $('printer').close()
    if(ok&&page==='review'&&(guest||paidSession)){submitted=true;if(config.shareMode==='off')goHome();else refreshReview()}
    if(ok&&wasRescue&&$('settings').open){refreshRescueCard();refreshBreakerHold()}
    if(ok&&testPrinting&&$('settings').open)refreshBreakerHold()
    toast(ok?'Sent to printer':'Print canceled')
  } catch(error){
    const raw=String(error.message||error).replace(/^.*?Error: /,'')
    const claim=/\[Claim code (R-[A-Z0-9]{4})\]/.exec(raw)?.[1]
    const clean=raw.replace(/\s*\[Claim code R-[A-Z0-9]{4}\]/,'')
    const friendly=paidSession&&/too many sheets are waiting/i.test(clean)
      ?'Printer is busy finishing the last order. Wait a moment and tap Print again — your payment is saved.'
      :clean
    $('printInfo').textContent=(saved?'Photo saved. ':'')+(claim?'Printer error. Show your claim code to staff.':friendly)
    if(claim){
      $('printRescueCode').textContent=claim
      const n=Number($('copies').value)||selectedCopies||1
      $('printRescueCopies').textContent=n+' cop'+(n===1?'y':'ies')
      $('printRescueBox').hidden=false
      $('rescueQrBtn').hidden=config.shareMode==='off'
    }
    if(!guest&&$('settings').open){refreshPrintHold();refreshBreakerHold();refreshRescueCard()}
  }
  finally{controls.forEach(el=>el.disabled=false);printing=false;lastActive=Date.now()}
}
$('rescueQrBtn').onclick=()=>{
  if(printing)return
  $('printer').close()
  if(page==='review'&&config.shareMode!=='off')offerDownload()
}
function dateLabel(name) {
  const d=name.slice(9,17),t=name.slice(18,24)
  return new Date(d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6)+'T'+t.slice(0,2)+':'+t.slice(2,4)+':'+t.slice(4))
    .toLocaleString([],{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})
}
let galleryTicket=0
async function gallery(start=0) {
  if(pinAccess&&!operatorActive)return
  clearPlayback()
  clearTransfer()
  const ticket=++galleryTicket
  navigate('gallery')
  $('galleryGrid').replaceChildren()
  const {names,total}=await call('list',start)
  if(ticket!==galleryTicket||page!=='gallery')return
  $('empty').hidden=total>0;galleryOffset=start
  $('pageInfo').textContent=(start+1)+'–'+(start+names.length)+' of '+total
  $('pageInfo').parentElement.hidden=total===0
  $('previous').disabled=start<=0;$('next').disabled=start+names.length>=total
  for(const name of names) {
    if(ticket!==galleryTicket||page!=='gallery')return
    const img=new Image()
    img.alt=''
    const ext=name.split('.').pop()
    const b=button((ext==='jpg'?'':ext.toUpperCase()+' · ')+dateLabel(name),async()=>{
      const original=await call('open',name)
      if(page!=='gallery'||ticket!==galleryTicket)return
      detailName=name
      $('photoDate').textContent=dateLabel(name)
      if(ext==='jpg'){
        $('savedImage').hidden=false
        $('savedImage').src=original
        await $('savedImage').decode()
        if(page!=='gallery'||ticket!==galleryTicket)return
      }else playback('savedImage','savedVideo',original,ext)
      $('shareDetail').hidden=config.shareMode==='off'
      $('reprint').hidden=!config.allowPrint||ext!=='jpg'
      navigate('detail')
    })
    b.prepend(img);$('galleryGrid').append(b)
    try{img.src=await call('thumb',name)}catch{if(ext==='jpg'){b.disabled=true;b.textContent='Unavailable'}else img.remove()}
  }
}
$('galleryBtn').onclick=()=>requirePin('gallery')
$('previous').onclick=()=>gallery(galleryOffset-24)
$('next').onclick=()=>gallery(galleryOffset+24)
$('toGallery').onclick=()=>gallery(galleryOffset)
$('galleryBack').onclick=goHome
$('folder').onclick=()=>call('folder')
$('firstSession').onclick=()=>{goHome();beginSession()}
window.addEventListener('keydown',e=>{
  if (e.repeat||printing||document.querySelector('dialog[open]'))return
  if(previewing){if(e.key==='Escape')$('endPreview').click();return}
  if(pinAccess&&(e.key==='F11'||e.ctrlKey&&e.shiftKey&&e.code==='KeyG'||e.ctrlKey&&e.code==='Comma')){
    e.preventDefault()
    if(page==='home')requirePin(e.code==='Comma'?'settings':guest?'menu':'fullscreen')
    return
  }
  if(e.ctrlKey&&e.shiftKey&&e.code==='KeyG'&&guest) {
    guest=false;config.guest=false;call('guest',false);storeConfig(config);setFull(false);navigate(page)
    if(page==='home')paintHome(config)
    if(page==='review')refreshReview()
    toast('Guest mode off');return
  }
  if(e.ctrlKey&&e.code==='Comma'&&page==='home'&&!guest){settings();return}
  if(e.key==='F11'&&!guest){e.preventDefault();setFull(!fullscreen);return}
  if(e.key==='Escape') {
    if(page==='capture')$(busy?'cancelRun':'captureBack').click()
    else if(page==='detail')$('toGallery').click()
    else if(page==='gallery')goHome()
    else if(page==='home'&&!$('changeDelivery').hidden)$('changeDelivery').click()
    else if(page==='home'&&['poster','velvet'].includes(config.artMode)&&$('poster').hidden&&$('velvet').hidden)goHome()
    else if(fullscreen&&!guest&&!pinAccess)setFull(false)
  }
  if(e.code==='Space'&&!['BUTTON','INPUT','SELECT'].includes(e.target.tagName)){
    if(page==='home'||page==='capture')e.preventDefault()
    if(page==='home'&&$('delivery').hidden)$(!$('velvet').hidden?'enter':$('poster').hidden?'start':'poster').click()
    else if(page==='capture'&&!busy)$('shutter').click()
  }
})
async function init() {
  $('app').inert=true
  try {
    const info=await call('init')
    if(info.operator!==undefined)pinAccess=info.operator
    if(pinAccess)pinRetry=pinAccess.wait?Date.now()+pinAccess.wait:0
    $('changePin').hidden=!pinAccess
    $('loginRow').hidden=!info.installed
    loginEnabled=info.login
    $('install').hidden=info.mac||info.installed
    $('installInfo').hidden=info.installed
    if(info.mac){
      $('installInfo').textContent='Drag Flashbox to Applications and launch it there to enable login options.'
      $('cameraSettings').textContent='Camera permissions'
      $('printerSettings').textContent='Printers & Scanners'
      $('driverGuide').hidden=true
    }
    $('folderPath').textContent=info.library
    fullscreen=info.fullscreen
    await Promise.all([sheetImage.decode(),document.fonts.load('700 54px Marker'),document.fonts.load('700 50px Display'),document.fonts.ready])
    demoShots=Array.from({length:6},(_,i)=>sample(i))
    await loadConfig()
    if(!pinAccess){
      guest=config.guest
      await call('guest',guest)
      if(guest)await setFull(true)
    }
  } catch(e){showError(e)}
  finally {
    goHome()
    setInterval(monitorPrinter,5000)
    document.body.classList.remove('booting')
    $('app').inert=false
    refreshPayInfo(false)
    if(pinAccess?.setup||pinAccess?.unavailable)requirePin('setup')
  }
}
for (const event of ['pointerdown','keydown','input','wheel'])window.addEventListener(event,()=>{
  lastActive=Date.now();$('idleNotice').hidden=true
},true)
function idleCheck() {
  if(pinDialog.open||operatorActive||$('payment').open||$('bypass').open)return
  const welcome=page==='home'&&!studio?.beforeCamera&&(!$('velvet').hidden||!$('poster').hidden||!delivery&&!['poster','velvet'].includes(config.artMode))
  if(!guest||busy||printing||($('printer').open&&!$('printRescueBox').hidden)||$('review').inert||$('motion').inert||welcome){
    lastActive=Date.now();return
  }
  const left=config.idleSeconds-Math.floor((Date.now()-lastActive)/1000)
  if(left<=0){
    all('dialog[open]').forEach(d=>d.close())
    goHome()
    return
  }
  if(left<=15){
    const front=all('dialog[open]').at(-1)||$('app')
    if($('idleNotice').parentElement!==front) front.append($('idleNotice'))
    $('idleNotice').hidden=false
    $('idleNotice').textContent='Reset in '+left+'s · Tap to keep going'
  }
}
setInterval(idleCheck,1000)
init()
