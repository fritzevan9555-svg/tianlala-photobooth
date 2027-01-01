'use strict'
const {app, BrowserWindow, Menu, ipcMain, session, shell, nativeImage, screen, dialog} = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const {randomUUID} = require('node:crypto')
const {pathToFileURL} = require('node:url')
const {powerSaveBlocker,safeStorage}=require('electron')
const {Downloads}=require('./sharing.cjs')
const {Payments}=require('./payments.cjs')
const {log,logFile,within,queryPrinters,inspectPrinter,freeSpace}=require('./health.cjs')
const catalog=require('./catalog.cjs')
const {preflight,summarize}=require('./preflight.cjs')
const {PrintGuard}=require('./print-guard.cjs')
const {RescueStore}=require('./rescue.cjs')
const albums=require('./album.cjs')
const testing = process.argv.includes('--self-test')
const mac=process.platform==='darwin'
const {inspectMac}=require('./mac-printer.cjs')
// Keep automated tests independent of this PC's installed devices. The
// renderer still uses the same settings, queue and print preview controls.
const simulated=testing?{
  queues:[{Name:'Simulated SELPHY CP1000',DriverName:'Simulated photo printer',PortName:'USB001',JobCount:0,Status:0}],
  cp1000:true,cameras:[{Name:'Simulated camera',Service:'usbvideo',Status:'OK'}],
  page:{width:394,height:583,landscape:false,color:true,supportsColor:true}
}:null
const readQueues=name=>testing?simulated:queryPrinters(name)
const testDir = path.resolve('tests/results')
if (testing) {
  app.setPath('userData', path.join(testDir, 'profile'))
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
}
app.setAppUserModelId('Flashbox.PhotoBooth')
const library = path.join(testing ? testDir : app.getPath('pictures'), 'Flashbox')
const installedPath=mac?'/Applications/Flashbox.app/Contents/MacOS':path.join(testing?testDir:process.env.LOCALAPPDATA,'Programs','Flashbox')
const installed=path.relative(path.dirname(process.execPath),installedPath)===''
const index = path.join(__dirname, 'assets', 'index.html')
const filePattern = /^Flashbox-\d{8}-\d{6}-[a-f0-9]{8}\.(jpg|gif|mp4|webm)$/
const testCard='QR-check.jpg'
const downloads=new Downloads({root:app.getPath('userData'),testing,safeStorage,
  activation:require('node:fs').existsSync(path.join(__dirname,'activation.json'))?require('./activation.json'):null,
  readFile:name=>name===testCard?fs.readFile(path.join(__dirname,'assets','qr-check.jpg')):name.endsWith('.zip')?readBundle(name.slice(0,-4)):readMedia(name)})
const payments=new Payments({root:app.getPath('userData'),testing,safeStorage,downloads,log})
// Self-test uses a separate profile, simulated devices and a disposable gallery.
const access=testing&&!process.argv.includes('--test-operator')?null:new (require('./operator.cjs').Operator)(app.getPath('userData'))
const restricted=()=>access?!access.authorized:guestMode
const currentFiles=new Set()
let mediaSession=0,digitalOnly=false,lastSavedFile=''
function resetMedia(blockPrint=false){
  digitalOnly=blockPrint
  access?.lock()
  mediaSession++
  downloads.cancel()
  currentFiles.clear()
  lastSavedFile=''
}
const links = new Map(mac?[
  ['cameraSettings','x-apple.systempreferences:com.apple.preference.security?Privacy_Camera'],
  ['printerSettings','x-apple.systempreferences:com.apple.Print-Scan-Settings.extension']
]:[
  ['cameraSettings','ms-settings:privacy-webcam'],['printerSettings','ms-settings:printers'],
  ['updates','ms-settings:windowsupdate-optionalupdates'],
  ['canonDriver','https://asia.canon/en/support/0100770207?model=SELPHY+CP1000']
])
let win, keepAwake, guestMode=false
const printGuard=new PrintGuard(app.getPath('userData'))
const rescue=new RescueStore(app.getPath('userData'),{log})
if (!testing && !app.requestSingleInstanceLock()) app.exit(0)
app.on('second-instance',()=>{if(win&&!win.isDestroyed()){win.restore();win.show();win.focus()}})
function guestSession(on) {
  guestMode=!!on
  if(testing)return
  if(guestMode&&keepAwake===undefined)keepAwake=powerSaveBlocker.start('prevent-display-sleep')
  if(!guestMode&&keepAwake!==undefined){powerSaveBlocker.stop(keepAwake);keepAwake=undefined}
}

