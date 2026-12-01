/**
 * 星穹智库 - 数据驱动状态与检索引擎
 * 支持六大官方实源板块按需懒加载、内存缓存、动态筛选聚合与跨库全域检索。
 */

/** 官方原版九大命途图标与元信息字典（支持未来未知命途自动兜底） */
export const PATH_META = {
  destruction: { id: 'destruction', label: '毁灭', icon: './assets/icons/path_destruction.png' },
  hunt: { id: 'hunt', label: '巡猎', icon: './assets/icons/path_hunt.png' },
  erudition: { id: 'erudition', label: '智识', icon: './assets/icons/path_erudition.png' },
  harmony: { id: 'harmony', label: '同谐', icon: './assets/icons/path_harmony.png' },
  nihility: { id: 'nihility', label: '虚无', icon: './assets/icons/path_nihility.png' },
  preservation: { id: 'preservation', label: '存护', icon: './assets/icons/path_preservation.png' },
  abundance: { id: 'abundance', label: '丰饶', icon: './assets/icons/path_abundance.png' },
  remembrance: { id: 'remembrance', label: '记忆', icon: './assets/icons/path_remembrance.png' },
  elation: { id: 'elation', label: '欢愉', icon: './assets/icons/path_elation.png' },
  propagation: { id: 'propagation', label: '繁育', icon: '' },
};

/** 官方原版七大战斗属性图标与元信息字典 */
export const ELEMENT_META = {
  physical: { id: 'physical', label: '物理', icon: './assets/icons/el_physical.png' },
  fire: { id: 'fire', label: '火', icon: './assets/icons/el_fire.png' },
  ice: { id: 'ice', label: '冰', icon: './assets/icons/el_ice.png' },
  lightning: { id: 'lightning', label: '雷', icon: './assets/icons/el_lightning.png' },
  wind: { id: 'wind', label: '风', icon: './assets/icons/el_wind.png' },
  quantum: { id: 'quantum', label: '量子', icon: './assets/icons/el_quantum.png' },
  imaginary: { id: 'imaginary', label: '虚数', icon: './assets/icons/el_imaginary.png' },
};

/** 十大智库板块声明式配置（primary=true 展示在顶栏主轨，primary=false 收纳于「更多智库 ▾」） */
export const CATEGORY_CONFIG = [
  {
    id: 'characters',
    title: '角色',
    primary: true,
    cardShape: 'portrait',
    dataUrl: './data/characters.json',
    filters: [
      { key: 'path', label: '命途', iconOnly: true, iconType: 'path', mode: 'core-plus-data', dict: PATH_META },
      { key: 'element', label: '属性', iconOnly: true, iconType: 'element', mode: 'core-plus-data', dict: ELEMENT_META },
      { key: 'rarity', label: '星级', mode: 'data-only', format: (v) => `${v}★` },
    ],
  },
  {
    id: 'lightcones',
    title: '光锥',
    primary: true,
    cardShape: 'portrait',
    dataUrl: './data/lightcones.json',
    filters: [
      { key: 'path', label: '命途', iconOnly: true, iconType: 'path', mode: 'core-plus-data', dict: PATH_META },
      { key: 'rarity', label: '星级', mode: 'data-only', format: (v) => `${v}★` },
    ],
  },
  {
    id: 'relics',
    title: '遗器',
    primary: true,
    cardShape: 'square',
    dataUrl: './data/relics.json',
    filters: [
      { key: 'relicType', label: '类型', mode: 'data-only', labelField: 'relicTypeLabel' },
    ],
  },
  {
    id: 'curios',
    title: '奇物',
    primary: true,
    cardShape: 'square',
    dataUrl: './data/curios.json',
    filters: [
      { key: 'modes', label: '模式', mode: 'data-only' },
      { key: 'curioTypeLabel', label: '类型', mode: 'data-only' },
    ],
  },
  {
    id: 'books',
    title: '书籍',
    primary: true,
    cardShape: 'square',
    dataUrl: './data/books.json',
    filters: [
      { key: 'world', label: '星域', mode: 'data-only' },
    ],
  },
  {
    id: 'items',
    title: '道具',
    primary: true,
    cardShape: 'square',
    dataUrl: './data/items.json',
    filters: [
      { key: 'itemGroup', label: '分类', mode: 'data-only' },
      { key: 'rarity', label: '星级', mode: 'data-only', format: (v) => `${v}★` },
    ],
  },
  {
    id: 'enemies',
    title: '敌对物种',
    primary: false,
    cardShape: 'square',
    dataUrl: './data/enemies.json',
    filters: [
      { key: 'enemyType', label: '类型', mode: 'data-only' },
      { key: 'area', label: '区域', mode: 'data-only' },
    ],
  },
  {
    id: 'blessings',
    title: '祝福方程',
    primary: false,
    cardShape: 'square',
    dataUrl: './data/blessings.json',
    filters: [
      { key: 'kind', label: '类别', mode: 'data-only' },
      { key: 'path', label: '命途', iconOnly: true, iconType: 'path', mode: 'core-plus-data', dict: PATH_META },
      { key: 'rarity', label: '星级', mode: 'data-only', format: (v) => `${v}★` },
      { key: 'modes', label: '模式', mode: 'data-only' },
    ],
  },
  {
    id: 'events',
    title: '模拟事件',
    primary: false,
    cardShape: 'square',
    dataUrl: './data/events.json',
    filters: [
      { key: 'world', label: '发生地', mode: 'data-only' },
    ],
  },
  {
    id: 'achievements',
    title: '成就图鉴',
    primary: false,
    cardShape: 'square',
    dataUrl: './data/achievements.json',
    filters: [
      { key: 'version', label: '版本', mode: 'data-only' },
    ],
  },
];

