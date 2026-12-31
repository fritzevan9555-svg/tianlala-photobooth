'use strict'
const {_electron}=require('../tools/test-launch.cjs')
const path=require('node:path')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const {encodeQRIS}=require('../src/payments.cjs')

async function check(){
  const output=path.resolve('tests/results')
  await fs.mkdir(output,{recursive:true})
  const cwd=await fs.mkdtemp(path.join(output,'payui-'))
  const app=await _electron.launch({
    executablePath:path.resolve(process.env.FLASHBOX_EXE||'Flashbox/Flashbox.exe'),
    args:['--self-test','--test-operator'],
    cwd,timeout:25000
  })
  try{
    const w=await app.firstWindow(),errors=[]
    w.on('pageerror',e=>errors.push(e.message))
    w.setDefaultTimeout(15000)
    const shot=async name=>{
      await w.waitForTimeout(300)
      const img=await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'))
      await fs.writeFile(path.join(output,name+'.png'),img,'base64')
    }
    const enterPin=async pin=>{
      for(const ch of pin)await w.locator('#pinPad button',{hasText:new RegExp('^'+ch+'$')}).click()
    }
    await w.waitForFunction(()=>!$('app').inert&&demoShots.length===6&&$('operator').open)
    // Set operator PIN 123456 twice
    await enterPin('123456')
    await enterPin('123456')
    await w.waitForSelector('#operator',{state:'hidden'})

    // Wrap the real main-process IPC handler for pay* calls only (zero edits to src/ or preload!).
    const qrisDataUrl=encodeQRIS('00020101021226680016ID.CO.FLUXPAY.WWW011893600999TEST5204599953033605405750005802ID5916TIANLALA SERPONG6007SERPONG6304ABCD').dataUrl
    await app.evaluate(({ipcMain},qrUrl)=>{
      const orig=ipcMain._invokeHandlers.get('booth')
      const state={
        status:'pending',
        cancelReturnsPaid:false,
        lastPlan:{delivery:'print',copies:3},
        info:{enabled:true,paired:true,customPairing:false,configured:true,env:'sandbox',prices:{digital:5000,print:25000},maxCopies:5,checkoutTimeoutMs:300000}
      }
      globalThis.__payStub=state
      ipcMain.removeHandler('booth')
      ipcMain.handle('booth',async(event,cmd,val)=>{
        if(cmd==='payInfo'||cmd==='payTest')return {...state.info}
        if(cmd==='paySetEnabled'){state.info.enabled=!!val;return {...state.info}}
        if(cmd==='payRecent')return {remoteError:null,items:[
          {referenceId:'PB-20261230-AAAABBBB',fluxpayId:'FPX261230Q7M2K9W00001',delivery:'print',copies:3,amount:75000,totalPayment:75000,source:'qris',status:'paid',createdAt:Date.now()-60000},
          {referenceId:'BYP-20261230-11223344',fluxpayId:null,delivery:'digital',copies:1,amount:0,totalPayment:0,source:'comp',status:'comp',createdAt:Date.now()-30000}
        ]}
        if(cmd==='payStart'){
          state.lastPlan={delivery:val.delivery,copies:val.copies}
          const amt=val.delivery==='digital'?5000:25000*val.copies
          return {referenceId:'PB-20261230-TEST0001',fluxpayId:'FPX261230TEST00000001',env:'sandbox',delivery:val.delivery,copies:val.copies,amount:amt,totalPayment:amt,feeBearer:'merchant',status:'pending',qr:qrUrl,boothExpiresAt:Date.now()+300000}
        }
        if(cmd==='payCheck'){
          const amt=state.lastPlan.delivery==='digital'?5000:25000*state.lastPlan.copies
          return {referenceId:val,fluxpayId:'FPX261230TEST00000001',delivery:state.lastPlan.delivery,copies:state.lastPlan.copies,amount:amt,totalPayment:amt,status:state.status}
        }
        if(cmd==='payCancel'){
          const st=state.cancelReturnsPaid?'paid':'cancelled'
          state.cancelReturnsPaid=false
          const amt=state.lastPlan.delivery==='digital'?5000:25000*state.lastPlan.copies
          return {referenceId:val,fluxpayId:'FPX261230TEST00000001',delivery:state.lastPlan.delivery,copies:state.lastPlan.copies,amount:amt,totalPayment:amt,status:st}
        }
        if(cmd==='payBypass'){
          return {referenceId:'BYP-20261230-STUB0001',delivery:val.delivery,copies:val.copies,amount:val.source==='cash'?25000*val.copies:0,source:val.source}
        }
        if(cmd==='payComplete'||cmd==='endSession')return
        return orig(event,cmd,val)
      })
    },qrisDataUrl)
    await w.evaluate(async()=>{
      config={...copyConfig(defaults),sampleMode:true,delay:0,sounds:false,shareMode:'local'}
      await refreshPayInfo(false)
      goHome()
    })

    // 1. Delivery shows server-verified prices
    await w.locator('#enter').click()
    assert.equal(await w.isVisible('#printPrice'),true)
    assert.equal((await w.textContent('#printPrice')).trim(),'Rp25.000 / sheet')
    assert.equal((await w.textContent('#digitalPrice')).trim(),'Rp5.000')
    await shot('pay-delivery')

    // 2. Print + QR -> copy picker -> Pay Rp75.000 -> QRIS modal with SANDBOX badge
    await w.locator('#choosePrint').click()
    await w.locator('#copyChoices [data-copies="3"]').click()
    assert.equal((await w.textContent('#copyConfirm')).trim(),'Pay Rp75.000')
    await w.locator('#copyConfirm').click()
    await w.waitForSelector('#payQrBox')
    assert.equal(await w.isVisible('#paySandbox'),true)
    assert.equal((await w.textContent('#payAmount')).trim(),'Rp75.000')
    await shot('pay-qris')

    // 3. Cancel hitting already-paid unlocks format selection and hides #changeDelivery
    await app.evaluate(()=>{globalThis.__payStub.cancelReturnsPaid=true})
    await w.locator('#payCancelBtn').click()
    await w.waitForSelector('#layouts',{timeout:5000})
    assert.equal(await w.isVisible('#changeDelivery'),false,'Paid session must hide Back to delivery')
    assert.equal((await w.textContent('#deliveryStat')).trim(),'Print + QR · 3 copies')

    // 4. Capture Back preserves paid session
    await w.locator('#start').click()
    await w.locator('#applyArt').click()
    await w.locator('#captureBack').click()
    await w.waitForSelector('#themePicker')
    await w.locator('#applyArt').click()
    await w.locator('#shutter').click()
    await w.waitForSelector('#themePicker')
    await w.locator('#applyArt').click()
    await w.waitForSelector('#review')
    assert.equal(await w.isVisible('#save'),false,'Hide Save & finish before paid print is sent')

    // 5. QR before print returns to #review instead of ending session
    await w.locator('#sharePhoto').click()
    await w.waitForSelector('#qrDone',{timeout:30000})
    await w.locator('#qrDone').click()
    await w.waitForSelector('#review')
    assert.equal(await w.isVisible('#print'),true,'Print button must remain after QR scan before print')

    // 6. Operator PIN menu -> Free / Cash session dialog + Settings -> Payments tab screenshots
    await w.evaluate(()=>goHome())
    await w.locator('#operatorBtn').click()
    await enterPin('123456')
    await w.waitForSelector('#operatorMenu')
    await w.locator('#opBypass').click()
    await w.waitForSelector('#bypass')
    await w.locator('#bypassSource [data-source="cash"]').click()
    await w.locator('#bypassCopies [data-copies="2"]').click()
    assert.equal((await w.textContent('#bypassConfirm')).trim(),'Start cash session · Rp50.000')
    await shot('pay-bypass')
    await w.locator('#bypassConfirm').click()
    await w.waitForSelector('#layouts')
    assert.equal((await w.textContent('#deliveryStat')).trim(),'Print + QR · 2 copies')

    // 7. Settings -> Payments tab & shareMode=off blocked while payments enabled
    await w.evaluate(()=>goHome())
    await w.locator('#operatorBtn').click()
    await enterPin('123456')
    await w.locator('#opSettings').click()
    await w.locator('[data-tab=paymentsTab]').click()
    await w.waitForSelector('#payRecentList .pay-row')
    assert.equal(await w.locator('#payRecentList .pay-row').count(),2)
    await shot('pay-settings')
    await w.locator('[data-tab=sharingTab]').click()
    await w.selectOption('#shareMode','off')
    await w.locator('#saveSettings').click()
    assert.equal(await w.isVisible('#shareMode'),true,'Settings must refuse shareMode=off while payments are enabled')

    assert.deepEqual(errors,[])
    console.log('PASS payment UI: prices, copy picker, QRIS sandbox modal, cancel-paid race, capture-back preserve, QR-before-print, operator bypass, Payments tab, shareMode guard')
  }finally{await app.close()}
}

check().catch(e=>{console.error(e);process.exitCode=1})
