'use strict'
// Run inside the sandboxed renderer, away from the UI and print queue.
self.exports={}
importScripts('../vendor/gifenc.js')

async function pixelsAt(photos,width,height){
  const canvas=new OffscreenCanvas(width,height)
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  ctx.imageSmoothingQuality='high'
  const frames=[]
  for(const photo of photos){
    const bytes=Uint8Array.fromBase64(photo.slice('data:image/jpeg;base64,'.length))
    const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
    try{ctx.drawImage(image,0,0,width,height)}
    finally{image.close()}
    frames.push(ctx.getImageData(0,0,width,height).data)
  }
  return frames
}

function loopPalette(frames){
  // Bound the quantizer's quadratic cost. Sample across the entire loop so
  // identical areas keep their colors when the foreground moves.
  const perFrame=Math.floor(7200/frames.length)
  const samples=new Uint8ClampedArray(frames.length*perFrame*4)
  let at=0,seed=17
  for(const frame of frames){
    const stride=frame.length/(4*perFrame)
    for(let i=0;i<perFrame;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      const p=Math.floor((i+seed/4294967296)*stride)*4
      samples.set(frame.subarray(p,p+4),at)
      at+=4
    }
  }
  return self.exports.quantize(samples,255,{format:'rgb565',useSqrt:false})
}

// A small, fixed ordered dither breaks up bands in soft lighting. Apply
// the same offset to all three channels so gray areas stay neutral.
const dither=[-3,0,-2,1, 2,-1,3,0, -2,1,-3,0, 3,0,2,-1]
function encode(frames,width,height){
  const colors=loopPalette(frames)
  const transparentIndex=colors.length
  const palette=[...colors,[0,0,0]]
  const gif=self.exports.GIFEncoder()
  // A finer lookup than the palette generator's bins preserves small tone
  // differences. Use the same lookup for every frame to avoid shimmer.
  const cache=new Uint8Array(1<<19)
  const indices=new Uint8Array(width*height)
  const last=new Uint8Array(indices.length)
  const reference=new Uint8ClampedArray(frames[0].length)
  for(let n=0;n<frames.length;n++){
    const rgb=frames[n]
    for(let i=0,p=0;i<indices.length;i++,p+=4){
      const r=rgb[p],g=rgb[p+1],b=rgb[p+2]
      // Compare to the last pixel actually emitted. Tiny sensor variations
      // can reuse it, but a gradual change cannot accumulate into a trail.
      if(n&&Math.abs(reference[p]-r)<=4&&Math.abs(reference[p+1]-g)<=4&&Math.abs(reference[p+2]-b)<=4){
        indices[i]=transparentIndex
        continue
      }
      const offset=dither[(((i/width)&3)<<2)|(i&3)]
      const red=Math.max(0,Math.min(255,r+offset))
      const green=Math.max(0,Math.min(255,g+offset))
      const blue=Math.max(0,Math.min(255,b+offset))
      const key=((red>>2)<<13)|((green>>1)<<6)|(blue>>2)
      let match=cache[key]-1
      if(match<0){
        let best=Infinity
        for(let c=0;c<colors.length;c++){
          const entry=colors[c],dr=red-entry[0],dg=green-entry[1],db=blue-entry[2]
          const d=3*dr*dr+5*dg*dg+2*db*db
          if(d<best){best=d;match=c}
        }
        cache[key]=match+1
      }
      if(n&&match===last[i]){indices[i]=transparentIndex;continue}
      reference[p]=r;reference[p+1]=g;reference[p+2]=b
      indices[i]=last[i]=match
    }
    gif.writeFrame(indices,width,height,{palette:n?null:palette,delay:100,repeat:0,
      transparent:n>0,transparentIndex,dispose:1})
  }
  gif.finish()
  return gif.bytes()
}

self.onmessage=async({data:{photos,width,maxBytes,shape}})=>{
  try{
    if(![15,30].includes(photos.length)||!(maxBytes>0))throw Error('Invalid GIF input.')
    // Keep integer pixel dimensions through every size adjustment.
    const grid=shape==='grid',portrait=shape==='portrait'
    const minWidth=grid?288:portrait?192:320
    const step=grid?24:16
    for(;;){
      const height=grid?width*2/3:portrait?width*3:width*9/16
      const bytes=encode(await pixelsAt(photos,width,height),width,height)
      if(bytes.length<=maxBytes){
        self.postMessage(bytes,[bytes.buffer])
        return
      }
      // Always resize from the original captures, never from a palettized GIF.
      if(width<=minWidth)throw Error('GIF exceeds the album budget.')
      width=Math.max(minWidth,step*Math.floor(width*Math.sqrt(maxBytes/bytes.length)*.94/step))
    }
  }catch(e){self.postMessage({error:e.message})}
}
