import {
  state,
  saveState,
  todayISO,
  tomorrowISO,
  uid,
  esc,
  toNum,
  getWaterTargetMl,
  guessMealSlotByTime,
  compressVisionPhoto,
  showToast
} from './state.js';
import { addTodoForToday, addCalendarEvent } from './calendar.js';
import {
  analyzePhysiqueWithAI,
  parseActionCommandWithAI,
  analyzeGiftPhotoWithAI
} from './ai.js';
import {
  LOCAL_FOOD_DB,
  logFoodEntry,
  parseCzechFoodText,
  requestAIFoodEstimate,
  clearPendingConfirmation,
  applyNutritionTargetsProposal,
  setFoodPhotoMode,
  generateFridgeRecipe
} from './food.js';
import {
  startTimer,
  ensureTodayCoachPlan,
  proposeExerciseSwapForAction,
  applyProposedExerciseSwap,
  submitCoachDuration,
  submitCoachChangePlan,
  applyTrainingFocus,
  clearTrainingFocus
} from './gym.js';

let recognition = null;
let isListening = false;
let callbacks = {
  onStateChanged: () => {},
  onSwitchView: () => {},
  onSwitchFoodTab: () => {},
  onSwitchMoreTab: () => {},
  onAddWater: () => {},
  onPhysiqueSaved: () => {}
};

// Action Engine — čekající potvrzovací karta (žádný tichý zápis!)
let pendingActionDraft = null;
let actionLoading = false;

// Fotky postavy žijí VÝHRADNĚ v paměti (RAM) — nikdy nejdou do state, localStorage ani JSON exportu
let physiqueCurrentPhotos = []; // [{ id, file, previewUrl }], max 3
let physiqueDreamPhoto = null; // { id, file, previewUrl } | null
let physiqueDraft = null;
let physiqueLoading = false;

// Fotka pro Dárkový radar žije VÝHRADNĚ v paměti (RAM)
let pendingGiftPhoto = null; // { file, previewUrl } | null
let giftDraft = null;
let giftLoading = false;

export function configureAssistant(cbs = {}) {
  callbacks = { ...callbacks, ...cbs };
}

export function isQuickSheetOpen() {
  return Boolean(document.getElementById('quick-modal')?.classList.contains('open'));
}

export function openQuickSheet(tab = 'voice') {
  const modal = document.getElementById('quick-modal');
  if (!modal) return;
  modal.classList.add('open');
  document.body.classList.add('modal-open');
  switchQuickTab(tab);
}

export function closeQuickSheet() {
  stopVoice();
  const modal = document.getElementById('quick-modal');
  if (modal) modal.classList.remove('open');
  document.body.classList.remove('modal-open');
}

export function switchQuickTab(tab) {
  ['voice', 'todo', 'food'].forEach((t) => {
    const el = document.getElementById('qtab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('[data-qtab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.qtab === tab);
  });

  if (tab === 'food') {
    const slotEl = document.getElementById('qf-slot');
    if (slotEl && !slotEl.dataset.userPicked) {
      slotEl.value = guessMealSlotByTime();
    }
  }
}

export function addQuickTodo() {
  const titleEl = document.getElementById('qt-title');
  const timeEl = document.getElementById('qt-time');
  const title = titleEl?.value.trim() || '';
  const time = timeEl?.value || '12:00';

  if (!title) {
    showToast('Zadej název úkolu');
    return;
  }

  addTodoForToday(title, time);
  if (titleEl) titleEl.value = '';
  callbacks.onStateChanged();
  closeQuickSheet();
  showToast('Úkol přidán');
}

export function addQuickFoodLocal() {
  const input = document.getElementById('qf-text');
  const slot = document.getElementById('qf-slot')?.value || guessMealSlotByTime();
  const txt = input?.value.trim() || '';

  if (!txt) {
    showToast('Napiš jídlo');
    return;
  }

  if (parseCzechFoodText(txt, slot, todayISO())) {
    if (input) input.value = '';
    clearPendingConfirmation('quick');
    closeQuickSheet();
    showToast('Jídlo zapsáno k dnešku!');
  } else {
    showToast('Nerozpoznáno lokálně — zkus gramy nebo klepni na AI odhad (náhled).');
  }
}

export function addQuickFoodAI() {
  requestAIFoodEstimate('quick');
}

// ==================== VOICE RECOGNITION (WITH iOS FALLBACK) ====================
export function toggleVoice() {
  if (isListening) {
    stopVoice();
    return;
  }

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const statusEl = document.getElementById('voice-status');
  if (!SR) {
    if (statusEl) {
      statusEl.textContent =
        'Tento prohlížeč nepodporuje webový mikrofon — klepni do pole níže a použij diktování na klávesnici iPhonu 🎙️.';
    }
    document.getElementById('voice-command-input')?.focus();
    showToast('Použij diktování 🎙️ na klávesnici telefonu', 3000);
    return;
  }

  recognition = new SR();
  recognition.lang = 'cs-CZ';
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    isListening = true;
    document.getElementById('mic-btn')?.classList.add('listening');
    if (statusEl) statusEl.textContent = 'Poslouchám... mluv teď';
  };

  recognition.onresult = (e) => {
    let finalText = '';
    let interimText = '';
    for (let i = 0; i < e.results.length; i++) {
      const piece = e.results[i][0]?.transcript || '';
      if (e.results[i].isFinal) finalText += piece;
      else interimText = piece;
    }
    const input = document.getElementById('voice-command-input');
    if (input) input.value = `${finalText} ${interimText}`.trim();
  };

  recognition.onerror = (e) => {
    if (statusEl) {
      statusEl.textContent = `Mikrofon není povolený nebo dostupný (${e.error}) — napiš příkaz ručně nebo diktuj klávesnicí.`;
    }
    stopVoice();
  };

  recognition.onend = () => {
    const hadText = document.getElementById('voice-command-input')?.value.trim();
    stopVoice();
    if (hadText && statusEl) {
      statusEl.textContent = 'Rozpoznáno – klepni na „Rozpoznat akci“';
    }
  };

  try {
    recognition.start();
  } catch {
    stopVoice();
  }
}

export function stopVoice() {
  isListening = false;
  document.getElementById('mic-btn')?.classList.remove('listening');
  if (recognition) {
    try {
      recognition.stop();
    } catch {
      // Ignore stop error
    }
    recognition = null;
  }
}

