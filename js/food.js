import {
  state,
  saveState,
  todayISO,
  uid,
  esc,
  toNum,
  getDayTotals,
  guessMealSlotByTime,
  compressVisionPhoto,
  compressRecipeThumbnail,
  showToast
} from './state.js';
import { estimateFoodWithAI, analyzeFoodPhotoWithAI, generateFridgeRecipeWithAI } from './ai.js';

const OFF_TIMEOUT_MS = 8000;
const OFF_MAX_ATTEMPTS = 3; // 1. pokus + až 2 tiché automatické retry pokusy
const OFF_RETRY_DELAY_MS = 650;

const FOOD_FALLBACK_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1c1c1f"/><circle cx="32" cy="34" r="16" fill="none" stroke="#30d158" stroke-width="3.5"/><circle cx="32" cy="34" r="9" fill="none" stroke="#52525b" stroke-width="2"/><path d="M13 18v14c0 3 2 5 4 5v11M17 18v10M51 18v30M51 18c-3 2-5 6-5 11h5" fill="none" stroke="#a1a1aa" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`
)}`;

export const LOCAL_FOOD_DB = [
  { keys: ['kuřec', 'kurec', 'prsa'], name: 'Kuřecí prsa', kcal: 110, p: 23, c: 0, f: 1.5, fib: 0, sug: 0, salt: 0.1 },
  { keys: ['rýž', 'ryz'], name: 'Rýže (suchá)', kcal: 360, p: 7, c: 79, f: 0.6, fib: 1.3, sug: 0.1, salt: 0 },
  { keys: ['vejc', 'vajíč', 'vajic'], name: 'Vejce (1 ks ≈ 60g)', unitG: 60, kcal: 143, p: 13, c: 1.1, f: 9.5, fib: 0, sug: 0.4, salt: 0.3 },
  { keys: ['tvaroh'], name: 'Odtučněný tvaroh', kcal: 68, p: 12, c: 4, f: 0.3, fib: 0, sug: 4, salt: 0.1 },
  { keys: ['skyr'], name: 'Skyr bílý', kcal: 63, p: 11, c: 4, f: 0.2, fib: 0, sug: 4, salt: 0.1 },
  { keys: ['vločk', 'vlock', 'ovesn'], name: 'Ovesné vločky', kcal: 370, p: 13, c: 60, f: 7, fib: 10, sug: 1, salt: 0 },
  { keys: ['banán', 'banan'], name: 'Banán (1 ks ≈ 120g)', unitG: 120, kcal: 89, p: 1.1, c: 23, f: 0.3, fib: 2.6, sug: 12, salt: 0 },
  { keys: ['protein', 'whey'], name: 'Syrovátkový protein', unitG: 30, kcal: 390, p: 78, c: 6, f: 5, fib: 1, sug: 4, salt: 0.4 },
  { keys: ['chléb', 'chleb', 'rohlík', 'rohlik', 'pečiv', 'peciv'], name: 'Pečivo / Chléb', unitG: 50, kcal: 250, p: 8, c: 49, f: 1.5, fib: 4, sug: 2, salt: 1.2 },
  { keys: ['těstovin', 'testovin'], name: 'Těstoviny (suché)', kcal: 355, p: 12, c: 72, f: 1.5, fib: 3, sug: 3, salt: 0 },
  { keys: ['hověz', 'hovez', 'steak'], name: 'Hovězí libové', kcal: 145, p: 22, c: 0, f: 6, fib: 0, sug: 0, salt: 0.15 },
  { keys: ['tuňák', 'tunak'], name: 'Tuňák ve vlastní šťávě', kcal: 108, p: 25, c: 0, f: 0.8, fib: 0, sug: 0, salt: 0.9 },
  { keys: ['losos'], name: 'Losos', kcal: 208, p: 20, c: 0, f: 13, fib: 0, sug: 0, salt: 0.15 },
  { keys: ['brambor'], name: 'Brambory', kcal: 77, p: 2, c: 17, f: 0.1, fib: 2.2, sug: 0.8, salt: 0 },
  { keys: ['buldak', 'ramen'], name: 'Buldak Carbonara (1 bal.)', unitG: 130, kcal: 423, p: 7.7, c: 64.6, f: 15.4, fib: 2.3, sug: 3.8, salt: 2.3 },
  { keys: ['čedar', 'cedar', 'sýr', 'syr', 'eidam'], name: 'Sýr / Čedar', kcal: 340, p: 25, c: 1.5, f: 26, fib: 0, sug: 0.5, salt: 1.6 },
  { keys: ['avokád', 'avokad'], name: 'Avokádo', unitG: 150, kcal: 160, p: 2, c: 8.5, f: 14.7, fib: 6.7, sug: 0.7, salt: 0 },
  { keys: ['jablk'], name: 'Jablko (1 ks ≈ 150g)', unitG: 150, kcal: 52, p: 0.3, c: 14, f: 0.2, fib: 2.4, sug: 10, salt: 0 },
  { keys: ['jogurt'], name: 'Bílý jogurt', kcal: 65, p: 4.5, c: 5, f: 3, fib: 0, sug: 4.5, salt: 0.1 },
  { keys: ['másl', 'masl'], name: 'Máslo', unitG: 12, kcal: 740, p: 0.7, c: 0.6, f: 82, fib: 0, sug: 0.6, salt: 0.05 },
  { keys: ['olej', 'olivov'], name: 'Olej (1 lžíce ≈ 10g)', unitG: 10, kcal: 884, p: 0, c: 0, f: 100, fib: 0, sug: 0, salt: 0 },
  { keys: ['sádl', 'sadl'], name: 'Sádlo', unitG: 12, kcal: 890, p: 0, c: 0, f: 99, fib: 0, sug: 0, salt: 0 }
];

let selectedFoodDate = todayISO();
let lastKnownToday = todayISO();
let lastOffResults = [];
let onDataChanged = () => {};
let onQuickConfirmed = () => {};

// Potvrzovací karta pro oba vstupy: 'smart' (Jídla -> AI/Rychlý odhad) i 'quick' (Rychlé jídlo v '+' sheetu)
const pendingDrafts = {
  smart: null,
  quick: null
};

const loadingTargets = {
  smart: false,
  quick: false
};

// Stav focení jídla / lednice (pouze v RAM — neukládá se do localStorage)
let foodPhotoMode = 'meal'; // 'meal' | 'fridge'
let pendingFoodPhoto = null; // { file, previewUrl } | null
let fridgeRecognition = null;
let isFridgeListening = false;

// Stav fotky receptu před ručním uložením / při úpravě existujícího receptu
let pendingManualRecipePhoto = '';
let editingRecipePhotoId = '';

export function configureFoodModule({ onChanged, onQuickDone } = {}) {
  if (typeof onChanged === 'function') onDataChanged = onChanged;
  if (typeof onQuickDone === 'function') onQuickConfirmed = onQuickDone;
}

export function getSelectedFoodDate() {
  return selectedFoodDate;
}

export function setSelectedFoodDate(dateStr) {
  selectedFoodDate = dateStr || todayISO();
  renderFood();
}

export function syncFoodDateOnDayChange() {
  const nowToday = todayISO();
  if (nowToday !== lastKnownToday) {
    if (selectedFoodDate === lastKnownToday) {
      selectedFoodDate = nowToday;
    }
    lastKnownToday = nowToday;
    return true;
  }
  return false;
}

export function switchFoodTab(tab) {
  ['log', 'search', 'smart', 'recipes'].forEach((t) => {
    const el = document.getElementById('food-tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('[data-foodtab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.foodtab === tab);
  });

  if (tab === 'recipes') {
    const recSlot = document.getElementById('recipes-slot');
    if (recSlot && !recSlot.dataset.userPicked) {
      recSlot.value = guessMealSlotByTime();
    }
  }
}

export function logFoodEntry(entry, dateStr = selectedFoodDate) {
  if (!state.meals[dateStr]) state.meals[dateStr] = [];
  state.meals[dateStr].push({
    id: uid(),
    slot: entry.slot || 'Oběd',
    name: String(entry.name || 'Jídlo').trim() || 'Jídlo',
    kcal: Math.max(0, +toNum(entry.kcal, 0).toFixed(1)),
    protein: Math.max(0, +toNum(entry.protein, 0).toFixed(1)),
    carbs: Math.max(0, +toNum(entry.carbs, 0).toFixed(1)),
    fat: Math.max(0, +toNum(entry.fat, 0).toFixed(1)),
    fiber: Math.max(0, +toNum(entry.fiber, 0).toFixed(1)),
    sugar: Math.max(0, +toNum(entry.sugar, 0).toFixed(1)),
    salt: Math.max(0, +toNum(entry.salt, 0).toFixed(2))
  });
  saveState();
  onDataChanged();
}

export function deleteFoodEntry(id) {
  state.meals[selectedFoodDate] = (state.meals[selectedFoodDate] || []).filter((m) => m.id !== id);
  saveState();
  onDataChanged();
}

// ==================== RECEPTY (S FOTKOU A QUOTA POJISTKOU) ====================
function saveRecipeWithQuotaFallback(recipeObj, photoDataUrl = '') {
  if (photoDataUrl) {
    recipeObj.photo = photoDataUrl;
  }

  state.recipes.unshift(recipeObj);
  const ok = saveState({ silent: true });
  if (ok) return { savedWithPhoto: Boolean(photoDataUrl) };

  // Pojistka při plném localStorage: odstraň fotku a ulož recept bezpečně bez ní
  delete recipeObj.photo;
  saveState();
  return { savedWithPhoto: false, quotaFallback: true };
}

export async function setManualRecipePhoto(file) {
  if (!file || !file.type?.startsWith('image/')) return;
  try {
    pendingManualRecipePhoto = await compressRecipeThumbnail(file);
    const kb = Math.max(1, Math.round((pendingManualRecipePhoto.length * 0.75) / 1024));
    const status = document.getElementById('man-recipe-photo-status');
    if (status) status.textContent = `Fotka připravena (~${kb} KB)`;
    document.getElementById('man-recipe-photo-clear')?.classList.remove('hidden');
  } catch {
    showToast('Nepodařilo se zpracovat fotku receptu');
  }
}

export function clearManualRecipePhoto() {
  pendingManualRecipePhoto = '';
  const status = document.getElementById('man-recipe-photo-status');
  if (status) status.textContent = 'Bez fotky';
  document.getElementById('man-recipe-photo-clear')?.classList.add('hidden');
}

export function startEditRecipePhoto(recipeId) {
  editingRecipePhotoId = recipeId || '';
  document.getElementById('recipe-edit-photo-input')?.click();
}

export async function applyEditedRecipePhoto(file) {
  if (!editingRecipePhotoId || !file || !file.type?.startsWith('image/')) return;
  const recipe = state.recipes.find((r) => r.id === editingRecipePhotoId);
  editingRecipePhotoId = '';
  if (!recipe) return;

  try {
    const thumb = await compressRecipeThumbnail(file);
    const prevPhoto = recipe.photo;
    recipe.photo = thumb;

    // Pojistka při plném localStorage: nikdy nesmí shodit ukládání dat
    const ok = saveState({ silent: true });
    if (!ok) {
      if (prevPhoto) recipe.photo = prevPhoto;
      else delete recipe.photo;
      saveState({ silent: true });
      showToast('Paměť prohlížeče je plná — fotku receptu nebylo možné uložit, data zůstala v bezpečí.', 3800);
      return;
    }

    renderFood();
    showToast('Fotka receptu uložena');
  } catch {
    showToast('Fotku receptu se nepodařilo zpracovat');
  }
}

export function removeRecipePhoto(recipeId) {
  const recipe = state.recipes.find((r) => r.id === recipeId);
  if (!recipe || !recipe.photo) return;
  delete recipe.photo;
  saveState();
  renderFood();
  showToast('Fotka z receptu odebrána');
}

export function logRecipe(id) {
  const r = state.recipes.find((x) => x.id === id);
  if (!r) return;
  const slot = document.getElementById('recipes-slot')?.value || guessMealSlotByTime();
  const { photo: _ignoredPhoto, ...mealData } = r;
  logFoodEntry({ ...mealData, id: uid(), slot }, selectedFoodDate);
  showToast(`Přidáno do ${slot}: ${r.name}`);
  switchFoodTab('log');
}

export function deleteRecipe(id) {
  state.recipes = state.recipes.filter((r) => r.id !== id);
  saveState();
  renderFood();
}

export function renderFood() {
  const picker = document.getElementById('food-date-picker');
  if (picker && picker.value !== selectedFoodDate) {
    picker.value = selectedFoodDate;
  }

  const list = state.meals[selectedFoodDate] || [];
  const totals = getDayTotals(selectedFoodDate);
  const subtitle = document.getElementById('food-subtitle');
  if (subtitle) {
    subtitle.innerHTML = `
      <span class="food-macro-kcal">${Math.round(totals.kcal)} / ${Math.round(state.targets.kcal)} kcal</span>
      <span class="food-macro-nums">B ${Math.round(totals.protein)}g · S ${Math.round(totals.carbs)}g · T ${Math.round(totals.fat)}g</span>
    `;
  }

  const slots = ['Snídaně', 'Oběd', 'Večeře', 'Svačina'];
  const container = document.getElementById('food-log-container');
  if (container) {
    container.innerHTML = slots
      .map((slot) => {
        const items = list.filter((m) => (m.slot || 'Oběd') === slot);
        const slotKcal = Math.round(items.reduce((s, m) => s + toNum(m.kcal, 0), 0));
        return `
          <div class="card">
            <div class="card-title">
              <span>${slot}</span>
              <span class="muted small">${slotKcal} kcal</span>
            </div>
            ${
              items.length
                ? items
                    .map(
                      (m) => `
                <div class="list-item">
                  <div class="flex-1">
                    <div class="item-name-strong">${esc(m.name)}</div>
                    <div class="muted small">${Math.round(m.kcal)} kcal · B ${Math.round(m.protein)}g · S ${Math.round(m.carbs)}g · T ${Math.round(m.fat)}g</div>
                  </div>
                  <button type="button" class="icon-btn" title="Smazat jídlo" data-action="delete-food" data-id="${esc(m.id)}">✕</button>
                </div>
              `
                    )
                    .join('')
                : `<div class="muted small">Nic nezapsáno</div>`
            }
          </div>
        `;
      })
      .join('');
  }

  const recEl = document.getElementById('recipes-list');
  if (recEl) {
    if (!state.recipes.length) {
      recEl.innerHTML = `<div class="empty-state">Zatím nemáš žádné recepty. Ulož si je v záložce AI / Rychlý odhad.</div>`;
    } else {
      recEl.innerHTML = state.recipes
        .map((r) => {
          const hasPhoto = Boolean(r.photo);
          const imgSrc = hasPhoto ? r.photo : FOOD_FALLBACK_SVG;
          const hasDetails = (r.ingredients && r.ingredients.length) || (r.steps && r.steps.length);
          const detailsHtml = hasDetails
            ? `
              <details class="mt-8">
                <summary class="muted small" style="cursor:pointer;">📋 Zobrazit ingredience a postup</summary>
                ${
                  r.ingredients?.length
                    ? `<ul class="ai-assumptions-list mt-8">${r.ingredients.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
                    : ''
                }
                ${
                  r.steps?.length
                    ? `<ol class="recipe-steps-list mt-8">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`
                    : ''
                }
              </details>`
            : '';

          return `
            <div class="list-item">
              <div class="food-thumb">
                <img
                  src="${esc(imgSrc)}"
                  data-fallback-src="${esc(FOOD_FALLBACK_SVG)}"
                  alt="${esc(r.name)}"
                  loading="lazy"
                  decoding="async"
                  class="${hasPhoto ? '' : 'is-fallback'}"
                />
              </div>
              <div class="flex-1">
                <div class="item-name-strong">${esc(r.name)}</div>
                <div class="muted small">${Math.round(r.kcal)} kcal · B ${Math.round(r.protein)}g · S ${Math.round(r.carbs)}g · T ${Math.round(r.fat)}g</div>
                ${detailsHtml}
              </div>
              <div class="btn-group-tight">
                <button type="button" class="btn btn-primary btn-sm" data-action="log-recipe" data-id="${esc(r.id)}">+ Přidat</button>
                <button type="button" class="icon-btn" title="${hasPhoto ? 'Změnit fotku receptu' : 'Přidat fotku receptu'}" data-action="edit-recipe-photo" data-id="${esc(r.id)}">📷</button>
                ${hasPhoto ? `<button type="button" class="icon-btn" title="Odebrat fotku receptu" data-action="remove-recipe-photo" data-id="${esc(r.id)}">🖼</button>` : ''}
                <button type="button" class="icon-btn" title="Smazat recept" data-action="delete-recipe" data-id="${esc(r.id)}">✕</button>
              </div>
            </div>
          `;
        })
        .join('');
    }
  }
}

