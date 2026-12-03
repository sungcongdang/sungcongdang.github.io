/* =========================================================
   SỦNG CÔNG ĐẢNG – REAL-TIME CHAPTER REACTIONS & COMMENTS
   Powered by Google Cloud Firestore (Zero Ads, No Login Required for Readers,
   Verified Google Auth Badge & Moderation for Owner Nguyễn Anh)
   ========================================================= */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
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

// Firebase Web Config (sung-cong-dang-web, Cloud Firestore asia-southeast1)
const FIREBASE_CONFIG = window.SCD_FIREBASE_CONFIG || {
  apiKey: 'AIzaSyCPp57c4DvJqmCnJTqHj5a_9xrrjZSVcWI',
  authDomain: 'sung-cong-dang-web.firebaseapp.com',
  projectId: 'sung-cong-dang-web',
  messagingSenderId: '534678048350'
};

const OWNER_EMAIL = 'anhnv.131013@gmail.com';
// Optional Google Apps Script Web App URL to email owner on new reader comments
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

let app = null;
let db = null;
let auth = null;
let isConfigured = Boolean(FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith('__'));

if (isConfigured) {
  try {
    app = initializeApp(FIREBASE_CONFIG);
    db = getFirestore(app);
  } catch (err) {
    console.error('[SCDComments] Firebase init error:', err);
    isConfigured = false;
  }
}

let currentSlug = '';
let currentChId = 1;
let currentChTitle = '';
let activeTab = 'chapter'; // 'chapter' | 'story'
let replyTarget = null;    // { id, authorName }
let currentUser = null;
let unsubComments = null;
let unsubReactions = null;
let lastPostTs = 0;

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

    <section class="comments-section" id="comments-section" aria-label="Bình luận độc giả">
      <div class="comments-head">
        <h3 class="comments-heading">💬 Góc bình luận <span id="cmt-count-badge" class="badge badge-local">0</span></h3>
        <div class="comments-tabs">
          <button type="button" class="cmt-tab active" data-cmt-tab="chapter" id="tab-cmt-chapter">Chương này</button>
          <button type="button" class="cmt-tab" data-cmt-tab="story" id="tab-cmt-story">Toàn bộ truyện</button>
          <button type="button" class="cmt-owner-btn" id="btn-owner-auth" title="Đăng nhập Google dành cho Chủ nhà Nguyễn Anh">🔑 Chủ nhà</button>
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
        <textarea class="cmt-textarea" id="cmt-input" maxlength="1500" placeholder="Chia sẻ cảm nhận, quắn quéo hay tám chuyện cùng nhà edit về chương này nhé..."></textarea>
        <div class="cmt-form-foot">
          <div class="cmt-quick-emojis" id="cmt-quick-emojis">
            ${QUICK_EMOJIS.map(e => `<button type="button" class="cmt-emo-chip" data-emo="${e}">${e}</button>`).join('')}
          </div>
          <button type="submit" class="btn-read" id="btn-submit-cmt">Gửi bình luận ✨</button>
        </div>
        <div class="cmt-status-msg" id="cmt-status-msg"></div>
      </form>

      <div class="comment-list" id="comment-list">
        <div class="cmt-empty">Đang tải bình luận...</div>
      </div>
    </section>
  `;

  const nameInput = document.getElementById('cmt-name');
  const textInput = document.getElementById('cmt-input');
  nameInput.value = savedProfile.name || '';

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
    if (reactedMap[localKey]) return; // 1 reaction per type per chapter per browser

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
    try {
      if (!auth) {
        auth = getAuth(app);
        onAuthStateChanged(auth, (user) => {
          currentUser = user;
          const ownerBtn = document.getElementById('btn-owner-auth');
          if (!ownerBtn) return;
          if (isVerifiedOwner()) {
            ownerBtn.classList.add('active');
            ownerBtn.textContent = '🌸 Chủ nhà Nguyễn Anh';
            if (!nameInput.value.trim()) nameInput.value = 'Nguyễn Anh';
          } else {
            ownerBtn.classList.remove('active');
            ownerBtn.textContent = '🔑 Chủ nhà';
          }
          subscribeComments();
        });
      }
      if (isVerifiedOwner()) {
        if (confirm('Chị Nguyễn Anh muốn đăng xuất chế độ Chủ nhà trên trình duyệt này?')) {
          await signOut(auth);
        }
        return;
      }
      const provider = new GoogleAuthProvider();
      const cred = await signInWithPopup(auth, provider);
      if (!cred.user || cred.user.email.toLowerCase() !== OWNER_EMAIL) {
        await signOut(auth);
        msgEl.textContent = 'Tài khoản này không phải tài khoản Chủ nhà Nguyễn Anh — bạn vẫn bình luận tự do không cần đăng nhập nhé!';
      } else {
        msgEl.textContent = '🌸 Đã bật chế độ Chủ nhà Nguyễn Anh! Mọi bình luận của chị sẽ gắn huy hiệu Chủ nhà.';
      }
    } catch (err) {
      msgEl.textContent = 'Để dùng nút đăng nhập Chủ nhà bằng Google lần đầu, chị bật Google Sign-In trong Firebase Console > Authentication nhé!';
    }
  });

  // Submit comment
  document.getElementById('cmt-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById('cmt-status-msg');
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
    if (ownerActive && !authorName) authorName = 'Nguyễn Anh';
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
      if (!ownerActive && NOTIFY_WEBHOOK_URL) {
        try {
          const stObj = window.SCD_STORIES && window.SCD_STORIES[currentSlug];
          fetch(NOTIFY_WEBHOOK_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              storySlug: currentSlug,
              storyTitle: (stObj && stObj.title) || currentSlug,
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
      msgEl.textContent = '✨ Đã đăng bình luận thành công!';
      setTimeout(() => { if (msgEl.textContent.includes('thành công')) msgEl.textContent = ''; }, 3000);
    } catch (err) {
      console.error('[SCDComments] Submit error:', err);
      msgEl.textContent = 'Không gửi được bình luận lúc này, bạn kiểm tra mạng rồi thử lại nhé!';
    } finally {
      submitBtn.disabled = false;
    }
  });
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

  if (badgeEl) badgeEl.textContent = String(docs.length);

  if (docs.length === 0) {
    listEl.innerHTML = `
      <div class="cmt-empty">
        🌸 Chưa có bình luận nào ở mục này — bạn hãy là người đầu tiên mở bát tám chuyện cùng nhà edit nhé!
      </div>
    `;
    return;
  }

  const likedMap = getLocalMap(LIKED_CMT_KEY);
  const ownerMode = isVerifiedOwner();

  const topLevel = [];
  const repliesByParent = new Map();
  const byId = new Set(docs.map(d => d.id));

  docs.forEach(d => {
    if (d.parentId && byId.has(d.parentId)) {
      if (!repliesByParent.has(d.parentId)) repliesByParent.set(d.parentId, []);
      repliesByParent.get(d.parentId).push(d);
    } else {
      topLevel.push(d);
    }
  });

  // Show newest top-level comments first, while replies inside each thread stay chronological
  topLevel.sort((a, b) => {
    const ta = a.createdAt && a.createdAt.seconds ? a.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    const tb = b.createdAt && b.createdAt.seconds ? b.createdAt.seconds : Number.MAX_SAFE_INTEGER;
    return tb - ta;
  });

  function renderOne(item, isReply) {
    const liked = Boolean(likedMap[item.id]);
    const ownerBadge = item.isOwner ? '<span class="cmt-owner-badge">🌸 Chủ nhà</span>' : '';
    const chTag = (activeTab === 'story' && item.chapterId > 0)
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
      <div class="cmt-item ${item.isOwner ? 'owner-cmt' : ''}">
        <div class="cmt-ava">${esc(item.avatar || '🌸')}</div>
        <div class="cmt-main">
          <div class="cmt-meta">
            <span class="cmt-author">${esc(item.authorName)}</span>
            ${ownerBadge}
            ${chTag}
            <span class="cmt-time">· ${esc(formatRelTime(item.createdAt))}</span>
          </div>
          <div class="cmt-text">${esc(item.content)}</div>
          <div class="cmt-actions">
            <button type="button" class="cmt-act-btn ${liked ? 'liked' : ''}" data-like-cmt="${esc(item.id)}">❤️ Thích (${Number(item.likes) || 0})</button>
            ${replyBtn}
            ${delBtn}
          </div>
          ${repliesHtml}
        </div>
      </div>
    `;
  }

  listEl.innerHTML = topLevel.map(item => renderOne(item, false)).join('');

  // Bind actions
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
      if (!confirm('Xóa bình luận này vĩnh viễn?')) return;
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
}

