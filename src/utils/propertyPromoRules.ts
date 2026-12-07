import type { CRMData } from "../services/geminiService";

export interface PromoRuleContext {
  fullCRMData: CRMData;
  hasKeywords: (words: string[]) => boolean;
  zonaStr: string;
  orasStr: string;
  sUtila?: string;
  sTeren?: string;
  sBalcoane?: string;
  sTerase?: string;
  sComp?: string;
  sAn?: string;
  sEtaj?: string;
  sOrientare?: string;
  sCamere?: string;
  sInaltime?: string;
  sParcari?: string;
}

interface KeywordRule {
  keywords: string[];
  text: string;
}

function applyKeywordRules(
  target: string[],
  rules: KeywordRule[],
  hasKeywords: (words: string[]) => boolean,
  maxItems = 5
): void {
  for (const rule of rules) {
    if (target.length >= maxItems) break;
    if (hasKeywords(rule.keywords)) {
      target.push(rule.text);
    }
  }
}

const APARTMENT_ADVANTAGE_RULES: KeywordRule[] = [
  { keywords: ["naveta", "timp redus", "acces rapid centru", "conectat facil", "aproape de centru", "apropiere birouri", "zona office", "minute de centru"], text: "Navetă scurtă și timp redus considerabil în trafic" },
  { keywords: ["confort", "confortabil", "stil de viata", "premium", "zona linistita si curata", "relaxare", "high class"], text: "Nivel ridicat de confort pentru un stil de viață select" },
  { keywords: ["facturi", "intretinere mica", "cheltuieli mici", "cheltuieli minime", "centrala proprie", "eficient energetic", "clasa a", "facturi reduse"], text: "Cheltuieli lunare optimizate și întreținere redusă" },
  { keywords: ["paza", "supraveghere", "securizat", "video", "interfon", "cartier sigur", "bariera", "alarm", "pazit"], text: "Siguranță sporită cu supraveghere integrată" },
  { keywords: ["modern", "nou", "design", "tehnologie", "smart", "utilat ultramodern", "contemporan"], text: "Experiență imobiliară adaptată tehnologiilor actuale" },
  { keywords: ["prestigiu", "select", "lux", "premium", "deosebit", "reprezentativ", "zona de top", "premium area", "exclusiv"], text: "Amplasare prestigioasă într-o zonă reputată" },
  { keywords: ["investitie", "potential", "chirie", "randament", "randament investitional", "sigur", "apreciere in timp"], text: "Investiție sigură cu randament excelent pe termen lung" },
];

const HOUSE_CHAR_RULES: KeywordRule[] = [
  { keywords: ["curte", "gradina", "mp curte", "teren spatios", "curte proprie"], text: "Teren privat spațios cu o curte proprie excelentă" },
  { keywords: ["bca", "porotherm", "caramida", "beton b350", "structura solida", "calitate constructie", "structura beton", "materiale premium", "izolatie vata"], text: "Materiale de zidărie din cărămidă și structură solidă din beton" },
  { keywords: ["gaz", "canalizare", "apa curenta", "fosa septica", "put proprie", "gaze", "toate utilitatile", "retea apa"], text: "Branșamente de utilități complet finalizate în rețea" },
  { keywords: ["cartier rezidential", "vecini selecti", "vecini de calitate", "zona linistita", "comunitate", "constructii noi", "case noi"], text: "Amplasare liniștită într-o comunitate discretă" },
  { keywords: ["intimitate", "fara vecini directi", "zona ferita", "curte intima", "gard inalt", "discretie", "intimitate sporita"], text: "Grad excepțional de intimitate și liniște cotidiană" },
  { keywords: ["garaj", "parcare curte", "locuri parcare", "parcare proprie", "multiple masini"], text: "Locuri sigure de parcare în curtea interioară" },
];