// ==================== OPEN FOOD FACTS (S FOTKAMI + TICHÝM AUTO-RETRY) ====================
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchOFFJsonWithRetry(url) {
  let lastErr = null;
  for (let attempt = 1; attempt <= OFF_MAX_ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), OFF_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        if ((res.status === 429 || res.status >= 500) && attempt < OFF_MAX_ATTEMPTS) {
          await sleep(OFF_RETRY_DELAY_MS);
          continue;
        }
        throw lastErr;
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < OFF_MAX_ATTEMPTS) {
        await sleep(OFF_RETRY_DELAY_MS);
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr || new Error('OFF request failed');
}

export async function searchOFF() {
  const q = document.getElementById('off-query')?.value.trim() || '';
  const box = document.getElementById('off-results');
  if (!q) {
    showToast('Zadej název potraviny');
    return;
  }
  if (!box) return;

  box.innerHTML = `<div class="empty-state">Hledám v Open Food Facts...</div>`;

  try {
    const fields = 'product_name,brands,nutriments,image_front_small_url,image_small_url,image_front_thumb_url';
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=8&fields=${fields}`;
    const data = await fetchOFFJsonWithRetry(url);
    const products = (data.products || []).filter((p) => p.product_name && p.nutriments);
    lastOffResults = products;

    if (!products.length) {
      box.innerHTML = `<div class="empty-state">Nic nenalezeno. Zkus kratší název nebo AI / Rychlý odhad.</div>`;
      return;
    }

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    box.innerHTML = products
      .map((p, idx) => {
        const n = p.nutriments || {};
        const kcalRaw =
          n['energy-kcal_100g'] !== undefined
            ? toNum(n['energy-kcal_100g'], 0)
            : toNum(n['energy-kj_100g'] ?? n['energy_100g'], 0) / 4.184;
        const kcal = Math.round(kcalRaw);
        const pro = toNum(n.proteins_100g, 0).toFixed(1);
        const carb = toNum(n.carbohydrates_100g, 0).toFixed(1);
        const fat = toNum(n.fat_100g, 0).toFixed(1);
        const brandPrefix = p.brands ? `${esc(p.brands)} · ` : '';

        const remoteImg =
          !isOffline && (p.image_front_small_url || p.image_small_url || p.image_front_thumb_url)
            ? String(p.image_front_small_url || p.image_small_url || p.image_front_thumb_url)
            : '';
        const imgSrc = remoteImg || FOOD_FALLBACK_SVG;

        return `
          <div class="search-result">
            <div class="food-thumb">
              <img
                src="${esc(imgSrc)}"
                data-fallback-src="${esc(FOOD_FALLBACK_SVG)}"
                alt="${esc(p.product_name)}"
                loading="lazy"
                decoding="async"
                class="${remoteImg ? '' : 'is-fallback'}"
              />
            </div>
            <div class="flex-1">
              <div class="item-name-strong">${esc(p.product_name)}</div>
              <div class="muted small">${brandPrefix}100g: ${kcal} kcal (B ${pro}g, S ${carb}g, T ${fat}g)</div>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-action="add-off-product" data-idx="${idx}">+ Přidat</button>
          </div>
        `;
      })
      .join('');
  } catch (err) {
    if (err?.name === 'AbortError') {
      box.innerHTML = `<div class="empty-state">Open Food Facts neodpovědělo včas. Zkus to znovu nebo použij AI odhad.</div>`;
    } else {
      box.innerHTML = `<div class="empty-state">Nepodařilo se spojit s Open Food Facts. Zkontroluj internet.</div>`;
    }
  }
}

export function addOFFProduct(idx) {
  const p = lastOffResults[idx];
  if (!p) return;

  const grams = Math.max(1, toNum(document.getElementById('off-grams')?.value, 100));
  const slot = document.getElementById('off-slot')?.value || 'Oběd';
  const mult = grams / 100;
  const n = p.nutriments || {};
  const kcal100 =
    n['energy-kcal_100g'] !== undefined
      ? toNum(n['energy-kcal_100g'], 0)
      : toNum(n['energy-kj_100g'] ?? n['energy_100g'], 0) / 4.184;

  logFoodEntry(
    {
      slot,
      name: `${p.product_name} (${grams} g)`,
      kcal: +(kcal100 * mult).toFixed(1),
      protein: +(toNum(n.proteins_100g, 0) * mult).toFixed(1),
      carbs: +(toNum(n.carbohydrates_100g, 0) * mult).toFixed(1),
      fat: +(toNum(n.fat_100g, 0) * mult).toFixed(1),
      fiber: +(toNum(n.fiber_100g, 0) * mult).toFixed(1),
      sugar: +(toNum(n.sugars_100g, 0) * mult).toFixed(1),
      salt: +(toNum(n.salt_100g, 0) * mult).toFixed(2)
    },
    selectedFoodDate
  );

  showToast(`Zapsáno ${p.product_name} (${grams} g)`);
  switchFoodTab('log');
}

// ==================== LOKÁLNÍ ČESKÝ PARSER ====================
export function parseCzechFoodText(text, slot = 'Oběd', dateStr = selectedFoodDate) {
  const lower = String(text || '').toLowerCase().trim();
  if (!lower) return false;

  const kcalMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*kcal/);
  if (kcalMatch) {
    const kcal = toNum(kcalMatch[1], 0);
    const pro = toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:bílkovin|bilkovin|protein|b\b)/)?.[1], 0);
    const carb = toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:sacharid|s\b)/)?.[1], 0);
    const fat = toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:tuk|t\b)/)?.[1], 0);
    logFoodEntry({ slot, name: text.trim(), kcal, protein: pro, carbs: carb, fat, fiber: 0, sugar: 0, salt: 0 }, dateStr);
    return true;
  }

  const parts = lower
    .split(/\s+a\s+|\s+s\s+|\s+na\s+|,|\+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let matched = 0;
  parts.forEach((part) => {
    const food = LOCAL_FOOD_DB.find((f) => f.keys.some((k) => part.includes(k)));
    if (!food) return;

    let grams = 100;
    const gMatch = part.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gram)/);
    const lzicMatch = part.match(/(\d+(?:[.,]\d+)?)?\s*(?:lžíc|lzic|lžičk|lzick)/);
    const ksMatch = part.match(/(\d+(?:[.,]\d+)?)\s*(?:ks|kus|vejc|vajíč|vajic|banán|banan|rohlík|rohlik|bal|jablk)/);
    const leadNum = part.match(/^(\d+(?:[.,]\d+)?)\s+/);

    if (gMatch) {
      grams = toNum(gMatch[1], 100);
    } else if (lzicMatch) {
      const count = lzicMatch[1] ? toNum(lzicMatch[1], 1) : 1;
      const spoonG = /lžičk|lzick/.test(part) ? 5 : 12;
      grams = count * spoonG;
    } else if (ksMatch) {
      grams = toNum(ksMatch[1], 1) * (food.unitG || 100);
    } else if (leadNum) {
      const n = toNum(leadNum[1], 100);
      grams = n <= 10 && food.unitG ? n * food.unitG : n;
    } else if (food.unitG) {
      grams = food.unitG;
    }

    const m = grams / 100;
    logFoodEntry(
      {
        slot,
        name: `${food.name} (${Math.round(grams)} g)`,
        kcal: +(food.kcal * m).toFixed(1),
        protein: +(food.p * m).toFixed(1),
        carbs: +(food.c * m).toFixed(1),
        fat: +(food.f * m).toFixed(1),
        fiber: +(food.fib * m).toFixed(1),
        sugar: +(food.sug * m).toFixed(1),
        salt: +(food.salt * m).toFixed(2)
      },
      dateStr
    );
    matched++;
  });

  return matched > 0;
}

export function parseLocalFoodFromForm() {
  const input = document.getElementById('smart-food-input');
  const slot = document.getElementById('smart-food-slot')?.value || 'Oběd';
  const txt = input?.value.trim() || '';
  if (!txt) {
    showToast('Napiš, co jsi snědl');
    return;
  }

  if (parseCzechFoodText(txt, slot, selectedFoodDate)) {
    if (input) input.value = '';
    clearPendingConfirmation('smart');
    showToast('Jídlo odhadnuto lokálně a zapsáno!');
    switchFoodTab('log');
  } else {
    showToast('Nerozpoznáno lokálně — zkus gramy (např. 200g kuřecí) nebo AI odhad.');
  }
}

// ==================== FOCENÍ JÍDLA / LEDNICE + CHAT & MIKROFON ====================
export function setFoodPhotoMode(mode) {
  foodPhotoMode = mode === 'fridge' ? 'fridge' : 'meal';
  document.querySelectorAll('[data-action="food-photo-mode"]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === foodPhotoMode);
  });

  const fridgeBox = document.getElementById('fridge-chat-box');
  if (fridgeBox) fridgeBox.classList.toggle('hidden', foodPhotoMode !== 'fridge');
  if (foodPhotoMode !== 'fridge') stopFridgeVoice();

  renderFoodPhotoStage();
}

export function stopFridgeVoice() {
  isFridgeListening = false;
  document.getElementById('fridge-mic-btn')?.classList.remove('listening');
  if (fridgeRecognition) {
    try {
      fridgeRecognition.stop();
    } catch {
      // Ignore stop error
    }
    fridgeRecognition = null;
  }
}

export function toggleFridgeVoice() {
  if (isFridgeListening) {
    stopFridgeVoice();
    return;
  }

  const statusEl = document.getElementById('fridge-voice-status');
  const inputEl = document.getElementById('fridge-chat-input');
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  // Bezpečný fallback pro iOS Safari / nepodporované prohlížeče bez Web Speech API
  if (!SR) {
    if (statusEl) {
      statusEl.textContent =
        'Tento prohlížeč nepodporuje webový mikrofon — klepni do pole výše a použij diktování na klávesnici iPhonu 🎙️.';
      statusEl.classList.remove('hidden');
    }
    inputEl?.focus();
    showToast('Použij diktování 🎙️ přímo na klávesnici telefonu', 3200);
    return;
  }

  fridgeRecognition = new SR();
  fridgeRecognition.lang = 'cs-CZ';
  fridgeRecognition.interimResults = true;
  fridgeRecognition.continuous = false;

  fridgeRecognition.onstart = () => {
    isFridgeListening = true;
    document.getElementById('fridge-mic-btn')?.classList.add('listening');
    if (statusEl) {
      statusEl.textContent = 'Poslouchám… řekni suroviny z lednice';
      statusEl.classList.remove('hidden');
    }
  };

  fridgeRecognition.onresult = (e) => {
    let finalText = '';
    let interimText = '';
    for (let i = 0; i < e.results.length; i++) {
      const piece = e.results[i][0]?.transcript || '';
      if (e.results[i].isFinal) finalText += piece;
      else interimText = piece;
    }
    if (inputEl) inputEl.value = `${finalText} ${interimText}`.trim();
  };

  fridgeRecognition.onerror = () => {
    if (statusEl) {
      statusEl.textContent =
        'Mikrofon prohlížeče není povolený nebo dostupný — napiš suroviny ručně nebo použij diktování na klávesnici 🎙️.';
      statusEl.classList.remove('hidden');
    }
    inputEl?.focus();
    stopFridgeVoice();
  };

  fridgeRecognition.onend = () => {
    const hadText = inputEl?.value.trim();
    stopFridgeVoice();
    if (hadText && statusEl) {
      statusEl.textContent = 'Nadiktováno — klepni na „Složit recept z lednice (AI)“.';
      statusEl.classList.remove('hidden');
    }
  };

  try {
    fridgeRecognition.start();
  } catch {
    if (statusEl) {
      statusEl.textContent = 'Mikrofon nelze spustit — použij text nebo diktování na klávesnici 🎙️.';
      statusEl.classList.remove('hidden');
    }
    inputEl?.focus();
    stopFridgeVoice();
  }
}

export function setPendingFoodPhoto(file) {
  if (!file || !file.type?.startsWith('image/')) return;
  if (pendingFoodPhoto?.previewUrl) {
    try {
      URL.revokeObjectURL(pendingFoodPhoto.previewUrl);
    } catch {
      // Ignore revoke error
    }
  }
  pendingFoodPhoto = {
    file,
    previewUrl: URL.createObjectURL(file)
  };
  renderFoodPhotoStage();
}

export function clearPendingFoodPhoto() {
  if (pendingFoodPhoto?.previewUrl) {
    try {
      URL.revokeObjectURL(pendingFoodPhoto.previewUrl);
    } catch {
      // Ignore revoke error
    }
  }
  pendingFoodPhoto = null;
  renderFoodPhotoStage();
}

function renderFoodPhotoStage() {
  const box = document.getElementById('food-photo-preview-box');
  if (!box) return;

  if (!pendingFoodPhoto) {
    box.innerHTML = '';
    return;
  }

  const isFridge = foodPhotoMode === 'fridge';
  const placeholder = isFridge
    ? 'Doplňující poznámka k fotce lednice (volitelné)…'
    : 'Volitelná poznámka (např. smažené na sucho / jen polovina omáčky)…';

  box.innerHTML = `
    <div class="food-photo-stage">
      <div class="food-photo-preview-wrap">
        <img src="${esc(pendingFoodPhoto.previewUrl)}" alt="Náhled vyfoceného jídla" />
      </div>
      ${isFridge ? '' : `<input id="food-photo-note" type="text" placeholder="${esc(placeholder)}" />`}
      <div class="grid-2">
        <button type="button" class="btn btn-primary" data-action="${isFridge ? 'generate-fridge-recipe' : 'analyze-food-photo'}">
          ${isFridge ? 'Složit recept z fotky (AI)' : 'Analyzovat fotku (Gemini)'}
        </button>
        <button type="button" class="btn btn-secondary" data-action="clear-food-photo">Odebrat fotku</button>
      </div>
    </div>
  `;
}

function getRemainingMacrosForDate(dateStr) {
  const totals = getDayTotals(dateStr);
  const t = state.targets;
  return {
    kcal: t.kcal - totals.kcal,
    protein: t.protein - totals.protein,
    carbs: t.carbs - totals.carbs,
    fat: t.fat - totals.fat,
    sugar: t.sugar - totals.sugar,
    salt: t.salt - totals.salt
  };
}

export async function analyzePendingFoodPhoto() {
  if (loadingTargets.smart) return;
  if (!pendingFoodPhoto?.file) {
    showToast('Nejdřív vyfoť jídlo nebo vyber fotku z galerie');
    return;
  }
  if (!state.geminiKey) {
    showToast('Nejdřív zadej Gemini API klíč v Více → Nastavení');
    return;
  }

  const slot = document.getElementById('smart-food-slot')?.value || guessMealSlotByTime();
  const note = document.getElementById('food-photo-note')?.value.trim() || '';
  const remaining = getRemainingMacrosForDate(selectedFoodDate);

  loadingTargets.smart = true;
  renderConfirmLoading(
    'smart',
    'Zmenšuji fotku a vyhodnocuji ji proti zbývajícím makrům…'
  );

  try {
    const compressed = await compressVisionPhoto(pendingFoodPhoto.file);
    const estimate = await analyzeFoodPhotoWithAI({
      image: compressed,
      mode: foodPhotoMode,
      note,
      remaining,
      targets: state.targets
    });

    const draft = {
      sourceText: estimate.name,
      slot,
      dateStr: selectedFoodDate,
      base: estimate,
      sourcePhotoFile: pendingFoodPhoto.file,
      multiplier: 1,
      excludeHiddenFat: false,
      editing: false,
      saveAsRecipe: false,
      current: null
    };
    draft.current = computeDraftCurrent(draft);
    pendingDrafts.smart = draft;
    renderFoodConfirmationCard('smart');

    getConfirmContainer('smart')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    showToast(`Verdikt AI: ${estimate.verdict} — potvrď nebo uprav níže`);
  } catch (err) {
    clearPendingConfirmation('smart');
    showToast(err?.message || 'Chyba při analýze fotky přes Gemini.', 3800);
  } finally {
    loadingTargets.smart = false;
  }
}

export async function generateFridgeRecipe() {
  if (loadingTargets.smart) return;
  stopFridgeVoice();

  const text = document.getElementById('fridge-chat-input')?.value.trim() || '';
  const hasPhoto = Boolean(pendingFoodPhoto?.file);

  if (!text && !hasPhoto) {
    showToast('Napiš nebo nadiktuj suroviny, nebo přidej fotku lednice');
    return;
  }
  if (!state.geminiKey) {
    showToast('Nejdřív zadej Gemini API klíč v Více → Nastavení');
    return;
  }

  const slot = document.getElementById('smart-food-slot')?.value || guessMealSlotByTime();
  const remaining = getRemainingMacrosForDate(selectedFoodDate);

  loadingTargets.smart = true;
  renderConfirmLoading(
    'smart',
    hasPhoto
      ? 'Skládám recept z fotky lednice a tvých poznámek…'
      : 'Skládám recept ze zadaných surovin podle zbývajících maker…'
  );

  try {
    const compressed = hasPhoto ? await compressVisionPhoto(pendingFoodPhoto.file) : null;
    const estimate = await generateFridgeRecipeWithAI({
      text,
      image: compressed,
      remaining,
      targets: state.targets,
      profile: state.profile
    });

    const draft = {
      sourceText: text || estimate.name,
      slot,
      dateStr: selectedFoodDate,
      base: estimate,
      sourcePhotoFile: hasPhoto ? pendingFoodPhoto.file : null,
      multiplier: 1,
      excludeHiddenFat: false,
      editing: false,
      saveAsRecipe: false,
      current: null
    };
    draft.current = computeDraftCurrent(draft);
    pendingDrafts.smart = draft;
    renderFoodConfirmationCard('smart');

    getConfirmContainer('smart')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    showToast(`Recept připraven (${Math.round(estimate.kcal)} kcal) — zkontroluj a potvrď`);
  } catch (err) {
    clearPendingConfirmation('smart');
    showToast(err?.message || 'Nepodařilo se složit recept přes Gemini.', 3800);
  } finally {
    loadingTargets.smart = false;
  }
}

// ==================== AI ODHAD + POTVRZOVACÍ KARTA ====================
function getConfirmContainer(target) {
  return document.getElementById(
    target === 'quick' ? 'qf-ai-confirm-container' : 'ai-food-confirm-container'
  );
}

function computeDraftCurrent(draft) {
  const b = draft.base;
  const subKcal = draft.excludeHiddenFat && b.hiddenFats?.included ? b.hiddenFats.kcal : 0;
  const subFat = draft.excludeHiddenFat && b.hiddenFats?.included ? b.hiddenFats.fat : 0;
  const mult = draft.multiplier || 1;

  const baseName = draft.excludeHiddenFat && b.hiddenFats?.included
    ? `${b.name} (bez přidaného tuku)`
    : b.name;

  return {
    name: mult === 1 ? baseName : `${baseName} (${mult}×)`,
    kcal: Math.max(0, Math.round((b.kcal - subKcal) * mult)),
    protein: Math.max(0, +(b.protein * mult).toFixed(1)),
    carbs: Math.max(0, +(b.carbs * mult).toFixed(1)),
    fat: Math.max(0, +(Math.max(0, b.fat - subFat) * mult).toFixed(1)),
    fiber: Math.max(0, +(b.fiber * mult).toFixed(1)),
    sugar: Math.max(0, +(b.sugar * mult).toFixed(1)),
    salt: Math.max(0, +(b.salt * mult).toFixed(2))
  };
}

export function clearPendingConfirmation(target = 'smart') {
  pendingDrafts[target] = null;
  loadingTargets[target] = false;
  const box = getConfirmContainer(target);
  if (box) box.innerHTML = '';
}

function renderConfirmLoading(target, text) {
  const box = getConfirmContainer(target);
  if (!box) return;
  box.innerHTML = `
    <div class="ai-loading-card">
      <div class="ai-spinner" aria-hidden="true"></div>
      <div class="item-name-strong">AI analyzuje jídlo…</div>
      <div class="muted small mt-8">${esc(text)}</div>
    </div>
  `;
}

function renderVerdictBannerHtml(b, target, currentMult) {
  if (!b.verdict) return '';
  let cls = 'verdict-yes';
  let icon = '✓';
  if (b.verdict === 'JEN PŮLKU') {
    cls = 'verdict-half';
    icon = '⚖️';
  } else if (b.verdict === 'RADĚJI NE') {
    cls = 'verdict-no';
    icon = '✕';
  }

  const halfBtn =
    b.verdict === 'JEN PŮLKU' && currentMult !== 0.5
      ? `<button type="button" class="btn btn-secondary btn-sm" data-action="ai-set-mult" data-target="${target}" data-mult="0.5">Nastavit 0.5× porci</button>`
      : '';

  const detectedHtml =
    Array.isArray(b.detectedItems) && b.detectedItems.length
      ? `<div class="ai-badges-row">${b.detectedItems.map((it) => `<span class="badge-soft">${esc(it)}</span>`).join('')}</div>`
      : '';

  return `
    <div class="verdict-banner ${cls}">
      <div class="verdict-top">
        <span class="verdict-pill">${icon} Verdikt AI: ${esc(b.verdict)}</span>
        ${halfBtn}
      </div>
      <div class="verdict-reason">${esc(b.verdictReason || '')}</div>
      ${detectedHtml}
    </div>
  `;
}

export function renderFoodConfirmationCard(target = 'smart') {
  const box = getConfirmContainer(target);
  if (!box) return;

  const draft = pendingDrafts[target];
  if (!draft) {
    box.innerHTML = '';
    return;
  }

  const c = draft.current;
  const b = draft.base;
  const hf = b.hiddenFats;
  const slots = ['Snídaně', 'Oběd', 'Večeře', 'Svačina'];
  const multipliers = [0.5, 0.75, 1, 1.5, 2];

  const verdictHtml = renderVerdictBannerHtml(b, target, draft.multiplier);

  let fatBlockHtml = '';
  if (hf && hf.included) {
    if (draft.excludeHiddenFat) {
      fatBlockHtml = `
        <div class="ai-fat-callout excluded">
          <div class="ai-fat-text">
            <strong>✓ Tuk z přípravy odečten (na sucho):</strong> ${esc(hf.label)} (−${Math.round(hf.kcal)} kcal, −${hf.fat} g tuků)
          </div>
          <div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="ai-toggle-fat" data-target="${target}">
              Vrátit tuk z přípravy (+${Math.round(hf.kcal)} kcal)
            </button>
          </div>
        </div>
      `;
    } else {
      fatBlockHtml = `
        <div class="ai-fat-callout">
          <div class="ai-fat-text">
            <strong>🧈 Započítaný tuk z přípravy:</strong> ${esc(hf.label)} (+${Math.round(hf.kcal)} kcal, +${hf.fat} g tuků)
          </div>
          <div>
            <button type="button" class="btn btn-secondary btn-sm" data-action="ai-toggle-fat" data-target="${target}">
              Bylo na sucho / bez tuku (−${Math.round(hf.kcal)} kcal)
            </button>
          </div>
        </div>
      `;
    }
  }

  const editPanelHtml = draft.editing
    ? `
      <div class="ai-edit-panel form-stack" data-ai-edit-form="${target}">
        <div>
          <label class="field-label">Rychlý násobič porce</label>
          <div class="portion-pills">
            ${multipliers
              .map(
                (m) => `
              <button type="button" class="portion-pill ${draft.multiplier === m ? 'active' : ''}" data-action="ai-set-mult" data-target="${target}" data-mult="${m}">${m}×</button>
            `
              )
              .join('')}
          </div>
        </div>
        <div>
          <label class="field-label">Název jídla</label>
          <input type="text" data-ai-field="name" data-target="${target}" value="${esc(c.name)}" />
        </div>
        <div class="grid-2">
          <div>
            <label class="field-label">Chod</label>
            <select data-ai-field="slot" data-target="${target}">
              ${slots.map((s) => `<option value="${s}" ${draft.slot === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Kalorie (kcal)</label>
            <input type="number" inputmode="decimal" min="0" data-ai-field="kcal" data-target="${target}" value="${c.kcal}" />
          </div>
          <div>
            <label class="field-label">Bílkoviny (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="protein" data-target="${target}" value="${c.protein}" />
          </div>
          <div>
            <label class="field-label">Sacharidy (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="carbs" data-target="${target}" value="${c.carbs}" />
          </div>
          <div>
            <label class="field-label">Tuky (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="fat" data-target="${target}" value="${c.fat}" />
          </div>
          <div>
            <label class="field-label">Vláknina (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="fiber" data-target="${target}" value="${c.fiber}" />
          </div>
          <div>
            <label class="field-label">Cukry (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="sugar" data-target="${target}" value="${c.sugar}" />
          </div>
          <div>
            <label class="field-label">Sůl (g)</label>
            <input type="number" inputmode="decimal" min="0" step="0.1" data-ai-field="salt" data-target="${target}" value="${c.salt}" />
          </div>
        </div>
        <label class="checkbox-row">
          <input type="checkbox" data-ai-field="saveAsRecipe" data-target="${target}" ${draft.saveAsRecipe ? 'checked' : ''} />
          <span>Uložit také do Moje recepty</span>
        </label>
      </div>
    `
    : '';

  const sourceBadge = b.fromFridge
    ? `<span class="badge-soft">🧊 Recept z lednice${b.prepMinutes ? ` · ~${b.prepMinutes} min` : ''}</span>`
    : b.fromPhoto
      ? `<span class="badge-soft">${b.photoMode === 'fridge' ? '🧊 Gemini Lednice' : '📸 Gemini Vision'}</span>`
      : b.fromCache
        ? `<span class="badge-soft badge-cache">⚡ Z paměti</span>`
        : `<span class="badge-soft">Gemini AI</span>`;

  const ingredientsHtml =
    Array.isArray(b.ingredients) && b.ingredients.length
      ? `
        <div class="ai-assumptions-box">
          <div class="ai-assumptions-title">Suroviny a gramáže (1 porce)</div>
          <ul class="ai-assumptions-list">
            ${b.ingredients.map((line) => `<li>${esc(line)}</li>`).join('')}
          </ul>
        </div>`
      : '';

  const stepsHtml =
    Array.isArray(b.steps) && b.steps.length
      ? `
        <div class="ai-assumptions-box">
          <div class="ai-assumptions-title">Krátký postup přípravy</div>
          <ol class="recipe-steps-list">
            ${b.steps.map((step) => `<li>${esc(step)}</li>`).join('')}
          </ol>
        </div>`
      : '';

  const saveRecipeOnlyBtn =
    b.fromFridge || (b.ingredients && b.ingredients.length)
      ? `<button type="button" class="btn btn-secondary btn-full mb-8" data-action="ai-save-recipe-only" data-target="${target}">💾 Jen uložit do Moje recepty (bez zápisu dnes)</button>`
      : '';

  box.innerHTML = `
    <div class="ai-confirm-card">
      ${verdictHtml}

      <div class="ai-confirm-header">
        <div class="flex-1">
          <div class="ai-confirm-title" data-ai-preview-name="${target}">${esc(c.name)}</div>
          <div class="ai-badges-row">
            <span class="badge-soft" data-ai-preview-slot="${target}">${esc(draft.slot)}</span>
            ${sourceBadge}
          </div>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-action="ai-recalc" data-target="${target}" title="Přepočítat znova přes AI">↻ Přepočítat</button>
      </div>

      <div class="ai-kcal-hero">
        <span class="muted small">Odhad celkem před zápisem</span>
        <span class="ai-kcal-num" data-ai-preview-kcal="${target}">${Math.round(c.kcal)} kcal</span>
      </div>

      <div class="ai-macros-strip">
        <div class="ai-macro-chip"><div class="lbl">Bílkoviny</div><div class="val" data-ai-preview-protein="${target}">${c.protein} g</div></div>
        <div class="ai-macro-chip"><div class="lbl">Sacharidy</div><div class="val" data-ai-preview-carbs="${target}">${c.carbs} g</div></div>
        <div class="ai-macro-chip"><div class="lbl">Tuky</div><div class="val" data-ai-preview-fat="${target}">${c.fat} g</div></div>
        <div class="ai-macro-chip"><div class="lbl">Vláknina</div><div class="val" data-ai-preview-fiber="${target}">${c.fiber} g</div></div>
        <div class="ai-macro-chip"><div class="lbl">Cukry</div><div class="val" data-ai-preview-sugar="${target}">${c.sugar} g</div></div>
        <div class="ai-macro-chip"><div class="lbl">Sůl</div><div class="val" data-ai-preview-salt="${target}">${c.salt} g</div></div>
      </div>

      ${ingredientsHtml}
      ${stepsHtml}

      <div class="ai-assumptions-box">
        <div class="ai-assumptions-title">Předpoklady AI</div>
        <ul class="ai-assumptions-list">
          ${b.assumptions.map((line) => `<li>${esc(line)}</li>`).join('')}
        </ul>
      </div>

      ${fatBlockHtml}
      ${editPanelHtml}
      ${saveRecipeOnlyBtn}

      <div class="ai-confirm-actions">
        <button type="button" class="btn btn-primary" data-action="ai-confirm-save" data-target="${target}">Ano, zapsat</button>
        <button type="button" class="btn btn-secondary" data-action="ai-toggle-edit" data-target="${target}">${draft.editing ? 'Skrýt úpravy' : 'Upravit'}</button>
        <button type="button" class="btn btn-danger" data-action="ai-cancel" data-target="${target}">Zrušit</button>
      </div>
    </div>
  `;
}

export async function requestAIFoodEstimate(target = 'smart', { forceRefresh = false, customText = null, customSlot = null } = {}) {
  if (loadingTargets[target]) return;

  const inputId = target === 'quick' ? 'qf-text' : 'smart-food-input';
  const slotId = target === 'quick' ? 'qf-slot' : 'smart-food-slot';

  const text = (customText !== null ? customText : document.getElementById(inputId)?.value || '').trim();
  const slot = customSlot || document.getElementById(slotId)?.value || guessMealSlotByTime();
  const dateStr = target === 'quick' ? todayISO() : selectedFoodDate;

  if (!text) {
    showToast('Napiš popis jídla');
    return;
  }

  loadingTargets[target] = true;
  renderConfirmLoading(target, `„${text}“ · limit 9 s`);

  try {
    const estimate = await estimateFoodWithAI(text, { forceRefresh });
    const draft = {
      sourceText: text,
      slot,
      dateStr,
      base: estimate,
      multiplier: 1,
      excludeHiddenFat: false,
      editing: false,
      saveAsRecipe: false,
      current: null
    };
    draft.current = computeDraftCurrent(draft);
    pendingDrafts[target] = draft;
    renderFoodConfirmationCard(target);

    getConfirmContainer(target)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    if (estimate.fromCache) {
      showToast('Načteno okamžitě z paměti — potvrď zápis níže');
    } else {
      showToast('Zkontroluj předpoklady AI a potvrď zápis');
    }
  } catch (err) {
    clearPendingConfirmation(target);
    showToast(err?.message || 'Chyba Gemini API – zkontroluj klíč nebo použij lokální odhad.', 3600);
  } finally {
    loadingTargets[target] = false;
  }
}

export function toggleDraftHiddenFat(target = 'smart') {
  const draft = pendingDrafts[target];
  if (!draft) return;
  draft.excludeHiddenFat = !draft.excludeHiddenFat;
  draft.current = computeDraftCurrent(draft);
  renderFoodConfirmationCard(target);
}

export function setDraftMultiplier(target = 'smart', mult = 1) {
  const draft = pendingDrafts[target];
  if (!draft) return;
  draft.multiplier = toNum(mult, 1) || 1;
  draft.current = computeDraftCurrent(draft);
  renderFoodConfirmationCard(target);
}

export function toggleDraftEdit(target = 'smart') {
  const draft = pendingDrafts[target];
  if (!draft) return;
  draft.editing = !draft.editing;
  renderFoodConfirmationCard(target);
}

export function updateDraftField(target, field, value) {
  const draft = pendingDrafts[target];
  if (!draft) return;

  if (field === 'slot') {
    draft.slot = value;
  } else if (field === 'saveAsRecipe') {
    draft.saveAsRecipe = Boolean(value);
  } else if (field === 'name') {
    draft.current.name = String(value);
  } else if (['kcal', 'protein', 'carbs', 'fat', 'fiber', 'sugar', 'salt'].includes(field)) {
    draft.current[field] = Math.max(0, toNum(value, 0));
  }

  const setPreview = (attr, text) => {
    const el = document.querySelector(`[data-ai-preview-${attr}="${target}"]`);
    if (el) el.textContent = text;
  };
  setPreview('name', draft.current.name || draft.sourceText);
  setPreview('slot', draft.slot);
  setPreview('kcal', `${Math.round(draft.current.kcal)} kcal`);
  setPreview('protein', `${draft.current.protein} g`);
  setPreview('carbs', `${draft.current.carbs} g`);
  setPreview('fat', `${draft.current.fat} g`);
  setPreview('fiber', `${draft.current.fiber} g`);
  setPreview('sugar', `${draft.current.sugar} g`);
  setPreview('salt', `${draft.current.salt} g`);
}

export async function confirmDraftAndLog(target = 'smart') {
  const draft = pendingDrafts[target];
  if (!draft) return;

  const entry = {
    slot: draft.slot || 'Oběd',
    name: String(draft.current.name || draft.sourceText).trim() || draft.sourceText,
    kcal: Math.max(0, toNum(draft.current.kcal, 0)),
    protein: Math.max(0, toNum(draft.current.protein, 0)),
    carbs: Math.max(0, toNum(draft.current.carbs, 0)),
    fat: Math.max(0, toNum(draft.current.fat, 0)),
    fiber: Math.max(0, toNum(draft.current.fiber, 0)),
    sugar: Math.max(0, toNum(draft.current.sugar, 0)),
    salt: Math.max(0, toNum(draft.current.salt, 0))
  };

  logFoodEntry(entry, draft.dateStr);

  let recipeQuotaFallback = false;
  if (draft.saveAsRecipe) {
    let thumb = '';
    if (draft.sourcePhotoFile) {
      try {
        thumb = await compressRecipeThumbnail(draft.sourcePhotoFile);
      } catch {
        thumb = '';
      }
    }
    const recipeObj = {
      id: uid(),
      ...entry,
      ...(draft.base?.ingredients?.length ? { ingredients: draft.base.ingredients } : {}),
      ...(draft.base?.steps?.length ? { steps: draft.base.steps } : {})
    };
    const res = saveRecipeWithQuotaFallback(recipeObj, thumb);
    recipeQuotaFallback = Boolean(res.quotaFallback);
    renderFood();
  }

  const inputId = target === 'quick' ? 'qf-text' : 'smart-food-input';
  const inputEl = document.getElementById(inputId);
  if (inputEl) inputEl.value = '';
  const fridgeEl = document.getElementById('fridge-chat-input');
  if (draft.base?.fromFridge && fridgeEl) fridgeEl.value = '';

  const wasPhoto = Boolean(draft.base?.fromPhoto);
  clearPendingConfirmation(target);
  if (wasPhoto) clearPendingFoodPhoto();

  if (recipeQuotaFallback) {
    showToast('Zapsáno! Paměť je skoro plná — recept uložen bez fotky.', 3800);
  } else {
    showToast(
      draft.saveAsRecipe
        ? `Zapsáno + uloženo do receptů: ${entry.name} (${Math.round(entry.kcal)} kcal)`
        : `Zapsáno: ${entry.name} (${Math.round(entry.kcal)} kcal)`
    );
  }

  if (target === 'quick') {
    onQuickConfirmed();
  } else {
    switchFoodTab('log');
  }
}

export async function saveDraftAsRecipeOnly(target = 'smart') {
  const draft = pendingDrafts[target];
  if (!draft) return;

  const entry = {
    slot: draft.slot || 'Oběd',
    name: String(draft.current.name || draft.sourceText).trim() || draft.sourceText,
    kcal: Math.max(0, toNum(draft.current.kcal, 0)),
    protein: Math.max(0, toNum(draft.current.protein, 0)),
    carbs: Math.max(0, toNum(draft.current.carbs, 0)),
    fat: Math.max(0, toNum(draft.current.fat, 0)),
    fiber: Math.max(0, toNum(draft.current.fiber, 0)),
    sugar: Math.max(0, toNum(draft.current.sugar, 0)),
    salt: Math.max(0, toNum(draft.current.salt, 0)),
    ...(draft.base?.ingredients?.length ? { ingredients: draft.base.ingredients } : {}),
    ...(draft.base?.steps?.length ? { steps: draft.base.steps } : {})
  };

  let thumb = '';
  if (draft.sourcePhotoFile) {
    try {
      thumb = await compressRecipeThumbnail(draft.sourcePhotoFile);
    } catch {
      thumb = '';
    }
  }

  const res = saveRecipeWithQuotaFallback({ id: uid(), ...entry }, thumb);
  renderFood();
  showToast(
    res.quotaFallback
      ? 'Recept uložen bez fotky (paměť je skoro plná).'
      : `Uloženo do Moje recepty: ${entry.name}`,
    3400
  );
}

export function recalcPendingDraft(target = 'smart') {
  const draft = pendingDrafts[target];
  if (!draft) return;

  if (draft.base?.fromFridge) {
    generateFridgeRecipe();
    return;
  }

  if (draft.base?.fromPhoto && pendingFoodPhoto?.file) {
    analyzePendingFoodPhoto();
    return;
  }

  requestAIFoodEstimate(target, {
    forceRefresh: true,
    customText: draft.sourceText,
    customSlot: draft.slot
  });
}

// ==================== RUČNÍ ZÁPIS ====================
export function addManualFood(saveAsRecipe = false) {
  const nameEl = document.getElementById('man-name');
  const name = nameEl?.value.trim() || '';
  if (!name) {
    showToast('Zadej název jídla');
    return;
  }

  const entry = {
    slot: document.getElementById('man-slot')?.value || 'Oběd',
    name,
    kcal: Math.max(0, toNum(document.getElementById('man-kcal')?.value, 0)),
    protein: Math.max(0, toNum(document.getElementById('man-pro')?.value, 0)),
    carbs: Math.max(0, toNum(document.getElementById('man-carb')?.value, 0)),
    fat: Math.max(0, toNum(document.getElementById('man-fat')?.value, 0)),
    fiber: Math.max(0, toNum(document.getElementById('man-fib')?.value, 0)),
    sugar: Math.max(0, toNum(document.getElementById('man-sug')?.value, 0)),
    salt: Math.max(0, toNum(document.getElementById('man-salt')?.value, 0))
  };

  logFoodEntry(entry, selectedFoodDate);

  let quotaFallback = false;
  if (saveAsRecipe) {
    const res = saveRecipeWithQuotaFallback({ id: uid(), ...entry }, pendingManualRecipePhoto);
    quotaFallback = Boolean(res.quotaFallback);
    clearManualRecipePhoto();
    renderFood();
  }

  ['man-name', 'man-kcal', 'man-pro', 'man-carb', 'man-fat', 'man-fib', 'man-sug', 'man-salt'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  if (quotaFallback) {
    showToast('Jídlo zapsáno. Paměť prohlížeče je skoro plná — recept uložen bez fotky.', 3800);
  } else {
    showToast(saveAsRecipe ? 'Zapsáno a uloženo do receptů' : 'Jídlo zapsáno');
  }
  switchFoodTab('log');
}

/**
 * Aplikuje potvrzený návrh kalorií a maker (např. z potvrzovací karty analýzy postavy).
 * Ukládá pouze číselné cíle do state.targets + volitelně state.profile.goal.
 */
export function applyNutritionTargetsProposal({ kcal, protein, carbs, fat, goal } = {}) {
  state.targets = {
    ...state.targets,
    kcal: Math.max(1200, Math.round(toNum(kcal, state.targets.kcal))),
    protein: Math.max(40, Math.round(toNum(protein, state.targets.protein))),
    carbs: Math.max(40, Math.round(toNum(carbs, state.targets.carbs))),
    fat: Math.max(30, Math.round(toNum(fat, state.targets.fat)))
  };

  if (['cut', 'maintain', 'bulk'].includes(goal)) {
    state.profile.goal = goal;
  }

  saveState();
  onDataChanged();
}
