import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, setPersistence, browserLocalPersistence, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore, collection, doc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBiZZ5sMUNEZTYvtRgZdGHNZipZ5lHr2hE",
  authDomain: "lumbre-recetas.firebaseapp.com",
  projectId: "lumbre-recetas",
  storageBucket: "lumbre-recetas.firebasestorage.app",
  messagingSenderId: "834978154594",
  appId: "1:834978154594:web:9b17860fc18858a1e2a93b"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => {});

const db = getFirestore(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

window.LUMBRE_GEMINI_KEY = "";
let isSavingRecipe = false;
let recipesLoadedOnce = false;

const DEFAULT_UNITS = ['Unidades', 'g', 'Cuchara', 'Cucharita', 'Vaso', 'Taza'];
const DEFAULT_CATEGORIES = ['Entrantes', 'Desayuno', 'Aperitivo', 'Comida', 'Merienda', 'Cena', 'Postre', 'Varios'];
const DEFAULT_TAGS = ['Carne', 'Pescado', 'Verduras', 'Frutas', 'Pasta', 'Arroz', 'Airfryer', 'Sin gluten', 'Rápida'];
const DEFAULT_AISLES = ['General', 'Fruta y verdura', 'Carnicería', 'Pescadería', 'Lácteos y huevos', 'Panadería', 'Despensa', 'Congelados', 'Bebidas', 'Limpieza', 'Higiene'];
const DEFAULT_STORES = ['General', 'Mercadona', 'Carrefour', 'Lidl', 'Aldi', 'Carnicería', 'Pescadería', 'Frutería'];
const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

window.state = {
  user: null,
  members: {},
  recipes: [],
  shopping: [],
  essentials: [],
  priceMemory: {},
  brandMemory: {},
  customUnits: [],
  hiddenUnits: [],
  customAisles: [],
  hiddenAisles: [],
  customStores: [],
  hiddenStores: [],
  customCategories: [],
  hiddenCategories: [],
  customTags: [],
  hiddenTags: [],
  planner: { days: {} },
  category: 'Todas',
  tag: 'Todas',
  shoppingSort: 'manual',
  activeRecipeId: null,
  detailTab: 'recipe',
  scaleServings: null,
  timers: []
};

const MEAL_SLOTS = [
  { key: 'breakfast', label: 'Desayuno', icon: `<svg class="w-3.5 h-3.5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" y1="2" x2="6" y2="4"/><line x1="10" y1="2" x2="10" y2="4"/><line x1="14" y1="2" x2="14" y2="4"/></svg>` },
  { key: 'aperitif', label: 'Aperitivo', icon: `<svg class="w-3.5 h-3.5 text-orange-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 22h8"/><path d="M12 11v11"/><path d="m19 3-7 8-7-8Z"/></svg>` },
  { key: 'lunch', label: 'Comida', icon: `<svg class="w-3.5 h-3.5 text-terracotta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>` },
  { key: 'snack', label: 'Merienda', icon: `<svg class="w-3.5 h-3.5 text-amber-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>` },
  { key: 'dinner', label: 'Cena', icon: `<svg class="w-3.5 h-3.5 text-ink" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>` }
];

window.getRecipeCategories = (r) => {
  if (!r) return [];
  if (Array.isArray(r.categories) && r.categories.length) {
    return [...new Set(r.categories.map(capFirst).filter(Boolean))];
  }
  if (typeof r.category === 'string' && r.category.trim()) {
    return [capFirst(r.category.trim())];
  }
  return ['Varios'];
};

function recipeMatchesMealSlot(recipe, slotLabel) {
  const target = (slotLabel || '').toLowerCase().trim();
  const cats = getRecipeCategories(recipe).map(c => c.toLowerCase().trim());
  if (cats.includes(target)) return true;
  if (cats.includes(target + 's') || cats.includes(target + 'es')) return true;
  if (target === 'comida' && cats.some(c => c.startsWith('comida'))) return true;
  if (target === 'cena' && cats.some(c => c.startsWith('cena'))) return true;
  if (target === 'desayuno' && cats.some(c => c.startsWith('desayuno'))) return true;
  if (target === 'aperitivo' && cats.some(c => c.startsWith('aperitivo'))) return true;
  if (target === 'merienda' && cats.some(c => c.startsWith('merienda'))) return true;
  return false;
}

window.capFirst = (str) => {
  if (str === null || str === undefined) return '';
  const s = String(str).trim();
  if (!s) return '';
  if (s.toLowerCase() === 'g') return 'g';
  return s.charAt(0).toUpperCase() + s.slice(1);
};

window.formatDuration = (totalMins) => {
  const m = Math.max(0, parseInt(totalMins, 10) || 0);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${String(h).padStart(2, '0')}h ${String(rem).padStart(2, '0')}m`;
};

window.normalizeTimeInputs = () => {
  const hEl = document.getElementById('f-hours');
  const mEl = document.getElementById('f-mins');
  if (!hEl || !mEl) return;
  let h = Math.max(0, parseInt(hEl.value, 10) || 0);
  let m = Math.max(0, parseInt(mEl.value, 10) || 0);
  if (m > 59) {
    h += Math.floor(m / 60);
    m = m % 60;
    showToast('Los minutos se han ajustado a horas (máx. 59m)');
  }
  if (h > 24) h = 24;
  hEl.value = String(h).padStart(2, '0');
  mEl.value = String(m).padStart(2, '0');
};

window.parseQty = (val) => {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  const s = String(val).trim().replace(',', '.');
  if (!s) return null;
  const mixed = s.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const denom = parseFloat(mixed[3]);
    return denom ? parseFloat(mixed[1]) + parseFloat(mixed[2]) / denom : null;
  }
  const frac = s.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (frac) {
    const denom = parseFloat(frac[2]);
    return denom ? parseFloat(frac[1]) / denom : null;
  }
  const num = parseFloat(s);
  return isNaN(num) ? null : num;
};

window.formatQty = (rawVal, ratio = 1) => {
  if (rawVal === null || rawVal === undefined || rawVal === '') return '';
  const rawStr = String(rawVal).trim();
  if (ratio === 1 && rawStr.includes('/')) return rawStr;
  const num = parseQty(rawVal);
  if (num === null) return rawStr;
  const scaled = Math.round(num * ratio * 100) / 100;
  const whole = Math.floor(scaled);
  const dec = Math.round((scaled - whole) * 100) / 100;
  const fracs = [
    { d: 0.25, t: '1/4' },
    { d: 0.33, t: '1/3' },
    { d: 0.5, t: '1/2' },
    { d: 0.67, t: '2/3' },
    { d: 0.75, t: '3/4' }
  ];
  const match = fracs.find(f => Math.abs(dec - f.d) < 0.03);
  if (match) return whole > 0 ? `${whole} ${match.t}` : match.t;
  return String(Math.round(scaled * 10) / 10).replace('.', ',');
};

window.autoResizeTextarea = (el) => {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = (el.scrollHeight + 2) + 'px';
};

window.getAllUnits = () => {
  const hidden = new Set((state.hiddenUnits || []).map(u => u.toLowerCase()));
  const unique = [...new Set([...DEFAULT_UNITS, ...(state.customUnits || []).map(capFirst)])].filter(u => !hidden.has(u.toLowerCase()));
  return unique.length ? unique : ['Unidades'];
};
window.getAllAisles = () => {
  const hidden = new Set((state.hiddenAisles || []).map(a => a.toLowerCase()));
  const unique = [...new Set([...DEFAULT_AISLES, ...(state.customAisles || []).map(capFirst)])].filter(a => !hidden.has(a.toLowerCase()));
  return unique.length ? unique : ['General'];
};
window.getAllStores = () => {
  const hidden = new Set((state.hiddenStores || []).map(s => s.toLowerCase()));
  const unique = [...new Set([...DEFAULT_STORES, ...(state.customStores || []).map(capFirst)])].filter(s => !hidden.has(s.toLowerCase()));
  return unique.length ? unique : ['General'];
};

window.getAllCategories = () => {
  const hidden = new Set((state.hiddenCategories || []).map(c => c.toLowerCase()));
  const merged = [...DEFAULT_CATEGORIES, ...(state.customCategories || []).map(capFirst)];
  const unique = [...new Set(merged)].filter(c => !hidden.has(c.toLowerCase()));
  return unique.length ? unique : ['Varios'];
};

window.getAllTags = () => {
  const hidden = new Set((state.hiddenTags || []).map(t => t.toLowerCase()));
  const merged = [...DEFAULT_TAGS, ...(state.customTags || []).map(capFirst)];
  return [...new Set(merged)].filter(t => !hidden.has(t.toLowerCase()));
};

function populateFilterDropdowns() {
  const catFilter = document.getElementById('category-select');
  if (catFilter) {
    const currentCat = state.category || 'Todas';
    catFilter.innerHTML = `<option value="Todas">Todas</option>` +
      getAllCategories().map(c => `<option value="${c}" ${c === currentCat ? 'selected' : ''}>${c}</option>`).join('');
  }
  const tagFilter = document.getElementById('tag-select');
  if (tagFilter) {
    const currentTag = state.tag || 'Todas';
    tagFilter.innerHTML = `<option value="Todas">Todas</option>` +
      getAllTags().map(t => `<option value="${t}" ${t === currentTag ? 'selected' : ''}>${t}</option>`).join('');
  }
  const shopUnit = document.getElementById('manual-shop-unit');
  if (shopUnit) shopUnit.innerHTML = buildUnitOptionsHTML(shopUnit.value || 'Unidades', true);

  ['ess-aisle', 'manual-shop-aisle'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = buildAisleOptionsHTML(el.value || 'General', true);
  });
  ['ess-store', 'manual-shop-store'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = buildStoreOptionsHTML(el.value || 'General', true);
  });
}

window.buildUnitOptionsHTML = (selectedUnit, includeNew = true) => {
  const units = getAllUnits();
  const val = capFirst(selectedUnit || 'Unidades');
  const hasVal = units.some(u => u.toLowerCase() === val.toLowerCase());
  let opts = units.map(u => `<option value="${u}" ${u.toLowerCase() === val.toLowerCase() ? 'selected' : ''}>${u}</option>`).join('');
  if (val && !hasVal) opts = `<option value="${val}" selected>${val}</option>` + opts;
  if (includeNew) opts += `<option value="__NEW__">+ Nueva...</option>`;
  return opts;
};

window.buildAisleOptionsHTML = (selectedAisle, includeNew = true) => {
  const aisles = getAllAisles();
  const val = capFirst(selectedAisle || 'General');
  const hasVal = aisles.some(a => a.toLowerCase() === val.toLowerCase());
  let opts = aisles.map(a => `<option value="${a}" ${a.toLowerCase() === val.toLowerCase() ? 'selected' : ''}>${a}</option>`).join('');
  if (val && !hasVal) opts = `<option value="${val}" selected>${val}</option>` + opts;
  if (includeNew) opts += `<option value="__NEW__">+ Nuevo pasillo...</option>`;
  return opts;
};

window.buildStoreOptionsHTML = (selectedStore, includeNew = true) => {
  const stores = getAllStores();
  const val = capFirst(selectedStore || 'General');
  const hasVal = stores.some(s => s.toLowerCase() === val.toLowerCase());
  let opts = stores.map(s => `<option value="${s}" ${s.toLowerCase() === val.toLowerCase() ? 'selected' : ''}>${s}</option>`).join('');
  if (val && !hasVal) opts = `<option value="${val}" selected>${val}</option>` + opts;
  if (includeNew) opts += `<option value="__NEW__">+ Nuevo supermercado...</option>`;
  return opts;
};

window.handleUnitSelectChange = async (selectEl) => {
  if (selectEl.value !== '__NEW__') return;
  const newUnit = prompt('Nueva unidad (ej: ml, Pizca, Lata, Diente):');
  if (newUnit && newUnit.trim()) {
    const clean = capFirst(newUnit.trim());
    const nextCustom = [...new Set([...(state.customUnits || []), clean])];
    state.customUnits = nextCustom;
    await setDoc(doc(db, 'shared', 'units'), { list: nextCustom }, { merge: true }).catch(() => {});
    document.querySelectorAll('.unit-select').forEach(sel => {
      const prev = sel === selectEl ? clean : sel.value;
      sel.innerHTML = buildUnitOptionsHTML(prev, true);
    });
  } else {
    selectEl.value = 'Unidades';
  }
};

window.handleAisleSelectChange = async (selectEl) => {
  if (selectEl.value !== '__NEW__') return;
  const newAisle = prompt('Nuevo pasillo (ej: Perfumería, Mascotas, Cereales):');
  if (newAisle && newAisle.trim()) {
    const clean = capFirst(newAisle.trim());
    const nextCustom = [...new Set([...(state.customAisles || []), clean])];
    state.customAisles = nextCustom;
    await setDoc(doc(db, 'shared', 'aisles'), { list: nextCustom }, { merge: true }).catch(() => {});
    document.querySelectorAll('.aisle-select').forEach(sel => {
      const prev = sel === selectEl ? clean : sel.value;
      sel.innerHTML = buildAisleOptionsHTML(prev, true);
    });
  } else {
    selectEl.value = 'General';
  }
};

window.handleStoreSelectChange = async (selectEl) => {
  if (selectEl.value !== '__NEW__') return;
  const newStore = prompt('Nuevo supermercado o tienda (ej: Dia, Alcampo, Frutería):');
  if (newStore && newStore.trim()) {
    const clean = capFirst(newStore.trim());
    const nextCustom = [...new Set([...(state.customStores || []), clean])];
    state.customStores = nextCustom;
    await setDoc(doc(db, 'shared', 'stores'), { list: nextCustom }, { merge: true }).catch(() => {});
    document.querySelectorAll('.store-select').forEach(sel => {
      const prev = sel === selectEl ? clean : sel.value;
      sel.innerHTML = buildStoreOptionsHTML(prev, true);
    });
  } else {
    selectEl.value = 'General';
  }
};


window.getBrandKey = (name) => (name || '').toLowerCase().trim().replace(/\./g, '_');

window.getRememberedBrand = (name) => {
  const key = getBrandKey(name);
  return state.brandMemory?.[key] || '';
};

window.saveBrandMemory = async (name, brandVal) => {
  const key = getBrandKey(name);
  if (!key) return;
  const clean = capFirst((brandVal || '').trim());
  state.brandMemory = { ...(state.brandMemory || {}), [key]: clean };
  await setDoc(doc(db, 'shared', 'brandMemory'), { [key]: clean }, { merge: true }).catch(() => {});
  showToast(clean ? `Marca "${clean}" guardada para ${capFirst(name)}` : `Marca eliminada para ${capFirst(name)}`);
};

window.renderSettingsBrands = () => {
  const container = document.getElementById('settings-brands-list');
  if (!container) return;
  const q = (document.getElementById('settings-brand-search')?.value || '').toLowerCase().trim();

  const map = new Map();
  // Ingredientes de recetas
  (state.recipes || []).forEach(r => {
    (r.ingredients || []).forEach(ing => {
      const n = capFirst((ing.name || '').trim());
      if (!n) return;
      const k = getBrandKey(n);
      if (!map.has(k)) map.set(k, { name: n, source: 'Receta' });
    });
  });
  // Artículos de Hogar
  (state.essentials || []).forEach(item => {
    const n = capFirst((item.name || '').trim());
    if (!n) return;
    const k = getBrandKey(n);
    if (map.has(k)) {
      map.get(k).source = 'Receta · Hogar';
    } else {
      map.set(k, { name: n, source: 'Hogar' });
    }
  });

  let list = [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  if (q) {
    list = list.filter(item => item.name.toLowerCase().includes(q) || getRememberedBrand(item.name).toLowerCase().includes(q));
  }

  if (!list.length) {
    container.innerHTML = `<p class="text-xs text-ink-muted py-4 text-center">${q ? 'No hay artículos que coincidan con tu búsqueda.' : 'Aún no hay ingredientes en recetas ni artículos en Hogar.'}</p>`;
    return;
  }

  container.innerHTML = list.map(item => {
    const brand = getRememberedBrand(item.name);
    const safeName = item.name.replace(/'/g, "\'");
    return `
      <div class="flex items-center justify-between gap-2 bg-paper p-2.5 rounded-xl border border-stone-200/70">
        <div class="min-w-0 flex-1">
          <p class="text-xs font-semibold text-ink truncate">${item.name}</p>
          <span class="text-[10px] text-ink-soft">${item.source}</span>
        </div>
        <input type="text" autocapitalize="sentences" value="${brand}" placeholder="Marca (ej: Hacendado)" onchange="saveBrandMemory('${safeName}', this.value)" class="w-36 sm:w-44 bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-terracotta" />
      </div>
    `;
  }).join('');
};

window.renderSettingsLists = () => {
  const catsEl = document.getElementById('settings-cats-list');
  if (catsEl) {
    const cats = getAllCategories();
    catsEl.innerHTML = cats.map(c => `
      <span class="inline-flex items-center gap-1.5 bg-paper border border-stone-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-ink">
        ${c}
        ${cats.length > 1 ? `<button type="button" onclick="removeSettingCategory('${c.replace(/'/g, "\\'")}')" class="text-stone-400 hover:text-red-600 ml-0.5">✕</button>` : ''}
      </span>
    `).join('');
  }
  const tagsEl = document.getElementById('settings-tags-list');
  if (tagsEl) {
    const tags = getAllTags();
    tagsEl.innerHTML = tags.map(t => `
      <span class="inline-flex items-center gap-1.5 bg-paper border border-stone-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-ink">
        ${t}
        <button type="button" onclick="removeSettingTag('${t.replace(/'/g, "\\'")}')" class="text-stone-400 hover:text-red-600 ml-0.5">✕</button>
      </span>
    `).join('');
  }
  const aislesEl = document.getElementById('settings-aisles-list');
  if (aislesEl) {
    const aisles = getAllAisles();
    aislesEl.innerHTML = aisles.map(a => `
      <span class="inline-flex items-center gap-1.5 bg-paper border border-stone-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-ink">
        ${a}
        ${aisles.length > 1 ? `<button type="button" onclick="removeSettingAisle('${a.replace(/'/g, "\\'")}')" class="text-stone-400 hover:text-red-600 ml-0.5">✕</button>` : ''}
      </span>
    `).join('');
  }
  const storesEl = document.getElementById('settings-stores-list');
  if (storesEl) {
    const stores = getAllStores();
    storesEl.innerHTML = stores.map(s => `
      <span class="inline-flex items-center gap-1.5 bg-paper border border-stone-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-ink">
        ${s}
        ${stores.length > 1 ? `<button type="button" onclick="removeSettingStore('${s.replace(/'/g, "\\'")}')" class="text-stone-400 hover:text-red-600 ml-0.5">✕</button>` : ''}
      </span>
    `).join('');
  }
  const unitsEl = document.getElementById('settings-units-list');
  if (unitsEl) {
    const units = getAllUnits();
    unitsEl.innerHTML = units.map(u => `
      <span class="inline-flex items-center gap-1.5 bg-paper border border-stone-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-ink">
        ${u}
        ${units.length > 1 ? `<button type="button" onclick="removeSettingUnit('${u.replace(/'/g, "\\'")}')" class="text-stone-400 hover:text-red-600 ml-0.5">✕</button>` : ''}
      </span>
    `).join('');
  }
};

window.addSettingAisle = async () => {
  const inp = document.getElementById('settings-new-aisle');
  const clean = capFirst((inp?.value || '').trim());
  if (!clean) return;
  state.customAisles = [...new Set([...(state.customAisles || []), clean])];
  state.hiddenAisles = (state.hiddenAisles || []).filter(a => a.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'aisles'), { list: state.customAisles, hidden: state.hiddenAisles });
  inp.value = '';
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Pasillo "${clean}" añadido`);
};

