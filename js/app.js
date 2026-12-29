import {
  state,
  saveState,
  resetState,
  todayISO,
  esc,
  toNum,
  getDayTotals,
  getWaterTargetMl,
  exportStateToFile,
  importStateFromFile,
  showToast
} from './state.js';
import {
  renderDayInfoCard,
  syncRoutinesToToday,
  toggleTodo,
  editTodo,
  deleteTodo,
  addCalendarEventFromForm,
  editCalendarEvent,
  deleteCalendarEvent,
  addRoutineFromForm,
  deleteRoutine,
  renderCalendarAndRoutines
} from './calendar.js';
import { clearAICache } from './ai.js';
import {
  configureFoodModule,
  setSelectedFoodDate,
  syncFoodDateOnDayChange,
  switchFoodTab,
  deleteFoodEntry,
  logRecipe,
  deleteRecipe,
  renderFood,
  searchOFF,
  addOFFProduct,
  parseLocalFoodFromForm,
  requestAIFoodEstimate,
  toggleDraftHiddenFat,
  setDraftMultiplier,
  toggleDraftEdit,
  updateDraftField,
  confirmDraftAndLog,
  clearPendingConfirmation,
  recalcPendingDraft,
  addManualFood,
  setManualRecipePhoto,
  clearManualRecipePhoto,
  startEditRecipePhoto,
  applyEditedRecipePhoto,
  removeRecipePhoto,
  setFoodPhotoMode,
  setPendingFoodPhoto,
  clearPendingFoodPhoto,
  analyzePendingFoodPhoto,
  toggleFridgeVoice,
  generateFridgeRecipe,
  saveDraftAsRecipeOnly
} from './food.js';
import {
  initGymTimer,
  onGymVisibilityChange,
  startTimer,
  stopTimer,
  openCoachAction,
  submitCoachSwap,
  submitCoachDuration,
  submitCoachChangePlan,
  undoCoachChange,
  openExercisePreview,
  openWarmupPreview,
  setExercisePreviewPhase,
  closeExercisePreview,
  isExerciseModalOpen,
  toggleWarmupItem,
  toggleWarmupCollapse,
  toggleWarmupSkip,
  toggleGymSet,
  updateExerciseWeight,
  setExerciseWeightExact,
  recordExerciseFeedback,
  selectWeekDay,
  editGymExercise,
  deleteGymExercise,
  addGymExerciseFromForm,
  finishWorkout,
  renderGym
} from './gym.js';
import {
  configureAssistant,
  isQuickSheetOpen,
  openQuickSheet,
  closeQuickSheet,
  switchQuickTab,
  addQuickTodo,
  addQuickFoodLocal,
  addQuickFoodAI,
  toggleVoice,
  runSmartCommand,
  runQuickActionChip,
  confirmPendingAction,
  cancelPendingAction,
  setGiftPhotoFile,
  clearGiftPhoto,
  runGiftPhotoAnalysis,
  toggleGiftIdeaSelection,
  cancelGiftDraft,
  confirmSaveGiftDraft,
  addManualGiftFromForm,
  toggleGiftPurchased,
  toggleGiftWatchPrice,
  deleteGiftItem,
  renderGiftsSection,
  addPhysiqueCurrentFiles,
  setPhysiqueDreamFile,
  removePhysiqueCurrentPhoto,
  removePhysiqueDreamPhoto,
  clearPhysiquePhotos,
  runPhysiqueAnalysis,
  togglePhysiqueDraftEdit,
  updatePhysiqueDraftField,
  cancelPhysiqueDraft,
  confirmPhysiqueProposal,
  clearSavedPhysiqueFocus,
  renderPhysiqueSection
} from './assistant.js';

let currentView = 'dashboard';
let currentMoreTab = 'calendar';
let lastRenderedDate = todayISO();

// ==================== NAVIGATION ====================
function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  document.getElementById('view-' + viewName)?.classList.add('active');
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewName);
  });
  window.scrollTo(0, 0);

  if (viewName === 'dashboard') renderDashboard();
  else if (viewName === 'gym') renderGym();
  else if (viewName === 'food') renderFood();
  else if (viewName === 'more') renderMore({ syncSettingsInputs: currentMoreTab === 'settings' });
}

