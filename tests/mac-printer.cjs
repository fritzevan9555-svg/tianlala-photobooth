'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {inspectMac}=require('../src/mac-printer.cjs')

const ready='printer-state=3 printer-is-accepting-jobs=true printer-state-reasons=none'
const mock=(settings,jobs='',defaults='')=>async(tool,args)=>{
  assert.equal(args[1],'Canon_SELPHY_CP1000')
  return tool==='lpstat'?jobs:args.includes('-l')?defaults:settings
}
const inspect=(...args)=>inspectMac('Canon_SELPHY_CP1000',mock(...args))
test('Mac printer accepts verified photo sizes from simulated CUPS output',async()=>{
  assert.deepEqual((await inspect(ready+' media=na_index-4x6_4x6in')).pageSize,{width:101600,height:152400})
  assert.deepEqual((await inspect(ready,'','PageSize/Size: A4 *Hagaki Letter')).pageSize,{width:100000,height:148000})
  assert.deepEqual((await inspect(ready+' PageSize=4x6.Borderless')).pageSize,{width:101600,height:152400})
})
test('Mac printer pauses for busy, unknown, offline, incorrect or unavailable queues',async()=>{
  for(const state of ['','printer-state=5 printer-is-accepting-jobs=true','printer-state=3 printer-is-accepting-jobs=false',ready+' printer-state-reasons=offline-report'])
    assert.match((await inspect(state+' PageSize=4x6')).printError,/online/)
  assert.equal((await inspect(ready,'Canon_SELPHY_CP1000-1 job\n')).jobs,1)
  assert.match((await inspect(ready+' PageSize=A4')).printError,/default/)
  assert.match((await inspectMac('Canon',async()=>{throw Error()})).printError,/verify/)
  let attempted=false
  assert((await inspectMac('-h',async()=>{attempted=true})).printError)
  assert(!attempted)
})

test('Mac lists configured CUPS queues without probing AirPrint devices',async()=>{
  const {listMacPrinters}=require('../src/mac-printer.cjs')
  const printers=await listMacPrinters(async(tool,args)=>{
    assert.equal(tool,'lpstat')
    assert.deepEqual(args,['-p'])
    return [
      'printer Canon_SELPHY is idle. enabled since today',
      'printer Office-2.0 disabled since yesterday -',
      '    printer should not be treated as a queue',
      'printer -h is idle.',
      'printer Canon_SELPHY is idle.'
    ].join('\n')
  })
  assert.deepEqual(printers,[{name:'Canon_SELPHY'},{name:'Office-2.0'}])
})

test('Mac no destinations is an empty list, operational failures remain errors',async()=>{
  const {listMacPrinters}=require('../src/mac-printer.cjs')
  const empty=async()=>{throw Object.assign(Error('no queues'),{stderr:'lpstat: No destinations added.\n',code:1})}
  assert.deepEqual(await listMacPrinters(empty),[])
  await assert.rejects(listMacPrinters(async()=>{throw Error('timeout')}),/timeout/)
  await assert.rejects(listMacPrinters(async()=>{throw Error('scheduler unavailable')}),/scheduler unavailable/)
})
