'use strict'
const {Miniflare,convertV4MiniflareOptions}=require('miniflare')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const crypto=require('node:crypto')
const path=require('node:path')
const source=name=>fs.readFileSync(path.resolve(__dirname,'../src/service',name),'utf8')
function emulator(token,short=false){
  const code=source('worker.mjs')
  return new Miniflare(convertV4MiniflareOptions({
    host:'127.0.0.1',
    workers:[{name:'tianlala-booth',compatibilityDate:'2026-12-01',
    modules:[
      {type:'ESModule',path:'worker.mjs',contents:short?code.replace('Date.now()+900000','Date.now()+4000'):code},
      {type:'Text',path:'mobile.html',contents:source('mobile.html')},
      {type:'Text',path:'phone.txt',contents:source('phone.js')}
    ],
    bindings:{UPLOAD_HASH:crypto.createHash('sha256').update(token).digest('hex'),EDITION_HASH:crypto.createHash('sha256').update('x'.repeat(43)).digest('hex')},
    durableObjects:{KEEPSAKES:{className:'Keepsake',useSQLite:true}}}]
  }))
}
async function test(){
  const token=crypto.randomBytes(32).toString('base64url')
  const mf=emulator(token,true)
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
    await new Promise(resolve=>setTimeout(resolve,4300))
    assert.equal((await req(link)).status,404)
    console.log('PASS upload authentication, multi-part round trip, repeat download, missing and expired links')
  }finally{await mf.dispose()}
}
module.exports={emulator}
if(require.main===module)test().catch(e=>{console.error(e);process.exitCode=1})