function switchMoreTab(tab) {
  currentMoreTab = tab;
  ['calendar', 'routines', 'gifts', 'physique', 'settings'].forEach((t) => {
    const el = document.getElementById('more-tab-' + t);
    if (el) el.classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('[data-moretab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.moretab === tab);
  });

  if (tab === 'settings') {
    syncSettingsFields();
  } else if (tab === 'gifts') {
    renderGiftsSection();
  } else if (tab === 'physique') {
    renderPhysiqueSection();
  } else {
    renderCalendarAndRoutines();
  }
}

// ==================== DASHBOARD ====================
function addWater(delta) {
  const today = todayISO();
  state.water[today] = Math.max(0, (state.water[today] || 0) + delta);
  saveState();
  renderDashboard();
}

function renderDashboard() {
  syncRoutinesToToday();
  renderDayInfoCard();

  const today = todayISO();
  const t = state.targets;
  const totals = getDayTotals(today);

  const subEl = document.getElementById('dash-subtitle');
  if (subEl) subEl.textContent = `Cíl ${Math.round(t.kcal)} kcal · zbývá ${Math.max(0, Math.round(t.kcal - totals.kcal))} kcal`;

  const consumedEl = document.getElementById('kcal-consumed');
  if (consumedEl) consumedEl.textContent = String(Math.round(totals.kcal));
  const targetEl = document.getElementById('kcal-target-label');
  if (targetEl) targetEl.textContent = `z ${Math.round(t.kcal)} kcal`;

  const circ = 2 * Math.PI * 76;
  const pct = Math.min(1, totals.kcal / Math.max(1, t.kcal));
  const ring = document.getElementById('kcal-ring');
  if (ring) {
    ring.style.strokeDasharray = circ.toFixed(2);
    ring.style.strokeDashoffset = (circ * (1 - pct)).toFixed(2);
    ring.style.stroke = totals.kcal > t.kcal * 1.05 ? 'var(--orange)' : 'var(--green)';
  }

  const macroDefs = [
    { label: 'Bílkoviny', val: totals.protein, lim: t.protein, unit: 'g', strictLimit: false },
    { label: 'Sacharidy', val: totals.carbs, lim: t.carbs, unit: 'g', strictLimit: false },
    { label: 'Tuky', val: totals.fat, lim: t.fat, unit: 'g', strictLimit: true },
    { label: 'Vláknina', val: totals.fiber, lim: t.fiber, unit: 'g', strictLimit: false },
    { label: 'Cukry', val: totals.sugar, lim: t.sugar, unit: 'g', strictLimit: true },
    { label: 'Sůl', val: totals.salt, lim: t.salt, unit: 'g', dec: 1, strictLimit: true }
  ];

  const macroGrid = document.getElementById('macro-grid');
  if (macroGrid) {
    macroGrid.innerHTML = macroDefs
      .map((m) => {
        const ratio = m.val / Math.max(0.1, m.lim);
        const p = Math.min(100, Math.round(ratio * 100));
        const valTxt = m.dec ? m.val.toFixed(1) : Math.round(m.val);
        let barClass = '';
        if (m.strictLimit && ratio > 1.15) barClass = 'over';
        else if (ratio > 1.05) barClass = 'warn';

        return `
          <div class="macro-tile">
            <div class="macro-name">${m.label}</div>
            <div class="macro-val">${valTxt} ${m.unit}</div>
            <div class="macro-lim">limit ${m.lim} ${m.unit}</div>
            <div class="mini-bar"><div class="${barClass}" style="width:${p}%"></div></div>
          </div>
        `;
      })
      .join('');
  }

  const w = state.water[today] || 0;
  const waterEl = document.getElementById('water-label');
  if (waterEl) waterEl.textContent = `${w} / ${getWaterTargetMl()} ml`;

  // Skryté dnešní rutiny (hidden: true) zůstávají v poli, aby se nevracely, ale nevykreslují se.
  const todayTodos = (state.todos[today] || [])
    .filter((x) => !x.hidden)
    .map((x) => ({ ...x, kind: 'todo' }));
  const todayEvents = state.events
    .filter((e) => e.date === today)
    .map((e) => ({ ...e, kind: 'event' }));

  const combined = [...todayEvents, ...todayTodos].sort((a, b) =>
    (a.time || '99:99').localeCompare(b.time || '99:99')
  );

  const container = document.getElementById('timeline-list');
  if (!container) return;

  if (!combined.length) {
    container.innerHTML = `<div class="empty-state">Dnes máš čistý štít. Přidej úkol nebo použij zelené <b>+</b> pro hlasový zápis.</div>`;
    return;
  }

  container.innerHTML = combined
    .map((item) => {
      if (item.kind === 'event') {
        return `
          <div class="list-item">
            <div class="item-left">
              <span class="time-badge">${esc(item.time || '--:--')}</span>
              <div class="item-title"><span class="cal-tag">Kalendář</span>${esc(item.title)}</div>
            </div>
            <div class="btn-group-tight">
              <button type="button" class="icon-btn" title="Upravit akci" data-action="edit-event" data-id="${esc(item.id)}">✎</button>
              <button type="button" class="icon-btn" title="Smazat akci" data-action="delete-event" data-id="${esc(item.id)}">✕</button>
            </div>
          </div>
        `;
      }
      return `
        <div class="list-item">
          <div class="item-left clickable" data-action="toggle-todo" data-id="${esc(item.id)}">
            <span class="time-badge">${esc(item.time || '--:--')}</span>
            <div class="item-title ${item.done ? 'done' : ''}">${esc(item.title)}</div>
          </div>
          <div class="btn-group-tight">
            <button type="button" class="check-circle ${item.done ? 'checked' : ''}" data-action="toggle-todo" data-id="${esc(item.id)}" aria-label="Označit úkol">${item.done ? '✓' : ''}</button>
            <button type="button" class="icon-btn" title="Upravit" data-action="edit-todo" data-id="${esc(item.id)}">✎</button>
            <button type="button" class="icon-btn" title="Smazat" data-action="delete-todo" data-id="${esc(item.id)}">✕</button>
          </div>
        </div>
      `;
    })
    .join('');
}

// ==================== THEME & SETTINGS ====================
function applyGenderTheme() {
  const isFemale = state.profile?.gender === 'female';
  if (isFemale) {
    document.documentElement.dataset.theme = 'rose';
  } else {
    delete document.documentElement.dataset.theme;
  }

  document.querySelectorAll('[data-action="set-gender-theme"]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.gender === (isFemale ? 'female' : 'male'));
  });
}

