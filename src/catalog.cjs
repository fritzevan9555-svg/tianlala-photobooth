'use strict'
// Offline setup directions. Model names are searchable, not a device allow-list.
const catalog=[]
function add(type,brand,models,url,help) {
  for(const model of models.split('|'))catalog.push({type,model:brand+' '+model,help,url})
}
add('Camera','EMEET','SmartCam S600L','https://learn.microsoft.com/en-us/windows-hardware/drivers/stream/usb-video-class-driver-overview','Connect by USB, allow desktop camera access and select the camera. Windows supplies its UVC driver.')
const eos='https://www.usa.canon.com/digital-cameras/eos-webcam-utility/compatibility'
add('Camera','Canon EOS','R1|R5 Mark II|R6 Mark II|R6 Mark III|R8|R50|R50 V',eos,'Select USB webcam or UVC streaming on the camera. Connect a USB data cable, then refresh the list of video inputs.')
add('Camera','Canon','PowerShot V1|PowerShot V10',eos,'Use USB webcam mode. Look for the USB video device in the camera list.')
add('Camera','Canon EOS','R|R3|R5|R6|R7|R10|R100|Ra|RP|1D X Mark II|1D X Mark III|5D Mark IV|5DS|5DS R|6D|6D Mark II|7D Mark II|77D|80D|90D|Rebel SL2|Rebel SL3|Rebel T6|Rebel T6i|Rebel T6s|Rebel T7|Rebel T7i|Rebel T8i|Rebel T100|M200|M50|M50 Mark II|M6 Mark II',eos,'Check the Canon utility requirements. Connect via USB, close camera transfer apps and select the EOS Webcam Utility video input. A compatible HDMI capture device is another option.')
add('Camera','Canon PowerShot','SX70 HS|G5X Mark II|G7X Mark III',eos,'Check the Canon webcam utility page. Select its video input after setup.')
add('Camera','Nikon','Z 9|Z 8|Z 7II|Z 7|Z 6III|Z 6II|Z 6|Z 5|Z f|Z fc|Z 50|Z 30|D6|D5|D850|D810|D780|D750|D500|D7500|D7200|D5600|D5500|D5300|D3500','https://downloadcenter.nikonimglib.com/en/download/sw/220.html','Install Nikon Webcam Utility for a supported OS. Connect the camera by USB, close Nikon transfer and tethering programs, then choose Nikon Webcam Utility. Check the preview size before use.')
add('Camera','Sony','ZV-E1|ZV-E10M2|ZV-E10|ILCE-1M2|ILCE-1|ILCE-9M3|ILCE-9M2|ILCE-9|ILCE-7SM3|ILCE-7SM2|ILCE-7S|ILCE-7RM5|ILCE-7RM4A|ILCE-7RM4|ILCE-7RM3A|ILCE-7RM3|ILCE-7RM2|ILCE-7CR|ILCE-7CM2|ILCE-7C|ILCE-7M5|ILCE-7M4|ILCE-7M3|ILCE-7M2|ILCE-6700|ILCE-6600|ILCE-6500|ILCE-6400A|ILCE-6400|ILCE-6300|ILCE-6100A|ILCE-6100|ILCE-5100','https://support.d-imaging.sony.co.jp/app/webcam/en/download/','Try USB Streaming if available. Otherwise follow the Sony Imaging Edge Webcam setup for this camera, then choose its virtual camera.')
add('Printer','Canon SELPHY','CP1000','https://asia.canon/en/support/0100770207?model=SELPHY+CP1000','Canon lists Windows 10 for its v1.1 driver. On other versions check with Canon. Follow the installer’s USB prompts. Choose P borderless 100 × 148 mm and load matching paper.')
add('Printer','Canon SELPHY','CP1500','https://support.usa.canon.com/kb/s/article/ART180912','Use Windows Add a printer with the Mopria driver. Select postcard paper, portrait, and confirm the preview on a test sheet.')
for (const n of ['CP1200','CP1300']) add('Printer','Canon SELPHY',n,'https://www.usa.canon.com/support/p/selphy-'+n.toLowerCase(),'Check Canon support for your OS and connection. Add the Windows printer and set the driver to postcard paper.')
add('Printer','DNP','DS620A|DS820A|DS-RX1HS|QW410|DS40|DS80|DS80DX|DS-RX1','https://www.dnpphoto.com/downloads','Select the correct Windows driver and installed media. If supported, configure 4 × 6 and two-inch cuts in Printing Preferences for paired strips. Check the feed orientation and cut with one sheet.')
for (const n of ['CZ-01','CY-02','CX-02','CX-02S','CX-02W'])add('Printer','Citizen',n,'https://www.citizen-systems.com/en/support/drivers-and-tools/'+n.toLowerCase(),'Choose the Windows driver matching the printer. Verify supported paper and cutter settings with the media actually loaded, then test one sheet in portrait orientation.')
const {sources,groups}=require('./device-data.json')
const routes={
  webcam:'USB webcam',hdmi:'HDMI capture',usb:'USB streaming',utility:'Webcam utility',
  photo:'Photo printer',ink:'Inkjet'
}
const sourceNames={
  teams:'Microsoft Teams device list',uvc:'UVC device list',elgato:'Elgato Camera Check',
  mopria:'Mopria product list',guten:'Gutenprint model index',
  emeet:'EMEET',insta:'Insta360',logi:'Logitech',epson:'Epson Indonesia'
}
const support={
  Canon:'https://ij.start.canon/',
  Epson:'https://www.epson.co.id/Support/sl/s',
  HP:'https://support.hp.com/drivers/printers',
  Brother:'https://support.brother.com/',
  DNP:'https://www.dnpphoto.com/downloads',
  Citizen:'https://www.citizen-systems.com/en/support/drivers-and-tools/',
  Sony:'https://www.sony.com/electronics/support',
  HiTi:'https://www.hiti.com/',
  Fujifilm:'https://www.fujifilm.com/'
}
const notes={
  webcam:'Connect directly by USB. Enable camera access for desktop apps and choose the named video input. Test resolution and frame delivery. Older hardware can require a manufacturer driver.',
  hdmi:'Use clean HDMI and a compatible capture card. Select the card as the camera in Flashbox. Check for overlays, auto shutoff and continuous power before an event.',
  photo:'Check for a matching Windows driver and media kit. Select postcard or 4 × 6 paper and portrait. Confirm the crop and any strip cuts with one test sheet.',
  ink:'Check for a Windows driver, color printing and a 4 × 6 or postcard paper option. Select the matching photo paper type. Check printable margins and drying time before guest use.'
}
for(const entry of catalog) {
  entry.brand=entry.model.split(' ')[0]
  entry.route=routes[entry.type==='Printer'?'photo':entry.brand==='EMEET'?'webcam':/^(Select USB|Use USB webcam)/.test(entry.help)?'usb':'utility']
  entry.source=entry.brand==='EMEET'?'Microsoft UVC':entry.brand+' support'
}
for(const [kind,id,brand,models] of groups) {
  const type=['webcam','hdmi'].includes(kind)?'Camera':'Printer'
  const source=sourceNames[id]||'Canon setup'
  const url=id.startsWith('cn')?sources[id]:(type==='Printer'&&support[brand])||sources[id]
  const help=notes[kind]+(id==='guten'||id==='uvc'?' This index includes older devices and other operating systems. Verify Windows support separately.':'')
  for(const name of models)catalog.push({type,brand,model:brand+' '+name,route:routes[kind],help,source,url})
}
module.exports=catalog
