import { state, AI_CACHE_KEY, toNum, clamp } from './state.js';

export const AI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash'
];

export const AI_VISION_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-3.8-flash',
  'gemini-2.5-flash'
];

export const AI_TIMEOUT_MS = 9000;
export const AI_VISION_TIMEOUT_MS = 26000;
const AI_VISION_PER_ATTEMPT_MS = 12000;
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 dní
const CACHE_MAX_ENTRIES = 100;
const FOOD_PROMPT_VERSION = 'food_v1';

// Zapamatování naposledy funkčního modelu v RAM (urychlí všechny další volání bez čekání na 404/fallback)
let lastWorkingTextModel = '';
let lastWorkingVisionModel = '';

export class AIError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AIError';
    this.code = code;
  }
}

export function normalizeFoodQuery(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ');
}

function readCacheStore() {
  try {
    const raw = localStorage.getItem(AI_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeCacheStore(store) {
  try {
    const entries = Object.entries(store);
    if (entries.length > CACHE_MAX_ENTRIES) {
      entries.sort((a, b) => (b[1]?.lastUsed || 0) - (a[1]?.lastUsed || 0));
      const trimmed = Object.fromEntries(entries.slice(0, CACHE_MAX_ENTRIES));
      localStorage.setItem(AI_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(AI_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues for optional AI cache
  }
}

export function getCachedFoodEstimate(query) {
  const norm = normalizeFoodQuery(query);
  if (!norm) return null;
  const key = `${FOOD_PROMPT_VERSION}:${norm}`;
  const store = readCacheStore();
  const hit = store[key];
  if (!hit || !hit.data) return null;

  if (Date.now() - (hit.savedAt || 0) > CACHE_TTL_MS) {
    delete store[key];
    writeCacheStore(store);
    return null;
  }

  hit.lastUsed = Date.now();
  writeCacheStore(store);
  return {
    ...structuredCloneSafe(hit.data),
    fromCache: true
  };
}

export function setCachedFoodEstimate(query, data) {
  const norm = normalizeFoodQuery(query);
  if (!norm) return;
  const key = `${FOOD_PROMPT_VERSION}:${norm}`;
  const store = readCacheStore();
  store[key] = {
    savedAt: Date.now(),
    lastUsed: Date.now(),
    data: structuredCloneSafe(data)
  };
  writeCacheStore(store);
}

export function clearAICache() {
  try {
    localStorage.removeItem(AI_CACHE_KEY);
    return true;
  } catch {
    return false;
  }
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function prioritizeModels(models, preferred) {
  if (!preferred || !models.includes(preferred)) return models;
  return [preferred, ...models.filter((m) => m !== preferred)];
}

function extractBalancedJsonObject(str) {
  let start = -1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start !== -1) {
          return str.slice(start, i + 1);
        }
      }
    }
  }

  // Fallback na jednoduchý regex, pokud by chyběla koncová složená závorka
  const fallbackMatch = str.match(/\{[\s\S]*\}/);
  return fallbackMatch ? fallbackMatch[0] : '';
}

function repairJsonSyntax(candidate) {
  return String(candidate || '')
    .replace(/^\uFEFF/, '')
    .replace(/,\s*([}\]])/g, '$1')
    .trim();
}

export function extractJsonObject(rawText) {
  const withoutFences = String(rawText || '')
    .replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1')
    .replace(/^\uFEFF/, '')
    .trim();

  if (!withoutFences) {
    throw new AIError('BAD_JSON', 'AI vrátilo prázdnou odpověď.');
  }

  // 1. Přímý parse
  try {
    const direct = JSON.parse(withoutFences);
    if (direct && typeof direct === 'object') return direct;
  } catch {
    // Continue to tolerant extraction
  }

  // 2. Oprava koncových čárek přímo
  try {
    const repairedDirect = JSON.parse(repairJsonSyntax(withoutFences));
    if (repairedDirect && typeof repairedDirect === 'object') return repairedDirect;
  } catch {
    // Continue to outer brace extraction
  }

  // 3. Vytažení vnějšího vyváženého { ... } + oprava koncových čárek
  const extracted = extractBalancedJsonObject(withoutFences);
  if (!extracted) {
    throw new AIError('BAD_JSON', 'AI vrátilo nečitelný formát odpovědi.');
  }

  try {
    const parsed = JSON.parse(repairJsonSyntax(extracted));
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Fall through
  }

  throw new AIError('BAD_JSON', 'AI vrátilo neplatný JSON.');
}

/**
 * Univerzální Gemini REST klient (text + multimodální fotky).
 * API klíč posílá výhradně přes hlavičku `x-goog-api-key`.
 * Podporuje per-attempt timeout, tolerantní JSON parsování a plynulý fallback
 * na záložní model i při prázdné nebo nečitelné JSON odpovědi.
 */
export async function callGemini({
  contents,
  systemInstruction = null,
  models = AI_MODELS,
  timeoutMs = AI_TIMEOUT_MS,
  perAttemptTimeoutMs = null,
  isVision = false,
  expectJson = false,
  disableThinking = true,
  generationConfig = {}
}) {
  const apiKey = (state.geminiKey || '').trim();
  if (!apiKey) {
    throw new AIError('NO_KEY', 'Nejdřív zadej Gemini API klíč v Více → Nastavení.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AIError('OFFLINE', 'Jsi offline — použij lokální odhad.');
  }

  const orderedModels = prioritizeModels(
    models,
    isVision ? lastWorkingVisionModel : lastWorkingTextModel
  );
  const deadline = Date.now() + timeoutMs;
  const timeoutSec = Math.round(timeoutMs / 1000);
  let lastError = null;
  let lastModel = orderedModels[0] || '';
  let lastRawSnippet = '';

  for (let i = 0; i < orderedModels.length; i++) {
    const model = orderedModels[i];
    lastModel = model;
    const remaining = deadline - Date.now();
    if (remaining <= 400) {
      lastError = new AIError(
        'TIMEOUT',
        `AI neodpovědělo do ${timeoutSec} s (poslední model: ${lastModel}). Zkus to znovu.`
      );
      break;
    }

    const attemptBudget =
      perAttemptTimeoutMs && i < orderedModels.length - 1
        ? Math.min(remaining, perAttemptTimeoutMs)
        : remaining;

    const tryRequest = async (useThinkingOverride) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(1000, attemptBudget));

      try {
        const genCfg = {
          temperature: 0.2,
          maxOutputTokens: 600,
          ...generationConfig
        };
        if (useThinkingOverride && disableThinking && model.startsWith('gemini-2.5-')) {
          genCfg.thinkingConfig = { thinkingBudget: 0 };
        }

        const payload = {
          contents,
          generationConfig: genCfg
        };

        if (systemInstruction) {
          payload.systemInstruction = { parts: [{ text: systemInstruction }] };
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey
          },
          body: JSON.stringify(payload),
          signal: controller.signal
        });

        clearTimeout(timer);
        return res;
      } catch (err) {
        clearTimeout(timer);
        throw err;
      }
    };

    try {
      let res = await tryRequest(true);

      if (res.status === 400 && disableThinking && model.startsWith('gemini-2.5-')) {
        let errPreview = '';
        try {
          const j = await res.clone().json();
          errPreview = j?.error?.message || '';
        } catch {
          // Ignore clone parse
        }
        if (/thinking/i.test(errPreview)) {
          res = await tryRequest(false);
        }
      }

      if (!res.ok) {
        let apiMsg = '';
        try {
          const errJson = await res.json();
          apiMsg = errJson?.error?.message || '';
        } catch {
          // Ignore non-JSON error body
        }
        lastRawSnippet = apiMsg.slice(0, 220);

        if (res.status === 401 || res.status === 403) {
          throw new AIError(
            'AUTH',
            'Neplatný nebo zamítnutý Gemini API klíč. Zkontroluj ho v Více → Nastavení.'
          );
        }

        if (res.status === 404 || (res.status === 400 && /model|not found|unsupported/i.test(apiMsg))) {
          lastError = new AIError('MODEL_UNAVAILABLE', `Model ${model} není dostupný.`);
          continue;
        }

        if (res.status === 429) {
          lastError = new AIError(
            'RATE_LIMIT',
            `Překročen limit požadavků Gemini API (poslední model: ${model}). Počkej chvilku a zkus to znovu.`
          );
          if (i < orderedModels.length - 1 && deadline - Date.now() > 2500) {
            continue;
          }
          break;
        }

        if (res.status >= 500 && i < orderedModels.length - 1 && deadline - Date.now() > 2500) {
          lastError = new AIError('SERVER', `Server Gemini dočasně neodpovídá (${model}).`);
          continue;
        }

        lastError = new AIError('HTTP', `Chyba Gemini API (${res.status}, model: ${model}). Zkus to znovu.`);
        break;
      }

      const data = await res.json();
      const text = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('')
        .trim();

      if (!text) {
        lastRawSnippet = JSON.stringify(data?.candidates?.[0]?.finishReason || data?.promptFeedback || 'EMPTY').slice(0, 220);
        lastError = new AIError('EMPTY', `Gemini nevrátilo žádný obsah (poslední model: ${model}). Zkus to znovu.`);
        if (i < orderedModels.length - 1 && deadline - Date.now() > 2500) {
          continue;
        }
        break;
      }

      let parsedJson = null;
      if (expectJson) {
        try {
          parsedJson = extractJsonObject(text);
        } catch (jsonErr) {
          lastRawSnippet = text.slice(0, 260);
          lastError = new AIError(
            'BAD_JSON',
            `AI vrátilo nečitelný JSON (poslední model: ${model}). Zkus to prosím znovu.`
          );
          if (i < orderedModels.length - 1 && deadline - Date.now() > 2500) {
            continue;
          }
          break;
        }
      }

      if (isVision) lastWorkingVisionModel = model;
      else lastWorkingTextModel = model;

      return { text, json: parsedJson, model, raw: data };
    } catch (err) {
      if (err instanceof AIError) {
        if (err.code === 'AUTH' || err.code === 'NO_KEY' || err.code === 'OFFLINE') throw err;
        lastError = err;
        continue;
      }
      if (err?.name === 'AbortError') {
        lastRawSnippet = `AbortError (${Math.round(attemptBudget / 1000)}s limit)`;
        lastError = new AIError(
          'TIMEOUT',
          `AI neodpovědělo do ${timeoutSec} s (poslední model: ${model}). Zkus to znovu.`
        );
        if (i < orderedModels.length - 1 && deadline - Date.now() > 3000) {
          continue;
        }
        break;
      }
      lastRawSnippet = String(err?.message || err || 'NetworkError').slice(0, 220);
      lastError = new AIError('NETWORK', `Nepodařilo se spojit s Gemini API (${model}). Zkontroluj internet.`);
      break;
    }
  }

  console.warn(
    `[Life OS AI] Selhaly všechny modely (poslední: ${lastModel}, chyba: ${lastError?.code || 'UNKNOWN'}). Raw:`,
    lastRawSnippet || '(prázdná odpověď)'
  );
  throw (
    lastError ||
    new AIError('UNKNOWN', `Nepodařilo se získat odpověď z Gemini API (poslední model: ${lastModel}).`)
  );
}

