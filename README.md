# Planning consultations d'anesthésie — T4 2026

Le site s'ouvre directement sur le planning, protégé par le code d'accès **C2026** (simple barrière côté navigateur : le site restant public, ne pas y mettre de données sensibles).

Adresse : `https://remywdm-netizen.github.io/planning-endoscopie/`

| Fichier | Rôle |
|---|---|
| `index.html` | Page du site : affichage du planning hebdomadaire, décompte, totaux, export CSV |
| `consultations-engine.js` | Moteur de génération : règles, indisponibilités, fériés, overrides (section `DEFAULT_CONFIG`) |
| `lib/xlsx.full.min.js` | Lecteur Excel (SheetJS 0.18.5, licence Apache-2.0), embarqué pour fonctionner sans CDN |
| `excel-export.js` | Remplissage du modèle Excel du service (onglet Planning Excel) |
| `lib/exceljs.min.js` | ExcelJS 4.4.0 (licence MIT), chargé à la demande pour écrire l'Excel en gardant la mise en forme |
| `google-sheet/Code.gs` | Script Apps Script à coller dans le Google Sheet (synchronisation) |
| `devis.html` / `devis-autonome.html` | Générateur de devis d'anesthésie hors ligne (voir plus bas) ; `devis-autonome.html` est la version en un seul fichier, produite par `node tools/build-devis.js` |
| `devis-engine.js` | Moteur du générateur de devis : reconnaissance des colonnes, dates, grille de tarifs |
| `tests/consultations.test.js` | Vérification automatique des règles (`node --test tests/*.test.js`) |

