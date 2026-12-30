'use strict'
let recorderTask,clip,playbackUrl,detailName
const movieTypes={mp4:'video/mp4',webm:'video/webm',gif:'image/gif'}
function isMotion(){return layout==='gif'||layout==='video'}
function clipLabel(c){return layout==='gif'?'3s looping GIF':c.duration+'s video'+(c.microphone&&!c.sampleMode?' with audio':'')}
function cancelRecording(){recorderTask?.abort();recorderTask=null}
function drawClip(surface,g,elapsed){
  if(sampleRun)showSample(Math.floor(elapsed/500)%6)
  const feed=sampleRun?$('demo'):$('video')
  if(!sampleRun&&!usableFeed(feed,liveStream))throw stalledCamera()
  const w=surface.width,h=surface.height
  g.save()
  if(edit.flip&&!sampleRun){g.translate(w,0);g.scale(-1,1)}
  crop(g,feed,0,0,w,h)
  g.restore()
  const inset=w*.032
  if(edit.logo||edit.eventName){
    g.save()
    g.shadowColor='#000c';g.shadowBlur=w*.008;g.shadowOffsetY=w*.002
    if(edit.logo) {
      const scale=Math.min(w*.22/edit.logo.width,h*.12/edit.logo.height)
      const lw=edit.logo.width*scale,lh=edit.logo.height*scale
      g.drawImage(edit.logo,w-lw-inset,h-lh-inset,lw,lh)
    }
    if(edit.eventName){
      g.font='700 '+w*.038+'px '+edit.lettering+', sans-serif'
      g.fillStyle='white'
      g.fillText(edit.eventName,inset,h-inset,w*(edit.logo ? 0.68 : 0.92))
    }
    g.restore()
  }
}
function videoSession(surface,signal,seconds=edit?.duration||5,audio=true) {
  const stream=surface.captureStream(24)
  const mic=audio&&liveStream?.getAudioTracks()[0]
  if(mic)stream.addTrack(mic)
  const chunks=[]
  const types=mic?['video/mp4;codecs=avc1.42001f,mp4a.40.2','video/webm;codecs=vp8,opus']:['video/mp4;codecs=avc1.42001f','video/webm;codecs=vp8']
  let finish
  const done=new Promise((resolve,reject)=>{
    const stop=()=>{if(recording&&recording.state!=='inactive')recording.stop()}
    let recording,watchdog
    function cleanup(){
      clearTimeout(watchdog)
      signal.removeEventListener('abort',cancel)
      for(const track of stream.getVideoTracks())track.stop()
    }
    const cancel=()=>{stop();cleanup();reject(Error('Recording canceled.'))}
    try{
      const mimeType=types.find(t=>MediaRecorder.isTypeSupported(t))
      if(!mimeType)throw Error('This booth cannot encode video.')
      recording=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3200000,audioBitsPerSecond:128000})
      recording.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
      recording.onerror=()=>{cleanup();reject(Error('Video encoding failed. Please try again.'))}
      recording.onstop=()=>{
        cleanup()
        if(!chunks.length)return reject(Error('No video was recorded.'))
        resolve({blob:new Blob(chunks,{type:mimeType}),ext:mimeType.startsWith('video/mp4')?'mp4':'webm'})
      }
      signal.addEventListener('abort',cancel,{once:true})
      recording.start()
      watchdog=setTimeout(()=>{stop();cleanup();reject(Error('Recording timed out. Please try again.'))},(seconds+8)*1000)
      finish=stop
    }catch(e){cleanup();reject(e)}
  })
  done.catch(()=>{})
  return {finish:()=>finish?.(),done}
}
function shotJPEG(image,limit=Infinity,quality=.94){
  const scale=Math.min(1,limit/Math.max(image.width,image.height))
  // The captured canvas is already at sensor output size, including mirroring.
  // Reuse it for full-size exports instead of allocating a second 4K canvas.
  if(scale===1&&image instanceof HTMLCanvasElement)return image.toDataURL('image/jpeg',quality)
  const canvas=makeCanvas(Math.round(image.width*scale),Math.round(image.height*scale))
  const g=canvas.getContext('2d')
  g.imageSmoothingQuality='high'
  g.drawImage(image,0,0,canvas.width,canvas.height)
  return canvas.toDataURL('image/jpeg',quality)
}
// Keep only the short burst belonging to each accepted still. A retake
// replaces that canvas and its burst together, including during a retry.
let liveShots=new WeakMap()
const liveCount=15,frameMs=100,gifWidth=960
// Includes headroom for up to fifteen ZIP entries and the encrypted envelope.
const albumBudget=16*1024*1024-2048
let gifSession=new AbortController()
let preparedLive=null
function resetPreparation(){
  gifSession.abort()
  gifSession=new AbortController()
  preparedLive=null
}
function prepareLive(shots){
  if(preparedLive?.shots===shots)return preparedLive.job
  // Only the bursts are immutable. Compose the guest's final edits at save.
  const job=makeLiveAlbum(shots,()=>page==='review'&&photos===shots)
  preparedLive={shots,job}
  job.catch(()=>{if(preparedLive?.job===job)preparedLive=null})
  return job
}
function encodeLoop(photos,width=gifWidth,maxBytes=albumBudget,signal=gifSession.signal,shape='photo'){
  return new Promise((resolve,reject)=>{
    if(signal.aborted||maxBytes<=0)return reject(Error('GIF unavailable.'))
    const worker=new Worker('gif-worker.js')
    const timeout=setTimeout(()=>finish(null,'GIF encoding timed out.'),20000)
    const cancel=()=>finish(null,'Session ended.')
    function finish(bytes,message){
      clearTimeout(timeout)
      worker.terminate()
      signal.removeEventListener('abort',cancel)
      if(message)reject(Error(message))
      else resolve(bytes)
    }
    signal.addEventListener('abort',cancel,{once:true})
    worker.onmessage=({data})=>finish(data,data.error)
    worker.onerror=e=>finish(null,e.message||'GIF encoding failed.')
    try{worker.postMessage({photos,width,maxBytes,shape})}
    catch(e){finish(null,e.message)}
  })
}
function liveFrame(source,mirror=false,scale=1){
  const canvas=makeCanvas(1280,720),g=canvas.getContext('2d',{alpha:false})
  g.imageSmoothingQuality='high'
  if(mirror){g.translate(canvas.width,0);g.scale(-1,1)}
  g.translate(canvas.width/2,canvas.height/2)
  g.scale(scale,scale)
  crop(g,source,-640,-360,1280,720)
  return canvas.toDataURL('image/jpeg',.94)
}
async function sampleLiveFrames(frames,first,last,ticket){
  const startAt=performance.now(),feed=$('video')
  let previous=deliveredFrames(feed)
  for(let i=first;i<=last;i++){
    await wait(Math.max(0,startAt+i*frameMs-performance.now()))
    if(ticket!==runId)return
    // Count delivery since the previous sample. Slow cameras can catch up
    // without duplicating a stale frame or borrowing a later guest's video.
    if(!await freshFrame(ticket,1600,previous)||ticket!==runId)return
    previous=deliveredFrames(feed)
    frames.push(liveFrame(feed,edit.flip))
  }
}
function encodeVideo(bursts,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(Error('Session ended.'))
    const worker=new Worker('video-worker.js')
    function finish(bytes){
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      if(bytes?.length)resolve({video:bytes,format:'mp4'})
      else reject(Error('Video encoder unavailable.'))
    }
    const cancel=()=>finish(null)
    const timer=setTimeout(cancel,8000)
    signal.addEventListener('abort',cancel,{once:true})
    worker.onmessage=e=>finish(e.data)
    worker.onerror=e=>{e.preventDefault();cancel()}
    try{worker.postMessage({bursts,frameMs})}catch{cancel()}
  })
}
async function makeLiveAlbum(shots,valid){
  const bursts=shots.map(s=>liveShots.get(s))
  if(bursts.some(b=>b?.length!==liveCount))throw Error('Live capture is incomplete.')
  const abort=new AbortController()
  const signal=AbortSignal.any([abort.signal,gifSession.signal])
  const gifs=[]
  let next=0
  const encodeGifs=async()=>{
    while(next<bursts.length){
      if(!valid()||signal.aborted)throw Error('Session ended.')
      const i=next++
      gifs[i]=await encodeLoop(bursts[i],gifWidth,albumBudget,signal)
    }
  }
  try{
    const video=encodeVideo(bursts,signal).catch(()=>{
      if(signal.aborted||!valid())throw Error('Session ended.')
      return recordBursts(bursts,valid,signal)
    })
    // Limit simultaneous full-size GIF buffers on small booth PCs.
    const parallel=navigator.hardwareConcurrency>=6&&navigator.deviceMemory>=8
    const [file]=await Promise.all([video,encodeGifs(),parallel&&encodeGifs()])
    return {...file,gifs}
  }finally{abort.abort()}
}
async function recordBursts(bursts,valid,signal){
  const canvas=makeCanvas(1280,720)
  const g=canvas.getContext('2d',{alpha:false})
  let video,deadline
  for(const burst of bursts){
    for(const uri of burst){
      const image=await decodeImage(uri)
      if(deadline)await wait(Math.max(0,deadline-performance.now()))
      if(signal.aborted||!valid())throw Error('Session ended.')
      if(!video){
        video=videoSession(canvas,signal,bursts.length*liveCount/10,false)
        deadline=performance.now()
      }
      g.drawImage(image,0,0,1280,720)
      deadline+=frameMs
    }
  }
  await wait(Math.max(0,deadline-performance.now()))
  video.finish()
  const file=await video.done
  return {video:new Uint8Array(await file.blob.arrayBuffer()),format:file.ext}
}
function fitAlbumPhotos(album,shots,bytes){
  // Give small JPEGs their actual size and share the remaining space between
  // the larger ones. Try native dimensions first, even in a four-shot album.
  const order=album.stills.map((_,i)=>i).sort((i,j)=>album.stills[i].length-album.stills[j].length)
  const needed=album.stills.reduce((n,s)=>n+Math.ceil(s.length*.75),0)
  if(needed<=bytes&&album.stills.every(s=>s.length<=14e6))return
  for(const [n,i] of order.entries()){
    const target=Math.min(14e6,Math.floor(bytes/(order.length-n)/.75))
    let best=album.stills[i]
    for(const [limit,q] of [[Infinity,.85],[Infinity,.72],[Infinity,.60],[3840,.78],[3072,.80],[2560,.80],[2048,.80],[1600,.76],[1280,.72],[960,.70],[640,.65]]){
      if(best.length<=target)break
      if(limit!==Infinity&&Math.max(shots[i].width,shots[i].height)<=limit)continue
      const compact=shotJPEG(shots[i],limit,q)
      if(compact.length<best.length)best=compact
    }
    album.stills[i]=best
    bytes-=Math.ceil(best.length*.75)
  }
}
// Match all accepted bursts by shutter time. Render the final design
// only at save, so edits made after the background clips started are included.
async function layoutLoop(shots,kind,design,look,date,valid,maxBytes){
  const bursts=shots.map(s=>liveShots.get(s)),signal=gifSession.signal
  const portrait=kind==='vstrip'
  const frames=[],sheet=makeCanvas(1,1),width=portrait?432:960
  for(let i=0;i<liveCount;i++){
    const frame=await Promise.all(bursts.map(b=>decodeImage(b[i])))
    if(signal.aborted||!valid())throw Error('Session ended.')
    compose(sheet,frame,kind,design,look,date)
    frames.push(shotJPEG(sheet,portrait?width*3:width,.95))
  }
  return encodeLoop(frames,width,maxBytes,signal,portrait?'portrait':'grid')
}
async function fitLiveAlbum(live,album,uri,shots,valid){
  const total=live.gifs.reduce((sum,bytes)=>sum+bytes.length,0)
  const remaining=albumBudget-live.video.length-Math.ceil(uri.length*.75)-(live.loop?.length||0)
  const available=()=>remaining-album.stills.reduce((n,s)=>n+Math.ceil(s.length*.75),0)
  // Keep space for both stills and GIFs in 6-shot albums so the photo budget never goes negative.
  const reserve=Math.max(0,Math.min(total,shots.length*2100000,Math.floor(remaining*.72)))
  fitAlbumPhotos(album,shots,Math.max(0,remaining-reserve))
  if(total<=available())return
  // Keep small loops intact and share unused space among longer encodings.
  const order=live.gifs.map((g,i)=>i).sort((a,b)=>live.gifs[a].length-live.gifs[b].length)
  let room=available()
  for(const [n,i] of order.entries()){
    if(!valid())throw Error('Session ended.')
    const limit=Math.floor(room/(order.length-n))
    const size=live.gifs[i].length
    if(size>limit){
      const width=Math.max(320,16*Math.floor(gifWidth/16*Math.sqrt(Math.max(0,limit)/size)*.95))
      live.gifs[i]=await encodeLoop(liveShots.get(shots[i]),width,limit)
    }
    room-=live.gifs[i].length
  }
}
function makeMotionAlbum(shots){
  const sheet=makeCanvas(1,1)
  const frames=Array.from({length:6},(_,i)=>shots[i%shots.length])
  compose(sheet,frames,'strip',edit,'Original',sessionDate)
  return {stills:shots.map(s=>shotJPEG(s)),booth:sheet.toDataURL('image/jpeg',.97)}
}
async function recap(stills,valid,existingBytes){
  const shots=await Promise.all(stills.map(decodeImage))
  if(!valid())throw Error('Canceled.')
  const canvas=makeCanvas(1280,720)
  const g=canvas.getContext('2d',{alpha:false})
  const abort=new AbortController(),video=videoSession(canvas,abort.signal,3,false)
  const frames=[],begin=performance.now()
  try{
    for(let i=0;i<30;i++){
      if(!valid())throw Error('Canceled.')
      const phase=i*shots.length/30,shot=shots[Math.floor(phase)]
      const zoom=1+.06*(phase%1)
      g.save()
      g.translate(640,360);g.scale(zoom,zoom)
      crop(g,shot,-640,-360,1280,720)
      g.restore()
      frames.push(canvas.toDataURL('image/jpeg',.94))
      await wait(Math.max(1,begin+(i+1)*100-performance.now()))
    }
    video.finish()
    if(!valid())throw Error('Canceled.')
    const file=await video.done
    if(!valid())throw Error('Canceled.')
    const gif=await encodeLoop(frames,gifWidth,albumBudget-existingBytes-file.blob.size)
    return {gif,video:new Uint8Array(await file.blob.arrayBuffer()),format:file.ext}
  }finally{abort.abort()}
}
async function recordClip(ticket){
  const gif=layout==='gif'
  captureButtons()
  for(let n=config.delay;n>0;n--){
    $('countdown').hidden=false;$('countdown').textContent=n
    tone(640)
    await wait(1000)
    if(ticket!==runId)return
  }
  $('countdown').hidden=true
  const session=new AbortController()
  recorderTask=session
  try{
    if(!sampleRun&&!await freshFrame(ticket))return
    const surface=makeCanvas(1280,720)
    const g=surface.getContext('2d',{alpha:false,willReadFrequently:gif})
    const frames=[],durationMs=gif?3000:edit.duration*1000
    const extras=config.shareMode!=='off'
    const shots=[]
    const recording=!gif||extras?videoSession(surface,session.signal,gif?3:edit.duration,!gif):null
    const begin=performance.now()
    let next=0
    do{
      const elapsed=performance.now()-begin
      $('captureTitle').textContent='Recording · '+Math.max(1,Math.ceil((durationMs-elapsed)/1000))+'s'
      drawClip(surface,g,elapsed)
      if(gif)frames.push(surface.toDataURL('image/jpeg',.94))
      if(extras){
        if(!gif&&frames.length<30&&elapsed>=frames.length*durationMs/30){
          frames.push(surface.toDataURL('image/jpeg',.94))
        }
        if(shots.length<edit.stripCount&&elapsed>=durationMs*(shots.length+.2)/edit.stripCount){
          const shot=makeCanvas(surface.width,surface.height)
          shot.getContext('2d').drawImage(surface,0,0)
          shots.push(shot)
        }
      }
      next=gif?frames.length*100:Math.max(next+1000/24,elapsed+10)
      await wait(Math.max(1,begin+next-performance.now()))
      if(ticket!==runId)return
    }while(gif?frames.length<30:performance.now()-begin<durationMs)
    $('captureTitle').textContent=gif?'Making your GIF…':'Finishing video…'
    recording?.finish()
    const poster=makeCanvas(480,270)
    poster.getContext('2d').drawImage(surface,0,0,480,270)
    if(extras){
      while(shots.length<edit.stripCount)shots.push(surface)
      while(frames.length<30)frames.push(frames[frames.length-1])
    }
    let bytes,ext,album=extras?makeMotionAlbum(shots):null
    if(gif){
      bytes=await encodeLoop(frames,gifWidth,extras?6*1024*1024:albumBudget)
      ext='gif'
      if(extras){
        try{
          const video=await recording.done
          album.video=new Uint8Array(await video.blob.arrayBuffer())
          album.format=video.ext
        }catch{album=null}
      }
    }else{
      const video=await recording.done
      bytes=new Uint8Array(await video.blob.arrayBuffer())
      ext=video.ext
      if(extras)album.gif=await encodeLoop(frames,gifWidth,6*1024*1024)
    }
    if(ticket!==runId)return
    stopCamera()
    clip={ext,bytes,album,poster:poster.toDataURL('image/jpeg',.88)}
    playback('clipGif','clipVideo',bytes,ext)
    $('clipTitle').textContent=gif?'Your GIF':'Your video'
    clipActions()
    navigate('motion')
    tone(1060)
  }catch(e){
    if(ticket!==runId)return
    if(e.name==='CameraStalled'){cameraFailed(e);return}
    showError(e)
    capture(-1)
  }
}
function playback(imageId,videoId,bytes,ext){
  const gif=ext==='gif'
  $(imageId).hidden=!gif;$(videoId).hidden=gif
  playbackUrl=URL.createObjectURL(new Blob([bytes],{type:movieTypes[ext]}))
  const target=$(gif?imageId:videoId)
  if(!gif)target.muted=true
  target.src=playbackUrl
  if(!gif)target.play().catch(()=>{})
}
function clearPlayback(){
  for(const id of ['savedVideo','clipVideo']){
    const v=$(id)
    if(v.hasAttribute('src')){v.pause();v.removeAttribute('src');v.load()}
    v.hidden=true
  }
  for(const id of ['clipGif','savedImage'])$(id).removeAttribute('src')
  if(playbackUrl)URL.revokeObjectURL(playbackUrl)
  playbackUrl=clip=detailName=null
}
function sharingButtons(share,finish){
  const off=config.shareMode==='off'
  $(share).hidden=off
  $(finish).classList.toggle('primary',off)
  $(finish).classList.toggle('secondary',!off)
}
function clipActions(){
  sharingButtons('shareClip','finishClip')
  $('clipInfo').textContent=saved?'Saved to the gallery.':clipLabel(edit)+' · '+clip.ext.toUpperCase()+' · '+(clip.bytes.length/1048576).toFixed(1)+' MB'
  label($('finishClip'),saved?'check':'save',saved?'Finish':'Save & finish')
  $('discardClip').hidden=!!saved
  $('retakeClip').hidden=!!saved
}
async function saveMotion(){
  if(!saved)saved=await call('saveClip',clip)
  clipActions()
}
$('retakeClip').onclick=()=>{clearPlayback();capture(-1)}
$('discardClip').onclick=()=>$('confirm').showModal()
$('finishClip').onclick=async()=>{
  $('motion').inert=true
  try{await saveMotion();await call('payComplete').catch(()=>{});goHome();toast('Saved to gallery')}
  catch(e){showError(e)}
  finally{$('motion').inert=false}
}