window.removeSettingAisle = async (name) => {
  if (getAllAisles().length <= 1) return;
  if (!confirm(`¿Eliminar el pasillo "${name}"?`)) return;
  const lower = name.toLowerCase();
  state.customAisles = (state.customAisles || []).filter(a => a.toLowerCase() !== lower);
  if (DEFAULT_AISLES.some(a => a.toLowerCase() === lower)) {
    state.hiddenAisles = [...new Set([...(state.hiddenAisles || []), capFirst(name)])];
  }
  await setDoc(doc(db, 'shared', 'aisles'), { list: state.customAisles, hidden: state.hiddenAisles });
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Pasillo "${name}" eliminado`);
};

window.addSettingStore = async () => {
  const inp = document.getElementById('settings-new-store');
  const clean = capFirst((inp?.value || '').trim());
  if (!clean) return;
  state.customStores = [...new Set([...(state.customStores || []), clean])];
  state.hiddenStores = (state.hiddenStores || []).filter(s => s.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'stores'), { list: state.customStores, hidden: state.hiddenStores });
  inp.value = '';
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Supermercado "${clean}" añadido`);
};

window.removeSettingStore = async (name) => {
  if (getAllStores().length <= 1) return;
  if (!confirm(`¿Eliminar el supermercado "${name}"?`)) return;
  const lower = name.toLowerCase();
  state.customStores = (state.customStores || []).filter(s => s.toLowerCase() !== lower);
  if (DEFAULT_STORES.some(s => s.toLowerCase() === lower)) {
    state.hiddenStores = [...new Set([...(state.hiddenStores || []), capFirst(name)])];
  }
  await setDoc(doc(db, 'shared', 'stores'), { list: state.customStores, hidden: state.hiddenStores });
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Supermercado "${name}" eliminado`);
};

window.addSettingUnit = async () => {
  const inp = document.getElementById('settings-new-unit');
  const clean = capFirst((inp?.value || '').trim());
  if (!clean) return;
  state.customUnits = [...new Set([...(state.customUnits || []), clean])];
  state.hiddenUnits = (state.hiddenUnits || []).filter(u => u.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'units'), { list: state.customUnits, hidden: state.hiddenUnits });
  inp.value = '';
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Unidad "${clean}" añadida`);
};

window.removeSettingUnit = async (name) => {
  if (getAllUnits().length <= 1) return;
  if (!confirm(`¿Eliminar la unidad "${name}"?`)) return;
  const lower = name.toLowerCase();
  state.customUnits = (state.customUnits || []).filter(u => u.toLowerCase() !== lower);
  if (DEFAULT_UNITS.some(u => u.toLowerCase() === lower)) {
    state.hiddenUnits = [...new Set([...(state.hiddenUnits || []), capFirst(name)])];
  }
  await setDoc(doc(db, 'shared', 'units'), { list: state.customUnits, hidden: state.hiddenUnits });
  populateFilterDropdowns();
  renderSettingsLists();
  showToast(`Unidad "${name}" eliminada`);
};

window.addSettingCategory = async () => {
  const inp = document.getElementById('settings-new-cat');
  const clean = capFirst((inp?.value || '').trim());
  if (!clean) return;
  state.customCategories = [...new Set([...(state.customCategories || []), clean])];
  state.hiddenCategories = (state.hiddenCategories || []).filter(c => c.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'categories'), {
    custom: state.customCategories,
    hidden: state.hiddenCategories
  });
  inp.value = '';
  showToast(`Categoría "${clean}" añadida`);
};

window.removeSettingCategory = async (catName) => {
  const cats = getAllCategories();
  if (cats.length <= 1) return;
  if (!confirm(`¿Eliminar la categoría "${catName}"? Se quitará también de todas las recetas que la tengan.`)) return;
  const lower = catName.toLowerCase();
  state.customCategories = (state.customCategories || []).filter(c => c.toLowerCase() !== lower);
  if (DEFAULT_CATEGORIES.some(c => c.toLowerCase() === lower)) {
    state.hiddenCategories = [...new Set([...(state.hiddenCategories || []), capFirst(catName)])];
  }
  await setDoc(doc(db, 'shared', 'categories'), {
    custom: state.customCategories,
    hidden: state.hiddenCategories
  });

  for (const rec of state.recipes) {
    const curCats = getRecipeCategories(rec);
    if (curCats.some(c => c.toLowerCase() === lower)) {
      const nextCats = curCats.filter(c => c.toLowerCase() !== lower);
      const finalCats = nextCats.length ? nextCats : ['Varios'];
      await updateDoc(doc(db, 'recipes', rec.id), {
        categories: finalCats,
        category: finalCats[0]
      }).catch(() => {});
    }
  }
  if (state.category.toLowerCase() === lower) state.category = 'Todas';
  showToast(`Categoría "${catName}" eliminada`);
};

window.addSettingTag = async () => {
  const inp = document.getElementById('settings-new-tag');
  const clean = capFirst((inp?.value || '').trim());
  if (!clean) return;
  state.customTags = [...new Set([...(state.customTags || []), clean])];
  state.hiddenTags = (state.hiddenTags || []).filter(t => t.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'tags'), {
    custom: state.customTags,
    hidden: state.hiddenTags
  });
  inp.value = '';
  showToast(`Etiqueta "${clean}" añadida`);
};

window.removeSettingTag = async (tagName) => {
  if (!confirm(`¿Eliminar la etiqueta "${tagName}"? Se quitará también de todas las recetas que la tengan.`)) return;
  const lower = tagName.toLowerCase();
  state.customTags = (state.customTags || []).filter(t => t.toLowerCase() !== lower);
  if (DEFAULT_TAGS.some(t => t.toLowerCase() === lower)) {
    state.hiddenTags = [...new Set([...(state.hiddenTags || []), capFirst(tagName)])];
  }
  await setDoc(doc(db, 'shared', 'tags'), {
    custom: state.customTags,
    hidden: state.hiddenTags
  });

  for (const rec of state.recipes) {
    if ((rec.tags || []).some(t => t.toLowerCase() === lower)) {
      const nextRecTags = (rec.tags || []).filter(t => t.toLowerCase() !== lower);
      await updateDoc(doc(db, 'recipes', rec.id), { tags: nextRecTags }).catch(() => {});
    }
  }
  if (state.tag.toLowerCase() === lower) state.tag = 'Todas';
  showToast(`Etiqueta "${tagName}" eliminada de todo el recetario`);
};

window.showToast = (msg) => {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2800);
};

window.openModal = (html) => {
  isSavingRecipe = false;
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-backdrop').classList.remove('hidden');
  setTimeout(() => {
    document.querySelectorAll('#modal-content textarea').forEach(autoResizeTextarea);
  }, 20);
};

window.closeModal = () => {
  isSavingRecipe = false;
  document.getElementById('modal-backdrop').classList.add('hidden');
};

window.toggleProfileMenu = (e) => {
  e.stopPropagation();
  document.getElementById('profile-menu').classList.toggle('hidden');
};
document.addEventListener('click', (e) => {
  const menu = document.getElementById('profile-menu');
  const btn = document.getElementById('profile-btn');
  if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target) && !btn.contains(e.target)) {
    menu.classList.add('hidden');
  }
  const tagsDrop = document.getElementById('f-tags-dropdown');
  const tagsBtn = document.getElementById('f-tags-btn');
  if (tagsDrop && !tagsDrop.classList.contains('hidden') && !tagsDrop.contains(e.target) && tagsBtn && !tagsBtn.contains(e.target)) {
    tagsDrop.classList.add('hidden');
  }
  const catsDrop = document.getElementById('f-cats-dropdown');
  const catsBtn = document.getElementById('f-cats-btn');
  if (catsDrop && !catsDrop.classList.contains('hidden') && !catsDrop.contains(e.target) && catsBtn && !catsBtn.contains(e.target)) {
    catsDrop.classList.add('hidden');
  }
});

window.compressImageFile = (file) => new Promise((resolve) => {
  const reader = new FileReader();
  reader.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxW = 720;
      const scale = Math.min(1, maxW / img.width);
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
});

document.getElementById('btn-google-login').onclick = () => {
  const errEl = document.getElementById('login-error');
  const statusEl = document.getElementById('login-status');
  const btn = document.getElementById('btn-google-login');
  errEl.classList.add('hidden');
  statusEl.classList.remove('hidden');
  btn.disabled = true;

  signInWithPopup(auth, provider)
    .catch((err) => {
      statusEl.classList.add('hidden');
      btn.disabled = false;
      errEl.textContent = `Error (${err.code || 'auth'}): ${err.message}`;
      errEl.classList.remove('hidden');
    });
};

window.logoutUser = () => {
  document.getElementById('profile-menu').classList.add('hidden');
  signOut(auth);
};