function sanitizeFoodEstimate(obj, originalText, model) {
  const kcal = Math.max(0, Math.round(toNum(obj.kcal, 0)));
  const protein = Math.max(0, +toNum(obj.protein, 0).toFixed(1));
  const carbs = Math.max(0, +toNum(obj.carbs, 0).toFixed(1));
  const fat = Math.max(0, +toNum(obj.fat, 0).toFixed(1));
  const fiber = Math.max(0, +toNum(obj.fiber, 0).toFixed(1));
  const sugar = Math.max(0, +toNum(obj.sugar, 0).toFixed(1));
  const salt = Math.max(0, +toNum(obj.salt, 0).toFixed(2));

  const assumptions = Array.isArray(obj.assumptions)
    ? obj.assumptions.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 6)
    : [];

  const hf = obj.hiddenFats && typeof obj.hiddenFats === 'object' ? obj.hiddenFats : {};
  const hfKcal = Math.min(kcal, Math.max(0, Math.round(toNum(hf.kcal, 0))));
  const hfFat = Math.min(fat, Math.max(0, +toNum(hf.fat, 0).toFixed(1)));
  const hfIncluded = Boolean(hf.included) && (hfKcal > 0 || hfFat > 0);
  const hfLabel = String(hf.label || '').trim() || 'Tuk na přípravu (máslo / olej)';

  const confidence = ['high', 'medium', 'low'].includes(obj.confidence)
    ? obj.confidence
    : 'medium';

  if (!assumptions.length) {
    assumptions.push(`Odhad na základě popisu: „${originalText}“`);
  }

  return {
    name: String(obj.name || originalText).trim() || originalText,
    kcal,
    protein,
    carbs,
    fat,
    fiber,
    sugar,
    salt,
    assumptions,
    hiddenFats: {
      included: hfIncluded,
      label: hfLabel,
      kcal: hfIncluded ? hfKcal : 0,
      fat: hfIncluded ? hfFat : 0
    },
    confidence,
    model
  };
}

