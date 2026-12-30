'use strict'
// Store-only ZIPs. Phone previews and the download-all button use the very same bytes.
const {crc32}=require('node:zlib')
const max=16*1024*1024-28
const maxFiles=15 // Booth JPEG, six photos, six live shots, video and layout GIF.
function kind(name){
  if(name==='Booth.jpg'||/^Photo-0[1-6]\.jpg$/.test(name))return 'jpg'
  if(name==='Loop.gif'||/^Live-0[1-6]\.gif$/.test(name))return 'gif'
  if(name==='Video.mp4')return 'mp4'
  if(name==='Video.webm')return 'webm'
}
function validate(name,bytes){
  const type=kind(name)
  if(!Buffer.isBuffer(bytes)||bytes.length<20||bytes.length>max||
    !(type==='jpg'&&bytes.readUInt16BE(0)===0xffd8||
      type==='gif'&&bytes.toString('ascii',0,6)==='GIF89a'||
      type==='mp4'&&bytes.toString('ascii',4,8)==='ftyp'||
      type==='webm'&&bytes.readUInt32BE(0)===0x1a45dfa3))throw Error('Invalid gallery item.')
}
function pack(items){
  const body=[],central=[]
  const keys=Object.keys(items)
  let offset=0,dirLength=0
  const now=new Date()
  if(keys.length>maxFiles||!items['Booth.jpg']||!items['Photo-01.jpg'])throw Error('Invalid photo set.')
  for(const key of keys){
    const data=items[key]
    validate(key,data)
    const name=Buffer.from(key,'ascii')
    const h=Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4)
    h.writeUInt16LE((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1),10)
    h.writeUInt16LE(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate(),12)
    h.writeUInt32LE(crc32(data),14)
    h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22)
    h.writeUInt16LE(name.length,26)
    const d=Buffer.alloc(46)
    d.writeUInt32LE(0x02014b50);d.writeUInt16LE(20,4)
    h.copy(d,6,4,30);d.writeUInt32LE(offset,42)
    body.push(h,name,data);central.push(d,name)
    offset+=30+name.length+data.length;dirLength+=46+name.length
    if(offset+dirLength+22>max)throw Error('Album exceeds the 16 MB transfer limit.')
  }
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(keys.length,8);end.writeUInt16LE(keys.length,10)
  end.writeUInt32LE(dirLength,12);end.writeUInt32LE(offset,16)
  return Buffer.concat([...body,...central,end])
}
function unpack(zip){
  const items=Object.create(null)
  let at=0
  for(let i=0;i<maxFiles&&zip.readUInt32LE(at)===0x04034b50;i++){
    const size=zip.readUInt32LE(at+18),len=zip.readUInt16LE(at+26),start=at+30+len
    const key=zip.toString('ascii',at+30,start)
    const data=zip.subarray(start,start+size)
    validate(key,data)
    if(items[key]||size!==data.length||crc32(data)!==zip.readUInt32LE(at+14))throw Error('Damaged gallery item.')
    items[key]=data
    at=start+size
  }
  if(!items['Booth.jpg']||!items['Photo-01.jpg']||zip.readUInt32LE(at)!==0x02014b50)throw Error('Invalid gallery.')
  return items
}
function picture(uri){
  const prefix='data:image/jpeg;base64,'
  if(typeof uri!=='string'||!uri.startsWith(prefix)||uri.length>14e6)throw Error('Invalid individual picture.')
  return Buffer.from(uri.slice(prefix.length),'base64')
}
function clips({gif,video,format}){
  if(!['mp4','webm'].includes(format)||!(gif instanceof Uint8Array)||!(video instanceof Uint8Array))throw Error('Invalid clips.')
  return {'Loop.gif':Buffer.from(gif),['Video.'+format]:Buffer.from(video)}
}
function build(primary,ext,album){
  const {stills}=album
  if(!Array.isArray(stills)||stills.length<1||stills.length>6)throw Error('Invalid shot count.')
  const items={}
  if(ext==='gif')items['Loop.gif']=primary
  else if(ext!=='jpg')items['Video.'+ext]=primary
  items['Booth.jpg']=ext==='jpg'?primary:picture(album.booth)
  stills.forEach((s,i)=>{items['Photo-0'+(i+1)+'.jpg']=picture(s)})
  if(ext==='jpg'&&album.live){
    const {gifs,video,format,loop}=album.live
    if(!Array.isArray(gifs)||gifs.length!==stills.length||!['mp4','webm'].includes(format)||
      !(video instanceof Uint8Array)||!gifs.every(g=>g instanceof Uint8Array))throw Error('Invalid live album.')
    gifs.forEach((g,i)=>{items['Live-0'+(i+1)+'.gif']=Buffer.from(g)})
    items['Video.'+format]=Buffer.from(video)
    if(loop!==undefined){
      if(![3,4,6].includes(stills.length)||!(loop instanceof Uint8Array))throw Error('Invalid layout animation.')
      const bytes=Buffer.from(loop)
      validate('Loop.gif',bytes)
      const w=bytes.readUInt16LE(6),h=bytes.readUInt16LE(8)
      if(!w||h!==(stills.length===3?w*3:w*2/3))throw Error('Invalid layout shape.')
      items['Loop.gif']=bytes
    }
  }
  if(ext!=='jpg')Object.assign(items,clips(ext==='gif'?{gif:primary,video:album.video,format:album.format}:{gif:album.gif,video:primary,format:ext}))
  return pack(items)
}
module.exports={build,pack,unpack,clips}
