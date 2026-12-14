// The outline belongs to the whole posed figure. Render just Eva in a small depth layer,
// then put each texel back at its original depth. The picking pass never sees the outline.
import {bones,boneIndex} from './eva-rig.mjs';
import {project} from './camera.mjs';

const ranges=new WeakMap();
function jointRadii(mesh){
 let radii=ranges.get(mesh);
 if(radii)return radii;
 radii=new Float32Array(bones.length);
 const {vertices:v,stride}=mesh;
 for(let i=0;i<v.length;i+=stride){
   const a=v[i+8],b=v[i+9];
   radii[a]=Math.max(radii[a],Math.hypot(v[i],v[i+1],v[i+2]));
   if(v[i+16]>0)radii[b]=Math.max(radii[b],Math.hypot(v[i+13],v[i+14],v[i+15]));
 }
 ranges.set(mesh,radii);
 return radii;
}

export function outlineWidth(view){
 return view.pixelFinish?1:Math.max(1,Math.min(3,Math.round(view.scale*.018)));
}

// Horizontal component of the vector back toward the window in camera space.
// Rotate the bounce with the room instead of pinning it to one screen edge.
export function rimSide(view,across=0){
 return (view.cosYaw-view.sinYaw*across)/Math.hypot(1,across);
}

// Orthographic projection cannot increase the projected radius of a bone's sphere.
// Keep the crop integer-aligned even when an animated joint moves a fraction of a pixel.
export function outlineBounds(view,mesh,pose){
 const radii=jointRadii(mesh),m=pose.matrices;
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(let i=0;i<radii.length;i++){
   const j=i*16+12;
   const {x,y}=project(view,{u:m[j],v:m[j+1],z:m[j+2]});
   const radius=view.scale*radii[i]*(view.pixelFinish&&i===boneIndex.head?1.48:1);
   x0=Math.min(x0,x-radius);x1=Math.max(x1,x+radius);
   y0=Math.min(y0,y-radius);y1=Math.max(y1,y+radius);
 }
 const pad=outlineWidth(view)+2;
 const left=Math.max(0,Math.floor(x0)-pad),top=Math.max(0,Math.floor(y0)-pad);
 const right=Math.min(view.width,Math.ceil(x1)+pad),bottom=Math.min(view.height,Math.ceil(y1)+pad);
 return {x:left,y:view.height-bottom,width:right-left,height:bottom-top};
}

