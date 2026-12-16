/* =========================================================
   SỦNG CÔNG ĐẢNG – REAL-TIME CHAPTER REACTIONS, COMMENTS (+3 XU)
   & ANTI-SPAM STORY REVIEWS (+100 XU)
   Powered by Google Cloud Firestore
   ========================================================= */
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  increment,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';

const FIREBASE_CONFIG = window.SCD_FIREBASE_CONFIG || {
  apiKey: 'AIzaSyCPp57c4DvJqmCnJTqHj5a_9xrrjZSVcWI',
  authDomain: 'sung-cong-dang-web.firebaseapp.com',
  projectId: 'sung-cong-dang-web',
  messagingSenderId: '534678048350'
};

const OWNER_EMAIL = 'anhnv.131013@gmail.com';
const NOTIFY_WEBHOOK_URL = window.SCD_NOTIFY_WEBHOOK_URL || '';
const PROFILE_KEY = 'scd_commenter_profile_v1';
const LIKED_CMT_KEY = 'scd_liked_comments_v1';
const REACTED_CH_KEY = 'scd_reacted_chapters_v1';

const AVATARS = ['🌸', '🦋', '🐱', '🐰', '🦊', '👑', '🍰', '✨'];
const QUICK_EMOJIS = ['❤️', '🥰', '😭', '🔥', '😂', '🥺', '💐', '👏'];
const REACTIONS = [
  { key: 'heart', emoji: '❤️', label: 'Thả tim' },
  { key: 'flutter', emoji: '🥰', label: 'Quắn quéo' },
  { key: 'fire', emoji: '🔥', label: 'Cháy quá' },
  { key: 'cry', emoji: '😭', label: 'Khóc lụt' },
  { key: 'laugh', emoji: '😂', label: 'Cười xỉu' }
];

const REVIEW_TAGS = [
  '#GuCôngĐỉnhChóp',
  '#ThụSiTìnhCưngCông',
  '#BảnEditMượtMà',
  '#CốtTruyệnCuốn',
  '#ĐọcQuắnQuéо',
  '#ĐángCàyĐiCàyLại'
];

// Prefix marker stored inside chapterTitle so we stay 100% compatible with strict Firestore Comment schema
const REVIEW_TITLE_PREFIX = '🌟 REVIEW';

let app = null;
let db = null;
let auth = null;
let isConfigured = Boolean(FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith('__'));

if (isConfigured) {
  try {
    app = getApps().length ? getApp() : initializeApp(FIREBASE_CONFIG);
    db = getFirestore(app);
  } catch (err) {
    console.error('[SCDComments] Firebase init error:', err);
    isConfigured = false;
  }
}

let currentSlug = '';
let currentChId = 1;
let currentChTitle = '';
let currentStoryTitle = '';
let currentTotalChapters = 1;
let activeTab = 'chapter'; // 'chapter' | 'reviews' | 'story'
let replyTarget = null;
let currentUser = null;
let unsubComments = null;
let unsubInlineComments = null;
let unsubReactions = null;
let lastPostTs = 0;
let selectedStars = 5;
let selectedReviewTags = new Set(['#GuCôngĐỉnhChóp', '#ThụSiTìnhCưngCông']);

// Wattpad-style Inline Paragraph Comments state
let currentChapterDocs = [];
let activeParaIndex = null;
let inlineReplyTarget = null;
let chapterClickBound = false;