function handleGenderSelection(nextGender) {
  const normalized = nextGender === 'female' ? 'female' : 'male';
  const changed = state.profile.gender !== normalized;
  state.profile.gender = normalized;
  saveState();
  applyGenderTheme();

  const sel = document.getElementById('set-gender');
  if (sel && sel.value !== normalized) sel.value = normalized;

  // Nikdy nepřepisujeme ručně nastavené cíle bez potvrzení uživatele — zobrazíme volitelnou lištu
  if (changed) {
    document.getElementById('gender-recalc-prompt')?.classList.remove('hidden');
    renderDashboard();
    renderGym();
    showToast(normalized === 'female' ? 'Přepnuto na profil Žena (růžový motiv)' : 'Přepnuto na profil Muž (zelený motiv)');
  }
}

function syncSettingsFields() {
  const p = state.profile;
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = String(val ?? '');
  };

  setVal('set-gender', p.gender);
  applyGenderTheme();
  setVal('set-age', p.age);
  setVal('set-height', p.height);
  setVal('set-weight', p.weight);
  setVal('set-activity', String(p.activity));
  setVal('set-goal', p.goal);

  const t = state.targets;
  setVal('lim-kcal', t.kcal);
  setVal('lim-pro', t.protein);
  setVal('lim-carb', t.carbs);
  setVal('lim-fat', t.fat);
  setVal('lim-fib', t.fiber);
  setVal('lim-sug', t.sugar);
  setVal('lim-salt', t.salt);
  setVal('set-gemini-key', state.geminiKey || '');
}

function renderMore({ syncSettingsInputs = false } = {}) {
  renderCalendarAndRoutines();
  renderGiftsSection();
  renderPhysiqueSection();
  if (syncSettingsInputs) syncSettingsFields();
}

