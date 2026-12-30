import {packager} from '@electron/packager'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,mkdtempSync,symlinkSync,copyFileSync} from 'node:fs'
import path from 'node:path'

const electronVersion='45.8.2'
const runtimes={
  arm64:['Apple-Silicon','4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e'],
  x64:['Intel','5f24b6b10fdc4c40ca1ff4927cc4f7f29a3743f63230a4970d10c282f5b8ab2f']
}
const arch=process.arch
if(process.platform!=='darwin'||!runtimes[arch])throw Error('Build natively on a Mac.')
const [label,checksum]=runtimes[arch]
const {version}=JSON.parse(readFileSync('src/package.json','utf8'))
const run=(tool,...args)=>execFileSync(tool,args,{stdio:'inherit'})
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
mkdirSync('.build',{recursive:true})
const tmp=mkdtempSync(path.resolve('.build/mac-'))
const asar=path.resolve(process.argv[2]||'.build/app.asar')
const filename='electron-v'+electronVersion+'-darwin-'+arch+'.zip'
const zip=path.join(tmp,filename)
run('curl','-fsSL','--retry','3','-o',zip,'https://github.com/electron/electron/releases/download/v'+electronVersion+'/'+filename)
if(digest(zip)!==checksum)throw Error('Unexpected Electron archive')
const icons=path.join(tmp,'Flashbox.iconset')
mkdirSync(icons)
for(const size of [16,32,128,256,512]){
  for(const factor of [1,2]){
    const pixels=String(size*factor)
    const name='icon_'+size+'x'+size+(factor===2?'@2x':'')+'.png'
    run('sips','-z',pixels,pixels,'src/assets/icon.png','--out',path.join(icons,name))
  }
}
const icon=path.join(tmp,'Flashbox.icns')
run('iconutil','-c','icns',icons,'-o',icon)
const [folder]=await packager({
  name:'Flashbox',appBundleId:'com.tianlala.serpong.flashbox',appVersion:version,
  dir:path.resolve('src'),out:tmp,arch,platform:'darwin',prebuiltAsar:asar,
  electronZipDir:tmp,electronVersion,icon,appCategoryType:'public.app-category.photography',
  extendInfo:{
    NSCameraUsageDescription:'Flashbox uses your camera for booth photos, GIFs and video.',
    NSMicrophoneUsageDescription:'Flashbox uses your microphone when you enable audio recording.',
    NSLocalNetworkUsageDescription:'Guests can download their album over booth Wi-Fi when local sharing is enabled.'
  }
})
const bundle=path.join(folder,'Flashbox.app')
const dmg=path.resolve('.build/Flashbox-Mac-'+label+'.dmg')
run('plutil','-lint',path.join(bundle,'Contents/Info.plist'))
run('codesign','--force','--deep','--sign','-',bundle)
run('codesign','--verify','--deep','--strict',bundle)
symlinkSync('/Applications',path.join(folder,'Applications'))
copyFileSync('START HERE.txt',path.join(folder,'START HERE.txt'))
run('hdiutil','create','-volname','Flashbox','-srcfolder',folder,'-fs','HFS+','-format','UDZO',dmg)
run('hdiutil','verify',dmg)
const mount=path.join(tmp,'mounted')
mkdirSync(mount)
run('hdiutil','attach','-readonly','-nobrowse','-mountpoint',mount,dmg)
try{
  const app=path.join(mount,'Flashbox.app')
  run('codesign','--verify','--deep','--strict',app)
  if(digest(path.join(app,'Contents/Resources/app.asar'))!==digest(asar))throw Error('Application payload mismatch')
  process.env.FLASHBOX_EXE=path.join(app,'Contents/MacOS/Flashbox')
  run(process.execPath,'tests/mac-smoke.cjs')
}finally{run('hdiutil','detach',mount)}
console.log(digest(dmg),path.basename(dmg))