let savedProfile = { name: '', avatar: '🌸' };
try {
  Object.assign(savedProfile, JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'));
  if (!AVATARS.includes(savedProfile.avatar)) savedProfile.avatar = '🌸';
} catch (e) {}

function getLocalMap(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
}
function setLocalMap(key, obj) {
  try { localStorage.setItem(key, JSON.stringify(obj)); } catch (e) {}
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRelTime(ts) {
  if (!ts) return 'Vừa xong';
  const ms = typeof ts.toMillis === 'function' ? ts.toMillis() : (ts.seconds ? ts.seconds * 1000 : Date.now());
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)} ngày trước`;
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function isVerifiedOwner() {
  return Boolean(currentUser && currentUser.email && currentUser.email.toLowerCase() === OWNER_EMAIL);
}

function isReviewDoc(docItem) {
  if (!docItem) return false;
  const ct = String(docItem.chapterTitle || '');
  return (Number(docItem.chapterId) === 0 && ct.startsWith('🌟')) || ct.startsWith(REVIEW_TITLE_PREFIX);
}

function getParagraphIndex(docItem) {
  if (!docItem) return null;
  const ct = String(docItem.chapterTitle || '');
  const m = ct.match(/^¶(\d+)\|/);
  return m ? parseInt(m[1], 10) : null;
}

function getCleanChapterTitle(docItem) {
  if (!docItem) return '';
  return String(docItem.chapterTitle || '').replace(/^¶\d+\|\s*/, '');
}

function getParagraphEl(pIdx) {
  const contentEl = document.getElementById('chapter-content');
  if (!contentEl) return null;
  return contentEl.querySelector(`p[data-pidx="${pIdx}"]`);
}

function getParagraphRawText(pIdx) {
  const pEl = getParagraphEl(pIdx);
  if (!pEl) return '';
  const clone = pEl.cloneNode(true);
  clone.querySelectorAll('.para-cmt-btn').forEach(b => b.remove());
  return (clone.textContent || '').trim();
}

/* =========================================================
   ANTI-SPAM & QUALITY VALIDATORS (Comments +3 Xu & Reviews +100 Xu)
   ========================================================= */
const VN_VOWEL_RE = /[aàảãáạăằẳẵắặâầẩẫấậeèẻẽéẹêềểễếệiìỉĩíịoòỏõóọôồổỗốộơờởỡớợuùủũúụưừửữứựyỳỷỹýỵ]/i;

function extractMeaningfulWords(text) {
  const cleaned = String(text || '')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter(w => w.length >= 1);
}

function hasKeyboardSmashOrRepeatChar(text) {
  // e.g. "aaaaaaaaa", "11111111", "asdfghjkl", "qwertyuiop"
  if (/(.)\1{5,}/u.test(text)) return true;
  if (/(asdf|qwer|zxcv|hjkl|jkl;|123456|09876)/i.test(text)) return true;
  return false;
}

function validateMeaningfulComment(text) {
  const raw = String(text || '').trim();
  if (raw.length < 12) return { ok: false, reason: 'short' };
  if (hasKeyboardSmashOrRepeatChar(raw)) return { ok: false, reason: 'smash' };
  const words = extractMeaningfulWords(raw);
  if (words.length < 4) return { ok: false, reason: 'few_words' };
  const vowelWords = words.filter(w => VN_VOWEL_RE.test(w));
  if (vowelWords.length < 3) return { ok: false, reason: 'gibberish' };
  const unique = new Set(words.map(w => w.toLowerCase()));
  if (unique.size < 3) return { ok: false, reason: 'repeat' };
  return { ok: true, wordCount: words.length };
}

function checkCopiedFromChapter(reviewText) {
  const chEl = document.getElementById('chapter-content');
  if (!chEl) return false;
  const chNorm = (chEl.innerText || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (chNorm.length < 80) return false;

  const revNorm = String(reviewText || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (revNorm.length < 50) return false;

  // Check sliding 55-char chunks from the review against chapter body
  const step = Math.max(20, Math.floor(revNorm.length / 6));
  for (let i = 0; i + 55 <= revNorm.length; i += step) {
    const slice = revNorm.slice(i, i + 55).trim();
    if (slice.length >= 48 && chNorm.includes(slice)) {
      return true;
    }
  }
  return false;
}

function evaluateReviewQuality(partChar, partFeel) {
  const cText = String(partChar || '').trim();
  const fText = String(partFeel || '').trim();
  const combined = (cText + ' ' + fText).trim();
  const words = extractMeaningfulWords(combined);
  const wordCount = words.length;
  const minWords = 80;

  const cWords = extractMeaningfulWords(cText).length;
  const fWords = extractMeaningfulWords(fText).length;

  if (wordCount === 0) {
    return {
      ok: false,
      wordCount: 0,
      minWords,
      pct: 0,
      reason: 'Hãy chia sẻ ấn tượng về nhân vật (Công/Thụ) và cảm nhận bộ truyện (tối thiểu 80 từ) để nhận +100 Xu nhé!'
    };
  }

  if (hasKeyboardSmashOrRepeatChar(combined)) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: '⚠️ Phát hiện chuỗi ký tự lặp hoặc gõ phím ngẫu nhiên (như "aaaaaa", "asdf..."). Bạn viết câu chữ tự nhiên nhé!'
    };
  }

  // Check gibberish / non-Vietnamese consonant mash or excessively long fake tokens
  const longFakeWord = words.find(w => w.length > 14);
  const vowelWords = words.filter(w => VN_VOWEL_RE.test(w));
  if (longFakeWord || (wordCount >= 10 && vowelWords.length / wordCount < 0.72)) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: '⚠️ Phát hiện từ ngữ không rõ nghĩa tiếng Việt. Vui lòng viết cảm nhận thật bằng tiếng Việt có dấu nhé!'
    };
  }

  if (checkCopiedFromChapter(combined)) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: '🚫 Phát hiện đoạn văn chép trực tiếp từ nội dung chương truyện! Hãy viết cảm nhận bằng lời của riêng bạn nhé.'
    };
  }

  // Anti copy-paste repeat within the review itself
  const lowerWords = words.map(w => w.toLowerCase());
  const uniqueWords = new Set(lowerWords);
  const uniqueRatio = wordCount > 0 ? uniqueWords.size / wordCount : 1;
  if (wordCount >= 25 && uniqueRatio < 0.42) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: '⚠️ Nội dung bị lặp lại từ ngữ / câu văn quá nhiều. Hãy chia sẻ đa dạng chi tiết hơn nhé!'
    };
  }

  if (cWords < 25) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: `✍️ Mục 1 (Ấn tượng về Công / Thụ & tình tiết) cần ít nhất 25 từ (hiện có ${cWords} từ).`
    };
  }

  if (fWords < 25) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(95, Math.round((wordCount / minWords) * 100)),
      reason: `✍️ Mục 2 (Đánh giá chung & đề cử) cần ít nhất 25 từ (hiện có ${fWords} từ).`
    };
  }

  if (wordCount < minWords) {
    return {
      ok: false,
      wordCount,
      minWords,
      pct: Math.min(98, Math.round((wordCount / minWords) * 100)),
      reason: `📝 Cần viết thêm ${minWords - wordCount} từ nữa (hiện đạt ${wordCount}/${minWords} từ) để mở khóa thưởng +100 Xu!`
    };
  }

  return {
    ok: true,
    wordCount,
    minWords,
    pct: 100,
    reason: `✅ Bài Review đạt chuẩn chất lượng (${wordCount} từ, từ vựng phong phú) — sẵn sàng đăng & nhận +100 Xu!`
  };
}

function updateCommentRewardHint() {
  const hintEl = document.getElementById('cmt-coin-hint');
  const submitBtn = document.getElementById('btn-submit-cmt');
  const revOpenBtn = document.getElementById('btn-open-review-modal');
  const topRevBtn = document.getElementById('btn-header-review');

  const coinsApi = window.SCDCoins;
  const summary = coinsApi ? coinsApi.getProfileSummary() : { loggedIn: false };
  const claimedCmt = coinsApi ? coinsApi.hasClaimedComment(currentSlug, currentChId) : false;
  const revElig = coinsApi ? coinsApi.getReviewEligibility(currentSlug, currentTotalChapters) : { alreadyReviewed: false };

  if (submitBtn) {
    submitBtn.textContent = (!summary.loggedIn || !claimedCmt)
      ? 'Gửi bình luận (+3 Xu) ✨'
      : 'Gửi bình luận ✨';
  }

  if (hintEl) {
    if (!summary.loggedIn) {
      hintEl.innerHTML = '🪙 <em>Mẹo: Đăng nhập Gmail ở thanh Tích Xu phía trên để nhận <strong>+3 Xu</strong> khi bình luận chương và <strong>+100 Xu</strong> khi viết Review bộ truyện!</em>';
    } else if (claimedCmt) {
      hintEl.innerHTML = '✅ <em>Bạn đã nhận +3 Xu bình luận ở chương này rồi — vẫn thoải mái tám chuyện tiếp nhé!</em>';
    } else {
      hintEl.innerHTML = '🪙 <em>Bình luận cảm nhận tử tế (từ 4 từ trở lên) nhận ngay <strong>+3 Xu</strong> cho chương này!</em>';
    }
  }

  const revBtnLabel = revElig.alreadyReviewed
    ? '🌟 Viết thêm Review (Đã nhận +100 Xu)'
    : '🌟 Viết Review (+100 Xu)';
  if (revOpenBtn) revOpenBtn.textContent = revBtnLabel;
  if (topRevBtn) topRevBtn.textContent = revBtnLabel;
}

window.addEventListener('scd-wallet-updated', () => {
  updateCommentRewardHint();
  syncReviewModalEligibility();
});

function syncReviewModalEligibility() {
  const box = document.getElementById('rev-elig-banner');
  const submitBtn = document.getElementById('btn-submit-review');
  if (!box) return;

  const coinsApi = window.SCDCoins;
  const elig = coinsApi
    ? coinsApi.getReviewEligibility(currentSlug, currentTotalChapters)
    : { loggedIn: false, alreadyReviewed: false, effectiveRead: 0, requiredChapters: 1, canClaimReward: false };

  if (!elig.loggedIn) {
    box.className = 'rev-elig-banner warn';
    box.innerHTML = `
      <div>🔑 <strong>Chưa đăng nhập Gmail:</strong> Bạn hãy đăng nhập để hệ thống cộng thẳng <strong>+100 Xu</strong> vào ví Nuôi Công sau khi đăng Review nhé!</div>
      <button type="button" class="btn-read" id="btn-rev-login" style="padding:6px 13px;font-size:0.82rem;margin-top:6px;">🔑 Đăng nhập Gmail ngay</button>
    `;
    const lBtn = document.getElementById('btn-rev-login');
    if (lBtn && coinsApi) lBtn.addEventListener('click', () => coinsApi.promptLogin());
  } else if (elig.alreadyReviewed) {
    box.className = 'rev-elig-banner ok';
    box.innerHTML = `✅ Bạn đã nhận <strong>+100 Xu</strong> thưởng Review cho bộ truyện này rồi! Nếu muốn chia sẻ thêm cảm nhận mới, bạn vẫn có thể đăng tiếp nhé.`;
  } else if (!elig.canClaimReward) {
    box.className = 'rev-elig-banner warn';
    box.innerHTML = `
      📚 <strong>Điều kiện chống spam Review:</strong> Bạn cần đọc hoàn thành (nhận Xu đọc) ít nhất <strong>${elig.requiredChapters} chương</strong> của bộ này mới mở khóa thưởng <strong>+100 Xu</strong> (hiện bạn đã hoàn thành <strong>${elig.effectiveRead}/${elig.requiredChapters} chương</strong>). Hãy đọc đủ chương rồi quay lại gửi Review ẵm trọn 100 Xu nhé!
    `;
  } else {
    box.className = 'rev-elig-banner ok';
    box.innerHTML = `🎉 <strong>Đủ điều kiện nhận +100 Xu!</strong> Bạn đã đọc ${elig.effectiveRead} chương bộ này — hãy viết bài Review thật tâm huyết (≥ 80 từ) để rinh ngay <strong>+100 Xu</strong> mua quà VIP tặng Công Bảo nhé!`;
  }

  if (submitBtn) {
    submitBtn.dataset.canReward = elig.canClaimReward ? '1' : '0';
  }
  refreshReviewQualityUI();
}

function refreshReviewQualityUI() {
  const cEl = document.getElementById('rev-part-char');
  const fEl = document.getElementById('rev-part-feel');
  const barFill = document.getElementById('rev-meter-fill');
  const meterText = document.getElementById('rev-meter-text');
  const submitBtn = document.getElementById('btn-submit-review');
  if (!cEl || !fEl || !barFill || !meterText || !submitBtn) return;

  const q = evaluateReviewQuality(cEl.value, fEl.value);
  barFill.style.width = q.pct + '%';
  barFill.style.background = q.ok
    ? 'linear-gradient(90deg, #16a34a, #10b981)'
    : 'linear-gradient(90deg, #ec4899, #a855f7)';
  meterText.textContent = q.reason;
  meterText.style.color = q.ok ? '#15803d' : '#9333ea';

  const coinsApi = window.SCDCoins;
  const elig = coinsApi ? coinsApi.getReviewEligibility(currentSlug, currentTotalChapters) : { loggedIn: false, alreadyReviewed: false, canClaimReward: false };

  if (!q.ok) {
    submitBtn.disabled = true;
    submitBtn.textContent = `🔒 Viết đủ chuẩn để đăng Review (${q.wordCount}/80 từ)`;
  } else if (elig.canClaimReward) {
    submitBtn.disabled = false;
    submitBtn.textContent = '🌟 Đăng Review & Nhận ngay +100 Xu!';
  } else if (elig.alreadyReviewed) {
    submitBtn.disabled = false;
    submitBtn.textContent = '🌟 Đăng thêm Review lên Thư viện';
  } else {
    // Not logged in or hasn't read enough chapters: block reward-hunting spam
    submitBtn.disabled = true;
    submitBtn.textContent = !elig.loggedIn
      ? '🔑 Đăng nhập Gmail ở trên để gửi Review (+100 Xu)'
      : `📚 Đọc đủ ${elig.requiredChapters} chương bộ này để mở khóa (+100 Xu)`;
  }
}

function syncOverlayBodyClass() {
  const revOpen = Boolean(document.querySelector('#scd-review-modal.open'));
  const paraOpen = Boolean(document.querySelector('#scd-para-drawer.open'));
  document.body.classList.toggle('scd-overlay-open', revOpen || paraOpen);
}

function openReviewModal() {
  const modal = document.getElementById('scd-review-modal');
  if (!modal) return;
  const titleSpan = document.getElementById('rev-modal-story-title');
  if (titleSpan) titleSpan.textContent = currentStoryTitle || currentSlug;

  const revName = document.getElementById('rev-author-name');
  if (revName && !revName.value.trim()) {
    const summary = window.SCDCoins ? window.SCDCoins.getProfileSummary() : null;
    revName.value = savedProfile.name || (summary && summary.readerName) || '';
  }

  syncReviewModalEligibility();
  modal.classList.add('open');
  syncOverlayBodyClass();
}

function closeReviewModal() {
  const modal = document.getElementById('scd-review-modal');
  if (modal) modal.classList.remove('open');
  syncOverlayBodyClass();
}

function mountContainers() {
  const host = document.getElementById('scd-social-root');
  if (!host || host.dataset.mounted === '1') return;
  host.dataset.mounted = '1';

  host.innerHTML = `
    <section class="reactions-box" aria-label="Thả cảm xúc chương">
      <div class="reactions-title" id="reactions-heading">✨ Thả cảm xúc cho chương này ✨</div>
      <div class="reactions-row" id="reactions-row">
        ${REACTIONS.map(r => `
          <button type="button" class="react-btn" data-react="${r.key}">
            <span>${r.emoji}</span>
            <span>${r.label}</span>
            <span class="react-count" id="rc-${r.key}">0</span>
          </button>
        `).join('')}
      </div>
    </section>

    <section class="comments-section" id="comments-section" aria-label="Bình luận & Review độc giả">
      <div class="comments-head">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <h3 class="comments-heading" style="margin:0;">💬 Bình luận &amp; Review <span id="cmt-count-badge" class="badge badge-local">0</span></h3>
          <button type="button" class="btn-review-cta" id="btn-open-review-modal">🌟 Viết Review (+100 Xu)</button>
        </div>
        <div class="comments-tabs">
          <button type="button" class="cmt-tab active" data-cmt-tab="chapter" id="tab-cmt-chapter">Chương này</button>
          <button type="button" class="cmt-tab" data-cmt-tab="reviews" id="tab-cmt-reviews">🌟 Review truyện</button>
          <button type="button" class="cmt-tab" data-cmt-tab="story" id="tab-cmt-story">Toàn bộ truyện</button>
          <button type="button" class="cmt-owner-btn" id="btn-owner-auth" title="Dành cho Chủ nhà quản trị bình luận">🔑 Chủ nhà</button>
        </div>
      </div>

      <form class="comment-form" id="cmt-form">
        <div class="cmt-reply-banner" id="cmt-reply-banner">
          <span id="cmt-reply-text">Đang trả lời...</span>
          <button type="button" class="cmt-act-btn" id="btn-cancel-reply">✕ Hủy</button>
        </div>
        <div class="cmt-form-top">
          <input type="text" class="cmt-name-input" id="cmt-name" maxlength="40" placeholder="Biệt danh của bạn (để trống = Độc giả Sủng Công)..." autocomplete="nickname">
          <div class="cmt-avatars" id="cmt-avatars" title="Chọn biểu tượng đại diện">
            ${AVATARS.map(a => `<button type="button" class="cmt-ava-btn ${a === savedProfile.avatar ? 'active' : ''}" data-ava="${a}">${a}</button>`).join('')}
          </div>
        </div>
        <textarea class="cmt-textarea" id="cmt-input" maxlength="1500" placeholder="Chia sẻ cảm nhận, quắn quéo hay tám chuyện cùng nhà edit về chương này nhé (+3 Xu)..."></textarea>
        <div id="cmt-coin-hint" style="font-size:0.79rem;color:#7e22ce;margin-top:5px;"></div>
        <div class="cmt-form-foot">
          <div class="cmt-quick-emojis" id="cmt-quick-emojis">
            ${QUICK_EMOJIS.map(e => `<button type="button" class="cmt-emo-chip" data-emo="${e}">${e}</button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn-wp-secondary" id="btn-foot-review" style="padding:8px 13px;font-size:0.83rem;">✍️ Review bộ này (+100 Xu)</button>
            <button type="submit" class="btn-read" id="btn-submit-cmt">Gửi bình luận (+3 Xu) ✨</button>
          </div>
        </div>
        <div class="cmt-status-msg" id="cmt-status-msg"></div>
      </form>

      <div class="comment-list" id="comment-list">
        <div class="cmt-empty">Đang tải bình luận...</div>
      </div>
    </section>

    <!-- Structured Anti-Spam Story Review Modal (+100 Xu) -->
    <div class="rev-modal-backdrop" id="scd-review-modal">
      <div class="rev-modal-box">
        <button type="button" class="rev-close-btn" id="btn-close-review-modal" title="Đóng">✕</button>
        <div class="rev-modal-head">
          <span class="rev-badge-pill">🌟 GÓC REVIEW ĐỀ CỬ · THƯỞNG NÓNG +100 XU</span>
          <h3 style="margin:6px 0 4px;font-size:1.18rem;color:#3b0764;">✍️ Viết Review: <span id="rev-modal-story-title">Bộ truyện</span></h3>
          <p style="margin:0;font-size:0.83rem;color:#6b21a8;line-height:1.5;">
            Bài Review có tâm giúp các đồng đạo Sủng Công tìm được truyện hợp gu và nhận ngay <strong>+100 Xu</strong> sắm quà VIP cho Công Bảo!
          </p>
        </div>

        <div id="rev-elig-banner" class="rev-elig-banner warn"></div>

        <form id="rev-form" style="display:flex;flex-direction:column;gap:11px;margin-top:10px;">
          <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:center;">
            <input type="text" class="cmt-name-input" id="rev-author-name" maxlength="40" placeholder="Bút danh người viết Review...">
            <div class="rev-stars" id="rev-stars" title="Chấm điểm độ ưng ý">
              ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rev-star-btn ${n <= 5 ? 'active' : ''}" data-star="${n}">★</button>`).join('')}
            </div>
          </div>

          <div>
            <div style="font-size:0.8rem;font-weight:800;color:#4c1d95;margin-bottom:5px;">🏷️ Điểm cộng nổi bật (chọn 1–4 tag):</div>
            <div class="rev-tag-list" id="rev-tag-list">
              ${REVIEW_TAGS.map(t => `<button type="button" class="rev-tag-chip ${selectedReviewTags.has(t) ? 'active' : ''}" data-rtag="${t}">${t}</button>`).join('')}
            </div>
          </div>

          <div>
            <label style="display:block;font-size:0.82rem;font-weight:800;color:#4c1d95;margin-bottom:4px;" for="rev-part-char">
              1️⃣ Ấn tượng về hình tượng Công / Thụ &amp; tình tiết đắt giá (tối thiểu 25 từ):
            </label>
            <textarea id="rev-part-char" class="cmt-textarea" style="min-height:84px;" maxlength="700" placeholder="VD: Tính cách anh Công ở bộ này đúng chuẩn mỹ cường / lạnh lùng nhưng cực kỳ cuốn ở điểm... Em Thụ si tình và chiều Công ra sao..."></textarea>
          </div>

          <div>
            <label style="display:block;font-size:0.82rem;font-weight:800;color:#4c1d95;margin-bottom:4px;" for="rev-part-feel">
              2️⃣ Cảm nhận chung về văn phong &amp; lời nhắn đề cử cho người đọc sau (tối thiểu 25 từ):
            </label>
            <textarea id="rev-part-feel" class="cmt-textarea" style="min-height:84px;" maxlength="700" placeholder="VD: Nhịp truyện mượt, độ ngọt / ngược vừa vặn ra sao, hợp với những ai mê gu nào, có lưu ý gì khi nhảy hố không..."></textarea>
          </div>

          <div class="rev-quality-box">
            <div class="rev-meter-track"><div class="rev-meter-fill" id="rev-meter-fill" style="width:0%;"></div></div>
            <div id="rev-meter-text" style="font-size:0.79rem;font-weight:700;margin-top:5px;color:#9333ea;"></div>
            <div style="font-size:0.73rem;color:#7e22ce;margin-top:4px;opacity:0.9;">
              🛡️ Hệ thống tự động lọc gõ phím vô nghĩa, lặp câu &amp; chép đoạn văn trong truyện. Review rác cố tình lách luật sẽ bị xóa!
            </div>
          </div>

          <div id="rev-status-msg" style="font-size:0.83rem;font-weight:700;color:#c23b6e;"></div>

          <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn-wp-secondary" id="btn-cancel-review">Đóng</button>
            <button type="submit" class="btn-read" id="btn-submit-review" disabled>🔒 Viết đủ 80 từ để đăng Review</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Wattpad-style Inline Paragraph Comments Drawer -->
    <div class="para-drawer-backdrop" id="scd-para-drawer">
      <aside class="para-drawer-panel" aria-label="Bình luận đoạn văn">
        <div class="para-drawer-head">
          <div>
            <span class="para-drawer-badge" id="para-drawer-badge">💬 Đoạn #1</span>
            <span style="font-size:0.78rem;color:#7e22ce;font-weight:700;margin-left:6px;" id="para-drawer-count">0 bình luận</span>
          </div>
          <button type="button" class="rev-close-btn" id="btn-close-para-drawer" style="position:static;" title="Đóng ngăn bình luận">✕</button>
        </div>

        <blockquote class="para-quote-box" id="para-drawer-quote"></blockquote>

        <div class="para-cmt-list" id="para-drawer-list">
          <div class="cmt-empty">Chưa có ai bình luận ở câu này — mở bát hú hét ngay thôi! 🌸</div>
        </div>

        <form class="para-cmt-form" id="para-cmt-form">
          <div class="cmt-reply-banner" id="para-reply-banner">
            <span id="para-reply-text">Đang trả lời...</span>
            <button type="button" class="cmt-act-btn" id="btn-cancel-para-reply">✕ Hủy</button>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            <input type="text" class="cmt-name-input" id="para-cmt-name" maxlength="40" placeholder="Biệt danh của bạn..." style="flex:1;padding:7px 11px;font-size:0.84rem;">
          </div>
          <div style="display:flex;gap:6px;margin-top:6px;">
            <textarea id="para-cmt-input" class="cmt-textarea" style="min-height:60px;flex:1;font-size:0.88rem;padding:8px 11px;" maxlength="1000" placeholder="Gào thét / thả cảm nhận ngay tại đoạn này (+3 Xu)..."></textarea>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:7px;flex-wrap:wrap;">
            <div class="cmt-quick-emojis" id="para-quick-emojis">
              ${['❤️', '🥰', '😭', '🔥', '😂', '👑'].map(e => `<button type="button" class="cmt-emo-chip" data-pemo="${e}">${e}</button>`).join('')}
            </div>
            <button type="submit" class="btn-read" id="btn-submit-para-cmt" style="padding:7px 14px;font-size:0.84rem;margin-left:auto;">Gửi (+3 Xu) ✨</button>
          </div>
          <div id="para-cmt-status" style="font-size:0.78rem;font-weight:700;color:#c23b6e;margin-top:5px;"></div>
        </form>
      </aside>
    </div>
  `;

  const nameInput = document.getElementById('cmt-name');
  const textInput = document.getElementById('cmt-input');
  nameInput.value = savedProfile.name || '';

  // Open/close review modal
  document.getElementById('btn-open-review-modal').addEventListener('click', openReviewModal);
  document.getElementById('btn-foot-review').addEventListener('click', openReviewModal);
  document.getElementById('btn-close-review-modal').addEventListener('click', closeReviewModal);
  document.getElementById('btn-cancel-review').addEventListener('click', closeReviewModal);
  document.getElementById('scd-review-modal').addEventListener('click', (e) => {
    if (e.target.id === 'scd-review-modal') closeReviewModal();
  });

  // Review stars & tags
  document.getElementById('rev-stars').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-star]');
    if (!btn) return;
    selectedStars = Number(btn.dataset.star) || 5;
    document.querySelectorAll('#rev-stars .rev-star-btn').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.star) <= selectedStars);
    });
  });

  document.getElementById('rev-tag-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rtag]');
    if (!btn) return;
    const tag = btn.dataset.rtag;
    if (selectedReviewTags.has(tag)) {
      if (selectedReviewTags.size > 1) selectedReviewTags.delete(tag);
    } else if (selectedReviewTags.size < 4) {
      selectedReviewTags.add(tag);
    }
    document.querySelectorAll('#rev-tag-list .rev-tag-chip').forEach(b => {
      b.classList.toggle('active', selectedReviewTags.has(b.dataset.rtag));
    });
  });

  document.getElementById('rev-part-char').addEventListener('input', refreshReviewQualityUI);
  document.getElementById('rev-part-feel').addEventListener('input', refreshReviewQualityUI);

  // Submit Structured Review (+100 Xu)
  document.getElementById('rev-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('rev-status-msg');
    const cEl = document.getElementById('rev-part-char');
    const fEl = document.getElementById('rev-part-feel');
    const revNameEl = document.getElementById('rev-author-name');
    const submitBtn = document.getElementById('btn-submit-review');

    const quality = evaluateReviewQuality(cEl.value, fEl.value);
    if (!quality.ok) {
      statusEl.textContent = quality.reason;
      return;
    }

    const coinsApi = window.SCDCoins;
    const elig = coinsApi ? coinsApi.getReviewEligibility(currentSlug, currentTotalChapters) : { loggedIn: false, alreadyReviewed: false, canClaimReward: false };
    if (!elig.loggedIn) {
      statusEl.textContent = '🔑 Bạn vui lòng đăng nhập Gmail trước khi gửi Review nhé!';
      return;
    }
    if (!elig.alreadyReviewed && !elig.canClaimReward) {
      statusEl.textContent = `📚 Bạn cần đọc xong ít nhất ${elig.requiredChapters} chương bộ này trước khi gửi Review nhận +100 Xu nhé!`;
      return;
    }

    const ownerActive = isVerifiedOwner();
    let authorName = (revNameEl.value || '').trim();
    if (ownerActive && !authorName) authorName = 'Công Khống Đảng – Sủng Công Đảng';
    if (!authorName) {
      const sum = coinsApi ? coinsApi.getProfileSummary() : null;
      authorName = (sum && sum.readerName) || 'Độc giả Sủng Công';
    }
    authorName = authorName.slice(0, 40);
    savedProfile.name = authorName;
    setLocalMap(PROFILE_KEY, savedProfile);
    if (nameInput && !nameInput.value.trim()) nameInput.value = authorName;

    const starStr = '⭐'.repeat(selectedStars);
    const tagsArr = Array.from(selectedReviewTags);
    const formattedBody = [
      `${starStr} (${selectedStars}/5) · ${tagsArr.join(' ')}`,
      `👑 Nhân vật & Tình tiết: ${cEl.value.trim()}`,
      `💖 Cảm nhận & Đề cử: ${fEl.value.trim()}`
    ].join('\n\n').slice(0, 1500);

    const reviewChapterTitle = `${REVIEW_TITLE_PREFIX} (${selectedStars}★) · ${currentStoryTitle || currentSlug}`.slice(0, 160);

    submitBtn.disabled = true;
    statusEl.textContent = '⏳ Đang đăng bài Review & cộng thưởng Xu...';

    try {
      await addDoc(collection(db, 'comments'), {
        storySlug: currentSlug,
        chapterId: 0,
        chapterTitle: reviewChapterTitle,
        parentId: '',
        authorName: authorName,
        avatar: ownerActive ? '🌸' : '🌟',
        content: formattedBody,
        isOwner: ownerActive,
        likes: 0,
        createdAt: serverTimestamp()
      });

      let rewardMsg = '🌟 Đã đăng bài Review thành công!';
      if (coinsApi && elig.canClaimReward) {
        const res = await coinsApi.awardStoryReviewBonus(currentSlug, currentTotalChapters);
        if (res && res.awarded) {
          rewardMsg = `🎉 Tuyệt đỉnh! Đã đăng Review & cộng nóng +100 Xu vào ví của bạn (Ví hiện có: ${res.totalCoins} Xu)!`;
        }
      }

      if (!ownerActive && NOTIFY_WEBHOOK_URL) {
        fetch(NOTIFY_WEBHOOK_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            storySlug: currentSlug,
            storyTitle: currentStoryTitle || currentSlug,
            chapterId: 0,
            chapterTitle: reviewChapterTitle,
            authorName: authorName,
            content: formattedBody,
            url: location.href
          })
        }).catch(() => {});
      }

      cEl.value = '';
      fEl.value = '';
      statusEl.textContent = '';
      closeReviewModal();

      // Switch to Reviews tab so reader immediately sees their golden review card!
      activeTab = 'reviews';
      document.querySelectorAll('[data-cmt-tab]').forEach(b => {
        b.classList.toggle('active', b.dataset.cmtTab === 'reviews');
      });
      subscribeComments();
      updateCommentRewardHint();

      const mainMsg = document.getElementById('cmt-status-msg');
      if (mainMsg) {
        mainMsg.style.color = '#15803d';
        mainMsg.textContent = rewardMsg;
      }
    } catch (err) {
      console.error('[SCDComments] Review submit error:', err);
      statusEl.textContent = 'Không gửi được Review lúc này, bạn kiểm tra kết nối mạng rồi thử lại nhé!';
    } finally {
      refreshReviewQualityUI();
    }
  });

  // Avatar selector
  document.getElementById('cmt-avatars').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ava]');
    if (!btn) return;
    savedProfile.avatar = btn.dataset.ava;
    setLocalMap(PROFILE_KEY, savedProfile);
    document.querySelectorAll('.cmt-ava-btn').forEach(b => b.classList.toggle('active', b === btn));
  });

  // Quick emoji insert
  document.getElementById('cmt-quick-emojis').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-emo]');
    if (!btn) return;
    const emo = btn.dataset.emo;
    const start = textInput.selectionStart || textInput.value.length;
    const end = textInput.selectionEnd || textInput.value.length;
    textInput.value = textInput.value.slice(0, start) + emo + textInput.value.slice(end);
    textInput.focus();
    textInput.selectionStart = textInput.selectionEnd = start + emo.length;
  });

  // Tabs switch
  document.querySelectorAll('[data-cmt-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.cmtTab;
      document.querySelectorAll('[data-cmt-tab]').forEach(b => b.classList.toggle('active', b === btn));
      subscribeComments();
    });
  });

  // Cancel reply
  document.getElementById('btn-cancel-reply').addEventListener('click', () => {
    clearReplyTarget();
  });

  // Reactions click
  document.getElementById('reactions-row').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-react]');
    if (!btn || !isConfigured) return;
    const rKey = btn.dataset.react;
    const targetDocId = `${currentSlug}__${currentChId}`;
    const reactedMap = getLocalMap(REACTED_CH_KEY);
    const localKey = `${targetDocId}::${rKey}`;
    if (reactedMap[localKey]) return;

    reactedMap[localKey] = 1;
    setLocalMap(REACTED_CH_KEY, reactedMap);
    btn.classList.add('reacted');
    const countEl = document.getElementById(`rc-${rKey}`);
    if (countEl) countEl.textContent = String((parseInt(countEl.textContent, 10) || 0) + 1);

    try {
      await setDoc(doc(db, 'reactions', targetDocId), { [rKey]: increment(1) }, { merge: true });
    } catch (err) {
      console.error('[SCDComments] Reaction error:', err);
    }
  });

  // Owner Google Sign-In toggle
  document.getElementById('btn-owner-auth').addEventListener('click', async () => {
    if (!isConfigured || !app) return;
    const msgEl = document.getElementById('cmt-status-msg');
    msgEl.style.color = '';
    try {
      if (!auth) {
        auth = getAuth(app);
        onAuthStateChanged(auth, (user) => {
          currentUser = user;
          const ownerBtn = document.getElementById('btn-owner-auth');
          if (!ownerBtn) return;
          if (isVerifiedOwner()) {
            ownerBtn.classList.add('active');
            ownerBtn.textContent = '🌸 Chủ nhà Sủng Công Đảng';
            if (!nameInput.value.trim()) nameInput.value = 'Công Khống Đảng – Sủng Công Đảng';
          } else {
            ownerBtn.classList.remove('active');
            ownerBtn.textContent = '🔑 Chủ nhà';
          }
          subscribeComments();
        });
      }
      if (isVerifiedOwner()) {
        if (confirm('Bạn muốn đăng xuất tài khoản Google hiện tại?')) {
          await signOut(auth);
        }
        return;
      }
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      if (!cred.user || cred.user.email.toLowerCase() !== OWNER_EMAIL) {
        msgEl.textContent = 'Tài khoản này là tài khoản Độc giả (vẫn giữ đăng nhập để tích Xu nhé!) — bạn bình luận tự do bên dưới nha!';
      } else {
        msgEl.textContent = '🌸 Đã bật chế độ Chủ nhà! Mọi bình luận của chị sẽ gắn huy hiệu Chủ nhà.';
      }
    } catch (err) {
      msgEl.textContent = 'Không mở được cửa sổ đăng nhập Google: ' + (err.code || err.message);
    }
  });

  // Submit chapter comment (+3 Xu if meaningful & logged in)
  document.getElementById('cmt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('cmt-status-msg');
    msgEl.style.color = '';
    if (!isConfigured) {
      msgEl.textContent = 'Hệ thống bình luận đang kết nối máy chủ, bạn thử lại sau ít phút nhé!';
      return;
    }

    const content = textInput.value.trim();
    if (!content) {
      msgEl.textContent = 'Bạn chưa nhập nội dung bình luận kìa!';
      textInput.focus();
      return;
    }
    if (Date.now() - lastPostTs < 4000) {
      msgEl.textContent = 'Bạn gửi hơi nhanh tay rồi, đợi vài giây rồi gửi tiếp nhé!';
      return;
    }

    const ownerActive = isVerifiedOwner();
    let authorName = nameInput.value.trim();
    if (ownerActive && !authorName) authorName = 'Công Khống Đảng – Sủng Công Đảng';
    if (!authorName) authorName = 'Độc giả Sủng Công';
    authorName = authorName.slice(0, 40);

    savedProfile.name = nameInput.value.trim().slice(0, 40);
    setLocalMap(PROFILE_KEY, savedProfile);

    const submitBtn = document.getElementById('btn-submit-cmt');
    submitBtn.disabled = true;
    msgEl.textContent = 'Đang gửi bình luận...';

    try {
      await addDoc(collection(db, 'comments'), {
        storySlug: currentSlug,
        chapterId: Number(currentChId) || 0,
        chapterTitle: String(currentChTitle || '').slice(0, 160),
        parentId: replyTarget ? String(replyTarget.id) : '',
        authorName: authorName,
        avatar: ownerActive ? '🌸' : (savedProfile.avatar || '🌸'),
        content: content.slice(0, 1500),
        isOwner: ownerActive,
        likes: 0,
        createdAt: serverTimestamp()
      });
      lastPostTs = Date.now();

      // Award +3 Xu if logged in and comment is meaningful (>= 4 words, non-spam)
      let bonusNote = '✨ Đã đăng bình luận thành công!';
      const cmtCheck = validateMeaningfulComment(content);
      if (window.SCDCoins && window.SCDCoins.isLoggedIn()) {
        if (cmtCheck.ok) {
          const res = await window.SCDCoins.awardCommentBonus(currentSlug, currentChId);
          if (res && res.awarded) {
            bonusNote = `🎉 Đã đăng bình luận & cộng +3 Xu vào ví (Ví hiện có: ${res.totalCoins} Xu)!`;
            msgEl.style.color = '#15803d';
          }
        } else if (!window.SCDCoins.hasClaimedComment(currentSlug, currentChId)) {
          bonusNote = '✨ Đã đăng bình luận! (Bình luận từ 4 chữ có nghĩa trở lên sẽ được cộng +3 Xu nhé!)';
        }
      }

      if (!ownerActive && NOTIFY_WEBHOOK_URL) {
        try {
          fetch(NOTIFY_WEBHOOK_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              storySlug: currentSlug,
              storyTitle: currentStoryTitle || currentSlug,
              chapterId: Number(currentChId) || 0,
              chapterTitle: String(currentChTitle || ''),
              authorName: authorName,
              content: content.slice(0, 1500),
              url: location.href
            })
          }).catch(() => {});
        } catch (e) {}
      }
      textInput.value = '';
      clearReplyTarget();
      updateCommentRewardHint();
      msgEl.textContent = bonusNote;
      setTimeout(() => { if (msgEl.textContent === bonusNote) msgEl.textContent = ''; }, 5000);
    } catch (err) {
      console.error('[SCDComments] Submit error:', err);
      msgEl.textContent = 'Không gửi được bình luận lúc này, bạn kiểm tra mạng rồi thử lại nhé!';
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Bind Inline Paragraph Drawer events
  document.getElementById('btn-close-para-drawer').addEventListener('click', closeParaDrawer);
  document.getElementById('scd-para-drawer').addEventListener('click', (e) => {
    if (e.target.id === 'scd-para-drawer') closeParaDrawer();
  });
  document.getElementById('btn-cancel-para-reply').addEventListener('click', clearInlineReplyTarget);

  document.getElementById('para-quick-emojis').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pemo]');
    if (!btn) return;
    const pInput = document.getElementById('para-cmt-input');
    if (!pInput) return;
    const emo = btn.dataset.pemo;
    const start = pInput.selectionStart || pInput.value.length;
    const end = pInput.selectionEnd || pInput.value.length;
    pInput.value = pInput.value.slice(0, start) + emo + pInput.value.slice(end);
    pInput.focus();
    pInput.selectionStart = pInput.selectionEnd = start + emo.length;
  });

  document.getElementById('para-cmt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (activeParaIndex === null) return;
    const pInput = document.getElementById('para-cmt-input');
    const pName = document.getElementById('para-cmt-name');
    const pStatus = document.getElementById('para-cmt-status');
    const pSubmit = document.getElementById('btn-submit-para-cmt');
    pStatus.style.color = '#c23b6e';

    const content = (pInput.value || '').trim();
    if (!content) {
      pStatus.textContent = 'Bạn chưa nhập bình luận kìa!';
      pInput.focus();
      return;
    }
    if (Date.now() - lastPostTs < 3500) {
      pStatus.textContent = 'Bạn gửi hơi nhanh tay rồi, chờ 3 giây rồi gửi tiếp nhé!';
      return;
    }

    const ownerActive = isVerifiedOwner();
    let authorName = (pName.value || '').trim();
    if (ownerActive && !authorName) authorName = 'Công Khống Đảng – Sủng Công Đảng';
    if (!authorName) {
      const sum = window.SCDCoins ? window.SCDCoins.getProfileSummary() : null;
      authorName = savedProfile.name || (sum && sum.readerName) || 'Độc giả Sủng Công';
    }
    authorName = authorName.slice(0, 40);
    savedProfile.name = authorName;
    setLocalMap(PROFILE_KEY, savedProfile);
    if (nameInput && !nameInput.value.trim()) nameInput.value = authorName;

    const taggedChapterTitle = `¶${activeParaIndex}| ${currentChTitle || ('Chương ' + currentChId)}`.slice(0, 160);
    pSubmit.disabled = true;
    pStatus.textContent = 'Đang gửi...';

    try {
      await addDoc(collection(db, 'comments'), {
        storySlug: currentSlug,
        chapterId: Number(currentChId) || 0,
        chapterTitle: taggedChapterTitle,
        parentId: inlineReplyTarget ? String(inlineReplyTarget.id) : '',
        authorName: authorName,
        avatar: ownerActive ? '🌸' : (savedProfile.avatar || '🌸'),
        content: content.slice(0, 1500),
        isOwner: ownerActive,
        likes: 0,
        createdAt: serverTimestamp()
      });
      lastPostTs = Date.now();

      let msg = '✨ Đã gắn bình luận vào đoạn văn!';
      const cmtCheck = validateMeaningfulComment(content);
      if (window.SCDCoins && window.SCDCoins.isLoggedIn()) {
        if (cmtCheck.ok) {
          const res = await window.SCDCoins.awardCommentBonus(currentSlug, currentChId);
          if (res && res.awarded) {
            msg = `🎉 Đã bình luận đoạn & cộng +3 Xu vào ví (${res.totalCoins} Xu)!`;
            pStatus.style.color = '#15803d';
          }
        } else if (!window.SCDCoins.hasClaimedComment(currentSlug, currentChId)) {
          msg = '✨ Đã đăng! (Bình luận từ 4 chữ có nghĩa trở lên sẽ nhận +3 Xu nhé!)';
        }
      }

      if (!ownerActive && NOTIFY_WEBHOOK_URL) {
        fetch(NOTIFY_WEBHOOK_URL, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            storySlug: currentSlug,
            storyTitle: currentStoryTitle || currentSlug,
            chapterId: Number(currentChId) || 0,
            chapterTitle: taggedChapterTitle,
            authorName: authorName,
            content: content.slice(0, 1500),
            url: location.href
          })
        }).catch(() => {});
      }

      pInput.value = '';
      clearInlineReplyTarget();
      updateCommentRewardHint();
      pStatus.textContent = msg;
      setTimeout(() => { if (pStatus.textContent === msg) pStatus.textContent = ''; }, 4500);
    } catch (err) {
      console.error('[SCDComments] Para comment error:', err);
      pStatus.textContent = 'Không gửi được lúc này, bạn thử lại nhé!';
    } finally {
      pSubmit.disabled = false;
    }
  });

  bindChapterParagraphInteractions();
  updateCommentRewardHint();
}

function clearReplyTarget() {
  replyTarget = null;
  const banner = document.getElementById('cmt-reply-banner');
  if (banner) banner.classList.remove('visible');
}

function setReplyTarget(id, authorName) {
  replyTarget = { id, authorName };
  const banner = document.getElementById('cmt-reply-banner');
  const txt = document.getElementById('cmt-reply-text');
  if (banner && txt) {
    txt.textContent = `↩ Đang trả lời bình luận của ${authorName}`;
    banner.classList.add('visible');
  }
  const input = document.getElementById('cmt-input');
  if (input) {
    input.focus();
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

function subscribeReactions() {
  if (unsubReactions) { unsubReactions(); unsubReactions = null; }
  if (!isConfigured || !db || !currentSlug) return;

  const targetDocId = `${currentSlug}__${currentChId}`;
  const reactedMap = getLocalMap(REACTED_CH_KEY);

  REACTIONS.forEach(r => {
    const btn = document.querySelector(`[data-react="${r.key}"]`);
    const cnt = document.getElementById(`rc-${r.key}`);
    if (btn) btn.classList.toggle('reacted', Boolean(reactedMap[`${targetDocId}::${r.key}`]));
    if (cnt) cnt.textContent = '0';
  });

  unsubReactions = onSnapshot(doc(db, 'reactions', targetDocId), (snap) => {
    const data = snap.exists() ? snap.data() : {};
    REACTIONS.forEach(r => {
      const cnt = document.getElementById(`rc-${r.key}`);
      if (cnt) cnt.textContent = String(Number(data[r.key]) || 0);
    });
  });
}

function renderCommentsList(docs) {
  const listEl = document.getElementById('comment-list');
  const badgeEl = document.getElementById('cmt-count-badge');
  if (!listEl) return;

  // Filter for 'reviews' tab if active
  const filteredDocs = activeTab === 'reviews'
    ? docs.filter(d => isReviewDoc(d) || (d.parentId && docs.some(p => p.id === d.parentId && isReviewDoc(p))))
    : docs;

  if (badgeEl) badgeEl.textContent = String(filteredDocs.length);

  if (filteredDocs.length === 0) {
    listEl.innerHTML = activeTab === 'reviews'
      ? `
        <div class="cmt-empty">
          🌟 Bộ truyện này chưa có bài Review nào — bạn hãy bấm nút <strong>“🌟 Viết Review (+100 Xu)”</strong> ở trên để mở bát nhận nóng <strong>100 Xu</strong> nhé!
        </div>
      `
      : `
        <div class="cmt-empty">
          🌸 Chưa có bình luận nào ở mục này — bạn hãy là người đầu tiên mở bát tám chuyện (+3 Xu) cùng nhà edit nhé!
        </div>
      `;
    return;
  }

  const likedMap = getLocalMap(LIKED_CMT_KEY);
  const ownerMode = isVerifiedOwner();

  const topLevel = [];
  const repliesByParent = new Map();
  const byId = new Set(filteredDocs.map(d => d.id));

  filteredDocs.forEach(d => {
    if (d.parentId && byId.has(d.parentId)) {
      if (!repliesByParent.has(d.parentId)) repliesByParent.set(d.parentId, []);
      repliesByParent.get(d.parentId).push(d);
    } else {
      topLevel.push(d);
    }
  });

  // Sort reviews/comments: newest first (or reviews pinned slightly higher in story tab)
  topLevel.sort((a, b) => {
    if (activeTab === 'story') {
      const ar = isReviewDoc(a) ? 1 : 0;
      const br = isReviewDoc(b) ? 1 : 0;
      if (ar !== br) return br - ar;
    }
    const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    return tb - ta;
  });

  function renderOne(item, isReply) {
    const liked = Boolean(likedMap[item.id]);
    const isRev = !isReply && isReviewDoc(item);
    const pIdx = !isReply ? getParagraphIndex(item) : null;
    const ownerBadge = item.isOwner ? '<span class="cmt-owner-badge">🌸 Chủ nhà</span>' : '';
    const revBadge = isRev ? '<span class="cmt-review-badge">🌟 REVIEW ĐỀ CỬ (+100 XU)</span>' : '';
    const paraBadge = (pIdx !== null && activeTab === 'chapter')
      ? `<button type="button" class="cmt-ch-tag" data-jump-para="${pIdx}" title="Nhảy tới đoạn #${pIdx + 1}">💬 Đoạn #${pIdx + 1}</button>`
      : (pIdx !== null && activeTab === 'story'
          ? `<span class="cmt-ch-tag" style="cursor:default;">Đoạn #${pIdx + 1}</span>`
          : '');
    const chTag = (!isRev && activeTab === 'story' && item.chapterId > 0)
      ? `<button type="button" class="cmt-ch-tag" data-jump-ch="${item.chapterId}">Chương ${item.chapterId}</button>`
      : '';
    const delBtn = ownerMode
      ? `<button type="button" class="cmt-act-btn" data-del-cmt="${esc(item.id)}" style="color:#c93b5b;">🗑️ Xóa</button>`
      : '';
    const replyBtn = !isReply
      ? `<button type="button" class="cmt-act-btn" data-reply-id="${esc(item.id)}" data-reply-name="${esc(item.authorName)}">↩ Trả lời</button>`
      : '';

    const children = !isReply ? (repliesByParent.get(item.id) || []) : [];
    children.sort((a, b) => {
      const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : Number.MAX_SAFE_INTEGER;
      const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : Number.MAX_SAFE_INTEGER;
      return ta - tb;
    });
    const repliesHtml = children.length > 0
      ? `<div class="cmt-replies">${children.map(c => renderOne(c, true)).join('')}</div>`
      : '';

    return `
      <div class="cmt-item ${item.isOwner ? 'owner-cmt' : ''} ${isRev ? 'review-cmt' : ''}">
        <div class="cmt-ava">${esc(item.avatar || (isRev ? '🌟' : '🌸'))}</div>
        <div class="cmt-main">
          <div class="cmt-meta">
            <span class="cmt-author">${esc(item.authorName)}</span>
            ${revBadge}
            ${ownerBadge}
            ${chTag}
            ${paraBadge}
            <span class="cmt-time">· ${esc(formatRelTime(item.createdAt))}</span>
          </div>
          <div class="cmt-text">${esc(item.content)}</div>
          <div class="cmt-actions">
            <button type="button" class="cmt-act-btn ${liked ? 'liked' : ''}" data-like-cmt="${esc(item.id)}">❤️ Hữu ích (${Number(item.likes) || 0})</button>
            ${replyBtn}
            ${delBtn}
          </div>
          ${repliesHtml}
        </div>
      </div>
    `;
  }

  listEl.innerHTML = topLevel.map(item => renderOne(item, false)).join('');

  listEl.querySelectorAll('[data-like-cmt]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cid = btn.dataset.likeCmt;
      const lMap = getLocalMap(LIKED_CMT_KEY);
      if (lMap[cid]) return;
      lMap[cid] = 1;
      setLocalMap(LIKED_CMT_KEY, lMap);
      btn.classList.add('liked');
      try {
        await updateDoc(doc(db, 'comments', cid), { likes: increment(1) });
      } catch (err) {
        console.error('[SCDComments] Like error:', err);
      }
    });
  });

  listEl.querySelectorAll('[data-reply-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      setReplyTarget(btn.dataset.replyId, btn.dataset.replyName);
    });
  });

  listEl.querySelectorAll('[data-del-cmt]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cid = btn.dataset.delCmt;
      if (!isVerifiedOwner()) return;
      if (!confirm('Xóa bình luận / review này vĩnh viễn?')) return;
      try {
        await deleteDoc(doc(db, 'comments', cid));
      } catch (err) {
        alert('Không xóa được: ' + err.message);
      }
    });
  });

  listEl.querySelectorAll('[data-jump-ch]').forEach(btn => {
    btn.addEventListener('click', () => {
      const chNum = parseInt(btn.dataset.jumpCh, 10);
      if (chNum > 0) location.hash = `#${encodeURIComponent(currentSlug)}/${chNum}`;
    });
  });

  listEl.querySelectorAll('[data-jump-para]').forEach(btn => {
    btn.addEventListener('click', () => {
      const pIdx = parseInt(btn.dataset.jumpPara, 10);
      const pEl = getParagraphEl(pIdx);
      if (pEl) {
        pEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        pEl.classList.add('para-flash');
        setTimeout(() => pEl.classList.remove('para-flash'), 1800);
        openParaDrawer(pIdx);
      }
    });
  });
}

