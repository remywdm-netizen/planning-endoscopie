// Tests du moteur de devis d'anesthésie (devis-engine.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../devis-engine.js');

test('colonnes reconnues sur des exports usuels', () => {
  assert.deepEqual(
    E.detecterColonnes(['Nom', 'Prénom', 'Né(e) le', 'Date consultation', 'Date bloc', 'Examen', 'Caisse', 'Gastro-entérologue', 'MAR']),
    { nom: 0, prenom: 1, naissance: 2, dateBloc: 4, examen: 5, caisse: 6, endoscopiste: 7, mar: 8 });
  const m = E.detecterColonnes(['NOM PRENOM', 'DDN', 'Date RDV', 'Acte prévu', 'Régime', 'Opérateur']);
  assert.deepEqual(m, { nom: 0, naissance: 1, dateBloc: 2, examen: 3, caisse: 4, endoscopiste: 5 });
});

test("ligne d'en-tête trouvée sous un titre", () => {
  const l = [['Liste du 12/01'], [], ['Nom', 'Prénom', 'Examen'], ['DUPONT', 'Jean', 'Coloscopie']];
  assert.equal(E.trouverEntete(l), 2);
});

test('dates : formats français, ISO, série Excel, objets Date', () => {
  assert.equal(E.lireDate('05/03/1950'), '1950-03-05');
  assert.equal(E.lireDate('5-3-2027'), '2027-03-05');
  assert.equal(E.lireDate('2027-01-19'), '2027-01-19');
  assert.equal(E.lireDate(46406), '2027-01-19');
  assert.equal(E.lireDate(new Date(2027, 0, 19)), '2027-01-19');
  assert.equal(E.lireDate(new Date(2027, 0, 18, 23, 59, 30)), '2027-01-19');
  assert.equal(E.lireDate('31/02/2027'), null);
  assert.equal(E.lireDate(''), null);
});

test('montants', () => {
  assert.equal(E.lireMontant('1 234,50 €'), 1234.5);
  assert.equal(E.lireMontant('80'), 80);
  assert.equal(E.lireMontant(''), null);
  assert.equal(E.lireMontant('abc'), null);
  assert.equal(E.euros(1234.5), '1\u202f234,50\u00a0€');
});

const grille = [
  { examen: 'Coloscopie', caisse: '*', endoscopiste: '*', base: '50', depassement: '80' },
  { examen: 'Coloscopie', caisse: 'MSA', endoscopiste: '*', base: '50', depassement: '60' },
  { examen: 'Coloscopie', caisse: 'MSA', endoscopiste: 'Dr Martin', base: '50', depassement: '40' },
  { examen: 'Gastroscopie', caisse: '', endoscopiste: '', base: '40', depassement: '50' },
];

test('grille : la ligne la plus précise l\'emporte', () => {
  assert.equal(E.trouverTarif(grille, { examen: 'coloscopie', caisse: 'CPAM', endoscopiste: 'Dr Durand' }).depassement, '80');
  assert.equal(E.trouverTarif(grille, { examen: 'Coloscopie totale', caisse: 'MSA', endoscopiste: 'Dr Durand' }).depassement, '60');
  assert.equal(E.trouverTarif(grille, { examen: 'COLOSCOPIE', caisse: 'msa', endoscopiste: 'Dr MARTIN' }).depassement, '40');
  assert.equal(E.trouverTarif(grille, { examen: 'Gastroscopie', caisse: 'MSA' }).depassement, '50');
  assert.equal(E.trouverTarif(grille, { examen: 'Écho-endoscopie', caisse: 'MSA' }), null);
});

test('devis : total, dépassement forcé, caisses sans dépassement', () => {
  const p = { examen: 'Coloscopie', caisse: 'CPAM', dateBloc: '2027-01-19' };
  let d = E.calculerDevis(p, grille);
  assert.equal(d.total, 130);
  assert.deepEqual(d.alertes, []);
  d = E.calculerDevis({ ...p, depassementForce: 100 }, grille);
  assert.equal(d.total, 150);
  d = E.calculerDevis({ ...p, caisse: 'CPAM - C2S' }, grille, { caissesSansDepassement: E.CAISSES_SANS_DEPASSEMENT });
  assert.equal(d.depassement, 0);
  assert.equal(d.total, 50);
  assert.match(d.alertes[0], /interdit/);
  d = E.calculerDevis({ examen: 'Autre' }, grille);
  assert.equal(d.tarif, null);
  assert.equal(d.alertes.length, 2);
});

test('lecture des patients (lignes vides ignorées)', () => {
  const l = [['Nom', 'Prénom', 'Date bloc', 'Examen'], ['DUPONT', 'Jean', '19/01/2027', 'Coloscopie'], ['', '', '', ''], ['MARTIN', 'Léa', '', 'Gastroscopie']];
  const p = E.lirePatients(l, E.detecterColonnes(l[0]), 0);
  assert.equal(p.length, 2);
  assert.equal(p[0].dateBloc, '2027-01-19');
  assert.equal(p[1].ligne, 4);
});
