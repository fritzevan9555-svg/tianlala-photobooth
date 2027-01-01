'use strict'
let payState={enabled:false,paired:false,customPairing:false,configured:false,env:'unconfigured',prices:{digital:5000,print:25000},maxCopies:5,checkoutTimeoutMs:300000}
let paidSession=null
let payPollTimer=null,payCountdownTimer=null,payTicket=0,payCurrentRef='',payExpiresAt=0,payPolling=false,payPendingPlan=null
let bypassDelivery='print',bypassCopies=1,bypassSource='comp',bypassSubmitting=false
let printerStopped=false,offlineRetry=null,paymentCheck=null

const paymentsActive=()=>!!payState.enabled
const payPrices=()=>payState.prices||{digital:5000,print:25000}
const formatRupiah=amount=>'Rp'+Number(amount||0).toLocaleString('id-ID')
const formatCountdown=ms=>{
  const total=Math.max(0,Math.ceil(ms/1000))
  return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0')
}

function updatePriceLabels(){
  const p=payPrices()
  const show=paymentsActive()
  if($('printPrice')){$('printPrice').textContent=formatRupiah(p.print)+' / sheet';$('printPrice').hidden=!show}
  if($('digitalPrice')){$('digitalPrice').textContent=formatRupiah(p.digital);$('digitalPrice').hidden=!show}
  if($('navPayBadge')){
    $('navPayBadge').textContent=show?'On':'Off'
    $('navPayBadge').classList.toggle('on',show)
  }
}

async function refreshPayInfo(cached=false){
  try{
    const info=await call('payInfo',{cached})
    if(info&&typeof info==='object')payState={...payState,...info}
  }catch{}
  updatePriceLabels()
  return payState
}

function stopPayTimers(){
  payTicket++
  printerStopped=false
  clearTimeout(offlineRetry);offlineRetry=null
  clearInterval(payPollTimer);payPollTimer=null
  clearInterval(payCountdownTimer);payCountdownTimer=null
  payPolling=false
  paymentCheck=null
}

function setPayStatus(text,cls=''){
  const el=$('payStatus')
  el.textContent=text
  el.className=cls
}

function unlockPaidSession(info){
  paidSession={
    referenceId:info.referenceId,
    fluxpayId:info.fluxpayId||null,
    delivery:info.delivery,
    copies:info.copies,
    printer:info.printer||'',
    source:info.source||'qris'
  }
  selectedCopies=info.copies
  delivery=info.delivery
  lastActive=Date.now()
  if(config.fixed)pickFrame()
  else paintHome(config,true)
}

function finishPaidUnlock(data){
  const printer=payPendingPlan?.printer
  stopPayTimers()
  payCurrentRef=''
  $('payCancelBtn').disabled=true
  $('payRetryBtn').hidden=true
  $('payStaffBtn').disabled=true
  setPayStatus('Payment confirmed! Starting your session…','paid')
  setTimeout(()=>{
    if($('payment').open)$('payment').close()
    $('payCancelBtn').disabled=false
    $('payStaffBtn').disabled=false
    unlockPaidSession({...data,printer,source:'qris'})
  },850)
}

function updatePayCountdown(){
  const left=payExpiresAt-Date.now()
  $('payCountdown').textContent=formatCountdown(left)
  if(left<=0&&payCurrentRef){
    cancelPaymentCheckout(true)
  }
}