/* =========================================================
   WATTPAD-STYLE INLINE PARAGRAPH BUBBLES & DRAWER LOGIC
   ========================================================= */
function clearInlineReplyTarget() {
  inlineReplyTarget = null;
  const banner = document.getElementById('para-reply-banner');
  if (banner) banner.classList.remove('visible');
}

function setInlineReplyTarget(id, authorName) {
  inlineReplyTarget = { id, authorName };
  const banner = document.getElementById('para-reply-banner');
  const txt = document.getElementById('para-reply-text');
  if (banner && txt) {
    txt.textContent = `↩ Trả lời ${authorName}`;
    banner.classList.add('visible');
  }
  const inp = document.getElementById('para-cmt-input');
  if (inp) inp.focus();
}

function getThreadsForParagraph(pIdx) {
  const byId = new Map();
  currentChapterDocs.forEach(d => byId.set(d.id, d));

  // Find root comments belonging to paragraph pIdx
  const roots = currentChapterDocs.filter(d => !d.parentId && getParagraphIndex(d) === pIdx);
  const rootIds = new Set(roots.map(r => r.id));

  // Include replies whose parent is one of those roots (or explicitly tagged to pIdx)
  const repliesByParent = new Map();
  currentChapterDocs.forEach(d => {
    if (d.parentId && rootIds.has(d.parentId)) {
      if (!repliesByParent.has(d.parentId)) repliesByParent.set(d.parentId, []);
      repliesByParent.get(d.parentId).push(d);
    }
  });

  let totalCount = roots.length;
  repliesByParent.forEach(arr => { totalCount += arr.length; });
  return { roots, repliesByParent, totalCount };
}

