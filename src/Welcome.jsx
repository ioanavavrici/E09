import './Welcome.css'

const profiles = {
  child: {
    name: 'Copil',
    description: 'Descoperă muzeul prin explicații pe înțelesul tău și jocuri de observație.',
    action: 'Intră în modul pentru copii',
  },
  sign: {
    name: 'Gesturi',
    description: 'Folosește camera pentru semne din vocabularul LSR al aplicației și citește răspunsurile GLAS în chat.',
    action: 'Deschide modul Gesturi',
  },
  adult: {
    name: 'Adult',
    description: 'Explorează colecțiile muzeului și află poveștile și contextul istoric al exponatelor.',
    action: 'Intră în modul pentru adulți',
  },
}

export default function Welcome({ onContinue }) {
  return (
    <main className="glas-welcome">
      <section className="glas-welcome-shell" aria-labelledby="glas-title">
        <header className="glas-hero">
          <div className="glas-mascot-stage">
            <img
              className="glas-rover-hero"
              src={`${import.meta.env.BASE_URL}glas-rover.png`}
              alt="GLAS, roverul muzeului, cu ochi turcoaz și o spirală pe carcasă"
            />
          </div>

          <span className="glas-pill glas-hero-tag">Companion de muzeu</span>
          <h1 id="glas-title">Salut! Sunt GLAS.</h1>
          <p className="glas-hero-subtitle">
            Alege modul care ți se potrivește și începe să explorezi muzeul.
          </p>
        </header>

        <div
          className="glas-profile-grid"
          role="group"
          aria-label="Alege modul de explorare"
        >
          {Object.entries(profiles).map(([id, option]) => (
            <article
              key={id}
              className="glas-profile-card"
              data-card-profile={id}
            >
              <div className="glas-profile-top">
                <h2>{option.name}</h2>
                <p>{option.description}</p>
              </div>

              <button
                type="button"
                className="glas-btn glas-profile-cta"
                onClick={() => onContinue(id)}
              >
                {option.action}
              </button>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
