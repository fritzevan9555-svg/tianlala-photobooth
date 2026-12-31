'use strict'
const homeDefaults={brand:'TIANLALA',cta:'Click to Start',greeting:'Strike a',highlight:'pose!',paperColor:'#fbf8f1',textColor:'#211f1e',accent:'#db301e',artMode:'velvet',fixed:'',bgFit:'cover',background:null,startLogo:null,startColor:'#3b3b3b',markSize:51}
homeDefaults.skin='match'
const defaults={...homeDefaults,eventName:'',dateOn:true,frame:29,border:35,curve:0,logo:null,overlays:{},devices:'',pickPrinter:'auto',delay:3,stripCount:3,flip:true,sounds:true,sampleMode:false,allowEdit:true,allowPrint:true}
Object.assign(defaults,{idleSeconds:120,guest:false,shareMode:'online',adapter:'',ssid:'',duration:5,microphone:false})
Object.assign(defaults,{templates:{},stickers:{},frameArt:true,cameraHeight:0,deviceLabel:'',backupDevices:'',backupDeviceLabel:''})
applyTheme(defaults,defaults.frame)
let config={...defaults}, draft, db, previewing=false, guest=false, demoShots=[], setupStream=null, setupTicket=0
let loginEnabled=false
const formIDs=Object.keys(defaults).filter(key=>$(key) && !['logo','overlays','background'].includes(key))
const palette=['#520a10','#fff8ea','#ffd16c','#211f1e','#ffffff','#ffbed1','#c7e4fb']
function contrast(color) {
  const v=color.match(/[0-9a-f]{2}/gi).map(x=>parseInt(x,16)/255).map(x=>x<.04045?x/12.92:((x+.055)/1.055)**2.4)
  return v[0]*.2126+v[1]*.7152+v[2]*.0722>.18?'#201e1c':'#ffffff'
}
function swatches(el,config,changed) {
  el.replaceChildren()
  for(const c of palette) {
    const b=button('',()=>{config.color=c;config.ink=contrast(c);swatches(el,config,changed);changed()})
    b.style.background=c;b.style.color=contrast(c)
    b.setAttribute('aria-label','Frame '+c);b.setAttribute('aria-pressed',String(c===config.color))
    if(c===config.color)b.append(icon('check'))
    el.append(b)
  }
  const custom=document.createElement('input')
  custom.type='color'; custom.value=config.color
  custom.className='custom'+(palette.includes(config.color)?'':' chosen')
  custom.setAttribute('aria-label','Custom frame color')
  custom.oninput=()=>{config.color=custom.value;config.ink=contrast(config.color);changed()}
  custom.onchange=()=>swatches(el,config,changed)
  el.append(custom)
}
function copyConfig(c) {
  return {...c,overlays:{...c.overlays},templates:{...c.templates},stickers:structuredClone(c.stickers||{})}
}
async function decodeImage(src) {
  const im=new Image();im.src=src;await im.decode();return im
}
function serialized(c) {
  return {...c,logo:c.logo?.src||null,background:c.background?.src||null,startLogo:c.startLogo?.src||null,
    overlays:Object.fromEntries(Object.entries(c.overlays).map(([k,v])=>[k,v.src]))}
}
// Earlier releases could skip the picker and launch a recording directly.
function migrateFormat(data) {
  if(data.fixed==='gif'||data.fixed==='video')data.fixed=''
}
async function loadConfig() {
  db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('Flashbox',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('preferences')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const data=await new Promise((resolve,reject)=>{
    const req=db.transaction('preferences').objectStore('preferences').get('settings')
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
  })
  if (!data)return
  migrateFormat(data)
  // Older profiles saved the 1080p default even when only the design changed.
  // Keep explicit lower modes and any manual choice made with the new selector.
  if(!data.resolutionVersion&&data.cameraHeight===1080)data.cameraHeight=0
  if(![0,480,720,1080,1440,2160].includes(data.cameraHeight))data.cameraHeight=0
  delete data.resolutionVersion
  delete data.microphone
  delete data.duration
  for(const k of ['logo','background','startLogo']) if(data[k]) data[k]=await decodeImage(data[k])
  for(const [k,v] of Object.entries(data.overlays)) data.overlays[k]=await decodeImage(v)
  config={...defaults,...data}
}
function storeConfig(c) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('preferences','readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    tx.objectStore('preferences').put({...serialized(c),resolutionVersion:1},'settings')
  })
}
function fillSelect(el,entries) {
  el.replaceChildren(...entries.map(([value,name])=>new Option(name,value)))
}
for (const id of ['frame','changeFrame']) fillSelect($(id),themes.map((t,i)=>[i,t[0]]))
for (const id of ['decoration','changeDecor']) fillSelect($(id),decorations.map(d=>[d,d]))