function refreshInlineParagraphBubbles() {
  const contentEl = document.getElementById('chapter-content');
  if (!contentEl) return;

  // Count comments per paragraph (root + replies under that root)
  const counts = new Map();
  const rootParaMap = new Map();

  currentChapterDocs.forEach(d => {
    if (!d.parentId) {
      const pIdx = getParagraphIndex(d);
      if (pIdx !== null) {
        rootParaMap.set(d.id, pIdx);
        counts.set(pIdx, (counts.get(pIdx) || 0) + 1);
      }
    }
  });

  currentChapterDocs.forEach(d => {
    if (d.parentId && rootParaMap.has(d.parentId)) {
      const pIdx = rootParaMap.get(d.parentId);
      counts.set(pIdx, (counts.get(pIdx) || 0) + 1);
    }
  });

  contentEl.querySelectorAll('p[data-pidx]').forEach(pEl => {
    const pIdx = parseInt(pEl.dataset.pidx, 10);
    const cnt = counts.get(pIdx) || 0;
    let btn = pEl.querySelector('.para-cmt-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'para-cmt-btn';
      btn.dataset.openPara = String(pIdx);
      pEl.appendChild(btn);
    }
    if (cnt > 0) {
      btn.classList.add('has-cmts');
      btn.innerHTML = `💬 <span>${cnt}</span>`;
      btn.title = `Xem ${cnt} bình luận ở đoạn này`;
      pEl.classList.add('has-inline-cmts');
    } else {
      btn.classList.remove('has-cmts');
      btn.innerHTML = '💬+';
      btn.title = 'Thả bình luận cho đoạn này (+3 Xu)';
      pEl.classList.remove('has-inline-cmts');
    }
  });

  if (activeParaIndex !== null) {
    renderParaDrawerList(activeParaIndex);
  }
}

