'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {guardLaunches}=require('../tools/test-launch.cjs')

const executablePath='/tmp/Booth Test/Flashbox.app/Contents/MacOS/Flashbox'
const options={executablePath,args:['--self-test'],cwd:'/tmp/booth-test'}
const headerString='{"files":{}}'
const hash=createHash('sha256').update(headerString).digest('hex')

function fixture({platform='darwin',desktop='Finder',digest=hash,signature=true}={}){
  const calls=[]
  const electron={launch(opts){calls.push(opts);return this}}
  const chromium={launch(opts){calls.push(opts);return this}}
  const runner={_electron:electron,chromium}
  const run=(cmd,args)=>{
    if(cmd==='/usr/bin/lsappinfo'){
      if(desktop instanceof Error)throw desktop
      return desktop
    }
    if(cmd==='/usr/bin/plutil'){
      assert.equal(args.at(-1),'/tmp/Booth Test/Flashbox.app/Contents/Info.plist')
      return JSON.stringify({ElectronAsarIntegrity:{'Resources/app.asar':{algorithm:'SHA256',hash:digest}}})
    }
    assert.equal(cmd,'/usr/bin/codesign')
    assert.equal(args.at(-1),'/tmp/Booth Test/Flashbox.app')
    if(!signature)throw Error('invalid signature')
  }
  const readHeader=file=>{
    assert.equal(file,'/tmp/Booth Test/Flashbox.app/Contents/Resources/app.asar')
    return {headerString}
  }
  return {launchers:guardLaunches(runner,platform,run,readHeader),calls,runner}
}
test('an unavailable desktop blocks both native launches before spawning',async()=>{
  for(const desktop of ['', '  \n', new Error('denied')]){
    const {launchers,calls}=fixture({desktop})
    await assert.rejects(launchers._electron.launch(options),/desktop session/)
    await assert.rejects(launchers.chromium.launch({headless:true}),/desktop session/)
    assert.deepEqual(calls,[])
  }
})
test('a stale ASAR or invalid signature prevents launching the test copy',async()=>{
  for(const [config,reason] of [[{digest:'0'.repeat(64)},/app\.asar/],[{signature:false},/invalid signature/]]){
    const {launchers,calls}=fixture(config)
    await assert.rejects(launchers._electron.launch(options),reason)
    assert.deepEqual(calls,[])
  }
})
test('a Mac rejects missing and Windows targets with instructions',async()=>{
  const {launchers,calls}=fixture()
  for(const executablePath of [undefined,'Flashbox/Flashbox.exe']){
    await assert.rejects(launchers._electron.launch({executablePath}),/FLASHBOX_EXE/)
  }
  assert.deepEqual(calls,[])
})
test('a healthy Mac passes the original launch options and receiver through once',async()=>{
  const {launchers,runner,calls}=fixture()
  assert.equal(await launchers._electron.launch(options),runner._electron)
  const browser={headless:true}
  assert.equal(await launchers.chromium.launch(browser),runner.chromium)
  assert.deepEqual(calls,[options,browser])
})
test('Windows and Linux keep the original Playwright launchers',()=>{
  for(const platform of ['win32','linux']){
    const {launchers,runner}=fixture({platform,desktop:''})
    assert.equal(launchers,runner)
  }
})
