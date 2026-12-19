# Reguli Proiect - Extracție Date Imobiliare

Acest document conține reglementările oficiale și exhaustive pentru logica de detecție, regulile de clasificare a imaginilor și regulile de completare a câmpurilor formularului CRM din acest proiect.

> **📘 BIBLIA DE ARHITECTURĂ & COD (OBLIGATORIU):** Pentru orice modificare, funcționalitate nouă sau refactorizare (frontend Atomic Design, limite de mărime fișiere, lazy-loading resurse grele, paginare/cote Firestore, Copy-on-Write multi-tenant, securitate backend), consultă și respectă cu strictețe **`ARCHITECTURE_RULES.md`** din rădăcina proiectului.

---

## 🌎 Regulile Generale de Top-Level (Se aplică pentru TOATE Extragerile)

1. **Titlu și Descriere**: 
   - **Fără Numere de Stradă, Blocuri, Scări și Complex Rezidențial**: NICIODATĂ nu adăuga numărul de stradă, denumiri de complexe de blocuri/ansambluri rezidențiale, adrese poștale complete, numere de de bloc, scări, sau apartamente specifice, în titlu ori în descrierea generată (descrierea de marketing sau descrierea CRM). Folosește exclusiv zona/cartierul general.
   - **Titlu Identic și Coerent**: Titlul proprietății din câmpul de titlu dedicat (`crmData.descriere.titlu` sau `title`) trebuie să fie ABSOLUT IDENTIC cu cel afișat în corpul textului de descriere (în `crmData.descriere.continut` și `markdownMarketing`, situat după emojiul 🏡 sau 🏢, de sub linia ID). Folosește exact același algoritm/instrucțiuni pentru a genera titlul în ambele locuri. Structura: Tip imobil + număr camere/încăperi sau suprafață mp | Zonă | Pct. de interes | Pct forte imobil | Dotări | Parcare.
   - **Fără Comision 0%**: Elimină obligatoriu orice mențiune legată de comision zero (ex. "0% comision", "comision 0", "0 euro comision", "fără comisioane").
   - **Șablon Descriere Apartamente și Vile**: Atunci când generezi `descriere` > `descriere` (câmpul de conținut descriere CRM / marketing) pentru categorii de tip **Apartamente** sau **Case / Vile**, folosește cu sfințenie următorul șablon structural. Codul de ID din antet va rămâne gol dacă proprietatea nu are deja un ID atribuit, sau va include ID-ul existent din aplicație a acestei proprietăți (ex. P17246). Respectă cu sfințenie acest format și niciodată să nu te abați de la el.

     *Formatul Șablonului:*
     ```text
     📌 ID [ID_PROPRIETATE_AICI_SAU_GOL]
     🏡 [Titlul identic cu cel din campul de titlu al proprietății]

     [O singură propoziție scurtă tip teaser, de ex: 65 mp utili, balcon mare, parcare inclusă și mutare imediată.]
     [Un scurt paragraf descriptiv al imobilului, de ex: Apartament complet mobilat și utilat, situat în zona Nicolae Teclu, la aproximativ 10 minute de metrou.]

     ━━━━━━━━━━━━━━━━━━

     ⭐ AVANTAJE PRINCIPALE

     -[Compartimentare, ex: -decomandat] (TOATE elementele, de asemenea și compartimentarea, trebuie să înceapă obligatoriu cu dash-ul direct '-')
     -[avantaj_1]
     -[avantaj_2]
     ... (listă cu avantajele principale extrase cu dash prefixat direct, fără spațiu, de tip: -balcon 10 mp)

     ━━━━━━━━━━━━━━━━━━

     🛋️ DOTĂRI

     -[dotare_1]
     -[dotare_2]
     ... (listă cu dotările identificate cu dash prefixat direct, de tip: -centrală proprie)

     [Scurt comentariu de text / rezumat opțional referitor la organizarea fizică a spațiului, de ex: Spațiul este foarte bine organizat și oferă mult loc pentru depozitare comparativ cu majoritatea apartamentelor similare.]

     ━━━━━━━━━━━━━━━━━━

     📍 LOCAȚIE

     Acces rapid către:
     -[punct_interes_1]
     -[punct_interes_2]
     ... (listă puncte de interes / proximități cu dash prefixat direct, de tip: -metrou Nicolae Teclu)

     ━━━━━━━━━━━━━━━━━━

     💰 ÎNCHIRIERE (sau VÂNZARE în funcție de tipul tranzacției)

     [Preț] / lună (pentru Închiriere, ex: 599€ / lună) sau [Preț] (pentru Vânzare)
     [Garanție] (pentru Închiriere, ex: 1 lună garanție)
     Comision [Comision] (ex: Comision 50% + TVA)
     Disponibil imediat (sau disponibilitate detectată)

     ━━━━━━━━━━━━━━━━━━

     🤝 SUPORT ÎNCHIRIERE (sau SUPORT VÂNZARE)

     -consultanță dedicată din partea agenției brokr
     -asistență completă în întocmirea contractului și înregistrarea ANAF
     -posibilitate de vizionare rapidă și flexibilă

     📞 Pentru vizionare sau detalii suplimentare, contactează-ne telefonic.
     ```

    - **Șablon Descriere Birouri, Spații Magazine/Comerciale și Spații Industriale**: Atunci când generezi `descriere` > `descriere` pentru categorii de tip **Birouri**, **Spatii comerciale** (magazine) sau **Spatii industriale**, folosește cu sfințenie următorul șablon structural. Codul de ID din antet va rămâne gol dacă proprietatea nu are un ID sau va folosi ID-ul existent. **NOTĂ IMPORTANTĂ**: NICIODATĂ nu păstra parantezele rotunde sau pătrate atunci când generezi textul final în anunțuri - parantezele arată doar că există mai multe variante posibile sau mai multe exemple, din care tu, ca AI, trebuie să o alegi pe cea mai potrivită exclusiv pe baza proprietății date, eliminând complet parantezele.

      *Formatul Șablonului:*
      ```text
      📌 ID Proprietate: [ID_PROPRIETATE_AICI_SAU_GOL]
      🏢 [Nume_Sau_Titlu_Proprietate]

      Spațiu comercial pregătit pentru activitate, situat în [Zona_Accent, ex: Timpuri Noi], cu acces rapid, expunere bună și configurare eficientă pentru multiple tipuri de business.

      Potrivit pentru retail, showroom, office, clinică, beauty, servicii sau activități comerciale mixte.

      ━━━━━━━━━━━━━━━━━━

      ⭐ PUNCTE CHEIE

      - [Suprafata_Utila] mp utili
      - [Compartimentare / Structura, ex: open spaces și 2 cabinete]
      - vizibilitate comercială foarte bună
      - acces facil pentru clienți și aprovizionare
      - trafic zonal [Nivel_Trafic, ex: intens]
      - disponibil imediat
      - flexibil pentru multiple activități
      - poziționare strategică în zonă activă

      ━━━━━━━━━━━━━━━━━━

      🛠️ SPAȚIUL

      - [Număr_Compartimente / Camere] încăperi
      - [Număr_Băi] băi
      - etaj [Etaj] / [Total_Etaje_Clădire]
      - lift: [da sau nu, în funcție de datele proprietății, ex: da]
      - balcon / terasă: [da/nu sau detalii extra, ex: terasă 12 mp]
      - bucătărie: [detalii sau nespecificată]
      - mobilare: [detalii, ex: nemobilat, doar bucătăria utilată]

      Dotări și infrastructură:

      - [detalii climatizare, ex: centrală proprie și climatizare HVAC]
      - [curent trifazic, menționează-l doar dacă este prezent sau confirmat în text, altfel scoate rândul, ex: curent trifazic]
      - [internet de mare viteză sau elimină dacă nu e specificat]
      - [detalii securitate, ex: alarmă și supraveghere video sau doar alarmă, etc.]
      - [detalii ventilație, ex: sistem de ventilație]
      - [menționează rampă/lift marfă dacă există sau scoate rândul]
      - [detalii depozitare / curte / acces secundar, ex: acces separat marfă și spațiu depozitare]

      Spațiul permite organizare eficientă și adaptare rapidă pentru diferite tipuri de activitate.

      ━━━━━━━━━━━━━━━━━━

      📍 LOCAȚIE & ACCES

      Situat în [Zona_Accent, ex: Timpuri Noi], cu acces rapid către:

      - transport public
      - zone office & comerciale
      - artere principale
      - zone rezidențiale
      - trafic pietonal și auto

      Vad comercial: [Expunere, ex: excelentă sau pietonal intens]
      Trafic zonă: [Nivel_Trafic, ex: pietonal mediu și auto intens]

      ━━━━━━━━━━━━━━━━━━

      💼 POTRIVIT PENTRU

      - retail / showroom
      - clinică / cabinet
      - beauty / wellness
      - office / consultanță
      - horeca
      - servicii comerciale
      - activități mixte

      ━━━━━━━━━━━━━━━━━━

      💼 CONDIȚII ÎNCHIRIERE (sau CONDIȚII VÂNZARE)

      - chirie: [Preț_Chirie, ex: 1500 € / lună + TVA sau chirie scutită de TVA] / pentru Vânzare: - preț: [Preț]
      - garanție: [Garanție, ex: 2 luni] (dacă este închiriere)
      - disponibilitate: [imediată sau dată]
      - contract minim: [perioadă, ex: 12 luni sau nespecificat]
      - destinație acceptată: [ex: office / comercial / mixt]

      Condiții suplimentare:
      [perioadă grație / amenajare / contribuție owner sau se lasă gol / se elimină detalii dacă nu sunt menționate]

      ━━━━━━━━━━━━━━━━━━

      🤝 SUPORT ÎNCHIRIERE (sau SUPORT VÂNZARE)

      - consultanță dedicată din partea agenției brokr
      - suport negociere și contractare
      - analiză compatibilitate activitate
      - posibilitate de vizionare rapidă și flexibilă

      📞 Pentru vizionare sau detalii suplimentare, contactează-ne telefonic.
      ```