const HOUSE_ADVANTAGE_RULES: KeywordRule[] = [
  { keywords: ["spatios", "libertate", "intimitate", "fara vecini comuni", "camere generoase", "aerisit"], text: "Extrem de mult spațiu disponibil într-o atmosferă intimă" },
  { keywords: ["liniste", "zona linistita", "aer curat", "calm", "natura", "ferit de zgomot", "zgomot urban", "relaxare"], text: "Oază caldă de liniște cu aer curat fără zgomot urban" },
  { keywords: ["terasa", "gratar", "piscina", "loc de joaca", "gradina amenajata", "foisor", "barbeque", "curte libera"], text: "Grădină liberă ideală pentru petrecerea timpului afară" },
  { keywords: ["familie", "copii", "animale", "family lifestyle", "crestere copii", "liniste familie"], text: "Mediu ideal adaptat pentru nevoile unei familii active" },
  { keywords: ["siguranta copii", "complex inchis", "fara trafic intens", "curte securizata", "siguranta"], text: "Curte securizată ce aduce liniște deplină pentru copii" },
  { keywords: ["lux", "premium", "exclusivist", "vile exclusiviste", "proiect unic", "arhitectura deosebita"], text: "O adresă unică și o prezență arhitecturală deosebită" },
  { keywords: ["birou", "work from home", "remote", "lucru de acasa", "mansarda locuibila", "bioru individual"], text: "Camere potrivite pentru configurarea unui workspace profesionist" },
];

const COMMERCIAL_ADVANTAGE_RULES: KeywordRule[] = [
  { keywords: ["branding", "vizibilitate", "brand awareness", "atragere clienti", "atrage priviri", "vad bun"], text: "Oportunități sporite de promovare a mărcii" },
  { keywords: ["vanzari", "profit", "profitabil", "vad format", "baza clienti"], text: "Vad optim ce ridică natural volumul vânzărilor" },
  { keywords: ["firma luminoasa", "caseta luminoasa", "vizibil de la distanta", "panou publicitar"], text: "Posibilitate facilă de amplasare a semnalisticii luminoase" },
  { keywords: ["transport", "metrou in fata", "parcare clienti", "acces facil cli"], text: "Conexiune perfectă cu stațiile de transport public" },
  { keywords: ["sediu reprezentativ", "imagine corporativa", "cladire cladire reprezentativa", "lider de piata"], text: "Sediu potrivit pentru consolidarea poziției în business" },
  { keywords: ["investitie stabila", "valoare in timp", "zona de viitor", "rezistent la recesiune"], text: "Stabilitate ridicată a valorii spațiului în piață" },
  { keywords: ["acces personal", "acces angajati", "aproape de metrou", "angajati facil"], text: "Acces simplu și comod pentru colectivul de angajați" },
  { keywords: ["gata de functionare", "autorizat", "avize", "isus", "fara reparatii", "renovat complet"], text: "Spațiu gata de predare fără reparații necesare" },
  { keywords: ["posibilitate extindere", "etaje superioare", "lot alaturat", "spatii modulabile"], text: "Structură adaptabilă în cazul unei expansiuni viitoare" },
  { keywords: ["profitabilitate", "randament maxim", "profit garantat", "profitabilitate sporita"], text: "Randament comercial maximizat grație poziției favorabile" },
];

