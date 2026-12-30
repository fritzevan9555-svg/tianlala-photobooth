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
      if(!mimeType)throw Error('This PC cannot encode video.')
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
function shotJPEG(image,limit=2560,quality=.94){
  const scale=Math.min(1,limit/Math.max(image.width,image.height))
  const c=makeCanvas(Math.round(image.width*scale),Math.round(image.height*scale))
  const g=c.getContext('2d')
  g.drawImage(image,0,0,c.width,c.height)
  let uri=c.toDataURL('image/jpeg',quality)
  if(uri.length>2300000)uri=c.toDataURL('image/jpeg',.80)
  return uri
}
// Keep only the short burst belonging to each accepted still. A retake
// replaces that canvas and its burst together, including during a retry.
let liveShots=new WeakMap()
const liveCount=15,frameMs=100
function liveFrame(source,mirror=false,scale=1){
  const canvas=makeCanvas(960,540),g=canvas.getContext('2d',{alpha:false})
  if(mirror){g.translate(canvas.width,0);g.scale(-1,1)}
  g.translate(canvas.width/2,canvas.height/2)
  g.scale(scale,scale)
  crop(g,source,-480,-270,960,540)
  return canvas.toDataURL('image/jpeg',.86)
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
async function makeLiveAlbum(shots,valid){
  const canvas=makeCanvas(1280,720),mini=makeCanvas(480,270)
  const g=canvas.getContext('2d',{alpha:false}),small=mini.getContext('2d',{willReadFrequently:true})
  const bursts=shots.map(s=>liveShots.get(s))
  if(bursts.some(b=>b?.length!==liveCount))throw Error('Live capture is incomplete.')
  const abort=new AbortController()
  const gifs=[]
  let video,deadline
  try{
    for(const burst of bursts){
      const frames=[]
      for(const uri of burst){
        const image=await decodeImage(uri)
        if(deadline)await wait(Math.max(0,deadline-performance.now()))
        if(!valid())throw Error('Session ended.')
        if(!video){
          video=videoSession(canvas,abort.signal,bursts.length*liveCount/10,false)
          deadline=performance.now()
        }
        g.drawImage(image,0,0,1280,720)
        small.drawImage(image,0,0,480,270)
        frames.push(small.getImageData(0,0,480,270).data)
        deadline+=frameMs
      }
      // GIF encoding runs in the main process while subsequent shots play.
      const gif=Promise.resolve(gifs.at(-1)).then(()=>{if(!valid())throw Error('Session ended.');return call('gif',frames)})
      gif.catch(()=>{})
      gifs.push(gif)
    }
    await wait(Math.max(0,deadline-performance.now()))
    video.finish()
    const [file,loops]=await Promise.all([video.done,Promise.all(gifs)])
    return {gifs:loops,video:new Uint8Array(await file.blob.arrayBuffer()),format:file.ext}
  }finally{abort.abort()}
}
function makeMotionAlbum(shots){
  const strip=makeCanvas(1,1)
  compose(strip,shots,'strip',edit,'Original',sessionDate)
  return {stills:shots.map(s=>shotJPEG(s)),booth:strip.toDataURL('image/jpeg',.97)}
}
async function recap(stills,valid){
  const shots=await Promise.all(stills.map(decodeImage))
  if(!valid())throw Error('Canceled.')
  const canvas=makeCanvas(1280,720),mini=makeCanvas(480,270)
  const g=canvas.getContext('2d',{alpha:false}),small=mini.getContext('2d',{willReadFrequently:true})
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
      small.drawImage(canvas,0,0,480,270)
      frames.push(small.getImageData(0,0,480,270).data)
      await wait(Math.max(1,begin+(i+1)*100-performance.now()))
    }
    video.finish()
    if(!valid())throw Error('Canceled.')
    const [file,gif]=await Promise.all([video.done,call('gif',frames)])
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
    const surface=gif?makeCanvas(480,270):makeCanvas(1280,720)
    const g=surface.getContext('2d',{alpha:false,willReadFrequently:gif})
    const frames=[],durationMs=gif?3000:edit.duration*1000
    const extras=config.shareMode!=='off'
    const shots=[],mini=makeCanvas(480,270)
    const small=mini.getContext('2d',{willReadFrequently:true})
    const recording=!gif||extras?videoSession(surface,session.signal,gif?3:edit.duration,!gif):null
    const begin=performance.now()
    let next=0
    do{
      const elapsed=performance.now()-begin
      $('captureTitle').textContent='Recording · '+Math.max(1,Math.ceil((durationMs-elapsed)/1000))+'s'
      drawClip(surface,g,elapsed)
      if(gif)frames.push(g.getImageData(0,0,480,270).data)
      if(extras){
        if(!gif&&frames.length<30&&elapsed>=frames.length*durationMs/30){
          small.drawImage(surface,0,0,480,270)
          frames.push(small.getImageData(0,0,480,270).data)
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
      bytes=await call('gif',frames)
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
      if(extras)album.gif=await call('gif',frames)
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
  try{await saveMotion();goHome();toast('Saved to gallery')}
  catch(e){showError(e)}
  finally{$('motion').inert=false}
}

let pairedForTest=false
function testQRHint(){
  const mode=$('shareMode').value
  $('testQR').disabled=mode==='off'
  $('testQRHint').textContent=mode==='off'?'Choose a sharing mode to test a code.':
    mode==='online'&&!pairedForTest?'Pair this PC to test mobile data.':
    mode==='online'||mode==='auto'&&pairedForTest?'Send a test card over mobile data. No guest files are used.':
    'Test on the booth network with a sample image.'
}
$('shareMode').onchange=testQRHint
async function sharingSettings(){
  const state=await call('shareStatus')
  pairedForTest=state.online||state.automatic
  testQRHint()
  $('pairState').textContent=state.online?'Paired on this PC. Files are encrypted before upload.':
    state.automatic?'Tianlala Serpong · Ready for automatic setup. Test QR or the first mobile download connects this PC.':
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
$('qrDone').onclick=()=>{
  $('transfer').close()
  if(page!=='detail')goHome()
}
async function offerDownload(sample=false){
  const modal=$('transfer'),from=page
  const settings=sample?draft:config
  if(modal.open||settings.shareMode==='off')return
  const ticket=++transferId
  const valid=()=>modal.open&&ticket===transferId&&page===from
  $('transferTitle').textContent=sample?'Test QR':'Save to phone'
  $('qrDone').hidden=true;$('qrImage').hidden=true
  $('qrStatus').textContent=sample?'Preparing a test image…':'Saving your file…'
  $('qrTime').textContent='Please keep this screen open.'
  $('qrBack').disabled=true
  modal.oncancel=e=>{if($('qrBack').disabled)e.preventDefault()}
  modal.querySelector('[data-close]').disabled=true
  modal.showModal()
  try{
    if(!sample)$(from).inert=true
    try{
      if(!sample&&from==='motion')await saveMotion()
      if(!sample&&from==='review')await saveCopy()
    }finally{
      if(!sample)$(from).inert=false
      $('qrBack').disabled=false;modal.querySelector('[data-close]').disabled=false
      if(valid())$('qrBack').focus({preventScroll:true})
    }
    if(!valid())return
    const name=from==='detail'?detailName:saved
    $('qrStatus').textContent='Preparing a private link…'
    let link=activeLink
    if(sample||link?.name!==name||link.expiry<Date.now()+30000){
      let album=false
      if(!sample){
        const bundle=await call('bundleInfo',name)
        if(!valid())return
        if(bundle?.stills){
          $('qrStatus').textContent='Making your video and GIF…'
          const clips=await recap(bundle.stills,valid)
          if(!valid())return
          await call('addRecap',{name,clips})
        }
        album=!!bundle
        if(!valid())return
        $('qrStatus').textContent=album?'Preparing your private album…':'Preparing a private link…'
      }
      const info=await call(sample?'testQR':'share',{name:sample?undefined:name,mode:settings.shareMode,adapter:settings.adapter,album})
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
        $('qrTime').textContent=sample?'Go back and choose Test QR again.':'Go back and choose Save to phone for a new code.'
      }else $('qrTime').textContent='Link expires in '+Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+' · Keep this code private.'
    }
    expiryTimer=setInterval(tick,1000);tick()
  }catch(e){
    if(!valid())return
    $('qrStatus').textContent=e.message.replace(/^.*?Error: /,'')
    $('qrTime').textContent=sample?'Check the selected sharing mode and connection, then try again.':saved||from==='detail'?'Your file is saved on this PC. The operator can share it later.':'Go back and try saving again.'
  }
}
$('sharePhoto').onclick=$('shareClip').onclick=$('shareDetail').onclick=()=>offerDownload()
$('testQR').onclick=()=>offerDownload(true)
