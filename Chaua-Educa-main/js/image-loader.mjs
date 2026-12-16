const CAN_YIELD_TASK = typeof window !== 'undefined' && typeof document !== 'undefined'
 && typeof requestAnimationFrame === 'function'
 && typeof performance !== 'undefined';
let sliceStartedAt = 0;

function hasNativeRaf() {
 if (!CAN_YIELD_TASK || document.hidden) return false;
 try {
  return typeof window.requestAnimationFrame === 'function'
   && String(window.requestAnimationFrame).includes('[native code]');
 } catch { return false; }
}

function nextFrameOrTimer() {
 if (!hasNativeRaf()) return new Promise(resolve => setTimeout(resolve, 0));
 return /** @type {Promise<void>} */ (new Promise(resolve => {
  let done = false;
  const finish = () => { if (done) return; done = true; clearTimeout(timer); resolve(); };
  const timer = setTimeout(finish, 25);
  window.requestAnimationFrame(finish);
 }));
}

export function resetTaskSlice() {
 sliceStartedAt = typeof performance !== 'undefined' ? performance.now() : 0;
}

export async function yieldTaskSlice(budgetMs = 5) {
 if (!CAN_YIELD_TASK) return;
 const now = performance.now();
 if (!sliceStartedAt) {
  sliceStartedAt = now;
  return;
 }
 if (now - sliceStartedAt < budgetMs) return;
 await nextFrameOrTimer();
 sliceStartedAt = performance.now();
}

function attachAssetMetadata(asset,image,representation) {
 try {
  Object.defineProperties(asset,{
   naturalWidth:{value:image.naturalWidth,configurable:true},
   naturalHeight:{value:image.naturalHeight,configurable:true},
   src:{value:image.src,configurable:true},
   complete:{value:true,configurable:true},
   _rasterized:{value:true,configurable:true},
   _representation:{value:representation,configurable:true},
  });
  return true;
 } catch { return false; }
}

async function tryImageBitmap(image) {
 try { return await createImageBitmap(image); }
 catch { return null; }
}

// Bound transfer, decoding and bitmap creation. A failed attempt never publishes a partial cache.
/** @param {string} url @param {{width?: number, height?: number, errorMessage?: string, timeoutMs?: number, representation?: string}} [options] */
export function loadImage(url,{width=0,height=0,errorMessage=`Não foi possível carregar a imagem: ${url}`,timeoutMs=20000,representation='bitmap'}={}) {
 return new Promise((resolve,reject)=>{
  const image=new Image();let settled=false;
  const finish=(error,asset)=>{
   if(settled)return;settled=true;clearTimeout(timer);image.onload=null;image.onerror=null;
   if(error){image.src='';reject(error);}else resolve(asset);
  };
  const timer=setTimeout(()=>finish(new Error(`${errorMessage} · tempo limite de carregamento/decodificação`)),timeoutMs);
  image.onerror=()=>finish(new Error(errorMessage));
  image.onload=async()=>{
   if(settled)return;
   if(!image.naturalWidth||!image.naturalHeight||(width&&image.naturalWidth!==width)||(height&&image.naturalHeight!==height)){
    finish(new Error(`${errorMessage} · dimensões inválidas`));return;
   }
   try {
    if(typeof image.decode==='function')await image.decode();
    if(settled)return;
    if(representation==='image'){finish(null,image);return;}
    if(typeof createImageBitmap==='function'){
     const bitmap=await tryImageBitmap(image);
     if(settled){bitmap?.close();return;}
     if(bitmap){
      if(attachAssetMetadata(bitmap,image,'bitmap')){finish(null,bitmap);return;}
      bitmap.close();
     }
    }
    finish(null,image);
   }
   catch(error){finish(new Error(`${errorMessage} · falha de decodificação`,{cause:error}));}
  };
  image.src=url;
 });
}
