import {
  state,
  saveState,
  defaultTrainingFocus,
  TIMER_STORAGE_KEY,
  formatISODate,
  todayISO,
  uid,
  esc,
  toNum,
  clamp,
  normalizeExerciseKey,
  showToast
} from './state.js';
import {
  swapExerciseWithAI,
  adjustWorkoutDurationWithAI,
  changeTodayWorkoutWithAI
} from './ai.js';

let timerInterval = null;
let timerEndAt = 0;
let wakeLockSentinel = null;
let sharedAudioCtx = null;

// UI stav panelu AI Coache (pouze v RAM)
let activeCoachPanel = null; // null | 'swap' | 'duration' | 'change'
let coachLoading = false;
let coachLoadingLabel = '';
let selectedSwapExId = '';
let previousCoachPlanSnapshot = null;
let selectedWeekDate = ''; // interaktivní náhled dne v pásku Po–Ne
let warmupCollapsed = false;

// Stav náhledového modálu cviku / strečinku (fáze 0 = výchozí, 1 = koncová pozice)
let previewExercise = null;
let previewIsWarmup = false;
let previewPhase = 0;

// ==================== EXERCISE VISUALS (free-exercise-db + OFFLINE SVG FALLBACK) ====================
const EXERCISE_DB_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';

const CATEGORY_LABELS = {
  chest: 'Hrudník · Tlaky',
  back: 'Záda · Tahy',
  shoulders: 'Ramena',
  arms: 'Paže · Biceps / Triceps',
  legs: 'Nohy & Hýždě',
  core: 'Core · Střed těla',
  cardio: 'Kondice / Muay Thai'
};

const EXERCISE_VISUAL_MAP = [
  { test: /bench press/i, slug: 'Barbell_Bench_Press_-_Medium_Grip', category: 'chest' },
  { test: /šikm|sikm|incline/i, slug: 'Incline_Dumbbell_Press', category: 'chest' },
  { test: /tlaky jednoručk|tlaky jednoruck|dumbbell bench/i, slug: 'Dumbbell_Bench_Press', category: 'chest' },
  { test: /chest press|tlaky na stroji/i, slug: 'Leverage_Chest_Press', category: 'chest' },
  { test: /kliky na bradlech|dip/i, slug: 'Dips_-_Triceps_Version', category: 'chest' },
  { test: /kliky|push-?up/i, slug: 'Pushups', category: 'chest' },
  { test: /rozpažov.*hrud|pec deck|cable cross/i, slug: 'Cable_Crossover', category: 'chest' },

  { test: /upažov.*kladk|upazov.*kladk/i, slug: 'Cable_Seated_Lateral_Raise', category: 'shoulders' },
  { test: /upažov|upazov|lateral raise/i, slug: 'Side_Lateral_Raise', category: 'shoulders' },
  { test: /face pull/i, slug: 'Face_Pull', category: 'shoulders' },
  { test: /zadní delt|zadni delt|předklon.*rozpaž/i, slug: 'Seated_Bent-Over_Rear_Delt_Raise', category: 'shoulders' },
  { test: /tlaky.*ramen|military|overhead|arnold/i, slug: 'Dumbbell_Shoulder_Press', category: 'shoulders' },

  { test: /francouz|skull/i, slug: 'EZ-Bar_Skullcrusher', category: 'arms' },
  { test: /triceps/i, slug: 'Triceps_Pushdown', category: 'arms' },
  { test: /kladiv|hammer/i, slug: 'Alternate_Hammer_Curl', category: 'arms' },
  { test: /ez os|ez-bar|biceps.*ez/i, slug: 'EZ-Bar_Curl', category: 'arms' },
  { test: /biceps|zdvih/i, slug: 'Barbell_Curl', category: 'arms' },

  { test: /stahování.*kladk|stahovani.*kladk|pulldown/i, slug: 'Wide-Grip_Lat_Pulldown', category: 'back' },
  { test: /shyb|pull-?up/i, slug: 'Pullups', category: 'back' },
  { test: /přítah.*stroj|pritah.*stroj|veslov|seated.*row/i, slug: 'Seated_Cable_Rows', category: 'back' },
  { test: /přítah|pritah|row/i, slug: 'Bent_Over_Barbell_Row', category: 'back' },

  { test: /bulhar|bulgarian|split squat/i, slug: 'Single_Leg_Push-off', category: 'legs' },
  { test: /dřep|drep|squat/i, slug: 'Barbell_Squat', category: 'legs' },
  { test: /rumun|mrtvý tah|mrtvy tah|deadlift/i, slug: 'Romanian_Deadlift', category: 'legs' },
  { test: /leg press/i, slug: 'Leg_Press', category: 'legs' },
  { test: /výpad|vypad|lunge/i, slug: 'Dumbbell_Lunges', category: 'legs' },
  { test: /zakopáv|zakopav|leg curl/i, slug: 'Lying_Leg_Curls', category: 'legs' },
  { test: /hip thrust|hýžd|hyzd/i, slug: 'Barbell_Hip_Thrust', category: 'legs' },
  { test: /lýtk.*vsed|lytk.*vsed/i, slug: 'Seated_Calf_Raise', category: 'legs' },
  { test: /lýtk|lytk|výpon|vypon|calf/i, slug: 'Standing_Calf_Raises', category: 'legs' },

  { test: /švihadl|svihadl|jump rope/i, slug: 'Rope_Jumping', category: 'cardio' },
  { test: /pytel|muay|box|kardio|chůz|chuz|výklus|vyklus|běh|beh/i, slug: null, category: 'cardio' },
  { test: /plank|core|zkracovač|zkracovac|dead bug|břich|brich/i, slug: 'Plank', category: 'core' },
  { test: /kroužení ramen|krouzeni ramen|arm circle/i, slug: 'Arm_Circles', category: 'shoulders' },
  { test: /kočičí|kocici|cat stretch/i, slug: 'Cat_Stretch', category: 'back' },
  { test: /protažení hrud|protazeni hrud|otevření hrud/i, slug: 'Chest_Stretch_on_Stability_Ball', category: 'chest' },
  { test: /protažení širok|protazeni sirok|lat.*stretch/i, slug: 'One_Arm_Against_Wall', category: 'back' },
  { test: /kmitání noh|kmitani noh|leg swing|front leg/i, slug: 'Front_Leg_Raises', category: 'legs' },
  { test: /hluboký dřep|hluboky drep|bodyweight squat/i, slug: 'Bodyweight_Squat', category: 'legs' },
  { test: /dynamické výpad|dynamicke vypad|walking lunge/i, slug: 'Bodyweight_Walking_Lunge', category: 'legs' },
  { test: /mobilit|protaž|protaz/i, slug: null, category: 'core' }
];

// ==================== ROZEHŘÁTÍ / STREČINK PODLE DNEŠNÍHO PLÁNU ====================
const WARMUP_ROUTINES = {
  push: [
    {
      id: 'wu_push_1',
      name: 'Kroužení rameny a otevření hrudníku',
      duration: '60 s',
      slug: 'Arm_Circles',
      muscleGroup: 'shoulders',
      note: 'Uvolni ramenní klouby a zahřej rotátorovou manžetu před tlaky.'
    },
    {
      id: 'wu_push_2',
      name: 'Protažení hrudníku u rámu / stěny',
      duration: '2×30 s',
      slug: 'Chest_Stretch_on_Stability_Ball',
      muscleGroup: 'chest',
      note: 'Jemně otevři prsní svaly pro plný a bezpečný rozsah u bench pressu.'
    },
    {
      id: 'wu_push_3',
      name: 'Lehké rozehřátí kliky o vyvýšenou oporu',
      duration: '2×10 op.',
      slug: 'Incline_Push-Up',
      muscleGroup: 'chest',
      note: 'Prokrví hrudník a triceps před první pracovní sérií.'
    }
  ],
  pull: [
    {
      id: 'wu_pull_1',
      name: 'Kočičí hřbet (mobilita páteře)',
      duration: '60 s',
      slug: 'Cat_Stretch',
      muscleGroup: 'back',
      note: 'Plynule rozhýbej hrudní a bederní páteř před tahovými cviky.'
    },
    {
      id: 'wu_pull_2',
      name: 'Protažení širokého svalu zádového',
      duration: '2×30 s',
      slug: 'One_Arm_Against_Wall',
      muscleGroup: 'back',
      note: 'Uvolní záda a ramena pro lepší zapojení lopatek u kladky a shybů.'
    },
    {
      id: 'wu_pull_3',
      name: 'Aktivace lopatek a zadních deltů (lehce)',
      duration: '2×12 op.',
      slug: 'Face_Pull',
      muscleGroup: 'shoulders',
      note: 'Zapne mezilopatkové svaly a ochrání ramena při těžších tazích.'
    }
  ],
  legs: [
    {
      id: 'wu_legs_1',
      name: 'Kyvadlové kmitání nohou (kyčle)',
      duration: '2×10 / noha',
      slug: 'Front_Leg_Raises',
      muscleGroup: 'legs',
      note: 'Dynamicky uvolní kyčle a hamstringy před dřepy.'
    },
    {
      id: 'wu_legs_2',
      name: 'Hluboký dřep s vlastní vahou (pauza dole)',
      duration: '2×8 op.',
      slug: 'Bodyweight_Squat',
      muscleGroup: 'legs',
      note: 'Otevře kotníky a kyčle a zahřeje kolenní klouby.'
    },
    {
      id: 'wu_legs_3',
      name: 'Dynamické výpady vpřed',
      duration: '2×6 / noha',
      slug: 'Bodyweight_Walking_Lunge',
      muscleGroup: 'legs',
      note: 'Aktivuje hýždě a protáhne flexory kyčlí.'
    }
  ],
  muaythai: [
    {
      id: 'wu_mt_1',
      name: 'Kroužení rameny a uvolnění paží',
      duration: '60 s',
      slug: 'Arm_Circles',
      muscleGroup: 'shoulders',
      note: 'Připraví ramena a lokty na údery a práci v krytu.'
    },
    {
      id: 'wu_mt_2',
      name: 'Dynamické kmitání nohou (kyčle)',
      duration: '2×10 / noha',
      slug: 'Front_Leg_Raises',
      muscleGroup: 'legs',
      note: 'Uvolní třísla a kyčle před kopy a koleny.'
    },
    {
      id: 'wu_mt_3',
      name: 'Lehké poskoky / švihadlo na zahřátí',
      duration: '2 min',
      slug: 'Rope_Jumping',
      muscleGroup: 'cardio',
      note: 'Zvedne tepovku a zahřeje kotníky a lýtka.'
    }
  ],
  rest: [
    {
      id: 'wu_rest_1',
      name: 'Kočičí hřbet (uvolnění zad)',
      duration: '60 s',
      slug: 'Cat_Stretch',
      muscleGroup: 'back',
      note: 'Jemná mobilita celé páteře po silovém tréninku.'
    },
    {
      id: 'wu_rest_2',
      name: 'Otevření kyčlí v hlubokém dřepu',
      duration: '2×30 s',
      slug: 'Bodyweight_Squat',
      muscleGroup: 'legs',
      note: 'Uvolní ztuhlé kyčle, spodní záda i kotníky.'
    },
    {
      id: 'wu_rest_3',
      name: 'Kroužení rameny a protažení hrudníku',
      duration: '60 s',
      slug: 'Arm_Circles',
      muscleGroup: 'shoulders',
      note: 'Odstraní ztuhlost ramen a horní části zad.'
    }
  ]
};