let pairedForTest=false
function testQRHint(){
  const mode=$('shareMode').value
  $('testQR').disabled=mode==='off'
  $('testQRHint').textContent=mode==='off'?'Choose a sharing mode to test a code.':
    mode==='online'&&!pairedForTest?'Pair this booth to test mobile data.':
    mode==='online'||mode==='auto'&&pairedForTest?'Send a test card over mobile data. No guest files are used.':
    'Test on the booth network with a sample image.'
}
$('shareMode').onchange=testQRHint
async function sharingSettings(){
  const state=await call('shareStatus')
  pairedForTest=state.online||state.automatic
  testQRHint()
  $('pairState').textContent=state.online?'Paired on this booth. Files are encrypted before upload.':
    state.automatic?'Tianlala Serpong · Ready for automatic setup. Test QR or the first mobile download connects this booth.':
    state.canActivate?'Unpaired. Enable automatic setup to use mobile downloads.':
    'Unpaired. Load a .boothlink under Advanced to use mobile data, or choose Booth Wi-Fi only.'
  $('unpairBooth').hidden=!pairedForTest
  $('enableMobile').hidden=pairedForTest||!state.canActivate
  const options=[['','Automatic'],...state.adapters.map(a=>[a.address,a.name+' · '+a.address])]
  if(draft.adapter&&!state.adapters.some(a=>a.address===draft.adapter))options.push([draft.adapter,'Unavailable · '+draft.adapter])
  fillSelect($('adapter'),options)
  $('adapter').value=draft.adapter
}
$('enableMobile').onclick=async()=>{await call('autoConnect');await sharingSettings()}
for(const command of ['pair','unpair']){
  $(command+'Booth').onclick=async()=>{
    $('pairBooth').disabled=$('unpairBooth').disabled=true
    $('pairState').textContent='Checking connection…'
    try{await call(command);await sharingSettings()}
    catch(e){$('pairState').textContent=e.message.replace(/^.*?Error: /,'')}
    finally{$('pairBooth').disabled=$('unpairBooth').disabled=false}
  }
}