export function getPathMeta(pathId, fallbackLabel = '') {
  if (!pathId) return null;
  if (PATH_META[pathId]) return PATH_META[pathId];
  return { id: pathId, label: fallbackLabel || pathId, icon: '' };
}

export function getElementMeta(elementId, fallbackLabel = '') {
  if (!elementId) return null;
  if (ELEMENT_META[elementId]) return ELEMENT_META[elementId];
  return { id: elementId, label: fallbackLabel || elementId, icon: '' };
}

/** 带超时控制与指数退避重试的 JSON 拉取工具 */
async function fetchJsonWithRetry(url, { retries = 3, timeoutMs = 15000, forceReload = false } = {}) {
  if (window.location.protocol === 'file:') {
    const e = new Error('本地 file:// 协议无法发起 fetch 请求，请通过本地静态服务打开页面。');
    e.code = 'FILE_PROTOCOL';
    throw e;
  }

  const delays = [400, 1000, 2000];
  let lastErr = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        cache: forceReload ? 'reload' : 'default',
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        // 4xx（除 429 外）通常为资源不存在，无需重复退避重试
        if (res.status < 500 && res.status !== 429) {
          throw err;
        }
        throw err;
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      const nonRetryable = err && typeof err.status === 'number' && err.status < 500 && err.status !== 429;
      if (nonRetryable || attempt >= retries) {
        break;
      }
      const waitMs = delays[Math.min(attempt, delays.length - 1)];
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (lastErr && typeof lastErr.status === 'number' && lastErr.status < 500 && lastErr.status !== 429) {
    throw new Error(`档案资源请求失败（${lastErr.message}）`);
  }
  throw new Error(`档案数据读取超时或连接中断，已自动重试 ${retries} 次，请点击重新加载`);
}