const FOOD_SYSTEM_PROMPT = `Jsi přesný český nutriční specialista. Tvým úkolem je odhadnout nutriční hodnoty popsaného jídla a transparentně uvést všechny předpoklady předtím, než je uživatel potvrdí k zápisu.

PRAVIDLA PRO PŘÍPRAVU A SKRYTÉ TUKY:
1. Vždy zohledni způsob tepelné úpravy a skryté tuky:
   - Pokud jídlo obsahuje smažení, restování, opékání na pánvi, míchaná vejce, volské oko, řízek, palačinky, nebo zmínku o másle/oleji/sádle, VŽDY započítej realistické množství tuku (typicky 10–15 g másla ≈ 75–110 kcal a 8–12 g tuků, nebo 1 lžíce oleje ≈ 10 g = 90 kcal a 10 g tuků), POKUD uživatel výslovně neuvedl „na sucho“, „bez oleje“, „vařené“, „v páře“ nebo „horkovzdušná fritéza bez tuku“.
   - Pokud jídlo skrytý tuk z přípravy obsahuje, zahrň ho do celkových hodnot kcal a fat A SOUČASNĚ ho přesně vyčísli v objektu "hiddenFats" (included: true, label, kcal, fat), aby si ho uživatel mohl případně jedním kliknutím odečíst.
   - Pokud jídlo žádný přidaný tuk z přípravy neobsahuje (např. tvaroh s banánem, vařené brambory, grilované na sucho), nastav hiddenFats.included = false, kcal = 0, fat = 0.
2. U surovin bez uvedené gramáže zvol běžnou českou porci a jasně ji napiš do pole "assumptions".
3. Rozlišuj syrovou vs. vařenou hmotnost u rýže/těstovin/masa a stručně uveď v "assumptions", se kterou variantou jsi počítal.
4. Vrať POUZE čistý validní JSON objekt přesně v tomto tvaru (česky, bez markdownu):
{
  "name": "Stručný český název jídla",
  "kcal": 0,
  "protein": 0,
  "carbs": 0,
  "fat": 0,
  "fiber": 0,
  "sugar": 0,
  "salt": 0,
  "assumptions": ["Předpoklad 1 (gramáž a kalorie)", "Předpoklad 2 (tepelná úprava / tuk)"],
  "hiddenFats": {
    "included": false,
    "label": "např. Máslo na smažení (~12 g)",
    "kcal": 0,
    "fat": 0
  },
  "confidence": "high"
}`;

/**
 * Vrátí strukturovaný odhad jídla včetně předpokladů a skrytých tuků.
 * Nikdy jídlo samo nezapisuje — výsledek slouží pro potvrzovací kartu v js/food.js.
 */
export async function estimateFoodWithAI(text, { forceRefresh = false } = {}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new AIError('EMPTY_INPUT', 'Napiš popis jídla.');
  }

  if (!forceRefresh) {
    const cached = getCachedFoodEstimate(cleanText);
    if (cached) return cached;
  }

  const { json: parsed, model } = await callGemini({
    systemInstruction: FOOD_SYSTEM_PROMPT,
    contents: [
      {
        role: 'user',
        parts: [{ text: `Odhadni nutriční hodnoty pro toto jídlo: "${cleanText}"` }]
      }
    ],
    expectJson: true,
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      maxOutputTokens: 650
    }
  });

  const sanitized = sanitizeFoodEstimate(parsed, cleanText, model);
  setCachedFoodEstimate(cleanText, sanitized);

  return {
    ...sanitized,
    fromCache: false
  };
}

// ==================== GYM AI COACH ====================
const VALID_MUSCLE_GROUPS = ['chest', 'back', 'shoulders', 'arms', 'legs', 'core', 'cardio'];

function sanitizeCoachExercise(ex, fallbackWeight = 0) {
  const mg = String(ex.muscleGroup || '').toLowerCase().trim();
  return {
    ...(ex.id ? { id: String(ex.id) } : {}),
    name: String(ex.name || 'Cvik').trim() || 'Cvik',
    sets: clamp(Math.round(toNum(ex.sets, 3)), 1, 10),
    reps: String(ex.reps || '8-12').trim() || '8-12',
    weight: Math.max(0, +toNum(ex.weight, fallbackWeight).toFixed(1)),
    note: String(ex.note || '').trim(),
    ...(VALID_MUSCLE_GROUPS.includes(mg) ? { muscleGroup: mg } : {})
  };
}

const GYM_SWAP_SYSTEM_PROMPT = `Jsi zkušený český silový a kondiční trenér (AI Coach).
Uživatel chce vyměnit jeden konkrétní cvik v dnešním tréninku. Vyber nejvhodnější náhradní cvik na STEJNOU cílovou partii, který respektuje jeho důvod (např. bolest kloubu, obsazený stroj, nechce konkrétní cvik) a NEOPAKUJE žádný cvik, který už v dnešním plánu je.
Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "name": "Název náhradního cviku česky",
  "sets": 4,
  "reps": "8-10",
  "weight": 24,
  "muscleGroup": "chest | back | shoulders | arms | legs | core | cardio",
  "note": "Krátký důvod (1 věta), proč je tento cvik dobrá a šetrná náhrada."
}`;

export async function swapExerciseWithAI({
  exercise,
  planTitle,
  currentExercises = [],
  reason = '',
  trainingFocus = null
}) {
  const focusText = trainingFocus?.priorityMuscles?.length
    ? `Dlouhodobé priority postavy: ${trainingFocus.priorityMuscles.join(', ')}.`
    : '';
  const existingNames = currentExercises.map((e) => e.name).join(', ');

  const userMsg = `Dnešní plán: ${planTitle}.
Cvik k výměně: ${exercise.name} (${exercise.sets}×${exercise.reps}, aktuální váha ${exercise.weight} kg).
Důvod / požadavek uživatele: "${reason || 'chce jinou alternativu na stejnou partii'}".
Ostatní cviky v dnešním plánu (neopakuj je): ${existingNames}.
${focusText}
Navrhni 1 konkrétní náhradní cvik s realistickou startovní vahou v kg (nebo 0 pro vlastní váhu).`;

  const { json: parsed } = await callGemini({
    systemInstruction: GYM_SWAP_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts: [{ text: userMsg }] }],
    expectJson: true,
    generationConfig: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      maxOutputTokens: 350
    }
  });

  return sanitizeCoachExercise(parsed, exercise.weight || 0);
}

