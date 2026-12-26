import { useEffect, useRef, useState } from 'react'
import LegalFooter from './LegalFooter'
import SiteNav from './SiteNav'
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import { CHANNELS, LABELS, FORMS, FREQUENCIES, SIGNALS, SITUATIONS, TITLES, DESCRIPTIONS, scorePerception, formatMean, toggleFirstSignal } from '../lib/quizPerceptionV3.js'
import { canvasToQuizFile, drawQuizStoryImage } from '../lib/quizShareImage.js'
import { storyAttributionUrl } from '../lib/mediumiaAttribution.js'
import { EXERCISES, QUIZ_CONSENT_VERSION, quizInvitation } from '../lib/quizInvitation.js'

function ShareResult({ result }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const text = 'Explorez votre paysage perceptif avec le questionnaire gratuit MediumIA.\n' + storyAttributionUrl('quiz')

  async function shareImage() {
    if (!result || busy) return
    setBusy(true)
    setNote('')
    try {
      const file = await canvasToQuizFile(await drawQuizStoryImage(document.createElement('canvas'), result))
      try { await navigator.clipboard?.writeText(storyAttributionUrl('quiz')) } catch {}
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text })
          trackMediumiaMetric('quiz_shared', 'quiz')
          setNote('Lien MediumIA traçable copié : vous pouvez l’ajouter en sticker Lien dans votre story.')
        } catch { /* partage annulé */ }
      } else {
        const url = URL.createObjectURL(file)
        const link = Object.assign(document.createElement('a'), { href: url, download: file.name })
        document.body.appendChild(link)
        link.click()
        link.remove()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        trackMediumiaMetric('quiz_shared', 'quiz')
        setNote('Image enregistrée : ajoutez-la à votre story Instagram, TikTok ou Facebook.')
      }
    } catch {
      setNote('L’image n’a pas pu être créée sur cet appareil.')
    } finally {
      setBusy(false)
    }
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(text)
      trackMediumiaMetric('quiz_shared', 'quiz')
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setNote('La copie n’est pas disponible sur cet appareil.')
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-gold/25 bg-white/70 p-5 text-center">
      <p className="font-georgia text-sm font-medium text-deep">Partagez votre paysage perceptif en story</p>
      <p className="mt-1 font-georgia text-xs text-mist">Votre résultat devient une image 1080 × 1920 prête pour Instagram, TikTok ou Facebook.</p>
      <button type="button" onClick={shareImage} disabled={busy} className="mt-4 w-full rounded-xl bg-deep px-5 py-3 font-georgia text-sm font-bold text-gold disabled:opacity-60">
        {busy ? 'Création de l’image…' : 'Partager mon résultat en story →'}
      </button>
      <button type="button" onClick={copyText} className="mt-2 w-full rounded-xl border border-gold/35 bg-white px-5 py-3 font-georgia text-sm text-deep">
        {copied ? 'Texte copié ✓' : 'Copier aussi le texte'}
      </button>
      {note && <p role="status" className="mt-2 font-georgia text-xs text-mist">{note}</p>}
    </div>
  )
}

