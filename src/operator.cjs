'use strict'
const fs=require('node:fs')
const path=require('node:path')
const {randomBytes,scrypt,timingSafeEqual}=require('node:crypto')
const derive=require('node:util').promisify(scrypt)
const validPIN=value=>typeof value==='string'&&/^\d{6}$/.test(value)
const idleMs=90000

// This file belongs to the Windows user profile, never to an exported design.
class Operator {
  constructor(root) {
    this.file=path.join(root,'operator-pin.json')
    this.epoch=0
    this.until=0
    try {
      const r=JSON.parse(fs.readFileSync(this.file,'utf8'))
      if(!/^[a-f0-9]{32}$/.test(r.salt)||!/^[a-f0-9]{64}$/.test(r.hash)||
        typeof r.kiosk!=='boolean'||!Number.isSafeInteger(r.failures)||r.failures<0||
        !Number.isSafeInteger(r.retry)||r.retry<0)throw Error('Bad record')
      this.record=r
    } catch(e) {
      if(e.code!=='ENOENT')this.unavailable=true
    }
  }
  get kiosk(){return !!this.record?.kiosk}
  get authorized(){return this.until>Date.now()}
  lock(){this.epoch++;this.until=0}
  info(){
    return {setup:!this.record&&!this.unavailable,unavailable:!!this.unavailable,kiosk:this.kiosk,
      wait:Math.max(0,(this.record?.retry||0)-Date.now()),idleMs}
  }
  save(record) {
    const tmp=this.file+'.tmp'
    fs.mkdirSync(path.dirname(this.file),{recursive:true})
    fs.writeFileSync(tmp,JSON.stringify(record),{mode:0o600,flush:true})
    fs.renameSync(tmp,this.file)
    this.record=record
  }
  async handle({action,pin,newPin,enabled}={}) {
    if(action==='lock'){this.lock();return this.info()}
    if(this.unavailable||this.busy)throw Error('Operator access unavailable.')
    if(action==='touch'&&this.authorized){this.until=Date.now()+idleMs;return}
    if(action==='kiosk'&&this.authorized&&typeof enabled==='boolean'){
      if(this.kiosk!==enabled)this.save({...this.record,kiosk:enabled})
      return this.info()
    }
    const create=action==='create'&&!this.record
    const change=action==='change'&&this.authorized&&validPIN(newPin)
    if(!validPIN(pin)||(!create&&!(this.record&&(action==='verify'||change))))throw Error('Check operator access.')
    const epoch=this.epoch
    this.busy=true
    try {
      if(!create){
        if(this.info().wait)return {...this.info(),incorrect:true}
        const key=await derive(pin,this.record.salt,32)
        if(epoch!==this.epoch)throw Error('Request expired.')
        if(!timingSafeEqual(key,Buffer.from(this.record.hash,'hex'))){
          const failures=this.record.failures+1
          const retry=failures>=5?Date.now()+30000:0
          this.save({...this.record,failures:retry?0:failures,retry})
          if(retry)this.lock()
          return {...this.info(),incorrect:true}
        }
      }
      if(create||change){
        const salt=randomBytes(16).toString('hex')
        const hash=(await derive(change?newPin:pin,salt,32)).toString('hex')
        if(epoch!==this.epoch||change&&!this.authorized)throw Error('Request expired.')
        this.save({salt,hash,kiosk:create||this.kiosk,failures:0,retry:0})
      } else if(this.record.failures||this.record.retry)this.save({...this.record,failures:0,retry:0})
      if(!create)this.until=Date.now()+idleMs
      return this.info()
    } finally {this.busy=false}
  }
}
module.exports={Operator}
