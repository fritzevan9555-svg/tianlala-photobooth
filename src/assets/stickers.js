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
  ['Adventures','Seashell','Sea turtle','Joystick','Pixel pal','Suitcase','Jet plane','Swan','Diamond'],
  ['Tea bar','Brown sugar','Matcha','Mango tea','Berry milk','Lemon tea','Coconut','Honey pot','Mochi twins'],
  ['Indonesia','Merah Putih','Monas','Tumpeng','Ketupat','Batik fan','Satay','Angklung','Kue lapis'],
  ['Photo props','Heart shades','Mustache','Tiara','Cat ears','Bunny ears','Top hat','Red lips','Bow tie'],
  ['Buddies','Capybara','Hamster','Penguin','Koala','Axolotl','Otter','Red panda','Shiba'],
  ['Sea life','Whale','Shark','Octopus','Jellyfish','Crab','Clownfish','Starfish','Seal'],
  ['Space','Rocket','Astronaut','UFO','Alien','Earth','Comet','Big Dipper','Telescope'],
  ['Milestones','Grad cap','Diploma','Rosette','Trophy','Bouquet','Tiered cake','Admit one','Instant photo'],
  ['Say it','Besties','Cieee!','Mantap!','Gemoy','LOL!','Yay!','Love you','Makasih!']
]
// The saved numeric IDs follow the list above. Only the picker changes order.
const stickerOrder=[8,9,10,11,12,13,14,15,0,1,2,3,4,5,6,7]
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
    // Tea bar
    case 64:
      line('M61 24L72 6',dark,13);line('M61 24L72 6',rose,7)
      path('M17 26H83L75 87Q74 95 66 95H34Q26 95 25 87Z','#ca7644')
      path('M20 29H80L78 49Q70 38 66 60T54 51Q50 37 45 60T32 50Q29 42 22 47Z',cream,null)
      box(12,18,76,13,6,white)
      for(const [x,y] of [[34,77],[46,85],[55,74],[66,83],[70,68]])dot(x,y,5)
      line('M30 37L33 58',white,4);heart(50,49,14);spark(89,55,9);break
    case 65:
      oval(78,54,18,19,null,dark,11);oval(78,54,18,19,null,mint,5)
      path('M8 34H79Q80 86 48 86H39Q9 86 8 34Z',mint)
      oval(43,34,35,13,leaf)
      path('M42 40Q15 28 33 27Q40 26 43 31Q50 23 57 28Q63 33 42 40',white,null)
      line('M27 16Q20 11 28 5M48 16Q41 11 49 5',dark,3);face(44,60,.9);break
    case 66:
      path('M47 36L62 4L73 8L59 41Z',mint)
      path('M14 35H84L75 85Q74 94 66 94H32Q24 94 23 85Z',gold)
      path('M18 41Q30 48 49 42T80 41L79 58Q61 53 40 59T21 58Z',orange,null)
      for(const [x,y] of [[24,24],[37,14],[50,25],[62,16],[71,28]])box(x-7,y-6,16,15,4,orange,dark,2.4)
      box(9,31,80,9,4,white);face(50,69,.95);spark(89,19,8);break
    case 67:
      path('M35 18V9H65V19Q82 32 80 40V86Q80 95 72 95H28Q20 95 20 86V40Q18 32 35 18Z',white)
      box(30,4,40,15,4,rose)
      for(let x=38;x<66;x+=8)line('M'+x+' 8v6',pink,2)
      box(20,40,60,43,3,pink)
      path('M50 76Q20 47 49 51Q81 46 50 76Z',red)
      path('M49 52L39 46L48 48L53 44L54 49L62 47L56 54Z',leaf,dark,2)
      dot(45,58,2,white);dot(52,65,2,white);spark(87,30,8);break
    case 68:
      path('M39 42L23 7H10V15H18L31 46Z',rose)
      path('M16 32H81L73 91H25Z',orange)
      path('M23 37L46 34L48 50L30 54ZM55 40L73 43L70 58L51 54Z',cream,dark,2)
      oval(72,27,22,22,gold);oval(72,27,17,17,'#fff3aa',white,2)
      line('M72 10V44M55 27H89M60 15L84 39M60 39L84 15','#efad25',2.5)
      line('M16 32H81');face(49,69,.89);break
    case 69:
      path('M40 46L67 5L77 12L53 50Z',pink)
      oval(49,60,40,34,'#b97342')
      oval(49,41,35,18,white);oval(49,42,26,10,'#a6e8ef',dark,2.3)
      line('M19 60L25 70M28 78L32 84M78 63L73 77','#713736',3)
      path('M43 41L61 14L71 21L58 41',pink)
      path('M68 23Q66 7 94 10Q91 34 68 23Z',leaf);face(49,70,.75);break
    case 70:
      box(23,9,54,18,6,'#bf7b51')
      path('M22 26H78Q94 53 85 80Q83 92 71 92H29Q17 92 15 80Q6 53 22 26Z',orange)
      path('M18 23H82Q94 41 82 41Q76 39 75 48T62 46Q62 33 52 41Q46 44 42 36Q37 32 34 49T23 43Q24 38 16 42Q6 40 18 23Z',gold)
      oval(50,66,23,17,cream);face(50,64,.69);spark(86,13,9);break
    case 71:
      oval(50,76,45,13,mint)
      path('M7 59Q9 20 36 20Q61 21 61 60Q62 75 32 75Q5 75 7 59Z',white)
      face(32,47,.8)
      path('M40 66Q43 32 67 32Q91 32 93 66Q94 80 67 80Q38 80 40 66Z',pink)
      face(67,58,.76);heart(67,17,11);break
    // Indonesia
    case 72:
      line('M14 14V94',dark,8);line('M14 14V94',cream,3)
      path('M17 17C43-5 63 36 93 13V68C63 91 43 50 17 72Z',white)
      path('M17 17C43-5 63 36 93 13V40C63 63 43 22 17 44Z','#e92c39')
      oval(14,11,7,7,gold);break
    case 73:
      oval(50,52,41,40,'#94defc');dot(71,36,12,gold)
      path('M42 26Q31 16 46 8L46 17L55 2Q68 24 54 27Z',gold)
      path('M40 24H60L64 71H36Z',white)
      path('M53 26H58L62 70H53Z','#c9af95',null)
      path('M15 63Q50 72 85 63L72 78H28Z',cream)
      path('M31 78H69L80 93H20Z',white);line('M40 84H60M12 93H88')
      spark(18,26,9);spark(87,17,7,pink);break
    case 74:
      oval(50,73,47,20,green)
      path('M20 69L46 12Q50 6 55 13L81 71Q49 86 20 69Z',gold)
      path('M42 23L47 12Q50 6 55 13L60 24L53 22L50 26Z',red)
      line('M39 42L42 39M52 32L55 35M60 48L64 51','#c97a0d',3)
      for(const x of [19,79]){oval(x,65,12,12,leaf);dot(x,65,7,white);dot(x,65,3,green)}
      oval(39,75,12,8,white);dot(39,75,5,orange)
      path('M49 79Q65 77 69 63Q79 81 49 79Z',red);break
    case 75:
      path('M20 7H33L41 36L31 39Z M63 64L79 91L69 95L55 72Z',green)
      at(49,48,Math.PI/4,1,()=>{
        box(-30,-30,60,60,6,leaf)
        for(let i=0;i<4;i++)for(let j=0;j<4;j++)if((i+j)%2)box(-29+i*15,-29+j*15,13,13,2,green,null)
        line('M-15-29V29M0-29V29M15-29V29M-29-15H29M-29 0H29M-29 15H29',dark,1.8)
      })
      spark(81,15,10);break
    case 76:
      path('M50 88L3 49Q50-17 97 49Z','#e85b42')
      for(let i=-3;i<=3;i++)at(50,87,i*.27,1,()=>{
        line('M0 0V-60',dark,3)
        path('M0-27Q-14-46 0-59Q14-46 0-27Z',gold,dark,2);dot(0,-45,3,'#286177')
      })
      oval(50,86,7,7,gold);break
    case 77:
      for(const [x,a] of [[23,-.45],[48,0],[72,.43]])at(x,43,a,1,()=>{
        line('M0-34V50',dark,7);line('M0-34V50',cream,3)
        for(let i=0;i<3;i++){
          box(-11,-27+i*18,22,18,6,['#cc7343','#ed9d53','#b75436'][i])
          line('M-5 '+(-22+i*18)+'l-2 5m10-4l-2 6','#713422',2.4)
        }
      })
      break
    case 78:
      box(14,12,7,79,3,orange);box(80,12,7,79,3,orange)
      box(8,26,84,7,3,cream);box(6,77,88,12,5,gold)
      for(const [x,y] of [[26,8],[46,16],[65,25]]){
        path('M'+x+' '+y+'l12-4V78h-12Z',gold)
        line('M'+(x+4)+' '+(y+7)+'v36',cream,3)
        box(x-1,52,14,6,2,orange,dark,2)
      }
      break
    case 79:
      path('M8 37L52 15L92 34L48 56Z',pink)
      for(let i=0;i<5;i++)path('M8 '+(37+i*8)+'l40 19 44-22v8L48 '+(64+i*8)+'L8 '+(45+i*8)+'Z',[white,leaf,white,pink,white][i],dark,2.2)
      line('M48 57V95',dark,2);heart(51,35,12);break
    // Photo props
    case 80:
      line('M10 40L4 36M42 48Q50 41 58 48M90 40L96 36',rose,7)
      for(const x of [27,73]){
        heart(x,51,24,rose)
        at(x,52,0,.46,()=>path('M0 36C-77-8-26-57 0-25C26-57 77-8 0 36Z','#40254d',null))
        line('M'+(x-11)+' 46l6-6m-4 13l8-8',white,2.4)
      }
      spark(88,22,9);break
    case 81:
      path('M50 41Q36 19 21 43Q9 62 3 41C-1 71 35 78 50 56C65 78 101 71 97 41Q91 62 79 43Q64 19 50 41Z',dark)
      line('M25 47Q33 34 42 42M58 42Q67 34 75 47','#825456',3);break
    case 82:
      path('M6 42Q33 66 50 16Q67 66 94 42L79 76Q50 67 21 76Z',gold)
      for(const x of [8,50,92])oval(x,x===50?15:40,6,6,pink)
      path('M50 30L62 49L50 63L38 49Z',rose)
      for(const x of [25,75])dot(x,59,5,white)
      path('M18 69Q50 59 82 69V78Q50 70 18 78Z',cream);spark(74,26,10);break
    case 83:
      for(const x of [0,100]){
        g.save();g.translate(x,0);if(x)g.scale(-1,1)
        path('M8 68Q2 36 11 9Q33 14 46 44Z',dark)
        path('M14 54Q10 37 15 20Q26 25 36 42Z',pink,null)
        g.restore()
      }
      line('M8 80Q16 39 50 39T92 80',dark,7)
      heart(80,43,13,rose);break
    case 84:
      for(const [x,a] of [[30,-.23],[67,.33]])at(x,37,a,1,()=>{
        oval(0,0,15,33,white);oval(0,3,8,23,pink,null)
      })
      line('M14 89Q20 58 50 58T86 89',dark,11);line('M14 89Q20 58 50 58T86 89',white,5)
      heart(72,61,11);break
    case 85:
      at(50,50,-.15,1,()=>{
        oval(0,22,44,12,dark)
        path('M-29 18L-34-29Q0-40 34-29L29 18Q0 28-29 18Z','#513652')
        path('M-31-1Q0 10 31-1L29 18Q0 28-29 18Z',rose)
        line('M-23-22L-21-11','#c291b3',5)
        star(18,10,9,gold)
      });spark(83,14,10);break
    case 86:
      path('M5 49Q15 43 27 32Q39 22 50 33Q61 22 73 32Q85 43 95 49Q77 80 50 80Q23 80 5 49Z',rose)
      path('M9 49Q30 41 50 48Q70 41 91 49Q51 69 9 49Z',white)
      line('M26 39L35 34M36 68Q47 72 58 69',pink,4);break
    case 87:
      path('M48 44Q6 3 8 40Q15 51 8 64Q7 96 49 62Q93 96 92 64Q85 51 92 40Q94 3 48 44Z',red)
      for(const x of [20,80])for(const y of [38,54,68])dot(x,y,3,white)
      line('M30 47L41 51L31 57M70 47L59 51L69 57','#9a2147')
      box(39,38,22,29,7,rose);break
    // Buddies
    case 88:
      oval(25,31,8,9,'#a7633c');oval(75,31,8,9,'#a7633c')
      box(11,27,78,61,26,'#d29256')
      oval(50,64,20,18,'#a66848',null);oval(50,59,9,6,dark,null)
      line('M50 61V70M43 70Q50 73 57 70M20 54H30M70 54H80')
      dot(21,63,4,pink);dot(79,63,4,pink)
      oval(50,19,16,13,orange);path('M51 9Q56 0 69 6Q63 17 51 9Z',leaf,dark,2.5);break
    case 89:
      for(const x of [22,78])oval(x,25,13,13,pink)
      path('M16 46Q18 10 50 14Q82 10 84 46C117 105-17 105 16 46Z',orange)
      path('M37 19Q50 13 63 19Q47 51 78 51C98 51 96 85 50 85C4 85 2 51 22 51Q53 51 37 19',cream,null)
      dot(32,42,4);dot(68,42,4);dot(24,61,7,pink);dot(76,61,7,pink)
      path('M44 51H56L50 56Z',dark);box(44,58,12,12,2,white,dark,2);line('M50 58V69',dark,1.5);break
    case 90:
      for(const x of [33,67])oval(x,87,14,7,orange)
      path('M15 53C13-8 87-8 85 53Q107 86 84 69C80 94 20 94 16 69Q-7 86 15 53Z','#293653')
      path('M50 33C22 9 7 84 50 83C93 84 78 9 50 33Z',white,null)
      dot(37,44,3.5);dot(63,44,3.5);path('M42 51L50 47L58 51L50 57Z',orange,dark,2)
      box(17,58,66,12,5,rose);box(58,64,12,20,4,rose);break
    case 91:
      for(const x of [21,79]){oval(x,32,18,20,'#b0b9c9');dot(x,33,11,pink)}
      oval(50,54,37,34,'#b0b9c9');oval(50,68,19,15,white,null)
      oval(50,55,9,13,dark);dot(46,51,2.5,white)
      for(const x of [29,71]){dot(x,49,3.6);oval(x,59,6,3,pink,null)}
      line('M45 72Q50 76 55 72',dark,2.5);break
    case 92:
      for(const x of [0,100]){
        g.save();g.translate(x,0);if(x)g.scale(-1,1)
        path('M25 67Q-1 80 6 62L13 56Q-7 42 13 39Q1 9 27 33Z',rose)
        g.restore()
      }
      oval(50,50,36,29,'#ffbbcd');face(50,48,1.3);dot(41,33,2,rose);dot(47,29,2,rose);dot(55,34,2,rose)
      heart(79,19,11);break
    case 93:
      for(const x of [17,83])oval(x,38,10,10,'#925839')
      oval(50,51,39,34,'#b97a4b')
      for(const x of [29,71])dot(x,46,4)
      for(const x of [42,58])oval(x,61,12,10,cream,dark,2.5)
      oval(50,54,8,5,dark,null)
      line('M21 59L5 54M22 64L7 68M79 59L95 54M78 64L93 68',dark,2.5);break
    case 94:
      path('M14 45Q-1 4 34 20L50 15L66 20Q101 4 86 45Z',cream)
      oval(50,53,42,33,'#db6236')
      for(const x of [0,100]){
        g.save();g.translate(x,0);if(x)g.scale(-1,1)
        path('M13 59Q24 27 45 41L35 47L18 71Z',white,null)
        oval(32,54,10,9,'#723e30',null);dot(33,53,4);dot(32,52,1.6,white)
        g.restore()
      }
      oval(50,65,14,11,cream,null);oval(50,60,7,4,dark,null);line('M46 67Q50 72 54 67',dark,2);break
    case 95:
      path('M15 41L12 12Q15 4 34 24Q50 19 66 24Q85 4 88 12L85 41C123 107-23 107 15 41Z',orange)
      path('M12 60Q24 75 42 54H58Q76 75 88 60Q76 87 50 86Q24 87 12 60Z',cream,null)
      for(const x of [30,70]){oval(x,39,6,3,cream,null);dot(x,49,4)}
      oval(50,55,7,4,dark,null);line('M41 61Q50 67 59 61')
      path('M44 64Q50 83 56 64Z',pink,dark,2);break
    // Sea life
    case 96:
      path('M65 57Q76 63 79 54Q60 43 67 27Q82 26 86 40Q91 33 97 35Q100 52 87 56C85 93 17 95 8 66C-7 14 62 21 65 57Z','#67b7ed')
      path('M9 60Q19 75 50 68T83 64Q68 87 40 83Q13 80 9 60Z',white,null)
      path('M40 60Q46 83 60 69L56 59',blue,dark,2.5)
      dot(22,50,4);dot(27,57,4,pink)
      line('M26 23Q20 7 10 16M34 23Q39 6 49 14M30 17V8',blue,5);break
    case 97:
      path('M7 56Q10 33 40 31Q47 9 63 9L60 36Q70 42 76 53L94 39L91 56L97 72L74 65C47 97 5 85 7 56Z','#79aade')
      path('M9 57Q26 48 43 57T72 65Q47 89 22 77Q11 72 9 57Z',white,null)
      path('M16 59Q29 56 44 61Q28 86 16 59Z',rose,dark,2)
      path('M17 59L24 66L29 59L35 67L43 61Q29 56 17 59',white,dark,1.5)
      dot(29,44,4);line('M54 47L57 54M60 46L63 53',dark,2.5);break
    case 98:
      path('M23 58C-16-7 116-7 77 58Q77 68 88 63Q99 62 94 75Q86 90 69 76C71 95 53 96 50 79C47 96 29 95 31 76Q14 90 6 75Q1 62 12 63Q23 68 23 58Z','#ff808c')
      face(50,44,1.14);line('M32 32Q35 25 42 25',white,4)
      for(const x of [15,39,60,85])dot(x,x<30||x>70?75:82,3,cream)
      spark(87,24,9);break
    case 99:
      for(const x of [21,40,59,78])at(x,52,0,1,()=>{
        line('M0 0q-8 12 0 20t0 17',dark,10);line('M0 0q-8 12 0 20t0 17',pink,5)
      })
      path('M8 48C11-9 89-9 92 48Q95 70 72 58Q61 71 50 58Q37 71 27 58Q5 70 8 48Z','#c4b1fa')
      face(50,37,1.08);line('M22 30Q28 19 38 19',white,4);dot(71,24,4,pink);break
    case 100:
      for(const x of [0,100]){
        g.save();g.translate(x,0);if(x)g.scale(-1,1)
        line('M31 56L15 41M32 63L7 74M35 69L16 85',dark,8)
        line('M31 56L15 41M32 63L7 74M35 69L16 85',orange,3)
        path('M15 45Q-4 39 10 13L17 28L27 18Q37 40 15 45Z',red)
        g.restore()
      }
      oval(50,61,33,22,'#ff714b')
      for(const x of [39,61]){oval(x,39,9,10,white);dot(x,39,4)}
      line('M43 60Q50 71 57 60');dot(32,60,5,pink);dot(68,60,5,pink);break
    case 101:
      path('M29 39Q40 9 63 31L60 48M40 67Q55 95 63 64M65 50Q99 7 91 51Q99 93 64 57',orange)
      oval(40,51,35,24,'#ff833d')
      path('M30 28Q43 52 30 74L43 75Q57 49 43 27ZM57 31Q69 50 57 72L68 66Q76 51 68 37Z',white,dark,2.6)
      dot(20,46,4);line('M9 57Q15 63 21 57',dark,2.4)
      oval(12,23,6,6,blue,dark,2);oval(24,13,4,4,blue,dark,2);break
    case 102:
      path('M43 12Q50-2 57 12L67 33L89 35Q104 37 92 49L73 64L79 86Q81 99 69 92L50 79L30 92Q19 98 21 86L27 63L8 49Q-5 37 12 35L34 33Z','#ffac62')
      face(50,52,.96)
      for(const [x,y] of [[51,23],[45,31],[16,43],[85,43],[32,78],[66,80],[57,70]])dot(x,y,3,red);break
    case 103:
      path('M18 64Q-2 84 15 87L36 77M82 64Q102 84 85 87L64 77','#a2c4de')
      oval(50,49,40,35,'#e4efff')
      for(const x of [30,70]){dot(x,45,4);dot(x,44,1.5,white);dot(x,56,5,pink)}
      oval(50,60,17,13,white,null);oval(50,53,6,4,dark,null)
      line('M42 61Q46 67 50 60Q54 67 58 61M18 61L3 58M19 66L5 70M82 61L97 58M81 66L95 70',dark,2.4)
      star(75,22,12,gold);break
    // Space
    case 104:
      at(50,49,.65,1,()=>{
        path('M-11 22Q-20 36 0 56Q20 36 11 22Z',orange)
        path('M0 27Q-10 35 0 45Q10 35 0 27',gold,null)
        path('M-15 3Q-34 6-33 33L-12 22H12L33 33Q34 6 15 3Z',red)
        path('M0-54Q-32-24-16 23H16Q32-24 0-54Z',white)
        path('M0-54Q-12-42-16-28H16Q12-42 0-54Z',red)
        oval(0,-6,13,13,blue);line('M-6-7L-1-13',white,3)
      });spark(14,30,9);spark(81,77,10);break
    case 105:
      box(23,57,54,36,9,'#a6b2d4')
      line('M28 70L15 80M71 70L86 53',dark,18);line('M28 70L15 80M71 70L86 53',white,11)
      box(29,55,42,39,10,white)
      oval(50,37,35,33,white)
      box(6,28,14,21,6,orange);box(80,28,14,21,6,orange)
      box(22,18,56,42,18,'#37295f');line('M30 35Q31 26 42 26','#9bddff',4)
      spark(60,42,9);box(39,75,22,12,3,blue,dark,2);dot(45,81,3,red);break
    case 106:
      path('M35 58L21 92H79L65 58Z','#fff3a1')
      line('M42 72L39 81M57 74L60 84',orange,3)
      oval(50,51,47,15,violet);oval(50,41,30,28,'#bbf3f7')
      oval(50,40,17,16,leaf);face(50,38,.6)
      path('M4 50Q50 35 96 50Q97 72 50 72Q3 72 4 50Z',violet)
      for(const x of [19,39,61,81])oval(x,x<27||x>70?55:58,5,5,gold,dark,2)
      spark(86,16,10);break
    case 107:
      path('M10 38C10-4 90-4 90 38Q90 68 50 91Q10 68 10 38Z','#abdf72')
      for(const [x,a] of [[30,.76],[70,-.76]]){
        oval(x,49,16,9,dark,dark,2,a);dot(x-4,45,3,white)
      }
      line('M43 71Q50 75 57 71');spark(80,14,9,violet);break
    case 108:
      oval(50,50,41,41,blue)
      path('M16 30Q30 8 52 10L48 23L31 28L38 36L31 48L40 53L52 52L58 63L43 86L39 64L28 61L22 46Z',leaf,dark,2.6)
      path('M73 18Q88 30 90 44L75 39L71 46L62 38L65 30ZM69 59L79 60L83 70L70 78L62 72Z',leaf,dark,2.6)
      line('M42 41H55M21 69H30',white,4);spark(85,13,10);break
    case 109:
      path('M17 50Q44 17 95 6L74 29L94 26L50 84Z',rose)
      path('M24 60L77 22L58 46L74 41L43 80Z',gold,dark,2.5)
      oval(33,66,28,28,orange);face(33,65,.91);spark(14,25,12);spark(79,74,9,blue);break
    case 110:
      oval(50,50,44,44,'#41326c')
      line('M11 32L27 34L43 44L50 57L71 49L83 66L60 75L50 57',white,2.4)
      for(const [x,y] of [[11,32],[27,34],[43,44],[50,57],[71,49],[83,66],[60,75]])spark(x,y,8)
      for(const [x,y] of [[24,62],[31,76],[46,22],[72,31],[44,85]])dot(x,y,2,white);break
    case 111:
      line('M20 91L52 51L81 91M52 51V89',dark,9);line('M20 91L52 51L81 91M52 51V89',orange,3)
      at(49,39,-.42,1,()=>{
        box(-43,-6,26,12,3,blue);box(-28,-11,36,22,4,white)
        box(-5,-17,46,34,5,violet);box(32,-21,11,42,3,gold)
        line('M3-10H23',white,3)
      });oval(51,53,8,8,gold);spark(19,18,11);break
    // Milestones
    case 112:
      path('M22 44V68Q50 89 78 68V44Z','#4a436e')
      path('M4 34L50 13L96 34L50 56Z','#665b97')
      line('M50 34L85 45V73',dark,7);line('M50 34L85 45V73',gold,3.3)
      oval(50,34,6,4,gold);path('M80 67H90L95 88H75Z',gold);dot(85,65,5,orange)
      spark(12,74,10);break
    case 113:
      at(50,50,-.66,1,()=>{
        box(-43,-16,86,32,5,cream)
        path('M-42 9V-14Q-41-19-33-19H39V8Q8 14-42 9Z',white)
        oval(41,-3,7,16,cream);oval(40,-3,3,8,orange,dark,2)
        box(-7,-19,14,34,2,rose)
        path('M-4 3L-22 27L-10 24L-4 35L2 8L10 32L17 23L26 24L7 0Z',red)
        oval(0,0,11,11,gold);star(0,0,6,white)
      });spark(21,17,11);break
    case 114:
      path('M28 52L15 94L32 84L43 96L50 60L61 96L72 83L88 92L73 48Z','#5398ef')
      for(let i=0;i<12;i++)at(50,39,i*Math.PI/6,1,()=>oval(0,-26,10,9,gold))
      oval(50,39,27,27,orange);oval(50,39,22,22,gold,dark,2)
      star(50,39,15,white);break
    case 115:
      for(const x of [23,77]){oval(x,37,17,18,null,dark,11);oval(x,37,17,18,null,orange,5)}
      box(43,55,14,27,3,gold);box(23,78,54,15,4,'#7f534d');box(35,81,30,9,2,cream,null)
      path('M20 17H80Q80 62 50 66Q20 62 20 17Z',gold)
      box(16,9,68,12,5,orange);star(50,40,15,white);break
    case 116:
      path('M50 54Q3 52 8 22Q37 19 50 54Q60 21 95 17Q88 57 50 54',leaf)
      path('M8 40L33 94L65 88L93 40L52 58Z','#ffdaab')
      for(const [x,y,c] of [[48,21,rose],[24,38,white],[74,37,pink],[48,47,violet]]){
        for(let i=0;i<5;i++)at(x,y,i*Math.PI*.4,1,()=>oval(0,-11,8,8,c,dark,2))
        oval(x,y,6,6,gold,dark,2)
      }
      path('M49 74Q19 52 25 75Q25 96 49 77Q79 96 73 75Q79 53 49 74Z',red)
      dot(49,75,6,pink);break
    case 117:
      heart(50,14,12);line('M50 25V31')
      for(const [x,y,w,c] of [[29,28,42,white],[19,48,62,pink],[9,68,82,white]]){
        box(x,y,w,23,6,c)
        at(50,y+6,0,w/72,()=>line('M-32 0Q-24 10-16 0Q-8 10 0 0Q8 10 16 0Q24 10 32 0',rose,4))
      }
      line('M5 92H95',dark,5);spark(15,31,9);spark(82,19,11);break
    case 118:
      at(50,50,-.33,1,()=>{
        path('M-45-24H45V-10C31-10 31 10 45 10V24H-45V10C-31 10-31-10-45-10Z','#ff7973')
        box(-32,-18,44,36,3,gold,dark,2);star(-10,0,15,white)
        line('M19-21V-16M19-10V-5M19 1V6M19 12V18M27-13V13',dark,2.5)
      });spark(78,13,9);break
    case 119:
      at(50,51,.14,1,()=>{
        box(-34,-39,68,82,4,white)
        box(-27,-32,54,51,1,'#9adbf8',dark,2.5);dot(13,-17,8,gold)
        path('M-27 7L-9-11L3 2L13-4L27 8V19H-27Z',leaf,dark,2.5)
        heart(0,31,9)
      });spark(15,14,10);break
    // Lettering is part of the artwork, rendered in the bundled display typeface.
    case 120:case 121:case 122:case 123:case 124:case 125:case 126:case 127:{
      const n=id-120
      const c=[pink,blue,gold,'#ffd7e5',mint,orange,rose,violet][n]
      at(50,50,n%2?.07:-.09,1,()=>{
        switch(n){
          case 0:case 6:
            path('M-41 20C-63-2-28-58 0-30C28-58 63-2 41 20L0 44Z',c)
            heart(0,-23,9,n===0?rose:white)
            break
          case 1:case 7:
            path('M-45-10Q-45-28-25-28H25Q45-28 45-10V8Q45 24 26 24H12L-10 39L-7 24H-26Q-45 24-45 6Z',c)
            spark(33,-29,10)
            break
          case 2:case 4:
            path('M-46-16L-30-17L-34-34L-13-25L-5-43L9-27L25-39L25-22L46-24L39-7L50 4L38 13L46 29L23 24L18 40L0 26L-16 42L-20 24L-42 30L-37 12L-49 5L-39-4Z',c)
            break
          case 3:
            path('M-37 18Q-57 4-38-12Q-33-31-13-24Q0-45 15-24Q35-31 39-13Q56 2 38 17Q30 35 9 25Q-5 41-19 25Q-35 31-37 18Z',c)
            dot(-12,-16,2);dot(12,-16,2);line('M-4-16Q0-10 4-16',dark,2)
            break
          case 5:
            oval(0,0,42,34,c);star(-32,-25,12,gold);spark(36,23,11)
        }
        const word=stickerNames[id].toUpperCase()
        g.font='800 32px Display, DM, sans-serif'
        g.textAlign='center';g.textBaseline='middle'
        const scale=Math.min(1,76/g.measureText(word).width)
        g.scale(scale,Math.max(.68,scale))
        g.strokeStyle=dark;g.lineWidth=5
        g.strokeText(word,0,3);g.fillStyle=white;g.fillText(word,0,3)
      })
      break
    }
    default:throw Error('Unknown sticker')
  }
  const output=makeCanvas(side,side),edge=output.getContext('2d')
  for(let i=0;i<24;i++)edge.drawImage(art,Math.cos(i*Math.PI/12)*16,Math.sin(i*Math.PI/12)*16)
  edge.globalCompositeOperation='source-in';edge.fillStyle='#fff';edge.fillRect(0,0,side,side)
  edge.globalCompositeOperation='source-over';edge.drawImage(art,0,0)
  // Bound the number of full-size canvases kept between guests.
  if(stickerCache.size>=40)stickerCache.delete(stickerCache.keys().next().value)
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
