'use strict'
// Stay locked if the main process cannot provide the profile during startup.
let pinAccess={unavailable:true,kiosk:false},operatorActive=false
let operatorActivity=0,operatorTouch=0,pinActivity=0,pinBusy=false,pinRetry=0
let pinTarget='',pinStep='',digits='',firstPin='',currentPin=''
const pinDialog=$('operator')
const pinSteps={
  setup:['Create operator PIN','Choose six digits to protect this booth. Fullscreen will start after you confirm.'],
  confirm:['Confirm your PIN','Enter the same six digits again.'],
  verify:['Operator access','Enter your six-digit PIN.'],
  current:['Change operator PIN','Enter your current six-digit PIN.'],
  replace:['Choose a new PIN','Enter six digits for this booth.'],
  menu:['Operator controls','Choose a tool or return to the booth.'],
  unavailable:['Access unavailable','Flashbox could not read the operator profile. Check the user account and its files.']
}
function drawDigits(){
  Array.from($('pinDots').children).forEach((dot,i)=>dot.classList.toggle('filled',i<digits.length))
  $('pinDots').setAttribute('aria-label',digits.length+' of 6 digits entered')
}
function pinScreen(step,message=''){
  pinStep=step
  digits=''
  drawDigits()
  $('pinTitle').textContent=pinSteps[step][0]
  $('pinHint').textContent=pinSteps[step][1]
  $('pinStatus').textContent=message
  $('pinCancel').hidden=pinAccess.setup||pinAccess.unavailable
  $('pinEntry').hidden=step==='menu'||step==='unavailable'
  $('operatorMenu').hidden=step!=='menu'
  pinActivity=Date.now()
  if(!pinDialog.open)pinDialog.showModal()
  if(step==='menu')$('opGallery').focus()
}
function requirePin(target){
  if(pinAccess===null)return target==='settings'?settings():target==='gallery'?gallery():setFull(!fullscreen)
  if(pinDialog.open||pinBusy||previewing||page!=='home')return
  pinTarget=target
  pinScreen(pinAccess.unavailable?'unavailable':pinAccess.setup?'setup':target==='change'?'current':'verify')
  showRetry()
}
function clearPin(){
  digits=firstPin=currentPin=pinStep=pinTarget=''
  drawDigits()
  pinDialog.close()
}
function endOperator(){
  if(!pinAccess)return
  if(pinDialog.open)clearPin()
  if(operatorActive){
    operatorActive=false
    call('operator',{action:'lock'})
    $('galleryGrid').replaceChildren()
    galleryTicket++
  }
  guest=config.guest=pinAccess.kiosk
}
function cancelPin(){
  if(pinBusy||pinAccess.setup||pinAccess.unavailable)return
  if(pinStep==='menu')endOperator()
  else clearPin()
}
function showRetry(){
  if(!pinRetry||!pinDialog.open)return
  const left=Math.ceil((pinRetry-Date.now())/1000)
  if(left<=0){pinRetry=0;$('pinStatus').textContent='';return}
  $('pinStatus').textContent='Too many attempts. Try again in '+left+'s.'
}
async function chooseKiosk(enabled){
  pinAccess=await call('operator',{action:'kiosk',enabled})
  guest=config.guest=fullscreen=pinAccess.kiosk
}
async function operatorTool(target){
  if(!operatorActive)return
  if(target==='menu'){pinScreen('menu');return}
  clearPin()
  if(target==='fullscreen'||target==='window'){
    try{await chooseKiosk(target==='fullscreen')}
    finally{goHome()}
    return
  }
  guest=false
  if(target==='bypass'){openBypassDialog();return}
  if(target==='settings')settings()
  if(target==='gallery')await gallery()
}
async function pinKey(key){
  if(pinBusy||!pinDialog.open||$('pinEntry').hidden||pinRetry>Date.now())return
  if(key==='clear')digits=''
  else if(key==='erase')digits=digits.slice(0,-1)
  else if(/^\d$/.test(key))digits+=key
  else return
  pinActivity=Date.now()
  $('pinStatus').textContent=''
  drawDigits()
  if(digits.length!==6)return
  if(pinStep==='current'){currentPin=digits;pinScreen('replace');return}
  if(pinStep==='setup'||pinStep==='replace'){firstPin=digits;pinScreen('confirm');return}
  if(pinStep==='confirm'&&digits!==firstPin){
    firstPin=''
    pinScreen(pinAccess.setup?'setup':'replace','PINs didn’t match. Try again.')
    return
  }
  pinBusy=true
  try{
    const action=pinAccess.setup?'create':pinTarget==='change'?'change':'verify'
    const response=await call('operator',{action,pin:currentPin||digits,newPin:firstPin})
    digits=firstPin=currentPin=''
    if(!pinDialog.open)return
    if(response.incorrect){
      if(response.wait){
        pinRetry=Date.now()+response.wait
        if(operatorActive){returnToBooth();return}
      }
      pinScreen(action==='change'?'current':'verify','Incorrect PIN. Try again.')
      showRetry()
      return
    }
    pinAccess=response
    if(action==='create'){
      fullscreen=pinAccess.kiosk
      goHome()
      toast('PIN saved. Tap the lock for operator controls.')
    }else if(action==='change'){
      clearPin()
      toast('Operator PIN changed')
    }else{
      operatorActive=true
      operatorActivity=operatorTouch=Date.now()
      await operatorTool(pinTarget)
    }
  }catch(e){
    firstPin=currentPin=''
    if(!pinDialog.open||operatorActive){returnToBooth();toast('Could not open operator controls. Try again.')}
    else pinScreen(pinAccess.setup?'setup':'verify','Could not check or save the PIN. Try again.')
  }finally{pinBusy=false}
}
function returnToBooth(){
  if(previewing)$('endPreview').click()
  all('dialog[open]').forEach(d=>d.close())
  clearPin()
  goHome()
}
for(let n=0;n<6;n++)$('pinDots').append(document.createElement('span'))
for(const key of ['1','2','3','4','5','6','7','8','9','clear','0','erase']){
  const b=button(key==='clear'?'Clear':key,()=>pinKey(key),key.length>1?'pinEdit':'')
  if(key==='erase'){label(b,'erase');b.setAttribute('aria-label','Delete digit')}
  $('pinPad').append(b)
}
pinDialog.oncancel=e=>{e.preventDefault();cancelPin()}
pinDialog.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();cancelPin();return}
  if(/^\d$/.test(e.key)||e.key==='Backspace'||e.key==='Delete'){
    e.preventDefault()
    if(!e.repeat)pinKey(e.key==='Backspace'?'erase':e.key==='Delete'?'clear':e.key)
  }
}
$('pinCancel').onclick=$('opReturn').onclick=cancelPin
$('operatorBtn').onclick=()=>requirePin('menu')
$('changePin').onclick=()=>requirePin('change')
$('opGallery').onclick=()=>operatorTool('gallery')
$('opSettings').onclick=()=>operatorTool('settings')
$('opBypass').onclick=()=>operatorTool('bypass')
$('opWindow').onclick=()=>operatorTool('window')
for(const event of ['pointerdown','keydown','input','wheel'])window.addEventListener(event,()=>{
  if(!operatorActive)return
  const now=Date.now()
  if(now-operatorActivity>=pinAccess.idleMs){returnToBooth();return}
  operatorActivity=now
  if(now-operatorTouch>1000&&!pinBusy){
    operatorTouch=now
    call('operator',{action:'touch'}).catch(()=>{if(operatorActive)returnToBooth()})
  }
},true)
function operatorIdle(){
  if(!pinAccess)return
  showRetry()
  if(pinBusy)return
  if(operatorActive&&Date.now()-operatorActivity>=pinAccess.idleMs)returnToBooth()
  else if(pinDialog.open&&pinStep!=='menu'&&Date.now()-pinActivity>=30000){
    if(pinAccess.setup){firstPin='';pinScreen('setup')}
    else cancelPin()
  }
}
setInterval(operatorIdle,1000)
