'use strict'
const $ = id => document.getElementById(id)
const all = query => [...document.querySelectorAll(query)]
const call = (name,value) => window.flashbox.call(name,value)
const paths = {
  lock:'M7 10V7a5 5 0 0 1 10 0v3 M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z M12 14v3',
  erase:'M9 5h11q2 0 2 2v10q0 2-2 2H9l-7-7Z M12 9l6 6 M18 9l-6 6',
  sticker:'M20 14H16Q13 14 13 17V21M13 21H7Q3 21 3 17V7Q3 3 7 3H17Q21 3 21 7V13L13 21ZM8 8v1m6-1v1M8 12q2 3 5 0',
  layout:'M3 3h18v18H3zM11 3v18M11 12h10',
  trash:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',
  copy:'M9 9h12v12H9zM15 6V3H3v12h3',
  play:'M7 4L20 12 7 20Z',
  qr:'M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 15h2v2h-2z M21 15v2 M21 21h-3 M14 21h-1 M12 12h-1 M3 12h3 M12 3v4',
  wallet:'M3 7a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z M3 9h18 M16 14h2',
  movie:'M3 5h12v14H3z M15 10l6-4v12l-6-4',
  gif:'M3 11a9 9 0 0 1 16-4l2 2m0-5v5h-5M21 13a9 9 0 0 1-16 4l-2-2m0 5v-5h5 M10 9l5 3-5 3Z',
  gallery:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M4 17l5-5 5 5 3-3 4 4 M17 8a1.6 1.6 0 1 1-3.2 0A1.6 1.6 0 1 1 17 8Z',
  settings:'M10 2h4l.7 2.5 2 .9 2.4-1.2 2.3 3.7-2 1.9.3 2.3-.3 2.1 2 1.9-2.3 3.7-2.5-1.2-1.9.9L14 22h-4l-.7-2.5-2-.9-2.4 1.2-2.3-3.7 2-1.9L4.3 12l.3-2.2-2-1.9 2.3-3.7 2.4 1.2 2-.9L10 2Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
  full:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  exit:'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  arrow:'M3 12h17m-7-7 7 7-7 7',back:'M21 12H4m7-7-7 7 7 7',
  camera:'M4 6.5h3L9 3.7h6l2 2.8h3q2 0 2 2V18q0 2-2 2H4q-2 0-2-2V8.5q0-2 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  timer:'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM10 2h4M12 10v4l2 1.5M18 8l2-2',
  off:'M2 2l20 20M10 4h5l2 3h3q2 0 2 2v8M17 20H4q-2 0-2-2V9q0-2 2-2h2M9 11a4 4 0 0 0 5 5',
  mirror:'M12 3v3m0 4v4m0 4v3M8 5 2 19h6V5Zm8 0 6 14h-6V5Z',
  save:'M12 3v12M6 9l6 6 6-6M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  again:'M3 4v6h6M3.5 10A8.6 8.6 0 1 1 5 17',
  print:'M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5q0-2 2-2h16q2 0 2 2v5q0 2-2 2h-2M6 14h12v7H6zM17 11h1',
  folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V6ZM3 10h18',
  x:'M5 5l14 14M19 5 5 19',
  upload:'M12 16V3M6 9l6-6 6 6M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  check:'M5 12l5 5L20 6'
}
function icon(id) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('class','ico')
  svg.setAttribute('aria-hidden','true')
  const path = document.createElementNS(svg.namespaceURI,'path')
  path.setAttribute('d',paths[id]); svg.append(path)
  return svg
}
all('[data-icon]').forEach(el=>el.prepend(icon(el.dataset.icon)))
all('[data-close]').forEach(el=>el.onclick=()=>el.closest('dialog').close())
function label(el,id,text='') { el.replaceChildren(icon(id),text) }
function button(text,action,cls='') {
  const b=document.createElement('button')
  b.type='button'; b.textContent=text; b.className=cls; b.onclick=action
  return b
}
let toastTimer
function toast(text) {
  const el=$('toast')
  const top=all('dialog[open]').at(-1) || $('app')
  top.append(el)
  el.textContent=text; el.hidden=false
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>el.hidden=true,4000)
}
function showError(err) {
  console.error(err)
  toast(String(err.message || err).replace(/^.*?Error: /,''))
}
window.addEventListener('unhandledrejection',e=>showError(e.reason))
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