const WAREHOUSE_ADVANTAGE_RULES: KeywordRule[] = [
  { keywords: ["logistica", "timp optim", "livrari rapide", "operatiuni rapide", "flux operativ", "distributie eficienta"], text: "Flux crescut de logistică cu rulaj operativ ridicat" },
  { keywords: ["economie transport", "aproape de clienti", "hub logistic", "reduceri transport", "pozitie centrata"], text: "Optimizare logistică remarcabilă a rețelei de transport" },
  { keywords: ["rampe rapide", "incarcare usoara", "cozi rampe", "stivuitoare", "fast loading"], text: "Operațiuni simple de descărcare grație rampelor rapide" },
  { keywords: ["optimizare", "eficienta sporita", "productivitate", "automatizare"], text: "Productivitate ridicată a personalului" },
  { keywords: ["extindere", "depozitarea pe inaltime", "scala", "modulare"], text: "Posibilitate excelentă de configurare modulară a rafturilor" },
  { keywords: ["conditii optime", "temperatura controlata", "fara infiltrati", "umiditate", "securitate deplina"], text: "Condiții optime garantate de temperatură și depozitare" },
  { keywords: ["furnizori", "curieri", "acces furnizori", "punct receptie"], text: "Acces optimizat pentru camioanele furnizorilor externi" },
  { keywords: ["timp inactivitate", "blocaje curte", "downtime"], text: "Fluență totală ce evită timpii morți la descărcare" },
  { keywords: ["paletizare", "sortari facile", "rafturi organizate", "inventory", "FIFO", "LIFO"], text: "Sistem constructiv ideal pentru o gestiune exactă a mărfii" },
  { keywords: ["destinatie multipla", "flexibilitat exploatare", "spatiu polivalent", "multiactivitate"], text: "Utilizare deosebit de versatilă potrivită multor segmente" },
];

const INDUSTRIAL_ADVANTAGE_RULES: KeywordRule[] = [
  { keywords: ["operatiuni", "flux continuu", "eficientizat", "optimizare productie", "productivitate"], text: "Ușurință totală în optimizarea proceselor zilnice" },
  { keywords: ["flux logistic", "tranzit material", "stocare rapida", "incarcari directe"], text: "Organizare superioară a proceselor interne" },
  { keywords: ["costuri reduse", "consum redus", "eficient energetic", "economii productie"], text: "Costuri optimizate consistent" },
  { keywords: ["scalabilitate", "afacere industriala", "dezvoltare", "mărire linii"], text: "Flexibilitate mare la modificări dinamice în producție" },
  { keywords: ["autostrada", "centura", "cale ferata", "coridor", "drum fast"], text: "Conexiuni facile cu toate rutele de transit ale țării" },
  { keywords: ["crestere capacitate", "linie fabricatie", "asamblare intensiva", "productie crescuta"], text: "Structură ideală adaptată utilajelor de mare tonaj" },
  { keywords: ["stabilitate", "siguranta utilaje", "investitie sigura", "proprietari"], text: "Siguranță maximă și durabilitate deplină în activitate" },
  { keywords: ["recrutare facila", "bazin forta de munca", "apropiere localitate", "muncitori"], text: "Bazin propice pentru atragerea forței de muncă în zonă" },
  { keywords: ["utilitare moderne", "productivitate maxima", "fara timpi morti"], text: "Nivel ridicat de operare ce evită blocajele logistice" },
  { keywords: ["investitie de top", "apreciere valoare", "valoare asamblare", "randament exceptional"], text: "Activ imobiliar cu remarcabilă rezistență și valoare durabilă" },
];

