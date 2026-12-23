// Living wood is wider than the complete flight sprite. All coordinates are world units.
export const TREE_WIDTH=110;
export const TREE_CENTER=29;
function pushPooledRect(target,x,y,w,h,part){
 let slots=target._slots;
 if(!slots){slots=[];target._slots=slots;}
 const i=target.length;
 let r=slots[i];
 if(!r){r={x,y,w,h,part};slots[i]=r;}
 else{r.x=x;r.y=y;r.w=w;r.h=h;r.part=part;}
 target.push(r);
}
export function livingWoodRects(e,height=640,target=null){
 if(e.broken&&!e.brokenSide)return target?(target.length=0,target):[];
 const left=e.x+TREE_CENTER-TREE_WIDTH/2;
 if(target){
  target.length=0;
  const bSide=e.broken?e.brokenSide:null;
  if(e.variant==='broken'&&!e.dryBranchBroken&&(!bSide||bSide!=='top'))pushPooledRect(target,e.x+80,e.top-35,28,18,'dry-branch');
  if(!bSide||bSide!=='top')pushPooledRect(target,left,0,TREE_WIDTH,e.top,undefined);
  if(!bSide||bSide!=='bottom')pushPooledRect(target,left,e.bottom,TREE_WIDTH,height-e.bottom,undefined);
  if(e.variant==='branch'&&(!bSide||bSide!=='bottom'))pushPooledRect(target,e.x+TREE_CENTER-102,e.bottom+28,108,50,'living-branch');
  return target;
 }
 const solids=/** @type {any[]} */ ([{x:left,y:0,w:TREE_WIDTH,h:e.top},{x:left,y:e.bottom,w:TREE_WIDTH,h:height-e.bottom}]);
 if(e.variant==='branch')solids.push({x:e.x+TREE_CENTER-102,y:e.bottom+28,w:108,h:50,part:'living-branch'});
 if(e.variant==='broken'&&!e.dryBranchBroken)solids.unshift({x:e.x+80,y:e.top-35,w:28,h:18,part:'dry-branch'});
 return solids.filter(r=>!e.broken||(r.y>=e.bottom?'bottom':'top')!==e.brokenSide);
}