// ==================== SPRINT 3: ACTION ENGINE (BEZ TICHÝCH ZÁPISŮ) ====================
function extractValidTime(lower) {
  const fullMatch = lower.match(/(?:v\s+)?(\d{1,2})[:.](\d{2})/);
  if (fullMatch) {
    const h = parseInt(fullMatch[1], 10);
    const m = parseInt(fullMatch[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }

  const hourOnly = lower.match(/\bv\s+(\d{1,2})(?:\s*(?:h|hod|hodin|hodiny))?\b/);
  if (hourOnly) {
    const h = parseInt(hourOnly[1], 10);
    if (h >= 0 && h <= 23) {
      return `${String(h).padStart(2, '0')}:00`;
    }
  }

  return '12:00';
}

function estimateLocalFoodPreview(text) {
  const lower = String(text || '').toLowerCase().trim();
  if (!lower) return null;

  const kcalMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*kcal/);
  if (kcalMatch) {
    return {
      name: text.trim(),
      kcal: Math.round(toNum(kcalMatch[1], 0)),
      protein: +toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:bílkovin|bilkovin|protein|b\b)/)?.[1], 0).toFixed(1),
      carbs: +toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:sacharid|s\b)/)?.[1], 0).toFixed(1),
      fat: +toNum(lower.match(/(\d+(?:[.,]\d+)?)\s*g?\s*(?:tuk|t\b)/)?.[1], 0).toFixed(1),
      fiber: 0,
      sugar: 0,
      salt: 0
    };
  }

  const parts = lower.split(/\s+a\s+|\s+s\s+|\s+na\s+|,|\+/).map((s) => s.trim()).filter(Boolean);
  const matched = [];
  parts.forEach((part) => {
    const food = LOCAL_FOOD_DB.find((f) => f.keys.some((k) => part.includes(k)));
    if (!food) return;
    let grams = 100;
    const gMatch = part.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gram)/);
    const lzicMatch = part.match(/(\d+(?:[.,]\d+)?)?\s*(?:lžíc|lzic|lžičk|lzick)/);
    const ksMatch = part.match(/(\d+(?:[.,]\d+)?)\s*(?:ks|kus|vejc|vajíč|vajic|banán|banan|rohlík|rohlik|bal|jablk)/);
    const leadNum = part.match(/^(\d+(?:[.,]\d+)?)\s+/);
    if (gMatch) grams = toNum(gMatch[1], 100);
    else if (lzicMatch) grams = (lzicMatch[1] ? toNum(lzicMatch[1], 1) : 1) * (/lžičk|lzick/.test(part) ? 5 : 12);
    else if (ksMatch) grams = toNum(ksMatch[1], 1) * (food.unitG || 100);
    else if (leadNum) {
      const n = toNum(leadNum[1], 100);
      grams = n <= 10 && food.unitG ? n * food.unitG : n;
    } else if (food.unitG) grams = food.unitG;

    const m = grams / 100;
    matched.push({
      name: `${food.name} (${Math.round(grams)} g)`,
      kcal: food.kcal * m,
      protein: food.p * m,
      carbs: food.c * m,
      fat: food.f * m,
      fiber: food.fib * m,
      sugar: food.sug * m,
      salt: food.salt * m
    });
  });

  if (!matched.length) return null;
  return matched.reduce(
    (acc, it) => ({
      name: acc.name ? `${acc.name} + ${it.name}` : it.name,
      kcal: Math.round(acc.kcal + it.kcal),
      protein: +(acc.protein + it.protein).toFixed(1),
      carbs: +(acc.carbs + it.carbs).toFixed(1),
      fat: +(acc.fat + it.fat).toFixed(1),
      fiber: +(acc.fiber + it.fiber).toFixed(1),
      sugar: +(acc.sugar + it.sugar).toFixed(1),
      salt: +(acc.salt + it.salt).toFixed(2)
    }),
    { name: '', kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, salt: 0 }
  );
}

function parseLocalActionIntent(raw) {
  const lower = raw.toLowerCase().trim();

  // 1. Čistě navigační příkazy (čtecí — bez zápisu)
  if (/^(?:otevři|otevri|přepni|prepni|ukaž|ukaz|jdi na|zobraz)\b/.test(lower)) {
    if (/dárk|dark/.test(lower)) return { type: 'switch_view', payload: { view: 'more', subtab: 'gifts' } };
    if (/postav|dream/.test(lower)) return { type: 'switch_view', payload: { view: 'more', subtab: 'physique' } };
    if (/nastaven/.test(lower)) return { type: 'switch_view', payload: { view: 'more', subtab: 'settings' } };
    if (/rutin/.test(lower)) return { type: 'switch_view', payload: { view: 'more', subtab: 'routines' } };
    if (/kalend/.test(lower)) return { type: 'switch_view', payload: { view: 'more', subtab: 'calendar' } };
    if (/lednic/.test(lower)) return { type: 'switch_view', payload: { view: 'food', subtab: 'fridge' } };
    if (/recept/.test(lower)) return { type: 'switch_view', payload: { view: 'food', subtab: 'recipes' } };
    if (/jíd|jid/.test(lower)) return { type: 'switch_view', payload: { view: 'food', subtab: 'log' } };
    if (/gym|trénink|trenink|cvič|cvic/.test(lower)) return { type: 'switch_view', payload: { view: 'gym', subtab: '' } };
    if (/přehled|prehled|domů|domu/.test(lower)) return { type: 'switch_view', payload: { view: 'dashboard', subtab: '' } };
  }

  // 2. Časovač pauzy v Gymu (nezapisuje data)
  const timerMatch = lower.match(/(?:pauza|časovač|casovac|stopky)\s*(?:na\s+)?(\d+)\s*(min|minut|s|sek)?/);
  if (timerMatch) {
    let sec = parseInt(timerMatch[1], 10);
    if (timerMatch[2] && timerMatch[2].startsWith('min')) sec *= 60;
    return { type: 'start_timer', payload: { seconds: sec } };
  }

  // 3. Recept z lednice (naviguje a otevře potvrzovací kartu receptu)
  if (/^(?:recept z lednice|lednice|co uvařit|co uvarit|navrhni recept|návrh receptu)/i.test(lower)) {
    const query = raw.replace(/^(?:recept z lednice|lednice|co uvařit|co uvarit|navrhni recept|návrh receptu)\s*[:,-]?\s*/i, '').trim();
    return { type: 'fridge_recipe', payload: { query, slot: guessMealSlotByTime() } };
  }

  // 4. Pitný režim (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  const waterMatch = lower.match(/(?:přidej\s+|pridej\s+|zapiš\s+|zapis\s+)?(?:(\d+(?:[.,]\d+)?)\s*(?:ml|l)\s*vod|vod[auy]\s*(\d+(?:[.,]\d+)?)|vypil(?:\s+jsem)?\s*(\d+(?:[.,]\d+)?)\s*(?:ml|l)?)/);
  if (waterMatch) {
    const numStr = waterMatch[1] || waterMatch[2] || waterMatch[3];
    const num = toNum(numStr, 250);
    const ml = num > 0 && num < 10 ? Math.round(num * 1000) : Math.round(num);
    if (ml > 0) return { type: 'add_water', payload: { ml } };
  }

  // 5. Výměna cviku v Gymu (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  if (/(?:nechci\s+(?:dnes\s+)?|vyměň|vymen|nahraď|nahrad|bolí mě|boli me)/.test(lower) && !/kalend|úkol|ukol/.test(lower)) {
    const targetHint = raw
      .replace(/^(?:nechci\s+(?:dnes\s+)?|vyměň\s+|vymen\s+|nahraď\s+|nahrad\s+)/i, '')
      .replace(/\s*(?:za\s+něco|za\s+neco|jiný|jiny|cvik).*$/i, '')
      .trim();
    return { type: 'swap_exercise', payload: { targetExercise: targetHint, reason: raw } };
  }

  // 6. Délka tréninku v Gymu (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  const durMatch = lower.match(/(?:zkr[aá]t|prodlouž|prodlouz|trénink|trenink|gym|cvičení|cviceni).*?(\d{2,3})\s*(?:min|minut)/);
  if (durMatch) {
    return { type: 'change_gym_duration', payload: { minutes: parseInt(durMatch[1], 10) } };
  }

  // 7. Dárek (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  if (/^(?:dárek|darek|tip na dárek|tip na darek|přidej dárek|pridej darek)/i.test(lower)) {
    const budgetMatch = lower.match(/(?:do\s+)?(\d[\d\s]{1,6})\s*(?:kč|kc)/);
    const budgetCzk = budgetMatch ? parseInt(budgetMatch[1].replace(/\s+/g, ''), 10) : 0;
    const recMatch = raw.match(/\bpro\s+([^\s,:;]+)/i);
    const recipient = recMatch ? recMatch[1] : '';
    const title = raw
      .replace(/^(?:přidej\s+|pridej\s+)?(?:tip na\s+)?(?:dárek|darek)\s*/i, '')
      .replace(/\bpro\s+[^\s,:;]+\s*[:-]?\s*/i, '')
      .replace(/(?:do\s+)?\d[\d\s]{1,6}\s*(?:kč|kc)/gi, '')
      .trim() || raw;
    return { type: 'add_gift', payload: { title, recipient, budgetCzk, note: '' } };
  }

  // 8. Rutina (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  if (/^(?:přidej\s+|pridej\s+)?(?:rutin[au]|denní rutin[au]|denni rutin[au])\b/i.test(lower)) {
    const time = extractValidTime(lower);
    const title = raw
      .replace(/^(?:přidej\s+|pridej\s+)?(?:denní\s+|denni\s+)?rutin[au]\s*/i, '')
      .replace(/(?:\bv\s+)?\d{1,2}[:.]\d{2}/g, '')
      .replace(/\bv\s+\d{1,2}(?:\s*(?:h|hod|hodin|hodiny))?\b/gi, '')
      .trim() || raw;
    return { type: 'add_routine', payload: { title, time } };
  }

  // 9. Explicitní úkol / kalendář má přednost před detekcí jídla
  const explicitTaskOrCal = /^(?:přidej\s+|pridej\s+)?(?:do\s+kalendáře|do\s+kalendare|kalendář|kalendar|akce|úkol|ukol)\b/i.test(raw);
  const explicitFood = /^(?:snědl|snedl|snědla|snedla|jídlo|jidlo|zapiš jídlo|zapis jidlo|k snídani|k obědu|k večeři|svačina)/i.test(raw);
  const looksLikeFood = !explicitTaskOrCal && (explicitFood || /\d+\s*(?:g|gram|kcal)\b/.test(lower));

  if (looksLikeFood) {
    const clean = raw
      .replace(/^(?:snědl jsem|snedl jsem|snědla jsem|snedla jsem|jídlo|jidlo|zapiš jídlo|zapis jidlo|k snídani|k obědu|k večeři|svačina)\s*/i, '')
      .trim();
    return { type: 'log_food', payload: { foodText: clean || raw, slot: guessMealSlotByTime() } };
  }

  // 10. Kalendář nebo úkol (ZÁPISOVÁ AKCE -> povinná potvrzovací karta!)
  const time = extractValidTime(lower);
  const cleanedTitle =
    raw
      .replace(/^(?:přidej\s+|pridej\s+)?(?:do\s+kalendáře\s+|do\s+kalendare\s+|kalendář\s+|kalendar\s+|akce\s+|úkol\s+|ukol\s+)/i, '')
      .replace(/\b(?:zítra|zitra|dnes)\b/gi, '')
      .replace(/(?:\bv\s+)?\d{1,2}[:.]\d{2}/g, '')
      .replace(/\bv\s+\d{1,2}(?:\s*(?:h|hod|hodin|hodiny))?\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim() || raw;

  if (
    lower.includes('kalendář') ||
    lower.includes('kalendar') ||
    lower.includes('zítra') ||
    lower.includes('zitra') ||
    lower.startsWith('akce')
  ) {
    const date = lower.includes('zítra') || lower.includes('zitra') ? tomorrowISO() : todayISO();
    return { type: 'add_event', payload: { title: cleanedTitle, date, time } };
  }

  return { type: 'add_todo', payload: { title: cleanedTitle, time } };
}

