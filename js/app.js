/**
 * 星穹智库 - AAA 游戏客户端级沉浸式画廊与全屏舞台控制器
 */
import { DataBankStore, getPathMeta, getElementMeta } from './store.js';
import { uiAudio } from './audio.js';

const APPEND_PAGE_SIZE = 24;
const store = new DataBankStore();
const OSS_IMAGE_HOSTS = new Set(['act-upload.mihoyo.com', 'uploadstatic.mihoyo.com']);

function getInitialPageSize() {
  return window.innerWidth <= 640 ? 16 : 24;
}

/** 针对米游社 OSS 图床自动拼接缩放与 WebP 转码参数（动图 .gif 原样跳过，保留原图清晰度用于全屏灯箱） */
function optimizeImageUrl(url, preset = 'card-portrait') {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return url || '';
  if (url.includes('x-oss-process=')) return url;
  try {
    const parsed = new URL(url);
    if (!OSS_IMAGE_HOSTS.has(parsed.hostname)) return url;
    if (parsed.pathname.toLowerCase().endsWith('.gif')) return url;

    const isMobile = window.innerWidth <= 640;
    let width = 480;
    let quality = 82;

    switch (preset) {
      case 'card-portrait':
        width = isMobile ? 360 : 480;
        quality = isMobile ? 80 : 82;
        break;
      case 'card-square':
        width = 240;
        quality = 80;
        break;
      case 'hero':
        width = isMobile ? 720 : 1200;
        quality = isMobile ? 84 : 86;
        break;
      case 'backdrop':
        width = 240;
        quality = 60;
        break;
      case 'eidolon-stage':
        width = isMobile ? 480 : 640;
        quality = isMobile ? 84 : 86;
        break;
      case 'icon':
        width = 128;
        quality = 80;
        break;
      case 'video-cover':
        width = 540;
        quality = 80;
        break;
      default:
        width = 480;
        quality = 82;
    }

    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}x-oss-process=image/resize,w_${width}/format,webp/quality,q_${quality}`;
  } catch {
    return url;
  }
}

const ELEMENT_THEMES = new Set(['quantum', 'imaginary', 'fire', 'ice', 'lightning', 'wind', 'physical']);

const THEME_PARTICLE_COLORS = {
  quantum: ['235, 208, 150', '166, 144, 255', '255, 255, 255'],
  imaginary: ['246, 221, 156', '255, 240, 194', '255, 255, 255'],
  fire: ['235, 208, 150', '255, 166, 120', '255, 242, 224'],
  ice: ['235, 208, 150', '156, 224, 255', '242, 250, 255'],
  lightning: ['235, 208, 150', '214, 158, 255', '255, 255, 255'],
  wind: ['235, 208, 150', '136, 242, 198', '244, 255, 250'],
  physical: ['235, 208, 150', '224, 232, 248', '255, 255, 255'],
  gold: ['235, 208, 150', '255, 242, 204', '255, 255, 255'],
  amber: ['255, 214, 124', '235, 208, 150', '255, 248, 226'],
  nebula: ['235, 208, 150', '194, 166, 255', '255, 255, 255'],
  azure: ['164, 216, 255', '235, 208, 150', '240, 248, 255'],
  emerald: ['126, 232, 186', '235, 208, 150', '244, 255, 250'],
  silver: ['214, 224, 240', '255, 255, 255', '235, 208, 150'],
  crimson: ['246, 134, 148', '196, 128, 255', '255, 240, 242'],
};

const BOOK_PROGRESS_KEY = 'hsr_book_progress_v1';
const BOOK_FONT_PRESETS = { small: 15, medium: 17, large: 20 };

const state = {
  categoryId: 'characters',
  categoryReqSeq: 0,
  viewerReqSeq: 0,
  filters: {},
  mobileFilterOpen: false,
  keyword: '',
  sort: 'default',
  globalScope: false,
  allMatched: [],
  renderedCount: 0,
  viewerHistory: [],
  viewer: {
    open: false,
    item: null,
    tab: 'overview',
    subIndex: 0,
    galleryIdx: 0,
    skillIdx: 0,
    eidolonIdx: 0,
    eidolonExpandAll: false,
    relicExpandAll: false,
    voiceLang: '中',
    voiceType: 'all',
    voiceQuery: '',
    detailLoading: false,
    detailError: '',
    fontSize: Number(localStorage.getItem('hsr_reader_font_size')) || 17,
  },
  audio: {
    instance: null,
    activeBtn: null,
    activeUrl: '',
  },
};

const dom = {
  navTabs: document.getElementById('nav-tabs'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  searchKbdHint: document.getElementById('search-kbd-hint'),
  globalScopeBtn: document.getElementById('global-scope-btn'),

  filterRibbon: document.getElementById('filter-ribbon'),
  mobileFilterToggle: document.getElementById('mobile-filter-toggle'),
  mobileFilterLabel: document.getElementById('mobile-filter-label'),
  mobileFilterClear: document.getElementById('mobile-filter-clear'),
  filterGroups: document.getElementById('filter-groups'),
  resultCount: document.getElementById('result-count'),
  sortSelect: document.getElementById('sort-select'),

  galleryGrid: document.getElementById('gallery-grid'),
  loadMoreBar: document.getElementById('load-more-bar'),
  loadMoreBtn: document.getElementById('load-more-btn'),
  loadMoreHint: document.getElementById('load-more-hint'),
  stageState: document.getElementById('stage-state'),
  footerMetaInfo: document.getElementById('footer-meta-info'),

  detailViewer: document.getElementById('detail-viewer'),
  viewerBackdropArt: document.getElementById('viewer-backdrop-art'),
  stageBgWatermark: document.getElementById('stage-bg-watermark'),
  particlesCanvas: document.getElementById('viewer-particles-canvas'),
  viewerBackBtn: document.getElementById('viewer-back-btn'),
  viewerPrevArchiveBtn: document.getElementById('viewer-prev-archive-btn'),
  viewerCrumb: document.getElementById('viewer-crumb'),
  viewerPrevBtn: document.getElementById('viewer-prev-btn'),
  viewerNextBtn: document.getElementById('viewer-next-btn'),
  viewerCloseBtn: document.getElementById('viewer-close-btn'),
  viewerBody: document.getElementById('viewer-body'),
  copyToast: document.getElementById('copy-toast'),

  artLightbox: document.getElementById('art-lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxCaption: document.getElementById('lightbox-caption'),
  lightboxCloseBtn: document.getElementById('lightbox-close-btn'),

  deepSearchTrigger: document.getElementById('deep-search-trigger'),
  deepSearchModal: document.getElementById('deep-search-modal'),
  deepSearchBackdrop: document.getElementById('deep-search-backdrop'),
  deepSearchClose: document.getElementById('deep-search-close'),
  deepSearchInput: document.getElementById('deep-search-input'),
  deepSearchClear: document.getElementById('deep-search-clear'),
  deepSearchTabs: document.getElementById('deep-search-tabs'),
  deepSearchResults: document.getElementById('deep-search-results'),

  glossaryPopover: document.getElementById('glossary-popover'),
  glossaryPopoverTerm: document.getElementById('glossary-popover-term'),
  glossaryPopoverBadge: document.getElementById('glossary-popover-badge'),
  glossaryPopoverPath: document.getElementById('glossary-popover-path'),
  glossaryPopoverSummary: document.getElementById('glossary-popover-summary'),
  glossaryPopoverSearch: document.getElementById('glossary-popover-search'),

  sfxToggleBtn: document.getElementById('sfx-toggle-btn'),
  bookmarkDrawerTrigger: document.getElementById('bookmark-drawer-trigger'),
  bookmarkCountBadge: document.getElementById('bookmark-count-badge'),
  viewerBookmarkBtn: document.getElementById('viewer-bookmark-btn'),
  bookmarkDrawer: document.getElementById('bookmark-drawer'),
  bookmarkDrawerBackdrop: document.getElementById('bookmark-drawer-backdrop'),
  bookmarkDrawerClose: document.getElementById('bookmark-drawer-close'),
  bookmarkDrawerTotal: document.getElementById('bookmark-drawer-total'),
  bookmarkFilterTabs: document.getElementById('bookmark-filter-tabs'),
  bookmarkList: document.getElementById('bookmark-list'),
  bookmarkExportBtn: document.getElementById('bookmark-export-btn'),
  bookmarkImportBtn: document.getElementById('bookmark-import-btn'),
  bookmarkImportInput: document.getElementById('bookmark-import-input'),
};

const BOOKMARK_STORAGE_KEY = 'astral_bookmarks_v1';
let bookmarkState = loadBookmarksFromStorage();
let bookmarkFilterCat = 'all';

let holoRafId = 0;
let deepSearchTimer = 0;
let deepSearchSeq = 0;
let deepSearchCatFilter = 'all';
let pendingLocateContext = null;
let glossaryHideTimer = 0;
let activeGlossaryTermText = '';

let loadObserver = null;
let toastTimer = null;

/** 前景轻量金色星尘粒子引擎（仅全屏详情打开时运行，关闭即销毁帧循环） */
class StardustCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.particles = [];
    this.rafId = null;
    this.theme = 'gold';
    this.width = 0;
    this.height = 0;
    this.running = false;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
    this._tick = this._tick.bind(this);
    this._onResize = this._onResize.bind(this);
  }

  setTheme(theme) {
    this.theme = THEME_PARTICLE_COLORS[theme] ? theme : 'gold';
    const palette = THEME_PARTICLE_COLORS[this.theme];
    this.particles.forEach((p, i) => {
      p.rgb = palette[i % palette.length];
    });
    if (!this.running && this.reducedMotion && this.ctx) {
      this._drawFrame(0);
    }
  }

  start(theme = 'gold') {
    if (!this.canvas || !this.ctx) return;
    this.theme = THEME_PARTICLE_COLORS[theme] ? theme : 'gold';
    this._onResize();
    if (!this.particles.length) {
      this._initParticles(30);
    } else {
      this.setTheme(this.theme);
    }
    window.addEventListener('resize', this._onResize);
    if (this.reducedMotion) {
      this._drawFrame(0);
      return;
    }
    if (this.running) return;
    this.running = true;
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this._onResize);
    if (this.ctx && this.width && this.height) {
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  _onResize() {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _initParticles(count) {
    const palette = THEME_PARTICLE_COLORS[this.theme];
    this.particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * (this.width || 1440),
      y: Math.random() * (this.height || 900),
      r: 0.7 + Math.random() * 1.45,
      vy: -(0.12 + Math.random() * 0.24),
      vx: (Math.random() - 0.5) * 0.1,
      alpha: 0.16 + Math.random() * 0.36,
      phase: Math.random() * Math.PI * 2,
      isSpark: i % 7 === 0,
      rgb: palette[i % palette.length],
    }));
  }

  _tick(now) {
    if (!this.running) return;
    this._drawFrame(now || 0);
    this.rafId = requestAnimationFrame(this._tick);
  }

  _drawFrame(now) {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);
    const t = now * 0.001;

    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (this.running) {
        p.y += p.vy;
        p.x += p.vx + Math.sin(t * 0.6 + p.phase) * 0.06;
        if (p.y < -12) {
          p.y = this.height + 12;
          p.x = Math.random() * this.width;
        }
        if (p.x < -12) p.x = this.width + 12;
        if (p.x > this.width + 12) p.x = -12;
      }

      const twinkle = 0.62 + 0.38 * Math.sin(t * 1.4 + p.phase);
      const a = p.alpha * twinkle;
      ctx.fillStyle = `rgba(${p.rgb}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      // 少数星尘附加极细十字星芒
      if (p.isSpark) {
        const arm = p.r * 3.8;
        ctx.strokeStyle = `rgba(${p.rgb}, ${(a * 0.65).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.moveTo(p.x - arm, p.y);
        ctx.lineTo(p.x + arm, p.y);
        ctx.moveTo(p.x, p.y - arm);
        ctx.lineTo(p.x, p.y + arm);
        ctx.stroke();
      }
    }
  }
}

const stardust = new StardustCanvas(dom.particlesCanvas);

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightText(text, keyword) {
  const safe = escapeHtml(text);
  const q = keyword.trim();
  if (!q) return safe;
  const tokens = q
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!tokens.length) return safe;
  return safe.replace(new RegExp(`(${tokens.join('|')})`, 'gi'), '<mark class="search-hit">$1</mark>');
}

const NUM_HL_RE = /(【[+-]?\d+(?:\.\d+)?%?(?:\/[+-]?\d+(?:\.\d+)?%?)+】|【[\d.+\-~～/%]+】|[+-]?\d+(?:\.\d+)?(?:[~～\-]\d+(?:\.\d+)?)?%|[+-]?\d+(?:\.\d+)?(?:[~～\-]\d+(?:\.\d+)?)?(?=[点层名次个件秒回星倍级位枚种段])|(?<=(?:大于等于|小于等于|不低于|不超过|高于|低于|大于|小于|达到|超过|等于|提高|降低|减少|增加|回复|消耗|上限为|上限提高|间隔|每隔|最多|每|满))\d+(?:\.\d+)?)/g;

/** 对技能、叠影、遗器套装与奇物效用描述中的数值及【...】做统一香槟金高亮（跳过 HTML 标签不破坏标记） */
function highlightLoreNumbers(safeText) {
  const parts = String(safeText ?? '').split(/(<[^>]+>)/g);
  let hlDepth = 0;
  return parts.map((part) => {
    if (!part) return '';
    if (part.startsWith('<')) {
      if (/^<span\b[^>]*class="[^"]*\bnum-hl\b/i.test(part) || /^<mark\b/i.test(part)) {
        hlDepth += 1;
      } else if (/^<\/(?:span|mark)>/i.test(part) && hlDepth > 0) {
        hlDepth -= 1;
      }
      return part;
    }
    if (hlDepth > 0) return part;
    return part.replace(NUM_HL_RE, '<span class="num-hl">$&</span>');
  }).join('');
}

/** 对长篇考据正文中的世界观专有名词标注交互式微光虚线词条（同段仅首次高亮，不破坏 HTML 标签） */
function annotateGlossaryTerms(safeHtml) {
  const matchers = store.glossaryMatchers;
  if (!matchers || !matchers.length) return safeHtml;

  const seenInPara = new Set();
  const tokenPattern = matchers.map((m) => {
    const esc = m.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return /^[A-Za-z0-9_-]+$/.test(m.text) ? `(?<![A-Za-z0-9])${esc}(?![A-Za-z0-9])` : esc;
  }).join('|');
  if (!tokenPattern) return safeHtml;

  const textLookup = new Map(matchers.map((m) => [m.text, m.id]));
  const combinedRe = new RegExp(`(${tokenPattern})`, 'g');

  const parts = String(safeHtml ?? '').split(/(<[^>]+>)/g);
  let skipDepth = 0;
  return parts.map((part) => {
    if (!part) return '';
    if (part.startsWith('<')) {
      if (/^<(?:span\b[^>]*class="[^"]*\bnum-hl\b|mark\b|button\b)/i.test(part)) {
        skipDepth += 1;
      } else if (/^<\/(?:span|mark|button)>/i.test(part) && skipDepth > 0) {
        skipDepth -= 1;
      }
      return part;
    }
    if (skipDepth > 0) return part;
    return part.replace(combinedRe, (hit) => {
      const termId = textLookup.get(hit);
      if (!termId || seenInPara.has(termId)) return hit;
      seenInPara.add(termId);
      return `<button type="button" class="glossary-term" data-glossary-id="${escapeHtml(termId)}" data-glossary-word="${escapeHtml(hit)}">${hit}</button>`;
    });
  }).join('');
}

function formatParagraphs(text, keyword = '', { highlightNumbers = false, glossary = false } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return '<p>暂无考据记录。</p>';
  return raw
    .split(/\n{2,}/)
    .map((p) => {
      let html = highlightText(p.trim(), keyword).replace(/\n/g, '<br />');
      if (highlightNumbers) {
        html = highlightLoreNumbers(html);
      }
      if (glossary) {
        html = annotateGlossaryTerms(html);
      }
      return `<p>${html}</p>`;
    })
    .join('');
}

/** 缩短过长的立绘多图切换标题，防止折行遮挡立绘 */
function compactArtLabel(name) {
  const raw = String(name || '立绘').trim();
  if (raw.length <= 8) return raw;
  return `${raw.slice(0, 7)}…`;
}

/** 书籍阅读进度本地持久化读写工具 */
function getBookProgressMap() {
  try {
    const raw = localStorage.getItem(BOOK_PROGRESS_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch {
    return {};
  }
}

function getBookProgress(bookId) {
  const map = getBookProgressMap();
  const entry = map[bookId];
  if (!entry || typeof entry !== 'object') return null;
  const readVols = Array.isArray(entry.readVols) ? entry.readVols : [];
  return {
    lastVol: Math.max(0, Number(entry.lastVol) || 0),
    readVols,
  };
}

function recordBookVolumeRead(bookId, volIndex) {
  if (!bookId) return;
  try {
    const map = getBookProgressMap();
    const cur = map[bookId] && typeof map[bookId] === 'object' ? map[bookId] : { lastVol: 0, readVols: [] };
    const set = new Set(Array.isArray(cur.readVols) ? cur.readVols : []);
    const idx = Math.max(0, Number(volIndex) || 0);
    set.add(idx);
    map[bookId] = {
      lastVol: idx,
      readVols: Array.from(set).sort((a, b) => a - b),
      updatedAt: Date.now(),
    };
    localStorage.setItem(BOOK_PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // 隐私模式或存储满时静默降级
  }
}

function getBookReadBadgeText(item) {
  const prog = getBookProgress(item.id);
  if (!prog || !prog.readVols.length) return '';
  const total = Array.isArray(item.volumes) ? item.volumes.length : (Number(item.volumeCount) || 0);
  if (total > 0 && prog.readVols.length >= total) return '✦ 已读完';
  return total > 0 ? `已读 ${prog.readVols.length}/${total}` : `已读 ${prog.readVols.length} 卷`;
}

function syncBookCardReadBadge(bookId) {
  const card = dom.galleryGrid?.querySelector(`.gallery-card[data-category-id="books"][data-item-id="${CSS.escape(bookId)}"]`);
  if (!card) return;
  const item = store.findItem('books', bookId);
  if (!item) return;
  const text = getBookReadBadgeText(item);
  let badge = card.querySelector('.gallery-card__read-badge');
  if (!text) {
    badge?.remove();
    return;
  }
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'gallery-card__read-badge';
    card.appendChild(badge);
  }
  badge.textContent = text;
}

/** 识别道具是否为列车留声机碟片/唱片 */
function isRecordDiscItem(item) {
  const sub = String(item?.subCategory || '');
  const grp = String(item?.itemGroup || '');
  return /碟片|唱片|留声机|曲目/.test(sub) || /碟片|唱片/.test(grp);
}

/** 获取当前详情字号档位（small | medium | large） */
function getBookFontPreset() {
  if (state.viewer.fontSize <= 15) return 'small';
  if (state.viewer.fontSize >= 19) return 'large';
  return 'medium';
}

/** 计算详情舞台的动态属性氛围主题 */
function resolveViewerTheme(item) {
  if (!item) return 'gold';
  const cat = item._categoryId || state.categoryId;
  if (cat === 'characters') {
    if (item.element && ELEMENT_THEMES.has(item.element)) return item.element;
    return Number(item.rarity) === 4 ? 'nebula' : 'gold';
  }
  if (cat === 'lightcones') {
    const r = Number(item.rarity) || 4;
    if (r >= 5) return 'amber';
    if (r === 4) return 'nebula';
    return 'azure';
  }
  if (cat === 'curios') {
    if (item.curioType === 'negative' || item.curioTypeLabel === '负面奇物') return 'crimson';
    if (item.curioTypeLabel === '加权奇物' || item.category === '加权奇物') return 'amber';
    if (Number(item.rarity) >= 3 || item.curioTypeLabel === '3星奇物') return 'gold';
    return 'azure';
  }
  if (cat === 'items') {
    const r = Number(item.rarity) || 3;
    if (r >= 5) return 'amber';
    if (r === 4) return 'nebula';
    if (r === 3) return 'azure';
    if (r === 2) return 'emerald';
    return 'silver';
  }
  if (cat === 'relics') {
    return item.relicType === 'planar' ? 'nebula' : 'gold';
  }
  if (cat === 'books') {
    const w = String(item.world || '');
    if (w.includes('雅利洛')) return 'ice';
    if (w.includes('仙舟')) return 'wind';
    if (w.includes('匹诺康尼')) return 'amber';
    if (w.includes('黑塔')) return 'azure';
    if (w.includes('二相')) return 'nebula';
    return 'gold';
  }
  if (cat === 'enemies') {
    if (String(item.enemyType || '').includes('首领')) return 'crimson';
    if (String(item.enemyType || '').includes('精英')) return 'amber';
    return 'azure';
  }
  if (cat === 'blessings') {
    const p = item.path || '';
    if (p === 'abundance' || p === 'wind') return 'emerald';
    if (p === 'nihility' || p === 'quantum' || p === 'remembrance') return 'nebula';
    if (p === 'destruction' || p === 'elation') return 'crimson';
    if (p === 'preservation' || p === 'harmony') return 'amber';
    if (p === 'erudition' || p === 'hunt') return 'azure';
    return 'gold';
  }
  if (cat === 'events') {
    return String(item.world || '').includes('差分') ? 'amber' : 'nebula';
  }
  if (cat === 'achievements') {
    return 'gold';
  }
  return Number(item.rarity) === 4 ? 'nebula' : 'gold';
}

/** 生成背景中层命途图标水印或星轨罗盘 SVG（供舞台同心嵌入或全屏底衬复用） */
function buildStageWatermarkHtml(item) {
  const pathMeta = item?.path ? getPathMeta(item.path, item.pathLabel) : null;
  if (pathMeta && pathMeta.icon) {
    return `<img src="${escapeHtml(pathMeta.icon)}" alt="" referrerpolicy="no-referrer" />`;
  }
  return `
    <svg viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="100" cy="100" r="88" stroke="#ebd096" stroke-width="1.2" />
      <circle cx="100" cy="100" r="64" stroke="#ffffff" stroke-width="0.8" stroke-dasharray="4 8" />
      <path d="M100 10L112 88L190 100L112 112L100 190L88 112L10 100L88 88L100 10Z" stroke="#ebd096" stroke-width="1" />
    </svg>
  `;
}

/** 控制全屏底层背景水印：书籍端子保持在底层，其余舞台移入 .stage-hero 确保与展台严格同心 */
function renderStageWatermark(item) {
  if (!dom.stageBgWatermark) return;
  const cat = item?._categoryId || state.categoryId;
  if (cat === 'books') {
    dom.stageBgWatermark.innerHTML = buildStageWatermarkHtml(item);
    return;
  }
  dom.stageBgWatermark.innerHTML = '';
}

/** 单例语音音频停止与释放（绝不后台串音） */
function stopVoiceAudio() {
  if (state.audio.instance) {
    try {
      state.audio.instance.pause();
      state.audio.instance.removeAttribute('src');
      state.audio.instance.load();
    } catch {
      // 忽略清理异常
    }
    state.audio.instance = null;
  }
  if (state.audio.activeBtn) {
    state.audio.activeBtn.classList.remove('is-playing');
    state.audio.activeBtn.textContent = state.audio.activeBtn.dataset.idleLabel || '▶ 试听';
    state.audio.activeBtn = null;
  }
  state.audio.activeUrl = '';
  uiAudio.setVoicePlaying(false);
}

function toggleVoiceAudio(url, btnEl) {
  if (!url) return;
  if (state.audio.activeUrl === url && state.audio.instance && !state.audio.instance.paused) {
    stopVoiceAudio();
    return;
  }

  stopVoiceAudio();
  const audio = new Audio(url);
  state.audio.instance = audio;
  state.audio.activeUrl = url;
  state.audio.activeBtn = btnEl;
  btnEl.classList.add('is-playing');
  btnEl.textContent = btnEl.dataset.playingLabel || '■ 停止';
  uiAudio.setVoicePlaying(true);

  audio.addEventListener('ended', () => {
    if (state.audio.instance === audio) stopVoiceAudio();
  });
  audio.addEventListener('error', () => {
    if (state.audio.instance === audio) stopVoiceAudio();
  });
  audio.play().catch(() => {
    stopVoiceAudio();
  });
}

function renderNavTabs() {
  const frag = document.createDocumentFragment();
  const primaryCats = store.categories.filter((c) => c.primary !== false);
  const extraCats = store.categories.filter((c) => c.primary === false);

  primaryCats.forEach((cfg) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `nav-tab${cfg.id === state.categoryId ? ' is-active' : ''}`;
    btn.role = 'tab';
    btn.dataset.category = cfg.id;
    btn.setAttribute('aria-selected', String(cfg.id === state.categoryId));
    btn.textContent = cfg.title;
    frag.appendChild(btn);
  });

  if (extraCats.length) {
    const activeExtra = extraCats.find((c) => c.id === state.categoryId);
    const wrap = document.createElement('div');
    wrap.className = 'nav-more-wrap';
    wrap.id = 'nav-more-wrap';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.id = 'nav-more-btn';
    trigger.className = `nav-tab nav-more-btn${activeExtra ? ' is-active' : ''}`;
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `<span>${escapeHtml(activeExtra ? activeExtra.title : '更多智库')}</span><span class="nav-more-btn__caret" aria-hidden="true">▾</span>`;

    const menu = document.createElement('div');
    menu.className = 'nav-more-menu';
    menu.id = 'nav-more-menu';
    menu.role = 'menu';
    menu.hidden = true;
    const countsMeta = store.meta?.counts || {};
    menu.innerHTML = extraCats.map((cfg) => {
      const cnt = countsMeta[cfg.id]?.synced;
      const active = cfg.id === state.categoryId;
      return `
        <button
          type="button"
          class="nav-more-item${active ? ' is-active' : ''}"
          role="menuitem"
          data-category="${escapeHtml(cfg.id)}"
        >
          <span class="nav-more-item__mark" aria-hidden="true">${active ? '✦' : '◇'}</span>
          <span class="nav-more-item__name">${escapeHtml(cfg.title)}</span>
          ${cnt ? `<span class="nav-more-item__count">${cnt}</span>` : ''}
        </button>
      `;
    }).join('');

    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    frag.appendChild(wrap);
  }
  dom.navTabs.replaceChildren(frag);
}

function syncMobileFilterUI() {
  if (!dom.filterRibbon) return;
  const hasGroups = dom.filterGroups && dom.filterGroups.children.length > 0;
  const activeCount = Object.keys(state.filters).length;

  dom.filterRibbon.classList.toggle('is-expanded', state.mobileFilterOpen && hasGroups);
  if (dom.mobileFilterToggle) {
    dom.mobileFilterToggle.hidden = !hasGroups;
    dom.mobileFilterToggle.setAttribute('aria-expanded', String(state.mobileFilterOpen && hasGroups));
    dom.mobileFilterToggle.classList.toggle('has-active', activeCount > 0);
  }
  if (dom.mobileFilterLabel) {
    dom.mobileFilterLabel.textContent = activeCount > 0 ? `筛选 (${activeCount})` : '筛选';
  }
  if (dom.mobileFilterClear) {
    dom.mobileFilterClear.hidden = !hasGroups || activeCount === 0;
  }
}

function renderFilterRibbon() {
  const groups = store.getFilterGroups(state.categoryId);
  const frag = document.createDocumentFragment();

  if (!(state.globalScope && state.keyword.trim())) {
    groups.forEach((g) => {
      const wrap = document.createElement('div');
      wrap.className = 'ribbon-group';

      g.options.forEach((opt) => {
        const active = String(state.filters[g.key] ?? '') === String(opt.value);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ribbon-btn${g.iconOnly && opt.icon ? ' ribbon-btn--icon-only' : ''}${active ? ' is-active' : ''}`;
        btn.dataset.filterKey = g.key;
        btn.dataset.filterValue = opt.value;
        btn.title = `${opt.label} (${opt.count})`;
        btn.setAttribute('aria-pressed', String(active));

        if (opt.icon) {
          const iconClass = opt.iconType === 'path' ? 'ribbon-btn__icon ribbon-btn__icon--path' : 'ribbon-btn__icon';
          btn.innerHTML = `<img class="${iconClass}" src="${escapeHtml(opt.icon)}" alt="${escapeHtml(opt.label)}" referrerpolicy="no-referrer" />`;
          if (!g.iconOnly) {
            btn.innerHTML += `<span>${escapeHtml(opt.label)}</span>`;
          }
        } else {
          btn.textContent = opt.label;
        }
        wrap.appendChild(btn);
      });
      frag.appendChild(wrap);
    });
  }

  dom.filterGroups.replaceChildren(frag);
  syncMobileFilterUI();
}

