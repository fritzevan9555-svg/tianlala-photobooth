'use strict'
// Offline only. Prepare the three modules and the private file used to pair booth PCs.
const {createHash,randomBytes}=require('node:crypto')
const path=require('node:path')
const fs=require('node:fs/promises')
const {validatePair}=require('./src/sharing.cjs')
const service='tianlala-serpong-booth'
async function prepare(subdomain,root,privateRoot) {
  if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain||'')){
    throw Error('Provide the verified account’s workers.dev subdomain label only.')
  }
  const origin='https://'+service+'.'+subdomain+'.workers.dev'
  const target=path.join(root,service+'-'+subdomain)
  const secret=path.join(privateRoot,'Tianlala-'+subdomain+'.boothlink')
  await fs.mkdir(privateRoot,{recursive:true,mode:0o700})
  await fs.mkdir(target,{recursive:true})
  let pair
  try {
    const file=await fs.readFile(secret,'utf8')
    try {pair=validatePair(JSON.parse(file))}
    catch{throw Error('Check the existing connection file. It was left untouched.')}
    if(pair.origin!==origin)throw Error('Connection file belongs to another service.')
  } catch(e) {
    if(e.code!=='ENOENT')throw e
    pair=validatePair({origin,token:randomBytes(32).toString('base64url')})
    await fs.writeFile(secret,JSON.stringify(pair),{flag:'wx',mode:0o600,flush:true})
  }
  const metadata={
    main_module:'worker.mjs',compatibility_date:'2026-12-01',
    migrations:{new_tag:'v1',steps:[{new_sqlite_classes:['Keepsake']}]},
    bindings:[
      {type:'durable_object_namespace',name:'KEEPSAKES',class_name:'Keepsake'},
      {type:'secret_text',name:'UPLOAD_HASH',text:createHash('sha256').update(pair.token).digest('hex')}
    ],
    observability:{enabled:true,logs:{enabled:true,invocation_logs:false},traces:{enabled:false}}
  }
  for(const [file,name] of [['worker.mjs','worker.mjs'],['phone.js','phone.txt'],['mobile.html','mobile.html']]){
    await fs.copyFile(path.join(__dirname,'src/service',file),path.join(target,name))
  }
  await fs.writeFile(path.join(target,'metadata.json'),JSON.stringify(metadata,null,2))
  return {origin,target,secret}
}
module.exports={prepare}
if(require.main===module){
  prepare(process.argv[2],path.join(__dirname,'.build'),path.join(process.env.LOCALAPPDATA||__dirname,'.private','TianlalaBooth'))
    .then(({origin,target,secret})=>console.log('Prepared only. No deployment or cloud requests.\nService',origin,'\nModules',target,'\nKeep private',secret))
    .catch(e=>{console.error(e.message);process.exitCode=1})
}