function executeReadOnlyAction(intent) {
  if (intent.type === 'switch_view') {
    const view = ['dashboard', 'gym', 'food', 'more'].includes(intent.payload?.view)
      ? intent.payload.view
      : 'dashboard';
    const subtab = String(intent.payload?.subtab || '');
    closeQuickSheet();
    callbacks.onSwitchView(view);
    if (view === 'food') {
      if (subtab === 'fridge') {
        callbacks.onSwitchFoodTab('smart');
        setFoodPhotoMode('fridge');
      } else if (['log', 'search', 'smart', 'recipes'].includes(subtab)) {
        callbacks.onSwitchFoodTab(subtab);
      }
    } else if (view === 'more' && ['calendar', 'routines', 'gifts', 'physique', 'settings'].includes(subtab)) {
      callbacks.onSwitchMoreTab(subtab);
    }
    showToast('Přepnuto');
    return true;
  }

  if (intent.type === 'start_timer') {
    const sec = Math.max(10, Math.min(3600, Math.round(toNum(intent.payload?.seconds, 90))));
    closeQuickSheet();
    callbacks.onSwitchView('gym');
    startTimer(sec);
    showToast(`Časovač spuštěn na ${sec} s`);
    return true;
  }

  if (intent.type === 'fridge_recipe') {
    const query = String(intent.payload?.query || '').trim();
    closeQuickSheet();
    callbacks.onSwitchView('food');
    callbacks.onSwitchFoodTab('smart');
    setFoodPhotoMode('fridge');
    const fridgeInput = document.getElementById('fridge-chat-input');
    if (fridgeInput && query) fridgeInput.value = query;
    if (query && state.geminiKey) {
      // Generátor receptu z lednice vždy otevírá potvrzovací kartu (žádný tichý zápis)
      generateFridgeRecipe();
    } else {
      fridgeInput?.focus();
      showToast('Režim Lednice připraven — doplň suroviny nebo fotku');
    }
    return true;
  }

  return false;
}

function renderActionConfirmCard() {
  const box = document.getElementById('voice-action-confirm');
  if (!box) return;

  if (actionLoading) {
    box.innerHTML = `
      <div class="ai-loading-card">
        <div class="ai-spinner" aria-hidden="true"></div>
        <div class="item-name-strong">Připravuji návrh akce k potvrzení…</div>
        <div class="muted small mt-8">Nic se zatím nezapisuje.</div>
      </div>
    `;
    return;
  }

  if (!pendingActionDraft) {
    box.innerHTML = '';
    return;
  }

  const d = pendingActionDraft;
  box.innerHTML = `
    <div class="action-confirm-box">
      <div class="row-between">
        <div class="ai-confirm-title">${esc(d.badge)} ${esc(d.title)}</div>
        <span class="badge-soft">Čeká na potvrzení</span>
      </div>
      <div class="action-confirm-desc">${esc(d.description)}</div>
      ${d.detailsHtml || ''}
      <div class="grid-2 mt-10">
        <button type="button" class="btn btn-primary btn-sm" data-action="confirm-pending-action">Ano, provést</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="cancel-pending-action">Zrušit</button>
      </div>
    </div>
  `;
}

export function cancelPendingAction() {
  pendingActionDraft = null;
  actionLoading = false;
  renderActionConfirmCard();
  showToast('Akce zrušena — nic se nezapsalo');
}

export async function confirmPendingAction() {
  const d = pendingActionDraft;
  if (!d) return;

  pendingActionDraft = null;
  renderActionConfirmCard();

  switch (d.type) {
    case 'add_water': {
      callbacks.onAddWater(d.payload.ml);
      closeQuickSheet();
      showToast(`Zapsáno +${d.payload.ml} ml vody`);
      break;
    }
    case 'add_todo': {
      addTodoForToday(d.payload.title, d.payload.time);
      callbacks.onStateChanged();
      closeQuickSheet();
      showToast(`Úkol přidán (${d.payload.time})`);
      break;
    }
    case 'add_event': {
      addCalendarEvent(d.payload.title, d.payload.date, d.payload.time);
      callbacks.onStateChanged();
      closeQuickSheet();
      showToast(`Přidáno do kalendáře (${d.payload.date} ${d.payload.time})`);
      break;
    }
    case 'add_routine': {
      state.routines.push({ id: uid(), title: d.payload.title, time: d.payload.time, enabled: true });
      saveState();
      callbacks.onStateChanged();
      closeQuickSheet();
      showToast(`Rutina přidána (${d.payload.time})`);
      break;
    }
    case 'log_food_local': {
      logFoodEntry(d.payload.entry, todayISO());
      closeQuickSheet();
      showToast(`Zapsáno: ${d.payload.entry.name} (${Math.round(d.payload.entry.kcal)} kcal)`);
      break;
    }
    case 'swap_exercise': {
      const ok = applyProposedExerciseSwap(d.payload.oldExercise.id, d.payload.replacement);
      closeQuickSheet();
      callbacks.onSwitchView('gym');
      showToast(ok ? `Cvik vyměněn za: ${d.payload.replacement.name}` : 'Cvik se nepodařilo vyměnit');
      break;
    }
    case 'change_gym_duration': {
      closeQuickSheet();
      callbacks.onSwitchView('gym');
      await submitCoachDuration(d.payload.minutes);
      break;
    }
    case 'change_gym_plan': {
      closeQuickSheet();
      callbacks.onSwitchView('gym');
      await submitCoachChangePlan(d.payload.prompt);
      break;
    }
    case 'add_gift': {
      const ok = saveGiftsWithQuotaGuard([
        {
          id: uid(),
          title: d.payload.title,
          recipient: d.payload.recipient || '',
          budgetCzk: Math.max(0, Math.round(toNum(d.payload.budgetCzk, 0))),
          note: d.payload.note || '',
          searchQuery: d.payload.title,
          purchased: false,
          watchPrice: { enabled: false, targetPriceCzk: null, lastCheckedAt: '' },
          createdAt: todayISO()
        }
      ]);
      if (ok) {
        renderGiftsSection();
        closeQuickSheet();
        callbacks.onSwitchView('more');
        callbacks.onSwitchMoreTab('gifts');
        showToast(`Tip na dárek uložen: ${d.payload.title}`);
      }
      break;
    }
    default:
      break;
  }
}

