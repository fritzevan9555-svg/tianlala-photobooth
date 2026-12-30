'use strict'
const fs=require('node:fs')
const fsp=require('node:fs/promises')
const path=require('node:path')
const {randomBytes,randomUUID}=require('node:crypto')
const qr=require('./vendor/qrcode.cjs')
const {validatePair}=require('./sharing.cjs')

const defaultPrices={digital:5000,print:25000}
const maxCopies=5
const checkoutTimeoutMs=300000
const maxJournal=100

function encodeQRIS(text){
  if(typeof text!=='string'||!text.trim())throw Error('Missing QRIS payload.')
  const code=qr(0,'M')
  code.addData(text,'Byte')
  code.make()
  const count=code.getModuleCount()
  const matrix=Array.from({length:count},(_,r)=>Array.from({length:count},(_,c)=>code.isDark(r,c)))
  return {matrix,dataUrl:code.createDataURL(6,24)}
}

async function writeAtomic(file,content){
  await fsp.mkdir(path.dirname(file),{recursive:true})
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
    await fsp.writeFile(tmp,content,{mode:0o600,flush:true})
    await fsp.rename(tmp,file)
  }finally{
    await fsp.rm(tmp,{force:true}).catch(()=>{})
  }
}

class Payments {
  constructor({root,testing=false,safeStorage,downloads,fetchImpl=fetch,log=()=>{}}){
    this.root=root
    this.testing=testing
    this.safeStorage=safeStorage
    this.downloads=downloads
    this.fetchImpl=fetchImpl
    this.log=log
    this.settingsFile=path.join(root,'payment-settings.json')
    this.connectionFile=path.join(root,'payment-connection.bin')
    this.journalFile=path.join(root,'payment-journal.json')
    this.activeFile=path.join(root,'active-entitlement.json')
    this.enabled=false
    this.active=null
    this.pendingRef=null
    this.cached={env:'unconfigured',ready:false,prices:{...defaultPrices},maxCopies,checkoutTimeoutMs}
    try{
      const saved=JSON.parse(fs.readFileSync(this.settingsFile,'utf8'))
      if(typeof saved?.enabled==='boolean')this.enabled=saved.enabled
    }catch{}
    this.ready=this._recoverStartup()
  }

  async _recoverStartup(){
    let raw
    try{raw=await fsp.readFile(this.activeFile,'utf8')}
    catch(e){if(e.code==='ENOENT')return;return}
    await fsp.unlink(this.activeFile).catch(()=>{})
    try{
      const prev=JSON.parse(raw)
      const unconsumed=prev&&!prev.consumedAt&&(prev.delivery==='digital'||!(prev.printedCopies>0))
      if(unconsumed){
        this.log('payment-interrupted',(prev.fluxpayId||prev.referenceId||'unknown')+' '+prev.delivery+' x'+prev.copies)
        await this._appendJournal({
          referenceId:prev.referenceId||'unknown',
          fluxpayId:prev.fluxpayId||null,
          delivery:prev.delivery,
          copies:prev.copies,
          amount:prev.amount||0,
          totalPayment:prev.totalPayment||prev.amount||0,
          source:prev.source||'qris',
          env:prev.env||'unknown',
          status:'crash_interrupted',
          createdAt:prev.startedAt||Date.now()
        })
      }
    }catch{}
  }

  async _readJournal(){
    try{
      const list=JSON.parse(await fsp.readFile(this.journalFile,'utf8'))
      return Array.isArray(list)?list:[]
    }catch{return []}
  }

  async _appendJournal(entry){
    const list=await this._readJournal()
    list.unshift(entry)
    await writeAtomic(this.journalFile,JSON.stringify(list.slice(0,maxJournal)))
  }

  async _saveSettings(){
    await writeAtomic(this.settingsFile,JSON.stringify({enabled:this.enabled}))
  }

  async _setActive(entitlement){
    this.active=entitlement
    await writeAtomic(this.activeFile,JSON.stringify(entitlement))
  }

  async _overridePair(){
    try{
      const raw=this.safeStorage.decryptString(await fsp.readFile(this.connectionFile))
      return validatePair(JSON.parse(raw))
    }catch{return null}
  }

  async hasOverride(){
    return !!(await this._overridePair())
  }

  async _connection(allowActivate=true){
    const override=await this._overridePair()
    if(override)return override
    if(!this.downloads)return null
    const existing=await this.downloads.pair()
    if(existing)return existing
    if(allowActivate&&!this.testing&&await this.downloads.automatic()){
      return this.downloads.activate(AbortSignal.timeout(15000))
    }
    return null
  }