2. **Opțiuni Dropdown/Select**: NICIODATĂ nu inventa sau nu introduce valori care nu sunt standard în schema sau în opțiunile definite de cod. Dacă nicio valoare standard nu se potrivește, selectează opțiunea goală `""`.
3. **Calcule Automate de Suprafață**:
   - **Suprafață Construită**: Pentru categoriile "Apartamente" și "Case / Vile", suprafața construită se calculează automat ca exact `Suprafață utilă * 1.2`. Pentru alte categorii (comerciale, birouri, etc.), se folosește multiplicatorul `1.1`.
   - **Suprafață Utilă Totală**: Se calculează automat ca `Suprafață utilă + Suprafață balcoane + Suprafață terase` (dacă sunt prezente/menționate).
4. **Cerințe Imagini**: Se vor extrage exclusiv fotografiile originale de înaltă rezoluție. Ignoră sau filtrează logo-urile, iconițele, thumbnail-urile mici sau imaginile pur textuale.
5. **Deduplicare Vizuală**: Identifică imaginile duplicat (aceeași scenă vizualizată din același unghi) și păstrează exclusiv versiunea de rezoluție maximă.
6. **Extragere Număr de Telefon OLX (Click-to-Reveal)**:
   - Pe paginile de anunț OLX (`olx.ro`), numărul de telefon al vânzătorului este inițial **mascat** în următorul buton HTML:
     ```html
     <button data-cy="ad-contact-phone" data-testid="ad-contact-phone" class="css-1o4b4d" data-nx-name="Button" data-nx-legacy="true" type="button" data-button-variant="secondary" data-button-background="default"><span class="n-button-text-wrapper"><span>Suna vanzatorul</span></span></button>
     ```
   - Pentru a obține numărul real de telefon, scraper-ul/crawler-ul **TREBUIE**:
     1. Să identifice butonul `button[data-cy="ad-contact-phone"]` / `button[data-testid="ad-contact-phone"]` (eliminând eventualul banner de cookie-uri dacă blochează interacțiunea).
     2. Să facă **click** pe acest buton astfel încât textul inițial `"Suna vanzatorul"` să fie înlocuit cu numărul real de telefon.
     3. Să aștepte înlocuirea textului din buton (sau din `.n-button-text-wrapper` / link-ul `tel:` generat / răspunsul XHR `/api/v1/offers/{id}/limited-phones/` ori `/phones/`) și să **copieze noul text apărut**.
     4. Să nu salveze niciodată texte mascate/placeholder precum `"Suna vanzatorul"`, `"Sună vânzătorul"`, `"Arată numărul"` sau `"xxx"` drept număr de telefon.