/** 创建典藏画廊卡片（单侧 45° 斜切 + 金属光刃 + 名称上方星芒细线） */
function createGalleryCardElement(item, indexInList = 0) {
  const cat = item._categoryId || state.categoryId;
  const isAchListRow = cat === 'achievements' && !(state.globalScope && state.keyword.trim());
  const isSquare = !isAchListRow && (item._cardShape === 'square' || (cat !== 'characters' && cat !== 'lightcones'));
  const isPureChar = cat === 'characters' && item.isPurePortrait;

  const card = document.createElement('article');
  card.className = `gallery-card${isAchListRow ? ' gallery-card--achievement-row' : ''}${isSquare ? ' gallery-card--square' : ''}${isPureChar ? ' gallery-card--pure-portrait' : ''}`;
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', item.name);
  card.dataset.itemId = item.id;
  card.dataset.categoryId = cat;
  card.dataset.rarity = String(item.rarity || 4);
  if (item.curioType) card.dataset.curioType = item.curioType;

  if (isAchListRow) {
    const ver = String(item.version || '经典').trim();
    const era = ver.startsWith('4.')
      ? 'era-4'
      : ver.startsWith('3.')
        ? 'era-3'
        : ver.startsWith('2.')
          ? 'era-2'
          : 'era-1';
    const verLabel = /^\d/.test(ver) ? `v${ver}` : ver;
    const hasGuideImg = Array.isArray(item.guideSteps) && item.guideSteps.some((s) => s && s.image);
    card.dataset.achEra = era;
    card.innerHTML = `
      <span class="gallery-card__bevel" aria-hidden="true"></span>
      <div class="ach-row__medal" aria-hidden="true">
        <span class="ach-row__medal-outer"></span>
        <span class="ach-row__medal-inner">✦</span>
      </div>
      <div class="ach-row__body">
        <h3 class="ach-row__title">${highlightText(item.name, state.keyword)}</h3>
        <p class="ach-row__desc">${highlightText(item.desc || '点击查看成就详情与解锁指引', state.keyword)}</p>
      </div>
      <div class="ach-row__aside">
        <span class="ach-row__ver">${escapeHtml(verLabel)}</span>
        ${hasGuideImg
          ? '<span class="ach-row__guide">✦ 图文攻略</span>'
          : '<span class="ach-row__guide ach-row__guide--plain">详情 ›</span>'}
      </div>
    `;
    return card;
  }

  // 左上角无黑药丸托底：角色裸放属性与命途透明图标，方卡展示左金边文字标签，光锥不重复
  let cornerHtml = '';
  if (cat === 'characters') {
    const elMeta = item.element ? getElementMeta(item.element, item.elementLabel) : null;
    const pathMeta = item.path ? getPathMeta(item.path, item.pathLabel) : null;
    const imgs = [];
    if (elMeta && elMeta.icon) imgs.push(`<img src="${escapeHtml(elMeta.icon)}" alt="${escapeHtml(elMeta.label)}" referrerpolicy="no-referrer" />`);
    if (pathMeta && pathMeta.icon) imgs.push(`<img src="${escapeHtml(pathMeta.icon)}" alt="${escapeHtml(pathMeta.label)}" referrerpolicy="no-referrer" />`);
    if (imgs.length) {
      card.classList.add('gallery-card--has-corner-icons');
      cornerHtml = `<div class="gallery-card__corner-badges">${imgs.join('')}</div>`;
    }
  } else if (cat !== 'lightcones') {
    if (item.relicTypeLabel) {
      const cnt = Array.isArray(item.pieces) ? item.pieces.length : 0;
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.relicTypeLabel)}·${cnt}件</span></div>`;
    } else if (item.curioTypeLabel) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.curioTypeLabel)}</span></div>`;
    } else if (item.enemyType) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.enemyType)}</span></div>`;
    } else if (item.kind) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.kind)}</span></div>`;
    } else if (item.version) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">v${escapeHtml(item.version)}</span></div>`;
    } else if (item.itemGroup) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.itemGroup)}</span></div>`;
    } else if (item.world) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.world)}</span></div>`;
    }
  }

  const sectorTag = state.globalScope && state.keyword.trim()
    ? `<span class="gallery-card__sector-tag">${escapeHtml(item._categoryTitle)}</span>`
    : '';
  const bookReadText = (!sectorTag && cat === 'books') ? getBookReadBadgeText(item) : '';
  const bookReadBadge = bookReadText
    ? `<span class="gallery-card__read-badge">${escapeHtml(bookReadText)}</span>`
    : '';

  const rawImg = item.cardImage || item.figureImage || item.avatarIcon || '';
  const rawFallback = item.fallbackCardImage || item.figureImage || item.avatarIcon || '';
  const optImg = optimizeImageUrl(rawImg, isSquare ? 'card-square' : 'card-portrait');
  const isPriority = indexInList < 6;

  // 无封面图板块（成就 / 繁育祝福等）改用高质感几何徽章卡面
  let mediaInnerHtml = '';
  if (optImg) {
    mediaInnerHtml = `<img class="gallery-card__img" src="${escapeHtml(optImg)}" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" loading="${isPriority ? 'eager' : 'lazy'}" decoding="async"${isPriority ? ' fetchpriority="high"' : ''} />`;
  } else {
    card.classList.add('gallery-card--emblem');
    const emblemGlyph = cat === 'achievements' ? '✧' : '✦';
    const emblemSub = cat === 'achievements'
      ? (item.desc || '开拓成就')
      : (item.requirement || item.pathLabel || item.kind || '模拟宇宙');
    mediaInnerHtml = `
      <div class="gallery-emblem" aria-hidden="true">
        <div class="gallery-emblem__ring"></div>
        <div class="gallery-emblem__glyph">${emblemGlyph}</div>
        ${emblemSub ? `<div class="gallery-emblem__sub">${escapeHtml(emblemSub)}</div>` : ''}
      </div>
    `;
  }

  const weakStripHtml = (cat === 'enemies' && Array.isArray(item.weakIcons) && item.weakIcons.length)
    ? `<div class="gallery-card__weak-strip">${item.weakIcons.slice(0, 5).map((u) => `<img src="${escapeHtml(optimizeImageUrl(u, 'icon'))}" data-raw-src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer" />`).join('')}</div>`
    : '';

  card.innerHTML = `
    <span class="gallery-card__bevel" aria-hidden="true"></span>
    ${cornerHtml}
    ${sectorTag}
    ${bookReadBadge}
    <div class="gallery-card__media">
      ${mediaInnerHtml}
    </div>
    <div class="gallery-card__footer">
      ${weakStripHtml}
      <span class="gallery-card__divider" aria-hidden="true"></span>
      <h3 class="gallery-card__title">${highlightText(item.name, state.keyword)}</h3>
    </div>
    <div class="gallery-card__rarity-bar"></div>
  `;

  const imgEl = card.querySelector('.gallery-card__img');
  if (imgEl) {
    if (cat === 'characters') {
      const applyCardPortraitFraming = () => {
        if (!imgEl.naturalWidth || !imgEl.naturalHeight) return;
        const ratio = imgEl.naturalWidth / imgEl.naturalHeight;
        if (ratio >= 1.38) {
          card.classList.add('gallery-card--wide-art', 'gallery-card--ultra-wide-art');
        } else if (ratio >= 0.92) {
          card.classList.remove('gallery-card--ultra-wide-art');
          card.classList.add('gallery-card--wide-art');
        } else {
          card.classList.remove('gallery-card--wide-art', 'gallery-card--ultra-wide-art');
        }
      };
      imgEl.addEventListener('load', applyCardPortraitFraming);
      if (imgEl.complete && imgEl.naturalWidth > 0) {
        applyCardPortraitFraming();
      }
    }

    if (optImg !== rawImg || (rawFallback && rawFallback !== rawImg)) {
      imgEl.addEventListener('error', () => {
        const stage = Number(imgEl.dataset.fallbackStage || 0);
        if (stage === 0 && rawImg && imgEl.src !== rawImg) {
          imgEl.dataset.fallbackStage = '1';
          imgEl.src = rawImg;
          return;
        }
        if (stage <= 1 && rawFallback && imgEl.src !== rawFallback) {
          imgEl.dataset.fallbackStage = '2';
          imgEl.src = rawFallback;
        }
      });
    }
  }

  return card;
}

function appendMoreCards() {
  if (state.renderedCount >= state.allMatched.length) {
    updateLoadMoreUI();
    return;
  }
  const batchSize = state.renderedCount === 0 ? getInitialPageSize() : APPEND_PAGE_SIZE;
  const startIdx = state.renderedCount;
  const nextSlice = state.allMatched.slice(startIdx, startIdx + batchSize);
  const frag = document.createDocumentFragment();
  nextSlice.forEach((item, idx) => frag.appendChild(createGalleryCardElement(item, startIdx + idx)));
  dom.galleryGrid.appendChild(frag);
  state.renderedCount += nextSlice.length;
  updateLoadMoreUI();
}

function updateLoadMoreUI() {
  const total = state.allMatched.length;
  const shown = state.renderedCount;
  if (total === 0 || shown >= total) {
    dom.loadMoreBar.hidden = true;
    return;
  }
  dom.loadMoreBar.hidden = false;
  dom.loadMoreHint.textContent = `已呈现 ${shown} / ${total} 条档案`;
}

function renderGallery() {
  const items = store.queryItems({
    categoryId: state.categoryId,
    filters: state.filters,
    keyword: state.keyword,
    sort: state.sort,
    globalScope: state.globalScope,
  });

  state.allMatched = items;
  state.renderedCount = 0;

  const isGlobal = state.globalScope && state.keyword.trim();
  const cfg = store.getCategoryConfig(state.categoryId);
  const rec = store.cache.get(state.categoryId);
  const totalCount = isGlobal ? items.length : (rec ? rec.items.length : 0);
  dom.resultCount.textContent = isGlobal
    ? `全库命中 ${items.length} 条`
    : `${cfg.title} · ${items.length}${items.length !== totalCount ? ` / ${totalCount}` : ''} 条`;

  const gridModeClass = !isGlobal && state.categoryId === 'achievements'
    ? ' gallery-grid--achievement-list'
    : (cfg.cardShape === 'square' && !isGlobal ? ' gallery-grid--compact' : '');
  dom.galleryGrid.className = `gallery-grid${gridModeClass}`;
  dom.galleryGrid.replaceChildren();

  if (items.length === 0) {
    dom.galleryGrid.hidden = true;
    dom.loadMoreBar.hidden = true;
    renderEmptyStage();
    return;
  }

  dom.stageState.hidden = true;
  dom.galleryGrid.hidden = false;
  appendMoreCards();
}

function renderLoadingStage(categoryTitle) {
  const cfg = store.getCategoryConfig(state.categoryId);
  const isAchList = state.categoryId === 'achievements';
  const isSquare = !isAchList && cfg.cardShape === 'square';
  const gridModeClass = isAchList
    ? ' gallery-grid--achievement-list'
    : (isSquare ? ' gallery-grid--compact' : '');
  const cardTypeClass = isAchList
    ? ' skeleton-card--row'
    : (isSquare ? ' skeleton-card--square' : '');

  dom.stageState.hidden = true;
  dom.loadMoreBar.hidden = true;
  dom.galleryGrid.hidden = false;
  dom.galleryGrid.className = `gallery-grid${gridModeClass}`;
  dom.resultCount.textContent = `正在调阅「${categoryTitle}」…`;

  const frag = document.createDocumentFragment();
  for (let i = 0; i < 8; i += 1) {
    const sk = document.createElement('div');
    sk.className = `skeleton-card${cardTypeClass}`;
    sk.setAttribute('aria-hidden', 'true');
    sk.innerHTML = isAchList
      ? '<span class="skeleton-card__line skeleton-card__line--title"></span><span class="skeleton-card__line skeleton-card__line--sub"></span>'
      : '<span class="skeleton-card__bar"></span>';
    frag.appendChild(sk);
  }
  dom.galleryGrid.replaceChildren(frag);
}

function renderEmptyStage() {
  dom.stageState.hidden = false;
  dom.stageState.innerHTML = `
    <h2>暂未找到匹配的档案</h2>
    <p>您可以清空当前筛选条件，或开启右上角「全库」在全部六大板块中检索。</p>
    <button type="button" class="btn-astral-line" id="stage-reset-btn">恢复全部展示</button>
  `;
  document.getElementById('stage-reset-btn')?.addEventListener('click', () => {
    uiAudio.playTab();
    state.filters = {};
    state.keyword = '';
    dom.searchInput.value = '';
    dom.searchClearBtn.hidden = true;
    renderFilterRibbon();
    renderGallery();
  });
}

function renderErrorStage(err) {
  dom.galleryGrid.replaceChildren();
  dom.galleryGrid.hidden = true;
  dom.loadMoreBar.hidden = true;
  dom.stageState.hidden = false;

  if (err && err.code === 'FILE_PROTOCOL') {
    dom.stageState.innerHTML = `
      <h2>请通过本地静态服务预览「星穹智库」</h2>
      <p>浏览器限制在 <code>file://</code> 路径直接异步读取 <code>data/*.json</code>。请双击根目录的 <strong>start-local.bat</strong> 启动预览，或运行：</p>
      <div class="stage-state__cmd">python -m http.server 8080 --bind 127.0.0.1</div>
      <button type="button" class="btn-astral-line" id="stage-retry-btn">已启动服务，重新加载</button>
    `;
  } else {
    dom.stageState.innerHTML = `
      <h2>图鉴数据加载受阻</h2>
      <p>${escapeHtml(err ? err.message : '未知错误')}</p>
      <button type="button" class="btn-astral-line" id="stage-retry-btn">重新加载</button>
    `;
  }
  document.getElementById('stage-retry-btn')?.addEventListener('click', () => switchCategory(state.categoryId, { forceReload: true }));
}

/** 详情可用导航轨列表（兼顾轻量摘要标记与已加载完整数据） */
function getViewerTabs(item) {
  const cat = item._categoryId || state.categoryId;
  if (cat === 'characters') {
    const hasSkills = Array.isArray(item.skills) ? item.skills.length > 0 : Boolean(item.hasSkills);
    const hasEidolons = Array.isArray(item.eidolons) ? item.eidolons.length > 0 : Boolean(item.hasEidolons);
    const storyCount = Array.isArray(item.stories) ? item.stories.length : (Number(item.storyCount) || 0);
    const hasVoices = Array.isArray(item.voices) ? item.voices.length > 0 : (Number(item.voiceCount) || 0) > 0;
    const hasAnims = (item.skills || []).some((s) => (s.entries || []).some((e) => e.demoAnim));
    const hasMedia = (Array.isArray(item.videos) && item.videos.length > 0) || hasAnims || Boolean(item.hasMedia);

    const tabs = [{ id: 'overview', label: '档案概览' }];
    if (hasSkills) {
      tabs.push({ id: 'skills', label: '技能行迹' });
    }
    if (hasEidolons) {
      tabs.push({ id: 'eidolons', label: '星魂' });
    }
    if (storyCount > 0) {
      tabs.push({ id: 'stories', label: `角色故事 (${storyCount})` });
    }
    if (hasVoices) {
      tabs.push({ id: 'voices', label: '语音档案' });
    }
    if (hasMedia) {
      tabs.push({ id: 'media', label: '角色影像' });
    }
    return tabs;
  }
  if (cat === 'lightcones') {
    const tabs = [
      { id: 'story', label: '光锥故事' },
      { id: 'skill', label: `叠影 · ${item.skillName || '效果'}` },
    ];
    if (store.getRelatedCharacters('lightcones', item.id).length > 0) {
      tabs.push({ id: 'chars', label: '关联角色' });
    }
    return tabs;
  }
  if (cat === 'relics') {
    const pieces = Array.isArray(item.pieces) ? item.pieces : [];
    const tabs = [{ id: 'overview', label: '套装效果' }];
    pieces.forEach((p, i) => {
      tabs.push({ id: `piece-${i}`, label: p.slot || `部位 ${i + 1}` });
    });
    if (store.getRelatedCharacters('relics', item.id).length > 0) {
      tabs.push({ id: 'chars', label: '关联角色' });
    }
    return tabs;
  }
  if (cat === 'books') {
    const volCount = Array.isArray(item.volumes) ? item.volumes.length : (Number(item.volumeCount) || 0);
    return [{ id: 'volumes', label: `典籍目录 (${volCount})` }];
  }
  if (cat === 'curios') {
    return [{ id: 'curio', label: '奇物效果与收录' }];
  }
  if (cat === 'enemies') {
    const phases = Array.isArray(item.skillPhases) ? item.skillPhases : [];
    const hasSkills = phases.length > 0 || (Number(item.skillCount) || 0) > 0;
    const tabs = [{ id: 'overview', label: '物种档案' }];
    if (hasSkills) {
      tabs.push({ id: 'skills', label: '招式说明' });
    }
    return tabs;
  }
  if (cat === 'blessings') {
    return [{ id: 'blessing', label: item.kind && item.kind.includes('方程') ? '方程与临界效果' : '祝福效果' }];
  }
  if (cat === 'events') {
    const brCount = Array.isArray(item.branches) ? item.branches.length : (Number(item.branchCount) || 0);
    const tabs = [{ id: 'overview', label: '事件概要' }];
    if (brCount > 0) {
      tabs.push({ id: 'branches', label: `分支剧情 (${brCount})` });
    }
    return tabs;
  }
  if (cat === 'achievements') {
    return [{ id: 'achievement', label: '成就与指引' }];
  }
  const itemTabs = [{ id: 'item', label: isRecordDiscItem(item) ? '曲目与典藏' : '道具考据' }];
  if (store.getRelatedCharacters('items', item.id).length > 0) {
    itemTabs.push({ id: 'chars', label: '关联角色' });
  }
  return itemTabs;
}

function truncateClueText(text, maxLen = 84) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

function loadBookmarksFromStorage() {
  try {
    const raw = localStorage.getItem(BOOKMARK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && x.uid && x.itemId) : [];
  } catch {
    return [];
  }
}

function saveBookmarksToStorage() {
  try {
    localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(bookmarkState));
  } catch {
    // 忽略存储配额或隐私模式异常
  }
}

