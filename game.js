(() => {
  const $ = (s) => document.querySelector(s);
  const home = $('#home-screen'), fight = $('#fight-screen'), canvas = $('#game'), ctx = canvas.getContext('2d');
  const modeButtons = [...document.querySelectorAll('.mode-card')];
  const roundFlash = $('#round-flash'), hitMessage = $('#hit-message');
  let mode = 'boxing', active = false, ended = false, lastFrame = 0, elapsed = 0, timeLeft = 90, raf = 0, particles = [];
  let player, rival, keys = {}, touchActions = {};
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const rand = (a,b) => Math.random()*(b-a)+a;

  modeButtons.forEach(btn => btn.addEventListener('click', () => {
    mode = btn.dataset.mode;
    modeButtons.forEach(b => { const on = b === btn; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); });
  }));
  $('#start-button').addEventListener('click', startFight);
  $('#back-button').addEventListener('click', goHome);
  $('#menu-button').addEventListener('click', goHome);
  $('#rematch-button').addEventListener('click', startFight);
  document.addEventListener('keydown', e => {
    const key = e.key.toLowerCase();
    if (['arrowleft','arrowright',' ','arrowup'].includes(key)) e.preventDefault();
    keys[key] = true;
    if ((key === 'enter' || key === ' ') && !active && home.classList.contains('hidden')) startFight();
    if (key === 'enter' && !home.classList.contains('hidden')) startFight();
    if (active && !e.repeat) {
      if (key === 'j' || key === 'z') attack(player, 'jab');
      if (key === 'k' || key === 'x') attack(player, 'heavy');
      if (key === 'l' || key === 'c') attack(player, mode === 'mma' ? 'kick' : 'heavy');
    }
  });
  document.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
  document.querySelectorAll('.mobile-controls button').forEach(btn => {
    const action = btn.dataset.action;
    const down = e => { e.preventDefault(); touchActions[action] = true; if (action === 'jab') attack(player, 'jab'); if (action === 'heavy') attack(player, 'heavy'); if (action === 'kick') attack(player, 'kick'); };
    const up = e => { e.preventDefault(); touchActions[action] = false; };
    btn.addEventListener('pointerdown', down); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
  });

  function sizeCanvas() {
    const rect = canvas.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(rect.width*dpr); canvas.height = Math.floor(rect.height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  window.addEventListener('resize', sizeCanvas);
  function startFight() {
    cancelAnimationFrame(raf); home.classList.add('hidden'); fight.classList.remove('hidden');
    $('#result-overlay').classList.add('hidden'); $('#mode-in-fight').textContent = mode === 'boxing' ? 'БОКС' : 'MMA';
    $('#round-label').textContent = 'РАУНД 1';
    $('#mobile-controls .control-kick').classList.toggle('hidden', mode !== 'mma');
    player = makeFighter('player'); rival = makeFighter('rival');
    elapsed = 0; timeLeft = 90; active = true; ended = false; particles = []; lastFrame = 0;
    updateHealth(); sizeCanvas(); showFlash('БОЙ!'); raf = requestAnimationFrame(loop);
  }
  function goHome() { active = false; ended = false; cancelAnimationFrame(raf); fight.classList.add('hidden'); home.classList.remove('hidden'); }
  function makeFighter(team) { return {team,x:0,hp:100,stamina:100,face:team==='player'?1:-1,attack:0,attackType:'jab',cool:0,block:false,hit:0,flash:0,step:0,knock:0}; }
  function showFlash(text) { roundFlash.textContent=text; roundFlash.classList.remove('show'); void roundFlash.offsetWidth; roundFlash.classList.add('show'); }
  function popHit(text) { hitMessage.textContent=text; hitMessage.classList.remove('show'); void hitMessage.offsetWidth; hitMessage.classList.add('show'); }

  function loop(now) {
    if (!active) return;
    if (!lastFrame) lastFrame=now;
    const dt=Math.min((now-lastFrame)/1000,.04); lastFrame=now; elapsed+=dt; timeLeft-=dt;
    update(dt); render();
    if (timeLeft<=0 && !ended) finish(player.hp >= rival.hp ? 'win' : 'lose', 'ВРЕМЯ ВЫШЛО');
    if (active) raf=requestAnimationFrame(loop);
  }
  function update(dt) {
    const w=canvas.clientWidth, floor=canvas.clientHeight*.79, scale=clamp(canvas.clientHeight/420,.72,1.15);
    player.x ||= w*.34; rival.x ||= w*.66;
    const minX=50, maxX=w-50, dist=Math.abs(rival.x-player.x);
    player.face = player.x < rival.x ? 1 : -1; rival.face=-player.face;
    const goL=keys.a||keys.arrowleft||touchActions.left, goR=keys.d||keys.arrowright||touchActions.right;
    player.block=!!(keys[' ']||keys.shift||touchActions.block);
    let speed=205*scale;
    if (goL && !goR && !player.block) player.x-=speed*dt;
    if (goR && !goL && !player.block) player.x+=speed*dt;
    if ((goL||goR) && !player.attack) player.step+=dt*10;
    player.x=clamp(player.x,minX,maxX);
    // Rival closes distance and picks shots, with readable pauses.
    rival.block = rival.hp<34 && Math.random()<.012;
    if (dist>105*scale) rival.x += rival.x>player.x ? -115*scale*dt : 115*scale*dt;
    else if (dist<72*scale) rival.x += rival.x>player.x ? 74*scale*dt : -74*scale*dt;
    if (Math.random()<dt*.6 && dist<155*scale && rival.cool<=0) attack(rival,Math.random()<(mode==='mma'?.36:.8)?'jab':(mode==='mma'?'kick':'heavy'));
    [player,rival].forEach(f=>{f.attack=Math.max(0,f.attack-dt);f.cool=Math.max(0,f.cool-dt);f.hit=Math.max(0,f.hit-dt);f.flash=Math.max(0,f.flash-dt);f.knock*=Math.pow(.025,dt);f.x=clamp(f.x+f.knock*dt,minX,maxX);});
    // Hit connects near the active part of each animation.
    [player,rival].forEach(f=>{
      if(f.attack>0 && !f.didHit && f.attack<.21){
        const enemy=f===player?rival:player;
        if(Math.abs(f.x-enemy.x)<(f.attackType==='kick'?145:122)*scale){
          f.didHit=true; const blocking=enemy.block; const base=f.attackType==='jab'?9:f.attackType==='kick'?18:16;
          const damage=blocking?base*.22:base*rand(.83,1.17); enemy.hp=Math.max(0,enemy.hp-damage); enemy.hit=.23; enemy.flash=.13; enemy.knock=(f.face)* (blocking?60:180)*scale; updateHealth();
          if(!blocking){makeSparks((f.x+enemy.x)/2, floor-65*scale); popHit(f.attackType==='jab'?'ЧЁТКО!':f.attackType==='kick'?'ЛОУ-КИК!':'МОЩНО!');}
          else if(f===player) popHit('БЛОК!');
          if(enemy.hp<=0) finish(f===player?'win':'lose','НОКАУТ');
        }
      }
      if(f.attack<=0) f.didHit=false;
    });
    timeLeft=Math.max(0,timeLeft); $('#timer').textContent=`${String(Math.floor(timeLeft/60)).padStart(2,'0')}:${String(Math.floor(timeLeft%60)).padStart(2,'0')}`;
    particles=particles.filter(p=>p.life>0); particles.forEach(p=>{p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=330*dt;p.life-=dt;});
  }
  function attack(f,type) {
    if(!active||!f||f.cool>0||f.block)return;
    f.attack=type==='jab'?.31:type==='kick'?.48:.42; f.attackType=type; f.cool=type==='jab'?.38:type==='kick'?.78:.68; f.didHit=false; f.stamina=Math.max(0,f.stamina-(type==='jab'?5:12));
  }
  function updateHealth(){
    if(!player||!rival)return;
    $('#player-health').style.width=player.hp+'%'; $('#enemy-health').style.width=rival.hp+'%';
    $('#player-health-text').textContent=Math.ceil(player.hp); $('#enemy-health-text').textContent=Math.ceil(rival.hp);
  }
  function finish(result,reason){if(ended)return;ended=true;active=false;$('#result-title').textContent=result==='win'?'ПОБЕДА!':'ПОРАЖЕНИЕ';$('#result-title').style.color=result==='win'?'#c5f36a':'#f34c3c';$('#result-copy').textContent=reason==='НОКАУТ'?(result==='win'?'Красиво. Этот октагон теперь твой.':'Тяжёлый бой. Реванш ждёт.'):(result==='win'?'Ты забираешь раунд по очкам.':'Соперник оказался точнее по очкам.');$('#result-overlay').classList.remove('hidden');}
  function makeSparks(x,y){for(let i=0;i<8;i++)particles.push({x,y,vx:rand(-160,160),vy:rand(-180,40),life:rand(.15,.4),size:rand(2,5)});}

  function render(){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const sx=w/900, sy=h/450; ctx.setTransform((window.devicePixelRatio||1)*sx,0,0,(window.devicePixelRatio||1)*sy,0,0);
    const g=ctx.createLinearGradient(0,0,0,450);g.addColorStop(0,'#171924');g.addColorStop(.6,'#10131b');g.addColorStop(1,'#20212b');ctx.fillStyle=g;ctx.fillRect(0,0,900,450);
    // Arena lights and crowd
    for(let i=0;i<9;i++){let x=30+i*106;ctx.fillStyle='rgba(255,255,255,.025)';ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+35,0);ctx.lineTo(x+110,215);ctx.lineTo(x-45,215);ctx.fill();}
    ctx.fillStyle='#090b11';ctx.fillRect(0,110,900,115);
    for(let i=0;i<145;i++){let x=(i*73)%900,y=124+((i*41)%83);ctx.fillStyle=['#323440','#49434a','#292d37','#5b4747','#343741'][i%5];ctx.globalAlpha=.32+((i%4)*.1);ctx.beginPath();ctx.arc(x,y,2+(i%3),0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
    // corner lights and arena banners
    ctx.fillStyle='#f34c3c';ctx.globalAlpha=.85;ctx.fillRect(60,112,172,3);ctx.fillRect(668,112,172,3);ctx.globalAlpha=.18;ctx.fillRect(60,115,172,46);ctx.fillRect(668,115,172,46);ctx.globalAlpha=1;
    ctx.font='800 11px Manrope, sans-serif';ctx.fillStyle='#f0eee9';ctx.globalAlpha=.6;ctx.fillText('К Л Е Т К А',83,144);ctx.fillText(mode==='boxing'?'БОКС · РАУНД 1':'MMA · РАУНД 1',678,144);ctx.globalAlpha=1;
    // cage / ring geometry
    const floor=354;ctx.fillStyle='#171a23';ctx.fillRect(0,202,900,162);
    for(let y=225;y<348;y+=40){ctx.strokeStyle='rgba(218,220,227,.18)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(900,y);ctx.stroke();}
    [25,875].forEach(x=>{ctx.strokeStyle='rgba(243,76,60,.64)';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(x,204);ctx.lineTo(x,floor);ctx.stroke();});
    ctx.fillStyle='#252833';ctx.fillRect(0,floor,900,96);ctx.strokeStyle='rgba(255,255,255,.1)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,floor);ctx.lineTo(900,floor);ctx.stroke();
    ctx.fillStyle='rgba(243,76,60,.08)';ctx.beginPath();ctx.ellipse(450,368,260,28,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(243,76,60,.21)';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(450,368,260,28,0,0,Math.PI*2);ctx.stroke();
    // canvas coordinate fighters normalized to 900 width
    const scale=Math.min(h/420,1.12), p={...player,x:player.x/sx}, r={...rival,x:rival.x/sx};
    drawFighter(p,floor,scale);drawFighter(r,floor,scale);
    // floor sparks
    particles.forEach(p=>{ctx.globalAlpha=clamp(p.life*3,0,1);ctx.fillStyle='#ffb04d';ctx.beginPath();ctx.arc(p.x/sx,p.y/sy,p.size,0,Math.PI*2);ctx.fill();});ctx.globalAlpha=1;
    // soft vignette
    const vg=ctx.createRadialGradient(450,210,130,450,210,550);vg.addColorStop(.4,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.42)');ctx.fillStyle=vg;ctx.fillRect(0,0,900,450);
  }
  function drawFighter(f,floor,scale){
    const x=f.x, face=f.face, walk=Math.sin(f.step||elapsed*7)*4, isPlayer=f.team==='player', baseY=floor;
    ctx.save();ctx.translate(x,baseY);ctx.scale(face,1);const s=scale;ctx.scale(s,s);
    ctx.globalAlpha=.28;ctx.fillStyle='#000';ctx.beginPath();ctx.ellipse(0,5,39,9,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    if(f.hit>0)ctx.translate(-face*7,0);
    const skin=isPlayer?'#c88d6c':'#b58b75', shade=isPlayer?'#9c614f':'#785b55', shorts=isPlayer?'#e74538':'#343a4b', glove=isPlayer?'#f1483d':'#dedbd4';
    // legs
    ctx.strokeStyle=skin;ctx.lineWidth=15;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(-10,-51);ctx.lineTo(-17+walk,-17);ctx.lineTo(-23+walk,0);ctx.moveTo(12,-51);ctx.lineTo(20-walk,-18);ctx.lineTo(27-walk,0);ctx.stroke();
    ctx.fillStyle='#151720';ctx.beginPath();ctx.ellipse(-24+walk,0,17,7,-.07,0,Math.PI*2);ctx.ellipse(28-walk,0,17,7,.05,0,Math.PI*2);ctx.fill();
    // shorts and core
    ctx.fillStyle=shorts;ctx.beginPath();ctx.moveTo(-28,-122);ctx.lineTo(26,-122);ctx.lineTo(34,-59);ctx.quadraticCurveTo(0,-48,-31,-59);ctx.closePath();ctx.fill();ctx.fillStyle='#f4c55d';ctx.fillRect(-27,-121,54,5);
    ctx.fillStyle=skin;ctx.beginPath();ctx.moveTo(-22,-206);ctx.quadraticCurveTo(-37,-189,-29,-125);ctx.lineTo(27,-125);ctx.quadraticCurveTo(35,-182,22,-206);ctx.closePath();ctx.fill();
    ctx.fillStyle=shade;ctx.globalAlpha=.3;ctx.beginPath();ctx.ellipse(0,-148,9,26,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    // arms positions and striking pose
    const punching=f.attack>0, heavy=punching&&f.attackType!=='jab';
    const frontX=punching? (f.attackType==='kick'?42:76):31, frontY=punching?(f.attackType==='kick'?-125:-176):-171;
    ctx.strokeStyle=skin;ctx.lineWidth=17;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(20,-192);ctx.lineTo(42,-165);ctx.lineTo(frontX,frontY);ctx.moveTo(-21,-192);ctx.lineTo(-38,-158);ctx.lineTo(-25,-139);ctx.stroke();
    // wraps
    ctx.fillStyle=isPlayer?'#fff1dc':'#ece8df';ctx.beginPath();ctx.arc(frontX,frontY,heavy?14:12,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=glove;ctx.beginPath();ctx.ellipse(frontX+8,frontY-2,heavy?17:14,heavy?15:12,-.2,0,Math.PI*2);ctx.fill();ctx.fillStyle=shade;ctx.globalAlpha=.16;ctx.beginPath();ctx.ellipse(frontX+5,frontY+2,7,4,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
    ctx.fillStyle=glove;ctx.beginPath();ctx.ellipse(-25,-139,15,13,.1,0,Math.PI*2);ctx.fill();
    if(f.attack>0 && f.attackType==='kick'){
      ctx.strokeStyle=skin;ctx.lineWidth=18;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(7,-69);ctx.lineTo(39,-92);ctx.lineTo(88,-116);ctx.stroke();
      ctx.fillStyle='#171822';ctx.beginPath();ctx.ellipse(98,-119,19,8,-.25,0,Math.PI*2);ctx.fill();
    }
    // head
    ctx.fillStyle=skin;ctx.beginPath();ctx.ellipse(0,-225,24,30,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=isPlayer?'#211c22':'#24212a';ctx.beginPath();ctx.arc(0,-238,25,Math.PI,Math.PI*2);ctx.quadraticCurveTo(20,-265,23,-235);ctx.fill();
    ctx.strokeStyle='#53372f';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(4,-224);ctx.lineTo(12,-223);ctx.moveTo(7,-211);ctx.quadraticCurveTo(14,-208,18,-212);ctx.stroke();ctx.fillStyle='#2e2525';ctx.beginPath();ctx.arc(11,-228,2,0,Math.PI*2);ctx.fill();
    // sweat/headband
    if(isPlayer){ctx.strokeStyle='#ef493d';ctx.lineWidth=5;ctx.beginPath();ctx.arc(0,-231,24,Math.PI*1.1,Math.PI*1.92);ctx.stroke();}
    // block guard
    if(f.block){ctx.strokeStyle=skin;ctx.lineWidth=17;ctx.beginPath();ctx.moveTo(19,-194);ctx.lineTo(34,-219);ctx.moveTo(-20,-194);ctx.lineTo(-34,-217);ctx.stroke();ctx.fillStyle=glove;ctx.beginPath();ctx.arc(34,-221,14,0,Math.PI*2);ctx.arc(-34,-221,14,0,Math.PI*2);ctx.fill();}
    if(f.flash>0){ctx.globalCompositeOperation='screen';ctx.fillStyle='rgba(255,255,255,.55)';ctx.beginPath();ctx.ellipse(0,-180,35,70,0,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }
  // Keep canvas's logical 900x450 drawing coordinates aligned while responsive CSS scales it.
})();