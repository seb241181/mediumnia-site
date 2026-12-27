import { readFile, writeFile } from 'node:fs/promises'

const appPath = new URL('../src/App.jsx', import.meta.url)
const chronospherePath = new URL('../src/components/ChronospherePage.jsx', import.meta.url)
const footerPath = new URL('../src/components/LegalFooter.jsx', import.meta.url)

function replaceRequired(source, before, after, label) {
  if (source.includes(after)) return source
  if (!source.includes(before)) throw new Error(`MediumIA route/CRO patch drift: ${label}`)
  return source.replace(before, after)
}

let app = await readFile(appPath, 'utf8')

app = replaceRequired(
  app,
  `import SiteGuardian from './components/SiteGuardian'`,
  `import SiteGuardian from './components/SiteGuardian'\nimport { reseauPractitioners } from './data/reseauPractitioners.js'`,
  'route SEO practitioner data import',
)

const routeSeoHelpers = `const ROUTE_META = {
  home: {
    title: 'MediumIA : Médiumnité, formation, consultations & réseau',
    description: 'MediumIA réunit formation à la médiumnité, consultations, Chronosphère, Oracle Au-de-l’Âme et réseau de praticiens du spirituel et du bien-être.',
  },
  formation: {
    title: 'Formation à la médiumnité consciente | MediumIA',
    description: 'Découvrez l’accompagnement MediumIA : 25 modules, 84 exercices guidés, assistant personnel et 12 mois d’accès pour structurer votre pratique médiumnique.',
  },
  oracle: {
    title: 'Oracle Au-de-l’Âme : coffret de 45 cartes et tirage offert | MediumIA',
    description: 'Le coffret de 45 cartes créé par Sébastien Seguin, avec l’accès à Lumïa compris : 34,69 € livraison comprise. Premier tirage offert.',
  },
  chronosphere: {
    title: 'ChronoSphère 999 : Cycles, lignes de temps & thème astral | MediumIA',
    description: 'Explorez les lignes de temps possibles avec mon Oracle des Lignes de Temps, relié à votre thème natal, au ciel du moment et à trois cartes choisies par vos nombres.',
  },
  'chronosphere-example': {
    title: 'Exemple de tirage Chronosphère 999 | MediumIA',
    description: 'Découvrez comment je relie mon Oracle des Lignes de Temps, votre thème natal et le ciel du moment pour explorer plusieurs trajectoires possibles avec ChronoSphère.',
  },
  'chronosphere-max': {
    title: 'ChronoSphère MAX : Suivre votre Ligne de Temps en 3 lectures | MediumIA',
    description: 'Suivez une même situation dans le temps : 3 lectures reliées, mémoire du suivi, comparaison de ce qui persiste ou évolue, tempérament solaire et synthèse finale.',
  },
  pro: {
    title: 'MediumIA Pro : Assistants IA pour les professionnels de l’accompagnement',
    description: 'MediumIA Pro prépare des assistants IA et des outils pour les professionnels de l’accompagnement, du bien-être et de la médiumnité. Rejoignez la liste prioritaire.',
  },
  'reseau-dir': {
    title: 'Réseau MediumIA : Trouver un praticien',
    description: 'Découvrez les praticiens du Réseau MediumIA et trouvez un accompagnement selon votre besoin, votre pratique et votre localisation.',
  },
  'reseau-form': {
    title: 'Rejoindre le Réseau MediumIA : Praticiens',
    description: 'Présentez votre pratique et rejoignez le Réseau MediumIA, pensé pour relier praticiens et personnes en recherche d’accompagnement.',
  },
  conferences: {
    title: 'Conférences MediumIA : la prochaine date est à venir',
    description: 'Les conférences en direct de Sébastien Seguin sur la médiumnité. La prochaine date sera annoncée ici. En attendant, découvrez trois exercices offerts et les vidéos.',
  },
  ateliers: {
    title: 'Ateliers en présence avec Sébastien Seguin : 2027 | MediumIA',
    description: 'Sébastien Seguin, médium, prépare le retour des ateliers en présence en 2027. Dites-lui si l’idée vous plaît : c’est gratuit et sans engagement.',
  },
  'cartes-cadeaux': {
    title: 'Cartes cadeaux MediumIA : Offrir une consultation ou ChronoSphère',
    description: 'Offrez une consultation, un montant libre, une lecture ChronoSphère ou un coffret. Carte à imprimer ou envoyée par e-mail à la date de votre choix, valable 12 mois.',
  },
  'defi-intuition': {
    title: 'Défi Intuition : Exercice d’intuition du jour | MediumIA',
    description: 'Un exercice d’intuition gratuit chaque jour : cinq cartes, une seule cache l’Étoile. Écoutez votre premier ressenti, gardez votre série et partagez votre score.',
  },
  videos: {
    title: 'Vidéos sur la médiumnité : Sébastien Seguin | MediumIA',
    description: 'Je réponds en vidéo aux questions qui reviennent sur la médiumnité, les ressentis, l’intuition, les défunts et le déroulement d’une guidance.',
  },
  'rdv-public': {
    title: 'Rendez-vous avec Sébastien Seguin, médium dans le Nord et en visio',
    description: 'Consultation avec Sébastien Seguin, médium : au cabinet de Lederzeele, entre Saint-Omer et Dunkerque, ou en visio. Choisissez votre séance et votre créneau en ligne.',
  },
  question: {
    title: 'Guidance par e-mail : posez votre question à un médium | MediumIA',
    description: 'Posez votre question à Sébastien Seguin et recevez sa réponse personnelle par e-mail, sans rendez-vous.',
  },
  avis: {
    title: 'Avis clients | MediumIA',
    description: 'Avis vérifiés et modérés sur les consultations, la formation, l’Oracle et ChronoSphère MediumIA. Positifs comme négatifs, publiés du plus récent au plus ancien.',
  },
}

function ensureHeadElement(selector, create) {
  let node = document.head.querySelector(selector)
  if (!node) {
    node = create()
    document.head.appendChild(node)
  }
  return node
}

function routeMeta(view) {
  if (view === 'reseau-profile') {
    const slug = window.location.pathname.split('/').filter(Boolean)[1] || ''
    const practitioner = reseauPractitioners.find((item) => item.id === slug)
    if (practitioner) {
      return {
        title: practitioner.name + ', ' + practitioner.role + ' | Réseau MediumIA',
        description: 'Découvrez le profil de ' + practitioner.name + ', ' + practitioner.role + (practitioner.city ? ' à ' + practitioner.city : '') + ', membre du Réseau MediumIA.',
      }
    }
  }
  // Seule la page de Sébastien porte ce titre : /rdv/<autre> garde celui du site.
  if (view === 'rdv-public' && window.location.pathname.split('/')[2] !== 'sebastien-seguin') return ROUTE_META.home
  return ROUTE_META[view] || ROUTE_META.home
}

function applyRouteMeta(view) {
  const meta = routeMeta(view)
  const pathname = window.location.pathname
  const canonicalPath = pathname === '/' ? '/' : (pathname.endsWith('/') ? pathname.slice(0, -1) : pathname)
  const canonicalUrl = 'https://mediumia.fr' + canonicalPath
  const isPrivate = view === 'rdv-dashboard' || view === 'rdv-cancellation' || pathname.startsWith('/avis/moderation') || pathname.startsWith('/carte-cadeau/')

  document.title = meta.title

  const description = ensureHeadElement('meta[name="description"]', () => {
    const node = document.createElement('meta')
    node.setAttribute('name', 'description')
    return node
  })
  description.setAttribute('content', meta.description)

  const robots = ensureHeadElement('meta[name="robots"]', () => {
    const node = document.createElement('meta')
    node.setAttribute('name', 'robots')
    return node
  })
  robots.setAttribute('content', isPrivate ? 'noindex,follow' : 'index,follow,max-image-preview:large')

  const canonical = ensureHeadElement('link[rel="canonical"]', () => {
    const node = document.createElement('link')
    node.setAttribute('rel', 'canonical')
    return node
  })
  canonical.setAttribute('href', canonicalUrl)

  for (const [property, content] of [
    ['og:title', meta.title],
    ['og:description', meta.description],
    ['og:url', canonicalUrl],
  ]) {
    const node = ensureHeadElement('meta[property="' + property + '"]', () => {
      const element = document.createElement('meta')
      element.setAttribute('property', property)
      return element
    })
    node.setAttribute('content', content)
  }

  for (const [name, content] of [
    ['twitter:title', meta.title],
    ['twitter:description', meta.description],
  ]) {
    const node = ensureHeadElement('meta[name="' + name + '"]', () => {
      const element = document.createElement('meta')
      element.setAttribute('name', name)
      return element
    })
    node.setAttribute('content', content)
  }
}

`

