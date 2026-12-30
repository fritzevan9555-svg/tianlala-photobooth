'use strict'
const $=id=>document.getElementById(id)
const formats={jpg:['photo','image/jpeg'],gif:['GIF','image/gif'],mp4:['video','video/mp4'],webm:['video','video/webm']}
const local=location.protocol==='http:' && location.hostname!=='localhost' && location.hostname!=='127.0.0.1'
function keyBytes(str) {
  return Uint8Array.from(atob(str.replace(/-/g,'+').replace(/_/g,'/')+'='),ch=>ch.charCodeAt(0))
}
function openAlbum(bytes){
  if(bytes.byteLength>16*1024*1024)throw Error('Too large')
  const v=new DataView(bytes),files=[],names=new Set()
  let p=0
  while(files.length<15&&v.getUint32(p,true)===0x04034b50){
    const n=v.getUint32(p+18,true),length=v.getUint16(p+26,true),offset=p+30+length
    if(!n||v.getUint16(p+8,true)||v.getUint16(p+28,true)||n!==v.getUint32(p+22,true)||length>18||offset+n>bytes.byteLength)throw Error('Bad item')
    const name=new TextDecoder().decode(new Uint8Array(bytes,p+30,length))
    if(names.has(name)||!/^(Booth\.jpg|Photo-0[1-6]\.jpg|Live-0[1-6]\.gif|Loop\.gif|Video\.(mp4|webm))$/.test(name))throw Error('Bad name')
    names.add(name)
    const ext=name.split('.')[1]
    const label=name==='Booth.jpg'?'Booth photo':ext==='jpg'?'Photo '+Number(name[7]):
      name.startsWith('Live-')?'GIF '+Number(name[6]):ext==='gif'?'GIF':'Video'
    files.push(makeItem(bytes.slice(offset,offset+n),name,ext,label))
    p=offset+n
  }
  if(!names.has('Booth.jpg')||v.getUint32(p,true)!==0x02014b50)throw Error('Incomplete album')
  const loop=files.find(item=>item.file.name==='Loop.gif')
  if(loop&&names.has('Live-04.gif')){
    loop.label='Grid GIF'
  }else if(loop&&names.has('Live-03.gif')){
    loop.label='Strip GIF'
    files.find(item=>item.file.name==='Booth.jpg').label='Photo strip'
  }
  return files
}
function makeItem(bytes,name,ext,label){
  const [kind,type]=formats[ext]
  const file=new File([bytes],name,{type})
  return {file,kind,url:URL.createObjectURL(file),label}
}
function show(items,index){
  const {kind,file,url,label}=items[index]
  $('clip').pause()
  $('clip').removeAttribute('src')
  $('clip').load()
  $('pic').hidden=kind==='video'
  $('clip').hidden=kind!=='video'
  $(kind==='video'?'clip':'pic').src=url
  $('position').textContent=label+' · '+(index+1)+' of '+items.length
  Array.from($('items').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)))
  Object.assign($('download'),{href:url,download:file.name,textContent:'Download '+label.toLowerCase().replace('gif','GIF')+' · '+(file.size/1048576).toFixed(1)+' MB',hidden:false})
  $('share').hidden=true
  let canShare=false
  try{canShare=typeof navigator.share==='function'&&typeof navigator.canShare==='function'&&navigator.canShare({files:[file]})}
  catch{} // Some in-app browsers expose the share API but reject file checks.
  if(canShare){
    $('share').hidden=false
    $('share').onclick=async()=>{
      try{await navigator.share({files:[file]})}
      catch(e){if(e.name!=='AbortError')$('expiry').textContent='Use Download to save your file instead.'}
    }
  }
}
function showExpired(){
  $('title').textContent='This link has expired'
  $('status').hidden=false
  $('status').textContent='Ask the booth operator for a new code.'
  $('expiry').textContent=''
  $('clip').pause()
  $('clip').removeAttribute('src')
  $('clip').load()
  $('pic').removeAttribute('src')
  $('items').textContent=''
  $('share').onclick=null
  for(const id of ['all','download'])$(id).removeAttribute('href')
  for(const id of ['all','download','pic','clip','items','position','help','share','retry','stage'])$(id).hidden=true
  document.body.classList.remove('album')
}
function watchExpiry(items,deadline,expires){
  // Use the server's remaining lifetime even if the phone clock is wrong.
  // A sleeping tab can miss its timer, so check on resume and before clicks.
  let timer
  function check(event){
    if(Date.now()<deadline){
      if(!event)timer=setTimeout(check,Math.max(1,deadline-Date.now()))
      return
    }
    if(event&&event.type==='click'){event.preventDefault();event.stopImmediatePropagation()}
    clearTimeout(timer)
    document.removeEventListener('click',check,true)
    document.removeEventListener('visibilitychange',check)
    window.removeEventListener('pageshow',check)
    for(const item of items)URL.revokeObjectURL(item.url)
    if($('all').hasAttribute('href'))URL.revokeObjectURL($('all').href)
    showExpired()
  }
  $('expiry').textContent='Link expires '+new Date(expires).toLocaleString()+'. Save a copy before then.'
  document.addEventListener('click',check,true)
  document.addEventListener('visibilitychange',check)
  window.addEventListener('pageshow',check)
  check()
}
async function readDownload(resp,kind,touch){
  if(!resp.body||!resp.body.getReader)return resp.arrayBuffer()
  const reader=resp.body.getReader(),parts=[]
  let total=0,shown=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    touch()
    total+=value.byteLength
    if(total>16*1024*1024){await reader.cancel();throw Error('File too large')}
    parts.push(value)
    if(total-shown>=128*1024){
      $('status').textContent='Downloading your '+kind+'… '+(total/1048576).toFixed(1)+' MB received'
      shown=total
    }
  }
  const bytes=new Uint8Array(total)
  let pos=0
  for(const part of parts){bytes.set(part,pos);pos+=part.length}
  return bytes.buffer
}
async function fetchFile(id,kind){
  const started=Date.now()
  let failures=0
  while(Date.now()-started<120000){
    let delay,stall
    const controller=new AbortController()
    const touch=()=>{
      clearTimeout(stall)
      stall=setTimeout(()=>controller.abort(),20000)
    }
    try{
      touch()
      const resp=await fetch('/file/'+id,{cache:'no-store',referrerPolicy:'no-referrer',credentials:'omit',signal:controller.signal})
      touch()
      if(resp.status===404||resp.status===410)return null
      if(resp.status===202){
        await resp.text()
        const elapsed=Date.now()-started
        $('status').textContent='Your album is on its way. Keep this page open and it will load automatically.'
        delay=elapsed<5000?500:elapsed<15000?1000:2500
      }else if(resp.ok){
        $('status').textContent='Downloading your '+kind+'…'
        const expires=Number(resp.headers.get('x-flashbox-expires'))
        const serverTime=Number(resp.headers.get('x-flashbox-now'))
        const deadline=Date.now()+expires-serverTime
        const bytes=await readDownload(resp,kind,touch)
        return {bytes,expires,serverTime,deadline}
      }else if(resp.status===408||resp.status>=500){
        if(resp.body)await resp.body.cancel()
        throw Error()
      }else break
    }catch{
      if(++failures>2)break
      $('status').textContent='Reconnecting… Keep this page open.'
      delay=500*failures
    }finally{clearTimeout(stall)}
    await new Promise(resolve=>setTimeout(resolve,delay))
  }
  throw Error('Download unavailable')
}
async function load() {
  const match=/^#([A-Za-z0-9_-]{32})\.(local|[A-Za-z0-9_-]{43})\.(jpg|gif|mp4|webm|zip)$/.exec(location.hash)
  if(!match) {
    $('title').textContent='Scan your booth QR'
    $('status').textContent='Use the code shown at the booth to open your file.'
    return
  }
  const [,id,key,ext]=match
  const kind=ext==='zip'?'album':formats[ext][0]
  $('title').textContent='Opening your '+kind+'…'
  $('status').textContent='Keep this page open while it loads.'
  $('retry').hidden=true
  const slow=setTimeout(()=>{
    $('retry').textContent='Restart download'
    $('retry').onclick=()=>location.reload()
    $('retry').hidden=false
  },8000)
  try {
    const result=await fetchFile(id,kind)
    if(!result)return showExpired()
    const {expires,serverTime,deadline}=result
    let bytes=result.bytes
    if(key!=='local'){
      $('status').textContent='Opening your '+kind+' on this phone…'
      if(local||!crypto.subtle)throw Error()
      const secret=await crypto.subtle.importKey('raw',keyBytes(key),'AES-GCM',false,['decrypt'])
      bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},secret,bytes.slice(12))
    }
    const name='Tianlala-'+id.slice(0,6)+'.'+ext
    const items=ext==='zip'?openAlbum(bytes):[makeItem(bytes,name,ext,kind)]
    if(ext==='zip'){
      document.body.classList.add('album')
      $('items').hidden=$('position').hidden=false
      if(items.length>6)$('items').classList.add('multi')
      $('items').textContent=''
      $('items').append(...items.map(({kind,url,label},index)=>{
        const b=document.createElement('button')
        b.type='button';b.setAttribute('aria-label',label);b.title=label
        if(kind==='photo'){
          const img=new Image();img.alt='';img.src=url;b.append(img)
          if(label==='Photo strip'){b.className='strip';b.append(label)}
        }else b.textContent=label
        b.onclick=()=>show(items,index)
        return b
      }))
      Object.assign($('all'),{href:URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),download:name,textContent:'Download all '+items.length+' files · ZIP',hidden:false})
    }
    show(items,0)
    $('retry').hidden=true
    $('title').textContent='Your '+kind+' is ready'
    $('status').hidden=true
    $('help').hidden=false
    if(expires&&serverTime)watchExpiry(items,deadline,expires)
    else $('expiry').textContent='Save a copy now. The QR link is temporary.'
  }catch{
    $('title').textContent='Couldn’t open your file'
    $('status').textContent=key==='local'?'Join the booth Wi-Fi and try again.':'Check your data connection or open this link in Safari or Chrome.'
    $('retry').textContent='Try again'
    $('retry').onclick=load
    $('retry').hidden=false
  }finally{clearTimeout(slow)}
}
// A phone may still have the older HTML when it requests /phone.js.
if($('browserHelp'))$('browserHelp').hidden=true
window.addEventListener('hashchange',()=>location.reload())
load()
