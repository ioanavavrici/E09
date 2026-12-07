import { useState } from 'react'
import './Welcome.css'

const profiles = {
  child: {
    name: 'Copil',
    badge: 'Joc și imagini',
    description: 'Descoperă Vasul Cucuteni prin întrebări simple și o insignă de colecție.',
  },
  teen: {
    name: 'Adolescent',
    badge: 'Dosar de investigație',
    description: 'Adună indicii din exponat și rezolvă enigma din atelierul Cucuteni.',
  },
  adult: {
    name: 'Adult',
    badge: 'Conversație și context',
    description: 'Explorează exponatul cu explicații concise și detalii istorice la cerere.',
  },
  sign: {
    name: 'Limbajul semnelor',
    badge: 'Accesibilitate · Video AI',
    description: 'Comunică fluent prin limbajul semnelor, iar GLAS îți răspunde în scris și vocal.',
  },
}

async function identifyVisitor() {
  // Rezultat de test. Aici conectăm ulterior propunerea de pe camera roverului.
  return 'teen'
}

export default function Welcome({ onContinue }) {
  const [suggestedProfile, setSuggestedProfile] = useState(null)
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleIdentify() {
    setLoading(true)
    setStatus('GLAS caută un mod potrivit…')

    try {
      const detectedProfile = await identifyVisitor()

      if (!Object.hasOwn(profiles, detectedProfile)) {
        setStatus('Nu am putut propune un mod. Alege unul dintre cardurile de mai jos.')
        setSuggestedProfile(null)
        return
      }

      setSuggestedProfile(detectedProfile)
      setStatus(`GLAS propune modul ${profiles[detectedProfile].name}. Poți confirma sau alege alt card.`)
    } catch {
      setStatus('Propunerea automată nu este disponibilă. Alege un card de mai jos.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="glas-welcome" data-profile={suggestedProfile ?? 'default'}>
      <section className="glas-welcome-shell" aria-labelledby="glas-title">
        <header className="glas-hero">
          <div className="glas-mascot-stage">
            <img
              className="glas-rover-hero"
              src={`${import.meta.env.BASE_URL}glas-rover.png`}
              alt="GLAS, roverul muzeului, cu ochi turcoaz și o spirală pe carcasă"
            />
          </div>

          <span className="glas-pill glas-hero-tag">Companion de muzeu · E09</span>
          <h1 id="glas-title">Salut! Sunt GLAS.</h1>
          <p className="glas-hero-subtitle">
            Alege modul care ți se potrivește și pornim împreună spre Vasul Cucuteni.
          </p>
        </header>

        {suggestedProfile && (
          <div className="glas-proposal-banner" role="status">
            <p>
              <strong>Propunere GLAS:</strong> modul{' '}
              <strong>{profiles[suggestedProfile].name}</strong>
            </p>
            <div className="glas-proposal-actions">
              <button
                type="button"
                className="glas-btn"
                onClick={() => onContinue(suggestedProfile)}
              >
                Confirmă modul {profiles[suggestedProfile].name}
              </button>
              <button
                type="button"
                className="glas-btn glas-btn-secondary"
                onClick={() => {
                  setSuggestedProfile(null)
                  setStatus('')
                }}
              >
                Aleg alt mod
              </button>
            </div>
          </div>
        )}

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
              data-selected={suggestedProfile === id ? 'true' : 'false'}
            >
              <div className="glas-profile-top">
                <span className="glas-pill glas-profile-badge">{option.badge}</span>
                <h2>{option.name}</h2>
                <p>{option.description}</p>
              </div>

              <button
                type="button"
                className="glas-btn glas-profile-cta"
                onClick={() => onContinue(id)}
              >
                Începe ca {option.name}
              </button>
            </article>
          ))}
        </div>

        <footer className="glas-welcome-footer">
          <button
            type="button"
            className="glas-btn glas-btn-secondary"
            onClick={handleIdentify}
            disabled={loading}
          >
            {loading ? 'Se verifică…' : 'Testează identificarea'}
          </button>
          {status && (
            <p className="glas-status-note" role="status">
              {status}
            </p>
          )}
        </footer>
      </section>
    </main>
  )
}
