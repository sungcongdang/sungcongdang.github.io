/* =========================================================
   SỦNG CÔNG ĐẢNG – READER COINS & CHAPTER REWARD WALLET
   Uses Firebase Auth (Google Sign-In) + Cloud Firestore /users/{uid}
   ========================================================= */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getFirestore, doc, getDoc, setDoc, updateDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';

const FIREBASE_CONFIG = window.SCD_FIREBASE_CONFIG || {
  apiKey: 'AIzaSyCPp57c4DvJqmCnJTqHj5a_9xrrjZSVcWI',
  authDomain: 'sung-cong-dang-web.firebaseapp.com',
  projectId: 'sung-cong-dang-web',
  messagingSenderId: '534678048350'
};

const app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
const db = getFirestore(app);
const auth = getAuth(app);

let currentUser = null;
let currentProfile = null;
let activeSlug = '';
let activeChId = 0;

// Anti-cheat reading verification state
let requiredSeconds = 30;
let activeReadSeconds = 0;
let maxScrollRatio = 0;
let scrollSteps = 0;
let readTimer = null;

function computeRequiredSeconds() {
  const body = document.getElementById('chapter-body') || document.querySelector('.reader-content') || document.body;
  const text = (body && body.innerText) ? body.innerText.trim() : '';
  const words = text ? text.split(/\s+/).length : 600;
  // Minimum 25s, scales with length (~30 words/sec fast-reading ceiling), max 60s
  return Math.min(60, Math.max(25, Math.round(words / 30)));
}

function isScrollVerified() {
  const docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const winH = window.innerHeight || 800;
  if (docH <= winH + 120) return true; // very short chapter fits on one screen
  return maxScrollRatio >= 0.82 && scrollSteps >= 3;
}

function isReadingVerified() {
  return activeReadSeconds >= requiredSeconds && isScrollVerified();
}

function updateScrollProgress() {
  const docH = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  const winH = window.innerHeight || 800;
  const denom = Math.max(1, docH - winH);
  const ratio = Math.min(1, (window.scrollY || 0) / denom);
  if (ratio > maxScrollRatio + 0.03) {
    scrollSteps++;
    maxScrollRatio = ratio;
  } else if (ratio > maxScrollRatio) {
    maxScrollRatio = ratio;
  }
  updateClaimButtonState();
}

function updateClaimButtonState() {
  const btn = document.getElementById('btn-claim-chapter');
  const hint = document.getElementById('scd-read-hint');
  if (!btn || !hint) return;
  const timeOk = activeReadSeconds >= requiredSeconds;
  const scrollOk = isScrollVerified();
  if (timeOk && scrollOk) {
    btn.disabled = false;
    btn.textContent = '✨ Hoàn thành chương (+10 Xu)';
    hint.textContent = '✅ Đã xác nhận đọc xong chương!';
    hint.style.color = '#15803d';
  } else {
    btn.disabled = true;
    const rem = Math.max(0, requiredSeconds - activeReadSeconds);
    const parts = [];
    if (!timeOk) parts.push(`⏱️ Đọc thêm ${rem}s`);
    if (!scrollOk) parts.push(`📜 Lướt tới cuối chương (${Math.round(maxScrollRatio * 100)}%)`);
    btn.textContent = '🔒 Đọc xong mới nhận +10 Xu';
    hint.textContent = parts.join(' · ');
    hint.style.color = '#9333ea';
  }
}

function startAntiCheatTracker() {
  if (readTimer) clearInterval(readTimer);
  activeReadSeconds = 0;
  maxScrollRatio = 0;
  scrollSteps = 0;
  // Delay slightly so chapter text finishes rendering
  setTimeout(() => {
    requiredSeconds = computeRequiredSeconds();
    updateScrollProgress();
  }, 300);
  readTimer = setInterval(() => {
    if (document.visibilityState === 'visible') {
      activeReadSeconds++;
      updateClaimButtonState();
    }
  }, 1000);
}

window.addEventListener('scroll', updateScrollProgress, { passive: true });

