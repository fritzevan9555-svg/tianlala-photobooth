'use strict'
// Pure Node hardware-reliability tests (no physical camera or printer required).
const {test}=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs/promises')
const vm=require('node:vm')
const {pathToFileURL}=require('node:url')
const {createRequire}=require('node:module')
const {inspectMac}=require('../src/mac-printer.cjs')
const {inspectPrinter,queryPrinters}=require('../src/health.cjs')
const {preflight,summarize}=require('../src/preflight.cjs')
const {PrintGuard}=require('../src/print-guard.cjs')

const ready='printer-state=3 printer-is-accepting-jobs=true printer-state-reasons=none'
const macMock=(settings,jobs='',defaults='')=>async(tool,args)=>{
  return tool==='lpstat'?jobs:args.includes('-l')?defaults:settings
}

test('inspectMac recognizes AirPrint and PostScript 4x6 and 100x148 paper aliases and rejects wrong sizes',async()=>{
  const accept4x6=['media=w288h432','PageSize=na_index_4x6_4x6in','PageSize=oe_photo-4x6_4x6in.Borderless','PageSize=KG','PageSize=4x6.FullBleed','PageSize=4x6.FB']
  for(const m of accept4x6){
    const r=await inspectMac('Canon_SELPHY_CP1300',macMock(ready+' '+m))
    assert.deepEqual(r.pageSize,{width:101600,height:152400},m)
    assert.equal(r.printError,undefined,m)
  }
  const acceptPostcard=['media=w283h420','media=w284h419','media=w284h420','PageSize=jpn_hagaki_100x148mm','PageSize=Postcard.Borderless']
  for(const m of acceptPostcard){
    const r=await inspectMac('Canon_SELPHY_CP1300',macMock(ready+' '+m))
    assert.deepEqual(r.pageSize,{width:100000,height:148000},m)
    assert.equal(r.printError,undefined,m)
  }
  for(const m of ['PageSize=A6','PageSize=iso_a6_105x148mm','PageSize=Letter','PageSize=4x8','']){
    const r=await inspectMac('Canon_SELPHY_CP1300',macMock(ready+(m?' '+m:'')))
    assert.ok(r.printError,'should reject: '+m)
  }
})

test('inspectMac catches expanded CUPS hard faults without blocking harmless low warnings',async()=>{
  const faults=[
    'cover-open-report','interlock-open','media-needed','media-needed-report',
    'output-area-full','input-tray-missing','marker-supply-empty-error',
    'unplugged-report','offline-warning','disconnected-warning','shutdown','hold-new-jobs','media-jam-warning'
  ]
  for(const reason of faults){
    const r=await inspectMac('Canon_SELPHY_CP1300',macMock('printer-state=3 printer-is-accepting-jobs=true printer-state-reasons='+reason+' PageSize=4x6'))
    assert.ok(r.printError,'should block: '+reason)
  }
  for(const benign of ['none','media-low-warning','marker-supply-low-warning','toner-low-warning']){
    const r=await inspectMac('Canon_SELPHY_CP1300',macMock('printer-state=3 printer-is-accepting-jobs=true printer-state-reasons='+benign+' PageSize=4x6'))
    assert.equal(r.printError,undefined,'should allow: '+benign)
  }
})

test('inspectMac rejects virtual cups-pdf and file device URIs and PDF/Fax models',async()=>{
  const bad=[
    ready+' device-uri=cups-pdf:/ PageSize=4x6',
    ready+' device-uri=file:///dev/null PageSize=4x6',
    ready+' printer-make-and-model=Generic-PDF-Printer PageSize=4x6',
    ready+' printer-make-and-model=USB-Fax-Modem PageSize=4x6'
  ]
  for(const opts of bad){
    const r=await inspectMac('BoothPrinter',macMock(opts))
    assert.ok(r.printError,'should reject virtual queue: '+opts)
  }
})

test('an absent USB device overrides a Ready Windows queue',()=>{
  const p={Name:'Photo',DriverName:'Dye sub',PortName:'USB002',Status:0,JobCount:0,UsbConnected:false}
  assert.match(inspectPrinter({queues:[p]},p.Name).error,/disconnected/)
  assert.equal(inspectPrinter({queues:[{...p,UsbConnected:true}]},p.Name).jobs,0)
})

