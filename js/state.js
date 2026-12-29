export const STORAGE_KEY = 'life_os_v5_data';
export const TIMER_STORAGE_KEY = 'life_os_v5_timer_end';
export const AI_CACHE_KEY = 'life_os_ai_cache_v1';

export function formatISODate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO() {
  return formatISODate(new Date());
}

export function tomorrowISO() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return formatISODate(d);
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[m]);
}

export function toNum(val, fallback = 0) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (typeof val === 'string') {
    const cleaned = val.trim().replace(',', '.');
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }
  return fallback;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function guessMealSlotByTime(date = new Date()) {
  const h = date.getHours();
  if (h < 10) return 'Snídaně';
  if (h < 15) return 'Oběd';
  if (h < 18) return 'Svačina';
  return 'Večeře';
}

export function normalizeExerciseKey(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function getWaterTargetMl() {
  return state.profile?.gender === 'female' ? 2300 : 3000;
}

export function defaultWeeklyTemplate() {
  // Adaptivní startovní rytmus: 4 aktivní dny + 3 dny regenerace (ne přepálených 6 dní pro nováčky)
  return {
    1: { splitId: 'push', label: 'Push' },
    2: { splitId: 'rest', label: 'Volno' },
    3: { splitId: 'pull', label: 'Pull' },
    4: { splitId: 'rest', label: 'Volno' },
    5: { splitId: 'legs', label: 'Legs' },
    6: { splitId: 'muaythai', label: 'Kondice' },
    0: { splitId: 'rest', label: 'Volno' }
  };
}

export function defaultTrainingFocus() {
  return {
    summary: '',
    priorityMuscles: [],
    adjustments: [],
    comparisonSummary: '',
    updatedAt: ''
  };
}

export function defaultState() {
  return {
    profile: {
      gender: 'male',
      age: 20,
      height: 181,
      weight: 80,
      activity: 1.55,
      goal: 'maintain'
    },
    targets: {
      kcal: 2616,
      protein: 162,
      carbs: 328,
      fat: 73,
      fiber: 30,
      sugar: 50,
      salt: 6
    },
    geminiKey: '',
    water: {},
    todos: {},
    events: [],
    routines: [],
    meals: {},
    gifts: [],
    recipes: [
      {
        id: 'r1',
        name: 'Buldak Carbonara + 2 vejce + čedar',
        kcal: 780,
        protein: 32,
        carbs: 86,
        fat: 34,
        fiber: 4,
        sugar: 7,
        salt: 3.4
      },
      {
        id: 'r2',
        name: 'Kuřecí prsa 200g + Rýže 100g',
        kcal: 580,
        protein: 52,
        carbs: 79,
        fat: 5,
        fiber: 2,
        sugar: 1,
        salt: 0.8
      },
      {
        id: 'r3',
        name: 'Odtučněný tvaroh 250g + Banán',
        kcal: 275,
        protein: 31,
        carbs: 35,
        fat: 1,
        fiber: 3,
        sugar: 22,
        salt: 0.2
      }
    ],
    gym: {
      activeSplitId: 'push',
      splits: [
        {
          id: 'push',
          name: 'Push',
          exercises: [
            { id: 'e1', name: 'Bench press', sets: 4, reps: '6-8', weight: 70 },
            { id: 'e2', name: 'Tlaky jednoručkami šikmo', sets: 3, reps: '8-10', weight: 24 },
            { id: 'e3', name: 'Upažování na ramena', sets: 4, reps: '12-15', weight: 10 },
            { id: 'e4', name: 'Triceps stahování kladky', sets: 3, reps: '10-12', weight: 25 }
          ]
        },
        {
          id: 'pull',
          name: 'Pull',
          exercises: [
            { id: 'e5', name: 'Shyby / Stahování horní kladky', sets: 4, reps: '8-10', weight: 60 },
            { id: 'e6', name: 'Přítahy v předklonu', sets: 4, reps: '8-10', weight: 60 },
            { id: 'e7', name: 'Face pulls', sets: 3, reps: '15', weight: 20 },
            { id: 'e8', name: 'Biceps zdvihy s EZ osou', sets: 3, reps: '10-12', weight: 30 }
          ]
        },
        {
          id: 'legs',
          name: 'Legs',
          exercises: [
            { id: 'e9', name: 'Dřep s velkou činkou', sets: 4, reps: '6-8', weight: 80 },
            { id: 'e10', name: 'Rumunský mrtvý tah', sets: 3, reps: '8-10', weight: 70 },
            { id: 'e11', name: 'Leg press', sets: 3, reps: '10-12', weight: 140 },
            { id: 'e12', name: 'Výpony na lýtka', sets: 4, reps: '15', weight: 60 }
          ]
        },
        {
          id: 'muaythai',
          name: 'Muay Thai / Kondice',
          exercises: [
            { id: 'e13', name: 'Švihadlo (rozehřátí)', sets: 3, reps: '3 min', weight: 0 },
            { id: 'e14', name: 'Pytel – kombinace', sets: 5, reps: '3 min', weight: 0 },
            { id: 'e15', name: 'Core / Plank + zkracovačky', sets: 4, reps: '60 s', weight: 0 }
          ]
        }
      ],
      doneSets: {},
      history: [],
      exerciseStats: {},
      coachPlan: null,
      trainingFocus: defaultTrainingFocus(),
      weeklyTemplate: defaultWeeklyTemplate()
    }
  };
}

function normalizeMealItem(m) {
  if (!m || typeof m !== 'object') return null;
  const rawPhoto = typeof m.photo === 'string' ? m.photo.trim() : '';
  const safePhoto =
    rawPhoto &&
    rawPhoto.length <= 90000 &&
    (rawPhoto.startsWith('data:image/') || rawPhoto.startsWith('https://'))
      ? rawPhoto
      : '';

  const ingredients = Array.isArray(m.ingredients)
    ? m.ingredients.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 15)
    : [];
  const steps = Array.isArray(m.steps)
    ? m.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 10)
    : [];

  return {
    id: String(m.id || uid()),
    slot: String(m.slot || 'Oběd'),
    name: String(m.name || 'Jídlo').trim() || 'Jídlo',
    kcal: Math.max(0, toNum(m.kcal, 0)),
    protein: Math.max(0, toNum(m.protein, 0)),
    carbs: Math.max(0, toNum(m.carbs, 0)),
    fat: Math.max(0, toNum(m.fat, 0)),
    fiber: Math.max(0, toNum(m.fiber, 0)),
    sugar: Math.max(0, toNum(m.sugar, 0)),
    salt: Math.max(0, toNum(m.salt, 0)),
    ...(safePhoto ? { photo: safePhoto } : {}),
    ...(ingredients.length ? { ingredients } : {}),
    ...(steps.length ? { steps } : {})
  };
}