const GYM_DURATION_SYSTEM_PROMPT = `Jsi český silový a kondiční trenér (AI Coach). Uprav délku dnešního tréninku na přesně požadovaný čas (kratší NEBO delší než původní plán, včetně rozcvičení a pauz).
- Při ZKRÁCENÍ zachovej hlavní vícekloubové cviky a prioritní partie; zkrať počet sérií nebo vypusť doplňkové izolované cviky.
- Při PRODLOUŽENÍ přidej smysluplné doplňkové série nebo 1–2 cílené cviky na prioritní partie uživatele a respektuj jeho pohlaví a úroveň.
Vrať POUZE čistý validní JSON objekt bez markdownu:
{
  "title": "Název upraveného tréninku",
  "reason": "1–2 věty česky, jak jsi upravil objem/cviky pro novou délku tréninku.",
  "estimatedMinutes": 45,
  "exercises": [
    { "id": "původní id pokud cvik zůstal", "name": "Název cviku", "sets": 3, "reps": "8-10", "weight": 60, "muscleGroup": "chest | back | shoulders | arms | legs | core | cardio", "note": "" }
  ]
}`;

export async function adjustWorkoutDurationWithAI({
  plan,
  targetMinutes,
  trainingFocus = null,
  profile = null
}) {
  const mins = clamp(Math.round(toNum(targetMinutes, 45)), 15, 120);
  const direction = mins > plan.estimatedMinutes ? 'PRODLOUŽIT' : 'ZKRÁTIT';
  const focusText = trainingFocus?.priorityMuscles?.length
    ? `Prioritní partie postavy: ${trainingFocus.priorityMuscles.join(', ')}.`
    : '';
  const profileText = profile
    ? `Profil uživatele: ${profile.gender === 'female' ? 'žena' : 'muž'}, ${profile.weight} kg.`
    : '';

  const userMsg = `Aktuální dnešní trénink: "${plan.title}" (odhad ${plan.estimatedMinutes} min).
Požadavek: ${direction} trénink na ~${mins} minut.
${profileText}
${focusText}
Aktuální cviky:
${JSON.stringify(plan.exercises.map((e) => ({ id: e.id, name: e.name, sets: e.sets, reps: e.reps, weight: e.weight })))}
Uprav trénink přesně na ~${mins} minut.`;

  const { json: parsed } = await callGemini({
    systemInstruction: GYM_DURATION_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts: [{ text: userMsg }] }],
    timeoutMs: 12000,
    perAttemptTimeoutMs: 7000,
    expectJson: true,
    generationConfig: {
      temperature: 0.28,
      responseMimeType: 'application/json',
      maxOutputTokens: 850
    }
  });

  const exercises = Array.isArray(parsed.exercises) && parsed.exercises.length
    ? parsed.exercises.map((ex) => sanitizeCoachExercise(ex)).slice(0, 8)
    : plan.exercises;

  return {
    title: String(parsed.title || `${plan.title} (${mins} min)`).trim(),
    reason: String(parsed.reason || `Délka tréninku upravena na ~${mins} min.`).trim(),
    estimatedMinutes: clamp(Math.round(toNum(parsed.estimatedMinutes, mins)), 15, 120),
    exercises
  };
}

export const shortenWorkoutWithAI = adjustWorkoutDurationWithAI;

const GYM_CHANGE_PLAN_SYSTEM_PROMPT = `Jsi osobní český AI Coach v mobilní fitness aplikaci.
Navrhni kompletní nový dnešní trénink podle požadavku uživatele, jeho historie posledních tréninků a případných priorit postavy.
Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "splitId": "push | pull | legs | muaythai | custom",
  "title": "Jasný název dnešního tréninku (např. Pull — Záda & Biceps)",
  "reason": "1–2 věty česky, proč dnes právě tento trénink.",
  "estimatedMinutes": 45,
  "focusTags": ["Partie 1", "Partie 2"],
  "exercises": [
    { "name": "Název cviku", "sets": 4, "reps": "8-10", "weight": 60, "muscleGroup": "chest | back | shoulders | arms | legs | core | cardio", "note": "Volitelný krátký tip k provedení" }
  ]
}`;

export async function changeTodayWorkoutWithAI({
  currentPlan,
  userPrompt,
  history = [],
  trainingFocus = null,
  availableSplits = []
}) {
  const recentHistory = history.slice(0, 5).map((h) => `${h.date}: ${h.splitName} (${h.sets} sérií)`).join('; ') || 'zatím bez historie';
  const focusText = trainingFocus?.summary
    ? `Uložený tréninkový fokus z analýzy postavy: ${trainingFocus.summary}. Priority: ${(trainingFocus.priorityMuscles || []).join(', ')}.`
    : 'Žádný speciální fokus postavy zatím není uložený.';
  const splitsInfo = availableSplits
    .map((s) => `${s.name} (${s.exercises.map((e) => `${e.name} ${e.weight}kg`).join(', ')})`)
    .join(' | ');

  const userMsg = `Požadavek uživatele pro dnešní trénink: "${userPrompt}".
Původně plánováno na dnešek: ${currentPlan?.title || 'neuvedeno'}.
Poslední odtrénované dny: ${recentHistory}.
${focusText}
Běžné váhy a splity uživatele pro orientaci: ${splitsInfo}.
Sestav 3 až 6 konkrétních cviků s realistickými váhami a krátkým vysvětlením.`;

  const { json: parsed } = await callGemini({
    systemInstruction: GYM_CHANGE_PLAN_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts: [{ text: userMsg }] }],
    expectJson: true,
    generationConfig: {
      temperature: 0.35,
      responseMimeType: 'application/json',
      maxOutputTokens: 850
    }
  });

  const exercises = Array.isArray(parsed.exercises) && parsed.exercises.length
    ? parsed.exercises.map((ex) => sanitizeCoachExercise(ex)).slice(0, 8)
    : [];

  if (!exercises.length) {
    throw new AIError('EMPTY', 'AI nevrátilo seznam cviků. Zkus požadavek upřesnit.');
  }

  return {
    splitId: String(parsed.splitId || 'custom'),
    title: String(parsed.title || 'Upravený dnešní trénink').trim(),
    reason: String(parsed.reason || `Plán upraven dle požadavku: ${userPrompt}`).trim(),
    estimatedMinutes: clamp(Math.round(toNum(parsed.estimatedMinutes, 45)), 15, 120),
    focusTags: Array.isArray(parsed.focusTags)
      ? parsed.focusTags.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
      : [],
    exercises
  };
}