onAuthStateChanged(auth, async (user) => {
  document.getElementById('login-status').classList.add('hidden');
  document.getElementById('btn-google-login').disabled = false;

  if (user) {
    state.user = user;
    document.getElementById('login-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');

    const displayName = user.displayName || user.email.split('@')[0];
    document.getElementById('profile-name').textContent = displayName;
    document.getElementById('profile-email').textContent = user.email;

    if (user.photoURL) {
      const av = document.getElementById('user-avatar');
      av.src = user.photoURL;
      av.classList.remove('hidden');
      document.getElementById('user-initial').classList.add('hidden');
    } else {
      document.getElementById('user-initial').textContent = displayName[0].toUpperCase();
    }

    const safeKey = user.email.replace(/\./g, '_');
    setDoc(doc(db, 'shared', 'members'), {
      [safeKey]: { email: user.email, name: capFirst(displayName.split(' ')[0]) }
    }, { merge: true }).catch(() => {});

    populateFilterDropdowns();
    renderSettingsLists();
    initRealtimeListeners();
    switchTab('recipes');
  } else {
    state.user = null;
    document.getElementById('login-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
  }
});

function initRealtimeListeners() {
  onSnapshot(doc(db, 'shared', 'config'), (snap) => {
    if (snap.exists()) window.LUMBRE_GEMINI_KEY = snap.data().geminiKey || "";
  });

  onSnapshot(doc(db, 'shared', 'units'), (snap) => {
    if (snap.exists()) {
      state.customUnits = snap.data().list || [];
      state.hiddenUnits = snap.data().hidden || [];
      populateFilterDropdowns();
      renderSettingsLists();
    }
  });

  onSnapshot(doc(db, 'shared', 'aisles'), (snap) => {
    if (snap.exists()) {
      state.customAisles = snap.data().list || [];
      state.hiddenAisles = snap.data().hidden || [];
      populateFilterDropdowns();
      renderSettingsLists();
    }
  });

  onSnapshot(doc(db, 'shared', 'stores'), (snap) => {
    if (snap.exists()) {
      state.customStores = snap.data().list || [];
      state.hiddenStores = snap.data().hidden || [];
      populateFilterDropdowns();
      renderSettingsLists();
    }
  });

  onSnapshot(doc(db, 'shared', 'categories'), (snap) => {
    if (snap.exists()) {
      const d = snap.data();
      if (Array.isArray(d.custom)) {
        state.customCategories = d.custom;
        state.hiddenCategories = d.hidden || [];
      } else if (Array.isArray(d.list)) {
        state.customCategories = d.list;
        state.hiddenCategories = [];
      }
      populateFilterDropdowns();
      renderSettingsLists();
    }
  });

  onSnapshot(doc(db, 'shared', 'tags'), (snap) => {
    if (snap.exists()) {
      const d = snap.data();
      if (Array.isArray(d.custom)) {
        state.customTags = d.custom;
        state.hiddenTags = d.hidden || [];
      } else if (Array.isArray(d.list)) {
        state.customTags = d.list;
        state.hiddenTags = [];
      }
      populateFilterDropdowns();
      renderSettingsLists();
    }
  });

  onSnapshot(doc(db, 'shared', 'priceMemory'), (snap) => {
    if (snap.exists()) state.priceMemory = snap.data() || {};
  });

  onSnapshot(doc(db, 'shared', 'brandMemory'), (snap) => {
    if (snap.exists()) state.brandMemory = snap.data() || {};
    renderSettingsBrands();
    renderShopping();
  });

  onSnapshot(doc(db, 'shared', 'essentials'), (snap) => {
    if (snap.exists()) state.essentials = snap.data().items || [];
    renderEssentials();
    renderSettingsBrands();
  });

  onSnapshot(query(collection(db, 'recipes'), orderBy('createdAt', 'desc')), (snap) => {
    recipesLoadedOnce = true;
    state.recipes = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderRecipes();
    if (state.activeRecipeId) renderRecipeDetail(state.activeRecipeId);
    renderPlanner();
    renderSettingsBrands();
  }, (err) => {
    if (err.code === 'permission-denied') {
      alert('Tu cuenta (' + state.user.email + ') no está autorizada en las reglas de Firestore.');
    }
  });

  onSnapshot(collection(db, 'shopping'), (snap) => {
    state.shopping = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderShopping();
  });

  onSnapshot(doc(db, 'shared', 'weeklyPlanner'), (snap) => {
    if (snap.exists()) state.planner = snap.data();
    renderPlanner();
  });

  onSnapshot(doc(db, 'shared', 'members'), (snap) => {
    if (snap.exists()) state.members = snap.data();
    renderPlanner();
  });
}

function getPeopleInfo() {
  const myEmail = state.user?.email || '';
  const myName = capFirst((state.user?.displayName || myEmail.split('@')[0]).split(' ')[0]) || 'Yo';
  const all = Object.values(state.members || {});
  const partnerObj = all.find(m => m.email && m.email !== myEmail);
  return {
    myEmail,
    myName,
    partnerEmail: partnerObj ? partnerObj.email : 'partner',
    partnerName: partnerObj ? capFirst(partnerObj.name) : 'Pareja'
  };
}

window.switchTab = (tab) => {
  ['recipes', 'detail', 'planner', 'essentials', 'shopping', 'settings'].forEach(v => {
    document.getElementById('view-' + v).classList.toggle('hidden', v !== tab);
  });
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('bg-white', active && !btn.closest('nav.md\\:hidden'));
    btn.classList.toggle('text-terracotta', active);
    btn.classList.toggle('font-bold', active);
  });
  if (tab === 'planner') renderPlanner();
  if (tab === 'essentials') renderEssentials();
  if (tab === 'shopping') renderShopping();
  if (tab === 'settings') { renderSettingsLists(); renderSettingsBrands(); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.renderRecipes = () => {
  const q = (document.getElementById('search-input').value || '').toLowerCase().trim();
  const sort = document.getElementById('sort-select').value;

  let list = state.recipes.filter(r => {
    const rCats = getRecipeCategories(r);
    if (state.category !== 'Todas' && !rCats.some(c => c.toLowerCase() === state.category.toLowerCase())) return false;
    if (state.tag !== 'Todas' && !(r.tags || []).some(t => t.toLowerCase() === state.tag.toLowerCase())) return false;
    if (q) {
      const terms = q.split(',').map(s => s.trim()).filter(Boolean);
      const hay = (r.title + ' ' + rCats.join(' ') + ' ' + (r.ingredients || []).map(i => i.name).join(' ')).toLowerCase();
      return terms.every(term => hay.includes(term));
    }
    return true;
  });

  if (sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'za') list.sort((a, b) => b.title.localeCompare(a.title));
  if (sort === 'time') list.sort((a, b) => (a.prepTime || 99) - (b.prepTime || 99));

  const grid = document.getElementById('recipes-grid');
  const empty = document.getElementById('recipes-empty');
  if (!list.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  grid.innerHTML = list.map(r => {
    const posY = r.coverPosY ?? 50;
    const rCats = getRecipeCategories(r);
    return `
      <article onclick="openRecipeDetail('${r.id}')" class="bg-white rounded-2xl overflow-hidden border border-stone-200/80 shadow-xs hover:shadow-md transition cursor-pointer flex flex-col">
        <div class="h-44 bg-sand relative overflow-hidden">
          ${r.coverImage ? `<img src="${r.coverImage}" style="object-position: 50% ${posY}%" class="w-full h-full object-cover" />` : `
            <div class="w-full h-full flex items-center justify-center text-terracotta/50">
              <svg class="w-12 h-12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 11h16M6 11v6a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4v-6M9 7V5M15 7V5"/></svg>
            </div>
          `}
          <div class="absolute top-2.5 left-2.5 flex flex-wrap gap-1 max-w-[90%]">
            ${rCats.slice(0, 2).map(c => `<span class="bg-white/95 backdrop-blur-xs text-[10px] font-semibold px-2.5 py-0.5 rounded-full text-ink shadow-xs">${capFirst(c)}</span>`).join('')}
            ${rCats.length > 2 ? `<span class="bg-white/95 backdrop-blur-xs text-[10px] font-semibold px-2 py-0.5 rounded-full text-ink-muted">+${rCats.length - 2}</span>` : ''}
          </div>
        </div>
        <div class="p-4 flex-1 flex flex-col justify-between space-y-3">
          <div>
            <h3 class="font-editorial text-lg font-semibold leading-snug text-ink line-clamp-2">${capFirst(r.title)}</h3>
            <div class="flex flex-wrap gap-1 mt-2">
              ${(r.tags || []).slice(0, 3).map(t => `<span class="text-[10px] bg-paper border border-stone-200 px-2 py-0.5 rounded-md text-ink-muted">${capFirst(t)}</span>`).join('')}
            </div>
          </div>
          <div class="flex items-center justify-between text-xs text-ink-muted pt-2 border-t border-stone-100">
            <span class="inline-flex items-center gap-2">
              <span class="inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5 text-terracotta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
                ${formatDuration(r.prepTime || 20)}
              </span>
              <span>·</span>
              <span class="inline-flex items-center gap-1">
                <svg class="w-3.5 h-3.5 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>
                ${r.servings || 2} rac.
              </span>
            </span>
            <span class="text-[11px] text-ink-soft">Por ${(r.createdBy?.name || 'Vosotros').split(' ')[0]}</span>
          </div>
        </div>
      </article>
    `;
  }).join('');
};

window.openRecipeDetail = (id) => {
  state.activeRecipeId = id;
  state.detailTab = 'recipe';
  const r = state.recipes.find(x => x.id === id);
  if (!r) return;
  state.scaleServings = r.servings || 2;
  switchTab('detail');
  renderRecipeDetail(id);
};

window.renderRecipeDetail = (id) => {
  const r = state.recipes.find(x => x.id === id);
  if (!r) return;
  const ratio = (state.scaleServings || r.servings || 2) / (r.servings || 2);
  const container = document.getElementById('view-detail');
  const coverPosY = r.coverPosY ?? 50;
  const rCats = getRecipeCategories(r);

  container.innerHTML = `
    <div class="flex items-center justify-between gap-2 no-print">
      <button onclick="switchTab('recipes')" class="text-xs font-semibold bg-white border border-stone-200 px-3 py-2 rounded-xl hover:bg-sand">← Volver</button>
      <div class="flex gap-1.5">
        <button onclick="window.print()" class="text-xs font-semibold bg-white border border-stone-200 px-3 py-2 rounded-xl inline-flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5 text-ink-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          PDF
        </button>
        <button onclick="openEditRecipeModal('${r.id}')" class="text-xs font-semibold bg-ink text-white px-3 py-2 rounded-xl inline-flex items-center gap-1.5">
          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          Editar
        </button>
      </div>
    </div>

    <div class="bg-white rounded-3xl overflow-hidden border border-stone-200/80 shadow-xs print-card">
      <div class="p-5 sm:p-7 space-y-5 print-body">
        ${r.coverImage ? `
          <div class="print-cover-wrap -mx-5 -mt-5 sm:-mx-7 sm:-mt-7 mb-4">
            <img src="${r.coverImage}" style="object-position: 50% ${coverPosY}%" class="w-full h-60 sm:h-72 object-cover print-cover-img" />
          </div>
        ` : ''}

        <div class="flex flex-wrap items-center gap-2 text-xs">
          ${rCats.map(c => `<span class="bg-terracotta-light text-terracotta font-semibold px-3 py-1 rounded-full">${capFirst(c)}</span>`).join('')}
          ${(r.tags || []).map(t => `<span class="bg-sand text-ink-muted px-2.5 py-1 rounded-full">${capFirst(t)}</span>`).join('')}
          <span class="text-ink-soft ml-auto no-print">Subida por <strong>${r.createdBy?.name || r.createdBy?.email}</strong></span>
        </div>

        <div class="space-y-2">
          <h1 class="font-editorial text-3xl sm:text-4xl font-semibold text-ink">${capFirst(r.title)}</h1>
          ${r.sourceUrl ? `
            <div class="no-print pt-1">
              <a href="${r.sourceUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 text-xs font-semibold text-terracotta bg-terracotta-light hover:bg-orange-100 px-3 py-1.5 rounded-xl transition">
                <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                Ver vídeo / publicación original
              </a>
            </div>
          ` : ''}
        </div>

        <div class="flex flex-wrap items-center gap-4 bg-paper p-3.5 rounded-2xl border border-stone-200/60 text-sm">
          <div class="inline-flex items-center gap-1.5">
            <svg class="w-4 h-4 text-terracotta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
            <span>Tiempo: <strong>${formatDuration(r.prepTime || 20)}</strong></span>
          </div>
          <div class="flex items-center gap-2 no-print">
            <span>Raciones:</span>
            <button onclick="state.scaleServings=Math.max(1,state.scaleServings-1);renderRecipeDetail('${r.id}')" class="w-7 h-7 rounded-lg bg-white border border-stone-300 font-bold">-</button>
            <strong class="w-5 text-center">${state.scaleServings}</strong>
            <button onclick="state.scaleServings=state.scaleServings+1;renderRecipeDetail('${r.id}')" class="w-7 h-7 rounded-lg bg-white border border-stone-300 font-bold">+</button>
          </div>
          <button onclick="openSendToShopModal('${r.id}')" class="ml-auto bg-sage text-white text-xs font-semibold px-3.5 py-2 rounded-xl no-print inline-flex items-center gap-1.5">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 7h12l-1 13H7L6 7Z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/></svg>
            Añadir a la compra
          </button>
        </div>

        <div class="flex gap-2 border-b border-stone-200 pb-2 no-print" style="clear: both;">
          <button onclick="state.detailTab='recipe';renderRecipeDetail('${r.id}')" class="text-xs font-semibold px-3 py-1.5 rounded-lg ${state.detailTab==='recipe'?'bg-ink text-white':'text-ink-muted'}">Ingredientes y Pasos</button>
          <button onclick="state.detailTab='history';renderRecipeDetail('${r.id}')" class="text-xs font-semibold px-3 py-1.5 rounded-lg ${state.detailTab==='history'?'bg-ink text-white':'text-ink-muted'}">Historial de cambios (${(r.history||[]).length})</button>
        </div>

        ${state.detailTab === 'recipe' ? `
          <div class="grid grid-cols-1 md:grid-cols-3 gap-6" style="clear: both;">
            <div class="md:col-span-1 space-y-2.5">
              <h3 class="font-editorial text-xl font-semibold">Ingredientes</h3>
              <ul class="space-y-2">
                ${(r.ingredients || []).map((ing) => {
                  const scaled = formatQty(ing.qty, ratio);
                  return `
                    <li class="flex items-start gap-2.5 text-sm p-2 rounded-xl bg-paper/70">
                      <input type="checkbox" class="mt-1 accent-terracotta no-print" />
                      <span><strong>${scaled} ${capFirst(ing.unit || '')}</strong> ${capFirst(ing.name)}</span>
                    </li>
                  `;
                }).join('')}
              </ul>
            </div>

            <div class="md:col-span-2 space-y-4">
              <h3 class="font-editorial text-xl font-semibold">Preparación</h3>
              <ol class="space-y-3">
                ${(r.steps || []).map((step, i) => {
                  const sPosY = step.posY ?? 50;
                  const linkedText = capFirst(step.text || '').replace(/(\d+(?:\s*[-–a]\s*\d+)?)\s*(minutos|mins|min)\b/gi, (match, rangeStr) => {
                    const nums = rangeStr.match(/\d+/g);
                    const targetMins = parseInt(nums[nums.length - 1], 10);
                    return `<button type="button" onclick="startTimer(${targetMins}, 'Paso ${i+1}')" class="inline-flex items-center gap-1 bg-terracotta-light text-terracotta font-semibold px-2 py-0.5 rounded-md text-xs align-baseline no-print">⏱ ${match}</button>`;
                  });
                  return `
                    <li class="bg-paper p-4 rounded-2xl border border-stone-200/60 space-y-2.5 print-step-card">
                      <div class="flex items-start gap-3">
                        <span class="w-6 h-6 rounded-full bg-terracotta text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">${i + 1}</span>
                        <p class="text-sm leading-relaxed flex-1">${linkedText}</p>
                      </div>
                      ${step.image ? `<img src="${step.image}" style="object-position: 50% ${sPosY}%" class="w-full max-h-52 object-cover rounded-xl no-print" />` : ''}
                    </li>
                  `;
                }).join('')}
              </ol>
            </div>
          </div>

          <div class="bg-sand/60 p-4 rounded-2xl space-y-2 no-print">
            <h4 class="text-xs font-bold uppercase tracking-wider text-ink-muted">Notas de cocina</h4>
            <textarea id="recipe-notes-box" rows="2" autocapitalize="sentences" placeholder="Apunta trucos para la próxima vez..." class="w-full bg-white border border-stone-200 rounded-xl p-2.5 text-sm">${r.notes || ''}</textarea>
            <button onclick="saveRecipeNotes('${r.id}')" class="text-xs font-semibold bg-ink text-white px-3 py-1.5 rounded-lg">Guardar nota</button>
          </div>

          <div class="pt-4 border-t border-stone-200 flex justify-end no-print">
            <button onclick="deleteRecipe('${r.id}')" class="text-xs text-red-600 font-semibold hover:underline">Eliminar receta</button>
          </div>
        ` : `
          <div class="space-y-3">
            <div class="p-3.5 rounded-2xl bg-sage-light text-xs text-sage">
              Creada originalmente por <strong>${r.createdBy?.name || r.createdBy?.email}</strong> el ${new Date(r.createdAt || Date.now()).toLocaleString('es-ES')}.
            </div>
            ${(r.history || []).length === 0 ? `<p class="text-sm text-ink-muted py-6 text-center">Esta receta aún no ha tenido modificaciones.</p>` :
              [...(r.history || [])].reverse().map(h => `
                <div class="p-4 rounded-2xl bg-paper border border-stone-200 space-y-2 text-xs">
                  <div class="flex justify-between text-ink-muted">
                    <strong>Editada por ${h.editedBy}</strong>
                    <span>${new Date(h.at).toLocaleString('es-ES')}</span>
                  </div>
                  <ul class="space-y-1.5">
                    ${(h.changes || []).map(c => `
                      <li class="bg-white p-2 rounded-lg border border-stone-100">
                        <span class="font-semibold text-ink">${c.field}:</span>
                        <span class="line-through text-red-600/80">${c.before}</span>
                        <span class="mx-1">→</span>
                        <span class="text-sage font-semibold">${c.after}</span>
                      </li>
                    `).join('')}
                  </ul>
                </div>
              `).join('')
            }
          </div>
        `}
      </div>
    </div>
  `;
};

window.openPhotoCropper = (imgDataUrl, currentPosY, onSaveCallback) => {
  let tempPosY = currentPosY ?? 50;
  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 bg-black/70 backdrop-blur-xs z-[60] flex items-center justify-center p-4';
  overlay.innerHTML = `
    <div class="bg-paper w-full max-w-md rounded-3xl p-5 shadow-2xl space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="font-editorial text-xl font-semibold">Ajustar vista de la foto</h3>
        <button type="button" id="crop-close" class="text-xl text-ink-muted">✕</button>
      </div>
      <p class="text-xs text-ink-muted">Así se verá recortada en las tarjetas y la cabecera. Mueve el control para centrar el plato:</p>

      <div class="w-full h-48 rounded-2xl overflow-hidden border-2 border-terracotta bg-sand shadow-inner">
        <img id="crop-preview-img" src="${imgDataUrl}" style="object-position: 50% ${tempPosY}%" class="w-full h-full object-cover" />
      </div>

      <div class="space-y-2">
        <div class="flex justify-between text-[11px] font-semibold text-ink-muted">
          <span>Arriba</span>
          <span id="crop-val-label">Centro (${tempPosY}%)</span>
          <span>Abajo</span>
        </div>
        <input id="crop-slider" type="range" min="0" max="100" value="${tempPosY}" class="w-full accent-terracotta" />
        <div class="grid grid-cols-3 gap-2 pt-1">
          <button type="button" data-pos="15" class="crop-preset bg-white border border-stone-200 py-1.5 rounded-xl text-xs font-semibold">Arriba</button>
          <button type="button" data-pos="50" class="crop-preset bg-white border border-stone-200 py-1.5 rounded-xl text-xs font-semibold">Centro</button>
          <button type="button" data-pos="85" class="crop-preset bg-white border border-stone-200 py-1.5 rounded-xl text-xs font-semibold">Abajo</button>
        </div>
      </div>

      <button type="button" id="crop-apply" class="w-full bg-ink text-white font-semibold py-3 rounded-xl text-sm">Guardar encuadre</button>
    </div>
  `;
  document.body.appendChild(overlay);

  const imgEl = overlay.querySelector('#crop-preview-img');
  const slider = overlay.querySelector('#crop-slider');
  const lbl = overlay.querySelector('#crop-val-label');

  const updatePos = (val) => {
    tempPosY = parseInt(val, 10);
    slider.value = tempPosY;
    imgEl.style.objectPosition = `50% ${tempPosY}%`;
    lbl.textContent = tempPosY === 50 ? 'Centro (50%)' : `${tempPosY}%`;
  };

  slider.oninput = (e) => updatePos(e.target.value);
  overlay.querySelectorAll('.crop-preset').forEach(btn => {
    btn.onclick = () => updatePos(btn.dataset.pos);
  });
  overlay.querySelector('#crop-close').onclick = () => overlay.remove();
  overlay.querySelector('#crop-apply').onclick = () => {
    onSaveCallback(tempPosY);
    overlay.remove();
  };
};

window.adjustCoverCrop = () => {
  const dataUrl = document.getElementById('f-cover-data').value;
  const curPos = parseInt(document.getElementById('f-cover-pos').value, 10) || 50;
  if (!dataUrl) return;
  openPhotoCropper(dataUrl, curPos, (newPos) => {
    document.getElementById('f-cover-pos').value = newPos;
    document.getElementById('f-cover-preview').style.objectPosition = `50% ${newPos}%`;
  });
};

window.adjustStepCrop = (btn) => {
  const row = btn.closest('.step-row');
  const dataUrl = row.querySelector('.step-img-data').value;
  const curPos = parseInt(row.querySelector('.step-img-pos').value, 10) || 50;
  if (!dataUrl) return;
  openPhotoCropper(dataUrl, curPos, (newPos) => {
    row.querySelector('.step-img-pos').value = newPos;
    const img = row.querySelector('.step-img-preview');
    if (img) img.style.objectPosition = `50% ${newPos}%`;
  });
};

window.handleCoverFileChange = async (input) => {
  const file = input.files[0];
  if (!file) return;
  const dataUrl = await compressImageFile(file);
  document.getElementById('f-cover-data').value = dataUrl;
  document.getElementById('f-cover-pos').value = 50;
  const prev = document.getElementById('f-cover-preview');
  prev.src = dataUrl;
  prev.style.objectPosition = '50% 50%';
  document.getElementById('f-cover-wrap').classList.remove('hidden');
};

window.handleStepFileChange = async (input) => {
  const file = input.files[0];
  if (!file) return;
  const row = input.closest('.step-row');
  const dataUrl = await compressImageFile(file);
  row.querySelector('.step-img-data').value = dataUrl;
  row.querySelector('.step-img-pos').value = 50;
  let wrap = row.querySelector('.step-img-wrap');
  if (!wrap) {
    input.insertAdjacentHTML('beforebegin', `
      <div class="step-img-wrap space-y-1.5">
        <div class="w-full h-32 rounded-xl overflow-hidden border border-stone-200 bg-sand">
          <img src="${dataUrl}" style="object-position: 50% 50%" class="w-full h-full object-cover step-img-preview" />
        </div>
        <div class="flex items-center gap-3">
          <button type="button" onclick="adjustStepCrop(this)" class="text-[11px] text-terracotta font-semibold">Ajustar encuadre</button>
          <button type="button" onclick="const r=this.closest('.step-row'); r.querySelector('.step-img-data').value=''; this.closest('.step-img-wrap').remove();" class="text-[11px] text-red-600 font-semibold">✕ Quitar foto</button>
        </div>
      </div>
    `);
  } else {
    const img = wrap.querySelector('.step-img-preview');
    img.src = dataUrl;
    img.style.objectPosition = '50% 50%';
  }
};

window.openNewRecipeModal = () => {
  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h2 class="font-editorial text-2xl font-semibold">Nueva receta</h2>
      <button type="button" onclick="closeModal()" class="text-ink-muted text-xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-sand">✕</button>
    </div>

    <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
      <div class="bg-sand/70 p-4 rounded-2xl space-y-3">
        <p class="text-xs font-bold text-ink">1. Extraer receta desde vídeo</p>
        <label class="flex flex-col items-center justify-center bg-white border-2 border-dashed border-orange-300 hover:border-terracotta rounded-2xl p-5 cursor-pointer transition text-center">
          <svg class="w-8 h-8 text-terracotta mb-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          <span id="imp-media-label" class="text-xs font-semibold text-ink">Toca aquí para elegir un vídeo</span>
          <input id="imp-media" type="file" accept="video/*,image/*" multiple onchange="updateMediaLabel()" class="hidden" />
        </label>

        <div id="ai-progress-box" class="hidden bg-white border border-orange-200 rounded-xl p-3 space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span id="ai-progress-text" class="font-semibold text-terracotta">Preparando vídeo...</span>
            <span id="ai-progress-timer" class="font-mono text-[11px] bg-terracotta-light text-terracotta font-bold px-2 py-0.5 rounded-md">0s</span>
          </div>
          <div class="w-full h-2 bg-sand rounded-full overflow-hidden">
            <div id="ai-progress-bar" class="h-full lumbre-gradient transition-all duration-500" style="width: 15%"></div>
          </div>
        </div>

        <button type="button" onclick="runAIImport()" id="btn-ai-import" class="w-full bg-terracotta hover:bg-terracotta-dark text-white text-xs font-semibold py-3 rounded-xl shadow-xs flex items-center justify-center gap-2 transition">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
          Sacar receta del vídeo
        </button>
      </div>

      <div class="border-t border-stone-200 pt-3">
        <p class="text-xs font-bold text-ink mb-2">2. Revisa la receta o crea una nueva</p>
        ${buildRecipeFormFieldsHTML(null)}
      </div>
    </div>

    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="submit" form="recipe-editor-form" id="btn-save-recipe" class="w-full bg-ink hover:bg-stone-800 text-white font-semibold py-3 rounded-xl text-sm shadow-sm transition active:scale-99">Guardar receta</button>
    </div>
  `);
};

window.updateMediaLabel = () => {
  const files = [...(document.getElementById('imp-media')?.files || [])];
  const lbl = document.getElementById('imp-media-label');
  if (!lbl) return;
  if (!files.length) lbl.textContent = 'Toca aquí para elegir un vídeo';
  else if (files.length === 1) lbl.textContent = files[0].name;
  else lbl.textContent = `${files.length} archivos seleccionados`;
};

window.openEditRecipeModal = (id) => {
  const r = state.recipes.find(x => x.id === id);
  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h2 class="font-editorial text-2xl font-semibold">Editar receta</h2>
      <button type="button" onclick="closeModal()" class="text-ink-muted text-xl w-8 h-8 flex items-center justify-center rounded-full hover:bg-sand">✕</button>
    </div>

    <div class="flex-1 overflow-y-auto px-5 py-4">
      ${buildRecipeFormFieldsHTML(r)}
    </div>

    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="submit" form="recipe-editor-form" id="btn-save-recipe" class="w-full bg-ink hover:bg-stone-800 text-white font-semibold py-3 rounded-xl text-sm shadow-sm transition active:scale-99">Guardar cambios</button>
    </div>
  `);
};

function renderIngRowHTML(i = {}) {
  return `
    <div class="bg-white p-2 rounded-xl border border-stone-200 space-y-1.5 ing-row">
      <div class="flex items-center gap-1.5 min-w-0">
        <input placeholder="Cant. (1/2)" type="text" value="${i.qty ?? ''}" class="w-20 bg-paper border border-stone-200 rounded-lg px-2 py-1.5 text-xs text-center font-semibold ing-qty shrink-0" />
        <select onchange="handleUnitSelectChange(this)" class="min-w-0 flex-1 bg-paper border border-stone-200 rounded-lg px-2 py-1.5 text-xs font-medium unit-select ing-unit">
          ${buildUnitOptionsHTML(i.unit || 'Unidades')}
        </select>
        <button type="button" onclick="this.closest('.ing-row').remove()" title="Eliminar ingrediente" class="w-8 h-8 rounded-lg bg-red-50 text-red-600 font-bold text-xs flex items-center justify-center shrink-0">✕</button>
      </div>
      <input placeholder="Nombre del ingrediente (ej: Tomate maduro)" autocapitalize="sentences" value="${capFirst(i.name || '')}" class="w-full bg-paper border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs ing-name" />
    </div>
  `;
}

function renderStepRowHTML(s = {}) {
  const posY = s.posY ?? 50;
  return `
    <div class="bg-white p-2.5 rounded-xl border border-stone-200 space-y-2 step-row">
      <div class="flex items-start gap-2">
        <textarea rows="1" autocapitalize="sentences" oninput="autoResizeTextarea(this)" placeholder="Describe el paso..." class="flex-1 text-xs leading-relaxed resize-none overflow-hidden focus:outline-none step-text">${capFirst(s.text || '')}</textarea>
        <button type="button" onclick="this.closest('.step-row').remove()" title="Eliminar paso" class="w-7 h-7 rounded-lg bg-red-50 text-red-600 font-bold text-xs flex items-center justify-center shrink-0">✕</button>
      </div>
      ${s.image ? `
        <div class="step-img-wrap space-y-1.5">
          <div class="w-full h-32 rounded-xl overflow-hidden border border-stone-200 bg-sand">
            <img src="${s.image}" style="object-position: 50% ${posY}%" class="w-full h-full object-cover step-img-preview" />
          </div>
          <div class="flex items-center gap-3">
            <button type="button" onclick="adjustStepCrop(this)" class="text-[11px] text-terracotta font-semibold">Ajustar encuadre</button>
            <button type="button" onclick="const r=this.closest('.step-row'); r.querySelector('.step-img-data').value=''; this.closest('.step-img-wrap').remove();" class="text-[11px] text-red-600 font-semibold">✕ Quitar foto</button>
          </div>
        </div>
      ` : ''}
      <input type="file" accept="image/*" onchange="handleStepFileChange(this)" class="text-[11px] step-file block" />
      <input type="hidden" class="step-img-data" value="${s.image || ''}" />
      <input type="hidden" class="step-img-pos" value="${posY}" />
    </div>
  `;
}

window.updateCatsDropdownSummary = () => {
  const checked = [...document.querySelectorAll('.f-cat-cb:checked')].map(cb => cb.value);
  const lbl = document.getElementById('f-cats-btn-label');
  if (lbl) lbl.textContent = checked.length ? checked.join(', ') : 'Seleccionar categorías...';
};

window.addNewCustomCategory = async () => {
  const input = document.getElementById('new-cat-input');
  const raw = (input?.value || '').trim();
  if (!raw) return;
  const clean = capFirst(raw);
  state.customCategories = [...new Set([...(state.customCategories || []), clean])];
  state.hiddenCategories = (state.hiddenCategories || []).filter(c => c.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'categories'), {
    custom: state.customCategories,
    hidden: state.hiddenCategories
  }).catch(() => {});
  populateFilterDropdowns();
  renderSettingsLists();

  const listEl = document.getElementById('f-cats-checkboxes');
  if (listEl && ![...listEl.querySelectorAll('.f-cat-cb')].some(cb => cb.value.toLowerCase() === clean.toLowerCase())) {
    listEl.insertAdjacentHTML('beforeend', `
      <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-paper text-xs cursor-pointer min-w-0">
        <input type="checkbox" value="${clean}" checked onchange="updateCatsDropdownSummary()" class="f-cat-cb accent-terracotta w-4 h-4 shrink-0" />
        <span class="truncate leading-tight">${clean}</span>
      </label>
    `);
  }
  input.value = '';
  updateCatsDropdownSummary();
};

