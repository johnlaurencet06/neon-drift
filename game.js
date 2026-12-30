'use strict';
// Simulation. Distances are metres and dt is elapsed time in seconds.
function newRun() {
  return {x:0, vx:0, time:0, distance:0, speed:START_SPEED, boost:0, fuel:1,
    traffic:[], sparks:[], nextGroup:73, exhausted:false};
}
function spawnGroup(s) {
  const lanes=[-3.84,0,3.84];
  const colors=['#f7aa29','#ff3366','#33c6cc','#ebe6ff'];
  const pick=n=>Math.floor(Math.random()*n);
  // The first car is straight ahead so a stationary player must steer.
  const amount=s.distance>320 && Math.random()<.62?2:1;
  for(let i=0;i<amount;i++) {
    const lane=s.distance===0?1:pick(lanes.length);
    s.traffic.push({x:lanes.splice(lane,1)[0],gap:s.nextGroup,paint:colors[pick(colors.length)]});
  }
  s.nextGroup+=88+pick(16);
}
function update(s,held,dt) {
  if(STAGE===1) return false;
  const left=held.has('ArrowLeft')||held.has('KeyA');
  const right=held.has('ArrowRight')||held.has('KeyD');
  const direction=Number(right)-Number(left);
  s.vx+=(direction*10-s.vx)*(1-Math.exp(-13*dt));
  s.x=Math.max(-4.07,Math.min(4.07,s.x+s.vx*dt));
  if(Math.abs(s.x)>=4.07) s.vx=0;

  if(!held.has('Space') && s.fuel>.05) s.exhausted=false;
  const boosting=held.has('Space') && !s.exhausted && s.fuel>0;
  s.fuel=Math.max(0,Math.min(1,s.fuel+dt*(boosting?-.36:.105)));
  if(s.fuel===0) s.exhausted=true;
  s.boost+=(Number(boosting)-s.boost)*(1-Math.exp(-6*dt));
  s.speed=Math.min(MAX_SPEED,START_SPEED+s.distance*.045)+s.boost*NITRO_BONUS;
  const moved=s.speed*dt/3.6;
  s.distance+=moved;
  s.time+=dt;

  if(boosting) {
    for(const side of [-1,1]) s.sparks.push({x:s.x+side*(.9+Math.random()*.26),y:.25+Math.random()*.16,z:8.3});
  }
  for(const spark of s.sparks) spark.z-=moved*.62;
  s.sparks=s.sparks.filter(spark=>spark.z>2);
  if(STAGE===2) return false;

  // Traffic travels at 36 km/h in the same direction as the player.
  const closing=moved-10*dt;
  s.nextGroup-=closing;
  for(const t of s.traffic) {
    t.gap-=closing;
    if(Math.abs(t.gap)<4.1 && Math.abs(t.x-s.x)<2.36) return true;
  }
  s.traffic=s.traffic.filter(t=>t.gap>-8);
  if(s.nextGroup<115) spawnGroup(s);
  return false;
}

