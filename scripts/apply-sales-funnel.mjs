import { readFile, writeFile } from 'node:fs/promises'

// Runs after the historical patches: their anchors remain intact.
async function insert(relative, anchor, addition) {
  const path = new URL('../' + relative, import.meta.url)
  const source = await readFile(path, 'utf8')
  if (source.includes(addition.trim())) return
  if (!source.includes(anchor)) throw new Error('Sales funnel patch drift: ' + relative)
  await writeFile(path, source.replace(anchor, anchor + addition))
}
const formationPath = new URL('../src/components/FormationPage.jsx', import.meta.url)
const formation = await readFile(formationPath, 'utf8')
if (!formation.includes('export { FormationExerciseLead }')) await writeFile(formationPath, formation + '\nexport { FormationExerciseLead }\n')
await insert('src/App.jsx', "import { QuizInvite } from './components/HomeGrowthPath'", "\nconst StartPracticePage = lazy(() => import('./components/StartPracticePage'))")
await insert('src/App.jsx', 'function pathToView(p) {', "\n  if (p === '/commencer' || p === '/commencer/') return 'commencer'")
await insert('src/App.jsx', '  const guardian = showGuardian ? <SiteGuardian /> : null', "\n  if (view === 'commencer') return <DeferredRoute><StartPracticePage onBack={backHome} onNavigate={legalNav} /></DeferredRoute>")
await insert('src/App.jsx', 'const ROUTE_META = {', "\n  commencer: { title: '3 exercices gratuits pour explorer votre sensibilité | MediumIA', description: 'Découvrez la méthode de Sébastien Seguin avec trois exercices gratuits par e-mail : intention, perception et discernement.', path: '/commencer' },")
await insert('src/App.jsx', '<QuizInvite onOpenQuiz={onOpenQuiz} onOpenOracle={onOpenOracle} />', `
        <section className="mx-auto max-w-3xl px-6 pt-12 text-center" aria-labelledby="home-practice-title">
          <h2 id="home-practice-title" className="font-georgia text-2xl font-medium text-deep">Commencez par une expérience offerte</h2>
          <p className="mt-3 font-georgia text-base leading-relaxed text-mist">Trois exercices par e-mail pour découvrir la méthode de Sébastien et explorer votre sensibilité avec discernement.</p>
          <a href="/commencer" className="mt-5 inline-flex min-h-[48px] items-center rounded-lg bg-deep px-6 py-4 font-georgia text-base font-bold text-gold">Recevoir mes 3 exercices gratuits</a>
        </section>`)
await insert('src/components/FormationPage.jsx', 'export default function FormationPage({ onBack, onNavigate }) {', `
  useEffect(() => {
    const target = window.location.hash.slice(1)
    if (!['offre', 'formation-decouverte'].includes(target)) return
    const frame = requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }))
    return () => cancelAnimationFrame(frame)
  }, [])
`)
console.log('MediumIA sales funnel: /commencer, shared opt-in, home invitation and route metadata applied')