export function getWarmupForPlan(plan) {
  const splitId = String(plan?.splitId || '').toLowerCase();
  const title = String(plan?.title || '').toLowerCase();
  if (WARMUP_ROUTINES[splitId]) return WARMUP_ROUTINES[splitId];
  if (/pull|záda|zada|biceps/.test(title)) return WARMUP_ROUTINES.pull;
  if (/leg|noh|dřep|drep/.test(title)) return WARMUP_ROUTINES.legs;
  if (/muay|kondic|kardio/.test(title)) return WARMUP_ROUTINES.muaythai;
  if (/regenerac|mobilit|volno/.test(title)) return WARMUP_ROUTINES.rest;
  return WARMUP_ROUTINES.push;
}

function buildCategorySvgDataUri(category = 'chest') {
  const icons = {
    chest: `<rect x="16" y="44" width="88" height="8" rx="4" fill="#30d158"/><rect x="24" y="34" width="10" height="28" rx="3" fill="#e5e5ea"/><rect x="86" y="34" width="10" height="28" rx="3" fill="#e5e5ea"/><rect x="34" y="68" width="52" height="10" rx="5" fill="#52525b"/><circle cx="60" cy="24" r="7" fill="#a1a1aa"/>`,
    back: `<path d="M22 26h76" stroke="#30d158" stroke-width="7" stroke-linecap="round"/><path d="M40 26v24l20 14 20-14V26" fill="none" stroke="#e5e5ea" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="60" cy="40" r="8" fill="#a1a1aa"/><path d="M50 64v22M70 64v22" stroke="#71717a" stroke-width="6" stroke-linecap="round"/>`,
    shoulders: `<circle cx="60" cy="30" r="9" fill="#e5e5ea"/><path d="M22 48l22 4h32l22-4" fill="none" stroke="#30d158" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><rect x="14" y="40" width="8" height="16" rx="3" fill="#e5e5ea"/><rect x="98" y="40" width="8" height="16" rx="3" fill="#e5e5ea"/><path d="M48 52v34M72 52v34" stroke="#71717a" stroke-width="6" stroke-linecap="round"/>`,
    arms: `<path d="M36 78V48c0-10 8-16 18-16h12c10 0 18 8 18 18v12" fill="none" stroke="#30d158" stroke-width="8" stroke-linecap="round"/><rect x="74" y="58" width="22" height="10" rx="4" fill="#e5e5ea"/><circle cx="44" cy="78" r="7" fill="#a1a1aa"/>`,
    legs: `<circle cx="60" cy="24" r="8" fill="#e5e5ea"/><path d="M32 38h56" stroke="#30d158" stroke-width="7" stroke-linecap="round"/><path d="M60 38v22l-18 14 6 20M60 60l18 14-6 20" fill="none" stroke="#e5e5ea" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`,
    core: `<circle cx="30" cy="54" r="8" fill="#e5e5ea"/><path d="M38 56l44 4 14 14" fill="none" stroke="#30d158" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 58v20M22 78h78" stroke="#71717a" stroke-width="6" stroke-linecap="round"/>`,
    cardio: `<circle cx="60" cy="24" r="8" fill="#e5e5ea"/><path d="M60 34v22l-16 20M60 56l16 20M44 44l16-6 16 6" fill="none" stroke="#30d158" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M26 86c16 10 52 10 68 0" fill="none" stroke="#0a84ff" stroke-width="4" stroke-dasharray="6 5" stroke-linecap="round"/>`
  };
  const body = icons[category] || icons.chest;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 110"><rect width="120" height="110" rx="18" fill="#1c1c1f"/>${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const CATEGORY_SVG_CACHE = {};
function getCategoryFallbackSvg(category) {
  const key = CATEGORY_LABELS[category] ? category : 'chest';
  if (!CATEGORY_SVG_CACHE[key]) {
    CATEGORY_SVG_CACHE[key] = buildCategorySvgDataUri(key);
  }
  return CATEGORY_SVG_CACHE[key];
}

export function getExerciseVisual(ex) {
  const name = String(ex?.name || '');
  const match = EXERCISE_VISUAL_MAP.find((item) => item.test.test(name));
  const category = ex?.muscleGroup && CATEGORY_LABELS[ex.muscleGroup]
    ? ex.muscleGroup
    : match?.category || 'chest';
  const slug = ex?.slug || match?.slug || null;
  const fallbackSrc = getCategoryFallbackSvg(category);
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  return {
    category,
    categoryLabel: CATEGORY_LABELS[category] || 'Silový trénink',
    slug,
    fallbackSrc,
    hasRemote: Boolean(slug) && !isOffline,
    phase0Url: slug && !isOffline ? `${EXERCISE_DB_BASE}${slug}/0.jpg` : fallbackSrc,
    phase1Url: slug && !isOffline ? `${EXERCISE_DB_BASE}${slug}/1.jpg` : fallbackSrc
  };
}

export function isExerciseModalOpen() {
  return Boolean(document.getElementById('exercise-preview-modal')?.classList.contains('open'));
}

export function openExercisePreview(exId) {
  const plan = ensureTodayCoachPlan();
  const ex = plan.exercises.find((e) => e.id === exId);
  if (!ex) return;

  previewExercise = ex;
  previewIsWarmup = false;
  previewPhase = 0;
  renderExercisePreviewModal();

  const modal = document.getElementById('exercise-preview-modal');
  if (modal) {
    modal.classList.add('open');
    document.body.classList.add('modal-open');
  }
}

export function openWarmupPreview(wuId) {
  const plan = ensureTodayCoachPlan();
  const list = getWarmupForPlan(plan);
  const wu = list.find((item) => item.id === wuId);
  if (!wu) return;

  previewExercise = wu;
  previewIsWarmup = true;
  previewPhase = 0;
  renderExercisePreviewModal();

  const modal = document.getElementById('exercise-preview-modal');
  if (modal) {
    modal.classList.add('open');
    document.body.classList.add('modal-open');
  }
}

export function setExercisePreviewPhase(phase) {
  if (!previewExercise) return;
  previewPhase = phase === 1 ? 1 : 0;
  renderExercisePreviewModal();
}

export function closeExercisePreview() {
  previewExercise = null;
  previewIsWarmup = false;
  previewPhase = 0;
  const modal = document.getElementById('exercise-preview-modal');
  if (modal) modal.classList.remove('open');
  const quickOpen = document.getElementById('quick-modal')?.classList.contains('open');
  if (!quickOpen) document.body.classList.remove('modal-open');
}

function renderExercisePreviewModal() {
  const box = document.getElementById('exercise-preview-content');
  if (!box || !previewExercise) return;

  const ex = previewExercise;
  const vis = getExerciseVisual(ex);
  const currentUrl = previewPhase === 1 ? vis.phase1Url : vis.phase0Url;
  const isUsingFallback = !vis.hasRemote;
  const metaBadge = previewIsWarmup
    ? `Rozehřátí · ${esc(ex.duration || '60 s')}`
    : `${ex.sets} × ${esc(ex.reps)} · ${ex.weight > 0 ? `${ex.weight} kg` : 'vlastní váha'}`;

  box.innerHTML = `
    <div class="row-between">
      <div class="flex-1">
        <div class="ai-confirm-title">${esc(ex.name)}</div>
        <div class="ai-badges-row">
          <span class="badge-soft">${esc(vis.categoryLabel)}</span>
          <span class="badge-soft">${metaBadge}</span>
        </div>
      </div>
      <button type="button" class="icon-btn" data-action="close-exercise-preview" aria-label="Zavřít náhled">✕</button>
    </div>

    <div class="exercise-modal-stage">
      <img
        src="${esc(currentUrl)}"
        data-fallback-src="${esc(vis.fallbackSrc)}"
        alt="${esc(ex.name)}"
        class="${isUsingFallback ? 'is-fallback' : ''}"
      />
    </div>

    ${
      vis.hasRemote
        ? `
      <div class="exercise-phase-row">
        <button type="button" class="btn btn-sm ${previewPhase === 0 ? 'btn-primary' : 'btn-secondary'}" data-action="exercise-preview-phase" data-phase="0">1. Výchozí pozice</button>
        <button type="button" class="btn btn-sm ${previewPhase === 1 ? 'btn-primary' : 'btn-secondary'}" data-action="exercise-preview-phase" data-phase="1">2. Koncová pozice</button>
      </div>`
        : `<div class="muted small text-center mb-8">Offline / vlastní cvik — zobrazena ilustrace svalové partie</div>`
    }

    ${ex.note ? `<div class="privacy-note mb-8">💡 ${esc(ex.note)}</div>` : ''}

    ${
      previewIsWarmup
        ? `<button type="button" class="btn btn-primary btn-full btn-sm" data-action="close-exercise-preview">Zavřít</button>`
        : `
      <div class="grid-2">
        <button type="button" class="btn btn-secondary btn-sm" data-action="coach-swap-from-modal" data-id="${esc(ex.id)}">🔄 Vyměnit cvik</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="close-exercise-preview">Zavřít</button>
      </div>`
    }
  `;
}

// ==================== WARMUP ACTIONS ====================
export function toggleWarmupItem(wuId) {
  const today = todayISO();
  if (!state.gym.doneSets[today]) state.gym.doneSets[today] = {};
  const key = `wu_${wuId}`;
  state.gym.doneSets[today][key] = !state.gym.doneSets[today][key];
  saveState();
  renderGym();
}

export function toggleWarmupCollapse() {
  warmupCollapsed = !warmupCollapsed;
  renderGym();
}

export function toggleWarmupSkip() {
  const today = todayISO();
  if (!state.gym.doneSets[today]) state.gym.doneSets[today] = {};
  const nextSkipped = !state.gym.doneSets[today].__warmup_skipped;
  state.gym.doneSets[today].__warmup_skipped = nextSkipped;
  if (!nextSkipped) warmupCollapsed = false;
  saveState();
  renderGym();
  showToast(nextSkipped ? 'Rozehřátí pro dnešek přeskočeno' : 'Rozehřátí obnoveno');
}

function renderWarmupCard(plan, doneMap) {
  const box = document.getElementById('gym-warmup-card');
  if (!box) return;

  const items = getWarmupForPlan(plan);
  const isSkipped = Boolean(doneMap.__warmup_skipped);
  const doneCount = items.filter((item) => Boolean(doneMap[`wu_${item.id}`])).length;
  const allDone = items.length > 0 && doneCount === items.length;

  if (isSkipped) {
    box.innerHTML = `
      <div class="warmup-card">
        <div class="warmup-header">
          <div class="muted small">🧘 Rozehřátí / Strečink pro dnešek přeskočeno</div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="warmup-skip">Obnovit</button>
        </div>
      </div>
    `;
    return;
  }

  const listHtml = warmupCollapsed
    ? ''
    : `
      <div class="warmup-list">
        ${items
          .map((wu) => {
            const vis = getExerciseVisual(wu);
            const checked = Boolean(doneMap[`wu_${wu.id}`]);
            return `
              <div class="warmup-item">
                <button type="button" class="warmup-thumb-btn" data-action="open-warmup-preview" data-id="${esc(wu.id)}" aria-label="Náhled ${esc(wu.name)}">
                  <img
                    src="${esc(vis.phase0Url)}"
                    data-fallback-src="${esc(vis.fallbackSrc)}"
                    alt="${esc(wu.name)}"
                    loading="lazy"
                    decoding="async"
                    class="${vis.hasRemote ? '' : 'is-fallback'}"
                  />
                </button>
                <div class="flex-1">
                  <div class="warmup-name ${checked ? 'done' : ''}">${esc(wu.name)}</div>
                  <div class="muted small">${esc(wu.duration)} · ${esc(vis.categoryLabel)}</div>
                </div>
                <button type="button" class="check-circle ${checked ? 'checked' : ''}" data-action="toggle-warmup-item" data-id="${esc(wu.id)}" aria-label="Odškrtnout ${esc(wu.name)}">${checked ? '✓' : ''}</button>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

  box.innerHTML = `
    <div class="warmup-card ${allDone ? 'is-done' : ''}">
      <div class="warmup-header">
        <div>
          <div class="warmup-title">
            <span>🧘 Rozehřátí / Strečink</span>
            ${allDone ? `<span class="status-green small">✓ Hotovo</span>` : `<span class="muted small">(${doneCount}/${items.length} · ~4 min)</span>`}
          </div>
        </div>
        <div class="btn-group">
          <button type="button" class="btn btn-secondary btn-sm" data-action="warmup-collapse">${warmupCollapsed ? 'Rozbalit' : 'Sbalit'}</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="warmup-skip">Přeskočit</button>
        </div>
      </div>
      ${listHtml}
    </div>
  `;
}

// ==================== iOS AUDIO UNLOCK & CHIME ====================
function getAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio errors on restricted environments
  }
}

function playTimerChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [880, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.16);
      gain.gain.setValueAtTime(0.0001, now + i * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.16);
      osc.stop(now + i * 0.16 + 0.26);
    });
  } catch {
    // Ignore audio errors
  }
}

// ==================== SCREEN WAKE LOCK ====================
function updateWakeLockBadge(active) {
  const badge = document.getElementById('timer-wakelock-badge');
  if (badge) badge.classList.toggle('hidden', !active);
}

async function acquireWakeLock() {
  if (!('wakeLock' in navigator) || document.hidden) return;
  try {
    if (wakeLockSentinel && !wakeLockSentinel.released) {
      updateWakeLockBadge(true);
      return;
    }
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    updateWakeLockBadge(true);
    wakeLockSentinel.addEventListener('release', () => {
      updateWakeLockBadge(false);
    });
  } catch {
    updateWakeLockBadge(false);
  }
}

async function releaseWakeLock() {
  if (!wakeLockSentinel) {
    updateWakeLockBadge(false);
    return;
  }
  try {
    await wakeLockSentinel.release();
  } catch {
    // Ignore release error
  } finally {
    wakeLockSentinel = null;
    updateWakeLockBadge(false);
  }
}

// ==================== PERSISTENT DATE.NOW() TIMER ====================
function persistTimerEnd(ts) {
  try {
    if (ts > 0) localStorage.setItem(TIMER_STORAGE_KEY, String(ts));
    else localStorage.removeItem(TIMER_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readPersistedTimerEnd() {
  try {
    const raw = localStorage.getItem(TIMER_STORAGE_KEY);
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 ? ts : 0;
  } catch {
    return 0;
  }
}

export function getRemainingTimerSeconds() {
  if (!timerEndAt) return 0;
  return Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
}

export function updateTimerDisplay() {
  const rem = getRemainingTimerSeconds();
  const m = String(Math.floor(rem / 60)).padStart(2, '0');
  const s = String(rem % 60).padStart(2, '0');
  const disp = document.getElementById('timer-display');
  if (disp) disp.textContent = `${m}:${s}`;
  const bar = document.getElementById('timer-bar');
  if (bar) bar.classList.toggle('running', rem > 0);
}

function handleTimerFinished() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerEndAt = 0;
  persistTimerEnd(0);
  updateTimerDisplay();
  releaseWakeLock();
  playTimerChime();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  showToast('Pauza skončila! Jde se na další sérii.');
}

function startTimerInterval() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    const rem = getRemainingTimerSeconds();
    updateTimerDisplay();
    if (rem <= 0) {
      handleTimerFinished();
    }
  }, 500);
}

export function startTimer(sec) {
  const seconds = clamp(Math.round(toNum(sec, 90)), 5, 3600);
  unlockAudio();
  timerEndAt = Date.now() + seconds * 1000;
  persistTimerEnd(timerEndAt);
  updateTimerDisplay();
  acquireWakeLock();
  startTimerInterval();
}

export function stopTimer() {
  clearInterval(timerInterval);
  timerInterval = null;
  timerEndAt = 0;
  persistTimerEnd(0);
  updateTimerDisplay();
  releaseWakeLock();
}

export function initGymTimer() {
  const saved = readPersistedTimerEnd();
  if (saved > Date.now()) {
    timerEndAt = saved;
    updateTimerDisplay();
    acquireWakeLock();
    startTimerInterval();
  } else {
    if (saved > 0) persistTimerEnd(0);
    updateTimerDisplay();
  }
}

export function onGymVisibilityChange() {
  if (document.hidden || !timerEndAt) return;
  const rem = getRemainingTimerSeconds();
  if (rem <= 0) {
    handleTimerFinished();
  } else {
    updateTimerDisplay();
    acquireWakeLock();
  }
}

// ==================== AI COACH PLAN ENGINE ====================
const DAY_NAMES_SHORT = ['Ne', 'Po', 'Út', 'St', 'Čt', 'Pá', 'So'];
const DAY_NAMES_FULL = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];

const SPLIT_DESCRIPTIONS = {
  push: 'Push — Hrudník, ramena & triceps',
  pull: 'Pull — Záda, zadní delty & biceps',
  legs: 'Legs — Nohy, hýždě & lýtka',
  muaythai: 'Muay Thai / Kondice & Core',
  rest: 'Aktivní regenerace & mobilita'
};

const LOCAL_SWAP_ALTERNATIVES = [
  { match: /bench/i, alt: { name: 'Tlaky jednoručkami na rovné lavici', reps: '8-10', mult: 0.38, note: 'Šetrnější pro ramena a větší rozsah pohybu.' } },
  { match: /šikm|sikm|incline/i, alt: { name: 'Tlaky na stroji (Chest Press)', reps: '10-12', mult: 1.5, note: 'Stabilní dráha bez zbytečného přetížení ramen.' } },
  { match: /upažov|upazov/i, alt: { name: 'Upažování na spodní kladce (jednoruč)', reps: '12-15', mult: 0.8, note: 'Konstantní napětí na boční delty po celé dráze.' } },
  { match: /triceps/i, alt: { name: 'Francouzský tlak s EZ osou', reps: '10-12', mult: 0.9, note: 'Skvělé protažení dlouhé hlavy tricepsu.' } },
  { match: /shyb|horní kladk|horni kladk/i, alt: { name: 'Stahování kladky podhmatem / neutrálním úchopem', reps: '8-10', mult: 0.95, note: 'Výborné zapojení šířky zad a šetrnější pro lokty.' } },
  { match: /přítah|pritah/i, alt: { name: 'Přítahy na stroji s oporou hrudníku', reps: '8-12', mult: 0.9, note: 'Šetří bedra a lépe izoluje střed zad.' } },
  { match: /face pull/i, alt: { name: 'Rozpažování v předklonu (zadní delty)', reps: '15', mult: 0.4, note: 'Cílí stejně na zadní delty a zdraví ramen.' } },
  { match: /biceps/i, alt: { name: 'Kladivové zdvihy jednoručkami', reps: '10-12', mult: 0.45, note: 'Zapojí biceps i předloktí šetrněji pro zápěstí.' } },
  { match: /dřep|drep/i, alt: { name: 'Bulharské dřepy s jednoručkami', reps: '8-10', mult: 0.25, note: 'Silný stimul pro nohy bez zátěže páteře.' } },
  { match: /mrtv|rumun/i, alt: { name: 'Zakopávání na stroji + Hip Thrust', reps: '10-12', mult: 0.7, note: 'Cílí na hamstringy a hýždě bez přetížení beder.' } },
  { match: /leg press/i, alt: { name: 'Výpady v chůzi s jednoručkami', reps: '10-12', mult: 0.12, note: 'Skvělá funkční alternativa pro kvadricepsy a hýždě.' } },
  { match: /lýtk|lytk/i, alt: { name: 'Výpony na lýtka vsedě', reps: '15-20', mult: 0.65, note: 'Důraz na spodní část lýtka (soleus).' } }
];