function normalizeTodoItem(t) {
  if (!t || typeof t !== 'object') return null;
  const item = {
    id: String(t.id || uid()),
    time: String(t.time || '12:00'),
    title: String(t.title || '').trim(),
    done: Boolean(t.done)
  };
  if (t.routineId) item.routineId = String(t.routineId);
  if (t.hidden) item.hidden = true;
  return item.title || item.routineId ? item : null;
}

function normalizeGiftItem(g) {
  if (!g || typeof g !== 'object' || !g.title) return null;
  const wp = g.watchPrice && typeof g.watchPrice === 'object' ? g.watchPrice : {};
  const targetPrice = wp.targetPriceCzk !== null && wp.targetPriceCzk !== undefined && wp.targetPriceCzk !== ''
    ? Math.max(0, Math.round(toNum(wp.targetPriceCzk, 0)))
    : null;

  return {
    id: String(g.id || uid()),
    title: String(g.title).trim(),
    recipient: String(g.recipient || '').trim(),
    budgetCzk: Math.max(0, Math.round(toNum(g.budgetCzk, 0))),
    note: String(g.note || '').trim(),
    searchQuery: String(g.searchQuery || g.title).trim(),
    purchased: Boolean(g.purchased),
    watchPrice: {
      enabled: Boolean(wp.enabled),
      targetPriceCzk: targetPrice,
      lastCheckedAt: String(wp.lastCheckedAt || '')
    },
    createdAt: String(g.createdAt || todayISO())
  };
}