/** 构造可供全文检索的扁平文本索引 */
function buildSearchIndex(item) {
  const parts = [
    item.name,
    item.faction,
    item.world,
    item.titanAuthority,
    item.roleTag,
    item.pathLabel,
    item.elementLabel,
    item.summary,
    item.searchExtra,
    item.skillName,
    item.skillDesc,
    item.story,
    item.effect,
    item.source,
    item.obtain,
    item.itemGroup,
    item.subCategory,
    item.enemyType,
    item.area,
    item.resistance,
    item.introduce,
    item.kind,
    item.requirement,
    item.rewardSummary,
    item.intro,
    item.version,
    item.desc,
  ];
  if (Array.isArray(item.volumeTitles)) {
    parts.push(...item.volumeTitles);
  }
  if (item.cv && typeof item.cv === 'object') {
    parts.push(...Object.values(item.cv));
  }
  if (Array.isArray(item.skills)) {
    item.skills.forEach((s) => {
      parts.push(s.name, s.tag);
      (s.entries || []).forEach((e) => parts.push(e.subTitle, e.desc));
    });
  }
  if (Array.isArray(item.traces)) {
    item.traces.forEach((t) => parts.push(t.name, t.desc));
  }
  if (Array.isArray(item.eidolons)) {
    item.eidolons.forEach((e) => parts.push(e.name, e.desc));
  }
  if (Array.isArray(item.stories)) {
    item.stories.forEach((s) => parts.push(s.title, s.content));
  }
  if (Array.isArray(item.voices)) {
    item.voices.forEach((v) => parts.push(v.title, v.content));
  }
  if (Array.isArray(item.setBonuses)) {
    item.setBonuses.forEach((b) => parts.push(b.desc));
  }
  if (Array.isArray(item.pieces)) {
    item.pieces.forEach((p) => parts.push(p.slot, p.name, p.summary, p.story));
  }
  if (Array.isArray(item.volumes)) {
    item.volumes.forEach((v) => parts.push(v.title, v.content));
  }
  if (Array.isArray(item.videos)) {
    item.videos.forEach((v) => parts.push(v.name, v.version));
  }
  if (Array.isArray(item.modes)) {
    parts.push(...item.modes);
  }
  return parts.filter(Boolean).join('\n').toLowerCase();
}

export class DataBankStore {
  constructor() {
    this.categories = CATEGORY_CONFIG;
    this.categoryMap = new Map(CATEGORY_CONFIG.map((c) => [c.id, c]));
    this.cache = new Map();
    this.pending = new Map();
    this.detailPending = new Map();
    this.reverseIndex = {
      lightcones: new Map(),
      relics: new Map(),
      items: new Map(),
    };
    this.meta = null;
    this.searchDocs = null;
    this.searchPromise = null;
    this.glossaryData = null;
    this.glossaryPromise = null;
    this.glossaryMap = new Map();
    this.glossaryMatchers = [];
  }

  getCategoryConfig(categoryId) {
    return this.categoryMap.get(categoryId) || this.categories[0];
  }

  async loadMeta() {
    if (this.meta) return this.meta;
    try {
      this.meta = await fetchJsonWithRetry('./data/meta.json', { retries: 2, timeoutMs: 8000 });
    } catch {
      // meta.json 为可选展示信息，加载失败不影响主业务
    }
    return this.meta;
  }

  async loadCategory(categoryId, { forceReload = false } = {}) {
    if (forceReload) {
      this.cache.delete(categoryId);
    }
    if (this.cache.has(categoryId)) return this.cache.get(categoryId);
    if (!forceReload && this.pending.has(categoryId)) return this.pending.get(categoryId);

    const cfg = this.getCategoryConfig(categoryId);
    const task = (async () => {
      try {
        let payload = null;
        if (!forceReload && window.__ASTRAL_PREFETCH__ && window.__ASTRAL_PREFETCH__.categoryId === categoryId) {
          const prefetchedPromise = window.__ASTRAL_PREFETCH__.promise;
          window.__ASTRAL_PREFETCH__ = null;
          try {
            const preData = await prefetchedPromise;
            if (preData && Array.isArray(preData.items)) {
              payload = preData;
            }
          } catch {
            // 预拉失败时自动回退至带退避重试的正式拉取通道
          }
        }
        if (!payload) {
          payload = await fetchJsonWithRetry(cfg.dataUrl, {
            retries: 3,
            timeoutMs: 18000,
            forceReload,
          });
        }
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        const items = rawItems.map((it) => {
          const entry = {
            ...it,
            _categoryId: cfg.id,
            _categoryTitle: cfg.title,
            _cardShape: cfg.cardShape,
            _detailLoaded: !it.detailUrl,
          };
          entry._searchText = buildSearchIndex(entry);
          return entry;
        });
        const record = { meta: payload.meta || {}, items };
        this.cache.set(categoryId, record);
        if (categoryId === 'characters') {
          this._rebuildReverseIndex(items);
        }
        return record;
      } finally {
        this.pending.delete(categoryId);
      }
    })();

    this.pending.set(categoryId, task);
    return task;
  }