function previewFrame() {
  const kind=$('previewLayout').value
  const label=templatesFor(kind).find(([id])=>id===templateFor(draft,kind))?.[1]||'Classic'
  const count=draft.stickers[kind]?.length||0
  $('paperInfo').textContent=$('previewLayout').selectedOptions[0].text+' · '+label+' · '+count+' sticker'+(count===1?'':'s')
  compose($('samplePreview'),demoShots,kind,draft,'Original',new Date())
  $('clearOverlay').hidden=!draft.overlays[kind]
  $('overlayHint').textContent=(kind==='vstrip'?'600 × 1800':'1800 × 1200')+' transparent PNG for '+$('previewLayout').selectedOptions[0].text+'. Anything opaque covers the photos.'
  $('clearBg').hidden=!draft.background
  $('clearMark').hidden=!draft.startLogo
  $('velvetFields').hidden=$('logoFields').hidden=draft.artMode!=='velvet'&&!['velvet','noir'].includes(draft.skin)
  $('removeLogo').hidden=!draft.logo
  $('reuseLogo').hidden=!draft.startLogo&&draft.brand!=='TIANLALA'
}
function fillFields() {
  $('digitalOnly').checked=!draft.allowPrint
  for(const k of formIDs) {
    const el=$(k)
    if(!el)continue
    if(el.type==='checkbox') el.checked=draft[k]
    else el.value=draft[k]
  }
  swatches($('colors'),draft,()=>{$('ink').value=draft.ink;previewFrame()})
  previewFrame()
}
let cameraTimer,scanId=0,scanning=false,rescanTimer
function stopTest() {
  setupTicket++
  clearInterval(cameraTimer)
  setupStream?.getTracks().forEach(track=>track.stop())
  setupStream=null
  $('testFeed').srcObject=null;$('testFeed').hidden=true
  $('deviceMsg').textContent=''
  $('deviceMsg').classList.remove('problem')
  $('testCamera').textContent='Test camera'
}
function testFailed(ticket,message){
  if(ticket!==setupTicket)return
  stopTest()
  call('report','Camera test failed: '+message)
  $('deviceMsg').classList.add('problem')
  $('deviceMsg').textContent=message
}
function monitorTest(ticket,v,track) {
  let then=performance.now(),last=then,frames=0
  const ended=()=>testFailed(ticket,'Camera disconnected. Reconnect it and refresh the device list.')
  track.addEventListener('ended',ended,{once:true})
  cameraTimer=setInterval(()=>{
    if(ticket!==setupTicket)return
    if(track.readyState==='ended')return ended()
    const now=performance.now(),count=deliveredFrames(v)
    if(usableFeed(v,setupStream)&&count>frames)last=now
    if(now-last>5500)return testFailed(ticket,'Video stopped arriving. Check the USB connection or close other camera apps, then retry.')
    if(track.muted){
      $('deviceMsg').textContent='Camera signal muted — check privacy shutter, HDMI input, or cable.'
      $('deviceMsg').classList.add('problem')
      return
    }
    if(isBlankFrame(v)&&now-then>=1500){
      $('deviceMsg').textContent='Picture looks blank — check lens cap, camera power, or HDMI input.'
      $('deviceMsg').classList.add('problem')
      return
    }
    if(now-then<1500||!v.videoWidth)return
    const rate=Math.round(1000*(count-frames)/(now-then))
    const w=v.videoWidth,h=v.videoHeight
    const requested=draft.cameraHeight
    const uhd=w>=3840&&h>=2160
    const below=requested===2160?!uhd:requested&&h<requested
    const note=rate<1?'Waiting for video…':rate<15?'Slow feed':below?'Below selected resolution':h<720?'Below 720p':'Live'
    const mode=w>=7680&&h>=4320?'8K · ':uhd?'4K · ':''
    $('deviceMsg').textContent=note+' · '+mode+w+' × '+h+' · '+rate+' fps · '+track.label
    $('deviceMsg').classList.toggle('problem',note!=='Live')
    frames=count;then=now
  },500)
}
async function scan() {
  const id=++scanId
  scanning=true
  checkId++
  const devices=await navigator.mediaDevices.enumerateDevices().catch(()=>[])
  const cams=devices.filter(d=>d.kind==='videoinput' && d.deviceId)
  const printers=(await call('printers').catch(()=>[])).filter(isBoothPrinter)
  if(id!==scanId)return
  scanning=false
  fillSelect($('devices'),[['','System default camera'],...cams.map((c,i)=>[c.deviceId,c.label||'Camera '+(i+1)])])
  const matchedCam=draft.devices&&cams.find(d=>d.deviceId===draft.devices)
  if (matchedCam) draft.deviceLabel=matchedCam.label||draft.deviceLabel||''
  else if (draft.devices) $('devices').add(new Option('Previous camera (unavailable)',draft.devices))
  $('devices').value=draft.devices
  fillSelect($('backupDevices'),[['','No backup camera'],...cams.map((c,i)=>[c.deviceId,c.label||'Camera '+(i+1)])])
  const matchedBackup=draft.backupDevices&&cams.find(d=>d.deviceId===draft.backupDevices)
  if (matchedBackup) draft.backupDeviceLabel=matchedBackup.label||draft.backupDeviceLabel||''
  else if (draft.backupDevices) $('backupDevices').add(new Option('Previous backup camera (unavailable)',draft.backupDevices))
  $('backupDevices').value=draft.backupDevices
  fillSelect($('pickPrinter'),[['auto','Auto · SELPHY or print dialog'],['','System print dialog'],...printers.map(n=>[n,n])])
  if(!['','auto',...printers].includes(draft.pickPrinter)) $('pickPrinter').add(new Option(draft.pickPrinter+' (unavailable)',draft.pickPrinter))
  $('pickPrinter').value=draft.pickPrinter
  if(!$('cameraTab').hidden)updatePrinter()
  if (!setupStream) $('deviceMsg').textContent=(cams.length?cams.length+' video input'+(cams.length===1?'':'s'):'Test to check camera access')+' · '+printers.length+' printer'+(printers.length===1?'':'s')+' available for direct printing'
}
function activateTab(id) {
  if(id==='sharingTab')sharingSettings()
  if(id==='paymentsTab')paymentSettingsTab()
  if(id==='cameraTab'){refreshPrintHold();refreshBreakerHold();refreshRescueCard()}
  if(id!=='cameraTab')stopTest()
  else if(!scanning)updatePrinter()
  all('.panel').forEach(el=>el.hidden=id!==el.id)
  all('[data-tab]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.tab===id)))
  document.querySelector('#options .scroll').scrollTop=0
  const foot=document.querySelector('#settings .set-foot-note')
  if(foot)foot.textContent=id==='paymentsTab'?'The payment switch saves right away.':'Tap Save settings to keep your changes.'
}
all('[data-tab]').forEach(b=>b.onclick=()=>activateTab(b.dataset.tab))
function settings() {
  if(guest||previewing||pinAccess&&!operatorActive)return
  draft=copyConfig(config)
  $('onLogin').checked=loginEnabled
  $('guest').checked=false
  $('previewLayout').value=isMotion()?'strip':layout
  activateTab('styleTab');fillFields();$('settings').showModal()
  call('space').then(n=>$('diskSpace').textContent=(n/1073741824).toFixed(1)+' GB free').catch(()=>{$('diskSpace').textContent='Storage status unavailable'})
  scan()
}
$('settings').onclose=()=>{
  clearTimeout(rescanTimer)
  stopTest()
  if(operatorActive&&!previewing&&!$('settings').open)goHome()
}
$('settingsBtn').onclick=()=>requirePin('settings')
$('options').oninput=e=>{
  const el=e.target,k=el.id
  if(el.closest('#driverGuide'))return
  if(k==='digitalOnly')draft.allowPrint=!el.checked
  if (formIDs.includes(k)) {
    draft[k]=el.type==='checkbox'?el.checked:typeof defaults[k]==='number'?Number(el.value):el.value
    if(k==='devices'){
      const opt=el.selectedOptions[0]?.text||''
      draft.deviceLabel=el.value&&!opt.includes('(unavailable)')?opt:''
      stopTest()
    }
    if(k==='backupDevices'){
      const opt=el.selectedOptions[0]?.text||''
      draft.backupDeviceLabel=el.value&&!opt.includes('(unavailable)')?opt:''
    }
    if(k==='cameraHeight')stopTest()
    if(k==='frame') {applyTheme(draft,Number(el.value));fillFields()}
    if(k==='flip')$('testFeed').style.transform=draft.flip?'scaleX(-1)':'none'
  }
  if(el.type!=='file') previewFrame()
}
$('options').onsubmit=async e=>{
  e.preventDefault()
  if((!draft.allowPrint||draft.fixed==='vstrip'||paymentsActive())&&draft.shareMode==='off'){
    activateTab('sharingTab')
    $('shareMode').focus()
    toast(paymentsActive()?'Choose a QR sharing mode while payments are enabled.':draft.fixed==='vstrip'?'Choose a QR sharing mode for Strip (digital only).':'Choose a QR sharing mode for Digital only.')
    return
  }
  if (draft.artMode==='poster' && !draft.background) {
    activateTab('startTab');toast('Choose a background image for your poster.');return
  }
  draft.eventName=draft.eventName.trim()
  if(!draft.cta.trim())draft.cta='Start session'
  $('saveSettings').disabled=true
  try {
    if(!$('loginRow').hidden&&$('onLogin').checked!==loginEnabled) {
      loginEnabled=await call('login',$('onLogin').checked)
      if(loginEnabled!==$('onLogin').checked)throw Error('Check your system login settings.')
    }
    await storeConfig(draft)
    config=copyConfig(draft)
    if(pinAccess)await chooseKiosk(config.guest)
    else {
      guest=config.guest
      await call('guest',guest)
      if(guest)await setFull(true)
    }
    $('settings').close()
    goHome()
    toast(guest?'Settings saved · Fullscreen locked':'Settings saved')
  } finally { $('saveSettings').disabled=false }
}
$('previewHome').onclick=$('previewFormats').onclick=e=>{
  if(draft.artMode==='poster'&&!draft.background){toast('Choose a poster image first.');return}
  previewing=true;$('settings').close()
  const formatPreview=e.currentTarget.id==='previewFormats'
  paintHome(formatPreview?{...draft,fixed:''}:draft,formatPreview)
  $('endPreview').hidden=false
  $('home').inert=true;document.querySelector('header').inert=true
}
$('endPreview').onclick=()=>{
  previewing=false;$('endPreview').hidden=true
  $('home').inert=false;document.querySelector('header').inert=false
  paintHome(config);$('settings').showModal()
}
$('resetHome').onclick=()=>{Object.assign(draft,homeDefaults);fillFields()}
$('rescan').onclick=async()=>{clearTimeout(rescanTimer);stopTest();await scan()}
navigator.mediaDevices?.addEventListener('devicechange',()=>{
  if(!draft||!$('settings').open||$('cameraTab').hidden||setupStream)return
  clearTimeout(rescanTimer)
  rescanTimer=setTimeout(()=>{if($('settings').open&&!$('cameraTab').hidden&&!setupStream)scan()},500)
})
$('testCamera').onclick=async()=>{
  if(setupStream||$('testCamera').textContent==='Stop test') {stopTest();return}
  const ticket=++setupTicket
  $('testCamera').textContent='Stop test'
  $('deviceMsg').classList.remove('problem')
  $('deviceMsg').textContent='Opening camera…'
  try {
    const targetDevice=draft.devices?await resolveCameraDevice(draft.devices,draft.deviceLabel):''
    if(ticket!==setupTicket)return
    const stream=await openCamera(targetDevice,false,draft.cameraHeight)
    if(ticket!==setupTicket) {stream.getTracks().forEach(t=>t.stop());return}
    setupStream=stream
    const v=$('testFeed')
    v.srcObject=stream;v.hidden=false;v.style.transform=draft.flip?'scaleX(-1)':'none'
    monitorTest(ticket,v,stream.getVideoTracks()[0])
    await v.play()
    if(ticket!==setupTicket)return
    cameraFailStreak=0
    $('deviceMsg').textContent=stream.getVideoTracks()[0].label+' · Measuring video…'
    await scan()
  } catch(error) {testFailed(ticket,cameraMessage(error))}
}
$('testPrint').onclick=async()=>{
  stopTest()
  const canvas=makeCanvas(1,1)
  compose(canvas,demoShots,'strip',draft,'Original',new Date())
  await printPreview(canvas,true)
}
for(const id of ['cameraSettings','printerSettings','updates','canonDriver'])$(id).onclick=()=>call('support',id)
$('install').onclick=async()=>{
  $('install').disabled=true
  try{$('installInfo').textContent=await call('install')}
  finally{$('install').disabled=false}
}
$('licenses').onclick=async()=>{
  $('legal').querySelector('pre').textContent=await call('licenses')
  $('legal').showModal()
}
function artwork(trigger,input,remove,field,max) {
  $(trigger).onclick=()=>$(input).click()
  $(remove).onclick=()=>{
    if(field==='overlay')delete draft.overlays[$('previewLayout').value]
    else draft[field]=null
    previewFrame()
  }
  $(input).onchange=async e=>{
    const file=e.target.files[0], kind=$('previewLayout').value
    e.target.value=''
    if(!file)return
    if(file.size>10*1024*1024 || !(field==='overlay'?file.type==='image/png':/^image\/(png|jpeg|webp)$/.test(file.type))) {
      toast('Select a supported image up to 10 MB.');return
    }
    const url=URL.createObjectURL(file)
    try {
      const im=await decodeImage(url)
      const scale=Math.min(1,max/Math.max(im.width,im.height))
      const surface=makeCanvas(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)))
      surface.getContext('2d').drawImage(im,0,0,surface.width,surface.height)
      const image=await decodeImage(field==='background'?surface.toDataURL('image/webp',.95):surface.toDataURL())
      if(field==='overlay')draft.overlays[kind]=image
      else draft[field]=image
      previewFrame();toast('Artwork loaded')
    } catch{toast('The image could not be loaded. Try a smaller image.')}
    finally{URL.revokeObjectURL(url)}
  }
}
artwork('upload','logoFile','removeLogo','logo',800)
$('reuseLogo').onclick=async()=>{
  const target=draft
  const image=target.startLogo||await decodeImage('tianlala.svg')
  const w=target.startLogo?image.width:968,h=target.startLogo?image.height:226
  const surface=makeCanvas(w,h)
  surface.getContext('2d').drawImage(image,0,0,w,h)
  target.logo=await decodeImage(surface.toDataURL())
  if(draft===target)previewFrame()
}
artwork('bgBtn','bgFile','clearBg','background',3840)
artwork('startMarkBtn','startMarkFile','clearMark','startLogo',2200)
artwork('overlayBtn','overlayFile','clearOverlay','overlay',2200)
$('logs').onclick=()=>call('logs')
let directory, checkId=0, pageStart=0
const perPage=125
let holdRequest=0
async function refreshPrintHold(){
  const request=++holdRequest
  try{
    const record=await call('pendingPrint')
    if(request!==holdRequest)return
    $('printHold').hidden=!record
    if(!record)return
    const time=record.started?' at '+new Date(record.started).toLocaleString():''
    $('holdReason').textContent='Printing paused. Check the output and print queue for '+(record.printer||'the last print')+time+'.'
    $('resolvePrint').disabled=false
    $('resolvePrint').onclick=async()=>{
      $('resolvePrint').disabled=true
      try{
        if(await call('resolvePrint',record.id)){
          toast('Printing resumed. No copy was resent.')
          await refreshPrintHold()
          updatePrinter()
        }
      }catch(e){$('holdReason').textContent=e.message.replace(/^.*?Error: /,'')}
      finally{$('resolvePrint').disabled=false}
    }
  }catch(e){if(request===holdRequest)showError(e)}
}
async function updatePrinter() {
  const id=++checkId
  const p=$('pickPrinter')
  const printer=preferredQueue(p.value,[...p.options].map(o=>o.value))
  const output=$('printerHealth'),hardware=$('cameraHardware')
  $('paperSize').textContent=''
  output.classList.remove('problem')
  hardware.classList.remove('problem')
  output.textContent='Checking print settings…'
  hardware.textContent='Checking camera drivers…'
  try {
    const report=await call('preflight',printer||'')
    if(id!==checkId)return
    const cams=report.cameras
    hardware.textContent=cams?.length?cams.map(c=>c.name+' · '+(c.uvc?'USB video · ':'')+c.status).join('\n'):
      'Use Test camera to check the selected input. Virtual cameras may only appear in the input list.'
    hardware.classList.toggle('problem',!!cams?.some(c=>c.status!=='OK'))
    if(!printer){output.textContent='Select a physical printer to check the paper settings.';return}
    const {driver,jobs,paper,warnings}=report
    $('paperSize').textContent=paper||printer
    const info=[driver,Number.isInteger(jobs)?jobs+' job'+(jobs===1?'':'s')+' waiting':''].filter(Boolean).join(' · ')
    output.textContent=[info,...(warnings.length?warnings:['Run a test print to check margins and color.'])].filter(Boolean).join('\n')
    output.classList.toggle('problem',warnings.length>0)
  } catch{
    if(id!==checkId)return
    output.textContent='Could not check this printer. Review your printer settings.'
    hardware.textContent='Camera driver check unavailable. Use Test camera to verify video.'
  }
}
$('pickPrinter').onchange=updatePrinter
function guide() {
  const choice=directory?.[Number($('foundModels').value)]
  $('modelSource').textContent=choice?choice.route+' · '+choice.source:''
  $('setupGuide').textContent=choice?.help || 'No result. Try a shorter model name or clear a filter.'
  $('modelSite').disabled=!choice
}
const modelKey=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
function searchModels(offset=0) {
  if(!directory)return
  const brand=$('modelBrand').value,route=$('modelRoute').value
  const terms=$('modelSearch').value.toLowerCase().replace(/\b(pixma|pixus|maxify|ecotank)\b/g,' ').split(/\s+/).map(modelKey).filter(Boolean)
  const results=directory.filter(d=>(!brand||d.brand===brand)&&(!route||d.route===route)&&terms.every(term=>d.key.includes(term)))
  const n=results.length
  pageStart=offset<n?Math.max(0,offset):0
  const end=Math.min(n,pageStart+perPage)
  const entries=results.slice(pageStart,end).map(d=>[d.id,d.type+' · '+d.model])
  fillSelect($('foundModels'),n?entries:[['-1','No match']])
  $('modelCount').textContent=(n>perPage?(pageStart+1)+'–'+end+' of ':'')+n.toLocaleString('en-US')+(n===1?' model':' models')
  $('modelPrev').hidden=$('modelNext').hidden=n<=perPage
  $('modelPrev').disabled=!pageStart
  $('modelNext').disabled=end===n
  guide()
}
function modelBrands(){
  const route=$('modelRoute').value
  const brands=[...new Set(directory.filter(d=>!route||d.route===route).map(d=>d.brand))].sort()
  const last=$('modelBrand').value
  fillSelect($('modelBrand'),[['','All brands'],...brands.map(x=>[x,x])])
  if(brands.includes(last))$('modelBrand').value=last
}
$('driverGuide').ontoggle=async()=>{
  if(!$('driverGuide').open)return
  if(!directory){
    try{
      const entries=await call('guide')
      directory=entries.map((d,id)=>({...d,id,key:modelKey(d.type+' '+d.model)+' '+modelKey(d.route)+' '+modelKey(d.model.replace(/\b(PIXMA|PIXUS|MAXIFY|SmartCam|HD Pro Webcam|HD Webcam|Webcam)\b/gi,''))}))
      const routes=[...new Set(directory.map(d=>d.route))]
      fillSelect($('modelRoute'),[['','All types'],...routes.map(x=>[x,x])])
      modelBrands()
    }catch{$('setupGuide').textContent='Could not open the model index. Close and reopen to retry.';return}
  }
  searchModels()
}
$('modelRoute').onchange=()=>{if(directory){modelBrands();searchModels()}}
$('modelBrand').onchange=()=>searchModels()
$('modelPrev').onclick=()=>searchModels(pageStart-perPage)
$('modelNext').onclick=()=>searchModels(pageStart+perPage)
$('foundModels').onchange=guide
$('modelSearch').oninput=()=>searchModels()
$('modelSearch').onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
$('modelSite').onclick=()=>call('support',Number($('foundModels').value))
async function refreshBreakerHold(){
  try{
    const status=await call('breakerStatus')
    printBreaker=status&&typeof status==='object'?status:{tripped:false,reason:''}
    $('breakerHold').hidden=!printBreaker.tripped
    if(!printBreaker.tripped)return
    $('breakerReason').textContent='Paused after 2 failed prints ('+(printBreaker.reason||'printer error')+'). Guests can still buy Digital only. Fix the printer, then run a Test print or use Resume to check it again.'
    $('resetBreaker').onclick=async()=>{
      $('resetBreaker').disabled=true
      try{
        const printer=preferredQueue($('pickPrinter').value,(await call('printers')).filter(isBoothPrinter))
        await call('breakerReset',{printer})
        printBreaker={tripped:false,reason:''}
        $('breakerHold').hidden=true
        toast('Print + QR resumed')
      }catch(e){$('breakerReason').textContent=e.message.replace(/^.*?Error: /,'')}
      finally{$('resetBreaker').disabled=false}
    }
  }catch{}
}
async function refreshRescueCard(){
  try{
    const allItems=await call('rescueList')
    const open=(Array.isArray(allItems)?allItems:[]).filter(t=>t.status==='open')
    $('rescueCard').hidden=!open.length
    const host=$('rescueList')
    host.replaceChildren()
    for(const item of open){
      const row=document.createElement('div');row.className='rescue-row'
      const info=document.createElement('div')
      const title=document.createElement('strong');title.textContent=item.ticketId+' · '+item.copies+' cop'+(item.copies===1?'y':'ies')
      const sub=document.createElement('small');sub.textContent=new Date(item.createdAt||Date.now()).toLocaleString()+' · '+item.reason
      info.append(title,sub)
      const actions=document.createElement('div');actions.className='rescue-actions'
      if(item.savedFile){
        actions.append(button('Reprint',async()=>{
          try{
            const img=await decodeImage(await call('open',item.savedFile))
            await printPreview(img,false,item)
          }catch(e){showError(e)}
        },'secondary'))
      }
      actions.append(button('Mark refunded',async()=>{
        try{await call('rescueResolve',{ticketId:item.ticketId,status:'refunded'});await refreshRescueCard()}
        catch(e){showError(e)}
      },'plain'))
      row.append(info,actions)
      host.append(row)
    }
  }catch{}
}
const localKeys=['devices','deviceLabel','backupDevices','backupDeviceLabel','cameraHeight','pickPrinter','guest','sampleMode','allowPrint','shareMode','adapter','ssid','microphone']
function designPayload(c) {
  const data=serialized(c)
  for (const key of localKeys)delete data[key]
  return JSON.stringify({format:'Flashbox-1',design:data})
}
async function parseDesign(text,local) {
  const {format,design}=JSON.parse(text)
  if(format!=='Flashbox-1'||!design||typeof design!=='object')throw Error('Choose a Flashbox design file.')
  migrateFormat(design)
  const data=copyConfig(defaults)
  function invalid(field) {throw Error('Check the design file. Invalid '+field+'.')}
  for(const [k,v] of Object.entries(defaults)) {
    if(localKeys.includes(k)) {data[k]=local[k];continue}
    if(['overlays','background','logo','startLogo','templates','stickers'].includes(k))continue
    const input=design[k],el=$(k)
    if(k==='duration'||(['skin','frameArt'].includes(k)&&input===undefined))continue
    if(typeof input!==typeof v)invalid(k)
    if(typeof input==='number'&&!Number.isInteger(input))invalid(k)
    if(el?.tagName==='SELECT'&&![...el.options].some(o=>o.value===String(input)))invalid(k)
    if(el?.type==='range'&&(input<Number(el.min)||input>Number(el.max)))invalid(k)
    if(el?.type==='text'&&input.length>el.maxLength)invalid(k)
    if((el?.type==='color'||k==='color')&&!/^#[a-f0-9]{6}$/i.test(input))invalid(k)
    data[k]=input
  }
  async function artwork(uri) {
    if(typeof uri!=='string'||!/^data:image\/(webp|png);base64,/.test(uri)||uri.length>24*1024*1024)invalid('image')
    const image=await decodeImage(uri)
    if(Math.max(image.width,image.height)>3840) invalid('image size')
    return image
  }
  for(const k of ['background','logo','startLogo'])if(design[k])data[k]=await artwork(design[k])
  for(const kind of ['strip','grid','single','vstrip']){
    const template=design.templates?.[kind]??'classic'
    if(!templatesFor(kind).some(([id])=>template===id))invalid('template')
    data.templates[kind]=template
    const items=design.stickers?.[kind]??[]
    if(!Array.isArray(items)||items.length>maxStickers)invalid('stickers')
    data.stickers[kind]=items.map(s=>{
      if(!s||!Number.isInteger(s.id)||!stickerNames[s.id]||![s.x,s.y,s.size,s.angle].every(Number.isFinite)||
        s.x<0||s.x>1||s.y<0||s.y>1||s.size<.08||s.size>.6||Math.abs(s.angle)>360)invalid('sticker')
      return {id:s.id,x:s.x,y:s.y,size:s.size,angle:s.angle}
    })
  }
  for(const k of ['strip','grid','single','vstrip'])if(design.overlays?.[k])data.overlays[k]=await artwork(design.overlays[k])
  if(data.artMode==='poster'&&!data.background)invalid('poster')
  return data
}
$('designSave').onclick=async()=>{
  if(await call('export',designPayload(draft)))toast('Design exported')
}
$('designOpen').onclick=()=>$('designFile').click()
$('designFile').onchange=async e=>{
  const f=e.target.files[0]
  e.target.value=''
  if(!f)return
  if(f.size>48*1024*1024){toast('The design file is too large.');return}
  const current=draft
  try{
    const imported=await parseDesign(await f.text(),current)
    if(draft!==current||!$('settings').open)return
    draft=imported;fillFields();activateTab('styleTab')
    toast('Design loaded. Save settings to apply.')
  }catch{toast('Could not import this design. Choose a Flashbox design file.')}
}