---

## 📑 Clasificarea Câmpurilor Formularului în funcție de Structura UI

### 🧱 1. Accordion / Găleată: Caracteristici

#### A. Secțiunea: Suprafețe
* **Balcoane (`caracteristici.suprafete.balcoane`) & Terase (`caracteristici.suprafete.terase`)**:
  - Se completează DOAR dacă sunt menționate explicit în textul sau în URL-ul proprietății.
  - Dacă se menționează doar un simplu număr de balcoane (de ex. "1 balcon") sau o valoare singulară, completează exclusiv câmpul de **Balcoane**, NIMIC în câmpul de **Terase**.
  - Se completează ambele câmpuriDOAR dacă sunt menționate distinct, separat și ca spații individualizate în textul proprietății.

#### B. Secțiunea: Clădire
* **Stadiu Construcție (`caracteristici.alteDetalii.stadiuConstructie`)**:
  - Valoarea implicită este **"Finalizata"** în cazul în care nu se specifică alt stadiu în mod explicit în text sau URL-ul proprietății.
* **Tip Imobil (`caracteristici.alteDetalii.tipImobil`)**:
  - Prima opțiune predefinită în listă este **"Bloc"** (urmată de "Casa/Vila", "Bloc garsoniere", "Bloc Mixt").
* **Sistem Încălzire (`utilitati.sistemIncalzire`)**:
  - Pentru apartamente, bifează obligatoriu **Termoficare**, **Centrala proprie** sau **Centrala imobil** (cel puțin una) pe baza descrierii sau imaginilor:
    - **Centrala proprie**: Bifează dacă vezi o centrală de apartament (cutie metalică pe perete de obicei plasată în bucătărie sau în baie) sau dacă este descrisă ca "centrală proprie".
    - **Centrala imobil**: Bifează dacă scrie explicit "centrală de bloc" sau "centrală de imobil".
    - **Termoficare**: Bifează dacă se specifică termoficare/sistem centralizat sau dacă în imagini/text apar repartitoare sau contoare speciale aplicate pe calorifere.

