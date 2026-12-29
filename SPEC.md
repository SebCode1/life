# SPEC: Life OS v2 — Produktová specifikace (cíl 9.5/10)

## 1. Architektura souborů
Rozdělit stávající `index.html` na přehledné moduly:
- `index.html` — čistá kostra UI a navigace
- `css/style.css` — tmavý iOS design, responzivní gridy, bottom sheets, animace
- `js/state.js` — `localStorage` (`life_os_v5_data`), bezpečný merge/normalizace, export/import
- `js/ai.js` — Gemini API klient (text + multimodální fotky, strukturované odhady včetně předpokladů/skrytých tuků, function calling / akce v appce, cache, 9s timeout)
- `js/food.js` — Jídla, Open Food Facts s fotkami, lokální parser + AI odhad s tepelnou úpravou/tuky, potvrzovací karta před zápisem, recepty s fotkami
- `js/gym.js` — Gym deník, obrázky cviků pro začátečníky, pauzy, progres, chytrá výměna cviků přes AI
- `js/calendar.js` — Kalendář, české jmeniny (kdo má dnes svátek), nejbližší státní svátek v ČR, denní rutiny
- `js/assistant.js` — Ranní a večerní briefing (20:00), ovládání celé appky hlasem/textem, Nákupní/Dárkový radar z fotky
- `js/app.js` — router, event handlery, notifikace, init
- `sw.js` — Service Worker (základ pro offline a budoucí Web Push)
- `manifest.json` — PWA manifest pro iOS

## 2. Detailní požadavky na funkce

### A. Přehled + České svátky & Jmeniny
- **Hlavička / Karta dne:** Zobrazit **kdo má dnes v ČR svátek** (lokální slovník všech 365/366 dní v roce — funguje okamžitě offline bez API) a **nejbližší státní svátek v ČR** (např. *„Nejbližší svátek: Velký pátek za 14 dní“* nebo dnes zvýraznit, pokud je státní svátek).
- **Ranní a večerní briefing:**
  - *Ranní:* Shrnutí dnešního dne (svátek, kalendář, prioritní úkoly, dnešní gym split, cíl kalorií/vody).
  - *Večerní (20:00):* Co tě čeká zítra v kalendáři (kdy vstávat/nastavit budík), kolik maker zbývá dnes.

### B. Gym 2.0 (pro začátečníky + chytrý progres)
- **Obrázky / ilustrace cviků:** Ke každému cviku zobrazit obrázek/náhled provedení (zdroj: např. open-source databáze `free-exercise-db` / GitHub obrázky s bezpečným placeholder fallbackem, pokud je zařízení offline).
- **Čistší UI karet cviků:** Jasně vidět série, opakování, váhu, odškrtávání sérií a automatický časovač pauzy (60/90/120 s) s Wake Lock a zvukem.
- **Výměna cviku přes AI:** Uživatel může AI napsat nebo říct např. *„nechci dnes bench press“* nebo *„bolí mě rameno“* → AI vybere jiný cvik na stejnou partii, který **zachová tréninkový plán**, a rovnou ho v dnešním splitu vymění (včetně úpravy sérií/vah).

### C. Jídla 2.0 (fotky, přesný AI odhad, recepty)
- **Fotky u vyhledávání i receptů:**
  - U výsledků z Open Food Facts načítat a zobrazovat `image_front_small_url` / `image_small_url` (s fallback ikonou).
  - U vlastních receptů umožnit uložení/zobrazení náhledové fotky.
- **Focení jídel (multimodální Gemini):**
  - Tlačítko pro vyfocení talíře/potraviny z kamery nebo galerie (`<input type="file" accept="image/*" capture="environment">`).
  - AI vrátí verdikt (*ANO / RADĚJI NE / JEN PŮLKU* vzhledem ke zbývajícím makrům) + odhadnuté kalorie a makra k zápisu jedním kliknutím.
