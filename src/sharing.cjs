'use strict'
const os=require('node:os')
const path=require('node:path')
const fs=require('node:fs/promises')
const http=require('node:http')
const {randomBytes,createCipheriv,createHash}=require('node:crypto')
const qr=require('./vendor/qrcode.cjs')
const maxSize=16*1024*1024-28
const lifetime=15*60*1000
const typeMap={jpg:'image/jpeg',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',zip:'application/zip'}
function codeFor(url){
  const code=qr(0,'M')
  code.addData(url,'Byte')
  code.make()
  return code.createDataURL(8,32)
}
function addresses(){
  return Object.entries(os.networkInterfaces()).flatMap(([name,addresses])=>
    addresses.filter(a=>!a.internal&&a.family==='IPv4'&&/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.)/.test(a.address))
      .map(a=>({name,address:a.address})))
}
function link(origin,id,key,ext,expiry,local){
  return {qr:codeFor(origin+'/#'+id+'.'+key+'.'+ext),expiry,local}
}
function validatePair(data) {
  if(typeof data?.origin!=='string'||!/^https:\/\/tianlala-serpong-booth\.[a-z0-9-]+\.workers\.dev$/.test(data.origin)
    ||typeof data.token!=='string'||!/^[a-zA-Z0-9_-]{43}$/.test(data.token))throw Error('Choose the Tianlala booth connection file.')
  return {origin:data.origin,token:data.token}
}
function seal(bytes,key=randomBytes(32)) {
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  const content=Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()])
  return {content,key:key.toString('base64url')}
}
async function post(pair,route,body,signal,headers={}) {
  let r
  try{
    r=await fetch(pair.origin+route,{method:'POST',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(45000)]),
      headers:{'Content-Type':'application/octet-stream',Authorization:'Bearer '+pair.token,...headers},body})
  }catch(e){
    if(signal.aborted)throw Error('Transfer canceled.')
    throw Error('The upload could not connect. Check the booth internet connection.')
  }
  if(!r.ok) {
    if(r.status===401)throw Error('The booth connection needs to be paired again.')
    if(r.status===429)throw Error('The booth upload limit was reached. Please try again later.')
    if(r.status===413)throw Error('This file is too large to share.')
    throw Error('The download service is unavailable. Please try again later.')
  }
  return r
}
async function online(pair,bytes,ext,signal,hold) {
  const {content,key}=seal(bytes,hold?.key)
  const r=await post(pair,'/upload',content,signal,hold?{'X-Album-Id':hold.id}:{})
  const {id,expiry}=await r.json()
  if(hold&&id!==hold.id)throw Error('Please reopen the album and scan a new code.')
  if(!/^[\w-]{32}$/.test(id)||!Number.isSafeInteger(expiry))throw Error('Invalid upload response.')
  return link(pair.origin,id,key,ext,expiry,false)
}
class Downloads {
  constructor({root,testing,safeStorage,readFile,activation}){
    this.root=root
    this.testing=testing
    this.safeStorage=safeStorage
    this.readFile=readFile
    this.connection=path.join(root,'booth-connection.bin')
    this.activation=testing?null:activation
    this.optOut=path.join(root,'mobile-disabled')
    this.entries=new Map()
    this.concurrent=0
    this.timer=setInterval(()=>this.clean(),30000)
    this.timer.unref()
  }
  async pair() {
    if(this.testing)return null
    try {
      const data=this.safeStorage.decryptString(await fs.readFile(this.connection))
      return validatePair(JSON.parse(data))
    } catch {return null}
  }
  async automatic(){
    if(!this.activation)return false
    try {await fs.access(this.optOut);return false}catch(err){return err.code==='ENOENT'}
  }
  async activate(signal){
    const {origin,edition}=this.activation
    const pair=validatePair({origin,token:randomBytes(32).toString('base64url')})
    const body=createHash('sha256').update(pair.token).digest('hex')
    const timeout=AbortSignal.any([signal,AbortSignal.timeout(15000)])
    const r=await fetch(origin+'/activate',{method:'POST',redirect:'error',headers:{'X-Booth-Edition':edition,'Content-Type':'text/plain'},body,signal:timeout})
    if(r.status===429)throw Error('The daily setup limit has been reached. Try again tomorrow.')
    if(!r.ok||await r.text()!=='Flashbox v1')throw Error('Automatic setup failed. Please check the booth connection.')
    const ready=await post(pair,'/ready',null,timeout)
    if(await ready.text()!=='Flashbox v1')throw Error('The service is not ready yet.')
    timeout.throwIfAborted()
    await this.persist(pair)
    return pair
  }
  async status() {
    const pair=await this.pair()
    return {online:!!pair,canActivate:!!this.activation,automatic:!pair&&await this.automatic(),adapters:this.testing?[{name:'Test',address:'127.0.0.1'}]:addresses()}
  }
  async configure(file) {
    if(this.testing)return
    if((await fs.stat(file)).size>2000)throw Error('Select a valid .boothlink file.')
    let data
    try {data=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''))}
    catch {throw Error('Cannot open this connection file.')}
    const pair=validatePair(data)
    const r=await post(pair,'/ready',null,AbortSignal.timeout(12000))
    if(await r.text()!=='Flashbox v1')throw Error('The service is not ready yet.')
    await this.persist(pair)
    this.reset()
  }
  async persist(pair){
    if(!this.safeStorage.isEncryptionAvailable())throw Error('System credential storage unavailable.')
    const tmp=this.connection+'.tmp'
    await fs.writeFile(tmp,this.safeStorage.encryptString(JSON.stringify(pair)),{flush:true})
    await fs.rename(tmp,this.connection)
    await fs.rm(this.optOut,{force:true})
  }
  async disconnect(){
    await fs.writeFile(this.optOut,'disabled',{flush:true})
    await fs.rm(this.connection,{force:true})
    this.reset()
  }
  cancel(){
    this.active?.abort()
    this.reserving?.abort()
    this.hold=null
  }
  async reserve(mode){
    if(!['auto','online'].includes(mode)||this.active)return null
    this.reserving?.abort()
    this.hold=null
    const task=this.reserving=new AbortController()
    const signal=AbortSignal.any([task.signal,AbortSignal.timeout(3500)])
    try{
      const pair=await this.pair()
      if(!pair||signal.aborted)return null
      const r=await post(pair,'/reserve',null,signal)
      const {id}=await r.json()
      if(signal.aborted||typeof id!=='string'||!/^[-\w]{32}$/.test(id))return null
      const key=randomBytes(32)
      const {qr}=link(pair.origin,id,key.toString('base64url'),'zip',null,false)
      this.hold={id,key,pair}
      return {qr,reservation:id}
    }catch{
      // Older servers and offline booths still use normal sharing.
      return null
    }finally{if(this.reserving===task)this.reserving=null}
  }
  reset(){
    this.cancel()
    this.entries.clear()
    this.clean()
  }
  close(){clearInterval(this.timer);this.reset()}
  clean(){
    for(const [id,info] of this.entries)if(info.expiry<=Date.now())this.entries.delete(id)
    if(this.entries.size===0&&this.server){
      this.server.close()
      this.server.closeAllConnections()
      this.server=null
    }
  }
  async serve(req,res) {
    const send=(code,type,contents,nonce)=>{
      const script=nonce?"'nonce-"+nonce+"'":"'none'"
      res.writeHead(code,{'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'none'; script-src "+script+"; style-src 'unsafe-inline'; connect-src 'self'; img-src blob:; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options':'nosniff'})
      res.end(contents)
    }
    if(req.method==='GET'&&req.headers.host===this.host){
      if(req.url==='/'){
        const [page,script]=await Promise.all(['mobile.html','phone.js'].map(file=>fs.readFile(path.join(__dirname,'service',file),'utf8')))
        const nonce=randomBytes(18).toString('base64')
        return send(200,'text/html; charset=utf-8',page.replace('<!--FLASHBOX_VIEWER-->',()=>'<script nonce="'+nonce+'">'+script+'</script>'),nonce)
      }
      if(req.url==='/phone.js')return send(200,'text/javascript; charset=utf-8',await fs.readFile(path.join(__dirname,'service','phone.js')))
      const id=/^\/file\/([\w-]{32})$/.exec(req.url)?.[1]
      const item=this.entries.get(id)
      if(item&&item.expiry>Date.now()&&req.headers['sec-fetch-site']!=='cross-site'){
        if(this.concurrent>=4)return send(503,'text/plain','Busy')
        this.concurrent++
        res.once('close',()=>{this.concurrent--})
        return send(200,'application/octet-stream',await this.readFile(item.name))
      }
    }
    send(404,'text/plain','Unavailable')
  }
  async listen(adapter,signal){
    const {adapters}=await this.status()
    const ip=adapter||adapters[0]?.address
    if(!adapters.some(n=>n.address===ip))throw Error('Connect the booth to a private Wi-Fi network or hotspot, then check Sharing settings.')
    if(this.server?.listening&&this.ip===ip)return
    if(this.server)this.resetListener()
    const server=http.createServer({requestTimeout:12000,headersTimeout:8000},(req,res)=>{
      this.serve(req,res).catch(()=>{if(!res.headersSent)res.writeHead(404);res.end()})
    })
    server.maxConnections=32
    server.setTimeout(30000,s=>s.destroy())
    await new Promise((resolve,reject)=>{
      server.once('error',reject)
      server.listen(this.testing?0:48736,ip,resolve)
    }).catch(()=>{throw Error('Cannot start local sharing. Check the selected adapter and port 48736.')})
    if(signal.aborted){server.close();throw Error('Canceled.')}
    server.on('error',()=>{if(this.server===server)this.resetListener()})
    this.server=server;this.ip=ip;this.host=ip+':'+server.address().port
  }
  resetListener(){this.entries.clear();this.clean()}
  async share({name,mode,adapter,reservation}) {
    if(this.active)throw Error('Please wait for the current transfer.')
    const task=new AbortController()
    this.active=task
    try {
      const ext=path.extname(name).slice(1)
      if(!Object.hasOwn(typeMap,ext))throw Error('Unsupported file type.')
      const hold=this.hold
      this.hold=null
      if(reservation&&(!hold||hold.id!==reservation||ext!=='zip'||!['auto','online'].includes(mode)))
        throw Error('Please reopen the album and scan a new code.')
      let pair=reservation?hold.pair:await this.pair()
      const data=await this.readFile(name)
      if(data.length>maxSize)throw Error('This file exceeds the 16 MB transfer limit. Please choose a shorter clip.')
      task.signal.throwIfAborted()
      if(!pair&&['auto','online'].includes(mode)&&await this.automatic()){
        try{pair=await this.activate(task.signal)}
        catch(err){
          task.signal.throwIfAborted()
          if(mode==='online'||!(err instanceof TypeError||err.name==='TimeoutError'))throw Error(err instanceof TypeError?'Connect the booth to the internet and try again.':err.message)
        }
      }
      if(mode==='online'||mode==='auto'&&pair){
        if(!pair)throw Error('Mobile-data sharing is not paired. Ask the booth operator to connect it.')
        return await online(pair,data,ext,task.signal,reservation?hold:null)
      }
      if(!['auto','local'].includes(mode))throw Error('Choose a sharing mode.')
      await this.listen(adapter,task.signal)
      const id=randomBytes(24).toString('base64url'), expiry=Date.now()+lifetime
      this.entries.set(id,{expiry,name})
      if(this.entries.size>500)this.entries.delete(this.entries.keys().next().value)
      return link('http://'+this.host,id,'local',ext,expiry,true)
    } finally {this.active=null}
  }
}
module.exports={Downloads,typeMap,seal,online,validatePair}
