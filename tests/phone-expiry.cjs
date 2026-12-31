'use strict'
const {chromium}=require('../tools/test-launch.cjs')
const {emulator}=require('./cloud.cjs')
const {decode}=require('./media.cjs')
const {online}=require('../src/sharing.cjs')
const path=require('node:path')
const crypto=require('node:crypto')
const fs=require('node:fs/promises')
const assert=require('node:assert/strict')
async function test(){
  const token=crypto.randomBytes(32).toString('base64url')
  const mf=emulator(token,true)
  let browser
  try{
    const {origin}=await mf.ready
    const shell=path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium_headless_shell-1255','chrome-headless-shell-win64','chrome-headless-shell.exe')
    browser=await chromium.launch({headless:true,executablePath:process.env.FLASHBOX_TEST_BROWSER||shell})
    const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    phone.setDefaultTimeout(8500)
    const card=await fs.readFile('src/assets/qr-check.jpg')
    const link=await online({origin,token},card,'jpg',new AbortController().signal)
    const url=await decode(phone,link.qr)
    await phone.goto(url)
    await phone.waitForSelector('#download')
    assert.match(await phone.innerText('#expiry'),/Link expires/)
    const blob=await phone.getAttribute('#download','href')
    assert.match(blob,/^blob:/)
    await phone.waitForFunction(()=>document.getElementById('title').textContent==='This link has expired')
    assert.equal(await phone.getAttribute('#download','href'),null)
    assert(await phone.isHidden('#pic')&&await phone.isHidden('#share')&&await phone.isHidden('#all'))
    assert(await phone.evaluate(url=>fetch(url).then(()=>false,()=>true),blob))
    await phone.reload()
    await phone.waitForFunction(()=>document.getElementById('title').textContent==='This link has expired')
    assert(await phone.isHidden('#download'))
    console.log('PASS automatic expiry on an open phone tab, blob cleanup and expired rescan')
  }finally{await browser?.close();await mf.dispose()}
}
test().catch(e=>{console.error(e);process.exitCode=1})