test('inspectPrinter excludes NUL and SHRFAX virtual ports',()=>{
  for(const port of ['NUL:','SHRFAX:','FILE:','PORTPROMPT:']){
    const data={queues:[{Name:'Booth Printer',DriverName:'Photo Driver',PortName:port,Status:0,JobCount:0}],cp1000:true}
    assert.match(inspectPrinter(data,'Booth Printer').error||'',/physical/i,port)
  }
})

test('queryPrinters and preflight fail safely instead of throwing when SystemRoot is absent',async()=>{
  const prev=process.env.SystemRoot
  delete process.env.SystemRoot
  try{
    assert.equal(await queryPrinters('Canon SELPHY CP1000'),null)
    const report=await preflight('')
    assert.equal(report.cameras,null)
  }finally{
    if(prev===undefined)delete process.env.SystemRoot
    else process.env.SystemRoot=prev
  }
})

test('Windows PowerShell scripts guard CIM timeouts, strip BOM, and check CP1000 error code',async()=>{
  const healthSrc=await fs.readFile(path.resolve('src/health.cjs'),'utf8')
  const preflightSrc=await fs.readFile(path.resolve('src/preflight.cjs'),'utf8')
  assert.match(healthSrc,/Win32_PnPEntity[^\n]*-OperationTimeoutSec 2/)
  assert.doesNotMatch(healthSrc,/-Filter\s+"[^"]*Present=TRUE/i)
  assert.match(healthSrc,/ConfigManagerErrorCode/)
  assert.match(healthSrc,/\\uFEFF/)
  assert.match(healthSrc,/timeout:10000/)
  assert.match(preflightSrc,/Win32_PnPEntity[^\n]*-OperationTimeoutSec 2/)
  assert.match(preflightSrc,/\\uFEFF/)
})

test('PrintGuard scales timeout for multi-copy direct prints while keeping 1-copy and test timeouts strict',async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/pgscale-'))
  const guard=new PrintGuard(root,80)
  // 1-copy still times out around 80ms
  await assert.rejects(guard.submit({printer:'P',copies:1},()=>{}),/timed out/i)
  await guard.resolve((await guard.pending()).id,async()=>0)
  // 5-copy scales to 80 + 4*20 = 160ms, so a 115ms driver callback succeeds
  const ok=await guard.submit({printer:'P',copies:5},done=>{setTimeout(()=>done(true),115)})
  assert.equal(ok,true)
  assert.equal(await guard.pending(),null)
})

test('main.cjs printers() filters invalid entries and deduplicates queue names',async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/plist-'))
  const src=path.resolve('src')
  const load=createRequire(path.join(src,'main.cjs'))
  const noop=()=>{}
  const frame={url:pathToFileURL(path.join(src,'assets/index.html')).href}
  const wc={mainFrame:frame,setWindowOpenHandler:noop,on:noop,
    getPrintersAsync:async()=>[
      {name:'SELPHY CP1300'},
      {name:''},
      null,
      {name:'bad\0name'},
      {name:'x'.repeat(600)},
      {name:'SELPHY CP1300'},
      {name:'DNP DS620'}
    ]
  }
  let invoke
  const electron={
    app:{getPath:()=>root,setPath:noop,commandLine:{appendSwitch:noop},on:noop,setAppUserModelId:noop,getVersion:()=>'',requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve()},
    Menu:{setApplicationMenu:noop},ipcMain:{handle:(_c,h)=>{invoke=h}},
    session:{defaultSession:{setPermissionCheckHandler:noop,setPermissionRequestHandler:noop,webRequest:{onBeforeRequest:noop}}},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1280,height:720}})},
    powerSaveBlocker:{start:()=>1,stop:noop},
    BrowserWindow:class{constructor(){this.webContents=wc} on(){} setKiosk(){} setMinimizable(){} isDestroyed(){return false} loadFile(){return Promise.resolve()} show(){}}
  }
  vm.runInNewContext(await fs.readFile(path.join(src,'main.cjs'),'utf8'),{
    require:id=>id==='electron'?electron:id==='node:fs'?{existsSync:()=>false}:id==='./sharing.cjs'?{Downloads:class{cancel(){}}}:load(id),
    __dirname:src,process:{argv:[],env:{LOCALAPPDATA:root},execPath:path.join(root,'booth.exe')},
    console,Buffer,setTimeout,clearTimeout,setImmediate
  },{filename:'main.cjs'})
  await new Promise(r=>setImmediate(r))
  const list=await invoke({sender:wc,senderFrame:frame},'printers')
  assert.deepEqual([...list],['SELPHY CP1300','DNP DS620'])
})

