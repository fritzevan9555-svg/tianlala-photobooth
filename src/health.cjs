'use strict'
const {execFile} = require('node:child_process')
const {promisify}=require('node:util')
const path=require('node:path')
const fs=require('node:fs/promises')
const logFile=()=>path.join(require('electron').app.getPath('userData'),'operations.log')
let writing=Promise.resolve()
function log(event,description='') {
  const text=String(description).replace(/[\r\n]+/g,' ').slice(0,500)
  writing=writing.then(async()=>{
    const file=logFile()
    const stat=await fs.stat(file).catch(()=>null)
    if(stat?.size>1024*1024)await fs.rename(file,file+'.old')
    await fs.appendFile(file,new Date().toISOString()+' '+event+' '+text+'\n')
  }).catch(()=>{})
}
function within(task,ms,message) {
  let timer
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(message)),ms)})
  return Promise.race([task,timeout]).finally(()=>clearTimeout(timer))
}
const query=String.raw`
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$ErrorActionPreference="Stop"
# Retained history is common on unattended kiosks. Ignore only unambiguous
# terminal status combinations. A fault, active or unknown flag always wins.
function IsFinishedJob($status) {
  $s=$status.ToString()
  if ($s -match '^\d+$') {
    $flags=[long]$s
    $done=128 -bor 256 -bor 4096
    return (($flags -band $done) -ne 0 -and ($flags -band (-bnot ($done -bor 8192))) -eq 0)
  }
  $parts=$s -split '\s*,\s*'
  return (($parts -match '^(Printed|Deleted|Complete)$').Count -gt 0 -and
          ($parts -notmatch '^(Printed|Deleted|Complete|Retained)$').Count -eq 0)
}
$q=@(Get-Printer | Where-Object { !$env:FLASHBOX_QUEUE -or $_.Name -eq $env:FLASHBOX_QUEUE } |
  Select-Object Name,DriverName,JobCount,PortName,@{Name="Status";Expression={
    if (![string]::IsNullOrWhiteSpace($_.PrinterStatus)) { [int]$_.PrinterStatus }
  }})
foreach($p in $q) {
  if ($p.JobCount -gt 0) {
    try {
      $jobs=@(Get-PrintJob -PrinterName $p.Name -ErrorAction Stop |
        Where-Object { -not (IsFinishedJob $_.JobStatus) } | Select-Object -First 5)
      $p | Add-Member -NotePropertyName JobStates -NotePropertyValue @($jobs | ForEach-Object { $_.JobStatus.ToString() })
      $p.JobCount=$jobs.Count
      $oldest=($jobs | Sort-Object SubmittedTime | Select-Object -First 1).SubmittedTime
      if ($oldest) { $p | Add-Member -NotePropertyName OldestSeconds -NotePropertyValue ((Get-Date)-$oldest).TotalSeconds }
    } catch { $p | Add-Member -Force -NotePropertyName JobStates -NotePropertyValue $null }
  }
}
try {
  $devices=@(Get-CimInstance Win32_Printer -OperationTimeoutSec 2)
  foreach($p in $q){
    $d=$devices | Where-Object { $_.Name -eq $p.Name } | Select-Object -First 1
    if($d){
      if($d.WorkOffline -or $d.PrinterStatus -eq 7){ $p.Status=$p.Status -bor 128 }
      if($null -ne $d.DetectedErrorState){ $p | Add-Member -Force -NotePropertyName DetectedErrorState -NotePropertyValue ([int]$d.DetectedErrorState) }
      if($null -ne $d.ExtendedDetectedErrorState){ $p | Add-Member -Force -NotePropertyName ExtendedDetectedErrorState -NotePropertyValue ([int]$d.ExtendedDetectedErrorState) }
      if($null -ne $d.ExtendedPrinterStatus){ $p | Add-Member -Force -NotePropertyName ExtendedPrinterStatus -NotePropertyValue ([int]$d.ExtendedPrinterStatus) }
    }
  }
  # Some Windows queues stay Ready after unplugging. Where the spooler
  # exposes the physical USB ID, verify that exact device, not a similar one.
  $usb=@($devices | Where-Object { $_.Name -in $q.Name -and $_.PNPDeviceID -match '^USB(PRINT)?\\' })
  if($usb.Count){
    $present=@(Get-CimInstance Win32_PnPEntity -OperationTimeoutSec 2 -Filter "DeviceID LIKE 'USB%'" |
      Where-Object { $_.Present -and (-not $_.ConfigManagerErrorCode) } | Select-Object -ExpandProperty DeviceID)
    foreach($device in $usb){
      foreach($p in $q){
        if($p.Name -eq $device.Name){$p | Add-Member -NotePropertyName UsbConnected -NotePropertyValue ($present -contains $device.PNPDeviceID)}
      }
    }
  }
} catch {}
$cp=$null
if ($q.Name -match "SELPHY CP1000" -or $q.DriverName -match "SELPHY CP1000") {
  try {
    $cp=[bool](Get-CimInstance Win32_PnPEntity -OperationTimeoutSec 2 -Filter "DeviceID LIKE 'USB%'" | Where-Object { $_.Present -and (-not $_.ConfigManagerErrorCode) -and ($_.DeviceID -match "CP1000" -or $_.Name -match "CP1000") })
  } catch {}
}
ConvertTo-Json -Depth 5 -Compress -InputObject @{queues=$q;cp1000=$cp}
`
const checking=new Map()
async function queryPrinters(printer='') {
  if(typeof printer!=='string'||printer.length>512||printer.includes('\0')||!process.env.SystemRoot)return null
  if(checking.has(printer))return checking.get(printer)
  const task=promisify(execFile)(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoLogo','-NonInteractive','-NoProfile','-Command',query],
    {env:{...process.env,FLASHBOX_QUEUE:printer},timeout:10000,windowsHide:true,encoding:'utf8',maxBuffer:1024*1024})
    .then(({stdout})=>JSON.parse(stdout.replace(/^\uFEFF/,'').trim()))
    .catch(err=>{log('printer-check-unavailable',err.code);return null})
    .finally(()=>checking.delete(printer))
  checking.set(printer,task)
  return task
}
function inspectPrinter(data,printer,copies=1) {
  const unknown={error:'Windows could not verify the printer. Check its queue or use the Windows print dialog.'}
  if(!Array.isArray(data?.queues))return unknown
  const queue=data.queues.find(p=>p?.Name===printer)
  if(!queue)return {error:'The selected printer is missing. Check its connection and refresh the device list.'}
  let status=queue.Status
  if(!Number.isSafeInteger(status)||status<0||!Number.isSafeInteger(queue.JobCount)||queue.JobCount<0)return unknown
  // Win32_Printer error properties can report paper/ink faults even when Get-Printer leaves Status at 0.
  const detectedMap={4:16,6:262144,7:4194304,8:8,9:128,10:1048576,11:2048}
  const extendedErrorMap={4:16,6:262144,7:4194304,8:8,9:1048576,10:2048,11:64,12:524288,13:1048576,14:2097152,15:8388608}
  const extendedStatusMap={7:128,8:1,9:2,11:4096,18:32}
  if(Number.isSafeInteger(queue.DetectedErrorState)&&detectedMap[queue.DetectedErrorState])status|=detectedMap[queue.DetectedErrorState]
  if(Number.isSafeInteger(queue.ExtendedDetectedErrorState)&&extendedErrorMap[queue.ExtendedDetectedErrorState])status|=extendedErrorMap[queue.ExtendedDetectedErrorState]
  if(Number.isSafeInteger(queue.ExtendedPrinterStatus)&&extendedStatusMap[queue.ExtendedPrinterStatus])status|=extendedStatusMap[queue.ExtendedPrinterStatus]
  if(/^(?:FILE|PORTPROMPT|NUL|SHRFAX):$/i.test(queue.PortName)||/PDF|XPS|OneNote|Fax|Generic \/ Text Only/i.test(printer+' '+queue.DriverName))
    return {error:'Select a physical photo printer for direct printing.'}
  if(queue.UsbConnected===false)return {error:'The selected USB printer is disconnected. Check power and cable.'}
  if (/SELPHY CP1000/i.test(printer+' '+queue.DriverName) && /^USB/i.test(queue.PortName) && data.cp1000!==true)
    return {error:'The SELPHY CP1000 queue exists but its USB connection was not detected. Check power and cable.'}
  // Check specific physical faults before generic paused/needs-attention/error flags.
  const faults=[[8,'paper jam'],[16,'out of paper sheets'],[262144,'out of ink cassette or toner'],
    [4194304,'door open'],[2048,'output tray full'],[64,'paper problem'],[32,'manual feed required'],
    [128,'offline'],[4096,'unavailable'],[524288,'a page could not be printed'],[2097152,'out of memory'],
    [8388608,'unknown server status'],[33554432,'print server offline'],[67108864,'driver update required'],
    [4,'pending removal'],[1,'paused'],[1048576,'needs attention'],[2,'printer error']]
  for (const [flag,reason] of faults) if(status&flag)return {error:'Printer reports '+reason+'. Check the printer before trying again.'}
  if(queue.JobCount+copies>5)return {error:'Too many sheets are waiting. Check the Windows print queue before sending more.'}
  if(queue.JobCount){
    const jobs=queue.JobStates
    if(!Array.isArray(jobs)||jobs.length!==queue.JobCount||jobs.some(s=>typeof s!=='string'||!s))return unknown
    // PrintManagement returns named flag combinations on most systems, but
    // the CIM provider can return a decimal bitmask instead.
    const badJobs=jobs.filter(s=>{
      if(/^\d+$/.test(s)){
        const flags=Number(s)
        return flags>32767||!!(flags&(1|2|4|32|64|512|1024))
      }
      return s.split(',').some(flag=>!/^(Normal|Spooling|Printing|Printed|Deleted|Restarted|Complete|Retained|RenderingLocally)$/i.test(flag.trim()))
    })
    if(badJobs.length){
      const paperOut=badJobs.some(s=>/^\d+$/.test(s)?(Number(s)<=32767&&!!(Number(s)&64)):s.split(',').some(f=>/^(?:PaperOut|NoPaper|PaperProblem)$/i.test(f.trim())))
      if(paperOut)return {error:'Printer reports out of paper sheets. Refill the paper cassette and check the Windows print queue.'}
      const inkOut=badJobs.some(s=>!/^\d+$/.test(s)&&s.split(',').some(f=>/^(?:OutOfInk|NoInk|InkOut)$/i.test(f.trim())))
      if(inkOut)return {error:'Printer reports out of ink cassette. Replace the ink cassette and check the Windows print queue.'}
      return {error:'A previous job needs attention. Check the Windows print queue before sending more.'}
    }
    if(queue.OldestSeconds>=600)return {error:'A print job has been waiting for 10 minutes. Check the printer and the Windows queue.'}
  }
  return {jobs:queue.JobCount}
}
async function freeSpace(dir) {
  const {bavail,bsize}=await fs.statfs(dir)
  return bavail*bsize
}
module.exports={log,logFile,within,queryPrinters,inspectPrinter,freeSpace}
