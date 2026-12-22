// ═══ Programme officiel et manuels (module « programme ») ═══
// Le programme suit le Curriculum de l'Éducation de Base (CEB) : domaine → sous-domaine → activité, découpé en paliers.
// Chaque école a sa propre copie du programme (app.programme_objectifs) : elle charge le programme de départ ci-dessous
// pour un niveau, puis l'ajuste ou le complète depuis son guide pédagogique. Rien ici ne recopie un manuel d'éditeur :
// on garde seulement les titres des manuels choisis par l'école.

export const NIVEAUX_PROGRAMME = ["CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const ETAPE = { CI: 1, CP: 1, CE1: 2, CE2: 2, CM1: 3, CM2: 3 };

// Activités du CEB, rangées comme dans PLANETE (matière = code de REFERENTIEL_NOTES, sous = sous-matière PLANETE quand elle existe).
export const ACTIVITES = [
  { code: "langage", domaine: "Langue et communication", groupe: "Communication orale", nom: "Langage / expression orale", matiere: "co", sous: "Langage" },
  { code: "recitation", domaine: "Langue et communication", groupe: "Communication orale", nom: "Récitation", matiere: "co", sous: "Récitation" },
  { code: "lecture", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Lecture", matiere: "ce", sous: "Lecture" },
  { code: "lettres_sons", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Lettres et sons", matiere: "ce", sous: "Lecture", niveaux: ["CI", "CP"] },
  { code: "graphisme", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Graphisme et écriture", matiere: "ce", sous: "Écriture" },
  { code: "vocabulaire", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Vocabulaire", matiere: "ce", sous: null },
  { code: "grammaire", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Grammaire", matiere: "ce", sous: null },
  { code: "conjugaison", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Conjugaison", matiere: "ce", sous: null },
  { code: "orthographe", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Orthographe", matiere: "ce", sous: null },
  { code: "production", domaine: "Langue et communication", groupe: "Communication écrite", nom: "Production d'écrits", matiere: "ce", sous: "Production d'écrits" },
  { code: "numerique", domaine: "Mathématiques", groupe: "Mathématiques", nom: "Activités numériques", matiere: "maths", sous: "Activités numériques" },
  { code: "geometrie", domaine: "Mathématiques", groupe: "Mathématiques", nom: "Activités géométriques", matiere: "maths", sous: "Activités géométriques" },
  { code: "mesure", domaine: "Mathématiques", groupe: "Mathématiques", nom: "Activités de mesure", matiere: "maths", sous: "Activité de mesure" },
  { code: "problemes", domaine: "Mathématiques", groupe: "Mathématiques", nom: "Résolution de problèmes", matiere: "maths", sous: "Activités de résolution de problèmes" },
  { code: "histoire", domaine: "Éducation à la science et à la vie sociale", groupe: "Découverte du monde", nom: "Histoire", matiere: "ddm", sous: "Histoire" },
  { code: "geographie", domaine: "Éducation à la science et à la vie sociale", groupe: "Découverte du monde", nom: "Géographie", matiere: "ddm", sous: "Géographie" },
  { code: "ist", domaine: "Éducation à la science et à la vie sociale", groupe: "Découverte du monde", nom: "Initiation scientifique et technologique", matiere: "ddm", sous: "Initiation à la science et à la technologie" },
  { code: "milieu", domaine: "Éducation à la science et à la vie sociale", groupe: "Développement durable", nom: "Vivre dans son milieu", matiere: "edd", sous: "Vivre dans son milieu" },
  { code: "ensemble", domaine: "Éducation à la science et à la vie sociale", groupe: "Développement durable", nom: "Vivre ensemble", matiere: "edd", sous: "Vivre ensemble" },
  { code: "physiques", domaine: "Éducation physique, sportive et artistique", groupe: "Éducation physique et sportive", nom: "Activités physiques", matiere: "eps", sous: "Activités physiques" },
  { code: "sportives", domaine: "Éducation physique, sportive et artistique", groupe: "Éducation physique et sportive", nom: "Activités sportives", matiere: "eps", sous: "Activités sportives" },
  { code: "arts_plastiques", domaine: "Éducation physique, sportive et artistique", groupe: "Éducation artistique", nom: "Arts plastiques", matiere: "art", sous: "Arts plastiques" },
  { code: "musique", domaine: "Éducation physique, sportive et artistique", groupe: "Éducation artistique", nom: "Éducation musicale", matiere: "art", sous: "Éducation musicale" },
  { code: "arts_sceniques", domaine: "Éducation physique, sportive et artistique", groupe: "Éducation artistique", nom: "Arts scéniques", matiere: "art", sous: "Arts scéniques" },
];
export const CODES_ACTIVITES = ACTIVITES.map((a) => a.code);
const PAR_CODE = Object.fromEntries(ACTIVITES.map((a) => [a.code, a]));
export const activite = (code) => PAR_CODE[code] || null;
export const activitesDuNiveau = (niveau) => ACTIVITES.filter((a) => !a.niveaux || a.niveaux.includes(niveau));

// Disciplines pour le choix des manuels (une ligne par manuel, rangée par discipline).
export const DISCIPLINES_MANUELS = [
  { code: "lecture", nom: "Lecture" },
  { code: "lc", nom: "Langue et communication" },
  { code: "maths", nom: "Mathématiques" },
  { code: "ddm", nom: "Découverte du monde" },
  { code: "edd", nom: "Éducation au développement durable" },
  { code: "ecriture", nom: "Graphisme et écriture" },
  { code: "langue_nationale", nom: "Langue nationale" },
  { code: "anglais", nom: "Anglais" },
  { code: "arabe", nom: "Arabe et éducation religieuse" },
  { code: "autre", nom: "Autre" },
];
export const CODES_DISCIPLINES = DISCIPLINES_MANUELS.map((d) => d.code);

// Manuels repérés chez les éditeurs sénégalais (titres seulement). La liste officielle des manuels agréés n'est pas
// publiée en ligne : l'école vérifie auprès de son IEF. Sert de suggestions dans l'écran « Manuels ».
export const CATALOGUE_MANUELS = [
  ...["CI", "CP", "CE1", "CE2"].map((n) => ({ niveau: n, discipline: "lecture", titre: `Manuel de lecture ${n}`, editeur: "Didactikos" })),
  ...["CP", "CE2", "CM1", "CM2"].map((n) => ({ niveau: n, discipline: "lc", titre: `Langue et communication ${n}`, editeur: "Didactikos" })),
  ...NIVEAUX_PROGRAMME.map((n) => ({ niveau: n, discipline: "maths", titre: `Mathématiques ${n}`, editeur: "Didactikos" })),
  ...NIVEAUX_PROGRAMME.map((n) => ({ niveau: n, discipline: "ddm", titre: `Découverte du monde ${n}`, editeur: "Didactikos" })),
  ...["CI", "CP", "CE1", "CM1", "CM2"].map((n) => ({ niveau: n, discipline: "edd", titre: `Développement durable ${n}`, editeur: "Didactikos" })),
  { niveau: "CI", discipline: "lecture", titre: "Album de lecture CI-CP", editeur: "EENAS" },
  { niveau: "CP", discipline: "lecture", titre: "Album de lecture CI-CP", editeur: "EENAS" },
  { niveau: "CE1", discipline: "lecture", titre: "Album de lecture CE1-CE2", editeur: "EENAS" },
  { niveau: "CE2", discipline: "lecture", titre: "Album de lecture CE1-CE2", editeur: "EENAS" },
  ...NIVEAUX_PROGRAMME.map((n) => ({ niveau: n, discipline: "lc", titre: `Kotti Kotti, Yolli Yolli ${n} (cahier d'activités)`, editeur: "Enfance Éducation 3E" })),
  ...["CI", "CP"].map((n) => ({ niveau: n, discipline: "langue_nationale", titre: `Lecture Pour Tous ${n} (wolof, pulaar ou seereer)`, editeur: "Ministère de l'Éducation nationale" })),
];

// ── Programme de départ ──
// Rédigé d'après les guides pédagogiques du ministère (CEB, éditions 2016 ; Langue et communication, 2014).
// Seules les parties que l'on a pu lire sont reprises ; l'école complète le reste depuis son guide (« Ajouter une liste »).
// Format : [palier, activité, intitulé, contenus, séances]
const L = (palier, act, intitule, contenus = null, seances = null) => ({ palier, activite: act, intitule, contenus, seances });
const integration = (palier, theme) => L(palier, "production", `Intégration du palier ${palier} : ${theme}`, "Situation d'intégration : travail collectif, puis individuel avec aide, puis individuel sans aide ; remédiation", 2);

const SONS = (palier, sons, cursives = false) => [
  ...sons.map((s) => L(palier, "lettres_sons", `Reconnaître et écrire le son « ${s} »`, "Identifier le son à l'oral, le retrouver dans des mots, lire des syllabes et des mots", 2)),
  ...(cursives ? [L(palier, "graphisme", "Tracer les lettres étudiées en écriture cursive", "Lettres minuscules cursives des sons du palier", 2)] : []),
];

export const PROGRAMME_BASE = {
  CI: [
    L(1, "langage", "Se présenter, saluer une personne ou un groupe, prendre congé", "Formules de politesse, voici / voilà, au revoir", 4),
    L(1, "recitation", "Dire de mémoire une comptine courte", null, 2),
    L(1, "lecture", "Se familiariser avec l'écrit : repérer des mots, des phrases, des images", "Supports de la classe, étiquettes, album", 3),
    L(1, "lettres_sons", "Identifier les composantes sonores des mots", "Segmenter en syllabes, repérer un son", 3),
    L(1, "graphisme", "Réaliser des tracés de base (traits, boucles, ponts)", null, 4),
    integration(1, "communiquer pour entrer en contact"),
    L(2, "langage", "Demander et donner un renseignement : lieu, manière, moment, auteur, prix", null, 4),
    ...SONS(2, ["a", "i", "t", "o", "l"]),
    L(2, "lecture", "Lire des syllabes et des mots formés avec les sons étudiés", null, 3),
    L(2, "production", "Produire un énoncé simple, dicté ou écrit avec des mots-étiquettes", null, 2),
    integration(2, "demander et donner un renseignement"),
    L(3, "langage", "Exprimer un besoin, un sentiment, un avis, une préférence", null, 4),
    L(3, "recitation", "Dire de mémoire une comptine ou un poème court", null, 2),
    ...SONS(3, ["n", "e", "p", "d", "m", "b"]),
    L(3, "production", "Produire des énoncés pour exprimer un besoin ou une préférence", null, 2),
    integration(3, "exprimer ses besoins et ses préférences"),
    L(4, "langage", "Demander et donner une permission, demander et rendre un service", null, 4),
    ...SONS(4, ["f", "u", "ou", "é", "è", "s", "r", "au", "on"], true),
    L(4, "production", "Écrire des consignes simples pour faire faire une tâche", null, 2),
    integration(4, "demander une permission ou un service"),
  ],
  CP: [
    L(5, "langage", "Inviter quelqu'un, recommander quelque chose", null, 4),
    L(5, "recitation", "Dire de mémoire un poème court en respectant l'intonation", null, 2),
    L(5, "lecture", "Lire et comprendre une invitation, une recommandation", null, 3),
    L(5, "production", "Écrire une invitation courte", null, 2),
    integration(5, "inviter et recommander"),
    L(6, "langage", "Relater des actions, raconter un conte, reconstituer une histoire à partir d'une bande dessinée", null, 6),
    ...SONS(6, ["ch", "é", "f / ph", "s / ss", "g", "in / an"], true),
    L(6, "lecture", "Comprendre un texte narratif court", null, 3),
    L(6, "production", "Écrire quelques phrases pour raconter une histoire", null, 2),
    integration(6, "raconter"),
    L(7, "langage", "Décrire un objet, un lieu, un animal, une personne ; comparer", null, 4),
    ...SONS(7, ["tr", "pr", "ac", "oir", "fl", "pl", "el", "ec"]),
    L(7, "lecture", "Comprendre un texte descriptif court", null, 3),
    L(7, "production", "Écrire quelques phrases pour décrire", null, 2),
    integration(7, "décrire"),
    L(8, "langage", "Donner des ordres, interdire", null, 4),
    ...SONS(8, ["ette", "erre", "il", "ill", "oy", "ier", "ui", "oin", "sc", "h", "x"], true),
    L(8, "lecture", "Comprendre un texte injonctif court (règle, consigne, recette)", null, 3),
    L(8, "production", "Écrire des consignes ou une règle de vie", null, 2),
    integration(8, "faire agir"),
  ],
  CE1: [
    // Palier 1 : textes narratifs
    L(1, "langage", "Relater un événement vécu ou entendu", null, 3),
    L(1, "recitation", "Dire de mémoire un poème ou un texte en prose", null, 2),
    L(1, "lecture", "Comprendre des textes narratifs, lire avec fluidité", "Correspondances graphophonologiques, mots fréquents", 4),
    L(1, "vocabulaire", "Utiliser les mots du thème et les connecteurs du récit", "Familles de mots, ordre alphabétique", 3),
    L(1, "grammaire", "Reconnaître la phrase ; passer de la forme affirmative à la forme négative (ne… pas)", null, 2),
    L(1, "grammaire", "Distinguer nom propre et nom commun ; employer l'article", null, 2),
    L(1, "conjugaison", "Ordonner des actions dans le temps ; présent de l'indicatif (1er groupe, être, avoir)", null, 3),
    L(1, "orthographe", "Écrire les voyelles ; m devant m, b, p ; homophones a / à", "Comparer l'oral et l'écrit, dictée", 3),
    L(1, "graphisme", "Écrire les majuscules cursives A, M, N, T, U, V, O, Q", null, 2),
    L(1, "production", "Copier puis rédiger un texte narratif de 3 à 4 lignes", "Caractéristiques du récit, fiche de critères", 3),
    integration(1, "raconter"),
    // Palier 2 : textes descriptifs
    L(2, "langage", "Décrire un objet, un lieu, un animal", null, 3),
    L(2, "lecture", "Comprendre des textes descriptifs", null, 3),
    L(2, "vocabulaire", "Synonymes, intensité des mots, noms des parties d'un tout, suffixes ; découvrir le dictionnaire", null, 3),
    L(2, "grammaire", "Genre et nombre du nom ; adjectif qualificatif ; verbe et sujet", null, 3),
    L(2, "grammaire", "Pronoms personnels ; articles défini et indéfini ; adjectifs possessifs", null, 2),
    L(2, "conjugaison", "Imparfait et futur de l'indicatif (1er groupe, être, avoir)", null, 3),
    L(2, "orthographe", "Accord du verbe avec le sujet et de l'adjectif ; féminin ; pluriel des noms en -al ; homophones on / ont", null, 3),
    L(2, "graphisme", "Écrire les majuscules cursives P, B, D, F, R, L, S", null, 2),
    L(2, "production", "Copier puis rédiger un texte descriptif", null, 3),
    integration(2, "décrire"),
    // Palier 3 : textes injonctifs
    L(3, "langage", "Donner des consignes pour faire agir", null, 3),
    L(3, "lecture", "Comprendre des textes injonctifs", null, 3),
    L(3, "vocabulaire", "Verbes d'action des consignes, antonymes, préfixes, prépositions courantes", null, 3),
    L(3, "grammaire", "Phrase infinitive ; adverbe ; déterminants démonstratifs ; accords dans le groupe nominal", "il faut + infinitif, ne pas + infinitif", 3),
    L(3, "conjugaison", "Impératif présent (1er groupe) ; passé composé avec avoir et être", null, 3),
    L(3, "orthographe", "Pluriel des noms en -ou ; féminins en -er / -ère et -eur / -euse ; homophones et / est", null, 3),
    L(3, "graphisme", "Écrire les majuscules cursives C, E, G, I, J, K", null, 2),
    L(3, "production", "Copier puis rédiger un texte injonctif", null, 3),
    integration(3, "faire agir"),
  ],
  CE2: [],
  CM1: [
    // Palier 1 : textes narratifs
    L(1, "langage", "Raconter un fait vécu, faire un compte rendu de visite ou de réunion, relater un conte", null, 4),
    L(1, "recitation", "Dire de mémoire un poème ou un texte en prose", null, 2),
    L(1, "lecture", "Comprendre des textes narratifs, lire avec fluidité", null, 4),
    L(1, "grammaire", "Groupe sujet et groupe verbal ; phrase simple et phrase complexe", null, 3),
    L(1, "grammaire", "Propositions juxtaposées et coordonnées ; pronoms personnels sujets et compléments", null, 3),
    L(1, "conjugaison", "Passé simple des trois groupes, être et avoir ; passé simple et imparfait dans le récit", null, 4),
    L(1, "orthographe", "Ponctuation ; accord du verbe avec le sujet, y compris le sujet inversé", null, 3),
    L(1, "production", "Produire un texte narratif", null, 3),
    integration(1, "raconter"),
  ],
  CM2: [],
};

const slug = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
/** Objectifs de départ d'un niveau, avec un code stable (pour ne pas les charger deux fois). */
export const objectifsDeBase = (niveau) => {
  const vus = new Map();
  return (PROGRAMME_BASE[niveau] || []).map((o, i) => {
    // « é » et « è » donnent le même texte sans accents : un numéro départage les doublons.
    const k = `${niveau}.${o.palier}.${o.activite}.${slug(o.intitule)}`;
    const n = (vus.get(k) || 0) + 1;
    vus.set(k, n);
    return { ...o, ordre: (i + 1) * 10, base_code: n > 1 ? `${k}-${n}` : k };
  });
};
export const resumeBase = () => Object.fromEntries(NIVEAUX_PROGRAMME.map((n) => [n, (PROGRAMME_BASE[n] || []).length]));

// ── Validation ──
const err = (message) => Object.assign(new Error(message), { status: 400 });
const texte = (x, n) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
export const niveauValide = (n) => {
  if (!NIVEAUX_PROGRAMME.includes(n)) throw err("Niveau invalide (CI, CP, CE1, CE2, CM1 ou CM2).");
  return n;
};
export const objectifValide = (b, partiel = false) => {
  const o = {};
  if (!partiel || "niveau" in b) o.niveau = niveauValide(b.niveau);
  if (!partiel || "activite" in b) {
    if (!PAR_CODE[b.activite]) throw err("Activité inconnue.");
    o.activite = b.activite;
  }
  if (!partiel || "intitule" in b) {
    o.intitule = texte(b.intitule, 300);
    if (!o.intitule) throw err("L'objectif est vide.");
  }
  if ("contenus" in b) o.contenus = texte(b.contenus, 600) || null;
  if ("palier" in b) {
    const p = b.palier === "" || b.palier == null ? null : Number(b.palier);
    if (p !== null && !(Number.isInteger(p) && p >= 1 && p <= 12)) throw err("Palier invalide (1 à 12).");
    o.palier = p;
  }
  if ("seances" in b) {
    const s = b.seances === "" || b.seances == null ? null : Number(b.seances);
    if (s !== null && !(Number.isInteger(s) && s >= 1 && s <= 60)) throw err("Nombre de séances invalide (1 à 60).");
    o.seances = s;
  }
  if ("ordre" in b) o.ordre = Math.max(0, Math.min(100000, Number(b.ordre) || 0));
  if ("actif" in b) o.actif = b.actif !== false;
  return o;
};
/** Une liste collée (un objectif par ligne, puces et numéros retirés). */
export const lignesObjectifs = (txt) => String(txt || "").split(/\r?\n/)
  .map((l) => l.replace(/^\s*(?:[-–•*]|\d+[.)-]|[a-z][.)])\s*/i, "").replace(/\s+/g, " ").trim())
  .filter((l) => l.length >= 3).slice(0, 200).map((l) => l.slice(0, 300));

export const manuelValide = (b, partiel = false) => {
  const m = {};
  if (!partiel || "niveau" in b) m.niveau = niveauValide(b.niveau);
  if (!partiel || "discipline" in b) {
    if (!CODES_DISCIPLINES.includes(b.discipline)) throw err("Discipline inconnue.");
    m.discipline = b.discipline;
  }
  if (!partiel || "titre" in b) {
    m.titre = texte(b.titre, 160);
    if (!m.titre) throw err("Le titre du manuel est vide.");
  }
  if ("editeur" in b) m.editeur = texte(b.editeur, 100) || null;
  if ("edition" in b) m.edition = texte(b.edition, 60) || null;
  if ("isbn" in b) m.isbn = texte(b.isbn, 30) || null;
  if ("note" in b) m.note = texte(b.note, 300) || null;
  if ("a_fournir" in b) m.a_fournir = b.a_fournir !== false;
  return m;
};
/** Libellé du manuel sur la liste de fournitures : jamais d'année d'édition imposée (communiqué du ministère, nov. 2026). */
export const libelleFourniture = (m) => `${m.titre}${m.editeur ? ` (${m.editeur})` : ""}`;

export const moisValide = (m) => {
  if (m == null || m === "") return null;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m))) throw err("Mois invalide (AAAA-MM).");
  return String(m);
};

// ── Mois de l'année scolaire ──
/** Mois de l'année scolaire (« AAAA-MM »), du mois de début au mois de fin. */
export const moisAnnee = (debut, fin) => {
  const out = [];
  if (!debut || !fin) return out;
  let [y, m] = String(debut).slice(0, 7).split("-").map(Number);
  const [yf, mf] = String(fin).slice(0, 7).split("-").map(Number);
  while ((y < yf || (y === yf && m <= mf)) && out.length < 24) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1; if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

/**
 * Répartition automatique : les objectifs (dans l'ordre du programme) sont placés mois après mois.
 * Chaque activité avance à son propre rythme : ses séances sont étalées sur les mois disponibles.
 * deja = { objectif_id: mois } déjà placés (gardés) ; renvoie { objectif_id: mois } pour les objectifs à placer.
 */
export const repartirAuto = (objectifs, mois, deja = {}) => {
  const out = {};
  if (!mois.length) return out;
  const parAct = new Map();
  for (const o of objectifs) {
    if (!parAct.has(o.activite)) parAct.set(o.activite, []);
    parAct.get(o.activite).push(o);
  }
  for (const liste of parAct.values()) {
    const tri = [...liste].sort((a, b) => (a.palier ?? 99) - (b.palier ?? 99) || a.ordre - b.ordre || a.id - b.id);
    const poids = tri.map((o) => o.seances || 2);
    const total = poids.reduce((s, x) => s + x, 0) || 1;
    let cumul = 0;
    tri.forEach((o, i) => {
      const milieu = cumul + poids[i] / 2;
      cumul += poids[i];
      if (deja[o.id]) return;
      const k = Math.min(mois.length - 1, Math.floor((milieu / total) * mois.length));
      out[o.id] = mois[k];
    });
  }
  return out;
};

// ── Objectif du jour : activités probables d'un créneau de l'emploi du temps ──
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const REGLES = [
  ["langage", /langage|expression orale|communication orale|oral/], ["recitation", /recitation|poesie|comptine/],
  ["lettres_sons", /lettres?|sons?\b|graphophon/], ["lecture", /lecture|lire/], ["graphisme", /graphisme|ecriture|copie/],
  ["vocabulaire", /vocabulaire/], ["grammaire", /grammaire/], ["conjugaison", /conjugaison/], ["orthographe", /orthographe|dictee/],
  ["production", /production|redaction/], ["numerique", /numeri|calcul|nombre|operation/], ["geometrie", /geometri/],
  ["mesure", /mesure/], ["problemes", /probleme/], ["histoire", /histoire/], ["geographie", /geograph/],
  ["ist", /\bist\b|scien|technolog/], ["milieu", /milieu|vdsm|environnement|hygiene/], ["ensemble", /vivre ensemble|valeurs|civique/],
  ["physiques", /education physique|\beps\b|motricite/], ["sportives", /sport/], ["arts_plastiques", /dessin|plastique/],
  ["musique", /chant|musi/], ["arts_sceniques", /scenique|theatre/],
];
const GROUPES = [
  [/langue et communication|francais|\blc\b/, ["langage", "recitation", "lecture", "lettres_sons", "graphisme", "vocabulaire", "grammaire", "conjugaison", "orthographe", "production"]],
  [/math/, ["numerique", "geometrie", "mesure", "problemes"]],
  [/decouverte du monde|\bddm\b/, ["histoire", "geographie", "ist"]],
  [/developpement durable|\bedd\b/, ["milieu", "ensemble"]],
  [/artistique|\barts?\b/, ["arts_plastiques", "musique", "arts_sceniques"]],
];
/** Activités du programme qui correspondent au nom d'un créneau (« Activités numériques », « Lecture », « Maths »…). */
export const activitesDuCreneau = (nom) => {
  const n = norm(nom);
  const precis = REGLES.filter(([, re]) => re.test(n)).map(([c]) => c);
  if (precis.length) return [...new Set(precis)];
  const g = GROUPES.find(([re]) => re.test(n));
  return g ? g[1] : [];
};