app = replaceRequired(
  app,
  `function pathToView(p) {`,
  `${routeSeoHelpers}function pathToView(p) {`,
  'route SEO helpers',
)

app = replaceRequired(
  app,
  `  useEffect(() => {\n    const onPop = () => setView(pathToView(window.location.pathname))\n    window.addEventListener('popstate', onPop)\n    return () => window.removeEventListener('popstate', onPop)\n  }, [])`,
  `  useEffect(() => {\n    const onPop = () => setView(pathToView(window.location.pathname))\n    window.addEventListener('popstate', onPop)\n    return () => window.removeEventListener('popstate', onPop)\n  }, [])\n\n  useEffect(() => {\n    applyRouteMeta(view)\n  }, [view])`,
  'route SEO effect',
)

await writeFile(appPath, app)

let chronosphere = await readFile(chronospherePath, 'utf8')
// Les textes sur la naissance et le choix des nombres vivent désormais dans la page.

chronosphere = replaceRequired(
  chronosphere,
  `                  Heure exacte`,
  `                  Heure exacte de naissance`,
  'Chronosphere birth-time label',
)

chronosphere = replaceRequired(
  chronosphere,
  `                    <span className={\`mt-1 block font-georgia text-xs \${selectedProduct === 'pack3' ? 'text-cream/70' : 'text-mist'}\`}>3 tirages</span>`,
  `                    <span className={\`mt-1 block font-georgia text-xs \${selectedProduct === 'pack3' ? 'text-cream/70' : 'text-mist'}\`}>3 tirages · les suivants quand vous voulez</span>`,
  'Chronosphere pack card value',
)