function bindChapterParagraphInteractions() {
  if (chapterClickBound) return;
  const contentEl = document.getElementById('chapter-content');
  if (!contentEl) return;
  chapterClickBound = true;

  contentEl.addEventListener('click', (e) => {
    if (document.body.classList.contains('hide-inline-cmt')) return;

    const btn = e.target.closest('.para-cmt-btn');
    if (btn) {
      e.stopPropagation();
      const pIdx = parseInt(btn.dataset.openPara, 10);
      if (!Number.isNaN(pIdx)) openParaDrawer(pIdx);
      return;
    }

    // Mobile / tablet convenience: tapping a paragraph gently reveals its "+💬" bubble
    const pEl = e.target.closest('p[data-pidx]');
    if (pEl) {
      const sel = window.getSelection ? String(window.getSelection()) : '';
      if (sel && sel.length > 0) return; // Don't interfere with text selection
      contentEl.querySelectorAll('p.para-tapped').forEach(el => {
        if (el !== pEl) el.classList.remove('para-tapped');
      });
      pEl.classList.toggle('para-tapped');
    }
  });
}

function openParaDrawer(pIdx) {
  const drawer = document.getElementById('scd-para-drawer');
  if (!drawer) return;
  activeParaIndex = pIdx;
  clearInlineReplyTarget();

  // Highlight active paragraph in reader
  document.querySelectorAll('#chapter-content p.para-active').forEach(el => el.classList.remove('para-active'));
  const pEl = getParagraphEl(pIdx);
  if (pEl) pEl.classList.add('para-active');

  const badge = document.getElementById('para-drawer-badge');
  const quote = document.getElementById('para-drawer-quote');
  const nameInp = document.getElementById('para-cmt-name');
  const submitBtn = document.getElementById('btn-submit-para-cmt');

  if (badge) badge.textContent = `💬 Đoạn #${pIdx + 1}`;
  if (quote) {
    const raw = getParagraphRawText(pIdx);
    quote.textContent = raw.length > 220 ? raw.slice(0, 220) + '…' : raw;
  }
  if (nameInp && !nameInp.value.trim()) {
    const sum = window.SCDCoins ? window.SCDCoins.getProfileSummary() : null;
    nameInp.value = savedProfile.name || (sum && sum.readerName) || '';
  }
  if (submitBtn) {
    const claimed = window.SCDCoins ? window.SCDCoins.hasClaimedComment(currentSlug, currentChId) : false;
    submitBtn.textContent = claimed ? 'Gửi bình luận ✨' : 'Gửi (+3 Xu) ✨';
  }

  renderParaDrawerList(pIdx);
  drawer.classList.add('open');
  syncOverlayBodyClass();
}

