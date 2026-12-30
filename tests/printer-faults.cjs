'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {inspectPrinter}=require('../src/health.cjs')
const {summarize}=require('../src/preflight.cjs')
const name='Canon SELPHY CP1000'
const state=(changes={},cp1000=true)=>({queues:[{Name:name,DriverName:name,PortName:'USB001',Status:0,JobCount:0,...changes}],cp1000})
for(const [status,reason] of [[524288,/page/i],[8388608,/server/i],[33554432,/offline/i],[67108864,/driver/i],[1024|8,/jam/i]]){
  test('stop direct printing on Windows status '+status,()=>{
    assert.match(inspectPrinter(state({Status:status}),name).error||'',reason)
  })
}
test('missing and invalid driver data never authorize an unattended print',()=>{
  for(const data of [{},{queues:null},{queues:[null]},state({Status:null}),state({Status:'0'}),state({JobCount:-1}),state({JobCount:null}),state({},null)]){
    assert.ok(inspectPrinter(data,name).error)
  }
})
test('an active job with a fault blocks the next sheet even if the printer reports normal',()=>{
  for(const reason of ['Paused','Error','Offline','PaperOut','Blocked','UserIntervention','Printing, Error']){
    const result=inspectPrinter(state({JobCount:1,JobStates:[reason]}),name)
    assert.ok(result.error,reason)
  }
})
test('unverified, stale and overfull queues cannot accept more sheets',()=>{
  for(const job of [{JobCount:1,JobStates:null},{JobCount:1,JobStates:['Printing'],OldestSeconds:1200},{JobCount:4,JobStates:['Printing','Spooling','Spooling','Spooling']}]){
    assert.ok(inspectPrinter(state(job),name,2).error)
  }
})
test('a recent printing job and warmup alone do not count as hardware faults',()=>{
  const queue=state({Status:1024|65536,JobCount:1,JobStates:['Printing'],OldestSeconds:25})
  assert.equal(inspectPrinter(queue,name).jobs,1)
})
test('Windows job query catches numeric fault flags and preserves simultaneous queues',async t=>{
  const cp=require('node:child_process')
  const {promisify}=require('node:util')
  const real=cp.execFile,execute=promisify(real)
  const fixtures=String.raw`
function Get-Printer {
  [pscustomobject]@{Name='NoPrinterStatus';DriverName='Test';JobCount=0;PortName='USB010';PrinterStatus=$null}
  foreach ($n in @('Failed','New','Old','Combined','Unknown')) {
    [pscustomobject]@{Name=$n;DriverName='Test';JobCount=1;PortName='USB010';PrinterStatus=0}
  }
  foreach ($n in @('History','Mixed','Broken','ArchivedFault','NoStatus')) {
    [pscustomobject]@{Name=$n;DriverName='Test';JobCount=9;PortName='USB011';PrinterStatus=0}
  }
}
function Get-CimInstance {}
function Get-PrintJob {
  param([string]$PrinterName)
  if($PrinterName -eq 'Broken'){throw 'Simulated broken queue'}
  if($PrinterName -in @('History','Mixed','ArchivedFault','NoStatus')){
    foreach($status in @(128,'Printed, Retained',4096,12288,'Complete','Deleted',256,8320)){
      [pscustomobject]@{JobStatus=$status;SubmittedTime=(Get-Date).AddHours(-1)}
    }
    $final=@{History=128;Mixed='Printing';ArchivedFault=8322;NoStatus=$null}
    [pscustomobject]@{JobStatus=$final[$PrinterName];SubmittedTime=Get-Date}
    return
  }
  $bits=@{Failed=2;New=16;Old=8;Combined=80;Unknown=65536}
  $age=if($PrinterName -eq 'Old'){700}else{5}
  [pscustomobject]@{JobStatus=$bits[$PrinterName];SubmittedTime=(Get-Date).AddSeconds(-$age)}
}
`
  // Supply only simulated cmdlets. Execute the app's real PowerShell conversion
  // and JSON parsing, including single-element arrays and job timestamps.
  t.after(()=>{cp.execFile=real;delete require.cache[require.resolve('../src/health.cjs')]})
  cp.execFile=()=>{throw Error('Use the simulated printer query')}
  cp.execFile[promisify.custom]=async(exe,args,options)=>{
    assert.equal(args.at(-2),'-Command')
    return execute(exe,[...args.slice(0,-1),fixtures+args.at(-1)],options)
  }
  delete require.cache[require.resolve('../src/health.cjs')]
  const {queryPrinters}=require('../src/health.cjs')
  const data=await queryPrinters()
  assert.equal(data?.queues.length,11)
  assert.ok(inspectPrinter(data,'NoPrinterStatus').error,'a missing status must not be coerced to Ready')
  assert.equal(inspectPrinter(data,'New').jobs,1)
  for(const n of ['Failed','Old','Combined','Unknown'])assert.ok(inspectPrinter(data,n).error,n)
  for(const n of ['Broken','ArchivedFault','NoStatus'])assert.ok(inspectPrinter(data,n).error,n)
  assert.equal(inspectPrinter(data,'History').jobs,0,'archived prints must not jam a healthy queue')
  assert.equal(inspectPrinter(data,'Mixed').jobs,1,'only the current job should count')
  const [left,right,repeat]=await Promise.all(['History','Mixed','Mixed'].map(n=>queryPrinters(n)))
  assert.deepEqual(left.queues.map(q=>q.Name),['History'])
  assert.deepEqual(right.queues.map(q=>q.Name),['Mixed'])
  assert.equal(right,repeat)
})
test('spool file ports and virtual drivers are excluded regardless of their friendly name',()=>{
  for(const changes of [{PortName:'FILE:'},{PortName:'PORTPROMPT:'},{DriverName:'Microsoft Print To PDF'}]){
    assert.ok(inspectPrinter(state(changes),name).error)
  }
})
test('unusable paper or uncertain paper size blocks unattended print dispatch',()=>{
  for(const page of [null,{width:827,height:1169},{width:400,height:0}]){
    assert.ok(summarize({page},name,state()).printError)
  }
  for(const page of [{width:394,height:583,landscape:true},{width:400,height:600,landscape:false}]){
    assert.ok(!summarize({page},name,state()).printError)
  }
})