async function pollPaymentOnce(ticket,ref){
  if(ticket!==payTicket||payPolling||!$('payment').open)return
  payPolling=true
  try{
    paymentCheck=call('payCheck',ref)
    const data=await paymentCheck
    if(ticket!==payTicket||!$('payment').open)return
    if(data.status==='paid'){
      finishPaidUnlock(data)
    }else if(['expired','cancelled','failed'].includes(data.status)){
      stopPayTimers()
      payCurrentRef=''
      $('payQrBox').hidden=true
      $('payRetryBtn').hidden=false
      setPayStatus(data.status==='expired'?'QR code expired. Tap Try again for a new code.':'Payment was canceled. Tap Try again to restart.','error')
    }else if(data.status==='paid_late'){
      stopPayTimers()
      payCurrentRef=''
      $('payQrBox').hidden=true
      setPayStatus('Payment received after timeout. Please show staff your reference: '+ref,'paid')
    }
  }catch{
    if(ticket===payTicket&&$('payment').open)setPayStatus('Checking connection… keep this screen open.')
  }finally{
    if(ticket===payTicket){payPolling=false;paymentCheck=null}
  }
}

// Hide the code immediately, even when a bank status request is running.
// Wait for a definitive response before allowing another payment.
async function stopOfflineCheckout(){
  if(printerStopped||!payCurrentRef||payPendingPlan?.delivery!=='print')return
  const ref=payCurrentRef,inFlight=paymentCheck
  stopPayTimers()
  printerStopped=true
  const ticket=payTicket
  $('payQrBox').hidden=true
  $('payQrImg').removeAttribute('src')
  $('payCancelBtn').disabled=$('payStaffBtn').disabled=true
  $('payRetryBtn').hidden=true
  setPayStatus('Printer error. Checking payment… Please do not pay again.','error')
  const resolve=async()=>{
    if(ticket!==payTicket||!$('payment').open)return
    const data=await call('payCancel',ref).catch(()=>null)
    if(ticket!==payTicket||!$('payment').open)return
    if(data?.status==='paid')return finishPaidUnlock(data)
    if(['cancelled','expired','failed','paid_late'].includes(data?.status)){
      stopPayTimers()
      payCurrentRef=''
      $('payCancelBtn').disabled=$('payStaffBtn').disabled=false
      if(data.status==='paid_late'){
        setPayStatus('Printer error. Payment received late. Show staff your reference: '+ref,'paid')
        return
      }
      $('payment').close()
      toast(printErrorMessage())
      return
    }
    setPayStatus('Printer error. Payment status unknown. Please ask staff and do not pay again.','error')
    offlineRetry=setTimeout(resolve,5000)
  }
  const status=await inFlight?.catch(()=>null)
  if(ticket!==payTicket||!$('payment').open)return
  if(status?.status==='paid')return finishPaidUnlock(status)
  await resolve()
}