// ==================== MULTIMODAL PHYSIQUE VS. DREAM ANALYSIS ====================
const PHYSIQUE_SYSTEM_PROMPT = `Jsi objektivní, motivující a odborný český fitness trenér a nutriční poradce.
Uživatel ti posílá své aktuální fotky postavy (první část obrázků) a 1 referenční fotku své „dream postavy“ (poslední obrázek).
Porovnej vizuální rozdíly v proporcích, svalovém rozvoji a tělesné kompozici a navrhni realistický, udržitelný plán tréninkových priorit a úpravy jídelníčku (kalorie a bílkoviny/makra).

DŮLEŽITÁ PRAVIDLA:
1. Buď konstruktivní, realistický a konkrétní (v češtině). Nepoužívej extrémní/nezdravé diety — kalorický návrh musí dávat fyziologický smysl k věku, výšce, váze a aktuálním cílům uživatele.
2. Bílkoviny drž typicky kolem 1,8–2,2 g/kg tělesné hmotnosti (rozumné pro budování/udržení svalů), tuky min. 0,7–1,0 g/kg.
3. Jasně odděl: co je již dobrý základ (strengths), jaké jsou hlavní rozdíly a priority (gapsAndPriorities), konkrétní tréninkový fokus pro Gym AI Coache (trainingFocus) a konkrétní makronávrh (nutritionProposal).
4. Vrať POUZE čistý validní JSON objekt bez markdownu v přesně tomto formátu:
{
  "comparisonSummary": "2–3 věty shrnující hlavní rozdíl mezi aktuální a cílovou postavou a nejlepší cestu.",
  "strengths": ["Silná stránka 1", "Silná stránka 2"],
  "gapsAndPriorities": ["Hlavní rozdíl / priorita 1", "Priorita 2", "Priorita 3"],
  "trainingFocus": {
    "summary": "Stručné shrnutí tréninkového zaměření na příštích 8–12 týdnů.",
    "priorityMuscles": ["Partie 1", "Partie 2", "Partie 3"],
    "adjustments": ["Konkrétní úprava tréninku 1", "Konkrétní úprava 2"]
  },
  "nutritionProposal": {
    "goal": "cut",
    "reason": "1–2 věty, proč navrhuješ právě tyto kalorie a bílkoviny.",
    "kcal": 2400,
    "protein": 170,
    "carbs": 265,
    "fat": 70
  },
  "assumptions": ["Předpoklad 1 (např. odhad z fotek a parametrů profilu)", "Předpoklad 2"]
}`;

/**
 * Multimodální porovnání aktuální postavy vs. dream postavy přes Gemini.
 * Obrázky se posílají jednorázově z RAM — nic se nikam neukládá ani necachuje.
 */
export async function analyzePhysiqueWithAI({
  currentImages = [],
  dreamImage = null,
  profile,
  targets,
  note = ''
}) {
  if (!currentImages.length || !dreamImage) {
    throw new AIError('EMPTY_INPUT', 'Nahraj aspoň 1 aktuální fotku postavy a 1 fotku dream postavy.');
  }

  const parts = [
    {
      text: `Parametry uživatele: pohlaví ${profile.gender === 'female' ? 'žena' : 'muž'}, věk ${profile.age} let, výška ${profile.height} cm, váha ${profile.weight} kg, aktivita ${profile.activity}.
Aktuální denní cíle: ${targets.kcal} kcal, B ${targets.protein} g, S ${targets.carbs} g, T ${targets.fat} g (cíl: ${profile.goal}).
Poznámka uživatele: "${note || 'bez poznámky'}".

Následuje ${currentImages.length} aktuální(ch) fotek postavy uživatele:`
    }
  ];

  currentImages.forEach((img) => {
    parts.push({
      inline_data: {
        mime_type: img.mimeType || 'image/jpeg',
        data: img.base64
      }
    });
  });

  parts.push({
    text: 'Následuje referenční fotka cílové „dream postavy“:'
  });

  parts.push({
    inline_data: {
      mime_type: dreamImage.mimeType || 'image/jpeg',
      data: dreamImage.base64
    }
  });

  parts.push({
    text: 'Porovnej aktuální postavu s referenční dream postavou a vrať doporučení přesně v požadovaném JSON formátu.'
  });

  const { json: obj, model } = await callGemini({
    systemInstruction: PHYSIQUE_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts }],
    models: AI_VISION_MODELS,
    timeoutMs: AI_VISION_TIMEOUT_MS,
    perAttemptTimeoutMs: AI_VISION_PER_ATTEMPT_MS,
    isVision: true,
    expectJson: true,
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      maxOutputTokens: 1100
    }
  });

  const tf = obj.trainingFocus && typeof obj.trainingFocus === 'object' ? obj.trainingFocus : {};
  const np = obj.nutritionProposal && typeof obj.nutritionProposal === 'object' ? obj.nutritionProposal : {};

  const kcal = clamp(Math.round(toNum(np.kcal, targets.kcal)), 1200, 5000);
  const protein = clamp(Math.round(toNum(np.protein, targets.protein)), 50, 320);
  const fat = clamp(Math.round(toNum(np.fat, targets.fat)), 35, 180);
  const defaultCarbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const carbs = clamp(Math.round(toNum(np.carbs, defaultCarbs)), 40, 700);
  const goal = ['cut', 'maintain', 'bulk'].includes(np.goal) ? np.goal : profile.goal || 'maintain';

  const cleanList = (arr, limit = 6) =>
    Array.isArray(arr) ? arr.map((s) => String(s || '').trim()).filter(Boolean).slice(0, limit) : [];

  return {
    comparisonSummary: String(obj.comparisonSummary || 'AI porovnalo proporce a připravilo návrh úprav.').trim(),
    strengths: cleanList(obj.strengths, 5),
    gapsAndPriorities: cleanList(obj.gapsAndPriorities, 6),
    trainingFocus: {
      summary: String(tf.summary || 'Vyvážený silový trénink se zaměřením na slabší partie.').trim(),
      priorityMuscles: cleanList(tf.priorityMuscles, 6),
      adjustments: cleanList(tf.adjustments, 6)
    },
    nutritionProposal: {
      goal,
      reason: String(np.reason || 'Úprava kalorií a bílkovin podle porovnání postavy a cíle.').trim(),
      kcal,
      protein,
      carbs,
      fat
    },
    assumptions: cleanList(obj.assumptions, 5),
    model
  };
}

