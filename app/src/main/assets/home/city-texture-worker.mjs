import {visitRegion} from './city-textures.mjs';

// Several sprites can request different cells of the same sheet in one paint.
// Share only concurrent decodes. Release the full image after the last crop.
const sheets=new Map();
async function decode(src){
 const response=await fetch(src);
 if(!response.ok)throw Error('Missing visit texture');
 return createImageBitmap(await response.blob(),{premultiplyAlpha:'none'});
}
self.onmessage=async({data:{id,src,sample}})=>{
 const sheet=sheets.get(src)??{image:decode(src),count:0};
 sheet.count++;sheets.set(src,sheet);
 let image,tile;
 try{
   image=await sheet.image;
   const {x,y,w,h,width,height}=visitRegion(sample,image.width,image.height);
   tile=await createImageBitmap(image,x,y,w,h,{resizeWidth:width,resizeHeight:height,
      resizeQuality:'high',premultiplyAlpha:'none'});
   if(tile.width!==width||tile.height!==height)throw Error('Unsupported tile resize');
   self.postMessage({id,tile},[tile]);
 }catch{
   tile?.close();self.postMessage({id,tile:null});
 }finally{
   if(--sheet.count===0){image?.close();sheets.delete(src);}
 }
};