test('inspectMac detects CP1000 paper-out, ink-cassette-out, warning suffixes, marker-levels=0, and lpstat alerts',async()=>{
  const paperReasons=[
    'media-empty-warning','media-needed-warning','input-tray-missing-warning',
    'no-paper','paper-out-warning','out-of-paper','paper-cassette-empty-warning'
  ]
  for(const reason of paperReasons){
    const r=await inspectMac('Canon_SELPHY_CP1000',macMock(ready.replace('none',reason)+' PageSize=4x6'))
    assert.match(r.printError||'',/out of paper/i,reason)
  }
  const inkReasons=[
    'marker-supply-empty-warning','marker-supply-missing-warning','ink-empty-warning',
    'toner-empty-warning','ribbon-empty-warning','ink-cassette-missing','no-ink'
  ]
  for(const reason of inkReasons){
    const r=await inspectMac('Canon_SELPHY_CP1000',macMock(ready.replace('none',reason)+' PageSize=4x6'))
    assert.match(r.printError||'',/out of ink/i,reason)
  }
  // marker-levels=0 means empty ribbon/ink; negative values mean unknown and stay allowed
  assert.match((await inspectMac('Canon_SELPHY_CP1000',macMock(ready+' marker-levels=0 PageSize=4x6'))).printError||'',/out of ink/i)
  assert.match((await inspectMac('Canon_SELPHY_CP1000',macMock(ready+' marker-levels=100,0 PageSize=4x6'))).printError||'',/out of ink/i)
  assert.equal((await inspectMac('Canon_SELPHY_CP1000',macMock(ready+' marker-levels=-1,-2,-3,50 PageSize=4x6'))).printError,undefined)
  // lpstat -p backend alert messages (e.g. Gutenprint / selphy_print)
  const withStatus=(lpstatP)=>async(tool,args)=>{
    if(tool==='lpstat'&&args[0]==='-p')return lpstatP
    if(tool==='lpstat')return ''
    return ready+' PageSize=4x6'
  }
  assert.match((await inspectMac('Canon_SELPHY_CP1000',withStatus('printer Canon_SELPHY_CP1000 is idle.\n\tNo paper tray loaded!\n'))).printError||'',/out of paper/i)
  assert.match((await inspectMac('Canon_SELPHY_CP1000',withStatus('printer Canon_SELPHY_CP1000 is idle.\n\tInk cassette is empty\n'))).printError||'',/out of ink/i)
  assert.match((await inspectMac('Canon_SELPHY_CP1000',withStatus('printer Canon_SELPHY_CP1000 is idle.\n\tPaper and ink do not match\n'))).printError||'',/do not match/i)
  assert.equal((await inspectMac('Canon_SELPHY_CP1000',withStatus('printer Canon_SELPHY_CP1000 is idle. enabled since Tue\n\tAlerts: media-low-warning\n'))).printError,undefined)
  assert.equal((await inspectMac('Canon_SELPHY_CP1000',withStatus('printer Canon_SELPHY_CP1000 is idle. enabled since Tue\n\tAlerts: none\n'))).printError,undefined)
  // Mismatch reason in printer-state-reasons
  assert.match((await inspectMac('Canon_SELPHY_CP1000',macMock(ready.replace('none','paper-and-ink-do-not-match')+' PageSize=4x6'))).printError||'',/do not match/i)
  // Low-only warnings remain allowed
  for(const benign of ['media-low-warning','marker-supply-low-warning','toner-low-warning','ink-low-warning','marker-waste-almost-full-warning']){
    assert.equal((await inspectMac('Canon_SELPHY_CP1000',macMock(ready.replace('none',benign)+' PageSize=4x6'))).printError,undefined,benign)
  }
})