---

### 💧 2. Accordion / Găleată: Utilități

#### A. Secțiunea: General
* **Cabluri / Internet**:
  - Opțiunea **"Acces internet"** și toate derivațiile sale (precum "Cablu", "Fibra optica", "Wireless", "Dial-up") au fost **ELIMINATE COMPLET** din baza de date și din UI. Nu le selecta și nu le extrage niciodată în general.
* **Utilități Standard (Curent, Apă, Canalizare, Gaz etc.)**:
  - Bifează exclusiv ceea ce este dovedit explicit prin text sau evidențiat în imagini. Nu presupune fără mențiune.

#### B. Secțiunea: Climatizare
* **Aer Condiționat**:
  - Bifează opțiunea doar dacă detectezi vizual un aparat de aer condiționat montat pe perete în fotografii sau dacă este menționat în descriere.

---

### 🎨 3. Accordion / Găleată: Finisaje

#### A. Secțiunea: Pereți
* **Vopsea Lavabilă**:
  - Dacă pereții sunt simpli, zugrăviți într-o culoare solidă sau albă în fotografii, se bifează automat opțiunea **"Vopsea lavabila"**.
* **Faianță**:
  - Se bifează pentru bucătărie și băi dacă în descriere sau în poze apar plăci ceramice specifice (faiantă).

#### B. Secțiunea: Podele
* **Parchet / Gresie / Marmură**:
  - Bifează materialele identificate vizual: de ex. parchet în camere, gresie/marmură în holuri, bucătării și băi.

#### C. Secțiunea: Ușă Intrare & Uși Interior
* **Ușă Intrare**:
  - Detetează materialul ușii principale (de regulă "Metal" dacă are textură specifică de metal/antiefractie sau "Lemn" / "PVC").
* **Uși Interior**:
  - Bifează tipul/materialul dedus din imagini sau din descriere (Lemn, Celulare, Sticla etc.).

#### D. Secțiunea: Jaluzele & Rulouri & Izolații
* Bifează opțiunile corespunzătoare doar dacă sunt clar evidențiate în descriere sau vizibile la ferestre (ex: jaluzele orizontale/verticale, rulouri exterioare de aluminiu, izolație exterioară/interior).

---

### 🔌 4. Accordion / Găleată: Dotări

#### A. Secțiunea: Mobilat
* Setează stadiul corect pe baza imaginilor din camere și living: "Complet", "Partial", "Nemobilat", "Lux", "Modern".

