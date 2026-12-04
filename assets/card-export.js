// Pure HTML5 Canvas PNG Exporter for Game Result Cards (0đ, offline, no external libs)
window.downloadResultCardPng = function (opts) {
  const W = 1080, H = 1080;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Pastel lavender-pink gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#f5eeff');
  bg.addColorStop(0.5, '#fff5fa');
  bg.addColorStop(1, '#ede2ff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Decorative soft circles
  ctx.fillStyle = 'rgba(216, 180, 254, 0.28)';
  ctx.beginPath(); ctx.arc(140, 140, 180, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(244, 114, 182, 0.16)';
  ctx.beginPath(); ctx.arc(940, 920, 210, 0, Math.PI * 2); ctx.fill();

  // Inner white card
  const pad = 74;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#d8b4fe';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - pad * 2, H - pad * 2, 42);
  ctx.fill();
  ctx.stroke();

  function drawWrapped(text, x, y, maxW, lineH, align) {
    ctx.textAlign = align || 'center';
    const words = String(text || '').split(/\s+/);
    let line = '';
    let curY = y;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, curY);
        line = words[i];
        curY += lineH;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, curY);
      curY += lineH;
    }
    return curY;
  }

  // Top brand
  ctx.fillStyle = '#7e22ce';
  ctx.font = '700 26px "Be Vietnam Pro", "Nunito", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✦ CÔNG KHỐNG ĐẢNG ♥ SỦNG CÔNG ĐẢNG ✦', W / 2, 155);

  // Badge pill
  ctx.fillStyle = '#9333ea';
  ctx.beginPath();
  ctx.roundRect(170, 195, W - 340, 62, 31);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px "Be Vietnam Pro", "Nunito", sans-serif';
  ctx.fillText(String(opts.badge || 'KẾT CỤC BÍ MẬT').slice(0, 48), W / 2, 234);

  // Title
  ctx.fillStyle = '#3b0764';
  ctx.font = '800 40px "Be Vietnam Pro", "Nunito", sans-serif';
  let y = drawWrapped(opts.title || '', W / 2, 330, W - 220, 54, 'center');

  // Meta line
  if (opts.meta) {
    ctx.fillStyle = '#a21caf';
    ctx.font = '700 24px "Be Vietnam Pro", "Nunito", sans-serif';
    y = drawWrapped(opts.meta, W / 2, y + 18, W - 220, 36, 'center');
  }

  // Body description
  ctx.fillStyle = '#3f2a47';
  ctx.font = '500 27px "Be Vietnam Pro", "Nunito", sans-serif';
  drawWrapped(opts.desc || '', W / 2, y + 36, W - 230, 42, 'center');

  // Footer
  ctx.fillStyle = '#7e22ce';
  ctx.font = '700 24px "Be Vietnam Pro", "Nunito", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Chơi ngay miễn phí tại sungcongdang.github.io', W / 2, H - 122);

  const a = document.createElement('a');
  a.download = (opts.filename || 'ket-cuc-sung-cong') + '.png';
  a.href = c.toDataURL('image/png');
  a.click();
};