export function runQuickActionChip(commandText) {
  const input = document.getElementById('voice-command-input');
  if (input) input.value = commandText;
  runSmartCommand(commandText);
}

export async function runSmartCommand(overrideText = null) {
  if (actionLoading) return;
  const input = document.getElementById('voice-command-input');
  const raw = String(overrideText !== null ? overrideText : input?.value || '').trim();
  if (!raw) {
    showToast('Zadej nebo nadiktuj příkaz');
    return;
  }

  let intent = parseLocalActionIntent(raw);

  // Pokud má uživatel Gemini API klíč a lokální parser spadl jen do obecného úkolu, zkus AI Action Engine
  const looksExplicitTodo = /^(?:přidej\s+|pridej\s+)?(?:úkol|ukol)\b/i.test(raw);
  if (state.geminiKey && intent.type === 'add_todo' && !looksExplicitTodo) {
    actionLoading = true;
    pendingActionDraft = null;
    renderActionConfirmCard();
    try {
      const plan = ensureTodayCoachPlan();
      const aiIntent = await parseActionCommandWithAI({
        text: raw,
        todayDate: todayISO(),
        tomorrowDate: tomorrowISO(),
        currentExercises: plan.exercises || [],
        defaultSlot: guessMealSlotByTime()
      });
      if (aiIntent?.type) intent = aiIntent;
    } catch {
      // Fallback zpět na lokální rozpoznání
    } finally {
      actionLoading = false;
    }
  }

  // 1. Čtecí / navigační akce provedeme okamžitě
  if (executeReadOnlyAction(intent)) {
    if (input) input.value = '';
    pendingActionDraft = null;
    renderActionConfirmCard();
    return;
  }

  // 2. Zápis jídla — pokud je AI klíč, otevře plnou potvrzovací kartu jídla v záložce Rychlé jídlo;
  // bez AI klíče ukáže potvrzovací kartu lokálního odhadu (žádný tichý zápis!)
  if (intent.type === 'log_food') {
    const foodText = String(intent.payload?.foodText || raw).trim();
    const slot = intent.payload?.slot || guessMealSlotByTime();
    if (state.geminiKey) {
      if (input) input.value = '';
      pendingActionDraft = null;
      renderActionConfirmCard();
      switchQuickTab('food');
      const qfInput = document.getElementById('qf-text');
      const qfSlot = document.getElementById('qf-slot');
      if (qfInput) qfInput.value = foodText;
      if (qfSlot) qfSlot.value = slot;
      requestAIFoodEstimate('quick', { customText: foodText, customSlot: slot });
      return;
    }

    const preview = estimateLocalFoodPreview(foodText);
    if (!preview) {
      showToast('Jídlo nerozpoznáno lokálně — zadej gramy/kcal nebo přidej Gemini klíč.');
      return;
    }
    pendingActionDraft = {
      type: 'log_food_local',
      badge: '🍽',
      title: 'Zapsat jídlo do dneška',
      description: `${preview.name} (${slot})`,
      detailsHtml: `<div class="muted small">${preview.kcal} kcal · B ${preview.protein}g · S ${preview.carbs}g · T ${preview.fat}g</div>`,
      payload: { entry: { ...preview, slot } }
    };
    if (input) input.value = '';
    renderActionConfirmCard();
    return;
  }

  // 3. Všechny ostatní zápisové akce -> POVINNÁ POTVRZOVACÍ KARTA!
  if (intent.type === 'add_water') {
    const ml = Math.max(50, Math.min(3000, Math.round(toNum(intent.payload?.ml, 250))));
    const cur = state.water[todayISO()] || 0;
    const target = getWaterTargetMl();
    pendingActionDraft = {
      type: 'add_water',
      badge: '💧',
      title: 'Zapsat pitný režim',
      description: `Přidat +${ml} ml vody k dnešku.`,
      detailsHtml: `<div class="muted small">Stav vody: ${cur} ml → <strong>${cur + ml} / ${target} ml</strong></div>`,
      payload: { ml }
    };
  } else if (intent.type === 'add_event') {
    const title = String(intent.payload?.title || raw).trim();
    const date = String(intent.payload?.date || todayISO());
    const time = String(intent.payload?.time || '12:00');
    pendingActionDraft = {
      type: 'add_event',
      badge: '📅',
      title: 'Přidat akci do kalendáře',
      description: `${title}`,
      detailsHtml: `<div class="muted small">Datum: <strong>${esc(date)}</strong> · Čas: <strong>${esc(time)}</strong></div>`,
      payload: { title, date, time }
    };
  } else if (intent.type === 'add_routine') {
    const title = String(intent.payload?.title || raw).trim();
    const time = String(intent.payload?.time || '08:00');
    pendingActionDraft = {
      type: 'add_routine',
      badge: '🔁',
      title: 'Přidat každodenní rutinu',
      description: `${title}`,
      detailsHtml: `<div class="muted small">Každý den v <strong>${esc(time)}</strong> v časové ose</div>`,
      payload: { title, time }
    };
  } else if (intent.type === 'swap_exercise') {
    actionLoading = true;
    pendingActionDraft = null;
    renderActionConfirmCard();
    const proposal = await proposeExerciseSwapForAction(
      intent.payload?.targetExercise || '',
      intent.payload?.reason || raw
    );
    actionLoading = false;
    if (!proposal) {
      renderActionConfirmCard();
      showToast('V dnešním plánu není žádný cvik k výměně.');
      return;
    }
    pendingActionDraft = {
      type: 'swap_exercise',
      badge: '🔄',
      title: 'Vyměnit cvik v dnešním plánu',
      description: `${proposal.oldExercise.name} → ${proposal.replacement.name}`,
      detailsHtml: `
        <div class="muted small">
          ${proposal.replacement.sets} × ${esc(proposal.replacement.reps)} · ${proposal.replacement.weight > 0 ? `${proposal.replacement.weight} kg` : 'vlastní váha'}
          ${proposal.replacement.note ? `<br/>💡 ${esc(proposal.replacement.note)}` : ''}
        </div>
      `,
      payload: proposal
    };
  } else if (intent.type === 'change_gym_duration') {
    const minutes = Math.max(15, Math.min(120, Math.round(toNum(intent.payload?.minutes, 30))));
    pendingActionDraft = {
      type: 'change_gym_duration',
      badge: '⏱',
      title: 'Změnit délku dnešního cvičení',
      description: `Přepočítat dnešní plán AI Coache na ~${minutes} minut.`,
      detailsHtml: `<div class="muted small">Upraví počet sérií/cviků podle času a zachová hlavní cviky.</div>`,
      payload: { minutes }
    };
  } else if (intent.type === 'change_gym_plan') {
    const prompt = String(intent.payload?.prompt || raw).trim();
    pendingActionDraft = {
      type: 'change_gym_plan',
      badge: '🏋️',
      title: 'Změnit dnešní tréninkový plán',
      description: `Požadavek pro AI Coache: „${prompt}“`,
      detailsHtml: `<div class="muted small">Původní plán si můžeš kdykoliv vrátit přes „Vrátit předchozí“.</div>`,
      payload: { prompt }
    };
  } else if (intent.type === 'add_gift') {
    const title = String(intent.payload?.title || raw).trim();
    const recipient = String(intent.payload?.recipient || '').trim();
    const budgetCzk = Math.max(0, Math.round(toNum(intent.payload?.budgetCzk, 0)));
    const note = String(intent.payload?.note || '').trim();
    pendingActionDraft = {
      type: 'add_gift',
      badge: '🎁',
      title: 'Uložit tip do Dárkového radaru',
      description: title,
      detailsHtml: `<div class="muted small">${recipient ? `Pro: ${esc(recipient)} · ` : ''}${budgetCzk > 0 ? `Rozpočet: ${budgetCzk} Kč` : 'Bez rozpočtu'}</div>`,
      payload: { title, recipient, budgetCzk, note }
    };
  } else {
    const title = String(intent.payload?.title || raw).trim();
    const time = String(intent.payload?.time || '12:00');
    pendingActionDraft = {
      type: 'add_todo',
      badge: '✅',
      title: 'Přidat dnešní úkol',
      description: title,
      detailsHtml: `<div class="muted small">Dnešní časová osa · Čas: <strong>${esc(time)}</strong></div>`,
      payload: { title, time }
    };
  }

  if (input) input.value = '';
  renderActionConfirmCard();
}