test('inspectPrinter catches Win32 DetectedErrorState, ExtendedDetectedErrorState, ExtendedPrinterStatus, and prioritizes paper/ink over paused',async()=>{
  const base=(extra={})=>({queues:[{Name:'Canon SELPHY CP1000',DriverName:'Canon SELPHY CP1000',PortName:'USB001',Status:0,JobCount:0,...extra}],cp1000:true})
  // DetectedErrorState: 4=No Paper, 6=No Toner/Ink, 7=Door Open, 8=Jammed, 9=Offline, 10=Service, 11=Output Full
  assert.match(inspectPrinter(base({DetectedErrorState:4}),'Canon SELPHY CP1000').error||'',/out of paper/i)
  assert.match(inspectPrinter(base({DetectedErrorState:6}),'Canon SELPHY CP1000').error||'',/out of ink/i)
  assert.match(inspectPrinter(base({DetectedErrorState:7}),'Canon SELPHY CP1000').error||'',/door open/i)
  assert.match(inspectPrinter(base({DetectedErrorState:8}),'Canon SELPHY CP1000').error||'',/paper jam/i)
  assert.match(inspectPrinter(base({DetectedErrorState:9}),'Canon SELPHY CP1000').error||'',/offline/i)
  assert.match(inspectPrinter(base({DetectedErrorState:11}),'Canon SELPHY CP1000').error||'',/output tray full/i)
  // Benign DetectedErrorState values (0=Unknown, 1=Other, 2=No Error, 3=Low Paper, 5=Low Toner)
  for(const ok of [0,1,2,3,5]){
    assert.equal(inspectPrinter(base({DetectedErrorState:ok}),'Canon SELPHY CP1000').jobs,0,'DetectedErrorState '+ok)
  }
  // ExtendedDetectedErrorState: 4=No Paper, 6=No Toner/Ink, 11=Paper Problem, 12=Cannot Print Page, 13=User Intervention
  assert.match(inspectPrinter(base({ExtendedDetectedErrorState:4}),'Canon SELPHY CP1000').error||'',/out of paper/i)
  assert.match(inspectPrinter(base({ExtendedDetectedErrorState:6}),'Canon SELPHY CP1000').error||'',/out of ink/i)
  assert.match(inspectPrinter(base({ExtendedDetectedErrorState:11}),'Canon SELPHY CP1000').error||'',/paper problem/i)
  assert.match(inspectPrinter(base({ExtendedDetectedErrorState:12}),'Canon SELPHY CP1000').error||'',/page/i)
  assert.match(inspectPrinter(base({ExtendedDetectedErrorState:13}),'Canon SELPHY CP1000').error||'',/needs attention/i)
  // ExtendedPrinterStatus: 7=Offline, 8=Paused, 9=Error, 11=Not Available, 18=Manual Feed; 3=Idle, 15=Power Save ok
  assert.match(inspectPrinter(base({ExtendedPrinterStatus:7}),'Canon SELPHY CP1000').error||'',/offline/i)
  assert.match(inspectPrinter(base({ExtendedPrinterStatus:9}),'Canon SELPHY CP1000').error||'',/printer error/i)
  assert.equal(inspectPrinter(base({ExtendedPrinterStatus:3}),'Canon SELPHY CP1000').jobs,0)
  assert.equal(inspectPrinter(base({ExtendedPrinterStatus:15}),'Canon SELPHY CP1000').jobs,0)
  // Specific consumable faults beat paused/needs-attention flags
  assert.match(inspectPrinter(base({Status:1|16}),'Canon SELPHY CP1000').error||'',/out of paper/i)
  assert.match(inspectPrinter(base({Status:1|1048576|262144}),'Canon SELPHY CP1000').error||'',/out of ink/i)
  // JobStates PaperOut reports out of paper explicitly
  assert.match(inspectPrinter(base({JobCount:1,JobStates:['Printing, PaperOut']}),'Canon SELPHY CP1000').error||'',/out of paper/i)
  assert.match(inspectPrinter(base({JobCount:1,JobStates:['80']}),'Canon SELPHY CP1000').error||'',/out of paper/i)
  // PowerShell query extracts DetectedErrorState, ExtendedDetectedErrorState, ExtendedPrinterStatus
  const healthSrc=await fs.readFile(path.resolve('src/health.cjs'),'utf8')
  assert.match(healthSrc,/DetectedErrorState/)
  assert.match(healthSrc,/ExtendedDetectedErrorState/)
  assert.match(healthSrc,/ExtendedPrinterStatus/)
})