function subscribeComments() {
  if (unsubComments) { unsubComments(); unsubComments = null; }
  const listEl = document.getElementById('comment-list');
  if (!listEl) return;

  if (!isConfigured || !db) {
    listEl.innerHTML = '<div class="cmt-empty">Đang khởi tạo máy chủ bình luận...</div>';
    return;
  }

  const colRef = collection(db, 'comments');
  const q = activeTab === 'chapter'
    ? query(colRef, where('storySlug', '==', currentSlug), where('chapterId', '==', Number(currentChId) || 0), orderBy('createdAt', 'asc'), limit(200))
    : query(colRef, where('storySlug', '==', currentSlug), orderBy('createdAt', 'desc'), limit(200));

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
  setContext: function (slug, chId, chTitle) {
    mountContainers();
    const changed = (currentSlug !== slug || Number(currentChId) !== Number(chId));
    currentSlug = String(slug || '');
    currentChId = Number(chId) || 1;
    currentChTitle = String(chTitle || '');

    const tabCh = document.getElementById('tab-cmt-chapter');
    if (tabCh) tabCh.textContent = `Chương ${currentChId}`;

    if (changed) {
      clearReplyTarget();
      subscribeReactions();
      subscribeComments();
    }
  }
};

// Auto-sync if read.html already set pending context before module finished loading
if (window.__scdPendingCommentCtx) {
  const ctx = window.__scdPendingCommentCtx;
  window.SCDComments.setContext(ctx.slug, ctx.chId, ctx.chTitle);
}
