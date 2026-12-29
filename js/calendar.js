import { state, saveState, todayISO, uid, esc, showToast } from './state.js';

// Kompletní offline slovník českých jmenin (všech 366 dní v roce)
export const CZECH_NAME_DAYS = {
  // Leden
  '01-01': 'Nový rok',
  '01-02': 'Karina',
  '01-03': 'Radmila',
  '01-04': 'Diana',
  '01-05': 'Dalimil',
  '01-06': 'Tři králové',
  '01-07': 'Vilma',
  '01-08': 'Čestmír',
  '01-09': 'Vladan',
  '01-10': 'Břetislav',
  '01-11': 'Bohdana',
  '01-12': 'Pravoslav',
  '01-13': 'Edita',
  '01-14': 'Radovan',
  '01-15': 'Alice',
  '01-16': 'Ctirad',
  '01-17': 'Drahoslav',
  '01-18': 'Vladislav',
  '01-19': 'Doubravka',
  '01-20': 'Ilona / Sebastián',
  '01-21': 'Běla',
  '01-22': 'Slavomír',
  '01-23': 'Zdeněk',
  '01-24': 'Milena',
  '01-25': 'Miloš',
  '01-26': 'Zora',
  '01-27': 'Ingrid',
  '01-28': 'Otýlie',
  '01-29': 'Zdislava',
  '01-30': 'Robin',
  '01-31': 'Marika',
  // Únor
  '02-01': 'Hynek',
  '02-02': 'Nela',
  '02-03': 'Blažej',
  '02-04': 'Jarmila',
  '02-05': 'Dobromila',
  '02-06': 'Vanda',
  '02-07': 'Veronika',
  '02-08': 'Milada',
  '02-09': 'Apolena',
  '02-10': 'Mojmír',
  '02-11': 'Božena',
  '02-12': 'Slavěna',
  '02-13': 'Věnceslav',
  '02-14': 'Valentýn',
  '02-15': 'Jiřina',
  '02-16': 'Ljuba',
  '02-17': 'Miloslava',
  '02-18': 'Gizela',
  '02-19': 'Patrik',
  '02-20': 'Oldřich',
  '02-21': 'Lenka',
  '02-22': 'Petr',
  '02-23': 'Svatopluk',
  '02-24': 'Matěj',
  '02-25': 'Liliana',
  '02-26': 'Dorota',
  '02-27': 'Alexandr',
  '02-28': 'Lumír',
  '02-29': 'Horymír',
  // Březen
  '03-01': 'Bedřich',
  '03-02': 'Anežka',
  '03-03': 'Kamil',
  '03-04': 'Stela',
  '03-05': 'Kazimír',
  '03-06': 'Miroslav',
  '03-07': 'Tomáš',
  '03-08': 'Gabriela',
  '03-09': 'Františka',
  '03-10': 'Viktorie',
  '03-11': 'Anděla',
  '03-12': 'Řehoř',
  '03-13': 'Růžena',
  '03-14': 'Rút / Matylda',
  '03-15': 'Ida',
  '03-16': 'Elena / Herbert',
  '03-17': 'Vlastimil',
  '03-18': 'Eduard',
  '03-19': 'Josef',
  '03-20': 'Světlana',
  '03-21': 'Radek',
  '03-22': 'Leona',
  '03-23': 'Ivona',
  '03-24': 'Gabriel',
  '03-25': 'Marián',
  '03-26': 'Emanuel',
  '03-27': 'Dita',
  '03-28': 'Soňa',
  '03-29': 'Taťána',
  '03-30': 'Arnošt',
  '03-31': 'Kvido',
  // Duben
  '04-01': 'Hugo',
  '04-02': 'Erika',
  '04-03': 'Richard',
  '04-04': 'Ivana',
  '04-05': 'Miroslava',
  '04-06': 'Vendula',
  '04-07': 'Heřman / Hermína',
  '04-08': 'Ema',
  '04-09': 'Dušan',
  '04-10': 'Darja',
  '04-11': 'Izabela',
  '04-12': 'Julius',
  '04-13': 'Aleš',
  '04-14': 'Vincenc',
  '04-15': 'Anastázie',
  '04-16': 'Irena',
  '04-17': 'Rudolf',
  '04-18': 'Valérie',
  '04-19': 'Rostislav',
  '04-20': 'Marcela',
  '04-21': 'Alexandra',
  '04-22': 'Evženie',
  '04-23': 'Vojtěch',
  '04-24': 'Jiří',
  '04-25': 'Marek',
  '04-26': 'Oto',
  '04-27': 'Jaroslav',
  '04-28': 'Vlastislav',
  '04-29': 'Robert',
  '04-30': 'Blahoslav',
  // Květen
  '05-01': 'Svátek práce',
  '05-02': 'Zikmund',
  '05-03': 'Alexej',
  '05-04': 'Květoslav',
  '05-05': 'Klaudie',
  '05-06': 'Radoslav',
  '05-07': 'Stanislav',
  '05-08': 'Den vítězství',
  '05-09': 'Ctibor',
  '05-10': 'Blažena',
  '05-11': 'Svatava',
  '05-12': 'Pankrác',
  '05-13': 'Servác',
  '05-14': 'Bonifác',
  '05-15': 'Žofie',
  '05-16': 'Přemysl',
  '05-17': 'Aneta',
  '05-18': 'Nataša',
  '05-19': 'Ivo',
  '05-20': 'Zbyšek',
  '05-21': 'Monika',
  '05-22': 'Emil',
  '05-23': 'Vladimír',
  '05-24': 'Jana',
  '05-25': 'Viola',
  '05-26': 'Filip',
  '05-27': 'Valdemar',
  '05-28': 'Vilém',
  '05-29': 'Maxmilián',
  '05-30': 'Ferdinand',
  '05-31': 'Kamila',
  // Červen
  '06-01': 'Laura',
  '06-02': 'Jarmil',
  '06-03': 'Tamara',
  '06-04': 'Dalibor',
  '06-05': 'Dobroslav',
  '06-06': 'Norbert',
  '06-07': 'Iveta / Slavoj',
  '06-08': 'Medard',
  '06-09': 'Stanislava',
  '06-10': 'Gita',
  '06-11': 'Bruno',
  '06-12': 'Antonie',
  '06-13': 'Antonín',
  '06-14': 'Roland',
  '06-15': 'Vít',
  '06-16': 'Zbyněk',
  '06-17': 'Adolf',
  '06-18': 'Milan',
  '06-19': 'Leoš',
  '06-20': 'Květa',
  '06-21': 'Alois',
  '06-22': 'Pavla',
  '06-23': 'Zdeňka',
  '06-24': 'Jan',
  '06-25': 'Ivan',
  '06-26': 'Adriana',
  '06-27': 'Ladislav',
  '06-28': 'Lubomír',
  '06-29': 'Petr a Pavel',
  '06-30': 'Šárka',
  // Červenec
  '07-01': 'Jaroslava',
  '07-02': 'Patricie',
  '07-03': 'Radomír',
  '07-04': 'Prokop',
  '07-05': 'Cyril a Metoděj',
  '07-06': 'Den upálení mistra Jana Husa',
  '07-07': 'Bohuslava',
  '07-08': 'Nora',
  '07-09': 'Drahoslava',
  '07-10': 'Libuše / Amálie',
  '07-11': 'Olga',
  '07-12': 'Bořek',
  '07-13': 'Markéta',
  '07-14': 'Karolína',
  '07-15': 'Jindřich',
  '07-16': 'Luboš',
  '07-17': 'Martina',
  '07-18': 'Drahomíra',
  '07-19': 'Čeněk',
  '07-20': 'Ilja',
  '07-21': 'Vítězslav',
  '07-22': 'Magdaléna',
  '07-23': 'Libor',
  '07-24': 'Kristýna',
  '07-25': 'Jakub',
  '07-26': 'Anna',
  '07-27': 'Věroslav',
  '07-28': 'Viktor',
  '07-29': 'Marta',
  '07-30': 'Bořivoj',
  '07-31': 'Ignác',
  // Srpen
  '08-01': 'Oskar',
  '08-02': 'Gustav',
  '08-03': 'Miluše',
  '08-04': 'Dominik',
  '08-05': 'Kristián',
  '08-06': 'Oldřiška',
  '08-07': 'Lada',
  '08-08': 'Soběslav',
  '08-09': 'Roman',
  '08-10': 'Vavřinec',
  '08-11': 'Zuzana',
  '08-12': 'Klára',
  '08-13': 'Alena',
  '08-14': 'Alan',
  '08-15': 'Hana',
  '08-16': 'Jáchym',
  '08-17': 'Petra',
  '08-18': 'Helena',
  '08-19': 'Ludvík',
  '08-20': 'Bernard',
  '08-21': 'Johana',
  '08-22': 'Bohuslav',
  '08-23': 'Sandra',
  '08-24': 'Bartoloměj',
  '08-25': 'Radim',
  '08-26': 'Luděk',
  '08-27': 'Otakar',
  '08-28': 'Augustýn',
  '08-29': 'Evelína',
  '08-30': 'Vladěna',
  '08-31': 'Pavlína',
  // Září
  '09-01': 'Linda / Samuel',
  '09-02': 'Adéla',
  '09-03': 'Bronislav',
  '09-04': 'Jindřiška',
  '09-05': 'Boris',
  '09-06': 'Boleslav',
  '09-07': 'Regína',
  '09-08': 'Mariana',
  '09-09': 'Daniela',
  '09-10': 'Irma',
  '09-11': 'Denisa',
  '09-12': 'Marie',
  '09-13': 'Lubor',
  '09-14': 'Radka',
  '09-15': 'Jolana',
  '09-16': 'Ludmila',
  '09-17': 'Naděžda',
  '09-18': 'Kryštof',
  '09-19': 'Zita',
  '09-20': 'Oleg',
  '09-21': 'Matouš',
  '09-22': 'Darina',
  '09-23': 'Berta',
  '09-24': 'Jaromír',
  '09-25': 'Zlata',
  '09-26': 'Andrea',
  '09-27': 'Jonáš',
  '09-28': 'Václav',
  '09-29': 'Michal',
  '09-30': 'Jeroným',
  // Říjen
  '10-01': 'Igor',
  '10-02': 'Olívie / Oliver',
  '10-03': 'Bohumil',
  '10-04': 'František',
  '10-05': 'Eliška',
  '10-06': 'Hanuš',
  '10-07': 'Justýna',
  '10-08': 'Věra',
  '10-09': 'Štefan / Sára',
  '10-10': 'Marina',
  '10-11': 'Andrej',
  '10-12': 'Marcel',
  '10-13': 'Renáta',
  '10-14': 'Agáta',
  '10-15': 'Tereza',
  '10-16': 'Havel',
  '10-17': 'Hedvika',
  '10-18': 'Lukáš',
  '10-19': 'Michaela',
  '10-20': 'Vendelín',
  '10-21': 'Brigita',
  '10-22': 'Sabina',
  '10-23': 'Teodor',
  '10-24': 'Nina',
  '10-25': 'Beáta',
  '10-26': 'Erik',
  '10-27': 'Šarlota / Zoe',
  '10-28': 'Den vzniku samostatného československého státu',
  '10-29': 'Silvie',
  '10-30': 'Tadeáš',
  '10-31': 'Štěpánka',
  // Listopad
  '11-01': 'Felix',
  '11-02': 'Památka zesnulých (Tobiáš)',
  '11-03': 'Hubert',
  '11-04': 'Karel',
  '11-05': 'Miriam',
  '11-06': 'Liběna',
  '11-07': 'Saskie',
  '11-08': 'Bohumír',
  '11-09': 'Bohdan',
  '11-10': 'Evžen',
  '11-11': 'Martin',
  '11-12': 'Benedikt',
  '11-13': 'Tibor',
  '11-14': 'Sáva',
  '11-15': 'Leopold',
  '11-16': 'Otmar',
  '11-17': 'Mahulena',
  '11-18': 'Romana',
  '11-19': 'Alžběta',
  '11-20': 'Nikola',
  '11-21': 'Albert',
  '11-22': 'Cecílie',
  '11-23': 'Klement',
  '11-24': 'Emílie',
  '11-25': 'Kateřina',
  '11-26': 'Artur',
  '11-27': 'Xenie',
  '11-28': 'René',
  '11-29': 'Zina',
  '11-30': 'Ondřej',
  // Prosinec
  '12-01': 'Iva',
  '12-02': 'Blanka',
  '12-03': 'Svatoslav',
  '12-04': 'Barbora',
  '12-05': 'Jitka',
  '12-06': 'Mikuláš',
  '12-07': 'Ambrož / Benjamín',
  '12-08': 'Květoslava',
  '12-09': 'Vratislav',
  '12-10': 'Julie',
  '12-11': 'Dana',
  '12-12': 'Simona',
  '12-13': 'Lucie',
  '12-14': 'Lýdie',
  '12-15': 'Radana / Radan',
  '12-16': 'Albína',
  '12-17': 'Daniel',
  '12-18': 'Miloslav',
  '12-19': 'Ester',
  '12-20': 'Dagmar',
  '12-21': 'Natálie',
  '12-22': 'Šimon',
  '12-23': 'Vlasta',
  '12-24': 'Adam a Eva',
  '12-25': '1. svátek vánoční',
  '12-26': 'Štěpán',
  '12-27': 'Žaneta',
  '12-28': 'Bohumila',
  '12-29': 'Judita',
  '12-30': 'David',
  '12-31': 'Silvestr'
};

