/* Công Khống Đảng – Sủng Công Đảng | Progressive, app-only UI. */
(function () {
  'use strict';
  if (window.SCDApp) return;
  const root = document.documentElement;
  const query = new URLSearchParams(location.search);
  const media = window.matchMedia('(display-mode: standalone)');
  function raw(key, session) { try { return (session ? sessionStorage : localStorage).getItem(key); } catch (_) { return null; } }
  function load(key, fallback, session) { try { const v = JSON.parse(raw(key, session)); return v === null ? fallback : v; } catch (_) { return fallback; } }
  function save(key, value, session) { try { (session ? sessionStorage : localStorage).setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; } }
  function remove(key, session) { try { (session ? sessionStorage : localStorage).removeItem(key); } catch (_) {} }
  function map(key) { const v = load(key, {}); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  const native = () => media.matches || navigator.standalone === true || query.get('source') === 'pwa' || load('scd_app_launch', false, true);
  if (query.get('source') === 'pwa') save('scd_app_launch', true, true);
  if (query.get('app') === '1') save('scd_app_preview', true, true);
  const initialTitle = document.title;
  let active = !!(native() || query.get('app') === '1' || load('scd_app_preview', false, true));
  const pinKey = 'scd_app_pin_v1';
  const pin = () => { const v = raw(pinKey); return /^\d{4}$/.test(v || '') ? v : ''; };
  const authorized = () => !pin() || load('scd_app_unlocked', '', true) === pin();
  const stale = () => { if (!pin()) return false; const t = load('scd_app_hidden_at', 0, true); return !!t && Date.now() - t > 300000; };
  if (active) root.classList.add('scd-app-active');
  if (active && (!authorized() || stale())) { root.classList.add('scd-privacy-pending'); document.title = 'Sổ tay ghi chép'; }
  const isReader = /\/read\.html$/.test(location.pathname);
  const isHome = !isReader && /\/(?:index\.html)?$/.test(location.pathname);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  function node(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  const icons = {
    home: '<path d="m3 10 9-7 9 7v10H3Z"/><path d="M9 20v-7h6v7"/>',
    shelf: '<rect x="3" y="4" width="5" height="15" rx="1"/><path d="M11 4v15m4-14 5 13M2 21h20"/>',
    heart: '<path d="M20 5c-3-3-7-1-8 1-1-2-5-4-8-1-5 5 8 15 8 15S25 10 20 5Z"/>',
    play: '<rect x="2" y="6" width="20" height="13" rx="5"/><path d="M6 12h5m-2.5-2.5v5M16 11h.01M19 14h.01"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'
  };
  const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`;
  function href(path) { const u = new URL(path, location.href); if (active && u.origin === location.origin) u.searchParams.set(native() ? 'source' : 'app', native() ? 'pwa' : '1'); return u.pathname + u.search + u.hash; }
  function safeURL(value) { try { const u = new URL(value, location.href); return /^https?:$/.test(u.protocol) ? u.href : '#'; } catch (_) { return '#'; } }
  let catalog = [];
  const getVnEndOfTomorrowMs = nowMs => {
    const vnOffsetMs = 7 * 3600 * 1000;
    const vnDate = new Date(nowMs + vnOffsetMs);
    return Date.UTC(vnDate.getUTCFullYear(), vnDate.getUTCMonth(), vnDate.getUTCDate() + 1, 23, 59, 59, 999) - vnOffsetMs;
  };
  const filterVisibleStories = list => {
    if (location.search.includes('preview=1')) return list;
    const maxMs = getVnEndOfTomorrowMs(Date.now());
    return list.filter(s => {
      if (!s || !s.airAt) return true;
      const t = Date.parse(s.airAt);
      return isNaN(t) || t <= maxMs;
    });
  };
  function stories() {
    const rawList = window.SCD_CATALOG && Array.isArray(window.SCD_CATALOG.stories) ? window.SCD_CATALOG.stories : catalog;
    return filterVisibleStories(rawList);
  }
  const story = slug => stories().find(s => s.slug === slug);
  const historyMap = () => map('scd_reading_history');
  const favorites = () => map('scd_favorites_v1');
  const offline = () => map('scd_offline_stories_v1');
  const visits = () => map('scd_visited_chapters');
  function storyLink(s) {
    return s.hasLocal || offline()[s.slug] ? href(`read.html#${encodeURIComponent(s.slug)}/${Number(historyMap()[s.slug]?.chapter) || 1}`) : safeURL(s.wpUrl || 'index.html');
  }
  let toastTimer;
  function toast(message) {
    $('#scd-app-toast')?.remove();
    const el = node('div', 'scd-app-toast'); el.id = 'scd-app-toast'; el.setAttribute('role', 'status'); el.textContent = message;
    document.body.append(el); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), 4500);
  }
  function setTitle(title, topbar) {
    const discreet = active && (load('scd_app_discreet', false) || root.classList.contains('scd-privacy-pending'));
    const displayTitle = discreet ? 'Sổ tay ghi chép' : title;
    if (window.SCDStealth) window.SCDStealth.setTitle(displayTitle);
    else document.title = displayTitle;
    if ($('#topbar-title') && topbar !== undefined) $('#topbar-title').textContent = discreet ? 'Sổ tay ghi chép' : topbar;
    originalTitle = title; if (topbar !== undefined) originalTopbar = topbar;
  }
  let originalTitle = initialTitle, originalTopbar = '';
  let reader = null;
  window.SCDApp = {
    get active() { return active; },
    setTitle,
    getReaderProgress() { return reader?.progress() ?? null; }
  };

  // Mounted before history/title surfaces. Native dialog traps focus and makes the background inert.
  let lock, inputPin = '', lockFailures = 0, cooldown = 0;
  function showLock() {
    if (!active || !pin()) return;
    root.classList.add('scd-privacy-pending'); document.title = 'Sổ tay ghi chép';
    remove('scd_app_unlocked', true);
    if (!lock) {
      lock = node('dialog'); lock.id = 'scd-privacy-lock'; lock.setAttribute('aria-labelledby', 'scd-lock-heading');
      lock.innerHTML = `<div class="scd-lock-inner"><small>Công Khống Đảng – Sủng Công Đảng</small><h1 id="scd-lock-heading">Khóa riêng tư</h1><p>Nhập mã PIN để mở không gian đọc của bạn.</p><div class="scd-pin-dots" aria-label="Chưa nhập mã">○○○○</div><p id="scd-pin-message" role="status">Mã PIN gồm 4 số</p><div class="scd-pin-keys">${['1','2','3','4','5','6','7','8','9','clear','0','back'].map(k => `<button type="button" class="scd-app-btn" data-key="${k}" aria-label="${k === 'clear' ? 'Nhập lại' : k === 'back' ? 'Xóa một số' : k}">${k === 'clear' ? 'C' : k === 'back' ? '⌫' : k}</button>`).join('')}</div><button type="button" class="scd-app-btn" id="scd-forgot-pin">Quên mã PIN?</button></div>`;
      document.body.append(lock);
      lock.addEventListener('cancel', e => e.preventDefault());
      lock.addEventListener('click', e => { const b = e.target.closest('[data-key]'); if (b) enterPin(b.dataset.key); });
      $('#scd-forgot-pin').onclick = () => {
        if (!confirm('Đặt lại mã PIN? Thao tác này chỉ xóa mã PIN và lịch sử đọc cục bộ. Tủ yêu thích, truyện offline và Xu được giữ nguyên.')) return;
        remove(pinKey); remove('scd_app_unlocked', true); remove('scd_app_hidden_at', true); remove('scd_reading_history'); remove('scd_visited_chapters'); remove('scd_scroll_pos_v1'); remove('scd_app_pages_v1');
        // Reload before revealing the page, so no previously rendered history remains visible.
        const home = new URL('index.html', location.href); home.searchParams.set(native() ? 'source' : 'app', native() ? 'pwa' : '1'); location.replace(home);
      };
      document.addEventListener('keydown', e => {
        if (!lock.open) return;
        if (/^\d$/.test(e.key) || e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); e.stopImmediatePropagation(); enterPin(e.key === 'Backspace' ? 'back' : e.key === 'Delete' ? 'clear' : e.key); }
      }, true);
    }
    inputPin = ''; drawPin(); if (!lock.open) lock.showModal();
  }
  function drawPin() { lock.querySelector('.scd-pin-dots').textContent = '●'.repeat(inputPin.length) + '○'.repeat(4 - inputPin.length); lock.querySelector('.scd-pin-dots').setAttribute('aria-label', `Đã nhập ${inputPin.length} số`); }
  function enterPin(k) {
    if (Date.now() < cooldown) return;
    if (k === 'clear') inputPin = ''; else if (k === 'back') inputPin = inputPin.slice(0, -1); else if (inputPin.length < 4) inputPin += k;
    drawPin(); if (inputPin.length !== 4) return;
    if (inputPin === pin()) {
      save('scd_app_unlocked', pin(), true); remove('scd_app_hidden_at', true); lock.close(); root.classList.remove('scd-privacy-pending');
      setTitle(originalTitle, originalTopbar || undefined); inputPin = ''; lockFailures = 0;
    } else {
      inputPin = ''; lockFailures++; drawPin();
      $('#scd-pin-message').textContent = lockFailures % 5 === 0 ? 'Thử lại sau 30 giây hoặc chọn Quên mã PIN.' : 'Mã chưa đúng, bạn thử lại nhé.';
      if (lockFailures % 5 === 0) cooldown = Date.now() + 30000;
    }
  }
  function initPrivacy() {
    if (!authorized() || stale()) showLock(); else root.classList.remove('scd-privacy-pending');
    document.addEventListener('visibilitychange', () => {
      if (!active) return;
      if (document.hidden) {
        save('scd_app_hidden_at', Date.now(), true);
        if (pin()) { root.classList.add('scd-privacy-pending'); document.title = 'Sổ tay ghi chép'; }
      } else {
        if (stale() || !authorized()) showLock();
        else { root.classList.remove('scd-privacy-pending'); setTitle(originalTitle, originalTopbar || undefined); }
        remove('scd_app_hidden_at', true);
      }
    });
    window.addEventListener('pageshow', () => {
      if (!active) return;
      if (!authorized() || stale()) showLock();
      else { root.classList.remove('scd-privacy-pending'); setTitle(originalTitle, originalTopbar || undefined); }
    });
  }

  let sheet, lastTab = 'home';
  let shelfFilter = 'all';
  function closeSheet() { sheet?.close(); markTab(lastTab); }
  function openSheet(title, html, tab) {
    if (!sheet) {
      sheet = node('dialog', 'scd-app-dialog'); sheet.id = 'scd-app-sheet'; document.body.append(sheet);
      sheet.addEventListener('click', e => { if (e.target === sheet) { const r = sheet.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSheet(); } });
      sheet.addEventListener('close', () => markTab(lastTab));
    }
    sheet.innerHTML = `<div class="scd-sheet-head"><h2 id="scd-sheet-heading">${title}</h2><button type="button" class="scd-app-icon" data-close aria-label="Đóng">×</button></div>${html}`;
    sheet.setAttribute('aria-labelledby', 'scd-sheet-heading'); sheet.querySelector('[data-close]').onclick = closeSheet;
    if (!sheet.open) sheet.showModal(); else sheet.querySelector('[data-close]').focus(); markTab(tab);
    return sheet;
  }
  function markTab(tab) { $$('.scd-tabbar [data-tab]').forEach(b => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); }
  function mountTabs() {
    const bar = node('nav', 'scd-tabbar'); bar.setAttribute('aria-label', 'Điều hướng App');
    bar.innerHTML = `<a data-tab="home" href="${href('index.html')}">${svg('home')}<span>Khám phá</span></a><a data-tab="shelf" href="${href('index.html?view=shelf')}">${svg('shelf')}<span>Tủ truyện</span></a><a data-tab="companion" href="${href('cua-hang-sung-cong.html')}">${svg('heart')}<span>Công bảo</span></a><button type="button" data-tab="play">${svg('play')}<span>Giải trí</span></button><button type="button" data-tab="profile">${svg('user')}<span>Cá nhân</span></button>`;
    document.body.append(bar);
    lastTab = isHome ? (query.get('view') === 'shelf' ? 'shelf' : 'home') : location.pathname.includes('cua-hang') ? 'companion' : 'play';
    markTab(lastTab);
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-tab]'); if (!b) return;
      const tab = b.dataset.tab;
      if (tab === 'profile') { e.preventDefault(); openProfile(); }
      else if (tab === 'play') { e.preventDefault(); openPlay(); }
      else if (isHome && ['home', 'shelf'].includes(tab)) { e.preventDefault(); homeView(tab, true); }
    });
  }
  function openPlay() {
    openSheet('Một chút thư giãn', `<p class="scd-app-note">Nghỉ giữa những chương truyện, tìm thêm một niềm vui.</p><a class="scd-app-btn" href="${href('game-sung-cong.html')}">Chơi game Sủng Công</a><a class="scd-app-btn" href="${href('quiz-gu-truyen.html')}">Khám phá gu truyện</a><a class="scd-app-btn" href="https://www.youtube.com/@SungCongAudio" target="_blank" rel="noopener">Nghe Sủng Công Audio ↗</a>`, 'play');
  }
  function appSyncMetaHtml() {
    const visible = stories();
    const now = Date.now();
    const readable = visible.filter(s => s && s.hasLocal && (!s.airAt || isNaN(Date.parse(s.airAt)) || now >= Date.parse(s.airAt))).length;
    const upcoming = visible.filter(s => s && s.airAt && !isNaN(Date.parse(s.airAt)) && now < Date.parse(s.airAt)).length;
    if (!visible.length) return '';
    return `📚 <strong>${readable} bộ đọc ngay</strong>${upcoming ? ` · ⏰ ${upcoming} bộ sắp lên sóng` : ''} · Tự động cập nhật`;
  }
  function updateAppHeaderMeta() {
    const el = $('#scd-app-sync-meta');
    if (el) el.innerHTML = appSyncMetaHtml();
    const btn = $('#scd-shelf-explore-all');
    if (btn) {
      const readable = stories().filter(s => s && s.hasLocal && (!s.airAt || isNaN(Date.parse(s.airAt)) || Date.now() >= Date.parse(s.airAt))).length;
      btn.textContent = `📚 Xem trọn bộ ${readable || stories().length} truyện mới nhất ở Khám phá →`;
    }
  }
  function mountPullToRefresh(wrap) {
    let startY = 0, pulling = false, armed = false;
    const indicator = node('div', 'scd-ptr-indicator', '↓ Kéo xuống để cập nhật truyện mới nhất');
    indicator.id = 'scd-ptr-indicator';
    indicator.hidden = true;
    wrap.prepend(indicator);
    window.addEventListener('touchstart', e => {
      if ((window.scrollY || document.documentElement.scrollTop || 0) <= 2 && e.touches.length === 1 && !$('dialog[open]')) {
        startY = e.touches[0].clientY;
        pulling = true;
        armed = false;
      } else {
        pulling = false;
      }
    }, { passive: true });
    window.addEventListener('touchmove', e => {
      if (!pulling) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 38 && (window.scrollY || 0) <= 2) {
        indicator.hidden = false;
        armed = dy > 82;
        indicator.textContent = armed ? '✨ Thả tay để đồng bộ truyện mới nhất...' : '↓ Kéo xuống thêm để làm mới thư viện';
      } else if (dy < 10) {
        indicator.hidden = true;
        armed = false;
      }
    }, { passive: true });
    window.addEventListener('touchend', async () => {
      if (!pulling) return;
      pulling = false;
      if (!armed) { indicator.hidden = true; return; }
      armed = false;
      indicator.textContent = '⏳ Đang đồng bộ truyện mới nhất...';
      await softLiveSync(true);
      setTimeout(() => { indicator.hidden = true; }, 700);
    }, { passive: true });
  }
  function mountHome() {
    const wrap = $('.wrap'); if (!wrap) return;
    document.body.classList.add('scd-app-home');
    const hour = new Date().getHours();
    const greeting = hour < 5 ? 'Đêm đã khuya' : hour < 11 ? 'Chào buổi sáng' : hour < 14 ? 'Chào buổi trưa' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
    const head = node('header', 'scd-app-header', `<div><small>${greeting} · Công Khống Đảng – Sủng Công Đảng</small><h1>Hôm nay đọc bộ nào?</h1><div id="scd-app-sync-meta" class="scd-app-sync-meta">${appSyncMetaHtml()}</div></div><div style="display:flex;gap:8px;align-items:center;"><button class="scd-app-icon" type="button" data-app-sync title="Đồng bộ truyện mới nhất" aria-label="Đồng bộ truyện mới nhất"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button><button class="scd-app-icon" type="button" data-app-search aria-label="Tìm truyện">${svg('search')}</button></div>`);
    wrap.prepend(head);
    mountPullToRefresh(wrap);
    head.querySelector('[data-app-search]').onclick = () => { homeView('home', true); $('#search-input')?.scrollIntoView({ block: 'center' }); $('#search-input')?.focus({ preventScroll: true }); };
    head.querySelector('[data-app-sync]').onclick = () => softLiveSync(true);
    const resume = node('div'); resume.id = 'scd-app-resume'; head.after(resume);
    const shelf = node('section', 'scd-bookshelf'); shelf.id = 'scd-bookshelf'; shelf.hidden = true; resume.after(shelf);
    dockTetControls(head);
    refreshHome(); homeView(lastTab, false);
    window.addEventListener('popstate', () => homeView(new URLSearchParams(location.search).get('view') === 'shelf' ? 'shelf' : 'home', false));
  }
  function syncStatusBarTheme() {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!meta || !active) return;
    const b = document.body.classList;
    const color = window.SCDStealth?.active ? (window.SCDStealth.skin === 'excel' ? '#107c41' : '#0068ff')
      : b.contains('tet-theme-night') ? '#160b12'
      : b.contains('tet-theme-royal') ? '#fdf4e7'
      : b.contains('theme-oled') ? '#000000'
      : b.contains('theme-dark') ? '#111217'
      : b.contains('theme-ancient') ? '#f3ead8'
      : '#fdf8f4';
    meta.setAttribute('content', color);
  }
  function dockTetControls(anchorEl) {
    const place = () => {
      const tet = document.querySelector('.tet-controls');
      if (!tet) return false;
      const host = anchorEl || document.querySelector('.scd-app-header') || document.querySelector('.wrap')?.firstElementChild;
      if (host && host.parentNode && tet.parentNode !== host.parentNode) {
        host.after(tet);
      }
      // App home hides the original hero; keep the spring banner visible in its header.
      const banner = document.querySelector('.tet-banner');
      if (isHome && banner && tet.parentNode && banner.parentNode !== tet.parentNode) tet.before(banner);
      syncStatusBarTheme();
      return true;
    };
    if (!place()) {
      window.addEventListener('load', place, { once: true });
      window.addEventListener('scd-tet-change', place, { once: true });
    }
    new MutationObserver(syncStatusBarTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  function refreshHome() {
    updateAppHeaderMeta();
    const recent = Object.entries(historyMap()).filter(([, h]) => h && typeof h === 'object').sort((a, b) => (Number(b[1].ts) || 0) - (Number(a[1].ts) || 0));
    const first = recent.find(([slug]) => story(slug));
    const target = $('#scd-app-resume');
    if (target) target.innerHTML = first ? (() => { const s = story(first[0]), h = first[1]; return `<a class="scd-resume" href="${esc(storyLink(s))}"><small>Đọc tiếp chương đang dở</small><strong>${esc(s.title)}</strong><small>Chương ${Number(h.chapter) || 1} · Trở lại câu chuyện của bạn →</small></a>`; })() : '';
    renderShelf();
  }
  function homeView(tab, push) {
    if (!isHome) return;
    lastTab = tab === 'shelf' ? 'shelf' : 'home'; document.body.classList.toggle('scd-app-bookshelf', lastTab === 'shelf');
    if ($('#scd-bookshelf')) $('#scd-bookshelf').hidden = lastTab !== 'shelf';
    if ($('#scd-app-resume')) $('#scd-app-resume').hidden = lastTab === 'shelf';
    markTab(lastTab);
    if (push) { const u = new URL(location.href); if (lastTab === 'shelf') u.searchParams.set('view', 'shelf'); else u.searchParams.delete('view'); history.pushState(null, '', u); }
    if (lastTab === 'shelf') renderShelf();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function renderShelf() {
    const el = $('#scd-bookshelf'); if (!el) return;
    const h = historyMap(), f = favorites(), o = offline();
    const slugs = new Set([...Object.keys(f).filter(k => f[k]), ...Object.keys(o).filter(k => o[k]), ...Object.keys(h)]);
    const list = [...slugs].map(story).filter(s => {
      if (!s) return false;
      if (s.airAt) {
        const t = Date.parse(s.airAt);
        // Only show upcoming story in Tủ truyện if user explicitly favorited or read it, NOT just from background cache
        if (!isNaN(t) && Date.now() < t && !f[s.slug] && !h[s.slug]) return false;
      }
      return true;
    }).sort((a,b) => (Number(h[b.slug]?.ts) || 0) - (Number(h[a.slug]?.ts) || 0));
    const filters = [
      ['all', 'Tất cả', () => true],
      ['reading', 'Đang đọc', s => Number(h[s.slug]?.chapter) > 0],
      ['fav', 'Yêu thích', s => !!f[s.slug]],
      ['offline', 'Đã lưu máy', s => !!o[s.slug]]
    ];
    if (!el.querySelector('.scd-shelf-filters')) {
      const readableCnt = stories().filter(s => s && s.hasLocal && (!s.airAt || isNaN(Date.parse(s.airAt)) || Date.now() >= Date.parse(s.airAt))).length;
      el.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;"><h2>Tủ truyện cá nhân</h2><button class="scd-app-btn" type="button" id="scd-shelf-explore-all" style="margin:0;padding:8px 13px;min-height:38px;font-size:.8rem;">📚 Xem trọn bộ ${readableCnt || stories().length} truyện mới nhất ở Khám phá →</button></div><p class="scd-app-note">Những bộ bạn bấm Yêu thích, Đã lưu máy hoặc vừa đọc gần đây (toàn bộ truyện mới lên sóng nằm ở mục Khám phá).</p><div class="scd-shelf-filters" role="group" aria-label="Lọc tủ truyện">${filters.map(([key]) => `<button type="button" data-shelf-filter="${key}" aria-controls="scd-shelf-results"></button>`).join('')}</div><div id="scd-shelf-results"></div>`;
      el.querySelector('#scd-shelf-explore-all').addEventListener('click', () => homeView('home', true));
      el.querySelector('.scd-shelf-filters').addEventListener('click', e => {
        const button = e.target.closest('[data-shelf-filter]'); if (!button) return;
        shelfFilter = button.dataset.shelfFilter;
        renderShelf();
      });
      el.querySelector('#scd-shelf-results').addEventListener('click', e => {
        if (e.target.closest('#scd-shelf-explore')) homeView('home', true);
      });
    }
    filters.forEach(([key, label, matches]) => {
      const button = el.querySelector(`[data-shelf-filter="${key}"]`);
      button.textContent = `${label} (${list.filter(matches).length})`;
      button.setAttribute('aria-pressed', String(shelfFilter === key));
    });
    const selected = filters.find(([key]) => key === shelfFilter) || filters[0];
    const visible = list.filter(selected[2]);
    el.querySelector('#scd-shelf-results').innerHTML = visible.length ? `<div class="scd-shelf-grid">${visible.map(s => {
      const total = Math.max(0, Math.floor(Number(s.chapterCount) || 0));
      const savedChapter = Math.max(0, Math.floor(Number(h[s.slug]?.chapter) || 0));
      const chapter = total ? Math.min(total, savedChapter) : savedChapter;
      const pct = total ? Math.min(100, Math.round(chapter / total * 100)) : 0;
      const status = chapter ? `${total && chapter >= total ? 'Hoàn' : 'Chương'} ${chapter}${total ? '/' + total : ''}` : 'Mới lưu';
      return `<div class="scd-book"><a href="${esc(storyLink(s))}"><span class="scd-book-cover">${s.cover ? `<img src="${esc(safeURL(s.cover))}" loading="lazy" alt="">` : ''}</span><strong>${esc(s.title)}</strong><span class="scd-book-progress" role="progressbar" aria-label="Tiến độ đọc" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-valuetext="${esc(status)}"><span style="width:${pct}%"></span></span><span class="scd-book-meta"><span>${status}</span>${o[s.slug] ? '<span class="scd-offline-badge">Đã lưu</span>' : ''}</span></a></div>`;
    }).join('')}</div>` : `<p class="scd-shelf-empty" role="status">${list.length ? 'Chưa có truyện trong bộ lọc này. Bạn thử chọn bộ lọc khác nhé.' : 'Tủ truyện đang chờ câu chuyện đầu tiên. Hãy yêu thích một bộ hoặc bắt đầu đọc trong Khám phá.'}</p>${list.length ? '' : '<button class="scd-app-btn" type="button" id="scd-shelf-explore">Khám phá truyện</button>'}`;
  }

  const companions = [
    ['cong','Tổng tài công'], ['my-cong','Mỹ công cổ trang'], ['nhuoc-cong','Nhược công'],
    ['vuong-gia','Vương gia công'], ['ma-mi','Ma mị công'], ['phe-vat','Tiểu khả ái công']
  ];
  let companionTimer;
  function mountCompanion(message) {
    $('#scd-companion')?.remove(); if (!isHome) return;
    const selected = load('scd_app_companion', 'cong'); if (selected === 'hidden') return;
    const chosen = companions.find(c => c[0] === selected) || companions[0];
    const el = node('button', 'scd-companion'); el.id = 'scd-companion'; el.type = 'button'; el.setAttribute('aria-label', 'Chọn bạn đồng hành Công bảo');
    el.innerHTML = `<img src="assets/chibi-${chosen[0]}.png" alt="${chosen[1]}">`;
    if (message || new Date().getHours() >= 23) { const bubble = node('span'); bubble.textContent = message || 'Khuya rồi, thử nền OLED cho mắt nghỉ ngơi nhé.'; el.append(bubble); clearTimeout(companionTimer); companionTimer = setTimeout(() => bubble.remove(), 6500); }
    el.onclick = openProfile; document.body.append(el);
  }
  function walletSnapshot(detail) {
    const profile = detail || window.SCDCoins?.getProfileSummary?.();
    if (profile && typeof profile.loggedIn === 'boolean') {
      if (!profile.loggedIn) { remove('scd_app_wallet_snapshot_v1'); return null; }
      const coins = Number(profile.coins);
      if (Number.isFinite(coins)) { const snapshot = { coins, ts: Date.now() }; save('scd_app_wallet_snapshot_v1', snapshot); return snapshot; }
    }
    const cached = load('scd_app_wallet_snapshot_v1', null);
    return cached && Number.isFinite(Number(cached.coins)) && Number.isFinite(Number(cached.ts))
      ? { coins: Number(cached.coins), ts: Number(cached.ts) } : null;
  }
  function rankFor(n) { return n >= 2000 ? 'Chưởng môn Sủng Công' : n >= 500 ? 'Trưởng lão Công Khống' : n >= 100 ? 'Hộ công thân vệ' : 'Tân binh sủng công'; }
  function memberCard() {
    const v = visits(), h = historyMap(), f = favorites(), o = offline();
    const total = Object.values(v).reduce((n, a) => n + (Array.isArray(a) ? new Set(a).size : 0), 0);
    const cabinet = new Set([...Object.keys(h), ...Object.keys(f).filter(k => f[k]), ...Object.keys(o).filter(k => o[k])]);
    const tags = new Map();
    new Set([...Object.keys(h), ...Object.keys(f).filter(k => f[k])]).forEach(slug => {
      const s = story(slug); (Array.isArray(s?.tags) ? s.tags : []).forEach(tag => { if (typeof tag === 'string') tags.set(tag, (tags.get(tag) || 0) + 1); });
    });
    const top = [...tags].sort((a,b) => b[1] - a[1]).slice(0,3).map(([tag]) => tag);
    const wallet = walletSnapshot();
    return `<section class="scd-member-card"><small>Thẻ thành viên Sủng Công Đảng</small><h3 id="scd-member-name">${esc(raw('scd_member_nickname') || 'Bạn đọc sủng công')}</h3><span class="scd-rank">${rankFor(total)}</span><div class="scd-stats"><div><strong>${total}</strong><span>Chương đã đọc</span></div><div><strong>${cabinet.size}</strong><span>Truyện trong tủ</span></div><div><strong>${Object.keys(o).filter(k => o[k]).length}</strong><span>Truyện offline</span></div><div><strong>${wallet ? wallet.coins.toLocaleString('vi-VN') : '—'}</strong><span>${wallet ? 'Xu đã đồng bộ' : 'Xu chưa đồng bộ'}</span></div></div><p class="scd-app-note">Gu yêu thích: ${top.length ? top.map(esc).join(' · ') : 'Đọc thêm để khám phá gu của bạn'}</p>${wallet ? `<small>Số dư ghi nhận ${new Date(wallet.ts).toLocaleString('vi-VN')}. Ví Xu chính thức nằm trong tài khoản.</small>` : ''}<p class="scd-app-note">Công Khống Đảng – Sủng Công Đảng</p></section>`;
  }
  function openProfile() {
    const chosen = load('scd_app_companion', 'cong');
    const work = map('scd_work_stealth_v1');
    const d = openSheet('Hồ sơ & cài đặt App', `<div id="scd-member-card-wrap">${memberCard()}</div>
      <form id="scd-nickname-form"><label for="scd-nickname">Biệt danh của bạn</label><input id="scd-nickname" maxlength="36" value="${esc(raw('scd_member_nickname') || '')}" placeholder="Bạn đọc sủng công"><button class="scd-app-btn" type="submit">Lưu biệt danh</button></form>
      <h3>Bạn đồng hành Công bảo</h3><div class="scd-companion-grid">${companions.map(c => `<button class="scd-app-btn" type="button" data-companion="${c[0]}" aria-pressed="${chosen === c[0]}"><img src="assets/chibi-${c[0]}.png" alt="">${c[1]}</button>`).join('')}</div><button class="scd-app-btn" type="button" data-companion="hidden" aria-pressed="${chosen === 'hidden'}">Ẩn trợ lý</button>
      <h3>Diện mạo App</h3><label for="scd-app-theme">Chọn nền giao diện</label><select id="scd-app-theme"><option value="theme-pastel">Hồng phấn</option><option value="theme-cream">Vàng kem</option><option value="theme-dark">Đêm dịu</option><option value="theme-ancient">Nền giấy cổ phong</option><option value="theme-oled">Nền đen OLED ánh sao</option></select>
      <section aria-labelledby="scd-work-profile-heading"><h3 id="scd-work-profile-heading">Chế độ công sở (Đọc giờ làm)</h3><label for="scd-work-profile-skin">Giao diện mặc định</label><select id="scd-work-profile-skin"><option value="off">Trang sách mặc định</option><option value="excel">Excel · Máy tính</option><option value="zalo">Zalo · PC & điện thoại</option></select><label><input id="scd-work-profile-auto" type="checkbox" ${work.autoWorkHours === true ? 'checked' : ''}> Tự bật trong giờ làm (08:00–17:30, T2–T6)</label><p class="scd-app-note">Dùng được trên trình duyệt và App. Nhấn đúp Esc hoặc nút Tạm ẩn để mở bảng số liệu khẩn cấp.</p></section>
      <h3>Kho truyện offline</h3><p class="scd-app-note" id="scd-storage-size">Truyện đã lưu sẵn trên thiết bị này.</p><div id="scd-offline-list"></div><div style="display:flex;flex-wrap:wrap;gap:6px;"><button class="scd-app-btn" type="button" id="scd-download-manager">Tải thêm truyện</button><button class="scd-app-btn" type="button" id="scd-force-sync-btn">🔄 Đồng bộ truyện mới nhất</button></div>
      <h3>Khóa riêng tư</h3><form id="scd-pin-form">${pin() ? '<label for="scd-old-pin">Mã PIN hiện tại</label><input id="scd-old-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="current-password" required>' : ''}<label for="scd-new-pin">${pin() ? 'Mã PIN mới' : 'Đặt mã PIN 4 số'}</label><input id="scd-new-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required><label for="scd-confirm-pin">Nhập lại mã PIN</label><input id="scd-confirm-pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="new-password" required><button class="scd-app-btn" type="submit">Lưu mã PIN</button></form>${pin() ? '<button class="scd-app-btn" type="button" id="scd-disable-pin">Tắt khóa PIN</button><button class="scd-app-btn" type="button" id="scd-lock-now">Khóa ngay</button>' : ''}
      <label><input id="scd-discreet" type="checkbox" ${load('scd_app_discreet', false) ? 'checked' : ''}> Ẩn tiêu đề nhạy cảm trên thanh trên cùng</label><p class="scd-app-note">Chế độ kín đáo nơi công cộng dùng tiêu đề “Sổ tay ghi chép”.</p>${!native() ? '<button class="scd-app-btn" type="button" id="scd-exit-preview">Thoát giao diện App</button>' : ''}`, 'profile');
    $('#scd-work-profile-skin').value = ['off', 'excel', 'zalo'].includes(work.skin) ? work.skin : 'off';
    function saveWorkSettings(activate) {
      const p = map('scd_work_stealth_v1');
      p.skin = $('#scd-work-profile-skin').value;
      p.autoWorkHours = $('#scd-work-profile-auto').checked;
      p.fontSize = Math.max(13, Math.min(18, Number(p.fontSize) || 15));
      if (!save('scd_work_stealth_v1', p)) { toast('Chưa lưu được cài đặt công sở.'); return; }
      if (p.skin !== 'off') save('scd_work_stealth_v1_last', p.skin);
      if (isReader) {
        closeSheet();
        window.dispatchEvent(new CustomEvent('scd-work-preferences', { detail: { activate } }));
      }
    }
    $('#scd-work-profile-skin').onchange = () => saveWorkSettings(true);
    $('#scd-work-profile-auto').onchange = () => saveWorkSettings(false);
    $('#scd-nickname-form').onsubmit = e => { e.preventDefault(); const name = $('#scd-nickname').value.trim(); try { localStorage.setItem('scd_member_nickname', name); } catch (_) { toast('Chưa lưu được biệt danh trên thiết bị này.'); return; } $('#scd-member-card-wrap').innerHTML = memberCard(); toast('Đã lưu biệt danh.'); };
    d.querySelectorAll('[data-companion]').forEach(b => b.onclick = () => { if (!save('scd_app_companion', b.dataset.companion)) { toast('Chưa lưu được cài đặt.'); return; } d.querySelectorAll('[data-companion]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); mountCompanion(); });
    $('#scd-app-theme').value = load('scd_app_theme', 'theme-pastel');
    $('#scd-app-theme').onchange = e => { save('scd_app_theme', e.target.value); if (isReader) window.dispatchEvent(new CustomEvent('scd-app-theme', { detail: e.target.value })); else applyAppTheme(); };
    $('#scd-pin-form').onsubmit = e => {
      e.preventDefault(); if (pin() && $('#scd-old-pin').value !== pin()) { toast('Mã PIN hiện tại chưa đúng.'); return; }
      const next = $('#scd-new-pin').value; if (!/^\d{4}$/.test(next) || next !== $('#scd-confirm-pin').value) { toast('Hai mã PIN cần trùng nhau và đủ 4 số.'); return; }
      try { localStorage.setItem(pinKey, next); } catch (_) { toast('Chưa lưu được mã PIN trên thiết bị này.'); return; }
      save('scd_app_unlocked', next, true); remove('scd_app_hidden_at', true); openProfile(); toast('Đã lưu mã PIN.');
    };
    $('#scd-disable-pin')?.addEventListener('click', () => { if ($('#scd-old-pin').value !== pin()) { toast('Nhập mã PIN hiện tại trước khi tắt khóa.'); return; } remove(pinKey); remove('scd_app_unlocked', true); openProfile(); toast('Đã tắt khóa PIN.'); });
    $('#scd-lock-now')?.addEventListener('click', () => { closeSheet(); showLock(); });
    $('#scd-discreet').onchange = e => { save('scd_app_discreet', e.target.checked); setTitle(originalTitle, originalTopbar || undefined); };
    $('#scd-exit-preview')?.addEventListener('click', exitPreview);
    $('#scd-download-manager').onclick = () => { closeSheet(); window.SCDPwa?.openInstallModal(); };
    $('#scd-force-sync-btn').onclick = () => { closeSheet(); forceAppSync(); };
    renderOffline();
  }
  async function renderOffline() {
    const list = $('#scd-offline-list'); if (!list) return;
    const items = Object.keys(offline());
    list.innerHTML = items.length ? items.map(slug => `<div class="scd-offline-row"><span>${esc(story(slug)?.title || slug)}</span><button class="scd-app-btn" type="button" data-remove-offline="${esc(slug)}">Gỡ</button></div>`).join('') : '<p class="scd-app-note">Chưa có truyện tải về. Mở một bộ truyện rồi chọn tải offline.</p>';
    list.querySelectorAll('[data-remove-offline]').forEach(b => b.onclick = async () => {
      const slug = b.dataset.removeOffline; if (!confirm('Gỡ bản offline của bộ truyện này?')) return;
      b.disabled = true;
      try {
        if (!('caches' in window)) throw new Error('cache unavailable');
        const cache = await caches.open('scd-stories-offline-v1');
        for (const ext of ['js', 'json']) await cache.delete(new URL(`data/stories/${encodeURIComponent(slug)}.${ext}`, location.href).href);
        const next = offline(); delete next[slug]; if (!save('scd_offline_stories_v1', next)) throw new Error('storage unavailable');
        window.dispatchEvent(new CustomEvent('scd-offline-updated', { detail: { slug, cached: false } })); renderOffline(); $('#scd-member-card-wrap').innerHTML = memberCard();
      } catch (_) { b.disabled = false; toast('Chưa gỡ được bản offline. Vui lòng thử lại.'); }
    });
    if (navigator.storage?.estimate) {
      try { const estimate = await navigator.storage.estimate(); const label = $('#scd-storage-size'); if (label) label.textContent = `Trang đang dùng khoảng ${((estimate.usage || 0) / 1048576).toFixed(1)} MB bộ nhớ trên thiết bị.`; } catch (_) {}
    }
  }
  function applyAppTheme() {
    const theme = load('scd_app_theme', 'theme-pastel');
    if (!['theme-cream','theme-pastel','theme-dark','theme-ancient','theme-oled'].includes(theme)) return;
    Array.from(document.body.classList).filter(c => c.startsWith('theme-')).forEach(c => document.body.classList.remove(c)); document.body.classList.add(theme);
  }
  function exitPreview() {
    if (native()) return;
    remove('scd_app_preview', true); const url = new URL(location.href); url.searchParams.delete('app'); url.searchParams.delete('view'); location.assign(url);
  }

  function initReader() {
    const content = $('#chapter-content'); if (!content) return null;
    let page = 0, count = 1, stride = 1, paged = false, frame = 0, chapterKey = '', restore = true, touch = null, swipeAt = 0;
    let chapter = { current: 1, total: 1 };
    const viewport = node('div'); viewport.id = 'scd-page-viewport'; content.before(viewport); viewport.append(content);
    const controls = node('nav', 'scd-page-controls'); controls.hidden = true; controls.setAttribute('aria-label', 'Điều hướng trang đọc');
    controls.innerHTML = '<button type="button" class="scd-app-icon" data-page-prev aria-label="Trang trước">‹</button><output aria-live="polite"></output><button type="button" class="scd-app-icon" data-page-next aria-label="Trang sau">›</button>';
    viewport.after(controls);
    const prefs = () => map('scd_reader_prefs');
    const pageMap = () => map('scd_app_pages_v1');
    const pageKey = () => location.hash || location.search;
    function persist() {
      if (!chapterKey || !paged) return;
      const saved = pageMap(); saved[chapterKey] = { ratio: count > 1 ? page / (count - 1) : 0, ts: Date.now() };
      const recent = Object.entries(saved).sort((a,b) => (Number(b[1]?.ts) || 0) - (Number(a[1]?.ts) || 0)).slice(0, 300);
      save('scd_app_pages_v1', Object.fromEntries(recent));
    }
    function status() {
      const time = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
      controls.querySelector('output').textContent = `Trang ${page + 1} / ${count} · Chương ${chapter.current}/${chapter.total} · ${time}`;
      controls.querySelector('[data-page-prev]').disabled = page === 0 && !!$('#btn-prev-top')?.disabled;
      controls.querySelector('[data-page-next]').disabled = page === count - 1 && !!$('#btn-next-top')?.disabled;
    }
    function paint() {
      content.style.transform = paged ? `translateX(${-page * stride}px)` : '';
      status(); persist();
      window.dispatchEvent(new CustomEvent('scd-page-progress', { detail: progress() }));
    }
    function progress() { return paged && !window.SCDStealth?.active ? { ratio: (page + 1) / count, page: page + 1, pages: count } : null; }
    function layout() {
      frame = 0;
      const oldRatio = count > 1 ? page / (count - 1) : 0;
      const choice = prefs().appReadingMode === 'pages';
      paged = active && !window.SCDStealth?.active && choice && !content.querySelector('.lock-card') && !!content.textContent.trim();
      document.body.classList.toggle('scd-reader-pages', paged);
      viewport.className = paged ? 'scd-page-viewport' : '';
      controls.hidden = !paged;
      $$('[data-reading-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.readingMode === (choice ? 'pages' : 'scroll'))));
      if (!paged) { content.style.transform = ''; document.body.classList.remove('scd-hud-hidden'); return; }
      const width = Math.max(1, viewport.clientWidth);
      const height = Math.max(180, Math.floor((window.visualViewport?.height || window.innerHeight) - 170));
      viewport.style.setProperty('--scd-page-width', width + 'px'); viewport.style.setProperty('--scd-page-height', height + 'px');
      content.style.transform = 'none'; stride = width + 32;
      count = Math.max(1, Math.ceil((content.scrollWidth + 32 - 1) / stride));
      const wasRestore = restore;
      const stored = pageMap()[chapterKey];
      const ratio = restore ? (Number(stored?.ratio) || 0) : oldRatio;
      page = Math.max(0, Math.min(count - 1, Math.round(ratio * (count - 1)))); restore = false;
      paint();
      if (wasRestore && !root.classList.contains('scd-privacy-pending')) requestAnimationFrame(() => viewport.scrollIntoView({ block: 'start' }));
    }
    function schedule() { if (frame) cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); }
    function move(delta) {
      if (!paged || root.classList.contains('scd-privacy-pending')) return;
      if (page + delta < 0 || page + delta >= count) {
        const next = $(delta > 0 ? '#btn-next-top' : '#btn-prev-top');
        if (next && !next.disabled) {
          if (confirm(delta > 0 ? 'Đã hết chương. Đọc chương tiếp theo?' : 'Về chương trước?')) { next.click(); requestAnimationFrame(() => viewport.scrollIntoView({ block: 'start' })); }
        } else toast(delta > 0 ? 'Bạn đã đọc hết chương hiện có.' : 'Đây là trang đầu tiên.');
        return;
      }
      page += delta; paint();
    }
    function blocked(target) { return !target || !!target.closest('button,a,input,textarea,select,[role="button"],[contenteditable="true"]') || !!window.getSelection()?.toString(); }
    controls.querySelector('[data-page-prev]').onclick = () => move(-1); controls.querySelector('[data-page-next]').onclick = () => move(1);
    viewport.addEventListener('click', e => {
      if (!paged || blocked(e.target) || Date.now() - swipeAt < 500) return;
      const r = viewport.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      if (x < .32) move(-1); else if (x > .68) move(1); else document.body.classList.toggle('scd-hud-hidden');
    });
    viewport.addEventListener('focusin', e => {
      if (!paged) return;
      viewport.scrollLeft = 0;
      const r = e.target.getBoundingClientRect(), v = viewport.getBoundingClientRect();
      if (r.left < v.left || r.right > v.right) {
        page = Math.max(0, Math.min(count - 1, Math.floor((r.left - v.left + page * stride) / stride))); paint();
      }
    });
    viewport.addEventListener('touchstart', e => { touch = e.touches.length === 1 && !blocked(e.target) ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
    viewport.addEventListener('touchend', e => {
      if (!touch || !paged) return;
      const p = e.changedTouches[0], dx = p.clientX - touch.x, dy = p.clientY - touch.y; touch = null;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) { swipeAt = Date.now(); move(dx < 0 ? 1 : -1); }
    }, { passive: true });
    document.addEventListener('keydown', e => {
      if (!paged || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || blocked(e.target) || $('dialog[open]') || $('.quick-popover.open') || $('#scd-para-drawer.open')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); move(e.key === 'ArrowRight' ? 1 : -1); }
    }, true);
    $$('.reader-toolbar,#quick-popover').forEach(host => {
      const mode = node('div', 'scd-reader-modes'); mode.setAttribute('role', 'group'); mode.setAttribute('aria-label', 'Chế độ đọc');
      mode.innerHTML = '<button type="button" data-reading-mode="scroll">Cuộn dọc</button><button type="button" data-reading-mode="pages">Lật trang</button>';
      host.append(mode);
      mode.addEventListener('click', e => {
        const btn = e.target.closest('[data-reading-mode]'); if (!btn) return;
        const p = prefs(); p.appReadingMode = btn.dataset.readingMode; if (!save('scd_reader_prefs', p)) { toast('Chưa lưu được chế độ đọc.'); return; }
        window.dispatchEvent(new CustomEvent('scd-app-reading-mode', { detail: p.appReadingMode }));
        restore = true; layout(); if (paged) viewport.scrollIntoView({ block: 'start' });
      });
    });
    function chapterChanged() {
      const key = pageKey();
      const select = $('#chapter-jump');
      chapter = { current: select ? select.selectedIndex + 1 : 1, total: select?.options.length || 1 };
      if (key !== chapterKey) { chapterKey = key; restore = true; document.body.classList.remove('scd-hud-hidden'); }
      schedule();
    }
    window.addEventListener('scd-reader-chapter', chapterChanged);
    window.addEventListener('scd-reader-prefs', schedule);
    window.addEventListener('scd-stealth-change', schedule);
    window.addEventListener('resize', schedule, { passive: true });
    window.visualViewport?.addEventListener('resize', schedule, { passive: true });
    document.fonts?.ready.then(schedule);
    if (window.ResizeObserver) new ResizeObserver(schedule).observe(viewport);
    new MutationObserver(chapterChanged).observe(content, { childList: true, subtree: true });
    // Mutation observation also catches unlocking a chapter and late inline comment buttons.
    chapterChanged(); setInterval(() => { if (paged && !document.hidden) status(); }, 30000);
    return { progress };
  }

  async function softLiveSync(showToastMsg) {
    if (showToastMsg) toast('⏳ Đang cập nhật danh sách truyện mới nhất...');
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        regs.forEach(r => {
          r.update().catch(() => {});
          if (r.waiting) r.waiting.postMessage({ type: 'SKIP_WAITING' });
        });
      }
      if (typeof window.SCDLiveSync === 'function') {
        await window.SCDLiveSync();
      }
      await loadCatalog();
      if (window.SCDPwa?.syncCachedStoriesFromStorage) {
        await window.SCDPwa.syncCachedStoriesFromStorage();
      }
      if (showToastMsg) {
        const readable = stories().filter(s => s && s.hasLocal && (!s.airAt || isNaN(Date.parse(s.airAt)) || Date.now() >= Date.parse(s.airAt))).length;
        toast(`✨ Đã đồng bộ mới nhất (${readable} bộ đọc ngay)!`);
      }
    } catch (_) {
      if (showToastMsg) toast('⚠️ Chưa kết nối được mạng, đang hiển thị bản lưu trong máy.');
    }
  }

  async function forceAppSync() {
    toast('⏳ Đang làm mới toàn bộ App & danh sách truyện...');
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.allSettled(regs.map(r => r.update()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.allSettled(keys.filter(k => k.endsWith('-shell') || k.endsWith('-runtime')).map(k => caches.delete(k)));
      }
      await fetch('data/catalog.json?sync=' + Date.now(), { cache: 'reload' });
    } catch (_) {}
    const u = new URL(location.href);
    u.searchParams.set('_sync', String(Date.now()));
    location.replace(u.href);
  }

  async function loadCatalog() {
    try {
      const response = await fetch('data/catalog.json?_t=' + Date.now(), { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        if (data && Array.isArray(data.stories)) {
          catalog = data.stories;
          if (!window.SCD_CATALOG || data.generatedAt !== window.SCD_CATALOG.generatedAt || data.totalStories !== window.SCD_CATALOG.totalStories) {
            window.SCD_CATALOG = data;
          }
        }
      }
    } catch (_) {}
    if (isHome) refreshHome();
    if ($('#scd-member-card-wrap')) $('#scd-member-card-wrap').innerHTML = memberCard();
  }
  function init() {
    if (!active) {
      // A single unobtrusive entry point is the only change in normal browser mode.
      const pills = $('.action-pills');
      if (isHome && pills) {
        const btn = node('button', 'pill-btn'); btn.type = 'button'; btn.textContent = 'Trải nghiệm giao diện App';
        btn.onclick = () => { save('scd_app_preview', true, true); const url = new URL(location.href); url.searchParams.set('app', '1'); location.assign(url); }; pills.append(btn);
      }
      media.addEventListener?.('change', e => { if (e.matches) location.reload(); });
      return;
    }
    document.body.classList.add('scd-app-mode');
    initPrivacy();
    if (!isReader) applyAppTheme();
    if (!isReader) mountTabs();
    if (isHome) { mountHome(); mountCompanion(); }
    else if (!isReader) { dockTetControls(); }
    else { syncStatusBarTheme(); new MutationObserver(syncStatusBarTheme).observe(document.body, { attributes: true, attributeFilter: ['class'] }); }
    if (isReader) {
      originalTopbar = originalTopbar || $('#topbar-title')?.textContent || '';
      if (load('scd_app_discreet', false)) setTitle(originalTitle, originalTopbar);
      reader = initReader();
      const tools = $('.topbar-tools');
      if (tools) { const profile = node('button', 'icon-pill'); profile.type = 'button'; profile.textContent = 'Cá nhân'; profile.onclick = openProfile; tools.append(profile); }
    }
    window.addEventListener('scd-offline-updated', e => { if (isHome) { refreshHome(); if (e.detail?.cached) mountCompanion('Đã cất truyện offline, mình cùng đọc nhé!'); } });
    window.addEventListener('scd-catalog-synced', () => { if (isHome) refreshHome(); if ($('#scd-member-card-wrap')) $('#scd-member-card-wrap').innerHTML = memberCard(); });
    window.addEventListener('scd-wallet-updated', e => { walletSnapshot(e.detail); if ($('#scd-member-card-wrap')) $('#scd-member-card-wrap').innerHTML = memberCard(); });
    window.addEventListener('storage', e => {
      if (e.key === pinKey) {
        if (pin()) showLock();
        else { lock?.close(); root.classList.remove('scd-privacy-pending'); setTitle(originalTitle, originalTopbar || undefined); }
      }
      if (e.key === 'scd_app_discreet') setTitle(originalTitle, originalTopbar || undefined);
      if (isHome) refreshHome();
    });
    document.addEventListener('click', e => { if (isHome && e.target.closest('.fav-btn,[data-fav-slug],#btn-clear-history')) requestAnimationFrame(refreshHome); });
    // Carry preview/query-only PWA launches across all same-origin page navigation, even with blocked storage.
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]'); if (!active || !a || a.target === '_blank' || a.hasAttribute('download')) return;
      const u = new URL(a.href, location.href);
      if (u.origin === location.origin && /(?:\.html|\/)$/i.test(u.pathname)) { u.searchParams.set(native() ? 'source' : 'app', native() ? 'pwa' : '1'); a.href = u.href; }
    }, true);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && active) softLiveSync(false);
    });
    window.addEventListener('pageshow', () => {
      if (active) softLiveSync(false);
    });
    loadCatalog();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
