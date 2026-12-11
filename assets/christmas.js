/* =========================================================
   CÔNG KHỐNG ĐẢNG – SỦNG CÔNG ĐẢNG | HIỆU ỨNG GIÁNG SINH 2026
   Tuyết rơi nhẹ nhàng + Dây đèn nháy + Nút bật/tắt (lưu localStorage)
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

  // 1. Tạo dây đèn Giáng Sinh
  const lights = document.createElement('div');
  lights.className = 'xmas-lights';
  lights.setAttribute('aria-hidden', 'true');
  const bulbCount = window.innerWidth < 640 ? 16 : 28;
  for (let i = 0; i < bulbCount; i++) {
    const bulb = document.createElement('span');
    bulb.className = 'xmas-bulb';
    lights.appendChild(bulb);
  }
  document.body.appendChild(lights);

  // 2. Thêm huy hiệu Giáng Sinh vào Hero Card (nếu có)
  const heroBadge = document.querySelector('.hero-badge');
  if (heroBadge && !document.querySelector('.xmas-banner-pill')) {
    const pill = document.createElement('div');
    pill.className = 'xmas-banner-pill';
    pill.textContent = '🎄 Giáng Sinh An Lành 2026 · Chúc bạn đọc truyện vui vẻ ❄️';
    heroBadge.insertAdjacentElement('afterend', pill);
  }

  // 3. Tạo Canvas tuyết rơi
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
    ? (window.innerWidth < 640 ? 18 : 28)
    : (window.innerWidth < 640 ? 28 : 48);

  function resize() {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  }

  function createFlakes() {
    flakes = [];
    for (let i = 0; i < flakeCount; i++) {
      flakes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 2.6 + 1.2,
        speedY: Math.random() * 0.8 + 0.45,
        speedX: Math.random() * 0.5 - 0.25,
        opacity: Math.random() * 0.5 + 0.35
      });
    }
  }

  function drawSnow() {
    if (!isXmasOn) return;
    ctx.clearRect(0, 0, width, height);
    const isDark = document.body.classList.contains('theme-dark');

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fillStyle = isDark
        ? `rgba(255, 255, 255, ${f.opacity})`
        : `rgba(255, 240, 245, ${Math.min(1, f.opacity + 0.25)})`;
      ctx.shadowColor = isDark ? 'rgba(255,255,255,0.4)' : 'rgba(201,59,82,0.22)';
      ctx.shadowBlur = 4;
      ctx.fill();

      f.y += f.speedY;
      f.x += f.speedX + Math.sin(f.y * 0.015) * 0.25;

      if (f.y > height + 5) {
        f.y = -5;
        f.x = Math.random() * width;
      }
      if (f.x > width + 5) f.x = -5;
      if (f.x < -5) f.x = width + 5;
    }

    animId = requestAnimationFrame(drawSnow);
  }

  // 4. Nút bật/tắt tuyết rơi & đèn
  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'xmas-toggle-btn';
  toggleBtn.title = 'Bật hoặc tắt hiệu ứng tuyết rơi & đèn Giáng Sinh';
  document.body.appendChild(toggleBtn);

  function syncState() {
    if (isXmasOn) {
      lights.style.display = 'flex';
      canvas.style.display = 'block';
      toggleBtn.classList.remove('is-off');
      toggleBtn.textContent = '❄️ Tuyết: Bật';
      if (!animId) drawSnow();
    } else {
      lights.style.display = 'none';
      canvas.style.display = 'none';
      toggleBtn.classList.add('is-off');
      toggleBtn.textContent = '🎄 Tuyết: Tắt';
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