chronosphere = replaceRequired(
  chronosphere,
  `                      ? 'Votre achat comprend 3 tirages Chronosphère, utilisables maintenant ou plus tard.'`,
  `                          ? 'Votre achat comprend 3 tirages ChronoSphère. Après chaque lecture, l’e-mail contient votre lien personnel pour reprendre les tirages restants quand vous le souhaitez.'`,
  'Chronosphere pack resume value before payment',
)

chronosphere = replaceRequired(
  chronosphere,
  `                        : 'Un paiement unique pour 3 tirages complets avec envoi de chaque compte rendu par e-mail.'}`,
  `                        : 'Un paiement unique pour 3 tirages complets. Après chaque lecture, l’e-mail contient votre lien personnel pour reprendre les tirages restants.'}`,
  'Chronosphere pack resume value payment',
)

await writeFile(chronospherePath, chronosphere)

let footer = await readFile(footerPath, 'utf8')

footer = replaceRequired(
  footer,
  `      <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 font-georgia text-[11px] text-mist/60">`,
  `      <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 font-georgia text-xs text-mist/60 sm:gap-x-3 sm:text-[11px]">`,
  'mobile footer spacing',
)

footer = footer.replaceAll(
  `className="hover:text-gold transition-colors"`,
  `className="inline-flex min-h-11 items-center rounded-lg px-2 hover:text-gold transition-colors"`,
)

await writeFile(footerPath, footer)

console.log('MediumIA route/CRO sprint: per-route SEO, Chronosphere clarity and mobile footer applied')