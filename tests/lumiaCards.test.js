import test from 'node:test'
import assert from 'node:assert/strict'
import { extractLumiaCards, lumiaDraftCards, isNewLumiaDraw } from '../lib/lumiaCards.js'

const catalog = [
  { number: 3, title: 'Le souffle sacré' },
  { number: 17, title: 'Le miroir de l’âme' },
  { number: 40, title: 'L’ultime détachement' },
  { number: 9, title: 'Le Seuil' },
  { number: 14, title: 'La Voix' },
  { number: 33, title: 'Flamboiement' },
]
const cards = text => extractLumiaCards(text, catalog)

test('Lumïa : cartes racontées comme un tirage physique déjà fait', () => {
  assert.deepEqual(cards('J’ai tiré la 17, la 3 et la 40 sur mon déménagement'), [17, 3, 40])
  assert.deepEqual(cards('j\'ai tiré 17, 3 et 40 pour mon travail'), [17, 3, 40])
  assert.deepEqual(cards('J’ai tiré les cartes 5 et 12'), [5, 12])
  assert.deepEqual(cards('Carte 22 : est-ce le moment de partir ?'), [22])
  assert.deepEqual(cards('n°8 puis n°0 sur ma relation'), [8, 0])
  assert.deepEqual(cards('17, 3, 40 — mon couple'), [17, 3, 40])
  assert.deepEqual(cards('Tirage : 1 - 2 - 3'), [1, 2, 3])
  assert.deepEqual(cards('J’ai tiré une carte, la 44'), [44])
})
test('Lumïa : cartes reconnues par leur titre, dans l’ordre du message', () => {
  assert.deepEqual(cards('J’ai eu le miroir de l’âme puis la 3'), [17, 3])
  assert.deepEqual(cards('L\'ultime détachement et le souffle sacré pour mon deuil'), [40, 3])
  assert.deepEqual(cards('La carte du seuil sur mon nouveau poste'), [9])
  assert.deepEqual(cards('Je suis au seuil d’une décision'), [])
})
test('Lumïa : les nombres ordinaires ne deviennent pas des cartes', () => {
  assert.deepEqual(cards('J’ai 40 ans et 2 enfants'), [])
  assert.deepEqual(cards('J’ai tiré 3 cartes sur mon travail'), [])
  assert.deepEqual(cards('Le 12 décembre à 14h, la 2e fois'), [])
  assert.deepEqual(cards('Pour la 3e année, 50 % de mon temps'), [])
  assert.deepEqual(cards('J’ai tiré 3 cartes : 17, 4 et 9'), [17, 4, 9])
  assert.deepEqual(cards('La 45 et la 99 n’existent pas, la 12 oui'), [12])
  assert.deepEqual(cards('Et pour la suite ?'), [])
})
test('Lumïa : un tirage de sept cartes au plus, sans doublon', () => {
  assert.deepEqual(cards('cartes 1, 2, 3, 4, 5, 6, 7, 8 et 1'), [1, 2, 3, 4, 5, 6, 7])
  assert.deepEqual(cards('la 17 … encore la 17'), [17])
})
test('Lumïa : une relance complète le tirage, un nouveau tirage le remplace', () => {
  assert.deepEqual(lumiaDraftCards([17, 3], [], 'Et pour la suite ?'), [17, 3])
  assert.deepEqual(lumiaDraftCards([17, 3], [22], 'J’ajoute une carte de clarification, la 22'), [17, 3, 22])
  assert.deepEqual(lumiaDraftCards([17, 3], [5, 8], 'Nouveau tirage : la 5 et la 8 sur mon travail'), [5, 8])
  assert.equal(isNewLumiaDraw('Autre tirage, cette fois sur ma famille'), true)
})

test('Lumïa : titres d’un seul mot reconnus avec leur majuscule ou après « tiré »', () => {
  assert.deepEqual(extractLumiaCards('J’ai tiré Le Miroir de l’âme et La Voix.', catalog), [17, 14])
  assert.deepEqual(extractLumiaCards('La Voix puis Flamboiement', catalog), [14, 33])
  assert.deepEqual(extractLumiaCards('j’ai tiré la voix', catalog), [14])
  assert.deepEqual(extractLumiaCards('Il a perdu la voix et le seuil de la porte est cassé', catalog), [])
})

test('Lumïa : la carte 0 est reconnue, en chiffre ou en lettres', () => {
  assert.deepEqual(extractLumiaCards('J’ai tiré la 0 et la 3', catalog), [0, 3])
  assert.deepEqual(extractLumiaCards('j’ai tiré la zéro et la 17', catalog), [0, 17])
  assert.deepEqual(extractLumiaCards('Carte zéro, je suis à zéro d’énergie', catalog), [0])
})

test('Lumïa : dictée iPhone française, chiffres et nombres écrits dans le bon ordre', () => {
  assert.deepEqual(cards("j'ai pris quatre cartes, la 12, la 33, la 42 et la une"), [12, 33, 42, 1])
  assert.deepEqual(cards('La zéro, la une, la douze et la quarante-deux'), [0, 1, 12, 42])
  assert.deepEqual(cards('J’ai tiré la quarante deux, la 7, la vingt et une puis la 0'), [42, 7, 21, 0])
  assert.deepEqual(cards('J’ai tiré vingt et un, la trente-trois et la quarante deux'), [21, 33, 42])
  assert.deepEqual(cards('Douze, 33 et quarante-deux'), [12, 33, 42])
  assert.deepEqual(cards('La quarante-cinq et la douze'), [12])
  assert.deepEqual(cards('La quatre-vingt-douze, la soixante-dix et la douze'), [12])
  assert.deepEqual(cards('la vingt et une, la vingt-et-un et la zéro'), [21, 0])
  for (const [number, word] of [[0,'zéro'],[1,'une'],[12,'douze'],[42,'quarante-deux']]) {
    assert.deepEqual(cards('la '+word), [number])
  }
})

test('Lumïa : dictée française, nombres de cartes et expressions ordinaires exclus', () => {
  for (const message of ['J’ai tiré quatre cartes', 'Je travaille depuis douze ans',
    'Le douze décembre', 'J’ai tiré une idée de cette réflexion', 'la une du journal',
    'La douzaine', 'la douze ans']) assert.deepEqual(cards(message), [], message)
  assert.deepEqual(cards('Je n’ai pas tiré la douze, mais la une'), [1])
  assert.deepEqual(cards('J’ai tiré quatre cartes : la douze, la 33, la quarante-deux et la une'), [12,33,42,1])
})
