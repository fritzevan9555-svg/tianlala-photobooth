'use strict'
// A live result only controls new sales. Never change the operator's setting,
// delivery choice or an order that has already been paid for.
let printStatus='checking',printFault='',salePrinter='',lastPrintCheck=0,lastFullCheck=0
let printProbe=null,printerGeneration=0
const printerError='Printer error. Choose Digital only or ask staff.'
function printFaultKind(message){
  const msg=String(message||'')
  if(/too many sheets|still in the queue/i.test(msg))return 'busy'
  if(/paper and ink|mismatch/i.test(msg))return 'mismatch'
  if(/out of ink|ink cassette|no ink|ink empty|out of ribbon|ribbon empty|toner/i.test(msg))return 'ink'
  if(/out of paper|no paper|paper empty|empty paper|paper out|paper problem|paper cassette|media-empty|media-needed|tray missing|no sheet|out of sheet/i.test(msg))return 'paper'
  return ''
}
function printFaultText(fault=printFault){
  if(fault==='paper')return 'Out of paper sheets. Choose Digital only or ask staff.'
  if(fault==='ink')return 'Out of ink cassette. Choose Digital only or ask staff.'
  if(fault==='mismatch')return 'Paper and ink do not match. Choose Digital only or ask staff.'
  if(fault==='busy')return 'Please wait or choose Digital only.'
  return 'Choose Digital only or ask staff.'
}
function printErrorMessage(fault=printFault){
  if(fault==='busy')return 'Printer busy. Please wait or choose Digital only.'
  return 'Printer error. '+printFaultText(fault)
}
const printAvailable=()=>config.allowPrint&&config.fixed!=='vstrip'&&printStatus==='ready'
function paintPrinter(c=config){
  const paused=!c.allowPrint,strip=c.fixed==='vstrip'
  const checking=printStatus==='checking',busy=printStatus==='busy'
  const blocked=paused||strip||printStatus!=='ready'
  $('choosePrint').disabled=blocked
  const banner=$('printSoon')
  banner.hidden=!blocked||(!paused&&strip)
  const text=paused?'Coming soon':checking?'Checking printer…':busy?'Printer busy':'Printer error'
  if(banner.textContent!==text)label(banner,'print',text)
  banner.classList.toggle('fault',!paused&&printStatus==='error')
  $('printDescription').textContent=paused?'Printing is temporarily unavailable.':strip?'Strip is available for digital only.':
    checking?'Checking the connection before printing.':busy?'Please wait or choose Digital only.':
    blocked?printFaultText(printFault):'Get a 4 × 6 print and a digital copy.'
  $('bypassPrintBtn').disabled=blocked
  if($('bypass').open){
    $('bypassPrintBtn').textContent=!paused&&!strip&&blocked?text:'Print + QR'
    $('bypassConfirm').disabled=bypassSubmitting||bypassDelivery==='print'&&blocked
  }
}
function setPrintStatus(status,printer='',fault=''){
  printStatus=status
  printFault=status==='ready'?'':(fault||(status==='busy'?'busy':''))
  lastPrintCheck=Date.now()
  salePrinter=printer
  if(status!=='ready'){
    lastFullCheck=0
    // A slower, older probe must never reopen sales after a newer fault.
    printerGeneration++
    printProbe=null
  }
  paintPrinter()
  if(status==='ready')return
  if($('copyPicker').open){
    $('copyPicker').close()
    toast(printErrorMessage(printFault))
  }
  if($('payment').open&&payPendingPlan?.delivery==='print'&&payCurrentRef)stopOfflineCheckout()
}
function resetPrinterMonitor(){
  printerGeneration++
  printProbe=null
  salePrinter=''
  printFault=''
  lastFullCheck=lastPrintCheck=0
  printStatus='checking'
}
function checkSalePrinter(){
  if(printProbe)return printProbe
  if(!config.allowPrint||config.fixed==='vstrip'||page!=='home'||delivery||paidSession||previewing||$('settings').open)return
  const generation=printerGeneration,preference=config.pickPrinter
  const current=()=>generation===printerGeneration&&preference===config.pickPrinter&&page==='home'&&!delivery&&!paidSession
  // Only query the queue between full media checks. Every recovery, new
  // destination and actual purchase must pass the full check.
  printProbe=Promise.resolve().then(async()=>{
    try{
      const target=preference==='auto'?preferredQueue(preference,(await call('printers')).filter(isBoothPrinter)):preference
      if(!current())return
      const quick=printStatus==='ready'&&target===salePrinter&&Date.now()-lastFullCheck<60000
      const copies=payCurrentRef&&payPendingPlan?.delivery==='print'?payPendingPlan.copies:1
      const result=target&&isBoothPrinter(target)?await call('printReady',{printer:target,quick,copies}):null
      if(!current())return
      if(!result?.ready)return setPrintStatus(result?.busy?'busy':'error','',result?.fault||(result?.busy?'busy':''))
      if(!quick)lastFullCheck=Date.now()
      setPrintStatus('ready',target)
      if(payCurrentRef&&payPendingPlan?.delivery==='print'&&target!==payPendingPlan.printer)stopOfflineCheckout()
    }catch{
      if(current())setPrintStatus('error')
    }
  }).finally(()=>{
    if(generation===printerGeneration)printProbe=null
  })
  return printProbe
}
function monitorPrinter(){
  if(page!=='home'||delivery||paidSession||previewing||$('settings').open)return
  if(printStatus==='ready'&&Date.now()-lastPrintCheck>12000)setPrintStatus('error')
  checkSalePrinter()
}