function closeParaDrawer() {
  const drawer = document.getElementById('scd-para-drawer');
  if (drawer) drawer.classList.remove('open');
  activeParaIndex = null;
  document.querySelectorAll('#chapter-content p.para-active').forEach(el => el.classList.remove('para-active'));
  syncOverlayBodyClass();
}

function renderParaDrawerList(pIdx) {
  const listEl = document.getElementById('para-drawer-list');
  const countEl = document.getElementById('para-drawer-count');
  if (!listEl) return;

  const { roots, repliesByParent, totalCount } = getThreadsForParagraph(pIdx);
  if (countEl) countEl.textContent = `${totalCount} bình luận`;

  if (roots.length === 0) {
    listEl.innerHTML = `
      <div class="cmt-empty" style="padding:18px 12px;">
        🌸 Đoạn này chưa có ai bình luận — mở bát gào thét nhận <strong>+3 Xu</strong> ngay thôi!
      </div>
    `;
    return;
  }

  const likedMap = getLocalMap(LIKED_CMT_KEY);
  const ownerMode = isVerifiedOwner();

  roots.sort((a, b) => {
    const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    return ta - tb;
  });

  function renderParaItem(item, isReply) {
    const liked = Boolean(likedMap[item.id]);
    const ownerBadge = item.isOwner ? '<span class="cmt-owner-badge">🌸 Chủ nhà</span>' : '';
    const replyBtn = !isReply
      ? `<button type="button" class="cmt-act-btn" data-preply-id="${esc(item.id)}" data-preply-name="${esc(item.authorName)}">↩ Trả lời</button>`
      : '';
    const delBtn = ownerMode
      ? `<button type="button" class="cmt-act-btn" data-pdel-id="${esc(item.id)}" style="color:#c93b5b;">🗑️ Xóa</button>`
      : '';
    const children = !isReply ? (repliesByParent.get(item.id) || []) : [];
    children.sort((a, b) => ((a.createdAt && a.createdAt.seconds) || 0) - ((b.createdAt && b.createdAt.seconds) || 0));
    const repliesHtml = children.length > 0
      ? `<div class="cmt-replies">${children.map(c => renderParaItem(c, true)).join('')}</div>`
      : '';

    return `
      <div class="cmt-item ${item.isOwner ? 'owner-cmt' : ''}" style="padding:10px 12px;">
        <div class="cmt-ava" style="width:32px;height:32px;font-size:1rem;">${esc(item.avatar || '🌸')}</div>
        <div class="cmt-main">
          <div class="cmt-meta">
            <span class="cmt-author">${esc(item.authorName)}</span>
            ${ownerBadge}
            <span class="cmt-time">· ${esc(formatRelTime(item.createdAt))}</span>
          </div>
          <div class="cmt-text" style="font-size:0.88rem;">${esc(item.content)}</div>
          <div class="cmt-actions">
            <button type="button" class="cmt-act-btn ${liked ? 'liked' : ''}" data-plike-id="${esc(item.id)}">❤️ (${Number(item.likes) || 0})</button>
            ${replyBtn}
            ${delBtn}
          </div>
          ${repliesHtml}
        </div>
      </div>
    `;
  }

  listEl.innerHTML = roots.map(r => renderParaItem(r, false)).join('');

  listEl.querySelectorAll('[data-plike-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cid = btn.dataset.plikeId;
      const lMap = getLocalMap(LIKED_CMT_KEY);
      if (lMap[cid]) return;
      lMap[cid] = 1;
      setLocalMap(LIKED_CMT_KEY, lMap);
      btn.classList.add('liked');
      try {
        await updateDoc(doc(db, 'comments', cid), { likes: increment(1) });
      } catch (err) {}
    });
  });

  listEl.querySelectorAll('[data-preply-id]').forEach(btn => {
    btn.addEventListener('click', () => {
      setInlineReplyTarget(btn.dataset.preplyId, btn.dataset.preplyName);
    });
  });

  listEl.querySelectorAll('[data-pdel-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const cid = btn.dataset.pdelId;
      if (!isVerifiedOwner()) return;
      if (!confirm('Xóa bình luận đoạn này?')) return;
      try {
        await deleteDoc(doc(db, 'comments', cid));
      } catch (err) {
        alert('Không xóa được: ' + err.message);
      }
    });
  });
}

