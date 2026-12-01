/**
 * 星穹智库 - AAA 游戏客户端级沉浸式画廊与全屏舞台控制器
 */
import { DataBankStore, getPathMeta, getElementMeta } from './store.js';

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
  nebula: ['235, 208, 150', '194, 166, 255', '255, 255, 255'],
  crimson: ['235, 208, 150', '246, 134, 148', '255, 240, 242'],
};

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
  viewer: {
    open: false,
    item: null,
    tab: 'overview',
    subIndex: 0,
    galleryIdx: 0,
    skillIdx: 0,
    eidolonIdx: 0,
    eidolonExpandAll: false,
    voiceLang: '中',
    voiceType: 'all',
    voiceQuery: '',
    detailLoading: false,
    detailError: '',
    fontSize: Number(localStorage.getItem('hsr_reader_font_size')) || 16,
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
};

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

/** 对技能与星魂描述中的【...】和百分比/数值做香槟金加粗高亮 */
function highlightLoreNumbers(safeText) {
  let out = safeText.replace(/(【[^】]+】)/g, '<span class="num-hl">$1</span>');
  out = out.replace(/(?<!["'=])(\b\d+(?:\.\d+)?%|\b\d+(?:\.\d+)?(?=[点层名次个件秒回合]))/g, '<span class="num-hl">$1</span>');
  return out;
}

function formatParagraphs(text, keyword = '', { highlightNumbers = false } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return '<p>暂无考据记录。</p>';
  return raw
    .split(/\n{2,}/)
    .map((p) => {
      let html = highlightText(p.trim(), keyword).replace(/\n/g, '<br />');
      if (highlightNumbers && !keyword.trim()) {
        html = highlightLoreNumbers(html);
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

/** 计算详情舞台的动态属性氛围主题 */
function resolveViewerTheme(item) {
  if (!item) return 'gold';
  const cat = item._categoryId || state.categoryId;
  if (cat === 'characters' && item.element && ELEMENT_THEMES.has(item.element)) {
    return item.element;
  }
  if (cat === 'curios' && item.curioType === 'negative') {
    return 'crimson';
  }
  if (Number(item.rarity) === 4) return 'nebula';
  return 'gold';
}

/** 渲染背景中层超大低透明命途水印或星轨罗盘 */
function renderStageWatermark(item) {
  if (!dom.stageBgWatermark) return;
  const pathMeta = item?.path ? getPathMeta(item.path, item.pathLabel) : null;
  if (pathMeta && pathMeta.icon) {
    dom.stageBgWatermark.innerHTML = `<img src="${escapeHtml(pathMeta.icon)}" alt="" referrerpolicy="no-referrer" />`;
    return;
  }
  dom.stageBgWatermark.innerHTML = `
    <svg viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="100" cy="100" r="88" stroke="#ebd096" stroke-width="1.2" />
      <circle cx="100" cy="100" r="64" stroke="#ffffff" stroke-width="0.8" stroke-dasharray="4 8" />
      <path d="M100 10L112 88L190 100L112 112L100 190L88 112L10 100L88 88L100 10Z" stroke="#ebd096" stroke-width="1" />
    </svg>
  `;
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
  store.categories.forEach((cfg) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `nav-tab${cfg.id === state.categoryId ? ' is-active' : ''}`;
    btn.role = 'tab';
    btn.dataset.category = cfg.id;
    btn.setAttribute('aria-selected', String(cfg.id === state.categoryId));
    btn.textContent = cfg.title;
    frag.appendChild(btn);
  });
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
  const isSquare = item._cardShape === 'square' || (cat !== 'characters' && cat !== 'lightcones');
  const isPureChar = cat === 'characters' && item.isPurePortrait;

  const card = document.createElement('article');
  card.className = `gallery-card${isSquare ? ' gallery-card--square' : ''}${isPureChar ? ' gallery-card--pure-portrait' : ''}`;
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', item.name);
  card.dataset.itemId = item.id;
  card.dataset.categoryId = cat;
  card.dataset.rarity = String(item.rarity || 4);
  if (item.curioType) card.dataset.curioType = item.curioType;

  // 左上角无黑药丸托底：角色裸放属性与命途透明图标，方卡展示左金边文字标签，光锥不重复
  let cornerHtml = '';
  if (cat === 'characters') {
    const elMeta = item.element ? getElementMeta(item.element, item.elementLabel) : null;
    const pathMeta = item.path ? getPathMeta(item.path, item.pathLabel) : null;
    const imgs = [];
    if (elMeta && elMeta.icon) imgs.push(`<img src="${escapeHtml(elMeta.icon)}" alt="${escapeHtml(elMeta.label)}" referrerpolicy="no-referrer" />`);
    if (pathMeta && pathMeta.icon) imgs.push(`<img src="${escapeHtml(pathMeta.icon)}" alt="${escapeHtml(pathMeta.label)}" referrerpolicy="no-referrer" />`);
    if (imgs.length) {
      cornerHtml = `<div class="gallery-card__corner-badges">${imgs.join('')}</div>`;
    }
  } else if (cat !== 'lightcones') {
    if (item.relicTypeLabel) {
      const cnt = Array.isArray(item.pieces) ? item.pieces.length : 0;
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.relicTypeLabel)}·${cnt}件</span></div>`;
    } else if (item.curioTypeLabel) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.curioTypeLabel)}</span></div>`;
    } else if (item.itemGroup) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.itemGroup)}</span></div>`;
    } else if (item.world) {
      cornerHtml = `<div class="gallery-card__corner-badges"><span class="gallery-card__corner-text">${escapeHtml(item.world)}</span></div>`;
    }
  }

  const sectorTag = state.globalScope && state.keyword.trim()
    ? `<span class="gallery-card__sector-tag">${escapeHtml(item._categoryTitle)}</span>`
    : '';

  const rawImg = item.cardImage || item.figureImage || item.avatarIcon || '';
  const rawFallback = item.fallbackCardImage || item.figureImage || item.avatarIcon || '';
  const optImg = optimizeImageUrl(rawImg, isSquare ? 'card-square' : 'card-portrait');
  const isPriority = indexInList < 6;

  card.innerHTML = `
    <span class="gallery-card__bevel" aria-hidden="true"></span>
    ${cornerHtml}
    ${sectorTag}
    <div class="gallery-card__media">
      ${optImg ? `<img class="gallery-card__img" src="${escapeHtml(optImg)}" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" loading="${isPriority ? 'eager' : 'lazy'}" decoding="async"${isPriority ? ' fetchpriority="high"' : ''} />` : ''}
    </div>
    <div class="gallery-card__footer">
      <span class="gallery-card__divider" aria-hidden="true"></span>
      <h3 class="gallery-card__title">${highlightText(item.name, state.keyword)}</h3>
    </div>
    <div class="gallery-card__rarity-bar"></div>
  `;

  const imgEl = card.querySelector('.gallery-card__img');
  if (imgEl && (optImg !== rawImg || (rawFallback && rawFallback !== rawImg))) {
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

  dom.galleryGrid.className = `gallery-grid${cfg.cardShape === 'square' && !isGlobal ? ' gallery-grid--compact' : ''}`;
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
  dom.galleryGrid.replaceChildren();
  dom.galleryGrid.hidden = true;
  dom.loadMoreBar.hidden = true;
  dom.stageState.hidden = false;
  dom.resultCount.textContent = `正在调阅「${categoryTitle}」…`;
  dom.stageState.innerHTML = `
    <div class="stage-loading">
      <div class="astral-diamond-loader" aria-hidden="true"><span>✦</span></div>
      <h2>正在调阅「${escapeHtml(categoryTitle)}」星穹档案…</h2>
      <p>正在同步官方观测枢轻量化目录索引，详情正文将在您点击时即时按需展开。</p>
    </div>
  `;
}

function renderEmptyStage() {
  dom.stageState.hidden = false;
  dom.stageState.innerHTML = `
    <h2>暂未找到匹配的档案</h2>
    <p>您可以清空当前筛选条件，或开启右上角「全库」在全部六大板块中检索。</p>
    <button type="button" class="btn-astral-line" id="stage-reset-btn">恢复全部展示</button>
  `;
  document.getElementById('stage-reset-btn')?.addEventListener('click', () => {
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
    return [
      { id: 'story', label: '光锥故事' },
      { id: 'skill', label: `影记 · ${item.skillName || '效果'}` },
    ];
  }
  if (cat === 'relics') {
    return [{ id: 'pieces', label: `部位考据 (${(item.pieces || []).length})` }];
  }
  if (cat === 'books') {
    const volCount = Array.isArray(item.volumes) ? item.volumes.length : (Number(item.volumeCount) || 0);
    return [{ id: 'volumes', label: `正文阅读 (${volCount})` }];
  }
  if (cat === 'curios') {
    return [{ id: 'curio', label: '奇物效果与收录' }];
  }
  return [{ id: 'item', label: '道具考据' }];
}

function renderArtHeading(title, meta = '') {
  return `
    <div class="art-heading">
      <h3 class="art-heading__title">${escapeHtml(title)}</h3>
      <span class="art-heading__line" aria-hidden="true"></span>
      ${meta ? `<span class="art-heading__meta">${escapeHtml(meta)}</span>` : ''}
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
          ${item.summary ? `<div class="reader-prose">${formatParagraphs(item.summary, kw)}</div>` : ''}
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
    ? filtered.map((v) => `
        <article class="voice-row">
          <div class="voice-row__head">
            <span class="voice-row__title">${escapeHtml(v.title)}</span>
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
          <div class="reader-prose">${formatParagraphs(v.content, state.viewer.voiceQuery || kw)}</div>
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
          ${list.map((s) => `
            <article class="story-chapter">
              ${renderArtHeading(s.title, s.unlock || '')}
              <div class="reader-prose">${formatParagraphs(s.content, kw)}</div>
            </article>
          `).join('')}
        </div>
      `;
    }
    return renderCharacterOverview(item, kw);
  }

  if (cat === 'lightcones') {
    if (tab === 'skill') {
      return `
        <div class="lore-flow">
          <section class="lore-section">
            ${renderArtHeading(item.skillName || '光锥技能', `${item.pathLabel || ''}命途`)}
            <div class="reader-prose">${formatParagraphs(item.skillDesc, kw, { highlightNumbers: true })}</div>
          </section>
        </div>
      `;
    }
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading('光锥故事')}
          <div class="reader-prose">${formatParagraphs(item.story, kw)}</div>
        </section>
        ${item.skillDesc ? `
          <section class="lore-section">
            ${renderArtHeading(`影记效果 · ${item.skillName || ''}`)}
            <div class="reader-prose">${formatParagraphs(item.skillDesc, kw, { highlightNumbers: true })}</div>
          </section>
        ` : ''}
      </div>
    `;
  }

  if (cat === 'relics') {
    const bonuses = Array.isArray(item.setBonuses) ? item.setBonuses : [];
    const pieces = Array.isArray(item.pieces) ? item.pieces : [];
    const idx = Math.min(state.viewer.subIndex, Math.max(0, pieces.length - 1));
    const activePiece = pieces[idx];

    return `
      <div class="lore-flow">
        ${bonuses.length ? `
          <section class="lore-section">
            ${renderArtHeading('套装效果', item.relicTypeLabel || '')}
            <div class="reader-prose">
              ${bonuses.map((b) => `<p><strong style="color:var(--champagne);">${escapeHtml(b.count)}件套：</strong>${highlightLoreNumbers(highlightText(b.desc, kw))}</p>`).join('')}
            </div>
          </section>
        ` : ''}

        ${pieces.length ? `
          <section class="lore-section">
            <div class="piece-selector">
              ${pieces.map((p, i) => `
                <button type="button" class="piece-btn${i === idx ? ' is-active' : ''}" data-sub-index="${i}">
                  ${p.icon ? `<img src="${escapeHtml(optimizeImageUrl(p.icon, 'icon'))}" data-raw-src="${escapeHtml(p.icon)}" alt="" referrerpolicy="no-referrer" />` : ''}
                  <span>${escapeHtml(p.slot)} · ${escapeHtml(p.name)}</span>
                </button>
              `).join('')}
            </div>
            ${renderArtHeading(activePiece.name, activePiece.slot)}
            ${activePiece.summary ? `<div class="lore-epigraph"><div class="reader-prose" style="color:var(--champagne);">${formatParagraphs(activePiece.summary, kw)}</div></div>` : ''}
            <div class="reader-prose">${formatParagraphs(activePiece.story, kw)}</div>
          </section>
        ` : ''}
      </div>
    `;
  }

  if (cat === 'books') {
    const volumes = Array.isArray(item.volumes) ? item.volumes : [];
    const idx = Math.min(state.viewer.subIndex, Math.max(0, volumes.length - 1));
    const activeVol = volumes[idx];

    return `
      <div class="lore-flow">
        ${(item.summary || item.obtain) ? `
          <section class="lore-epigraph">
            ${item.obtain ? `<div class="lore-epigraph__tag">✦ 获取途径：${escapeHtml(item.obtain)}</div>` : ''}
            ${item.summary ? `<div class="reader-prose">${formatParagraphs(item.summary, kw)}</div>` : ''}
          </section>
        ` : ''}
        ${volumes.length ? `
          <div class="book-reader-layout">
            <div class="book-toc" role="tablist" aria-label="分卷目录">
              ${volumes.map((v, i) => `
                <button type="button" class="book-toc__btn${i === idx ? ' is-active' : ''}" data-sub-index="${i}">
                  ${escapeHtml(v.title)}
                </button>
              `).join('')}
            </div>
            <section class="lore-section">
              ${renderArtHeading(activeVol.title, item.world || '')}
              <div class="reader-prose">${formatParagraphs(activeVol.content, kw)}</div>
            </section>
          </div>
        ` : '<p class="reader-prose">暂无书籍正文。</p>'}
      </div>
    `;
  }

  if (cat === 'curios') {
    return `
      <div class="lore-flow">
        <section class="lore-section">
          ${renderArtHeading('奇物效果', item.curioTypeLabel || '')}
          <div class="reader-prose">${formatParagraphs(item.effect, kw, { highlightNumbers: true })}</div>
        </section>
        ${item.story ? `
          <section class="lore-section">
            ${renderArtHeading('奇物故事')}
            <div class="lore-epigraph">
              <div class="reader-prose">${formatParagraphs(item.story, kw)}</div>
            </div>
          </section>
        ` : ''}
        <section class="lore-section">
          ${renderArtHeading('收录标签')}
          <div class="meta-matrix">
            <div class="meta-cell"><span class="meta-cell__k">所属模式</span><span class="meta-cell__v">${escapeHtml((item.modes || []).join(' / '))}</span></div>
            <div class="meta-cell"><span class="meta-cell__k">奇物类型</span><span class="meta-cell__v">${escapeHtml(item.category || '奇物')}</span></div>
            ${(item.effectTags || []).length ? `<div class="meta-cell"><span class="meta-cell__k">效果归类</span><span class="meta-cell__v">${escapeHtml(item.effectTags.join(' / '))}</span></div>` : ''}
          </div>
        </section>
      </div>
    `;
  }

  return `
    <div class="lore-flow">
      <section class="lore-section">
        ${renderArtHeading('物品描述', item.subCategory || item.itemGroup || '')}
        <div class="reader-prose">${formatParagraphs(item.summary, kw)}</div>
      </section>
      ${item.source ? `
        <section class="lore-section">
          ${renderArtHeading('获取途径')}
          <div class="reader-prose">${formatParagraphs(item.source, kw)}</div>
        </section>
      ` : ''}
    </div>
  `;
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

  const tabs = getViewerTabs(item);
  if (!tabs.some((t) => t.id === state.viewer.tab)) {
    state.viewer.tab = tabs[0].id;
  }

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

/** 渲染全屏无缝游戏内舞台（三列：左竖向星芒轨 | 中破框立绘与电影字幕 | 右渐变悬浮幕布） */
function renderViewer(transitionDir = 'enter') {
  const item = state.viewer.item;
  if (!item) return;

  const cat = item._categoryId || state.categoryId;
  const cfg = store.getCategoryConfig(cat);
  const tabs = getViewerTabs(item);
  if (!tabs.some((t) => t.id === state.viewer.tab)) {
    state.viewer.tab = tabs[0].id;
  }

  const theme = resolveViewerTheme(item);
  dom.detailViewer.dataset.theme = theme;
  stardust.start(theme);
  renderStageWatermark(item);

  const galleryList = Array.isArray(item.gallery) && item.gallery.length
    ? item.gallery
    : [{ name: '官方立绘', url: item.figureImage || item.cardImage || item.avatarIcon || '' }];
  const gIdx = Math.min(state.viewer.galleryIdx, galleryList.length - 1);
  const heroObj = galleryList[gIdx];
  const heroImg = heroObj.url || item.figureImage || item.cardImage || item.avatarIcon || '';
  const heroOptImg = optimizeImageUrl(heroImg, 'hero');

  dom.viewerBackdropArt.dataset.rawSrc = heroImg;
  dom.viewerBackdropArt.src = optimizeImageUrl(heroImg, 'backdrop');
  dom.viewerCrumb.textContent = `${cfg.title} · ${item.name}`;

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
  if (item.relicTypeLabel) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.relicTypeLabel)}</span>`);
  if (item.curioTypeLabel) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.curioTypeLabel)}</span>`);
  if (item.itemGroup) metaTokens.push(`<span class="hero-meta-item hero-meta-item--gold">${escapeHtml(item.itemGroup)}</span>`);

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

  dom.viewerBody.innerHTML = `
    <aside class="stage-rail" aria-label="详情模块导航">
      <div class="stage-rail__list" role="tablist">
        ${renderStageRailItems(tabs, state.viewer.tab, false)}
      </div>
    </aside>

    <section class="stage-hero">
      <div class="stage-hero__toolbar" id="stage-hero-toolbar">
        ${renderHeroToolbarHtml(item, galleryList, gIdx, heroImg, heroObj)}
      </div>

      <div class="stage-hero__artwork-wrap ${animClass}">
        ${heroOptImg ? `<img class="${visualClass}" src="${escapeHtml(heroOptImg)}" data-raw-src="${escapeHtml(heroImg)}" decoding="async" fetchpriority="high" alt="${escapeHtml(item.name)}" referrerpolicy="no-referrer" />` : ''}
      </div>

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

  document.documentElement.style.setProperty('--reader-font-size', `${state.viewer.fontSize}px`);
}