const vertex=`#version 300 es
void main(){
 vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 gl_Position=vec4(p,0.,1.);
}`;
const fragment=`#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D paint;
uniform highp sampler2D depths;
uniform highp sampler2D snapshots;
uniform bool strokePass;
uniform vec2 origin;
uniform int thickness;
uniform vec2 lighting;
uniform float pixel;
out vec4 color;

// The desktop uses its native pixel grid. In the zoomed 3D view one bilinear
// lookup combines four subsamples. Depth is never averaged into the background.
vec4 sampleAt(vec2 p){
 if(pixel>0.)return texelFetch(paint,clamp(ivec2(floor(p)),ivec2(0),textureSize(paint,0)-1),0);
 return texture(paint,p*2./vec2(textureSize(paint,0)));
}
float nearest(vec2 p){
 if(pixel>0.)return texelFetch(depths,clamp(ivec2(floor(p)),ivec2(0),textureSize(depths,0)-1),0).r;
 ivec2 q=clamp(ivec2(floor(p))*2,ivec2(0),textureSize(depths,0)-2);
 return min(min(texelFetch(depths,q,0).r,texelFetch(depths,q+ivec2(1,0),0).r),
            min(texelFetch(depths,q+ivec2(0,1),0).r,texelFetch(depths,q+ivec2(1,1),0).r));
}
// Only changed framebuffer samples may cast an outside stroke. The source of
// an edge can be hidden even though its destination sits beside the occluder.
float visible(vec2 p){
 ivec2 size=textureSize(snapshots,0);
 ivec2 q=clamp(ivec2(floor(p)),ivec2(0),ivec2(size.x,size.y/2)-1);
 vec3 before=texelFetch(snapshots,q,0).rgb;
 vec3 after=texelFetch(snapshots,q+ivec2(0,size.y/2),0).rgb;
 return any(notEqual(before,after))?1.:0.;
}
void main(){
 vec2 p=gl_FragCoord.xy-origin;
 vec2 dx=vec2(float(thickness),0.),dy=dx.yx;
 vec4 body=sampleAt(p);
 float coverage=body.a;
 if(strokePass==(coverage>0.))discard;
 vec4 around=vec4(sampleAt(p-dx).a,sampleAt(p+dx).a,sampleAt(p+dy).a,sampleAt(p-dy).a);
 if(strokePass){
   if(!any(greaterThan(around,vec4(0.))))discard;
   around*=vec4(visible(p-dx),visible(p+dx),visible(p+dy),visible(p-dy));
 }
 float stroke=max(max(around.x,around.y),max(around.z,around.w));
 if(coverage+stroke<=0.)discard;
 float seam=0.;
 if(coverage>0.){
   float z=nearest(p);
   gl_FragDepth=z;
   if(pixel>0.){
     // Thin, softer accents behind overlapping arms, hair and legs. The near
     // surface keeps its own colour, avoiding a double line on narrow locks.
     float front=min(min(nearest(p-dx),nearest(p+dx)),min(nearest(p+dy),nearest(p-dy)));
     seam=smoothstep(.00057,.00128,z-front);
   }
 }else{
   // Do not move ink in front of nearby furniture.
   float z=1.;
   if(around.x>0.)z=min(z,nearest(p-dx));
   if(around.y>0.)z=min(z,nearest(p+dx));
   if(around.z>0.)z=min(z,nearest(p+dy));
   if(around.w>0.)z=min(z,nearest(p-dy));
   gl_FragDepth=z;
 }
 float lit=around.w*.48+around.y*.18;
 vec3 ink=mix(vec3(.091,.059,.139),vec3(.195,.109,.185),lit);
 vec3 c=body.rgb/max(.001,body.a);
 vec4 empty=1.-around;
 // Warm key light on the upper edge and a cooler, quieter bounce on the opposite side.
 float side=lighting.y*(empty.y-empty.x);
 float rim=max(empty.z,max(empty.x,empty.y)*(.68+.19*side));
 float value=dot(c,vec3(.25,.62,.13));
 vec3 key=mix(vec3(.68,.65,.98),vec3(1.,.72,.51),lighting.x);
 vec3 light=mix(vec3(.73,.65,.96),key,max(empty.z,.5+.5*side));
 c=mix(c,ink,seam*mix(.48,.23,smoothstep(.43,.68,value)));
 c=mix(c,light,rim*(1.-smoothstep(.34,.86,value))*mix(.39,.66,pixel));
 c=mix(c,ink,empty.w*.23);
 if(pixel>0.)c=floor(clamp(c,0.,1.)*25.+.5)/25.;
 float outline=stroke*mix(.86,.98,pixel)*(1.-coverage);
 float alpha=coverage+outline;
 color=vec4((ink*outline+c*coverage)/max(alpha,.001),alpha);
}`;