async function openPaymentCheckout(kind,copies){
  const attempt=payTicket
  if(!config.sampleMode){
    if(cameraFailStreak>=3){
      toast('Camera is temporarily unavailable — please ask staff. No payment was taken.')
      return
    }
    const devs=await navigator.mediaDevices?.enumerateDevices?.().catch(()=>[])
    const cams=(devs||[]).filter(d=>d.kind==='videoinput'&&d.deviceId)
    if(!cams.length){
      toast('No camera detected — please ask staff. No payment was taken.')
      return
    }
    if(config.devices){
      const primary=await resolveCameraDevice(config.devices,config.deviceLabel)
      const primaryOk=cams.some(c=>c.deviceId===primary)
      let backupOk=false
      if(!primaryOk&&config.backupDevices){
        const backup=await resolveCameraDevice(config.backupDevices,config.backupDeviceLabel)
        backupOk=cams.some(c=>c.deviceId===backup)
      }
      if(!primaryOk&&!backupOk){
        toast('Camera is disconnected — please ask staff. No payment was taken.')
        return
      }
    }
  }
  if(attempt!==payTicket||paidSession||page!=='home')return
  if(kind==='print'){
    if(!printAvailable()){toast(printErrorMessage());return}
    payPendingPlan={delivery:kind,copies,printer:salePrinter}
  }else{
    payPendingPlan={delivery:kind,copies:1,printer:''}
  }
  stopPayTimers()
  const ticket=payTicket
  payCurrentRef=''
  const total=kind==='digital'?payPrices().digital:payPrices().print*copies
  $('payPlan').textContent=kind==='digital'?'Digital only':'Print + QR · '+copies+' cop'+(copies===1?'y':'ies')
  $('payAmount').textContent=formatRupiah(total)
  $('payFeeNote').hidden=true
  $('paySandbox').hidden=true
  $('payQrBox').hidden=true
  $('payQrImg').removeAttribute('src')
  $('payCountdown').textContent='05:00'
  $('payRef').textContent=''
  $('payRetryBtn').hidden=true
  $('payCancelBtn').disabled=false
  $('payStaffBtn').disabled=false
  setPayStatus('Generating QRIS code…')
  if(!$('payment').open)$('payment').showModal()
  try{
    const data=await call('payStart',payPendingPlan)
    if(ticket!==payTicket||!$('payment').open){
      if(data.referenceId&&data.status==='pending')call('payCancel',data.referenceId).catch(()=>{})
      return
    }
    if(data.status==='paid'){finishPaidUnlock(data);return}
    payCurrentRef=data.referenceId
    $('payRef').textContent=data.referenceId
    if(kind==='print'){
      // QR creation may take seconds. Recheck the actual destination before
      // showing a scannable code, even if a background poll was successful.
      const result=await call('printReady',{printer:payPendingPlan.printer,copies,quick:true}).catch(()=>null)
      if(ticket!==payTicket||!$('payment').open)return
      if(!result?.ready||!printAvailable()||salePrinter!==payPendingPlan.printer){
        setPrintStatus(result?.busy?'busy':'error','',result?.fault||(result?.busy?'busy':''))
        return
      }
    }
    payExpiresAt=data.boothExpiresAt||(Date.now()+(payState.checkoutTimeoutMs||300000))
    const shown=data.totalPayment??data.amount
    $('payAmount').textContent=formatRupiah(shown)
    $('payFeeNote').hidden=!(data.feeBearer==='customer'&&shown>data.amount)
    $('payFeeNote').textContent='Includes '+formatRupiah(shown-data.amount)+' QRIS fee'
    $('paySandbox').hidden=data.env!=='sandbox'
    $('payQrImg').src=data.qr
    $('payQrBox').hidden=false
    setPayStatus('Scan with any QRIS banking app or e-wallet.')
    updatePayCountdown()
    payCountdownTimer=setInterval(updatePayCountdown,500)
    payPollTimer=setInterval(()=>pollPaymentOnce(ticket,payCurrentRef),3500)
  }catch(e){
    if(ticket!==payTicket||!$('payment').open)return
    if(kind==='print'&&/Printer error\./i.test(e.message)){
      const fault=printFaultKind(e.message)
      setPrintStatus(fault==='busy'?'busy':'error','',fault)
      $('payment').close()
      toast(printErrorMessage(fault))
      return
    }
    $('payRetryBtn').hidden=false
    setPayStatus(String(e.message||e).replace(/^.*?Error: /,''),'error')
  }
}

async function cancelPaymentCheckout(expired=false,afterClose=null){
  if(printerStopped)return
  const ref=payCurrentRef
  stopPayTimers()
  payCurrentRef=''
  if(ref){
    $('payCancelBtn').disabled=true
    setPayStatus(expired?'Payment timed out. Checking status…':'Canceling payment…')
    try{
      const res=await call('payCancel',ref)
      if(res?.status==='paid'){
        $('payCancelBtn').disabled=false
        finishPaidUnlock(res)
        return
      }
    }catch{}
    $('payCancelBtn').disabled=false
  }
  if(expired){
    $('payQrBox').hidden=true
    $('payRetryBtn').hidden=false
    setPayStatus('QR code expired. Tap Try again for a new code.','error')
    return
  }
  if($('payment').open)$('payment').close()
  if(afterClose)afterClose()
}

