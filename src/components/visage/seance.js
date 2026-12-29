import reperes from '../../data/visageGuideAudio.json'
import { APAISER, ETAPES, choixAuToucher, etapeSuivante } from '../../lib/visageGuide.js'

const DOSSIER = '/audio/visage-guide/'
const FICHIERS = [...ETAPES.map((e) => e.id), APAISER.id, 'ambiance', 'oui']
const sources = {}

// Les voix sont chargées pendant la lecture de l'accueil : une fois les yeux
// fermés, une coupure de réseau n'interrompt plus la séance.
export function prechargerVoix() {
  FICHIERS.forEach((nom) => {
    if (sources[nom]) return
    sources[nom] = `${DOSSIER}${nom}.mp3`
    fetch(sources[nom]).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) sources[nom] = URL.createObjectURL(b) }).catch(() => {})
  })
}
const source = (nom) => sources[nom] || `${DOSSIER}${nom}.mp3`

// Déroulé sonore : un lecteur pour la voix, un pour la nappe, un pour le « oui ».
// Tous démarrent dans le toucher de départ, sinon l'iPhone refuse le son.
export function creerSeance({ onEtape, onFin, onPause, onApaise }) {
  const voix = new Audio(); const fond = new Audio(); const oui = new Audio()
  let etape = null; let avant = null; let reponses = {}; let repondu = false; let minuteur = 0; let ecran = null; let arrete = false; let enPause = false
  fond.loop = true

  const garderEcran = async () => { try { ecran = await navigator.wakeLock?.request('screen') } catch { ecran = null } }
  const lancer = (a) => a.play()?.catch?.(() => { if (!arrete && a === voix) pause() })

  function jouer(e) {
    clearTimeout(minuteur)
    if (arrete) return
    if (!e) { const r = reponses; arreter(true); onFin(r); return }
    etape = e; repondu = false
    voix.src = source(e.id); onEtape(e); lancer(voix)
  }
  const suite = () => jouer(etapeSuivante(etape.id, reponses))
  voix.onerror = () => pause()
  voix.onended = () => { if (etape === APAISER) onApaise(); else if (!repondu) suite() }

  // Un toucher n'importe où : « oui » à la proposition que la voix vient de dire.
  function toucher() {
    if (arrete || enPause || repondu || etape?.type !== 'question') return false
    const deja = etape.plusieurs ? reponses[etape.id] || [] : []
    const choix = choixAuToucher(reperes[etape.id].options, voix.currentTime, deja)
    if (!choix) return false
    if (etape.titre) reponses = { ...reponses, [etape.id]: etape.plusieurs ? [...deja, choix] : choix }
    oui.currentTime = 0; oui.play()?.catch?.(() => {})
    // Une seconde réponse est possible : la voix continue ses propositions.
    if (etape.plusieurs && deja.length + 1 < etape.plusieurs) return true
    repondu = true
    setTimeout(() => { if (repondu) voix.pause() }, 450)
    minuteur = setTimeout(suite, 1900)
    return true
  }

  function pause() {
    if (arrete || enPause) return
    enPause = true; clearTimeout(minuteur); voix.pause(); fond.pause(); onPause(true)
  }
  function reprendre() {
    enPause = false; onPause(false); garderEcran(); fond.play()?.catch?.(() => {})
    if (repondu) minuteur = setTimeout(suite, 900)
    else lancer(voix)
  }
  // Arrêt en douceur : la voix en cours se tait, celle du retour au calme prend sa place.
  function apaiser() {
    if (arrete || etape === APAISER) return
    if (enPause) { enPause = false; onPause(false) }
    avant = etape; garderEcran(); fond.play()?.catch?.(() => {}); jouer(APAISER)
  }
  // Doigt laissé par erreur : on reprend au début de l'étape interrompue.
  function reprendreSeance() {
    if (!avant) return
    enPause = false; onPause(false); garderEcran(); fond.play()?.catch?.(() => {}); jouer(avant)
  }
  const visibilite = () => { if (document.hidden) pause() }

  function commencer() {
    document.addEventListener('visibilitychange', visibilite)
    fond.src = source('ambiance'); oui.src = source('oui'); oui.load()
    fond.play()?.catch?.(() => {}); garderEcran(); jouer(ETAPES[0])
  }
  // garderFond : la nappe continue jusqu'à la découverte du portrait.
  function arreter(garderFond = false) {
    arrete = true; clearTimeout(minuteur); voix.onended = null; voix.onerror = null; voix.pause()
    document.removeEventListener('visibilitychange', visibilite)
    ecran?.release?.().catch?.(() => {}); ecran = null
    if (!garderFond) fond.pause()
  }
  return { commencer, toucher, pause, reprendre, apaiser, reprendreSeance, arreter, couperFond: () => fond.pause() }
}