// Même séquence que la page Formation : 3 exercices réellement issus du parcours,
// 3 e-mails seulement, consentement explicite enregistré avec sa source « quiz ».
// L'invitation s'adapte au résultat sur l'appareil : le résultat n'est jamais envoyé.
function ExerciseLead({ result }) {
  const invitation = quizInvitation(result)
  const section = useRef(null)
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)

  useEffect(() => {
    if (!section.current || typeof IntersectionObserver === 'undefined') return undefined
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      trackMediumiaMetric('quiz_email_optin_view', 'quiz')
    }, { rootMargin: '0px 0px -25% 0px' })
    observer.observe(section.current)
    return () => observer.disconnect()
  }, [])

  async function handleSubmit(event) {
    event.preventDefault()
    if (!consent || loading || done) return
    setLoading(true)
    setMessage('')
    setIsError(false)
    try {
      const res = await fetch('/api/oracle-interpret?mode=formation-email-sequence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), consent: true, origin: 'quiz', consentVersion: QUIZ_CONSENT_VERSION }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.status === 429) {
        setIsError(true)
        setMessage(body.message || 'Trop de demandes ont été effectuées. Merci de réessayer plus tard.')
        return
      }
      if (res.status === 409) {
        setMessage('Votre demande est déjà en cours. Vérifiez votre boîte e-mail dans quelques instants.')
        return
      }
      if (!res.ok) throw new Error(body.error || 'sequence_unavailable')
      setDone(true)
      if (body.status === 'already_subscribed') {
        setMessage('Cette adresse est déjà inscrite à la séquence des 3 exercices MediumIA.')
      } else {
        setMessage('C’est parti ✦ Le premier exercice arrivera dans quelques minutes, puis les deux suivants à J+2 et J+4.')
        trackMediumiaMetric('quiz_email_optin_completed', 'quiz')
      }
    } catch {
      setIsError(true)
      setMessage('La séquence n’a pas pu être programmée pour le moment. Merci de réessayer un peu plus tard.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section ref={section} className="mt-8 rounded-3xl border-2 border-gold/60 bg-white p-6 md:p-8" aria-labelledby="quiz-exercices-title">
      <p className="font-georgia text-[11px] uppercase tracking-[0.2em] text-gold">Votre prochaine étape · offerte</p>
      <h2 id="quiz-exercices-title" className="mt-2 font-georgia text-2xl font-medium leading-tight text-deep">{invitation.title}</h2>
      <p className="mt-3 font-georgia text-base leading-relaxed text-mist">{invitation.text}</p>
      <p className="mt-5 font-georgia text-sm font-bold text-deep">Vous recevez 3 exercices de la Formation :</p>
      <ul className="mt-2 divide-y divide-gold/20 font-georgia text-sm text-deep">
        {EXERCISES.map((exercise) => (
          <li key={exercise.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <span>
              <span className={exercise.id === invitation.exercise ? 'font-bold' : ''}>{exercise.name}</span>
              {exercise.id === invitation.exercise && <span className="my-1 block w-fit rounded-full bg-gold/20 px-2.5 py-0.5 text-xs">Pour votre résultat</span>}
              <span className="block text-xs text-mist">{exercise.time}</span>
            </span>
            <span className="shrink-0 text-right text-xs text-mist">{exercise.when}</span>
          </li>
        ))}
      </ul>
      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <div>
          <label htmlFor="quiz-exercise-email" className="mb-1.5 block font-georgia text-xs uppercase tracking-[0.15em] text-mist">Votre e-mail</label>
          <input
            id="quiz-exercise-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={done}
            placeholder="votre@email.com"
            className="w-full rounded-lg border-2 border-gold/25 bg-white px-4 py-3 font-georgia text-base text-deep transition-colors focus:border-gold/60 focus:outline-none disabled:opacity-60"
          />
        </div>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-gold/20 bg-cream/60 p-4">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} disabled={done} className="mt-1 h-4 w-4 accent-[#C9A84C]" />
          <span className="font-georgia text-sm leading-relaxed text-deep">
            Je souhaite recevoir gratuitement les 3 exercices MediumIA par e-mail et découvrir à la fin la Formation, ChronoSphère et l’Oracle. Je peux me désinscrire à tout moment.
          </span>
        </label>
        <p className="font-georgia text-xs leading-relaxed text-mist">
          3 e-mails seulement, aucune newsletter automatique. Votre résultat reste sur votre appareil. Consultez notre <a href="/confidentialite" className="text-deep underline">politique de confidentialité</a>.
        </p>
        <button type="submit" disabled={!consent || loading || done} className="w-full rounded-lg bg-gold px-6 py-3.5 font-georgia text-sm font-bold text-deep transition-opacity hover:opacity-90 disabled:opacity-45">
          {loading ? 'Programmation…' : done ? 'Mes 3 exercices sont programmés ✓' : 'Recevoir mes 3 exercices →'}
        </button>
        {email.trim() && !consent && !done && <p className="text-center font-georgia text-sm text-mist">Cochez la case pour recevoir vos exercices.</p>}
        {done && <p className="font-georgia text-sm text-mist">Vous ne trouvez pas nos exercices ? Vérifiez vos courriers indésirables (spams) et ajoutez sebastien@mail.mediumia.fr à vos contacts.</p>}
        {done && <a className="block rounded-lg bg-deep px-5 py-3 text-center font-bold text-gold" href="/formation#formation-decouverte">Découvrir le Module 1 à 29 €</a>}
        {message && <p role="status" className={`text-center font-georgia text-sm ${isError ? 'text-red-600' : 'text-deep'}`}>{message}</p>}
      </form>
    </section>
  )
}


export default function QuizSensibilitePage({onBack,onNavigate,onOpenFormation}) {
 const [mode,setMode]=useState('intro')
 const [step,setStep]=useState(0)
 const [answers,setAnswers]=useState({})
 const [signals,setSignals]=useState({})
 const heading=useRef(null)
 useEffect(()=>{trackMediumiaMetric('quiz_view','quiz')},[])
 useEffect(()=>{if(mode!=='intro'){heading.current?.focus();window.scrollTo(0,0)}},[mode,step])
 function start(){setAnswers({});setSignals({});setStep(0);setMode('play');trackMediumiaMetric('quiz_started','quiz')}
 const s=SITUATIONS[step]
 const complete=s.items.every(([id])=>Object.hasOwn(answers,id))&&(signals[step]?.length>0)
 function next(){if(!complete)return;if(step===3){setMode('result');trackMediumiaMetric('quiz_completed','quiz')}else setStep(step+1)}
 const r=mode==='result'?scorePerception(answers,signals):null
 return <div className="cosmic-page cosmic-page--network min-h-screen bg-cream text-deep font-georgia">
 <SiteNav current="decouvrir" onHome={onBack} onOpenFormation={onOpenFormation}/>
 <main className="mx-auto max-w-3xl px-5 pb-20 pt-28 md:pt-32">
 <p className="text-xs uppercase tracking-[0.22em] text-gold">MediumIA · Les Quatre Portes · Version exploratoire</p>
 <h1 className="mt-2 text-3xl font-medium leading-tight md:text-5xl">Quel est votre canal de perception ?</h1>
 {mode==='intro'&&<section className="mt-5">
 <p className="text-base leading-relaxed text-mist">Voir, entendre intérieurement, ressentir dans le corps, comprendre d’un coup : chacun peut reconnaître certaines de ces formes de pensée et de perception. Ce questionnaire explore celles que vous remarquez le plus facilement aujourd’hui. Il ne révèle pas un don et ne détermine pas l’origine d’une impression.</p>
 <p className="mt-4 text-sm text-mist">4 situations · 16 affirmations · résultat gratuit sans e-mail. Pensez à ces derniers mois et à votre vie ordinaire. Il n’y a pas de bonne réponse.</p>
 <button type="button" onClick={start} className="mt-7 w-full rounded-xl bg-deep px-6 py-4 font-bold text-gold">Commencer le questionnaire →</button>
 <p className="mt-3 text-xs text-mist">Vos réponses ne sont pas envoyées au serveur. Les statistiques de fréquentation ne contiennent pas vos réponses.</p>
 </section>}
 {mode==='play'&&<section className="mt-6">
 <div className="flex items-center justify-between text-sm text-mist"><span>Situation {step+1} / 4</span>{step>0&&<button type="button" onClick={()=>setStep(step-1)} className="underline">← Précédente</button>}</div>
 <div className="mt-2 h-2 rounded-full bg-deep/10"><div className="h-full rounded-full bg-gold" style={{width:((step+1)*25)+'%'}}/></div>
 <h2 tabIndex={-1} ref={heading} className="mt-5 text-2xl font-medium focus:outline-none">{s.title}</h2>
 <p className="mt-2 text-sm text-mist">Dans cette situation, à quelle fréquence remarquez-vous ces expériences ?</p>
 {s.items.map(([id,c,question])=><fieldset key={id} className="mt-4 rounded-2xl border border-gold/25 bg-white/80 p-4">
 <legend className="sr-only">Affirmation {id}</legend><p className="leading-relaxed">{question}</p>
 <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">{FREQUENCIES.map(([v,label])=><label key={v} className={'flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm '+(answers[id]===v?'border-gold bg-gold/15':'border-gold/20')}><input type="radio" name={'frequency-'+id} checked={answers[id]===v} onChange={()=>setAnswers(a=>({...a,[id]:v}))} className="accent-[#C9A84C]"/>{label}</label>)}</div>
 </fieldset>)}
 <fieldset className="mt-5 rounded-2xl border border-gold/30 bg-white/80 p-4"><legend className="px-2 font-bold">Premier signal</legend><p className="leading-relaxed">Lorsque quelque chose se présente spontanément, sous quelle(s) forme(s) le remarquez-vous d’abord ? Vous pouvez cocher plusieurs perceptions si elles apparaissent ensemble.</p>
 <div className="mt-3 grid gap-2">{SIGNALS.map(([v,label])=><label key={v} className={'flex min-h-[44px] cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm '+(signals[step]?.includes(v)?'border-gold bg-gold/15':'border-gold/20')}><input type="checkbox" name={'signal-'+step} checked={Boolean(signals[step]?.includes(v))} onChange={()=>setSignals(a=>({...a,[step]:toggleFirstSignal(a[step],v)}))} className="accent-[#C9A84C]"/>{v==='multiple'?'Plusieurs en même temps, sans pouvoir préciser lesquelles':label}</label>)}</div><p className="mt-3 text-xs text-mist">« Rien de particulier », « Je ne sais pas » et « Plusieurs sans précision » sont des réponses exclusives.</p></fieldset>
 <button type="button" disabled={!complete} onClick={next} className="mt-6 w-full rounded-xl bg-deep px-6 py-4 font-bold text-gold disabled:opacity-45">{step===3?'Voir mon paysage perceptif →':'Situation suivante →'}</button>
 {!complete&&<p className="mt-2 text-xs text-mist">Répondez à chaque affirmation et au premier signal pour poursuivre. « Je ne sais pas » est une réponse valable.</p>}
 </section>}
 {r&&<section className="mt-6">
 <div className="rounded-3xl bloc-clair p-6 md:p-8"><p className="text-xs uppercase tracking-[0.2em] text-gold">Votre paysage perceptif</p><h2 tabIndex={-1} ref={heading} className="mt-3 text-3xl font-medium focus:outline-none">{TITLES[r.kind]}</h2>
 {r.tendencies.length>0&&<p className="mt-2 text-lg text-gold">{r.tendencies.map(c=>LABELS[c]).join(' · ')}</p>}
 <p className="mt-4 leading-relaxed">{DESCRIPTIONS[r.kind]}</p><p className="mt-3 text-sm text-cream/80">Ces noms sont des repères de la tradition médiumnique, pas des diagnostics. Les seuils de classement sont provisoires.</p></div>
 <h3 className="mt-7 text-xl font-medium">Fréquence de vos expériences</h3>
 <ul className="mt-4 space-y-4">{CHANNELS.map(c=>{const x=r.channels[c];return <li key={c}><div className="flex flex-wrap items-baseline justify-between gap-1 text-sm"><span>{LABELS[c]} · {FORMS[c]}</span><span>{formatMean(x.mean)} · {x.count}/4 réponses valides</span></div>{x.mean!==null&&<div className="mt-2 h-2 rounded-full bg-deep/10"><div className="h-full rounded-full bg-gold" style={{width:(x.mean/3*100)+'%'}}/></div>}</li>})}</ul>
 <ExerciseLead result={r}/>
 <details className="mt-7 rounded-2xl border border-gold/30 bg-white/70 p-5"><summary className="cursor-pointer text-lg font-medium">Voir mon premier signal déclaré</summary>
 <p className="mt-2 text-sm text-mist">Compté séparément sur les quatre situations, sans modifier votre score de fréquence. Plusieurs formes peuvent être cochées dans une même situation : les comptes peuvent donc totaliser plus de quatre. La ligne « Plusieurs en même temps » inclut aussi les réponses multiples explicites.</p>
 <ul className="mt-3 space-y-2">{SIGNALS.map(([k,label])=><li key={k} className="flex justify-between gap-3 text-sm"><span>{label}</span><span>{r.first[k]} / 4</span></li>)}</ul></details>
 <p className="mt-6 rounded-xl border border-gold/25 bg-white/70 p-4 text-sm leading-relaxed">Pendant sept jours, notez vos impressions spontanées, leur contexte et ce que vous pouvez vérifier ensuite, sans les transformer en certitudes. Votre profil n’est pas une identité figée.</p>
 <blockquote className="mt-7 border-l-2 border-gold pl-5 text-base italic leading-relaxed">« Il est essentiel de ne pas vous enfermer dans une case prédéfinie. »<footer className="mt-2 text-sm not-italic text-mist">Sébastien Seguin, Module 2 de la Formation MediumIA</footer></blockquote>
 <ShareResult result={r}/>
 <div className="mt-8 rounded-3xl border border-gold/30 bg-white/70 p-6"><h2 className="text-2xl font-medium">Poursuivre à votre rythme</h2><p className="mt-2 text-sm text-mist">La Découverte comprend le Module 1 complet, ses exercices et son carnet. 29 € TTC, déduits des 597 € si vous choisissez ensuite la formation complète.</p><a href="/formation#formation-decouverte" className="mt-4 inline-flex min-h-[48px] items-center rounded-lg bg-gold px-6 font-bold">Découvrir le Module 1 à 29 €</a></div>
 <a href="/" className="mt-6 flex min-h-[48px] w-full items-center justify-center rounded-xl border border-gold/40 bg-white px-5 py-3 font-bold">Découvrir MediumIA →</a>
 <button type="button" onClick={start} className="mt-3 w-full rounded-xl border border-gold/40 bg-white px-5 py-3">Refaire le questionnaire</button>
 </section>}
 <p className="mt-12 text-xs leading-relaxed text-mist">Ce questionnaire est exploratoire, pas un diagnostic : il ne mesure pas un don et ne prédit rien. Il n’a pas fait l’objet d’une validation scientifique.</p>
 </main><LegalFooter onNavigate={onNavigate}/></div>
}