#### B. Secțiunea: Bucătărie
* **Mobilata**:
  - Bifează dacă din descriere sau din poze reiese clar prezența corpurilor de mobilier în bucătărie (corpuri suspendate, blat de lucru, dulapuri).
* **Utilata**:
  - Bifează împreună cu dotările relevante dacă în poze sau în text apar electrocasnice funcționale (cuptor, plită, aragaz, frigider, hota sau cuptor cu microunde).

#### C. Secțiunea: Contorizare
* **Apometre**: Bifează dacă proprietatea are alimentare cu apă curentă (apă caldă/rece demonstrată).
* **Contor gaz**: Bifează dacă este prezent gazul / branșamentul de gaz.
* **Contor curent electric**: Bifează dacă proprietatea este racordată la energie electrică.
* **Contor caldura**: Bifează dacă apare termenul "termoficare" în descriere, sau dacă vezi contoare ori repartitoare aplicate pe calorifere în text/imagini.

#### D. Secțiunea: Electrocasnice
* Bifează precis dotările electrocasnice observate exclusiv vizual în fotografii sau demonstrate în text: Mașină de spălat rufe, Frigider, Aragaz, Mașină de spălat vase, TV, Microunde, Plită, Hotă, Încălzitor cafea etc.

#### E. Secțiunea: Priveliște
* **Panoramica**:
  - Se bifează DOAR dacă în descrierea textuală sau în poze se demonstrează că proprietatea oferă vizibilitate largă, deschisă pe cel puțin 3 laturi/puncte cardinale diferite.
* **Lac**:
  - Se bifează dacă un lac, râu sau corp de apă important este menționat direct în descriere sau se vede clar din ferestre/balcon în poze.
* **Spre oras**:
  - Această opțiune este extrem de des bifează adesea (aproape întotdeauna), deoarece ferestrele apartamentelor din orașe oferă în mod implicit vedere directă către peisajul urban.
* **Alte priveliști**: Bifează doar dacă sunt confirmate clar (ex. Pădure, munte, parc).

---

### 💰 5. Accordion / Găleată: Preț

#### A. Secțiunea: Detalii Preț
* **Avans (`pret.detalii.avans`)**:
  - Se completează pe baza informațiilor găsite despre proprietate la URL.
  - Dacă se specifică o formă de plată în avans exprimată în luni, cum ar fi **"1 lună avans"**, **"avans 1 lună"**, **"avans o lună"** sau similar, se calculează automat valoarea reprezentând `Număr de luni * Preț lunar chirie` și se completează acea sumă numerică finală (ex: chirie de 500€ per lună cu 1 lună avans => 500, sau cu 2 luni avans => 1000).
  - Dacă se menționează direct o sumă specifică de bani fixă pentru avans în loc de număr de luni (ex: "avans 450 euro"), se completează direct acea valoare numerică.
* **Garanție (`pret.detalii.garantie`)**:
  - Se completează pe baza informațiilor de garanție / depozit identificate la URL.
  - Dacă se menționează o garanție exprimată în luni, cum ar fi **"1 lună garanție"**, **"garanție 1 lună"**, **"depozit 1 lună"**, **"o lună garanție"** sau similar, se calculează automat valoarea reprezentând `Număr de luni * Preț lunar chirie` și se completează acea sumă numerică (ex: chirie de 500€ per lună cu 1 lună garanție => 500).
  - Dacă se specifică direct o sumă fixă de bani pentru garanție / depozit (ex: "garanție/depozit 1000 euro"), se completează direct acea valoare numerică.

---

## 📸 Categorisire Imagini (Reguli Vizuale)

Când asociezi imaginile pe categorii în JSON, aplică riguros următoarele criterii de design:

* **Living**: 
  - *Identificare*: Canapele, fotolii, masă de cafea, televizor montat pe perete sau pe un corp de mobilă specific.
  - *Excepție*: Dacă proprietatea este de tip **Studio / Garsonieră**, prezența unui pat în camera principală clasifică imaginea tot ca **Living** (deoarece acea unică încăpere servește drept spațiu principal de zi).
* **Dormitor**: 
  - *Identificare*: Pat matrimonial/single, noptiere, dressing sau șifonier.
  - *Filtrare*: Se folosește aceasă categorie DOAR dacă proprietatea **NU** este de tip studio/garsonieră (cum s-a menționat în excepția de mai sus).