export function mergeState(parsed) {
  const def = defaultState();
  if (!parsed || typeof parsed !== 'object') return def;

  const p = parsed.profile || {};
  const t = parsed.targets || {};

  const profile = {
    gender: p.gender === 'female' ? 'female' : 'male',
    age: clamp(Math.round(toNum(p.age, def.profile.age)), 10, 120),
    height: clamp(Math.round(toNum(p.height, def.profile.height)), 100, 250),
    weight: clamp(toNum(p.weight, def.profile.weight), 25, 300),
    activity: clamp(toNum(p.activity, def.profile.activity), 1.1, 2.5),
    goal: ['cut', 'maintain', 'bulk'].includes(p.goal) ? p.goal : 'maintain'
  };

  const targets = {
    kcal: Math.max(800, Math.round(toNum(t.kcal, def.targets.kcal))),
    protein: Math.max(10, Math.round(toNum(t.protein, def.targets.protein))),
    carbs: Math.max(10, Math.round(toNum(t.carbs, def.targets.carbs))),
    fat: Math.max(10, Math.round(toNum(t.fat, def.targets.fat))),
    fiber: Math.max(5, Math.round(toNum(t.fiber, def.targets.fiber))),
    sugar: Math.max(5, Math.round(toNum(t.sugar, def.targets.sugar))),
    salt: Math.max(1, +toNum(t.salt, def.targets.salt).toFixed(1))
  };

  const water = {};
  if (parsed.water && typeof parsed.water === 'object') {
    for (const [k, v] of Object.entries(parsed.water)) {
      water[k] = Math.max(0, Math.round(toNum(v, 0)));
    }
  }

  const todos = {};
  if (parsed.todos && typeof parsed.todos === 'object') {
    for (const [dateKey, list] of Object.entries(parsed.todos)) {
      if (Array.isArray(list)) {
        todos[dateKey] = list.map(normalizeTodoItem).filter(Boolean);
      }
    }
  }

  const events = Array.isArray(parsed.events)
    ? parsed.events
        .filter((e) => e && typeof e === 'object' && e.title)
        .map((e) => ({
          id: String(e.id || uid()),
          title: String(e.title).trim(),
          date: String(e.date || todayISO()),
          time: String(e.time || '12:00')
        }))
    : [];

  const routines = Array.isArray(parsed.routines)
    ? parsed.routines
        .filter((r) => r && typeof r === 'object' && r.title)
        .map((r) => ({
          id: String(r.id || uid()),
          title: String(r.title).trim(),
          time: String(r.time || '08:00'),
          enabled: r.enabled !== false
        }))
    : [];

  const meals = {};
  if (parsed.meals && typeof parsed.meals === 'object') {
    for (const [dateKey, list] of Object.entries(parsed.meals)) {
      if (Array.isArray(list)) {
        meals[dateKey] = list.map(normalizeMealItem).filter(Boolean);
      }
    }
  }

  const recipes = Array.isArray(parsed.recipes)
    ? parsed.recipes.map(normalizeMealItem).filter(Boolean)
    : def.recipes;

  const gifts = Array.isArray(parsed.gifts)
    ? parsed.gifts.map(normalizeGiftItem).filter(Boolean)
    : [];

  const rawSplits = Array.isArray(parsed.gym?.splits) && parsed.gym.splits.length
    ? parsed.gym.splits
    : def.gym.splits;

  const splits = rawSplits
    .filter((s) => s && typeof s === 'object')
    .map((s) => ({
      id: String(s.id || uid()),
      name: String(s.name || 'Split').trim() || 'Split',
      exercises: Array.isArray(s.exercises)
        ? s.exercises
            .filter((ex) => ex && typeof ex === 'object' && ex.name)
            .map((ex) => ({
              id: String(ex.id || uid()),
              name: String(ex.name).trim(),
              sets: clamp(Math.round(toNum(ex.sets, 3)), 1, 12),
              reps: String(ex.reps || '10').trim() || '10',
              weight: Math.max(0, toNum(ex.weight, 0))
            }))
        : []
    }));

  const safeSplits = splits.length ? splits : def.gym.splits;
  const requestedSplitId = parsed.gym?.activeSplitId;
  const activeSplitId = safeSplits.some((s) => s.id === requestedSplitId)
    ? requestedSplitId
    : safeSplits[0].id;

  const doneSets = parsed.gym?.doneSets && typeof parsed.gym.doneSets === 'object'
    ? parsed.gym.doneSets
    : {};

  const history = Array.isArray(parsed.gym?.history)
    ? parsed.gym.history
        .filter((h) => h && typeof h === 'object')
        .map((h) => ({
          id: String(h.id || uid()),
          date: String(h.date || todayISO()),
          splitName: String(h.splitName || 'Trénink'),
          ...(h.splitId ? { splitId: String(h.splitId) } : {}),
          sets: Math.max(0, Math.round(toNum(h.sets, 0))),
          ...(h.estimatedMinutes ? { estimatedMinutes: Math.max(5, Math.round(toNum(h.estimatedMinutes, 0))) } : {})
        }))
    : [];

  const rawFocus = parsed.gym?.trainingFocus && typeof parsed.gym.trainingFocus === 'object'
    ? parsed.gym.trainingFocus
    : {};
  const trainingFocus = {
    summary: String(rawFocus.summary || '').trim(),
    priorityMuscles: Array.isArray(rawFocus.priorityMuscles)
      ? rawFocus.priorityMuscles.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
      : [],
    adjustments: Array.isArray(rawFocus.adjustments)
      ? rawFocus.adjustments.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
      : [],
    comparisonSummary: String(rawFocus.comparisonSummary || '').trim(),
    updatedAt: String(rawFocus.updatedAt || '').trim()
  };

  const defWeek = defaultWeeklyTemplate();
  const rawWeek = parsed.gym?.weeklyTemplate && typeof parsed.gym.weeklyTemplate === 'object'
    ? parsed.gym.weeklyTemplate
    : {};
  const weeklyTemplate = {};
  for (const dayKey of [0, 1, 2, 3, 4, 5, 6]) {
    const entry = rawWeek[dayKey] || rawWeek[String(dayKey)] || defWeek[dayKey];
    weeklyTemplate[dayKey] = {
      splitId: String(entry?.splitId || defWeek[dayKey].splitId),
      label: String(entry?.label || defWeek[dayKey].label)
    };
  }

  let coachPlan = null;
  const rawPlan = parsed.gym?.coachPlan;
  if (rawPlan && typeof rawPlan === 'object' && rawPlan.date) {
    const planExercises = Array.isArray(rawPlan.exercises)
      ? rawPlan.exercises
          .filter((ex) => ex && typeof ex === 'object' && ex.name)
          .map((ex) => ({
            id: String(ex.id || uid()),
            name: String(ex.name).trim(),
            sets: clamp(Math.round(toNum(ex.sets, 3)), 1, 12),
            reps: String(ex.reps || '10').trim() || '10',
            weight: Math.max(0, toNum(ex.weight, 0)),
            ...(ex.note ? { note: String(ex.note).trim() } : {}),
            ...(ex.muscleGroup ? { muscleGroup: String(ex.muscleGroup).trim() } : {})
          }))
      : [];
    coachPlan = {
      date: String(rawPlan.date),
      splitId: String(rawPlan.splitId || activeSplitId),
      title: String(rawPlan.title || 'Dnešní trénink').trim(),
      reason: String(rawPlan.reason || '').trim(),
      estimatedMinutes: clamp(Math.round(toNum(rawPlan.estimatedMinutes, 45)), 10, 180),
      focusTags: Array.isArray(rawPlan.focusTags)
        ? rawPlan.focusTags.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6)
        : [],
      source: rawPlan.source === 'ai' ? 'ai' : 'auto',
      exercises: planExercises
    };
  }

  const exerciseStats = {};
  if (parsed.gym?.exerciseStats && typeof parsed.gym.exerciseStats === 'object') {
    for (const [key, val] of Object.entries(parsed.gym.exerciseStats)) {
      if (!val || typeof val !== 'object') continue;
      const fb = ['easy', 'ok', 'hard'].includes(val.lastFeedback) ? val.lastFeedback : '';
      exerciseStats[normalizeExerciseKey(key)] = {
        loggedCount: Math.max(0, Math.round(toNum(val.loggedCount, 0))),
        lastWeight: Math.max(0, toNum(val.lastWeight, 0)),
        lastFeedback: fb,
        suggestedWeight: Math.max(0, toNum(val.suggestedWeight, 0)),
        updatedAt: String(val.updatedAt || '')
      };
    }
  }

  return {
    ...def,
    ...parsed,
    profile,
    targets,
    geminiKey: typeof parsed.geminiKey === 'string' ? parsed.geminiKey.trim() : '',
    water,
    todos,
    events,
    routines,
    meals,
    gifts,
    recipes,
    gym: {
      activeSplitId,
      splits: safeSplits,
      doneSets,
      history,
      exerciseStats,
      coachPlan,
      trainingFocus,
      weeklyTemplate
    }
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return mergeState(JSON.parse(raw));
  } catch {
    return defaultState();
  }
}