export function populateApartmentPromoPoints(
  ctx: PromoRuleContext,
  promoCaracteristici: string[],
  promoAvantaje: string[]
): void {
  const { fullCRMData, hasKeywords, zonaStr, sUtila, sBalcoane, sTerase, sCamere, sEtaj, sAn, sComp, sParcari, sOrientare } = ctx;

  if (sUtila && Number(sUtila) > 0) promoCaracteristici.push(`Suprafață utilă: ${sUtila} mp`);
  if (sBalcoane && Number(sBalcoane) > 0) promoCaracteristici.push(`Suprafață balcon: ${sBalcoane} mp`);
  else if (sTerase && Number(sTerase) > 0) promoCaracteristici.push(`Suprafață terasă: ${sTerase} mp`);
  if (sCamere) promoCaracteristici.push(`Compartimentat în ${sCamere} camere`);
  if (hasKeywords(["izolat", "izolatie", "anvelopat", "vata minerala", "clasa energetica a", "centrala bloc", "geamuri tripan"])) {
    promoCaracteristici.push("Clădire cu scut termic superior (izolație termică)");
  } else {
    promoCaracteristici.push("Scut termic excelent: eficient energetic");
  }
  if (sEtaj && promoCaracteristici.length < 5) promoCaracteristici.push(`Poziționat confortabil: etaj ${sEtaj}`);
  if (zonaStr && promoCaracteristici.length < 5) promoCaracteristici.push(`Locație excelentă în zona ${zonaStr}`);
  if (promoCaracteristici.length < 5) {
    const isMetro =
      hasKeywords(["metrou", "metro", "statie de metrou", "m1", "m2", "m3", "m4", "minute metrou"]) ||
      Boolean(fullCRMData.detaliiGenerale?.localizare?.imprejurimi?.includes("Metrou"));
    if (isMetro) promoCaracteristici.push("Acces rapid și conexiune facilă la metrou");
  }
  if (promoCaracteristici.length < 5) {
    if (sAn) promoCaracteristici.push(`Construcție trainică finalizată în ${sAn}`);
    else if (hasKeywords(["bloc nou", "constructie noua", "fara risc", "seismic", "clasa de risc"])) {
      promoCaracteristici.push("Clădire nouă sigură fără risc seismic");
    }
  }
  if (promoCaracteristici.length < 5) {
    if (sComp && sComp.toLowerCase() === "decomandat") promoCaracteristici.push("Compartimentare decomandată ideal distribuită");
    else if (sComp) promoCaracteristici.push(`Compartimentare de tip ${sComp.toLowerCase()}`);
    else if (hasKeywords(["decomandat", "decomandata", "compartimentare eficienta", "compartimentat ergonomic"])) {
      promoCaracteristici.push("Compartimentare deosebit de bine organizată");
    }
  }
  if (promoCaracteristici.length < 5 && hasKeywords(["calitate/pret", "investitie", "excelent raport", "raport excelent", "pret avantajos", "pret de exceptie", "pret atractiv", "chirie competitiva"])) {
    promoCaracteristici.push("Raport optim între calitate și preț pe piață");
  }
  if (promoCaracteristici.length < 5) {
    if (sParcari && Number(sParcari) > 0) promoCaracteristici.push("Locuri de parcare disponibile în incintă");
    else if (hasKeywords(["parcare", "loc parcare", "locuri parcare", "loc de parcare", "garaj"])) {
      promoCaracteristici.push("Loc de parcare asigurat pentru viitorul locatar");
    }
  }
  if (promoCaracteristici.length < 5 && hasKeywords(["izolat termic", "anvelopat", "reabilitat", "vata minerala", "clasa energetica a", "centrala bloc"])) {
    promoCaracteristici.push("Bloc complet izolat termic de clasă energetică superioară");
  }
  if (promoCaracteristici.length < 5) {
    if (sOrientare) promoCaracteristici.push(`Orientare luminoasă spre ${sOrientare}`);
    else if (hasKeywords(["luminos", "lumina naturala", "orientare sud", "sud-est", "sud-west", "foarte luminos"])) {
      promoCaracteristici.push("Lumină naturală abundentă pe tot parcursul zilei");
    }
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["supermarket", "magazin", "scoala", "gradinita", "parc", "farmacie", "mall", "autobuz", "tramvai", "baza comerciala", "gradinite"], text: "Infrastructură completă și facilități diverse în jur" },
      { keywords: ["renovat", "stare perfecta", "lux", "proaspat zugravit", "mutare imediata", "gata de mutare", "finisaje impecabile"], text: "Renovat integral și pregătit pentru mutare imediată" },
    ],
    hasKeywords
  );

  applyKeywordRules(promoAvantaje, APARTMENT_ADVANTAGE_RULES, hasKeywords);
  if (promoAvantaje.length < 5) {
    const isGreen =
      hasKeywords(["parc", "zona verde", "verdeata", "copaci", "gradina", "padure", "green", "parcul"]) ||
      Boolean(fullCRMData.utilitati?.dotari?.imobil?.includes("Zone verzi"));
    if (isGreen) promoAvantaje.push("Acces imediat la parcuri și zone verzi de relaxare");
  }
  applyKeywordRules(
    promoAvantaje,
    [
      { keywords: ["birou", "work from home", "remote", "lucru de acasa", "internet mare viteza", "spatiu birou", "conexiune rapida"], text: "Mediu propice și spațiu compatibil pentru lucrul de acasă" },
      { keywords: ["gata de mutare", "mutare imediata", "complet mobilat", "complet utilat", "cheie in mana", "complet echipat", "muti direct"], text: "Mutare rapidă fără efort adițional de mobilare" },
    ],
    hasKeywords
  );
}

