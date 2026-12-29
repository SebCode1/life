# CONTEXT: Life OS v2 (Osobní AI asistent pro iOS)

## 1. Základní info o projektu
- **Cíl:** Osobní mobilní aplikace (PWA) pro iPhone na `https://life.sebcode.cz` (repo `SebCode1/life`).
- **Přechod:** Opouštíme omezený single-file `index.html` a rozdělujeme aplikaci na čistou, rychlou a udržitelnou modulární strukturu.
- **Uložení dat:** Zachovat zpětnou kompatibilitu se stávajícím `localStorage` klíčem `life_os_v5_data` (bezpečný merge při načtení, export/import JSON bez API klíče).
- **Platforma a design:** iOS Safari / PWA (ikona na ploše, `safe-area-inset-*`, `box-sizing: border-box`, inputy min. 16px bez přetékání a bez zoomu, tmavý prémiový iOS design).

## 2. Bezpečnost a API
- Nikdy neukládat Gemini API klíč do zdrojového kódu ani do Git repozitáře.
- Pro lokální vývoj / osobní verzi je klíč uložený v `localStorage` (posílaný hlavičkou `x-goog-api-key`).
- Používat aktuální a rychlé modely (`gemini-3.5-flash-lite` / `gemini-3.8-flash`) s krátkým timeoutem (9 s), cache pro opakované dotazy a srozumitelnými chybovými hláškami.
- Pokročilé funkce na pozadí (20:00 Web Push notifikace, Gmail API, Heureka/cenový monitoring) se v pozdější fázi napojí přes lehký backend (např. Cloudflare Worker + Cron).

## 3. Co už v legacy `index.html` funguje (nesmíme ztratit)
- **Přehled:** Kalorický kruh, 6 maker (bílkoviny, sacharidy, tuky, vláknina, cukry, sůl), pitný režim, časová osa (To-do + Kalendář + denní rutiny).
- **Gym:** Splity (Push, Pull, Legs, Muay Thai / Kondice), série, váhy, historie tréninků, časovač pauz přes `Date.now()` (přežije reload/pozadí) + Wake Lock + zvuk na iOS.
- **Jídla:** Open Food Facts vyhledávání, lokální český parser, ruční zápis, uložené recepty, Gemini AI odhad.
- **Více:** Kalendář, rutiny, přepočet maker (Mifflin-St Jeor), vlastní limity, Gemini klíč, záloha/obnova JSON.
- **Rychlá akce (+):** Hlasové ovládání (Web Speech API `cs-CZ`), rychlý úkol, rychlé jídlo.