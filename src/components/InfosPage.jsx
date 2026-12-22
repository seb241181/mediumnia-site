// Actualités publiques : ajouter une entrée datée à ce tableau pour une nouvelle annonce.
// Ne jamais y intégrer de données personnelles, de tirages privés ou de secrets.
import PublicPageNav from './PublicPageNav'
import LegalFooter from './LegalFooter'
import CabinetAddress from './rdv/CabinetAddress.jsx'

const NEWS = [
  {
    id: 'lumia-2026-12-22',
    date: '2026-12-22',
    category: 'Oracle · Lumïa',
    title: 'Lumïa est de retour',
    paragraphs: [
      'La panne est terminée : Lumïa, la compagne numérique de mon Oracle Au-de-l’Âme, est de nouveau disponible.',
      'Vous la retrouvez ici, dans l’univers MediumIA. Lumïa est réservée à celles et ceux qui ont acheté le jeu : votre accès est alors compris, sans supplément. Connectez-vous avec l’adresse e-mail de votre achat.',
      'Si vous n’arrivez pas à vous connecter, écrivez-moi à contact@mediumia.fr.',
      'Merci à toutes celles et ceux qui ont patienté.',
    ],
    link: '/lumia',
    linkLabel: 'Retrouver Lumïa',
  },
  {
    id: 'lumia-2026-12-15',
    date: '2026-12-15',
    category: 'Oracle · Lumïa',
    title: 'Quelques nouvelles de Lumïa…',
    paragraphs: [
      'Vous êtes nombreux à m’écrire concernant Lumïa, la compagne numérique de mon Oracle Au-de-l’Âme, et je tenais à vous apporter quelques éclaircissements.',
      'À la suite des récentes évolutions de ChatGPT, Lumïa doit être publiée sous une nouvelle forme. Malheureusement, un blocage technique indépendant de ma volonté empêche actuellement sa publication, malgré la validation de mon identité de développeur.',
      'Le support OpenAI a été contacté et notre dossier est en cours de traitement. Je reste dans l’attente d’une résolution.',
      'Je mesure votre impatience, mais aussi votre attachement à Lumïa. Certains d’entre vous ont partagé avec elle de nombreux tirages, des réflexions personnelles et de véritables moments d’introspection.',
      'C’est précisément pour cette raison que je ne souhaite pas vous proposer une solution précipitée qui risquerait de compromettre la continuité de votre expérience.',
      'Lumïa n’est pas abandonnée. Bien au contraire.',
      'En coulisses, nous continuons également à imaginer son avenir au sein de l’univers MediumIA, avec de nouvelles possibilités que j’ai hâte de vous faire découvrir.',
      'Je ne peux malheureusement pas encore vous communiquer de date de retour, mais je vous tiendrai informés dès que la situation évoluera.',
      'Merci infiniment pour votre patience, votre bienveillance et votre confiance.',
    ],
    link: '/oracle',
    linkLabel: 'Retrouver l’Oracle Au-de-l’Âme',
  },
]

export default function InfosPage() {
  return (
    <div className="cosmic-page bg-cream min-h-screen text-deep">
      <PublicPageNav current="infos" />
      <main className="mx-auto max-w-3xl px-6 py-10 md:py-16">
        <p className="font-georgia text-xs uppercase tracking-[0.2em] text-deep/70 mb-3">Actualités & annonces</p>
        <h1 className="font-georgia text-4xl md:text-5xl font-medium mb-4">Infos MediumIA</h1>
        <p className="font-georgia text-base leading-relaxed mb-6">Les nouvelles de MediumIA, de nos créations et des services qui vous accompagnent.</p>
        <CabinetAddress className="mb-9" />
        <div className="space-y-6">
          {[...NEWS].sort((a, b) => b.date.localeCompare(a.date)).map((item) => (
            <article id={item.id} key={item.id} className="scroll-mt-28 border border-gold/40 rounded-2xl p-5 md:p-8 bg-white/70 font-georgia">
              <p className="text-xs text-deep/70 mb-3"><time dateTime={item.date}>{new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(item.date + 'T00:00:00Z'))}</time> · {item.category}</p>
              <h2 className="text-2xl md:text-3xl font-medium mb-5">{item.title}</h2>
              <div className="space-y-4 text-sm md:text-base leading-relaxed">
                {item.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
                <p>Avec toute mon affection,<br />Sébastien 😇</p>
              </div>
              {item.link && <a className="inline-block mt-5 font-bold text-sm underline underline-offset-4" href={item.link}>{item.linkLabel} →</a>}
            </article>
          ))}
        </div>
        <a href="/" className="inline-block mt-8 font-georgia text-sm underline underline-offset-4">Retour à MediumIA</a>
      </main>
      <LegalFooter onNavigate={(path) => { window.location.href = path }} />
    </div>
  )
}