function applyKiosk() {
  const on=access.kiosk
  guestSession(on)
  win.setMinimizable(!on)
  win.setKiosk(on)
  if(!on)win.setFullScreen(false)
}

async function readMedia(name, poster=false) {
  if (typeof name !== 'string' || !filePattern.test(name)) throw Error('Invalid file.')
  const dest = poster?path.join(library,'.previews',name+'.jpg'):path.join(library,name)
  const stat = await fs.lstat(dest)
  if (!stat.isFile() || stat.size > 32*1024*1024) throw Error('Cannot read this file.')
  return fs.readFile(dest)
}
async function getPhoto(name,thumbnail) {
  const motion=!name.endsWith('.jpg')
  if(motion&&!thumbnail)return readMedia(name)
  const image=await readMedia(name,motion)
  if (!thumbnail) return 'data:image/jpeg;base64,' + image.toString('base64')
  const photo = nativeImage.createFromBuffer(image)
  if (photo.isEmpty()) throw Error('Unreadable image.')
  const small = photo.resize(photo.getSize().width === 600 ? {height:440} : {width:450})
  return 'data:image/jpeg;base64,' + small.toJPEG(87).toString('base64')
}
function bundlePath(name){
  if(typeof name!=='string'||!filePattern.test(name))throw Error('Invalid session.')
  return path.join(library,'.albums',name+'.zip')
}
function checkSession(name){
  if(restricted()&&!currentFiles.has(name))throw Error('This file is no longer in the current session.')
}
async function readBundle(name){
  const file=bundlePath(name)
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.size>16*1024*1024)throw Error('Invalid album file.')
  return fs.readFile(file)
}
async function saveBundle(name,bytes){
  const file=bundlePath(name)
  const tmp=file+'.'+randomUUID()+'.tmp'
  await fs.mkdir(path.dirname(file),{recursive:true})
  try{
    await fs.writeFile(tmp,bytes,{flag:'wx',flush:true})
    await fs.rename(tmp,file)
  }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
}
async function bundleInfo(name){
  checkSession(name)
  const generation=mediaSession
  const buf=await readBundle(name).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(generation!==mediaSession)throw Error('Session ended')
  if(!buf)return null
  const items=albums.unpack(buf)
  return {bytes:buf.length,stills:items['Loop.gif']||items['Live-01.gif']?null:Object.keys(items).filter(k=>k.startsWith('Photo-')).map(k=>'data:image/jpeg;base64,'+items[k].toString('base64'))}
}
async function addRecap({name,clips}){
  checkSession(name)
  const generation=mediaSession
  const items=albums.unpack(await readBundle(name))
  if(generation!==mediaSession)throw Error('Session ended')
  if(!items['Loop.gif']&&!items['Live-01.gif'])await saveBundle(name,albums.pack({...items,...albums.clips(clips)}))
}
async function savePhoto(input) {
  const uri=typeof input==='string'?input:input.uri
  if (typeof uri !== 'string' || !uri.startsWith('data:image/jpeg;base64,') || uri.length > 16e6)
    throw Error('Expected a JPEG photograph.')
  const bytes = Buffer.from(uri.slice(23),'base64')
  const {width:w,height:h} = nativeImage.createFromBuffer(bytes).getSize()
  if (bytes[0] !== 255 || bytes[1] !== 216 || !(w === 600 && h === 1800 || w === 1800 && h === 1200))
    throw Error('The photo size is invalid.')
  return saveMedia(bytes,'jpg',null,input.album)
}
async function saveClip({ext,bytes,poster,album}){
  if(!(bytes instanceof Uint8Array)||bytes.length<30||bytes.length>32*1024*1024)throw Error('Recording empty or too large.')
  const data=Buffer.from(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  if(!(ext==='gif'&&data.toString('ascii',0,6)==='GIF89a'||
      ext==='mp4'&&data.toString('ascii',4,8)==='ftyp'||
      ext==='webm'&&data.readUInt32BE()===0x1a45dfa3))throw Error('Unrecognized recording format.')
  if(typeof poster!=='string'||!poster.startsWith('data:image/jpeg;base64,')||poster.length>1e6)throw Error('Missing preview.')
  const thumb=Buffer.from(poster.slice(23),'base64')
  if(nativeImage.createFromBuffer(thumb).getSize().width!==480)throw Error('Invalid preview.')
  return saveMedia(data,ext,thumb,album)
}
async function saveMedia(bytes,ext,thumb,album) {
  const sessionId=mediaSession
  const date = new Date()
  const stamp = new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,19).replace(/[-:]/g,'').replace('T','-')
  const name = 'Flashbox-' + stamp + '-' + randomUUID().slice(0,8) + '.' + ext
  await fs.mkdir(library,{recursive:true})
  if(await freeSpace(library)<64*1024*1024)throw Error('Less than 64 MB is free. Ask the operator to make space and retry saving.')
  const dest = path.join(library, name)
  const preview=path.join(library,'.previews',name+'.jpg')
  let wrotePreview=false
  try {
    await fs.writeFile(dest + '.tmp',bytes,{flag:'wx',flush:true})
    if(thumb){
      await fs.mkdir(path.dirname(preview),{recursive:true})
      await fs.writeFile(preview,thumb,{flag:'wx',flush:true})
      wrotePreview=true
    }
    if(album){
      try{await saveBundle(name,albums.build(bytes,ext,album))}
      catch(err){log('album-unavailable',err.message)}
    }
    await fs.rename(dest + '.tmp',dest)
  } catch (err) {
    if(wrotePreview)await fs.unlink(preview).catch(()=>{})
    if(album)await fs.unlink(bundlePath(name)).catch(()=>{})
    if (err.code !== 'EEXIST') await fs.unlink(dest + '.tmp').catch(()=>{})
    throw err
  }
  if(sessionId===mediaSession){currentFiles.add(name);if(ext==='jpg')lastSavedFile=name}
  return name
}
const pendingLists=new WeakMap()
async function printers() {
  const wc=win.webContents
  // Timing out the UI does not cancel Windows driver enumeration. Keep a
  // single outstanding native request per window until Windows answers.
  if(!pendingLists.has(wc)){
    const task=wc.getPrintersAsync().finally(()=>pendingLists.delete(wc))
    pendingLists.set(wc,task)
  }
  const list=await within(pendingLists.get(wc),8000,'Printer list timed out.')
  return [...new Set((Array.isArray(list)?list:[]).map(p=>p?.name).filter(n=>typeof n==='string'&&n&&n.length<=512&&!n.includes('\0')))]
}
async function install() {
  if(mac)throw Error('Drag Flashbox from the disk image to Applications.')
  const raw = require('original-fs').promises
  const dest = installedPath
  const shortcut = path.join(testing ? testDir : app.getPath('desktop'),'Flashbox.lnk')
  const src = path.dirname(process.execPath)
  if (path.relative(src,dest)==='') return 'Already running the installed copy.'
  const exists = async p=>raw.access(p).then(()=>true,()=>false)
  if (await exists(dest) || await exists(shortcut)) throw Error('Flashbox or its shortcut already exists. Your existing installation was left alone.')
  if (!testing) {
    const result=await dialog.showMessageBox(win,{type:'question',buttons:['Install','Cancel'],cancelId:1,
      message:'Install Flashbox for this Windows account?',detail:'Copy the app to '+dest+' and create a desktop shortcut. Your existing photos and Windows drivers stay as they are.'})
    if (result.response!==0) return 'Installation canceled.'
  }
  await raw.mkdir(path.dirname(dest),{recursive:true})
  await raw.mkdir(dest)
  for (const folder of ['', 'locales','resources']) {
    if (folder) await raw.mkdir(path.join(dest,folder))
    for (const entry of await raw.readdir(path.join(src,folder),{withFileTypes:true})) {
      if (!entry.isFile() || entry.isSymbolicLink()) continue
      const n = entry.name
      const allowed = folder==='resources' ? n==='app.asar' :
        folder==='locales' ? n.endsWith('.pak') :
        /^(Flashbox\.exe|START HERE\.txt|LICENSE|LICENSES\.chromium\.html|version|icudtl\.dat|vk_swiftshader_icd\.json|[\w.-]+\.(dll|bin|pak))$/i.test(n)
      if (allowed) await raw.copyFile(path.join(src,folder,n),path.join(dest,folder,n))
    }
  }
  const exe=path.join(dest,'Flashbox.exe')
  await raw.access(exe)
  const icon=path.join(dest,'Flashbox.ico')
  await raw.writeFile(icon,await fs.readFile(path.join(__dirname,'assets','Flashbox.ico')))
  if(!shell.writeShortcutLink(shortcut,'create',{target:exe,cwd:dest,icon,iconIndex:0,description:'Open Flashbox photo booth'}))
    throw Error('Copied to '+dest+' but could not create the desktop shortcut.')
  return 'Installed. Start Flashbox from your desktop shortcut.'
}
// The sale check is read-only. Only real print attempts count toward the
// persistent failure limit. Polls cannot clear it or an interrupted job.
async function checkPrintSale({printer,copies=1}={},mode='sale'){
  if(mode!=='resume'&&(await rescue.breaker()).tripped)throw Error('Print + QR is temporarily paused while staff checks the printer. Choose Digital only or ask staff.')
  if(await printGuard.pending())throw Error('Printing is paused after an interrupted job. Ask staff to check the printer.')
  if(mode!=='resume'&&digitalOnly)throw Error('Digital only. Printing is temporarily unavailable.')
  if(!Number.isInteger(copies)||copies<1||copies>5)throw Error('Choose 1 to 5 copies.')
  if(typeof printer!=='string'||!printer)throw Error('No printer is configured. Ask staff to check Settings → Devices.')
  if(!(await printers()).includes(printer))throw Error('Printer is unavailable. Ask staff to check the printer.')
  if(testing||(!mac&&mode==='poll')){
    const {error}=inspectPrinter(await readQueues(printer),printer,copies)
    if(error)throw Error(error)
  }else{
    const {printError}=mac?await inspectMac(printer):await preflight(printer,copies)
    if(printError)throw Error(printError)
  }
}
async function requirePrintSale(plan){
  try{await checkPrintSale(plan)}
  catch(e){throw Error('Printer error. '+e.message)}
}