// ==================== MULTIMODAL FOOD / FRIDGE PHOTO VERDICT ====================
const FOOD_PHOTO_SYSTEM_PROMPT = `Jsi přesný český nutriční specialista v mobilní aplikaci Life OS.
Dostáváš fotku jídla/potraviny (režim "meal") NEBO fotku otevřené lednice/surovin (režim "fridge") spolu se ZBÝVAJÍCÍMI denními makry uživatele.

PRAVIDLA:
1. V režimu "meal":
   - Rozpoznej jídlo/potravinu na fotce, odhadni realistickou gramáž porce na talíři/v balení a VŽDY zohledni skryté tuky z přípravy (máslo/olej ze smažení, dressing, omáčka, sýr) v poli "hiddenFats" i v celkových hodnotách.
   - Porovnej jídlo se zbývajícími denními makry uživatele a rozhodni jeden ze 3 verdiktů:
     * "ANO" — jídlo dobře sedí do zbývajících kalorií a maker (zejména bílkovin).
     * "JEN PŮLKU" — celá porce výrazně překračuje zbývající kalorie, tuky nebo cukry, ale poloviční porce je v pohodě.
     * "RADĚJI NE" — jídlo je vysoce kalorické/tučné/sladké a rozbije dnešní zbývající limit (nebo už zbývá málo kalorií).
2. V režimu "fridge":
   - Rozpoznej viditelné suroviny na fotce (vypiš je stručně do "detectedItems").
   - Sestav 1 nejlepší rychlé, realistické jídlo z těchto surovin přesně podle zbývajících maker uživatele (např. hodně bílkovin, pokud zbývá hodně bílkovin) a spočítej jeho přesné nutriční hodnoty včetně případného oleje/másla na přípravu ("hiddenFats").
   - Urči verdikt ("ANO" pokud lze z lednice složit skvělé jídlo do maker, "JEN PŮLKU" u kaloricky těžší volby, "RADĚJI NE" pokud v lednici chybí vhodné suroviny do zbývajícího limitu).
3. Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "verdict": "ANO | JEN PŮLKU | RADĚJI NE",
  "verdictReason": "1–2 stručné věty česky s konkrétním odkazem na zbývající kalorie/makra.",
  "detectedItems": ["Surovina 1", "Surovina 2"],
  "name": "Název jídla z fotky nebo doporučeného jídla z lednice",
  "prepMinutes": 15,
  "ingredients": ["200 g kuřecích prsou", "100 g rýže"],
  "steps": ["1. Krok přípravy", "2. Krok přípravy"],
  "kcal": 0,
  "protein": 0,
  "carbs": 0,
  "fat": 0,
  "fiber": 0,
  "sugar": 0,
  "salt": 0,
  "assumptions": ["Předpoklad 1 (odhad gramáže z fotky)", "Předpoklad 2 (tepelná úprava / tuky)"],
  "hiddenFats": {
    "included": false,
    "label": "např. Olej na smažení (~10 g)",
    "kcal": 0,
    "fat": 0
  },
  "confidence": "medium"
}
(Pozn.: pole "ingredients" a "steps" vyplň zejména v režimu "fridge"; v režimu "meal" mohou být prázdná pole.)`;

function normalizeVerdict(val) {
  const upper = String(val || '').toUpperCase().trim();
  if (upper.includes('PŮL') || upper.includes('PUL') || upper.includes('HALF')) return 'JEN PŮLKU';
  if (upper.includes('RADĚJI NE') || upper.includes('RADEJI NE') || upper === 'NE' || upper === 'NO') return 'RADĚJI NE';
  return 'ANO';
}

/**
 * Multimodální analýza fotky jídla nebo lednice přes Gemini Vision.
 * Vrací strukturovaný odhad + verdikt pro potvrzovací kartu — nic sám nezapisuje.
 */
export async function analyzeFoodPhotoWithAI({
  image,
  mode = 'meal',
  note = '',
  remaining,
  targets
}) {
  if (!image?.base64) {
    throw new AIError('EMPTY_INPUT', 'Nejdřív vyfoť nebo vyber fotku.');
  }

  const modeDesc =
    mode === 'fridge'
      ? 'REŽIM: LEDNICE / SUROVINY (navrhni nejlepší jídlo z viditelných surovin podle zbývajících maker).'
      : 'REŽIM: TALÍŘ / POTRAVINA (odhadni toto konkrétní jídlo na fotce a zhodnoť ho proti zbývajícím makrům).';

  const remText = `Zbývající dnešní limity uživatele:
- Kalorie: ${Math.round(remaining.kcal)} kcal (denní cíl ${Math.round(targets.kcal)} kcal)
- Bílkoviny: ${Math.round(remaining.protein)} g (cíl ${Math.round(targets.protein)} g)
- Sacharidy: ${Math.round(remaining.carbs)} g (cíl ${Math.round(targets.carbs)} g)
- Tuky: ${Math.round(remaining.fat)} g (cíl ${Math.round(targets.fat)} g)
- Cukry zbývá do limitu: ${Math.round(remaining.sugar)} g, Sůl zbývá: ${remaining.salt.toFixed(1)} g`;

  const userText = `${modeDesc}
${remText}
Poznámka uživatele: "${note || 'bez poznámky'}".
Analyzuj přiloženou fotku a vrať přesný JSON.`;

  const { json: parsed, model } = await callGemini({
    systemInstruction: FOOD_PHOTO_SYSTEM_PROMPT,
    contents: [
      {
        role: 'user',
        parts: [
          { text: userText },
          {
            inline_data: {
              mime_type: image.mimeType || 'image/jpeg',
              data: image.base64
            }
          }
        ]
      }
    ],
    models: AI_VISION_MODELS,
    timeoutMs: AI_VISION_TIMEOUT_MS,
    perAttemptTimeoutMs: AI_VISION_PER_ATTEMPT_MS,
    isVision: true,
    expectJson: true,
    generationConfig: {
      temperature: 0.25,
      responseMimeType: 'application/json',
      maxOutputTokens: 850
    }
  });

  const fallbackName = mode === 'fridge' ? 'Doporučené jídlo z lednice' : 'Jídlo z fotky';
  const base = sanitizeFoodEstimate(parsed, fallbackName, model);

  const detectedItems = Array.isArray(parsed.detectedItems)
    ? parsed.detectedItems.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const ingredients = Array.isArray(parsed.ingredients)
    ? parsed.ingredients.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12)
    : [];
  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
    : [];

  return {
    ...base,
    verdict: normalizeVerdict(parsed.verdict),
    verdictReason: String(parsed.verdictReason || 'Vyhodnoceno podle zbývajících kalorií a maker dneška.').trim(),
    detectedItems,
    ingredients,
    steps,
    prepMinutes: Math.max(0, Math.round(toNum(parsed.prepMinutes, 0))),
    photoMode: mode,
    fromPhoto: true,
    fromCache: false
  };
}