export function populateHousePromoPoints(
  ctx: PromoRuleContext,
  promoCaracteristici: string[],
  promoAvantaje: string[]
): void {
  const { hasKeywords, zonaStr, orasStr, sUtila, sTeren, sCamere, sParcari } = ctx;

  if (sUtila && Number(sUtila) > 0) promoCaracteristici.push(`Suprafață interior: ${sUtila} mp`);
  if (sTeren && Number(sTeren) > 0) promoCaracteristici.push(`Curte și teren privat: ${sTeren} mp`);
  if (sCamere) promoCaracteristici.push(`Compartimentat în ${sCamere} camere`);
  if (hasKeywords(["izolat", "izolatie", "anvelopat", "vata minerala", "pompa de caldura", "fotovoltaice", "clasa a", "tripan"])) {
    promoCaracteristici.push("Casă cu scut termic superior (izolație premium)");
  } else {
    promoCaracteristici.push("Eficiență termică mărită (scut termic)");
  }
  if (sParcari && Number(sParcari) > 0 && promoCaracteristici.length < 5) {
    promoCaracteristici.push(`Locuri de parcare asigurate: ${sParcari}`);
  }
  if (orasStr && promoCaracteristici.length < 5) {
    promoCaracteristici.push(
      orasStr === "Bucuresti"
        ? `Locație în zona rezidențială București ${zonaStr || ""}`
        : `Locație rezidențială deosebită în ${orasStr}`
    );
  } else if (promoCaracteristici.length < 5 && hasKeywords(["acces rapid", "ilfov", "otopeni", "corbeanca", "tunari", "pipera", "voluntari", "dn1", "autostrada", "centura"])) {
    promoCaracteristici.push("Acces rutier rapid și facil spre arterele majore");
  }
  applyKeywordRules(promoCaracteristici, HOUSE_CHAR_RULES, hasKeywords);
  if (promoCaracteristici.length < 5 && sUtila && Number(sUtila) > 0) {
    promoCaracteristici.push(`Suprafață interior utilă de ${sUtila} mp`);
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["drum asfaltat", "asfaltata", "acces facil", "drum privat", "latime drum", "iluminat stradal"], text: "Cale accesibilă asfaltată și lățime confortabilă" },
      { keywords: ["pompa de caldura", "fotovoltaice", "tripan", "clasa energetica a", "izolat", "izolatie termica"], text: "Eficiență termică mărită de clasă superioară" },
    ],
    hasKeywords
  );

  applyKeywordRules(promoAvantaje, HOUSE_ADVANTAGE_RULES, hasKeywords);
  if (promoAvantaje.length < 5 && sParcari && Number(sParcari) > 1) {
    promoAvantaje.push("Spațiu auto suficient pentru membrii familiei și musafiri");
  }
  applyKeywordRules(
    promoAvantaje,
    [
      { keywords: ["incalzire pardoseala", "climatizare", "confort sporit", "pe viata", "incalzire in pardoseala"], text: "Instalație de încălzire în pardoseală pentru confort crescut" },
      { keywords: ["investitie", "potential", "zona in plina dezvoltare", "apreciere", "potential de appreciation"], text: "Zonă cu cerere ridicată și potențial crescut de valorizare" },
    ],
    hasKeywords
  );
}