let printing = false
async function printSheet({printer,copies,test,rescueTicketId}) {
  if(digitalOnly&&!(test===true&&!restricted()))throw Error('Digital only. Printing is disabled for this session.')
  if (printing) throw Error('Another print is still in progress.')
  if(typeof printer!=='string'||printer.length>512||printer.includes('\0'))throw Error('Invalid printer name.')
  const paidEnforced=payments.enabled&&restricted()
  const activePaid=payments.active&&!test&&(payments.active.source==='qris'||payments.active.source==='cash')&&payments.active.delivery==='print'?payments.active:null
  if(paidEnforced){
    if(!printer)throw Error('An operator must configure a printer first.')
    payments.authorizePrint(copies)
  }else if (guestMode && restricted() && (!printer || copies!==1)) throw Error('An operator must configure a printer first.')
  if (![1,2,3,4,5].includes(copies)) throw Error('Choose 1 to 5 copies.')
  const sessionId=mediaSession,operator=!restricted()
  const current=()=>sessionId===mediaSession&&operator===!restricted()&&!win.isDestroyed()
  printing = true
  try {
    if (printer && !(await printers()).includes(printer)) throw Error('Printer unavailable. Try the system print dialog.')
    let macPaper
    if (printer&&!testing&&mac){
      const report=await inspectMac(printer)
      if(report.printError)throw Error(report.printError)
      macPaper=report.pageSize
    }else if (printer&&!testing) {
      const {printError}=await preflight(printer,copies)
      if(printError)throw Error(printError)
      // The driver can take seconds to respond. Check the queue again at handoff.
      const check=inspectPrinter(await queryPrinters(printer),printer,copies)
      if (check.error) throw Error(check.error)
    }
    if(!current())throw Error('The print session ended.')
    const wc = win.webContents
    const options = {silent:!!printer, copies, color:true, printBackground:true, margins:{marginType:'none'}, landscape:false}
    if (printer) {
      options.deviceName = printer
      if(macPaper)options.pageSize=macPaper
      else options.usePrinterDefaultPageSize = true
    } else options.pageSize = {width:101600,height:152400}
    const ok = await printGuard.submit({printer,copies},done=>{
      if(testing){
        wc.printToPDF({pageSize:{width:4,height:6},printBackground:true,margins:{top:0,bottom:0,left:0,right:0}})
          .then(pdf=>fs.writeFile(path.join(testDir,'sheet.pdf'),pdf))
          .then(()=>done(true),()=>done(false,'PDF failed'))
        return
      }
      log('print-request',copies+' sheet(s)')
      wc.print(options,(ok,reason)=>{
        log('print-response',ok?'accepted':reason)
        done(ok,reason)
      })
    },current)
    if(ok){
      if(paidEnforced)await payments.recordPrinted(copies)
      if(printer)await rescue.recordPrintOutcome(true,'')
      if(rescueTicketId&&!restricted()){
        await rescue.mark(rescueTicketId,'reprinted').catch(()=>{})
      }
    }
    return ok
  } catch(err){
    const msg=String(err?.message||err)
    const transient=/too many sheets are waiting|session ended|still in progress/i.test(msg)
    if(printer&&!test&&!transient){
      await rescue.recordPrintOutcome(false,msg)
    }
    if(activePaid&&!transient&&activePaid.printedCopies===0){
      try{
        const ticket=await rescue.recordRescue({
          referenceId:activePaid.referenceId,fluxpayId:activePaid.fluxpayId,
          savedFile:lastSavedFile,copies:activePaid.copies||copies,
          reason:msg,source:activePaid.source
        })
        if(!msg.includes(ticket.ticketId))throw Error(msg+' [Claim code '+ticket.ticketId+']')
      }catch(wrapped){
        if(String(wrapped?.message||'').includes('[Claim code '))throw wrapped
      }
    }
    throw err
  } finally { printing = false }
}
async function resolvePrint(id) {
  if(printing)throw Error('Another print is still in progress.')
  const record=await printGuard.pending()
  if(!record||id!==record.id)throw Error('Print status changed. Refresh Devices.')
  if(!testing){
    const {response}=await dialog.showMessageBox(win,{type:'warning',buttons:['Keep paused','Resume printing'],defaultId:0,cancelId:0,
      message:'Have you checked the printer and print queue?',
      detail:'Check the output and any waiting jobs for '+(record.printer||'the previous print')+'. Resuming never sends another copy.'})
    if(response!==1)return false
  }
  if(restricted()||printing)throw Error('Unlock operator controls and wait for printing to finish.')
  await printGuard.resolve(id,async name=>{
    if(mac&&!testing){
      if(!(await printers()).includes(name))return 0
      const {jobs}=await inspectMac(name)
      if(!Number.isInteger(jobs))throw Error('Could not check the print queue.')
      return jobs
    }
    const data=await readQueues(name)
    if(!Array.isArray(data?.queues))throw Error('Windows could not check the print queue.')
    const queue=data.queues.find(p=>p.Name===name)
    // A removed queue may no longer exist after replacing a printer.
    return queue?queue.JobCount:0
  })
  log('print-resolved','Operator acknowledged the previous job')
  return true
}
async function request(event, command, value) {
  if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(index).href) throw Error('Unknown window.')
  if(restricted() && ['install','support','list','open','thumb','folder','logs','guide','preflight','export','login','pair','shareStatus','unpair','testQR','autoConnect','pendingPrint','resolvePrint','rescueList','rescueResolve','breakerReset','payPair','payUnpair','paySetEnabled','payRecent','payTest','payBypass'].includes(command))
    throw Error('Exit guest mode to use this control.')
  switch (command) {
    case 'operator': {
      if(!access)throw Error('No operator profile.')
      const result=await access.handle(value)
      if(value.action==='create'||value.action==='kiosk')applyKiosk()
      return result
    }
    case 'init': return {library, operator:access?access.info():null, fullscreen:win.isFullScreen(), installed,mac,
      login:installed&&!testing&&app.getLoginItemSettings().openAtLogin}
    case 'login': {
      if(!installed||testing||typeof value!=='boolean')throw Error('Choose this option from the installed app.')
      app.setLoginItemSettings({openAtLogin:value})
      return app.getLoginItemSettings().openAtLogin
    }
    case 'save':
      if(payments.enabled&&restricted())payments.authorizeFulfill()
      return savePhoto(value)
    case 'saveClip':
      if(payments.enabled&&restricted())payments.authorizeFulfill()
      return saveClip(value)
    case 'resetMedia': resetMedia(value?.digitalOnly===true);return
    case 'endSession': {
      const prev=payments.active
      if(prev&&!prev.consumedAt&&prev.delivery==='print'&&prev.printedCopies===0&&(prev.source==='qris'||prev.source==='cash')&&lastSavedFile){
        await rescue.recordRescue({referenceId:prev.referenceId,fluxpayId:prev.fluxpayId,savedFile:lastSavedFile,copies:prev.copies,reason:'Session ended before printing ('+(value?.reason||'reset')+')',source:prev.source}).catch(()=>{})
      }
      await payments.endSession(value?.reason||'reset')
      return
    }
    case 'rescueList': return rescue.list()
    case 'rescueResolve': return rescue.mark(value?.ticketId,value?.status)
    case 'breakerStatus': return rescue.breaker()
    case 'breakerReset':
      await checkPrintSale(value,'resume')
      return rescue.resetBreaker()
    case 'payInfo': return payments.info(value?.cached===true)
    case 'payTest': return payments.test()
    case 'paySetEnabled': return payments.setEnabled(value)
    case 'payRecent': return payments.recent()
    case 'payPair': {
      if(testing)return payments.info(true)
      const file=await dialog.showOpenDialog(win,{title:'Connect payment access',properties:['openFile'],
        filters:[{name:'Booth connection',extensions:['boothpay','boothlink']}]})
      if(file.canceled||restricted())return payments.info(true)
      return payments.pair(file.filePaths[0])
    }
    case 'payUnpair': {
      if(testing)return payments.info(true)
      const result=await dialog.showMessageBox(win,{type:'question',buttons:['Remove override','Cancel'],cancelId:1,
        message:'Remove custom payment connection?',detail:'Payments turn off until re-enabled.'})
      if(result.response===0&&!restricted())return payments.unpair()
      return payments.info(true)
    }
    case 'payStart': {
      await fs.mkdir(library,{recursive:true}).catch(()=>{})
      const avail=await freeSpace(library).catch(()=>freeSpace(path.dirname(library))).catch(()=>null)
      if(avail!==null&&avail<128*1024*1024)throw Error('Booth storage is nearly full. Please ask staff for help — no payment was taken.')
      if(value?.delivery==='print')await requirePrintSale(value)
      return payments.start(value)
    }
    case 'payCheck': return payments.check(value)
    case 'payCancel': return payments.cancel(value)
    case 'payComplete': await payments.complete();return
    case 'payBypass': {
      if(value?.delivery==='print')await requirePrintSale(value)
      if(restricted())throw Error('Exit guest mode to use this control.')
      const granted=await payments.bypass(value)
      access?.lock()
      return granted
    }
    case 'cancelShare':downloads.cancel();return
    case 'reserveAlbum':
      if(payments.enabled&&restricted())payments.authorizeFulfill()
      return downloads.reserve(value.mode)
    case 'shareStatus':return downloads.status()
    case 'autoConnect':if(!testing)await fs.rm(downloads.optOut,{force:true});return
    case 'testQR':return downloads.share({name:testCard,mode:value.mode,adapter:value.adapter})
    case 'pair':{
      if(testing)return false
      const file=await dialog.showOpenDialog(win,{title:'Connect Tianlala mobile downloads',properties:['openFile'],
        filters:[{name:'Booth connection',extensions:['boothlink']}]})
      if(file.canceled||restricted())return false
      await downloads.configure(file.filePaths[0])
      return true
    }
    case 'unpair':{
      if(testing)return
      const result=await dialog.showMessageBox(win,{type:'question',buttons:['Disconnect','Cancel'],cancelId:1,
        message:'Disconnect mobile downloads on this booth?',detail:'Automatic setup stays off until you enable it in Sharing.'})
      if(result.response===0&&!restricted())await downloads.disconnect()
      return
    }
    case 'bundleInfo':return bundleInfo(value)
    case 'addRecap':return addRecap(value)
    case 'share':
      checkSession(value.name)
      if(payments.enabled&&restricted())payments.authorizeFulfill()
      if(!filePattern.test(value.name))throw Error('Invalid file.')
      return downloads.share({...value,name:value.album?value.name+'.zip':value.name})
    case 'open': return getPhoto(value,false)
    case 'thumb': return getPhoto(value,true)
    case 'list': {
      let files
      try { files = await fs.readdir(library) }
      catch (e) { if (e.code === 'ENOENT') return {names:[],total:0}; throw e }
      const names = files.filter(n=>filePattern.test(n)).sort().reverse()
      const start = Math.max(0, Number(value)|0)
      return {names:names.slice(start,start+24),total:names.length}
    }
    case 'folder': {
      if (testing) return
      await fs.mkdir(library,{recursive:true})
      const error = await shell.openPath(library)
      if (error) throw Error(error)
      return
    }
    case 'printReady': {
      try{
        await checkPrintSale(value,value?.quick?'poll':'sale')
        return {ready:true}
      }catch(e){
        const msg=String(e?.message||e)
        const busy=/too many sheets|still in the queue/i.test(msg)
        const fault=busy?'busy'
          :/paper and ink|mismatch/i.test(msg)?'mismatch'
          :/out of ink|ink cassette|no ink|ink empty|out of ribbon|ribbon empty|toner/i.test(msg)?'ink'
          :/out of paper|no paper|paper empty|empty paper|paper out|paper problem|paper cassette|media-empty|media-needed|tray missing|no sheet|out of sheet/i.test(msg)?'paper'
          :''
        return {ready:false,busy,fault}
      }
    }
    case 'printers': return printers()
    case 'pendingPrint':return printGuard.pending()
    case 'resolvePrint':return resolvePrint(value)
    case 'guide': return catalog.map(({model,help,type,brand,route,source})=>({model,help,type,brand,route,source}))
    case 'preflight': return testing?summarize(simulated,value,simulated):mac?inspectMac(value):preflight(value)
    case 'check': {
      if(!mac||testing)return inspectPrinter(await readQueues(value),value)
      const {jobs,printError}=await inspectMac(value)
      return printError?{error:printError}:{jobs}
    }
    case 'export': {
      if (typeof value!=='string'||Buffer.byteLength(value)>48*1024*1024) throw Error('Use smaller artwork before exporting.')
      const file=testing?path.join(testDir,'design.flashbox'):
        (await dialog.showSaveDialog(win,{title:'Export this design',defaultPath:'Booth design.flashbox',
          filters:[{name:'Flashbox design',extensions:['flashbox']}]})).filePath
      if(!file)return false
      if(path.extname(file).toLowerCase()!=='.flashbox')throw Error('Save as a .flashbox file.')
      await fs.writeFile(file,value,{encoding:'utf8',flush:true})
      return true
    }
    case 'space': return freeSpace(library).catch(()=>freeSpace(path.dirname(library)))
    case 'guest':
      if(access)throw Error('Use operator controls.')
      guestSession(value); return
    case 'report': log('booth',value); return
    case 'logs': if(!testing)shell.showItemInFolder(logFile()); return
    case 'install': return install()
    case 'support': {
      const link=Number.isInteger(value) ? catalog[value]?.url : links.get(value)
      if(link&&!testing) await shell.openExternal(link)
      return
    }
    case 'print': return printSheet(value)
    case 'full':
      if(access)throw Error('Use operator controls.')
      win.setFullScreen(!!value); return !!value
    case 'licenses': return fs.readFile(path.join(__dirname,'assets','credits.txt'),'utf8')
    default: throw Error('Unknown action.')
  }
}
app.whenReady().then(async () => {
  log('start',app.getVersion())
  Menu.setApplicationMenu(null)
  const ses = session.defaultSession
  ses.setPermissionCheckHandler((wc,permission,origin,d) =>
    wc === win?.webContents && permission === 'media' && ['video','audio'].includes(d.mediaType))
  ses.setPermissionRequestHandler((wc,permission,respond,d) => respond(
    wc === win?.webContents && permission === 'media' && d.mediaTypes?.includes('video') && d.mediaTypes.every(t=>t==='video'||t==='audio')))
  ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']}, (d,cb)=>cb({cancel:true}))
  const {width,height} = screen.getPrimaryDisplay().workAreaSize
  win = new BrowserWindow({
    title:'Flashbox',width:Math.min(1340,width-32),height:Math.min(890,height-36),
    minWidth:650,minHeight:515,show:false,backgroundColor:'#520a10',icon:path.join(__dirname,'assets','icon.png'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,
      backgroundThrottling:!testing, devTools:testing, offscreen:testing}
  })
  if(testing)win.webContents.getPrintersAsync=async()=>simulated.queues.map(q=>({name:q.Name}))
  let stalled, failures=[], closing=false, quitting=false
  if(access?.kiosk)applyKiosk()
  win.webContents.on('did-start-navigation',(_,url,inPlace,mainFrame)=>{
    if(mainFrame&&!inPlace)access?.lock()
  })
  win.webContents.on('before-input-event',(event,input)=>{
    if(!access?.kiosk)return
    const key=input.key.toLowerCase()
    if(['f5','f12'].includes(key)||input.control&&['r','w','p','o','n'].includes(key)||
       input.meta&&['q','w','r','p','o','n'].includes(key)||input.alt&&['f4',' ','escape'].includes(key))event.preventDefault()
  })
  win.on('leave-full-screen',()=>{
    if(access?.kiosk&&!closing&&!quitting){
      win.setKiosk(true)
      if(!win.isFullScreen())win.setFullScreen(true)
    }
  })
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate', e=>e.preventDefault())
  win.webContents.on('will-attach-webview',e=>e.preventDefault())
  ipcMain.handle('booth',async(...args)=>{
    try{return await request(...args)}
    catch(e){log('failed '+args[1],e.message);throw e}
  })
  app.on('before-quit',()=>{quitting=true})
  win.on('session-end',()=>{quitting=true})
  win.on('unresponsive',()=>{
    clearTimeout(stalled)
    stalled=setTimeout(function recoverGuest(){
      if(!guestMode||closing||win.isDestroyed())return
      if(printing){
        stalled=setTimeout(recoverGuest,1000)
        return
      }
      log('recovery','unresponsive guest session')
      win.webContents.forcefullyCrashRenderer()
    },45000)
  })
  win.on('responsive',()=>clearTimeout(stalled))
  win.webContents.on('render-process-gone',(_,details)=>{
    const prev=payments.active
    const saved=lastSavedFile
    if(prev&&!prev.consumedAt&&prev.delivery==='print'&&prev.printedCopies===0&&(prev.source==='qris'||prev.source==='cash')&&saved){
      rescue.recordRescue({referenceId:prev.referenceId,fluxpayId:prev.fluxpayId,savedFile:saved,copies:prev.copies,reason:'App restarted before printing',source:prev.source}).catch(()=>{})
    }
    resetMedia()
    payments.endSession('crash').catch(()=>{})
    clearTimeout(stalled)
    if(closing||win.isDestroyed())return
    log('renderer-stopped',details.reason)
    failures=failures.filter(n=>Date.now()-n<120000)
    if(failures.length>=3){
      dialog.showErrorBox('Flashbox needs attention','The booth closed repeatedly. Check operations.log and restart the app.')
      app.quit()
      return
    }
    failures.push(Date.now())
    setTimeout(()=>{if(!closing&&!win.isDestroyed())win.loadFile(index).catch(e=>log('reload',e.message))},1200)
  })
  win.on('close',event=>{
    if(access?.kiosk&&!quitting){event.preventDefault();return}
    closing=true;clearTimeout(stalled);downloads.close()
  })
  win.on('closed',()=>app.quit())
  await win.loadFile(index)
  if (!testing) win.show()
})
app.on('window-all-closed',()=>app.quit())