export let state = loadState();

export function replaceState(nextState) {
  state = nextState;
  saveState();
}

export function saveState({ silent = false } = {}) {
  const serialized = JSON.stringify(state);
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
    return true;
  } catch (err) {
    // Pojistka při plném localStorage: nejdřív zkus uvolnit volitelnou AI cache a uložit znovu
    try {
      localStorage.removeItem(AI_CACHE_KEY);
      localStorage.setItem(STORAGE_KEY, serialized);
      return true;
    } catch (retryErr) {
      console.warn('Chyba při ukládání stavu (quota):', err, retryErr);
      if (!silent) {
        showToast('Paměť prohlížeče je plná — změna se nepodařila uložit.');
      }
      return false;
    }
  }
}

/**
 * Sdílená komprese obrázku přes <canvas> (vrací JPEG dataUrl i čistý base64).
 * Dočasná URL i canvas se ihned po převodu uvolní z paměti.
 */
export function compressImageToDataUrl(file, { maxSide = 1024, quality = 0.78 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      return reject(new Error('Vybraný soubor není obrázek'));
    }

    const tempUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const scale = maxSide / Math.max(width, height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas není dostupný');
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';

        canvas.width = 0;
        canvas.height = 0;
        URL.revokeObjectURL(tempUrl);

        resolve({ mimeType: 'image/jpeg', dataUrl, base64 });
      } catch (err) {
        URL.revokeObjectURL(tempUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      reject(new Error('Obrázek se nepodařilo načíst'));
    };

    img.src = tempUrl;
  });
}

