const edge=12;
let indexPromise;
function mediaIndex(){
  if(!indexPromise)indexPromise=fetch('/media-index.json').then(response=>{
    if(!response.ok)throw new Error('The visual index is unavailable.');
    return response.json();
  }).catch(error=>{indexPromise=null;throw error;});
  return indexPromise;
}
function rgb(source){
  const canvas=document.createElement('canvas');
  canvas.width=edge;canvas.height=edge;
  const context=canvas.getContext('2d',{willReadFrequently:true});
  context.imageSmoothingQuality='high';
  context.drawImage(source,0,0,edge,edge);
  const rgba=context.getImageData(0,0,edge,edge).data;
  return Array.from(rgba).filter((_,i)=>i%4!==3);
}
function waitFor(element,event,operation,timeout=6500){
  return new Promise((resolve,reject)=>{
    const timeoutId=setTimeout(()=>finish(new Error('The media could not be decoded.')),timeout);
    function finish(error){
      clearTimeout(timeoutId);
      element.removeEventListener(event,ready);
      element.removeEventListener('error',failed);
      if(error)reject(error); else resolve();
    }
    const ready=()=>finish();
    const failed=()=>finish(new Error('This file format could not be opened.'));
    element.addEventListener(event,ready,{once:true});
    element.addEventListener('error',failed,{once:true});
    try{operation();}catch(error){finish(error);}
  });
}
async function signatures(file,mode){
  if(mode==='image'){
    const image=await createImageBitmap(file);
    try{return [rgb(image)];}finally{image.close();}
  }
  const video=document.createElement('video');
  const url=URL.createObjectURL(file);
  video.muted=true; video.preload='auto';
  try {
    await waitFor(video,'loadeddata',()=>{video.src=url;});
    if(!Number.isFinite(video.duration)||video.duration<=0)throw new Error('Choose a clip with a known duration.');
    const result=[rgb(video)];
    for(const fraction of [.2,.4,.6,.8]){
      await waitFor(video,'seeked',()=>{video.currentTime=video.duration*fraction;});
      result.push(rgb(video));
    }
    return result;
  }finally{video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
}
export async function matchMediaClue(file,mode){
  const max=mode==='video'?30:12;
  if(file.size<=0||file.size>max*1024*1024||!file.type.startsWith(mode+'/'))throw new Error('Choose a '+mode+' file under '+max+' MB.');
  const [index,query]=await Promise.all([mediaIndex(),signatures(file,mode)]);
  const candidateIndex=mode==='video'?[...index.video,...index.poster]:[...index.poster,...index.video];
  const best=new Map();
  for(const candidate of candidateIndex){
    const distance=Math.min(...query.map(data=>data.reduce((sum,value,i)=>sum+Math.abs(value-candidate.rgb[i]),0)/(255*data.length)));
    if(distance<(best.get(candidate.id)??Infinity))best.set(candidate.id,distance);
  }
  const ranked=[...best].sort((a,b)=>a[1]-b[1]);
  if(!ranked.length||ranked[0][1]>(mode==='video'?.14:.115))return [];
  return ranked.filter(([,difference])=>difference<=Math.min(.145,ranked[0][1]+.028)).slice(0,3).map(([id])=>id);
}