function recalcMacros() {
  const p = {
    gender: document.getElementById('set-gender')?.value === 'female' ? 'female' : 'male',
    age: parseInt(document.getElementById('set-age')?.value, 10) || 20,
    height: parseInt(document.getElementById('set-height')?.value, 10) || 180,
    weight: toNum(document.getElementById('set-weight')?.value, 80),
    activity: toNum(document.getElementById('set-activity')?.value, 1.55),
    goal: document.getElementById('set-goal')?.value || 'maintain'
  };
  state.profile = p;

  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.gender === 'male' ? 5 : -161);
  let kcal = Math.round(bmr * p.activity);
  if (p.goal === 'cut') kcal -= 400;
  if (p.goal === 'bulk') kcal += 300;
  kcal = Math.max(1200, kcal);

  const proteinFactor = p.gender === 'female' ? 1.8 : 2.0;
  const protein = Math.round(p.weight * proteinFactor);
  const fat = Math.round((kcal * 0.25) / 9);
  const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));

  state.targets = { kcal, protein, carbs, fat, fiber: 30, sugar: 50, salt: 6 };
  saveState();
  applyGenderTheme();
  document.getElementById('gender-recalc-prompt')?.classList.add('hidden');
  renderDashboard();
  renderFood();
  renderGym();
  syncSettingsFields();
  showToast(`Nový cíl: ${kcal} kcal (B ${protein} g)`);
}

function saveManualLimits() {
  state.targets = {
    kcal: Math.max(800, parseInt(document.getElementById('lim-kcal')?.value, 10) || 2500),
    protein: Math.max(10, parseInt(document.getElementById('lim-pro')?.value, 10) || 150),
    carbs: Math.max(10, parseInt(document.getElementById('lim-carb')?.value, 10) || 300),
    fat: Math.max(10, parseInt(document.getElementById('lim-fat')?.value, 10) || 70),
    fiber: Math.max(5, parseInt(document.getElementById('lim-fib')?.value, 10) || 30),
    sugar: Math.max(5, parseInt(document.getElementById('lim-sug')?.value, 10) || 50),
    salt: Math.max(1, +toNum(document.getElementById('lim-salt')?.value, 6).toFixed(1))
  };
  saveState();
  renderDashboard();
  renderFood();
  syncSettingsFields();
  showToast('Limity uloženy');
}

function saveGeminiKey() {
  state.geminiKey = document.getElementById('set-gemini-key')?.value.trim() || '';
  saveState();
  renderGym();
  showToast(state.geminiKey ? 'Gemini API klíč uložen lokálně' : 'Gemini API klíč odebrán');
}

async function handleTestNotification() {
  if (!('Notification' in window)) {
    showToast('Na iPhonu přidej web přes Sdílet → Přidat na plochu pro nativní oznámení.');
    return;
  }

  try {
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      showToast('Oznámení jsou v prohlížeči blokovaná.');
      return;
    }

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification('Life', { body: 'Upozornění fungují správně!' });
        showToast('Oznámení odesláno!');
        return;
      }
    }

    new Notification('Life', { body: 'Upozornění fungují správně!' });
    showToast('Oznámení odesláno!');
  } catch {
    showToast('Na iOS musí být aplikace otevřená z plochy (PWA), aby šlo poslat oznámení.');
  }
}

function renderAll({ syncSettingsInputs = false } = {}) {
  renderDashboard();
  renderGym();
  renderFood();
  renderMore({ syncSettingsInputs });
}