// Presentation, input and audio
function startGame() {
  const $=id=>document.getElementById(id);
  const render=makeWorld($('world'));
  const held=new Set();
  let state=newRun(), mode='menu', best=0, last=performance.now();
  let audio, engine, volume, sound=true;
  const storageKey='neon-drift:best';
  try { best=Number(localStorage.getItem(storageKey))||0; } catch {}
  const meters=value=>Math.floor(value).toLocaleString('en-US')+' m';
  $('best').textContent=meters(best);
  if(!document.documentElement.requestFullscreen) $('full').hidden=true;
  if(STAGE<3) $('subtitle').textContent=STAGE===1?'Scene study':'Practice drive';

  function audioOn() {
    if(!sound || !window.AudioContext) return;
    if(!audio) {
      audio=new AudioContext();
      engine=audio.createOscillator();
      volume=audio.createGain();
      volume.gain.value=0;
      engine.type='triangle';
      engine.connect(volume).connect(audio.destination);
      engine.start();
    }
    if(audio.state==='suspended') audio.resume().catch(()=>{});
  }
  function updateDashboard() {
    $('meters').textContent=meters(state.distance);
    $('charge').style.width=state.fuel*100+'%';
    $('speed').textContent=STAGE===1?0:Math.round(state.speed);
  }
  function show(next) {
    mode=next;
    document.body.dataset.mode=mode;
    held.clear();
    last=performance.now();
    if(mode!=='run' && volume) volume.gain.setTargetAtTime(0,audio.currentTime,.035);
    const paused=mode==='paused';
    $('label').textContent=mode==='menu'?'Start run':paused?'Resume':'Retry';
    $('headline').textContent=paused?'Paused':'Run over';
    $('reason').textContent=paused?'On standby':Math.floor(state.distance)>best?'New best':'Collision';
    $('score').textContent=meters(state.distance);
    if(mode==='over') {
      best=Math.max(best,Math.floor(state.distance));
      $('best').textContent=meters(best);
      try { localStorage.setItem(storageKey,String(best)); } catch {}
    }
    if(mode==='run') updateDashboard();
    render(state,mode==='menu');
  }
  function action() {
    if(mode==='run') return;
    if(mode!=='paused') {
      state=newRun();
      if(STAGE===3) spawnGroup(state);
    }
    show('run');
    audioOn();
  }
  function pause() {
    if(mode==='run') show('paused');
    else if(mode==='paused') action();
  }
  $('action').onclick=action;
  $('pause').onclick=pause;
  $('home').onclick=()=>{state=newRun();show('menu');};
  $('sound').onclick=()=>{
    sound=!sound;
    $('sound').setAttribute('aria-pressed',String(sound));
    if(sound) audioOn();
  };
  $('full').onclick=async()=>{
    try {
      if(document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { $('full').title='Fullscreen unavailable'; }
  };
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey) return;
    if(e.code==='Enter' && e.target.tagName==='BUTTON' && e.target.matches(':focus-visible')) return;
    if(['ArrowLeft','ArrowRight','Space','Enter'].includes(e.code)) e.preventDefault();
    if(e.repeat) return;
    if(e.code==='Enter') action();
    if(e.code==='KeyP'||e.code==='Escape') pause();
    if(e.code==='KeyM') $('sound').click();
    if(mode==='run') held.add(e.code);
  });
  window.addEventListener('keyup',e=>held.delete(e.code));
  window.addEventListener('blur',()=>{ if(mode==='run') pause(); });
  document.addEventListener('visibilitychange',()=>{ if(document.hidden && mode==='run') pause(); });
  for(const btn of document.querySelectorAll('[data-key]')) {
    btn.onpointerdown=e=>{ btn.setPointerCapture(e.pointerId); held.add(btn.dataset.key); };
    btn.onlostpointercapture=()=>held.delete(btn.dataset.key);
  }
  window.addEventListener('resize',()=>render(state,mode==='menu'));
  $('world').addEventListener('webglcontextlost',()=>fail(Error('Graphics context lost. Reload the page to restart.')));

  function frame(now) {
    let remaining=Math.max(0,Math.min(.1,(now-last)/1000));
    last=now;
    if(mode==='run') {
      // Small steps keep collisions reliable even when a frame takes longer.
      while(remaining>0) {
        const dt=Math.min(remaining,1/120);
        remaining-=dt;
        if(update(state,held,dt)) { show('over'); break; }
      }
      updateDashboard();
      if(volume) {
        engine.frequency.setTargetAtTime(35+state.speed*.48,audio.currentTime,.035);
        volume.gain.setTargetAtTime(sound && mode==='run' && (STAGE!==1) ? .045 : 0,audio.currentTime,.025);
      }
      render(state,false);
    }
    requestAnimationFrame(frame);
  }
  show('menu');
  requestAnimationFrame(frame);
}
function fail(error) {
  const notice=document.getElementById('error');
  notice.textContent=error.message;
  notice.hidden=false;
}
try { startGame(); } catch(error) { fail(error); }
