'use strict'
// Run the real camera-to-album code against a reproducible resolution chart.
const {_electron}=require('../tools/test-launch.cjs')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {unpack}=require('../src/album.cjs')

async function main(){
  const root=path.resolve('tests/results')
  await fs.mkdir(root,{recursive:true})
  const cwd=await fs.mkdtemp(path.join(root,'gif-quality-'))
  const exe=path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe')
  const app=await _electron.launch({executablePath:exe,args:['--self-test'],cwd,timeout:20000})
  try{
    const w=await app.firstWindow()
    w.on('pageerror',e=>console.error(e.message))
    w.on('console',m=>{if(m.type()==='error')console.error(m.text())})
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    console.log('Test artifacts',cwd)
    for(const [kind,count] of [['grid',4],['strip',6],['vstrip',3],['single',1]]){
      const report=await w.evaluate(async({kind,count})=>{
        config={...copyConfig(defaults),shareMode:'local',sounds:false}
        goHome()
        edit=copyConfig(config);layout=kind;sessionDate=new Date()
        const warnings=[]
        const oldToast=toast
        toast=message=>warnings.push(message)
        for(let shot=0;shot<count;shot++){
          const c=makeCanvas(1280,720),g=c.getContext('2d'),burst=[]
          for(let i=0;i<liveCount;i++){
            if(kind==='single'){
              const ramp=g.createLinearGradient(0,0,c.width,0)
              ramp.addColorStop(0,'black');ramp.addColorStop(1,'white')
              g.fillStyle=ramp;g.fillRect(0,0,1280,720)
              g.fillStyle='#fff';g.fillRect(0,180,1280,180)
              g.fillStyle='#000'
              for(let x=0;x<1280;x+=4)g.fillRect(x,180,2,180)
              g.fillStyle='#8c1025';g.fillRect(i*75,402,90,64)
              g.drawImage(demoShots[0],0,480,612,402)
              g.fillStyle='#fff';g.font='bold 26px sans-serif';g.fillText('Flashbox • 0123456789',740,620)
            }else{
              // Stress the size limit while giving every panel its own changing pattern.
              g.fillStyle='#cd1947';g.fillRect(0,0,1280,720)
              if(kind!=='vstrip')g.drawImage(sheetImage,0,((shot+i)*113)%420,1240,720,0,0,1280,720)
              g.fillStyle=(i+1)*(2*shot+1)%17<8?'white':'black'
              g.fillRect(530,250,220,220)
            }
            burst.push(liveFrame(c))
          }
          photos.push(c);liveShots.set(c,burst)
        }
        review()
        if(kind!=='single'){
          // Change the look and add a sticker after the individual clips start.
          Object.assign(edit,{color:'#124ca3',border:30,decoration:'None',dateOn:false,frameArt:false})
          edit.stickers[kind]=[{id:0,x:.25,y:.08,size:kind==='vstrip' ? .25 : .12,angle:0}]
          filter='Mono';modified()
        }
        const start=performance.now()
        const {rects,w,h}=geometry(edit,kind)
        const centers=rects.map(([x,y,width,height])=>[(x+width/2)/w,(y+height/2)/h])
        try{await saveCopy();return {saved,warnings,centers,seconds:(performance.now()-start)/1000}}
        finally{toast=oldToast}
      },{kind,count})
      assert.deepEqual(report.warnings,[])
      const archive=await fs.readFile(path.join(cwd,'tests/results/Flashbox/.albums',report.saved+'.zip'))
      const items=unpack(archive)
      assert(archive.length+28<=16*1024*1024)
      assert.equal(Object.keys(items).length,count===1?4:3+2*count)
      const gifs=Object.keys(items).filter(k=>k.endsWith('.gif'))
      assert.equal(gifs.length,count===1?1:count+1)
      const widths=gifs.map(k=>items[k].readUInt16LE(6))
      console.log({kind,widths,bytes:archive.length,seconds:report.seconds})
      for(const name of gifs){
        const gif=items[name],width=gif.readUInt16LE(6),height=gif.readUInt16LE(8)
        if(name==='Loop.gif')assert.equal(height,kind==='vstrip'?width*3:width*2/3)
        else assert.equal(width*9,height*16)
        const filename=path.join(cwd,kind+'-'+name)
        await fs.writeFile(filename,gif)
        if(name==='Loop.gif'){
          const pixels=execFileSync('ffmpeg',['-v','error','-i',filename,'-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true,maxBuffer:32*1024*1024})
          assert.equal(pixels.length,15*width*height*3)
          const rgb=(t,x,y)=>{
            const offset=3*((t*height+Math.floor(y*height))*width+Math.floor(x*width))
            return pixels.subarray(offset,offset+3)
          }
          for(let t=0;t<15;t++){
            for(let panel=0;panel<count;panel++){
              const [value]=rgb(t,...report.centers[panel])
              assert((t+1)*(2*panel+1)%17<8?value>225:value<30,'Wrong burst or timing at panel '+panel+' frame '+t)
            }
            const tone=rgb(t,.75,kind==='vstrip' ? .5 : .37)
            assert(Math.max(...tone)-Math.min(...tone)<10,'Missing Mono filter')
            assert(rgb(t,.02,.5)[2]>135,'Missing blue frame')
            let yellow=0
            for(let x=.12;x<.38;x+=.01)for(let y=.04;y<.12;y+=.005){
              const [r,g,b]=rgb(t,x,y)
              if(r>170&&g>120&&b<140)yellow++
            }
            assert(yellow>5,'Missing bee sticker')
          }
          console.log('PASS',count,'panels synchronized, final filter, frame and sticker in all 15 frames')
        }else if(kind==='single'){
          const pixels=execFileSync('ffmpeg',['-v','error','-i',filename,'-f','rawvideo','-pix_fmt','gray','-'],{windowsHide:true,maxBuffer:32*1024*1024})
          const size=width*height
          assert.equal(pixels.length,size*15)
          const row=pixels.subarray(width*40,width*41)
          const detail=pixels.subarray(width*Math.floor(height*.38),width*(Math.floor(height*.38)+1))
          const contrast=detail.reduce((n,x,i)=>n+Math.abs(x-(detail[i-1]??x)),0)/detail.length
          // Average one dither cell to measure the displayed tone, then compare
          // against the input rather than counting palette entries as quality.
          const ramp=Array.from({length:width/4},(_,x)=>{
            let sum=0
            for(let j=40;j<44;j++)for(let k=0;k<4;k++)sum+=pixels[j*width+4*x+k]
            return sum/16
          })
          const error=ramp.reduce((sum,v,i)=>sum+Math.abs(v-(i+.5)*255/ramp.length),0)/ramp.length
          console.log('Gray ramp mean error',error.toFixed(2),'line contrast',contrast.toFixed(1))
          assert(width>=960,'Live GIF loses too much spatial detail')
          assert(error<1.5&&new Set(ramp.map(Math.round)).size>128,'Gray ramp shows color banding')
          assert(contrast>105,'Fine stripes blurred together')
          for(let t=0;t<15;t++){
            const x=Math.floor((75*t+45)*width/1280),y=Math.floor(432*height/720)
            assert(pixels[t*size+y*width+x]<105,'Moving subject missing')
            assert.deepEqual(pixels.subarray(t*size+40*width,t*size+41*width),row,'Static background flickers')
          }
        }else assert(width>=(count===6?320:480),'Individual GIF lost too much resolution')
      }
    }
    console.log('PASS fine detail, smooth tones, stable background, motion and QR size')
  }finally{await app.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