window.updateTagsDropdownSummary = () => {
  const checked = [...document.querySelectorAll('.f-tag-cb:checked')].map(cb => cb.value);
  const lbl = document.getElementById('f-tags-btn-label');
  if (lbl) lbl.textContent = checked.length ? checked.join(', ') : 'Seleccionar etiquetas...';
};

window.addNewCustomTag = async () => {
  const input = document.getElementById('new-tag-input');
  const raw = (input?.value || '').trim();
  if (!raw) return;
  const clean = capFirst(raw);
  state.customTags = [...new Set([...(state.customTags || []), clean])];
  state.hiddenTags = (state.hiddenTags || []).filter(t => t.toLowerCase() !== clean.toLowerCase());
  await setDoc(doc(db, 'shared', 'tags'), {
    custom: state.customTags,
    hidden: state.hiddenTags
  }).catch(() => {});
  populateFilterDropdowns();
  renderSettingsLists();

  const listEl = document.getElementById('f-tags-checkboxes');
  if (listEl && ![...listEl.querySelectorAll('.f-tag-cb')].some(cb => cb.value.toLowerCase() === clean.toLowerCase())) {
    listEl.insertAdjacentHTML('beforeend', `
      <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-paper text-xs cursor-pointer min-w-0">
        <input type="checkbox" value="${clean}" checked onchange="updateTagsDropdownSummary()" class="f-tag-cb accent-terracotta w-4 h-4 shrink-0" />
        <span class="truncate leading-tight">${clean}</span>
      </label>
    `);
  }
  input.value = '';
  updateTagsDropdownSummary();
};

