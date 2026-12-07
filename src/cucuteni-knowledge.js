// Sursă pentru adresă și expoziția permanentă:
// https://muzeulbucovinei.ro/mnb/obiective-culturale/muzeul-de-istorie-suceava
// https://muzeulbucovinei.ro/pagina/29972
// https://muzeulbucovinei.ro/mnb/obiective-culturale/cetatea-de-scaun-a-sucevei
// https://muzeulbucovinei.ro/portal-mnb/uploads/2023/03/1629_2022-anuarul-muzeului-national-al-bucovinei.pdf
export const museumFacts = [
  ["^(?:muzeu)[.!?]?$", "Muzeul de Istorie din Suceava face parte din Muzeul Național al Bucovinei. Îl găsești pe strada Ștefan cel Mare nr. 33."],
  ["^(?:istorie|document|harta|obiect|vitrina)[.!?]?$", "Expoziția permanentă a Muzeului de Istorie urmărește trecutul regiunii, de la vestigii preistorice până la evenimentele din decembrie 1989."],
  ["^(?:arheologie)[.!?]?$", "Arheologia studiază trecutul prin urmele materiale păstrate, cum sunt vasele, uneltele și fragmentele de ceramică."],
  ["^(?:cultura)[.!?]?$", "Cultura Cucuteni–Trypillia este cunoscută pentru ceramica pictată și motivele geometrice. Urmărește spirala repetată de pe vasul din misiunea GLAS."],
  ["^(?:arta|pictura|tablou|sculptura|statuie)[.!?]?$", "Arta poate fi întâlnită și pe obiecte de uz cotidian. La Vasul Cucuteni poți observa cum desenul pictat se repetă și se adaptează formei rotunde."],
  ["^(?:vas|oala|ceramica)[.!?]?$", "Vasul din misiunea GLAS este din lut ars. Forma lui și repetiția spiralei sunt două detalii pe care le poți observa împreună."],
  ["^(?:mestesug|atelier)[.!?]?$", "Un meșteșug este o pricepere deprinsă prin practică. La un vas, poți observa urmele mai multor etape, de la modelarea lutului până la decorare și ardere."],
  ["^(?:colectie|patrimoniu)[.!?]?$", "Patrimoniul cuprinde bunuri păstrate pentru valoarea lor istorică sau culturală. La muzeu, piesele sunt cercetate, conservate și prezentate publicului."],
  ["^(?:tezaur|moneda)[.!?]?$", "Sala Tezaurului de la Muzeul de Istorie din Suceava reunește piese din mai multe epoci, printre care podoabe, medalii și accesorii vestimentare medievale."],
  ["^(?:cetate|castel|stefan cel mare)[.!?]?$", "Cetatea de Scaun a Sucevei a fost o reședință a domnilor Moldovei. La Muzeul de Istorie, Sala Sfatului domnesc reconstituie o întâlnire diplomatică din vremea lui Ștefan cel Mare."],
  ["^(?:sat|traditie)[.!?]?$", "Muzeul Satului Bucovinean prezintă în aer liber gospodării și elemente din viața satelor tradiționale din Bucovina."],
  ["^(?:vizita|ghid)[.!?]?$", "În misiunea GLAS poți începe cu Vasul Cucuteni. Uită-te la material, la culori și la felul în care se repetă spirala."],
  ["^(?:model)[.!?]?$", "Urmărește spirala de pe Vasul Cucuteni și observă unde începe să se repete desenul."],
  [
    "muzeu.*(adres|unde|gas|afl)|(?:unde|adres).*muzeu",
    "Muzeul de Istorie al Muzeului Național al Bucovinei se află pe strada Ștefan cel Mare nr. 33, în Suceava."
  ],
  [
    "expozit|ce (?:mai )?(?:pot vedea|vad|vizitez)",
    "Expoziția permanentă a Muzeului de Istorie este organizată cronologic, de la vestigii preistorice până la evenimentele din decembrie 1989."
  ],
  [
    "(?:despre|prezent|povest).*muzeu|muzeul national al bucovinei|muzeul de istorie",
    "Muzeul de Istorie din Suceava face parte din Muzeul Național al Bucovinei. Expoziția sa permanentă urmărește istoria locală și regională."
  ],
  [
    "am nevoie de ajutor|poti sa ma ajuti",
    "Dacă ai nevoie de ajutor în muzeu, arată acest mesaj unui membru al personalului. Pentru întrebări despre exponat, poți alege un subiect din chat."
  ],
  [
    "^nu am inteles[.!]?$",
    "Putem relua explicația. Alege despre ce vrei să afli sau scrie-mi ce parte să explic."
  ],
  [
    "material|facut|\\blut\\b|argila",
    "Vasul din misiunea GLAS este făcut din lut ars. Lutul se poate modela cât este umed și se întărește prin ardere."
  ],
  [
    "decor|spiral|motiv|desen|ornament|simbol",
    "Pe vasul din misiune apare o spirală repetată. Motivul creează ritm vizual în jurul vasului. Semnificația exactă a spiralei rămâne incertă."
  ],
  [
    "culor|culoar|pigment|tricrom|pict",
    "În ceramica pictată Cucuteni sunt caracteristice combinațiile de alb, roșu și negru sau brun. Pigmenții minerali puteau fi folosiți pentru decor."
  ],
  [
    "cuptor|ardere|tehnic|modela|atelier|lucrat|realizat|fabric",
    "Un vas putea fi modelat manual din lut, netezit și decorat, apoi ars într-un cuptor. Arderea întărește ceramica."
  ],
  [
    "vechi|vechim|epoc|perioad|\\bcand\\b|datare|roman|neolit|eneolit",
    "Cultura Cucuteni–Trypillia este preistorică. În materialul educațional GLAS, intervalul aproximativ este 5200–3500 î.Hr. și se referă la cultură în ansamblu."
  ],
  [
    "descoper|proven|inventar|dimensi|inaltime|diametru|greutate",
    "Fișa GLAS nu cuprinde locul descoperirii, numărul de inventar sau dimensiunile piesei. Pentru detalii despre piesă, întreabă ghidul muzeului."
  ],
  [
    "folos|utiliz|depozit|ritual|pastra",
    "Fișa GLAS nu precizează funcția acestei piese. Forma și decorul pot fi puncte de plecare pentru a discuta despre utilizarea ceramicii."
  ],
  [
    "^multumesc[.!]?$",
    "Cu plăcere!"
  ],
  [
    "salut|buna|\\bok\\b|\\bbine\\b",
    "Salut! Îți pot povesti despre lut, decor, culori și perioada culturii Cucuteni."
  ],
  [
    "cucuteni|\\bvas\\b|\\bvasul\\b|exponat|ceramic",
    "Vasul Cucuteni din misiunea GLAS ilustrează ceramica pictată preistorică. Îl poți observa urmărind forma vasului și repetarea spiralei."
  ]
]

export function findMuseumReply(question) {
  const normalized = question.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  const matches = museumFacts.slice(0, -1).filter(([pattern]) => new RegExp(pattern).test(normalized))
  if (matches.length) return matches.slice(0, 2).map(([, answer]) => answer).join(' ')
  const [pattern, overview] = museumFacts.at(-1)
  if (new RegExp(pattern).test(normalized)) return overview
  return 'Întreabă-mă despre materialul vasului, spirală, culori sau cultura Cucuteni.'
}
