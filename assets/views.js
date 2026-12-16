/* =========================================================
   SỦNG CÔNG ĐẢNG – CLOUD VIEW COUNTER (Stories & Chapters)
   Zero-auth CORS JSON counter via Abacus + Smart Rate-Limit Queue
   ========================================================= */
(function (global) {
  'use strict';

  const API_BASE = 'https://abacus.jasoncameron.dev';
  const NAMESPACE = 'sungcongdang-github-io';
  const CACHE_KEY = 'scd_views_cache_v1';
  const SESSION_KEY = 'scd_views_session_v1';
  const CACHE_TTL_MS = 60 * 1000; // 1 minute cache (hits update real-time 0s)

  // Rate limit on Abacus is 30 req / 10s per IP.
  // Keep sliding window strictly <= 22 req / 10s so 429 never triggers.
  const WINDOW_MS = 10200;
  const MAX_PER_WINDOW = 22;
  const MIN_GAP_MS = 95;

  let memCache = {};
  let sessionHits = {};
  try {
    memCache = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') || {};
  } catch (e) { memCache = {}; }
  try {
    sessionHits = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}') || {};
  } catch (e) { sessionHits = {}; }

  function saveCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(memCache)); } catch (e) {}
  }

  function saveSession() {
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionHits)); } catch (e) {}
  }

  function fnvHex(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ('00000000' + h.toString(16)).slice(-6);
  }

  function cleanSlug(slug) {
    const s = String(slug || '').toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
    if (s.length <= 42) return s || 'unknown';
    return s.slice(0, 34) + '_' + fnvHex(s);
  }

  function storyKey(slug) {
    return 'st_' + cleanSlug(slug);
  }

  function chapterKey(slug, chId) {
    return 'ch_' + cleanSlug(slug) + '_' + String(chId);
  }

  const SITE_KEY = 'site_total_reads';

  function vnTodayStr() {
    try {
      const vn = new Date(Date.now() + 7 * 3600 * 1000);
      return vn.toISOString().slice(0, 10);
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function dailySiteKey(dateStr) {
    return 'gh_day_' + (dateStr || vnTodayStr());
  }

  function dailyStoryKey(slug, dateStr) {
    return 'gh_sday_' + (dateStr || vnTodayStr()) + '_' + cleanSlug(slug);
  }

  function formatCount(n) {
    const num = Math.max(0, Number(n) || 0);
    return num.toLocaleString('vi-VN');
  }

  function getCachedRaw(key, allowStale) {
    const entry = memCache[key];
    if (!entry || typeof entry.v !== 'number') return null;
    if (!allowStale && (Date.now() - (entry.t || 0) > CACHE_TTL_MS)) return null;
    return entry.v;
  }

  function setCachedRaw(key, val) {
    const prev = (memCache[key] && typeof memCache[key].v === 'number') ? memCache[key].v : 0;
    const num = Math.max(prev, Number(val) || 0);
    memCache[key] = { v: num, t: Date.now() };
    saveCache();
    return num;
  }

  // Sliding-window rate-limited queue
  const recentTimestamps = [];
  const highQueue = [];
  let normalQueue = [];
  const inflight = new Map();
  let timerId = null;

  function pruneWindow() {
    const cutoff = Date.now() - WINDOW_MS;
    while (recentTimestamps.length > 0 && recentTimestamps[0] < cutoff) {
      recentTimestamps.shift();
    }
  }

  function scheduleDrain() {
    if (timerId !== null) return;
    if (highQueue.length === 0 && normalQueue.length === 0) return;

    pruneWindow();
    const now = Date.now();
    let waitMs = 0;

    if (recentTimestamps.length >= MAX_PER_WINDOW) {
      waitMs = Math.max(120, (recentTimestamps[0] + WINDOW_MS) - now + 60);
    } else if (recentTimestamps.length > 0) {
      const sinceLast = now - recentTimestamps[recentTimestamps.length - 1];
      if (sinceLast < MIN_GAP_MS) waitMs = MIN_GAP_MS - sinceLast;
    }

    timerId = setTimeout(() => {
      timerId = null;
      drainStep();
    }, waitMs);
  }

  async function executeRequest(action, key, keepalive, attempt) {
    const url = `${API_BASE}/${action}/${NAMESPACE}/${encodeURIComponent(key)}`;
    try {
      const res = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        keepalive: !!keepalive
      });
      if (res.status === 404 || res.status === 400) {
        // Counter not created yet -> 0 views
        return setCachedRaw(key, 0);
      }
      if (res.status === 429 && (attempt || 0) < 2) {
        const retryHeader = Number(res.headers.get('Retry-After')) || 2500;
        const delay = retryHeader < 50 ? retryHeader * 1000 : retryHeader;
        await new Promise(r => setTimeout(r, Math.min(5000, Math.max(1500, delay))));
        return executeRequest(action, key, keepalive, (attempt || 0) + 1);
      }
      if (!res.ok) {
        const fallback = getCachedRaw(key, true);
        return fallback !== null ? fallback : 0;
      }
      const data = await res.json();
      const val = (data && typeof data.value === 'number') ? data.value : (Number(data && data.value) || 0);
      return setCachedRaw(key, val);
    } catch (err) {
      const fallback = getCachedRaw(key, true);
      return fallback !== null ? fallback : 0;
    }
  }

  function drainStep() {
    pruneWindow();
    if (recentTimestamps.length >= MAX_PER_WINDOW) {
      scheduleDrain();
      return;
    }
    const item = highQueue.length > 0 ? highQueue.shift() : normalQueue.shift();
    if (!item) return;

    recentTimestamps.push(Date.now());
    executeRequest(item.action, item.key, item.keepalive, 0)
      .then(val => {
        inflight.delete(item.dedupKey);
        item.resolve(val);
      })
      .catch(() => {
        inflight.delete(item.dedupKey);
        item.resolve(getCachedRaw(item.key, true) || 0);
      });

    if (highQueue.length > 0 || normalQueue.length > 0) {
      scheduleDrain();
    }
  }

  function enqueue(action, key, priority, tag, keepalive) {
    if (action === 'get') {
      if (inflight.has('hit::' + key)) return inflight.get('hit::' + key);
      const fresh = getCachedRaw(key, false);
      if (fresh !== null) return Promise.resolve(fresh);
    }
    const dedupKey = action + '::' + key;
    if (inflight.has(dedupKey)) return inflight.get(dedupKey);

    const p = new Promise(resolve => {
      const job = { action, key, dedupKey, tag: tag || '', keepalive: !!keepalive, resolve };
      if (priority === 'high') {
        highQueue.push(job);
      } else {
        normalQueue.push(job);
      }
      scheduleDrain();
    });
    inflight.set(dedupKey, p);
    return p;
  }

  function cancelNormalByTag(tag) {
    normalQueue = normalQueue.filter(item => {
      if (item.tag === tag) {
        inflight.delete(item.dedupKey);
        item.resolve(getCachedRaw(item.key, true));
        return false;
      }
      return true;
    });
  }

  function hitOncePerSession(key, keepalive) {
    if (sessionHits[key]) {
      return enqueue('get', key, 'high', 'session', keepalive);
    }
    sessionHits[key] = 1;
    saveSession();
    return enqueue('hit', key, 'high', 'session', keepalive);
  }

  global.SCDViews = {
    format: formatCount,

    getCachedSite: function () {
      return getCachedRaw(SITE_KEY, true);
    },

    getCachedStory: function (slug) {
      return getCachedRaw(storyKey(slug), true);
    },

    getCachedChapter: function (slug, chId) {
      return getCachedRaw(chapterKey(slug, chId), true);
    },

    // Record homepage visit (1x per session) and return total library views
    touchSite: function () {
      const dKey = dailySiteKey();
      if (!sessionHits[dKey]) {
        sessionHits[dKey] = 1;
        saveSession();
        enqueue('hit', dKey, 'normal', 'daily', true);
      }
      return hitOncePerSession(SITE_KEY, false);
    },

    fetchSiteViews: function (force) {
      if (force) delete memCache[SITE_KEY];
      return enqueue('get', SITE_KEY, 'high', 'site', false);
    },

    fetchDailySiteViews: function (dateStr, force) {
      const k = dailySiteKey(dateStr);
      if (force) delete memCache[k];
      return enqueue('get', k, 'high', 'daily', false);
    },

    fetchRawKey: function (rawKey, force) {
      if (force) delete memCache[rawKey];
      return enqueue('get', rawKey, 'normal', 'analytics', false);
    },

    clearCache: function () {
      memCache = {};
      saveCache();
    },

    fetchStoryViews: function (slug, priority, tag) {
      return enqueue('get', storyKey(slug), priority || 'normal', tag || 'story', false);
    },

    fetchChapterViews: function (slug, chId, priority, tag) {
      return enqueue('get', chapterKey(slug, chId), priority || 'normal', tag || 'toc', false);
    },

    // Called when reader opens/unlocks a readable chapter: increments chapter, story, and site total (1x per chapter per session)
    recordChapterRead: async function (slug, chId) {
      const cKey = chapterKey(slug, chId);
      const sKey = storyKey(slug);
      const alreadyRead = !!sessionHits[cKey];

      if (alreadyRead) {
        const [chVal, stVal] = await Promise.all([
          enqueue('get', cKey, 'high', 'active', false),
          enqueue('get', sKey, 'high', 'active', false)
        ]);
        return { chapterViews: chVal, storyViews: stVal };
      }

      sessionHits[cKey] = 1;
      saveSession();

      const [chVal, stVal] = await Promise.all([
        enqueue('hit', cKey, 'high', 'active', false),
        enqueue('hit', sKey, 'high', 'active', false),
        enqueue('hit', SITE_KEY, 'high', 'active', true),
        enqueue('hit', dailySiteKey(), 'normal', 'daily', true),
        enqueue('hit', dailyStoryKey(slug), 'normal', 'daily', true)
      ]);
      return { chapterViews: chVal, storyViews: stVal };
    },

    // Called when reader clicks an external WordPress-only story card
    recordExternalStoryClick: function (slug) {
      const sKey = storyKey(slug);
      if (sessionHits[sKey]) return;
      sessionHits[sKey] = 1;
      saveSession();
      enqueue('hit', sKey, 'high', 'ext', true);
      enqueue('hit', SITE_KEY, 'high', 'ext', true);
      enqueue('hit', dailySiteKey(), 'normal', 'daily', true);
      enqueue('hit', dailyStoryKey(slug), 'normal', 'daily', true);
    },

    cancelTag: cancelNormalByTag
  };
})(window);