  /** 基于角色列表中的 relIds / relations / materials 重建光锥、遗器、道具的反向关联索引 */
  _rebuildReverseIndex(charItems) {
    this.reverseIndex.lightcones.clear();
    this.reverseIndex.relics.clear();
    this.reverseIndex.items.clear();

    const pushRef = (bucketMap, targetId, charEntry) => {
      if (!targetId) return;
      let list = bucketMap.get(targetId);
      if (!list) {
        list = [];
        bucketMap.set(targetId, list);
      }
      if (!list.some((x) => x.id === charEntry.id)) {
        list.push(charEntry);
      }
    };

    (charItems || []).forEach((c) => {
      const r = c.relIds || {};
      const lcIds = Array.isArray(r.lc)
        ? r.lc
        : ((c.relations && c.relations.lightcones) || []).map((x) => x.id);
      const relIds = Array.isArray(r.rel)
        ? r.rel
        : ((c.relations && c.relations.relics) || []).map((x) => x.id);
      const matIds = Array.isArray(r.mat)
        ? r.mat
        : (c.materials || []).map((x) => x.itemId);

      lcIds.forEach((id) => pushRef(this.reverseIndex.lightcones, id, c));
      relIds.forEach((id) => pushRef(this.reverseIndex.relics, id, c));
      matIds.forEach((id) => pushRef(this.reverseIndex.items, id, c));
    });
  }

  /** 反查与某件光锥/遗器/材料关联的角色列表（5★ 优先，保序） */
  getRelatedCharacters(categoryId, itemId) {
    const map = this.reverseIndex[categoryId];
    if (!map || !itemId) return [];
    const list = map.get(itemId);
    if (!list || !list.length) return [];
    return [...list].sort((a, b) => (b.rarity || 0) - (a.rarity || 0));
  }

  /** 确保角色反向关联索引已就绪（非阻塞兜底） */
  async ensureReverseIndexReady() {
    if (this.cache.has('characters')) return;
    try {
      await this.loadCategory('characters');
    } catch {
      // 反向关联为增强功能，加载失败时静默忽略
    }
  }

  async loadItemDetail(categoryId, itemId, { forceReload = false } = {}) {
    const item = this.findItem(categoryId, itemId);
    if (!item) return null;
    if (!item.detailUrl || (item._detailLoaded && !forceReload)) return item;

    const key = `${categoryId}:${itemId}`;
    if (!forceReload && this.detailPending.has(key)) {
      return this.detailPending.get(key);
    }

    const task = (async () => {
      try {
        const detail = await fetchJsonWithRetry(item.detailUrl, {
          retries: 3,
          timeoutMs: 15000,
          forceReload,
        });
        if (detail && typeof detail === 'object') {
          Object.assign(item, detail);
        }
        item._detailLoaded = true;
        item._searchText = buildSearchIndex(item);
        if (categoryId === 'characters') {
          const rec = this.cache.get('characters');
          if (rec) this._rebuildReverseIndex(rec.items);
        }
        return item;
      } finally {
        this.detailPending.delete(key);
      }
    })();

    this.detailPending.set(key, task);
    return task;
  }

  async loadAllCategories() {
    return Promise.all(this.categories.map((c) => this.loadCategory(c.id)));
  }

  /** 按需加载世界观核心名词词典（用于正文自动标注与词条卡片） */
  async loadGlossary() {
    if (this.glossaryData) return this.glossaryData;
    if (this.glossaryPromise) return this.glossaryPromise;
    this.glossaryPromise = (async () => {
      try {
        const payload = await fetchJsonWithRetry('./data/glossary.json', { retries: 2, timeoutMs: 10000 });
        const terms = Array.isArray(payload?.terms) ? payload.terms : [];
        this.glossaryMap.clear();
        const rawPairs = [];
        terms.forEach((entry) => {
          if (!entry || !entry.id || !entry.term) return;
          this.glossaryMap.set(entry.id, entry);
          rawPairs.push({ text: entry.term, id: entry.id });
          if (Array.isArray(entry.aliases)) {
            entry.aliases.forEach((al) => {
              if (al && String(al).trim().length >= 2) {
                rawPairs.push({ text: String(al).trim(), id: entry.id });
              }
            });
          }
        });
        // 按字长降序排列，防止短词截断长词（如「星穹列车」优先于「星穹」）
        rawPairs.sort((a, b) => b.text.length - a.text.length);
        this.glossaryMatchers = rawPairs;
        this.glossaryData = terms;
        return terms;
      } catch {
        this.glossaryData = [];
        return [];
      } finally {
        this.glossaryPromise = null;
      }
    })();
    return this.glossaryPromise;
  }

