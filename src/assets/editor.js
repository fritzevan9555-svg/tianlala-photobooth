'use strict'
const maxStickers=20
let studio=null,artPointer=null,thumbnailTask=0
const stickerSources=new Map()
let redrawTask
function redrawPreview(){
  cancelAnimationFrame(redrawTask)
  redrawTask=requestAnimationFrame(()=>{
    if(studio)return
    if(page==='review'&&photos.length)refreshReview()
    else if($('settings').open&&draft)previewFrame()
  })
}
window.addEventListener('resize',redrawPreview)
function openEditor(tab,operator,initialDesign=null,afterCamera=false){
  const beforeCamera=!!initialDesign
  if(studio||operator&&guest||!operator&&(page!==(beforeCamera?'home':'review')||guest&&!config.allowEdit))return
  const kind=operator?$('previewLayout').value:layout
  const data=copyConfig(initialDesign||(operator?draft:edit))
  data.stickers[kind]??=[]
  const sample=operator||beforeCamera
  studio={operator,beforeCamera,afterCamera,kind,data,shots:sample?demoShots:photos,look:sample?'Original':filter,date:sample?new Date():sessionDate,
    base:makeCanvas(1,1),index:data.stickers[kind].length-1,history:[],tab:null,stickerGroup:stickerOrder[0],frameGroup:-1}
  const kindLabel=({vstrip:'strip',strip:'6-photo grid',grid:'4-photo grid',single:'photo'})[kind]
  $('pickerTitle').textContent=beforeCamera?'Choose a frame':afterCamera?'Add stickers to your '+kindLabel:'Design your '+kindLabel
  $('themePicker').classList.toggle('before-camera',beforeCamera)
  $('themePicker').classList.toggle('after-camera',afterCamera)
  $('frameBack').hidden=$('currentFrame').hidden=!beforeCamera
  $('undoArt').hidden=$('cancelArt').hidden=$('artTabs').hidden=beforeCamera
  $('cancelArt').textContent=afterCamera?'Skip':'Cancel'
  label($('applyArt'),beforeCamera?'camera':afterCamera?'arrow':'check',beforeCamera?'Open camera':afterCamera?'Next':'Apply')
  $('artPreview').setAttribute('aria-label',beforeCamera?'Sample preview of your frame':'Design preview. Tap to move a sticker or use the arrow keys. Press Enter to select the next sticker.')
  $('themePicker').showModal()
  $('designer').dataset.layout=kind
  paintArtwork(true)
  switchTool(tab)
}
function releaseEditor(){
  if($('themePicker').open)$('themePicker').close()
  $('themePicker').classList.remove('before-camera','after-camera')
  $('cancelArt').textContent='Cancel'
  if(!studio)return
  cancelAnimationFrame(thumbnailTask)
  studio.base.width=1
  $('artPreview').replaceChildren()
  $('themeGallery').replaceChildren()
  $('artGroups').replaceChildren()
  studio=null;artPointer=null
}
$('themePicker').onclose=()=>{if(!$('themePicker').open)releaseEditor()}
$('personalize').onclick=()=>openEditor('stickers',false)
$('browseThemes').onclick=()=>openEditor('frames',true)
$('paperEditor').onclick=()=>openEditor('templates',true)
$('applyArt').onclick=()=>{
  if(!studio)return
  const {operator,data,history,beforeCamera}=studio
  releaseEditor()
  if(beforeCamera){start(data);return}
  if(!history.length)return
  if(operator){
    draft=data
    fillFields()
  }else{
    edit=data
    colors()
    modified()
  }
}
function rememberArt(){
  studio.history.push({data:copyConfig(studio.data),index:studio.index})
  if(studio.history.length>40)studio.history.shift()
}
$('undoArt').onclick=()=>{
  if(!studio?.history.length)return
  Object.assign(studio,studio.history.pop())
  paintArtwork(true)
  switchTool(studio.tab)
}
function placed(){return studio.data.stickers[studio.kind]}
function selected(){return placed()[studio.index]}
function positionSticker(item){
  const canvas=studio.base
  const radius=item.size*Math.min(canvas.width,canvas.height)*.5
  const px=radius/canvas.width,py=radius/canvas.height
  item.x=Math.max(px,Math.min(1-px,item.x))
  item.y=Math.max(py,Math.min(1-py,item.y))
}
function addSticker(id,copy){
  const n=placed().length
  if(n>=maxStickers){toast('Remove a sticker to add another.');return}
  rememberArt()
  const vstrip=studio.kind==='vstrip'
  const area=geometry(studio.data,studio.kind).rects
  const rect=area[Math.floor(n/2)%area.length]
  const edge=n%2===0 ? .18 : .82
  const item=copy?{...copy,x:copy.x>.7?copy.x-.09:copy.x+.09,y:copy.y>.7?copy.y-.06:copy.y+.06}:
    {id,x:edge,y:(rect[1]+rect[3]*.77)/studio.base.height,size:vstrip?.31:.23,angle:0}
  if((studio.kind==='grid'||studio.kind==='strip')&&!copy){
    const target=area[n%area.length]
    item.x=(target[0]+target[2]*edge)/studio.base.width
    item.y=(target[1]+target[3]*.74)/studio.base.height
  }
  positionSticker(item)
  placed().push(item);studio.index=n
  paintArtwork()
}
function paintArtwork(rebuild=false){
  const {data,shots,kind,base,look,date,tab}=studio
  const stage=$('artPreview')
  if(rebuild){
    compose(base,shots,kind,{...data,stickers:{}},look,date)
    stage.style.setProperty('--aspect',base.width/base.height)
    stage.replaceChildren(previewImage(base))
  }
  // Position the same artwork as the full resolution print, without re-encoding the photo on every touch.
  const {width:w,height:h}=base
  while(stage.childElementCount>placed().length+1)stage.lastElementChild.remove()
  placed().forEach((s,i)=>{
    let layer=stage.children[i+1]
    if(!layer){
      layer=document.createElement('span')
      const img=new Image()
      img.alt='';img.draggable=false
      layer.append(img)
      stage.append(layer)
    }
    if(layer.dataset.id!==String(s.id)){
      if(!stickerSources.has(s.id))stickerSources.set(s.id,stickerImage(s.id).toDataURL())
      layer.firstChild.src=stickerSources.get(s.id)
      layer.dataset.id=s.id
    }
    layer.classList.toggle('current',i===studio.index&&tab==='stickers')
    layer.style.left=s.x*100+'%'
    layer.style.top=s.y*100+'%'
    layer.style.width=s.size*Math.min(w,h)/w*100+'%'
    layer.firstChild.style.transform='rotate('+s.angle+'deg)'
  })
  const item=selected()
  if(studio.beforeCamera)$('currentFrame').textContent=themes[data.frame][0]
  $('enableArt').checked=data.frameArt
  $('undoArt').disabled=!studio.history.length
  $('stickerTip').textContent=item?stickerNames[item.id]+' · Drag or tap to move':'Pick a sticker to add it.'
  $('artSize').textContent=item?Math.round(item.size*100)+'%':'Size'
  $('artAngle').textContent=item?item.angle+'°':'Angle'
  for(const el of all('#stickerTools button'))el.disabled=!item
  $('smaller').disabled=!item||item.size<=.08
  $('larger').disabled=!item||item.size>=.60
  $('copySticker').disabled=!item||placed().length>=maxStickers
  if(tab!=='stickers')for(const b of all('#themeGallery button')){
    b.setAttribute('aria-pressed',String(b.dataset.choice===String(tab==='frames'?data.frame:templateFor(data,kind))))
  }
}
function changeSticker(fn){
  if(!studio||!selected())return
  rememberArt()
  const s=selected()
  fn(s)
  positionSticker(s)
  paintArtwork()
}
$('smaller').onclick=()=>changeSticker(s=>s.size=Math.max(.08,(Math.round(s.size*100)-4)/100))
$('larger').onclick=()=>changeSticker(s=>s.size=Math.min(.6,(Math.round(s.size*100)+4)/100))
$('turnLeft').onclick=()=>changeSticker(s=>s.angle=(s.angle-15)%360)
$('turnRight').onclick=()=>changeSticker(s=>s.angle=(s.angle+15)%360)
$('copySticker').onclick=()=>{if(selected())addSticker(selected().id,selected())}
$('removeSticker').onclick=()=>{
  if(!selected())return
  rememberArt()
  placed().splice(studio.index,1)
  studio.index=Math.min(studio.index,placed().length-1)
  paintArtwork()
}
$('enableArt').onchange=()=>{
  rememberArt()
  studio.data.frameArt=$('enableArt').checked
  paintArtwork(true);renderChoices()
}
function artPoint(e){
  const rect=$('artPreview').getBoundingClientRect()
  return {x:(e.clientX-rect.left)/rect.width,y:(e.clientY-rect.top)/rect.height}
}
$('artPreview').onpointerdown=e=>{
  if(studio?.tab!=='stickers'||!e.isPrimary||e.button!==0||artPointer)return
  e.preventDefault()
  e.currentTarget.focus({preventScroll:true})
  const pt=artPoint(e), box=e.currentTarget.getBoundingClientRect()
  const hit=placed().findLastIndex(s=>{
    const size=Math.max(36,s.size*Math.min(box.width,box.height))
    return Math.abs((pt.x-s.x)*box.width)<=size/2&&Math.abs((pt.y-s.y)*box.height)<=size/2
  })
  if(hit<0&&!selected())return
  if(hit>=0)studio.index=hit
  const s=selected()
  artPointer={id:e.pointerId,dx:hit>=0?s.x-pt.x:0,dy:hit>=0?s.y-pt.y:0,moved:false}
  e.currentTarget.setPointerCapture(e.pointerId)
  if(hit<0)dragArt(e)
  else paintArtwork()
}
function dragArt(e){
  if(!artPointer||e.pointerId!==artPointer.id||!studio||!selected())return
  const pt=artPoint(e)
  if(!artPointer.moved){rememberArt();artPointer.moved=true}
  Object.assign(selected(),{x:pt.x+artPointer.dx,y:pt.y+artPointer.dy})
  positionSticker(selected())
  paintArtwork()
}
$('artPreview').onpointermove=dragArt
$('artPreview').onlostpointercapture=$('artPreview').onpointercancel=$('artPreview').onpointerup=e=>{
  if(artPointer?.id===e.pointerId)artPointer=null
}
$('artPreview').onkeydown=e=>{
  if(!studio||studio.tab!=='stickers'||!placed().length)return
  const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
  if(dir){
    e.preventDefault()
    changeSticker(s=>{s.x+=dir[0]*.015;s.y+=dir[1]*.015})
  }else if(e.key==='Delete')$('removeSticker').click()
  else if(e.key==='Enter'){
    e.preventDefault();studio.index=(studio.index+1)%placed().length;paintArtwork()
  }
}
function collectionArrows(){
  if(studio?.tab!=='stickers')return
  const el=$('artGroups')
  $('prevCollections').disabled=el.scrollLeft<1
  $('nextCollections').disabled=el.scrollLeft+el.clientWidth>=el.scrollWidth-1
}
function pageCollections(direction){
  const el=$('artGroups')
  el.scrollBy({left:direction*(el.clientWidth+7)})
}
$('prevCollections').onclick=()=>pageCollections(-1)
$('nextCollections').onclick=()=>pageCollections(1)
$('artGroups').onscroll=collectionArrows
new ResizeObserver(collectionArrows).observe($('artGroups'))
function switchTool(tab){
  studio.tab=tab
  $('designer').dataset.tool=tab
  $('stickerTools').hidden=tab!=='stickers'
  $('artControls').hidden=tab==='templates'
  $('showAccents').hidden=tab!=='frames'||studio.beforeCamera
  for(const el of all('#artTabs button'))el.setAttribute('aria-pressed',String(el.dataset.tool===tab))
  $('prevCollections').hidden=$('nextCollections').hidden=tab!=='stickers'
  const groups=tab==='stickers'?stickerOrder.map(i=>[stickerGroups[i][0],i]):
    [['All '+themes.length,-1],...frameCollections.map((name,i)=>[name,i]).sort((a,b)=>Number(a[1]<7)-Number(b[1]<7))]
  const key=tab==='stickers'?'stickerGroup':'frameGroup'
  $('artGroups').replaceChildren(...groups.map(([name,value])=>{
    const b=button(name,()=>{
      studio[key]=value
      for(const item of $('artGroups').children)item.setAttribute('aria-pressed',String(item===b))
      renderChoices()
    })
    b.setAttribute('aria-pressed',String(studio[key]===value))
    return b
  }))
  if(tab==='stickers'){
    $('artGroups').querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'})
    collectionArrows()
  }
  renderChoices()
  paintArtwork()
}
for(const btn of all('#artTabs button'))btn.onclick=()=>switchTool(btn.dataset.tool)
function renderChoices(){
  const gallery=$('themeGallery')
  const {kind,tab,data,stickerGroup,frameGroup}=studio
  cancelAnimationFrame(thumbnailTask)
  gallery.replaceChildren()
  gallery.scrollTop=0
  if(tab==='stickers'){
    const entries=stickerGroups[stickerGroup].slice(1)
    entries.forEach(name=>{
      const id=stickerNames.indexOf(name)
      const b=button(name,()=>addSticker(id))
      b.dataset.sticker=id
      const small=makeCanvas(220,220)
      small.getContext('2d').drawImage(stickerImage(id),0,0,220,220)
      b.prepend(previewImage(small,true));gallery.append(b)
    })
    return
  }
  const templates=tab==='templates'
  const choices=templates?templatesFor(kind):themes.map((row,n)=>[n,row[0]]).filter(([i])=>frameGroup===-1||frameCollection(i)===frameGroup)
  if(studio.beforeCamera&&frameGroup===-1){
    // Keep the booth's preset in view and surface the newest collections first.
    const priority=i=>i===data.frame?0:i>=60?1:2
    choices.sort(([a],[b])=>priority(a)-priority(b))
  }
  const renderQueue=[]
  const scratch=makeCanvas(1,1)
  const demo={...copyConfig(data),stickers:{},overlays:{},logo:null,eventName:data.eventName||'Good times'}
  for(const [id,name] of choices){
    const b=button(name,()=>{
      if(!studio.beforeCamera)rememberArt()
      if(templates)studio.data.templates[kind]=id
      else if(studio.beforeCamera&&id===config.frame)studio.data=copyConfig(config)
      else applyTheme(studio.data,id)
      studio.data.stickers[kind]??=[]
      paintArtwork(true)
    })
    b.dataset.choice=id
    b.setAttribute('aria-pressed',String(id===(templates?templateFor(data,kind):data.frame)))
    const preview=kind==='vstrip'?makeCanvas(128,384):makeCanvas(282,188)
    b.prepend(preview);gallery.append(b)
    renderQueue.push(()=>{
      if(templates)demo.templates[kind]=id
      else applyTheme(demo,id)
      compose(scratch,demoShots,kind,demo,'Original',studio.date)
      const g=preview.getContext('2d')
      g.imageSmoothingQuality='high'
      g.drawImage(scratch,0,0,preview.width,preview.height)
      preview.replaceWith(previewImage(preview))
    })
  }
  // Render only a few thumbnails per frame so Cancel, category changes and guest reset stay responsive.
  const renderBatch=()=>{
    const begin=performance.now()
    do{renderQueue.shift()()}while(renderQueue.length&&performance.now()-begin<10)
    if(renderQueue.length)thumbnailTask=requestAnimationFrame(renderBatch)
    else scratch.width=1
  }
  thumbnailTask=requestAnimationFrame(renderBatch)
}