const FRIDGE_RECIPE_SYSTEM_PROMPT = `Jsi český fitness kuchař a nutriční specialista.
Uživatel ti píše nebo diktuje, jaké suroviny má v lednici (a případně přikládá i fotku lednice), plus znáš jeho ZBÝVAJÍCÍ denní makra.
Sestav 1 konkrétní, chutný a rychlý recept z dostupných surovin tak, aby co nejlépe seděl do zbývajících kalorií a bílkovin.
VŽDY započítej i případný tuk na přípravu (olej/máslo) do "hiddenFats" i celkových hodnot.
Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "verdict": "ANO | JEN PŮLKU | RADĚJI NE",
  "verdictReason": "1–2 věty česky, proč tento recept skvěle sedí do zbývajících maker.",
  "detectedItems": ["Surovina 1", "Surovina 2"],
  "name": "Název receptu",
  "prepMinutes": 15,
  "ingredients": ["200 g kuřecích prsou", "80 g suché rýže", "10 g olivového oleje"],
  "steps": ["1. Krátký jasný krok přípravy.", "2. Další krok."],
  "kcal": 0,
  "protein": 0,
  "carbs": 0,
  "fat": 0,
  "fiber": 0,
  "sugar": 0,
  "salt": 0,
  "assumptions": ["Gramáže jsou počítané pro 1 porci v syrovém stavu...", "Započítána lžíce oleje na pánev..."],
  "hiddenFats": {
    "included": false,
    "label": "např. Olivový olej (~10 g)",
    "kcal": 0,
    "fat": 0
  },
  "confidence": "high"
}`;

/**
 * Sestaví recept z lednice na základě textu/hlasu (a volitelně i fotky v RAM).
 * Vrací stejný kontrakt jako potvrzovací karta + ingredience a postup přípravy.
 */
export async function generateFridgeRecipeWithAI({
  text = '',
  image = null,
  remaining,
  targets,
  profile = null
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText && !image?.base64) {
    throw new AIError('EMPTY_INPUT', 'Napiš nebo nadiktuj suroviny, nebo přidej fotku lednice.');
  }

  const genderLine = profile ? `Profil: ${profile.gender === 'female' ? 'žena' : 'muž'}, ${profile.weight} kg.` : '';
  const userText = `${genderLine}
Zbývající dnešní limity: ${Math.round(remaining.kcal)} kcal (cíl ${Math.round(targets.kcal)}), B ${Math.round(remaining.protein)} g, S ${Math.round(remaining.carbs)} g, T ${Math.round(remaining.fat)} g.
Popis surovin / přání uživatele: "${cleanText || 'použij suroviny viditelné na přiložené fotce lednice'}".
Slož 1 nejlepší recept včetně přesných gramáží, maker a krátkého postupu.`;

  const parts = [{ text: userText }];
  if (image?.base64) {
    parts.push({
      inline_data: {
        mime_type: image.mimeType || 'image/jpeg',
        data: image.base64
      }
    });
  }

  const hasImage = Boolean(image?.base64);
  const { json: parsed, model } = await callGemini({
    systemInstruction: FRIDGE_RECIPE_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts }],
    models: hasImage ? AI_VISION_MODELS : AI_MODELS,
    timeoutMs: hasImage ? AI_VISION_TIMEOUT_MS : 12000,
    perAttemptTimeoutMs: hasImage ? AI_VISION_PER_ATTEMPT_MS : 7000,
    isVision: hasImage,
    expectJson: true,
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      maxOutputTokens: 900
    }
  });

  const base = sanitizeFoodEstimate(parsed, 'Recept z lednice', model);

  const detectedItems = Array.isArray(parsed.detectedItems)
    ? parsed.detectedItems.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const ingredients = Array.isArray(parsed.ingredients)
    ? parsed.ingredients.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 15)
    : [];
  const steps = Array.isArray(parsed.steps)
    ? parsed.steps.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 10)
    : [];

  return {
    ...base,
    verdict: normalizeVerdict(parsed.verdict),
    verdictReason: String(parsed.verdictReason || 'Recept navržený na míru tvým zbývajícím makrům.').trim(),
    detectedItems,
    ingredients,
    steps,
    prepMinutes: Math.max(0, Math.round(toNum(parsed.prepMinutes, 15))),
    photoMode: 'fridge',
    fromFridge: true,
    fromPhoto: hasImage,
    fromCache: false
  };
}

// ==================== SPRINT 3: ACTION ENGINE (AI ROUTER) ====================
const ACTION_ENGINE_SYSTEM_PROMPT = `Jsi Action Engine pro mobilní aplikaci Life OS (český osobní asistent).
Převeď přirozený český příkaz uživatele na JEDNU přesnou strukturovanou JSON akci.

POVOLENÉ TYPY AKCÍ ("type"):
- "switch_view": přepnutí obrazovky. payload: { "view": "dashboard | gym | food | more", "subtab": "log | search | smart | recipes | calendar | routines | gifts | physique | settings | ''" }
- "start_timer": spuštění pauzy v Gymu. payload: { "seconds": 90 }
- "add_water": zápis vody. payload: { "ml": 500 }
- "add_todo": přidání dnešního úkolu. payload: { "title": "text úkolu", "time": "HH:MM" }
- "add_event": přidání akce do kalendáře. payload: { "title": "název", "date": "YYYY-MM-DD", "time": "HH:MM" }
- "add_routine": přidání každodenní rutiny. payload: { "title": "název", "time": "HH:MM" }
- "log_food": návrh zápisu jídla (uživatel pak potvrdí makra v potvrzovací kartě). payload: { "foodText": "popis jídla", "slot": "Snídaně | Oběd | Večeře | Svačina" }
- "fridge_recipe": návrh receptu z lednice / surovin. payload: { "query": "suroviny nebo přání", "slot": "Snídaně | Oběd | Večeře | Svačina" }
- "swap_exercise": výměna cviku v dnešním tréninku (např. nechci bench / bolí rameno). payload: { "targetExercise": "název původního cviku z dnešního plánu", "reason": "důvod" }
- "change_gym_duration": změna délky dnešního tréninku. payload: { "minutes": 30 }
- "change_gym_plan": změna dnešního tréninkového plánu. payload: { "prompt": "požadavek na dnešní trénink" }
- "add_gift": přidání tipu na dárek do Dárkového radaru. payload: { "title": "název dárku", "recipient": "pro koho", "budgetCzk": 1500, "note": "poznámka" }

Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "type": "jeden z povolených typů",
  "summary": "Stručný český popis (1 věta), co akce provede.",
  "payload": {}
}`;

