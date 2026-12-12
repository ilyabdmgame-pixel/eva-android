'use strict';
{
 const panel=$('linux-panel'), display=$('linux-display'), expand=$('linux-expand');
 const terminal=new Terminal({fontSize:12,fontFamily:'monospace',lineHeight:1.15,cursorBlink:false,
   scrollback:450,allowProposedApi:false,theme:{background:'#13121f',foreground:'#ede8ff',cursor:'#c8afff',green:'#8ce3c7',blue:'#93adff',cyan:'#8eddf3',yellow:'#ffd19f',red:'#ff94ac',magenta:'#d0acff'}});
 terminal.open(display);
 const caption=panel.querySelector('.terminal-title b'),fold=$('linux-fold');
 function folded(value){
   panel.classList.toggle('folded',value);
   fold.setAttribute('aria-expanded',String(!value));
   fold.setAttribute('aria-label',value?'Показать терминал Linux':'Скрыть терминал Linux');
   display.hidden=value;
   if(value)terminal.blur();
   else if(started){poll();requestAnimationFrame(()=>fit(true));}
 }
 fold.onclick=()=>folded(!panel.classList.contains('folded'));

 terminal.onTitleChange(title=>{
   const folder=title.trim().slice(0,120);
   caption.textContent=folder?'Linux · '+folder:'Linux';
   caption.title=folder;
 });
 let started=false,timer=0,lastSize='';
 function fit(force=false){
   const cell=terminal.element.querySelector('.xterm-screen');
   const width=cell?.clientWidth/terminal.cols,height=cell?.clientHeight/terminal.rows;
   if(!width||!height||!display.clientWidth||!display.clientHeight)return;
   const cols=Math.max(2,Math.floor((display.clientWidth-3)/width));
   const rows=Math.max(1,Math.floor(display.clientHeight/height));
   terminal.resize(cols,rows);
   if(force||lastSize!==cols+'x'+rows){lastSize=cols+'x'+rows;Desk.terminalResize(cols,rows);}
 }
 function poll(){
   clearTimeout(timer);
   if(document.hidden)return;
   const bytes=Desk.terminalRead();
   if(bytes)terminal.write(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)));
   // Keep draining the PTY while folded so a verbose command cannot block on stdout.
   timer=setTimeout(poll,bytes?45:display.hidden?750:220);
 }
 function start(){
   // Native start() keeps the live session and relaunches an exited shell on tap.
   Desk.terminalStart();started=true;
   fit(true);poll();
 }
 display.addEventListener('pointerdown',()=>{start();terminal.focus();});
 terminal.onData(data=>{if(!started)start();Desk.terminalWrite(data);});
 const resize=new ResizeObserver(()=>fit());resize.observe(display);
 function full(value){
   if(value&&display.hidden)folded(false);
   fold.disabled=value;
   panel.classList.toggle('enlarged',value);
   expand.innerHTML=EvaIcons.html(value?'collapse':'expand');
   expand.setAttribute('aria-pressed',String(value));
   expand.setAttribute('aria-label',value?'Свернуть терминал':'Развернуть терминал');
   $('linux-keys').hidden=!value;
   if(value){start();terminal.focus();}else terminal.blur();
   requestAnimationFrame(()=>fit(true));
 }
 expand.onclick=()=>full(!panel.classList.contains('enlarged'));
 window.closeDesktopTerminal=()=>{if(!panel.classList.contains('enlarged'))return false;full(false);return true;};
 for(const [label,seq] of [['Esc','\x1b'],['Tab','\t'],['Ctrl+C','\x03'],['↑','\x1b[A'],['↓','\x1b[B']]){
  const key=btn(label,'',()=>{Desk.terminalWrite(seq);terminal.focus();});$('linux-keys').append(key);
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else start();});
 window.visualViewport?.addEventListener('resize',()=>{document.documentElement.style.setProperty('--visible-height',Math.round(visualViewport.height)+'px');fit();});
 requestAnimationFrame(start);
}