// ==================== CENTRAL EVENT BINDING ====================
function bindEvents() {
  // Capture-phase fallback pro všechny <img> s data-fallback-src (offline / 404 -> čisté SVG bez inline onerror)
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const fallback = img.dataset.fallbackSrc;
      if (!fallback || img.dataset.fallbackApplied === '1') return;
      img.dataset.fallbackApplied = '1';
      img.src = fallback;
      img.classList.add('is-fallback');
    },
    true
  );

  // Click delegation
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;

    if (target.id === 'quick-modal') {
      closeQuickSheet();
      return;
    }

    if (target.id === 'exercise-preview-modal') {
      closeExercisePreview();
      return;
    }

    const navBtn = target.closest('.nav-btn[data-view]');
    if (navBtn) {
      switchView(navBtn.dataset.view);
      return;
    }

    const foodTabBtn = target.closest('[data-foodtab]');
    if (foodTabBtn) {
      switchFoodTab(foodTabBtn.dataset.foodtab);
      return;
    }

    const moreTabBtn = target.closest('[data-moretab]');
    if (moreTabBtn) {
      switchMoreTab(moreTabBtn.dataset.moretab);
      return;
    }

    const qTabBtn = target.closest('[data-qtab]');
    if (qTabBtn) {
      switchQuickTab(qTabBtn.dataset.qtab);
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (!actionEl) return;

    const action = actionEl.dataset.action;
    const id = actionEl.dataset.id;

    switch (action) {
      // Dashboard & Water
      case 'add-water':
        addWater(parseInt(actionEl.dataset.delta, 10) || 0);
        break;
      case 'open-quick':
        openQuickSheet(actionEl.dataset.tab || 'voice');
        break;
      case 'toggle-todo':
        if (toggleTodo(id)) renderDashboard();
        break;
      case 'edit-todo':
        if (editTodo(id)) renderDashboard();
        break;
      case 'delete-todo':
        if (deleteTodo(id)) renderDashboard();
        break;

      // Calendar & Routines
      case 'edit-event':
        if (editCalendarEvent(id)) {
          renderDashboard();
          renderCalendarAndRoutines();
        }
        break;
      case 'delete-event':
        if (deleteCalendarEvent(id)) {
          renderDashboard();
          renderCalendarAndRoutines();
        }
        break;
      case 'delete-routine':
        if (deleteRoutine(id)) {
          renderDashboard();
          renderCalendarAndRoutines();
        }
        break;

      // Gym AI Coach & Timer
      case 'start-timer':
        startTimer(parseInt(actionEl.dataset.sec, 10) || 90);
        break;
      case 'stop-timer':
        stopTimer();
        break;
      case 'coach-open-swap':
        openCoachAction('swap');
        break;
      case 'coach-open-duration':
        openCoachAction('duration');
        break;
      case 'coach-open-change':
        openCoachAction('change');
        break;
      case 'coach-close-panel':
        openCoachAction(null);
        break;
      case 'coach-swap-exercise':
        openCoachAction('swap', id);
        break;
      case 'coach-duration-preset':
        submitCoachDuration(parseInt(actionEl.dataset.min, 10) || 45);
        break;
      case 'coach-change-preset':
        submitCoachChangePlan(actionEl.dataset.prompt || '');
        break;
      case 'coach-undo':
        undoCoachChange();
        break;
      case 'apply-trial-weight':
        setExerciseWeightExact(id, parseFloat(actionEl.dataset.kg) || 0);
        break;
      case 'exercise-feedback':
        recordExerciseFeedback(id, actionEl.dataset.fb || 'ok');
        break;
      case 'gym-select-week-day':
        selectWeekDay(actionEl.dataset.date || '');
        break;
      case 'gym-close-week-day':
        selectWeekDay('');
        break;
      case 'open-exercise-preview':
        openExercisePreview(id);
        break;
      case 'open-warmup-preview':
        openWarmupPreview(id);
        break;
      case 'toggle-warmup-item':
        toggleWarmupItem(id);
        break;
      case 'warmup-collapse':
        toggleWarmupCollapse();
        break;
      case 'warmup-skip':
        toggleWarmupSkip();
        break;
      case 'exercise-preview-phase':
        setExercisePreviewPhase(parseInt(actionEl.dataset.phase, 10) || 0);
        break;
      case 'close-exercise-preview':
        closeExercisePreview();
        break;
      case 'coach-swap-from-modal':
        closeExercisePreview();
        openCoachAction('swap', id);
        break;
      case 'open-physique-tab':
        switchView('more');
        switchMoreTab('physique');
        break;
      case 'toggle-set':
        toggleGymSet(id, parseInt(actionEl.dataset.idx, 10) || 0);
        break;
      case 'weight-delta':
        updateExerciseWeight(id, parseFloat(actionEl.dataset.delta) || 0);
        break;
      case 'edit-exercise':
        editGymExercise(id);
        break;
      case 'delete-exercise':
        deleteGymExercise(id);
        break;
      case 'finish-workout':
        finishWorkout();
        break;

      // Food & AI confirmation card
      case 'delete-food':
        deleteFoodEntry(id);
        break;
      case 'log-recipe':
        logRecipe(id);
        break;
      case 'delete-recipe':
        deleteRecipe(id);
        break;
      case 'edit-recipe-photo':
        startEditRecipePhoto(id);
        break;
      case 'remove-recipe-photo':
        removeRecipePhoto(id);
        break;
      case 'pick-manual-recipe-photo':
        document.getElementById('man-recipe-photo-input')?.click();
        break;
      case 'clear-manual-recipe-photo':
        clearManualRecipePhoto();
        break;
      case 'food-photo-mode':
        setFoodPhotoMode(actionEl.dataset.mode || 'meal');
        break;
      case 'pick-food-camera':
        document.getElementById('food-camera-input')?.click();
        break;
      case 'pick-food-gallery':
        document.getElementById('food-gallery-input')?.click();
        break;
      case 'clear-food-photo':
        clearPendingFoodPhoto();
        break;
      case 'analyze-food-photo':
        analyzePendingFoodPhoto();
        break;
      case 'toggle-fridge-voice':
        toggleFridgeVoice();
        break;
      case 'generate-fridge-recipe':
        generateFridgeRecipe();
        break;
      case 'ai-save-recipe-only':
        saveDraftAsRecipeOnly(actionEl.dataset.target || 'smart');
        break;
      case 'add-off-product':
        addOFFProduct(parseInt(actionEl.dataset.idx, 10));
        break;
      case 'parse-local-food':
        parseLocalFoodFromForm();
        break;
      case 'estimate-gemini-food':
        requestAIFoodEstimate('smart');
        break;
      case 'add-manual-recipe':
        addManualFood(true);
        break;
      case 'ai-toggle-fat':
        toggleDraftHiddenFat(actionEl.dataset.target || 'smart');
        break;
      case 'ai-set-mult':
        setDraftMultiplier(actionEl.dataset.target || 'smart', actionEl.dataset.mult);
        break;
      case 'ai-toggle-edit':
        toggleDraftEdit(actionEl.dataset.target || 'smart');
        break;
      case 'ai-confirm-save':
        confirmDraftAndLog(actionEl.dataset.target || 'smart');
        break;
      case 'ai-cancel':
        clearPendingConfirmation(actionEl.dataset.target || 'smart');
        showToast('Odhad zrušen — nic se nezapsalo');
        break;
      case 'ai-recalc':
        recalcPendingDraft(actionEl.dataset.target || 'smart');
        break;

      // Physique & Dream Photo Section (RAM-only, analyzed strictly on click)
      case 'pick-physique-current':
        document.getElementById('physique-current-input')?.click();
        break;
      case 'pick-physique-dream':
        document.getElementById('physique-dream-input')?.click();
        break;
      case 'remove-physique-current':
        removePhysiqueCurrentPhoto(id);
        break;
      case 'remove-physique-dream':
        removePhysiqueDreamPhoto();
        break;
      case 'clear-physique-photos':
        clearPhysiquePhotos(true);
        break;
      case 'analyze-physique':
        runPhysiqueAnalysis();
        break;
      case 'physique-toggle-edit':
        togglePhysiqueDraftEdit();
        break;
      case 'physique-confirm-save':
        confirmPhysiqueProposal();
        break;
      case 'physique-cancel':
        cancelPhysiqueDraft();
        break;
      case 'clear-saved-focus':
        clearSavedPhysiqueFocus();
        break;

      // Quick Sheet / Action Engine / Voice
      case 'toggle-voice':
        toggleVoice();
        break;
      case 'run-quick-chip':
        runQuickActionChip(actionEl.dataset.cmd || '');
        break;
      case 'confirm-pending-action':
        confirmPendingAction();
        break;
      case 'cancel-pending-action':
        cancelPendingAction();
        break;
      case 'quick-food-ai':
        addQuickFoodAI();
        break;
      case 'quick-open-food-camera':
        closeQuickSheet();
        switchView('food');
        switchFoodTab('smart');
        document.getElementById('food-camera-input')?.click();
        break;

      // Gift & Shopping Radar (RAM-only photos, analyzed strictly on click)
      case 'pick-gift-camera':
        document.getElementById('gift-camera-input')?.click();
        break;
      case 'pick-gift-gallery':
        document.getElementById('gift-gallery-input')?.click();
        break;
      case 'clear-gift-photo':
        clearGiftPhoto(true);
        break;
      case 'analyze-gift-photo':
        runGiftPhotoAnalysis();
        break;
      case 'gift-confirm-save':
        confirmSaveGiftDraft();
        break;
      case 'gift-cancel':
        cancelGiftDraft();
        break;
      case 'toggle-gift-purchased':
        toggleGiftPurchased(id);
        break;
      case 'toggle-gift-watch':
        toggleGiftWatchPrice(id);
        break;
      case 'delete-gift':
        deleteGiftItem(id);
        break;

      // Settings & Backup
      case 'set-gender-theme':
        handleGenderSelection(actionEl.dataset.gender || 'male');
        break;
      case 'confirm-gender-recalc':
        recalcMacros();
        break;
      case 'dismiss-gender-recalc':
        document.getElementById('gender-recalc-prompt')?.classList.add('hidden');
        showToast('Tvoje nastavené limity zůstaly beze změny');
        break;
      case 'recalc-macros':
        recalcMacros();
        break;
      case 'save-manual-limits':
        saveManualLimits();
        break;
      case 'save-gemini-key':
        saveGeminiKey();
        break;
      case 'clear-ai-cache':
        clearAICache();
        showToast('AI cache vymazána');
        break;
      case 'export-data':
        exportStateToFile();
        showToast('Záloha exportována (bez API klíče a fotek)');
        break;
      case 'trigger-import':
        document.getElementById('import-file')?.click();
        break;
      case 'reset-all-data':
        if (confirm('Opravdu chceš smazat všechna uložená data a začít s čistým štítem?')) {
          resetState();
          clearAICache();
          clearPendingConfirmation('smart');
          clearPendingConfirmation('quick');
          clearPendingFoodPhoto();
          clearManualRecipePhoto();
          clearGiftPhoto(false);
          clearPhysiquePhotos(false);
          renderAll({ syncSettingsInputs: true });
          showToast('Všechna data byla vymazána');
        }
        break;
      default:
        break;
    }
  });

  // Live edits inside Food & Physique confirmation cards
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;

    if (el.dataset.aiField && el.dataset.target) {
      const val = el.type === 'checkbox' ? el.checked : el.value;
      updateDraftField(el.dataset.target, el.dataset.aiField, val);
      return;
    }

    if (el.dataset.physiqueField) {
      const val = el.type === 'checkbox' ? el.checked : el.value;
      updatePhysiqueDraftField(el.dataset.physiqueField, val);
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return;

    if (el.dataset.aiField && el.dataset.target) {
      const val = el.type === 'checkbox' ? el.checked : el.value;
      updateDraftField(el.dataset.target, el.dataset.aiField, val);
      return;
    }

    if (el.dataset.physiqueField) {
      const val = el.type === 'checkbox' ? el.checked : el.value;
      updatePhysiqueDraftField(el.dataset.physiqueField, val);
      return;
    }

    if (el.dataset.giftIdeaIdx !== undefined) {
      toggleGiftIdeaSelection(parseInt(el.dataset.giftIdeaIdx, 10), el.checked);
      return;
    }

    // Fotka produktu pro Dárkový radar — pouze náhled v RAM, odesílá se až na kliknutí Analyzovat
    if (el.id === 'gift-camera-input' || el.id === 'gift-gallery-input') {
      if (el.files?.[0]) setGiftPhotoFile(el.files[0]);
      el.value = '';
      return;
    }

    // Výběr fotek postavy — pouze náhledy v RAM, nic se automaticky neodesílá!
    if (el.id === 'physique-current-input') {
      addPhysiqueCurrentFiles(el.files);
      el.value = '';
      return;
    }

    if (el.id === 'physique-dream-input') {
      if (el.files?.[0]) setPhysiqueDreamFile(el.files[0]);
      el.value = '';
      return;
    }

    // Fotky jídla / lednice (pouze náhled v RAM — odešle se až po kliknutí na Analyzovat)
    if (el.id === 'food-camera-input' || el.id === 'food-gallery-input') {
      if (el.files?.[0]) setPendingFoodPhoto(el.files[0]);
      el.value = '';
      return;
    }

    // Fotky receptů (malá komprimovaná miniatura s pojistkou při plném localStorage)
    if (el.id === 'man-recipe-photo-input') {
      if (el.files?.[0]) setManualRecipePhoto(el.files[0]);
      el.value = '';
      return;
    }

    if (el.id === 'recipe-edit-photo-input') {
      if (el.files?.[0]) applyEditedRecipePhoto(el.files[0]);
      el.value = '';
      return;
    }

    if (el.id === 'food-date-picker') {
      setSelectedFoodDate(el.value || todayISO());
      return;
    }

    if (el.id === 'recipes-slot' || el.id === 'qf-slot') {
      el.dataset.userPicked = '1';
      return;
    }

    if (el.id === 'set-gender') {
      handleGenderSelection(el.value);
      return;
    }

    if (el.id === 'import-file') {
      const file = el.files?.[0];
      if (!file) return;
      importStateFromFile(file)
        .then(() => {
          applyGenderTheme();
          renderAll({ syncSettingsInputs: true });
          showToast('Data úspěšně obnovena');
        })
        .catch(() => {
          showToast('Neplatný JSON soubor');
        })
        .finally(() => {
          el.value = '';
        });
    }
  });

  // Delegated submits (zahrnuje i dynamicky vykreslené formuláře AI Coache)
  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement)) return;

    switch (form.id) {
      case 'coach-swap-form':
        e.preventDefault();
        submitCoachSwap();
        break;
      case 'coach-duration-form':
        e.preventDefault();
        submitCoachDuration();
        break;
      case 'coach-change-form':
        e.preventDefault();
        submitCoachChangePlan();
        break;
      case 'gym-add-form':
        e.preventDefault();
        addGymExerciseFromForm();
        break;
      case 'off-search-form':
        e.preventDefault();
        searchOFF();
        break;
      case 'manual-food-form':
        e.preventDefault();
        addManualFood(false);
        break;
      case 'cal-form':
        e.preventDefault();
        if (addCalendarEventFromForm()) {
          renderDashboard();
          renderCalendarAndRoutines();
        }
        break;
      case 'routine-form':
        e.preventDefault();
        if (addRoutineFromForm()) {
          renderDashboard();
          renderCalendarAndRoutines();
        }
        break;
      case 'voice-form':
        e.preventDefault();
        runSmartCommand();
        break;
      case 'quick-todo-form':
        e.preventDefault();
        addQuickTodo();
        break;
      case 'quick-food-form':
        e.preventDefault();
        addQuickFoodLocal();
        break;
      case 'gift-manual-form':
        e.preventDefault();
        addManualGiftFromForm();
        break;
      default:
        break;
    }
  });

  document.getElementById('btn-test-notif')?.addEventListener('click', handleTestNotification);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (isExerciseModalOpen()) {
      closeExercisePreview();
    } else if (isQuickSheetOpen()) {
      closeQuickSheet();
    }
  });

  // Přechod přes půlnoc + obnova časovače, Wake Lock a dnešního AI Coach plánu
  document.addEventListener('visibilitychange', () => {
    onGymVisibilityChange();
    if (!document.hidden) {
      const nowToday = todayISO();
      const foodRolled = syncFoodDateOnDayChange();
      if (nowToday !== lastRenderedDate || foodRolled) {
        lastRenderedDate = nowToday;
        renderDashboard();
        renderFood();
        renderGym();
      }
    }
  });
}

// ==================== INIT ====================
function init() {
  configureFoodModule({
    onChanged: () => {
      renderDashboard();
      renderFood();
    },
    onQuickDone: () => {
      closeQuickSheet();
    }
  });

  configureAssistant({
    onStateChanged: () => {
      renderDashboard();
      renderCalendarAndRoutines();
    },
    onSwitchView: (viewName) => switchView(viewName),
    onSwitchFoodTab: (tab) => switchFoodTab(tab),
    onSwitchMoreTab: (tab) => switchMoreTab(tab),
    onAddWater: (ml) => addWater(ml),
    onPhysiqueSaved: () => {
      renderAll({ syncSettingsInputs: true });
    }
  });

  bindEvents();
  applyGenderTheme();
  initGymTimer();
  renderAll({ syncSettingsInputs: true });
}

init();