const ALLOWED_ACTION_TYPES = [
  'switch_view',
  'start_timer',
  'add_water',
  'add_todo',
  'add_event',
  'add_routine',
  'log_food',
  'fridge_recipe',
  'swap_exercise',
  'change_gym_duration',
  'change_gym_plan',
  'add_gift'
];

export async function parseActionCommandWithAI({
  text,
  todayDate,
  tomorrowDate,
  currentExercises = [],
  defaultSlot = 'Oběd'
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new AIError('EMPTY_INPUT', 'Zadej nebo nadiktuj příkaz.');
  }

  const exList = currentExercises.map((e) => e.name).join(', ') || 'žádné';
  const userMsg = `Dnešní datum: ${todayDate}, zítřejší datum: ${tomorrowDate}, výchozí chod jídla: ${defaultSlot}.
Dnešní cviky v Gymu: ${exList}.
Příkaz uživatele: "${cleanText}"`;

  const { json: parsed, model } = await callGemini({
    systemInstruction: ACTION_ENGINE_SYSTEM_PROMPT,
    contents: [{ role: 'user', parts: [{ text: userMsg }] }],
    timeoutMs: AI_TIMEOUT_MS,
    perAttemptTimeoutMs: 6500,
    expectJson: true,
    generationConfig: {
      temperature: 0.15,
      responseMimeType: 'application/json',
      maxOutputTokens: 350
    }
  });

  const type = ALLOWED_ACTION_TYPES.includes(parsed.type) ? parsed.type : 'add_todo';
  return {
    type,
    summary: String(parsed.summary || '').trim(),
    payload: parsed.payload && typeof parsed.payload === 'object' ? parsed.payload : {},
    model
  };
}

// ==================== SPRINT 3: DÁRKOVÝ RADAR Z FOTKY ====================
const GIFT_RADAR_SYSTEM_PROMPT = `Jsi chytrý český nákupní a dárkový rádce (Dárkový radar v Life OS).
Uživatel ti posílá fotku produktu, stylu nebo inspirace (v RAM) a volitelně doplňuje pro koho dárek hledá, rozpočet v Kč a poznámku.
1. Rozpoznej přesně co je na fotce (značka, model, typ produktu nebo styl).
2. Navrhni 2 až 4 konkrétní, realistické tipy na dárky dostupné v českých e-shopech (1 přesná shoda nebo nejbližší varianta + 1–3 chytré alternativy v zadaném rozpočtu).
3. Ke každému tipu uveď čistý český vyhledávací dotaz ("searchQuery") vhodný pro Heureka.cz / Alza.cz / Google Nákupy, realistickou orientační cenu v Kč a stručnou poznámku proč se hodí.
Vrať POUZE čistý validní JSON objekt v češtině bez markdownu:
{
  "identifiedProduct": "Co přesně je na fotce (značka, model, typ)",
  "assumptions": ["Předpoklad 1 (např. podle vzhledu jde o ...)", "Předpoklad 2 (přizpůsobeno rozpočtu)"],
  "ideas": [
    {
      "title": "Konkrétní název produktu / tipu na dárek",
      "estimatedPriceCzk": 1990,
      "note": "Proč je tento tip skvělá volba nebo jak se liší od fotky.",
      "searchQuery": "přesný dotaz pro Heureku a Alzu"
    }
  ]
}`;

/**
 * Multimodální analýza fotky pro Dárkový radar (fotka jen v RAM, bez ukládání do localStorage).
 * Výsledek vrací pro potvrzovací kartu před uložením tipů.
 */
export async function analyzeGiftPhotoWithAI({
  image,
  recipient = '',
  budgetCzk = 0,
  note = ''
}) {
  if (!image?.base64) {
    throw new AIError('EMPTY_INPUT', 'Nejdřív vyfoť nebo vyber fotku produktu/inspirace.');
  }

  const budgetText = budgetCzk > 0 ? `${Math.round(budgetCzk)} Kč` : 'neuveden (navrhni realistické české ceny)';
  const userText = `Pro koho / příležitost: "${recipient || 'neuvedeno'}".
Rozpočet: ${budgetText}.
Poznámka uživatele: "${note || 'bez poznámky'}".
Rozpoznej produkt na fotce a navrhni 2–4 konkrétní tipy na dárky včetně orientační ceny v Kč a vyhledávacího dotazu pro české obchody.`;

  const { json: parsed, model } = await callGemini({
    systemInstruction: GIFT_RADAR_SYSTEM_PROMPT,
    contents: [
      {
        role: 'user',
        parts: [
          { text: userText },
          {
            inline_data: {
              mime_type: image.mimeType || 'image/jpeg',
              data: image.base64
            }
          }
        ]
      }
    ],
    models: AI_VISION_MODELS,
    timeoutMs: AI_VISION_TIMEOUT_MS,
    perAttemptTimeoutMs: AI_VISION_PER_ATTEMPT_MS,
    isVision: true,
    expectJson: true,
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      maxOutputTokens: 900
    }
  });

  const identifiedProduct = String(parsed.identifiedProduct || 'Rozpoznaný produkt z fotky').trim();
  const assumptions = Array.isArray(parsed.assumptions)
    ? parsed.assumptions.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 5)
    : [];

  const rawIdeas = Array.isArray(parsed.ideas) ? parsed.ideas : [];
  const ideas = rawIdeas
    .filter((it) => it && typeof it === 'object' && it.title)
    .slice(0, 4)
    .map((it) => ({
      title: String(it.title).trim(),
      estimatedPriceCzk: Math.max(0, Math.round(toNum(it.estimatedPriceCzk, budgetCzk || 0))),
      note: String(it.note || '').trim(),
      searchQuery: String(it.searchQuery || it.title).trim()
    }));

  if (!ideas.length) {
    ideas.push({
      title: identifiedProduct,
      estimatedPriceCzk: Math.max(0, Math.round(toNum(budgetCzk, 0))),
      note: 'Hlavní rozpoznaný produkt z fotky.',
      searchQuery: identifiedProduct
    });
  }

  return {
    identifiedProduct,
    assumptions: assumptions.length ? assumptions : [`Rozpoznáno z fotky: ${identifiedProduct}`],
    ideas,
    recipient: String(recipient || '').trim(),
    budgetCzk: Math.max(0, Math.round(toNum(budgetCzk, 0))),
    model
  };
}