function showToast(msg) {
  dom.copyToast.textContent = msg;
  dom.copyToast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.copyToast.hidden = true;
  }, 2200);
}

function openLightbox(url, caption) {
  if (!url) return;
  dom.lightboxImg.src = url;
  dom.lightboxCaption.textContent = caption || '';
  dom.artLightbox.hidden = false;
}

function closeLightbox() {
  dom.artLightbox.hidden = true;
  dom.lightboxImg.removeAttribute('src');
}

function syncViewerHash(categoryId, itemId, tabId) {
  const suffix = tabId && tabId !== 'overview' && tabId !== 'story' && tabId !== 'pieces' && tabId !== 'volumes'
    ? `?tab=${tabId}`
    : '';
  const hash = `#${categoryId}/${itemId}${suffix}`;
  if (window.location.hash !== hash) history.replaceState(null, '', hash);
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

function openViewer(categoryId, itemId, initialTab = null, transitionDir = 'enter') {
  const item = store.findItem(categoryId, itemId);
  if (!item) return;

  stopVoiceAudio();
  const reqId = ++state.viewerReqSeq;
  const needsDetail = Boolean(item.detailUrl && !item._detailLoaded);
  const tabs = getViewerTabs(item);
  const resolvedTab = initialTab && tabs.some((t) => t.id === initialTab) ? initialTab : tabs[0].id;

  state.viewer.open = true;
  state.viewer.item = item;
  state.viewer.tab = resolvedTab;
  state.viewer.subIndex = 0;
  state.viewer.galleryIdx = 0;
  state.viewer.skillIdx = 0;
  state.viewer.eidolonIdx = 0;
  state.viewer.eidolonExpandAll = false;
  state.viewer.voiceType = 'all';
  state.viewer.voiceQuery = '';
  state.viewer.detailLoading = needsDetail;
  state.viewer.detailError = '';

  dom.detailViewer.hidden = false;
  document.body.classList.add('viewer-open');
  renderViewer(transitionDir);
  syncViewerHash(categoryId, itemId, resolvedTab);

  if (needsDetail) {
    loadViewerDetailSafe(categoryId, itemId, reqId);
  }
}

function closeViewer() {
  if (!state.viewer.open) return;
  closeLightbox();
  stopVoiceAudio();
  stardust.stop();
  state.viewerReqSeq += 1;
  state.viewer.open = false;
  state.viewer.item = null;
  state.viewer.detailLoading = false;
  state.viewer.detailError = '';
  dom.detailViewer.hidden = true;
  document.body.classList.remove('viewer-open');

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
  await switchCategory(targetCategoryId, { openItemId: targetItemId });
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

function bindEvents() {
  dom.navTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.nav-tab');
    if (tab) switchCategory(tab.dataset.category);
  });

  document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
    e.preventDefault();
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
    state.keyword = '';
    dom.searchInput.value = '';
    dom.searchClearBtn.hidden = true;
    renderFilterRibbon();
    renderGallery();
    dom.searchInput.focus();
  });

  dom.globalScopeBtn.addEventListener('click', toggleGlobalScope);

  dom.mobileFilterToggle?.addEventListener('click', () => {
    state.mobileFilterOpen = !state.mobileFilterOpen;
    syncMobileFilterUI();
  });

  dom.mobileFilterClear?.addEventListener('click', () => {
    state.filters = {};
    renderFilterRibbon();
    renderGallery();
  });

  dom.filterGroups.addEventListener('click', (e) => {
    const btn = e.target.closest('.ribbon-btn');
    if (!btn) return;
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
    state.sort = dom.sortSelect.value;
    renderGallery();
  });

  dom.loadMoreBtn.addEventListener('click', appendMoreCards);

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
    if (card) openViewer(card.dataset.categoryId, card.dataset.itemId);
  });

  dom.galleryGrid.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest('.gallery-card');
    if (!card) return;
    e.preventDefault();
    openViewer(card.dataset.categoryId, card.dataset.itemId);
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

  // 全屏舞台内部全部交互委派（切 Tab / 技能 / 星魂 / 语音 / 分卷仅局部刷新幕布与轨，零闪烁）
  dom.viewerBody.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-viewer-tab]');
    if (tabBtn && state.viewer.item) {
      stopVoiceAudio();
      state.viewer.tab = tabBtn.dataset.viewerTab;
      state.viewer.subIndex = 0;
      updateViewerCurtainAndRail(true);
      if (tabBtn.classList.contains('mobile-rail-item')) {
        const activeBtn = dom.viewerBody.querySelector(`.mobile-rail-item[data-viewer-tab="${state.viewer.tab}"]`);
        activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      }
      syncViewerHash(state.viewer.item._categoryId || state.categoryId, state.viewer.item.id, state.viewer.tab);
      return;
    }

    const galBtn = e.target.closest('[data-gallery-idx]');
    if (galBtn) {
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
      state.viewer.skillIdx = Number(skillBtn.dataset.skillIdx) || 0;
      updateViewerCurtainAndRail(false);
      return;
    }

    const eidBtn = e.target.closest('[data-eidolon-idx]');
    if (eidBtn) {
      state.viewer.eidolonExpandAll = false;
      state.viewer.eidolonIdx = Number(eidBtn.dataset.eidolonIdx) || 0;
      updateViewerCurtainAndRail(false);
      return;
    }

    if (e.target.closest('#toggle-eidolon-mode')) {
      state.viewer.eidolonExpandAll = !state.viewer.eidolonExpandAll;
      updateViewerCurtainAndRail(false);
      return;
    }

    const vLangBtn = e.target.closest('[data-voice-lang]');
    if (vLangBtn) {
      stopVoiceAudio();
      state.viewer.voiceLang = vLangBtn.dataset.voiceLang;
      updateViewerCurtainAndRail(false);
      return;
    }

    const vTypeBtn = e.target.closest('[data-voice-type]');
    if (vTypeBtn) {
      stopVoiceAudio();
      state.viewer.voiceType = vTypeBtn.dataset.voiceType;
      updateViewerCurtainAndRail(false);
      return;
    }

    const jumpBtn = e.target.closest('[data-jump-category]');
    if (jumpBtn) {
      jumpToRelatedItem(jumpBtn.dataset.jumpCategory, jumpBtn.dataset.jumpId);
      return;
    }

    const subBtn = e.target.closest('[data-sub-index]');
    if (subBtn) {
      state.viewer.subIndex = Number(subBtn.dataset.subIndex) || 0;
      updateViewerCurtainAndRail(false);
      return;
    }

    const playBtn = e.target.closest('[data-audio-url]');
    if (playBtn) {
      toggleVoiceAudio(playBtn.dataset.audioUrl, playBtn);
      return;
    }

    const fontBtn = e.target.closest('[data-font-delta]');
    if (fontBtn) {
      const next = Math.min(22, Math.max(13, state.viewer.fontSize + (Number(fontBtn.dataset.fontDelta) || 0)));
      state.viewer.fontSize = next;
      localStorage.setItem('hsr_reader_font_size', String(next));
      document.documentElement.style.setProperty('--reader-font-size', `${next}px`);
      return;
    }

    if (e.target.closest('#retry-detail-btn') && state.viewer.item) {
      const targetItem = state.viewer.item;
      const targetCat = targetItem._categoryId || state.categoryId;
      state.viewer.detailLoading = true;
      state.viewer.detailError = '';
      updateViewerCurtainAndRail(false);
      loadViewerDetailSafe(targetCat, targetItem.id, state.viewerReqSeq, { forceReload: true });
      return;
    }

    if (e.target.closest('#copy-citation-btn') && state.viewer.item) {
      const it = state.viewer.item;
      const vols = it.volumes || [];
      const activeVol = vols[state.viewer.subIndex];
      const cite = activeVol
        ? `《${it.name}》· ${activeVol.title} —— 出自《崩坏：星穹铁道》星穹智库`
        : `《${it.name}》—— 出自《崩坏：星穹铁道》星穹智库`;
      navigator.clipboard?.writeText(cite).then(() => showToast('已复制出处引用至剪贴板'));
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
  dom.viewerCloseBtn.addEventListener('click', closeViewer);
  dom.viewerPrevBtn.addEventListener('click', () => stepViewer(-1));
  dom.viewerNextBtn.addEventListener('click', () => stepViewer(1));
  dom.lightboxCloseBtn?.addEventListener('click', closeLightbox);
  dom.artLightbox?.addEventListener('click', (e) => {
    if (e.target === dom.artLightbox) closeLightbox();
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      dom.searchInput.focus();
      dom.searchInput.select();
      return;
    }
    if (e.key === 'Escape') {
      if (!dom.artLightbox.hidden) closeLightbox();
      else if (state.viewer.open) closeViewer();
      else if (document.activeElement === dom.searchInput && dom.searchInput.value) {
        state.keyword = '';
        dom.searchInput.value = '';
        dom.searchClearBtn.hidden = true;
        renderFilterRibbon();
        renderGallery();
      }
      return;
    }
    if (state.viewer.open && dom.artLightbox.hidden && document.activeElement?.id !== 'voice-search-input') {
      if (e.key === 'ArrowLeft') stepViewer(-1);
      if (e.key === 'ArrowRight') stepViewer(1);
    }
  });

  if (/Mac|iPhone|iPad/i.test(navigator.platform || '')) {
    dom.searchKbdHint.textContent = '⌘ K';
  }
}

async function init() {
  bindEvents();
  const { categoryId, itemId, tab } = parseInitialHash();
  await switchCategory(categoryId, { openItemId: itemId, openTab: tab, keepHash: Boolean(itemId) });
  // 延后在首屏主要图鉴渲染完毕后再后台静默加载全库 meta，避免与首屏主数据争抢并发
  store.loadMeta().then((meta) => {
    if (meta && meta.updatedAt && dom.footerMetaInfo) {
      dom.footerMetaInfo.textContent = `数据同步自米游社观测枢（${meta.updatedAt}）· 版权归属 miHoYo / HoYoverse`;
    }
  });
}

init();
