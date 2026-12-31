'use strict'
// Simulate a phone that blocks external scripts or lacks newer browser APIs.
const {chromium}=require('../tools/test-launch.cjs')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
const path=require('node:path')
const crypto=require('node:crypto')
const {online}=require('../src/sharing.cjs')
const {emulator}=require('./cloud.cjs')
const {decode}=require('./media.cjs')

async function main(){
  const token=crypto.randomBytes(32).toString('base64url')
  const mf=emulator(token)
  let browser
  try{
    const origin=(await mf.ready).origin
    const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const options={viewport:{width:384,height:810},isMobile:true,hasTouch:true,acceptDownloads:true}
    const phone=await browser.newPage(options)
    const card=await fs.readFile('src/assets/qr-check.jpg')
    const link=await online({origin,token},card,'jpg',new AbortController().signal)
    const url=await decode(phone,link.qr)
    let scripts=0,requests=0
    const errors=[]
    phone.on('pageerror',e=>errors.push(e.message))
    await phone.route('**/phone.js',r=>{scripts++;return r.abort('blockedbyclient')})
    await phone.route('**/file/*',r=>{requests++;return r.continue()})
    await phone.goto(url)
    const title=await phone.innerText('#title')
    assert.notEqual(title,'Opening your file…','External script blocked, no download request. Title: '+title)
    await phone.waitForSelector('#download',{timeout:6000})
    assert.equal(scripts,0)
    assert.equal(requests,1)
    const [download]=await Promise.all([phone.waitForEvent('download'),phone.click('#download')])
    assert(card.equals(await fs.readFile(await download.path())))
    console.log('PASS encrypted download with external viewer script blocked')
    await phone.addInitScript(()=>{
      AbortSignal.timeout=undefined
      String.prototype.replaceAll=undefined
      Object.defineProperty(navigator,'canShare',{value(){throw Error('Sharing unavailable')}})
      Object.defineProperty(navigator,'share',{value(){}})
    })
    await phone.reload()
    await phone.waitForSelector('#download',{timeout:6500})
    assert(await phone.isHidden('#share'))
    assert.deepEqual(errors,[])
    console.log('PASS download on a browser missing timeout, replaceAll and share support')
    const slow=await browser.newPage(options)
    let attempts=0
    await slow.route('**/file/*',async route=>{
      if(++attempts>1)return route.continue()
      await new Promise(resolve=>setTimeout(resolve,10000))
      await route.abort().catch(()=>{})
    })
    await slow.goto(url)
    await slow.getByRole('button',{name:'Restart download'}).click({timeout:9500})
    await slow.waitForSelector('#download',{timeout:6500})
    assert.equal(attempts,2)
    assert(await slow.isHidden('#retry'))
    console.log('PASS stalled transfer can be restarted with the original link')
    const blocked=await browser.newPage({...options,javaScriptEnabled:false})
    await blocked.goto(url)
    assert(await blocked.isVisible('#browserHelp'))
    assert.match(await blocked.innerText('#browserHelp'),/JavaScript/)
    const first=await fetch(origin),second=await fetch(origin)
    const csp=first.headers.get('content-security-policy')
    const nonce=csp.match(/script-src 'nonce-([^']+)'/)?.[1]
    assert(nonce&&nonce.length>=22)
    assert((await first.text()).includes('<script nonce="'+nonce+'">'))
    assert(!second.headers.get('content-security-policy').includes(nonce))
    console.log('PASS clear no-script help and per-request script policy')
  }finally{await browser?.close();await mf.dispose()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