export function populateCommercialPromoPoints(
  ctx: PromoRuleContext,
  promoCaracteristici: string[],
  promoAvantaje: string[]
): void {
  const { hasKeywords, zonaStr, sComp } = ctx;
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["vizibilitate", "stradal", "front stradal", "expunere direct", "fatada", "promovare", "expunere stradala"], text: "Vizibilitate deosebită cu expunere direct stradală" },
      { keywords: ["trafic pietonal", "intens circulat", "pietoni", "vad pietonal", "vad comercial", "vad format"], text: "Vad comercial pietonal asigurat de un flux continuu" },
      { keywords: ["trafic auto", "artera principala", "parcare clienti", "intersectie", "intersectie mare", "bd principal"], text: "Acces rapid de pe o arteră principală de transport" },
    ],
    hasKeywords
  );
  if (promoCaracteristici.length < 5) {
    if (zonaStr) promoCaracteristici.push(`Amplasare ideală în zona comercială ${zonaStr}`);
    else if (hasKeywords(["amplasare centrala", "centru", "zona ultra-centrala", "vad excelent", "pozitie premium"])) {
      promoCaracteristici.push("Zonă excelentă de mare atractivitate economică");
    }
  }
  if (promoCaracteristici.length < 5 && hasKeywords(["vitrina", "front vitrat", "geamuri mari", "vitrina generoasa", "latime vitrina", "storefront"])) {
    promoCaracteristici.push("Vitrină mare luminoasă ce asigură expunere maximă");
  }
  if (promoCaracteristici.length < 5) {
    if (sComp && sComp.toLowerCase() === "open space") promoCaracteristici.push("Suprafață deschisă cu adaptabilitate maximă");
    else if (hasKeywords(["open space", "compartimentare flexibila", "structura de stalpi", "fara stalpi", "recompartimentare"])) {
      promoCaracteristici.push("Structură independentă ce permite recompartimentări rapide");
    }
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["parcare clienti", "parcare proprie", "locuri in fata", "parcare subterana", "multiple parcari"], text: "Locuri dedicate pentru staționarea clienților" },
      { keywords: ["curent trifazic", "putere mare", "gaze", "ventilatie", "hvac", "sistem climatizare industrial", "trifazat"], text: "Sistem de utilități puternic inclusiv curent trifazic" },
      { keywords: ["rentabilitate mare", "chirie competitiva", "amortizare rapida", "vad excelent", "oportunitate comerciala"], text: "Raport economic excelent pentru desfășurarea activității" },
      { keywords: ["mega image", "banc", "farmacie", "langa", "ancore comerciale", "branduri cunoscute"], text: "Punct comercial cu flux ridicat datorat retailerilor din jur" },
    ],
    hasKeywords
  );

  applyKeywordRules(promoAvantaje, COMMERCIAL_ADVANTAGE_RULES, hasKeywords);
}

