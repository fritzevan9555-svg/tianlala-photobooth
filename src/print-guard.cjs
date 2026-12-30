'use strict'
const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {within}=require('./health.cjs')
const held='A previous print is unconfirmed. Ask the operator to check the print queue and Settings → Devices.'
// A crash between the Windows handoff and the callback is ambiguous. Persist
// intent before dispatch. Never replay a job or release it on a late callback.
class PrintGuard {
  constructor(root,timeout=45000){
    this.file=path.join(root,'pending-print.json')
    this.timeout=timeout
    this.busy=false
  }
  async pending(){
    let content
    try{content=await fs.readFile(this.file,'utf8')}
    catch(e){if(e.code==='ENOENT')return null;throw e}
    try{
      const {id,printer,started,copies}=JSON.parse(content)
      if(typeof id==='string'&&id&&typeof printer==='string'&&Number.isFinite(started)&&Number.isInteger(copies))
        return {id,printer,started,copies}
    }catch{}
    return {id:'interrupted',printer:'',started:0,copies:0}
  }
  async resolve(id,queued){
    if(this.busy)throw Error('Another print is still in progress.')
    this.busy=true
    try{
      const record=await this.pending()
      if(!record||record.id!==id)throw Error('Print status changed. Refresh Devices.')
      if(record.printer&&await queued(record.printer)!==0)throw Error('Check the print queue and wait for it to clear.')
      await fs.unlink(this.file)
    }finally{this.busy=false}
  }
  async submit({printer,copies},send,valid=()=>true){
    if(this.busy)throw Error('Another print is still in progress.')
    this.busy=true
    try {
      const record={id:randomUUID(),printer,copies,started:Date.now()}
      try{await fs.writeFile(this.file,JSON.stringify(record),{flag:'wx',flush:true})}
      catch(e){
        if(e.code==='EEXIST')throw Error(held)
        throw Error('Could not record the print request. Check free space and folder permissions.')
      }
      if(!valid()){
        await fs.unlink(this.file)
        throw Error('Print canceled because the session ended.')
      }
      const job=new Promise((resolve,reject)=>{
        try{send((ok,reason)=>resolve({ok,reason:String(reason||'')}))}
        catch{reject(Error(held))}
      })
      const waitMs=printer?this.timeout+Math.max(0,copies-1)*Math.round(this.timeout*0.25):180000
      const {ok,reason}=await within(job,waitMs,'Printing timed out. '+held)
      if(!valid())throw Error(held)
      const canceled=/^print job cancel(l)?ed\.?$/i.test(reason)
      const invalid=/^invalid printer settings\.?$/i.test(reason)
      if(!ok&&!canceled&&!invalid)throw Error(held)
      try{await fs.unlink(this.file)}catch{throw Error(held)}
      if(!ok&&invalid)throw Error('Invalid printer settings. Check paper size and printer preferences.')
      return !!ok
    }finally{this.busy=false}
  }
}
module.exports={PrintGuard}