const CZECH_WEEKDAYS = ['Neděle', 'Pondělí', 'Úterý', 'Středa', 'Čtvrtek', 'Pátek', 'Sobota'];
const CZECH_MONTHS_GENITIVE = [
  'ledna', 'února', 'března', 'dubna', 'května', 'června',
  'července', 'srpna', 'září', 'října', 'listopadu', 'prosince'
];

export function formatCzechDate(date = new Date()) {
  const wd = CZECH_WEEKDAYS[date.getDay()];
  const day = date.getDate();
  const month = CZECH_MONTHS_GENITIVE[date.getMonth()];
  return `${wd} ${day}. ${month}`;
}

export function getNameDay(date = new Date()) {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return CZECH_NAME_DAYS[`${m}-${d}`] || '—';
}

// Meeus/Jones/Butcher Gregorian Easter algorithm
export function getEasterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

export function getCzechHolidaysForYear(year) {
  const easter = getEasterSunday(year);
  const goodFriday = new Date(year, easter.getMonth(), easter.getDate() - 2);
  const easterMonday = new Date(year, easter.getMonth(), easter.getDate() + 1);

  const list = [
    { date: new Date(year, 0, 1), name: 'Nový rok / Den obnovy českého státu' },
    { date: goodFriday, name: 'Velký pátek' },
    { date: easterMonday, name: 'Velikonoční pondělí' },
    { date: new Date(year, 4, 1), name: 'Svátek práce' },
    { date: new Date(year, 4, 8), name: 'Den vítězství' },
    { date: new Date(year, 6, 5), name: 'Den Cyrila a Metoděje' },
    { date: new Date(year, 6, 6), name: 'Den upálení mistra Jana Husa' },
    { date: new Date(year, 8, 28), name: 'Den české státnosti' },
    { date: new Date(year, 9, 28), name: 'Den vzniku samostatného ČSR' },
    { date: new Date(year, 10, 17), name: 'Den boje za svobodu a demokracii' },
    { date: new Date(year, 11, 24), name: 'Štědrý den' },
    { date: new Date(year, 11, 25), name: '1. svátek vánoční' },
    { date: new Date(year, 11, 26), name: '2. svátek vánoční' }
  ];

  list.sort((a, b) => a.date.getTime() - b.date.getTime());
  return list;
}

