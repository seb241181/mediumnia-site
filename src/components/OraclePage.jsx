import OraclePurchase from './OraclePurchase.jsx'
import LegalFooter from './LegalFooter'
import OracleTest from './OracleTest'
import PayPalGuestNotice from './PayPalGuestNotice.jsx'
import PublicPageNav from './PublicPageNav'

export default function OraclePage({ onBack, onNavigate }) {
  return (
    <div className="cosmic-page cosmic-page--oracle bg-cream min-h-screen text-deep">

      {/* ── Nav ── */}
      <PublicPageNav current="decouvrir" onHome={onBack}>
        <span className="font-georgia text-deep tracking-[0.15em] text-sm font-semibold">Oracle Au-de-l’Âme</span>
        <a href="#oracle-commande"
          className="font-georgia text-xs md:text-sm tracking-wide px-4 py-2.5 md:px-5 rounded-lg bg-gold text-deep font-bold">
          Commander et payer — 34,69 € TTC →
        </a>
      </PublicPageNav>

      <main>

        <section aria-labelledby="lumia-info-title" className="max-w-5xl mx-auto px-6 pt-8">
          <div className="rounded-2xl border-2 border-gold/40 bg-white/70 p-5 md:p-7 font-georgia text-deep">
            <h2 id="lumia-info-title" className="text-xl md:text-2xl font-medium mb-3">Votre Oracle avec Lumïa</h2>
            <p className="text-sm leading-relaxed">L’accès à Lumïa est inclus avec l’Oracle, sans supplément. Choisissez l’adresse e-mail qui servira à y accéder, pour vous ou pour la personne à qui vous offrez le coffret. Après confirmation du paiement, connectez-vous à votre espace MediumIA avec cette adresse. Si vous n’avez pas encore de compte, créez votre espace puis vérifiez votre adresse e-mail. Vous retrouverez Lumïa sur mediumia.fr/lumia.</p>
          </div>
        </section>

        {/* ── Hero produit ── */}
        <section className="px-6 py-16 md:py-20 max-w-5xl mx-auto">
          <div className="flex flex-col md:flex-row gap-12 items-start">
            <div className="shrink-0 flex justify-center md:justify-start w-full md:w-auto">
              <img
                src="/images/oracle/cover.jpg"
                alt="Oracle Au-de-l’Âme — Sébastien Seguin"
                className="w-56 md:w-72 rounded-2xl border-2 shadow-lg"
                style={{ borderColor: '#C9A84C' }}
              />
            </div>
            <div className="flex-1">
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-3">Ma création originale</p>
              <h1 className="font-georgia font-medium text-3xl md:text-5xl leading-tight mb-2">Oracle Au-de-l’Âme</h1>
              <p className="font-georgia text-mist text-base mb-1">Jeu de 45 Cartes d'Éveil Intuitif</p>
              <p className="font-georgia text-xs text-gold italic mb-6">Guidance · Développement personnel · Connexion intérieure</p>
              <div className="flex items-baseline gap-3 mb-1">
                <span className="font-georgia text-4xl text-deep font-medium">29,90 €</span>
                <span className="font-georgia text-sm text-mist">+ 4,79 € de livraison</span>
              </div>
              <p className="font-georgia text-sm text-deep font-medium mb-1">Total : 34,69 € TTC livraison comprise en France métropolitaine</p>
              <p className="font-georgia text-xs text-mist mb-6">Expédition sous 5 jours ouvrés · Livraison France métropolitaine · <a href="/cgv-oracle" onClick={(e) => { e.preventDefault(); onNavigate('/cgv-oracle') }} className="text-gold hover:underline">Délais détaillés dans les CGV</a></p>
              <a href="#oracle-commande"
                className="inline-block font-georgia px-8 py-4 rounded-lg font-bold hover:opacity-90 transition-opacity"
                style={{ backgroundColor: '#C9A84C', color: '#1A1535' }}>
                Commander et payer — 34,69 € TTC
              </a>
              <p className="font-georgia text-[11px] text-mist mt-2">Livraison comprise en France métropolitaine · Paiement sécurisé via PayPal</p>
              <div className="mt-5"><OraclePurchase /></div>
              <PayPalGuestNotice className="mt-3" />
              <div className="mt-4 space-y-1">
                <p className="font-georgia text-[11px] text-mist leading-relaxed">
                  Droit de rétractation de 14 jours · <a href="/cgv-oracle" onClick={(e) => { e.preventDefault(); onNavigate('/cgv-oracle') }} className="text-gold hover:underline">CGV</a> · <a href="/confidentialite" onClick={(e) => { e.preventDefault(); onNavigate('/confidentialite') }} className="text-gold hover:underline">Confidentialité</a> · <a href="/retractation" onClick={(e) => { e.preventDefault(); onNavigate('/retractation') }} className="text-gold hover:underline">Rétractation</a>
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Description ── */}
        <section className="bg-deep/[0.04] px-6 py-14">
          <div className="max-w-4xl mx-auto">
            <p className="font-bodoni text-2xl md:text-3xl text-deep italic leading-relaxed mb-6 max-w-2xl">
              « Un oracle qui ne prédit pas : il révèle. »
            </p>
            <p className="font-georgia text-base text-deep/80 leading-relaxed mb-4 max-w-2xl">
              Un outil sacré conçu pour ouvrir votre intuition, éclairer vos choix et accompagner votre évolution intérieure. Les cartes portent une vibration claire, un message profond, et un symbole précis pour guider votre regard intérieur.
            </p>
            <p className="font-georgia text-base text-deep/80 leading-relaxed max-w-2xl">
              <strong className="text-deep">Lumïa, votre guide IA intégrée</strong>, a été conçue pour vous accompagner dans l’interprétation de vos tirages. Son accès public est temporairement indisponible.
            </p>
          </div>
        </section>

        {/* ── Contenu + Utilisation ── */}
        <section className="px-6 py-16 max-w-5xl mx-auto">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="border-2 border-gold/25 rounded-2xl p-7 bg-white/60">
              <p className="font-georgia font-medium text-deep text-base mb-4">Ce que contient l'oracle</p>
              <ul className="space-y-2.5">
                {[
                  '45 cartes — Format 7 × 12 cm',
                  'Papier 350g haute qualité',
                  'Impression recto-verso brillante',
                  'Illustrations haute résolution',
                  "Phrases d'activation sur chaque carte",
                  'QR codes → Lumïa (accès public temporairement indisponible) & méditations',
                  'Création originale française',
                ].map((item, i) => (
                  <li key={i} className="flex gap-3 items-start font-georgia text-sm text-deep/80">
                    <span className="text-gold shrink-0 mt-0.5">—</span>{item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-2 border-gold/25 rounded-2xl p-7 bg-white/60">
              <p className="font-georgia font-medium text-deep text-base mb-4">Comment l'utiliser</p>
              <ul className="space-y-2.5">
                {[
                  'Tirage du jour',
                  'Guidance sur une situation',
                  'Éclairage émotionnel',
                  'Méditation sur la carte',
                  'Travail intérieur',
                  'Accompagnement via Lumïa (actuellement indisponible)',
                ].map((item, i) => (
                  <li key={i} className="flex gap-3 items-start font-georgia text-sm text-deep/80">
                    <span className="text-gold shrink-0 mt-0.5">✦</span>{item}
                  </li>
                ))}
              </ul>
              <p className="font-georgia text-xs text-mist italic mt-5 leading-relaxed">
                Chaque carte agit comme une « porte intérieure » vers un état, une compréhension, une réponse.
              </p>
            </div>
          </div>

          {/* Lumïa */}
          <div className="mt-6 border-2 border-gold/30 rounded-2xl p-7 bg-deep/[0.03]">
            <p className="font-georgia font-medium text-deep text-base mb-1">Lumïa — Votre Guide IA Intégrée</p>
            <p className="font-georgia text-xs text-mist italic mb-4">Via QR code sur chaque carte · Accès public temporairement indisponible</p>
            <div className="grid sm:grid-cols-2 gap-x-8 gap-y-2 mb-4">
              {['Interpréter vos tirages', 'Approfondir le symbolisme', 'Clarifier les messages', 'Accompagner votre évolution', 'Offrir un éclairage personnalisé'].map((item, i) => (
                <div key={i} className="flex gap-2 items-start font-georgia text-sm text-deep/80">
                  <span className="text-gold shrink-0">✦</span>{item}
                </div>
              ))}
            </div>
            <p className="font-georgia text-sm text-mist italic leading-relaxed border-t border-gold/20 pt-4">
              Lumïa n'est pas une aide technique. C'est une présence, un miroir, une guidance douce et claire.
            </p>
          </div>

          {/* Transition ChronoSphère */}
          <div className="mt-6 border-2 border-gold/25 rounded-2xl p-7 bg-white/70">
            <p className="font-georgia text-[11px] uppercase tracking-[0.2em] text-gold mb-2">Après la carte, le temps</p>
            <h2 className="font-georgia font-medium text-2xl text-deep leading-tight mb-3">Envie d’explorer le moment autour de votre naissance ?</h2>
            <p className="font-georgia text-sm text-mist leading-relaxed mb-5">
              L’Oracle Au-de-l’Âme reste le dialogue avec vos cartes physiques. ChronoSphère ouvre une autre porte : date, heure, lieu de naissance, énergie actuelle et lignes de temps. Deux expériences distinctes, reliées par le même langage symbolique.
            </p>
            <a href="/chronosphere" className="font-georgia text-sm font-bold text-deep hover:text-gold">
              Entrer dans ChronoSphère →
            </a>
          </div>
        </section>

        {/* ── Tirage test ── */}
        <section className="px-6 py-16 max-w-3xl mx-auto">
          <div className="text-center mb-10">
            <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-3">Expérimenter</p>
            <h2 className="font-georgia font-medium text-2xl md:text-3xl leading-tight">Tirage test offert</h2>
          </div>
          <OracleTest />
        </section>

        {/* ── CTA final ── */}
        <section className="px-6 py-12 text-center border-t border-gold/20">
          <p className="font-georgia text-mist mb-6 text-sm">Convaincu ? Commandez l'oracle complet.</p>
          <p className="font-georgia text-sm text-deep mb-4 px-6">L’accès à Lumïa est inclus après confirmation du paiement.</p>
          <a href="#oracle-commande"
            className="inline-block font-georgia px-10 py-4 rounded-lg font-bold hover:opacity-90 transition-opacity text-lg"
            style={{ backgroundColor: '#C9A84C', color: '#1A1535' }}>
            Commander et payer — 34,69 € TTC
          </a>
          <p className="font-georgia text-xs text-mist mt-2">Livraison comprise en France métropolitaine · Paiement sécurisé via PayPal</p>
          <div className="mx-auto mt-3 max-w-xl text-left"><PayPalGuestNotice /></div>
          <div className="mt-6">
            <button onClick={onBack} className="font-georgia text-sm text-mist hover:text-deep transition-colors">
              ← Retour à MediumIA
            </button>
          </div>
        </section>

      </main>

      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