// ==================== SPRINT 3: DÁRKOVÝ RADAR Z FOTKY (POUZE RAM) ====================
export function buildShopLinks(query) {
  const q = encodeURIComponent(String(query || '').trim());
  return {
    heureka: `https://www.heureka.cz/?h%5Bfraze%5D=${q}`,
    alza: `https://www.alza.cz/search.htm?exps=${q}`,
    google: `https://www.google.com/search?tbm=shop&q=${q}`
  };
}

function saveGiftsWithQuotaGuard(newItems) {
  if (!Array.isArray(state.gifts)) state.gifts = [];
  const addedCount = newItems.length;
  state.gifts.unshift(...newItems);
  const ok = saveState({ silent: true });
  if (!ok) {
    state.gifts.splice(0, addedCount);
    saveState({ silent: true });
    showToast('Paměť prohlížeče je plná — tip na dárek se nepodařilo uložit, stávající data jsou v bezpečí.', 3800);
    return false;
  }
  return true;
}

export function setGiftPhotoFile(file) {
  if (!file || !file.type?.startsWith('image/')) return;
  if (pendingGiftPhoto?.previewUrl) {
    try {
      URL.revokeObjectURL(pendingGiftPhoto.previewUrl);
    } catch {
      // Ignore revoke error
    }
  }
  pendingGiftPhoto = {
    file,
    previewUrl: URL.createObjectURL(file)
  };
  renderGiftsSection();
}

export function clearGiftPhoto(notify = false) {
  if (pendingGiftPhoto?.previewUrl) {
    try {
      URL.revokeObjectURL(pendingGiftPhoto.previewUrl);
    } catch {
      // Ignore revoke error
    }
  }
  pendingGiftPhoto = null;
  if (notify) showToast('Fotka produktu byla uvolněna z RAM');
  renderGiftsSection();
}

