/* =========================================================
   SỦNG CÔNG ĐẢNG – READER COINS & CHAPTER REWARD WALLET
   Uses Firebase Auth (Google Sign-In) + Cloud Firestore /users/{uid}
   ========================================================= */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  initializeFirestore, getFirestore, doc, getDoc, setDoc, updateDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  setPersistence, browserLocalPersistence, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';

const FIREBASE_CONFIG = window.SCD_FIREBASE_CONFIG || {
  apiKey: 'AIzaSyCPp57c4DvJqmCnJTqHj5a_9xrrjZSVcWI',
  authDomain: 'sung-cong-dang-web.firebaseapp.com',
  projectId: 'sung-cong-dang-web',
  messagingSenderId: '534678048350'
};

const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
let db;
try {
  db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
} catch (e) {
  db = getFirestore(app);
}
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});

let currentUser = null;
let currentProfile = null;
let profileLoading = false;
let profileSyncError = '';
let cloudProfileSynced = false;
let activeSlug = '';
let activeChId = 0;
let activeUnlocked = true;

const PROFILE_CACHE_PREFIX = 'scd_user_profile_cache_v1_';
function loadCachedProfile(uid) {
  if (!uid) return null;
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_PREFIX + uid);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      readerName: String(parsed.readerName || 'Độc giả Sủng Công').slice(0, 40),
      congName: String(parsed.congName || 'Công Bảo').slice(0, 40),
      congType: String(parsed.congType || 'tra-cong'),
      coins: Number(parsed.coins) || 0,
      affection: Number(parsed.affection) || 0,
      giftsCount: Number(parsed.giftsCount) || 0,
      claimedChapters: Array.isArray(parsed.claimedChapters) ? parsed.claimedChapters : [],
      _fromLocalCache: true
    };
  } catch (e) {
    return null;
  }
}
function saveCachedProfile(data, uid) {
  if (!uid || !data) return;
  try {
    localStorage.setItem(PROFILE_CACHE_PREFIX + uid, JSON.stringify({
      readerName: String(data.readerName || 'Độc giả Sủng Công').slice(0, 40),
      congName: String(data.congName || 'Công Bảo').slice(0, 40),
      congType: String(data.congType || 'tra-cong'),
      coins: Number(data.coins) || 0,
      affection: Number(data.affection) || 0,
      giftsCount: Number(data.giftsCount) || 0,
      claimedChapters: Array.isArray(data.claimedChapters) ? data.claimedChapters : [],
      cachedAt: Date.now()
    }));
  } catch (e) {}
}
function withTimeout(promise, ms = 10000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
  ]);
}
function isInAppRestrictedBrowser() {
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|Line\/|TikTok/i.test(ua);
}

const OWNER_EMAILS = [
  'anhnv.131013@gmail.com',
  'anh.ntv@gmail.com',
  'rockefeller1310@gmail.com'
];
function isOwnerUser() {
  return Boolean(currentUser && currentUser.email && OWNER_EMAILS.includes(currentUser.email.toLowerCase()));
}

// Fair & reader-friendly reading verification state
let requiredSeconds = 25;
let activeReadSeconds = 0;
let maxChapterRatio = 0;
let reachedChapterEnd = false;
let readTimer = null;

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Preserve permanent shop/collection tokens (lock::cong, gift::*, beaten::*) so .slice(-2000) never evicts them!
function appendClaimedTokens(prevList, newTokens, maxTotal = 2000) {
  const raw = Array.isArray(prevList) ? prevList : [];
  const cleaned = raw.filter(k => k && !String(k).startsWith('::'));
  const combined = [...cleaned, ...(Array.isArray(newTokens) ? newTokens : [newTokens])];
  if (combined.length <= maxTotal) return combined;

  const isPinned = (item) => {
    const s = String(item || '');
    return s === 'lock::cong' || s.startsWith('gift::') || s.startsWith('beaten::');
  };
  const pinned = [];
  const regular = [];
  for (const item of combined) {
    if (isPinned(item)) pinned.push(item);
    else regular.push(item);
  }
  if (pinned.length >= maxTotal) return pinned.slice(-maxTotal);
  const keepRegCount = maxTotal - pinned.length;
  return [...pinned, ...regular.slice(-keepRegCount)];
}

