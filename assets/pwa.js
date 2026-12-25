/* =========================================================================
   CÔNG KHỐNG ĐẢNG – SỦNG CÔNG ĐẢNG | PWA APP MANAGER & OFFLINE DOWNLOADER
   - 1-Tap Install on Android/Chrome/Edge + Guided Modal for iPhone/iPad Safari
   - Per-story & Full-library Offline Cache Manager + Network Status Toast
   ========================================================================= */
(function () {
  const STORY_CACHE = 'scd-stories-offline-v1';
  const OFFLINE_META_KEY = 'scd_offline_stories_v1';
  const DISMISS_BANNER_KEY = 'scd_pwa_banner_dismiss_ts';

  let deferredPrompt = null;
  let swRegistration = null;

  function isStandaloneMode() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true ||
      document.referrer.includes('android-app://')
    );
  }

  function detectPlatform() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    const isInAppWebview = /FBAN|FBAV|Messenger|Zalo|TikTok|Instagram|Line/i.test(ua);
    return { isIOS, isAndroid, isSafari, isInAppWebview };
  }

  function loadOfflineMap() {
    try {
      return JSON.parse(localStorage.getItem(OFFLINE_META_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function saveOfflineMap(map) {
    try {
      localStorage.setItem(OFFLINE_META_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function stripQueryUrl(relUrl) {
    const u = new URL(relUrl, location.origin + location.pathname.replace(/[^/]*$/, ''));
    u.search = '';
    u.hash = '';
    return u.toString();
  }

  function injectPwaStyles() {
    if (document.getElementById('scd-pwa-styles')) return;
    const st = document.createElement('style');
    st.id = 'scd-pwa-styles';
    st.textContent = `
      /* iOS Safe Area & Standalone App Polish */
      @media all and (display-mode: standalone) {
        body {
          padding-top: env(safe-area-inset-top, 0px);
          padding-bottom: env(safe-area-inset-bottom, 0px);
          -webkit-tap-highlight-color: transparent;
        }
        .pwa-hide-in-standalone {
          display: none !important;
        }
      }

      .pill-btn.pwa-install-pill {
        background: linear-gradient(135deg, #e11d74 0%, #9333ea 100%) !important;
        color: #ffffff !important;
        border-color: transparent !important;
        box-shadow: 0 6px 16px rgba(219, 39, 119, 0.26);
        font-weight: 800;
      }
      .pill-btn.pwa-install-pill:hover {
        transform: translateY(-2px);
        box-shadow: 0 8px 20px rgba(147, 51, 234, 0.34);
      }

      .scd-pwa-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 0 0 16px;
        padding: 13px 16px;
        border-radius: 18px;
        background: linear-gradient(135deg, #fff0f6 0%, #f3e8ff 100%);
        border: 1.5px solid #f5bfd7;
        box-shadow: 0 6px 20px rgba(217, 88, 132, 0.10);
      }
      body.theme-dark .scd-pwa-banner {
        background: linear-gradient(135deg, #2b1d28 0%, #231e36 100%);
        border-color: #5a3447;
      }
      .scd-pwa-banner-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }
      .scd-pwa-banner-icon {
        width: 48px;
        height: 48px;
        border-radius: 12px;
        box-shadow: 0 4px 10px rgba(186, 61, 105, 0.18);
        flex-shrink: 0;
      }
      .scd-pwa-banner-text strong {
        display: block;
        font-size: 0.94rem;
        color: var(--text-main, #3b0764);
      }
      .scd-pwa-banner-text span {
        display: block;
        font-size: 0.80rem;
        color: var(--text-muted, #6b7280);
        line-height: 1.4;
        margin-top: 2px;
      }
      .scd-pwa-banner-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      .scd-pwa-cta {
        border: none;
        border-radius: 999px;
        padding: 8px 15px;
        font-family: inherit;
        font-size: 0.84rem;
        font-weight: 800;
        color: #fff;
        background: linear-gradient(135deg, #db2777 0%, #7c3aed 100%);
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(219, 39, 119, 0.25);
        white-space: nowrap;
      }
      .scd-pwa-close {
        border: none;
        background: rgba(0, 0, 0, 0.06);
        color: var(--text-muted, #6b7280);
        width: 28px;
        height: 28px;
        border-radius: 999px;
        font-size: 1rem;
        cursor: pointer;
        line-height: 1;
      }
      @media (max-width: 620px) {
        .scd-pwa-banner {
          flex-direction: column;
          align-items: stretch;
        }
        .scd-pwa-banner-actions {
          justify-content: flex-end;
        }
      }

      /* Modal Backdrop */
      .scd-pwa-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 9999;
        background: rgba(28, 16, 26, 0.56);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
      }
      .scd-pwa-modal {
        background: var(--bg-card, #ffffff);
        color: var(--text-main, #3d2b35);
        border: 1.5px solid var(--border-soft, #f3dce5);
        border-radius: 24px;
        max-width: 460px;
        width: 100%;
        padding: 22px 20px;
        box-shadow: 0 20px 50px rgba(45, 14, 32, 0.28);
        max-height: 90vh;
        overflow-y: auto;
      }
      .scd-pwa-step {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 14px;
        background: var(--bg-soft, #fff5f9);
        border: 1px solid var(--border-soft, #f3dce5);
        margin-bottom: 10px;
        font-size: 0.88rem;
        line-height: 1.5;
      }
      .scd-pwa-step-num {
        width: 24px;
        height: 24px;
        border-radius: 999px;
        background: #db2777;
        color: #fff;
        font-weight: 800;
        font-size: 0.78rem;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        margin-top: 1px;
      }

      /* Offline Toast & Network Pill */
      .scd-pwa-toast {
        position: fixed;
        left: 50%;
        bottom: 22px;
        transform: translateX(-50%);
        z-index: 10000;
        background: #3b0764;
        color: #fff;
        padding: 10px 18px;
        border-radius: 999px;
        font-size: 0.85rem;
        font-weight: 700;
        box-shadow: 0 10px 26px rgba(59, 7, 100, 0.32);
        max-width: 92vw;
        text-align: center;
        transition: opacity 0.25s ease;
      }
      .btn-offline-dl.saved {
        background: #ecfdf5 !important;
        color: #047857 !important;
        border-color: #a7f3d0 !important;
      }
      body.theme-dark .btn-offline-dl.saved {
        background: #143024 !important;
        color: #6ee7b7 !important;
        border-color: #275e46 !important;
      }
    `;
    document.head.appendChild(st);
  }

  let toastTimer = null;
  function showToast(msg, duration = 3200) {
    let el = document.getElementById('scd-pwa-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'scd-pwa-toast';
      el.className = 'scd-pwa-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    el.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => { if (el) el.style.display = 'none'; }, 260);
    }, duration);
  }

  async function isStoryCachedOffline(slug) {
    const map = loadOfflineMap();
    if (map[slug]) return true;
    if (!('caches' in window)) return false;
    try {
      const cache = await caches.open(STORY_CACHE);
      const jsKey = stripQueryUrl(`data/stories/${encodeURIComponent(slug)}.js`);
      const jsonKey = stripQueryUrl(`data/stories/${encodeURIComponent(slug)}.json`);
      const hit = (await cache.match(jsKey)) || (await cache.match(jsonKey));
      if (hit) {
        map[slug] = Date.now();
        saveOfflineMap(map);
        return true;
      }
    } catch (e) {}
    return false;
  }

  async function syncCachedStoriesFromStorage() {
    if (!('caches' in window)) return loadOfflineMap();
    try {
      const cache = await caches.open(STORY_CACHE);
      const keys = await cache.keys();
      const map = {};
      keys.forEach((req) => {
        const m = req.url.match(/\/data\/stories\/([^/?#]+)\.(js|json)$/i);
        if (m && m[1]) {
          map[decodeURIComponent(m[1])] = Date.now();
        }
      });
      saveOfflineMap(map);
      return map;
    } catch (e) {
      return loadOfflineMap();
    }
  }

  async function downloadStoryOffline(slug, coverPath) {
    if (!('caches' in window)) {
      showToast('Trình duyệt hiện tại chưa hỗ trợ bộ nhớ Offline.');
      return false;
    }
    const cache = await caches.open(STORY_CACHE);
    const targets = [
      `data/stories/${encodeURIComponent(slug)}.js`,
      `data/stories/${encodeURIComponent(slug)}.json`
    ];
    if (coverPath) targets.push(coverPath);

    let savedStory = false;
    for (const rel of targets) {
      try {
        const res = await fetch(rel + '?pwa_dl=' + Date.now(), { cache: 'no-store' });
        if (res && res.ok) {
          await cache.put(stripQueryUrl(rel), res.clone());
          if (rel.includes('data/stories/')) savedStory = true;
        }
      } catch (e) {}
    }

    // Ensure core reader shell is also cached
    try {
      const shellKeys = ['index.html', 'read.html', 'assets/styles.css', 'assets/pwa.js', 'assets/app-exclusive.css', 'assets/app-exclusive.js', 'data/catalog.js'];
      const swCaches = await caches.keys();
      const shellName = swCaches.find((k) => k.endsWith('-shell')) || STORY_CACHE;
      const shellCache = await caches.open(shellName);
      await Promise.allSettled(
        shellKeys.map(async (rel) => {
          const key = stripQueryUrl(rel);
          if (!(await shellCache.match(key))) {
            const r = await fetch(rel);
            if (r && r.ok) await shellCache.put(key, r);
          }
        })
      );
    } catch (e) {}

    if (savedStory) {
      const map = loadOfflineMap();
      map[slug] = Date.now();
      saveOfflineMap(map);
      window.dispatchEvent(new CustomEvent('scd-offline-updated', { detail: { slug, cached: true } }));
      return true;
    }
    return false;
  }

  const FULL_OFFLINE_PACK_KEY = 'scd_offline_full_pack_v1';

  async function autoTopUpOfflinePack() {
    try {
      const map = await syncCachedStoriesFromStorage();
      const cachedCount = Object.keys(map).length;
      const hasFullPack = localStorage.getItem(FULL_OFFLINE_PACK_KEY) === '1' || cachedCount >= 25;
      if (!hasFullPack || !navigator.onLine) return;
      if (localStorage.getItem(FULL_OFFLINE_PACK_KEY) !== '1') {
        localStorage.setItem(FULL_OFFLINE_PACK_KEY, '1');
      }
      let stories = (window.SCD_CATALOG && Array.isArray(window.SCD_CATALOG.stories)) ? window.SCD_CATALOG.stories : [];
      if (!stories.length) {
        const r = await fetch('data/catalog.json?_t=' + Date.now(), { cache: 'no-store' });
        if (r && r.ok) {
          const j = await r.json();
          stories = j.stories || [];
        }
      }
      const nowMs = Date.now();
      const missingAired = stories.filter((s) => {
        if (!s || !s.hasLocal) return false;
        if (s.airAt && !isNaN(Date.parse(s.airAt)) && nowMs < Date.parse(s.airAt)) return false;
        return !map[s.slug];
      });
      if (!missingAired.length) return;
      let added = 0;
      for (const st of missingAired) {
        const ok = await downloadStoryOffline(st.slug, st.cover);
        if (ok) added++;
      }
      if (added > 0) {
        await syncCachedStoriesFromStorage();
        window.dispatchEvent(new CustomEvent('scd-offline-updated', { detail: { autoTopUp: added } }));
        showToast(`🌸 Đã tự động đồng bộ thêm ${added} bộ truyện mới vào Tủ Offline!`);
      }
    } catch (e) {}
  }

  async function downloadAllStoriesOffline(onProgress) {
    try { localStorage.setItem(FULL_OFFLINE_PACK_KEY, '1'); } catch (e) {}
    const cat = window.SCD_CATALOG;
    let stories = (cat && Array.isArray(cat.stories)) ? cat.stories : [];
    if (!stories.length) {
      try {
        const r = await fetch('data/catalog.json');
        const j = await r.json();
        stories = j.stories || [];
      } catch (e) {}
    }
    const nowMs = Date.now();
    const readable = stories.filter((s) => {
      if (!s.hasLocal) return false;
      if (s.airAt && !isNaN(Date.parse(s.airAt)) && nowMs < Date.parse(s.airAt)) return false;
      return true;
    });

    let done = 0;
    for (const st of readable) {
      await downloadStoryOffline(st.slug, st.cover);
      done++;
      if (typeof onProgress === 'function') onProgress(done, readable.length, st);
    }
    return { done, total: readable.length };
  }

  function openInstallModal() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then((choice) => {
        deferredPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          showToast('🎉 Đã cài đặt App Sủng Công Đảng ra màn hình chính!');
        }
      });
      return;
    }

    const existing = document.getElementById('scd-pwa-modal-backdrop');
    if (existing) existing.remove();

    const { isIOS, isAndroid, isInAppWebview } = detectPlatform();
    const standalone = isStandaloneMode();
    const offlineCount = Object.keys(loadOfflineMap()).length;

    let stepsHtml = '';
    if (standalone) {
      stepsHtml = `
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">✓</span>
          <div><strong>Bạn đang mở bằng App Sủng Công Đảng Full Màn Hình rồi!</strong><br>Bạn có thể bấm nút <strong>Tải trọn bộ đọc Offline</strong> bên dưới để đọc mượt ngay cả khi tắt Wi-Fi / 4G.</div>
        </div>
      `;
    } else if (isInAppWebview) {
      stepsHtml = `
        <div class="scd-pwa-step" style="background:#fffbeb;border-color:#fde68a;color:#92400e;">
          <span class="scd-pwa-step-num" style="background:#d97706;">!</span>
          <div>Bạn đang mở link trong trình duyệt phụ của <strong>Facebook / Messenger / Zalo</strong> nên nút cài App bị ẩn.</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">1</span>
          <div>Bấm dấu <strong>⋯</strong> (3 chấm ở góc trên phải màn hình) → chọn <strong>Mở bằng trình duyệt</strong> (<strong>Safari</strong> trên iPhone hoặc <strong>Chrome</strong> trên Android).</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">2</span>
          <div>Sau khi sang Safari / Chrome, bấm lại nút <strong>📲 Cài App</strong> là cài ra màn hình chính 1 chạm ngay!</div>
        </div>
      `;
    } else if (isIOS) {
      stepsHtml = `
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">1</span>
          <div>Trên trình duyệt <strong>Safari</strong> của iPhone / iPad, bấm biểu tượng <strong>Chia sẻ</strong> (hình ô vuông có mũi tên hướng lên <strong>⬆️</strong> ở thanh dưới cùng).</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">2</span>
          <div>Kéo nhẹ xuống dưới và chọn dòng <strong>“Thêm vào MH chính”</strong> (<em>Add to Home Screen</em> ➕).</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">3</span>
          <div>Bấm <strong>“Thêm” (Add)</strong> ở góc trên phải — Icon <strong>Sủng Công Đảng</strong> sẽ hiện ngay ngoài màn hình iPhone, mở full màn hình không thanh địa chỉ y hệt App Store!</div>
        </div>
      `;
    } else if (isAndroid) {
      stepsHtml = `
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">1</span>
          <div>Bấm biểu tượng <strong>⋮</strong> (3 chấm ở góc trên bên phải trình duyệt Chrome / Samsung Internet).</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">2</span>
          <div>Chọn <strong>“Cài đặt ứng dụng”</strong> (<em>Install app</em>) hoặc <strong>“Thêm vào màn hình chính”</strong>.</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">3</span>
          <div>Bấm xác nhận <strong>Cài đặt</strong> — App <strong>Sủng Công Đảng</strong> sẽ xuất hiện ngay trong danh sách ứng dụng điện thoại của bạn!</div>
        </div>
      `;
    } else {
      stepsHtml = `
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">1</span>
          <div>Trên thanh địa chỉ của <strong>Chrome / Edge</strong> (góc phải bên trên), bấm vào biểu tượng <strong>Cài đặt App 🖥️⬇️</strong> (hoặc vào menu <strong>⋮ → Lưu và chia sẻ → Cài đặt Thư Viện Sủng Công Đảng</strong>).</div>
        </div>
        <div class="scd-pwa-step">
          <span class="scd-pwa-step-num">2</span>
          <div>Nếu muốn cài lên <strong>iPhone / Android</strong>, hãy mở <strong>sungcongdang.github.io</strong> bằng Safari (iOS) hoặc Chrome (Android) rồi bấm nút <strong>📲 Cài đặt App</strong> nhé!</div>
        </div>
      `;
    }

    const backdrop = document.createElement('div');
    backdrop.id = 'scd-pwa-modal-backdrop';
    backdrop.className = 'scd-pwa-modal-backdrop';
    backdrop.innerHTML = `
      <div class="scd-pwa-modal" role="dialog" aria-modal="true" aria-label="Cài đặt App Sủng Công Đảng">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px;">
          <div style="display:flex;align-items:center;gap:12px;">
            <img src="assets/icons/icon-192.png" alt="Sủng Công Đảng" style="width:52px;height:52px;border-radius:14px;box-shadow:0 4px 12px rgba(217,88,132,0.22);">
            <div>
              <h3 style="margin:0;font-size:1.05rem;color:var(--rose-dark,#ba3d69);">App Sủng Công Đảng</h3>
              <div style="font-size:0.78rem;color:var(--text-muted,#7b6c61);font-weight:700;">0đ trọn đời · Full màn hình · Đọc Offline</div>
            </div>
          </div>
          <button type="button" class="scd-pwa-close" id="scd-pwa-modal-x" aria-label="Đóng">×</button>
        </div>

        ${stepsHtml}

        <div style="margin-top:14px;padding:12px 14px;border-radius:16px;background:rgba(139,92,246,0.08);border:1px solid rgba(139,92,246,0.24);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <strong style="font-size:0.88rem;color:var(--lavender,#6d28d9);">📥 Kho truyện Offline trên máy</strong>
              <div id="scd-pwa-dl-status" style="font-size:0.78rem;color:var(--text-muted,#6b7280);margin-top:2px;">
                Đã lưu sẵn <strong>${offlineCount}</strong> bộ truyện để đọc khi mất mạng / đi máy bay.
              </div>
            </div>
            <button type="button" class="scd-pwa-cta" id="scd-btn-dl-all" style="font-size:0.80rem;padding:7px 13px;">📥 Tải trọn bộ Offline</button>
          </div>
        </div>

        <div style="margin-top:14px;display:flex;justify-content:flex-end;">
          <button type="button" class="btn-wp-secondary" id="scd-pwa-modal-close" style="cursor:pointer;">Đã hiểu 🌸</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    const closeModal = () => backdrop.remove();
    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeModal(); });
    document.getElementById('scd-pwa-modal-x').addEventListener('click', closeModal);
    document.getElementById('scd-pwa-modal-close').addEventListener('click', closeModal);

    const dlAllBtn = document.getElementById('scd-btn-dl-all');
    const dlStatus = document.getElementById('scd-pwa-dl-status');
    dlAllBtn.addEventListener('click', async () => {
      dlAllBtn.disabled = true;
      dlAllBtn.textContent = '⏳ Đang tải...';
      const res = await downloadAllStoriesOffline((done, total, st) => {
        dlStatus.innerHTML = `Đang lưu Offline <strong>${done} / ${total}</strong> bộ: <em>${st.title}</em>...`;
      });
      dlAllBtn.disabled = false;
      dlAllBtn.textContent = '✅ Đã lưu trọn bộ';
      dlStatus.innerHTML = `🎉 Đã lưu thành công <strong>${res.done} / ${res.total}</strong> bộ truyện vào máy! Bạn có thể tắt mạng đọc thoải mái.`;
      showToast(`📥 Đã lưu Offline trọn bộ ${res.done} truyện vào máy!`);
    });
  }

  function mountInstallBannerIfNeeded() {
    if (isStandaloneMode()) return;
    const filterPanel = document.querySelector('.filter-panel');
    if (!filterPanel || document.getElementById('scd-pwa-install-banner')) return;

    try {
      const lastDismiss = Number(localStorage.getItem(DISMISS_BANNER_KEY) || 0);
      // Hide for 3 days if user explicitly closed banner (nav pill remains always accessible)
      if (lastDismiss && (Date.now() - lastDismiss < 3 * 24 * 3600 * 1000)) return;
    } catch (e) {}

    const { isIOS } = detectPlatform();
    const subHint = isIOS
      ? 'Cài lên màn hình chính iPhone/iPad (0đ, full màn hình không thanh địa chỉ, lưu truyện đọc Offline & tự cập nhật truyện mới).'
      : 'Cài đặt 1 chạm ra màn hình điện thoại / máy tính — full màn hình như App thật, đọc truyện Offline không cần mạng & 0 quảng cáo!';

    const banner = document.createElement('section');
    banner.id = 'scd-pwa-install-banner';
    banner.className = 'scd-pwa-banner pwa-hide-in-standalone';
    banner.setAttribute('aria-label', 'Cài đặt App Sủng Công Đảng');
    banner.innerHTML = `
      <div class="scd-pwa-banner-left">
        <img class="scd-pwa-banner-icon" src="assets/icons/icon-192.png" alt="App Sủng Công Đảng">
        <div class="scd-pwa-banner-text">
          <strong>📲 Cài đặt App Sủng Công Đảng lên màn hình chính</strong>
          <span>${subHint}</span>
        </div>
      </div>
      <div class="scd-pwa-banner-actions">
        <button type="button" class="scd-pwa-cta" id="scd-banner-install-btn">📲 Cài đặt App ngay</button>
        <button type="button" class="scd-pwa-close" id="scd-banner-close-btn" title="Ẩn thông báo này" aria-label="Ẩn thông báo">×</button>
      </div>
    `;

    filterPanel.parentNode.insertBefore(banner, filterPanel);
    document.getElementById('scd-banner-install-btn').addEventListener('click', openInstallModal);
    document.getElementById('scd-banner-close-btn').addEventListener('click', () => {
      try { localStorage.setItem(DISMISS_BANNER_KEY, String(Date.now())); } catch (e) {}
      banner.remove();
    });
  }

  function bindNavInstallButtons() {
    document.querySelectorAll('[data-pwa-install]').forEach((btn) => {
      if (btn.dataset.pwaBound) return;
      btn.dataset.pwaBound = '1';
      btn.addEventListener('click', openInstallModal);
      if (isStandaloneMode()) {
        btn.innerHTML = '📥 Kho Offline';
        btn.title = 'Quản lý truyện đã tải đọc Offline trên App';
      }
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './', updateViaCache: 'none' })
        .then((reg) => {
          swRegistration = reg;
          reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (!nw) return;
            nw.addEventListener('statechange', () => {
              if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                nw.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });
          syncCachedStoriesFromStorage().then(() => {
            window.dispatchEvent(new CustomEvent('scd-offline-updated', { detail: { initSync: true } }));
            autoTopUpOfflinePack();
          });
          // Check for new story/app updates whenever app comes to foreground
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              reg.update().catch(() => {});
            }
          });
        })
        .catch(() => {});
    });
  }

  // Capture native Chrome/Edge/Android install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    document.querySelectorAll('[data-pwa-install]').forEach((btn) => {
      if (!isStandaloneMode()) btn.innerHTML = '📲 Cài đặt App';
    });
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    const b = document.getElementById('scd-pwa-install-banner');
    if (b) b.remove();
    showToast('🎉 Cài đặt App Sủng Công Đảng thành công!');
  });

  // Online / Offline status indicator
  window.addEventListener('offline', () => {
    showToast('✈️ Đang ở chế độ Offline — bạn vẫn đọc mượt các truyện đã mở hoặc đã tải về máy!', 4500);
  });
  window.addEventListener('online', () => {
    showToast('🌸 Đã kết nối mạng trở lại — tự động đồng bộ truyện mới nhất!');
  });

  injectPwaStyles();
  registerServiceWorker();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      bindNavInstallButtons();
      mountInstallBannerIfNeeded();
    });
  } else {
    bindNavInstallButtons();
    mountInstallBannerIfNeeded();
  }

  // Public API for index.html and read.html
  window.SCDPwa = {
    openInstallModal,
    downloadStoryOffline,
    downloadAllStoriesOffline,
    isStoryCachedOffline,
    loadOfflineMap,
    syncCachedStoriesFromStorage,
    isStandaloneMode,
    showToast
  };
})();
