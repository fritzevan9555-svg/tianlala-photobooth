'use strict'
// Pixel checks on the actual CSS print surface. Uses Poppler's pdftoppm.
// No physical printers or cameras are used.
const {_electron}=require('../tools/test-launch.cjs')
const {PNG}=require('pngjs')
const path=require('node:path')
const fs=require('node:fs/promises')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
async function run(){
  await fs.mkdir('tests/results',{recursive:true})
  const cwd=await fs.mkdtemp(path.resolve('tests/results/proof-'))
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],cwd,timeout:20000})
  const failures=[]
  try{
    const w=await app.firstWindow()
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    for(const kind of ['strip','landscape']){
      await w.evaluate(kind=>{
        const strip=kind==='strip'
        const source=strip?makeCanvas(600,1800):makeCanvas(1800,1200)
        const g=source.getContext('2d')
        // An asymmetric card detects cropping, missing copies and wrong rotation.
        g.fillStyle='#ef1111';g.fillRect(0,0,source.width,source.height)
        g.fillStyle='#1133de'
        if(strip)g.fillRect(0,900,600,900)
        else g.fillRect(900,0,900,1200)
        makeSheet(source)
      },kind)
      for(const [x,y] of [[4,6],[100/25.4,148/25.4]]){
        for(const landscape of [false,true]){
          const label=kind+'-'+(x===4?'4x6':'postcard')+'-'+(landscape?'wide':'tall')
          const target=path.join(cwd,label)
          const bytes=await app.evaluate(async({BrowserWindow},options)=>
            (await BrowserWindow.getAllWindows()[0].webContents.printToPDF(options)).toString('base64'),
          {landscape,pageSize:{width:x,height:y},printBackground:true,margins:{top:0,left:0,right:0,bottom:0}})
          const pdf=Buffer.from(bytes,'base64')
          assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,1)
          await fs.writeFile(target+'.pdf',pdf)
          execFileSync('pdftoppm',['-singlefile','-png','-r','72',target+'.pdf',target],{windowsHide:true})
          const {width,height,data}=PNG.sync.read(await fs.readFile(target+'.png'))
          assert.equal(width>height,landscape)
          let pixels=0,wrong=0
          for(let py=0;py<height;py++)for(let px=0;px<width;px++){
            const i=(py*width+px)*4
            if(data[i]>230&&data[i+1]>230&&data[i+2]>230)continue
            pixels++
            if((data[i]>data[i+2])!==(landscape?px<width/2:py<height/2))wrong++
          }
          console.log(label,width,height,'coverage',Math.round(100*pixels/(width*height))+'%','misplaced',Math.round(100*wrong/(width*height))+'%')
          if(pixels<width*height*.96||wrong>width*height*.015)failures.push(label)
        }
      }
    }
    assert.deepEqual(failures,[])
    console.log('PASS orientation, coverage, one page, both print layouts')
  }finally{await app.close()}
}
run().catch(error=>{console.error(error);process.exitCode=1})