Règles encodées : report de bloc (mardi → lundi suivant, jeudi-C1 → mardi suivant ; le MAR doit être disponible ce jour de bloc, sinon il ne peut pas faire la consultation), exclusivité RW/SG/GR sur mardi et jeudi-C1, plafond 2/semaine (RW jusqu'à 3 uniquement pour éviter un « Autre MAR »), équilibrage par priorités (GR : au moins 30 % des consultations libérales), fériés 02/11 (Toussaint reportée), 19/11 et 08/12, overrides de la semaine du 28/09.

Onglets de la page (les textes d'aide s'affichent avec ❓) :
- **📅 Planning** : planning hebdomadaire, décompte, totaux, export CSV. **Cliquer sur une case** pour forcer un praticien (titulaire, « Autre MAR » ou praticien externe comme AFR) ou revenir au calcul automatique, ou **🚫 Fermer ce créneau** (pas de consultation ce jour-là, pas de report de bloc, non compté dans le décompte ; « Automatique » le rouvre). Un créneau forcé est conservé même hors règles (une alerte l'indique) et les autres créneaux sont recalculés autour.
- **🚫 Indisponibilités** : choisir un MAR puis cliquer sur les jours (ou saisir une période) ; le planning est recalculé immédiatement.
- **📥 Consult. libérales** : pour chaque consultation libérale, saisir avec des menus déroulants le **nombre de patients par jour de bloc** (ou importer un fichier Excel avec la date de consultation et la date de bloc, voir `modele_consultations_liberales.xlsx`). Le MAR de la consultation choisie (mardi, mercredi, lundi-C1 ou C2, jeudi-C1 ou C2) doit être présent chaque jour de bloc de ses patients ; ce bloc a lieu le matin, il peut donc consulter l'après-midi du même jour. **Donner…** confie tout ou partie des patients d'un jour de bloc à un autre MAR, présent le jour de la consultation et au bloc ce jour-là (échange entre tous les MAR sauf ceux cochés « autonome » dans l'onglet MAR — GR par défaut : il assure seul ses patients, ne donne ni ne reçoit) ; **Reprendre** annule. Les règles du mardi et du jeudi restent prioritaires ; parmi les MAR possibles, le planning retient celui qui a **le moins de patients à donner** et affiche, par consultation, le nombre de patients à donner selon chaque MAR. Les colonnes d'identité patient ne sont pas enregistrées.
- **⚙️ Réglages → 📊 Planning Excel** : charger le modèle Excel du service (ex. « Planning semaine 41.xlsx »), cocher les semaines, puis **Générer** : un classeur avec une feuille par semaine (n° ISO), au format exact du modèle (mise en forme, formules, annuaire conservés). Sont remplis : Consultations d'anesthésie → ENDOSCOPIES, bloc ENDOSCOPIES du matin (report du mardi / jeudi-C1 et patients libéraux), ABSENTS (indisponibilités des MAR), dates, n° de semaine, jours fériés. Le modèle reste dans le navigateur : il n'est jamais publié.
- **⚙️ Réglages → 👨‍⚕️ MAR** : ajouter ou retirer un MAR titulaire (2 à 6), modifier ses initiales, sa couleur, son plafond hebdomadaire et sa **part minimale des consultations libérales** (mardi + jeudi-C1 ; GR : au moins 30 % par défaut, arrondi au créneau supérieur — 30 % de 25 → 8 ; les autres se partagent le reste à égalité ; alerte si le minimum est impossible). Un MAR ajouté entre aussitôt dans la rotation et l'équilibrage du décompte. Un changement d'initiales est reporté sur les indisponibilités et les créneaux forcés.

### ☁️ Synchronisation Google Sheet (onglet MAR)

Toute la saisie se fait sur le site. Un Google Sheet connecté conserve les réglages (partagés par tous les postes) et affiche le planning (onglet « Planning ») et le décompte (onglet « Décompte »).

1. Créer un Google Sheet, puis **Extensions → Apps Script** : coller `google-sheet/Code.gs` et remplacer `A-CHANGER` par un code secret.
2. **Déployer → Nouveau déploiement → Application Web** ; exécuter en tant que « Moi », accès « Tout le monde » ; autoriser.
3. Sur le site, onglet MAR → coller l'URL `…/exec` et le code secret → **Connecter**. Pour les autres postes : **🔗 Copier le lien de connexion** et l'envoyer à l'équipe ; ouvrir ce lien connecte le poste automatiquement.

Pour les autres postes : **🔗 Copier le lien de connexion** et l'envoyer à l'équipe ; ouvrir ce lien connecte le poste automatiquement. Après avoir changé le code dans le script : Déployer → Gérer les déploiements → ✏️ → Nouvelle version → Déployer.

Chaque modification est envoyée au Sheet ; chaque poste relit le Sheet à l'ouverture (la modification la plus récente l'emporte). Aucune identité patient n'est envoyée.

**Protections contre la perte de données** : un poste n'envoie rien tant qu'il n'a pas relu le Sheet ; un envoi qui effacerait beaucoup de données (réglages vides ou revenus à l'origine) est bloqué par le site et par le script, et demande confirmation ; le script garde des sauvegardes datées (feuille masquée `_sauvegardes`, 60 dernières) et le navigateur ses 10 dernières versions, restaurables avec **🕘 Versions précédentes**.

Sans Google Sheet, les modifications sont enregistrées dans le navigateur (localStorage). Pour les partager : **Exporter la configuration (JSON)** puis **Importer** sur l'autre poste. Les valeurs d'origine sont dans `DEFAULT_CONFIG` (`consultations-engine.js`).

**Journées passées** : figées automatiquement (🔒) dès qu'elles sont passées ; les modifications ultérieures ne changent que les jours à venir. Cliquer sur une case passée permet de la **corriger à la main** (MAR, Autre MAR, praticien externe ou pas de consultation).

### 🧾 Générateur de devis d'anesthésie (hors ligne)

`devis-autonome.html` : télécharger ce fichier et l'ouvrir par double-clic sur le poste de consultation ; il fonctionne sans internet (lecteur Excel intégré). Aussi en ligne : `…/planning-endoscopie/devis.html`.

1. **⚙️ Réglages** (une fois par poste, ou Exporter/Importer le JSON) : établissement, anesthésistes (nom, RPPS, secteur), **grille de tarifs examen × caisse × endoscopiste** (code CCAM, base Sécu, dépassement ; « * » = toutes ; la ligne la plus précise l'emporte), caisses sans dépassement (C2S, AME… : dépassement ramené à 0), mentions.
2. **Déposer la liste de consultation** (export Excel ou CSV du logiciel) : les colonnes sont reconnues d'après les en-têtes et modifiables.
3. Vérifier le tableau (alertes en jaune, dépassement modifiable par patient), puis **🖨️ Imprimer** → « Enregistrer au format PDF » : un devis par page, en 1 ou 2 exemplaires.

La liste des patients n'est ni enregistrée ni envoyée : elle reste dans la page et disparaît à sa fermeture. Seuls les réglages sont mémorisés dans le navigateur. Après modification de `devis.html` ou `devis-engine.js` : `node tools/build-devis.js` pour régénérer `devis-autonome.html`.