function buildRecipeFormFieldsHTML(r) {
  const ings = r?.ingredients || [{ qty: '', unit: 'Unidades', name: '' }];
  const steps = r?.steps || [{ text: '', image: '', posY: 50 }];
  const selectedCats = r ? getRecipeCategories(r) : ['Comida'];
  const selectedTags = (r?.tags || []).map(capFirst);
  const allTags = getAllTags();
  const allCats = getAllCategories();
  const totalMins = r?.prepTime ?? 25;
  const initHours = Math.floor(totalMins / 60);
  const initMins = totalMins % 60;
  const coverPosY = r?.coverPosY ?? 50;

  return `
    <form id="recipe-editor-form" onsubmit="saveRecipeForm(event, '${r?.id || ''}')" class="space-y-3 text-sm pb-2">
      <div>
        <label class="text-xs font-semibold block mb-1">Título de la receta *</label>
        <input id="f-title" required autocapitalize="sentences" value="${capFirst(r?.title || '')}" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2" />
      </div>

      <div>
        <label class="text-xs font-semibold block mb-1">Enlace del vídeo o blog (opcional)</label>
        <input id="f-source-url" type="url" placeholder="https://www.instagram.com/reel/..." value="${r?.sourceUrl || ''}" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs" />
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-xs font-semibold block mb-1">Tiempo (hh : mm)</label>
          <div class="flex items-center gap-1 bg-white border border-stone-200 rounded-xl px-2 py-1.5">
            <input id="f-hours" type="number" min="0" max="24" onchange="normalizeTimeInputs()" value="${String(initHours).padStart(2, '0')}" class="w-10 text-center text-xs font-semibold focus:outline-none" />
            <span class="text-[11px] font-bold text-ink-soft">h</span>
            <input id="f-mins" type="number" min="0" max="59" onchange="normalizeTimeInputs()" value="${String(initMins).padStart(2, '0')}" class="w-10 text-center text-xs font-semibold focus:outline-none" />
            <span class="text-[11px] font-bold text-ink-soft">m</span>
          </div>
        </div>
        <div>
          <label class="text-xs font-semibold block mb-1">Raciones</label>
          <input id="f-servings" type="number" min="1" value="${r?.servings || 2}" class="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-2 text-xs" />
        </div>
      </div>

      <div class="relative">
        <label class="text-xs font-semibold block mb-1">Categorías (puedes marcar varias, ej: Postre y Desayuno)</label>
        <button type="button" id="f-cats-btn" onclick="document.getElementById('f-cats-dropdown').classList.toggle('hidden')" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs text-left flex items-center justify-between">
          <span id="f-cats-btn-label" class="truncate text-ink">${selectedCats.length ? selectedCats.join(', ') : 'Seleccionar categorías...'}</span>
          <span class="text-ink-soft ml-2">▾</span>
        </button>
        <div id="f-cats-dropdown" class="hidden mt-1.5 bg-white border border-stone-200 rounded-2xl p-2.5 shadow-lg space-y-2">
          <div id="f-cats-checkboxes" class="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto">
            ${allCats.map(c => `
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-paper text-xs cursor-pointer min-w-0">
                <input type="checkbox" value="${c}" onchange="updateCatsDropdownSummary()" class="f-cat-cb accent-terracotta w-4 h-4 shrink-0" ${selectedCats.some(sc => sc.toLowerCase() === c.toLowerCase()) ? 'checked' : ''} />
                <span class="truncate leading-tight">${c}</span>
              </label>
            `).join('')}
          </div>
          <div class="flex gap-1.5 pt-1.5 border-t border-stone-100">
            <input id="new-cat-input" type="text" autocapitalize="sentences" placeholder="Nueva categoría..." class="min-w-0 flex-1 bg-paper border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none" />
            <button type="button" onclick="addNewCustomCategory()" class="bg-terracotta text-white text-xs font-semibold px-3 py-1.5 rounded-lg shrink-0">+ Añadir</button>
          </div>
        </div>
      </div>

      <div class="relative">
        <label class="text-xs font-semibold block mb-1">Etiquetas</label>
        <button type="button" id="f-tags-btn" onclick="document.getElementById('f-tags-dropdown').classList.toggle('hidden')" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs text-left flex items-center justify-between">
          <span id="f-tags-btn-label" class="truncate text-ink">${selectedTags.length ? selectedTags.join(', ') : 'Seleccionar etiquetas...'}</span>
          <span class="text-ink-soft ml-2">▾</span>
        </button>
        <div id="f-tags-dropdown" class="hidden mt-1.5 bg-white border border-stone-200 rounded-2xl p-2.5 shadow-lg space-y-2">
          <div id="f-tags-checkboxes" class="grid grid-cols-2 gap-1 max-h-44 overflow-y-auto">
            ${allTags.map(t => `
              <label class="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-paper text-xs cursor-pointer min-w-0">
                <input type="checkbox" value="${t}" onchange="updateTagsDropdownSummary()" class="f-tag-cb accent-terracotta w-4 h-4 shrink-0" ${selectedTags.some(st => st.toLowerCase() === t.toLowerCase()) ? 'checked' : ''} />
                <span class="truncate leading-tight">${t}</span>
              </label>
            `).join('')}
          </div>
          <div class="flex gap-1.5 pt-1.5 border-t border-stone-100">
            <input id="new-tag-input" type="text" autocapitalize="sentences" placeholder="Nueva etiqueta..." class="min-w-0 flex-1 bg-paper border border-stone-200 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none" />
            <button type="button" onclick="addNewCustomTag()" class="bg-terracotta text-white text-xs font-semibold px-3 py-1.5 rounded-lg shrink-0">+ Añadir</button>
          </div>
        </div>
      </div>

      <div>
        <label class="text-xs font-semibold block mb-1">Foto principal</label>
        <div id="f-cover-wrap" class="${r?.coverImage ? '' : 'hidden'} mb-2 space-y-1.5">
          <div class="w-full h-36 rounded-2xl overflow-hidden border border-stone-200 bg-sand">
            <img id="f-cover-preview" src="${r?.coverImage || ''}" style="object-position: 50% ${coverPosY}%" class="w-full h-full object-cover" />
          </div>
          <div class="flex items-center gap-4">
            <button type="button" onclick="adjustCoverCrop()" class="text-[11px] text-terracotta font-semibold">Ajustar encuadre</button>
            <button type="button" onclick="document.getElementById('f-cover-data').value=''; document.getElementById('f-cover-wrap').classList.add('hidden');" class="text-[11px] text-red-600 font-semibold">✕ Quitar foto principal</button>
          </div>
        </div>
        <input id="f-cover-file" type="file" accept="image/*" onchange="handleCoverFileChange(this)" class="text-xs" />
        <input id="f-cover-data" type="hidden" value="${r?.coverImage || ''}" />
        <input id="f-cover-pos" type="hidden" value="${coverPosY}" />
      </div>

      <div class="space-y-2">
        <div class="flex justify-between items-center">
          <label class="text-xs font-semibold">Ingredientes</label>
          <button type="button" onclick="addIngRow()" class="text-xs text-terracotta font-semibold">+ Añadir ingrediente</button>
        </div>
        <div id="f-ings-list" class="space-y-2">
          ${ings.map(i => renderIngRowHTML(i)).join('')}
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex justify-between items-center">
          <label class="text-xs font-semibold">Pasos y fotos del proceso</label>
          <button type="button" onclick="addStepRow()" class="text-xs text-terracotta font-semibold">+ Añadir paso</button>
        </div>
        <div id="f-steps-list" class="space-y-2">
          ${steps.map(s => renderStepRowHTML(s)).join('')}
        </div>
      </div>
    </form>
  `;
}

window.addIngRow = () => {
  document.getElementById('f-ings-list').insertAdjacentHTML('beforeend', renderIngRowHTML({ unit: 'Unidades' }));
};

window.addStepRow = () => {
  document.getElementById('f-steps-list').insertAdjacentHTML('beforeend', renderStepRowHTML({}));
};

window.saveRecipeForm = async (e, editId) => {
  e.preventDefault();
  if (isSavingRecipe) return;
  isSavingRecipe = true;

  const saveBtn = document.getElementById('btn-save-recipe');
  const prevBtnText = saveBtn ? saveBtn.textContent : 'Guardar receta';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Guardando...';
    saveBtn.classList.add('opacity-60', 'cursor-not-allowed');
  }

  try {
    normalizeTimeInputs();

    let coverImage = document.getElementById('f-cover-data').value;
    const coverPosY = parseInt(document.getElementById('f-cover-pos').value, 10) || 50;
    const coverFile = document.getElementById('f-cover-file').files[0];
    if (coverFile) coverImage = await compressImageFile(coverFile);

    const ingredients = [...document.querySelectorAll('.ing-row')].map(row => {
      const rawQty = row.querySelector('.ing-qty').value.trim();
      return {
        qty: rawQty || null,
        unit: capFirst(row.querySelector('.ing-unit').value.trim()),
        name: capFirst(row.querySelector('.ing-name').value.trim())
      };
    }).filter(i => i.name);

    const stepRows = [...document.querySelectorAll('.step-row')];
    const steps = [];
    for (const row of stepRows) {
      const text = capFirst(row.querySelector('.step-text').value.trim());
      let image = row.querySelector('.step-img-data').value;
      const posY = parseInt(row.querySelector('.step-img-pos')?.value, 10) || 50;
      const file = row.querySelector('.step-file').files[0];
      if (file) image = await compressImageFile(file);
      if (text || image) steps.push({ text, image, posY });
    }

    const categoriesPicked = [...document.querySelectorAll('.f-cat-cb:checked')].map(cb => capFirst(cb.value));
    const categories = categoriesPicked.length ? categoriesPicked : ['Varios'];
    const tags = [...document.querySelectorAll('.f-tag-cb:checked')].map(cb => capFirst(cb.value));
    const sourceUrl = (document.getElementById('f-source-url')?.value || '').trim();
    const hVal = Math.max(0, parseInt(document.getElementById('f-hours').value, 10) || 0);
    const mVal = Math.min(59, Math.max(0, parseInt(document.getElementById('f-mins').value, 10) || 0));
    const prepTime = (hVal * 60 + mVal) || 20;

    const payload = {
      title: capFirst(document.getElementById('f-title').value.trim()),
      sourceUrl,
      categories,
      category: categories[0],
      prepTime,
      servings: parseInt(document.getElementById('f-servings').value) || 2,
      tags,
      coverImage,
      coverPosY,
      ingredients,
      steps
    };

    if (editId) {
      const prev = state.recipes.find(x => x.id === editId);
      const changes = [];
      if (prev.title !== payload.title) changes.push({ field: 'Título', before: prev.title, after: payload.title });
      if (prev.servings !== payload.servings) changes.push({ field: 'Raciones', before: prev.servings, after: payload.servings });
      if (prev.prepTime !== payload.prepTime) changes.push({ field: 'Tiempo', before: formatDuration(prev.prepTime), after: formatDuration(payload.prepTime) });
      const prevCatsStr = getRecipeCategories(prev).join(', ');
      const nextCatsStr = categories.join(', ');
      if (prevCatsStr !== nextCatsStr) changes.push({ field: 'Categorías', before: prevCatsStr, after: nextCatsStr });
      if (JSON.stringify(prev.ingredients) !== JSON.stringify(payload.ingredients)) {
        changes.push({
          field: 'Ingredientes',
          before: (prev.ingredients || []).map(i => `${i.qty||''} ${i.unit||''} ${i.name}`).join(', '),
          after: payload.ingredients.map(i => `${i.qty||''} ${i.unit||''} ${i.name}`).join(', ')
        });
      }
      if (JSON.stringify(prev.steps.map(s=>s.text)) !== JSON.stringify(payload.steps.map(s=>s.text))) {
        changes.push({ field: 'Pasos', before: `${prev.steps.length} pasos`, after: `${payload.steps.length} pasos modificados` });
      }

      const history = [...(prev.history || [])];
      if (changes.length) {
        history.push({
          editedBy: state.user.displayName || state.user.email,
          at: Date.now(),
          changes
        });
      }
      await updateDoc(doc(db, 'recipes', editId), { ...payload, history });
      showToast('Receta actualizada y registrada en el historial');
    } else {
      await addDoc(collection(db, 'recipes'), {
        ...payload,
        notes: '',
        history: [],
        createdAt: Date.now(),
        createdBy: { name: state.user.displayName || state.user.email, email: state.user.email }
      });
      showToast('¡Receta guardada en Lumbre!');
    }
    closeModal();
  } catch (err) {
    showToast('Error al guardar la receta: ' + (err.message || 'inténtalo de nuevo'));
    isSavingRecipe = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = prevBtnText;
      saveBtn.classList.remove('opacity-60', 'cursor-not-allowed');
    }
  }
};

window.saveRecipeNotes = async (id) => {
  const notes = capFirst(document.getElementById('recipe-notes-box').value);
  await updateDoc(doc(db, 'recipes', id), { notes });
  showToast('Nota guardada');
};

window.deleteRecipe = async (id) => {
  if (!confirm('¿Seguro que quieres borrar esta receta?')) return;
  await deleteDoc(doc(db, 'recipes', id));
  switchTab('recipes');
  showToast('Receta eliminada');
};

window.extractVideoFrames = (file, count = 5) => new Promise((resolve, reject) => {
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  const url = URL.createObjectURL(file);
  video.src = url;

  video.onloadedmetadata = async () => {
    const duration = video.duration || 10;
    const canvas = document.createElement('canvas');
    const maxW = 640;
    const scale = Math.min(1, maxW / (video.videoWidth || 640));
    canvas.width = Math.round((video.videoWidth || 640) * scale);
    canvas.height = Math.round((video.videoHeight || 1138) * scale);
    const ctx = canvas.getContext('2d');
    const frames = [];

    try {
      for (let i = 0; i < count; i++) {
        const targetTime = Math.min(duration - 0.15, Math.max(0.1, (duration / (count + 1)) * (i + 1)));
        await new Promise((resSeek) => {
          video.currentTime = targetTime;
          video.onseeked = () => resSeek();
          setTimeout(resSeek, 900);
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/jpeg', 0.72).split(',')[1]);
      }
      URL.revokeObjectURL(url);
      resolve(frames);
    } catch (err) {
      URL.revokeObjectURL(url);
      reject(err);
    }
  };
  video.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error('No se pudo leer este formato de vídeo'));
  };
});

