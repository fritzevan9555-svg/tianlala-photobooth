'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const crypto=require('node:crypto')
const {prepare}=require('../prepare-mobile.cjs')
const {Downloads,validatePair}=require('../src/sharing.cjs')
async function test(){
  const root=path.resolve('tests/results')
  await fs.mkdir(root,{recursive:true})
  const temp=await fs.mkdtemp(path.join(root,'test-pair-'))
  const out=path.join(temp,'out')
  const priv=path.join(temp,'private')
  const original=global.fetch
  const storage={isEncryptionAvailable:()=>true,encryptString:str=>Buffer.from(str).reverse(),decryptString:bytes=>bytes.reverse().toString()}
  const downloads=new Downloads({root:temp,safeStorage:storage,testing:false})
  try{
    await assert.rejects(()=>prepare('unapproved.example.com',out,priv))
    const {secret,target,origin}=await prepare('example',out,priv)
    const pair=JSON.parse(await fs.readFile(secret,'utf8'))
    assert.equal(pair.origin,'https://tianlala-serpong-booth.example.workers.dev')
    assert.throws(()=>validatePair({...pair,origin:'https://example.com'}))
    const metadata=JSON.parse(await fs.readFile(path.join(target,'metadata.json'),'utf8'))
    assert.equal(metadata.bindings[1].text,crypto.createHash('sha256').update(pair.token).digest('hex'))
    assert.equal(metadata.bindings[0].class_name,'Keepsake')
    for(const file of await fs.readdir(target)){
      assert(!(await fs.readFile(path.join(target,file),'utf8')).includes(pair.token))
    }
    await prepare('example',out,priv)
    assert.deepEqual(JSON.parse(await fs.readFile(secret,'utf8')),pair)
    global.fetch=async(url,init)=>{
      assert.equal(url,origin+'/ready')
      assert.equal(init.headers.Authorization,'Bearer '+pair.token)
      return new Response('Flashbox v1')
    }
    await downloads.configure(secret)
    assert.deepEqual(await downloads.pair(),pair)
    assert(!(await fs.readFile(downloads.connection,'utf8')).includes(pair.token))
    const id='a'.repeat(32)
    downloads.readFile=async()=>Buffer.from('album fixture')
    global.fetch=async()=>new Response('missing',{status:404})
    assert.equal(await downloads.reserve('online'),null)
    global.fetch=async(url,init)=>{
      assert.equal(url,origin+'/upload')
      assert.equal(init.headers['X-Album-Id'],undefined)
      return Response.json({id,expiry:Date.now()+60000})
    }
    const upload={mode:'online',name:'test.zip'}
    assert((await downloads.share(upload)).qr)
    global.fetch=async()=>Response.json({id})
    const ticket=await downloads.reserve('auto')
    assert.equal(ticket.reservation,id)
    downloads.cancel()
    await assert.rejects(()=>downloads.share({...upload,reservation:id}),/new code/)
    console.log('PASS legacy share fallback and canceled reservation isolation')
    global.fetch=async()=>new Response('denied',{status:401})
    await assert.rejects(()=>downloads.configure(secret))
    assert.deepEqual(await downloads.pair(),pair)
    await downloads.disconnect()
    assert.equal(await downloads.pair(),null)
    console.log('PASS offline staging, credential separation, mocked pair verification, rejection and disconnect')
  }finally{
    downloads.close()
    global.fetch=original
    if(path.dirname(temp)===root&&path.basename(temp).startsWith('test-pair-'))await fs.rm(temp,{recursive:true,force:true})
  }
}
test().catch(e=>{console.error(e.message);process.exitCode=1})