function estimateMinutesFromExercises(exercises) {
  const totalSets = (exercises || []).reduce((s, ex) => s + clamp(toNum(ex.sets, 3), 1, 12), 0);
  if (totalSets <= 0) return 20;
  return clamp(Math.round((totalSets * 2.8 + 8) / 5) * 5, 15, 120);
}

function findSplitById(splitId) {
  return state.gym.splits.find((s) => s.id === splitId) || null;
}

function getYesterdayISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatISODate(d);
}

function roundTo25(kg) {
  return Math.max(2.5, Math.round(kg / 2.5) * 2.5);
}

/**
 * Orientační startovní zkušební váha podle tělesné hmotnosti, pohlaví a typu cviku
 * (používá se jako jasně označené doporučení u cviků bez dosavadního zápisu).
 */
export function estimateTrialWeight(ex) {
  const name = String(ex?.name || '');
  if (/švihadl|svihadl|pytel|plank|core|mobilit|chůz|chuz|výklus|vyklus|klik(?!y na bradlech)/i.test(name)) {
    return 0;
  }
  const bw = clamp(toNum(state.profile?.weight, 75), 40, 150);
  const gFactor = state.profile?.gender === 'female' ? 0.58 : 1.0;

  if (/leg press/i.test(name)) return roundTo25(bw * 0.95 * gFactor);
  if (/dřep|drep|squat|mrtvý|mrtvy|deadlift|hip thrust/i.test(name)) return roundTo25(bw * 0.52 * gFactor);
  if (/bench press/i.test(name)) return roundTo25(bw * 0.42 * gFactor);
  if (/shyb|kladk|přítah|pritah|veslov|row/i.test(name)) return roundTo25(bw * 0.4 * gFactor);
  if (/lýtk|lytk|výpon|vypon/i.test(name)) return roundTo25(bw * 0.45 * gFactor);
  if (/šikm|sikm|jednoruč|jednoruck|bulhar|výpad|vypad/i.test(name)) return roundTo25(bw * 0.16 * gFactor);
  if (/upažov|upazov|zadní delt|zadni delt/i.test(name)) return roundTo25(bw * 0.08 * gFactor);
  if (/biceps|triceps|face pull|ez/i.test(name)) return roundTo25(bw * 0.2 * gFactor);
  return roundTo25(bw * 0.25 * gFactor);
}

export function getExerciseStat(ex) {
  const key = normalizeExerciseKey(ex?.name);
  return (state.gym.exerciseStats && state.gym.exerciseStats[key]) || null;
}

/**
 * Adaptivní týdenní rytmus podle reálné historie a únavy (ne 6 dní pro nováčky).
 */
export function getAdaptiveWeeklySchedule() {
  const historyCount = (state.gym.history || []).length;
  const isBeginner = historyCount < 6;

  if (isBeginner) {
    return {
      isBeginner: true,
      weeklyDaysLabel: '3–4 dny/týden (start + regenerace)',
      map: {
        1: { splitId: 'push', label: 'Push' },
        2: { splitId: 'rest', label: 'Volno' },
        3: { splitId: 'pull', label: 'Pull' },
        4: { splitId: 'rest', label: 'Volno' },
        5: { splitId: 'legs', label: 'Legs' },
        6: { splitId: 'muaythai', label: 'Kondice' },
        0: { splitId: 'rest', label: 'Volno' }
      }
    };
  }

  return {
    isBeginner: false,
    weeklyDaysLabel: '4–5 dní/týden (pokročilý rytmus)',
    map: {
      1: { splitId: 'push', label: 'Push' },
      2: { splitId: 'pull', label: 'Pull' },
      3: { splitId: 'rest', label: 'Volno' },
      4: { splitId: 'legs', label: 'Legs' },
      5: { splitId: 'push', label: 'Push' },
      6: { splitId: 'muaythai', label: 'Kondice' },
      0: { splitId: 'rest', label: 'Volno' }
    }
  };
}

function getConsecutiveWorkoutDaysBeforeToday() {
  const dates = new Set((state.gym.history || []).map((h) => h.date));
  let streak = 0;
  const d = new Date();
  for (let i = 1; i <= 7; i++) {
    const prev = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    if (dates.has(formatISODate(prev))) streak++;
    else break;
  }
  return streak;
}

function countRecentHardFeedback() {
  const stats = Object.values(state.gym.exerciseStats || {});
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 4);
  const cutoffISO = formatISODate(cutoff);
  return stats.filter((s) => s.lastFeedback === 'hard' && s.updatedAt && s.updatedAt >= cutoffISO).length;
}

function buildAutoPlanForToday() {
  const now = new Date();
  const today = todayISO();
  const dayOfWeek = now.getDay();
  const dayName = DAY_NAMES_FULL[dayOfWeek];
  const adaptive = getAdaptiveWeeklySchedule();
  const tpl = adaptive.map[dayOfWeek] || { splitId: 'push', label: 'Push' };

  let targetSplitId = tpl.splitId || 'push';
  const lastWorkout = state.gym.history?.[0] || null;
  const yesterday = getYesterdayISO();
  const streakBeforeToday = getConsecutiveWorkoutDaysBeforeToday();
  const recentHardCount = countRecentHardFeedback();
  const isFemale = state.profile?.gender === 'female';
  const verbTrained = isFemale ? 'odtrénovala' : 'odtrénoval';

  let reason = '';
  const focus = state.gym.trainingFocus;
  const focusTags = focus?.priorityMuscles?.length ? focus.priorityMuscles.slice(0, 3) : [];

  // Ochrana proti přetrénování: po 3 dnech v řadě nebo 2 dnech + těžkém feedbacku doporuč regeneraci
  if (targetSplitId !== 'rest' && (streakBeforeToday >= 3 || (streakBeforeToday >= 2 && recentHardCount >= 2))) {
    targetSplitId = 'rest';
    reason = `Máš za sebou ${streakBeforeToday} tréninkové dny v řadě${recentHardCount >= 2 ? ' s vysokou náročností sérií' : ''} — pro silový progres a regeneraci dnes doporučuji lehčí den (kdykoliv můžeš přepnout přes „Změnit dnešní plán“).`;
  }

  // Chytrá rotace: pokud jsi stejný split jel/a už včera, Coach přepne na zregenerovanou partii
  const rotation = ['push', 'pull', 'legs', 'muaythai'];
  if (
    targetSplitId !== 'rest' &&
    lastWorkout &&
    lastWorkout.date === yesterday &&
    (lastWorkout.splitId === targetSplitId ||
      lastWorkout.splitName.toLowerCase().includes(targetSplitId))
  ) {
    const idx = rotation.indexOf(targetSplitId);
    const rotatedId = rotation[(idx + 1) % rotation.length];
    const oldName = findSplitById(targetSplitId)?.name || targetSplitId;
    targetSplitId = rotatedId;
    const newName = findSplitById(rotatedId)?.name || rotatedId;
    reason = `Včera jsi ${verbTrained} ${oldName}, proto dnes pro optimální regeneraci přepínám na ${newName}.`;
  }

  let exercises = [];
  let title = '';

  if (targetSplitId === 'rest') {
    title = SPLIT_DESCRIPTIONS.rest;
    reason =
      reason ||
      `${dayName} je v adaptivním rytmu (${adaptive.weeklyDaysLabel}) den regenerace. Dej si lehkou mobilitu nebo core — nebo klepni na „Změnit dnešní plán“, pokud máš dnes chuť na trénink.`;
    exercises = [
      { id: 'rec_1', name: 'Mobilita ramen, kyčlí a hrudní páteře', sets: 2, reps: '5 min', weight: 0, muscleGroup: 'core', note: 'Uvolnění kloubů pro další silový trénink.' },
      { id: 'rec_2', name: 'Plank + Dead Bug (core)', sets: 3, reps: '45 s', weight: 0, muscleGroup: 'core', note: 'Lehká aktivace středu těla.' },
      { id: 'rec_3', name: 'Rychlá chůze / lehký výklus', sets: 1, reps: '20 min', weight: 0, muscleGroup: 'cardio', note: 'Podpora prokrvení a regenerace.' }
    ];
  } else {
    const split = findSplitById(targetSplitId) || state.gym.splits[0];
    targetSplitId = split.id;
    title = SPLIT_DESCRIPTIONS[split.id] || split.name;
    exercises = split.exercises.map((ex) => {
      const stat = getExerciseStat(ex);
      const weight =
        stat && stat.loggedCount > 0
          ? stat.suggestedWeight || stat.lastWeight || ex.weight
          : ex.weight > 0
            ? estimateTrialWeight(ex)
            : 0;
      return { ...ex, weight };
    });

    if (!reason) {
      if (lastWorkout) {
        reason = `${dayName} (${adaptive.weeklyDaysLabel}): dnes vychází ${split.name}. Poslední uložený trénink byl ${lastWorkout.splitName} (${lastWorkout.date}).`;
      } else {
        reason = `${dayName} (${adaptive.weeklyDaysLabel}): vyvážený start — ${split.name}. U cviků bez historie začni orientační zkušební vahou a po sérii dej feedback.`;
      }
    }
  }

  if (focus?.summary && focusTags.length) {
    reason += ` Zaměř se na techniku u prioritních partií (${focusTags.join(', ')}).`;
  }

  const plan = {
    date: today,
    splitId: targetSplitId,
    title,
    reason,
    estimatedMinutes: estimateMinutesFromExercises(exercises),
    focusTags,
    source: 'auto',
    exercises
  };

  state.gym.coachPlan = plan;
  if (findSplitById(targetSplitId)) {
    state.gym.activeSplitId = targetSplitId;
  }
  saveState();
  return plan;
}

export function ensureTodayCoachPlan() {
  const today = todayISO();
  if (
    state.gym.coachPlan &&
    state.gym.coachPlan.date === today &&
    Array.isArray(state.gym.coachPlan.exercises)
  ) {
    return state.gym.coachPlan;
  }
  return buildAutoPlanForToday();
}

function saveUndoSnapshot(plan) {
  previousCoachPlanSnapshot = JSON.parse(JSON.stringify(plan));
}