function isChapterCurrentlyUnlocked() {
  if (!activeUnlocked || document.documentElement.classList.contains('scd-privacy-pending')) return false;
  const contentEl = document.getElementById('chapter-content');
  if (!contentEl) return false;
  if (contentEl.querySelector('.lock-card')) return false;
  return true;
}

function computeRequiredSeconds() {
  const contentEl = document.getElementById('chapter-content');
  const text = (contentEl && contentEl.innerText) ? contentEl.innerText.trim() : '';
  const words = text ? text.split(/\s+/).filter(Boolean).length : 400;
  if (words < 80) return 12;
  // Comfortable fast-reader pace (~22 words/sec): min 18s, max 75s even for very long chapters
  return Math.min(75, Math.max(18, Math.round(words / 22)));
}

function measureChapterProgress() {
  if (!isChapterCurrentlyUnlocked()) return 0;

  const stealthProgress = window.SCDStealth?.getProgress();
  if (stealthProgress) {
    if (!stealthProgress.paused && stealthProgress.ratio >= 0.88) reachedChapterEnd = true;
    return stealthProgress.paused ? 0 : stealthProgress.ratio;
  }

  // Horizontal pagination reports its actual page progress; its short viewport is not a completed chapter.
  const appProgress = window.SCDApp?.getReaderProgress();
  if (appProgress) {
    if (appProgress.ratio >= 0.88) reachedChapterEnd = true;
    return appProgress.ratio;
  }
  const contentEl = document.getElementById('chapter-content');
  const endEl = document.getElementById('chapter-end-mark');
  const coinBar = document.getElementById('scd-coin-bar');
  const winH = window.innerHeight || document.documentElement.clientHeight || 800;
  const scrollY = window.scrollY || window.pageYOffset || 0;

  // If the "Hết chương" marker or coin bar has entered (or passed) the viewport, count as 100%!
  if (endEl && endEl.offsetParent !== null) {
    const endRect = endEl.getBoundingClientRect();
    if (endRect.top <= winH + 80) {
      reachedChapterEnd = true;
      return 1;
    }
  }
  if (coinBar && coinBar.offsetParent !== null) {
    const barRect = coinBar.getBoundingClientRect();
    if (barRect.top <= winH + 60) {
      reachedChapterEnd = true;
      return 1;
    }
  }

  if (!contentEl) return 0;
  const rect = contentEl.getBoundingClientRect();
  const contentTopDoc = rect.top + scrollY;
  const contentHeight = Math.max(1, rect.height);

  // Short chapter that fits nearly inside one screen
  if (contentHeight <= winH * 0.95) {
    reachedChapterEnd = true;
    return 1;
  }

  // Progress based strictly on #chapter-content (ignoring comments/footer below!)
  const viewedBottomDoc = scrollY + winH;
  const ratio = (viewedBottomDoc - contentTopDoc) / contentHeight;
  const clamped = Math.max(0, Math.min(1, ratio));
  if (clamped >= 0.88) {
    reachedChapterEnd = true;
    return 1;
  }
  return clamped;
}

function isScrollVerified() {
  return reachedChapterEnd || maxChapterRatio >= 0.88;
}

function isReadingVerified() {
  return Boolean(activeSlug && activeChId > 0) &&
         isChapterCurrentlyUnlocked() &&
         activeReadSeconds >= requiredSeconds &&
         isScrollVerified();
}

function updateScrollProgress() {
  const ratio = measureChapterProgress();
  if (ratio > maxChapterRatio) {
    maxChapterRatio = ratio;
  }
  updateClaimButtonState();
}

function updateClaimButtonState() {
  const btn = document.getElementById('btn-claim-chapter');
  const hint = document.getElementById('scd-read-hint');
  if (!btn || !hint) return;

  if (!isChapterCurrentlyUnlocked()) {
    btn.disabled = true;
    btn.textContent = '🔒 Mở khóa mật khẩu chương để tích Xu';
    hint.textContent = '🔑 Hãy nhập mật khẩu mở khóa chương ở trên để bắt đầu tính Xu nhé!';
    hint.style.color = '#c23b6e';
    return;
  }

  const timeOk = activeReadSeconds >= requiredSeconds;
  const scrollOk = isScrollVerified();

  if (timeOk && scrollOk) {
    btn.disabled = false;
    btn.textContent = '✨ Nhận ngay +10 Xu chương này!';
    hint.textContent = '✅ Đã đọc xong chương — bấm nút bên cạnh để bỏ túi +10 Xu nhé!';
    hint.style.color = '#15803d';
  } else {
    btn.disabled = true;
    const rem = Math.max(0, requiredSeconds - activeReadSeconds);
    const pct = Math.min(99, Math.round(maxChapterRatio * 100));
    const parts = [];
    if (!timeOk) parts.push(`⏱️ Đọc thêm ${rem}s`);
    if (!scrollOk) parts.push(`📜 Đọc tới cuối chương (${pct}%)`);
    btn.textContent = '🔒 Đọc hết chương nhận +10 Xu';
    hint.textContent = parts.join(' · ');
    hint.style.color = '#9333ea';
  }
}