function defaultProfile(user) {
  return {
    readerName: (user && user.displayName ? user.displayName : 'Độc giả Sủng Công').slice(0, 40),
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
  const snap = await getDoc(ref);
  if (snap.exists()) {
    currentProfile = snap.data();
  } else {
    const init = defaultProfile(user);
    await setDoc(ref, init);
    currentProfile = { ...init, claimedChapters: [] };
  }
  return currentProfile;
}

function renderClaimBar() {
  const box = document.getElementById('scd-coin-bar');
  if (!box) return;
  if (!currentUser) {
    box.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
        <span>🪙 <strong>Tích Xu cày truyện:</strong> Đăng nhập Gmail để nhận <strong>+10 Xu</strong> mỗi chương và mua quà tặng bé Công của riêng bạn!</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn-read" id="btn-coin-login" style="padding:7px 14px;font-size:0.85rem;">🔑 Đăng nhập Gmail (+20 Xu)</button>
          <a class="btn-wp-secondary" href="cua-hang-sung-cong.html" style="padding:7px 12px;font-size:0.84rem;">🎁 Cửa hàng tặng Công</a>
        </div>
      </div>
    `;
    const loginBtn = document.getElementById('btn-coin-login');
    if (loginBtn) {
      loginBtn.addEventListener('click', async () => {
        try {
          await signInWithPopup(auth, new GoogleAuthProvider());
        } catch (err) {
          alert('Không mở được đăng nhập Google: ' + (err.code || err.message));
        }
      });
    }
    return;
  }

  const key = `${activeSlug}::${activeChId}`;
  const claimed = currentProfile && Array.isArray(currentProfile.claimedChapters) && currentProfile.claimedChapters.includes(key);
  const coins = currentProfile ? (currentProfile.coins || 0) : 0;

  box.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">
      <div>
        <div>🪙 <strong>${currentProfile ? currentProfile.readerName : 'Bạn'}</strong> · Ví hiện có: <strong style="color:#c23b6e;">${coins} Xu</strong></div>
        ${claimed ? '' : '<div id="scd-read-hint" style="font-size:0.78rem;color:#9333ea;margin-top:3px;font-weight:700;">⏱️ Đang kiểm tra tốc độ đọc & lướt trang...</div>'}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        ${claimed
          ? '<span class="badge badge-done">✅ Đã nhận +10 Xu chương này</span>'
          : '<button type="button" class="btn-read" id="btn-claim-chapter" disabled style="padding:7px 14px;font-size:0.85rem;">🔒 Đọc xong mới nhận +10 Xu</button>'}
        <a class="btn-wp-secondary" href="cua-hang-sung-cong.html" style="padding:7px 12px;font-size:0.84rem;">🎁 Phòng Nuôi Công 3D</a>
      </div>
    </div>
  `;

  updateClaimButtonState();

  const claimBtn = document.getElementById('btn-claim-chapter');
  if (claimBtn) {
    claimBtn.addEventListener('click', async () => {
      if (!currentUser || !currentProfile) return;
      if (!isReadingVerified()) {
        updateClaimButtonState();
        return;
      }
      claimBtn.disabled = true;
      claimBtn.textContent = 'Đang cộng Xu...';
      try {
        const nextClaimed = [...(currentProfile.claimedChapters || []), key].slice(-2000);
        const nextCoins = (currentProfile.coins || 0) + 10;
        await updateDoc(doc(db, 'users', currentUser.uid), {
          coins: nextCoins,
          claimedChapters: nextClaimed,
          updatedAt: serverTimestamp()
        });
        currentProfile.coins = nextCoins;
        currentProfile.claimedChapters = nextClaimed;
        renderClaimBar();
      } catch (err) {
        claimBtn.disabled = false;
        claimBtn.textContent = '✨ Hoàn thành chương (+10 Xu)';
        alert('Chưa cộng được Xu (có thể chưa bật Rules /users trên Firebase): ' + (err.code || err.message));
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
  }
  renderClaimBar();
});

window.SCDCoins = {
  setChapter(slug, chId) {
    activeSlug = String(slug || '');
    activeChId = Number(chId) || 0;
    startAntiCheatTracker();
    renderClaimBar();
  }
};
