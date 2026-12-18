// Moteur du générateur de devis d'anesthésie (devis.html).
// Fonctions pures, sans accès au réseau ni au stockage : testables avec node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DevisEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Champs reconnus dans la liste de consultation. Les expressions portent sur
  // l'en-tête normalisé (minuscules, sans accents ni ponctuation).
  const CHAMPS = [
    { id: 'nom',          libelle: 'Nom (ou nom prénom)', requis: true },
    { id: 'prenom',       libelle: 'Prénom',              requis: false },
    { id: 'naissance',    libelle: 'Date de naissance',   requis: false },
    { id: 'dateBloc',     libelle: "Date d'intervention", requis: false },
    { id: 'examen',       libelle: 'Examen',              requis: true },
    { id: 'caisse',       libelle: 'Caisse / couverture', requis: false },
    { id: 'endoscopiste', libelle: 'Endoscopiste',        requis: false },
    { id: 'mar',          libelle: 'Anesthésiste (MAR)',  requis: false },
  ];
  // Pour chaque champ, des motifs du plus sûr au moins sûr.
  const MOTIFS = {
    mar:          [/anesth/, /\bmar\b/],
    naissance:    [/naissance/, /\bddn\b/, /\bne e? le\b/],
    dateBloc:     [/^date.*(bloc|interv|examen|acte|endoscop|operat|rdv|rendez)/, /bloc|rdv|rendez vous/, /^date(?!.*(consult|naiss|creat|saisie|modif))/],
    caisse:       [/caisse|regime|organisme|couverture|\bamo\b/, /\bsecu|securite sociale|mutuelle|\bc2s\b|\bcmu\b/],
    endoscopiste: [/endoscop|gastro/, /operateur|chirurgien/, /praticien|medecin/],
    prenom:       [/^prenoms?( (du )?patient)?$/],
    nom:          [/^(nom|patient|nom (du )?patient|nom (de naissance|d usage|usuel|marital))$/, /\bnom\b|patient|identite/],
    examen:       [/examen|acte|geste|procedure/, /libelle|motif|ccam|intervention/],
  };

  function norm(s) {
    return String(s == null ? '' : s)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9*]+/g, ' ').trim();
  }

  // Associe chaque champ à une colonne (index) d'après les en-têtes.
  function detecterColonnes(entetes) {
    const h = (entetes || []).map(norm);
    const map = {}, prises = new Set();
    for (let niveau = 0; niveau < 3; niveau++) {
      for (const id of Object.keys(MOTIFS)) {
        if (map[id] != null) continue;
        const re = MOTIFS[id][niveau];
        if (!re) continue;
        const i = h.findIndex((t, k) => t && !prises.has(k) && re.test(t));
        if (i >= 0) { map[id] = i; prises.add(i); }
      }
    }
    return map;
  }

  // Trouve la ligne d'en-tête : la première ligne (parmi les 15 premières) qui
  // permet de reconnaître le nom et l'examen, sinon la première ligne non vide.
  function trouverEntete(lignes) {
    for (let i = 0; i < Math.min(15, lignes.length); i++) {
      const m = detecterColonnes(lignes[i] || []);
      if (m.nom != null && m.examen != null) return i;
    }
    return Math.max(0, lignes.findIndex(l => (l || []).some(v => String(v == null ? '' : v).trim())));
  }

  const pad = n => String(n).padStart(2, '0');

  // Date (objet Date, numéro de série Excel, « jj/mm/aaaa », « aaaa-mm-jj ») → « aaaa-mm-jj ».
  function lireDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) {
      if (isNaN(v)) return null;
      // SheetJS crée des dates à minuit heure locale, parfois décalées de quelques
      // minutes (fuseaux historiques) : arrondir au jour le plus proche
      const use = new Date(v.getFullYear(), v.getMonth(), v.getDate() + (v.getHours() >= 12 ? 1 : 0));
      return `${use.getFullYear()}-${pad(use.getMonth() + 1)}-${pad(use.getDate())}`;
    }
    if (typeof v === 'number' && isFinite(v)) {
      if (v < 1 || v > 100000) return null;
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2}|\d{4})\b/);
    if (m) {
      let a = +m[3];
      if (m[3].length === 2) a += a > (new Date().getFullYear() % 100) ? 1900 : 2000;
      return valide(a, +m[2], +m[1]);
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return valide(+m[1], +m[2], +m[3]);
    if (/^\d+(\.\d+)?$/.test(s)) return lireDate(+s);
    return null;
  }
  function valide(a, mo, j) {
    const d = new Date(Date.UTC(a, mo - 1, j));
    if (d.getUTCFullYear() !== a || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j) return null;
    return `${a}-${pad(mo)}-${pad(j)}`;
  }
  function dateFr(iso) {
    if (!iso) return '';
    const [a, m, j] = iso.split('-');
    return `${j}/${m}/${a}`;
  }

  // Montant saisi (« 1 234,50 », « 80 € », 80.5) → nombre (centimes arrondis), null si vide.
  function lireMontant(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) / 100 : null;
    const s = String(v).replace(/[€\s\u00a0\u202f]/g, '').replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    return Math.round(parseFloat(s) * 100) / 100;
  }
  function euros(n) {
    const v = (Math.round((n || 0) * 100) / 100).toFixed(2).split('.');
    return v[0].replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + ',' + v[1] + '\u00a0€';
  }

  // Un critère de la grille vide ou « * » accepte toute valeur.
  // Score : égalité 3, l'un contient l'autre (mots entiers) 2, joker 1, sinon pas de correspondance.
  function scoreCritere(regle, valeur) {
    const r = norm(regle);
    if (!r || r === '*') return 1;
    const v = norm(valeur);
    if (!v) return 0;
    if (r === v) return 3;
    const pr = ` ${r} `, pv = ` ${v} `;
    if (pv.includes(pr) || pr.includes(pv)) return 2;
    return 0;
  }

  // Ligne de la grille la plus précise pour (examen, caisse, endoscopiste).
  // L'examen doit correspondre (pas de joker), sauf ligne « * » explicite.
  function trouverTarif(grille, cible) {
    let best = null, bestScore = 0;
    for (const g of grille || []) {
      const se = scoreCritere(g.examen, cible.examen);
      const sc = scoreCritere(g.caisse, cible.caisse);
      const sp = scoreCritere(g.endoscopiste, cible.endoscopiste);
      if (!se || !sc || !sp) continue;
      // Priorité : examen, puis caisse, puis endoscopiste
      const score = se * 100 + sc * 10 + sp;
      if (score > bestScore) { best = g; bestScore = score; }
    }
    return best;
  }

  // Transforme la feuille (tableau de lignes) en patients.
  function lirePatients(lignes, mapping, enteteIdx) {
    const out = [];
    const cell = (l, id) => (mapping[id] == null ? '' : l[mapping[id]]);
    const txt = v => (v instanceof Date ? dateFr(lireDate(v)) : String(v == null ? '' : v).trim());
    for (let i = enteteIdx + 1; i < lignes.length; i++) {
      const l = lignes[i] || [];
      const nom = txt(cell(l, 'nom'));
      const examen = txt(cell(l, 'examen'));
      if (!nom && !examen) continue;
      out.push({
        ligne: i + 1,
        nom, prenom: txt(cell(l, 'prenom')),
        naissance: lireDate(cell(l, 'naissance')),
        naissanceBrute: txt(cell(l, 'naissance')),
        dateBloc: lireDate(cell(l, 'dateBloc')),
        examen, caisse: txt(cell(l, 'caisse')),
        endoscopiste: txt(cell(l, 'endoscopiste')),
        mar: txt(cell(l, 'mar')),
      });
    }
    return out;
  }

  // Calcule le devis d'un patient. Retourne aussi les alertes à afficher.
  function calculerDevis(p, grille, opts) {
    opts = opts || {};
    const t = trouverTarif(grille, p);
    const alertes = [];
    if (!t) alertes.push('aucun tarif dans la grille');
    else if (lireMontant(t.base) == null && lireMontant(t.depassement) == null && p.depassementForce == null)
      alertes.push('montants non renseignés dans la grille');
    const base = t ? (lireMontant(t.base) || 0) : 0;
    let dep = t ? (lireMontant(t.depassement) || 0) : 0;
    if (p.depassementForce != null) dep = p.depassementForce;
    const sansDep = opts.caissesSansDepassement || [];
    if (dep > 0 && sansDep.some(c => scoreCritere(c, p.caisse) >= 2)) {
      alertes.push(`dépassement interdit (${p.caisse}) : ramené à 0`);
      dep = 0;
    }
    if (!p.dateBloc) alertes.push("date d'intervention manquante");
    return {
      tarif: t, code: t ? (t.code || '') : '', libelle: t ? (t.libelle || t.examen || p.examen) : p.examen,
      base, depassement: dep, total: Math.round((base + dep) * 100) / 100, alertes,
    };
  }

  const GRILLE_DEFAUT = [
    { examen: 'Coloscopie',      caisse: '*', endoscopiste: '*', code: '', libelle: 'Anesthésie pour coloscopie',      base: '', depassement: '' },
    { examen: 'Gastroscopie',    caisse: '*', endoscopiste: '*', code: '', libelle: 'Anesthésie pour gastroscopie',    base: '', depassement: '' },
    { examen: 'Écho-endoscopie', caisse: '*', endoscopiste: '*', code: '', libelle: 'Anesthésie pour écho-endoscopie', base: '', depassement: '' },
  ];
  const CAISSES_SANS_DEPASSEMENT = ['C2S', 'CMU', 'CMU-C', 'ACS', 'AME'];

  return {
    CHAMPS, GRILLE_DEFAUT, CAISSES_SANS_DEPASSEMENT,
    norm, detecterColonnes, trouverEntete, lireDate, dateFr, lireMontant, euros,
    scoreCritere, trouverTarif, lirePatients, calculerDevis,
  };
});
