import OracleArrival from './OracleArrival.jsx'
import OraclePurchase from './OraclePurchase.jsx'
import LegalFooter from './LegalFooter'
import OracleTest from './OracleTest'
import PayPalGuestNotice from './PayPalGuestNotice.jsx'
import PublicPageNav from './PublicPageNav'

const CARDS = [
  { id: 1, name: 'La Porte d’Aube' },
  { id: 5, name: 'La Clef des Mondes' },
  { id: 17, name: 'Le Miroir de l’Âme' },
  { id: 10, name: 'Le Fil d’Or' },
  { id: 30, name: 'Le Miroir de la Vérité' },
  { id: 41, name: 'La Vibration' },
]

const ESSENTIALS = [
  { title: 'Un jeu à tenir en main', text: 'Des cartes de 7 × 12 cm, épaisses et brillantes, imprimées recto verso. Une création française.' },
  { title: 'Un message par carte', text: 'Une image, une phrase d’activation, et un QR code vers Lumïa et des méditations.' },
  { title: 'Lumïa vous accompagne', text: 'Votre guide interactive prolonge chaque tirage. Son accès est réservé aux propriétaires du jeu, sans supplément.', href: '/lumia', label: 'Retrouver Lumïa' },
]

export default function OraclePage({ onBack, onNavigate }) {
  return (
    <div className="cosmic-page cosmic-page--oracle bg-cream min-h-screen text-deep">

      <OracleArrival />

      {/* ── Nav ── */}
      <PublicPageNav current="decouvrir" onHome={onBack}>
        <span className="font-georgia text-deep tracking-[0.15em] text-sm font-semibold">Oracle Au-de-l’Âme</span>
        <a href="#oracle-commande"
          className="font-georgia text-xs md:text-sm tracking-wide px-4 py-2.5 md:px-5 rounded-lg bg-gold text-deep font-bold">
          Commander l’Oracle
        </a>
      </PublicPageNav>

      <main>

        {/* ── L'oracle : une image, une phrase, un prix ── */}
        <section className="px-6 pb-12 pt-8 md:py-20 max-w-5xl mx-auto">
          <div className="flex flex-col md:flex-row gap-8 md:gap-14 items-center md:items-start">
            <img
              src="/images/oracle/cover.jpg"
              alt="Le coffret de l’Oracle Au-de-l’Âme et trois de ses cartes"
              className="w-64 md:w-80 shrink-0 rounded-2xl border-2 shadow-lg"
              style={{ borderColor: '#C9A84C' }}
            />
            <div className="w-full flex-1 text-center md:text-left">
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-3">Ma création originale</p>
              <h1 className="font-georgia font-medium text-4xl md:text-5xl leading-tight mb-4">Oracle Au-de-l’Âme</h1>
              <p className="font-bodoni text-2xl text-deep italic leading-snug mb-4">Il ne prédit pas. Il révèle.</p>
              <p className="font-georgia text-base text-deep/80 leading-relaxed mb-6">45 cartes pour ouvrir votre intuition et éclairer vos choix.</p>
              <OraclePurchase />
              <p className="mx-auto mt-3 max-w-xl font-georgia text-xs text-mist leading-relaxed">
                Expédition sous 5 jours ouvrés · Rétractation sous 14 jours · <a href="/cgv-oracle" onClick={(e) => { e.preventDefault(); onNavigate('/cgv-oracle') }} className="text-gold underline underline-offset-4">CGV</a> · <a href="/retractation" onClick={(e) => { e.preventDefault(); onNavigate('/retractation') }} className="text-gold underline underline-offset-4">Rétractation</a>
              </p>
              <PayPalGuestNotice folded className="mx-auto mt-3 max-w-xl text-left" />
            </div>
          </div>
        </section>

        {/* ── Les cartes parlent d'elles-mêmes ── */}
        <section aria-labelledby="oracle-cartes-title" className="py-12 md:py-16">
          <h2 id="oracle-cartes-title" className="px-6 text-center font-georgia font-medium text-2xl md:text-3xl mb-8">Laissez une carte vous choisir</h2>
          <ul className="mx-auto flex max-w-5xl snap-x snap-mandatory gap-4 overflow-x-auto px-6 pb-4 md:grid md:grid-cols-6 md:overflow-visible" tabIndex={0} aria-label="Six cartes de l’Oracle">
            {CARDS.map((card) => (
              <li key={card.id} className="w-40 shrink-0 snap-center md:w-auto">
                <img src={`/images/oracle/thumbs/${card.id}.webp`} alt={card.name} width="240" height="386" loading="lazy" decoding="async" className="w-full rounded-xl bg-white shadow-[0_10px_26px_rgba(26,21,53,.14)]" />
              </li>
            ))}
          </ul>
        </section>

        {/* ── L'essentiel, en trois lignes ── */}
        <section className="px-6 py-10 max-w-5xl mx-auto">
          <dl className="grid gap-6 md:grid-cols-3 md:gap-10">
            {ESSENTIALS.map((item) => (
              <div key={item.title} className="border-t border-gold/40 pt-4 font-georgia">
                <dt className="text-lg font-medium text-deep">{item.title}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-mist">{item.text}{item.href && <> <a href={item.href} className="whitespace-nowrap text-gold underline underline-offset-4">{item.label}</a></>}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ── Tirage offert ── */}
        <section className="px-6 py-16 max-w-3xl mx-auto">
          <div className="text-center mb-8">
            <h2 className="font-georgia font-medium text-2xl md:text-3xl leading-tight">Votre premier tirage est offert</h2>
          </div>
          <OracleTest />
        </section>

      </main>

      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
