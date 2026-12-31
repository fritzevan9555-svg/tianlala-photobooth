'use strict'
const {execFileSync}=require('node:child_process')
const {createHash}=require('node:crypto')
const path=require('node:path')

// Native startup can abort before Electron runs main.cjs. Check the parent
// session without starting a GUI process, and fail the test rather than skip it.
function checkDesktop(run){
  let apps
  try{
    apps=run('/usr/bin/lsappinfo',['list'],{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']})
  }catch(cause){
    throw Error('Cannot verify the macOS desktop session. Run UI tests in a logged-in Terminal.',{cause})
  }
  if(!apps.trim())throw Error('No macOS desktop session visible. Run UI tests in a logged-in Terminal or macOS CI runner.')
}

function checkBundle(executable,run,readHeader){
  if(!executable||!executable.endsWith('.app/Contents/MacOS/Flashbox')){
    throw Error('Set FLASHBOX_EXE to the packaged Flashbox.app/Contents/MacOS/Flashbox executable on macOS.')
  }
  const contents=path.resolve(executable,'../..')
  const plist=path.join(contents,'Info.plist')
  const data=JSON.parse(run('/usr/bin/plutil',['-convert','json','-o','-',plist],{encoding:'utf8'}))
  const key='Resources/app.asar'
  const expected=data.ElectronAsarIntegrity?.[key]
  const {headerString}=readHeader(path.join(contents,key))
  // Re-signing a copy after replacing app.asar can leave a valid macOS
  // signature with a stale Electron integrity entry in Info.plist.
  if(expected?.algorithm!=='SHA256'||createHash('sha256').update(headerString).digest('hex')!==expected.hash){
    throw Error('Flashbox app.asar does not match Info.plist. Rebuild the complete Mac bundle before testing.')
  }
  run('/usr/bin/codesign',['--verify','--deep','--strict',path.dirname(contents)],{timeout:30000})
}

function guardLaunches(playwright,platform,run=execFileSync,readHeader=file=>require('@electron/asar').getRawHeader(file)){
  if(platform!=='darwin')return playwright
  return {
    _electron:{async launch(options){
      checkBundle(options?.executablePath,run,readHeader)
      checkDesktop(run)
      return playwright._electron.launch(options)
    }},
    chromium:{async launch(options){
      checkDesktop(run)
      return playwright.chromium.launch(options)
    }}
  }
}
const {_electron,chromium}=guardLaunches(require('playwright-core'),process.platform)
module.exports={_electron,chromium,guardLaunches}