  async _api(route,method='GET',body=null,allowActivate=true){
    const pair=await this._connection(allowActivate)
    if(!pair)throw Error('Booth is not connected to the payment service yet.')
    let r
    try{
      r=await this.fetchImpl(pair.origin+route,{
        method,
        redirect:'manual',
        signal:AbortSignal.timeout(method==='POST'?18000:12000),
        headers:{
          Authorization:'Bearer '+pair.token,
          ...(body?{'Content-Type':'application/json'}:{})
        },
        ...(body?{body:JSON.stringify(body)}:{})
      })
    }catch{
      throw Error('Cannot reach the payment service. Check the internet connection.')
    }
    if(r.status>=300&&r.status<400)throw Error('Unexpected payment service redirect.')
    let data=null
    try{data=await r.json()}catch{}
    if(!r.ok){
      if(r.status===401)throw Error('Payment access was rejected. Check the booth connection file.')
      if(r.status===429)throw Error('Too many payment attempts. Please wait a minute and try again.')
      if(r.status===503)throw Error('FluxPay is not configured on the booth server yet.')
      throw Error(data?.error||'Payment request failed.')
    }
    return data
  }

  async _refreshConfig(allowActivate=false){
    try{
      const data=await this._api('/pay/config','GET',null,allowActivate)
      if(data&&typeof data.ready==='boolean'&&data.prices){
        this.cached={
          env:data.env||'unconfigured',
          ready:data.ready,
          prices:{
            digital:Number.isInteger(data.prices.digital)?data.prices.digital:defaultPrices.digital,
            print:Number.isInteger(data.prices.print)?data.prices.print:defaultPrices.print
          },
          maxCopies:Number.isInteger(data.maxCopies)?data.maxCopies:maxCopies,
          checkoutTimeoutMs:Number.isInteger(data.checkoutTimeoutMs)?data.checkoutTimeoutMs:checkoutTimeoutMs
        }
      }
      return {ok:true,config:this.cached}
    }catch(e){
      return {ok:false,error:e.message,config:this.cached}
    }
  }

  async info(cachedOnly=false){
    await this.ready
    if(!cachedOnly&&!this.testing)await this._refreshConfig(false)
    const hasCustom=await this.hasOverride()
    const paired=hasCustom||!!(this.downloads&&(await this.downloads.pair()||await this.downloads.automatic()))
    return {
      enabled:this.enabled,
      paired,
      customPairing:hasCustom,
      configured:this.cached.ready,
      env:this.cached.env,
      prices:this.cached.prices,
      maxCopies:this.cached.maxCopies,
      checkoutTimeoutMs:this.cached.checkoutTimeoutMs
    }
  }

  async test(){
    await this.ready
    const res=await this._refreshConfig(true)
    if(!res.ok)throw Error(res.error)
    return this.info(true)
  }

  async setEnabled(enabled){
    await this.ready
    if(typeof enabled!=='boolean')throw Error('Invalid payment setting.')
    if(enabled){
      const res=await this._refreshConfig(true)
      if(!res.ok)throw Error(res.error)
      if(!this.cached.ready)throw Error('FluxPay secrets are not configured on the booth Worker yet.')
    }
    this.enabled=enabled
    await this._saveSettings()
    return this.info(true)
  }

