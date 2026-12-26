import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { sansTiretsLongs } from '../lib/sansTiretsLongs.js'
import { titreSansTiret } from '../src/lib/titreSansTiret.js'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const RDV_PUBLIC = ['RdvPublic.jsx', 'RdvDepositCheckout.jsx', 'BankTransferOption.jsx']

function pagesPubliques() {
  return readdirSync(new URL('src/', root), { recursive: true })
    .map((path) => `src/${path}`.replaceAll('\\', '/'))
    .filter((path) => /\.jsx?$/.test(path))
    // L'espace de gestion garde sa présentation.
    .filter((path) => !path.startsWith('src/components/rdv/') || RDV_PUBLIC.some((name) => path.endsWith(`/${name}`)))
    // Ces deux fichiers reconnaissent le tiret dans des textes déjà enregistrés.
    .filter((path) => !/(rdvServiceGroups|googleReviewsDisplay)\.js$/.test(path))
}

test('les pages publiques n’affichent aucun tiret long', () => {
  const pages = [...pagesPubliques(), 'index.html', 'public/404.html', 'public/cgv-formation.html', 'public/fondateur.html', 'public/rdv-solde.html']
  assert.ok(pages.length > 60)
  for (const path of pages) {
    const texte = read(path)
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|\s)\/\/.*$/gm, '')
    const ligne = texte.split('\n').find((line) => /[—–]|&[mn]dash;/.test(line))
    assert.equal(ligne, undefined, `${path} : ${ligne}`)
  }
})

test('un titre enregistré avec un tiret s’affiche sans, le reste ne bouge pas', () => {
  assert.equal(titreSansTiret('Libération — En présence'), 'Libération · En présence')
  assert.equal(titreSansTiret('Bien-être et rendez-vous'), 'Bien-être et rendez-vous')
  assert.equal(titreSansTiret(null), '')
})

test('les réponses écrites par l’IA sont nettoyées avant affichage', () => {
  assert.equal(sansTiretsLongs('Une porte — la vôtre — s’ouvre.'), 'Une porte, la vôtre, s’ouvre.')
  assert.match(read('api/mediumia-trial.js'), /sansTiretsLongs\(textFromOpenAIResponse\(data\)\)/)
  assert.match(read('api/mediumia-trial.js'), /reply: sansTiretsLongs\(reply\)/)
  assert.match(read('api/oracle-interpret.js'), /sansTiretsLongs\(answer\.text\)/)
  assert.match(read('lib/publicAssistant.js'), /sansTiretsLongs\(result\.reply\)/)
  assert.match(read('src/components/LumiaCollectorPage.jsx'), /\{sansTiretsLongs\(t\.answer\)\}/)
})