test('main.cjs printReady classifies paper, ink, mismatch, and busy faults accurately',async()=>{
  await fs.mkdir('tests/results',{recursive:true})
  const root=await fs.mkdtemp(path.resolve('tests/results/pready-'))
  const src=path.resolve('src')
  const load=createRequire(path.join(src,'main.cjs'))
  const noop=()=>{}
  const frame={url:pathToFileURL(path.join(src,'assets/index.html')).href}
  const wc={mainFrame:frame,setWindowOpenHandler:noop,on:noop,getPrintersAsync:async()=>[{name:'Canon_SELPHY_CP1000'}]}
  let macReport={printError:'Printer reports out of paper sheets. Refill the paper cassette before printing again.'}
  let invoke
  const electron={
    app:{getPath:()=>root,setPath:noop,commandLine:{appendSwitch:noop},on:noop,setAppUserModelId:noop,getVersion:()=>'',requestSingleInstanceLock:()=>true,whenReady:()=>Promise.resolve()},
    Menu:{setApplicationMenu:noop},ipcMain:{handle:(_c,h)=>{invoke=h}},
    session:{defaultSession:{setPermissionCheckHandler:noop,setPermissionRequestHandler:noop,webRequest:{onBeforeRequest:noop}}},
    screen:{getPrimaryDisplay:()=>({workAreaSize:{width:1280,height:720}})},
    powerSaveBlocker:{start:()=>1,stop:noop},
    BrowserWindow:class{constructor(){this.webContents=wc} on(){} setKiosk(){} setMinimizable(){} isDestroyed(){return false} loadFile(){return Promise.resolve()} show(){}}
  }
  vm.runInNewContext(await fs.readFile(path.join(src,'main.cjs'),'utf8'),{
    require:id=>id==='electron'?electron:id==='node:fs'?{existsSync:()=>false}:id==='./sharing.cjs'?{Downloads:class{cancel(){}}}:id==='./mac-printer.cjs'?{inspectMac:async()=>macReport}:load(id),
    __dirname:src,process:{platform:'darwin',argv:[],env:{LOCALAPPDATA:root},execPath:path.join(root,'booth.exe')},
    console,Buffer,setTimeout,clearTimeout,setImmediate
  },{filename:'main.cjs'})
  await new Promise(r=>setImmediate(r))
  assert.deepEqual({...await invoke({sender:wc,senderFrame:frame},'printReady',{printer:'Canon_SELPHY_CP1000',copies:1})},{ready:false,busy:false,fault:'paper'})
  macReport={printError:'Printer reports out of ink cassette. Replace the ink cassette before printing again.'}
  assert.deepEqual({...await invoke({sender:wc,senderFrame:frame},'printReady',{printer:'Canon_SELPHY_CP1000',copies:1})},{ready:false,busy:false,fault:'ink'})
  macReport={printError:'Paper and ink cassette do not match. Check both cassettes before printing again.'}
  assert.deepEqual({...await invoke({sender:wc,senderFrame:frame},'printReady',{printer:'Canon_SELPHY_CP1000',copies:1})},{ready:false,busy:false,fault:'mismatch'})
  macReport={printError:'Too many sheets are waiting. Check the Windows print queue before sending more.'}
  assert.deepEqual({...await invoke({sender:wc,senderFrame:frame},'printReady',{printer:'Canon_SELPHY_CP1000',copies:1})},{ready:false,busy:true,fault:'busy'})
  macReport={pageSize:{width:101600,height:152400}}
  assert.deepEqual({...await invoke({sender:wc,senderFrame:frame},'printReady',{printer:'Canon_SELPHY_CP1000',copies:1})},{ready:true})
})
