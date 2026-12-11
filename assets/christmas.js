/* =========================================================
   CÔNG KHỐNG ĐẢNG – SỦNG CÔNG ĐẢNG | HIỆU ỨNG GIÁNG SINH 2026 (LỒNG LỘN)
   Tuyết rơi đa tầng + Bông tuyết ❄️ + Đèn nháy + Ông già Noel bay + Cây thông
   ========================================================= */
(function () {
  const STORAGE_KEY = 'scd_xmas_2026_enabled';
  const isReaderPage = document.body.classList.contains('theme-cream') ||
    document.body.classList.contains('theme-dark') ||
    document.body.classList.contains('theme-sepia') ||
    document.body.classList.contains('theme-mint');

  let enabled = localStorage.getItem(STORAGE_KEY);
  if (enabled === null) {
    enabled = '1';
  }
  let isXmasOn = enabled === '1';

  // 1. Dây đèn Giáng Sinh rực rỡ
  const lights = document.createElement('div');
  lights.className = 'xmas-lights';
  lights.setAttribute('aria-hidden', 'true');
  const bulbCount = window.innerWidth < 640 ? 18 : 34;
  for (let i = 0; i < bulbCount; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'xmas-bulb';
    lights.appendChild(bulb);
  }
  document.body.appendChild(lights);

  // 2. Ông già Noel cưỡi tuần lộc bay ngang bầu trời (chỉ hiện ở trang chủ để không rối mắt khi đọc)
  let santa = null;
  let cornerTree = null;
  if (!isReaderPage) {
    santa = document.createElement('div');
    santa.className = 'xmas-santa-fly';
    santa.setAttribute('aria-hidden', 'true');
    santa.textContent = '✨🛷🎅🦌🦌❄️';
    document.body.appendChild(santa);

    cornerTree = document.createElement('div');
    cornerTree.className = 'xmas-corner-tree';
    cornerTree.setAttribute('aria-hidden', 'true');
    cornerTree.textContent = '🎄🎁';
    document.body.appendChild(cornerTree);
  }

  // 3. Huy hiệu Giáng Sinh trên Hero Card
  const heroBadge = document.querySelector('.hero-badge');
  if (heroBadge && !document.querySelector('.xmas-banner-pill')) {
    const pill = document.createElement('div');
    pill.className = 'xmas-banner-pill';
    pill.textContent = '🎅 Giáng Sinh An Lành 2026 · Chúc các tình yêu đọc truyện thật vui 🎄❄️';
    heroBadge.insertAdjacentElement('afterend', pill);
  }

  // 4. Canvas tuyết rơi đa tầng (hạt tuyết + bông tuyết ❄️/✨)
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
    ? (window.innerWidth < 640 ? 22 : 34)
    : (window.innerWidth < 640 ? 40 : 75);

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }

  function createFlakes() {
    flakes = [];
    const glyphs = ['❄️', '❅', '✦'];
    for (let i = 0; i < flakeCount; i++) {
      const isGlyph = !isReaderPage && i % 6 === 0;
      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: isGlyph ? Math.random() * 6 + 10 : Math.random() * 3 + 1.4,
        speedY: Math.random() * 1.1 + 0.55,
        speedX: Math.random() * 0.6 - 0.3,
        opacity: Math.random() * 0.5 + 0.4,
        isGlyph,
        glyph: glyphs[i % glyphs.length],
        spin: Math.random() * Math.PI * 2
      });
    }
  }

  function drawSnow() {
    if (!isXmasOn) return;
    ctx.clearRect(0, 0, width, height);
    const isDark = document.body.classList.contains('theme-dark');

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (f.isGlyph) {
        ctx.save();
        ctx.globalAlpha = f.opacity;
        ctx.font = `${Math.round(f.r)}px sans-serif`;
        ctx.fillStyle = isDark ? '#ffffff' : '#e11d48';
        ctx.fillText(f.glyph, f.x, f.y);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(255, 255, 255, ${f.opacity})`
          : `rgba(255, 245, 248, ${Math.min(1, f.opacity + 0.3)})`;
        ctx.shadowColor = isDark ? 'rgba(255,255,255,0.5)' : 'rgba(201,42,66,0.28)';
        ctx.shadowBlur = 5;
        ctx.fill();
      }

      f.y += f.speedY;
      f.x += f.speedX + Math.sin(f.y * 0.015 + f.spin) * 0.35;

      if (f.y > height + 16) {
        f.y = -12;
        f.x = Math.random() * width;
      }
      if (f.x > width + 16) f.x = -12;
      if (f.x < -16) f.x = width + 12;
    }

    animId = requestAnimationFrame(drawSnow);
  }

  // 5. Nút bật/tắt hiệu ứng Giáng Sinh
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'xmas-toggle-btn';
  toggleBtn.title = 'Bật hoặc tắt hiệu ứng Giáng Sinh';
  document.body.appendChild(toggleBtn);

  function syncState() {
    if (isXmasOn) {
      lights.style.display = 'flex';
      canvas.style.display = 'block';
      if (santa) santa.style.display = 'block';
      if (cornerTree) cornerTree.style.display = 'block';
      toggleBtn.classList.remove('is-off');
      toggleBtn.textContent = '❄️ Noel: Bật';
      if (!animId) drawSnow();
    } else {
      lights.style.display = 'none';
      canvas.style.display = 'none';
      if (santa) santa.style.display = 'none';
      if (cornerTree) cornerTree.style.display = 'none';
      toggleBtn.classList.add('is-off');
      toggleBtn.textContent = '🎄 Noel: Tắt';
      if (animId) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    }
  }

  toggleBtn.addEventListener('click', function () {
    isXmasOn = !isXmasOn;
    localStorage.setItem(STORAGE_KEY, isXmasOn ? '1' : '0');
    syncState();
  });

  window.addEventListener('resize', resize);
  resize();
  createFlakes();
  syncState();
})();
