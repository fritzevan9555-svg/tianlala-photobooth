'use strict'
const {_electron}=require('playwright-core')
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
async function proof(){
  const dir=path.resolve('Verification','1.2')
  await fs.mkdir(dir,{recursive:true})
  const a=await _electron.launch({executablePath:path.resolve('Flashbox/Flashbox.exe'),args:['--self-test'],timeout:18000})
  try{
    const p=await a.firstWindow()
    await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    const out=await p.evaluate(()=>{
      const target=makeCanvas(1500,1284),g=target.getContext('2d')
      g.imageSmoothingQuality='high'
      g.fillStyle='#fff6e8';g.fillRect(0,0,target.width,target.height)
      g.fillStyle='#520a10';g.fillRect(0,0,target.width,80)
      g.font='800 32px Display';g.fillStyle='#fff8ec'
      g.fillText('TIANLALA',28,52)
      g.textAlign='right';g.font='650 21px DM';g.fillStyle='#ffda89';g.fillText('30 new photo frames',1470,50)
      const temp=makeCanvas(1,1),draft=copyConfig(defaults)
      draft.eventName='Tianlala'
      const seen=new Set()
      for(let i=0;i<60;i++){
        applyTheme(draft,i)
        compose(temp,demoShots,'strip',draft,'Original',new Date())
        const mini=makeCanvas(116,348)
        mini.getContext('2d').drawImage(temp,0,0,116,348)
        seen.add(mini.toDataURL('image/jpeg'))
        if(i<30)continue
        const x=15+(i%10)*147,y=100+Math.floor((i-30)/10)*394
        g.save()
        g.shadowColor='#46240a40';g.shadowBlur=10;g.shadowOffsetY=4
        g.drawImage(temp,x+15,y,116,348);g.restore()
        g.font='700 15px DM';g.fillStyle='#35151b';g.textAlign='center'
        g.fillText(themes[i][0],x+73,y+372,142)
      }
      const more=makeCanvas(1320,1060),ctx=more.getContext('2d')
      ctx.imageSmoothingQuality='high';ctx.fillStyle='#fff6e8';ctx.fillRect(0,0,1320,1060)
      const layouts=[['grid',42,'left'],['grid',50,'tape'],['single',36,'postcard'],['single',59,'viewfinder']]
      layouts.forEach(([kind,frame,style],i)=>{
        const x=30+(i%2)*650,y=32+Math.floor(i/2)*520
        applyTheme(draft,frame)
        draft.templates[kind]=style
        compose(temp,demoShots,kind,draft,'Original',new Date())
        ctx.drawImage(temp,x,y,610,610/1.5)
        ctx.fillStyle='#481320';ctx.font='700 24px DM';ctx.textAlign='center'
        ctx.fillText(themes[frame][0]+' · '+templatesFor(kind).find(row=>row[0]===style)[1],x+305,y+449)
      })
      return [seen.size,target.toDataURL('image/jpeg',.95).split(',')[1],more.toDataURL('image/jpeg',.95).split(',')[1]]
    })
    assert.equal(out[0],60)
    await fs.writeFile(path.join(dir,'New-frames.jpg'),out[1],'base64')
    await fs.writeFile(path.join(dir,'Layouts.jpg'),out[2],'base64')
    console.log('PASS 60 unique print thumbnails, new frame and layout proofs')
  }finally{await a.close()}
}
proof().catch(e=>{console.error(e);process.exitCode=1})