function diffDaysUTC(fromDate, toDate) {
  const a = Date.UTC(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const b = Date.UTC(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  return Math.round((b - a) / 86400000);
}

export function formatDaysCountdown(days) {
  if (days <= 0) return 'dnes';
  if (days === 1) return 'zítra';
  if (days >= 2 && days <= 4) return `za ${days} dny`;
  return `za ${days} dní`;
}

export function getNextCzechHoliday(fromDate = new Date()) {
  const year = fromDate.getFullYear();
  const candidates = [
    ...getCzechHolidaysForYear(year),
    ...getCzechHolidaysForYear(year + 1)
  ];

  for (const h of candidates) {
    const daysUntil = diffDaysUTC(fromDate, h.date);
    if (daysUntil >= 0) {
      return {
        name: h.name,
        date: h.date,
        shortDate: `${h.date.getDate()}. ${h.date.getMonth() + 1}.`,
        daysUntil,
        isToday: daysUntil === 0,
        countdownText: formatDaysCountdown(daysUntil)
      };
    }
  }
  return null;
}

export function renderDayInfoCard(now = new Date()) {
  const el = document.getElementById('day-info-card');
  if (!el) return;

  const dateText = formatCzechDate(now);
  const nameDay = getNameDay(now);
  const nextHoliday = getNextCzechHoliday(now);

  let holidayHtml = '';
  if (nextHoliday) {
    if (nextHoliday.isToday) {
      holidayHtml = `
        <div class="holiday-row is-today">
          <span>🇨🇿 Dnes je státní svátek: <strong>${esc(nextHoliday.name)}</strong></span>
          <span class="holiday-countdown">Dnes</span>
        </div>
      `;
    } else {
      holidayHtml = `
        <div class="holiday-row">
          <span>🇨🇿 Nejbližší svátek: <strong class="holiday-name">${esc(nextHoliday.name)}</strong> (${esc(nextHoliday.shortDate)})</span>
          <span class="holiday-countdown">${esc(nextHoliday.countdownText)}</span>
        </div>
      `;
    }
  }

  el.innerHTML = `
    <div class="day-info-top">
      <div class="day-info-date">${esc(dateText)}</div>
      <div class="nameday-pill">Svátek: <strong>${esc(nameDay)}</strong></div>
    </div>
    ${holidayHtml}
  `;
}

// ==================== DENNÍ RUTINY & ÚKOLY ====================
export function syncRoutinesToToday() {
  const today = todayISO();
  if (!state.todos[today]) state.todos[today] = [];
  let changed = false;

  state.routines.forEach((r) => {
    if (!r.enabled) return;
    // Pokud byl dnešní úkol z rutiny smazán, zůstává v poli s hidden: true,
    // takže exists === true a rutina se dnes už znovu nevrátí.
    const exists = state.todos[today].some((t) => t.routineId === r.id);
    if (!exists) {
      state.todos[today].push({
        id: uid(),
        time: r.time || '08:00',
        title: r.title,
        done: false,
        routineId: r.id
      });
      changed = true;
    }
  });

  if (changed) saveState();
}

export function toggleTodo(id) {
  const today = todayISO();
  const item = (state.todos[today] || []).find((t) => t.id === id);
  if (!item) return false;
  item.done = !item.done;
  saveState();
  return true;
}

export function editTodo(id) {
  const today = todayISO();
  const item = (state.todos[today] || []).find((t) => t.id === id);
  if (!item) return false;

  const newTitle = prompt('Upravit název úkolu:', item.title);
  if (newTitle === null) return false;
  const newTime = prompt('Upravit čas (HH:MM):', item.time || '12:00');

  item.title = newTitle.trim() || item.title;
  if (newTime && /^([01]?\d|2[0-3]):[0-5]\d$/.test(newTime.trim())) {
    item.time = newTime.trim().padStart(5, '0');
  }
  saveState();
  return true;
}

export function deleteTodo(id) {
  const today = todayISO();
  const list = state.todos[today] || [];
  const item = list.find((t) => t.id === id);
  if (!item) return false;

  if (item.routineId) {
    // Zachování logiky hidden: true — dnešní smazaný úkol z rutiny se dnes už nevrátí
    item.hidden = true;
  } else {
    state.todos[today] = list.filter((t) => t.id !== id);
  }
  saveState();
  return true;
}

export function addTodoForToday(title, time = '12:00') {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return false;
  const today = todayISO();
  if (!state.todos[today]) state.todos[today] = [];
  state.todos[today].push({
    id: uid(),
    time: time || '12:00',
    title: cleanTitle,
    done: false
  });
  saveState();
  return true;
}

// ==================== KALENDÁŘ AKCÍ & RUTINY (VÍCE) ====================
export function addCalendarEventFromForm() {
  const titleEl = document.getElementById('cal-title');
  const dateEl = document.getElementById('cal-date');
  const timeEl = document.getElementById('cal-time');
  const title = titleEl?.value.trim() || '';
  const date = dateEl?.value || todayISO();
  const time = timeEl?.value || '12:00';

  if (!title) {
    showToast('Zadej název akce');
    return false;
  }

  addCalendarEvent(title, date, time);
  if (titleEl) titleEl.value = '';
  showToast('Přidáno do kalendáře');
  return true;
}

export function addCalendarEvent(title, date = todayISO(), time = '12:00') {
  state.events.push({ id: uid(), title: title.trim(), date, time });
  state.events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  saveState();
}

export function editCalendarEvent(id) {
  const ev = state.events.find((e) => e.id === id);
  if (!ev) return false;

  const newTitle = prompt('Upravit název akce:', ev.title);
  if (newTitle === null) return false;
  const newDate = prompt('Upravit datum (YYYY-MM-DD):', ev.date);
  const newTime = prompt('Upravit čas (HH:MM):', ev.time || '12:00');

  ev.title = newTitle.trim() || ev.title;
  if (newDate && /^\d{4}-\d{2}-\d{2}$/.test(newDate.trim())) ev.date = newDate.trim();
  if (newTime && /^([01]?\d|2[0-3]):[0-5]\d$/.test(newTime.trim())) {
    ev.time = newTime.trim().padStart(5, '0');
  }
  state.events.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  saveState();
  return true;
}

export function deleteCalendarEvent(id) {
  state.events = state.events.filter((e) => e.id !== id);
  saveState();
  return true;
}

export function addRoutineFromForm() {
  const titleEl = document.getElementById('rout-title');
  const timeEl = document.getElementById('rout-time');
  const title = titleEl?.value.trim() || '';
  const time = timeEl?.value || '08:00';

  if (!title) {
    showToast('Zadej název rutiny');
    return false;
  }

  state.routines.push({ id: uid(), title, time, enabled: true });
  if (titleEl) titleEl.value = '';
  saveState();
  showToast('Rutina přidána');
  return true;
}

export function deleteRoutine(id) {
  state.routines = state.routines.filter((r) => r.id !== id);
  const today = todayISO();
  if (state.todos[today]) {
    state.todos[today] = state.todos[today].filter((t) => t.routineId !== id);
  }
  saveState();
  return true;
}

export function renderCalendarAndRoutines() {
  const calDate = document.getElementById('cal-date');
  if (calDate && !calDate.value) calDate.value = todayISO();

  const calEl = document.getElementById('calendar-list');
  if (calEl) {
    if (!state.events.length) {
      calEl.innerHTML = `<div class="empty-state">Žádné naplánované akce.</div>`;
    } else {
      calEl.innerHTML = state.events
        .map(
          (e) => `
            <div class="list-item">
              <div class="flex-1">
                <div class="item-name-strong">${esc(e.title)}</div>
                <div class="muted small">${esc(e.date)} · ${esc(e.time)}</div>
              </div>
              <div class="btn-group-tight">
                <button type="button" class="icon-btn" title="Upravit" data-action="edit-event" data-id="${esc(e.id)}">✎</button>
                <button type="button" class="icon-btn" title="Smazat" data-action="delete-event" data-id="${esc(e.id)}">✕</button>
              </div>
            </div>
          `
        )
        .join('');
    }
  }

  const routEl = document.getElementById('routines-list');
  if (routEl) {
    if (!state.routines.length) {
      routEl.innerHTML = `<div class="empty-state">Zatím nemáš žádné každodenní rutiny.</div>`;
    } else {
      routEl.innerHTML = state.routines
        .map(
          (r) => `
            <div class="list-item">
              <div class="item-left">
                <span class="time-badge">${esc(r.time)}</span>
                <div class="item-title">${esc(r.title)}</div>
              </div>
              <button type="button" class="icon-btn" title="Smazat rutinu" data-action="delete-routine" data-id="${esc(r.id)}">✕</button>
            </div>
          `
        )
        .join('');
    }
  }
}