function startReadingTracker() {
  if (readTimer) clearInterval(readTimer);
  activeReadSeconds = 0;
  maxChapterRatio = 0;
  reachedChapterEnd = false;

  setTimeout(() => {
    requiredSeconds = computeRequiredSeconds();
    updateScrollProgress();
  }, 150);

  // Re-check once layout/fonts settle
  setTimeout(() => {
    requiredSeconds = computeRequiredSeconds();
    updateScrollProgress();
  }, 600);

  readTimer = setInterval(() => {
    // Count time whenever tab is not hidden and chapter is unlocked
    if (document.visibilityState !== 'hidden' && isChapterCurrentlyUnlocked() && !window.SCDStealth?.getProgress()?.paused) {
      activeReadSeconds++;
      updateScrollProgress();
    } else {
      updateClaimButtonState();
    }
  }, 1000);
}

window.addEventListener('scroll', updateScrollProgress, { passive: true });
window.addEventListener('scd-page-progress', updateScrollProgress);
window.addEventListener('resize', updateScrollProgress, { passive: true });

function sanitizeReaderName(user) {
  const raw = (user && (user.displayName || (user.email ? user.email.split('@')[0] : ''))) || '';
  const cleaned = String(raw).trim().slice(0, 40);
  return cleaned || 'Độc giả Sủng Công';
}

function defaultProfile(user) {
  return {
    readerName: sanitizeReaderName(user),
    congName: 'Công Bảo',
    congType: 'tra-cong',
    coins: 20,
    affection: 0,
    claimedChapters: [],
    giftsCount: 0,
    updatedAt: serverTimestamp()
  };
}

async function loadOrCreateProfile(user) {
  const ref = doc(db, 'users', user.uid);
  const cached = loadCachedProfile(user.uid);
  if (cached && !currentProfile) {
    currentProfile = cached;
    cloudProfileSynced = false;
    renderClaimBar();
  } else if (!currentProfile) {
    profileLoading = true;
    profileSyncError = '';
    renderClaimBar();
  }

  let snap = null;
  let lastErr = null;
  let refreshedToken = false;
  for (let i = 0; i < 3; i++) {
    try {
      snap = await withTimeout(getDoc(ref), i === 0 ? 9000 : 14000);
      break;
    } catch (err) {
      lastErr = err;
      const code = String((err && err.code) || '');
      if ((code.includes('permission-denied') || code.includes('unauthenticated')) && auth.currentUser) {
        if (!refreshedToken) {
          refreshedToken = true;
          try { await auth.currentUser.getIdToken(true); } catch (_) {}
          continue;
        }
        break;
      }
      if (i < 2) await new Promise(r => setTimeout(r, 1400 * (i + 1)));
    }
  }
  if (!snap) {
    profileLoading = false;
    profileSyncError = (lastErr && (lastErr.code || lastErr.message)) || 'timeout';
    renderClaimBar();
    throw lastErr || new Error('timeout');
  }

  if (snap.exists()) {
    currentProfile = snap.data();
  } else {
    const init = defaultProfile(user);
    await withTimeout(setDoc(ref, init), 10000);
    currentProfile = { ...init, claimedChapters: [] };
  }
  profileLoading = false;
  profileSyncError = '';
  cloudProfileSynced = true;
  saveCachedProfile(currentProfile, user.uid);
  return currentProfile;
}

getRedirectResult(auth).catch(() => {});

