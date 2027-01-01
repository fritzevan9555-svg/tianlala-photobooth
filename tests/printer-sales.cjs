'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
function booth(){
  const elements={},calls=[],timers=[]
  const $=id=>elements[id]??={
    hidden:false,open:false,disabled:false,textContent:'',classList:{toggle(){}},
    removeAttribute(key){delete this[key]},showModal(){this.open=true},close(){this.open=false}
  }
  const state={ready:true,cancel:'cancelled',printer:'SELPHY CP1000'}
  const context=vm.createContext({
    $,all:()=>[],label:(b,icon,text)=>{b.textContent=text},toast:()=>{},
    page:'home',delivery:null,previewing:false,selectedCopies:1,lastActive:0,
    config:{allowPrint:true,pickPrinter:'auto',sampleMode:true},
    setInterval:()=>0,clearInterval(){},setTimeout:fn=>timers.push(fn),clearTimeout(){},
    paintHome(){},call:async(cmd,val)=>{
      calls.push({cmd,val})
      if(cmd==='printers')return state.printer?[state.printer]:[]
      if(cmd==='printReady')return state.probe?state.probe():{ready:state.ready}
      if(cmd==='payStart'){
        if(state.onStart)state.onStart()
        return {referenceId:'PB-TEST0001',qr:'test',status:'pending',amount:25000}
      }
      if(cmd==='payCheck')return state.payment
      if(cmd==='payCancel')return {status:state.cancel,delivery:'print',copies:1,referenceId:val}
    }
  })
  const run=code=>vm.runInContext(code,context)
  const script=name=>fs.readFileSync('src/assets/'+name+'.js','utf8')
  const app=script('app')
  run(app.slice(app.indexOf('function isBoothPrinter'),app.indexOf('async function printPreview')))
  run(script('payments'))
  run(script('print-status'))
  return {run,state,calls,$,timers,probe:()=>run('checkSalePrinter()'),start:()=>run("openPaymentCheckout('print',1)")}
}
const flush=()=>new Promise(resolve=>setImmediate(resolve))
test('no sale until ready, disconnect closes copy picker, full recovery check, manual pause wins',async()=>{
  const {run,state,$,calls,probe}=booth()
  run('paintPrinter()')
  assert.equal($('choosePrint').disabled,true)
  await probe()
  assert.equal($('choosePrint').disabled,false)
  $('copyPicker').showModal()
  state.printer=''
  await probe()
  assert.equal($('copyPicker').open,false)
  assert.equal($('printSoon').textContent,'Printer error')
  assert.equal($('choosePrint').disabled,true)
  assert.equal($('chooseDigital').disabled,false)
  state.printer='Canon_SELPHY_CP1300'
  await probe()
  assert.equal(calls.at(-1).val.quick,false)
  assert.equal($('choosePrint').disabled,false)
  run('config.allowPrint=false;paintPrinter()')
  await probe()
  assert.equal($('choosePrint').disabled,true)
  assert.equal($('printSoon').textContent,'Coming soon')
})
test('a stale check cannot re-enable a failed printer and simultaneous polls coalesce',async()=>{
  const {state,run,probe,$}=booth()
  const p=Promise.withResolvers()
  state.probe=()=>p.promise
  const first=probe()
  assert.equal(first,probe())
  await flush()
  run("setPrintStatus('error')")
  p.resolve({ready:true})
  await first
  assert.equal($('choosePrint').disabled,true)
})
test('a disconnect during QR generation never exposes a payment code',async()=>{
  const {state,probe,start,$,calls}=booth()
  await probe()
  state.onStart=()=>{state.ready=false}
  await start()
  await flush()
  assert.equal($('payQrBox').hidden,true)
  assert.equal($('payment').open,false)
  assert.equal(calls.filter(c=>c.cmd==='payCancel').length,1)
})
test('pending QR disappears on fault, uncertain cancellation waits, paid response still unlocks',async()=>{
  const {state,probe,start,$,run,timers}=booth()
  await probe()
  await start()
  assert.equal($('payQrBox').hidden,false)
  state.ready=false;state.cancel='pending'
  await probe();await flush()
  assert.equal($('payQrBox').hidden,true)
  assert.equal($('payment').open,true)
  assert.equal($('payCancelBtn').disabled,true)
  state.cancel='paid'
  await timers.shift()()
  timers.shift()()
  assert.equal(run('paidSession.delivery'),'print')
  assert.equal(run('paidSession.printer'),state.printer)
})
test('a paid poll in flight takes precedence over auto-cancellation',async()=>{
  const {state,probe,start,run,calls,timers}=booth()
  await probe();await start()
  const p=Promise.withResolvers()
  state.payment=p.promise
  const poll=run('pollPaymentOnce(payTicket,payCurrentRef)')
  state.ready=false
  await probe()
  p.resolve({status:'paid',delivery:'print',copies:1})
  await poll;await flush()
  timers.shift()()
  assert.equal(run('paidSession.delivery'),'print')
  assert.equal(calls.some(c=>c.cmd==='payCancel'),false)
})
test('a digital checkout remains open with a failed printer',async()=>{
  const {state,probe,run,$,calls}=booth()
  state.ready=false
  await run("openPaymentCheckout('digital',1)")
  await probe()
  assert.equal($('payment').open,true)
  assert.equal($('payQrBox').hidden,false)
  assert.equal(calls.some(c=>c.cmd==='payCancel'),false)
})
test('paper-out and ink-cassette-out faults show Printer error with specific guidance',async()=>{
  const {state,probe,$}=booth()
  state.probe=async()=>({ready:false,busy:false,fault:'paper'})
  await probe()
  assert.equal($('choosePrint').disabled,true)
  assert.equal($('printSoon').textContent,'Printer error')
  assert.match($('printDescription').textContent,/out of paper/i)
  state.probe=async()=>({ready:false,busy:false,fault:'ink'})
  await probe()
  assert.equal($('choosePrint').disabled,true)
  assert.equal($('printSoon').textContent,'Printer error')
  assert.match($('printDescription').textContent,/out of ink/i)
  state.probe=async()=>({ready:false,busy:false,fault:'mismatch'})
  await probe()
  assert.equal($('printSoon').textContent,'Printer error')
  assert.match($('printDescription').textContent,/do not match/i)
  state.probe=async()=>({ready:true})
  await probe()
  assert.equal($('choosePrint').disabled,false)
  assert.equal($('printDescription').textContent,'Get a 4 × 6 print and a digital copy.')
})
