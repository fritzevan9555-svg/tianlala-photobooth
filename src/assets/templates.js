'use strict'
// The original indices are part of the saved .flashbox format.
const frameCollections=['Original','Tea shop','Romance','Celebration','Outdoors','Friends','After hours','Christmas','New Year','Cute','Seaside','Arcade','Travel','Elegant','Festivals','Monochrome','Desserts','Dreamland']
themes.push(
  ['Honeycomb','fff2c9','532e0c','cd8429','Honeycomb','Display',0,25],
  ['Taro swirl','eee1ff','432c65','a476d0','Loops','Marker',1,41],
  ['Strawberry milk','ffe0e3','812942','dc5e71','Seeds','DM',3,2],
  ['Peach market','ffe6d2','842f30','d47452','Gingham','Georgia',4,5],
  ['Donut club','5b372d','fff1e0','ffb8c4','Sprinkles','Display',6,20],
  ['First crush','fdccd6','831e43','cf4761','Hearts','Marker',8,13],
  ['Air mail','fff6e6','253453','b53e47','Air mail','Consolas',10,9],
  ['Just married','f6ede8','6d3936','b78350','Pearls','Georgia',14,29],
  ['Coquette','671830','fff0de','ffbfd2','Lace','Georgia',11,28],
  ['Kiss & tell','2b172c','ffd8dc','f67e98','Diamonds','Display',15,8],
  ['Birthday wish','e4f5fc','214767','3a92bd','Bunting','Display',7,17],
  ['Balloon parade','fff2c6','803415','f48756','Ribbons','Marker',18,22],
  ['Disco fever','261d4b','fff2d2','c49fff','Tiles','Display',19,21],
  ['Karaoke night','341439','ffeaf5','ff75b5','Music','Marker',23,41],
  ['Royal hour','0d2a37','ffedbc','e7bd67','Deco','Georgia',16,40],
  ['Sakura season','ffeded','702d52','d9799f','Petals','Georgia',29,27],
  ['Summer garden','c8e4b2','254126','508157','Gingham','Marker',24,26],
  ['Sunflower field','f6d47b','532a11','ab611b','Seeds','Georgia',25,0],
  ['Island time','16434c','ffedcd','77dbc8','Waves','DM',31,42],
  ['Desert bloom','fcdbbc','743126','ba5b3f','Chevron','Display',28,30],
  ['Kitten café','f4e5cd','543325','ae784b','Paws','Georgia',32,1],
  ['Puppy picnic','cee9fc','174870','3a81b8','Gingham','Display',33,24],
  ['Bunny bakery','ffcfdf','69344c','c1527e','Lace','Marker',34,3],
  ['Bear hug','57392d','ffe6ca','e7b87d','Paws','Marker',35,12],
  ['Forest friends','214a40','f8edca','91c28f','Leaves','DM',39,36],
  ['Wish upon a star','22233e','ffeca6','f7c16a','Stars','Georgia',40,43],
  ['Cloud nine','e9e2fb','473575','9980cb','Loops','Marker',44,42],
  ['Planet pop','141632','e9eaff','8788f2','Tiles','Consolas',45,41],
  ['Backstage','272324','fff4da','daa164','Film','Consolas',47,20],
  ['Good vibes','ffb644','432010','ab4d23','Sprinkles','Display',46,38],
  // Christmas
  ['Christmas Eve','9c1024','fff4ce','ffda83','Snow','Georgia',48,12],
  ['North Pole','d8f4fc','1b4767','5d9dbd','Snow','Display',50,49],
  ['Gingerbread house','935035','fff4e1','fff0bf','Lace','Marker',51,52],
  ['Holly & pine','104431','fff3ca','d7b65b','Leaves','Georgia',53,48],
  ['Santa mail','fff0d9','ad1b32','cc293c','Air mail','Consolas',49,52],
  ['Sugarplum snow','fce3f4','733259','c06197','Pearls','Marker',53,50],
  ['Cookie swap','fff7df','6e3021','d04038','Gingham','Display',51,12],
  // New Year
  ['Midnight toast','12142b','fff7cc','eab955','Deco','Georgia',54,55],
  ['Firework sky','242461','fff4fc','fea4d8','Sparkles','Display',55,41],
  ['Countdown','111f24','abf9dc','4ae7ba','Film','Consolas',54,19],
  ['Gold confetti','ffedbf','663718','b06c16','Confetti','Georgia',22,54],
  ['New Year neon','4b164d','fff6ef','fc70bf','Ribbons','Marker',19,55],
  ['First sunrise','ffd4af','832f30','da5446','Suns','Display',42,54],
  // Cute
  ['Bunny bows','ffe0ed','871d58','df6593','Bows','Marker',34,11],
  ['Panda picnic','dcf7d9','194a39','66a98b','Gingham','Display',37,3],
  ['Teddy dreams','e4dcff','51336c','9575c6','Moons','Georgia',35,43],
  ['Kitty hearts','ffbbcc','721934','da325d','Hearts','Display',32,8],
  ['Froggy garden','dbf1cd','285036','659b36','Daisies','Marker',36,28],
  ['Chick parade','fff2a6','6c3e18','fa9535','Smiles','DM',38,24],
  ['Puppy wishes','c9ecff','23426f','699bd3','Stars','Marker',33,44],
  // Seaside
  ['Pearl cove','ffefe6','843942','ce6472','Pearls','Georgia',56,41],
  ['Turtle lagoon','9aeada','133e4d','258a89','Bubbles','Display',57,56],
  ['Surf break','0b5784','fff5e6','75e1ed','Waves','Marker',57,42],
  ['Coral sunset','fc987c','541b35','fff0b9','Suns','Georgia',31,56],
  ['Island postcards','fff5ca','164e55','228986','Stripes','Consolas',56,47],
  // Arcade
  ['Player one','181334','80fde1','eb47ab','Lightning','Consolas',58,59],
  ['Pixel pals','7349c5','fff6d7','62e2cd','Checks','Display',59,8],
  ['High score','f9da41','191639','354aa1','Chevron','Consolas',16,58],
  ['Bonus level','084137','f4ffc1','91f877','Tiles','Display',59,40],
  ['Dance battle','ff67bb','311450','fff372','Music','Marker',58,21],
  // Travel
  ['Boarding pass','f4ebcf','0e355b','b53a36','Air mail','Consolas',61,60],
  ['City lights','162841','f4e2be','ffa447','Film','Display',60,20],
  ['Cloud hopping','d2eaff','25356c','627dd3','Loops','Marker',61,44],
  ['Safari club','c7b181','372816','556c32','Leaves','Georgia',60,31],
  ['Red eye flight','352150','ffe4ee','c0b2ff','Moons','Consolas',43,61],
  // Elegant
  ['Swan lake','dae6e7','204859','76a7b3','Lace','Georgia',62,24],
  ['Diamond noir','141416','fffdf2','c8c6ce','Diamonds','Georgia',63,41],
  ['Rose gold','fcdfce','5b2536','b16457','Deco','Georgia',63,11],
  ['Garden vows','f5f1d8','4c5633','859567','Tulips','Marker',62,14],
  ['Royal sapphire','1a2753','ffeec1','efc681','Crowns','Display',16,63],
  // Festivals
  ['Lunar festival','bb1024','fff3bd','ffd264','Diamonds','Georgia',53,55],
  ['Eid moon','095653','fff7cf','fdce69','Moons','Georgia',43,41],
  ['Valentine date','8b1455','ffedfb','fe8eba','Hearts','Marker',9,15],
  ['Spooky party','361b41','ffc466','ff8b42','Stars','Display',59,43],
  ['Spring parade','ffefad','643158','fc658b','Bunting','Display',27,26],
  // Monochrome
  ['Darkroom','161616','f7f7f7','bebebe','Film','Consolas'],
  ['Piano keys','fafafa','181818','080808','Checks','Georgia'],
  ['Soft graphite','d4d4d4','242424','676767','Rules','Marker'],
  ['Ink & silk','292929','fcfcfc','ffffff','Lace','Georgia'],
  ['Silver screen','ededed','141414','777777','Deco','Display'],
  // Desserts
  ['Berry sundae','fce5d5','752727','e25262','Seeds','Marker',2,3],
  ['Peach parfait','ffc1a8','7d2d40','ffffcc','Sprinkles','Georgia',4,2],
  ['Cherry cola','882437','fff4dd','ff8475','Checks','Display',5,47],
  ['Sugar rush','bef4eb','45458a','7f60c8','Dots','Marker',6,7],
  ['Cookie monster','3a557b','fff3ca','ffbb6a','Gingham','DM',51,35],
  // Dreamland
  ['Moon bunnies','a999df','251840','fcf2ca','Stars','Marker',34,43],
  ['Cosmic orbit','0b1842','e0ecff','7aafff','Rings','Consolas',45,61],
  ['Rainbow meadow','daf6fc','30346a','a58be1','Petals','Display',44,26],
  ['Butterfly wish','fdd0ee','593b6a','9152a2','Butterflies','Georgia',27,40],
  ['Starlit spell','332331','f9daff','eab1f9','Sparkles','Marker',63,43]
)
const newPatterns=['Honeycomb','Loops','Seeds','Gingham','Sprinkles','Air mail','Pearls','Lace','Bunting','Ribbons','Tiles','Petals','Paws']
decorations.push(...newPatterns)
function frameCollection(n){
  if(n>=80)return 10+Math.floor((n-80)/5)
  if(n>=73)return 9
  if(n>=67)return 8
  if(n>=60)return 7
  return n<30?0:1+Math.floor((n-30)/5)
}
function extraPattern(g,kind,color,i){
  const line=(d,c=color,w=.14)=>{g.lineWidth=w;g.strokeStyle=c;g.stroke(new Path2D(d))}
  const fill=d=>g.fill(new Path2D(d))
  function circle(x,y,r){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
  switch(kind){
    case 'Honeycomb':line('M0-1L.87-.5V.5L0 1L-.87.5V-.5Z');if(i%3===0)circle(0,0,.44);break
    case 'Loops':line('M0-1C1-1 1 0 0 0C-1 0-1 1 0 1C1 1 1 0 0 0C-1 0-1-1 0-1');break
    case 'Seeds':g.rotate(i%2?.48:-.48);fill('M0-1Q-1.2.95 0 .95Q1.2 .95 0-1Z');break
    case 'Gingham':g.globalAlpha=.55;g.fillRect(-1,-1,1,2);g.fillRect(-1,-1,2,1);break
    case 'Sprinkles':g.rotate(i*1.63);line('M0-.74V.74',[color,'#dd5783','#7cbdce','#f2aa3a'][i%4],.58);break
    case 'Air mail':g.fillStyle=i%2?color:'#345c8a';fill('M-.9-.5L.9-1V.5L-.9 1Z');break
    case 'Pearls':circle(0,0,i%2?.42:.95);g.fillStyle='#ffffffac';circle(-.2,-.25,.16);break
    case 'Lace':line('M-.8-1Q.78-1 .78 0T-.8 1M-.8-1V1');circle(-.03,0,.3);break
    case 'Bunting':g.fillStyle=[color,'#e9906e','#f6c450','#80be9f'][i%4];fill('M-1-.92L1 0L-1 .92Z');break
    case 'Ribbons':line('M-.8-1Q.8-1 .8-.5T0 0T-.8.5T.8 1',color,.32);break
    case 'Tiles':g.rotate(Math.PI/4);g.fillRect(-.6,-.6,1.2,1.2);if(i%2===0){g.fillStyle='#fff9';g.fillRect(-.4,-.4,.55,.55)}break
    case 'Petals':for(let k=0;k<5;k++){fill('M0 .1Q-.62-.68-.15-1L0-.8L.15-1Q.62-.68 0 .1Z');g.rotate(Math.PI*.4)}break
    case 'Paws':g.rotate(i%2?.34:-.34);circle(0,.4,.56);for(const d of [-1,1]){circle(d*.73,-.17,.24);circle(d*.3,-.69,.26)}break
  }
}
const commonTemplates=[
  ['classic','Classic'],['instant','Instant print'],['arch','Archway'],['postage','Postage stamp'],
  ['oval','Oval portrait'],['ticket','Admit one'],['scallop','Scalloped'],['cinema','Cinema'],
  ['tape','Scrapbook'],['cut','Cut corners']
]
function templatesFor(kind){
  return commonTemplates.concat(kind==='single'?[['postcard','Postcard'],['viewfinder','Viewfinder']]:
    kind==='grid'?[['left','Feature left'],['right','Feature right']]:[['first','Big first shot'],['last','Big last shot']])
}
function templateFor(c,kind){return c.templates?.[kind]||'classic'}
function arrange(geo,c,kind){
  const style=templateFor(c,kind)
  const {w,h,m,count,footer}=geo
  const gap=Math.round(m*.68), aw=w-2*m,ah=h-2*m-footer
  if(kind==='vstrip'&&['first','last'].includes(style)){
    const hero=style==='first'?0:count-1
    const unit=(ah-gap*(count-1))/(count+.5)
    let top=m
    geo.rects=geo.rects.map((_,i)=>{
      const height=unit*(i===hero?1.5:1),rect=[m,top,aw,height]
      top+=gap+height
      return rect
    })
  }
  if(kind==='strip'&&['first','last'].includes(style)){
    const bigRow=(ah-gap)*.56,smallRow=ah-gap-bigRow
    const bigW=(aw-gap)*.55,pairW=aw-gap-bigW,smallW=(aw-3*gap)/4
    geo.rects=style==='first'
      ?[[m,m,bigW,bigRow],[m+bigW+gap,m,pairW,bigRow],
        ...[0,1,2,3].map(i=>[m+i*(smallW+gap),m+bigRow+gap,smallW,smallRow])]
      :[...[0,1,2,3].map(i=>[m+i*(smallW+gap),m,smallW,smallRow]),
        [m,m+smallRow+gap,pairW,bigRow],[m+pairW+gap,m+smallRow+gap,bigW,bigRow]]
  }
  if(kind==='grid'&&['left','right'].includes(style)){
    const side=(aw-gap)*.37,main=aw-gap-side,small=(ah-2*gap)/3
    const right=style==='right'
    geo.rects=[[right?m+side+gap:m,m,main,ah],...[0,1,2].map(i=>[right?m:m+main+gap,m+i*(small+gap),side,small])]
  }
  geo.rects=geo.rects.map(([x,y,b,t],i)=>{
    const s=Math.min(b,t)
    if(style==='instant')return [x+s*.045,y+s*.04,b-s*.09,t-s*.17]
    if(style==='cinema')return [x+s*.046,y+s*.08,b-s*.092,t-s*.16]
    if(style==='tape')return [x+s*.075,y+s*.075,b-s*.15,t-s*.15]
    if(style==='postcard')return [x+s*.035,y+s*.035,b*.735-s*.07,t-s*.07]
    if(style==='postage'||style==='ticket')return [x+s*.038,y+s*.038,b-s*.076,t-s*.076]
    return [x,y,b,t]
  })
  geo.pw=geo.rects[0][2];geo.ph=geo.rects[0][3]
  return geo
}
function photoWindow(g,shot,rect,i,style,c,filter){
  const [x,y,w,h]=rect, min=Math.min(w,h)
  const paper='#fffaf1',ink=c.detailColor
  g.save()
  g.translate(x+w/2,y+h/2)
  if(style==='tape')g.rotate(i%2?.042:-.043)
  g.translate(-w/2,-h/2)
  const mat=(mx,my,bottom,fill,round=0)=>{
    g.beginPath();g.roundRect(-mx,-my,w+mx*2,h+my+bottom,round)
    g.fillStyle=fill;g.fill()
  }
  if(style==='instant')mat(min*.047,min*.042,min*.134,paper)
  if(style==='tape')mat(min*.03,min*.03,min*.03,paper)
  if(style==='cinema'){
    mat(min*.048,min*.085,min*.085,'#171516',min*.012)
    g.fillStyle='#fff6d8'
    const holes=Math.max(6,Math.round(w/(min*.093)))
    for(let j=0;j<holes;j++)for(const a of [-min*.061,h+min*.022]){
      g.beginPath();g.roundRect((j+.5)*w/holes-min*.025,a,min*.05,min*.038,min*.008);g.fill()
    }
  }
  if(style==='postcard'){
    mat(min*.035,min*.035,min*.035,paper)
    g.strokeStyle=c.ink;g.lineWidth=min*.003
    g.setLineDash([min*.018,min*.014])
    g.beginPath();g.moveTo(w+min*.064,0);g.lineTo(w+min*.064,h);g.stroke()
    g.setLineDash([])
    const left=w+min*.12, extent=w*.325
    g.strokeStyle=ink
    for(let j=0;j<4;j++){g.beginPath();g.moveTo(left,h*(.53+.105*j));g.lineTo(left+extent,h*(.53+.105*j));g.stroke()}
    g.strokeRect(left+extent-min*.22,min*.04,min*.22,min*.26)
    motif(g,'Hearts',left+extent-min*.11,min*.17,min*.065,1,ink)
    g.save();g.translate(left+extent-min*.22,min*.23);g.rotate(-.3)
    g.beginPath();g.arc(0,0,min*.105,0,2*Math.PI);g.stroke()
    g.beginPath();g.arc(0,0,min*.09,0,2*Math.PI);g.stroke()
    for(const y0 of [-.04,0,.04]){g.beginPath();g.moveTo(-min*.24,min*y0);g.lineTo(min*.055,min*y0);g.stroke()}
    g.restore()
  }
  if(style==='postage'||style==='ticket')mat(min*.039,min*.039,min*.039,paper)
  if(['postage','scallop','ticket'].includes(style)){
    const r=style==='ticket'?min*.062:min*.024
    const offset=style==='scallop'?0:min*.039
    g.fillStyle=c.color
    for(let k=0;k<4;k++){
      if(k%2===0&&style==='ticket')continue
      const length=(k%2?h:w)+2*offset
      const n=style==='ticket'?1:Math.floor(length/(r*2.6))
      for(let j=0;j<n;j++){
        const a=(j+.5)*length/n-offset
        g.beginPath();g.arc(k%2?(k===1?w+offset:-offset):a,k%2?a:(k===2?h+offset:-offset),r,0,Math.PI*2);g.fill()
      }
    }
  }
  g.save();g.beginPath()
  if(style==='arch'){
    const r=Math.min(w/2,h*.68)
    g.moveTo(0,h);g.lineTo(0,r);g.ellipse(w/2,r,w/2,r,0,Math.PI,Math.PI*2);g.lineTo(w,h);g.closePath()
  }else if(style==='oval')g.ellipse(w/2,h/2,w/2,h/2,0,0,Math.PI*2)
  else if(style==='cut'){
    const a=min*.13
    for(const [u,v] of [[a,0],[w-a,0],[w,a],[w,h-a],[w-a,h],[a,h],[0,h-a],[0,a]])g.lineTo(u,v)
    g.closePath()
  }else g.roundRect(0,0,w,h,style==='classic'?c.curve:Math.min(min*.045,c.curve))
  g.clip();g.filter=looks[filter]||'none'
  crop(g,shot,0,0,w,h)
  g.restore()
  if(style==='scallop'||style==='ticket'){
    const r=style==='ticket'?min*.066:min*.024
    g.fillStyle=c.color
    for(let k=0;k<4;k++){
      if(style==='ticket'&&k%2===0)continue
      const length=k%2?h:w
      const n=style==='ticket'?1:Math.floor(length/(r*2.6))
      for(let j=0;j<n;j++){
        const a=(j+.5)*length/n
        g.beginPath();g.arc(k%2?(k===1?w:0):a,k%2?a:(k===2?h:0),r,0,Math.PI*2);g.fill()
      }
    }
  }
  if(style==='viewfinder'){
    g.strokeStyle='#fff';g.lineWidth=min*.007
    for(const [u,v] of [[1,1],[1,-1],[-1,1],[-1,-1]]){
      g.save();g.translate(u>0?0:w,v>0?0:h);g.scale(u,v)
      g.beginPath();g.moveTo(min*.05,min*.16);g.lineTo(min*.05,min*.05);g.lineTo(min*.16,min*.05);g.stroke();g.restore()
    }
    g.fillStyle='#e73547';g.beginPath();g.arc(min*.105,min*.105,min*.023,0,2*Math.PI);g.fill()
  }
  if(style==='tape'){
    g.save();g.translate(w/2,-min*.018);g.rotate(i%2?-.06:.06)
    g.fillStyle='#ebd9adcf';g.fillRect(-min*.18,-min*.045,min*.36,min*.09)
    g.restore()
  }
  g.restore()
}
function frameAccents(g,c,geo){
  const [, , , , , ,a,b]=themes[c.frame]
  if(!c.frameArt||a===undefined)return
  const {w,h,m,rects}=geo
  const size=Math.min(w,h)*.205
  const inset=Math.max(size*.52,m*1.25)
  const y=rects.at(-1)[1]+rects.at(-1)[3]
  placeSticker(g,a,inset,inset,size,-13)
  placeSticker(g,b,w-inset,Math.min(h-inset,y-size*.28),size*.97,12)
}