$('payCancelBtn').onclick=()=>cancelPaymentCheckout(false)
$('payRetryBtn').onclick=()=>{if(payPendingPlan)openPaymentCheckout(payPendingPlan.delivery,payPendingPlan.copies)}
$('payStaffBtn').onclick=()=>cancelPaymentCheckout(false,()=>requirePin('bypass'))
$('payment').oncancel=e=>{e.preventDefault();if(!$('payCancelBtn').disabled)cancelPaymentCheckout(false)}
$('payment').onclose=()=>{if(payCurrentRef){const ref=payCurrentRef;stopPayTimers();payCurrentRef='';call('payCancel',ref).catch(()=>{})}}

function paintBypass(){
  paintPrinter()
  for(const b of all('#bypassDelivery button'))b.setAttribute('aria-pressed',String(b.dataset.delivery===bypassDelivery))
  for(const b of all('#bypassSource button'))b.setAttribute('aria-pressed',String(b.dataset.source===bypassSource))
  $('bypassCopyWrap').hidden=bypassDelivery!=='print'
  const list=$('bypassCopies')
  if(!list.children.length){
    for(let n=1;n<=5;n++){
      const b=button(String(n),()=>{bypassCopies=n;paintBypass()})
      b.dataset.copies=String(n)
      list.append(b)
    }
  }
  for(const b of list.children)b.setAttribute('aria-pressed',String(Number(b.dataset.copies)===bypassCopies))
  const amt=bypassSource==='cash'?(bypassDelivery==='digital'?payPrices().digital:payPrices().print*bypassCopies):0
  $('bypassConfirm').textContent=bypassSource==='cash'?'Start cash session · '+formatRupiah(amt):'Start free session'
}
function openBypassDialog(){
  bypassDelivery=printAvailable()?'print':'digital'
  bypassCopies=1
  bypassSource='comp'
  $('bypass').showModal()
  paintBypass()
}
all('#bypassDelivery button').forEach(b=>b.onclick=()=>{if(!b.disabled){bypassDelivery=b.dataset.delivery;paintBypass()}})
all('#bypassSource button').forEach(b=>b.onclick=()=>{bypassSource=b.dataset.source;paintBypass()})
$('bypassCancel').onclick=()=>{endOperator();$('bypass').close()}
$('bypass').oncancel=e=>{e.preventDefault();$('bypassCancel').click()}
$('bypassConfirm').onclick=async()=>{
  if(bypassSubmitting||bypassDelivery==='print'&&!printAvailable())return
  bypassSubmitting=true
  $('bypassConfirm').disabled=true
  try{
    const printer=salePrinter
    const info=await call('payBypass',{delivery:bypassDelivery,printer,copies:bypassDelivery==='digital'?1:bypassCopies,source:bypassSource})
    $('bypass').close()
    operatorActive=false
    guest=config.guest=!!pinAccess?.kiosk
    unlockPaidSession({...info,printer})
    toast(info.source==='cash'?'Cash session started':'Free session started')
  }catch(e){
    if(/Printer error\./i.test(e.message)){
      const fault=printFaultKind(e.message)
      setPrintStatus(fault==='busy'?'busy':'error','',fault)
    }
    showError(e)
  }finally{bypassSubmitting=false;paintPrinter()}
}

function renderPaySettingsState(){
  $('payEnabled').checked=!!payState.enabled
  const badge=$('payEnvBadge')
  const mode=payState.configured?payState.env:'unconfigured'
  badge.textContent=mode==='live'?'Live':mode==='sandbox'?'Sandbox':'Not configured'
  badge.className='pay-pill '+(mode==='live'?'live':mode==='sandbox'?'sandbox':'off')
  $('payPriceSummary').textContent='Digital only: '+formatRupiah(payPrices().digital)+' · Print + QR: '+formatRupiah(payPrices().print)+' / sheet (1–'+payState.maxCopies+' copies)'
  $('payConnState').textContent=payState.customPairing
    ?'Using a dedicated payment connection override.'
    :payState.paired
      ?'Connected automatically via booth mobile-data setup (plug-and-play).'
      :'Not paired yet. Mobile-data setup activates automatically once connected online.'
  $('payUnpairBtn').hidden=!payState.customPairing
}

