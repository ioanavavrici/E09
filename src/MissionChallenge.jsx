import { useState } from 'react'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const challenges = {
  child: {
    variant: 'child',
    badge: 'Joc de descoperire · Copil',
    title: 'Găsește secretele Vasului Cucuteni!',
    intro: 'Bravo, ai ajuns lângă vas! Alege cardul potrivit pentru fiecare întrebare:',
    steps: [
      {
        id: 'material',
        label: 'Provocarea 1 din 2',
        question: 'Din ce au modelat meșterii acest vas?',
        options: [
          {
            id: 'clay',
            icon: '🏺',
            title: 'Lut ars în cuptor',
            detail: 'Pământ modelat cu mâna și întărit la foc',
            correct: true,
          },
          {
            id: 'glass',
            icon: '🪟',
            title: 'Sticlă topită',
            detail: 'Material transparent modern',
            correct: false,
          },
          {
            id: 'metal',
            icon: '⚙️',
            title: 'Fier forjat',
            detail: 'Metal greu bătut cu ciocanul',
            correct: false,
          },
        ],
        hint: 'Gândește-te la pământul moale care se întărește la foc.',
      },
      {
        id: 'pattern',
        label: 'Provocarea 2 din 2',
        question: 'Ce semn special se repetă pe corpul vasului?',
        options: [
          {
            id: 'spiral',
            icon: '🌀',
            title: 'Spirala continuă',
            detail: 'Același simbol pe care îl poartă și GLAS',
            correct: true,
          },
          {
            id: 'star',
            icon: '⭐',
            title: 'Stele cu 5 colțuri',
            detail: 'Forme geometrice ascuțite',
            correct: false,
          },
          {
            id: 'grid',
            icon: '♟️',
            title: 'Pătrate de șah',
            detail: 'Carouri alb-negru',
            correct: false,
          },
        ],
        hint: 'Uită-te pe lateralul roverului GLAS — poartă același simbol!',
      },
    ],
    rewardStatus: 'Misiune completă',
    rewardTitle: 'Ai câștigat Insigna Spirala Cucuteni!',
    rewardText: 'Ai descoperit atât materialul, cât și simbolul vasului. GLAS te felicită!',
  },
  teen: {
    variant: 'teen',
    badge: 'Dosar #01 · Adolescent',
    title: 'Dosar de investigație: Atelierul Cucuteni',
    intro: 'Ești la fața locului. Analizează indiciile și alege concluzia corectă pentru a închide dosarul:',
    clues: [
      'Indiciu A: Culorile (alb, roșu, brun-negru) nu s-au șters după mii de ani.',
      'Indiciu B: Cultura Cucuteni este preistorică (neolitic/eneolitic), înaintea epocii romane.',
    ],
    steps: [
      {
        id: 'technique',
        label: 'Etapa 1 din 2 · Tehnică',
        question: 'De ce culorile de pe vas rezistă atât de bine în timp?',
        options: [
          {
            id: 'fired',
            icon: '🔥',
            title: 'Pigmenți minerali fixați înainte de ardere',
            detail: 'Culoarea s-a unit cu lutul în cuptor',
            correct: true,
          },
          {
            id: 'wax',
            icon: '🕯️',
            title: 'Strat modern de ceară protectoare',
            detail: 'Aplicat recent în muzeu',
            correct: false,
          },
          {
            id: 'oil',
            icon: '🎨',
            title: 'Vopsea în ulei după săpăturile arheologice',
            detail: 'Pictură adăugată ulterior',
            correct: false,
          },
        ],
        hint: 'Ceramica Cucuteni este celebră pentru pictura tricromă arsă în cuptor.',
      },
      {
        id: 'motif',
        label: 'Etapa 2 din 2 · Simbolism',
        question: 'Ce exprimă spirala neîntreruptă de pe vas?',
        options: [
          {
            id: 'cycle',
            icon: '🌀',
            title: 'Mișcare continuă și ciclicitatea naturii',
            detail: 'Motiv ritmic caracteristic ceramicii Cucuteni',
            correct: true,
          },
          {
            id: 'map',
            icon: '🗺️',
            title: 'Harta drumurilor romane',
            detail: 'Rețea de rute antice',
            correct: false,
          },
          {
            id: 'price',
            icon: '🪙',
            title: 'Valoarea vasului în monede',
            detail: 'Marcaj comercial antic',
            correct: false,
          },
        ],
        hint: 'Reverifică Indiciul B: cultura Cucuteni este mult anterioară epocii romane.',
      },
    ],
    rewardStatus: 'Dosar închis · Caz rezolvat',
    rewardTitle: 'Investigație completă!',
    rewardText: 'Ai conectat corect tehnica de ardere cu simbolismul spiralei Cucuteni.',
  },
  adult: {
    variant: 'adult',
    badge: 'Explorare la stație · Adult',
    title: 'Vasul pictat Cucuteni',
    intro: 'Cultura Cucuteni–Trypillia (aprox. 5200–3500 î.Hr.) este recunoscută pentru ceramica fină pictată tricrom (alb, roșu, negru/brun) și motivele spiralice ritmice.',
    extraContext:
      'Vasele erau modelate manual din pastă fină de lut, lustruite și pictate cu pigmenți minerali naturali înainte de arderea în cuptoare cu tiraj controlat. Spirala continuă leagă suprafața vasului într-un ritm vizual unitar.',
    steps: [
      {
        id: 'check',
        label: 'Verificare opțională',
        question: 'Ce element definește decorul acestui exponat?',
        options: [
          {
            id: 'spiral-tricrom',
            icon: '🏺',
            title: 'Spirala repetată pictată cu pigmenți minerali',
            detail: 'Aplicată înainte de ardere pe pastă fină de lut',
            correct: true,
          },
          {
            id: 'glaze',
            icon: '✨',
            title: 'Smalțul vitrificat medieval',
            detail: 'Tehnică specifică atelierelor medievale',
            correct: false,
          },
        ],
        hint: 'Decorul este realizat cu pigmenți minerali înainte de ardere.',
      },
    ],
    rewardStatus: 'Explorare completă',
    rewardTitle: 'Vizită finalizată la Vasul Cucuteni',
    rewardText: 'Poți continua conversația cu GLAS sau poți relua traseul pentru un alt vizitator.',
  },

}
  challenges.sign = {
  ...challenges.adult,
  badge: 'Explorare accesibilă · Limbajul semnelor',
}