export function undoCoachChange() {
  if (!previousCoachPlanSnapshot) return;
  state.gym.coachPlan = previousCoachPlanSnapshot;
  previousCoachPlanSnapshot = null;
  activeCoachPanel = null;
  saveState();
  renderGym();
  showToast('Vrácen předchozí dnešní plán');
}

export function openCoachAction(panel, exerciseId = '') {
  if (coachLoading) return;
  if (panel === activeCoachPanel && !exerciseId) {
    activeCoachPanel = null;
  } else {
    activeCoachPanel = panel;
    if (panel === 'swap') {
      const plan = ensureTodayCoachPlan();
      selectedSwapExId = exerciseId || plan.exercises[0]?.id || '';
    }
  }
  renderGym();

  if (activeCoachPanel) {
    document.getElementById('gym-coach-card')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export function localSwapFallback(ex, currentExercises) {
  const existing = new Set(currentExercises.map((e) => e.name.toLowerCase()));
  const found = LOCAL_SWAP_ALTERNATIVES.find((item) => item.match.test(ex.name));
  if (found && !existing.has(found.alt.name.toLowerCase())) {
    const newWeight = ex.weight > 0 ? Math.max(2.5, Math.round((ex.weight * found.alt.mult) / 2.5) * 2.5) : 0;
    return {
      name: found.alt.name,
      sets: ex.sets,
      reps: found.alt.reps,
      weight: newWeight,
      note: `${found.alt.note} (lokální náhrada)`
    };
  }
  return {
    name: `${ex.name} — varianta s jednoručkami / na stroji`,
    sets: ex.sets,
    reps: ex.reps,
    weight: ex.weight > 0 ? Math.max(2.5, Math.round((ex.weight * 0.7) / 2.5) * 2.5) : 0,
    note: 'Lokální náhrada — pro přesné AI návrhy přidej Gemini klíč v Nastavení.'
  };
}

/**
 * Připraví návrh výměny cviku pro Action Engine bez okamžitého zápisu do stavu.
 */
export async function proposeExerciseSwapForAction(targetHint = '', reason = '') {
  const plan = ensureTodayCoachPlan();
  if (!plan.exercises.length) return null;

  const hintLower = String(targetHint || '').toLowerCase().trim();
  let targetEx =
    (hintLower &&
      plan.exercises.find((e) => e.name.toLowerCase().includes(hintLower))) ||
    null;

  if (!targetEx && hintLower) {
    const words = hintLower.split(/\s+/).filter((w) => w.length >= 3);
    targetEx = plan.exercises.find((e) => words.some((w) => e.name.toLowerCase().includes(w))) || null;
  }

  if (!targetEx) {
    targetEx = plan.exercises[0];
  }

  let replacement;
  if (state.geminiKey) {
    try {
      replacement = await swapExerciseWithAI({
        exercise: targetEx,
        planTitle: plan.title,
        currentExercises: plan.exercises,
        reason,
        trainingFocus: state.gym.trainingFocus
      });
    } catch {
      replacement = localSwapFallback(targetEx, plan.exercises);
    }
  } else {
    replacement = localSwapFallback(targetEx, plan.exercises);
  }

  return {
    planTitle: plan.title,
    oldExercise: { ...targetEx },
    replacement
  };
}

/**
 * Aplikuje potvrzenou výměnu cviku z Action Engine do dnešního plánu.
 */
export function applyProposedExerciseSwap(oldExId, replacement) {
  const plan = ensureTodayCoachPlan();
  const idx = plan.exercises.findIndex((e) => e.id === oldExId);
  if (idx === -1 || !replacement) return false;

  saveUndoSnapshot(plan);
  plan.exercises[idx] = {
    id: uid(),
    name: replacement.name,
    sets: clamp(Math.round(toNum(replacement.sets, 3)), 1, 10),
    reps: String(replacement.reps || '8-10'),
    weight: Math.max(0, toNum(replacement.weight, 0)),
    ...(replacement.muscleGroup ? { muscleGroup: replacement.muscleGroup } : {}),
    ...(replacement.note ? { note: replacement.note } : {})
  };
  plan.estimatedMinutes = estimateMinutesFromExercises(plan.exercises);
  plan.source = state.geminiKey ? 'ai' : 'auto';
  saveState();
  renderGym();
  return true;
}

export async function submitCoachSwap() {
  if (coachLoading) return;
  const plan = ensureTodayCoachPlan();
  const selectEl = document.getElementById('coach-swap-select');
  const reasonEl = document.getElementById('coach-swap-reason');
  const exId = selectEl?.value || selectedSwapExId;
  const reason = reasonEl?.value.trim() || '';

  const exIdx = plan.exercises.findIndex((e) => e.id === exId);
  if (exIdx === -1) {
    showToast('Vyber cvik, který chceš vyměnit');
    return;
  }

  const targetEx = plan.exercises[exIdx];
  saveUndoSnapshot(plan);

  if (!state.geminiKey) {
    const alt = localSwapFallback(targetEx, plan.exercises);
    plan.exercises[exIdx] = { id: uid(), ...alt };
    plan.source = 'auto';
    activeCoachPanel = null;
    saveState();
    renderGym();
    showToast(`Vyměněno za: ${alt.name}`);
    return;
  }

  coachLoading = true;
  coachLoadingLabel = `AI Coach hledá náhradu za ${targetEx.name}…`;
  renderGym();

  try {
    const replacement = await swapExerciseWithAI({
      exercise: targetEx,
      planTitle: plan.title,
      currentExercises: plan.exercises,
      reason,
      trainingFocus: state.gym.trainingFocus
    });

    plan.exercises[exIdx] = {
      id: uid(),
      name: replacement.name,
      sets: replacement.sets,
      reps: replacement.reps,
      weight: replacement.weight,
      ...(replacement.muscleGroup ? { muscleGroup: replacement.muscleGroup } : {}),
      ...(replacement.note ? { note: replacement.note } : {})
    };
    plan.estimatedMinutes = estimateMinutesFromExercises(plan.exercises);
    plan.source = 'ai';
    activeCoachPanel = null;
    saveState();
    showToast(`AI vyměnilo cvik: ${replacement.name}`);
  } catch (err) {
    previousCoachPlanSnapshot = null;
    showToast(err?.message || 'Nepodařilo se vyměnit cvik přes AI.', 3500);
  } finally {
    coachLoading = false;
    coachLoadingLabel = '';
    renderGym();
  }
}

export async function submitCoachDuration(presetMinutes = null) {
  if (coachLoading) return;
  const plan = ensureTodayCoachPlan();
  const inputVal = document.getElementById('coach-duration-min')?.value;
  const targetMinutes = clamp(Math.round(toNum(presetMinutes ?? inputVal, 45)), 15, 120);

  if (!plan.exercises.length) {
    showToast('V dnešním plánu nejsou žádné cviky k úpravě');
    return;
  }

  saveUndoSnapshot(plan);

  if (!state.geminiKey) {
    const targetSets = Math.max(4, Math.round((targetMinutes - 8) / 2.8));
    let nextEx = plan.exercises.map((ex) => ({ ...ex }));
    let total = nextEx.reduce((s, e) => s + e.sets, 0);

    if (targetMinutes < plan.estimatedMinutes) {
      // Zkrácení v lokálním režimu
      nextEx = nextEx.slice(0, targetMinutes <= 25 ? 3 : 4);
      total = nextEx.reduce((s, e) => s + e.sets, 0);
      for (let i = nextEx.length - 1; i >= 0 && total > targetSets; i--) {
        while (nextEx[i].sets > 2 && total > targetSets) {
          nextEx[i].sets--;
          total--;
        }
      }
      plan.reason = `Trénink zkrácen na ~${targetMinutes} min (zachovány klíčové cviky, snížen objem sérií).`;
    } else {
      // Prodloužení v lokálním režimu: přidej pracovní série (do max 5) + případný doplňkový cvik
      for (let i = 0; i < nextEx.length && total < targetSets; i++) {
        while (nextEx[i].sets < 5 && total < targetSets) {
          nextEx[i].sets++;
          total++;
        }
      }
      if (total < targetSets) {
        const extraName =
          plan.splitId === 'pull'
            ? 'Rozpažování v předklonu (zadní delty)'
            : plan.splitId === 'legs'
              ? 'Výpady v chůzi s jednoručkami'
              : 'Plank + Core finišer';
        const extraWeight = extraName.includes('Plank') ? 0 : estimateTrialWeight({ name: extraName });
        nextEx.push({
          id: uid(),
          name: extraName,
          sets: clamp(targetSets - total, 2, 4),
          reps: extraName.includes('Plank') ? '60 s' : '12-15',
          weight: extraWeight,
          note: 'Doplňkový cvik pro prodloužený trénink.'
        });
      }
      plan.reason = `Trénink prodloužen na ~${targetMinutes} min (přidány série a doplňkový objem).`;
    }

    plan.exercises = nextEx;
    plan.estimatedMinutes = targetMinutes;
    activeCoachPanel = null;
    saveState();
    renderGym();
    showToast(`Délka tréninku upravena na ~${targetMinutes} min`);
    return;
  }

  coachLoading = true;
  coachLoadingLabel = `AI Coach upravuje délku tréninku na ${targetMinutes} min…`;
  renderGym();

  try {
    const adjusted = await adjustWorkoutDurationWithAI({
      plan,
      targetMinutes,
      trainingFocus: state.gym.trainingFocus,
      profile: state.profile
    });

    plan.title = adjusted.title;
    plan.reason = adjusted.reason;
    plan.estimatedMinutes = adjusted.estimatedMinutes;
    plan.exercises = adjusted.exercises.map((ex) => ({
      id: ex.id || uid(),
      name: ex.name,
      sets: ex.sets,
      reps: ex.reps,
      weight: ex.weight,
      ...(ex.muscleGroup ? { muscleGroup: ex.muscleGroup } : {}),
      ...(ex.note ? { note: ex.note } : {})
    }));
    plan.source = 'ai';
    activeCoachPanel = null;
    saveState();
    showToast(`Délka tréninku upravena na ~${plan.estimatedMinutes} min`);
  } catch (err) {
    previousCoachPlanSnapshot = null;
    showToast(err?.message || 'Nepodařilo se upravit délku tréninku přes AI.', 3500);
  } finally {
    coachLoading = false;
    coachLoadingLabel = '';
    renderGym();
  }
}

export const submitCoachShorten = submitCoachDuration;

function localChangePlanFallback(promptText) {
  const lower = promptText.toLowerCase();
  let chosen = null;
  if (/záda|zada|pull|biceps/.test(lower)) chosen = findSplitById('pull');
  else if (/noh|legs|dřep|drep/.test(lower)) chosen = findSplitById('legs');
  else if (/muay|kondic|kardio|pytel|doma|lehč|lehc/.test(lower)) chosen = findSplitById('muaythai');
  else if (/hrud|push|prsa|ramen|triceps/.test(lower)) chosen = findSplitById('push');

  if (!chosen) {
    const currentId = state.gym.coachPlan?.splitId;
    const other = state.gym.splits.find((s) => s.id !== currentId);
    chosen = other || state.gym.splits[0];
  }

  const exercises = chosen.exercises.map((ex) => ({ ...ex }));
  return {
    splitId: chosen.id,
    title: SPLIT_DESCRIPTIONS[chosen.id] || chosen.name,
    reason: `Plán přepnut na ${chosen.name} dle tvého zadání (lokální režim bez Gemini klíče).`,
    estimatedMinutes: estimateMinutesFromExercises(exercises),
    focusTags: state.gym.trainingFocus?.priorityMuscles?.slice(0, 3) || [],
    exercises
  };
}

export async function submitCoachChangePlan(presetPrompt = null) {
  if (coachLoading) return;
  const plan = ensureTodayCoachPlan();
  const inputEl = document.getElementById('coach-change-input');
  const userPrompt = String(presetPrompt !== null ? presetPrompt : inputEl?.value || '').trim();

  if (!userPrompt) {
    showToast('Napiš, jak chceš dnešní plán změnit');
    return;
  }

  saveUndoSnapshot(plan);

  if (!state.geminiKey) {
    const next = localChangePlanFallback(userPrompt);
    state.gym.coachPlan = {
      date: todayISO(),
      ...next,
      source: 'auto'
    };
    activeCoachPanel = null;
    saveState();
    renderGym();
    showToast(`Dnešní plán změněn: ${next.title}`);
    return;
  }

  coachLoading = true;
  coachLoadingLabel = 'AI Coach sestavuje nový dnešní plán…';
  renderGym();

  try {
    const next = await changeTodayWorkoutWithAI({
      currentPlan: plan,
      userPrompt,
      history: state.gym.history,
      trainingFocus: state.gym.trainingFocus,
      availableSplits: state.gym.splits
    });

    state.gym.coachPlan = {
      date: todayISO(),
      splitId: next.splitId,
      title: next.title,
      reason: next.reason,
      estimatedMinutes: next.estimatedMinutes,
      focusTags: next.focusTags.length
        ? next.focusTags
        : state.gym.trainingFocus?.priorityMuscles?.slice(0, 3) || [],
      source: 'ai',
      exercises: next.exercises.map((ex) => ({
        id: uid(),
        name: ex.name,
        sets: ex.sets,
        reps: ex.reps,
        weight: ex.weight,
        ...(ex.muscleGroup ? { muscleGroup: ex.muscleGroup } : {}),
        ...(ex.note ? { note: ex.note } : {})
      }))
    };

    activeCoachPanel = null;
    saveState();
    showToast(`Nový plán připraven: ${next.title}`);
  } catch (err) {
    previousCoachPlanSnapshot = null;
    showToast(err?.message || 'Nepodařilo se změnit plán přes AI.', 3500);
  } finally {
    coachLoading = false;
    coachLoadingLabel = '';
    renderGym();
  }
}

export function applyTrainingFocus(focusData) {
  state.gym.trainingFocus = {
    summary: String(focusData.summary || '').trim(),
    priorityMuscles: Array.isArray(focusData.priorityMuscles) ? focusData.priorityMuscles.slice(0, 6) : [],
    adjustments: Array.isArray(focusData.adjustments) ? focusData.adjustments.slice(0, 6) : [],
    comparisonSummary: String(focusData.comparisonSummary || '').trim(),
    updatedAt: todayISO()
  };

  if (state.gym.coachPlan && state.gym.coachPlan.date === todayISO()) {
    state.gym.coachPlan.focusTags = state.gym.trainingFocus.priorityMuscles.slice(0, 4);
  }

  saveState();
  renderGym();
}

export function clearTrainingFocus() {
  state.gym.trainingFocus = defaultTrainingFocus();
  if (state.gym.coachPlan && state.gym.coachPlan.date === todayISO()) {
    state.gym.coachPlan.focusTags = [];
  }
  saveState();
  renderGym();
}

// ==================== EXERCISES & SETS (TODAY'S COACH PLAN) ====================
export function toggleGymSet(exId, setIdx) {
  const today = todayISO();
  if (!state.gym.doneSets[today]) state.gym.doneSets[today] = {};
  const key = `${exId}_${setIdx}`;
  state.gym.doneSets[today][key] = !state.gym.doneSets[today][key];
  saveState();
  renderGym();
  if (state.gym.doneSets[today][key]) {
    startTimer(90);
  }
}

export function updateExerciseWeight(exId, delta) {
  const plan = ensureTodayCoachPlan();
  const ex = plan.exercises.find((e) => e.id === exId);
  if (!ex) return;

  const nextWeight = Math.max(0, +(toNum(ex.weight, 0) + delta).toFixed(2));
  ex.weight = nextWeight;

  // Přenes progresivní váhu i do základního splitu, pokud jde o standardní cvik
  state.gym.splits.forEach((s) => {
    const match = s.exercises.find((baseEx) => baseEx.id === exId || baseEx.name === ex.name);
    if (match) match.weight = nextWeight;
  });

  saveState();
  renderGym();
}

export function editGymExercise(exId) {
  const plan = ensureTodayCoachPlan();
  const ex = plan.exercises.find((e) => e.id === exId);
  if (!ex) return;

  const newName = prompt('Upravit název cviku:', ex.name);
  if (newName === null) return;
  const newSets = prompt('Počet sérií (1–12):', String(ex.sets));
  const newReps = prompt('Opakování:', ex.reps);

  ex.name = newName.trim() || ex.name;
  if (newSets !== null && !Number.isNaN(parseInt(newSets, 10))) {
    ex.sets = clamp(parseInt(newSets, 10), 1, 12);
  }
  if (newReps !== null && newReps.trim()) {
    ex.reps = newReps.trim();
  }
  plan.estimatedMinutes = estimateMinutesFromExercises(plan.exercises);
  saveState();
  renderGym();
}

export function deleteGymExercise(exId) {
  const plan = ensureTodayCoachPlan();
  plan.exercises = plan.exercises.filter((e) => e.id !== exId);
  plan.estimatedMinutes = estimateMinutesFromExercises(plan.exercises);
  saveState();
  renderGym();
}

export function addGymExerciseFromForm() {
  const nameEl = document.getElementById('gym-ex-name');
  const setsEl = document.getElementById('gym-ex-sets');
  const repsEl = document.getElementById('gym-ex-reps');
  const weightEl = document.getElementById('gym-ex-weight');

  const name = nameEl?.value.trim() || '';
  const sets = clamp(parseInt(setsEl?.value, 10) || 3, 1, 12);
  const reps = repsEl?.value.trim() || '10';
  const weight = Math.max(0, toNum(weightEl?.value, 0));

  if (!name) {
    showToast('Zadej název cviku');
    return;
  }

  const plan = ensureTodayCoachPlan();
  plan.exercises.push({ id: uid(), name, sets, reps, weight });
  plan.estimatedMinutes = estimateMinutesFromExercises(plan.exercises);
  if (nameEl) nameEl.value = '';
  saveState();
  renderGym();
  showToast('Cvik přidán do dnešního plánu');
}

export function setExerciseWeightExact(exId, kg) {
  const plan = ensureTodayCoachPlan();
  const ex = plan.exercises.find((e) => e.id === exId);
  if (!ex) return;
  const nextWeight = Math.max(0, +toNum(kg, 0).toFixed(2));
  ex.weight = nextWeight;
  state.gym.splits.forEach((s) => {
    const match = s.exercises.find((baseEx) => baseEx.id === exId || baseEx.name === ex.name);
    if (match) match.weight = nextWeight;
  });
  saveState();
  renderGym();
  showToast(`Váha nastavena na ${nextWeight} kg`);
}

export function recordExerciseFeedback(exId, fb) {
  if (!['easy', 'ok', 'hard'].includes(fb)) return;
  const plan = ensureTodayCoachPlan();
  const ex = plan.exercises.find((e) => e.id === exId);
  if (!ex) return;

  if (!state.gym.exerciseStats) state.gym.exerciseStats = {};
  const key = normalizeExerciseKey(ex.name);
  const prev = state.gym.exerciseStats[key] || { loggedCount: 0, lastWeight: ex.weight, lastFeedback: '', suggestedWeight: ex.weight, updatedAt: '' };
  const today = todayISO();
  const step = /dřep|drep|leg press|mrtvý|mrtvy/i.test(ex.name) ? 5 : 2.5;

  let suggested = ex.weight;
  if (ex.weight > 0) {
    if (fb === 'easy') suggested = +(ex.weight + step).toFixed(1);
    else if (fb === 'hard') suggested = Math.max(2.5, +(ex.weight - 2.5).toFixed(1));
  }

  state.gym.exerciseStats[key] = {
    loggedCount: prev.updatedAt === today ? Math.max(1, prev.loggedCount) : prev.loggedCount + 1,
    lastWeight: ex.weight,
    lastFeedback: fb,
    suggestedWeight: suggested,
    updatedAt: today
  };

  saveState();
  renderGym();

  if (fb === 'easy' && ex.weight > 0) {
    showToast(`Lehké — příště zkus ~${suggested} kg!`);
  } else if (fb === 'hard') {
    showToast(ex.weight > 0 ? `Těžké — doporučuji pauzu 120 s a příště ~${suggested} kg` : 'Těžké — dej si delší pauzu 120 s');
  } else {
    showToast('Super — ideální pracovní váha uložena 👍');
  }
}

export function selectWeekDay(isoDate) {
  selectedWeekDate = selectedWeekDate === isoDate ? '' : isoDate;
  renderGym();
}

export function finishWorkout() {
  const today = todayISO();
  const plan = ensureTodayCoachPlan();
  const doneMap = state.gym.doneSets[today] || {};

  let completedSets = 0;
  if (!state.gym.exerciseStats) state.gym.exerciseStats = {};

  plan.exercises.forEach((ex) => {
    let c = 0;
    for (let i = 0; i < ex.sets; i++) {
      if (doneMap[`${ex.id}_${i}`]) c++;
    }
    completedSets += c;

    // Zapiš cviky s alespoň 1 odjetou sérií do historie vah, aby příště nebyly vedeny jako „bez záznamu“
    if (c > 0) {
      const key = normalizeExerciseKey(ex.name);
      const prev = state.gym.exerciseStats[key] || { loggedCount: 0, lastWeight: ex.weight, lastFeedback: 'ok', suggestedWeight: ex.weight, updatedAt: '' };
      state.gym.exerciseStats[key] = {
        loggedCount: prev.updatedAt === today ? Math.max(1, prev.loggedCount) : prev.loggedCount + 1,
        lastWeight: ex.weight,
        lastFeedback: prev.lastFeedback || 'ok',
        suggestedWeight: prev.suggestedWeight || ex.weight,
        updatedAt: today
      };
    }
  });

  if (completedSets === 0) {
    showToast('Odškrtni nejdřív aspoň jednu sérii');
    return;
  }

  state.gym.history.unshift({
    id: uid(),
    date: today,
    splitName: plan.title,
    splitId: plan.splitId,
    sets: completedSets,
    estimatedMinutes: plan.estimatedMinutes
  });
  state.gym.history = state.gym.history.slice(0, 30);
  saveState();
  renderGym();
  showToast(`Trénink uložen (${completedSets} sérií)`);
}

// ==================== RENDERING ====================
function renderCoachPanelHtml(plan) {
  if (coachLoading) {
    return `
      <div class="coach-panel text-center">
        <div class="ai-spinner" aria-hidden="true"></div>
        <div class="small muted">${esc(coachLoadingLabel || 'AI Coach pracuje…')}</div>
      </div>
    `;
  }

  if (activeCoachPanel === 'swap') {
    if (!plan.exercises.length) {
      return `<div class="coach-panel muted small">Dnes nemáš žádný cvik k výměně.</div>`;
    }
    return `
      <form id="coach-swap-form" class="coach-panel form-stack">
        <div>
          <label class="field-label" for="coach-swap-select">Který cvik chceš vyměnit?</label>
          <select id="coach-swap-select">
            ${plan.exercises
              .map(
                (ex) => `<option value="${esc(ex.id)}" ${ex.id === selectedSwapExId ? 'selected' : ''}>${esc(ex.name)}</option>`
              )
              .join('')}
          </select>
        </div>
        <div>
          <label class="field-label" for="coach-swap-reason">Důvod / omezení (volitelné)</label>
          <input id="coach-swap-reason" type="text" placeholder="Např.: nechci bench press, bolí mě rameno, obsazená kladka…" />
        </div>
        <div class="grid-2">
          <button type="submit" class="btn btn-primary btn-sm">Vyměnit cvik</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="coach-close-panel">Zavřít</button>
        </div>
      </form>
    `;
  }

  if (activeCoachPanel === 'duration') {
    const curMin = plan.estimatedMinutes || 45;
    const presets = [20, 30, 45, 60, 75];
    return `
      <form id="coach-duration-form" class="coach-panel form-stack">
        <div>
          <label class="field-label">Změnit délku dnešního cvičení (zkrátit i prodloužit):</label>
          <div class="portion-pills">
            ${presets
              .map(
                (m) => `
              <button type="button" class="portion-pill ${curMin === m ? 'active' : ''}" data-action="coach-duration-preset" data-min="${m}">${m} min</button>
            `
              )
              .join('')}
          </div>
        </div>
        <div class="flex-row">
          <input id="coach-duration-min" type="number" inputmode="numeric" min="15" max="120" value="${curMin}" placeholder="Minuty (15–120)" />
          <button type="submit" class="btn btn-primary btn-sm btn-shrink-0">Upravit</button>
          <button type="button" class="btn btn-secondary btn-sm btn-shrink-0" data-action="coach-close-panel">Zavřít</button>
        </div>
      </form>
    `;
  }

  if (activeCoachPanel === 'change') {
    return `
      <form id="coach-change-form" class="coach-panel form-stack">
        <div>
          <label class="field-label">Rychlé předvolby</label>
          <div class="portion-pills">
            <button type="button" class="portion-pill" data-action="coach-change-preset" data-prompt="Dnes chci jet záda a biceps (Pull)">Pull / Záda</button>
            <button type="button" class="portion-pill" data-action="coach-change-preset" data-prompt="Dnes chci jet nohy (Legs)">Legs / Nohy</button>
            <button type="button" class="portion-pill" data-action="coach-change-preset" data-prompt="Dnes chci Muay Thai kondici a core">Muay Thai</button>
            <button type="button" class="portion-pill" data-action="coach-change-preset" data-prompt="Krátký 30min trénink celého těla doma bez činek">Doma 30 min</button>
          </div>
        </div>
        <div>
          <label class="field-label" for="coach-change-input">Nebo napiš vlastní požadavek pro AI Coache</label>
          <input id="coach-change-input" type="text" placeholder="Např.: bolí mě koleno, dej mi radši vršek těla…" />
        </div>
        <div class="grid-2">
          <button type="submit" class="btn btn-primary btn-sm">Změnit dnešní plán</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="coach-close-panel">Zavřít</button>
        </div>
      </form>
    `;
  }

  return '';
}

function renderWeeklyStrip(todayPlan) {
  const stripEl = document.getElementById('gym-week-strip');
  const detailEl = document.getElementById('gym-week-day-detail');
  if (!stripEl) return;

  const now = new Date();
  const todayStr = todayISO();
  const diffToMon = (now.getDay() + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
  const adaptive = getAdaptiveWeeklySchedule();

  const historyByDate = new Map();
  (state.gym.history || []).forEach((h) => {
    const arr = historyByDate.get(h.date) || [];
    arr.push(h);
    historyByDate.set(h.date, arr);
  });

  const weekDays = [];
  const cells = [];

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const iso = formatISODate(d);
    const dow = d.getDay();
    const loggedList = historyByDate.get(iso) || [];
    const logged = loggedList[0] || null;
    const isToday = iso === todayStr;
    const isSelected = selectedWeekDate === iso;
    const tpl = adaptive.map[dow] || { splitId: 'rest', label: 'Volno' };

    let tag = tpl.label;
    if (logged) {
      tag = logged.splitName.split(/[—–-]/)[0].trim();
    } else if (isToday) {
      tag = todayPlan.title.split(/[—–-]/)[0].trim();
    }

    weekDays.push({ d, iso, dow, loggedList, isToday, tpl });

    cells.push(`
      <button type="button" class="week-day-cell ${isToday ? 'is-today' : ''} ${logged ? 'is-done' : ''} ${isSelected ? 'is-selected' : ''}" data-action="gym-select-week-day" data-date="${iso}" aria-pressed="${isSelected ? 'true' : 'false'}">
        <span class="week-day-name">${DAY_NAMES_SHORT[dow]}</span>
        <span class="week-day-num">${d.getDate()}.</span>
        <span class="week-day-tag" title="${esc(tag)}">${esc(tag)}</span>
        <span class="week-day-dot">${logged ? '✓' : isToday ? '●' : '·'}</span>
      </button>
    `);
  }

  stripEl.innerHTML = cells.join('');

  if (!detailEl) return;
  const selected = weekDays.find((w) => w.iso === selectedWeekDate);
  if (!selected) {
    detailEl.innerHTML = '';
    return;
  }

  const headerTitle = `${DAY_NAMES_FULL[selected.dow]} ${selected.d.getDate()}. ${selected.d.getMonth() + 1}.`;
  let bodyHtml = '';

  if (selected.loggedList.length) {
    bodyHtml = `
      <div class="ai-badges-row mb-8"><span class="badge-soft status-green">✓ Odtrénováno</span></div>
      ${selected.loggedList
        .map(
          (h) => `
        <div class="small" style="color:#e5e5ea; margin-bottom:4px;">
          <strong>${esc(h.splitName)}</strong> · ${h.sets} sérií${h.estimatedMinutes ? ` · ~${h.estimatedMinutes} min` : ''}
        </div>
      `
        )
        .join('')}
    `;
  } else if (selected.isToday) {
    bodyHtml = `
      <div class="ai-badges-row mb-8">
        <span class="badge-soft">Dnešní plán AI Coache</span>
        <span class="badge-soft">⏱ ~${todayPlan.estimatedMinutes} min</span>
      </div>
      <div class="item-name-strong mb-8">${esc(todayPlan.title)}</div>
      <ul class="ai-assumptions-list">
        ${todayPlan.exercises.map((e) => `<li>${esc(e.name)} (${e.sets}×${esc(e.reps)}${e.weight > 0 ? ` · ${e.weight} kg` : ''})</li>`).join('')}
      </ul>
    `;
  } else if (selected.tpl.splitId === 'rest') {
    bodyHtml = `
      <div class="ai-badges-row mb-8"><span class="badge-soft">Den regenerace (${esc(adaptive.weeklyDaysLabel)})</span></div>
      <div class="muted small">Plánováno volno / lehká mobilita nebo procházka pro regeneraci svalů a nervové soustavy.</div>
    `;
  } else {
    const split = findSplitById(selected.tpl.splitId);
    const estMin = split ? estimateMinutesFromExercises(split.exercises) : 45;
    bodyHtml = `
      <div class="ai-badges-row mb-8">
        <span class="badge-soft">Naplánovaný trénink</span>
        <span class="badge-soft">⏱ ~${estMin} min</span>
      </div>
      <div class="item-name-strong mb-8">${esc(SPLIT_DESCRIPTIONS[selected.tpl.splitId] || selected.tpl.label)}</div>
      ${
        split
          ? `<ul class="ai-assumptions-list">${split.exercises.map((e) => `<li>${esc(e.name)} (${e.sets}×${esc(e.reps)})</li>`).join('')}</ul>`
          : ''
      }
    `;
  }

  detailEl.innerHTML = `
    <div class="week-day-detail">
      <div class="row-between mb-8">
        <div class="item-name-strong">${esc(headerTitle)}</div>
        <button type="button" class="icon-btn" data-action="gym-close-week-day" aria-label="Zavřít náhled dne">✕</button>
      </div>
      ${bodyHtml}
    </div>
  `;
}

export function renderGym() {
  const today = todayISO();
  const doneMap = state.gym.doneSets[today] || {};
  const plan = ensureTodayCoachPlan();

  // 1. Karta „Dnešní plán od AI Coache“
  const coachEl = document.getElementById('gym-coach-card');
  if (coachEl) {
    const tags = plan.focusTags?.length
      ? plan.focusTags
      : state.gym.trainingFocus?.priorityMuscles?.slice(0, 3) || [];

    const totalSets = plan.exercises.reduce((s, e) => s + e.sets, 0);
    const completedSets = plan.exercises.reduce((sum, ex) => {
      let c = 0;
      for (let i = 0; i < ex.sets; i++) if (doneMap[`${ex.id}_${i}`]) c++;
      return sum + c;
    }, 0);

    coachEl.innerHTML = `
      <div class="coach-eyebrow">
        <span class="coach-badge">${plan.source === 'ai' ? '✨ AI Coach · upraveno' : '✨ Dnešní plán od AI Coache'}</span>
        <span class="coach-time-pill">⏱ ~${plan.estimatedMinutes} min · ${completedSets}/${totalSets} sérií</span>
      </div>
      <h2 class="coach-plan-title">${esc(plan.title)}</h2>
      <p class="coach-reason">${esc(plan.reason)}</p>
      ${
        tags.length
          ? `<div class="coach-focus-row">${tags.map((t) => `<span class="focus-tag">🎯 ${esc(t)}</span>`).join('')}</div>`
          : ''
      }
      <div class="coach-actions-row">
        <button type="button" class="coach-action-btn ${activeCoachPanel === 'swap' ? 'active' : ''}" data-action="coach-open-swap">🔄 Vyměnit cvik</button>
        <button type="button" class="coach-action-btn ${activeCoachPanel === 'duration' ? 'active' : ''}" data-action="coach-open-duration">⏱ Změnit délku cvičení</button>
        <button type="button" class="coach-action-btn ${activeCoachPanel === 'change' ? 'active' : ''}" data-action="coach-open-change">✨ Změnit dnešní plán</button>
      </div>
      ${renderCoachPanelHtml(plan)}
      <div class="coach-footer-row">
        <button type="button" class="btn-pill" data-action="open-physique-tab">🎯 Postava &amp; Dream cíl</button>
        ${
          previousCoachPlanSnapshot
            ? `<button type="button" class="btn btn-secondary btn-sm" data-action="coach-undo">↩ Vrátit předchozí</button>`
            : `<span class="muted small">${state.geminiKey ? 'AI Coach aktivní' : 'Lokální režim (bez AI klíče)'}</span>`
        }
      </div>
    `;
  }

  // 1.5 Úvodní Rozehřátí / Strečink podle dnešního plánu
  renderWarmupCard(plan, doneMap);

  // 2. Cviky dnešního plánu
  const exList = document.getElementById('gym-exercises-list');
  if (exList) {
    if (!plan.exercises.length) {
      exList.innerHTML = `<div class="card empty-state">V dnešním plánu nejsou žádné cviky. Přidej cvik níže nebo požádej AI Coache o změnu plánu.</div>`;
    } else {
      exList.innerHTML = plan.exercises
        .map((ex) => {
          const chips = Array.from({ length: ex.sets }, (_, i) => {
            const isDone = !!doneMap[`${ex.id}_${i}`];
            return `<button type="button" class="set-chip ${isDone ? 'done' : ''}" data-action="toggle-set" data-id="${esc(ex.id)}" data-idx="${i}">${i + 1}. série${isDone ? ' ✓' : ''}</button>`;
          }).join('');

          const vis = getExerciseVisual(ex);
          const stat = getExerciseStat(ex);
          const hasLoggedHistory = Boolean(stat && stat.loggedCount > 0);
          const trialKg = estimateTrialWeight(ex);
          let doneSetsForEx = 0;
          for (let i = 0; i < ex.sets; i++) {
            if (doneMap[`${ex.id}_${i}`]) doneSetsForEx++;
          }

          const trialWarnHtml =
            !hasLoggedHistory && ex.weight > 0
              ? `
                <div class="trial-weight-warn">
                  ⚠️ Bez předchozího zápisu — orientační zkušební váha (cca <strong>${trialKg} kg</strong>). Začni zlehka na techniku a po sérii dej feedback.
                  ${
                    Math.abs(ex.weight - trialKg) >= 2.5
                      ? `<button type="button" class="btn btn-secondary btn-sm mt-8" data-action="apply-trial-weight" data-id="${esc(ex.id)}" data-kg="${trialKg}">Nastavit zkušební ${trialKg} kg</button>`
                      : ''
                  }
                </div>`
              : '';

          const showFeedback = doneSetsForEx > 0 || Boolean(stat?.lastFeedback);
          const activeFb = stat?.updatedAt === today ? stat.lastFeedback : '';
          let fbTipHtml = '';
          if (stat?.lastFeedback === 'easy' && ex.weight > 0) {
            const nextKg = stat.suggestedWeight || +(ex.weight + 2.5).toFixed(1);
            fbTipHtml = `
              <div class="fb-tip">
                <span>💡 Doporučení: příště zkus <strong>${nextKg} kg</strong></span>
                ${nextKg > ex.weight ? `<button type="button" class="btn btn-secondary btn-sm" data-action="apply-trial-weight" data-id="${esc(ex.id)}" data-kg="${nextKg}">Použít ${nextKg} kg</button>` : ''}
              </div>`;
          } else if (stat?.lastFeedback === 'hard') {
            const lowerKg = stat.suggestedWeight || Math.max(2.5, +(ex.weight - 2.5).toFixed(1));
            fbTipHtml = `
              <div class="fb-tip">
                <span>💡 Náročné: dej pauzu 120 s${ex.weight > 0 ? ` · příště ~${lowerKg} kg` : ''}</span>
                ${ex.weight > 2.5 && lowerKg < ex.weight ? `<button type="button" class="btn btn-secondary btn-sm" data-action="apply-trial-weight" data-id="${esc(ex.id)}" data-kg="${lowerKg}">Uber na ${lowerKg} kg</button>` : ''}
              </div>`;
          } else if (stat?.lastFeedback === 'ok') {
            fbTipHtml = `<div class="fb-tip"><span>👍 Ověřená pracovní váha uložena pro další trénink.</span></div>`;
          }

          const feedbackHtml = showFeedback
            ? `
              <div class="set-feedback-box">
                <div class="muted small">Jak šla série? (upraví doporučení pro příště)</div>
                <div class="set-feedback-row">
                  <button type="button" class="fb-btn ${activeFb === 'easy' ? 'active' : ''}" data-action="exercise-feedback" data-id="${esc(ex.id)}" data-fb="easy">😌 Lehké</button>
                  <button type="button" class="fb-btn ${activeFb === 'ok' ? 'active' : ''}" data-action="exercise-feedback" data-id="${esc(ex.id)}" data-fb="ok">👍 V pohodě</button>
                  <button type="button" class="fb-btn ${activeFb === 'hard' ? 'active' : ''}" data-action="exercise-feedback" data-id="${esc(ex.id)}" data-fb="hard">🔥 Těžké</button>
                </div>
                ${fbTipHtml}
              </div>`
            : '';

          return `
            <div class="exercise-card">
              <div class="exercise-top">
                <button type="button" class="exercise-thumb-btn" data-action="open-exercise-preview" data-id="${esc(ex.id)}" aria-label="Náhled cviku ${esc(ex.name)}">
                  <img
                    src="${esc(vis.phase0Url)}"
                    data-fallback-src="${esc(vis.fallbackSrc)}"
                    alt="${esc(ex.name)}"
                    loading="lazy"
                    decoding="async"
                    class="${vis.hasRemote ? '' : 'is-fallback'}"
                  />
                  <span class="exercise-thumb-zoom" aria-hidden="true">🔍</span>
                </button>
                <div class="flex-1">
                  <div class="exercise-name">${esc(ex.name)}</div>
                  <div class="muted small">${esc(vis.categoryLabel)}</div>
                  ${ex.note ? `<div class="exercise-note">${esc(ex.note)}</div>` : ''}
                </div>
                <div class="btn-group-tight">
                  <button type="button" class="icon-btn" title="Vyměnit tento cvik přes AI Coache" data-action="coach-swap-exercise" data-id="${esc(ex.id)}">🔄</button>
                  <button type="button" class="icon-btn" title="Upravit cvik" data-action="edit-exercise" data-id="${esc(ex.id)}">✎</button>
                  <button type="button" class="icon-btn" title="Smazat cvik" data-action="delete-exercise" data-id="${esc(ex.id)}">✕</button>
                </div>
              </div>
              ${trialWarnHtml}
              <div class="exercise-meta-row">
                <div class="muted small">${ex.sets} × ${esc(ex.reps)} · ${ex.weight > 0 ? `${ex.weight} kg` : 'vlastní váha'}</div>
                <div class="btn-group">
                  <button type="button" class="btn btn-secondary btn-sm" data-action="weight-delta" data-id="${esc(ex.id)}" data-delta="-2.5">−2.5 kg</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-action="weight-delta" data-id="${esc(ex.id)}" data-delta="2.5">+2.5 kg</button>
                </div>
              </div>
              <div class="sets-row">${chips}</div>
              ${feedbackHtml}
            </div>
          `;
        })
        .join('');
    }
  }

  // 3. Doplňkový týdenní přehled Po–Ne
  renderWeeklyStrip(plan);

  // 4. Zachovaná historie odtrénovaných dnů
  const histEl = document.getElementById('gym-history-list');
  if (histEl) {
    if (!state.gym.history.length) {
      histEl.innerHTML = `<div class="empty-state">Zatím žádný uložený trénink.</div>`;
    } else {
      histEl.innerHTML = state.gym.history
        .map(
          (h) => `
          <div class="list-item">
            <div class="flex-1">
              <div class="item-name-strong">${esc(h.splitName)}</div>
              <div class="muted small">${esc(h.date)} · ${h.sets} sérií${h.estimatedMinutes ? ` · ~${h.estimatedMinutes} min` : ''}</div>
            </div>
            <span class="status-green">Hotovo ✓</span>
          </div>
        `
        )
        .join('');
    }
  }
}