function renderRecentPayments(items,remoteError){
  const host=$('payRecentList')
  host.replaceChildren()
  $('payRecentNote').textContent=remoteError?'Cloud log unavailable ('+remoteError+'). Showing local entries.':''
  if(!items?.length){
    const empty=document.createElement('p');empty.className='hint';empty.textContent='No payment records yet.'
    host.append(empty);return
  }
  for(const item of items){
    const row=document.createElement('div');row.className='pay-row'
    const main=document.createElement('div')
    const title=document.createElement('strong');title.textContent=item.fluxpayId||item.referenceId
    const sub=document.createElement('small');sub.textContent=new Date(item.createdAt||Date.now()).toLocaleString()+' · '+item.referenceId
    main.append(title,sub)
    const plan=document.createElement('div')
    plan.textContent=item.delivery==='digital'?'Digital only':'Print ×'+item.copies
    const amt=document.createElement('strong')
    amt.textContent=item.source==='comp'?'Free':formatRupiah(item.totalPayment??item.amount)
    const pill=document.createElement('span')
    pill.className='pay-pill '+String(item.status||'pending').replace(/[^a-z0-9_]/gi,'')
    pill.textContent=String(item.status||'pending').replaceAll('_',' ')
    row.append(main,plan,amt,pill)
    host.append(row)
  }
}

async function paymentSettingsTab(){
  await refreshPayInfo(false)
  renderPaySettingsState()
  try{
    const {items,remoteError}=await call('payRecent')
    renderRecentPayments(items,remoteError)
  }catch(e){
    renderRecentPayments([],String(e.message||e).replace(/^.*?Error: /,''))
  }
}

$('payEnabled').onchange=async e=>{
  const next=e.target.checked
  if(next&&draft.shareMode==='off'){
    e.target.checked=false
    activateTab('sharingTab')
    $('shareMode').focus()
    toast('Choose a QR sharing mode before turning on payments.')
    return
  }
  $('payEnabled').disabled=true
  try{
    payState={...payState,...await call('paySetEnabled',next)}
    renderPaySettingsState()
    updatePriceLabels()
    toast(next?'QRIS payments enabled':'QRIS payments turned off')
  }catch(err){
    e.target.checked=!next
    showError(err)
  }finally{$('payEnabled').disabled=false}
}

$('payTestBtn').onclick=async()=>{
  $('payTestBtn').disabled=true
  try{
    payState={...payState,...await call('payTest')}
    renderPaySettingsState()
    const {items,remoteError}=await call('payRecent')
    renderRecentPayments(items,remoteError)
    toast(payState.configured?'Connected · FluxPay '+payState.env.toUpperCase():'Connected to Worker, but FluxPay secrets are not set yet.')
  }catch(err){showError(err)}
  finally{$('payTestBtn').disabled=false}
}

$('payPairBtn').onclick=async()=>{
  $('payPairBtn').disabled=true
  try{payState={...payState,...await call('payPair')};renderPaySettingsState();toast('Payment connection updated')}
  catch(err){showError(err)}
  finally{$('payPairBtn').disabled=false}
}
$('payUnpairBtn').onclick=async()=>{
  $('payUnpairBtn').disabled=true
  try{payState={...payState,...await call('payUnpair')};renderPaySettingsState()}
  catch(err){showError(err)}
  finally{$('payUnpairBtn').disabled=false}
}
$('payCopyWebhook').onclick=async()=>{
  const url=$('payWebhookUrl').textContent.trim()
  try{
    await navigator.clipboard.writeText(url)
    toast('Webhook URL copied')
  }catch{
    const range=document.createRange();range.selectNodeContents($('payWebhookUrl'))
    const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range)
    toast('Selected URL — press Copy')
  }
}
