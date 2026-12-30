'use strict'
// Preset paper, typography and decoration can each be overridden independently.
const themes = [
  ['Studio white','ffffff','201e20','ea4028','None','Marker'],
  ['After midnight','161819','fffbf3','f9d583','Stars','Display'],
  ['Blush vows','fbe0de','652842','cc5365','Hearts','Georgia'],
  ['Sunday daisies','fff4c1','553410','f2ac14','Daisies','Marker'],
  ['Summer splash','c7e9ff','143b66','2275c8','Waves','Display'],
  ['Black tie','101b30','f7d99c','dfba65','Deco','Georgia'],
  ['Disco pink','fc92cc','511549','fff5bc','Sparkles','Display'],
  ['Retro diner','fff2db','981c27','de3a2a','Checks','Display'],
  ['Evergreen','114a38','f7f2eb','a8cfab','Leaves','Georgia'],
  ['Newsprint','eeece5','181819','494642','Rules','Consolas'],
  ['Candy cane','fee8e7','aa1c34','e43146','Stripes','Marker'],
  ['Citrus pop','f46b28','241905','fff3af','Citrus','Display'],
  ['Lavender haze','e6dbff','412578','9065e5','Moons','Georgia'],
  ['Birthday bash','fff1ce','762333','e83733','Confetti','Display'],
  ['Pacific blue','193ea5','fff8e3','addfff','Bubbles','Marker'],
  ['Rose garden','fff6f4','682936','ce6c8e','Blooms','Georgia'],
  ['Snow day','badef7','14354b','ffffff','Snow','DM'],
  ['Night film','1b1916','ffbc57','e98d2c','Film','Consolas'],
  ['Polka party','fa4e42','211c1a','ffe7db','Dots','Display'],
  ['Golden hour','f8cd84','5b2d27','bd542c','Suns','Marker'],
  ['Champagne','fff9ec','654924','ac8243','Deco','Georgia'],
  ['Love letter','b31f39','fff5ed','f6b9aa','Hearts','Marker'],
  ['Mint picnic','d9f6ed','144337','31a386','Checks','DM'],
  ['Confetti club','301561','ffecfe','ff79a8','Confetti','Display'],
  ['Olive branch','edf0d6','334032','739152','Leaves','Georgia'],
  ['Vinyl club','282436','ffc4e3','fa79a3','Waves','Consolas'],
  ['Sorbet','ffd9ba','81273d','ef6560','Blooms','Marker'],
  ['Stardust','3e3467','fcf3da','ffe091','Moons','Marker'],
  ['Something blue','eef6ff','12346b','496cbb','Rules','Georgia'],
  ['Tianlala velvet','520a10','fff8ea','ffd16c','Deco','Display']
]
const decorations = [...new Set(themes.map(t=>t[4])),'Diamonds','Lightning','Bows','Tulips','Rings','Music','Smiles','Butterflies','Crowns','Chevron','Kites']
const looks = {Original:'none',Mono:'grayscale(1) contrast(1.08)',Warm:'sepia(.29) saturate(1.18) brightness(1.035)',Cool:'saturate(.8) contrast(1.12) hue-rotate(12deg)',Film:'contrast(.92) sepia(.28) saturate(1.45)'}
const sheetImage=new Image()
sheetImage.src='samples.png'
function applyTheme(config,n) {
  const [,paper,ink,detail,decoration,lettering]=themes[n]
  Object.assign(config,{frame:n,color:'#'+paper,ink:'#'+ink,detailColor:'#'+detail,decoration,lettering})
}
function makeCanvas(w,h) {
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas
}
function previewImage(canvas,transparent=false){
  const image=new Image(canvas.width,canvas.height)
  image.alt='';image.draggable=false
  image.src=transparent?canvas.toDataURL():canvas.toDataURL('image/jpeg',.94)
  return image
}
function sample(n) {
  const canvas=makeCanvas(612,402)
  const x=n%6<3 ? 627 : 0, y=(n%3)*418
  canvas.getContext('2d').drawImage(sheetImage,x+7,y+8,612,402,0,0,612,402)
  return canvas
}
function crop(ctx,image,x,y,w,h) {
  const iw=image.videoWidth || image.naturalWidth || image.width
  const ih=image.videoHeight || image.naturalHeight || image.height
  const ratio=Math.max(w/iw,h/ih)
  const sw=w/ratio,sh=h/ratio
  ctx.drawImage(image,(iw-sw)/2,(ih-sh)/2,sw,sh,x,y,w,h)
}
function geometry(config,layout) {
  const vstrip=layout==='vstrip', grid6=layout==='strip', grid=layout==='grid'
  const w=vstrip?600:1800, h=vstrip?1800:1200
  const count=vstrip?3:grid6?6:grid?4:1
  const cols=grid6?3:grid?2:1,rows=count/cols
  const m=config.border*(vstrip?1:1.35),gap=Math.round(m*.68)
  const footer=config.logo || config.eventName || config.dateOn
    ? vstrip?205:144 : 0
  const pw=(w-2*m-gap*(cols-1))/cols
  const ph=(h-2*m-gap*(rows-1)-footer)/rows
  return arrange({w,h,m,footer,pw,ph,count,rects:Array.from({length:count},(_,i)=>
    [m+i%cols*(pw+gap),m+Math.floor(i/cols)*(ph+gap),pw,ph])},config,layout)
}
function motif(g,name,x,y,size,i,c) {
  g.save()
  g.translate(x,y); g.scale(size,size)
  g.fillStyle=g.strokeStyle=c
  g.lineWidth=.14; g.lineCap='round'
  function disk(r,x=0,y=0,solid=true) {
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); solid?g.fill():g.stroke()
  }
  function spin(n,fn) {
    for (let j=0;j<n;j++){fn(j);g.rotate(Math.PI*2/n)}
  }
  function line(...p) {
    g.beginPath(); g.moveTo(p[0],p[1])
    for (let k=2;k<p.length;k+=2) g.lineTo(p[k],p[k+1])
    g.stroke()
  }
  switch(name) {
    default:extraPattern(g,name,c,i);break
    case 'Hearts':
      g.rotate(i%2?.22:-.22)
      g.fill(new Path2D('M0 .9C-2 -0.4 -0.6 -1.5 0 -.35C.6 -1.5 2 -.4 0 .9Z')); break
    case 'Stars': case 'Sparkles':
      g.rotate(i*.31);g.beginPath()
      spin(name==='Stars'?10:8,j=>g.lineTo(0,j%2===0?-1:name==='Stars'?-.45:-.27))
      g.fill();break
    case 'Blooms':case 'Daisies':
      spin(name==='Blooms'?5:8,()=>disk(.32,0,.61)); disk(.24);break
    case 'Waves':
      g.beginPath();g.moveTo(-.3,-1);g.bezierCurveTo(1,-.5,-1,.5,-.3,1);g.stroke();break
    case 'Checks':
      g.fillRect(-1,-1,1,1);g.fillRect(0,0,1,1);break
    case 'Leaves':
      g.rotate(i%2?.5:-.5)
      g.fill(new Path2D('M0 -1Q1 0 0 1Q-1 0 0 -1M0 -.3L-.08 .5H.08Z'),'evenodd');break
    case 'Stripes': line(-1,1,1,-1);line(-1,.4,.4,-1);line(-.4,1,1,-.4);break
    case 'Citrus':disk(.9,0,0,false);spin(7,()=>line(0,-.15,0,-.67));break
    case 'Moons':g.fill(new Path2D('M.65 -.8A1 1 0 1 0 .65 .8Q-.5 0 .65 -.8Z'));break
    case 'Confetti':
      g.fillStyle=[c,'#3fa2cd','#edb22d','#ef6ea8'][i%4]
      g.rotate(i*1.83);g.fillRect(-.28,-.79,.56,1.58);break
    case 'Bubbles':disk(.76,0,0,false);disk(.16,-.26,-.26);break
    case 'Snow':spin(6,()=>{line(0,0,0,1);line(-.26,.5,0,.72,.26,.5)});break
    case 'Film':g.fillRect(-.68,-.88,1.36,1.76);break
    case 'Dots':disk(.68);break
    case 'Suns':disk(.5);spin(9,()=>line(0,.75,0,1));break
    case 'Diamonds':g.fill(new Path2D('M0 -1L.76 0 0 1 -.76 0Z'));break
    case 'Lightning':g.fill(new Path2D('M.48 -1L-.85 .18H-.1L-.45 1 .84 -.22H.1Z'));break
    case 'Bows':g.fill(new Path2D('M-1 -.7L1 .7V-.7L-1 .7Z'));line(-.35,.94,0,0,.35,.94);break
    case 'Tulips':g.fill(new Path2D('M-.74 -.9L-.33 -.53 0 -1 .33 -.53 .74 -.9Q.84 .7 0 .48Q-.84 .7 -.74 -.9'));line(0,.3,0,1,.63,.58);break
    case 'Rings':disk(.56,-.34,0,false);disk(.56,.34,0,false);break
    case 'Music':disk(.34,-.53,.63);disk(.34,.53,.31);line(-.2,.63,-.2,-.55,.86,-.89,.86,.31);break
    case 'Smiles':disk(1,0,0,false);disk(.12,-.33,-.27);disk(.12,.33,-.27);g.stroke(new Path2D('M-.55 .19Q0 1 .55 .19'));break
    case 'Butterflies':spin(2,()=>{disk(.51,-.53,-.39);disk(.35,-.45,.39);line(0,0,-.2,-.98)});break
    case 'Crowns':g.fill(new Path2D('M-1 -.72L-.5 -.06 0 -.92 .5 -.06 1 -.72 .8 .58H-.8Z'));line(-.7,.86,.7,.86);break
    case 'Chevron':line(-.7,-.9,.3,0,-.7,.9);line(-.15,-.9,.85,0,-.15,.9);break
    case 'Kites':g.rotate(.3);g.fill(new Path2D('M0 -1L.8 -.45 0 .46 -.8 -.45Z'));g.stroke(new Path2D('M0 .45Q0 .89 .6 .65Q.92 .53 .89 1'));break
  }
  g.restore()
}
function decorate(g,o,geo) {
  const {w,h,m}=geo, kind=o.decoration, color=o.detailColor
  if (kind==='None' || m<3) return
  if (kind==='Rules'||kind==='Deco') {
    g.strokeStyle=color;g.lineWidth=2
    g.strokeRect(m*.4,m*.4,w-m*.8,h-m*.8)
    if (kind==='Deco') {
      g.strokeRect(m*.62,m*.62,w-m*1.24,h-m*1.24)
      for (const x of [m*.5,w-m*.5]) for(const y of [m*.5,h-m*.5])
        motif(g,'Sparkles',x,y,m*.43,0,color)
    }
    return
  }
  const s=Math.min(m*.34,18), step=['Checks','Waves','Gingham','Lace','Air mail','Loops','Ribbons'].includes(kind)?s*2:kind==='Film'||newPatterns.includes(kind)?s*3:s*4.7
  let index=0
  for (let k=m;k<h-m;k+=step) {
    motif(g,kind,m/2,k,s,index++,color);motif(g,kind,w-m/2,k,s,index++,color)
  }
  if(kind!=='Film' && kind!=='Waves') for (let k=m;k<w-m;k+=step) {
    motif(g,kind,k,m/2,s,index++,color);motif(g,kind,k,h-m/2,s,index++,color)
  }
}
function compose(canvas,photos,layout,config,filter,date) {
  const geo=geometry(config,layout)
  const {w,h,m,rects,footer}=geo
  canvas.width=w;canvas.height=h
  const g=canvas.getContext('2d',{alpha:false})
  g.fillStyle=config.color;g.fillRect(0,0,w,h)
  decorate(g,config,geo)
  const style=templateFor(config,layout)
  rects.forEach((rect,i)=>photoWindow(g,photos[i],rect,i,style,config,filter))
  frameAccents(g,config,geo)
  const vstrip=layout==='vstrip', logo=config.logo
  const caption=config.eventName
  const mid=h-m-footer*.46
  const withText=caption || config.dateOn
  const stacked=logo&&config.dateOn&&!caption&&logo.width>logo.height*2
  const logoWidth=logo && withText && !stacked ? (vstrip?120:215) : 0
  if(logo) {
    const boxW=logoWidth||w-2*m-36
    const scale=Math.min(boxW/logo.width,(footer-(stacked?72:24))/logo.height)
    const x=logoWidth ? m+12+boxW/2 : w/2
    g.drawImage(logo,x-logo.width*scale/2,mid-logo.height*scale/2-(stacked?26:0),logo.width*scale,logo.height*scale)
  }
  const center=(w+logoWidth)/2
  g.fillStyle=config.ink; g.textAlign='center';g.textBaseline='middle'
  if (caption) {
    let size=config.lettering==='Marker'?80:60
    const max=w-2*m-logoWidth-36
    do {g.font='700 '+size+'px '+config.lettering+', "Segoe UI",sans-serif'; size-=2}
    while (g.measureText(caption).width>max && size>16)
    g.fillText(caption,center,mid-(config.dateOn?20:0),max)
  }
  if (config.dateOn) {
    g.font='650 25px DM, sans-serif';g.letterSpacing='3px'
    g.fillText(date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}).toUpperCase(),center,mid+(stacked?footer*.31:caption?38:0),w-2*m-logoWidth-40)
  }
  const overlay=config.overlays[layout]
  if(overlay) g.drawImage(overlay,0,0,w,h)
  drawStickers(g,config.stickers?.[layout])
}
function makeSheet(input) {
  const ctx=$('sheet').getContext('2d')
  ctx.save()
  if (input.width<input.height) {
    ctx.drawImage(input,0,0,600,1800)
    ctx.drawImage(input,600,0,600,1800)
  } else {
    ctx.translate(1200,0);ctx.rotate(Math.PI/2)
    ctx.drawImage(input,0,0,1800,1200)
  }
  ctx.restore()
  $('paper').getContext('2d').drawImage($('sheet'),0,0)
}