/**
 * Vytvoří malou lehkou miniaturu receptu (~10–25 KB), aby nezaplnila localStorage.
 */
export async function compressRecipeThumbnail(file) {
  let out = await compressImageToDataUrl(file, { maxSide: 280, quality: 0.72 });
  if (out.dataUrl.length > 42000) {
    out = await compressImageToDataUrl(file, { maxSide: 200, quality: 0.58 });
  }
  return out.dataUrl;
}

/**
 * Rychlá komprese fotky před odesláním do Gemini Vision (výhradně v RAM).
 * Zmenší fotky z galerie na ~60–150 KB, aby nepadaly na mobilním uploadu a timeoutu.
 */
export async function compressVisionPhoto(file) {
  let out = await compressImageToDataUrl(file, { maxSide: 768, quality: 0.7 });
  if (out.base64.length > 220000) {
    out = await compressImageToDataUrl(file, { maxSide: 640, quality: 0.6 });
  }
  return out;
}

export function resetState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(TIMER_STORAGE_KEY);
  } catch {
    // Ignore storage errors on reset
  }
  state = defaultState();
  saveState();
}

export function getDayTotals(dateStr) {
  const list = state.meals[dateStr] || [];
  return list.reduce(
    (acc, m) => ({
      kcal: acc.kcal + toNum(m.kcal, 0),
      protein: acc.protein + toNum(m.protein, 0),
      carbs: acc.carbs + toNum(m.carbs, 0),
      fat: acc.fat + toNum(m.fat, 0),
      fiber: acc.fiber + toNum(m.fiber, 0),
      sugar: acc.sugar + toNum(m.sugar, 0),
      salt: acc.salt + toNum(m.salt, 0)
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, salt: 0 }
  );
}

export function exportStateToFile() {
  const safeCopy = { ...state };
  delete safeCopy.geminiKey;

  const blob = new Blob([JSON.stringify(safeCopy, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `life-backup-${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function importStateFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('Chybí soubor'));
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const preservedKey = state.geminiKey || '';
        const merged = mergeState(parsed);
        if (!merged.geminiKey && preservedKey) {
          merged.geminiKey = preservedKey;
        }
        replaceState(merged);
        resolve(merged);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Soubor se nepodařilo načíst'));
    reader.readAsText(file);
  });
}

let toastTimer = null;
export function showToast(msg, duration = 2800) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}