window.runAIImport = async () => {
  const mediaFiles = [...(document.getElementById('imp-media')?.files || [])];
  const btn = document.getElementById('btn-ai-import');
  const progBox = document.getElementById('ai-progress-box');
  const progText = document.getElementById('ai-progress-text');
  const progBar = document.getElementById('ai-progress-bar');
  const progTimer = document.getElementById('ai-progress-timer');

  if (!mediaFiles.length) return showToast('Selecciona primero un vídeo');
  if (!window.LUMBRE_GEMINI_KEY) return showToast('No se encontró la clave IA en Firestore');

  btn.disabled = true;
  progBox.classList.remove('hidden');
  let seconds = 0;
  progTimer.textContent = '0s';
  const timerIv = setInterval(() => {
    seconds++;
    progTimer.textContent = `${seconds}s`;
  }, 1000);

  try {
    const parts = [];
    let capturedFrames = [];

    for (let idx = 0; idx < mediaFiles.slice(0, 3).length; idx++) {
      const file = mediaFiles[idx];
      const isVideo = (file.type || '').startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(file.name);

      if (isVideo) {
        progText.textContent = 'Extrayendo escenas del vídeo...';
        progBar.style.width = '35%';
        const frames = await extractVideoFrames(file, 5);
        capturedFrames.push(...frames);
        frames.forEach(b64 => parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } }));
      } else {
        progText.textContent = 'Leyendo imagen...';
        progBar.style.width = '35%';
        const compressed = await compressImageFile(file);
        const b64 = compressed.split(',')[1];
        capturedFrames.push(b64);
        parts.push({ inline_data: { mime_type: 'image/jpeg', data: b64 } });
      }
    }

    progText.textContent = 'Analizando ingredientes y pasos...';
    progBar.style.width = '72%';

    const prompt = `Eres un chef y asistente de cocina experto. Analiza estas ${capturedFrames.length} capturas secuenciales (numeradas del 0 al ${capturedFrames.length - 1}) de un vídeo de receta y extrae la receta completa en español.
Usa exclusivamente estas unidades: Unidades, g, Cuchara, Cucharita, Vaso, Taza. Puedes usar fracciones como "1/2" si aplica.
Usa una o varias categorías de esta lista en "categories": ${getAllCategories().join(', ')}.
Usa exclusivamente etiquetas de esta lista: ${getAllTags().join(', ')}.
Para cada paso indica en "frameIndex" el número de captura (0 a ${capturedFrames.length - 1}) que mejor ilustra ese paso, y en "coverIndex" el número de captura del plato terminado.
Si solo se ven ingredientes escritos y no todos los pasos, deduce y redacta los pasos completos y lógicos.
Devuelve ÚNICAMENTE JSON puro (sin bloques markdown json) con esta estructura:
{"title":"","categories":["Comida"],"prepTime":25,"servings":2,"tags":["Carne"],"coverIndex":${Math.max(0, capturedFrames.length - 1)},"ingredients":[{"qty":"200","unit":"g","name":"Ingrediente"}],"steps":[{"text":"Paso 1","frameIndex":0}]}`;

    parts.push({ text: prompt });

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${window.LUMBRE_GEMINI_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts }] })
    });

    progBar.style.width = '95%';
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Error al analizar el vídeo');

    const raw = json.candidates[0].content.parts[0].text.replace(/```json|```/g, '').trim();
    const data = JSON.parse(raw);

    document.getElementById('f-title').value = capFirst(data.title || '');
    const aiCatsRaw = Array.isArray(data.categories) ? data.categories : (data.category ? [data.category] : []);
    const aiCats = aiCatsRaw.map(c => c.toLowerCase());
    document.querySelectorAll('.f-cat-cb').forEach(cb => {
      cb.checked = aiCats.includes(cb.value.toLowerCase());
    });
    updateCatsDropdownSummary();

    const totalMins = parseInt(data.prepTime, 10) || 25;
    document.getElementById('f-hours').value = String(Math.floor(totalMins / 60)).padStart(2, '0');
    document.getElementById('f-mins').value = String(totalMins % 60).padStart(2, '0');
    document.getElementById('f-servings').value = data.servings || 2;

    const aiTags = (data.tags || []).map(t => t.toLowerCase());
    document.querySelectorAll('.f-tag-cb').forEach(cb => {
      cb.checked = aiTags.includes(cb.value.toLowerCase());
    });
    updateTagsDropdownSummary();

    const coverIdx = typeof data.coverIndex === 'number' && capturedFrames[data.coverIndex]
      ? data.coverIndex
      : Math.max(0, capturedFrames.length - 1);
    if (capturedFrames[coverIdx]) {
      const coverDataUrl = 'data:image/jpeg;base64,' + capturedFrames[coverIdx];
      document.getElementById('f-cover-data').value = coverDataUrl;
      document.getElementById('f-cover-pos').value = 50;
      const prevImg = document.getElementById('f-cover-preview');
      prevImg.src = coverDataUrl;
      prevImg.style.objectPosition = '50% 50%';
      document.getElementById('f-cover-wrap').classList.remove('hidden');
    }

    document.getElementById('f-ings-list').innerHTML = (data.ingredients || []).map(i => renderIngRowHTML(i)).join('');

    document.getElementById('f-steps-list').innerHTML = (data.steps || []).map((s, idx) => {
      const fIdx = typeof s.frameIndex === 'number' && capturedFrames[s.frameIndex]
        ? s.frameIndex
        : Math.min(idx, capturedFrames.length - 1);
      const stepImg = capturedFrames[fIdx] ? 'data:image/jpeg;base64,' + capturedFrames[fIdx] : '';
      return renderStepRowHTML({ text: s.text, image: stepImg, posY: 50 });
    }).join('');

    document.querySelectorAll('#modal-content textarea').forEach(autoResizeTextarea);

    progBar.style.width = '100%';
    progText.textContent = `¡Listo en ${seconds}s!`;
    showToast('Receta extraída con fotos. Revisa y guarda');
  } catch (e) {
    progText.textContent = 'No se pudo completar';
    showToast('Error al leer el vídeo: ' + (e.message || 'inténtalo de nuevo'));
  } finally {
    clearInterval(timerIv);
    btn.disabled = false;
  }
};

// HOGAR / BÁSICOS RECURRENTES (SOLO NOMBRE, PASILLO Y SUPERMERCADO; EDITABLE)
window.renderEssentials = () => {
  const container = document.getElementById('essentials-list-container');
  if (!container) return;
  if (!state.essentials.length) {
    container.innerHTML = `<p class="text-center text-sm text-ink-muted py-10 bg-white rounded-2xl border border-stone-200/70">Aún no habéis guardado productos básicos del hogar. Añade arriba papel higiénico, jabones, detergente, etc.</p>`;
    return;
  }

  container.innerHTML = state.essentials.map((item, idx) => {
    const aisle = capFirst(item.aisle || 'General');
    const store = capFirst(item.store || 'General');
    return `
      <div class="bg-white p-3.5 rounded-2xl border border-stone-200/80 flex items-center justify-between gap-2 min-w-0">
        <div class="min-w-0 flex-1 space-y-1">
          <p class="text-sm font-semibold text-ink truncate">${capFirst(item.name)}</p>
          <div class="flex flex-wrap gap-1.5 text-[10px]">
            <span class="bg-sand text-ink-muted font-semibold px-2 py-0.5 rounded-md">${aisle}</span>
            <span class="bg-terracotta-light text-terracotta font-semibold px-2 py-0.5 rounded-md">${store}</span>
          </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" onclick="openEditEssentialModal(${idx})" title="Editar" class="w-8 h-8 rounded-xl text-ink-muted hover:text-ink hover:bg-sand flex items-center justify-center">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" onclick="deleteEssentialItem(${idx})" title="Eliminar" class="w-8 h-8 rounded-xl text-ink-soft hover:text-red-600 hover:bg-red-50 flex items-center justify-center">✕</button>
        </div>
      </div>
    `;
  }).join('');
};

window.addEssentialItem = async (e) => {
  e.preventDefault();
  const name = capFirst(document.getElementById('ess-name').value.trim());
  const aisle = capFirst(document.getElementById('ess-aisle').value || 'General');
  const store = capFirst(document.getElementById('ess-store').value || 'General');
  if (!name) return;
  const next = [...state.essentials, { name, aisle, store }];
  await setDoc(doc(db, 'shared', 'essentials'), { items: next });
  document.getElementById('ess-name').value = '';
  showToast(`"${name}" guardado en Hogar`);
};

window.openEditEssentialModal = (idx) => {
  const item = state.essentials[idx];
  if (!item) return;
  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">Editar artículo de Hogar</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>
    <form id="edit-ess-form" onsubmit="saveEditEssential(event, ${idx})" class="flex-1 overflow-y-auto px-5 py-4 space-y-3 text-sm">
      <div>
        <label class="text-xs font-semibold block mb-1">Nombre *</label>
        <input id="edit-ess-name" required autocapitalize="sentences" value="${capFirst(item.name || '')}" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-sm" />
      </div>
      <div>
        <label class="text-xs font-semibold block mb-1">Pasillo</label>
        <select id="edit-ess-aisle" onchange="handleAisleSelectChange(this)" class="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-semibold aisle-select">
          ${buildAisleOptionsHTML(item.aisle || 'General')}
        </select>
      </div>
      <div>
        <label class="text-xs font-semibold block mb-1">Supermercado</label>
        <select id="edit-ess-store" onchange="handleStoreSelectChange(this)" class="w-full bg-white border border-stone-200 rounded-xl px-2.5 py-2 text-xs font-semibold store-select">
          ${buildStoreOptionsHTML(item.store || 'General')}
        </select>
      </div>
    </form>
    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="submit" form="edit-ess-form" class="w-full bg-ink text-white font-semibold py-3 rounded-xl text-sm">Guardar cambios</button>
    </div>
  `);
};

window.saveEditEssential = async (e, idx) => {
  e.preventDefault();
  const next = [...state.essentials];
  next[idx] = {
    name: capFirst(document.getElementById('edit-ess-name').value.trim()),
    aisle: capFirst(document.getElementById('edit-ess-aisle').value || 'General'),
    store: capFirst(document.getElementById('edit-ess-store').value || 'General')
  };
  await setDoc(doc(db, 'shared', 'essentials'), { items: next });
  closeModal();
  showToast('Artículo actualizado');
};

window.deleteEssentialItem = async (idx) => {
  const next = [...state.essentials];
  next.splice(idx, 1);
  await setDoc(doc(db, 'shared', 'essentials'), { items: next });
};

window.clearEssentials = async () => {
  if (!state.essentials.length) return;
  if (!confirm('¿Vaciar todos los productos guardados en Hogar?')) return;
  await setDoc(doc(db, 'shared', 'essentials'), { items: [] });
  showToast('Catálogo de Hogar limpiado');
};

window.essentialsDraftList = [];
window.openEssentialsShopModal = () => {
  if (!state.essentials.length) return showToast('Añade primero productos en Hogar');
  window.essentialsDraftList = state.essentials.map(item => ({
    name: capFirst(item.name),
    qty: '1',
    unit: 'Unidades',
    aisle: capFirst(item.aisle || 'General'),
    store: capFirst(item.store || 'General')
  }));

  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">Básicos del hogar a comprar</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>
    <div class="flex-1 overflow-y-auto px-5 py-3 space-y-2">
      <p class="text-xs text-ink-muted mb-2">Marca lo que necesitéis reponer y pon ahora la cantidad y unidad:</p>
      ${window.essentialsDraftList.map((item, idx) => {
        const already = state.shopping.some(s => s.name.toLowerCase() === item.name.toLowerCase() && !s.checked);
        return `
          <div class="bg-white p-2.5 rounded-xl border border-stone-200 space-y-1.5 text-xs">
            <div class="flex items-center justify-between gap-2">
              <label class="flex items-center gap-2 font-semibold text-ink flex-1 truncate">
                <input type="checkbox" ${already ? '' : 'checked'} data-eidx="${idx}" class="ess-pick accent-sage w-4 h-4 shrink-0" />
                <span class="truncate">${item.name}</span>
              </label>
              ${already ? `<span class="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full shrink-0">Ya en lista</span>` : ''}
            </div>
            <div class="flex items-center gap-1.5 pl-6">
              <input type="text" value="${item.qty}" onchange="window.essentialsDraftList[${idx}].qty = this.value.trim() || '1'" class="w-16 bg-paper border border-stone-200 rounded-lg px-2 py-1 text-center font-semibold" />
              <select onchange="handleUnitSelectChange(this); window.essentialsDraftList[${idx}].unit = this.value" class="flex-1 bg-paper border border-stone-200 rounded-lg px-2 py-1 unit-select">
                ${buildUnitOptionsHTML(item.unit)}
              </select>
            </div>
            <div class="grid grid-cols-2 gap-1.5 pl-6 pt-1">
              <div>
                <label class="text-[9px] font-semibold uppercase tracking-wider text-ink-soft block mb-0.5">Pasillo</label>
                <select onchange="handleAisleSelectChange(this); window.essentialsDraftList[${idx}].aisle = this.value" class="w-full bg-paper border border-stone-200 rounded-lg px-2 py-1 text-[11px] font-medium aisle-select">
                  ${buildAisleOptionsHTML(item.aisle)}
                </select>
              </div>
              <div>
                <label class="text-[9px] font-semibold uppercase tracking-wider text-ink-soft block mb-0.5">Supermercado</label>
                <select onchange="handleStoreSelectChange(this); window.essentialsDraftList[${idx}].store = this.value" class="w-full bg-paper border border-stone-200 rounded-lg px-2 py-1 text-[11px] font-medium store-select">
                  ${buildStoreOptionsHTML(item.store)}
                </select>
              </div>
            </div>
          </div>
        `;
      }).join('')}
    </div>
    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="button" onclick="confirmEssentialsShop()" class="w-full bg-sage text-white font-semibold py-3 rounded-xl text-sm">Añadir seleccionados a la compra</button>
    </div>
  `);
};

window.confirmEssentialsShop = async () => {
  const picks = [...document.querySelectorAll('.ess-pick:checked')].map(el => parseInt(el.dataset.eidx));
  if (!picks.length) return showToast('Marca al menos un producto');
  let maxOrder = state.shopping.reduce((m, i) => Math.max(m, i.order || 0), 0);
  for (const idx of picks) {
    const item = window.essentialsDraftList[idx];
    const mem = getRememberedPrice(item.name);
    maxOrder++;
    await addDoc(collection(db, 'shopping'), {
      name: capFirst(item.name),
      brand: getRememberedBrand(item.name),
      qty: item.qty || '1',
      unit: capFirst(item.unit || 'Unidades'),
      aisle: capFirst(item.aisle || 'General'),
      store: capFirst(item.store || 'General'),
      price: mem.price,
      priceMode: mem.priceMode,
      onlyOnOffer: false,
      order: maxOrder,
      checked: false
    });
  }
  closeModal();
  switchTab('shopping');
  showToast(`${picks.length} básicos añadidos a la lista de la compra`);
};

function normalizeShoppingUnitAndQty(rawQty, rawUnit, ratio = 1) {
  const uLower = (rawUnit || '').toLowerCase().trim();
  if (uLower === 'g' || uLower === 'gr' || uLower === 'gramos') {
    const num = parseQty(rawQty);
    return { qty: num ? Math.round(num * ratio) : 100, unit: 'g' };
  }
  if (uLower === 'unidades' || uLower === 'unidad' || uLower === 'ud') {
    return { qty: formatQty(rawQty, ratio) || '1', unit: 'Unidades' };
  }
  return { qty: '1', unit: 'Unidades' };
}

function getRememberedPrice(name) {
  const key = name.toLowerCase().trim().replace(/\./g, '_');
  return state.priceMemory?.[key] || { price: 0, priceMode: 'ud' };
}

