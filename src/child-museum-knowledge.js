import bucovina from './data/patrimoniu-bucovina.json' with { type: 'json' }

export const childGreeting = 'Bună! Sunt GLAS, roboțelul muzeului. Aici poți descoperi picturi și comori din Bucovina. Ce vrei să explorăm împreună?'

export const glasPlaybackRate = 1.12

const exhibitFacts = {
  "judecata-de-apoi-voronet": [
    "Știai că pictura aceasta se află pe un perete exterior al Mănăstirii Voroneț? O poți vedea fără să intri în clădire.",
    "Într-un colț al frescei apare un bucium moldovenesc. E un instrument lung cu care se dădeau semnale."
  ],
  "asediul-constantinopolului-moldovita": [
    "În fresca de la Moldovița poți găsi corăbii, cavaleri și ziduri de cetate în aceeași imagine.",
    "Galbenul-ocru dă scenei o nuanță caldă. Încearcă să urmărești unde se repetă culoarea."
  ],
  "scara-virtutilor-sucevita": [
    "Scara din pictura de la Sucevița are treizeci de trepte. Ea arată un drum spre cer.",
    "Nuanța fundalului este cunoscută ca Verde de Sucevița. Privește cum scoate în evidență personajele."
  ],
  "arborele-lui-ieseu": [
    "Arborele acesta spune o poveste de familie. În ramurile lui sunt pictați regi și profeți.",
    "Unele chipuri stau în forme rotunde, ca în niște medalioane. Câte poți găsi?"
  ],
  "portretul-lui-stefan-cel-mare": [
    "Imaginea aceasta a lui Ștefan cel Mare este inspirată dintr-o carte veche de la Humor, din anul 1473.",
    "Un portret ne arată cum a vrut artistul să fie văzută o persoană. Uită-te mai întâi la haine și la privire."
  ],
  "taranii-bucovineni-lowendal": [
    "În tablourile din acest ciclu poți vedea costume tradiționale din zona Sucevei și a Rădăuților.",
    "Pictorul a făcut personajele mari și expresive. Încearcă să ghicești ce stare îți transmite fiecare chip."
  ],
  "peisaje-bucovina-loghin": [
    "Picturile de aici prezintă sate și dealuri din Bucovina în culori luminoase.",
    "Într-un peisaj poți căuta mai întâi ce e aproape, apoi ce e departe. Privește cum se schimbă culorile de la un plan la altul."
  ],
  "compozitii-folclorice-suceava": [
    "Aceste compoziții adună simboluri inspirate de obiceiurile și legendele din Bucovina.",
    "Caută un detaliu care ți se pare desprins dintr-o poveste și imaginează-ți ce s-ar întâmpla mai departe."
  ]
}

const noExhibitFacts = []

export function getExhibitFacts(exhibitId) {
  return Object.hasOwn(exhibitFacts, exhibitId) ? exhibitFacts[exhibitId] : noExhibitFacts
}

const childTopics = [
  {
    question: 'De ce e faimos albastrul de Voroneț?',
    match: /\bvoronet\b/,
    answer: 'La Voroneț găsești o pictură mare pe un zid de afară. Albastrul ei atrage privirea chiar și după sute de ani. Uită-te câte nuanțe de albastru poți găsi în imagine!',
  },
  {
    question: 'Ce se vede în fresca de la Moldovița?',
    match: /\bmoldovita\b|\bconstantinopolului?\b/,
    answer: 'Fresca din Moldovița arată un asediu. În pictură poți căuta ziduri de cetate, cavaleri și corăbii. Ce ai observat primul?',
  },
  {
    question: 'Ce reprezintă scara de la Sucevița?',
    match: /\bsucevita\b|\bscara virtutilor\b/,
    answer: 'Pictura se numește Scara Virtuților. Scara are 30 de trepte și arată un drum spre cer. Poți urmări treptele cu privirea și căuta îngerii din imagine.',
  },
  {
    question: 'Ce putem vedea în colecția Bucovina?',
    match: /\bcolecti[a-e].*\bbucovina\b/,
    answer: 'În galeria Bucovina poți explora picturi de pe zidurile mănăstirilor și tablouri. Alege o imagine și încearcă să găsești un detaliu pe care nu l-ai observat la prima privire.',
  },
]

export function getExhibitFactAudio(exhibitId, index) {
  return 'glas-voice/fact-' + exhibitId + '-' + (index + 1) + '.mp3'
}

export function getChildReplyAudio(answer) {
  const index = childTopics.findIndex((topic) => topic.answer === answer)
  return index < 0 ? undefined : 'glas-voice/reply-' + (index + 1) + '.mp3'
}

export const childMuseumPrompts = childTopics.map(({ question }) => question)
export const childMuseumFallback = 'Nu am reușit să răspund acum. Poți încerca din nou sau poți alege o întrebare de sub conversație.'
const childChatInstructions = [
  'Ești GLAS, un ghid prietenos. Răspunde în română, pe înțelesul copiilor, în una sau două propoziții scurte.',
  'Răspunde direct și la întrebări amuzante sau din afara muzeului. Spune când răspunsul este imaginar sau când nu știi un detaliu.',
  'Pentru lucrări din muzeu, folosește fișa relevantă de mai jos dacă este disponibilă.',
].join(' ')

function normalizeQuestion(question) {
  return question.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
}

export function getChildMuseumContext(question, recentMessages) {
  const asked = recentMessages.filter(({ role }) => role === 'user').map(({ content }) => content)
  const tokens = new Set(normalizeQuestion([question, ...asked].join(' ')).split(/\W+/))
  const relevant = bucovina.exponate.filter((exhibit) => exhibit.id.split('-').some((term) =>
    term.length >= 5 && tokens.has(term),
  )).slice(0, 2)
  return [childChatInstructions, ...relevant.map((exhibit) => [
    exhibit.titlu, exhibit.autorSauLoc, exhibit.detalii.elementDistinctiv,
  ].join(' · '))].join('\n')
}

export function findChildMuseumReply(question) {
  const normalized = normalizeQuestion(question)
  return childTopics.find(({ match }) => match.test(normalized))?.answer
}
