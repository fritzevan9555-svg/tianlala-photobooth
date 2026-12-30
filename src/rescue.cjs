'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {randomBytes,randomUUID}=require('node:crypto')

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const maxTickets=50
const tripThreshold=2
const validStatuses=new Set(['reprinted','refunded','dismissed'])

function ticketCode(){
  const bytes=randomBytes(4)
  let out='R-'
  for(let i=0;i<4;i++)out+=alphabet[bytes[i]%alphabet.length]
  return out
}

async function writeAtomic(file,data){
  await fs.mkdir(path.dirname(file),{recursive:true})
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
    await fs.writeFile(tmp,JSON.stringify(data),{mode:0o600,flush:true})
    await fs.rename(tmp,file)
  }finally{
    await fs.rm(tmp,{force:true}).catch(()=>{})
  }
}

async function readJson(file,fallback){
  try{return JSON.parse(await fs.readFile(file,'utf8'))}
  catch{return fallback}
}

class RescueStore{
  constructor(root,{log=()=>{}}={}){
    this.rescueFile=path.join(root,'print-rescue.json')
    this.breakerFile=path.join(root,'printer-breaker.json')
    this.log=log
    this.lock=Promise.resolve()
  }
  _serial(fn){
    const run=this.lock.then(fn,fn)
    this.lock=run.catch(()=>{})
    return run
  }
  async _loadTickets(){
    const raw=await readJson(this.rescueFile,[])
    return Array.isArray(raw)?raw.filter(t=>t&&typeof t.ticketId==='string'&&typeof t.referenceId==='string'):[]
  }
  async _loadBreaker(){
    const raw=await readJson(this.breakerFile,null)
    if(!raw||typeof raw!=='object')return {failures:0,tripped:false,reason:'',trippedAt:null}
    return {
      failures:Number.isInteger(raw.failures)&&raw.failures>=0?raw.failures:0,
      tripped:raw.tripped===true,
      reason:typeof raw.reason==='string'?raw.reason.slice(0,240):'',
      trippedAt:Number.isFinite(raw.trippedAt)?raw.trippedAt:null
    }
  }
  list(){
    return this._loadTickets()
  }
  async open(){
    return (await this._loadTickets()).filter(t=>t.status==='open')
  }
  recordRescue({referenceId,fluxpayId=null,savedFile='',copies=1,reason='',source='qris'}){
    return this._serial(async()=>{
      const tickets=await this._loadTickets()
      const ref=String(referenceId||'unknown').slice(0,64)
      const shortReason=String(reason||'Print interrupted').replace(/[\r\n]+/g,' ').slice(0,180)
      const existing=tickets.find(t=>t.referenceId===ref&&t.status==='open')
      const now=Date.now()
      if(existing){
        if(savedFile)existing.savedFile=savedFile
        existing.reason=shortReason
        existing.copies=Number.isInteger(copies)&&copies>=1&&copies<=5?copies:existing.copies
        existing.updatedAt=now
        await writeAtomic(this.rescueFile,tickets.slice(0,maxTickets))
        return existing
      }
      let code=ticketCode()
      const used=new Set(tickets.map(t=>t.ticketId))
      for(let i=0;i<10&&used.has(code);i++)code=ticketCode()
      const entry={
        ticketId:code,
        referenceId:ref,
        fluxpayId:fluxpayId?String(fluxpayId).slice(0,64):null,
        savedFile:typeof savedFile==='string'?savedFile:'',
        copies:Number.isInteger(copies)&&copies>=1&&copies<=5?copies:1,
        source:source==='cash'?'cash':'qris',
        reason:shortReason,
        status:'open',
        createdAt:now,
        updatedAt:now
      }
      tickets.unshift(entry)
      await writeAtomic(this.rescueFile,tickets.slice(0,maxTickets))
      this.log('print-rescue-created',code+' '+ref+' x'+entry.copies+' '+shortReason)
      return entry
    })
  }
  mark(ticketId,status){
    if(!validStatuses.has(status))throw Error('Invalid reprint status.')
    return this._serial(async()=>{
      const tickets=await this._loadTickets()
      const item=tickets.find(t=>t.ticketId===ticketId)
      if(!item)throw Error('Reprint claim code not found.')
      item.status=status
      item.updatedAt=Date.now()
      await writeAtomic(this.rescueFile,tickets)
      this.log('print-rescue-'+status,ticketId+' '+item.referenceId)
      return item
    })
  }
  breaker(){
    return this._loadBreaker()
  }
  recordPrintOutcome(ok,reason='',{canceled=false}={}){
    if(canceled)return this._loadBreaker()
    return this._serial(async()=>{
      const clean={failures:0,tripped:false,reason:'',trippedAt:null}
      if(ok){
        await writeAtomic(this.breakerFile,clean)
        return clean
      }
      const cur=await this._loadBreaker()
      const failures=cur.failures+1
      const tripped=cur.tripped||failures>=tripThreshold
      const next={
        failures,
        tripped,
        reason:String(reason||'Printer error').replace(/[\r\n]+/g,' ').slice(0,180),
        trippedAt:cur.tripped?cur.trippedAt:(tripped?Date.now():null)
      }
      await writeAtomic(this.breakerFile,next)
      if(!cur.tripped&&tripped)this.log('print-breaker-tripped',next.reason)
      return next
    })
  }
  resetBreaker(){
    return this._serial(async()=>{
      const clean={failures:0,tripped:false,reason:'',trippedAt:null}
      await writeAtomic(this.breakerFile,clean)
      this.log('print-breaker-reset','Operator resumed Print + QR')
      return clean
    })
  }
}

module.exports={RescueStore}
