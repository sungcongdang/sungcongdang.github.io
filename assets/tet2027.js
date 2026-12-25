/* Công Khống Đảng – Sủng Công Đảng · Xuân Đinh Mùi 2027 */
(function () {
  'use strict';
  if (window.SCDTet2027) return;
  const MODE_KEY = 'scd_tet2027_mode';
  const FX_KEY = 'scd_tet2027_effects';
  const TET = Date.parse('2027-02-06T00:00:00+07:00');
  const END = Date.parse('2027-02-11T00:00:00+07:00');
  const DAY = 86400000;
  const root = document.documentElement;
  const body = document.body;
  const reader = /(?:^|\/)read\.html$/i.test(location.pathname);
  const home = /\/(?:index\.html)?$/i.test(location.pathname);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function read(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
  function write(key, value) { try { localStorage.setItem(key, value); } catch (_) {} }
  function valid(value) { return ['royal', 'night', 'off'].includes(value); }
  const query = new URLSearchParams(location.search).get('tet');
  let mode = valid(query) ? query : (valid(read(MODE_KEY)) ? read(MODE_KEY) : 'royal');
  let effects = read(FX_KEY) !== 'off';
  let frame = 0, timer = 0, previous = 0, lastPaint = 0, lastPointer = 0;
  let width = 0, height = 0, readerBounds = null, longChapter = false, petals = [], sparks = [];
  const originalTheme = document.querySelector('meta[name="theme-color"]')?.content || '#f7b7cd';
  body.classList.toggle('tet-reader', reader);

  function element(tag, cls, html, decorative = false) {
    const el = document.createElement(tag);
    el.className = cls;
    if (html) el.innerHTML = html; // Only authored, static artwork; no external input.
    if (decorative) el.setAttribute('aria-hidden', 'true');
    return el;
  }
  const svg = (content, box, cls = '') => `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" viewBox="${box}" fill="none" aria-hidden="true" focusable="false">${content}</svg>`;
  function flower(x, y, color, size = 1) {
    return `<g transform="translate(${x} ${y}) scale(${size})" fill="${color}">${[0,72,144,216,288].map(a => `<ellipse rx="3.6" ry="6" cy="-4.7" transform="rotate(${a})"/>`).join('')}<circle r="1.8" fill="#d6a34e"/></g>`;
  }
  const branch = `<path d="M0 100Q95 50 175 30M60 68L65 25M105 48L130 75M140 37L148 4" stroke="#b68a54" stroke-width="2"/>${flower(65,25,'#e7a6af')}${flower(97,53,'#f5c46b',.8)}${flower(130,75,'#f2bf65')}${flower(148,4,'#e7a6af')}${flower(175,30,'#e7a6af')}`;
  function lantern(x, y) {
    return `<g class="tet-lantern"><path d="M${x} 0v${y}" stroke="#ae7b37"/><ellipse cx="${x}" cy="${y+12}" rx="13" ry="16" fill="#9f2c3d" stroke="#e1b56c"/><ellipse cx="${x}" cy="${y+12}" rx="7" ry="16" stroke="#db9e52" stroke-opacity=".6"/><path d="M${x-7} ${y-4}h14m-14 32h14m-7 0v12m-3-7v7m6-7v7" stroke="#e1b56c"/></g>`;
  }
  const top = element('div', 'tet-decor tet-top', svg(`<path d="M0 2Q300 30 600 3Q900 30 1200 2" stroke="#c39652"/>${[85,245,405,795,955,1115].map((x,i) => lantern(x, i%2 ? 4 : 0)).join('')}<g transform="translate(0 -10) scale(.6)">${branch}</g><g transform="translate(1200 -10) scale(-.6 .6)">${branch}</g>`, '0 0 1200 50'), true);
  body.append(top);
  if (!reader) {
    for (const [side, text, icons] of [['left','Xuân an khang · Lộc đầy nhà','🧧'],['right','Tết sum vầy · Phúc quanh năm','🌼']]) {
      const words = text.split(/\s+/).map(word => `<span class="tet-word">${word}</span>`).join('');
      body.append(element('div', `tet-decor tet-side tet-side-${side}`, `<div class="tet-couplet">${words}</div><small>${icons}</small>`, true));
    }
  }

  let countdown;
  const hero = home ? document.querySelector('.hero-card') : null;
  if (hero) {
    const goat = svg(`<circle cx="50" cy="48" r="43" stroke="currentColor"/><circle cx="50" cy="48" r="38" stroke="currentColor" stroke-opacity=".4"/><path d="M35 33c-14-18-24 9-9 13m39-13c14-18 24 9 9 13M35 39l-12 4 10 8m32-12 12 4-10 8M35 37q15-11 30 0l-5 26-10 9-10-9Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M41 50h2m14 0h2m-12 9 3 3 3-3m-3 3v6" stroke="currentColor" stroke-linecap="round"/><text x="50" y="103" text-anchor="middle" fill="currentColor" font-family="Georgia,serif" font-size="12" letter-spacing="4">2027</text>`, '0 0 100 110', 'tet-seal');
    const banner = element('section', 'tet-decor tet-banner', `${svg(branch,'0 0 190 130','tet-banner-branch')}<div><small>Tết Việt · Mùa sum vầy</small><h2>Xuân Đinh Mùi</h2><p>Công Khống Đảng – Sủng Công Đảng<br>Gửi người thương một mùa đọc an yên.</p><span class="tet-countdown"></span></div>${goat}`);
    banner.setAttribute('aria-label', 'Xuân Đinh Mùi 2027');
    hero.append(banner);
    countdown = banner.querySelector('.tet-countdown');
    // No live region: a ticking clock must not interrupt screen readers.
  }
  if (!reader) {
    const divider = document.querySelector('.divider-double');
    if (divider) {
      const crackers=svg('<path d="M12 1v40" stroke="#b98b42"/><g fill="#a32d40" stroke="#d6b36f"><rect x="2" y="6" width="8" height="5" rx="1"/><rect x="14" y="12" width="8" height="5" rx="1"/><rect x="2" y="18" width="8" height="5" rx="1"/><rect x="14" y="24" width="8" height="5" rx="1"/></g><path d="m12 35-4 7m4-7 4 7" stroke="#d6b36f"/>','0 0 24 44');
      divider.after(element('div','tet-decor tet-divider',`✿ ${crackers} 🧧 ${crackers} ✿`,true));
    }
    const footer = document.querySelector('.site-footer');
    if (footer) {
      const village = `<path d="M10 86h660M40 86V62h64v24m-70-24 38-21 38 21Zm112 24V51h65v35m-73-35 40-24 40 24Zm144 35V48h76v38m-85-38 47-29 47 29Zm142 38V56h65v30m-72-30 40-25 40 25Zm126 30V61h65v25m-72-25 40-23 40 23Z" stroke="currentColor" stroke-width="1.3"/><path d="M63 86V69h16v17m87 0V60h16v26m124 0V58h20v28m132 0V65h16v21m109 0V70h18v16M120 86V43m0 6q-22-22-8-28m8 35q23-30 15-36M520 86V41m0 8q-20-20-13-30m13 40q22-24 18-38" stroke="currentColor"/>${flower(112,22,'#d78c99',.6)}${flower(135,22,'#d78c99',.7)}${flower(507,20,'#d9aa52',.7)}${flower(538,23,'#d9aa52',.6)}<rect x="224" y="65" width="14" height="14" rx="2" stroke="currentColor"/><path d="m224 65 14 14m0-14-14 14m23-9h9m-9 4h9" stroke="currentColor"/>`;
      footer.prepend(element('div','tet-decor tet-footer',`${svg(village,'0 0 680 95')}<p>Phố xuân đèn ấm · Mai đào đón lộc · Đinh Mùi 2027</p>`,true));
    }
  }

  const controls = element('div','tet-controls','<span class="tet-controls-label">🧧 Sắc xuân 2027</span>');
  controls.setAttribute('role','group'); controls.setAttribute('aria-label','Trang trí Tết Đinh Mùi 2027');
  for (const [value,label,title] of [['royal','Hoàng kim','Hoàng Kim Cung Đình / Xuân Hồng Đào'],['night','Giao thừa','Đêm Giao Thừa Pháo Hoa'],['off','Tắt','Trở về giao diện mặc định']]) {
    const button = element('button','',null); button.type='button'; button.dataset.tetMode=value;
    button.textContent=label; button.title=title; button.onclick=()=>setMode(value,true); controls.append(button);
  }
  const fx = element('button','tet-effects');fx.type='button';
  fx.onclick=()=>{effects=!effects;write(FX_KEY,effects?'on':'off');update();};controls.append(fx);
  const host = reader ? document.querySelector('.reader-toolbar') : (document.querySelector('.hero-card') || document.querySelector('.wrap')?.firstElementChild);
  if (host) host.after(controls); else body.prepend(controls);

  const canvas = element('canvas','tet-decor');canvas.id='tet2027-canvas';canvas.setAttribute('aria-hidden','true');body.append(canvas);
  const ctx=canvas.getContext('2d');
  function privateMode() { return body.classList.contains('scd-stealth-active') || root.classList.contains('scd-privacy-pending'); }
  function blocked() { return mode==='off' || privateMode() || document.hidden; }
  function motion() { return !!ctx && !blocked() && effects && !reduced.matches && !(reader && (width<900 || longChapter)); }
  function countdownText(now=Date.now()) {
    if (now<TET) {
      const total=Math.max(0,Math.ceil((TET-now)/1000));
      const d=Math.floor(total/86400),h=Math.floor(total%86400/3600),m=Math.floor(total%3600/60),s=total%60;
      return `Còn ${d} ngày · ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} tới Giao thừa Xuân Đinh Mùi 2027`;
    }
    if (now<END) return `Mùng ${Math.floor((now-TET)/DAY)+1} Tết · Chúc mừng năm mới Đinh Mùi 2027! Vạn sự an lành, trọn mùa yêu thương.`;
    return 'Xuân Đinh Mùi 2027 · An khang, như ý, bình an suốt bốn mùa.';
  }
  function tick() { if(countdown)countdown.textContent=countdownText(); }
  function statusColor() {
    if(privateMode())return;
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=mode==='royal'?'#fdf4e7':mode==='night'?'#160b12':
      body.classList.contains('theme-oled')?'#000000':body.classList.contains('theme-dark')?'#111217':body.classList.contains('theme-ancient')?'#f3ead8':originalTheme;
  }
  function update() {
    controls.querySelectorAll('[data-tet-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tetMode===mode)));
    fx.textContent=reduced.matches?'Cánh hoa: Giảm chuyển động':`Cánh hoa: ${effects?'Bật':'Tắt'}`;
    fx.setAttribute('aria-pressed',String(effects&&!reduced.matches));fx.disabled=mode==='off'||reduced.matches;
    body.classList.toggle('tet-paused',blocked()||!effects||reduced.matches);
    clearInterval(timer);timer=0;if(!blocked()&&countdown){tick();timer=setInterval(tick,1000);}
    if(frame)cancelAnimationFrame(frame);frame=0;previous=0;lastPaint=0;
    if(ctx)ctx.clearRect(0,0,width,height);
    sparks=[];
    if(motion())frame=requestAnimationFrame(draw);
    statusColor();
  }
  function setMode(next,persist=false) {
    if(!valid(next))return;
    mode=next;if(persist)write(MODE_KEY,mode);
    body.classList.toggle('tet-on',mode!=='off');body.classList.toggle('tet-theme-royal',mode==='royal');body.classList.toggle('tet-theme-night',mode==='night');
    update();window.dispatchEvent(new CustomEvent('scd-tet-change',{detail:{mode}}));
  }
  function resize() {
    longChapter=reader&&(document.getElementById('chapter-content')?.textContent.length||0)>14000;
    width=innerWidth;height=innerHeight;const dpr=Math.min(devicePixelRatio||1,1.5);
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);if(ctx)ctx.setTransform(dpr,0,0,dpr,0,0);
    const shell=document.querySelector('.wrap-reader');readerBounds=shell?.getBoundingClientRect()||null;
    petals=Array.from({length:reader?8:width<600?16:30},(_,i)=>({x:Math.random()*width,y:Math.random()*height,r:2+Math.random()*3,s:8+Math.random()*11,a:Math.random()*6.28,gold:i%3===0,dust:i%4===0}));
    update();
  }
  function draw(time) {
    frame=0;if(!motion())return;
    // Cap at 30 fps; time-based travel behaves consistently on high refresh displays.
    if(lastPaint&&time-lastPaint<32){frame=requestAnimationFrame(draw);return;}
    const dt=Math.min((time-(previous||time))/1000,.06);previous=time;lastPaint=time;
    ctx.clearRect(0,0,width,height);ctx.save();
    if(reader&&readerBounds){ctx.beginPath();ctx.rect(0,0,Math.max(0,readerBounds.left-18),height);const x=readerBounds.right+18;ctx.rect(x,0,Math.max(0,width-x),height);ctx.clip();}
    for(const p of petals){
      p.y+=p.s*dt;p.x+=(Math.sin(p.a)+.5)*7*dt;p.a+=dt*.4;
      if(p.y>height+10){p.y=-10;p.x=Math.random()*width;}if(p.x>width+10)p.x=-10;
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.fillStyle=p.gold?'#d2a249':'#df9aa6';
      ctx.beginPath();ctx.ellipse(0,0,p.dust?1:p.r,p.dust?1:p.r*.5,0,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    sparks=sparks.filter(p=>p.life>0);
    for(const p of sparks){p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=20*dt;ctx.globalAlpha=Math.max(0,p.life/.7);ctx.fillStyle='#dbad50';ctx.fillRect(p.x,p.y,2,2);}
    ctx.restore();frame=requestAnimationFrame(draw);
  }
  document.addEventListener('pointermove',e=>{
    if(reader||e.pointerType==='touch'||!motion()||performance.now()-lastPointer<110)return;lastPointer=performance.now();
    if(sparks.length<40)sparks.push({x:e.clientX,y:e.clientY,vx:0,vy:10,life:.4});
  },{passive:true});
  document.addEventListener('pointerdown',e=>{
    if(reader||!motion()||e.button!==0||e.target.closest('button,a,input,textarea,select,[contenteditable],dialog'))return;
    for(let i=0;i<10&&sparks.length<40;i++){const a=i*Math.PI/5;sparks.push({x:e.clientX,y:e.clientY,vx:Math.cos(a)*36,vy:Math.sin(a)*36,life:.7});}
  },{passive:true});
  // The reader's own palette takes priority when explicitly selected.
  if(reader)document.addEventListener('click',e=>{if(e.target.closest('[data-theme]'))setMode('off',true);});
  window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',update);
  window.addEventListener('scd-stealth-change',update);
  window.addEventListener('scd-reader-chapter',resize);
  window.addEventListener('scd-app-theme',()=>setMode('off',true));
  window.addEventListener('pagehide',()=>{if(frame)cancelAnimationFrame(frame);frame=0;clearInterval(timer);timer=0;});
  window.addEventListener('pageshow',update);
  reduced.addEventListener?.('change',update);
  window.addEventListener('storage',e=>{if(e.key===MODE_KEY)setMode(valid(e.newValue)?e.newValue:'royal');if(e.key===FX_KEY){effects=e.newValue!=='off';update();}});
  let lastBodyClass='',lastRootClass='';
  new MutationObserver(()=>{
    const next=body.className+'|'+root.className;
    const old=lastBodyClass+'|'+lastRootClass;
    if(next===old)return;lastBodyClass=body.className;lastRootClass=root.className;
    // Do not schedule recurring attribute writes from this observer.
    update();
  }).observe(body,{attributes:true,attributeFilter:['class']});
  new MutationObserver(update).observe(root,{attributes:true,attributeFilter:['class']});
  window.SCDTet2027={get mode(){return mode;},setMode:next=>setMode(next,true),countdownText,syncTheme:statusColor};
  resize();setMode(mode);
})();