async function triggerGoogleSignIn() {
  if (isInAppRestrictedBrowser()) {
    alert('💡 Bạn đang mở từ trình duyệt bên trong Facebook/Messenger nên Google chặn hoặc không lưu đăng nhập Gmail.\n\nHãy bấm dấu ⋯ ở góc trên chọn "Mở bằng Chrome / Safari" (hoặc mở App Sủng Công Đảng ngoài màn hình chính) để đăng nhập và lưu Xu vĩnh viễn nhé!');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await setPersistence(auth, browserLocalPersistence).catch(() => {});
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
      await signInWithRedirect(auth, provider);
      return;
    }
    if (err && (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request')) {
      return;
    }
    if (err && err.code === 'auth/disallowed-useragent') {
      alert('⚠️ Trình duyệt nhúng (Facebook/Messenger/Zalo) bị Google chặn đăng nhập.\nHãy bấm dấu ⋯ góc trên chọn "Mở bằng trình duyệt Chrome / Safari" để đăng nhập Gmail nhé!');
      return;
    }
    alert('Không mở được đăng nhập Google: ' + (err.code || err.message));
  }
}

function renderClaimBar() {
  window.dispatchEvent(new CustomEvent('scd-wallet-updated', {
    detail: { loggedIn: Boolean(currentUser && currentProfile), coins: currentProfile ? (Number(currentProfile.coins) || 0) : 0 }
  }));
  const box = document.getElementById('scd-coin-bar');
  if (!box) return;

  if (!currentUser) {
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <span>🪙 <strong>Tích Xu cày truyện:</strong> Đăng nhập Gmail để nhận <strong>+10 Xu</strong> mỗi chương và mua quà tặng bé Công của riêng bạn!</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-read" id="btn-coin-login" style="padding:7px 14px;font-size:0.85rem;">🔑 Đăng nhập Gmail (+20 Xu)</button>
          <a class="btn-wp-secondary" href="cua-hang-sung-cong.html" style="padding:7px 12px;font-size:0.84rem;">🎁 Phòng Nuôi Công 3D</a>
        </div>
      </div>
    `;
    const loginBtn = document.getElementById('btn-coin-login');
    if (loginBtn) {
      loginBtn.addEventListener('click', triggerGoogleSignIn);
    }
    return;
  }

  if (!currentProfile) {
    const accName = esc(currentUser.displayName || currentUser.email || 'Gmail');
    const errHint = String(profileSyncError || '').includes('permission-denied')
      ? '⚠️ Đang làm mới quyền truy cập ví Xu, hãy bấm "🔄 Tải lại ví Xu" nhé.'
      : '⚠️ Chưa đồng bộ xong ví Xu, hãy bấm "🔄 Tải lại ví Xu" nhé.';
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <span>🪙 <strong>${accName}</strong> · ${profileLoading ? '⏳ Đang đồng bộ ví Xu từ đám mây...' : errHint}</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-read" id="btn-coin-resync" ${profileLoading ? 'disabled' : ''} style="padding:7px 14px;font-size:0.85rem;">${profileLoading ? '⏳ Đang tải ví Xu...' : '🔄 Tải lại ví Xu'}</button>
          <a class="btn-wp-secondary" href="cua-hang-sung-cong.html" style="padding:7px 12px;font-size:0.84rem;">🎁 Phòng Nuôi Công 3D</a>
        </div>
      </div>
    `;
    const resyncBtn = document.getElementById('btn-coin-resync');
    if (resyncBtn) {
      resyncBtn.addEventListener('click', async () => {
        try {
          await loadOrCreateProfile(currentUser);
        } catch (e) {}
        renderClaimBar();
      });
    }
    return;
  }

  const validChapter = Boolean(activeSlug && activeChId > 0);
  const key = validChapter ? `${activeSlug}::${activeChId}` : '';
  const todayKey = 'daily::' + new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const claimedList = (currentProfile && Array.isArray(currentProfile.claimedChapters))
    ? currentProfile.claimedChapters
    : [];
  const claimed = Boolean(validChapter && claimedList.includes(key));
  const checkedInToday = claimedList.includes(todayKey);
  const coins = isOwnerUser() ? '∞ Xu' : ((currentProfile ? (currentProfile.coins || 0) : 0) + ' Xu');
  const rName = esc(currentProfile ? currentProfile.readerName : 'Bạn');

  box.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div>🪙 <strong>${rName}</strong> · Ví hiện có: <strong style="color:#c23b6e;">${coins}</strong></div>
        ${claimed
          ? '<div style="font-size:0.78rem;color:#15803d;margin-top:3px;font-weight:700;">🎉 Chuyển sang chương tiếp theo để cày thêm +10 Xu nhé!</div>'
          : '<div id="scd-read-hint" style="font-size:0.78rem;color:#9333ea;margin-top:3px;font-weight:700;">⏱️ Đang kiểm tra tiến độ đọc chương...</div>'}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        ${claimed
          ? '<span class="badge badge-done">✅ Đã nhận +10 Xu chương này</span>'
          : '<button type="button" class="btn-read" id="btn-claim-chapter" disabled style="padding:7px 14px;font-size:0.85rem;">🔒 Đọc hết chương nhận +10 Xu</button>'}
        ${checkedInToday
          ? '<span class="badge" style="background:#f3e8ff;color:#6b21a8;border:1px solid #d8b4fe;">📅 Đã điểm danh</span>'
          : '<button type="button" class="btn-wp-secondary" id="btn-reader-checkin" style="padding:7px 12px;font-size:0.84rem;">📅 Điểm danh (+10 Xu)</button>'}
        <a class="btn-wp-secondary" href="cua-hang-sung-cong.html" style="padding:7px 12px;font-size:0.84rem;">🎁 Phòng Nuôi Công 3D</a>
      </div>
    </div>
  `;

  updateScrollProgress();

  const checkinBtn = document.getElementById('btn-reader-checkin');
  if (checkinBtn) {
    checkinBtn.addEventListener('click', async () => {
      if (!currentUser || !currentProfile) return;
      checkinBtn.disabled = true;
      checkinBtn.textContent = '⏳ Đang điểm danh...';
      try {
        const userRef = doc(db, 'users', currentUser.uid);
        const freshSnap = await getDoc(userRef);
        const base = freshSnap.exists() ? freshSnap.data() : currentProfile;
        const prevClaimed = Array.isArray(base.claimedChapters) ? base.claimedChapters : [];
        if (prevClaimed.includes(todayKey)) {
          currentProfile = base;
          renderClaimBar();
          return;
        }
        const nextClaimed = appendClaimedTokens(prevClaimed, todayKey, 2000);
        const nextCoins = (Number(base.coins) || 0) + 10;
        await updateDoc(userRef, {
          coins: nextCoins,
          claimedChapters: nextClaimed,
          updatedAt: serverTimestamp()
        });
        currentProfile = { ...base, coins: nextCoins, claimedChapters: nextClaimed };
        cloudProfileSynced = true;
        saveCachedProfile(currentProfile, currentUser.uid);
        renderClaimBar();
      } catch (err) {
        checkinBtn.disabled = false;
        checkinBtn.textContent = '📅 Điểm danh (+10 Xu)';
        alert('Không điểm danh được: ' + (err.code || err.message));
      }
    });
  }

  const claimBtn = document.getElementById('btn-claim-chapter');
  if (claimBtn) {
    claimBtn.addEventListener('click', async () => {
      if (!currentUser || !currentProfile || !validChapter) return;
      updateScrollProgress();
      if (!isReadingVerified()) {
        updateClaimButtonState();
        return;
      }
      claimBtn.disabled = true;
      claimBtn.textContent = '⏳ Đang cộng +10 Xu...';
      try {
        // Re-fetch fresh profile to avoid overwriting coins spent/claimed in another tab
        const userRef = doc(db, 'users', currentUser.uid);
        const freshSnap = await getDoc(userRef);
        const base = freshSnap.exists() ? freshSnap.data() : currentProfile;
        const prevClaimed = Array.isArray(base.claimedChapters) ? base.claimedChapters : [];

        if (prevClaimed.includes(key)) {
          currentProfile = base;
          renderClaimBar();
          return;
        }

        // Remove any legacy ":0" bug entry while keeping up to 2000 items & preserving pinned tokens
        const nextClaimed = appendClaimedTokens(prevClaimed, key, 2000);
        const nextCoins = (Number(base.coins) || 0) + 10;

        await updateDoc(userRef, {
          coins: nextCoins,
          claimedChapters: nextClaimed,
          updatedAt: serverTimestamp()
        });
        currentProfile = {
          ...base,
          coins: nextCoins,
          claimedChapters: nextClaimed
        };
        cloudProfileSynced = true;
        saveCachedProfile(currentProfile, currentUser.uid);
        renderClaimBar();
      } catch (err) {
        claimBtn.disabled = false;
        claimBtn.textContent = '✨ Nhận ngay +10 Xu chương này!';
        alert('Chưa cộng được Xu, vui lòng tải lại trang hoặc thử lại: ' + (err.code || err.message));
      }
    });
  }
}

onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    try { await loadOrCreateProfile(user); } catch (e) { console.error('[SCDCoins]', e); }
  } else {
    currentProfile = null;
    profileLoading = false;
    cloudProfileSynced = false;
  }
  renderClaimBar();
  window.dispatchEvent(new CustomEvent('scd-wallet-updated', {
    detail: { loggedIn: Boolean(currentUser), coins: currentProfile ? (currentProfile.coins || 0) : 0 }
  }));
});

window.addEventListener('online', async () => {
  if (currentUser && !cloudProfileSynced) {
    try { await loadOrCreateProfile(currentUser); renderClaimBar(); } catch (e) {}
  }
});
document.addEventListener('visibilitychange', async () => {
  if (!document.hidden && currentUser && (!currentProfile || !cloudProfileSynced)) {
    try { await loadOrCreateProfile(currentUser); renderClaimBar(); } catch (e) {}
  }
});

function countClaimedChaptersForStory(list, slug) {
  if (!slug || !Array.isArray(list)) return 0;
  const prefix = `${slug}::`;
  let count = 0;
  for (const item of list) {
    if (typeof item === 'string' && item.startsWith(prefix)) count++;
  }
  return count;
}

function getLocalVisitedCount(slug) {
  try {
    const all = JSON.parse(localStorage.getItem('scd_visited_chapters') || '{}');
    return Array.isArray(all[slug]) ? all[slug].length : 0;
  } catch (e) {
    return 0;
  }
}

function getRequiredChaptersForReview(totalChapters) {
  const total = Math.max(1, Number(totalChapters) || 1);
  if (total <= 3) return 1;
  if (total <= 8) return 2;
  return 3;
}

window.SCDCoins = {
  setChapter(slug, chId, unlocked = true) {
    const nextSlug = String(slug || '');
    const nextChId = Number(chId) || 0;
    const nextUnlocked = Boolean(unlocked);
    const sameChapter = (nextSlug === activeSlug && nextChId === activeChId);
    const wasLocked = !activeUnlocked;

    activeSlug = nextSlug;
    activeChId = nextChId;
    activeUnlocked = nextUnlocked;

    if (!sameChapter || (wasLocked && nextUnlocked)) {
      startReadingTracker();
    } else {
      requiredSeconds = computeRequiredSeconds();
      updateScrollProgress();
    }
    renderClaimBar();
  },

  isLoggedIn() {
    return Boolean(currentUser && currentProfile);
  },

  getProfileSummary() {
    return {
      loggedIn: Boolean(currentUser && currentProfile),
      readerName: currentProfile ? (currentProfile.readerName || '') : '',
      coins: currentProfile ? (Number(currentProfile.coins) || 0) : 0
    };
  },

  promptLogin() {
    return triggerGoogleSignIn();
  },

  hasClaimedComment(slug, chId) {
    if (!currentProfile || !Array.isArray(currentProfile.claimedChapters)) return false;
    return currentProfile.claimedChapters.includes(`cmt::${slug}::${Number(chId) || 0}`);
  },

  getReviewEligibility(slug, totalChapters = 1) {
    const reqCh = getRequiredChaptersForReview(totalChapters);
    if (!currentUser || !currentProfile) {
      return {
        loggedIn: false,
        alreadyReviewed: false,
        readCount: getLocalVisitedCount(slug),
        requiredChapters: reqCh,
        canClaimReward: false
      };
    }
    const list = Array.isArray(currentProfile.claimedChapters) ? currentProfile.claimedChapters : [];
    const alreadyReviewed = list.includes(`rev::${slug}`);
    const claimedRead = countClaimedChaptersForStory(list, slug);
    const visitedRead = getLocalVisitedCount(slug);
    const readCount = Math.max(claimedRead, isReadingVerified() && slug === activeSlug ? 1 : 0, Math.min(visitedRead, claimedRead + 1));
    return {
      loggedIn: true,
      alreadyReviewed,
      readCount: claimedRead,
      visitedCount: visitedRead,
      effectiveRead: Math.max(claimedRead, (slug === activeSlug && isReadingVerified()) ? 1 : 0),
      requiredChapters: reqCh,
      canClaimReward: !alreadyReviewed && Math.max(claimedRead, (slug === activeSlug && isReadingVerified()) ? 1 : 0) >= reqCh
    };
  },

  async awardCommentBonus(slug, chId) {
    if (!currentUser || !currentProfile || !slug) {
      return { awarded: false, reason: 'not_logged_in' };
    }
    const token = `cmt::${slug}::${Number(chId) || 0}`;
    const todayPrefix = 'cmtd::' + new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10) + '::';
    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(userRef);
      const base = snap.exists() ? snap.data() : currentProfile;
      const list = Array.isArray(base.claimedChapters) ? base.claimedChapters : [];
      if (list.includes(token)) {
        currentProfile = base;
        renderClaimBar();
        return { awarded: false, reason: 'already_claimed_chapter' };
      }
      const todayCount = list.filter(x => typeof x === 'string' && x.startsWith(todayPrefix)).length;
      if (todayCount >= 15) {
        return { awarded: false, reason: 'daily_cap_reached' };
      }
      const nextList = appendClaimedTokens(list, [token, `${todayPrefix}${todayCount + 1}`], 2000);
      const nextCoins = (Number(base.coins) || 0) + 3;
      await updateDoc(userRef, {
        coins: nextCoins,
        claimedChapters: nextList,
        updatedAt: serverTimestamp()
      });
      currentProfile = { ...base, coins: nextCoins, claimedChapters: nextList };
      cloudProfileSynced = true;
      saveCachedProfile(currentProfile, currentUser.uid);
      renderClaimBar();
      window.dispatchEvent(new CustomEvent('scd-wallet-updated', { detail: { loggedIn: true, coins: nextCoins } }));
      return { awarded: true, coinsAdded: 3, totalCoins: nextCoins };
    } catch (err) {
      console.error('[SCDCoins] Comment bonus error:', err);
      return { awarded: false, reason: 'error', message: err.code || err.message };
    }
  },

  async awardStoryReviewBonus(slug, totalChapters = 1) {
    if (!currentUser || !currentProfile || !slug) {
      return { awarded: false, reason: 'not_logged_in' };
    }
    const token = `rev::${slug}`;
    const reqCh = getRequiredChaptersForReview(totalChapters);
    try {
      const userRef = doc(db, 'users', currentUser.uid);
      const snap = await getDoc(userRef);
      const base = snap.exists() ? snap.data() : currentProfile;
      const list = Array.isArray(base.claimedChapters) ? base.claimedChapters : [];
      if (list.includes(token)) {
        currentProfile = base;
        renderClaimBar();
        return { awarded: false, reason: 'already_reviewed' };
      }
      const claimedRead = countClaimedChaptersForStory(list, slug);
      const effRead = Math.max(claimedRead, (slug === activeSlug && isReadingVerified()) ? 1 : 0);
      if (effRead < reqCh) {
        return { awarded: false, reason: 'insufficient_chapters', readCount: effRead, requiredChapters: reqCh };
      }
      const nextList = appendClaimedTokens(list, token, 2000);
      const nextCoins = (Number(base.coins) || 0) + 100;
      await updateDoc(userRef, {
        coins: nextCoins,
        claimedChapters: nextList,
        updatedAt: serverTimestamp()
      });
      currentProfile = { ...base, coins: nextCoins, claimedChapters: nextList };
      cloudProfileSynced = true;
      saveCachedProfile(currentProfile, currentUser.uid);
      renderClaimBar();
      window.dispatchEvent(new CustomEvent('scd-wallet-updated', { detail: { loggedIn: true, coins: nextCoins } }));
      return { awarded: true, coinsAdded: 100, totalCoins: nextCoins };
    } catch (err) {
      console.error('[SCDCoins] Review bonus error:', err);
      return { awarded: false, reason: 'error', message: err.code || err.message };
    }
  }
};

// Auto-sync if read.html already rendered the initial chapter before this module finished loading!
if (window.__scdPendingCoinCtx) {
  const ctx = window.__scdPendingCoinCtx;
  window.SCDCoins.setChapter(ctx.slug, ctx.chId, ctx.unlocked);
}