- **Přesný AI odhad včetně přípravy a tuků:**
  - Prompt pro Gemini explicitně zohledňuje i způsob přípravy a přidané suroviny (např. *„200g kuřecího masa smaženého na lžíci másla“* musí započítat jak maso, tak ~10–15 g másla / tuků ze smažení!).
  - **Potvrzovací karta před zápisem jídla:** AI po odhadu jídlo nezapisuje automaticky — nejprve zobrazí přehlednou potvrzovací kartu s odhadnutými kaloriemi, makry a seznamem **předpokladů AI** (gramáže, způsob tepelné úpravy a zvýrazněné **skryté tuky**, např. máslo/olej při smažení). Uživatel může:
    - kliknout na **Ano, zapsat** pro okamžité uložení do jídelníčku,
    - jedním klepnutím odečíst započítaný tuk z přípravy (např. pokud připravoval jídlo na sucho / v horkovzdušné fritéze),
    - otevřít **rychlou úpravu** (název, chod, násobič porce, kcal a makra) nebo kartu **zrušit** bez zápisu.
  - **Rychlost:** Cache v `localStorage` pro opakovaná jídla (s možností vynutit přepočet), timeout 9 s, model `gemini-3.5-flash-lite` jako první volba pro rychlost.

### D. AI Asistent, který ovládá celou aplikaci (Action Engine)
- Hlas/text umí **skutečně měnit stav aplikace** pomocí strukturovaných JSON akcí:
  - přidat / upravit / smazat úkol, akci v kalendáři nebo rutinu
  - zapsat jídlo nebo vodu
  - vyměnit cvik v dnešním gym splitu, změnit váhu/série, spustit pauzu
  - přepnout na správnou záložku

### E. Dárkový & Nákupní radar (z fotky)
- Nová karta / mód v AI asistentovi (nebo v *Více*):
  - Uživatel vyfotí nebo nahraje fotku věci (třeba tip na dárek pro někoho).
  - AI z fotky rozpozná přesný produkt (značku, model, typ), uloží ho do seznamu **Tipy / Přání** a vygeneruje **přímé vyhledávací odkazy** (např. na Heureka.cz, Alza.cz, Google Nákupy) pro okamžité porovnání cen.
  - Připravit datovou strukturu pro pozdější **hlídání slev** přes backend/worker (tichý PWA frontend sám od sebe slevy na pozadí bez serveru nesleduje).

### F. Gmail & Push notifikace (připravit architekturu)
- V sekci *Více / Briefing* připravit čisté rozhraní pro **Gmail návrhy odpovědí** (triage nových zpráv + návrh odpovědi ke schválení a zkopírování).
- Reálné OAuth čtení Gmailu a 20:00 Web Push na zamčeném iPhonu řešit v **Sprintu 4** přes Cloudflare Worker (v této fázi připravit `sw.js` a čisté API rozhraní v `js/ai.js` / `js/assistant.js`).

## 3. Plán sprintů
- **Sprint 1 (Základ & Rychlost):** Rozdělit stávající `index.html` do výše uvedených souborů, opravit všechny CSS/JS chyby, sloučit `LIFE FIX`, zrychlit Gemini odhad (cache + 9s timeout + počítání tuku/másla), přidat potvrzovací kartu před zápisem jídla (předpoklady AI + skryté tuky + rychlá úprava) a přidat české jmeniny a nejbližší státní svátek.
- **Sprint 2 (Gym 2.0 & Jídla 2.0):** Obrázky cviků, fotky u Open Food Facts a receptů, focení jídla přes kameru (AI verdikt + zápis).
- **Sprint 3 (Action Engine & Dárky):** AI asistent umí měnit celou aplikaci (včetně výměny cviku typu *„nechci bench“*), přidat modul *Dárkový radar z fotky* + odkazy na Heureku/Google Nákupy.
- **Sprint 4 (Backend & Automatizace):** `sw.js` + Cloudflare Worker pro 20:00 push notifikace, budík přes iOS Zkratky, Gmail OAuth a hlídání slev.