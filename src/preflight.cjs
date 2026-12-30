'use strict'
// This driver query is separate from the print path. Never start a stream or submit a job here.
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const path=require('node:path')
const {queryPrinters,inspectPrinter}=require('./health.cjs')

const command=String.raw`
[Console]::OutputEncoding=[Text.Encoding]::UTF8
$ErrorActionPreference='Stop'
$result=@{cameras=$null;page=$null}
try {
  $result.cameras=@(Get-CimInstance Win32_PnPEntity -OperationTimeoutSec 2 -Filter "PNPClass='Camera' OR Service='usbvideo'" |
    Where-Object { $_.Present } | Select-Object Name,Service,Status,ConfigManagerErrorCode)
} catch {}
$name=$env:FLASHBOX_QUEUE
if ($name) {
  try {
    Add-Type -AssemblyName System.Drawing
    $settings=New-Object System.Drawing.Printing.PrinterSettings
    $settings.PrinterName=$name
    if ($settings.IsValid) {
      $page=$settings.DefaultPageSettings
      $form=$page.PaperSize
      $result.page=@{label=$form.PaperName;width=$form.Width;height=$form.Height;landscape=$page.Landscape;color=$page.Color;supportsColor=$settings.SupportsColor}
      try {
        $result.forms=@($settings.PaperSizes | Select-Object PaperName,Width,Height)
      } catch {}
    }
  } catch {}
}
ConvertTo-Json -Compress -Depth 4 -InputObject $result
`
const toMM=hundredths=>Math.round(hundredths*.254)
function postcard(w,h) {
  const short=toMM(Math.min(w,h)),long=toMM(Math.max(w,h))
  return short>=99&&short<=103&&long>=147&&long<=154
}
function summarize(data,printer,queues,copies=1) {
  const cameras=data?.cameras?.map(c=>({
    name:c.Name,uvc:c.Service==='usbvideo',status:c.ConfigManagerErrorCode?'Windows error '+c.ConfigManagerErrorCode:c.Status||'Unknown'
  }))??null
  if(!printer)return {cameras}
  const {jobs,error}=inspectPrinter(queues,printer,copies)
  const driver=queues?.queues?.find(q=>q?.Name===printer)?.DriverName
  const {page,forms}=data||{}
  const warnings=[]
  if(error)warnings.push(error)
  let paper=''
  if(!page?.width||!page?.height)warnings.push('Windows could not read the paper size. Check Printing Preferences.')
  else {
    paper=toMM(page.width)+' × '+toMM(page.height)+' mm · '+(page.landscape?'Landscape':'Portrait')+' · '+(page.color?'Color':'Grayscale')
    if(!postcard(page.width,page.height)){
      const form=forms?.find(f=>postcard(f.Width,f.Height))
      warnings.push(form?'Choose '+form.PaperName+' in Printing Preferences.':'Check that this driver offers 4 × 6 or 100 × 148 mm photo paper.')
    }
    if(page.landscape)warnings.push('The driver defaults to landscape. Set portrait for Flashbox sheets before testing.')
    if(!page.supportsColor)warnings.push('This driver reports no color printing support.')
    else if(!page.color)warnings.push('Choose color in Printing Preferences.')
  }
  const printError=error||(!postcard(page?.width,page?.height)?warnings[0]:undefined)
  return {cameras,printer,driver,jobs,paper,form:page?.label,warnings,printError}
}
let running
async function preflight(printer,copies=1) {
  if(typeof printer!=='string'||printer.length>512||printer.includes('\0'))throw Error('Invalid printer name.')
  if(!process.env.SystemRoot)return summarize(null,printer,null,copies)
  const queues=printer?await queryPrinters(printer):null
  // Pass only an enumerated queue to the driver, as data, never as executable text.
  const name=queues?.queues?.some(q=>q.Name===printer)?printer:''
  if(running?.name===name)return summarize(await running.task,printer,queues,copies)
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const task=promisify(execFile)(shell,['-NoLogo','-NonInteractive','-NoProfile','-Command',command],{
    env:{...process.env,FLASHBOX_QUEUE:name},timeout:10000,windowsHide:true,encoding:'utf8',maxBuffer:1024*1024
  }).then(({stdout})=>JSON.parse(stdout.replace(/^\uFEFF/,'').trim())).catch(()=>null)
  running={name,task}
  try{return summarize(await task,printer,queues,copies)}
  finally{if(running?.task===task)running=null}
}
module.exports={preflight,summarize,postcard}