export function createEvaOutline(gl,scene,triangle,uniforms){
 const program=gl.createProgram();
 function attach(kind,text){
   const shader=gl.createShader(kind);
   gl.shaderSource(shader,text);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
     const reason=gl.getShaderInfoLog(shader);gl.deleteShader(shader);gl.deleteProgram(program);throw Error(reason);
   }
   gl.attachShader(program,shader);gl.deleteShader(shader);
 }
 attach(gl.VERTEX_SHADER,vertex);attach(gl.FRAGMENT_SHADER,fragment);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
   const reason=gl.getProgramInfoLog(program);gl.deleteProgram(program);throw Error(reason);
 }
 const u=Object.fromEntries(['paint','depths','snapshots','strokePass','origin','thickness','lighting','pixel'].map(n=>[n,gl.getUniformLocation(program,n)]));
 const buffer=gl.createFramebuffer();
 if(!buffer){gl.deleteProgram(program);throw Error('No framebuffer');}
 const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE)||2048;
 let paint,depths,snapshots,width=0,height=0,factor=0,box,blocked=false;
 function texture(format,attachment){
   const t=gl.createTexture();
   if(!t)return null;
   gl.bindTexture(gl.TEXTURE_2D,t);
   const filter=format===gl.RGBA8?gl.LINEAR:gl.NEAREST;
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   if(attachment){
     gl.texStorage2D(gl.TEXTURE_2D,1,format,width*factor,height*factor);
     gl.framebufferTexture2D(gl.FRAMEBUFFER,attachment,gl.TEXTURE_2D,t,0);
   }else gl.texStorage2D(gl.TEXTURE_2D,1,format,width,height*2);
   return t;
 }
 function release(){
   if(paint)gl.deleteTexture(paint);
   if(depths)gl.deleteTexture(depths);
   if(snapshots)gl.deleteTexture(snapshots);
   paint=depths=snapshots=null;
 }
 function begin(view,mesh,pose){
   if(blocked)return false;
   box=outlineBounds(view,mesh,pose);
   if(box.width<=0||box.height<=0)return false;
   const samples=view.pixelFinish?1:2;
   if(box.width*samples>limit||box.height*2>limit)return false;
   gl.bindFramebuffer(gl.FRAMEBUFFER,buffer);
   // Sizes are in output pixels. Reuse tiles as limbs move, release on mode changes.
   if(factor!==samples){width=height=0;factor=samples;}
   if(box.width>width||box.height>height){
     release();
     width=Math.min(Math.floor(limit/factor),Math.max(width,64*Math.ceil(box.width/64)));
     height=Math.min(Math.floor(limit/2),Math.max(height,64*Math.ceil(box.height/64)));
     paint=texture(gl.RGBA8,gl.COLOR_ATTACHMENT0);
     depths=texture(gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT);
     snapshots=texture(gl.RGB8);
     if(!paint||!depths||!snapshots||gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE){
       gl.bindFramebuffer(gl.FRAMEBUFFER,null);release();blocked=true;
       console.warn('Room character depth layer unavailable');return false;
     }
   }
   gl.viewport(0,0,box.width*factor,box.height*factor);
   gl.uniform3f(uniforms.view,view.x-box.x,view.y-(view.height-box.y-box.height),view.scale);
   gl.uniform2f(uniforms.size,box.width,box.height);
   gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   return true;
 }
 function finish(view,daylight,across){
   gl.bindFramebuffer(gl.FRAMEBUFFER,null);
   gl.viewport(box.x,box.y,box.width,box.height);
   gl.useProgram(program);gl.bindVertexArray(triangle);
   gl.bindTexture(gl.TEXTURE_2D,paint);gl.uniform1i(u.paint,0);
   gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,depths);gl.uniform1i(u.depths,1);
   gl.uniform2f(u.origin,box.x,box.y);
   gl.uniform1i(u.thickness,outlineWidth(view));
   gl.uniform2f(u.lighting,daylight,rimSide(view,across));
   gl.uniform1f(u.pixel,view.pixelFinish?1:0);
   gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,snapshots);gl.uniform1i(u.snapshots,2);
   gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   // Two GPU-local copies of just the character rectangle. Never read a frame back
   // to JavaScript. The depth test also clips the destination of the outline.
   gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,box.x,box.y,box.width,box.height);
   gl.uniform1i(u.strokePass,0);gl.drawArrays(gl.TRIANGLES,0,3);
   gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,height,box.x,box.y,box.width,box.height);
   gl.uniform1i(u.strokePass,1);gl.drawArrays(gl.TRIANGLES,0,3);
   gl.disable(gl.BLEND);
   gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE1);
   gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);
   gl.bindTexture(gl.TEXTURE_2D,null);
   gl.useProgram(scene);gl.viewport(0,0,view.width,view.height);
   gl.uniform3f(uniforms.view,view.x,view.y,view.scale);
   gl.uniform2f(uniforms.size,view.width,view.height);
 }
 return {begin,finish,retire(){release();gl.deleteFramebuffer(buffer);gl.deleteProgram(program);}};
}

// Canvas fallback. Only the original visible sprite writes the depth map (also used for taps).
// Reading that immutable map keeps the second row of pixels from picking up the first one's ink.
export function inkSprite(image,left,top,depth,cuts,stride,day,side=0){
 const {width:w,height:h,data}=image;
 const red=173+82*day,green=166+18*day,blue=250-120*day;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const col=left+x,row=top+y,at=row*stride+col;
   if(col<0||col>=stride||row<0||at>=depth.length)continue;
   const l=col?depth[at-1]:-Infinity,r=col+1<stride?depth[at+1]:-Infinity;
   const t=row?depth[at-stride]:-Infinity,b=at+stride<depth.length?depth[at+stride]:-Infinity;
   const k=(y*w+x)*4;
   if(depth[at]===-Infinity){
     const near=Math.max(l,r,t,b);
     if(near===-Infinity||cuts[at]>near+.012)continue;
     const light=(Number.isFinite(b) ? .48 : 0)+(Number.isFinite(r) ? .18 : 0);
     data[k]=23+27*light;data[k+1]=15+13*light;data[k+2]=35+12*light;data[k+3]=255;
   }else{
     if(t!==-Infinity&&l!==-Infinity&&r!==-Infinity)continue;
     const facing=side*((r===-Infinity)-(l===-Infinity));
     const rim=t===-Infinity ? 1 : .68+.19*facing;
     const v=data[k]*.25+data[k+1]*.62+data[k+2]*.13;
     const shade=Math.min(1,Math.max(0,(219-v)/132));
     const mix=rim*.63*shade*shade*(3-2*shade);
     const key=t===-Infinity ? 1 : .5+.5*facing;
     data[k]+=(186+(red-186)*key-data[k])*mix;
     data[k+1]+=(166+(green-166)*key-data[k+1])*mix;
     data[k+2]+=(245+(blue-245)*key-data[k+2])*mix;
   }
 }
}
