/* =========================================================
   CÔNG KHỐNG ĐẢNG – SỦNG CÔNG ĐẢNG | BỘ THEME GIÁNG SINH 2026
   SIÊU LỒNG LỘN & ĐỒNG BÓNG MAX LEVEL (v5)
   Nút chuyển 3 chế độ 1 chạm:
   1. 'royal'  -> 👑 Đêm Hội Đỏ-Thông (Kẻ Tartan Hoàng Gia × Rèm Đèn × Làng Tuyết)
   2. 'aurora' -> 🌌 Đêm Tuyết Phát Sáng (Đêm Cực Quang Lấp Lánh × Hoàng Kim Rực Cháy)
   3. 'off'    -> 🌸 Pastel Thường Ngày
   ========================================================= */
(function () {
  const MODE_KEY = 'scd_xmas_2026_theme_mode';
  const isReaderPage =
    document.body.classList.contains('theme-cream') ||
    document.body.classList.contains('theme-dark') ||
    document.body.classList.contains('theme-sepia') ||
    document.body.classList.contains('theme-mint') ||
    /\/read\.html/i.test(window.location.pathname);

  // Cho phép test nhanh qua URL ?xmas=aurora hoặc ?xmas=royal
  const urlMatch = window.location.search.match(/[?&]xmas=(royal|aurora|off)/i);
  let mode = urlMatch ? urlMatch[1].toLowerCase() : (localStorage.getItem(MODE_KEY) || 'royal');
  if (!['royal', 'aurora', 'off'].includes(mode)) {
    mode = 'royal';
  }

  // 1. Mái lá thông đôi + Đèn chùm nhấp nháy + Trái châu đung đưa
  const lights = document.createElement('div');
  lights.className = 'xmas-lights';
  lights.setAttribute('aria-hidden', 'true');
  const bulbCount = window.innerWidth < 640 ? 22 : 42;
  const baubles = ['🎄', '🔔', '🎁', '🌟', '❄️', '🎀', '🧦', '🦌'];
  for (let i = 0; i < bulbCount; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'xmas-bulb';
    lights.appendChild(bulb);

    if (!isReaderPage && i % 3 === 1) {
      const hang = document.createElement('span');
      hang.className = 'xmas-bauble-hang' + (i % 6 === 1 ? ' long' : '');
      const thread = document.createElement('span');
      thread.className = 'xmas-bauble-thread';
      const icon = document.createElement('span');
      icon.className = 'xmas-bauble-icon';
      icon.textContent = baubles[Math.floor(i / 3) % baubles.length];
      hang.appendChild(thread);
      hang.appendChild(icon);
      lights.appendChild(hang);
    }
  }
  document.body.appendChild(lights);

  // 2. Hai Rèm Lá Thông + Nơ Đỏ + Đèn Lồng Dọc Hai Sườn Màn Hình & Làng Tuyết Chân Trang
  let santa = null;
  let leftPillar = null;
  let rightPillar = null;
  let villageFooter = null;

  if (!isReaderPage) {
    santa = document.createElement('div');
    santa.className = 'xmas-santa-fly';
    santa.setAttribute('aria-hidden', 'true');
    santa.textContent = '🌟✨🛷🎅👑🎁🦌🦌🦌❄️✨';
    document.body.appendChild(santa);

    const sideIconsLeft = ['🎀', '🎄', '🔔', '🎁', '⛄', '🌟', '🧦', '🦌'];
    const sideIconsRight = ['🎀', '🦌', '🌟', '⛄', '🎁', '🔔', '🎄', '🧦'];

    leftPillar = document.createElement('div');
    leftPillar.className = 'xmas-side-pillar left';
    leftPillar.setAttribute('aria-hidden', 'true');
    sideIconsLeft.forEach(function (ic) {
      const sp = document.createElement('span');
      sp.className = 'xmas-side-ornament';
      sp.textContent = ic;
      leftPillar.appendChild(sp);
    });
    document.body.appendChild(leftPillar);

    rightPillar = document.createElement('div');
    rightPillar.className = 'xmas-side-pillar right';
    rightPillar.setAttribute('aria-hidden', 'true');
    sideIconsRight.forEach(function (ic) {
      const sp = document.createElement('span');
      sp.className = 'xmas-side-ornament';
      sp.textContent = ic;
      rightPillar.appendChild(sp);
    });
    document.body.appendChild(rightPillar);

    // Làng Tuyết Cổ Tích chạy dọc dưới chân màn hình
    villageFooter = document.createElement('div');
    villageFooter.className = 'xmas-village-footer';
    villageFooter.setAttribute('aria-hidden', 'true');
    const villageItems = window.innerWidth < 640
      ? ['🎄', '⛄', '🏠', '🎅', '🎄', '🦌', '🎁']
      : ['🎄', '🌲', '⛄', '🏠', '🎄', '🦌', '🎅', '🎁', '🏠', '⛄', '🌲', '🎄', '🧸'];
    villageItems.forEach(function (v) {
      const el = document.createElement('span');
      el.className = 'xmas-village-item';
      el.textContent = v;
      villageFooter.appendChild(el);
    });
    document.body.appendChild(villageFooter);
  }

  // 3. Vương Miện Nguyệt Quế + Mái Tuyết Đọng + Banner Đếm Ngược Giáng Sinh trên Hero Card
  const heroCard = document.querySelector('.hero-card');
  if (heroCard && !heroCard.querySelector('.xmas-hero-snowcap')) {
    const snowcap = document.createElement('div');
    snowcap.className = 'xmas-hero-snowcap';
    snowcap.setAttribute('aria-hidden', 'true');
    heroCard.appendChild(snowcap);

    const crown = document.createElement('div');
    crown.className = 'xmas-hero-crown';
    crown.setAttribute('aria-hidden', 'true');
    crown.textContent = '👑 MÙA LỄ HỘI GIÁNG SINH HOÀNG GIA 2026 👑';
    heroCard.appendChild(crown);
  }

  function getXmasCountdownText() {
    const now = new Date();
    const year = now.getMonth() === 11 && now.getDate() > 26 ? now.getFullYear() + 1 : now.getFullYear();
    const xmas = new Date(year, 11, 25, 0, 0, 0);
    const diff = xmas.getTime() - now.getTime();
    if (diff <= 0 && now.getMonth() === 11 && (now.getDate() === 24 || now.getDate() === 25)) {
      return '🎉 Merry Christmas! Đêm Giáng Sinh Rực Rỡ!';
    }
    const days = Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
    return `⏳ Còn ${days} ngày tới Giáng Sinh`;
  }

  const heroBadge = document.querySelector('.hero-badge');
  if (heroBadge && !document.querySelector('.xmas-banner-pill')) {
    const pill = document.createElement('div');
    pill.className = 'xmas-banner-pill';
    pill.innerHTML =
      `<span>🎅 Giáng Sinh Lồng Lộn · Ôm Công Bảo Ấm Áp Mùa Đông 🎄✨</span>` +
      `<span class="xmas-countdown-chip">${getXmasCountdownText()}</span>`;
    heroBadge.insertAdjacentElement('afterend', pill);
  }

  const divider = document.querySelector('.divider-double');
  if (divider && !document.querySelector('.xmas-garland-bar')) {
    const garland = document.createElement('div');
    garland.className = 'xmas-garland-bar';
    garland.setAttribute('aria-hidden', 'true');
    garland.textContent = '🌟 ❄️ 🎄 🔔 🎁 🎀 🦌 🎅 🦌 🎀 🎁 🔔 🎄 ❄️ 🌟';
    divider.insertAdjacentElement('afterend', garland);
  }

  // 4. Bão tuyết & Kim tuyến Vàng Kim đa tầng trên Canvas
  const canvas = document.createElement('canvas');
  canvas.id = 'xmas-snow-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  let width = 0;
  let height = 0;
  let flakes = [];
  let animId = null;

  const flakeCount = isReaderPage
    ? (window.innerWidth < 640 ? 24 : 38)
    : (window.innerWidth < 640 ? 70 : 140);

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }

  function createFlakes() {
    flakes = [];
    const glyphs = ['❄️', '❅', '❆', '✨', '🌟', '🎀', '🔔'];
    for (let i = 0; i < flakeCount; i++) {
      const isGlyph = !isReaderPage && i % 4 === 0;
      const isGoldDust = !isGlyph && i % 3 === 0;
      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: isGlyph ? Math.random() * 9 + 12 : Math.random() * 3.6 + 1.6,
        speedY: Math.random() * 1.35 + 0.65,
        speedX: Math.random() * 0.8 - 0.4,
        opacity: Math.random() * 0.5 + 0.48,
        isGlyph,
        isGoldDust,
        glyph: glyphs[i % glyphs.length],
        spin: Math.random() * Math.PI * 2
      });
    }
  }

  function drawSnow() {
    if (mode === 'off') return;
    ctx.clearRect(0, 0, width, height);
    const isAuroraOrDark = mode === 'aurora' || document.body.classList.contains('theme-dark');

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (f.isGlyph) {
        ctx.save();
        ctx.globalAlpha = f.opacity;
        ctx.font = `${Math.round(f.r)}px sans-serif`;
        ctx.fillStyle = isAuroraOrDark ? '#fde047' : (i % 8 === 0 ? '#d97706' : '#e11d48');
        ctx.fillText(f.glyph, f.x, f.y);
        ctx.restore();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        if (f.isGoldDust) {
          ctx.fillStyle = `rgba(253, 224, 71, ${Math.min(1, f.opacity + 0.25)})`;
          ctx.shadowColor = 'rgba(250, 204, 21, 0.95)';
          ctx.shadowBlur = 10;
        } else {
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, f.opacity + 0.35)})`;
          ctx.shadowColor = isAuroraOrDark ? 'rgba(255,255,255,0.85)' : 'rgba(225, 29, 72, 0.45)';
          ctx.shadowBlur = 7;
        }
        ctx.fill();
        ctx.restore();
      }

      f.y += f.speedY;
      f.x += f.speedX + Math.sin(f.y * 0.017 + f.spin) * 0.5;

      if (f.y > height + 22) {
        f.y = -18;
        f.x = Math.random() * width;
      }
      if (f.x > width + 22) f.x = -18;
      if (f.x < -22) f.x = width + 18;
    }

    animId = requestAnimationFrame(drawSnow);
  }

  // 5. Vệt bụi sao vàng bay lấp lánh theo con trỏ chuột + Pháo hoa Noel khi click
  let lastTrailTime = 0;
  const trailIcons = ['✨', '❄️', '⭐', '🌟'];
  document.addEventListener('mousemove', function (e) {
    if (mode === 'off' || isReaderPage) return;
    const now = Date.now();
    if (now - lastTrailTime < 55) return;
    lastTrailTime = now;
    const st = document.createElement('span');
    st.className = 'xmas-cursor-star';
    st.textContent = trailIcons[Math.floor(Math.random() * trailIcons.length)];
    st.style.left = e.clientX + 'px';
    st.style.top = e.clientY + 'px';
    document.body.appendChild(st);
    setTimeout(function () { st.remove(); }, 760);
  });

  const sparkIcons = ['❄️', '✨', '🎄', '🎁', '🌟', '🔔', '🍬', '🎀'];
  document.addEventListener('click', function (e) {
    if (mode === 'off' || isReaderPage) return;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const sp = document.createElement('span');
      sp.className = 'xmas-click-spark';
      sp.textContent = sparkIcons[(i + Math.floor(Math.random() * sparkIcons.length)) % sparkIcons.length];
      const angle = (Math.PI * 2 * i) / count + (Math.random() * 0.4 - 0.2);
      const dist = 42 + Math.random() * 46;
      sp.style.left = e.clientX + 'px';
      sp.style.top = e.clientY + 'px';
      sp.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      sp.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 20) + 'px');
      sp.style.setProperty('--rot', Math.round(Math.random() * 160 - 80) + 'deg');
      document.body.appendChild(sp);
      setTimeout(function () { sp.remove(); }, 960);
    }
  });

  // 6. Hộp nhạc chuông Giáng Sinh Jingle Bells
  let audioCtx = null;
  let isMusicPlaying = false;
  let musicTimer = null;
  let noteIdx = 0;

  const MELODY = [
    [659.25, 0.24], [659.25, 0.24], [659.25, 0.48],
    [659.25, 0.24], [659.25, 0.24], [659.25, 0.48],
    [659.25, 0.24], [783.99, 0.24], [523.25, 0.36], [587.33, 0.14], [659.25, 0.72],
    [698.46, 0.24], [698.46, 0.24], [698.46, 0.36], [698.46, 0.14],
    [698.46, 0.24], [659.25, 0.24], [659.25, 0.24], [659.25, 0.12], [659.25, 0.12],
    [659.25, 0.24], [587.33, 0.24], [587.33, 0.24], [659.25, 0.24], [587.33, 0.48], [783.99, 0.48],
    [659.25, 0.24], [659.25, 0.24], [659.25, 0.48],
    [659.25, 0.24], [659.25, 0.24], [659.25, 0.48],
    [659.25, 0.24], [783.99, 0.24], [523.25, 0.36], [587.33, 0.14], [659.25, 0.72],
    [698.46, 0.24], [698.46, 0.24], [698.46, 0.36], [698.46, 0.14],
    [698.46, 0.24], [659.25, 0.24], [659.25, 0.24], [659.25, 0.24],
    [783.99, 0.24], [783.99, 0.24], [698.46, 0.24], [587.33, 0.24], [523.25, 0.85]
  ];

  function playBellNote(freq, dur) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const overtone = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const overGain = audioCtx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.085, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur * 1.45);

    overGain.gain.setValueAtTime(0.001, now);
    overGain.gain.exponentialRampToValueAtTime(0.024, now + 0.01);
    overGain.gain.exponentialRampToValueAtTime(0.0005, now + dur * 0.9);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    overtone.connect(overGain);
    overGain.connect(audioCtx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + dur * 1.5);
    overtone.stop(now + dur);
  }

  function stepMelody() {
    if (!isMusicPlaying) return;
    const [freq, dur] = MELODY[noteIdx % MELODY.length];
    playBellNote(freq, dur);
    noteIdx++;
    const pause = noteIdx % MELODY.length === 0 ? 900 : dur * 1000;
    musicTimer = setTimeout(stepMelody, pause);
  }

  function stopMusic() {
    isMusicPlaying = false;
    if (musicTimer) {
      clearTimeout(musicTimer);
      musicTimer = null;
    }
    if (musicBtn) {
      musicBtn.classList.remove('is-playing');
      musicBtn.textContent = '🔔 Nhạc Noel';
    }
  }

  // 7. Cụm nút Đổi Chế Độ Noel (Royal <-> Aurora <-> Off) + Hộp Nhạc
  const controlsWrap = document.createElement('div');
  controlsWrap.className = 'xmas-controls-wrap';

  const modeBtn = document.createElement('button');
  modeBtn.type = 'button';
  modeBtn.className = 'xmas-mode-btn';
  modeBtn.title = 'Bấm để đổi chế độ Theme Giáng Sinh: Đêm Hội Đỏ-Thông / Đêm Tuyết Phát Sáng / Thường Ngày';
  controlsWrap.appendChild(modeBtn);

  let musicBtn = null;
  if (!isReaderPage) {
    musicBtn = document.createElement('button');
    musicBtn.type = 'button';
    musicBtn.className = 'xmas-music-btn';
    musicBtn.title = 'Bật/Tắt hộp nhạc chuông Jingle Bells';
    musicBtn.textContent = '🔔 Nhạc Noel';
    controlsWrap.appendChild(musicBtn);

    musicBtn.addEventListener('click', function () {
      if (isMusicPlaying) {
        stopMusic();
      } else {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        if (!audioCtx) audioCtx = new AudioContextClass();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        isMusicPlaying = true;
        musicBtn.classList.add('is-playing');
        musicBtn.textContent = '🎶 Jingle Bells...';
        stepMelody();
      }
    });
  }

  document.body.appendChild(controlsWrap);

  function syncMode() {
    document.body.classList.remove('xmas-theme-royal', 'xmas-theme-aurora', 'xmas-disabled');

    if (mode === 'off') {
      document.body.classList.add('xmas-disabled');
      lights.style.display = 'none';
      canvas.style.display = 'none';
      if (santa) santa.style.display = 'none';
      if (leftPillar) leftPillar.style.display = 'none';
      if (rightPillar) rightPillar.style.display = 'none';
      if (villageFooter) villageFooter.style.display = 'none';
      if (musicBtn) musicBtn.style.display = 'none';
      stopMusic();
      modeBtn.classList.add('is-off');
      modeBtn.textContent = '🌸 Noel: Tắt (Bấm để bật)';
      if (animId) {
        cancelAnimationFrame(animId);
        animId = null;
      }
      return;
    }

    // Đang ở chế độ Noel ('royal' hoặc 'aurora')
    if (!isReaderPage) {
      document.body.classList.add(mode === 'aurora' ? 'xmas-theme-aurora' : 'xmas-theme-royal');
    }
    lights.style.display = 'flex';
    canvas.style.display = 'block';
    if (santa) santa.style.display = 'block';
    if (leftPillar) leftPillar.style.display = '';
    if (rightPillar) rightPillar.style.display = '';
    if (villageFooter) villageFooter.style.display = 'flex';
    if (musicBtn) musicBtn.style.display = 'inline-flex';
    modeBtn.classList.remove('is-off');

    if (mode === 'royal') {
      modeBtn.textContent = '👑 Theme: Đêm Hội Đỏ-Thông (Đổi 🌌)';
    } else {
      modeBtn.textContent = '🌌 Theme: Đêm Tuyết Phát Sáng (Đổi 🌸)';
    }

    if (!animId) drawSnow();
  }

  modeBtn.addEventListener('click', function () {
    if (isReaderPage) {
      mode = mode === 'off' ? 'royal' : 'off';
    } else {
      mode = mode === 'royal' ? 'aurora' : (mode === 'aurora' ? 'off' : 'royal');
    }
    localStorage.setItem(MODE_KEY, mode);
    syncMode();
  });

  window.addEventListener('resize', resize);
  resize();
  createFlakes();
  syncMode();
})();
