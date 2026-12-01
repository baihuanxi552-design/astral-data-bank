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

/** 六大板块声明式配置（新增板块仅需追加配置项与对应 data/*.json） */
export const CATEGORY_CONFIG = [
  {
    id: 'characters',
    title: '角色',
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
    cardShape: 'square',
    dataUrl: './data/relics.json',
    filters: [
      { key: 'relicType', label: '类型', mode: 'data-only', labelField: 'relicTypeLabel' },
    ],
  },
  {
    id: 'curios',
    title: '奇物',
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
    cardShape: 'square',
    dataUrl: './data/books.json',
    filters: [
      { key: 'world', label: '星域', mode: 'data-only' },
    ],
  },
  {
    id: 'items',
    title: '道具',
    cardShape: 'square',
    dataUrl: './data/items.json',
    filters: [
      { key: 'itemGroup', label: '分类', mode: 'data-only' },
      { key: 'rarity', label: '星级', mode: 'data-only', format: (v) => `${v}★` },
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
    item.skillName,
    item.skillDesc,
    item.story,
    item.effect,
    item.source,
    item.obtain,
    item.itemGroup,
    item.subCategory,
  ];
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
    this.meta = null;
  }

  getCategoryConfig(categoryId) {
    return this.categoryMap.get(categoryId) || this.categories[0];
  }

  async loadMeta() {
    if (this.meta) return this.meta;
    try {
      const res = await fetch('./data/meta.json', { cache: 'no-cache' });
      if (res.ok) {
        this.meta = await res.json();
      }
    } catch {
      // meta.json 为可选展示信息，加载失败不影响主业务
    }
    return this.meta;
  }

  async loadCategory(categoryId) {
    if (this.cache.has(categoryId)) return this.cache.get(categoryId);
    if (this.pending.has(categoryId)) return this.pending.get(categoryId);

    const cfg = this.getCategoryConfig(categoryId);
    const task = (async () => {
      try {
        const res = await fetch(cfg.dataUrl, { cache: 'no-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload = await res.json();
        const rawItems = Array.isArray(payload.items) ? payload.items : [];
        const items = rawItems.map((it) => ({
          ...it,
          _categoryId: cfg.id,
          _categoryTitle: cfg.title,
          _cardShape: cfg.cardShape,
          _searchText: buildSearchIndex(it),
        }));
        const record = { meta: payload.meta || {}, items };
        this.cache.set(categoryId, record);
        return record;
      } catch (err) {
        if (window.location.protocol === 'file:') {
          const e = new Error('本地 file:// 协议无法发起 fetch 请求，请通过本地静态服务打开页面。');
          e.code = 'FILE_PROTOCOL';
          throw e;
        }
        throw err;
      } finally {
        this.pending.delete(categoryId);
      }
    })();

    this.pending.set(categoryId, task);
    return task;
  }

  async loadAllCategories() {
    return Promise.all(this.categories.map((c) => this.loadCategory(c.id)));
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