  getGlossaryEntry(id) {
    return this.glossaryMap.get(id) || null;
  }

  /** 按需并行加载全库全文检索分片（不占用首屏任何资源） */
  async loadFulltextIndex() {
    if (this.searchDocs) return this.searchDocs;
    if (this.searchPromise) return this.searchPromise;

    const shardUrls = [
      './data/search/characters.json',
      './data/search/books.json',
      './data/search/archives.json',
    ];
    this.searchPromise = (async () => {
      const results = await Promise.all(
        shardUrls.map((u) => fetchJsonWithRetry(u, { retries: 2, timeoutMs: 18000 }).catch(() => ({ docs: [] })))
      );
      const docs = [];
      results.forEach((payload) => {
        const list = Array.isArray(payload?.docs) ? payload.docs : [];
        for (let i = 0; i < list.length; i += 1) {
          const row = list[i];
          if (!Array.isArray(row) || row.length < 7) continue;
          const text = String(row[6] || '');
          const name = String(row[2] || '');
          docs.push({
            cat: row[0],
            id: row[1],
            name,
            tab: row[3],
            subIndex: Number(row[4]) || 0,
            locLabel: String(row[5] || ''),
            text,
            lowerText: text.toLowerCase(),
            lowerName: name.toLowerCase(),
          });
        }
      });
      this.searchDocs = docs;
      return docs;
    })().finally(() => {
      this.searchPromise = null;
    });
    return this.searchPromise;
  }

  /** 执行全库全文检索，按板块分组并返回关键词前后 ~40 字上下文片段 */
  async searchFulltext(keyword, { categoryFilter = 'all', maxPerCategory = 12 } = {}) {
    const q = String(keyword || '').trim().toLowerCase();
    if (!q) return { total: 0, groups: [] };
    const docs = await this.loadFulltextIndex();
    const tokens = q.split(/\s+/).filter(Boolean);
    if (!tokens.length) return { total: 0, groups: [] };

    const groupBuckets = new Map();
    const firstToken = tokens[0];
    let totalHits = 0;

    for (let i = 0; i < docs.length; i += 1) {
      const doc = docs[i];
      if (categoryFilter !== 'all' && doc.cat !== categoryFilter) continue;

      let matched = true;
      for (let t = 0; t < tokens.length; t += 1) {
        const tk = tokens[t];
        if (!doc.lowerText.includes(tk) && !doc.lowerName.includes(tk)) {
          matched = false;
          break;
        }
      }
      if (!matched) continue;

      totalHits += 1;
      let bucket = groupBuckets.get(doc.cat);
      if (!bucket) {
        const cfg = this.getCategoryConfig(doc.cat);
        bucket = { categoryId: doc.cat, categoryTitle: cfg.title, totalCount: 0, hits: [] };
        groupBuckets.set(doc.cat, bucket);
      }
      bucket.totalCount += 1;

      const idxInBody = doc.lowerText.indexOf(firstToken);
      const exactBonus = doc.lowerText.includes(q) ? 2 : 0;
      const titleBonus = doc.lowerName.includes(q) ? 3 : 0;
      const score = exactBonus + titleBonus;

      if (bucket.hits.length < maxPerCategory * 2 || score > 0) {
        let snippet = '';
        if (idxInBody !== -1) {
          const start = Math.max(0, idxInBody - 38);
          const end = Math.min(doc.text.length, idxInBody + firstToken.length + 46);
          snippet = `${start > 0 ? '…' : ''}${doc.text.slice(start, end)}${end < doc.text.length ? '…' : ''}`;
        } else {
          snippet = doc.text.slice(0, 84) + (doc.text.length > 84 ? '…' : '');
        }
        bucket.hits.push({
          cat: doc.cat,
          id: doc.id,
          name: doc.name,
          tab: doc.tab,
          subIndex: doc.subIndex,
          locLabel: doc.locLabel,
          snippet,
          score,
        });
      }
    }

    const groups = [];
    this.categories.forEach((c) => {
      const b = groupBuckets.get(c.id);
      if (!b) return;
      b.hits.sort((a, d) => d.score - a.score);
      b.hits = b.hits.slice(0, maxPerCategory);
      groups.push(b);
    });
    return { total: totalHits, groups };
  }