window.singleShopDraft = [];
window.openSendToShopModal = (recipeId) => {
  const r = state.recipes.find(x => x.id === recipeId);
  const ratio = (state.scaleServings || r.servings || 2) / (r.servings || 2);
  window.singleShopDraft = (r.ingredients || []).map(ing => {
    const norm = normalizeShoppingUnitAndQty(ing.qty, ing.unit, ratio);
    return { name: capFirst(ing.name), qty: norm.qty, unit: norm.unit, aisle: 'General', store: 'General' };
  });

  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">¿Qué añadimos a la compra?</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>
    <div class="flex-1 overflow-y-auto px-5 py-3 space-y-2">
      <p class="text-xs text-ink-muted mb-2">Por defecto en Unidades (puedes cambiarlo a gramos u otra medida):</p>
      ${window.singleShopDraft.map((item, idx) => {
        const already = state.shopping.some(s => s.name.toLowerCase() === item.name.toLowerCase() && !s.checked);
        return `
          <div class="bg-white p-2.5 rounded-xl border border-stone-200 space-y-1.5 text-xs">
            <div class="flex items-center justify-between gap-2">
              <label class="flex items-center gap-2 font-semibold text-ink flex-1 truncate">
                <input type="checkbox" checked data-idx="${idx}" class="shop-pick accent-sage w-4 h-4 shrink-0" />
                <span class="truncate">${item.name}</span>
              </label>
              ${already ? `<span class="text-[10px] bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full shrink-0">Ya en lista</span>` : ''}
            </div>
            <div class="flex items-center gap-1.5 pl-6">
              <input type="text" value="${item.qty}" onchange="window.singleShopDraft[${idx}].qty = this.value.trim() || '1'" class="w-16 bg-paper border border-stone-200 rounded-lg px-2 py-1 text-center font-semibold" />
              <select onchange="handleUnitSelectChange(this); window.singleShopDraft[${idx}].unit = this.value" class="flex-1 bg-paper border border-stone-200 rounded-lg px-2 py-1 unit-select">
                ${buildUnitOptionsHTML(item.unit)}
              </select>
            </div>
          </div>
        `;
      }).join('')}
    </div>
    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="button" onclick="confirmSendToShop()" class="w-full bg-sage text-white font-semibold py-3 rounded-xl text-sm">Añadir seleccionados</button>
    </div>
  `);
};

window.confirmSendToShop = async () => {
  const picks = [...document.querySelectorAll('.shop-pick:checked')].map(el => parseInt(el.dataset.idx));
  let maxOrder = state.shopping.reduce((m, i) => Math.max(m, i.order || 0), 0);
  for (const idx of picks) {
    const item = window.singleShopDraft[idx];
    const mem = getRememberedPrice(item.name);
    maxOrder++;
    await addDoc(collection(db, 'shopping'), {
      name: capFirst(item.name),
      brand: getRememberedBrand(item.name),
      qty: item.qty || '1',
      unit: capFirst(item.unit || 'Unidades'),
      aisle: capFirst(item.aisle || 'General'),
      store: capFirst(item.store || 'General'),
      price: mem.price,
      priceMode: mem.priceMode,
      onlyOnOffer: false,
      order: maxOrder,
      checked: false
    });
  }
  closeModal();
  showToast(`${picks.length} productos añadidos a la compra`);
};

// LISTA DE LA COMPRA (ORDENABLE, EDITABLE Y SEPARADA POR SUPERMERCADO SI HAY > 1)
function sortShoppingItems(items, mode) {
  const arr = [...items];
  if (mode === 'az') {
    arr.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (mode === 'za') {
    arr.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
  } else if (mode === 'aisle') {
    arr.sort((a, b) => {
      const aAisle = capFirst(a.aisle || 'General');
      const bAisle = capFirst(b.aisle || 'General');
      const cmp = aAisle.localeCompare(bAisle);
      return cmp !== 0 ? cmp : (a.name || '').localeCompare(b.name || '');
    });
  } else {
    arr.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || (a.name || '').localeCompare(b.name || ''));
  }
  return arr;
}

function renderShoppingItemCard(item, idx, groupItems, sortMode) {
  const isManual = sortMode === 'manual';
  const aisle = capFirst(item.aisle || 'General');
  const store = capFirst(item.store || 'General');
  const brand = capFirst(item.brand || getRememberedBrand(item.name) || '');
  const onlyOffer = !!item.onlyOnOffer;
  return `
    <div class="bg-white p-3.5 rounded-2xl border border-stone-200/80 space-y-2.5 ${item.checked ? 'opacity-60' : ''}">
      <div class="flex items-center justify-between gap-2 min-w-0">
        <label class="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
          <input type="checkbox" ${item.checked ? 'checked' : ''} onchange="toggleShopItem('${item.id}', ${!item.checked})" class="w-5 h-5 accent-sage shrink-0" />
          <div class="min-w-0">
            <div class="flex items-baseline gap-1.5 flex-wrap">
              <span class="text-sm font-semibold truncate ${item.checked ? 'line-through' : ''}">${capFirst(item.name)}</span>
              ${brand ? `<span class="text-[11px] font-medium text-ink-muted">(${brand})</span>` : ''}
            </div>
            <div class="flex flex-wrap gap-1 mt-0.5 text-[10px]">
              <span class="bg-sand text-ink-muted font-semibold px-1.5 py-0.5 rounded">${aisle}</span>
              ${store !== 'General' ? `<span class="bg-terracotta-light text-terracotta font-semibold px-1.5 py-0.5 rounded">${store}</span>` : ''}
              ${onlyOffer ? `<span class="bg-amber-100 text-amber-800 font-semibold px-1.5 py-0.5 rounded">Solo si oferta</span>` : ''}
            </div>
          </div>
        </label>
        <div class="flex items-center gap-0.5 shrink-0">
          ${isManual && idx > 0 ? `<button type="button" onclick="moveShoppingItem('${item.id}', '${groupItems[idx-1].id}')" title="Subir" class="w-7 h-7 rounded-lg text-ink-muted hover:bg-sand text-xs flex items-center justify-center">▲</button>` : ''}
          ${isManual && idx < groupItems.length - 1 ? `<button type="button" onclick="moveShoppingItem('${item.id}', '${groupItems[idx+1].id}')" title="Bajar" class="w-7 h-7 rounded-lg text-ink-muted hover:bg-sand text-xs flex items-center justify-center">▼</button>` : ''}
          <button type="button" onclick="openEditShopItemModal('${item.id}')" title="Editar producto" class="w-7 h-7 rounded-lg text-ink-muted hover:text-ink hover:bg-sand flex items-center justify-center">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
          </button>
          <button type="button" onclick="deleteShopItem('${item.id}')" title="Borrar" class="w-7 h-7 rounded-lg text-ink-soft hover:text-red-600 hover:bg-red-50 flex items-center justify-center">✕</button>
        </div>
      </div>

      <div class="flex items-center gap-1.5 pl-7 min-w-0">
        <input type="text" value="${item.qty ?? 1}" onchange="updateShopQty('${item.id}', this.value)" class="w-14 bg-paper border border-stone-200 rounded-lg px-1.5 py-1 text-xs text-center font-semibold shrink-0" />
        <select onchange="handleUnitSelectChange(this); updateShopUnit('${item.id}', this.value)" class="min-w-0 flex-1 bg-paper border border-stone-200 rounded-lg px-1.5 py-1 text-xs font-medium unit-select">
          ${buildUnitOptionsHTML(item.unit || 'Unidades')}
        </select>
        <input type="number" step="0.05" value="${item.price ?? 0}" onchange="updateShopPrice('${item.id}', '${item.name.replace(/'/g, "\\'")}', this.value, '${item.priceMode || 'ud'}')" class="w-16 bg-paper border border-stone-200 rounded-lg px-1.5 py-1 text-xs text-right font-semibold shrink-0" />
        <button onclick="toggleShopPriceMode('${item.id}', '${item.name.replace(/'/g, "\\'")}', ${item.price ?? 0}, '${item.priceMode || 'ud'}')" class="text-[11px] font-semibold bg-sand px-2 py-1 rounded-lg shrink-0">€/${item.priceMode || 'ud'}</button>
      </div>
    </div>
  `;
}

window.renderShopping = () => {
  const pendingCount = state.shopping.filter(i => !i.checked).length;
  ['cart-badge-desk', 'cart-badge-mob'].forEach(id => {
    const b = document.getElementById(id);
    b.textContent = pendingCount;
    b.classList.toggle('hidden', pendingCount === 0);
  });

  const sortSel = document.getElementById('shop-sort-select');
  if (sortSel) sortSel.value = state.shoppingSort || 'manual';

  let total = 0, inCart = 0;
  state.shopping.forEach(item => {
    const qty = parseQty(item.qty) || 1;
    const price = parseFloat(item.price) || 0;
    const uLower = (item.unit || '').toLowerCase();
    const subtotal = item.priceMode === 'kg'
      ? (['g', 'gr', 'ml'].includes(uLower) ? (qty / 1000) * price : qty * price)
      : qty * price;
    total += subtotal;
    if (item.checked) inCart += subtotal;
  });

  document.getElementById('shop-total').textContent = total.toFixed(2).replace('.', ',') + ' €';
  document.getElementById('shop-in-cart').textContent = inCart.toFixed(2).replace('.', ',') + ' €';
  document.getElementById('shop-remaining').textContent = (total - inCart).toFixed(2).replace('.', ',') + ' €';

  const container = document.getElementById('shopping-list-container');
  if (!state.shopping.length) {
    container.innerHTML = `<p class="text-center text-sm text-ink-muted py-10 bg-white rounded-2xl border border-stone-200/70">Tu lista de la compra está vacía.</p>`;
    return;
  }

  const sortMode = state.shoppingSort || 'manual';

  // Agrupar por supermercado; si hay más de 1 supermercado distinto, mostrar secciones separadas automáticamente
  const storeGroups = {};
  state.shopping.forEach(item => {
    const s = capFirst(item.store || 'General');
    if (!storeGroups[s]) storeGroups[s] = [];
    storeGroups[s].push(item);
  });
  const storeNames = Object.keys(storeGroups).sort((a, b) => a.localeCompare(b));

  if (storeNames.length > 1) {
    container.innerHTML = storeNames.map(storeName => {
      const sortedGroup = sortShoppingItems(storeGroups[storeName], sortMode);
      return `
        <div class="space-y-2.5">
          <div class="flex items-center justify-between px-1 pt-2">
            <h3 class="font-editorial text-lg font-semibold text-terracotta flex items-center gap-1.5">
              <span>${storeName}</span>
            </h3>
            <span class="text-[11px] font-semibold text-ink-soft">${sortedGroup.length} ${sortedGroup.length === 1 ? 'artículo' : 'artículos'}</span>
          </div>
          <div class="space-y-2.5">
            ${sortedGroup.map((item, idx) => renderShoppingItemCard(item, idx, sortedGroup, sortMode)).join('')}
          </div>
        </div>
      `;
    }).join('');
  } else {
    const sorted = sortShoppingItems(state.shopping, sortMode);
    container.innerHTML = sorted.map((item, idx) => renderShoppingItemCard(item, idx, sorted, sortMode)).join('');
  }
};

window.moveShoppingItem = async (idA, idB) => {
  const sorted = sortShoppingItems(state.shopping, 'manual');
  // Asegurar índices secuenciales claros antes de intercambiar
  const updates = {};
  sorted.forEach((it, idx) => { updates[it.id] = idx; });
  const ordA = updates[idA];
  const ordB = updates[idB];
  if (ordA === undefined || ordB === undefined) return;
  await Promise.all([
    updateDoc(doc(db, 'shopping', idA), { order: ordB }),
    updateDoc(doc(db, 'shopping', idB), { order: ordA })
  ]);
};

window.openEditShopItemModal = (id) => {
  const item = state.shopping.find(i => i.id === id);
  if (!item) return;
  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">Editar producto</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>
    <form id="edit-shop-form" onsubmit="saveEditShopItem(event, '${item.id}')" class="flex-1 overflow-y-auto px-5 py-4 space-y-3 text-sm">
      <div>
        <label class="text-xs font-semibold block mb-1">Nombre *</label>
        <input id="edit-shop-name" required autocapitalize="sentences" value="${capFirst(item.name || '')}" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-sm" />
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-xs font-semibold block mb-1">Cantidad</label>
          <input id="edit-shop-qty" type="text" value="${item.qty ?? 1}" class="w-full bg-white border border-stone-200 rounded-xl px-3 py-2 text-xs text-center font-semibold" />
        </div>
        <div>
          <label class="text-xs font-semibold block mb-1">Unidad</label>
          <select id="edit-shop-unit" onchange="handleUnitSelectChange(this)" class="w-full bg-white border border-stone-200 rounded-xl px-2 py-2 text-xs font-semibold unit-select">
            ${buildUnitOptionsHTML(item.unit || 'Unidades')}
          </select>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="text-xs font-semibold block mb-1">Pasillo</label>
          <select id="edit-shop-aisle" onchange="handleAisleSelectChange(this)" class="w-full bg-white border border-stone-200 rounded-xl px-2 py-2 text-xs font-semibold aisle-select">
            ${buildAisleOptionsHTML(item.aisle || 'General')}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold block mb-1">Supermercado</label>
          <select id="edit-shop-store" onchange="handleStoreSelectChange(this)" class="w-full bg-white border border-stone-200 rounded-xl px-2 py-2 text-xs font-semibold store-select">
            ${buildStoreOptionsHTML(item.store || 'General')}
          </select>
        </div>
      </div>
    </form>
    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="submit" form="edit-shop-form" class="w-full bg-ink text-white font-semibold py-3 rounded-xl text-sm">Guardar cambios</button>
    </div>
  `);
};

window.saveEditShopItem = async (e, id) => {
  e.preventDefault();
  await updateDoc(doc(db, 'shopping', id), {
    name: capFirst(document.getElementById('edit-shop-name').value.trim()),
    qty: document.getElementById('edit-shop-qty').value.trim() || '1',
    unit: capFirst(document.getElementById('edit-shop-unit').value || 'Unidades'),
    aisle: capFirst(document.getElementById('edit-shop-aisle').value || 'General'),
    store: capFirst(document.getElementById('edit-shop-store').value || 'General')
  });
  closeModal();
  showToast('Producto actualizado');
};

window.addManualShoppingItem = async (e) => {
  e.preventDefault();
  const name = capFirst(document.getElementById('manual-shop-name').value.trim());
  const qty = document.getElementById('manual-shop-qty').value.trim() || '1';
  const unit = capFirst(document.getElementById('manual-shop-unit').value || 'Unidades');
  const aisle = capFirst(document.getElementById('manual-shop-aisle').value || 'General');
  const store = capFirst(document.getElementById('manual-shop-store').value || 'General');
  const mem = getRememberedPrice(name);
  const maxOrder = state.shopping.reduce((m, i) => Math.max(m, i.order || 0), 0);
  await addDoc(collection(db, 'shopping'), {
    name,
    brand: getRememberedBrand(name),
    qty, unit, aisle, store,
    price: mem.price,
    priceMode: mem.priceMode,
    onlyOnOffer: false,
    order: maxOrder + 1,
    checked: false
  });
  document.getElementById('manual-shop-name').value = '';
  document.getElementById('manual-shop-qty').value = '';
};

window.toggleShopItem = (id, checked) => updateDoc(doc(db, 'shopping', id), { checked });
window.toggleShopOffer = (id, onlyOnOffer) => updateDoc(doc(db, 'shopping', id), { onlyOnOffer: !!onlyOnOffer });
window.updateShopQty = (id, qtyVal) => updateDoc(doc(db, 'shopping', id), { qty: qtyVal.trim() || '1' });
window.updateShopUnit = (id, unitVal) => {
  if (unitVal === '__NEW__') return;
  updateDoc(doc(db, 'shopping', id), { unit: capFirst(unitVal) });
};

window.updateShopPrice = async (id, name, priceVal, mode) => {
  const price = parseFloat(priceVal) || 0;
  await updateDoc(doc(db, 'shopping', id), { price });
  const key = name.toLowerCase().trim().replace(/\./g, '_');
  await setDoc(doc(db, 'shared', 'priceMemory'), { [key]: { price, priceMode: mode || 'ud' } }, { merge: true }).catch(() => {});
};

window.toggleShopPriceMode = async (id, name, price, currentMode) => {
  const nextMode = currentMode === 'ud' ? 'kg' : 'ud';
  await updateDoc(doc(db, 'shopping', id), { priceMode: nextMode });
  const key = name.toLowerCase().trim().replace(/\./g, '_');
  await setDoc(doc(db, 'shared', 'priceMemory'), { [key]: { price: parseFloat(price) || 0, priceMode: nextMode } }, { merge: true }).catch(() => {});
};

window.deleteShopItem = (id) => deleteDoc(doc(db, 'shopping', id));
window.clearCheckedShopping = async () => {
  const checkedItems = state.shopping.filter(i => i.checked);
  if (!checkedItems.length) return showToast('No hay productos tachados');
  for (const item of checkedItems) {
    await deleteDoc(doc(db, 'shopping', item.id));
  }
  showToast('Productos tachados eliminados');
};

window.clearAllShopping = async () => {
  if (!state.shopping.length) return showToast('La lista ya está vacía');
  if (!confirm('¿Borrar TODOS los productos de la lista de la compra?')) return;
  for (const item of [...state.shopping]) {
    await deleteDoc(doc(db, 'shopping', item.id));
  }
  showToast('Lista de la compra vaciada');
};

// MENÚ SEMANAL
function normalizeSlotEntries(rawVal) {
  let rawList = [];
  if (Array.isArray(rawVal)) rawList = rawVal;
  else if (typeof rawVal === 'string') rawList = [{ recipeId: rawVal, for: 'both' }];
  else if (rawVal && rawVal.recipeId) rawList = [{ recipeId: rawVal.recipeId, for: rawVal.for || 'both' }];

  if (recipesLoadedOnce) {
    return rawList.filter(e => e && e.recipeId && state.recipes.some(r => r.id === e.recipeId));
  }
  return rawList.filter(e => e && e.recipeId);
}

function formatAssigneeLabel(forEmail, people) {
  if (!forEmail || forEmail === 'both') return 'Ambos';
  if (forEmail === people.myEmail) return people.myName;
  if (forEmail === people.partnerEmail) return people.partnerName;
  const safeKey = forEmail.replace(/\./g, '_');
  return capFirst(state.members?.[safeKey]?.name || forEmail.split('@')[0]);
}

