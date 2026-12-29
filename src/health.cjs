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
$q=@(Get-Printer | Select-Object Name,DriverName,JobCount,PortName,@{Name="Status";Expression={[int]$_.PrinterStatus}})
foreach($p in $q) {
  if ($p.JobCount -gt 0 -and $p.JobCount -lt 5) {
    try {
      $jobs=@(Get-PrintJob -PrinterName $p.Name -ErrorAction Stop)
      $p | Add-Member -NotePropertyName JobStates -NotePropertyValue @($jobs | ForEach-Object { $_.JobStatus.ToString() })
      $p.JobCount=$jobs.Count
      $oldest=($jobs | Sort-Object SubmittedTime | Select-Object -First 1).SubmittedTime
      if ($oldest) { $p | Add-Member -NotePropertyName OldestSeconds -NotePropertyValue ((Get-Date)-$oldest).TotalSeconds }
    } catch { $p | Add-Member -Force -NotePropertyName JobStates -NotePropertyValue $null }
  }
}
try {
  $offline=@(Get-CimInstance Win32_Printer -OperationTimeoutSec 2 | Where-Object { $_.WorkOffline -or $_.PrinterStatus -eq 7 } | Select-Object -ExpandProperty Name)
  foreach($p in $q){ if($offline -contains $p.Name) { $p.Status=$p.Status -bor 128 } }
} catch {}
$cp=$null
if ($q.Name -match "SELPHY CP1000" -or $q.DriverName -match "SELPHY CP1000") {
  try {
    $cp=[bool](Get-CimInstance Win32_PnPEntity | Where-Object { $_.Present -and $_.DeviceID -like "USB*" -and ($_.DeviceID -match "CP1000" -or $_.Name -match "CP1000") })
  } catch {}
}
ConvertTo-Json -Depth 5 -Compress -InputObject @{queues=$q;cp1000=$cp}
`
let checking
async function queryPrinters() {
  if(checking)return checking
  checking=promisify(execFile)(path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe'),
    ['-NoLogo','-NonInteractive','-NoProfile','-Command',query],
    {timeout:7500,windowsHide:true,encoding:'utf8',maxBuffer:1024*1024})
    .then(({stdout})=>JSON.parse(stdout.trim()))
    .catch(err=>{log('printer-check-unavailable',err.code);return null})
    .finally(()=>{checking=null})
  return checking
}
function inspectPrinter(data,printer,copies=1) {
  const unknown={error:'Windows could not verify the printer. Check its queue or use the Windows print dialog.'}
  if(!Array.isArray(data?.queues))return unknown
  const queue=data.queues.find(p=>p?.Name===printer)
  if(!queue)return {error:'The selected printer is missing. Check its connection and refresh the device list.'}
  const status=queue.Status
  if(!Number.isSafeInteger(status)||status<0||!Number.isSafeInteger(queue.JobCount)||queue.JobCount<0)return unknown
  if(/^(?:FILE|PORTPROMPT):$/i.test(queue.PortName)||/PDF|XPS|OneNote|Fax|Generic \/ Text Only/i.test(printer+' '+queue.DriverName))
    return {error:'Select a physical photo printer for direct printing.'}
  if (/SELPHY CP1000/i.test(printer+' '+queue.DriverName) && /^USB/i.test(queue.PortName) && data.cp1000!==true)
    return {error:'The SELPHY CP1000 queue exists but its USB connection was not detected. Check power and cable.'}
  const faults=[[1,'paused'],[4,'pending removal'],[8,'paper jam'],[16,'out of paper'],[32,'manual feed required'],
    [64,'paper problem'],[128,'offline'],[2048,'output tray full'],[4096,'unavailable'],[262144,'out of ink or toner'],
    [524288,'a page could not be printed'],[1048576,'needs attention'],[2097152,'out of memory'],[4194304,'door open'],
    [8388608,'unknown server status'],[33554432,'print server offline'],[67108864,'driver update required'],[2,'printer error']]
  for (const [flag,reason] of faults) if(status&flag)return {error:'Printer reports '+reason+'. Check the printer before trying again.'}
  if(queue.JobCount+copies>5)return {error:'Too many sheets are waiting. Check the Windows print queue before sending more.'}
  if(queue.JobCount){
    const jobs=queue.JobStates
    if(!Array.isArray(jobs)||jobs.length!==queue.JobCount||jobs.some(s=>typeof s!=='string'||!s))return unknown
    // PrintManagement returns named flag combinations on most systems, but
    // the CIM provider can return a decimal bitmask instead.
    if(jobs.some(s=>{
      if(/^\d+$/.test(s)){
        const flags=Number(s)
        return flags>32767||!!(flags&(1|2|4|32|64|512|1024))
      }
      return s.split(',').some(flag=>!/^(Normal|Spooling|Printing|Printed|Deleted|Restarted|Complete|Retained|RenderingLocally)$/i.test(flag.trim()))
    }))
      return {error:'A previous job needs attention. Check the Windows print queue before sending more.'}
    if(queue.OldestSeconds>=600)return {error:'A print job has been waiting for 10 minutes. Check the printer and the Windows queue.'}
  }
  return {jobs:queue.JobCount}
}
async function freeSpace(dir) {
  const {bavail,bsize}=await fs.statfs(dir)
  return bavail*bsize
}
module.exports={log,logFile,within,queryPrinters,inspectPrinter,freeSpace}