let transferId=0,expiryTimer,activeLink
function closeTransfer(){
  transferId++
  clearInterval(expiryTimer)
  $('qrImage').hidden=true
  $('qrImage').removeAttribute('src')
  call('cancelShare')
}
function clearTransfer(){
  if($('transfer').open)$('transfer').close()
  activeLink=null
}
$('transfer').onclose=closeTransfer
$('qrRestart').onclick=()=>{
  $('transfer').close()
  if(saved)goHome()
  else $('confirm').showModal()
}
$('qrDone').onclick=async()=>{
  $('transfer').close()
  if(page==='review'&&delivery==='print'&&paymentsActive()&&!submitted){
    toast('Your print is still ready — tap Print!')
    return
  }
  if(page!=='detail'){
    await call('payComplete').catch(()=>{})
    goHome()
  }
}
async function offerDownload(sample=false){
  const modal=$('transfer'),from=page
  const settings=sample?draft:config
  if(modal.open||settings.shareMode==='off')return
  const ticket=++transferId
  const valid=()=>modal.open&&ticket===transferId&&page===from
  $('transferTitle').textContent=sample?'Test QR':'Save to phone'
  $('qrDone').hidden=$('qrRestart').hidden=true;$('qrImage').hidden=true
  $('qrStatus').textContent=sample?'Preparing a test image…':'Saving your file…'
  $('qrTime').textContent='Please keep this screen open.'
  $('qrBack').disabled=true
  modal.oncancel=e=>{if($('qrBack').disabled)e.preventDefault()}
  modal.querySelector('[data-close]').disabled=true
  modal.showModal()
  let pending,failed=false
  function reserveAlbum(){
    if(!['auto','online'].includes(settings.shareMode))return
    pending=call('reserveAlbum',{mode:settings.shareMode}).catch(()=>null).then(info=>{
      if(!valid()||failed||!info)return null
      $('transferTitle').textContent='Your photo album'
      $('qrImage').src=info.qr
      $('qrImage').hidden=false
      $('qrStatus').textContent='Scan now. Your album will open automatically on your phone.'
      $('qrTime').textContent='Preparing your files… Keep this screen open.'
      lastActive=Date.now()
      return info.reservation
    })
  }
  try{
    if(!sample&&from==='review'&&!saved)reserveAlbum()
    if(!sample)$(from).inert=true
    try{
      if(!sample&&from==='motion')await saveMotion()
      if(!sample&&from==='review')await saveCopy()
    }finally{
      if(!sample)$(from).inert=false
    }
    if(!valid())return
    const name=from==='detail'?detailName:saved
    if($('qrImage').hidden)$('qrStatus').textContent='Preparing a private link…'
    let link=activeLink
    if(sample||link?.name!==name||link.expiry<Date.now()+30000){
      let album=false
      if(!sample){
        const bundle=await call('bundleInfo',name)
        if(!valid())return
        if(bundle&&!pending)reserveAlbum()
        if(bundle?.stills){
          if($('qrImage').hidden)$('qrStatus').textContent='Making your video and GIF…'
          const clips=await recap(bundle.stills,valid,bundle.bytes)
          if(!valid())return
          await call('addRecap',{name,clips})
        }
        album=!!bundle
        if(!valid())return
        if($('qrImage').hidden)$('qrStatus').textContent=album?'Preparing your private album…':'Preparing a private link…'
      }
      const reservation=await pending
      if(!valid())return
      if(reservation&&!album)throw Error('The album could not be saved. Go back and try again for a photo link.')
      if(reservation)$('qrTime').textContent='Uploading… Keep this screen open.'
      else {
        $('qrBack').disabled=false
        modal.querySelector('[data-close]').disabled=false
      }
      const info=await call(sample?'testQR':'share',{name:sample?undefined:name,mode:settings.shareMode,adapter:settings.adapter,album,reservation})
      if(!valid())return
      link={...info,name,album}
      if(sample&&!info.local)await sharingSettings()
      if(!valid())return
      if(!sample)activeLink=link
    }
    const {qr,local,expiry}=link
    const wifi=settings.ssid.trim()
    if(link.album)$('transferTitle').textContent='Your photo album'
    $('qrImage').src=qr
    $('qrImage').hidden=false
    $('qrStatus').textContent=local?'Join '+(wifi?'“'+wifi+'”':'the booth Wi-Fi')+', then scan with your phone camera.':'Scan with your phone camera. Mobile data or Wi-Fi both work.'
    if(link.album)$('qrStatus').textContent+=' Save individual files or download the full album.'
    if(sample)$('qrStatus').textContent=local?'Wi-Fi test · Join '+(wifi?'“'+wifi+'”':'the booth network')+' and scan to save the test image.':'Mobile data test · Turn off Wi-Fi on your phone, then scan to save the test image.'
    $('qrDone').hidden=sample||from==='detail'
    lastActive=Date.now()
    const tick=()=>{
      const n=Math.ceil((expiry-Date.now())/1000)
      if(n<=0){
        clearInterval(expiryTimer)
        $('qrImage').hidden=true
        $('qrStatus').textContent='This code has expired.'
        $('qrTime').textContent=sample?'Go back and choose Test QR again.':'Go back and request a new QR code.'
      }else $('qrTime').textContent='Link expires in '+qrDuration(n)+' · Keep this code private.'
    }
    expiryTimer=setInterval(tick,1000);tick()
  }catch(e){
    failed=true
    if(!valid())return
    $('qrRestart').hidden=sample||from!=='review'||!$('save').hidden
    call('cancelShare')
    $('qrImage').hidden=true
    $('qrImage').removeAttribute('src')
    $('transferTitle').textContent=sample?'Test QR':'Save to phone'
    $('qrStatus').textContent=e.message.replace(/^.*?Error: /,'')
    $('qrTime').textContent=sample?'Check the selected sharing mode and connection, then try again.':saved||from==='detail'?'Your file is saved on this booth. Go back and try again for a new code.':'Go back and try saving again.'
  }finally{
    if(valid()){
      $('qrBack').disabled=false;modal.querySelector('[data-close]').disabled=false
      $('qrBack').focus({preventScroll:true})
    }
  }
}
function qrDuration(seconds){
  const two=n=>String(n).padStart(2,'0')
  if(seconds>=3600)return Math.floor(seconds/3600)+'h '+two(Math.floor(seconds/60)%60)+'m'
  return Math.floor(seconds/60)+':'+two(seconds%60)
}
$('sharePhoto').onclick=$('shareClip').onclick=$('shareDetail').onclick=()=>offerDownload()
$('testQR').onclick=()=>offerDownload(true)