function subscribeInlineChapterComments() {
  if (unsubInlineComments) { unsubInlineComments(); unsubInlineComments = null; }
  if (!isConfigured || !db || !currentSlug) return;

  const colRef = collection(db, 'comments');
  const q = query(
    colRef,
    where('storySlug', '==', currentSlug),
    where('chapterId', '==', Number(currentChId) || 0),
    orderBy('createdAt', 'asc'),
    limit(200)
  );

  unsubInlineComments = onSnapshot(q, (snap) => {
    const items = [];
    snap.forEach(d => items.push(Object.assign({ id: d.id }, d.data())));
    currentChapterDocs = items;
    refreshInlineParagraphBubbles();
    if (activeTab === 'chapter') {
      renderCommentsList(items);
    }
  }, (err) => {
    console.error('[SCDComments] Inline chapter query error:', err);
  });
}

function subscribeComments() {
  if (unsubComments) { unsubComments(); unsubComments = null; }
  const listEl = document.getElementById('comment-list');
  if (!listEl) return;

  if (!isConfigured || !db) {
    listEl.innerHTML = '<div class="cmt-empty">Đang khởi tạo máy chủ bình luận...</div>';
    return;
  }

  // When activeTab is 'chapter', subscribeInlineChapterComments already feeds renderCommentsList!
  if (activeTab === 'chapter') {
    renderCommentsList(currentChapterDocs);
    return;
  }

  const colRef = collection(db, 'comments');
  const q = query(colRef, where('storySlug', '==', currentSlug), orderBy('createdAt', 'desc'), limit(200));

  unsubComments = onSnapshot(q, (snap) => {
    const items = [];
    snap.forEach(d => items.push(Object.assign({ id: d.id }, d.data())));
    renderCommentsList(items);
  }, (err) => {
    console.error('[SCDComments] Query error:', err);
    listEl.innerHTML = '<div class="cmt-empty">Đang đồng bộ chỉ mục bình luận trên đám mây (chờ khoảng 1–2 phút lần đầu)...</div>';
  });
}

