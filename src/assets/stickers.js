'use strict'
// Original artwork is drawn in a 100-unit square, then cached with a die-cut white edge.
const stickerGroups=[
  ['Treats','Honey bee','Taro tea','Soft serve','Strawberry','Peach','Cherries','Donut','Birthday cake'],
  ['Love','Candy heart','Flying heart','Love letter','Satin bow','Present','Cupid','Wedding rings','Kiss'],
  ['Party','Crown','Party hat','Balloon','Disco ball','Camera','Music','Party popper','Microphone'],
  ['Garden','Daisy','Sunflower','Tulip','Butterfly','Cactus','Sakura','Mushroom','Palm tree'],
  ['Pals','Kitten','Puppy','Bunny','Bear','Frog','Panda','Chick','Fox'],
  ['Sky & style','Lucky star','Sparkle','Sunshine','Moon','Rainbow','Saturn','Smiley','Sunglasses'],
  ['Holidays','Christmas tree','Santa hat','Snowman','Gingerbread','Stocking','Bauble','Midnight clock','Fireworks'],
  ['Adventures','Seashell','Sea turtle','Joystick','Pixel pal','Suitcase','Jet plane','Swan','Diamond']
]
const stickerNames=stickerGroups.flatMap(row=>row.slice(1))
const stickerCache=new Map()
function stickerImage(id){
  if(stickerCache.has(id))return stickerCache.get(id)
  const side=480,art=makeCanvas(side,side),g=art.getContext('2d')
  const dark='#36212c',white='#fffaf2',pink='#ff9bae',rose='#ec4063',red='#ef4251',gold='#ffca48',
    orange='#ff9238',mint='#78dcc2',green='#459c62',leaf='#96d967',blue='#79c8f4',violet='#ab94ed',cream='#ffe0b0'
  g.translate(40,40);g.scale(4,4);g.lineJoin=g.lineCap='round'
  function paint(fill,stroke,width){
    if(fill){g.fillStyle=fill;g.fill()}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke()}
  }
  function path(d,fill,stroke=dark,width=3.3){
    g.beginPath()
    const p=new Path2D(d)
    if(fill){g.fillStyle=fill;g.fill(p)}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke(p)}
  }
  const line=(d,c=dark,w=3.3)=>path(d,null,c,w)
  function oval(x,y,rx,ry,c,stroke=dark,w=3.3,a=0){
    g.beginPath();g.ellipse(x,y,rx,ry,a,0,Math.PI*2);paint(c,stroke,w)
  }
  const dot=(x,y,r,c=dark)=>oval(x,y,r,r,c,null)
  function box(x,y,w,h,r,color,stroke=dark,width=3.3){
    g.beginPath();g.roundRect(x,y,w,h,r);paint(color,stroke,width)
  }
  function at(x,y,angle,scale,fn){
    g.save();g.translate(x,y);g.rotate(angle);g.scale(scale,scale);fn();g.restore()
  }
  function spin(n,fn){for(let i=0;i<n;i++)at(50,50,i*Math.PI*2/n,1,()=>fn(i))}
  function face(x=50,y=52,s=1){
    at(x,y,0,s,()=>{
      oval(-18,6,5.5,3,pink,null);oval(18,6,5.5,3,pink,null)
      for(const d of [-12,12]){oval(d,0,2.9,4.3,dark,null);dot(d-.6,-1.6,.9,white)}
      line('M-5 4Q0 12 5 4',dark,2.8)
    })
  }
  function spark(x,y,r,c=gold){at(x,y,0,r/10,()=>path('M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10Z',c,dark,1.8))}
  function heart(x,y,r,c=rose){
    at(x,y,0,r/40,()=>{
      path('M0 36C-77-8-26-57 0-25C26-57 77-8 0 36Z',c,dark,3.6)
      line('M-30-10Q-30-24-19-24',white,5)
    })
  }
  function star(cx,cy,r,color){
    const pts=Array.from({length:10},(_,i)=>{
      const a=i*Math.PI/5,radius=i%2?r*.53:r
      return (i?'L':'M')+(cx+Math.sin(a)*radius)+' '+(cy-Math.cos(a)*radius)
    }).join('')
    path(pts+'Z',color,dark,3.6)
  }
  switch(id){
    case 0:
      oval(34,28,14,22,'#e5f8ff',dark,3.5,-.6);oval(61,26,13,20,'#cbeafc',dark,3.5,.63)
      path('M14 53L3 64L19 67Z',dark)
      oval(50,60,40,29,gold)
      path('M32 35Q22 60 33 85L46 89Q34 59 46 32Z',dark,null)
      line('M71 38Q72 19 80 16M81 45Q87 32 94 33')
      dot(80,16,4);dot(94,33,4);face(66,56,.86);break
    case 1:
      path('M45 28L54 2L66 6L58 32',pink)
      path('M17 29H83L74 88Q73 95 66 95H34Q27 95 26 88Z','#dac9ff')
      path('M25 68Q40 60 55 68T76 66L73 88Q72 93 65 93H34Q29 93 28 88Z',violet,null)
      box(12,21,76,13,5,white)
      line('M29 41L32 58',white,4);face(52,50,.87)
      for(const [x,y] of [[35,75],[46,82],[58,73],[67,83]])dot(x,y,4.8)
      break
    case 2:
      path('M23 51H77L55 93Q50 99 45 93Z',gold)
      line('M34 59L55 83M54 57L64 68M66 59L45 81M46 58L39 67','#ba642f',2.4)
      path('M17 54Q9 44 24 37Q19 27 35 22Q33 13 52 3Q51 13 65 18Q76 23 72 30Q88 35 81 43Q94 57 76 59H26Q20 59 17 54Z',pink)
      line('M24 37Q37 35 48 30M35 22L45 20M81 43L68 43','#bb3257',3);face(52,43,.8);break
    case 3:
      path('M49 94Q33 91 15 51C6 22 31 19 49 26C68 18 98 22 85 54Q63 96 49 94Z',red)
      for(const [x,y] of [[25,44],[31,64],[45,78],[57,68],[73,49],[64,39],[40,49],[50,58]])oval(x,y,2.4,4,cream,null)
      path('M46 18L43 4L53 5L54 18Q67 9 81 12L67 24L77 34L55 30L46 42L40 29L20 34L32 23L18 13Q36 10 46 18Z',leaf);break
    case 4:
      path('M48 28Q52 4 80 8Q75 32 48 28Z',leaf)
      path('M50 26C3 2-17 69 50 93C113 72 100 7 50 26Z','#ffa68d')
      line('M50 26Q67 39 62 58','#db5850',3);line('M18 47Q18 34 31 31',white,5);face(49,59);break
    case 5:
      line('M24 64Q39 44 55 10Q68 29 73 62',green,5)
      path('M55 13Q25-1 14 25Q38 31 55 13Z',leaf)
      oval(26,71,21,21,red);oval(73,64,21,22,'#c72451')
      line('M13 69Q15 61 21 60M61 63Q62 55 69 53',white,4);break
    case 6:
      oval(50,54,43,38,orange);oval(50,46,43,36,pink)
      oval(50,46,14,12,cream);line('M36 47Q50 35 64 47','#b06839',4)
      for(let k=0;k<14;k++)at(50+30*Math.sin(k*.45),46+24*Math.cos(k*.45),k*2,1,()=>line('M-3 0H3',[white,blue,gold,rose][k%4],3.7))
      break
    case 7:
      box(46,20,9,26,2,blue);path('M50 3Q36 21 50 22Q65 22 50 3Z',gold)
      box(12,45,76,45,5,cream);line('M15 73H85',pink,6)
      path('M11 54V46Q11 35 22 35H78Q89 35 89 46V58Q81 68 75 56Q73 49 68 56V66Q62 73 56 63V56Q50 48 45 56Q39 64 33 56Q27 47 25 58Q19 68 11 54Z',pink)
      box(5,87,90,8,4,white);dot(24,34,6,red);dot(75,34,6,red);break
    case 8:heart(50,50,45);face(50,47,1.22);break
    case 9:
      for(const d of [1,-1]){g.save();g.translate(50,50);g.scale(d,1);path('M15-5Q31-7 47-26Q51-10 39-2Q49 2 34 9Q42 19 20 19Z',white);g.restore()}
      heart(50,54,30,pink);spark(51,13,9);break
    case 10:
      path('M8 40L50 10L92 40V87H8Z',pink);path('M8 40L50 65L92 40V87H8Z',white)
      line('M8 86L40 60M92 86L60 60',dark,2.8);heart(50,54,19);break
    case 11:
      path('M39 45Q32 72 14 80L29 81L35 94Q51 75 50 51Q56 85 73 92L74 80L91 75Q68 68 60 43Z',rose)
      path('M50 37Q10-4 8 28Q-3 70 46 49H55Q103 70 92 28Q90-4 50 37Z',pink)
      line('M27 35L47 43L25 46M73 35L53 43L75 46','#b02548',3)
      box(40,29,20,26,8,rose);break
    case 12:
      path('M50 31Q18 1 16 22Q16 33 50 33Q84 33 84 22Q80 1 50 31Z',rose)
      box(15,38,70,52,5,pink);box(9,30,82,18,4,red);box(42,30,16,60,1,gold);break
    case 13:
      line('M10 90L88 12',dark,7);line('M10 90L88 12',gold,3)
      heart(48,52,35,pink);path('M65 11L94 5L88 34Z',rose);path('M7 95L8 76L22 63L22 79L38 79L23 94Z',rose);break
    case 14:
      for(const x of [35,66]){oval(x,60,27,27,null,dark,11);oval(x,60,27,27,null,gold,6)}
      path('M16 22L24 10H46L54 22L35 39Z','#9ee7ff')
      line('M16 22H54M30 10L27 22L35 39L44 22L40 10',dark,1.8);spark(77,19,11);break
    case 15:
      path('M4 50Q30 33 37 25Q45 21 50 30Q55 21 63 25Q70 33 96 50Q52 108 4 50Z',red)
      path('M7 50Q34 40 50 48Q66 40 93 50Q48 65 7 50Z','#83233d',dark,2)
      line('M35 65Q49 72 61 65',pink,4);break
    case 16:
      path('M10 27L32 48L50 12L68 48L90 27L79 80H21Z',gold)
      for(const [x,y] of [[10,27],[50,12],[90,27]])oval(x,y,6,6,rose)
      box(18,73,64,13,5,orange);path('M50 42L58 54L50 65L42 54Z',mint);break
    case 17:
      path('M49 11L9 82Q52 103 91 82Z',blue);path('M30 47L42 25L69 48L81 69ZM12 80L22 62L66 89L41 91Z',gold,null)
      path('M49 11L9 82Q52 103 91 82Z',null);oval(49,13,10,10,rose);spark(80,26,10);break
    case 18:
      line('M50 64Q32 75 49 81T47 98',dark,2.7)
      path('M50 69C7 46 14 5 50 5C86 5 93 46 50 69L56 75H44Z',rose)
      line('M29 29Q30 17 42 15',white,4);face(51,38,.83);break
    case 19:
      oval(49,54,38,38,'#c2cafa')
      for(const d of [0,1]){at(49,54,d*1.57,1,()=>{line('M-38 0H38M-33-18H33M-33 18H33M0-38V38M-20-32Q-32 0-20 32M20-32Q32 0 20 32','#66629e',1.7)})}
      spark(22,21,13,white);spark(78,30,17);spark(72,80,10,white);break
    case 20:
      path('M30 32L36 15H64L70 32',dark);box(13,20,13,10,2,gold);box(5,28,90,56,10,pink)
      box(6,42,88,28,2,rose);oval(50,55,23,23,white);oval(50,55,16,16,'#564873');dot(45,50,5,white);dot(82,36,4,gold);break
    case 21:
      path('M29 71V24L85 9V62H76V31L38 41V71Z',violet);oval(24,76,16,12,pink,dark,3,-.35)
      oval(72,65,16,12,blue,dark,3,-.35);spark(13,31,8);spark(62,86,8);break
    case 22:
      path('M11 90L28 31L69 72Z',gold);path('M18 67L23 51L48 78L33 83Z',rose,null)
      oval(49,51,29,10,orange,dark,3,.8)
      line('M42 42Q25 24 45 21T40 5',rose,5);line('M56 56Q65 37 81 54T95 39',blue,5)
      star(73,22,14,gold);dot(15,22,4,mint);dot(77,81,4,rose);break
    case 23:
      path('M12 81L48 34L71 53L24 94Z',violet);oval(65,33,25,25,pink)
      line('M46 17L80 51M38 50L51 62',dark,5);spark(22,25,10);spark(79,77,8);break
    case 24:case 25:
      spin(id===24?8:12,()=>oval(0,-25,id===24?12:8,19,id===24?white:gold,dark,2.7))
      oval(50,50,22,22,id===24?gold:'#b77042');face(50,48,.74);break
    case 26:
      line('M50 53V93',green,6);path('M50 90Q20 90 15 62Q41 64 50 90Q58 61 86 62Q79 92 50 90Z',leaf)
      path('M17 10L38 26L50 5L62 26L83 10V32C83 75 17 75 17 32Z',pink);line('M27 28Q25 43 38 49',white,4);break
    case 27:
      for(const d of [1,-1]){g.save();g.translate(50,50);g.scale(d,1)
        path('M0 3C12-60 73-47 31 3C68 24 15 66 0 6Z',violet)
        oval(23,-16,9,13,pink,null,0,.6);dot(21,18,7,gold);line('M0-5Q4-22 14-28');g.restore()}
      oval(50,53,5,21,dark);break
    case 28:
      path('M38 76V58Q10 60 10 36Q10 23 23 29Q25 31 25 40Q26 44 38 44V21C38 2 62 2 62 21V53Q76 54 76 39Q91 26 91 47Q90 69 62 68V76Z',leaf)
      path('M28 72H72L67 94H33Z',orange);box(25,69,50,10,4,pink);face(50,37,.53);break
    case 29:
      spin(5,()=>path('M0 3Q-29-25-10-42L0-36L10-42Q29-25 0 3Z','#ffc1d8',dark,2))
      spin(10,()=>{line('M0 0V18',rose,2);dot(0,18,2.4,gold)});dot(50,50,8,gold);break
    case 30:
      path('M39 40L23 83C17 99 83 99 77 83L61 40Z',cream)
      path('M6 53C6-10 94-10 94 53Q91 65 50 56Q9 65 6 53Z',red)
      dot(31,37,9,white);dot(55,21,7,white);dot(71,45,8,white);face(50,70,.69);break
    case 31:
      path('M56 34Q37 61 43 93H62Q50 68 61 33Z','#c37641')
      line('M44 83H55M44 70H54M46 56H54','#784729',2)
      path('M54 32Q23 6 6 43L40 36Q11 39 15 70Q26 46 52 42Q78 47 83 68Q90 38 66 36L95 39Q83 7 56 30Q70 9 77 8Q58 0 54 23Q42 2 25 10Q41 16 54 32Z',leaf)
      oval(49,41,7,7,orange);oval(63,40,7,7,orange);break
    case 32:case 33:case 34:case 35:case 36:case 37:case 38:case 39:{
      const fur=[cream,'#ffd291',white,'#b77c54',leaf,white,gold,orange][id-32]
      for(const d of [-1,1]){
        const x=50+26*d
        if(id===32||id===39){
          path('M'+(x-15)+' 46l'+(15+d*11)+' -36L'+(x+15)+' 45Z',fur)
          oval(x+d*5,33,5,11,pink,null,0,d*.33)
        }
        if(id===34){oval(50+15*d,27,11,24,fur,dark,3,d*.22);oval(50+15*d,23,5,15,pink,null,0,d*.22)}
        if([35,37].includes(id)){oval(x,31,15,15,id===37?dark:fur);dot(x,31,8,id===37?dark:pink)}
      }
      oval(50,id===34?64:57,id===34?36:40,id===34?29:35,fur)
      if(id===33)for(const d of [-1,1])oval(50+d*34,47,11,26,'#825139',dark,3.3,-d*.3)
      if(id===36)for(const x of [29,71]){oval(x,33,14,15,leaf);dot(x,31,9,white);dot(x,31,5)}
      if(id===39)path('M13 61Q37 53 50 72Q66 54 87 61C72 100 29 101 13 61Z',white,null)
      if(id===37)for(const d of [-1,1])oval(50+15*d,54,10,14,dark,null,0,d*.45)
      if([33,35,37].includes(id))oval(50,68,15,12,cream,null)
      const cy=id===34?62:54
      for(const d of [-1,1]){
        if(id!==36)oval(50+15*d,cy,3.3,4.9,id===37?white:dark,null)
        oval(50+d*25,cy+10,5,3,pink,null)
      }
      if(id===38)path('M40 61L50 54L60 61L50 69Z',orange)
      else if(id===36)line('M35 56Q50 73 65 56')
      else at(50,cy+7,0,1,()=>{
        oval(0,0,4.7,3.4,id===34?rose:dark,null);line('M0 2Q-4 12-10 6M0 2Q4 12 10 6',dark,2.6)
      })
      if(id===32)line('M21 66L4 63M21 71L5 74M79 66L96 63M79 71L95 74',dark,2.5)
      break
    }
    case 40:star(50,51,46,gold);face(50,49,.86);break
    case 41:spark(40,56,36);spark(79,23,15,pink);spark(78,73,12,blue);break
    case 42:spin(12,()=>line('M0-46V-37',orange,5.2));oval(50,50,31,31,gold);face(50,47,1.15);break
    case 43:
      path('M54 6C-18 9 2 116 89 78C48 82 28 32 54 6Z',gold);star(72,36,19,pink);spark(87,9,7);break
    case 44:
      for(const [i,c] of [rose,orange,gold,mint,blue].entries())oval(50,61,43-i*6,43-i*6,null,c,6)
      g.clearRect(-10,62,120,50)
      for(const x of [22,78])at(x,68,0,.9,()=>path('M-18 8Q-26-7-13-8Q-10-24 4-19Q12-20 14-9Q30-4 18 8Z',white));break
    case 45:
      oval(49,52,32,32,violet);path('M18 44Q44 54 76 33L80 43Q50 63 17 52Z',pink,null)
      line('M19 56Q-17 84 49 64Q122 39 80 43',dark,10)
      line('M19 56Q-17 84 49 64Q122 39 80 43',gold,5)
      spark(16,21,10);spark(85,78,9);break
    case 46:
      oval(50,50,42,42,gold);oval(37,38,4.6,10,dark,null);oval(63,38,4.6,10,dark,null)
      line('M24 57C33 84 67 84 76 57M20 59L28 55M72 55L80 59',dark,4);break
    case 47:
      path('M5 32Q24 26 44 33L56 33Q77 26 95 32L92 53C87 79 59 73 56 48Q50 41 44 48C42 74 13 79 8 53Z','#353049',dark,4)
      line('M16 49L26 38M23 56L38 39M64 49L74 38M71 56L86 39',blue,4);spark(82,23,11);break
    case 48:
      box(42,72,16,23,3,'#ab6645')
      path('M50 11L24 43H34L16 64H27L8 84Q50 92 92 84L73 64H84L66 43H76Z',green)
      line('M28 65Q49 71 71 55M35 43Q46 48 63 39',gold,4)
      star(50,15,14,gold);dot(36,55,4,red);dot(63,73,5,pink);dot(42,78,3,white);break
    case 49:
      path('M9 75C19 19 42 1 64 15Q84 27 87 47L70 54L59 40L77 76Z',red)
      line('M59 40L53 31M21 58Q25 40 34 33',rose,5)
      box(5,65,79,22,10,white);oval(84,52,13,13,white);break
    case 50:
      oval(50,70,32,26,white);oval(50,37,25,24,white)
      box(32,5,36,17,7,blue);box(23,17,54,9,4,mint)
      face(50,37,.92);box(24,54,52,11,5,red);box(60,58,11,23,4,red)
      dot(48,73,3);dot(48,84,3);break
    case 51:
      path('M35 38C13-2 87-2 65 38L83 34C100 31 100 53 84 56L68 59L81 79C90 96 68 103 61 91L50 76L39 91C30 105 10 95 19 78L32 59L15 56C-1 53 0 32 16 34Z','#ce8042')
      face(50,24,.9);line('M22 37L19 53M78 37L81 53M25 75L38 83M62 83L75 75',white,4)
      dot(50,49,4,red);dot(50,62,4,mint);break
    case 52:
      path('M40 19H81V67Q80 95 57 94H26C-4 94 1 60 22 60H40Z',red)
      path('M62 91Q57 66 81 64Q81 86 62 91Z',green)
      path('M24 60Q40 78 27 94C-1 94 1 61 24 60Z',green)
      box(33,8,55,23,8,white);star(60,48,12,gold);break
    case 53:
      oval(50,15,9,11,null,dark,4);box(37,17,26,13,3,gold)
      oval(50,60,36,36,red);line('M20 41L32 54L44 42L56 54L68 42L80 49',gold,5)
      line('M25 70Q50 83 77 69',white,4);spark(40,62,6);spark(86,22,10);break
    case 54:
      oval(50,50,44,44,gold);oval(50,50,36,36,'#302247')
      spin(12,()=>line('M0-30V-26',cream,3))
      line('M50 27V50L37 36',white,5);dot(50,50,5,gold);spark(84,19,13);spark(15,78,10,pink);break
    case 55:
      spin(12,i=>{
        const c=[gold,pink,blue,mint][i%4]
        line('M0-17L3-33',dark,8);line('M0-17L3-33',c,4.5)
        if(i%2===0)oval(5,-43,4,4,c,dark,2)
      })
      star(50,50,14,gold);spark(15,17,11,pink);spark(85,84,11);break
    case 56:
      path('M39 82Q29 99 50 95Q71 99 61 82Z',rose)
      path('M40 86C5 68-9 38 17 37Q11 15 34 21Q48-6 65 21Q89 13 83 37C108 39 93 69 60 86Z',pink)
      line('M20 41L43 76L34 26M80 41L57 76L65 26M50 18V74',white,4)
      oval(50,78,12,12,cream);dot(47,74,3,white);break
    case 57:
      for(const [x,y,a] of [[19,45,-.8],[81,45,.8],[26,81,.5],[74,81,-.5]])oval(x,y,10,16,leaf,dark,3,a)
      oval(50,58,30,34,green);path('M50 36L68 47V68L50 79L32 68V47Z',mint)
      line('M32 47L24 42M68 47L76 42M32 68L23 75M68 68L77 75M50 79V91',dark,2.5)
      oval(50,21,21,17,leaf);face(50,19,.89);break
    case 58:
      path('M8 61L45 48L93 60V80L50 95L8 80Z',violet)
      path('M8 61L45 48L93 60L50 75Z',blue)
      line('M50 75V93M36 60V29',dark,6)
      oval(36,25,18,18,red);dot(30,19,5,white);oval(68,59,9,5,gold);break
    case 59:
      path('M10 89V28H21V17H33V7H67V17H79V28H90V89H78V80H63V89H49V80H34V89H23V80H10Z',mint,dark,4)
      for(const x of [22,58]){box(x,32,21,23,1,white);box(x+8,41,10,12,1,dark)}
      line('M40 65H60',dark,4);box(18,61,12,5,1,pink,null);box(70,61,12,5,1,pink,null);break
    case 60:
      box(35,11,30,22,6,null,dark,6);box(6,26,88,60,8,orange)
      for(const x of [20,72]){box(x,26,9,60,2,cream);box(x-2,46,13,10,2,gold)}
      heart(50,54,16);line('M21 87V91M78 87V91',dark,6);break
    case 61:
      path('M6 49L40 34L43 15Q50-6 57 15L60 34L94 49V62L59 55L56 76L69 86V93L50 90L31 93V86L44 76L41 55L6 62Z',white)
      path('M43 28Q50 24 57 28L56 22Q50 18 44 22Z',blue)
      line('M12 53L32 45M88 53L68 45',red,5);spark(83,17,12);break
    case 62:
      path('M6 57Q29 53 42 61C19 7 80-13 80 24Q77 38 68 27C56 16 42 32 65 53C95 85 29 111 6 57Z',white)
      path('M78 23L95 33L74 32Z',orange);dot(69,18,3);dot(64,25,3,pink)
      path('M19 40Q46 41 58 67Q49 87 26 71Q34 70 38 65Q22 58 19 40Z',cream)
      line('M18 92H78M73 80H91',blue,4);break
    case 63:
      path('M6 38L26 15H74L94 38L50 90Z',blue)
      path('M6 38L26 15H74L94 38Z',mint)
      path('M31 38L50 15L69 38L50 90Z','#e3faff')
      line('M26 15L31 38H69L74 15',dark,3);spark(81,17,14);spark(18,71,10,pink);break
    default:throw Error('Unknown sticker')
  }
  const output=makeCanvas(side,side),edge=output.getContext('2d')
  for(let i=0;i<24;i++)edge.drawImage(art,Math.cos(i*Math.PI/12)*16,Math.sin(i*Math.PI/12)*16)
  edge.globalCompositeOperation='source-in';edge.fillStyle='#fff';edge.fillRect(0,0,side,side)
  edge.globalCompositeOperation='source-over';edge.drawImage(art,0,0)
  stickerCache.set(id,output)
  return output
}
function placeSticker(g,id,x,y,size,angle){
  g.save();g.translate(x,y);g.rotate(angle*Math.PI/180)
  g.drawImage(stickerImage(id),-size/2,-size/2,size,size)
  g.restore()
}
function drawStickers(g,items){
  const {width,height}=g.canvas
  for(const {id,x,y,size,angle} of items||[])
    placeSticker(g,id,x*width,y*height,size*Math.min(width,height),angle)
}