* **Bucătărie**: 
  - *Identificare*: Blat de lucru, dulapuri suspendate pentru vase, chiuvetă din inox, electrocasnice încorporate sau libere (aragaz, plită, cuptor, frigider, etc.).
* **Baie**: 
  - *Identificare*: Vas de toaletă (WC), bideu, cadă sau cabină de duș, oglindă, gresie și faianță specifice băii, geam mic de aerisire.
* **Alte Spații**: 
  - *Identificare*: Holuri de acces, exteriorul clădirii/blocului, curte, grădină exterioară, balcon, garaj, parcare, planuri/schițe tehnice, vederi panoramice din exterior.

---

## 🎨 Specificații Interfață / UI (Prezentarea Datelor)

- **Download Individual**: Fiecare imagine din tabelele din UI suportă buton dedicat de descărcare.
- **Download Colectiv**: Buton special plasat pe rândul categoriei dă posibilitatea de a descărca simultan toate imaginile din categoria respectivă (ex. Living, Bucătărie etc.).
- **Redimensionare**: Imaginile din tabele sunt setate vizual la o dimensiune fixă reprezentând aproximativ **20%** din lățimea tabelului pentru o lectură comodă.
- **Interactivitate**: La un simplu click pe oricare imagine, aceasta se deschide automat într-un tab nou de browser în formatul ei original.

---

## 🏷️ Versionare Software (Option B — 3 Niveluri + Inputs)

- **Format afișat**: `X.Y.ZZZ / inputs` și data/ora reală de build (`DD.MM.YYYY, HH:mm`), citite exclusiv din `version.json` (fără `localStorage`).
- **Cele 3 niveluri**:
  - **`X` (Major)**: lansări majore / milestone-uri de produs (`npm run version:major -- --note "..."`).
  - **`Y` (Minor / Feature)**: funcționalități sau module noi (`npm run version:minor -- --note "..."`), sau promovare automată când se adaugă ≥ 3 fișiere noi cu ≥ 40 puncte, ori la depășirea `999` în `ZZZ`.
  - **`ZZZ` (Puncte modificări, `000`–`999`)**: calculat automat și obiectiv la `npm run build` de `scripts/update-version.mjs` pe baza fișierelor și blocurilor de 10 linii modificate față de `.version-snapshot.json`.
- **REGULĂ OBLIGATORIE — Tipuri standardizate de actualizare (`updateType`) în jurnalul de versiuni**:
  - Fiecare intrare din istoricul versiunilor (`version.json` / `--type <tip>`) **TREBUIE** etichetată exclusiv cu unul dintre cele 8 tipuri:
    - `query` — exclusiv întrebări/răspunsuri fără modificări de cod
    - `bug` — corectare eroare/bug
    - `upgrade` — transformarea unei funcționalități existente într-o versiune mai complexă/avansată
    - `modification` — modificare/ajustare a unei funcționalități sau UI existent
    - `addition` — adăugare funcționalitate/element nou
    - `removal` — eliminare funcționalitate/element
    - `documentation` — actualizare documentație/reguli
    - `mixed` — când se aplică cel puțin două dintre tipurile de mai sus în același prompt
- **REGULĂ OBLIGATORIE — Contor `/ inputs` la FIECARE prompt/input al utilizatorului**:
  - Contorul `aiInputsCount` reprezintă numărul total de prompt-uri/input-uri de la începutul proiectului și **TREBUIE incrementat cu `+1` la FIECARE input nou al utilizatorului** (exact o singură dată per turn).
  - **Turn-uri cu modificări de cod**: rulează `node scripts/update-version.mjs --type <tip> --note "Rezumat scurt"` (sau cu `--minor` / `--major` când este cazul) înainte de build. Rebuild-urile ulterioare fără modificări din același turn nu dublează contorul.
  - **Turn-uri fără modificări de cod** (întrebări, explicații, modificări doar în documentație/reguli): rulează obligatoriu `node scripts/update-version.mjs --input --type query --note "Rezumat scurt"` (sau `--type documentation`) înainte de răspunsul final, astfel încât `aiInputsCount` să crească cu `+1` fără a modifica fals `X.Y.ZZZ`.
  - **Sincronizare manuală contor istoric** (dacă utilizatorul furnizează un număr exact din istoricul de chat): rulează `npm run version:set-inputs -- <număr>`.

