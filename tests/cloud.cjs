'use strict'
const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const path=require('node:path')
const source=name=>fs.readFileSync(path.resolve(__dirname,'../src/service',name),'utf8')
function emulator(token,short=false,inspect=false){
  const code=source('worker.mjs')
  // Only Miniflare gets the probe. This lets tests distinguish missing
  // ciphertext from a link that simply stopped serving it.
  const probe=`
    import worker,{Keepsake} from './worker.mjs'
    export default worker
    export class TestAlbum extends Keepsake {
      async fetch(request){
        const s=this.ctx.storage
        if(new URL(request.url).pathname==='/late'){
          await s.deleteAlarm()
          const info=await s.get('info')
          await s.put('info',{...info,expiry:Date.now()})
        }
        return Response.json({count:(await s.list()).size,alarm:await s.getAlarm()})
      }
    }`
  return new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1',
    workers:[{name:'tianlala-booth',compatibilityDate:'2026-12-01',
    modules:[
      ...(inspect?[{type:'ESModule',path:'probe.mjs',contents:probe}]:[]),
      {type:'ESModule',path:'worker.mjs',contents:short?code.replace('const retentionMs=24*60*60*1000','const retentionMs=4000').replace('const reservationMs=120000','const reservationMs=4000'):code},
      {type:'Text',path:'mobile.html',contents:source('mobile.html')},
      {type:'Text',path:'phone.txt',contents:source('phone.js')}
    ],
    bindings:{UPLOAD_HASH:crypto.createHash('sha256').update(token).digest('hex'),EDITION_HASH:crypto.createHash('sha256').update('x'.repeat(43)).digest('hex')},
    durableObjects:{KEEPSAKES:{className:inspect?'TestAlbum':'Keepsake',useSQLite:true}}}]
  }))
}
async function inspectAlbum(mf,id,path='/'){
  const ns=await mf.getDurableObjectNamespace('KEEPSAKES')
  const stub=ns.get(ns.idFromName(id))
  return (await stub.fetch('https://test.local'+path)).json()
}
async function retention(token){
  const mf=emulator(token,false,true)
  try{
    const root=await mf.ready
    const headers={authorization:'Bearer '+token}
    const before=Date.now(),day=24*60*60*1000
    const response=await fetch(new URL('/upload',root),{method:'POST',body:crypto.randomBytes(580000),headers})
    assert.equal(response.status,201)
    const {id,expiry}=await response.json()
    assert(expiry>=before+day&&expiry<=Date.now()+day,'Cloud uploads must expire after exactly 24 hours')
    const url=new URL('/file/'+id,root)
    for(let i=0;i<2;i++){
      const check=await fetch(url)
      assert.equal(check.status,200)
      assert.match(check.headers.get('cache-control'),/no-store/)
      assert.equal(check.headers.get('x-flashbox-expires'),String(expiry))
      assert.equal((await check.arrayBuffer()).byteLength,580000)
      assert.deepEqual(await inspectAlbum(mf,id),{count:3,alarm:expiry})
    }
    assert.equal((await inspectAlbum(mf,id,'/late')).count,3)
    assert.equal((await fetch(url)).status,404,'late alarm must never extend access')
    assert.equal((await inspectAlbum(mf,id)).count,0)
    console.log('PASS fixed 24-hour expiry, repeated scans, no caching, cleanup if alarm is late')
  }finally{await mf.dispose()}
}
async function test(){
  const token=crypto.randomBytes(32).toString('base64url')
  await retention(token)
  const mf=emulator(token,true,true)
  try{
    const root=await mf.ready
    const req=(name,opts)=>fetch(new URL(name,root),opts)
    const headers={authorization:'Bearer '+token}
    const probe=await req('/ready',{method:'POST',headers})
    assert.equal(await probe.text(),'Flashbox v1')
    assert.equal((await req('/upload',{method:'POST',body:'a'})).status,401)
    const booth=crypto.randomBytes(32).toString('base64url')
    const device={authorization:'Bearer '+booth}
    const register={method:'POST',headers:{'x-booth-edition':'x'.repeat(43)},body:crypto.createHash('sha256').update(booth).digest('hex')}
    assert.equal((await req('/ready',{method:'POST',headers:device})).status,401)
    assert.equal((await req('/activate',{...register,headers:{}})).status,403)
    assert.equal((await req('/activate',register)).status,201)
    assert.equal((await req('/activate',register)).status,200)
    assert.equal((await req('/ready',{method:'POST',headers:device})).status,200)
    assert.equal((await req('/reserve',{method:'POST'})).status,401)
    const reserve=()=>req('/reserve',{method:'POST',headers:device})
    const ticket=await reserve()
    assert.equal(ticket.status,201)
    const {id}=await ticket.json()
    const read=()=>req('/file/'+id)
    assert.equal((await read()).status,202)
    const payload=crypto.randomBytes(800000)
    const upload=h=>req('/upload',{method:'POST',headers:{...h,'X-Album-Id':id},body:payload})
    assert.equal((await upload(headers)).status,409)
    assert.equal((await read()).status,202)
    const responses=await Promise.all([upload(device),upload(device)])
    assert.deepEqual(responses.map(x=>x.status).sort(),[201,409])
    const committed=await responses.find(x=>x.status===201).json()
    assert.equal(committed.id,id)
    assert.equal((await upload(headers)).status,409)
    const ready=await read()
    assert.equal(ready.headers.get('x-flashbox-expires'),String(committed.expiry))
    assert(payload.equals(Buffer.from(await ready.arrayBuffer())))
    const abandoned=await (await reserve()).json()
    assert.equal((await req('/file/'+abandoned.id)).status,202)
    console.log('PASS early scan, owner check, concurrent claim and replay protection')
    const other=crypto.randomBytes(32).toString('base64url')
    assert.equal((await req('/activate',{...register,body:crypto.createHash('sha256').update(other).digest('hex')})).status,201)
    device.authorization='Bearer '+other
    for(let i=0;i<13;i++){
      const r=await req('/upload',{method:'POST',headers:device,body:crypto.randomBytes(48)})
      if(i<12)assert.equal(r.status,201)
      if(i===12&&r.status!==429) {
        // A clock minute may have rolled over during these requests.
        for(let j=0;j<12;j++)if((await req('/upload',{method:'POST',headers:device,body:crypto.randomBytes(48)})).status===429)break
        assert.equal((await req('/upload',{method:'POST',headers:device,body:crypto.randomBytes(48)})).status,429)
      }
    }
    console.log('PASS automatic activation and per-device limits')
    const body=crypto.randomBytes(5300000)
    const response=await req('/upload',{method:'POST',body,headers})
    assert.equal(response.status,201)
    const info=await response.json()
    const link='/file/'+info.id
    for(let i=0;i<2;i++){
      const download=await req(link)
      assert.equal(download.status,200)
      assert(body.equals(Buffer.from(await download.arrayBuffer())))
    }
    assert.equal((await req('/file/'+crypto.randomBytes(24).toString('base64url'))).status,404)
    assert.equal((await inspectAlbum(mf,info.id)).count,12)
    const stop=Date.now()+10000
    while(Date.now()<stop&&(await inspectAlbum(mf,info.id)).count)await new Promise(resolve=>setTimeout(resolve,200))
    assert.deepEqual(await inspectAlbum(mf,info.id),{count:0,alarm:null},'alarm removes all chunks without any guest request')
    assert.equal((await req(link)).status,404)
    assert.equal((await req('/file/'+abandoned.id)).status,404)
    assert.equal((await read()).status,404)
    console.log('PASS upload authentication, multi-part round trip, repeat download, missing and expired links')
  }finally{await mf.dispose()}
}
module.exports={emulator}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1})