function buildBookmarkUid({ categoryId, itemId, tab = '', subIndex = 0, voiceTitle = '' }) {
  if (voiceTitle) {
    return `${categoryId}:${itemId}:${tab || 'voices'}:${voiceTitle}`;
  }
  return `${categoryId}:${itemId}:${tab || ''}:${Number(subIndex) || 0}`;
}

function isBookmarked(uid) {
  return bookmarkState.some((b) => b.uid === uid);
}

function syncBookmarkCountBadge() {
  if (!dom.bookmarkCountBadge) return;
  const n = bookmarkState.length;
  dom.bookmarkCountBadge.hidden = n <= 0;
  dom.bookmarkCountBadge.textContent = String(n);
}

function syncSfxToggleBtn() {
  if (!dom.sfxToggleBtn) return;
  const on = uiAudio.isEnabled();
  dom.sfxToggleBtn.setAttribute('aria-pressed', String(on));
  dom.sfxToggleBtn.title = on ? '点击关闭星铁交互音效' : '点击开启星铁交互音效';
}

function syncViewerBookmarkButton() {
  const item = state.viewer.item;
  if (!dom.viewerBookmarkBtn || !item) return;
  const cat = item._categoryId || state.categoryId;
  const uid = buildBookmarkUid({ categoryId: cat, itemId: item.id, tab: '', subIndex: 0 });
  const marked = isBookmarked(uid);
  dom.viewerBookmarkBtn.classList.toggle('is-bookmarked', marked);
  dom.viewerBookmarkBtn.setAttribute('aria-pressed', String(marked));
  dom.viewerBookmarkBtn.textContent = marked ? '✦' : '◇';
  dom.viewerBookmarkBtn.title = marked ? '已收藏至考据线索板（点击取消）' : '收藏当前档案至考据线索板';
}

function syncInlineBookmarkButtons() {
  if (!dom.viewerBody) return;
  dom.viewerBody.querySelectorAll('.inline-bookmark-btn').forEach((btn) => {
    const uid = buildBookmarkUid({
      categoryId: btn.dataset.bmCat || '',
      itemId: btn.dataset.bmId || '',
      tab: btn.dataset.bmTab || '',
      subIndex: Number(btn.dataset.bmSub) || 0,
      voiceTitle: btn.dataset.bmVoiceTitle || '',
    });
    const marked = isBookmarked(uid);
    btn.classList.toggle('is-bookmarked', marked);
    btn.setAttribute('aria-pressed', String(marked));
    const starEl = btn.querySelector('.inline-bookmark-btn__star');
    const labelEl = btn.querySelector('.inline-bookmark-btn__text');
    if (starEl) starEl.textContent = marked ? '✦' : '◇';
    if (labelEl) labelEl.textContent = marked ? '已星标' : '星标';
  });
}

function renderInlineBookmarkBtnHtml({
  categoryId,
  itemId,
  itemName = '',
  tab = '',
  subIndex = 0,
  voiceTitle = '',
  voiceLang = '',
  segmentLabel = '',
  excerpt = '',
}) {
  const uid = buildBookmarkUid({ categoryId, itemId, tab, subIndex, voiceTitle });
  const marked = isBookmarked(uid);
  return `
    <button
      type="button"
      class="inline-bookmark-btn${marked ? ' is-bookmarked' : ''}"
      aria-pressed="${marked}"
      data-bm-cat="${escapeHtml(categoryId)}"
      data-bm-id="${escapeHtml(itemId)}"
      data-bm-name="${escapeHtml(itemName)}"
      data-bm-tab="${escapeHtml(tab)}"
      data-bm-sub="${Number(subIndex) || 0}"
      ${voiceTitle ? `data-bm-voice-title="${escapeHtml(voiceTitle)}"` : ''}
      ${voiceLang ? `data-bm-voice-lang="${escapeHtml(voiceLang)}"` : ''}
      data-bm-label="${escapeHtml(segmentLabel)}"
      data-bm-excerpt="${escapeHtml(truncateClueText(excerpt, 92))}"
      title="${marked ? '点击取消线索收藏' : '收藏此考据片段至线索板'}"
    >
      <span class="inline-bookmark-btn__star" aria-hidden="true">${marked ? '✦' : '◇'}</span>
      <span class="inline-bookmark-btn__text">${marked ? '已星标' : '星标'}</span>
    </button>
  `;
}

function toggleBookmark(payload) {
  const uid = buildBookmarkUid(payload);
  const existingIdx = bookmarkState.findIndex((b) => b.uid === uid);
  let added = false;
  if (existingIdx >= 0) {
    bookmarkState.splice(existingIdx, 1);
  } else {
    const cfg = store.getCategoryConfig(payload.categoryId);
    bookmarkState.unshift({
      uid,
      categoryId: payload.categoryId,
      categoryTitle: cfg?.title || payload.categoryId,
      itemId: payload.itemId,
      itemName: payload.itemName || '',
      tab: payload.tab || '',
      subIndex: Number(payload.subIndex) || 0,
      voiceTitle: payload.voiceTitle || '',
      voiceLang: payload.voiceLang || '',
      segmentLabel: payload.segmentLabel || '',
      excerpt: truncateClueText(payload.excerpt || '', 96),
      note: '',
      createdAt: Date.now(),
    });
    added = true;
  }
  saveBookmarksToStorage();
  syncBookmarkCountBadge();
  syncViewerBookmarkButton();
  syncInlineBookmarkButtons();
  if (dom.bookmarkDrawer && !dom.bookmarkDrawer.hidden) {
    renderBookmarkDrawer();
  }
  uiAudio.playBookmark(added);
  showToast(added ? '✦ 已收入考据线索板' : '已从考据线索板移除');
  return added;
}

function updateBookmarkNote(uid, noteText) {
  const target = bookmarkState.find((b) => b.uid === uid);
  if (!target) return;
  target.note = String(noteText || '').slice(0, 140);
  saveBookmarksToStorage();
}

function removeBookmark(uid) {
  const idx = bookmarkState.findIndex((b) => b.uid === uid);
  if (idx < 0) return;
  bookmarkState.splice(idx, 1);
  saveBookmarksToStorage();
  syncBookmarkCountBadge();
  syncViewerBookmarkButton();
  syncInlineBookmarkButtons();
  if (dom.bookmarkDrawer && !dom.bookmarkDrawer.hidden) {
    renderBookmarkDrawer();
  }
  uiAudio.playBookmark(false);
}

function renderBookmarkDrawer() {
  if (!dom.bookmarkList || !dom.bookmarkFilterTabs) return;
  if (dom.bookmarkDrawerTotal) {
    dom.bookmarkDrawerTotal.textContent = `${bookmarkState.length} 条`;
  }

  const catCounts = new Map();
  for (const bm of bookmarkState) {
    catCounts.set(bm.categoryId, (catCounts.get(bm.categoryId) || 0) + 1);
  }
  const filterItems = [
    { id: 'all', title: '全部', count: bookmarkState.length },
    ...store.categories
      .filter((c) => catCounts.has(c.id))
      .map((c) => ({ id: c.id, title: c.title, count: catCounts.get(c.id) })),
  ];
  if (!filterItems.some((f) => f.id === bookmarkFilterCat)) {
    bookmarkFilterCat = 'all';
  }

  dom.bookmarkFilterTabs.innerHTML = filterItems
    .map((f) => `
      <button
        type="button"
        class="deep-search-tab${bookmarkFilterCat === f.id ? ' is-active' : ''}"
        data-bm-filter="${escapeHtml(f.id)}"
        role="tab"
        aria-selected="${bookmarkFilterCat === f.id}"
      >${escapeHtml(f.title)} <span>${f.count}</span></button>
    `)
    .join('');

  const visibleList = bookmarkFilterCat === 'all'
    ? bookmarkState
    : bookmarkState.filter((b) => b.categoryId === bookmarkFilterCat);

  if (!visibleList.length) {
    dom.bookmarkList.innerHTML = `
      <div class="bookmark-empty">
        <div class="bookmark-empty__glyph" aria-hidden="true">◇</div>
        <div class="bookmark-empty__title">暂未收藏考据线索</div>
        <p class="bookmark-empty__desc">在任意档案右上角，或书籍分卷、遗器部位、角色语音旁点击「◇」星标，即可收集交叉印证的设定线索。</p>
      </div>
    `;
    return;
  }

  dom.bookmarkList.innerHTML = visibleList
    .map((bm) => `
      <article class="bookmark-card" data-bm-uid="${escapeHtml(bm.uid)}">
        <div class="bookmark-card__top">
          <div class="bookmark-card__meta">
            <span class="bookmark-card__cat">${escapeHtml(bm.categoryTitle || bm.categoryId)}</span>
            ${bm.segmentLabel ? `<span class="bookmark-card__seg">${escapeHtml(bm.segmentLabel)}</span>` : ''}
          </div>
          <button
            type="button"
            class="bookmark-card__del"
            data-bm-remove="${escapeHtml(bm.uid)}"
            title="移除此条线索"
            aria-label="移除此条线索"
          >×</button>
        </div>
        <button type="button" class="bookmark-card__jump" data-bm-open="${escapeHtml(bm.uid)}">
          <h3 class="bookmark-card__title">${escapeHtml(bm.itemName)}</h3>
          ${bm.excerpt ? `<p class="bookmark-card__excerpt">${escapeHtml(bm.excerpt)}</p>` : ''}
        </button>
        <div class="bookmark-card__note-wrap">
          <span class="bookmark-card__note-mark" aria-hidden="true">✎</span>
          <input
            type="text"
            class="bookmark-card__note"
            data-bm-note="${escapeHtml(bm.uid)}"
            value="${escapeHtml(bm.note || '')}"
            placeholder="添加一行个人考据批注…"
            maxlength="140"
            aria-label="个人考据批注"
          />
        </div>
      </article>
    `)
    .join('');
}

function openBookmarkDrawer() {
  if (!dom.bookmarkDrawer) return;
  closeMoreNavMenu();
  hideGlossaryPopover(true);
  renderBookmarkDrawer();
  dom.bookmarkDrawer.hidden = false;
  document.body.classList.add('bookmark-drawer-open');
  uiAudio.playOpen();
}

function closeBookmarkDrawer() {
  if (!dom.bookmarkDrawer || dom.bookmarkDrawer.hidden) return;
  dom.bookmarkDrawer.hidden = true;
  document.body.classList.remove('bookmark-drawer-open');
  uiAudio.playClose();
}

async function openBookmarkTarget(uid) {
  const bm = bookmarkState.find((b) => b.uid === uid);
  if (!bm) return;
  closeBookmarkDrawer();
  try {
    await store.loadCategory(bm.categoryId);
    const hasSubTarget = Boolean(bm.tab || bm.voiceTitle || Number(bm.subIndex) > 0);
    if (hasSubTarget) {
      pendingLocateContext = {
        itemId: bm.itemId,
        tab: bm.tab || '',
        subIndex: Number(bm.subIndex) || 0,
        query: '',
        voiceTitle: bm.voiceTitle || '',
      };
    }
    openViewer(bm.categoryId, bm.itemId, bm.tab || null, 'enter', {
      preserveHistory: state.viewer.open,
      subIndex: Number(bm.subIndex) || 0,
    });
    if (bm.categoryId === 'characters' && bm.tab === 'voices') {
      state.viewer.voiceLang = bm.voiceLang || '中';
      state.viewer.voiceType = 'all';
      state.viewer.voiceQuery = '';
      if (!state.viewer.detailLoading) updateViewerCurtainAndRail(false);
    }
  } catch (err) {
    showToast(err?.message || '跳转目标档案失败');
  }
}

