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
function classifyCupsReason(reasons){
  const bases=reasons.map(r=>r.replace(/-(?:report|error|warning)$/,'')).filter(b=>b&&b!=='none')
  if(bases.some(b=>/(?:paper-and-ink|media-mismatch|ink-mismatch|size-mismatch)/.test(b)))
    return 'Paper and ink cassette do not match. Check both cassettes before printing again.'
  if(bases.some(b=>/(?:^|-)jam(?:-|$)/.test(b)))
    return 'Printer reports a paper jam. Clear the jam before printing again.'
  if(bases.some(b=>/(?:media-empty|media-needed|no-paper|paper-out|out-of-paper|paper-empty|empty-paper|paper-missing|no-sheet|out-of-sheet|sheet-empty|paper-cassette-(?:empty|missing)|input-tray-(?:empty|missing)|tray-(?:empty|missing)|cassette-empty)/.test(b)))
    return 'Printer reports out of paper sheets. Refill the paper cassette before printing again.'
  if(bases.some(b=>/(?:marker-supply-empty|marker-supply-missing|marker-empty|marker-failure|ink-empty|ink-missing|ink-out|out-of-ink|no-ink|toner-empty|toner-missing|ribbon-empty|ribbon-missing|ribbon-out|out-of-ribbon|ink-cassette-(?:empty|missing))/.test(b)))
    return 'Printer reports out of ink cassette. Replace the ink cassette before printing again.'
  if(bases.some(b=>/(?:door-open|cover-open|interlock-open)/.test(b)))
    return 'Printer cover is open. Close it before printing again.'
  if(bases.some(b=>/output-area-full/.test(b)))
    return 'Printer output tray is full. Clear printed sheets before printing again.'
  if(bases.some(b=>/(?:offline|paused|error|empty|unplugged|disconnected|not-connected|stopped|shutdown|hold-new-jobs)/.test(b)))
    return 'Check that the printer is online, ready and accepting jobs.'
  return ''
}
function classifyStatusText(text){
  if(typeof text!=='string'||!/^printer\s+/im.test(text))return ''
  const lines=text.split(/\r?\n/).slice(1).map(s=>s.trim()).filter(Boolean)
  for(const line of lines){
    const detail=line.replace(/^alerts:\s*/i,'').trim()
    if(!detail||/^none$/i.test(detail))continue
    if(/paper\s+and\s+ink\s+(?:do\s+not\s+match|mismatch)/i.test(detail))
      return 'Paper and ink cassette do not match. Check both cassettes before printing again.'
    if(/paper\s+jam|\bjammed\b/i.test(detail))
      return 'Printer reports a paper jam. Clear the jam before printing again.'
    if(/out\s+of\s+ink|no\s+ink|ink\s+(?:cassette\s+)?(?:is\s+)?(?:empty|out|missing)|empty\s+ink|ribbon\s+(?:is\s+)?(?:empty|out|missing)|out\s+of\s+ribbon|no\s+ribbon|marker-supply-(?:empty|missing)|toner[- ]empty/i.test(detail))
      return 'Printer reports out of ink cassette. Replace the ink cassette before printing again.'
    if(/out\s+of\s+paper|no\s+paper(?:\s+tray)?|empty\s+paper|paper\s+(?:is\s+)?(?:empty|out|missing)|paper\s+cassette\s+(?:is\s+)?(?:empty|missing)|(?:paper\s+)?tray\s+(?:is\s+)?(?:empty|missing)|no\s+sheet|out\s+of\s+sheet|media-(?:empty|needed)|input-tray-missing/i.test(detail))
      return 'Printer reports out of paper sheets. Refill the paper cassette before printing again.'
    if(/(?:cover|door|interlock)[- ]open/i.test(detail))
      return 'Printer cover is open. Close it before printing again.'
    if(/output[- ](?:area|tray|bin)[- ]full/i.test(detail))
      return 'Printer output tray is full. Clear printed sheets before printing again.'
    const tokenFault=classifyCupsReason(detail.toLowerCase().split(/[\s,]+/).filter(Boolean))
    if(tokenFault)return tokenFault
  }
  return ''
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
    const [options,queue,statusText]=await Promise.all([
      execute('lpoptions',['-p',printer]),
      execute('lpstat',['-o',printer]),
      Promise.resolve().then(()=>execute('lpstat',['-p',printer])).catch(()=>'')
    ])
    report.jobs=queue.split(/\r?\n/).filter(s=>s.trim()).length
    if(report.jobs)return pause('A print is still in the queue. Wait for it to finish before printing again.')
    if(/\bdevice-uri=(?:cups-pdf|file):/i.test(options)||/\bprinter-make-and-model=(?:'[^']*(?:pdf|fax)[^']*'|[^\s]*(?:pdf|fax)[^\s]*)/i.test(options))
      return pause('Select a physical printer or use the macOS print dialog.')
    const reasons=[...options.matchAll(/\bprinter-state-reasons=([^\s]+)/gi)]
      .flatMap(m=>m[1].toLowerCase().split(','))
      .map(s=>s.trim()).filter(Boolean)
    const reasonFault=classifyCupsReason(reasons)
    if(reasonFault)return pause(reasonFault)
    const emptyMarker=[...options.matchAll(/\bmarker-levels=([^\s]+)/gi)]
      .flatMap(m=>m[1].split(','))
      .map(s=>s.trim())
      .some(v=>/^0+$/.test(v))
    if(emptyMarker)return pause('Printer reports out of ink cassette. Replace the ink cassette before printing again.')
    const textFault=classifyStatusText(statusText)
    if(textFault)return pause(textFault)
    if(!/\bprinter-is-accepting-jobs=true\b/i.test(options)||!/\bprinter-state=3\b/.test(options))
      return pause('Check that the printer is online, ready and accepting jobs.')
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
module.exports={inspectMac}
