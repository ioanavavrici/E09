import { useState } from 'react'
import './Welcome.css'

const roverImage = `${import.meta.env.BASE_URL}glas-rover.png`

const PROFILES = [
  {
    id: 'child',
    badge: 'Explorator Junior',
    title: 'Copil',
    description:
      'Povești pe înțelesul tău și un joc interactiv pe tabletă în care descoperi diferențele ascunse în picturi.',
    cta: 'Intră în modul Copil',
  },
  {
    id: 'adult',
    badge: 'Vizitator & Pasionat de Artă',
    title: 'Adult',
    description:
      'Context istoric și artistic detaliat, dialog cu GLAS și o provocare tip grilă bazată pe detalii subtile.',
    cta: 'Intră în modul Adult',
  },
  {
    id: 'sign',
    badge: 'Accesibilitate Vizuală',
    title: 'Limbajul semnelor',
    description:
      'Comunicare prin camera video cu recunoașterea gesturilor și ghidaj vizual complet la fiecare exponat.',
    cta: 'Intră cu Limbajul semnelor',
  },
]

export default function Welcome({ onContinue }) {
  const [hovered, setHovered] = useState('child')

  return (
    <div className="glas-welcome" data-profile={hovered}>
      <main className="glas-welcome-shell">
        <header className="glas-hero">
          <div className="glas-mascot-stage">
            <img
              src={roverImage}
              alt="Mascota GLAS"
              className="glas-rover-hero"
            />
          </div>
          <span className="glas-hero-tag">Ghid Muzeal Interactiv · Bucovina</span>
          <h1>Bun venit la GLAS</h1>
          <p className="glas-hero-subtitle">
            Alege modul de explorare potrivit pentru tine și descoperă comorile
            de frescă și pictură ale Bucovinei.
          </p>
        </header>

        <section className="glas-profile-grid" aria-label="Alege modul de vizitare">
          {PROFILES.map((item) => (
            <article
              key={item.id}
              className="glas-profile-card"
              data-card-profile={item.id}
              data-selected={hovered === item.id}
              onMouseEnter={() => setHovered(item.id)}
            >
              <div className="glas-profile-top">
                <span className="glas-profile-badge">{item.badge}</span>
                <h2>{item.title}</h2>
                <p>{item.description}</p>
              </div>
              <button
                type="button"
                className="glas-profile-cta"
                onClick={() => onContinue(item.id)}
              >
                {item.cta}
              </button>
            </article>
          ))}
        </section>

        <footer className="glas-welcome-footer">
          <span className="glas-status-note">
            Atinge un profil pentru a începe turul ghidat
          </span>
        </footer>
      </main>
    </div>
  )
}