export function populateWarehousePromoPoints(
  ctx: PromoRuleContext,
  promoCaracteristici: string[],
  promoAvantaje: string[]
): void {
  const { hasKeywords, sInaltime, sUtila } = ctx;
  if (hasKeywords(["centura", "autostrada", "a1", "a2", "a3", "drum rapid", "ring road", "centura capitalei"])) {
    promoCaracteristici.push("Acces logistic direct spre arterele rutiere centură");
  }
  if (promoCaracteristici.length < 5) {
    if (sInaltime) promoCaracteristici.push(`Înălțime utilă a tavanului de ${sInaltime}`);
    else if (hasKeywords(["inaltime utila", "inaltime 6m", "inaltime 8m", "inaltime 10m", "inaltime h=", "h peste 6"])) {
      promoCaracteristici.push("Înălțime crescută ideală pentru depozitare înaltă");
    }
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["rampa", "rampe de incarcare", "dock", "docks", "rampa hidraulica", "usi sectionale"], text: "Rampe performante pentru descărcare și uși secționale" },
      { keywords: ["tir", "acces tir", "camioane", "vehicule grele", "truck access", "manevra tir"], text: "Intrare de mare tonaj și platformă solidă de manevră" },
    ],
    hasKeywords
  );
  if (promoCaracteristici.length < 5 && sUtila && Number(sUtila) > 0) {
    promoCaracteristici.push(`Capacitate utilă vastă de ${sUtila} mp`);
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["paza", "supraveghere 24/7", "sisteme de securitate", "bariera", "senzori efractie", "sprinklere", "hidranti"], text: "Elemente moderne de securitate și hidranți PSI" },
      { keywords: ["curent trifazic", "putere absorbita", "gaze", "apa curenta de mare debit", "post trafo", "trifazat"], text: "Debit logistic util cu posibilitate de curent trifazat" },
      { keywords: ["platforma betonata", "curte manevra", "loc intors", "curte", "yard", "parcare tir"], text: "Suprafață betonată largă pentru întoarcerea camioanelor" },
      { keywords: ["panouri sandwich", "structura metalica zinguita", "pereti panouri", "pardoseala elicopterizata"], text: "Izolare completă cu panouri sandwich moderne" },
      { keywords: ["eficientizata", "costuri reduse", "intretinere ieftina", "cladire verde", "izolatie termica buna"], text: "Concept optimizat pentru cheltuieli logistice minime" },
    ],
    hasKeywords
  );

  applyKeywordRules(promoAvantaje, WAREHOUSE_ADVANTAGE_RULES, hasKeywords);
}

export function populateIndustrialPromoPoints(
  ctx: PromoRuleContext,
  promoCaracteristici: string[],
  promoAvantaje: string[]
): void {
  const { hasKeywords, sInaltime } = ctx;
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["parc industrial", "zona industriala", "strategic", "hub industrial"], text: "Poziționare strategică într-un areal complet industrializat" },
      { keywords: ["putere mare", "curent trifazic", "trafo", "punct transformare", "capacitate electrica", "consum industrial", "trifazat"], text: "Putere electrică instalată remarcabilă și transformator util" },
    ],
    hasKeywords
  );
  if (promoCaracteristici.length < 5) {
    if (sInaltime) promoCaracteristici.push(`Span cu deschidere mare și înălțime de ${sInaltime}`);
    else if (hasKeywords(["deschidere mare", "span liber", "fara stalpi", "h7", "h8", "h9", "h10", "deschidere libera"])) {
      promoCaracteristici.push("Deschidere largă fără obstacole sau stâlpi structurali");
    }
  }
  applyKeywordRules(
    promoCaracteristici,
    [
      { keywords: ["tir", "acces tir", "platforma manevra", "usi sectionale", "halls drive-in", "autocamioane"], text: "Căi cu acces facil TIR și porți de gabarit ridicat" },
      { keywords: ["pod rulant", "retea gaze", "aer comprimat", "ancore", "vibratii", "grele", "heavy equipment"], text: "Posibilitate practică de montare pod rulant sau utilaje grele" },
      { keywords: ["puz", "permis", "avize", "autorizatie", "isus", "fara restrictii", "functional industrial"], text: "Zonă cu destinație aprobată pentru producție industrială" },
      { keywords: ["rezistenta pardoseala", "t/mp", "tone pe metru patrat", "pardoseala betonata", "armat", "sarcina mare"], text: "Pardoseală industrială elicopterizată portantă deosebit de solidă" },
      { keywords: ["acces personal", "naveta angajati", "forta de munca", "recrutare", "proximitate transport"], text: "Zonă propice cu acces facil la comunitățile de personal" },
      { keywords: ["gaze naturale", "canalizare industriala", "epurare", "retea apa mare debit", "apa industriala"], text: "Branșamente de mare capacitate instalate cu succes" },
      { keywords: ["posibilitate extindere", "teren liber", "lot alaturat", "rezerva teren"], text: "Teren liber adiacent gata pentru posibile extinderi" },
    ],
    hasKeywords
  );

  applyKeywordRules(promoAvantaje, INDUSTRIAL_ADVANTAGE_RULES, hasKeywords);
}
