'use strict'
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const run=promisify(execFile)
async function cups(tool,args){
  const {stdout}=await run('/usr/bin/'+tool,args,{
    encoding:'utf8',timeout:5000,maxBuffer:256*1024,env:{...process.env,LC_ALL:'C'}
  })
  return stdout
}
// Query configured queues in a bounded subprocess. On Macs without a printer,
// native discovery can block Electron's main loop, including its timeout timer.
async function listMacPrinters(execute=cups){
  let output
  try{
    output=await execute('lpstat',['-p'])
  }catch(err){
    if(err.code===1&&/^lpstat: No (?:destinations|printers) added\.?$/i.test(err.stderr?.trim()))return []
    throw err
  }
  const names=new Set()
  for(const line of output.split(/\r?\n/)){
    const match=/^printer[ \t]+([\w.][\w.-]{0,126})(?=\s|$)/.exec(line)
    if(match)names.add(match[1])
  }
  return Array.from(names,name=>({name}))
}
// Read settings only. Leave media, queues and outstanding jobs under operator control.
async function inspectMac(printer,execute=cups){
  const report={cameras:null,printer,driver:'macOS',warnings:[]}
  const pause=why=>{
    report.printError=why
    report.warnings.push(why)
    return report
  }
  if(printer==='')return report
  if(typeof printer!=='string'||!/^[\w.][\w.-]{0,126}$/.test(printer)||/PDF|Fax/i.test(printer))
    return pause('Select a physical printer or use the macOS print dialog.')
  try{
    const [options,queue]=await Promise.all([
      execute('lpoptions',['-p',printer]),execute('lpstat',['-o',printer])
    ])
    report.jobs=queue.split(/\r?\n/).filter(s=>s.trim()).length
    if(report.jobs)return pause('A print is still in the queue. Wait for it to finish before printing again.')
    if(!/\bprinter-is-accepting-jobs=true\b/i.test(options)||!/\bprinter-state=3\b/.test(options))
      return pause('Check that the printer is online, ready and accepting jobs.')
    if(/\bdevice-uri=(?:cups-pdf|file):/i.test(options)||/\bprinter-make-and-model=(?:'[^']*(?:pdf|fax)[^']*'|[^\s]*(?:pdf|fax)[^\s]*)/i.test(options))
      return pause('Select a physical printer or use the macOS print dialog.')
    const reasons=[...options.matchAll(/\bprinter-state-reasons=([^\s]+)/gi)]
      .flatMap(m=>m[1].toLowerCase().split(','))
      .map(s=>s.trim()).filter(Boolean)
    const hardFault=reasons.some(r=>{
      if(r==='none')return false
      const base=r.replace(/-(?:report|error)$/,'')
      if(/(?:^|-)jam(?:-|$)|offline|unplugged|disconnected|not-connected/.test(base))return true
      if(base.endsWith('-warning'))return false
      return /(?:offline|paused|error|empty|door-open|cover-open|interlock-open|media-needed|output-area-full|input-tray-missing|unplugged|stopped|shutdown|hold-new-jobs)/.test(base)
    })
    if(hardFault)return pause('Check that the printer is online, ready and accepting jobs.')
    let media=options.match(/(?:^|\s)(?:PageSize|media)=([^\s,]+)/i)?.[1]
    if(!media){
      const defaults=await execute('lpoptions',['-p',printer,'-l'])
      media=defaults.match(/^PageSize[^:\n]*:[^\n]*?\*([^\s]+)/im)?.[1]
    }
    if(!media)return pause('Select 4 × 6 or 100 × 148 mm as the printer default, or use the macOS print dialog.')
    if(/(?:^|[_.-])(?:4x6(?:in)?|w288h432|kg)(?:[._-]|$)/i.test(media))report.pageSize={width:101600,height:152400}
    else if(/(?:^|[_.-])(?:100x148(?:mm)?|hagaki|postcard|w283h420|w284h419|w284h420)(?:[._-]|$)/i.test(media))report.pageSize={width:100000,height:148000}
    else return pause('Select 4 × 6 or 100 × 148 mm as the printer default, or use the macOS print dialog.')
    report.paper=report.pageSize.width===101600?'4 × 6 in · Portrait':'100 × 148 mm · Portrait'
    return report
  }catch{
    return pause('Cannot verify the printer. Check Printers & Scanners or use the macOS print dialog.')
  }
}
module.exports={inspectMac,listMacPrinters}
