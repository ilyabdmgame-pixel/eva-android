// Paint the distant landscape once per change of light or viewport. The full
// resolution WebGL pass only needs one filtered sample behind the miniature.
export function skySize(w,h){
 const scale=Math.min(1,1280/Math.max(1,w,h));
 return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];
}
export function roomSky(){
 let canvas,light=-1;
 return (width,height,day)=>{
   const [w,h]=skySize(width,height),step=Math.round(day*16);
   if(canvas&&canvas.width===w&&canvas.height===h&&step===light)return null;
   if(!canvas)canvas=document.createElement('canvas');
   canvas.width=w;canvas.height=h;light=step;
   drawSky(canvas.getContext('2d',{alpha:false}),w,h,step/16);
   return canvas;
 };
}

function drawSky(c,w,h,day){
 let seed=105;
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const unit=Math.min(w,h),horizon=h*.63;
 const hue=(a,b)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*day)).join(',')+')';
 const gradient=(start,end,colors)=>{
   const g=c.createLinearGradient(0,start,0,end);
   for(const [stop,color] of colors)g.addColorStop(stop,color);
   return g;
 };
 const haze=(x,y,r,center,edge)=>{
   const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,center);g.addColorStop(1,edge);
   c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);
 };
 c.fillStyle=gradient(0,h,[
   [0,hue([14,14,41],[33,27,73])],[.25,hue([39,35,86],[89,76,151])],
   [.48,hue([84,63,131],[187,118,176])],[.64,hue([137,89,150],[255,182,143])],
   [.8,'#5d4485'],[1,'#241e45']]);
 c.fillRect(0,0,w,h);
 const x=w*.766,y=h*.177,r=unit*.059;
 haze(x,y,r*5.7,'#ffb77a63','#ffb77a00');
 haze(x,y,r*2,'#ffdac27d','#ffdac200');
 c.fillStyle=gradient(y-r,y+r,[[0,'#fffbee'],[1,hue([215,200,255],[255,198,149])]]);
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
 // Open bands of mist in front of the disk.
 const wisps=[[.76,.19,.32],[.56,.212,.12],[.92,.166,.23],[.07,.27,.39],[.24,.291,.14],[.97,.337,.38]];
 for(const [u,v,span] of wisps){
   c.fillStyle='#ffcfec38';c.beginPath();
   for(let i=0;i<24;i++){
     const px=w*(u+(i/24-.5)*span),py=h*v-unit*(random()*.007+.008*Math.sin(i/24*Math.PI));
     if(!i)c.moveTo(px,py);else c.lineTo(px,py);
   }
   c.lineTo(w*(u+span*.54),h*v);c.closePath();c.fill();
 }
 for(let i=0;i<220;i++){
   const sx=random()*w,sy=random()*h*.56,b=random();
   if(Math.hypot(sx-x,sy-y)<r*1.25)continue;
   const s=(.00065+.0016*b)*unit;
   c.globalAlpha=(.28+b*.72)*(1-sy/(h*.63))*(1-day*.33);
   c.fillStyle=i%4?'#ffe9d2':'#d7e5ff';
   if(b>.964){
     c.beginPath();c.moveTo(sx,sy-s*5);
     for(const [dx,dy] of [[.7,-.7],[3.3,0],[.7,.7],[0,5],[-.7,.7],[-3.3,0],[-.7,-.7]])c.lineTo(sx+s*dx,sy+s*dy);
     c.fill();
   }else{c.beginPath();c.arc(sx,sy,s,0,Math.PI*2);c.fill();}
 }
 c.globalAlpha=1;
 // Distant peaks, then a pair of rolling forest ridges.
 const ridge=(p,color)=>{
   c.fillStyle=color;c.beginPath();c.moveTo(0,h);
   for(let i=1;i<p.length;i++){
     const [a,b]=p[i-1],[x,y]=p[i];
     for(let k=0;k<8;k++)c.lineTo(w*(a+(x-a)*k/8),h*(b+(y-b)*k/8)-unit*random()*.007);
   }
   c.lineTo(w,h*p.at(-1)[1]);c.lineTo(w,h);c.fill();
 };
 ridge([[0,.53],[.09,.57],[.21,.56],[.29,.49],[.36,.54],[.44,.52],[.56,.61],[.64,.57],[.72,.59],[.83,.54],[.87,.55],[.96,.5],[1,.52]],
   gradient(h*.53,h*.68,[[0,hue([65,53,117],[130,90,153])],[1,'#dd88af']]));
 ridge([[0,.59],[.06,.58],[.18,.62],[.36,.61],[.48,.67],[.70,.615],[.82,.64],[1,.575]],
   gradient(h*.59,h*.75,[[0,'#514275'],[1,'#9465a3']]));
 const forest=(base,depth,top,bottom)=>{
   c.fillStyle=gradient(base-depth*.6,h,[[0,top],[1,bottom]]);
   c.beginPath();c.moveTo(0,h);
   for(let px=0;px<=w+unit*.025;){
     const py=base+Math.sin(px/w*3.1)*depth*.68+Math.sin(px/w*17)*unit*.012;
     const size=depth*(.18+random()*.85),sw=size*.19;
     c.lineTo(px-sw,py);
     for(let j=4;j>0;j--){
       c.lineTo(px-sw*(j-.65)/4,py-size*(1-j*.185));c.lineTo(px-sw*j/4,py-size*(1-j*.19));
     }
     c.lineTo(px,py-size);
     for(let j=1;j<=4;j++){
       c.lineTo(px+sw*j/4,py-size*(1-j*.19));c.lineTo(px+sw*(j-.65)/4,py-size*(1-j*.185));
     }
     c.lineTo(px+sw,py);px+=Math.max(1,sw*.82);
   }
   c.lineTo(w,h);c.fill();
 };
 forest(horizon+h*.038,unit*.076,'#433568','#241c46');
 forest(horizon+h*.10,unit*.128,'#282049','#181434');
 forest(horizon+h*.18,unit*.22,'#171532','#100e22');
}