  async pair(filePath){
    if((await fsp.stat(filePath)).size>2000)throw Error('Select a valid connection file.')
    let parsed
    try{parsed=JSON.parse((await fsp.readFile(filePath,'utf8')).replace(/^\uFEFF/,''))}
    catch{throw Error('Cannot read this connection file.')}
    const pair=validatePair(parsed)
    const r=await this.fetchImpl(pair.origin+'/pay/config',{
      method:'GET',redirect:'manual',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+pair.token}
    })
    if(!r.ok)throw Error('Connection file was rejected by the payment service.')
    if(!this.safeStorage.isEncryptionAvailable())throw Error('System credential storage unavailable.')
    await writeAtomic(this.connectionFile,this.safeStorage.encryptString(JSON.stringify(pair)))
    await this._refreshConfig(false)
    return this.info(true)
  }

  async unpair(){
    await fsp.rm(this.connectionFile,{force:true})
    this.enabled=false
    await this._saveSettings()
    await this._refreshConfig(false)
    return this.info(true)
  }

  _validatePlan(delivery,copies){
    if(delivery!=='digital'&&delivery!=='print')throw Error('Choose Digital only or Print + QR.')
    if(!Number.isInteger(copies)||(delivery==='digital'&&copies!==1)||(delivery==='print'&&(copies<1||copies>maxCopies))){
      throw Error('Choose 1 to 5 copies.')
    }
  }

  async _activateFromServer(data){
    await this._setActive({
      referenceId:data.referenceId,
      fluxpayId:data.fluxpayId||null,
      delivery:data.delivery,
      copies:data.copies,
      amount:data.amount,
      totalPayment:data.totalPayment??data.amount,
      feeBearer:data.feeBearer||null,
      source:'qris',
      env:data.env||this.cached.env,
      startedAt:Date.now(),
      printedCopies:0,
      consumedAt:null
    })
  }

  async start({delivery,copies,clientRequestId}={}){
    await this.ready
    if(!this.enabled)throw Error('Payments are turned off.')
    this._validatePlan(delivery,copies)
    if(this.pendingRef){
      const stale=this.pendingRef
      this.pendingRef=null
      await this._api('/pay/cancel/'+encodeURIComponent(stale),'POST',null,true).catch(()=>{})
    }
    const reqId=typeof clientRequestId==='string'&&/^[A-Za-z0-9_-]{8,48}$/.test(clientRequestId)
      ?clientRequestId
      :'c_'+randomBytes(12).toString('hex')
    const data=await this._api('/pay/create','POST',{delivery,copies,clientRequestId:reqId},true)
    if(data.status==='paid'){
      await this._activateFromServer(data)
      return {...data,qr:null}
    }
    if(data.status!=='pending'||!data.qrString)throw Error('Could not generate a QRIS code. Please try again.')
    this.pendingRef=data.referenceId
    const {dataUrl}=encodeQRIS(data.qrString)
    return {...data,qr:dataUrl}
  }

  async check(referenceId){
    await this.ready
    if(typeof referenceId!=='string'||!/^PB-[A-Z0-9-]{8,40}$/.test(referenceId))throw Error('Invalid payment reference.')
    const data=await this._api('/pay/status/'+encodeURIComponent(referenceId),'GET',null,false)
    if(data.status==='paid'){
      if(this.pendingRef===referenceId)this.pendingRef=null
      await this._activateFromServer(data)
    }else if(['cancelled','expired','failed','paid_late'].includes(data.status)){
      if(this.pendingRef===referenceId)this.pendingRef=null
    }
    return data
  }

  async cancel(referenceId){
    await this.ready
    if(typeof referenceId!=='string'||!/^PB-[A-Z0-9-]{8,40}$/.test(referenceId))throw Error('Invalid payment reference.')
    const data=await this._api('/pay/cancel/'+encodeURIComponent(referenceId),'POST',null,false)
    if(this.pendingRef===referenceId)this.pendingRef=null
    if(data.status==='paid'){
      await this._activateFromServer(data)
    }
    return data
  }

  async bypass({delivery,copies,source}={}){
    await this.ready
    this._validatePlan(delivery,copies)
    if(source!=='comp'&&source!=='cash')throw Error('Invalid session type.')
    const stamp=new Date().toISOString().slice(0,10).replaceAll('-','')
    const referenceId='BYP-'+stamp+'-'+randomBytes(4).toString('hex').toUpperCase()
    const amount=source==='cash'?(delivery==='digital'?this.cached.prices.digital:this.cached.prices.print*copies):0
    const entry={
      referenceId,fluxpayId:null,delivery,copies,amount,totalPayment:amount,
      source,env:this.cached.env,status:source,createdAt:Date.now()
    }
    await this._appendJournal(entry)
    await this._setActive({
      referenceId,fluxpayId:null,delivery,copies,amount,totalPayment:amount,
      feeBearer:null,source,env:this.cached.env,startedAt:Date.now(),printedCopies:0,consumedAt:null
    })
    return {referenceId,delivery,copies,amount,source}
  }

  authorizeFulfill(){
    if(!this.active||this.active.consumedAt)throw Error('Payment is required before starting this session.')
    return this.active
  }

  authorizePrint(copies){
    const a=this.authorizeFulfill()
    if(a.delivery!=='print')throw Error('Digital only. Printing is not included in this session.')
    if(a.printedCopies>0)throw Error('This session print was already sent.')
    if(!Number.isInteger(copies)||copies!==a.copies||copies<1||copies>maxCopies){
      throw Error('Print copy count does not match the paid session.')
    }
    return a
  }

  async recordPrinted(copies){
    if(!this.active)return
    this.active.printedCopies=copies
    await writeAtomic(this.activeFile,JSON.stringify(this.active))
  }

  async complete(){
    if(!this.active)return
    this.active.consumedAt=Date.now()
    this.active=null
    await fsp.rm(this.activeFile,{force:true}).catch(()=>{})
  }

  async endSession(reason='reset'){
    const prev=this.active
    this.active=null
    await fsp.rm(this.activeFile,{force:true}).catch(()=>{})
    if(prev&&!prev.consumedAt&&(prev.delivery==='digital'||prev.printedCopies===0)){
      this.log('payment-ended-unconsumed',reason+' '+(prev.fluxpayId||prev.referenceId)+' '+prev.delivery+' x'+prev.copies)
      if(prev.source==='qris'||prev.source==='cash'){
        await this._appendJournal({
          referenceId:prev.referenceId,fluxpayId:prev.fluxpayId,delivery:prev.delivery,copies:prev.copies,
          amount:prev.amount,totalPayment:prev.totalPayment,source:prev.source,env:prev.env,
          status:'abandoned_'+reason,createdAt:prev.startedAt
        })
      }
    }
    if(this.pendingRef){
      const stale=this.pendingRef
      this.pendingRef=null
      await this._api('/pay/cancel/'+encodeURIComponent(stale),'POST',null,false).catch(()=>{})
    }
  }

  async recent(){
    await this.ready
    let remote=[]
    let remoteError=null
    try{
      const data=await this._api('/pay/recent','GET',null,false)
      if(Array.isArray(data?.items))remote=data.items
    }catch(e){remoteError=e.message}
    const local=await this._readJournal()
    const items=[...remote.map(x=>({...x,source:'qris'})),...local]
      .sort((a,b)=>(b.createdAt||0)-(a.createdAt||0))
      .slice(0,50)
    return {items,remoteError}
  }
}

module.exports={Payments,encodeQRIS,defaultPrices}