export default function MissionChallenge({ profile, onReset }) {
  const data = challenges[profile] || challenges.adult
  const [stepIndex, setStepIndex] = useState(0)
  const [wrongOptionId, setWrongOptionId] = useState(null)
  const [feedback, setFeedback] = useState('')
  const [showContext, setShowContext] = useState(false)
  const [completed, setCompleted] = useState(false)

  const currentStep = data.steps[stepIndex]

  function chooseOption(option) {
    if (option.correct) {
      setWrongOptionId(null)
      setFeedback('')
      if (stepIndex + 1 < data.steps.length) {
        setStepIndex(stepIndex + 1)
      } else {
        setCompleted(true)
      }
      return
    }

    setWrongOptionId(option.id)
    setFeedback(`Răspuns incorect — mai încearcă. Indiciu: ${currentStep.hint}`)
  }

  return (
    <section
      className="glas-mission"
      data-variant={data.variant}
      aria-label="Provocarea exponatului"
    >
      <header className="glas-mission-head">
        <span className="glas-pill glas-mission-badge">{data.badge}</span>
        <span className="glas-mission-progress">
          {completed ? data.rewardStatus : currentStep?.label}
        </span>
      </header>

      <h2>{data.title}</h2>
      <p className="glas-mission-intro">{data.intro}</p>

      {data.clues && !completed && (
        <aside className="glas-dossier-clues" aria-label="Indicii din dosar">
          <strong>Indicii colectate</strong>
          <ul>
            {data.clues.map((clue) => (
              <li key={clue}>{clue}</li>
            ))}
          </ul>
        </aside>
      )}

      {data.extraContext && (
        <div className="glas-mission-context">
          <button
            type="button"
            className="glas-btn glas-btn-secondary"
            onClick={() => setShowContext((open) => !open)}
          >
            {showContext ? 'Ascunde contextul detaliat' : 'Afișează context detaliat'}
          </button>
          {showContext && <p className="glas-context-box">{data.extraContext}</p>}
        </div>
      )}

      {!completed && currentStep && (
        <div className="glas-challenge-step">
          <h3>{currentStep.question}</h3>
          <div className="glas-challenge-options">
            {currentStep.options.map((option) => (
              <button
                key={option.id}
                type="button"
                className="glas-answer-card"
                data-wrong={wrongOptionId === option.id ? 'true' : 'false'}
                onClick={() => chooseOption(option)}
              >
                <span className="glas-answer-icon" aria-hidden="true">
                  {option.icon}
                </span>
                <span className="glas-answer-text">
                  <strong>{option.title}</strong>
                  <small>{option.detail}</small>
                </span>
                {wrongOptionId === option.id && (
                  <span className="glas-answer-tag">Încearcă alt card</span>
                )}
              </button>
            ))}
          </div>
          {feedback && (
            <p className="glas-challenge-feedback" role="status">
              {feedback}
            </p>
          )}
        </div>
      )}

      {completed && (
        <div className="glas-mission-reward" role="status">
          <img
            src={roverImage}
            alt="GLAS sărbătorește finalizarea misiunii"
            className="glas-reward-mascot"
          />
          <div className="glas-reward-copy">
            <span className="glas-pill glas-reward-pill">
              ★ {data.rewardStatus}
            </span>
            <h3>{data.rewardTitle}</h3>
            <p>{data.rewardText}</p>
          </div>
        </div>
      )}

      <footer className="glas-mission-footer">
        <button
          type="button"
          className="glas-btn glas-btn-secondary"
          onClick={onReset}
        >
          Reia traseul (demo nou)
        </button>
      </footer>
    </section>
  )
}