export async function runGiftPhotoAnalysis() {
  if (giftLoading) return;
  if (!pendingGiftPhoto?.file) {
    showToast('Nejdřív vyfoť věc nebo vyber fotku z galerie');
    return;
  }
  if (!state.geminiKey) {
    showToast('Nejdřív zadej Gemini API klíč v Více → Nastavení');
    return;
  }

  const recipient = document.getElementById('gift-recipient')?.value.trim() || '';
  const budgetCzk = Math.max(0, Math.round(toNum(document.getElementById('gift-budget')?.value, 0)));
  const note = document.getElementById('gift-note')?.value.trim() || '';

  giftLoading = true;
  giftDraft = null;
  renderGiftConfirmCard();

  try {
    const compressed = await compressVisionPhoto(pendingGiftPhoto.file);
    const analysis = await analyzeGiftPhotoWithAI({
      image: compressed,
      recipient,
      budgetCzk,
      note
    });

    giftDraft = {
      analysis,
      recipient: analysis.recipient,
      selected: analysis.ideas.map(() => true)
    };
    showToast('Tipy na dárky připraveny — vyber, které chceš uložit');
  } catch (err) {
    showToast(err?.message || 'Nepodařilo se analyzovat fotku produktu přes Gemini.', 3800);
  } finally {
    giftLoading = false;
    renderGiftConfirmCard();
    document.getElementById('gift-confirm-container')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export function toggleGiftIdeaSelection(idx, checked) {
  if (!giftDraft || !Array.isArray(giftDraft.selected)) return;
  if (idx >= 0 && idx < giftDraft.selected.length) {
    giftDraft.selected[idx] = Boolean(checked);
  }
}

export function cancelGiftDraft() {
  giftDraft = null;
  renderGiftConfirmCard();
  showToast('Návrh dárků zrušen — nic se neuložilo');
}

export function confirmSaveGiftDraft() {
  if (!giftDraft) return;
  const { analysis, recipient, selected } = giftDraft;
  const chosen = analysis.ideas.filter((_, idx) => selected[idx]);

  if (!chosen.length) {
    showToast('Zaškrtni aspoň jeden tip k uložení');
    return;
  }

  const toSave = chosen.map((idea) => ({
    id: uid(),
    title: idea.title,
    recipient: recipient || '',
    budgetCzk: idea.estimatedPriceCzk || 0,
    note: idea.note || '',
    searchQuery: idea.searchQuery || idea.title,
    purchased: false,
    watchPrice: {
      enabled: false,
      targetPriceCzk: idea.estimatedPriceCzk || null,
      lastCheckedAt: ''
    },
    createdAt: todayISO()
  }));

  if (!saveGiftsWithQuotaGuard(toSave)) return;

  giftDraft = null;
  clearGiftPhoto(false);
  renderGiftsSection();
  showToast(`Uloženo ${toSave.length} tipů do Dárkového radaru (fotka uvolněna z RAM)`);
}

export function addManualGiftFromForm() {
  const titleEl = document.getElementById('gm-title');
  const recEl = document.getElementById('gm-recipient');
  const budEl = document.getElementById('gm-budget');
  const noteEl = document.getElementById('gm-note');

  const title = titleEl?.value.trim() || '';
  if (!title) {
    showToast('Zadej název dárku');
    return;
  }

  const budgetCzk = Math.max(0, Math.round(toNum(budEl?.value, 0)));
  const ok = saveGiftsWithQuotaGuard([
    {
      id: uid(),
      title,
      recipient: recEl?.value.trim() || '',
      budgetCzk,
      note: noteEl?.value.trim() || '',
      searchQuery: title,
      purchased: false,
      watchPrice: {
        enabled: false,
        targetPriceCzk: budgetCzk || null,
        lastCheckedAt: ''
      },
      createdAt: todayISO()
    }
  ]);

  if (!ok) return;

  if (titleEl) titleEl.value = '';
  if (recEl) recEl.value = '';
  if (budEl) budEl.value = '';
  if (noteEl) noteEl.value = '';
  renderGiftsSection();
  showToast('Tip na dárek přidán');
}

export function toggleGiftPurchased(id) {
  const item = (state.gifts || []).find((g) => g.id === id);
  if (!item) return;
  item.purchased = !item.purchased;
  saveState();
  renderGiftsSection();
}

export function toggleGiftWatchPrice(id) {
  const item = (state.gifts || []).find((g) => g.id === id);
  if (!item) return;
  if (!item.watchPrice) item.watchPrice = { enabled: false, targetPriceCzk: item.budgetCzk || null, lastCheckedAt: '' };
  item.watchPrice.enabled = !item.watchPrice.enabled;
  saveState();
  renderGiftsSection();
  showToast(
    item.watchPrice.enabled
      ? 'Označeno pro hlídání slev (připraveno pro backend ve Sprintu 4)'
      : 'Hlídání slev vypnuto'
  );
}

export function deleteGiftItem(id) {
  state.gifts = (state.gifts || []).filter((g) => g.id !== id);
  saveState();
  renderGiftsSection();
}

function renderGiftConfirmCard() {
  const box = document.getElementById('gift-confirm-container');
  if (!box) return;

  if (giftLoading) {
    box.innerHTML = `
      <div class="ai-loading-card">
        <div class="ai-spinner" aria-hidden="true"></div>
        <div class="item-name-strong">Gemini rozpoznává produkt a hledá tipy…</div>
        <div class="muted small mt-8">Fotka je jen v RAM a nikam se neukládá.</div>
      </div>
    `;
    return;
  }

  if (!giftDraft) {
    box.innerHTML = '';
    return;
  }

  const { analysis, selected } = giftDraft;
  box.innerHTML = `
    <div class="ai-confirm-card">
      <div class="ai-confirm-header">
        <div class="flex-1">
          <div class="ai-confirm-title">🎁 ${esc(analysis.identifiedProduct)}</div>
          <div class="ai-badges-row">
            <span class="badge-soft">Gemini Vision</span>
            ${analysis.recipient ? `<span class="badge-soft">Pro: ${esc(analysis.recipient)}</span>` : ''}
            ${analysis.budgetCzk > 0 ? `<span class="badge-soft">Rozpočet: ${analysis.budgetCzk} Kč</span>` : ''}
          </div>
        </div>
      </div>

      <div class="ai-assumptions-box">
        <div class="ai-assumptions-title">Předpoklady AI</div>
        <ul class="ai-assumptions-list">
          ${analysis.assumptions.map((a) => `<li>${esc(a)}</li>`).join('')}
        </ul>
      </div>

      <div>
        ${analysis.ideas
          .map((idea, idx) => {
            const links = buildShopLinks(idea.searchQuery);
            return `
              <div class="gift-idea-card">
                <label class="checkbox-row">
                  <input type="checkbox" data-gift-idea-idx="${idx}" ${selected[idx] ? 'checked' : ''} />
                  <span class="flex-1">
                    <strong>${esc(idea.title)}</strong>
                    ${idea.estimatedPriceCzk > 0 ? ` · <span class="status-green">~${idea.estimatedPriceCzk} Kč</span>` : ''}
                  </span>
                </label>
                ${idea.note ? `<div class="muted small mt-8">${esc(idea.note)}</div>` : ''}
                <div class="gift-shop-links mt-8">
                  <a class="shop-link-pill" href="${esc(links.heureka)}" target="_blank" rel="noopener noreferrer">Heureka ↗</a>
                  <a class="shop-link-pill" href="${esc(links.alza)}" target="_blank" rel="noopener noreferrer">Alza ↗</a>
                  <a class="shop-link-pill" href="${esc(links.google)}" target="_blank" rel="noopener noreferrer">Google Nákupy ↗</a>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="grid-2 mt-10">
        <button type="button" class="btn btn-primary" data-action="gift-confirm-save">Ano, uložit vybrané</button>
        <button type="button" class="btn btn-danger" data-action="gift-cancel">Zrušit</button>
      </div>
    </div>
  `;
}

export function renderGiftsSection() {
  const previewBox = document.getElementById('gift-photo-preview-box');
  if (previewBox) {
    if (!pendingGiftPhoto) {
      previewBox.innerHTML = '';
    } else {
      previewBox.innerHTML = `
        <div class="food-photo-stage">
          <div class="food-photo-preview-wrap">
            <img src="${esc(pendingGiftPhoto.previewUrl)}" alt="Náhled fotky pro Dárkový radar" />
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="clear-gift-photo">Odebrat fotku z RAM</button>
        </div>
      `;
    }
  }

  renderGiftConfirmCard();

  const gifts = state.gifts || [];
  const countLabel = document.getElementById('gifts-count-label');
  if (countLabel) {
    const doneCount = gifts.filter((g) => g.purchased).length;
    countLabel.textContent = gifts.length ? `${doneCount}/${gifts.length} vyřízeno` : '0 tipů';
  }

  const listEl = document.getElementById('gifts-list');
  if (!listEl) return;

  if (!gifts.length) {
    listEl.innerHTML = `<div class="empty-state">Zatím žádné uložené tipy na dárky. Vyfoť věc výše nebo přidej tip ručně.</div>`;
    return;
  }

  listEl.innerHTML = gifts
    .map((g) => {
      const links = buildShopLinks(g.searchQuery || g.title);
      const watching = Boolean(g.watchPrice?.enabled);
      return `
        <div class="gift-item">
          <div class="gift-item-top">
            <div class="item-left clickable" data-action="toggle-gift-purchased" data-id="${esc(g.id)}">
              <button type="button" class="check-circle ${g.purchased ? 'checked' : ''}" data-action="toggle-gift-purchased" data-id="${esc(g.id)}" aria-label="Označit dárek jako koupený">${g.purchased ? '✓' : ''}</button>
              <div class="flex-1">
                <div class="item-title ${g.purchased ? 'done' : ''}">${esc(g.title)}</div>
                <div class="gift-meta-row mt-8">
                  ${g.recipient ? `<span class="badge-soft">Pro: ${esc(g.recipient)}</span>` : ''}
                  ${g.budgetCzk > 0 ? `<span class="badge-soft">~${g.budgetCzk} Kč</span>` : ''}
                </div>
              </div>
            </div>
            <button type="button" class="icon-btn" title="Smazat tip" data-action="delete-gift" data-id="${esc(g.id)}">✕</button>
          </div>
          ${g.note ? `<div class="muted small">${esc(g.note)}</div>` : ''}
          <div class="gift-shop-links">
            <a class="shop-link-pill" href="${esc(links.heureka)}" target="_blank" rel="noopener noreferrer">Heureka ↗</a>
            <a class="shop-link-pill" href="${esc(links.alza)}" target="_blank" rel="noopener noreferrer">Alza ↗</a>
            <a class="shop-link-pill" href="${esc(links.google)}" target="_blank" rel="noopener noreferrer">Google Nákupy ↗</a>
            <button type="button" class="watch-pill ${watching ? 'active' : ''}" data-action="toggle-gift-watch" data-id="${esc(g.id)}">🔔 ${watching ? 'Hlídání aktivní' : 'Hlídání slev'}</button>
          </div>
        </div>
      `;
    })
    .join('');
}

// ==================== POSTAVA & DREAM POSTAVA (POUZE RAM) ====================
function revokePhotoUrl(photo) {
  if (photo?.previewUrl) {
    try {
      URL.revokeObjectURL(photo.previewUrl);
    } catch {
      // Ignore revoke error
    }
  }
}

export function addPhysiqueCurrentFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith('image/'));
  if (!files.length) return;

  const remainingSlots = Math.max(0, 3 - physiqueCurrentPhotos.length);
  if (remainingSlots === 0) {
    showToast('Lze nahrát maximálně 3 aktuální fotky — nejdřív jednu odeber.');
    return;
  }

  files.slice(0, remainingSlots).forEach((file) => {
    physiqueCurrentPhotos.push({
      id: uid(),
      file,
      previewUrl: URL.createObjectURL(file)
    });
  });

  if (files.length > remainingSlots) {
    showToast('Přidány první 3 fotky (maximum pro rychlou analýzu).');
  }

  renderPhysiqueSection();
}

export function setPhysiqueDreamFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  revokePhotoUrl(physiqueDreamPhoto);
  physiqueDreamPhoto = {
    id: uid(),
    file,
    previewUrl: URL.createObjectURL(file)
  };
  renderPhysiqueSection();
}

export function removePhysiqueCurrentPhoto(id) {
  const idx = physiqueCurrentPhotos.findIndex((p) => p.id === id);
  if (idx === -1) return;
  revokePhotoUrl(physiqueCurrentPhotos[idx]);
  physiqueCurrentPhotos.splice(idx, 1);
  renderPhysiqueSection();
}

export function removePhysiqueDreamPhoto() {
  revokePhotoUrl(physiqueDreamPhoto);
  physiqueDreamPhoto = null;
  renderPhysiqueSection();
}

export function clearPhysiquePhotos(notify = true) {
  physiqueCurrentPhotos.forEach(revokePhotoUrl);
  physiqueCurrentPhotos = [];
  revokePhotoUrl(physiqueDreamPhoto);
  physiqueDreamPhoto = null;
  if (notify) showToast('Fotky byly uvolněny z paměti (RAM)');
  renderPhysiqueSection();
}

export async function runPhysiqueAnalysis() {
  if (physiqueLoading) return;

  if (!physiqueCurrentPhotos.length) {
    showToast('Nejdřív vyber aspoň 1 aktuální fotku postavy');
    return;
  }
  if (!physiqueDreamPhoto) {
    showToast('Vyber také 1 referenční fotku „dream postavy“');
    return;
  }
  if (!state.geminiKey) {
    showToast('Nejdřív zadej Gemini API klíč v Více → Nastavení');
    return;
  }

  const note = document.getElementById('physique-note')?.value.trim() || '';
  physiqueLoading = true;
  physiqueDraft = null;
  renderPhysiqueConfirmation();

  try {
    const currentImages = await Promise.all(
      physiqueCurrentPhotos.map((p) => compressVisionPhoto(p.file))
    );
    const dreamImage = await compressVisionPhoto(physiqueDreamPhoto.file);

    const analysis = await analyzePhysiqueWithAI({
      currentImages,
      dreamImage,
      profile: state.profile,
      targets: state.targets,
      note
    });

    physiqueDraft = {
      analysis,
      applyTraining: true,
      applyNutrition: true,
      editing: false,
      editable: {
        goal: analysis.nutritionProposal.goal,
        kcal: analysis.nutritionProposal.kcal,
        protein: analysis.nutritionProposal.protein,
        carbs: analysis.nutritionProposal.carbs,
        fat: analysis.nutritionProposal.fat,
        focusSummary: analysis.trainingFocus.summary,
        priorityMusclesText: analysis.trainingFocus.priorityMuscles.join(', ')
      }
    };

    showToast('Analýza hotová — zkontroluj návrh a potvrď uložení');
  } catch (err) {
    showToast(err?.message || 'Chyba při analýze fotek přes Gemini.', 3800);
  } finally {
    physiqueLoading = false;
    renderPhysiqueConfirmation();
    document.getElementById('physique-confirm-container')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export function togglePhysiqueDraftEdit() {
  if (!physiqueDraft) return;
  physiqueDraft.editing = !physiqueDraft.editing;
  renderPhysiqueConfirmation();
}

export function updatePhysiqueDraftField(field, value) {
  if (!physiqueDraft) return;
  if (field === 'applyTraining') {
    physiqueDraft.applyTraining = Boolean(value);
  } else if (field === 'applyNutrition') {
    physiqueDraft.applyNutrition = Boolean(value);
  } else if (['kcal', 'protein', 'carbs', 'fat'].includes(field)) {
    physiqueDraft.editable[field] = Math.max(0, Math.round(toNum(value, 0)));
  } else if (field === 'goal') {
    physiqueDraft.editable.goal = value;
  } else if (field === 'focusSummary') {
    physiqueDraft.editable.focusSummary = String(value);
  } else if (field === 'priorityMusclesText') {
    physiqueDraft.editable.priorityMusclesText = String(value);
  }

  const setPreview = (attr, text) => {
    const el = document.querySelector(`[data-physique-preview-${attr}]`);
    if (el) el.textContent = text;
  };
  const ed = physiqueDraft.editable;
  setPreview('goal', goalLabel(ed.goal));
  setPreview('kcal', `${ed.kcal} kcal`);
  setPreview('protein', `${ed.protein} g`);
  setPreview('carbs', `${ed.carbs} g`);
  setPreview('fat', `${ed.fat} g`);
  setPreview('focus', ed.focusSummary);
}

export function cancelPhysiqueDraft() {
  physiqueDraft = null;
  renderPhysiqueConfirmation();
  showToast('Návrh zrušen — nic se neuložilo');
}

export function confirmPhysiqueProposal() {
  if (!physiqueDraft) return;

  if (!physiqueDraft.applyTraining && !physiqueDraft.applyNutrition) {
    showToast('Zaškrtni aspoň jednu položku k uložení (tréninkový fokus nebo jídelníček)');
    return;
  }

  const ed = physiqueDraft.editable;
  const an = physiqueDraft.analysis;

  if (physiqueDraft.applyTraining) {
    const muscles = ed.priorityMusclesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);

    applyTrainingFocus({
      summary: ed.focusSummary || an.trainingFocus.summary,
      priorityMuscles: muscles.length ? muscles : an.trainingFocus.priorityMuscles,
      adjustments: an.trainingFocus.adjustments,
      comparisonSummary: an.comparisonSummary
    });
  }

  if (physiqueDraft.applyNutrition) {
    applyNutritionTargetsProposal({
      kcal: ed.kcal,
      protein: ed.protein,
      carbs: ed.carbs,
      fat: ed.fat,
      goal: ed.goal
    });
  }

  physiqueDraft = null;
  clearPhysiquePhotos(false);
  callbacks.onPhysiqueSaved();
  showToast('Tréninkový fokus a cíle uloženy! Fotky byly uvolněny z RAM.');
}

export function clearSavedPhysiqueFocus() {
  clearTrainingFocus();
  renderPhysiqueSection();
  showToast('Uložený tréninkový fokus byl vymazán');
}

function goalLabel(g) {
  if (g === 'cut') return 'Hubnutí / rýsování';
  if (g === 'bulk') return 'Nabírání svalů';
  return 'Rekompozice / udržování';
}

function renderPhysiqueConfirmation() {
  const box = document.getElementById('physique-confirm-container');
  if (!box) return;

  if (physiqueLoading) {
    box.innerHTML = `
      <div class="ai-loading-card">
        <div class="ai-spinner" aria-hidden="true"></div>
        <div class="item-name-strong">Gemini porovnává aktuální postavu s dream cílem…</div>
        <div class="muted small mt-8">Fotky jsou jen v RAM a nikam se neukládají.</div>
      </div>
    `;
    return;
  }

  if (!physiqueDraft) {
    box.innerHTML = '';
    return;
  }

  const an = physiqueDraft.analysis;
  const ed = physiqueDraft.editable;
  const cur = state.targets;

  const editBlock = physiqueDraft.editing
    ? `
      <div class="ai-edit-panel form-stack">
        <div>
          <label class="field-label">Cíl jídelníčku</label>
          <select data-physique-field="goal">
            <option value="cut" ${ed.goal === 'cut' ? 'selected' : ''}>Hubnutí / rýsování</option>
            <option value="maintain" ${ed.goal === 'maintain' ? 'selected' : ''}>Rekompozice / udržování</option>
            <option value="bulk" ${ed.goal === 'bulk' ? 'selected' : ''}>Nabírání svalů</option>
          </select>
        </div>
        <div class="grid-2">
          <div>
            <label class="field-label">Kalorie (kcal)</label>
            <input type="number" inputmode="numeric" data-physique-field="kcal" value="${ed.kcal}" />
          </div>
          <div>
            <label class="field-label">Bílkoviny (g)</label>
            <input type="number" inputmode="numeric" data-physique-field="protein" value="${ed.protein}" />
          </div>
          <div>
            <label class="field-label">Sacharidy (g)</label>
            <input type="number" inputmode="numeric" data-physique-field="carbs" value="${ed.carbs}" />
          </div>
          <div>
            <label class="field-label">Tuky (g)</label>
            <input type="number" inputmode="numeric" data-physique-field="fat" value="${ed.fat}" />
          </div>
        </div>
        <div>
          <label class="field-label">Prioritní partie (oddělené čárkou)</label>
          <input type="text" data-physique-field="priorityMusclesText" value="${esc(ed.priorityMusclesText)}" />
        </div>
        <div>
          <label class="field-label">Shrnutí tréninkového fokusu</label>
          <textarea rows="2" data-physique-field="focusSummary">${esc(ed.focusSummary)}</textarea>
        </div>
      </div>
    `
    : '';

  box.innerHTML = `
    <div class="ai-confirm-card">
      <div class="ai-confirm-header">
        <div class="flex-1">
          <div class="ai-confirm-title">Návrh od AI Coache (před uložením)</div>
          <div class="ai-badges-row">
            <span class="badge-soft">Gemini Vision</span>
            <span class="badge-soft" data-physique-preview-goal>${esc(goalLabel(ed.goal))}</span>
          </div>
        </div>
      </div>

      <p class="coach-reason">${esc(an.comparisonSummary)}</p>

      ${
        an.gapsAndPriorities.length
          ? `
        <div class="ai-assumptions-box">
          <div class="ai-assumptions-title">Rozdíly &amp; priority</div>
          <ul class="ai-assumptions-list">
            ${an.gapsAndPriorities.map((g) => `<li>${esc(g)}</li>`).join('')}
          </ul>
        </div>`
          : ''
      }

      ${
        an.strengths.length
          ? `
        <div class="ai-assumptions-box">
          <div class="ai-assumptions-title">Silný základ</div>
          <ul class="ai-assumptions-list">
            ${an.strengths.map((s) => `<li>${esc(s)}</li>`).join('')}
          </ul>
        </div>`
          : ''
      }

      <div class="ai-assumptions-box">
        <div class="ai-assumptions-title">Navržený tréninkový fokus (Gym AI Coach)</div>
        <div class="physique-summary-text" data-physique-preview-focus>${esc(ed.focusSummary)}</div>
        <div class="coach-focus-row">
          ${ed.priorityMusclesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((m) => `<span class="focus-tag">🎯 ${esc(m)}</span>`)
            .join('')}
        </div>
        ${
          an.trainingFocus.adjustments.length
            ? `<ul class="ai-assumptions-list">${an.trainingFocus.adjustments.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>`
            : ''
        }
        <label class="checkbox-row mt-8">
          <input type="checkbox" data-physique-field="applyTraining" ${physiqueDraft.applyTraining ? 'checked' : ''} />
          <span>Uložit tréninkový fokus do Gym AI Coache</span>
        </label>
      </div>

      <div class="ai-assumptions-box">
        <div class="ai-assumptions-title">Navržená úprava jídelníčku (Teď → Návrh)</div>
        <div class="muted small mb-8">${esc(an.nutritionProposal.reason)}</div>
        <div class="compare-grid">
          <div class="compare-tile">
            <div class="lbl">Kalorie</div>
            <div class="diff">${cur.kcal} → <span class="new-val" data-physique-preview-kcal>${ed.kcal} kcal</span></div>
          </div>
          <div class="compare-tile">
            <div class="lbl">Bílkoviny</div>
            <div class="diff">${cur.protein} → <span class="new-val" data-physique-preview-protein>${ed.protein} g</span></div>
          </div>
          <div class="compare-tile">
            <div class="lbl">Sacharidy</div>
            <div class="diff">${cur.carbs} → <span class="new-val" data-physique-preview-carbs>${ed.carbs} g</span></div>
          </div>
          <div class="compare-tile">
            <div class="lbl">Tuky</div>
            <div class="diff">${cur.fat} → <span class="new-val" data-physique-preview-fat>${ed.fat} g</span></div>
          </div>
        </div>
        <label class="checkbox-row">
          <input type="checkbox" data-physique-field="applyNutrition" ${physiqueDraft.applyNutrition ? 'checked' : ''} />
          <span>Aktualizovat denní cíle kalorií a maker</span>
        </label>
      </div>

      ${
        an.assumptions.length
          ? `
        <div class="ai-assumptions-box">
          <div class="ai-assumptions-title">Předpoklady AI</div>
          <ul class="ai-assumptions-list">
            ${an.assumptions.map((x) => `<li>${esc(x)}</li>`).join('')}
          </ul>
        </div>`
          : ''
      }

      ${editBlock}

      <div class="ai-confirm-actions">
        <button type="button" class="btn btn-primary" data-action="physique-confirm-save">Ano, uložit</button>
        <button type="button" class="btn btn-secondary" data-action="physique-toggle-edit">${physiqueDraft.editing ? 'Skrýt úpravy' : 'Upravit'}</button>
        <button type="button" class="btn btn-danger" data-action="physique-cancel">Zrušit</button>
      </div>
    </div>
  `;
}

export function renderPhysiqueSection() {
  const savedBox = document.getElementById('physique-saved-focus');
  if (savedBox) {
    const tf = state.gym.trainingFocus;
    if (tf && (tf.summary || tf.priorityMuscles?.length)) {
      savedBox.innerHTML = `
        <div class="card">
          <div class="card-title">
            <span>Aktuální tréninkový fokus</span>
            <button type="button" class="btn btn-secondary btn-sm" data-action="clear-saved-focus">Vymazat</button>
          </div>
          ${tf.summary ? `<div class="physique-summary-text">${esc(tf.summary)}</div>` : ''}
          ${
            tf.priorityMuscles?.length
              ? `<div class="coach-focus-row">${tf.priorityMuscles.map((m) => `<span class="focus-tag">🎯 ${esc(m)}</span>`).join('')}</div>`
              : ''
          }
          ${tf.updatedAt ? `<div class="muted small">Aktualizováno: ${esc(tf.updatedAt)} · aktivní v Gym AI Coachi</div>` : ''}
        </div>
      `;
    } else {
      savedBox.innerHTML = '';
    }
  }

  const curEl = document.getElementById('physique-current-previews');
  if (curEl) {
    if (!physiqueCurrentPhotos.length) {
      curEl.innerHTML = '';
    } else {
      curEl.innerHTML = physiqueCurrentPhotos
        .map(
          (p) => `
          <div class="photo-thumb">
            <img src="${esc(p.previewUrl)}" alt="Aktuální postava" />
            <button type="button" class="photo-remove-btn" data-action="remove-physique-current" data-id="${esc(p.id)}" aria-label="Odebrat fotku">✕</button>
          </div>
        `
        )
        .join('');
    }
  }

  const dreamEl = document.getElementById('physique-dream-preview');
  if (dreamEl) {
    if (!physiqueDreamPhoto) {
      dreamEl.innerHTML = '';
    } else {
      dreamEl.innerHTML = `
        <div class="photo-thumb">
          <img src="${esc(physiqueDreamPhoto.previewUrl)}" alt="Dream postava" />
          <button type="button" class="photo-remove-btn" data-action="remove-physique-dream" aria-label="Odebrat dream fotku">✕</button>
        </div>
      `;
    }
  }

  renderPhysiqueConfirmation();
}