---

## 🧹 CLEANING / CLEANING ROUTINE (Autonomous Nightly Maintenance & Optimization Protocol)

> **MANDATORY TRIGGER RULE**: Whenever the user asks to "clean up the app", run "cleaning" / "cleaning routine", or anything similar, **DO NOT execute immediately**. First **ASK the user** whether to apply this CLEANING process **completely (all 10 phases)**, **only one or selected phases/sections**, or **none at all** (and wait for specific instructions).

### Global Architecture & Domain Protection Rules (WHAT NOT TO DO)
1. **NEVER Alter Domain Business Logic or Romanian Copy:** Strictly preserve all rules in the sections above—including Romanian listing templates (`📌 ID`, `🏡`, `🏢`), Romanian dropdown values (`"Finalizata"`, `"Bloc"`, `"Centrala proprie"`, `"Vopsea lavabila"`, etc.), CRM schema keys (`crmData.descriere.*`, `caracteristici.*`, `utilitati.*`, `pret.*`), and OLX phone extraction selectors (`button[data-cy="ad-contact-phone"]`).
2. **NEVER Translate Romanian UI Labels or Constants:** Enforce English-only naming strictly for **file names, folder names, TypeScript variables/functions/types, and code comments**.
3. **NEVER Remove Architectural Prefixes:** Read `docs/design/doc_naming-conventions.md`, `docs/architecture/doc_architecture-overview.md`, and `security_spec.md` before renaming anything. Keep all prefixes intact (`atm_`, `mol_`, `org_`, `tpl_`, `cmp_`, `pg_` in `src/ui/`, `rtr_`, `mw_`, `sec_` in `server/`, `pkg_` in `packages/`, `tst_` in `tests/`, `doc_` in `docs/`).
4. **NEVER Break Multi-Tenant Isolation:** Never alter `/tenants/{tenantId}/...` Firestore paths, verified tenant claims, or `firestore.rules` unless all tenant isolation tests pass.
5. **NEVER Commit Directly to `main`:** Always create or checkout branch `chore/nightly-agent-maintenance`.
6. **NEVER Skip Verification Gates:** After EVERY phase, run `npm run lint`, `npm run build`, and `npm test`. Do NOT advance to the next phase if any check fails.
7. **Token Budget & Resume Log:** Work incrementally per phase. Before reaching `max_total_tokens`, finish the current file cleanly, commit with `[Phase X]`, and log exact progress plus the next resume point in `AGENT_LOG.md`.

### Phase 1: Baseline, Secrets & Dependency Audit (Priority 1)
1. Run `npm run lint`, `npm run build`, and `npm test` to confirm a clean baseline.
2. Scan for leaked secrets, hardcoded Firebase/Gemini keys, or unignored `.env` files.
3. Check `package.json` for unused dependencies and flag critical vulnerabilities without breaking `local-node-domexception` or lockfiles.
4. Commit: `[Phase 1] Verified baseline and completed security/dependency audit`.

### Phase 2: Bug Fixes & Defensive Error Handling (Priority 2)
1. Audit `src/`, `server/`, and `ai/` for runtime bugs, unhandled async rejections, race conditions, null/undefined dereferences, and edge cases in property extraction or area calculations (`* 1.2` / `* 1.1`).
2. Add defensive error handling and timeouts to Express routers (`rtr_*`), middleware (`mw_*`), Puppeteer OLX scrapers, and Gemini pipelines.
3. Add or update tests (`tst_*`) for every resolved bug.
4. Commit: `[Phase 2] Fixed runtime bugs and strengthened error handling`.

### Phase 3: English-Only File, Folder & Code Identifier Consistency (Priority 3)
1. Scan `src/`, `server/`, `ai/`, `lib/`, `packages/`, `config/`, and `scripts/` for Romanian words, typos, or unclear abbreviations in **file names, folder names, and internal function/variable names** (excluding preserved CRM schema field names and Romanian UI strings).
2. Rename them to clear, descriptive English words while **preserving all required `doc_naming-conventions.md` prefixes** (`atm_`, `mol_`, `org_`, `tpl_`, `rtr_`, `mw_`, `sec_`, `pkg_`, `tst_`).
3. Update all import paths and test references across the repository.
4. Commit: `[Phase 3] Standardized file, folder, and internal identifier names to English`.