  /** 根据当前板块配置与真实数据构建横向筛选条选项 */
  getFilterGroups(categoryId) {
    const cfg = this.getCategoryConfig(categoryId);
    const record = this.cache.get(categoryId);
    const items = record ? record.items : [];

    return cfg.filters
      .map((def) => {
        const counts = new Map();
        const labels = new Map();

        items.forEach((it) => {
          const raw = it[def.key];
          if (raw === undefined || raw === null || raw === '') return;
          if (Array.isArray(raw)) {
            raw.forEach((el) => {
              const k = String(el ?? '').trim();
              if (!k) return;
              counts.set(k, (counts.get(k) || 0) + 1);
            });
            return;
          }
          const k = String(raw);
          counts.set(k, (counts.get(k) || 0) + 1);
          if (def.labelField && it[def.labelField]) {
            labels.set(k, it[def.labelField]);
          } else if (def.key === 'path' && it.pathLabel) {
            labels.set(k, it.pathLabel);
          } else if (def.key === 'element' && it.elementLabel) {
            labels.set(k, it.elementLabel);
          }
        });

        const options = [];
        const seen = new Set();

        if (def.mode === 'core-plus-data' && def.dict) {
          Object.values(def.dict).forEach((entry) => {
            if (!counts.get(entry.id)) return;
            seen.add(entry.id);
            options.push({
              value: entry.id,
              label: entry.label,
              icon: entry.icon,
              iconType: def.iconType || '',
              count: counts.get(entry.id) || 0,
            });
          });
        }

        const keys = Array.from(counts.keys());
        keys.sort((a, b) => {
          if (def.key === 'rarity') return Number(b) - Number(a);
          return (counts.get(b) || 0) - (counts.get(a) || 0);
        });

        keys.forEach((k) => {
          if (seen.has(k)) return;
          seen.add(k);
          let label = def.format ? def.format(k) : (labels.get(k) || k);
          let icon = '';
          if (def.key === 'path') {
            const pm = getPathMeta(k, labels.get(k));
            label = pm.label;
            icon = pm.icon;
          } else if (def.key === 'element') {
            const em = getElementMeta(k, labels.get(k));
            label = em.label;
            icon = em.icon;
          }
          options.push({
            value: k,
            label,
            icon,
            iconType: def.iconType || '',
            count: counts.get(k) || 0,
          });
        });

        // 当筛选类别过多（例如书籍区域）时最多取前 10 个高频区域（六大主星球全覆盖）以保持紧凑
        const trimmed = def.key === 'world' ? options.slice(0, 10) : options;
        return { ...def, options: trimmed };
      })
      .filter((g) => g.options.length > 0);
  }

  queryItems({ categoryId, filters = {}, keyword = '', sort = 'default', globalScope = false }) {
    const q = keyword.trim().toLowerCase();
    let pool = [];

    if (globalScope && q) {
      this.categories.forEach((c) => {
        const rec = this.cache.get(c.id);
        if (rec) pool.push(...rec.items);
      });
    } else {
      const rec = this.cache.get(categoryId);
      if (rec) pool = [...rec.items];
    }

    const activeFilters = Object.entries(filters).filter(([, v]) => v !== undefined && v !== null && v !== '');
    if (activeFilters.length > 0 && !(globalScope && q)) {
      pool = pool.filter((it) =>
        activeFilters.every(([k, v]) => {
          const val = it[k];
          if (Array.isArray(val)) return val.some((x) => String(x) === String(v));
          return String(val ?? '') === String(v);
        })
      );
    }

    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      pool = pool.filter((it) => tokens.every((tk) => it._searchText.includes(tk)));
    }

    if (sort === 'rarity-desc') {
      pool.sort((a, b) => (b.rarity || 0) - (a.rarity || 0));
    } else if (sort === 'name-asc') {
      pool.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN'));
    }

    return pool;
  }

  findItem(categoryId, itemId) {
    const rec = this.cache.get(categoryId);
    if (!rec) return null;
    return rec.items.find((it) => it.id === itemId) || null;
  }
}
