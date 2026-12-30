'use strict'
importScripts('../vendor/mp4-muxer.js')

// Encode captured frames with their original presentation times. No camera,
// mic or real-time playback is needed to make the combined silent video.
self.onmessage=async({data:{bursts,frameMs}})=>{
  let encoder
  try{
    const width=1280,height=720,framerate=1000/frameMs
    const config={codec:'avc1.42001f',width,height,framerate,bitrate:3200000,
      latencyMode:'realtime',avc:{format:'avc'}}
    if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('H.264 unavailable')
    const target=new Mp4Muxer.ArrayBufferTarget()
    const muxer=new Mp4Muxer.Muxer({target,video:{codec:'avc',width,height,frameRate:framerate},fastStart:'in-memory'})
    const canvas=new OffscreenCanvas(width,height)
    const g=canvas.getContext('2d',{alpha:false})
    let sent=0,written=0,failure
    encoder=new VideoEncoder({
      output(chunk,metadata){
        try{muxer.addVideoChunk(chunk,metadata);written++}catch(e){failure=e}
      },
      error(e){failure=e}
    })
    encoder.configure(config)
    for(const burst of bursts){
      for(let i=0;i<burst.length;i++){
        if(failure)throw failure
        const bytes=Uint8Array.fromBase64(burst[i].slice('data:image/jpeg;base64,'.length))
        const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}))
        try{g.drawImage(image,0,0,width,height)}finally{image.close()}
        const duration=frameMs*1000
        const frame=new VideoFrame(canvas,{timestamp:sent*duration,duration})
        try{encoder.encode(frame,{keyFrame:i===0});sent++}finally{frame.close()}
        // Bound queued frames on PCs with slower software encoders.
        if(encoder.encodeQueueSize>=6)await encoder.flush()
      }
    }
    await encoder.flush()
    if(failure||sent!==written)throw Error('Incomplete video')
    muxer.finalize()
    self.postMessage(new Uint8Array(target.buffer),[target.buffer])
  }catch{
    self.postMessage(null)
  }finally{
    if(encoder&&encoder.state!=='closed')encoder.close()
  }
}