window.SCDComments = {
  setContext: function (slug, chId, chTitle, storyTitle, totalChapters) {
    mountContainers();
    bindChapterParagraphInteractions();
    const changed = (currentSlug !== slug || Number(currentChId) !== Number(chId));
    currentSlug = String(slug || '');
    currentChId = Number(chId) || 1;
    currentChTitle = String(chTitle || '');
    if (storyTitle) currentStoryTitle = String(storyTitle);
    if (totalChapters) currentTotalChapters = Number(totalChapters) || 1;

    const tabCh = document.getElementById('tab-cmt-chapter');
    if (tabCh) tabCh.textContent = `Chương ${currentChId}`;

    updateCommentRewardHint();
    closeParaDrawer();

    if (changed) {
      currentChapterDocs = [];
      clearReplyTarget();
      subscribeReactions();
      subscribeInlineChapterComments();
      if (activeTab !== 'chapter') subscribeComments();
    } else {
      refreshInlineParagraphBubbles();
    }
  },
  openReviewModal,
  refreshInlineParagraphs: refreshInlineParagraphBubbles
};

if (window.__scdPendingCommentCtx) {
  const ctx = window.__scdPendingCommentCtx;
  window.SCDComments.setContext(ctx.slug, ctx.chId, ctx.chTitle, ctx.storyTitle, ctx.totalChapters);
}