window.renderPlanner = () => {
  const daysContainer = document.getElementById('planner-days');
  if (!daysContainer) return;
  const people = getPeopleInfo();

  daysContainer.innerHTML = DAYS.map(day => {
    const daySlots = state.planner.days?.[day] || {};
    return `
      <div class="bg-white p-4 rounded-2xl border border-stone-200/80 space-y-2.5">
        <h3 class="font-editorial text-lg font-semibold text-ink border-b border-stone-100 pb-1.5">${day}</h3>
        <div class="space-y-2 text-xs">
          ${MEAL_SLOTS.map(slot => {
            const entries = normalizeSlotEntries(daySlots[slot.key]);
            const hasBoth = entries.some(e => e.for === 'both');
            const hasMe = entries.some(e => e.for === people.myEmail);
            const hasPartner = entries.some(e => e.for === people.partnerEmail);
            const canAddMore = !hasBoth && !(hasMe && hasPartner);

            let addBtnText = '+ Asignar';
            let defaultTarget = 'both';
            if (entries.length === 1 && hasMe) {
              addBtnText = `+ Añadir para ${people.partnerName}`;
              defaultTarget = people.partnerEmail;
            } else if (entries.length === 1 && hasPartner) {
              addBtnText = `+ Añadir para ${people.myName}`;
              defaultTarget = people.myEmail;
            }

            return `
              <div class="bg-paper px-3 py-2.5 rounded-xl space-y-2 relative">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-ink-muted font-semibold inline-flex items-center gap-1.5">
                    ${slot.icon}
                    ${slot.label}
                  </span>
                  ${canAddMore ? `
                    <button type="button" onclick="openSlotPicker('${day}','${slot.key}','${defaultTarget}')" class="relative z-10 text-xs bg-white border border-orange-200 text-terracotta font-semibold px-2.5 py-1 rounded-lg hover:bg-terracotta-light active:scale-95 transition">${addBtnText}</button>
                  ` : ''}
                </div>
                ${entries.map((entry, idx) => {
                  const rec = state.recipes.find(r => r.id === entry.recipeId);
                  if (!rec) return '';
                  return `
                    <div class="flex items-center justify-between gap-2 bg-white px-2.5 py-2 rounded-lg border border-stone-200/70">
                      <span class="font-semibold text-ink truncate cursor-pointer hover:underline" onclick="openRecipeDetail('${rec.id}')">${capFirst(rec.title)}</span>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full ${entry.for === 'both' ? 'bg-terracotta-light text-terracotta' : 'bg-sage-light text-sage'}">${formatAssigneeLabel(entry.for, people)}</span>
                        <button type="button" onclick="removePlannerEntry('${day}','${slot.key}',${idx})" class="w-5 h-5 rounded-md text-stone-400 hover:text-red-600 flex items-center justify-center">✕</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }).join('');
};

window.pickerAssignee = 'both';
window.pickerShowAll = false;
window.pickerContext = { day: '', mealKey: '', slotLabel: '' };

window.renderSlotPickerList = () => {
  const listEl = document.getElementById('slot-picker-list');
  if (!listEl) return;
  const { day, mealKey, slotLabel } = window.pickerContext;
  const queryText = (document.getElementById('slot-picker-search')?.value || '').toLowerCase().trim();

  const matching = state.recipes.filter(r => {
    const inCategory = window.pickerShowAll || recipeMatchesMealSlot(r, slotLabel);
    if (!inCategory) return false;
    if (queryText) {
      const hay = (r.title + ' ' + getRecipeCategories(r).join(' ') + ' ' + (r.tags || []).join(' ')).toLowerCase();
      return hay.includes(queryText);
    }
    return true;
  });

  if (!matching.length) {
    listEl.innerHTML = `
      <div class="text-center py-6 px-3 bg-white rounded-xl border border-stone-200/70 space-y-2">
        <p class="text-xs text-ink-muted">${queryText ? 'No hay recetas que coincidan con tu búsqueda.' : `Aún no tienes recetas con la categoría "${slotLabel}".`}</p>
        ${!window.pickerShowAll ? `<button type="button" onclick="toggleSlotPickerShowAll()" class="text-xs font-semibold text-terracotta hover:underline">Ver todas las recetas</button>` : ''}
      </div>
    `;
    return;
  }

  listEl.innerHTML = matching.map(r => `
    <button type="button" onclick="addPlannerEntry('${day}','${mealKey}','${r.id}', window.pickerAssignee)" class="w-full text-left p-3 rounded-xl bg-white border border-stone-200 hover:border-terracotta flex justify-between items-center gap-2 transition">
      <span class="font-semibold text-sm truncate">${capFirst(r.title)}</span>
      <span class="text-[11px] text-ink-muted shrink-0 truncate max-w-[45%]">${getRecipeCategories(r).join(', ')}</span>
    </button>
  `).join('');
};

window.toggleSlotPickerShowAll = () => {
  window.pickerShowAll = !window.pickerShowAll;
  const btn = document.getElementById('btn-toggle-picker-all');
  if (btn) {
    btn.textContent = window.pickerShowAll ? `Solo ${window.pickerContext.slotLabel}` : 'Ver todas';
  }
  renderSlotPickerList();
};

window.openSlotPicker = (day, mealKey, defaultAssignee = 'both') => {
  const people = getPeopleInfo();
  const daySlots = state.planner.days?.[day] || {};
  const entries = normalizeSlotEntries(daySlots[mealKey]);
  const hasMe = entries.some(e => e.for === people.myEmail);
  const hasPartner = entries.some(e => e.for === people.partnerEmail);
  const slotLabel = MEAL_SLOTS.find(m => m.key === mealKey)?.label || '';

  window.pickerAssignee = defaultAssignee;
  window.pickerShowAll = false;
  window.pickerContext = { day, mealKey, slotLabel };

  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">${day} · ${slotLabel}</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>

    <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
      <div class="bg-sand/70 p-3.5 rounded-2xl space-y-2">
        <span class="text-xs font-bold text-ink block">1. Elige para quién es:</span>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2" id="assignee-selector">
          ${entries.length === 0 ? `<button type="button" onclick="selectPickerAssignee('both', this)" class="assignee-opt ${defaultAssignee==='both'?'bg-terracotta text-white shadow-xs':'bg-white border border-stone-200 text-ink'} text-xs font-semibold py-2.5 px-3 rounded-xl transition">Para ambos</button>` : ''}
          ${!hasMe ? `<button type="button" onclick="selectPickerAssignee('${people.myEmail}', this)" class="assignee-opt ${defaultAssignee===people.myEmail?'bg-terracotta text-white shadow-xs':'bg-white border border-stone-200 text-ink'} text-xs font-semibold py-2.5 px-3 rounded-xl transition">Solo ${people.myName}</button>` : ''}
          ${!hasPartner ? `<button type="button" onclick="selectPickerAssignee('${people.partnerEmail}', this)" class="assignee-opt ${defaultAssignee===people.partnerEmail?'bg-terracotta text-white shadow-xs':'bg-white border border-stone-200 text-ink'} text-xs font-semibold py-2.5 px-3 rounded-xl transition">Solo ${people.partnerName}</button>` : ''}
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold text-ink">2. Elige receta (${slotLabel}):</span>
          <button type="button" id="btn-toggle-picker-all" onclick="toggleSlotPickerShowAll()" class="text-[11px] font-semibold text-terracotta hover:underline">Ver todas</button>
        </div>
        <div class="relative">
          <input id="slot-picker-search" type="text" oninput="renderSlotPickerList()" placeholder="Buscar receta por nombre, categoría o etiqueta..." class="w-full bg-white border border-stone-200 rounded-xl pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-terracotta" />
          <span class="absolute left-3 top-2 text-ink-soft">
            <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          </span>
        </div>
        <div id="slot-picker-list" class="space-y-2 pt-1"></div>
      </div>
    </div>
  `);

  renderSlotPickerList();
};

window.selectPickerAssignee = (val, btn) => {
  window.pickerAssignee = val;
  document.querySelectorAll('.assignee-opt').forEach(b => {
    b.className = 'assignee-opt bg-white border border-stone-200 text-ink text-xs font-semibold py-2.5 px-3 rounded-xl transition';
  });
  btn.className = 'assignee-opt bg-terracotta text-white shadow-xs text-xs font-semibold py-2.5 px-3 rounded-xl transition';
};

window.addPlannerEntry = async (day, mealKey, recipeId, assignedFor) => {
  const nextDays = { ...(state.planner.days || {}) };
  const dayObj = { ...(nextDays[day] || {}) };
  const current = normalizeSlotEntries(dayObj[mealKey]);
  if (assignedFor === 'both') {
    dayObj[mealKey] = [{ recipeId, for: 'both' }];
  } else {
    const filtered = current.filter(e => e.for !== 'both' && e.for !== assignedFor);
    filtered.push({ recipeId, for: assignedFor });
    dayObj[mealKey] = filtered;
  }
  nextDays[day] = dayObj;
  await setDoc(doc(db, 'shared', 'weeklyPlanner'), { days: nextDays });
  closeModal();
};

window.removePlannerEntry = async (day, mealKey, idx) => {
  const nextDays = { ...(state.planner.days || {}) };
  const dayObj = { ...(nextDays[day] || {}) };
  const current = normalizeSlotEntries(dayObj[mealKey]);
  current.splice(idx, 1);
  if (current.length) dayObj[mealKey] = current;
  else delete dayObj[mealKey];
  nextDays[day] = dayObj;
  await setDoc(doc(db, 'shared', 'weeklyPlanner'), { days: nextDays });
};

window.clearWeekPlan = async () => {
  await setDoc(doc(db, 'shared', 'weeklyPlanner'), { days: {} });
  showToast('Menú semanal reiniciado');
};

// COMPRA SEMANAL
window.weeklyDraftList = [];
window.openWeeklyShopModal = () => {
  const entries = [];
  Object.values(state.planner.days || {}).forEach(dayObj => {
    Object.values(dayObj || {}).forEach(val => {
      normalizeSlotEntries(val).forEach(e => entries.push(e));
    });
  });

  const grouped = {};
  entries.forEach(entry => {
    const r = state.recipes.find(x => x.id === entry.recipeId);
    if (!r) return;
    const peopleFactor = entry.for === 'both' ? 1 : 0.5;
    (r.ingredients || []).forEach(ing => {
      const norm = normalizeShoppingUnitAndQty(ing.qty, ing.unit, peopleFactor);
      const key = `${ing.name.toLowerCase().trim()}__${norm.unit.toLowerCase()}`;
      if (!grouped[key]) grouped[key] = { name: capFirst(ing.name), numQty: 0, unit: norm.unit };
      grouped[key].numQty += (parseQty(norm.qty) || 1);
    });
  });

  window.weeklyDraftList = Object.values(grouped).map(item => ({
    name: item.name,
    qty: formatQty(item.numQty, 1) || '1',
    unit: item.unit,
    aisle: 'General',
    store: 'General'
  }));

  if (!window.weeklyDraftList.length) return showToast('Añade primero recetas al menú semanal');

  openModal(`
    <div class="flex items-center justify-between px-5 pt-5 pb-3 border-b border-stone-200/70 shrink-0">
      <h3 class="font-editorial text-xl font-semibold">Compra de toda la semana</h3>
      <button type="button" onclick="closeModal()" class="text-xl text-ink-muted w-8 h-8 flex items-center justify-center">✕</button>
    </div>
    <div class="flex-1 overflow-y-auto px-5 py-3 space-y-2">
      <p class="text-xs text-ink-muted mb-2">De base en Unidades (puedes cambiar cantidad o medida antes de enviar):</p>
      ${window.weeklyDraftList.map((item, idx) => `
        <div class="bg-white p-2.5 rounded-xl border border-stone-200 space-y-1.5 text-xs">
          <label class="flex items-center gap-2 font-semibold text-ink">
            <input type="checkbox" checked data-widx="${idx}" class="week-pick accent-sage w-4 h-4 shrink-0" />
            <span class="truncate">${item.name}</span>
          </label>
          <div class="flex items-center gap-1.5 pl-6">
            <input type="text" value="${item.qty}" onchange="window.weeklyDraftList[${idx}].qty = this.value.trim() || '1'" class="w-16 bg-paper border border-stone-200 rounded-lg px-2 py-1 text-center font-semibold" />
            <select onchange="handleUnitSelectChange(this); window.weeklyDraftList[${idx}].unit = this.value" class="flex-1 bg-paper border border-stone-200 rounded-lg px-2 py-1 unit-select">
              ${buildUnitOptionsHTML(item.unit)}
            </select>
          </div>
          <div class="grid grid-cols-2 gap-1.5 pl-6 pt-1">
            <div>
              <label class="text-[9px] font-semibold uppercase tracking-wider text-ink-soft block mb-0.5">Pasillo</label>
              <select onchange="handleAisleSelectChange(this); window.weeklyDraftList[${idx}].aisle = this.value" class="w-full bg-paper border border-stone-200 rounded-lg px-2 py-1 text-[11px] font-medium aisle-select">
                ${buildAisleOptionsHTML(item.aisle)}
              </select>
            </div>
            <div>
              <label class="text-[9px] font-semibold uppercase tracking-wider text-ink-soft block mb-0.5">Supermercado</label>
              <select onchange="handleStoreSelectChange(this); window.weeklyDraftList[${idx}].store = this.value" class="w-full bg-paper border border-stone-200 rounded-lg px-2 py-1 text-[11px] font-medium store-select">
                ${buildStoreOptionsHTML(item.store)}
              </select>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
    <div class="px-5 py-3.5 bg-white border-t border-stone-200 shrink-0">
      <button type="button" onclick="confirmWeeklyShop()" class="w-full bg-sage text-white font-semibold py-3 rounded-xl text-sm">Enviar seleccionados a la compra</button>
    </div>
  `);
};

window.confirmWeeklyShop = async () => {
  const picks = [...document.querySelectorAll('.week-pick:checked')].map(el => parseInt(el.dataset.widx));
  let maxOrder = state.shopping.reduce((m, i) => Math.max(m, i.order || 0), 0);
  for (const idx of picks) {
    const item = window.weeklyDraftList[idx];
    const mem = getRememberedPrice(item.name);
    maxOrder++;
    await addDoc(collection(db, 'shopping'), {
      name: capFirst(item.name),
      brand: getRememberedBrand(item.name),
      qty: item.qty || '1',
      unit: capFirst(item.unit || 'Unidades'),
      aisle: capFirst(item.aisle || 'General'),
      store: capFirst(item.store || 'General'),
      price: mem.price,
      priceMode: mem.priceMode,
      onlyOnOffer: false,
      order: maxOrder,
      checked: false
    });
  }
  closeModal();
  switchTab('shopping');
  showToast('Productos semanales enviados a la lista');
};

// TEMPORIZADORES
window.startTimer = (mins, label) => {
  const id = Date.now();
  state.timers.push({ id, label, remaining: mins * 60 });
  renderTimers();
  const iv = setInterval(() => {
    const t = state.timers.find(x => x.id === id);
    if (!t) return clearInterval(iv);
    t.remaining--;
    if (t.remaining <= 0) {
      clearInterval(iv);
      alert('⏰ ¡Tiempo terminado: ' + label + '!');
      state.timers = state.timers.filter(x => x.id !== id);
    }
    renderTimers();
  }, 1000);
};

function renderTimers() {
  document.getElementById('timers-bar').innerHTML = state.timers.map(t => {
    const m = Math.floor(t.remaining / 60);
    const s = String(t.remaining % 60).padStart(2, '0');
    return `<div class="bg-ink text-white text-xs font-semibold px-3.5 py-2 rounded-full shadow-lg flex items-center gap-2">⏱ ${t.label}: ${m}:${s} <button onclick="state.timers=state.timers.filter(x=>x.id!==${t.id});renderTimers()">✕</button></div>`;
  }).join('');
}

// COPIA DE SEGURIDAD CON NOMBRE DE LUMBRE Y FECHA
window.exportBackupJSON = () => {
  const today = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(state.recipes, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lumbre-recetario-copia-${today}.json`;
  a.click();
};

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=20').then((reg) => reg.update()).catch(() => {});
}