function exportBookmarksJson() {
  const payload = {
    app: '星穹智库 / Astral Data Bank',
    version: 1,
    exportedAt: new Date().toISOString(),
    bookmarks: bookmarkState,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const day = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `astral-clues-${day}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  uiAudio.playBookmark(true);
  showToast(`✦ 已导出 ${bookmarkState.length} 条考据线索`);
}

function importBookmarksJson(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      const incoming = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.bookmarks) ? parsed.bookmarks : null);
      if (!incoming) {
        showToast('备份文件格式无效');
        return;
      }
      const byUid = new Map(bookmarkState.map((b) => [b.uid, b]));
      let addedCount = 0;
      for (const row of incoming) {
        if (!row || !row.itemId || !row.categoryId) continue;
        const uid = row.uid || buildBookmarkUid(row);
        if (!byUid.has(uid)) {
          byUid.set(uid, { ...row, uid });
          addedCount += 1;
        } else if (row.note && !byUid.get(uid).note) {
          byUid.get(uid).note = row.note;
        }
      }
      bookmarkState = [...byUid.values()].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      saveBookmarksToStorage();
      syncBookmarkCountBadge();
      syncViewerBookmarkButton();
      syncInlineBookmarkButtons();
      renderBookmarkDrawer();
      uiAudio.playBookmark(true);
      showToast(`✦ 成功导入备份（新增 ${addedCount} 条，共 ${bookmarkState.length} 条）`);
    } catch {
      showToast('JSON 解析失败，请检查备份文件');
    }
  };
  reader.readAsText(file, 'utf-8');
}

function renderArtHeading(title, meta = '', rightHtml = '') {
  return `
    <div class="art-heading">
      <h3 class="art-heading__title">${escapeHtml(title)}</h3>
      <span class="art-heading__line" aria-hidden="true"></span>
      ${meta ? `<span class="art-heading__meta">${escapeHtml(meta)}</span>` : ''}
      ${rightHtml}
    </div>
  `;
}

/** 渲染角色详情：档案概览（彻底无框里套框，Art Deco 细金线 + 开放式排版） */
function renderCharacterOverview(item, kw) {
  const cvEntries = Object.entries(item.cv || {}).filter(([, v]) => v);
  const infoEntries = (item.infoList || []).filter((kv) => kv.label !== '定位' && kv.value);
  const stats = item.stats80 || {};
  const mats = item.materials || [];
  const relLcs = (item.relations && item.relations.lightcones) || [];
  const relRels = (item.relations && item.relations.relics) || [];
  const firstStory = (item.stories || [])[0];

  const statDefs = [
    { key: 'hp', label: '生命值', max: 1650 },
    { key: 'atk', label: '攻击力', max: 850 },
    { key: 'def', label: '防御力', max: 720 },
    { key: 'spd', label: '速度', max: 130 },
  ].filter((d) => stats[d.key] !== undefined && stats[d.key] !== '');

  return `
    <div class="lore-flow">
      ${(item.summary || item.roleTag) ? `
        <section class="lore-epigraph">
          ${item.summary ? `<div class="reader-prose">${formatParagraphs(item.summary, kw, { glossary: true })}</div>` : ''}
          ${item.roleTag ? `<div class="lore-epigraph__tag">✦ ${escapeHtml(item.roleTag)}</div>` : ''}
        </section>
      ` : ''}

      <section class="lore-section">
        ${renderArtHeading('基础档案与配音阵容')}
        ${infoEntries.length ? `
          <div class="meta-matrix">
            ${infoEntries.map((kv) => `
              <div class="meta-cell">
                <span class="meta-cell__k">${escapeHtml(kv.label)}</span>
                <span class="meta-cell__v">${escapeHtml(kv.value)}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
        ${cvEntries.length ? `
          <div class="cv-roster">
            ${cvEntries.map(([lang, actor]) => `
              <div class="cv-entry">
                <span class="cv-entry__lang">${escapeHtml(lang)} CV</span>
                <span class="cv-entry__name" title="${escapeHtml(actor)}">${escapeHtml(actor)}</span>
              </div>
            `).join('')}
          </div>
        ` : ''}
      </section>

      ${statDefs.length ? `
        <section class="lore-section">
          ${renderArtHeading('80 级基础属性', stats.energy ? `终结技所需：${stats.energy}` : '')}
          <div class="stat-list">
            ${statDefs.map((d) => {
              const num = Number(stats[d.key]) || 0;
              const pct = Math.min(100, Math.max(12, Math.round((num / d.max) * 100)));
              return `
                <div class="stat-row">
                  <div class="stat-row__head">
                    <span class="stat-row__label">${d.label}</span>
                    <span class="stat-row__val">${escapeHtml(stats[d.key])}</span>
                  </div>
                  <div class="stat-bar"><div class="stat-bar__fill" style="width:${pct}%"></div></div>
                </div>
              `;
            }).join('')}
          </div>
          ${stats.traceBonus ? `
            <div class="stats-footnote"><strong>行迹加成：</strong>${escapeHtml(stats.traceBonus)}</div>
          ` : ''}
        </section>
      ` : ''}

      ${mats.length ? `
        <section class="lore-section">
          ${renderArtHeading('晋阶养成材料', mats.some((m) => m.itemId) ? '点击材料查看官方文案' : '')}
          <div class="materials-row">
            ${mats.map((m) => (m.itemId ? `
              <button type="button" class="material-token material-token--link" data-jump-category="items" data-jump-id="${escapeHtml(m.itemId)}" title="查看「${escapeHtml(m.name)}」设定文案">
                ${m.icon ? `<img src="${escapeHtml(optimizeImageUrl(m.icon, 'icon'))}" data-raw-src="${escapeHtml(m.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                <span>${escapeHtml(m.name)}</span>
                ${m.amount ? `<span class="material-token__amt">×${escapeHtml(m.amount)}</span>` : ''}
                <span class="material-token__arrow" aria-hidden="true">→</span>
              </button>
            ` : `
              <div class="material-token">
                ${m.icon ? `<img src="${escapeHtml(optimizeImageUrl(m.icon, 'icon'))}" data-raw-src="${escapeHtml(m.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                <span>${escapeHtml(m.name)}</span>
                ${m.amount ? `<span class="material-token__amt">×${escapeHtml(m.amount)}</span>` : ''}
              </div>
            `)).join('')}
          </div>
        </section>
      ` : ''}

      ${(relLcs.length || relRels.length) ? `
        <section class="lore-section">
          ${renderArtHeading('关联配装直达')}
          ${relLcs.length ? `
            <div>
              <div class="relation-sublabel">推荐光锥（点击直达详情）</div>
              <div class="relation-list">
                ${relLcs.map((lc) => `
                  <button type="button" class="relation-link" data-jump-category="lightcones" data-jump-id="${escapeHtml(lc.id)}">
                    ${lc.image ? `<img src="${escapeHtml(optimizeImageUrl(lc.image, 'icon'))}" data-raw-src="${escapeHtml(lc.image)}" alt="" referrerpolicy="no-referrer" />` : ''}
                    <div class="relation-link__meta">
                      <div class="relation-link__name">${escapeHtml(lc.name)}</div>
                      <div class="relation-link__sub">${lc.rarity || 5}★ 光锥 →</div>
                    </div>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          ${relRels.length ? `
            <div>
              <div class="relation-sublabel">推荐遗器（点击直达详情）</div>
              <div class="relation-list">
                ${relRels.map((rel) => `
                  <button type="button" class="relation-link" data-jump-category="relics" data-jump-id="${escapeHtml(rel.id)}">
                    ${rel.image ? `<img src="${escapeHtml(optimizeImageUrl(rel.image, 'icon'))}" data-raw-src="${escapeHtml(rel.image)}" alt="" referrerpolicy="no-referrer" />` : ''}
                    <div class="relation-link__meta">
                      <div class="relation-link__name">${escapeHtml(rel.name)}</div>
                      <div class="relation-link__sub">${escapeHtml(rel.relicTypeLabel || '遗器')} →</div>
                    </div>
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </section>
      ` : ''}

      ${firstStory ? `
        <section class="lore-section">
          <div class="art-heading">
            <h3 class="art-heading__title">${escapeHtml(firstStory.title)} · 节选</h3>
            <span class="art-heading__line" aria-hidden="true"></span>
            <button type="button" class="tool-line-btn" data-viewer-tab="stories">阅读全部故事 →</button>
          </div>
          <div class="reader-prose">
            <p>${escapeHtml(firstStory.content.slice(0, 150))}${firstStory.content.length > 150 ? '…' : ''}</p>
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

/** 渲染角色详情：技能行迹（菱形/切角图腾列 + 开放式细线排版） */
function renderCharacterSkills(item, kw) {
  const skills = item.skills || [];
  const traces = item.traces || [];
  const idx = Math.min(state.viewer.skillIdx, Math.max(0, skills.length - 1));
  const activeSkill = skills[idx];

  return `
    <div class="lore-flow">
      ${skills.length ? `
        <section class="lore-section">
          ${renderArtHeading(item.isEnhanced ? '战斗技能（已加强）' : '战斗技能', '点击切换各技能与特殊机制')}
          <div class="skill-totem-bar" role="tablist">
            ${skills.map((s, i) => `
              <button type="button" class="skill-totem-btn${i === idx ? ' is-active' : ''}" data-skill-idx="${i}">
                <span class="skill-totem-btn__icon">
                  ${s.icon ? `<img src="${escapeHtml(optimizeImageUrl(s.icon, 'icon'))}" data-raw-src="${escapeHtml(s.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                </span>
                <span>${escapeHtml(s.tag)}</span>
              </button>
            `).join('')}
          </div>

          ${activeSkill ? `
            <div class="lore-section" style="padding-top:6px;">
              <div class="skill-detail-head">
                ${activeSkill.icon ? `<img class="skill-detail-head__icon" src="${escapeHtml(optimizeImageUrl(activeSkill.icon, 'icon'))}" data-raw-src="${escapeHtml(activeSkill.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                <div>
                  <h4 class="skill-detail-head__title">${escapeHtml(activeSkill.name)}</h4>
                  <span class="skill-detail-head__tag">${escapeHtml(activeSkill.tag)}</span>
                </div>
              </div>

              ${(activeSkill.entries || []).map((en) => `
                <div class="skill-sub-entry">
                  ${en.subTitle ? `<div class="skill-sub-entry__title">${escapeHtml(en.subTitle)}</div>` : ''}
                  ${(en.subTags || []).length ? `
                    <div class="skill-tags-row">
                      ${en.subTags.map((t) => `<span class="skill-meta-tag">${escapeHtml(t)}</span>`).join('')}
                    </div>
                  ` : ''}
                  <div class="reader-prose">${formatParagraphs(en.desc, kw, { highlightNumbers: true })}</div>
                  ${en.demoAnim ? `
                    <div class="skill-anim-block">
                      <div class="skill-anim-block__head">
                        <span class="skill-anim-block__label">✦ 实机演示动画</span>
                        <button
                          type="button"
                          class="tool-line-btn"
                          data-lightbox-url="${escapeHtml(en.demoAnim)}"
                          data-lightbox-title="${escapeHtml(item.name)} · ${escapeHtml(en.subTitle || activeSkill.name)} 实机演示"
                        >⤢ 全屏观赏</button>
                      </div>
                      <img
                        class="skill-anim-block__img"
                        src="${escapeHtml(en.demoAnim)}"
                        alt="${escapeHtml(en.subTitle || activeSkill.name)}实机演示"
                        loading="lazy"
                        referrerpolicy="no-referrer"
                      />
                    </div>
                  ` : ''}
                </div>
              `).join('')}

              ${(activeSkill.maxRow || []).length ? `
                <div class="skill-max-row">
                  ${activeSkill.maxRow.map((mr) => `
                    <span>${escapeHtml(mr.label)}：<strong>${escapeHtml(mr.value)}</strong></span>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          ` : ''}
        </section>
      ` : ''}

      ${traces.length ? `
        <section class="lore-section">
          ${renderArtHeading('额外能力（大行迹）')}
          <div class="trace-list">
            ${traces.map((tr) => `
              <div class="trace-item">
                <div class="trace-item__head">
                  ${tr.icon ? `<img src="${escapeHtml(optimizeImageUrl(tr.icon, 'icon'))}" data-raw-src="${escapeHtml(tr.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                  <div>
                    <div class="trace-item__name">${escapeHtml(tr.name)}</div>
                    ${tr.unlock ? `<div class="trace-item__unlock">${escapeHtml(tr.unlock)}</div>` : ''}
                  </div>
                </div>
                <div class="reader-prose" style="font-size:14.5px;line-height:1.78;">
                  ${formatParagraphs(tr.desc, kw, { highlightNumbers: true })}
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

/** 渲染角色详情：星魂 I ~ VI（超大高清艺术展台 + 星座连线） */
function renderCharacterEidolons(item, kw) {
  const eidolons = item.eidolons || [];
  if (!eidolons.length) return '<p class="reader-prose">暂无星魂记录。</p>';
  const idx = Math.min(state.viewer.eidolonIdx, eidolons.length - 1);
  const activeEid = eidolons[idx];
  const prevIdx = (idx - 1 + eidolons.length) % eidolons.length;
  const nextIdx = (idx + 1) % eidolons.length;

  const renderSingleShowcase = (eid) => `
    <article class="eidolon-showcase">
      ${eid.icon ? `
        <div
          class="eidolon-art-stage"
          role="button"
          tabindex="0"
          data-lightbox-url="${escapeHtml(eid.icon)}"
          data-lightbox-title="${escapeHtml(item.name)} · 星魂 ${escapeHtml(eid.roman || eid.rank)}「${escapeHtml(eid.name)}」"
          title="点击全屏鉴赏 2048px 高清星魂图"
        >
          <div class="eidolon-art-stage__ring" aria-hidden="true"></div>
          <img class="eidolon-art-stage__img" src="${escapeHtml(optimizeImageUrl(eid.icon, 'eidolon-stage'))}" data-raw-src="${escapeHtml(eid.icon)}" decoding="async" alt="${escapeHtml(eid.name)}" referrerpolicy="no-referrer" />
          <span class="eidolon-art-stage__hint">⤢ 鉴赏高清星魂图</span>
        </div>
      ` : ''}
      <div class="eidolon-showcase__head">
        <div class="eidolon-hero__rank">✦ 星魂 · ${escapeHtml(eid.roman || eid.rank)}</div>
        <h4 class="eidolon-showcase__name">${escapeHtml(eid.name)}</h4>
      </div>
      <div class="reader-prose eidolon-showcase__prose">${formatParagraphs(eid.desc, kw, { highlightNumbers: true })}</div>
      <div class="eidolon-pager">
        <button type="button" class="tool-line-btn" data-eidolon-idx="${prevIdx}">
          ‹ 上一魂 (${escapeHtml(eidolons[prevIdx].roman || eidolons[prevIdx].rank)})
        </button>
        <span class="eidolon-pager__idx">${idx + 1} / ${eidolons.length}</span>
        <button type="button" class="tool-line-btn" data-eidolon-idx="${nextIdx}">
          下一魂 (${escapeHtml(eidolons[nextIdx].roman || eidolons[nextIdx].rank)}) ›
        </button>
      </div>
    </article>
  `;

  const renderExpandedEntry = (eid) => `
    <article class="eidolon-entry">
      <div class="eidolon-hero eidolon-hero--large">
        ${eid.icon ? `
          <img
            class="eidolon-hero__img-lg"
            src="${escapeHtml(optimizeImageUrl(eid.icon, 'card-square'))}"
            data-raw-src="${escapeHtml(eid.icon)}"
            decoding="async"
            alt="${escapeHtml(eid.name)}"
            referrerpolicy="no-referrer"
            data-lightbox-url="${escapeHtml(eid.icon)}"
            data-lightbox-title="${escapeHtml(item.name)} · 星魂 ${escapeHtml(eid.roman || eid.rank)}「${escapeHtml(eid.name)}」"
            title="点击放大鉴赏"
          />
        ` : ''}
        <div>
          <div class="eidolon-hero__rank">✦ 星魂 · ${escapeHtml(eid.roman || eid.rank)}</div>
          <h4 class="eidolon-hero__name">${escapeHtml(eid.name)}</h4>
        </div>
      </div>
      <div class="reader-prose">${formatParagraphs(eid.desc, kw, { highlightNumbers: true })}</div>
    </article>
  `;

  return `
    <div class="lore-flow">
      <section class="lore-section">
        <div class="eidolon-bar">
          <div class="eidolon-track" role="tablist">
            ${eidolons.map((eid, i) => `
              <button
                type="button"
                class="eidolon-node-btn${!state.viewer.eidolonExpandAll && i === idx ? ' is-active' : ''}"
                data-eidolon-idx="${i}"
              >
                <span class="eidolon-node-btn__frame">
                  ${eid.icon ? `<img src="${escapeHtml(optimizeImageUrl(eid.icon, 'icon'))}" data-raw-src="${escapeHtml(eid.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                </span>
                <span>${escapeHtml(eid.roman || eid.rank)}</span>
              </button>
            `).join('')}
          </div>
          <button type="button" class="tool-line-btn" id="toggle-eidolon-mode">
            ${state.viewer.eidolonExpandAll ? '切换单魂大图鉴赏' : '全部展开平铺'}
          </button>
        </div>

        <div>
          ${state.viewer.eidolonExpandAll ? eidolons.map(renderExpandedEntry).join('') : renderSingleShowcase(activeEid)}
        </div>
      </section>
    </div>
  `;
}

/** 渲染角色详情：角色影像（技能实机演示动画 + 官方 PV 与动画短片） */
function renderCharacterMedia(item) {
  const animItems = [];
  const seenAnimUrls = new Set();
  (item.skills || []).forEach((s) => {
    (s.entries || []).forEach((en) => {
      if (en.demoAnim && !seenAnimUrls.has(en.demoAnim)) {
        seenAnimUrls.add(en.demoAnim);
        animItems.push({
          title: en.subTitle || s.name,
          tag: s.tag,
          url: en.demoAnim,
        });
      }
    });
  });
  const videos = Array.isArray(item.videos) ? item.videos : [];

  if (!animItems.length && !videos.length) {
    return '<p class="reader-prose">暂未收录角色影像记录。</p>';
  }

  return `
    <div class="lore-flow">
      ${animItems.length ? `
        <section class="lore-section">
          ${renderArtHeading('技能实机演示动画', `共 ${animItems.length} 组 · 点击全屏观赏`)}
          <div class="media-anim-grid">
            ${animItems.map((an) => `
              <div
                class="media-anim-card"
                role="button"
                tabindex="0"
                data-lightbox-url="${escapeHtml(an.url)}"
                data-lightbox-title="${escapeHtml(item.name)} · ${escapeHtml(an.title)} (${escapeHtml(an.tag)})"
              >
                <div class="media-anim-card__frame">
                  <img src="${escapeHtml(an.url)}" alt="${escapeHtml(an.title)}" loading="lazy" referrerpolicy="no-referrer" />
                  <span class="media-anim-card__badge">${escapeHtml(an.tag)}</span>
                </div>
                <div class="media-anim-card__title">${escapeHtml(an.title)}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      ${videos.length ? `
        <section class="lore-section">
          ${renderArtHeading('官方影像档案（PV / 动画短片 / 特别节目）', `共 ${videos.length} 部`)}
          <div class="media-video-grid">
            ${videos.map((v) => `
              <a
                class="media-video-card"
                href="${escapeHtml(v.url || '#')}"
                target="_blank"
                rel="noopener noreferrer"
              >
                <div class="media-video-card__cover">
                  <img src="${escapeHtml(optimizeImageUrl(v.cover, 'video-cover'))}" data-raw-src="${escapeHtml(v.cover)}" alt="${escapeHtml(v.name)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />
                  <span class="media-video-card__play" aria-hidden="true">▶</span>
                  ${v.version ? `<span class="media-video-card__ver">${escapeHtml(v.version)}</span>` : ''}
                </div>
                <div class="media-video-card__title">${escapeHtml(v.name)}</div>
              </a>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `;
}

/** 渲染角色详情：语音档案（语种 + 分类 + 即时检索） */
function renderCharacterVoices(item, kw) {
  const allVoices = item.voices || [];
  if (!allVoices.length) return '<p class="reader-prose">暂无语音档案。</p>';

  const langs = Array.from(new Set(allVoices.map((v) => v.lang || '中')));
  if (!langs.includes(state.viewer.voiceLang)) {
    state.viewer.voiceLang = langs[0];
  }
  const types = Array.from(new Set(allVoices.map((v) => v.type || '语音')));

  const vq = state.viewer.voiceQuery.trim().toLowerCase();
  const filtered = allVoices.filter((v) => {
    if ((v.lang || '中') !== state.viewer.voiceLang) return false;
    if (state.viewer.voiceType !== 'all' && v.type !== state.viewer.voiceType) return false;
    if (vq && !(`${v.title}\n${v.content}`.toLowerCase().includes(vq))) return false;
    return true;
  });

  const rowsHtml = filtered.length
    ? filtered.map((v, vIdx) => `
        <article class="voice-row" data-voice-idx="${vIdx}" data-voice-title="${escapeHtml(v.title || '')}">
          <div class="voice-row__head">
            <span class="voice-row__title">${escapeHtml(v.title)}</span>
            <div class="voice-row__actions">
              ${renderInlineBookmarkBtnHtml({
                categoryId: 'characters',
                itemId: item.id,
                itemName: item.name,
                tab: 'voices',
                subIndex: vIdx,
                voiceTitle: v.title || '',
                voiceLang: v.lang || '中',
                segmentLabel: `语音 · ${v.title || ''}`,
                excerpt: v.content || '',
              })}
              ${v.audioUrl ? `
                <button
                  type="button"
                  class="voice-play-btn"
                  data-audio-url="${escapeHtml(v.audioUrl)}"
                  data-idle-label="▶ 试听"
                  data-playing-label="■ 停止"
                >▶ 试听</button>
              ` : ''}
            </div>
          </div>
          <div class="reader-prose">${formatParagraphs(v.content, state.viewer.voiceQuery || kw, { glossary: true })}</div>
        </article>
      `).join('')
    : '<p class="reader-prose" style="padding:18px 0;">当前筛选条件下无匹配语音。</p>';

  return `
    <div class="lore-flow">
      <div class="voice-toolbar">
        <div class="voice-filters">
          ${langs.map((lg) => `
            <button type="button" class="voice-tab-btn${state.viewer.voiceLang === lg ? ' is-active' : ''}" data-voice-lang="${escapeHtml(lg)}">
              ${escapeHtml(lg)}
            </button>
          `).join('')}
          <span style="width:1px;height:14px;background:rgba(255,255,255,0.16);margin:0 4px;"></span>
          <button type="button" class="voice-tab-btn${state.viewer.voiceType === 'all' ? ' is-active' : ''}" data-voice-type="all">全部 (${filtered.length})</button>
          ${types.map((tp) => `
            <button type="button" class="voice-tab-btn${state.viewer.voiceType === tp ? ' is-active' : ''}" data-voice-type="${escapeHtml(tp)}">
              ${escapeHtml(tp)}
            </button>
          `).join('')}
        </div>
        <input
          type="search"
          id="voice-search-input"
          class="voice-search-input"
          placeholder="筛选语音台词…"
          value="${escapeHtml(state.viewer.voiceQuery)}"
        />
      </div>

      <div class="voice-list" id="voice-list">${rowsHtml}</div>
    </div>
  `;
}

/** 渲染右侧考据幕布正文 */
function renderViewerTabPanel(item) {
  const cat = item._categoryId || state.categoryId;
  const tab = state.viewer.tab;
  const kw = state.keyword;

  if (item.detailUrl && !item._detailLoaded) {
    const introPreview = item.summary ? `
      <section class="lore-epigraph">
        <div class="reader-prose">${formatParagraphs(item.summary, kw)}</div>
        ${item.roleTag ? `<div class="lore-epigraph__tag">✦ ${escapeHtml(item.roleTag)}</div>` : ''}
      </section>
    ` : '';

    if (state.viewer.detailError) {
      return `
        <div class="lore-flow">
          ${introPreview}
          <section class="curtain-error">
            <div class="curtain-error__title">完整档案明细调阅受阻</div>
            <p class="curtain-error__desc">${escapeHtml(state.viewer.detailError)}</p>
            <button type="button" class="btn-astral-line" id="retry-detail-btn">重新调阅档案明细</button>
          </section>
        </div>
      `;
    }

    return `
      <div class="lore-flow">
        ${introPreview}
        <section class="curtain-loading" aria-live="polite">
          <div class="curtain-loading__head">
            <div class="astral-diamond-loader astral-diamond-loader--sm" aria-hidden="true"><span>✦</span></div>
            <span>正在从星穹观测枢调阅完整设定明细…</span>
          </div>
          <div class="curtain-skeleton-lines" aria-hidden="true">
            <span class="curtain-skeleton-line" style="width:92%"></span>
            <span class="curtain-skeleton-line" style="width:76%"></span>
            <span class="curtain-skeleton-line" style="width:84%"></span>
            <span class="curtain-skeleton-line" style="width:62%"></span>
          </div>
        </section>
      </div>
    `;
  }

  if (cat === 'characters') {
    if (tab === 'skills') return renderCharacterSkills(item, kw);
    if (tab === 'eidolons') return renderCharacterEidolons(item, kw);
    if (tab === 'voices') return renderCharacterVoices(item, kw);
    if (tab === 'media') return renderCharacterMedia(item);
    if (tab === 'stories') {
      const list = item.stories || [];
      if (!list.length) return '<p class="reader-prose">暂无角色故事记录。</p>';
      return `
        <div class="lore-flow">
          ${list.map((s, sIdx) => `
            <article class="story-chapter" data-story-idx="${sIdx}">
              ${renderArtHeading(s.title, s.unlock || '')}
              <div class="reader-prose">${formatParagraphs(s.content, kw, { glossary: true })}</div>
            </article>
          `).join('')}
        </div>
      `;
    }
    return renderCharacterOverview(item, kw);
  }

  if (cat === 'lightcones') {
    if (tab === 'chars') {
      const charsHtml = renderRelatedCharactersSection('lightcones', item.id, '适配角色与官方推荐');
      return `<div class="lore-flow">${charsHtml || '<p class="reader-prose">暂未收录关联推荐角色。</p>'}</div>`;
    }
    if (tab === 'skill') {
      return `
        <div class="lore-flow">
          <section class="lore-section">
            ${renderArtHeading(item.skillName || '光锥技能', `${item.pathLabel || ''}命途 · 叠影 I~V`)}
            <div class="reader-prose">${formatParagraphs(item.skillDesc, kw, { highlightNumbers: true })}</div>
          </section>
          ${renderRelatedCharactersSection('lightcones', item.id)}
        </div>
      `;
    }
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading('光锥故事', `${item.rarity || 4}★ 记忆凝晶`)}
          <div class="reader-prose reader-prose--serif">${formatParagraphs(item.story, kw, { glossary: true })}</div>
        </section>
        ${item.skillDesc ? `
          <section class="lore-section">
            ${renderArtHeading(`叠影效果 · ${item.skillName || ''}`)}
            <div class="reader-prose">${formatParagraphs(item.skillDesc, kw, { highlightNumbers: true })}</div>
          </section>
        ` : ''}
        ${renderRelatedCharactersSection('lightcones', item.id)}
      </div>
    `;
  }

  if (cat === 'relics') {
    if (tab === 'chars') {
      const charsHtml = renderRelatedCharactersSection('relics', item.id, '适配角色与官方推荐');
      return `<div class="lore-flow">${charsHtml || '<p class="reader-prose">暂未收录关联推荐角色。</p>'}</div>`;
    }

    const bonuses = Array.isArray(item.setBonuses) ? item.setBonuses : [];
    const pieces = Array.isArray(item.pieces) ? item.pieces : [];
    const bonusHtml = bonuses.length ? `
      <section class="lore-section relic-bonus-panel">
        ${renderArtHeading('套装效果', item.relicTypeLabel || '')}
        <div class="relic-bonus-list">
          ${bonuses.map((b) => `
            <div class="relic-bonus-row">
              <span class="relic-bonus-row__tag">${escapeHtml(b.count)} 件套</span>
              <div class="reader-prose">${highlightLoreNumbers(highlightText(b.desc, kw))}</div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : '';

    const mPiece = /^piece-(\d+)$/.exec(tab);
    if (mPiece && pieces.length) {
      const pIdx = Math.min(Number(mPiece[1]) || 0, pieces.length - 1);
      const activePiece = pieces[pIdx];
      const prevIdx = (pIdx - 1 + pieces.length) % pieces.length;
      const nextIdx = (pIdx + 1) % pieces.length;
      return `
        <div class="lore-flow">
          ${bonusHtml}
          <section class="lore-section">
            ${renderArtHeading(
              activePiece.name || `部位 ${pIdx + 1}`,
              activePiece.slot || '',
              renderInlineBookmarkBtnHtml({
                categoryId: 'relics',
                itemId: item.id,
                itemName: item.name,
                tab: `piece-${pIdx}`,
                subIndex: pIdx,
                segmentLabel: `${activePiece.slot || '部位'} · ${activePiece.name || ''}`,
                excerpt: activePiece.story || activePiece.summary || '',
              })
            )}
            ${activePiece.summary ? `<div class="lore-epigraph"><div class="reader-prose" style="color:var(--champagne);">${formatParagraphs(activePiece.summary, kw, { glossary: true })}</div></div>` : ''}
            <div class="reader-prose reader-prose--serif">${formatParagraphs(activePiece.story, kw, { glossary: true })}</div>
            ${pieces.length > 1 ? `
              <div class="eidolon-pager">
                <button type="button" class="tool-line-btn" data-sub-index="${prevIdx}">
                  ‹ 上一部位 (${escapeHtml(pieces[prevIdx].slot)})
                </button>
                <span class="eidolon-pager__idx">${pIdx + 1} / ${pieces.length}</span>
                <button type="button" class="tool-line-btn" data-sub-index="${nextIdx}">
                  下一部位 (${escapeHtml(pieces[nextIdx].slot)}) ›
                </button>
              </div>
            ` : ''}
          </section>
          ${renderRelatedCharactersSection('relics', item.id)}
        </div>
      `;
    }

    return `
      <div class="lore-flow">
        ${bonusHtml}
        ${pieces.length ? `
          <section class="lore-section">
            ${renderArtHeading('全套装部位考据', `共 ${pieces.length} 件 · 点击左侧或轨道切换单件`)}
            <div class="relic-continuous-list">
              ${pieces.map((p, i) => `
                <article class="relic-continuous-entry">
                  <div class="relic-continuous-entry__head relic-continuous-entry__head--split">
                    <div class="relic-continuous-entry__id">
                      ${p.icon ? `<img src="${escapeHtml(optimizeImageUrl(p.icon, 'icon'))}" data-raw-src="${escapeHtml(p.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                      <div>
                        <div class="relic-continuous-entry__slot">✦ ${escapeHtml(p.slot)} · 第 ${i + 1} 部位</div>
                        <h4 class="relic-continuous-entry__name">${escapeHtml(p.name)}</h4>
                      </div>
                    </div>
                    <div class="relic-continuous-entry__actions">
                      ${renderInlineBookmarkBtnHtml({
                        categoryId: 'relics',
                        itemId: item.id,
                        itemName: item.name,
                        tab: `piece-${i}`,
                        subIndex: i,
                        segmentLabel: `${p.slot || '部位'} · ${p.name || ''}`,
                        excerpt: p.story || p.summary || '',
                      })}
                      <button type="button" class="tool-line-btn" data-sub-index="${i}">单件聚焦 ›</button>
                    </div>
                  </div>
                  ${p.summary ? `<div class="lore-epigraph"><div class="reader-prose" style="color:var(--champagne);">${formatParagraphs(p.summary, kw, { glossary: true })}</div></div>` : ''}
                  <div class="reader-prose reader-prose--serif">${formatParagraphs(p.story, kw, { glossary: true })}</div>
                </article>
              `).join('')}
            </div>
          </section>
        ` : ''}
        ${renderRelatedCharactersSection('relics', item.id)}
      </div>
    `;
  }

  if (cat === 'books') {
    return renderBookTerminalBody(item, kw);
  }

  if (cat === 'curios') {
    const isNeg = item.curioType === 'negative' || item.curioTypeLabel === '负面奇物';
    const isWeighted = item.curioTypeLabel === '加权奇物' || item.category === '加权奇物';
    const auraTitle = isNeg ? '收容警示 · 负面效应' : (isWeighted ? '差分共振 · 加权效果' : '奇物效果');
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading(auraTitle, item.curioTypeLabel || '')}
          <div class="reader-prose">${formatParagraphs(item.effect, kw, { highlightNumbers: true })}</div>
        </section>
        ${item.story ? `
          <section class="lore-section">
            ${renderArtHeading('背景描述与考据文案')}
            <div class="lore-epigraph">
              <div class="reader-prose reader-prose--serif">${formatParagraphs(item.story, kw, { glossary: true })}</div>
            </div>
          </section>
        ` : ''}
        <section class="lore-section">
          ${renderArtHeading('黑塔空间站 · 收录档案')}
          <div class="meta-matrix">
            <div class="meta-cell"><span class="meta-cell__k">所属模式</span><span class="meta-cell__v">${escapeHtml((item.modes || []).join(' / ') || '模拟宇宙')}</span></div>
            <div class="meta-cell"><span class="meta-cell__k">奇物分类</span><span class="meta-cell__v">${escapeHtml(item.category || '奇物')}</span></div>
            ${(item.effectTags || []).length ? `<div class="meta-cell"><span class="meta-cell__k">效果归类</span><span class="meta-cell__v">${escapeHtml(item.effectTags.join(' / '))}</span></div>` : ''}
          </div>
        </section>
      </div>
    `;
  }

  if (cat === 'enemies') {
    if (tab === 'skills') {
      const phases = Array.isArray(item.skillPhases) ? item.skillPhases : [];
      if (!phases.length) return '<p class="reader-prose">暂无招式明细记录。</p>';
      return `
        <div class="lore-flow">
          ${phases.map((ph) => `
            <section class="lore-section">
              ${renderArtHeading(ph.phase || '招式说明', `共 ${(ph.skills || []).length} 项`)}
              <div class="enemy-skill-list">
                ${(ph.skills || []).map((sk) => `
                  <article class="enemy-skill-card">
                    <div class="enemy-skill-card__main">
                      <h4 class="enemy-skill-card__name">◇ ${escapeHtml(sk.name)}</h4>
                      <div class="reader-prose">${formatParagraphs(sk.desc, kw, { highlightNumbers: true })}</div>
                    </div>
                    ${sk.gif ? `
                      <button type="button" class="enemy-skill-card__thumb" data-lightbox-url="${escapeHtml(sk.gif)}" data-lightbox-title="${escapeHtml(item.name)} · ${escapeHtml(sk.name)}" title="点击放大招式动画">
                        <img src="${escapeHtml(sk.gif)}" alt="${escapeHtml(sk.name)}" decoding="async" referrerpolicy="no-referrer" />
                        <span>⤢</span>
                      </button>
                    ` : ''}
                  </article>
                `).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      `;
    }
    const mats = Array.isArray(item.materials) ? item.materials : [];
    const weaks = Array.isArray(item.weakIcons) ? item.weakIcons : [];
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading('物种档案与背景考据', `${item.enemyType || '敌对'} · ${item.area || ''}`)}
          <div class="reader-prose reader-prose--serif">${formatParagraphs(item.introduce, kw, { glossary: true })}</div>
        </section>
        ${(weaks.length || item.resistance) ? `
          <section class="lore-section">
            ${renderArtHeading('战斗属性特征')}
            <div class="meta-matrix">
              ${weaks.length ? `
                <div class="meta-cell">
                  <span class="meta-cell__k">弱点属性</span>
                  <div class="enemy-weak-icons">${weaks.map((u) => `<img src="${escapeHtml(optimizeImageUrl(u, 'icon'))}" data-raw-src="${escapeHtml(u)}" alt="弱点" referrerpolicy="no-referrer" />`).join('')}</div>
                </div>
              ` : ''}
              ${item.resistance ? `<div class="meta-cell"><span class="meta-cell__k">属性抗性</span><span class="meta-cell__v">${escapeHtml(item.resistance)}</span></div>` : ''}
              <div class="meta-cell"><span class="meta-cell__k">出现星域</span><span class="meta-cell__v">${escapeHtml(item.area || '未知')}</span></div>
            </div>
          </section>
        ` : ''}
        ${mats.length ? `
          <section class="lore-section">
            ${renderArtHeading('战利品与掉落素材')}
            <div class="materials-row">
              ${mats.map((m) => `
                <div class="material-token">
                  ${m.icon ? `<img src="${escapeHtml(optimizeImageUrl(m.icon, 'icon'))}" data-raw-src="${escapeHtml(m.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                  <span>${escapeHtml(m.name)}</span>
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}
      </div>
    `;
  }

  if (cat === 'blessings') {
    return `
      <div class="lore-flow">
        ${item.requirement ? `
          <section class="lore-epigraph">
            <div class="lore-epigraph__tag">◈ 方程达成条件</div>
            <div class="reader-prose" style="color:var(--champagne);">${escapeHtml(item.requirement)}</div>
          </section>
        ` : ''}
        <section class="lore-section">
          ${renderArtHeading(item.kind && item.kind.includes('方程') ? '临界共鸣效果' : '祝福效果', `${item.rarity || 1}★ ${item.pathLabel || ''}`)}
          <div class="reader-prose">${formatParagraphs(item.effect, kw, { highlightNumbers: true })}</div>
        </section>
        <section class="lore-section">
          ${renderArtHeading('演算收录档案')}
          <div class="meta-matrix">
            <div class="meta-cell"><span class="meta-cell__k">所属命途</span><span class="meta-cell__v">${escapeHtml(item.pathLabel || '通用')}</span></div>
            <div class="meta-cell"><span class="meta-cell__k">类型分类</span><span class="meta-cell__v">${escapeHtml(item.kind || '祝福')}</span></div>
            <div class="meta-cell"><span class="meta-cell__k">收录模式</span><span class="meta-cell__v">${escapeHtml((item.modes || []).join(' / ') || '模拟宇宙')}</span></div>
          </div>
        </section>
      </div>
    `;
  }

  if (cat === 'events') {
    if (tab === 'branches') {
      const branches = Array.isArray(item.branches) ? item.branches : [];
      if (!branches.length) return '<p class="reader-prose">暂无分支对话记录。</p>';
      return `
        <div class="lore-flow">
          <section class="lore-section">
            ${renderArtHeading('事件抉择与分支对话录', `共 ${branches.length} 项记录`)}
            <div class="event-branch-list">
              ${branches.map((br, bIdx) => `
                <article class="event-branch-card" data-branch-idx="${bIdx}">
                  <h4 class="event-branch-card__opt">◆ ${escapeHtml(br.option || `分支 ${bIdx + 1}`)}</h4>
                  ${br.dialogue ? `<div class="reader-prose reader-prose--serif">${formatParagraphs(br.dialogue, kw, { highlightNumbers: true, glossary: true })}</div>` : ''}
                </article>
              `).join('')}
            </div>
          </section>
        </div>
      `;
    }
    return `
      <div class="lore-flow">
        ${item.rewardSummary ? `
          <section class="lore-section">
            ${renderArtHeading('事件可选结果与奖励', item.world || '模拟宇宙')}
            <div class="reader-prose">${formatParagraphs(item.rewardSummary, kw, { highlightNumbers: true })}</div>
          </section>
        ` : ''}
        ${item.intro ? `
          <section class="lore-section">
            ${renderArtHeading('事件遭遇实录')}
            <div class="lore-epigraph">
              <div class="reader-prose reader-prose--serif">${formatParagraphs(item.intro, kw, { glossary: true })}</div>
            </div>
          </section>
        ` : ''}
      </div>
    `;
  }

  if (cat === 'achievements') {
    const steps = Array.isArray(item.guideSteps) ? item.guideSteps : [];
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading('成就达成条件', `版本 ${item.version || '经典'}`)}
          <div class="reader-prose">${formatParagraphs(item.desc, kw, { highlightNumbers: true, glossary: true })}</div>
        </section>
        ${steps.length > 1 || (steps.length === 1 && steps[0].image) ? `
          <section class="lore-section">
            ${renderArtHeading('图文达成指引', `共 ${steps.length} 步`)}
            <div class="ach-steps-list">
              ${steps.map((st, sIdx) => `
                <article class="ach-step-item">
                  <div class="ach-step-item__num">STEP ${String(sIdx + 1).padStart(2, '0')}</div>
                  ${st.text ? `<div class="reader-prose">${formatParagraphs(st.text, kw, { highlightNumbers: true, glossary: true })}</div>` : ''}
                  ${st.image ? `
                    <button type="button" class="ach-step-item__img-btn" data-lightbox-url="${escapeHtml(st.image)}" data-lightbox-title="${escapeHtml(item.name)} · 指引 ${sIdx + 1}">
                      <img src="${escapeHtml(optimizeImageUrl(st.image, 'video-cover'))}" data-raw-src="${escapeHtml(st.image)}" alt="指引图 ${sIdx + 1}" loading="lazy" referrerpolicy="no-referrer" />
                    </button>
                  ` : ''}
                </article>
              `).join('')}
            </div>
          </section>
        ` : ''}
      </div>
    `;
  }

  // items：道具与珍藏
  if (tab === 'chars') {
    const charsHtml = renderRelatedCharactersSection('items', item.id, '所需角色一览');
    return `<div class="lore-flow">${charsHtml || '<p class="reader-prose">暂未收录关联角色。</p>'}</div>`;
  }

  const { effectText, loreText } = splitItemSummary(item);
  const sources = String(item.source || '')
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return `
    <div class="lore-flow">
      ${effectText ? `
        <section class="lore-section">
          ${renderArtHeading(isRecordDiscItem(item) ? '留声机曲目信息' : '道具效用', item.subCategory || item.itemGroup || '')}
          <div class="reader-prose">${formatParagraphs(effectText, kw, { highlightNumbers: true })}</div>
        </section>
      ` : ''}
      ${loreText ? `
        <section class="lore-section">
          ${renderArtHeading('背景文案与物品介绍', effectText ? '' : (item.subCategory || item.itemGroup || ''))}
          <div class="lore-epigraph">
            <div class="reader-prose reader-prose--serif">${formatParagraphs(loreText, kw, { glossary: true })}</div>
          </div>
        </section>
      ` : ''}
      ${sources.length ? `
        <section class="lore-section">
          ${renderArtHeading('获取途径', `共 ${sources.length} 项`)}
          <ul class="item-source-list">
            ${sources.map((src) => `<li><span class="item-source-list__mark" aria-hidden="true">◇</span><span>${highlightText(src, kw)}</span></li>`).join('')}
          </ul>
        </section>
      ` : ''}
      ${renderRelatedCharactersSection('items', item.id, '使用该材料的角色')}
    </div>
  `;
}

/** 公共辅助：跨板块双向反查渲染「关联角色」卡片网格 */
function renderRelatedCharactersSection(categoryId, itemId, heading = '关联角色推荐') {
  const chars = store.getRelatedCharacters(categoryId, itemId);
  if (!chars.length) return '';

  return `
    <section class="lore-section related-chars-section">
      ${renderArtHeading(heading, `共 ${chars.length} 位 · 点击跳转角色舞台`)}
      <div class="related-chars-grid">
        ${chars.map((c) => {
          const thumb = c.avatarIcon || c.cardImage || c.figureImage || '';
          const optThumb = optimizeImageUrl(thumb, 'icon');
          const elMeta = c.element ? getElementMeta(c.element, c.elementLabel) : null;
          const pathMeta = c.path ? getPathMeta(c.path, c.pathLabel) : null;
          return `
            <button type="button" class="related-char-card" data-jump-category="characters" data-jump-id="${escapeHtml(c.id)}">
              <div class="related-char-card__avatar">
                ${optThumb ? `<img src="${escapeHtml(optThumb)}" data-raw-src="${escapeHtml(thumb)}" alt="${escapeHtml(c.name)}" referrerpolicy="no-referrer" />` : ''}
              </div>
              <div class="related-char-card__info">
                <div class="related-char-card__name">${escapeHtml(c.name)}</div>
                <div class="related-char-card__meta">
                  <span>${c.rarity || 5}★</span>
                  ${elMeta ? `<span>· ${escapeHtml(elMeta.label)}</span>` : ''}
                  ${pathMeta ? `<span>· ${escapeHtml(pathMeta.label)}</span>` : ''}
                </div>
              </div>
              <span class="related-char-card__arrow" aria-hidden="true">→</span>
            </button>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

/** 智能分离道具文本中的“实用效果/说明”与“风味背景文案” */
function splitItemSummary(item) {
  const raw = String(item?.summary || '').trim();
  if (!raw) return { effectText: '', loreText: '' };

  const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  if (blocks.length >= 2) {
    const first = blocks[0];
    const looksLikeEffect = /^(使用后|可在|能够|用于|当前碟片|提升|恢复|解除|强化|解锁|获得|能够|消耗|用来)/.test(first)
      || /(提高|降低|回复|恢复|经验|行迹材料|晋阶材料|叠影|生命值|攻击力|防御力|暴击|速度|击破|百分比|\d+%)/.test(first);
    if (looksLikeEffect) {
      return {
        effectText: first,
        loreText: blocks.slice(1).join('\n\n'),
      };
    }
  }
  return { effectText: '', loreText: raw };
}

/** 渲染书籍右侧正文终端正文区（供整体渲染与切卷/字号切换局部复用） */
function renderBookTerminalBody(item, kw = state.keyword) {
  if (item.detailUrl && !item._detailLoaded) {
    const introPreview = item.summary ? `
      <section class="lore-epigraph" style="margin-bottom:22px;">
        ${item.obtain ? `<div class="lore-epigraph__tag">✦ 获取途径：${escapeHtml(item.obtain)}</div>` : ''}
        <div class="reader-prose reader-prose--serif">${formatParagraphs(item.summary, kw)}</div>
      </section>
    ` : '';

    if (state.viewer.detailError) {
      return `
        <div class="book-article">
          ${introPreview}
          <section class="curtain-error">
            <div class="curtain-error__title">书籍正文调阅受阻</div>
            <p class="curtain-error__desc">${escapeHtml(state.viewer.detailError)}</p>
            <button type="button" class="btn-astral-line" id="retry-detail-btn">重新调阅全文</button>
          </section>
        </div>
      `;
    }

    return `
      <div class="book-article">
        ${introPreview}
        <section class="curtain-loading" aria-live="polite">
          <div class="curtain-loading__head">
            <div class="astral-diamond-loader astral-diamond-loader--sm" aria-hidden="true"><span>✦</span></div>
            <span>正在调阅典籍分卷正文…</span>
          </div>
          <div class="curtain-skeleton-lines" aria-hidden="true">
            <span class="curtain-skeleton-line" style="width:94%"></span>
            <span class="curtain-skeleton-line" style="width:88%"></span>
            <span class="curtain-skeleton-line" style="width:76%"></span>
            <span class="curtain-skeleton-line" style="width:82%"></span>
            <span class="curtain-skeleton-line" style="width:60%"></span>
          </div>
        </section>
      </div>
    `;
  }

  const volumes = Array.isArray(item.volumes) ? item.volumes : [];
  if (!volumes.length) {
    return '<div class="book-article"><p class="reader-prose">暂无书籍正文记录。</p></div>';
  }

  const idx = Math.min(state.viewer.subIndex, Math.max(0, volumes.length - 1));
  const activeVol = volumes[idx];
  const hasPrev = idx > 0;
  const hasNext = idx < volumes.length - 1;

  return `
    <article class="book-article">
      ${(item.summary || item.obtain) ? `
        <section class="lore-epigraph book-article__epigraph">
          ${item.obtain ? `<div class="lore-epigraph__tag">✦ 收录获取：${escapeHtml(item.obtain)}</div>` : ''}
          ${item.summary ? `<div class="reader-prose">${formatParagraphs(item.summary, kw)}</div>` : ''}
        </section>
      ` : ''}

      <header class="book-article__header">
        <div class="book-article__vol-row">
          <div class="book-article__vol-tag">✦ 第 ${idx + 1} 卷 / 共 ${volumes.length} 卷${item.world ? ` · ${escapeHtml(item.world)}` : ''}</div>
          ${renderInlineBookmarkBtnHtml({
            categoryId: 'books',
            itemId: item.id,
            itemName: item.name,
            tab: 'volumes',
            subIndex: idx,
            segmentLabel: `第 ${idx + 1} 卷 · ${activeVol.title || ''}`,
            excerpt: activeVol.content || '',
          })}
        </div>
        <h3 class="book-article__title">${escapeHtml(activeVol.title)}</h3>
        <div class="book-article__rule" aria-hidden="true"></div>
      </header>

      <div class="book-article__prose reader-prose reader-prose--serif">
        ${formatParagraphs(activeVol.content, kw, { glossary: true })}
      </div>

      ${volumes.length > 1 ? `
        <nav class="book-pager" aria-label="分卷翻页">
          <button type="button" class="book-pager__btn" data-book-vol="${idx - 1}" ${hasPrev ? '' : 'disabled'}>
            <span aria-hidden="true">‹</span>
            <span>${hasPrev ? `上一卷 · ${escapeHtml(volumes[idx - 1].title)}` : '已是首卷'}</span>
          </button>
          <span class="book-pager__index">${idx + 1} / ${volumes.length}</span>
          <button type="button" class="book-pager__btn" data-book-vol="${idx + 1}" ${hasNext ? '' : 'disabled'}>
            <span>${hasNext ? `下一卷 · ${escapeHtml(volumes[idx + 1].title)}` : '已至末卷'}</span>
            <span aria-hidden="true">›</span>
          </button>
        </nav>
      ` : ''}
    </article>
  `;
}

/** 渲染书籍左侧竖向分卷目录条目（兼容摘要占位阶段与完整分片阶段） */
function renderBookRailListHtml(item) {
  const volumes = Array.isArray(item.volumes) && item.volumes.length
    ? item.volumes
    : (Array.isArray(item.volumeTitles) ? item.volumeTitles.map((title) => ({ title })) : []);
  if (!volumes.length) {
    return '<div class="book-rail__empty">单卷收录</div>';
  }
  const activeIdx = Math.min(state.viewer.subIndex, Math.max(0, volumes.length - 1));
  const prog = getBookProgress(item.id);
  const readSet = new Set(prog ? prog.readVols : []);

  return volumes.map((v, i) => {
    const isActive = i === activeIdx;
    const isRead = readSet.has(i);
    return `
      <button
        type="button"
        class="book-rail-item${isActive ? ' is-active' : ''}${isRead ? ' is-read' : ''}"
        data-book-vol="${i}"
        role="tab"
        aria-selected="${isActive}"
        title="${escapeHtml(v.title)}"
      >
        <span class="book-rail-item__mark" aria-hidden="true">${isActive ? '✦' : '◇'}</span>
        <span class="book-rail-item__title">${escapeHtml(v.title)}</span>
        ${isRead ? '<span class="book-rail-item__dot" title="已阅读"></span>' : ''}
      </button>
    `;
  }).join('');
}

function renderBookTerminalViewer(item, transitionDir = 'enter') {
  const volumesCount = Array.isArray(item.volumes)
    ? item.volumes.length
    : (Array.isArray(item.volumeTitles) ? item.volumeTitles.length : (Number(item.volumeCount) || 0));
  const prog = getBookProgress(item.id);
  const readCount = prog ? prog.readVols.length : 0;
  const coverRaw = item.figureImage || item.cardImage || '';
  const coverOpt = optimizeImageUrl(coverRaw, 'card-square');
  const fontPreset = getBookFontPreset();
  const animClass = transitionDir === 'next' ? 'is-slide-next' : transitionDir === 'prev' ? 'is-slide-prev' : 'is-enter';

  dom.viewerBackdropArt.dataset.rawSrc = coverRaw;
  dom.viewerBackdropArt.src = optimizeImageUrl(coverRaw, 'backdrop');
  dom.viewerCrumb.textContent = `✦ 书籍 · ${item.name}`;

  const idx = state.allMatched.findIndex((x) => x.id === item.id && (x._categoryId || state.categoryId) === 'books');
  dom.viewerPrevBtn.disabled = idx <= 0;
  dom.viewerNextBtn.disabled = idx === -1 || idx >= state.allMatched.length - 1;

  dom.viewerBody.className = 'stage-body stage-body--book';
  dom.viewerBody.innerHTML = `
    <aside class="book-rail ${animClass}" aria-label="书籍分卷目录">
      <div class="book-rail__meta">
        ${coverOpt ? `
          <button
            type="button"
            class="book-rail__cover-btn"
            data-lightbox-url="${escapeHtml(coverRaw)}"
            data-lightbox-title="${escapeHtml(item.name)}"
            title="点击鉴赏封面图标"
          >
            <img src="${escapeHtml(coverOpt)}" data-raw-src="${escapeHtml(coverRaw)}" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />
          </button>
        ` : ''}
        <div class="book-rail__meta-text">
          ${item.world ? `<span class="book-rail__world">✦ ${escapeHtml(item.world)}</span>` : ''}
          <h2 class="book-rail__title" id="viewer-title">${escapeHtml(item.name)}</h2>
          <div class="book-rail__progress" id="book-rail-progress">
            ${volumesCount > 0 ? `共 ${volumesCount} 卷 · 已读 ${Math.min(readCount, volumesCount)} / ${volumesCount}` : '典籍收录'}
          </div>
        </div>
      </div>

      <div class="book-rail__list" id="book-rail-list" role="tablist">
        ${renderBookRailListHtml(item)}
      </div>
    </aside>

    <section class="book-terminal">
      <header class="book-terminal__bar">
        <div class="book-terminal__info">
          <span class="book-terminal__name">${escapeHtml(item.name)}</span>
          ${item.world ? `<span class="book-terminal__world">${escapeHtml(item.world)}</span>` : ''}
        </div>
        <div class="book-terminal__tools">
          <div class="book-font-group" role="group" aria-label="正文字号">
            <button type="button" class="tool-line-btn${fontPreset === 'small' ? ' is-active' : ''}" data-book-font="small">小</button>
            <button type="button" class="tool-line-btn${fontPreset === 'medium' ? ' is-active' : ''}" data-book-font="medium">中</button>
            <button type="button" class="tool-line-btn${fontPreset === 'large' ? ' is-active' : ''}" data-book-font="large">大</button>
          </div>
          <button type="button" class="tool-line-btn tool-line-btn--gold" id="copy-citation-btn">✦ 一键复制出处引用</button>
        </div>
      </header>

      <div class="book-terminal__scroll" id="book-terminal-scroll">
        ${renderBookTerminalBody(item, state.keyword)}
      </div>
    </section>
  `;

  document.documentElement.style.setProperty('--reader-font-size', `${state.viewer.fontSize}px`);
  syncViewerBookmarkButton();
}

/** 选取角色代表语音（优先中文「初次见面」） */
function findQuickVoice(item) {
  const list = item.voices || [];
  if (!list.length) return null;
  return (
    list.find((v) => v.lang === '中' && v.title.includes('初次见面') && v.audioUrl)
    || list.find((v) => v.lang === '中' && v.audioUrl)
    || list.find((v) => v.audioUrl)
    || null
  );
}

function renderStageRailItems(tabs, activeTab, mobile = false) {
  return tabs
    .map((t) => {
      const isActive = t.id === activeTab;
      if (mobile) {
        return `
          <button type="button" class="mobile-rail-item${isActive ? ' is-active' : ''}" data-viewer-tab="${escapeHtml(t.id)}">
            <span>${isActive ? '✦' : '◇'}</span>
            <span>${escapeHtml(t.label)}</span>
          </button>
        `;
      }
      return `
        <button type="button" class="rail-item${isActive ? ' is-active' : ''}" data-viewer-tab="${escapeHtml(t.id)}" role="tab" aria-selected="${isActive}">
          <span class="rail-item__mark" aria-hidden="true">${isActive ? '✦' : '◇'}</span>
          <span class="rail-item__label">${escapeHtml(t.label)}</span>
        </button>
      `;
    })
    .join('');
}

function renderCurtainHeaderHtml(item, tabs) {
  const cat = item._categoryId || state.categoryId;
  const activeTabObj = tabs.find((t) => t.id === state.viewer.tab) || tabs[0];
  const showBookTools = cat === 'books';
  const showFontTools = cat === 'books' || state.viewer.tab === 'stories';

  return `
    <h3 class="stage-curtain__heading">${escapeHtml(activeTabObj.label)}</h3>
    ${(showFontTools || showBookTools) ? `
      <div class="stage-curtain__tools">
        ${showFontTools ? `
          <button type="button" class="tool-line-btn" data-font-delta="-1" title="缩小字号">A-</button>
          <button type="button" class="tool-line-btn" data-font-delta="1" title="放大字号">A+</button>
        ` : ''}
        ${showBookTools ? `<button type="button" class="tool-line-btn" id="copy-citation-btn">复制出处引用</button>` : ''}
      </div>
    ` : ''}
  `;
}

/** 局部更新导航轨与右侧阅读幕布（保持左侧立绘与粒子背景纹丝不动、零闪烁） */
function updateViewerCurtainAndRail(resetScroll = false) {
  const item = state.viewer.item;
  if (!item) return;
  const cat = item._categoryId || state.categoryId;

  if (cat === 'books') {
    const railList = document.getElementById('book-rail-list');
    if (railList) {
      railList.innerHTML = renderBookRailListHtml(item);
    }
    const progressEl = document.getElementById('book-rail-progress');
    if (progressEl) {
      const volsCount = Array.isArray(item.volumes)
        ? item.volumes.length
        : (Array.isArray(item.volumeTitles) ? item.volumeTitles.length : (Number(item.volumeCount) || 0));
      const prog = getBookProgress(item.id);
      const readCount = prog ? prog.readVols.length : 0;
      progressEl.textContent = volsCount > 0 ? `共 ${volsCount} 卷 · 已读 ${Math.min(readCount, volsCount)} / ${volsCount}` : '典籍收录';
    }
    const preset = getBookFontPreset();
    dom.viewerBody.querySelectorAll('[data-book-font]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.bookFont === preset);
    });
    const bookScroll = document.getElementById('book-terminal-scroll');
    if (bookScroll) {
      bookScroll.innerHTML = renderBookTerminalBody(item, state.keyword);
      if (resetScroll) bookScroll.scrollTop = 0;
    }
    document.documentElement.style.setProperty('--reader-font-size', `${state.viewer.fontSize}px`);
    return;
  }

  const tabs = getViewerTabs(item);
  if (!tabs.some((t) => t.id === state.viewer.tab)) {
    state.viewer.tab = tabs[0].id;
  }
  dom.viewerBody.classList.toggle('stage-body--single-tab', tabs.length <= 1);

  const desktopRail = dom.viewerBody.querySelector('.stage-rail__list');
  if (desktopRail) {
    desktopRail.innerHTML = renderStageRailItems(tabs, state.viewer.tab, false);
  }
  const mobileRail = dom.viewerBody.querySelector('.stage-mobile-rail');
  if (mobileRail) {
    mobileRail.innerHTML = renderStageRailItems(tabs, state.viewer.tab, true);
  }

  const headerEl = document.getElementById('stage-curtain-header');
  if (headerEl) {
    headerEl.innerHTML = renderCurtainHeaderHtml(item, tabs);
  }

  const scrollEl = document.getElementById('viewer-scroll');
  if (scrollEl) {
    scrollEl.innerHTML = renderViewerTabPanel(item);
    if (resetScroll) scrollEl.scrollTop = 0;
  }

  document.documentElement.style.setProperty('--reader-font-size', `${state.viewer.fontSize}px`);
}

/** 遗器星轨陈列台：切换部位时仅局部更新中央大图、光环动效、灯箱与右侧文案 */
function updateRelicOrbitStage(item) {
  if (!item) return;
  const pieces = Array.isArray(item.pieces) ? item.pieces : [];
  if (!pieces.length) return;

  const idx = Math.min(state.viewer.subIndex, pieces.length - 1);
  const p = pieces[idx];
  const rawIcon = p.icon || item.figureImage || item.cardImage || '';
  const optIcon = optimizeImageUrl(rawIcon, 'hero');

  dom.viewerBackdropArt.dataset.rawSrc = rawIcon;
  dom.viewerBackdropArt.src = optimizeImageUrl(rawIcon, 'backdrop');

  const coreImg = document.getElementById('relic-core-img');
  if (coreImg) {
    coreImg.dataset.rawSrc = rawIcon;
    coreImg.dataset.rawRetried = '';
    coreImg.src = optIcon;
    coreImg.alt = p.name;
  }
  const coreStage = document.getElementById('relic-core-display');
  if (coreStage) {
    coreStage.classList.remove('is-switching');
    void coreStage.offsetWidth;
    coreStage.classList.add('is-switching');
  }
  const coreSlot = document.getElementById('relic-core-slot');
  if (coreSlot) coreSlot.textContent = p.slot || '';
  const coreName = document.getElementById('relic-core-name');
  if (coreName) coreName.textContent = p.name || '';

  const zoomBtn = document.getElementById('open-lightbox-btn');
  if (zoomBtn && rawIcon) {
    zoomBtn.dataset.lightboxUrl = rawIcon;
    zoomBtn.dataset.lightboxTitle = `${item.name} · ${p.slot}「${p.name}」`;
  }

  dom.viewerBody.querySelectorAll('.relic-orbit-slot').forEach((btn) => {
    const active = Number(btn.dataset.subIndex) === idx;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  updateViewerCurtainAndRail(false);
}

/** 生成立绘工具条 HTML（供首屏舞台与详情补全复用） */
function renderHeroToolbarHtml(item, galleryList, gIdx, heroImg, heroObj) {
  return `
    ${galleryList.length > 1 ? `
      <div class="stage-hero__switch">
        ${galleryList.slice(0, 4).map((g, gi) => `
          <button
            type="button"
            class="hero-switch-btn${gi === gIdx ? ' is-active' : ''}"
            data-gallery-idx="${gi}"
            title="${escapeHtml(g.name)}"
          >${escapeHtml(compactArtLabel(g.name))}</button>
        `).join('')}
      </div>
    ` : '<span></span>'}
    ${heroImg ? `<button type="button" class="hero-zoom-btn" id="open-lightbox-btn" data-lightbox-url="${escapeHtml(heroImg)}" data-lightbox-title="${escapeHtml(item.name)} · ${escapeHtml(heroObj.name)}">⤢ 鉴赏</button>` : ''}
  `;
}

/** 详情异步到达后，无闪烁补充左舞台多立绘切换与初次见面语音按钮，并刷新幕布与轨 */
function refreshViewerHeroExtras(item) {
  if (!state.viewer.open || !state.viewer.item || state.viewer.item.id !== item.id) return;
  const cat = item._categoryId || state.categoryId;

  if (cat === 'books') {
    const vols = Array.isArray(item.volumes) ? item.volumes : [];
    if (vols.length > 0) {
      state.viewer.subIndex = Math.min(state.viewer.subIndex, vols.length - 1);
      recordBookVolumeRead(item.id, state.viewer.subIndex);
    }
    updateViewerCurtainAndRail(false);
    return;
  }

  const galleryList = Array.isArray(item.gallery) && item.gallery.length
    ? item.gallery
    : [{ name: '官方立绘', url: item.figureImage || item.cardImage || item.avatarIcon || '' }];
  const gIdx = Math.min(state.viewer.galleryIdx, galleryList.length - 1);
  const heroObj = galleryList[gIdx];
  const heroImg = heroObj.url || item.figureImage || item.cardImage || item.avatarIcon || '';

  const toolbarEl = document.getElementById('stage-hero-toolbar');
  if (toolbarEl) {
    toolbarEl.innerHTML = renderHeroToolbarHtml(item, galleryList, gIdx, heroImg, heroObj);
  }

  const titleRowEl = document.getElementById('stage-hero-title-row');
  if (titleRowEl && cat === 'characters' && !titleRowEl.querySelector('.quick-voice-btn')) {
    const quickVoice = findQuickVoice(item);
    if (quickVoice) {
      titleRowEl.insertAdjacentHTML(
        'beforeend',
        `<button
          type="button"
          class="quick-voice-btn"
          data-audio-url="${escapeHtml(quickVoice.audioUrl)}"
          data-idle-label="▶ ${escapeHtml(quickVoice.title)}"
          data-playing-label="■ 停止试听"
        >▶ ${escapeHtml(quickVoice.title)}</button>`
      );
    }
  }

  updateViewerCurtainAndRail(false);
}

/** 针对光锥舞台绑定阻尼 3D 视差倾斜与全息高光扫光（触屏端自动跳过） */
function bindLightConeHoloEffect() {
  if (holoRafId) {
    cancelAnimationFrame(holoRafId);
    holoRafId = 0;
  }
  if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const stageEl = dom.viewerBody.querySelector('.lc-holo-stage');
  const cardEl = dom.viewerBody.querySelector('.lc-holo-card');
  if (!stageEl || !cardEl) return;

  let targetRx = 0;
  let targetRy = 0;
  let curRx = 0;
  let curRy = 0;
  let gx = 50;
  let gy = 50;
  let animating = false;

  const tick = () => {
    curRx += (targetRx - curRx) * 0.16;
    curRy += (targetRy - curRy) * 0.16;
    cardEl.style.setProperty('--rx', `${curRx.toFixed(2)}deg`);
    cardEl.style.setProperty('--ry', `${curRy.toFixed(2)}deg`);
    cardEl.style.setProperty('--gx', `${gx.toFixed(1)}%`);
    cardEl.style.setProperty('--gy', `${gy.toFixed(1)}%`);

    if (Math.abs(targetRx - curRx) > 0.04 || Math.abs(targetRy - curRy) > 0.04) {
      holoRafId = requestAnimationFrame(tick);
    } else {
      cardEl.style.setProperty('--rx', `${targetRx.toFixed(2)}deg`);
      cardEl.style.setProperty('--ry', `${targetRy.toFixed(2)}deg`);
      animating = false;
      holoRafId = 0;
    }
  };

  const ensureTick = () => {
    if (!animating) {
      animating = true;
      holoRafId = requestAnimationFrame(tick);
    }
  };

  stageEl.addEventListener('pointermove', (e) => {
    const rect = stageEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width - 0.5) * 2));
    const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height - 0.5) * 2));
    targetRy = nx * 10.5;
    targetRx = -ny * 8.5;
    gx = ((nx + 1) * 50);
    gy = ((ny + 1) * 50);
    cardEl.classList.add('is-tilting');
    ensureTick();
  });

  stageEl.addEventListener('pointerleave', () => {
    targetRx = 0;
    targetRy = 0;
    gx = 50;
    gy = 50;
    cardEl.classList.remove('is-tilting');
    ensureTick();
  });
}

/** 按板块渲染专属左侧舞台核心视觉（光锥3D卡面 / 遗器星轨阵 / 奇物收容台 / 道具黑胶与星级浮台） */
function renderStageHeroVisual(cat, item, heroImg, heroOptImg, animClass, visualClass) {
  if (cat === 'lightcones') {
    const r = Number(item.rarity) || 4;
    const fallbackRaw = item.fallbackCardImage || item.cardImage || '';
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="lc-holo-stage">
          <div class="lc-holo-card lc-holo-card--r${r}">
            <div class="lc-holo-frame" aria-hidden="true">
              <span class="lc-holo-corner lc-holo-corner--tl">✦</span>
              <span class="lc-holo-corner lc-holo-corner--br">✦</span>
            </div>
            <div class="lc-holo-card__inner">
              ${heroOptImg ? `<img class="lc-holo-card__img" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg || fallbackRaw)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
              <div class="lc-holo-glare" aria-hidden="true"></div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (cat === 'relics') {
    const pieces = Array.isArray(item.pieces) ? item.pieces : [];
    const idx = Math.min(state.viewer.subIndex, Math.max(0, pieces.length - 1));
    const activePiece = pieces[idx] || {};
    const coreRaw = activePiece.icon || heroImg;
    const coreOpt = optimizeImageUrl(coreRaw, 'hero');
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="relic-orbit-stage">
          <div class="relic-core-display" id="relic-core-display">
            <svg class="relic-core-display__orbit" viewBox="0 0 280 280" fill="none" aria-hidden="true">
              <circle cx="140" cy="140" r="126" stroke="#ebd096" stroke-opacity="0.28" stroke-width="1" />
              <circle cx="140" cy="140" r="102" stroke="#ffffff" stroke-opacity="0.16" stroke-width="0.9" stroke-dasharray="4 8" />
              <polygon points="140,8 145,20 140,26 135,20" fill="#ebd096" fill-opacity="0.6" />
              <polygon points="140,272 145,260 140,254 135,260" fill="#ebd096" fill-opacity="0.6" />
            </svg>
            <div class="relic-core-display__pulse" aria-hidden="true"></div>
            <div class="relic-core-frame">
              <div class="relic-core-frame__mat">
                ${coreOpt ? `<img class="relic-core-display__img" id="relic-core-img" src="${escapeHtml(coreOpt)}" data-raw-src="${escapeHtml(coreRaw)}" decoding="async" fetchpriority="high" alt="${escapeHtml(activePiece.name || item.name)}" referrerpolicy="no-referrer" />` : ''}
              </div>
            </div>
          </div>
          <div class="relic-core-label">
            <span class="relic-core-label__slot" id="relic-core-slot">${escapeHtml(activePiece.slot || '')}</span>
            <span class="relic-core-label__name" id="relic-core-name">${escapeHtml(activePiece.name || '')}</span>
          </div>
          ${pieces.length ? `
            <div class="relic-orbit-ring" data-count="${pieces.length}" role="tablist" aria-label="遗器部位选择">
              ${pieces.map((p, i) => `
                <button
                  type="button"
                  class="relic-orbit-slot${i === idx ? ' is-active' : ''}"
                  data-sub-index="${i}"
                  role="tab"
                  aria-selected="${i === idx}"
                  title="${escapeHtml(p.slot)} · ${escapeHtml(p.name)}"
                >
                  <span class="relic-orbit-slot__box">
                    <span class="relic-orbit-slot__inner">
                      ${p.icon ? `<img src="${escapeHtml(optimizeImageUrl(p.icon, 'icon'))}" data-raw-src="${escapeHtml(p.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                    </span>
                  </span>
                  <span class="relic-orbit-slot__slot">${escapeHtml(p.slot)}</span>
                </button>
              `).join('')}
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  if (cat === 'curios') {
    const isNeg = item.curioType === 'negative' || item.curioTypeLabel === '负面奇物';
    const isWeighted = item.curioTypeLabel === '加权奇物' || item.category === '加权奇物';
    const kindCls = isNeg ? 'is-negative' : (isWeighted ? 'is-weighted' : 'is-standard');
    const chamberTag = isNeg ? '⚠ 负面收容警告' : (isWeighted ? '◈ 差分加权奇物' : '◇ 黑塔空间站收容');
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="curio-chamber ${kindCls}">
          <div class="curio-chamber__core">
            <svg class="curio-chamber__rings" viewBox="0 0 300 300" fill="none" aria-hidden="true">
              <circle class="curio-ring-outer" cx="150" cy="150" r="136" stroke="currentColor" stroke-opacity="0.34" stroke-width="1" stroke-dasharray="10 6" />
              <circle class="curio-ring-inner" cx="150" cy="150" r="106" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" />
              <path d="M150 6L155 18L150 26L145 18Z" fill="currentColor" fill-opacity="0.65" />
              <path d="M150 294L155 282L150 274L145 282Z" fill="currentColor" fill-opacity="0.65" />
            </svg>
            ${isWeighted ? '<div class="curio-chamber__halo" aria-hidden="true"></div>' : ''}
            ${heroOptImg ? `<img class="curio-chamber__img" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
          </div>
          <div class="curio-chamber__badge">${chamberTag}</div>
        </div>
      </div>
    `;
  }

  if (cat === 'items') {
    if (isRecordDiscItem(item)) {
      return `
        <div class="stage-hero__artwork-wrap ${animClass}">
          <div class="item-vinyl-stage">
            <div class="item-vinyl-ring-outer" aria-hidden="true"></div>
            <div class="item-vinyl-disc">
              <div class="item-vinyl-disc__grooves" aria-hidden="true"></div>
              <div class="item-vinyl-disc__sheen" aria-hidden="true"></div>
              <div class="item-vinyl-disc__center">
                ${heroOptImg ? `<img src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
              </div>
            </div>
            <div class="item-vinyl-stage__tag">♪ 列车留声机收录曲目</div>
          </div>
        </div>
      `;
    }
    const r = Math.max(1, Math.min(5, Number(item.rarity) || 3));
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="item-pedestal-stage item-pedestal-stage--r${r}">
          <div class="item-pedestal-stage__core">
            <svg class="item-pedestal-stage__rings" viewBox="0 0 300 300" fill="none" aria-hidden="true">
              <circle class="curio-ring-outer" cx="150" cy="150" r="134" stroke="#ebd096" stroke-opacity="0.24" stroke-width="1" stroke-dasharray="8 8" />
              <circle class="curio-ring-inner" cx="150" cy="150" r="108" stroke="currentColor" stroke-opacity="0.28" stroke-width="1" />
              <polygon points="150,8 155,19 150,26 145,19" fill="#ebd096" fill-opacity="0.62" />
              <polygon points="150,292 155,281 150,274 145,281" fill="#ebd096" fill-opacity="0.62" />
            </svg>
            <div class="item-pedestal-frame">
              <div class="item-pedestal-frame__mat">
                ${heroOptImg ? `<img class="item-pedestal-stage__img" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
              </div>
            </div>
          </div>
          <div class="item-pedestal-stage__base" aria-hidden="true">
            <span class="item-pedestal-stage__diamond">✦</span>
          </div>
        </div>
      </div>
    `;
  }

  if (cat === 'enemies') {
    const weaks = Array.isArray(item.weakIcons) ? item.weakIcons : [];
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="enemy-stage-hero">
          ${heroOptImg ? `<img class="stage-hero__img stage-hero__img--enemy" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
          ${weaks.length ? `
            <div class="enemy-stage-weaks" aria-label="弱点属性">
              <span class="enemy-stage-weaks__label">弱点</span>
              <div class="enemy-stage-weaks__icons">
                ${weaks.map((u) => `<img src="${escapeHtml(optimizeImageUrl(u, 'icon'))}" data-raw-src="${escapeHtml(u)}" alt="" referrerpolicy="no-referrer" />`).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }

  if (cat === 'blessings') {
    const pathMeta = item.path ? getPathMeta(item.path, item.pathLabel) : null;
    const isEq = item.kind && item.kind.includes('方程');
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="blessing-stage-orbit ${isEq ? 'is-equation' : ''}">
          <div class="blessing-stage-orbit__core">
            <svg class="curio-chamber__rings" viewBox="0 0 300 300" fill="none" aria-hidden="true">
              <circle class="curio-ring-outer" cx="150" cy="150" r="136" stroke="currentColor" stroke-opacity="0.34" stroke-width="1" stroke-dasharray="10 6" />
              <circle class="curio-ring-inner" cx="150" cy="150" r="106" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" />
              <path d="M150 6L155 18L150 26L145 18Z" fill="currentColor" fill-opacity="0.65" />
              <path d="M150 294L155 282L150 274L145 282Z" fill="currentColor" fill-opacity="0.65" />
            </svg>
            <div class="blessing-stage-orbit__emblem">
              ${pathMeta && pathMeta.icon
                ? `<img src="${escapeHtml(pathMeta.icon)}" alt="${escapeHtml(pathMeta.label)}" referrerpolicy="no-referrer" />`
                : `<span class="blessing-stage-orbit__glyph">${isEq ? '◈' : '✦'}</span>`}
            </div>
          </div>
          <div class="curio-chamber__badge">${escapeHtml(item.requirement || item.kind || '模拟宇宙祝福')}</div>
        </div>
      </div>
    `;
  }

  if (cat === 'events') {
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="curio-chamber is-standard">
          <div class="curio-chamber__core">
            <svg class="curio-chamber__rings" viewBox="0 0 300 300" fill="none" aria-hidden="true">
              <circle class="curio-ring-outer" cx="150" cy="150" r="136" stroke="currentColor" stroke-opacity="0.32" stroke-width="1" stroke-dasharray="8 8" />
              <circle class="curio-ring-inner" cx="150" cy="150" r="108" stroke="currentColor" stroke-opacity="0.24" stroke-width="1" />
              <path d="M150 6L155 18L150 26L145 18Z" fill="currentColor" fill-opacity="0.65" />
              <path d="M150 294L155 282L150 274L145 282Z" fill="currentColor" fill-opacity="0.65" />
            </svg>
            <div class="item-pedestal-frame">
              <div class="item-pedestal-frame__mat">
                ${heroOptImg ? `<img class="item-pedestal-stage__img" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
              </div>
            </div>
          </div>
          <div class="curio-chamber__badge">◇ ${escapeHtml(item.world || '模拟宇宙')}</div>
        </div>
      </div>
    `;
  }

  if (cat === 'achievements') {
    return `
      <div class="stage-hero__artwork-wrap ${animClass}">
        <div class="blessing-stage-orbit">
          <div class="blessing-stage-orbit__core">
            <svg class="curio-chamber__rings" viewBox="0 0 300 300" fill="none" aria-hidden="true">
              <circle class="curio-ring-outer" cx="150" cy="150" r="136" stroke="#ebd096" stroke-opacity="0.34" stroke-width="1" stroke-dasharray="10 6" />
              <circle class="curio-ring-inner" cx="150" cy="150" r="106" stroke="#ffffff" stroke-opacity="0.2" stroke-width="1" />
              <polygon points="150,8 156,22 150,30 144,22" fill="#ebd096" fill-opacity="0.72" />
              <polygon points="150,292 156,278 150,270 144,278" fill="#ebd096" fill-opacity="0.72" />
            </svg>
            <div class="blessing-stage-orbit__emblem blessing-stage-orbit__emblem--ach">
              <span class="blessing-stage-orbit__glyph">✧</span>
            </div>
          </div>
          <div class="curio-chamber__badge">✦ 版本 ${escapeHtml(item.version || '经典')} · 成就记录</div>
        </div>
      </div>
    `;
  }

  // characters 默认破框全身立绘
  return `
    <div class="stage-hero__artwork-wrap ${animClass}">
      ${heroOptImg ? `<img class="${visualClass}" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
    </div>
  `;
}

/** 渲染全屏无缝游戏内舞台（角色/光锥/遗器/奇物/道具三列沉浸舞台，书籍双栏典籍终端） */
function renderViewer(transitionDir = 'enter') {
  const item = state.viewer.item;
  if (!item) return;

  if (holoRafId) {
    cancelAnimationFrame(holoRafId);
    holoRafId = 0;
  }

  const cat = item._categoryId || state.categoryId;
  const cfg = store.getCategoryConfig(cat);
  const theme = resolveViewerTheme(item);
  dom.detailViewer.dataset.theme = theme;
  stardust.start(theme);
  renderStageWatermark(item);
  syncViewerHistoryUI();

  if (cat === 'books') {
    renderBookTerminalViewer(item, transitionDir);
    return;
  }

  const tabs = getViewerTabs(item);
  if (!tabs.some((t) => t.id === state.viewer.tab)) {
    state.viewer.tab = tabs[0].id;
  }
  dom.viewerBody.className = tabs.length <= 1 ? 'stage-body stage-body--single-tab' : 'stage-body';

  const galleryList = Array.isArray(item.gallery) && item.gallery.length
    ? item.gallery
    : [{ name: '官方立绘', url: item.figureImage || item.cardImage || item.avatarIcon || '' }];
  const gIdx = Math.min(state.viewer.galleryIdx, galleryList.length - 1);
  const heroObj = galleryList[gIdx];
  let heroImg = heroObj.url || item.figureImage || item.cardImage || item.avatarIcon || '';
  let lightboxTitle = `${item.name} · ${heroObj.name}`;

  if (cat === 'relics' && Array.isArray(item.pieces) && item.pieces.length) {
    const pIdx = Math.min(state.viewer.subIndex, item.pieces.length - 1);
    const activePiece = item.pieces[pIdx];
    if (activePiece && activePiece.icon) {
      heroImg = activePiece.icon;
      lightboxTitle = `${item.name} · ${activePiece.slot}「${activePiece.name}」`;
    }
  }

  const heroOptImg = optimizeImageUrl(heroImg, 'hero');

  dom.viewerBackdropArt.dataset.rawSrc = heroImg || '';
  if (heroImg) {
    dom.viewerBackdropArt.hidden = false;
    dom.viewerBackdropArt.src = optimizeImageUrl(heroImg, 'backdrop');
  } else {
    dom.viewerBackdropArt.hidden = true;
    dom.viewerBackdropArt.removeAttribute('src');
  }
  dom.viewerCrumb.textContent = `✦ ${cfg.title} · ${item.name}`;

  const idx = state.allMatched.findIndex((x) => x.id === item.id && (x._categoryId || state.categoryId) === cat);
  dom.viewerPrevBtn.disabled = idx <= 0;
  dom.viewerNextBtn.disabled = idx === -1 || idx >= state.allMatched.length - 1;

  // 左下无框电影字幕元信息
  const metaTokens = [];
  if (item.path) {
    const pm = getPathMeta(item.path, item.pathLabel);
    metaTokens.push(`<span class="hero-meta-item">${pm.icon ? `<img src="${escapeHtml(pm.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}<span>${escapeHtml(pm.label)}</span></span>`);
  }
  if (item.element) {
    const em = getElementMeta(item.element, item.elementLabel);
    metaTokens.push(`<span class="hero-meta-item">${em.icon ? `<img src="${escapeHtml(em.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}<span>${escapeHtml(em.label)}</span></span>`);
  }
  if (item.faction) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.faction)}</span>`);
  if (item.world) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.world)}</span>`);
  if (item.area) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.area)}</span>`);
  if (item.enemyType) metaTokens.push(`<span class="hero-meta-item">${escapeHtml(item.enemyType)}</span>`);
  if (item.kind) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.kind)}</span>`);
  if (item.version && cat === 'achievements') metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">版本 ${escapeHtml(item.version)}</span>`);
  if (item.relicTypeLabel) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.relicTypeLabel)}</span>`);
  if (item.curioTypeLabel) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.curioTypeLabel)}</span>`);
  if (item.subCategory && cat === 'items') metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.subCategory)}</span>`);
  else if (item.itemGroup) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.itemGroup)}</span>`);

  const metaHtml = metaTokens.join('<span class="hero-meta-sep" aria-hidden="true"></span>');
  const stars = '✦'.repeat(Math.max(1, Math.min(5, Number(item.rarity) || 4)));
  const visualClass = cat === 'characters'
    ? 'stage-hero__img stage-hero__img--character'
    : cat === 'lightcones'
      ? 'stage-hero__img stage-hero__img--lightcone'
      : 'stage-hero__img stage-hero__img--square';

  const animClass = transitionDir === 'next'
    ? 'is-slide-next'
    : transitionDir === 'prev'
      ? 'is-slide-prev'
      : 'is-enter';

  const quickVoice = cat === 'characters' ? findQuickVoice(item) : null;
  const toolbarHtml = cat === 'relics'
    ? `<span></span>${heroImg ? `<button type="button" class="hero-zoom-btn" id="open-lightbox-btn" data-lightbox-url="${escapeHtml(heroImg)}" data-lightbox-title="${escapeHtml(lightboxTitle)}">⤢ 鉴赏</button>` : ''}`
    : renderHeroToolbarHtml(item, galleryList, gIdx, heroImg, heroObj);

  dom.viewerBody.innerHTML = `
    <aside class="stage-rail" aria-label="详情模块导航">
      <div class="stage-rail__list" role="tablist">
        ${renderStageRailItems(tabs, state.viewer.tab, false)}
      </div>
    </aside>

    <section class="stage-hero">
      <div class="stage-hero__watermark" aria-hidden="true">${buildStageWatermarkHtml(item)}</div>
      <div class="stage-hero__toolbar" id="stage-hero-toolbar">
        ${toolbarHtml}
      </div>

      ${renderStageHeroVisual(cat, item, heroImg, heroOptImg, animClass, visualClass)}

      <div class="stage-hero__caption">
        <div class="stage-hero__stars" aria-label="${item.rarity || 4}星">${stars}</div>
        <div class="stage-hero__title-row" id="stage-hero-title-row">
          <h2 class="stage-hero__title" id="viewer-title">${escapeHtml(item.name)}</h2>
          ${quickVoice ? `
            <button
              type="button"
              class="quick-voice-btn"
              data-audio-url="${escapeHtml(quickVoice.audioUrl)}"
              data-idle-label="▶ ${escapeHtml(quickVoice.title)}"
              data-playing-label="■ 停止试听"
            >▶ ${escapeHtml(quickVoice.title)}</button>
          ` : ''}
        </div>
        <div class="stage-hero__rule" aria-hidden="true"></div>
        ${metaHtml ? `<div class="stage-hero__meta">${metaHtml}</div>` : ''}
      </div>
    </section>

    <div class="stage-mobile-rail" role="tablist" aria-label="详情模块切换">
      ${renderStageRailItems(tabs, state.viewer.tab, true)}
    </div>

    <section class="stage-curtain">
      <div class="stage-curtain__header" id="stage-curtain-header">
        ${renderCurtainHeaderHtml(item, tabs)}
      </div>
      <div class="stage-curtain__scroll" id="viewer-scroll">
        ${renderViewerTabPanel(item)}
      </div>
    </section>
  `;

  if (cat === 'lightcones') {
    bindLightConeHoloEffect();
  }

  document.documentElement.style.setProperty('--reader-font-size', `${state.viewer.fontSize}px`);
  syncViewerBookmarkButton();
}

function showToast(msg) {
  dom.copyToast.textContent = msg;
  dom.copyToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.copyToast.hidden = true;
  }, 2200);
}

/** 跨环境文本复制工具 */
async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 回退 execCommand
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function openLightbox(url, caption) {
  if (!url) return;
  dom.lightboxImg.src = url;
  dom.lightboxCaption.textContent = caption || '';
  dom.artLightbox.hidden = false;
  uiAudio.playOpen();
}

function closeLightbox() {
  if (!dom.artLightbox || dom.artLightbox.hidden) return;
  dom.artLightbox.hidden = true;
  dom.lightboxImg.removeAttribute('src');
  uiAudio.playClose();
}

function syncViewerHash(categoryId, itemId, tabId) {
  const suffix = tabId && tabId !== 'overview' && tabId !== 'story' && tabId !== 'pieces' && tabId !== 'volumes' && tabId !== 'curio' && tabId !== 'item'
    ? `?tab=${tabId}`
    : '';
  const hash = `#${categoryId}/${itemId}${suffix}`;
  if (window.location.hash !== hash) history.replaceState(null, '', hash);
}

function syncViewerHistoryUI() {
  if (!dom.viewerPrevArchiveBtn) return;
  const depth = state.viewerHistory.length;
  dom.viewerPrevArchiveBtn.hidden = depth === 0;
  if (depth > 0) {
    const prev = state.viewerHistory[depth - 1];
    dom.viewerPrevArchiveBtn.title = `返回上一档案：${prev.name}`;
  }
}

async function loadViewerDetailSafe(categoryId, itemId, reqId, { forceReload = false } = {}) {
  state.viewer.detailLoading = true;
  state.viewer.detailError = '';
  try {
    const loadedItem = await store.loadItemDetail(categoryId, itemId, { forceReload });
    if (reqId !== state.viewerReqSeq || !state.viewer.open || !state.viewer.item || state.viewer.item.id !== itemId) {
      return;
    }
    state.viewer.detailLoading = false;
    state.viewer.detailError = '';
    if (loadedItem) {
      refreshViewerHeroExtras(loadedItem);
      if (pendingLocateContext && pendingLocateContext.itemId === itemId) {
        const ctx = pendingLocateContext;
        pendingLocateContext = null;
        requestAnimationFrame(() => locateAndFlashParagraph(ctx.tab, ctx.subIndex, ctx.query, ctx.voiceTitle));
      }
    }
  } catch (err) {
    if (reqId !== state.viewerReqSeq || !state.viewer.open || !state.viewer.item || state.viewer.item.id !== itemId) {
      return;
    }
    state.viewer.detailLoading = false;
    state.viewer.detailError = err?.message || '档案明细读取失败';
    updateViewerCurtainAndRail(false);
  }
}

function openViewer(categoryId, itemId, initialTab = null, transitionDir = 'enter', options = {}) {
  const item = store.findItem(categoryId, itemId);
  if (!item) return;

  stopVoiceAudio();
  if (options.fromGallery || !options.preserveHistory) {
    state.viewerHistory = [];
  }

  const reqId = ++state.viewerReqSeq;
  const needsDetail = Boolean(item.detailUrl && !item._detailLoaded);
  const tabs = getViewerTabs(item);
  const resolvedTab = initialTab && tabs.some((t) => t.id === initialTab)
    ? initialTab
    : (tabs[0] ? tabs[0].id : 'volumes');

  let initialSubIndex = typeof options.subIndex === 'number' ? options.subIndex : 0;
  if (categoryId === 'books' && typeof options.subIndex !== 'number') {
    const prog = getBookProgress(item.id);
    if (prog) initialSubIndex = prog.lastVol;
  }

  state.viewer.open = true;
  state.viewer.item = item;
  state.viewer.tab = resolvedTab;
  state.viewer.subIndex = initialSubIndex;
  state.viewer.galleryIdx = 0;
  state.viewer.skillIdx = 0;
  state.viewer.eidolonIdx = 0;
  state.viewer.eidolonExpandAll = false;
  state.viewer.relicExpandAll = Boolean(options.relicExpandAll);
  state.viewer.voiceType = 'all';
  state.viewer.voiceQuery = '';
  state.viewer.detailLoading = needsDetail;
  state.viewer.detailError = '';

  if (categoryId === 'books' && !needsDetail) {
    const vols = Array.isArray(item.volumes) ? item.volumes : [];
    if (vols.length) {
      state.viewer.subIndex = Math.min(state.viewer.subIndex, vols.length - 1);
      recordBookVolumeRead(item.id, state.viewer.subIndex);
      syncBookCardReadBadge(item.id);
    }
  }

  dom.detailViewer.hidden = false;
  document.body.classList.add('viewer-open');
  renderViewer(transitionDir);
  syncViewerHash(categoryId, itemId, resolvedTab);
  if (!options.silentAudio) {
    uiAudio.playOpen();
  }

  if (needsDetail) {
    loadViewerDetailSafe(categoryId, itemId, reqId);
  } else if (pendingLocateContext && pendingLocateContext.itemId === itemId) {
    const ctx = pendingLocateContext;
    pendingLocateContext = null;
    requestAnimationFrame(() => locateAndFlashParagraph(ctx.tab, ctx.subIndex, ctx.query, ctx.voiceTitle));
  }

  // 在光锥/遗器/道具舞台中如角色反向索引尚未加载，后台静默加载并局部补全「关联角色」
  if ((categoryId === 'lightcones' || categoryId === 'relics' || categoryId === 'items') && !store.cache.has('characters')) {
    store.ensureReverseIndexReady().then(() => {
      if (reqId === state.viewerReqSeq && state.viewer.open && state.viewer.item?.id === itemId) {
        updateViewerCurtainAndRail(false);
      }
    });
  }
}

function closeViewer() {
  if (!state.viewer.open) return;
  const lastItem = state.viewer.item;
  if (holoRafId) {
    cancelAnimationFrame(holoRafId);
    holoRafId = 0;
  }
  closeLightbox();
  stopVoiceAudio();
  stardust.stop();
  state.viewerReqSeq += 1;
  state.viewerHistory = [];
  state.viewer.open = false;
  state.viewer.item = null;
  state.viewer.detailLoading = false;
  state.viewer.detailError = '';
  dom.detailViewer.hidden = true;
  document.body.classList.remove('viewer-open');
  syncViewerHistoryUI();
  uiAudio.playClose();

  if (lastItem && (lastItem._categoryId || state.categoryId) === 'books') {
    syncBookCardReadBadge(lastItem.id);
  }

  const base = `#${state.categoryId}`;
  if (window.location.hash !== base) history.replaceState(null, '', base);
}

function stepViewer(offset) {
  if (!state.viewer.open || !state.viewer.item) return;
  const cat = state.viewer.item._categoryId || state.categoryId;
  const idx = state.allMatched.findIndex((x) => x.id === state.viewer.item.id && (x._categoryId || state.categoryId) === cat);
  const next = state.allMatched[idx + offset];
  if (next) {
    openViewer(next._categoryId || state.categoryId, next.id, null, offset > 0 ? 'next' : 'prev');
  }
}

async function jumpToRelatedItem(targetCategoryId, targetItemId) {
  stopVoiceAudio();
  if (state.viewer.open && state.viewer.item) {
    const cur = state.viewer.item;
    const curCat = cur._categoryId || state.categoryId;
    if (curCat === targetCategoryId && cur.id === targetItemId) return;
    state.viewerHistory.push({
      categoryId: curCat,
      itemId: cur.id,
      name: cur.name,
      tab: state.viewer.tab,
      subIndex: state.viewer.subIndex,
      relicExpandAll: state.viewer.relicExpandAll,
    });
  }

  try {
    await store.loadCategory(targetCategoryId);
    const targetItem = store.findItem(targetCategoryId, targetItemId);
    if (!targetItem) {
      showToast('未找到对应关联档案');
      if (state.viewerHistory.length) state.viewerHistory.pop();
      syncViewerHistoryUI();
      return;
    }
    openViewer(targetCategoryId, targetItemId, null, 'next', { preserveHistory: true });
  } catch (err) {
    if (state.viewerHistory.length) state.viewerHistory.pop();
    syncViewerHistoryUI();
    showToast(err?.message || '关联档案加载失败');
  }
}

function popViewerHistory() {
  if (!state.viewerHistory.length) return;
  const prev = state.viewerHistory.pop();
  openViewer(prev.categoryId, prev.itemId, prev.tab, 'prev', {
    preserveHistory: true,
    subIndex: prev.subIndex,
    relicExpandAll: prev.relicExpandAll,
  });
}

async function switchCategory(categoryId, options = {}) {
  stopVoiceAudio();
  const reqId = ++state.categoryReqSeq;
  const cfg = store.getCategoryConfig(categoryId);
  const changed = state.categoryId !== cfg.id;
  state.categoryId = cfg.id;
  if (changed) {
    state.filters = {};
    state.mobileFilterOpen = false;
    if (!options.silentAudio) uiAudio.playTab();
  }

  renderNavTabs();
  if (!options.keepHash && !state.viewer.open) {
    history.replaceState(null, '', `#${cfg.id}`);
  }

  try {
    if (options.forceReload) store.cache.delete(cfg.id);
    if (!store.cache.has(cfg.id)) {
      renderFilterRibbon();
      renderLoadingStage(cfg.title);
    }
    await store.loadCategory(cfg.id, { forceReload: Boolean(options.forceReload) });
    if (reqId !== state.categoryReqSeq) return;

    renderFilterRibbon();
    renderGallery();

    if (options.openItemId) openViewer(cfg.id, options.openItemId, options.openTab || null);
  } catch (err) {
    if (reqId !== state.categoryReqSeq) return;
    renderFilterRibbon();
    renderErrorStage(err);
  }
}

async function toggleGlobalScope() {
  uiAudio.playTab();
  state.globalScope = !state.globalScope;
  dom.globalScopeBtn.setAttribute('aria-pressed', String(state.globalScope));
  if (state.globalScope) {
    const hasUnloaded = store.categories.some((c) => !store.cache.has(c.id));
    if (hasUnloaded) {
      dom.resultCount.textContent = '正在同步全库六大板块索引…';
    }
    try {
      await store.loadAllCategories();
    } catch (err) {
      showToast(err?.message || '全库索引同步受阻，请稍后重试');
    }
  }
  renderFilterRibbon();
  renderGallery();
}

function parseInitialHash() {
  const raw = window.location.hash.replace(/^#/, '').trim();
  if (!raw) return { categoryId: 'characters', itemId: null, tab: null };
  const [pathPart, queryPart] = raw.split('?');
  const [cat, itemId] = pathPart.split('/');
  const params = new URLSearchParams(queryPart || '');
  const valid = store.categories.some((c) => c.id === cat);
  return {
    categoryId: valid ? cat : 'characters',
    itemId: itemId || null,
    tab: params.get('tab'),
  };
}

function locateAndFlashParagraph(tab, subIndex, query, voiceTitle = '') {
  const container = document.getElementById('book-terminal-scroll') || document.getElementById('viewer-scroll');
  if (!container) return;

  let targetEl = null;
  if (tab === 'stories') {
    targetEl = container.querySelector(`.story-chapter[data-story-idx="${subIndex}"]`);
  } else if (tab === 'branches') {
    targetEl = container.querySelector(`.event-branch-card[data-branch-idx="${subIndex}"]`);
  } else if (tab === 'voices') {
    const item = state.viewer.item;
    const allVoices = item?.voices || [];
    const wantedTitle = voiceTitle || (allVoices[subIndex]?.title || '');
    if (wantedTitle) {
      targetEl = [...container.querySelectorAll('.voice-row')].find(
        (el) => el.dataset.voiceTitle === wantedTitle
      );
    }
  } else if (tab === 'volumes') {
    targetEl = container.querySelector('.book-article__header') || container.querySelector('.book-article__prose p');
  } else if (/^piece-\d+$/.test(tab || '')) {
    targetEl = container.querySelector('.lore-section:nth-of-type(2)') || container.querySelector('.lore-section');
  }

  const q = String(query || '').trim().split(/\s+/)[0]?.toLowerCase() || '';
  if (targetEl && q) {
    const pHit = [...targetEl.querySelectorAll('p')].find((p) => p.textContent.toLowerCase().includes(q));
    if (pHit) targetEl = pHit;
  } else if (!targetEl && q) {
    targetEl = [...container.querySelectorAll('p, .relic-bonus-row, .enemy-skill-card')].find(
      (el) => el.textContent.toLowerCase().includes(q)
    ) || null;
  }
  if (!targetEl) {
    targetEl = container.querySelector('.book-article__prose p, .lore-section p, .lore-section');
  }
  if (!targetEl) return;

  targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
  targetEl.classList.remove('lore-locate-flash');
  void targetEl.offsetWidth;
  targetEl.classList.add('lore-locate-flash');
  setTimeout(() => targetEl.classList.remove('lore-locate-flash'), 2400);
}

/** 世界观专有名词微光词条卡控制器 */
function showGlossaryPopover(termBtn) {
  const termId = termBtn.dataset.glossaryId;
  const entry = store.getGlossaryEntry(termId);
  if (!entry || !dom.glossaryPopover) return;

  clearTimeout(glossaryHideTimer);
  activeGlossaryTermText = termBtn.dataset.glossaryWord || entry.term;
  dom.glossaryPopoverTerm.textContent = entry.term;
  dom.glossaryPopoverBadge.textContent = entry.category || '设定';
  dom.glossaryPopoverPath.textContent = entry.pathLabel ? `✦ ${entry.pathLabel}` : '';
  dom.glossaryPopoverPath.hidden = !entry.pathLabel;
  dom.glossaryPopoverSummary.textContent = entry.summary || '';
  dom.glossaryPopover.hidden = false;

  const rect = termBtn.getBoundingClientRect();
  const pop = dom.glossaryPopover;
  const popW = Math.min(340, window.innerWidth - 24);
  pop.style.width = `${popW}px`;
  const popH = pop.offsetHeight || 190;

  let left = rect.left + rect.width / 2 - popW / 2;
  left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
  let top = rect.bottom + 10;
  if (top + popH > window.innerHeight - 12) {
    top = Math.max(12, rect.top - popH - 10);
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function hideGlossaryPopover(immediate = false) {
  if (!dom.glossaryPopover) return;
  clearTimeout(glossaryHideTimer);
  if (immediate) {
    dom.glossaryPopover.hidden = true;
    return;
  }
  glossaryHideTimer = setTimeout(() => {
    dom.glossaryPopover.hidden = true;
  }, 180);
}

/** 跨库全文深度检索控制台 */
function openDeepSearchModal(initialQuery = '') {
  if (!dom.deepSearchModal) return;
  hideGlossaryPopover(true);
  dom.deepSearchModal.hidden = false;
  uiAudio.playOpen();
  if (typeof initialQuery === 'string' && initialQuery) {
    dom.deepSearchInput.value = initialQuery;
  }
  dom.deepSearchClear.hidden = dom.deepSearchInput.value.length === 0;
  renderDeepSearchTabs();
  runDeepSearch(dom.deepSearchInput.value);
  requestAnimationFrame(() => {
    dom.deepSearchInput.focus();
    dom.deepSearchInput.select();
  });
}

function closeDeepSearchModal() {
  if (!dom.deepSearchModal || dom.deepSearchModal.hidden) return;
  dom.deepSearchModal.hidden = true;
  uiAudio.playClose();
}

function renderDeepSearchTabs() {
  if (!dom.deepSearchTabs) return;
  const allTabs = [{ id: 'all', title: '全部板块' }, ...store.categories.map((c) => ({ id: c.id, title: c.title }))];
  dom.deepSearchTabs.innerHTML = allTabs.map((t) => `
    <button
      type="button"
      class="deep-tab-btn${deepSearchCatFilter === t.id ? ' is-active' : ''}"
      data-deep-cat="${escapeHtml(t.id)}"
      role="tab"
      aria-selected="${deepSearchCatFilter === t.id}"
    >${escapeHtml(t.title)}</button>
  `).join('');
}

async function runDeepSearch(rawQuery) {
  const q = String(rawQuery || '').trim();
  const reqId = ++deepSearchSeq;
  dom.deepSearchClear.hidden = q.length === 0;

  if (!q) {
    dom.deepSearchResults.innerHTML = `
      <div class="deep-search-empty">
        <div class="deep-search-empty__title">✦ 输入任意关键词，穿透星穹全库文献</div>
        <p class="deep-search-empty__desc">支持直检 101 位角色故事与语音、689 本全卷书籍、172 把光锥、64 套遗器、231 种敌对物种与 682 项成就。</p>
        <div class="deep-search-suggestions">
          ${['阿基维利', '螺丝咕姆', '星核', '博识尊', '阿哈'].map((kw) => `
            <button type="button" class="tool-line-btn" data-deep-suggest="${kw}">✦ ${kw}</button>
          `).join('')}
        </div>
      </div>
    `;
    return;
  }

  dom.deepSearchResults.innerHTML = `
    <div class="curtain-loading">
      <div class="curtain-loading__head">
        <div class="astral-diamond-loader astral-diamond-loader--sm" aria-hidden="true"><span>✦</span></div>
        <span>正在穿透检索全库正文与分卷档案…</span>
      </div>
    </div>
  `;

  try {
    const res = await store.searchFulltext(q, { categoryFilter: deepSearchCatFilter, maxPerCategory: 14 });
    if (reqId !== deepSearchSeq) return;
    if (!res.total) {
      dom.deepSearchResults.innerHTML = `
        <div class="deep-search-empty">
          <div class="deep-search-empty__title">未检索到与「${escapeHtml(q)}」相关的正文文献</div>
          <p class="deep-search-empty__desc">可尝试切换「全部板块」或更换更简短的关键词。</p>
        </div>
      `;
      return;
    }

    const html = `
      <div class="deep-search-summary">共检索到 <span>${res.total}</span> 处正文命中，点击条目一键直达定位</div>
      ${res.groups.map((grp) => `
        <section class="deep-group">
          <div class="deep-group__head">
            <h3 class="deep-group__title">✦ ${escapeHtml(grp.categoryTitle)}</h3>
            <span class="deep-group__count">${grp.totalCount} 处命中</span>
          </div>
          <div class="deep-group__list">
            ${grp.hits.map((h) => `
              <button
                type="button"
                class="deep-hit-item"
                data-deep-cat="${escapeHtml(h.cat)}"
                data-deep-id="${escapeHtml(h.id)}"
                data-deep-tab="${escapeHtml(h.tab)}"
                data-deep-sub="${h.subIndex}"
              >
                <div class="deep-hit-item__head">
                  <span class="deep-hit-item__name">${escapeHtml(h.name)}</span>
                  <span class="deep-hit-item__loc">${escapeHtml(h.locLabel)}</span>
                </div>
                <p class="deep-hit-item__snippet">${highlightText(h.snippet, q).replace(/class="search-hit"/g, 'class="deep-hit-hl"')}</p>
              </button>
            `).join('')}
          </div>
        </section>
      `).join('')}
    `;
    dom.deepSearchResults.innerHTML = html;
  } catch (err) {
    if (reqId !== deepSearchSeq) return;
    dom.deepSearchResults.innerHTML = `<div class="deep-search-empty"><div class="deep-search-empty__title">全文索引加载受阻：${escapeHtml(err?.message || '请稍后重试')}</div></div>`;
  }
}

async function openDeepSearchHit(hit, query) {
  closeDeepSearchModal();
  if (state.viewer.open && state.viewer.item) {
    const cur = state.viewer.item;
    state.viewerHistory.push({
      categoryId: cur._categoryId || state.categoryId,
      itemId: cur.id,
      name: cur.name,
      tab: state.viewer.tab,
      subIndex: state.viewer.subIndex,
      relicExpandAll: state.viewer.relicExpandAll,
    });
  }

  try {
    await store.loadCategory(hit.cat);
    const subIdx = Number(hit.subIndex) || 0;
    pendingLocateContext = {
      itemId: hit.id,
      tab: hit.tab,
      subIndex: subIdx,
      query,
    };
    openViewer(hit.cat, hit.id, hit.tab, 'enter', {
      preserveHistory: state.viewerHistory.length > 0,
      subIndex: subIdx,
    });
    if (hit.cat === 'characters' && hit.tab === 'voices') {
      state.viewer.voiceLang = '中';
      state.viewer.voiceType = 'all';
      state.viewer.voiceQuery = '';
    }
  } catch (err) {
    showToast(err?.message || '跳转目标档案失败');
  }
}

function closeMoreNavMenu() {
  const menu = document.getElementById('nav-more-menu');
  const btn = document.getElementById('nav-more-btn');
  if (menu) menu.hidden = true;
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function bindEvents() {
  dom.navTabs.addEventListener('click', (e) => {
    const moreBtn = e.target.closest('#nav-more-btn');
    if (moreBtn) {
      uiAudio.playTab();
      const menu = document.getElementById('nav-more-menu');
      if (menu) {
        const nextOpen = menu.hidden;
        menu.hidden = !nextOpen;
        moreBtn.setAttribute('aria-expanded', String(nextOpen));
      }
      return;
    }
    const itemBtn = e.target.closest('.nav-more-item, .nav-tab[data-category]');
    if (itemBtn && itemBtn.dataset.category) {
      closeMoreNavMenu();
      switchCategory(itemBtn.dataset.category);
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#nav-more-wrap')) {
      closeMoreNavMenu();
    }
    if (!e.target.closest('.glossary-term') && !e.target.closest('#glossary-popover')) {
      hideGlossaryPopover(true);
    }
  });

  document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    uiAudio.playTab();
    state.filters = {};
    state.keyword = '';
    dom.searchInput.value = '';
    dom.searchClearBtn.hidden = true;
    switchCategory('characters');
  });

  dom.searchInput.addEventListener('input', async () => {
    state.keyword = dom.searchInput.value;
    dom.searchClearBtn.hidden = state.keyword.length === 0;
    if (state.globalScope && state.keyword.trim()) {
      try {
        await store.loadAllCategories();
      } catch (err) {
        showToast(err?.message || '全库索引同步受阻，请稍后重试');
      }
    }
    renderFilterRibbon();
    renderGallery();
  });

  dom.searchClearBtn.addEventListener('click', () => {
    uiAudio.playTab();
    state.keyword = '';
    dom.searchInput.value = '';
    dom.searchClearBtn.hidden = true;
    renderFilterRibbon();
    renderGallery();
    dom.searchInput.focus();
  });

  dom.globalScopeBtn.addEventListener('click', toggleGlobalScope);

  dom.mobileFilterToggle?.addEventListener('click', () => {
    uiAudio.playTab();
    state.mobileFilterOpen = !state.mobileFilterOpen;
    syncMobileFilterUI();
  });

  dom.mobileFilterClear?.addEventListener('click', () => {
    uiAudio.playTab();
    state.filters = {};
    renderFilterRibbon();
    renderGallery();
  });

  dom.filterGroups.addEventListener('click', (e) => {
    const btn = e.target.closest('.ribbon-btn');
    if (!btn) return;
    uiAudio.playTab();
    const { filterKey, filterValue } = btn.dataset;
    if (String(state.filters[filterKey] ?? '') === String(filterValue)) {
      delete state.filters[filterKey];
    } else {
      state.filters[filterKey] = filterValue;
    }
    renderFilterRibbon();
    renderGallery();
  });

  dom.sortSelect.addEventListener('change', () => {
    uiAudio.playTab();
    state.sort = dom.sortSelect.value;
    renderGallery();
  });

  dom.loadMoreBtn.addEventListener('click', () => {
    uiAudio.playTab();
    appendMoreCards();
  });

  if ('IntersectionObserver' in window) {
    loadObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          appendMoreCards();
        }
      },
      { rootMargin: '220px' }
    );
    loadObserver.observe(dom.loadMoreBar);
  }

  dom.galleryGrid.addEventListener('click', (e) => {
    const card = e.target.closest('.gallery-card');
    if (card) openViewer(card.dataset.categoryId, card.dataset.itemId, null, 'enter', { fromGallery: true });
  });

  dom.galleryGrid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.gallery-card');
    if (!card) return;
    e.preventDefault();
    openViewer(card.dataset.categoryId, card.dataset.itemId, null, 'enter', { fromGallery: true });
  });

  // 全屏舞台内部图片 OSS 压缩失败自动回退原图
  const handleImgFallback = (e) => {
    const imgEl = e.target;
    if (!imgEl || imgEl.tagName !== 'IMG') return;
    const raw = imgEl.dataset.rawSrc;
    if (raw && !imgEl.dataset.rawRetried && imgEl.src !== raw) {
      imgEl.dataset.rawRetried = '1';
      imgEl.src = raw;
    }
  };
  dom.viewerBody.addEventListener('error', handleImgFallback, true);
  dom.viewerBackdropArt?.addEventListener('error', handleImgFallback);

  // 全局统一悬停轻触音效（覆盖顶栏、二级筛选菜单、排序、画廊卡片、详情轨/子按钮与弹层）
  let lastHoverEl = null;
  const HOVER_SFX_SELECTOR = 'button:not(:disabled), a[href], select, .gallery-card, .glossary-term';
  document.addEventListener('pointerover', (e) => {
    if (window.matchMedia && !window.matchMedia('(pointer: fine)').matches) return;
    const target = e.target.closest(HOVER_SFX_SELECTOR);
    if (!target || target === lastHoverEl) return;
    lastHoverEl = target;
    uiAudio.playHover();
  });
  document.addEventListener('pointerout', (e) => {
    if (!lastHoverEl) return;
    const related = e.relatedTarget;
    if (!related || !lastHoverEl.contains(related)) {
      lastHoverEl = null;
    }
  });

  // 全屏舞台内部全部交互委派（切 Tab / 技能 / 星魂 / 语音 / 分卷仅局部刷新幕布与轨，零闪烁）
  dom.viewerBody.addEventListener('click', (e) => {
    const inlineBmBtn = e.target.closest('.inline-bookmark-btn');
    if (inlineBmBtn) {
      e.stopPropagation();
      toggleBookmark({
        categoryId: inlineBmBtn.dataset.bmCat || '',
        itemId: inlineBmBtn.dataset.bmId || '',
        itemName: inlineBmBtn.dataset.bmName || state.viewer.item?.name || '',
        tab: inlineBmBtn.dataset.bmTab || '',
        subIndex: Number(inlineBmBtn.dataset.bmSub) || 0,
        voiceTitle: inlineBmBtn.dataset.bmVoiceTitle || '',
        voiceLang: inlineBmBtn.dataset.bmVoiceLang || '',
        segmentLabel: inlineBmBtn.dataset.bmLabel || '',
        excerpt: inlineBmBtn.dataset.bmExcerpt || '',
      });
      return;
    }

    const tabBtn = e.target.closest('[data-viewer-tab]');
    if (tabBtn && state.viewer.item) {
      stopVoiceAudio();
      uiAudio.playTab();
      const it = state.viewer.item;
      const itemCat = it._categoryId || state.categoryId;
      const nextTab = tabBtn.dataset.viewerTab;
      state.viewer.tab = nextTab;

      const mPiece = itemCat === 'relics' ? /^piece-(\d+)$/.exec(nextTab) : null;
      if (mPiece) {
        state.viewer.subIndex = Number(mPiece[1]) || 0;
        state.viewer.relicExpandAll = false;
        updateRelicOrbitStage(it);
      } else {
        if (itemCat !== 'relics') state.viewer.subIndex = 0;
        updateViewerCurtainAndRail(true);
      }
      if (tabBtn.classList.contains('mobile-rail-item')) {
        const activeBtn = dom.viewerBody.querySelector(`.mobile-rail-item[data-viewer-tab="${state.viewer.tab}"]`);
        activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
      syncViewerHash(itemCat, it.id, state.viewer.tab);
      return;
    }

    const galBtn = e.target.closest('[data-gallery-idx]');
    if (galBtn) {
      uiAudio.playTab();
      state.viewer.galleryIdx = Number(galBtn.dataset.galleryIdx) || 0;
      renderViewer('enter');
      return;
    }

    const lbBtn = e.target.closest('[data-lightbox-url]');
    if (lbBtn) {
      openLightbox(lbBtn.dataset.lightboxUrl, lbBtn.dataset.lightboxTitle || '');
      return;
    }

    const skillBtn = e.target.closest('[data-skill-idx]');
    if (skillBtn) {
      uiAudio.playTab();
      state.viewer.skillIdx = Number(skillBtn.dataset.skillIdx) || 0;
      updateViewerCurtainAndRail(false);
      return;
    }

    const eidBtn = e.target.closest('[data-eidolon-idx]');
    if (eidBtn) {
      uiAudio.playTab();
      state.viewer.eidolonExpandAll = false;
      state.viewer.eidolonIdx = Number(eidBtn.dataset.eidolonIdx) || 0;
      updateViewerCurtainAndRail(false);
      return;
    }

    if (e.target.closest('#toggle-eidolon-mode')) {
      uiAudio.playTab();
      state.viewer.eidolonExpandAll = !state.viewer.eidolonExpandAll;
      updateViewerCurtainAndRail(false);
      return;
    }

    if (e.target.closest('#toggle-relic-mode')) {
      uiAudio.playTab();
      state.viewer.relicExpandAll = !state.viewer.relicExpandAll;
      updateViewerCurtainAndRail(false);
      return;
    }

    const vLangBtn = e.target.closest('[data-voice-lang]');
    if (vLangBtn) {
      stopVoiceAudio();
      uiAudio.playTab();
      state.viewer.voiceLang = vLangBtn.dataset.voiceLang;
      updateViewerCurtainAndRail(false);
      return;
    }

    const vTypeBtn = e.target.closest('[data-voice-type]');
    if (vTypeBtn) {
      stopVoiceAudio();
      uiAudio.playTab();
      state.viewer.voiceType = vTypeBtn.dataset.voiceType;
      updateViewerCurtainAndRail(false);
      return;
    }

    const jumpBtn = e.target.closest('[data-jump-category]');
    if (jumpBtn) {
      jumpToRelatedItem(jumpBtn.dataset.jumpCategory, jumpBtn.dataset.jumpId);
      return;
    }

    const bookVolBtn = e.target.closest('[data-book-vol]');
    if (bookVolBtn && !bookVolBtn.disabled && state.viewer.item) {
      uiAudio.playTab();
      const it = state.viewer.item;
      const vols = Array.isArray(it.volumes) ? it.volumes : [];
      const maxIdx = vols.length ? vols.length - 1 : Math.max(0, (Number(it.volumeCount) || 1) - 1);
      const nextIdx = Math.max(0, Math.min(maxIdx, Number(bookVolBtn.dataset.bookVol) || 0));
      state.viewer.subIndex = nextIdx;
      recordBookVolumeRead(it.id, nextIdx);
      syncBookCardReadBadge(it.id);
      updateViewerCurtainAndRail(true);
      const activeRail = dom.viewerBody.querySelector(`.book-rail-item[data-book-vol="${nextIdx}"]`);
      activeRail?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      return;
    }

    const subBtn = e.target.closest('[data-sub-index]');
    if (subBtn && state.viewer.item) {
      uiAudio.playTab();
      const nextIdx = Number(subBtn.dataset.subIndex) || 0;
      state.viewer.subIndex = nextIdx;
      const it = state.viewer.item;
      const itemCat = it._categoryId || state.categoryId;
      if (itemCat === 'relics') {
        state.viewer.tab = `piece-${nextIdx}`;
        updateRelicOrbitStage(it);
        syncViewerHash(itemCat, it.id, state.viewer.tab);
      } else {
        updateViewerCurtainAndRail(false);
      }
      return;
    }

    const playBtn = e.target.closest('[data-audio-url]');
    if (playBtn) {
      toggleVoiceAudio(playBtn.dataset.audioUrl, playBtn);
      return;
    }

    const bookFontBtn = e.target.closest('[data-book-font]');
    if (bookFontBtn) {
      uiAudio.playTab();
      const nextSize = BOOK_FONT_PRESETS[bookFontBtn.dataset.bookFont] || 17;
      state.viewer.fontSize = nextSize;
      localStorage.setItem('hsr_reader_font_size', String(nextSize));
      document.documentElement.style.setProperty('--reader-font-size', `${nextSize}px`);
      dom.viewerBody.querySelectorAll('[data-book-font]').forEach((btn) => {
        btn.classList.toggle('is-active', btn === bookFontBtn);
      });
      return;
    }

    const fontBtn = e.target.closest('[data-font-delta]');
    if (fontBtn) {
      uiAudio.playTab();
      const next = Math.min(22, Math.max(13, state.viewer.fontSize + (Number(fontBtn.dataset.fontDelta) || 0)));
      state.viewer.fontSize = next;
      localStorage.setItem('hsr_reader_font_size', String(next));
      document.documentElement.style.setProperty('--reader-font-size', `${next}px`);
      return;
    }

    if (e.target.closest('#retry-detail-btn') && state.viewer.item) {
      uiAudio.playTab();
      const targetItem = state.viewer.item;
      const targetCat = targetItem._categoryId || state.categoryId;
      state.viewer.detailLoading = true;
      state.viewer.detailError = '';
      updateViewerCurtainAndRail(false);
      loadViewerDetailSafe(targetCat, targetItem.id, state.viewerReqSeq, { forceReload: true });
      return;
    }

    if (e.target.closest('#copy-citation-btn') && state.viewer.item) {
      uiAudio.playTab();
      const it = state.viewer.item;
      const vols = it.volumes || [];
      const activeVol = vols[state.viewer.subIndex];
      const worldTag = it.world ? ` [${it.world}]` : '';
      const cite = activeVol
        ? `${activeVol.content}\n\n——《${it.name}》· ${activeVol.title}${worldTag}`
        : `${it.summary || it.name}\n\n——《${it.name}》${worldTag}`;
      copyTextToClipboard(cite).then((ok) => {
        showToast(ok ? '✦ 已复制带出处引用' : '复制失败，请手动选中复制');
      });
    }
  });

  // 语音即时检索输入委派（仅更新列表与计数，输入框不断焦、立绘零闪烁）
  dom.viewerBody.addEventListener('input', (e) => {
    if (e.target.id === 'voice-search-input') {
      stopVoiceAudio();
      const val = e.target.value;
      const pos = e.target.selectionStart || val.length;
      state.viewer.voiceQuery = val;
      updateViewerCurtainAndRail(false);
      const newInput = document.getElementById('voice-search-input');
      if (newInput) {
        newInput.focus();
        newInput.setSelectionRange(pos, pos);
      }
    }
  });

  dom.viewerBackBtn?.addEventListener('click', closeViewer);
  dom.viewerPrevArchiveBtn?.addEventListener('click', popViewerHistory);
  dom.viewerCloseBtn.addEventListener('click', closeViewer);
  dom.viewerPrevBtn.addEventListener('click', () => stepViewer(-1));
  dom.viewerNextBtn.addEventListener('click', () => stepViewer(1));
  dom.lightboxCloseBtn?.addEventListener('click', closeLightbox);
  dom.artLightbox?.addEventListener('click', (e) => {
    if (e.target === dom.artLightbox) closeLightbox();
  });

  dom.deepSearchTrigger?.addEventListener('click', () => openDeepSearchModal(dom.searchInput.value));
  dom.deepSearchBackdrop?.addEventListener('click', closeDeepSearchModal);
  dom.deepSearchClose?.addEventListener('click', closeDeepSearchModal);
  dom.deepSearchClear?.addEventListener('click', () => {
    uiAudio.playTab();
    dom.deepSearchInput.value = '';
    runDeepSearch('');
    dom.deepSearchInput.focus();
  });
  dom.deepSearchInput?.addEventListener('input', () => {
    clearTimeout(deepSearchTimer);
    const val = dom.deepSearchInput.value;
    deepSearchTimer = setTimeout(() => runDeepSearch(val), 150);
  });
  dom.deepSearchTabs?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-deep-cat]');
    if (!btn) return;
    uiAudio.playTab();
    deepSearchCatFilter = btn.dataset.deepCat;
    renderDeepSearchTabs();
    runDeepSearch(dom.deepSearchInput.value);
  });
  dom.deepSearchResults?.addEventListener('click', (e) => {
    const sug = e.target.closest('[data-deep-suggest]');
    if (sug) {
      uiAudio.playTab();
      dom.deepSearchInput.value = sug.dataset.deepSuggest;
      runDeepSearch(dom.deepSearchInput.value);
      return;
    }
    const hitBtn = e.target.closest('.deep-hit-item');
    if (hitBtn) {
      openDeepSearchHit(
        {
          cat: hitBtn.dataset.deepCat,
          id: hitBtn.dataset.deepId,
          tab: hitBtn.dataset.deepTab,
          subIndex: Number(hitBtn.dataset.deepSub) || 0,
        },
        dom.deepSearchInput.value
      );
    }
  });

  // 世界观词条高亮悬停/点击浮窗交互
  dom.viewerBody.addEventListener('pointerover', (e) => {
    if (window.matchMedia && !window.matchMedia('(pointer: fine)').matches) return;
    const termBtn = e.target.closest('.glossary-term');
    if (termBtn) showGlossaryPopover(termBtn);
  });
  dom.viewerBody.addEventListener('pointerout', (e) => {
    const termBtn = e.target.closest('.glossary-term');
    if (termBtn) hideGlossaryPopover(false);
  });
  dom.viewerBody.addEventListener('click', (e) => {
    const termBtn = e.target.closest('.glossary-term');
    if (termBtn) {
      e.stopPropagation();
      uiAudio.playTab();
      showGlossaryPopover(termBtn);
    }
  }, true);
  dom.glossaryPopover?.addEventListener('pointerenter', () => clearTimeout(glossaryHideTimer));
  dom.glossaryPopover?.addEventListener('pointerleave', () => hideGlossaryPopover(false));
  dom.glossaryPopoverSearch?.addEventListener('click', () => {
    uiAudio.playTab();
    const word = activeGlossaryTermText || dom.glossaryPopoverTerm?.textContent || '';
    hideGlossaryPopover(true);
    if (word) openDeepSearchModal(word);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dom.deepSearchModal && !dom.deepSearchModal.hidden) {
        closeDeepSearchModal();
      } else {
        openDeepSearchModal(dom.searchInput.value);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (dom.bookmarkDrawer && !dom.bookmarkDrawer.hidden) closeBookmarkDrawer();
      else if (dom.deepSearchModal && !dom.deepSearchModal.hidden) closeDeepSearchModal();
      else if (dom.glossaryPopover && !dom.glossaryPopover.hidden) hideGlossaryPopover(true);
      else if (!dom.artLightbox.hidden) closeLightbox();
      else if (state.viewer.open) closeViewer();
      else if (document.activeElement === dom.searchInput && dom.searchInput.value) {
        state.keyword = '';
        dom.searchInput.value = '';
        dom.searchClearBtn.hidden = true;
        renderFilterRibbon();
        renderGallery();
      }
      closeMoreNavMenu();
      return;
    }
    if (state.viewer.open && dom.artLightbox.hidden && (dom.deepSearchModal?.hidden !== false) && (dom.bookmarkDrawer?.hidden !== false) && document.activeElement?.id !== 'voice-search-input') {
      if (e.key === 'ArrowLeft') stepViewer(-1);
      if (e.key === 'ArrowRight') stepViewer(1);
      const curItem = state.viewer.item;
      if (curItem && (curItem._categoryId || state.categoryId) === 'relics' && Array.isArray(curItem.pieces) && curItem.pieces.length > 1) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const delta = e.key === 'ArrowUp' ? -1 : 1;
          state.viewer.subIndex = (state.viewer.subIndex + delta + curItem.pieces.length) % curItem.pieces.length;
          state.viewer.tab = `piece-${state.viewer.subIndex}`;
          updateRelicOrbitStage(curItem);
          syncViewerHash('relics', curItem.id, state.viewer.tab);
        }
      }
    }
  });

  // 顶栏音效开关与线索板抽屉事件
  dom.sfxToggleBtn?.addEventListener('click', () => {
    const next = uiAudio.toggle();
    syncSfxToggleBtn();
    if (next) uiAudio.playTab();
    showToast(next ? '✦ 星铁交互音效已开启' : '交互音效已静音');
  });

  dom.viewerBookmarkBtn?.addEventListener('click', () => {
    const item = state.viewer.item;
    if (!item) return;
    const cat = item._categoryId || state.categoryId;
    toggleBookmark({
      categoryId: cat,
      itemId: item.id,
      itemName: item.name,
      tab: '',
      subIndex: 0,
      segmentLabel: '完整档案',
      excerpt: item.intro || item.story || item.summary || item.effect || item.desc || '',
    });
  });

  dom.bookmarkDrawerTrigger?.addEventListener('click', openBookmarkDrawer);
  dom.bookmarkDrawerBackdrop?.addEventListener('click', closeBookmarkDrawer);
  dom.bookmarkDrawerClose?.addEventListener('click', closeBookmarkDrawer);
  dom.bookmarkExportBtn?.addEventListener('click', exportBookmarksJson);
  dom.bookmarkImportBtn?.addEventListener('click', () => dom.bookmarkImportInput?.click());
  dom.bookmarkImportInput?.addEventListener('change', () => {
    const file = dom.bookmarkImportInput.files?.[0];
    if (file) importBookmarksJson(file);
    dom.bookmarkImportInput.value = '';
  });

  dom.bookmarkFilterTabs?.addEventListener('click', (e) => {
    const tab = e.target.closest('[data-bm-filter]');
    if (!tab) return;
    bookmarkFilterCat = tab.dataset.bmFilter || 'all';
    uiAudio.playTab();
    renderBookmarkDrawer();
  });

  dom.bookmarkList?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-bm-remove]');
    if (delBtn) {
      e.stopPropagation();
      removeBookmark(delBtn.dataset.bmRemove);
      return;
    }
    const jumpBtn = e.target.closest('[data-bm-open]');
    if (jumpBtn) {
      openBookmarkTarget(jumpBtn.dataset.bmOpen);
    }
  });

  dom.bookmarkList?.addEventListener('input', (e) => {
    const noteInput = e.target.closest('[data-bm-note]');
    if (!noteInput) return;
    updateBookmarkNote(noteInput.dataset.bmNote, noteInput.value);
  });

  if (/Mac|iPhone|iPad/i.test(navigator.platform || '')) {
    dom.searchKbdHint.textContent = '⌘ K';
  }
}

async function init() {
  bindEvents();
  syncSfxToggleBtn();
  syncBookmarkCountBadge();
  const { categoryId, itemId, tab } = parseInitialHash();
  await switchCategory(categoryId, { openItemId: itemId, openTab: tab, keepHash: Boolean(itemId), silentAudio: true });
  // 延后在首屏主要图鉴渲染完毕后再后台静默加载全库 meta 与世界观词典，不阻塞首屏呈现
  store.loadMeta().then((meta) => {
    if (meta && meta.updatedAt && dom.footerMetaInfo) {
      dom.footerMetaInfo.textContent = `数据同步自米游社观测枢（${meta.updatedAt}）· 版权归属 miHoYo / HoYoverse`;
    }
  });
  store.loadGlossary().then(() => {
    if (state.viewer.open && state.viewer.item) {
      updateViewerCurtainAndRail(false);
    }
  });
}

init();