### Phase 4: Atomic Design Hierarchy Enforcement (Priority 4)
1. Audit `src/ui/` and preserved CRM modules in `src/` to ensure UI components strictly follow the `atm_` -> `mol_` -> `org_` -> `tpl_` -> `pg_` hierarchy driven by `design/tokens/`.
2. Enforce strict downward imports (`atm_` components must never import `mol_` or `org_`).
3. Migrate any misplaced UI components into their proper `src/ui/` Atomic tier and update all imports.
4. Commit: `[Phase 4] Enforced Atomic Design hierarchy and token usage in src/ui/`.

### Phase 5: Dead-Code Removal & Deduplication (Priority 5)
1. Delete unreachable code, unused exports, commented-out blocks, and leftover duplicate files from Phases 3–4.
2. Consolidate repeated helpers into shared modules (`lib/` or `packages/pkg_*`).
3. Commit: `[Phase 5] Removed dead code and consolidated duplicate utilities`.

### Phase 6: Runtime Speed & Latency Optimization (Priority 6)
1. **Algorithmic & Loop Speed:** Replace O(n^2) nested loops with O(n) `Map`/`Set` lookups; eliminate blocking synchronous work on hot paths.
2. **Firestore, Portal & Gemini Latency:** Fix N+1 Firestore query patterns, batch independent async calls with `Promise.all`, and optimize AI/portal pipeline latency while respecting quota governance.
3. **React 19 Render Speed:** Eliminate unnecessary re-renders, stabilize props/callbacks, and optimize large property/CRM table rendering.
4. Commit: `[Phase 6] Optimized execution speed, query batching, and UI render latency`.

### Phase 7: Memory, CPU & Resource Usage Optimization (Priority 7)
1. **Heavy Media & Browser Worker Hygiene:** Audit `puppeteer`, `sharp`, `jimp`, `pdf-lib`, ImageMagick watermark removal, and `ws` (WebSocket) handlers in `server/` to ensure browser pages, image buffers, streams, and sockets always close in `try/finally` blocks.
2. **Frontend Memory & CPU:** Ensure every `useEffect` listener, timer, Google Maps instance (`@vis.gl/react-google-maps` / `@react-google-maps/api`), and subscription cleans up properly; debounce search/map pan handlers.
3. Commit: `[Phase 7] Optimized memory lifecycle, media/Puppeteer cleanup, and CPU load`.

### Phase 8: Bundle Size, Asset & Network Optimization (Priority 8)
1. **Bundle & Map Library Audit:** Check for duplicate Google Maps wrappers (`@react-google-maps/api` vs `@vis.gl/react-google-maps`) or heavy full-package imports (`lucide-react`, `date-fns`) and optimize tree-shaking/lazy-loading for route pages (`pg_*`).
2. **Network Payloads:** Ensure Firestore queries use slim projections and pagination where appropriate.
3. Commit: `[Phase 8] Reduced frontend bundle size and network payload overhead`.

### Phase 9: Strict Linting, Type Safety & Accessibility (Priority 9)
1. Resolve all `tsc --noEmit` (`npm run lint`) and `eslint.config.js` issues; replace loose `any` types with shared contracts in `packages/`.
2. Ensure interactive `atm_` and `mol_` components use semantic HTML, keyboard navigation, and valid ARIA attributes.
3. Commit: `[Phase 9] Enforced strict TypeScript, ESLint, and accessibility standards`.

### Phase 10: English Code Comments & Documentation (Priority 10)
1. Add concise English JSDoc/TSDoc comments to exported functions, hooks, server routers, and complex algorithms (such as image watermark removal, OLX phone reveal, and AI extraction pipelines) explaining *why* decisions were made.
2. Update `README.md` and `docs/` if any folder paths changed, and write a full summary of completed phases and metrics in `AGENT_LOG.md`.
3. Commit: `[Phase 10] Added English code comments and updated documentation`.

---

## 🔮 Integrări Viitoare Planificate (Scraping)

- **imobiliare.ro (Apify Scraper API)**: Metodă de scraping dorită pentru integrare viitoare pentru anunțurile de pe `imobiliare.ro`:
  - `https://apify.com/unfenced-group/imobiliare-ro-scraper/api`



