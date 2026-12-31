'use strict'
const {_electron}=require('../tools/test-launch.cjs')
const {PNG}=require('pngjs')
const jsQR=require('jsqr')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const target=path.resolve('tests/results')
async function test(){
  await fs.mkdir(target,{recursive:true})
  const app=await _electron.launch({executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),args:['--self-test'],timeout:18000})
  const p=await app.firstWindow()
  p.setDefaultTimeout(10000)
  const failed=[]
  p.on('pageerror',e=>{failed.push(e.message);console.error(e.message)})
  p.on('console',m=>{if(m.type()==='error'){failed.push(m.text());console.error(m.text())}})
  const click=q=>p.locator(q).click()
  const resize=async(w,h)=>{
    await app.evaluate(({BrowserWindow},s)=>BrowserWindow.getAllWindows()[0].setContentSize(...s),[w,h])
    await p.waitForTimeout(220)
  }
  const shot=async name=>{
    await p.waitForTimeout(470)
    await fs.writeFile(path.join(target,name+'.png'),await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64')),'base64')
  }
  try{
    await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    await resize(1366,820)
    await p.evaluate(async()=>{
      guest=false;await call('guest',false)
      config={...copyConfig(defaults),delay:1,sounds:false,eventName:'Tianlala',sampleMode:true,shareMode:'local'}
      goHome()
    })
    await click('#settingsBtn');await click('#paperEditor')
    await click('[data-choice="instant"]')
    await shot('Templates')
    await click('[data-tool="frames"]')
    assert.equal(await p.locator('#themeGallery button').count(),120)
    await click('#artGroups button:has-text("Tea shop")')
    await click('[data-choice="30"]')
    await shot('Frames120')
    await click('[data-tool="stickers"]')
    assert.equal(await p.locator('#artGroups button').count(),16)
    await click('#nextCollections')
    await p.waitForFunction(()=>$('artGroups').scrollLeft>10)
    await click('#prevCollections')
    await p.waitForFunction(()=>$('artGroups').scrollLeft<1)
    await click('#artGroups button:has-text("Treats")')
    await click('[data-sticker="1"]')
    await click('#turnLeft');await click('#larger')
    const box=await p.locator('#artPreview').boundingBox()
    const tap=(x,y)=>p.mouse.click(box.x+x*box.width,box.y+y*box.height)
    await tap(.8,.303)
    const initial=await p.evaluate(()=>({...selected()}))
    assert.equal(initial.angle,-15)
    assert(Math.abs(initial.x-.8)<.02)
    await p.mouse.move(box.x+initial.x*box.width,box.y+initial.y*box.height)
    await p.mouse.down()
    await p.mouse.move(box.x+.20*box.width,box.y+.57*box.height,{steps:6})
    assert(await p.evaluate(()=>getSelection().isCollapsed&&getComputedStyle($('artPreview')).userSelect==='none'&&
      all('#artPreview img').every(img=>!img.draggable)),'Dragging must leave the photo unselected')
    await p.mouse.up()
    assert(await p.evaluate(()=>Math.abs(selected().x-.2)<.03))
    await click('#copySticker');await click('#removeSticker')
    await click('#undoArt')
    assert.equal(await p.evaluate(()=>placed().length),2)
    await click('#removeSticker')
    await shot('Stickers')
    const packs=['Treats','Love','Party','Garden','Pals','Sky & style','Holidays','Adventures',
      'Tea bar','Indonesia','Photo props','Buddies','Sea life','Space','Milestones','Say it']
    for(const [n,group] of packs.entries()){
      await p.locator('#artGroups').getByRole('button',{name:group,exact:true}).click()
      assert.equal(await p.locator('[data-sticker]').count(),8)
      assert.equal(await p.locator('[data-sticker]').first().getAttribute('data-sticker'),String(n*8))
    }
    await click('[data-sticker="127"]')
    assert.equal(await p.evaluate(()=>selected().id),127)
    await shot('Captions')
    await click('#removeSticker')
    await click('#applyArt')
    assert(await p.evaluate(()=>draft.frame===30&&draft.templates.strip==='instant'&&draft.stickers.strip.length===1&&!config.stickers.strip))
    const result=await p.evaluate(async()=>{
      const json=designPayload(draft)
      const copy=await parseDesign(json,config)
      for(const kind of ['strip','grid','single','vstrip']){
        const testDesign=JSON.parse(json)
        testDesign.design.stickers[kind]=[{...copy.stickers.strip[0],id:127}]
        const restored=await parseDesign(JSON.stringify(testDesign),config)
        if(restored.stickers[kind][0].id!==127)throw Error('Sticker lost on '+kind)
      }
      const test=JSON.parse(json)
      let rejected=0
      for(const bad of [{angle:400},{id:128},{x:-5},{size:0}]){
        const malformed=structuredClone(test)
        Object.assign(malformed.design.stickers.strip[0],bad)
        try{await parseDesign(JSON.stringify(malformed),config)}catch{rejected++}
      }
      test.design.templates.strip='unknown'
      try{await parseDesign(JSON.stringify(test),config)}catch{rejected++}
      return [copy.stickers.strip[0].id,copy.templates.strip,rejected]
    })
    assert.deepEqual(result,[1,'instant',5])
    await click('#saveSettings')
    await p.waitForFunction(()=>!$('settings').open&&config.frame===30)
    await p.reload()
    await p.waitForFunction(()=>!$('app').inert&&demoShots.length===6)
    assert(await p.evaluate(()=>config.frame===30&&config.stickers.strip.length===1&&config.templates.strip==='instant'))
    console.log('PASS placement, size, angle, dragging, duplicate, undo, categories, design serialization and persistent defaults')
    await p.evaluate(async()=>{
      guest=true;await call('guest',true)
      $('enter').click();await checkSalePrinter();$('choosePrint').click();await $('copyConfirm').onclick();start();await $('shutter').onclick()
    })
    await p.waitForSelector('#themePicker',{timeout:20000})
    await click('#artGroups button:has-text("Love")');await click('[data-sticker="8"]')
    await click('#cancelArt')
    await p.waitForFunction(()=>!studio)
    assert(await p.evaluate(()=>edit.stickers.strip.length===1))
    await click('#personalize')
    await click('#artGroups button:has-text("Buddies")')
    await click('[data-sticker="88"]');await click('#turnRight')
    await shot('GuestStickers')
    for(const [w,h] of [[960,620],[768,1024],[1366,768],[680,520]]){
      await resize(w,h)
      console.log('Editor',await p.evaluate(()=>[innerWidth,innerHeight,$('themeGallery').clientHeight,$('designer').scrollWidth,$('themePicker').clientWidth,$('applyArt').getBoundingClientRect().bottom]))
      if(w===768||w===680)await shot('Editor-'+w)
      assert(await p.evaluate(()=>$('designer').scrollWidth<=$('themePicker').clientWidth+1&&$('applyArt').getBoundingClientRect().bottom<=innerHeight&&
        $('artPreview').offsetWidth>60&&all('#artPreview img').length===3&&all('#artPreview img').every(i=>i.naturalWidth>0&&i.offsetWidth>5)))
    }
    await resize(1366,820)
    await click('#applyArt')
    await shot('Decorated')
    const saved=await p.evaluate(async()=>{
      if(edit.stickers.strip.length!==2||config.stickers.strip.length!==1)throw Error('Session boundary')
      makeSheet($('result'))
      const g=$('paper').getContext('2d')
      const source=$('result').getContext('2d').getImageData(0,0,1800,1200).data
      const printed=g.getImageData(0,0,1200,1800).data
      for(const [x,y] of [[10,10],[900,600],[1790,1190],[300,900]]){
        const s=(y*1800+x)*4,d=(x*1200+(1199-y))*4
        if(source[s]!==printed[d]||source[s+1]!==printed[d+1]||source[s+2]!==printed[d+2])throw Error('Print output differs from review')
      }
      await offerDownload()
      await $('qrImage').decode()
      const image=$('qrImage'), c=makeCanvas(image.naturalWidth,image.naturalHeight)
      c.getContext('2d').drawImage(image,0,0)
      return {qr:c.toDataURL().split(',')[1],name:saved,expected:$('result').toDataURL('image/jpeg',.97).split(',')[1]}
    })
    const png=PNG.sync.read(Buffer.from(saved.qr,'base64'))
    const url=jsQR(new Uint8ClampedArray(png.data),png.width,png.height).data
    assert(url.startsWith('http://127.0.0.1:'))
    const decoded=new URL(url)
    const downloaded=Buffer.from(await (await fetch(decoded.origin+'/file/'+decoded.hash.slice(1,33))).arrayBuffer())
    const gallery=require('../src/album.cjs').unpack(downloaded)
    assert(gallery['Booth.jpg'].equals(Buffer.from(saved.expected,'base64')))
    assert(gallery['Booth.jpg'].equals(await fs.readFile(path.join(target,'Flashbox',saved.name))))
    await click('#qrBack')
    await click('#personalize')
    await p.evaluate(()=>{lastActive=Date.now()-400000;idleCheck()})
    assert(await p.evaluate(()=>!studio&&page==='home'&&!edit&&!$('artPreview').childElementCount&&!$('themeGallery').childElementCount))
    console.log('PASS guest isolation, cancel, idle reset, print twins and identical QR JPEG')
    const overview=await p.evaluate(()=>{
      const sheet=makeCanvas(1200,stickerGroups.length*150),g=sheet.getContext('2d')
      g.fillStyle='#fff4e0';g.fillRect(0,0,sheet.width,sheet.height)
      const unique=new Set()
      for(let i=0;i<stickerNames.length;i++){
        const tile=stickerImage(i)
        if(i>=64){
          const {width,height}=tile
          const pixels=tile.getContext('2d').getImageData(0,0,width,height).data
          let ink=0
          for(let p=0;p<width*height;p++){
            if(pixels[p*4+3]<128)continue
            ink++
            if(p<width||p>=width*(height-1)||p%width===0||p%width===width-1)throw Error('Clipped sticker '+i)
          }
          if(ink<width*height*.05)throw Error('Empty sticker '+i)
        }
        g.drawImage(tile,i%8*150+9,Math.floor(i/8)*150+5,132,132)
        unique.add(tile.toDataURL())
      }
      if(unique.size!==128||new Set(stickerNames).size!==128)throw Error('Missing or duplicate stickers')
      return sheet.toDataURL().split(',')[1]
    })
    await fs.writeFile(path.join(target,'StickerSheet.png'),overview,'base64')
    const count=await p.evaluate(async()=>{
      const c=copyConfig(defaults),surface=makeCanvas(1,1),now=new Date()
      c.eventName='Celebration'
      let n=0
      for(const kind of ['strip','grid','single','vstrip']){
        for(const [id] of templatesFor(kind)){
          c.templates[kind]=id
          for(const border of [0,35,70]){
            c.border=border
            applyTheme(c,30+(n%30))
            const geo=geometry(c,kind)
            if(geo.rects.length!==(kind==='strip'?6:kind==='grid'?4:kind==='vstrip'?3:1))throw Error('Bad shot count')
            for(const [x,y,w,h] of geo.rects)if(!(w>0&&h>0&&x>=0&&y>=0&&x+w<=geo.w+.01&&y+h<=geo.h+.01))throw Error('Bad bounds '+id)
            compose(surface,demoShots,kind,c,'Original',now)
            if(surface.width!==geo.w||surface.height!==geo.h)throw Error('Bad dimensions')
            n++
          }
        }
        await wait(0)
      }
      await storeConfig(copyConfig(defaults))
      return n
    })
    assert.equal(count,144)
    assert.deepEqual(failed,[])
    console.log('PASS',count,'template geometry and render checks, 128 different sticker images')
  }catch(e){
    await shot('editor-error')
    console.error(await p.evaluate(()=>document.body.innerText.slice(-450)))
    throw e
  }finally{await app.close()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
