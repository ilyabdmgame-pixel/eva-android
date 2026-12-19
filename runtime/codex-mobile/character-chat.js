'use strict';

(() => {
  // A new activity can interrupt a transition, e.g. read -> think -> speak.
  // Blend from the actual current weights. A third clip must not leave the
  // other two contributing more than a full pose between them.
  function makeChatPlayer(mixer) {
    const weights = new Map();
    let active = null, reduced = false, elapsed = 0;
    return (clip, delta, still, position) => {
      const next = clip ? mixer.clipAction(clip) : null;
      if (still !== reduced || (!next && active)) {
        mixer.stopAllAction();
        weights.clear(); active = null; reduced = still;
      }
      if (next !== active) {
        if (!active || still) {
          next?.reset().setEffectiveWeight(1).play();
        } else {
          for (const action of weights.keys()) weights.set(action,action.getEffectiveWeight());
          weights.set(active,active.getEffectiveWeight());
          if (!weights.has(next)) {
            next.reset().setEffectiveWeight(0).play(); weights.set(next,0);
          }
          elapsed = 0;
        }
        active = next;
      }
      if (weights.size) {
        elapsed = Math.min(1,elapsed + delta/.22);
        const t = elapsed*elapsed*(3-2*elapsed);
        for (const [action,start] of weights) {
          if (elapsed===1 && action!==active) action.stop();
          else action.setEffectiveWeight(start + (Number(action===active)-start)*t);
        }
        if (elapsed===1) weights.clear();
      }
      // The gesture clock is real time. If the renderer skips frames, show
      // the corresponding point in the clip before its one-shot timer ends.
      if (!still && next && Number.isFinite(position)) next.time=Math.max(0,position-delta);
      mixer.update(still?0:delta);
    };
  }
  if (typeof module!=='undefined' && module.exports) { module.exports={makeChatPlayer};return; }
  const stage = document.querySelector('#avatar-stage');
  if (!stage) return;
  const host = document.createElement('div');
  host.id = 'character-model-view';
  host.setAttribute('aria-hidden', 'true');
  stage.append(host);

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let selected = '', failed = '', current = null, pending = null, clock = 0, tick = 0, lastPaint = -Infinity;
  const visible = () => !document.hidden && !stage.hidden && !document.body.classList.contains('eva-pet-chat');
  const headers = () => ({'x-codex-token': location.hash.slice(1)});
  let waveUntil = 0, waveTimer = null, viewport = null;
  function chatState(clips) {
    const classes = stage.classList;
    if (classes.contains('avatar-speaking')) return 'Chat_Speak';
    if (classes.contains('avatar-listening')) return 'Chat_Listen';
    if (classes.contains('avatar-is-reading')) return 'Chat_Read';
    if (classes.contains('avatar-is-searching') && clips?.has('Chat_Search')) return 'Chat_Search';
    if (classes.contains('avatar-is-working') && clips?.has('Chat_Work')) return 'Chat_Work';
    if (classes.contains('avatar-is-music') && clips?.has('Chat_Music')) return 'Chat_Music';
    if (stage.matches('.avatar-thinking,.avatar-is-working,.avatar-is-searching')) return 'Chat_Think';
    // The static custom image keeps its smile for 4.5s. A model's greeting
    // lasts one authored clip and returns to idle on its own clock.
    if (performance.now() < waveUntil) return 'Chat_Wave';
    return 'Idle';
  }
  stage.addEventListener('click', () => {
    if (current?.interactive && !motion.matches) {
      clearTimeout(waveTimer);
      const duration = current.waveDuration || 2000;
      waveUntil = performance.now() + duration;
      waveTimer = setTimeout(()=>{waveUntil=0;refresh();},duration);
      refresh();
    }
  });
  function announce(active) {
    if (document.body.classList.contains('eva-model-portrait') === active) return;
    document.body.classList.toggle('eva-model-portrait', active);
    document.dispatchEvent(new CustomEvent('eva-model-portrait', {detail:{active}}));
  }
  async function asset(id, file, signal) {
    const response = await fetch('/character-models/' + id + '/' + file, {headers:headers(), signal});
    if (!response.ok) throw Error('Character art returned ' + response.status);
    return response;
  }
  function halt() {
    cancelAnimationFrame(tick); tick = 0; clock = 0; lastPaint = -Infinity;
  }
  function render(now) {
    tick = 0;
    if (!current || !visible()) return;
    // The preference may flip between two 30 fps paint slots. Render the
    // still pose before cancelling the clock, even on a skipped frame.
    if (motion.matches || now-lastPaint >= 1000/30-.7) {
      const delta = clock && !motion.matches ? Math.max(0,Math.min((now-clock)/1000,now<waveUntil ? .24 : .08)) : 0;
      current.draw(delta); clock = lastPaint = now;
    }
    if (current.animated && !motion.matches) tick = requestAnimationFrame(render);
  }
  function refresh() {
    halt(); viewport = null;
    if (!visible() || motion.matches) { clearTimeout(waveTimer);waveUntil = 0; }
    if (!visible()) { pending?.abort(); pending=null;return; }
    if (current) render(performance.now());
    if (selected && selected!==failed && !pending && current?.id !== selected) prepare(selected);
  }
  function remove() {
    clearTimeout(waveTimer);waveUntil = 0;
    halt(); announce(false);
    const previous=current;current=null;previous?.dispose();
    host.replaceChildren(); delete host.dataset.kind;
  }
  function size() {
    if(!viewport)viewport={width:Math.max(1,stage.clientWidth), height:Math.max(1,stage.clientHeight)};
    return viewport;
  }
  async function makeScene(id, signal) {
    // Skip the multi-megabyte model download altogether on Canvas-only WebViews.
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
    if (!gl) throw Error('No WebGL2');
    let actor, renderer, mixer;
    function dispose() {
      mixer?.stopAllAction(); if (mixer && actor) mixer.uncacheRoot(actor.scene);
      actor?.dispose(); renderer?.dispose(); gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    try {
      const {openActor} = await import('/character-art.js');
      const response = await asset(id,'model.glb',signal);
      actor = await openActor(await response.arrayBuffer());
      signal.throwIfAborted();
      const {THREE,scene:model,animations} = actor;
      renderer = new THREE.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
      renderer.setClearColor(0,0);
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(28,1,.03,15);
      camera.position.set(0,1.08,2.82); camera.lookAt(0,1.08,0);
      scene.add(new THREE.HemisphereLight(0xfff6ef,0x9298ac,1.65));
      const key = new THREE.DirectionalLight(0xffeadb,1.65);
      key.position.set(2,3.5,3.5); scene.add(key, model);
      const idle = animations.find(clip=>/idle|breath|neutral|standing/i.test(clip.name))
        || animations.find(clip=>!/(?:attack|death|jump|fall|walk|run|fight|talk|speak)/i.test(clip.name));
      const talk = animations.find(clip=>/talk|speak|speech/i.test(clip.name)) || idle;
      const chatClips = new Map(animations.filter(c => c.name.startsWith('Chat_')).map(c => [c.name, c]));
      if (idle || talk || chatClips.size) mixer = new THREE.AnimationMixer(model);
      const advance = mixer && makeChatPlayer(mixer);
      let width = 0, height = 0;
      const result = {
        id, canvas, kind:'webgl', animated:!!mixer, interactive:chatClips.has('Chat_Wave'), dispose,
        waveDuration:Math.min(4000,1000*(chatClips.get('Chat_Wave')?.duration||2)),
        draw(delta) {
          const dims = size();
          if (width !== dims.width || height !== dims.height) {
            ({width,height} = dims);
            renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.6,Math.sqrt(1200000/(width*height))));
            camera.aspect = width/height;
            camera.updateProjectionMatrix(); renderer.setSize(width,height,false);
          }
          const state = chatState(chatClips);
          const clip = motion.matches ? idle : chatClips.get(state) || (state === 'Chat_Speak' ? talk : idle);
          const waveAt = state==='Chat_Wave' && clip && clip===chatClips.get(state)
            ? Math.max(0,(result.waveDuration + performance.now() - waveUntil)/1000) : undefined;
          advance?.(clip,delta,motion.matches,waveAt);
          renderer.render(scene,camera);
        },
      };
      canvas.addEventListener('webglcontextlost',event=>{
        if (current !== result) return;
        event.preventDefault(); remove();
        if (selected === id && visible() && !pending) prepare(id,true);
      },{once:true});
      return result;
    } catch (error) { dispose(); throw error; }
  }
  async function makeSprite(id, signal) {
    let fullPortrait=true,file;
    try{file=await asset(id,'portrait.png',signal);}
    catch(error){
      if(signal.aborted)throw error;
      fullPortrait=false;file=await asset(id,'poses.png',signal);
    }
    const image = await createImageBitmap(await file.blob());
    if (image.width !== (fullPortrait?576:1152) || image.height !== (fullPortrait?864:768)) {
      image.close(); throw Error('Invalid character portrait dimensions');
    }
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    if (!ctx) { image.close(); throw Error('No 2D canvas'); }
    let paintedWidth=0,paintedHeight=0;
    return {
      id, canvas, kind:fullPortrait?'portrait':'sprite', animated:false, dispose(){image.close();},
      draw() {
        const {width,height} = size(), ratio = Math.min(devicePixelRatio||1,2);
        const w=Math.round(width*ratio),h=Math.round(height*ratio);
        if(paintedWidth===w&&paintedHeight===h)return;
        paintedWidth=canvas.width=w;paintedHeight=canvas.height=h;
        ctx.imageSmoothingQuality='high';
        if(fullPortrait){
          const zoom=Math.min(w/image.width,h/image.height),dw=image.width*zoom,dh=image.height*zoom;
          ctx.drawImage(image,(w-dw)/2,(h-dh)*.12,dw,dh);
        }else{
          const zoom=h/133;
          ctx.drawImage(image,0,0,144,192,(w-144*zoom)/2,h*.025,144*zoom,192*zoom);
        }
      },
    };
  }
  async function prepare(id, spriteOnly=false) {
    const request = new AbortController(); pending = request;
    let next;
    try {
      if (!spriteOnly) {
        try { next = await makeScene(id,request.signal); }
        catch (error) { if (request.signal.aborted) throw error; }
      }
      if (!next) next = await makeSprite(id,request.signal);
      if (pending !== request || request.signal.aborted || selected !== id || !visible()) { next.dispose(); return; }
      next.draw(0); // Warm the actual canvas before hiding either painted portrait.
      const previous = current; current = next;
      host.replaceChildren(next.canvas); host.dataset.kind = next.kind;
      announce(true); previous?.dispose(); pending = null; refresh();
    } catch {
      if (next && current !== next) next.dispose();
      if (pending === request) { pending = null; failed=id;remove(); }
    }
  }
  document.addEventListener('eva-character-models', event => {
    const value = event.detail?.slots?.chat;
    const id = typeof value === 'string' && /^[0-9a-f]{64}$/.test(value) ? value : '';
    if (selected === id && (current || pending || !id)) return;
    selected = id;failed='';pending?.abort(); pending = null;
    if (!id) remove(); else refresh();
  });
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pagehide',()=>{pending?.abort();pending=null;halt();});
  window.addEventListener('pageshow',refresh);
  motion.addEventListener('change',refresh);
  new ResizeObserver(refresh).observe(stage);
  let previousVisible=visible(),previousState=chatState();
  function stateChanged() {
    const shown=visible(),state=chatState();
    if(shown===previousVisible&&state===previousState)return;
    previousVisible=shown;previousState=state;refresh();
  }
  new MutationObserver(stateChanged).observe(stage,{attributes:true,attributeFilter:['hidden','class']});
  new MutationObserver(stateChanged).observe(document.body,{attributes:true,attributeFilter:['class']});
})();
