// Reprise des données d'un ancien logiciel : élèves (n'importe quel fichier Excel ou CSV, dont le modèle d'import
// PLANETE) et notes des bulletins. Fonctions pures, sans écran : lecture des colonnes, correspondances proposées,
// conversion des valeurs (dates, sexe, oui / non…). L'écran laisse l'école corriger chaque choix avant l'envoi.

export const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const cle = (s) => sansAccent(s).replace(/[^a-z0-9]/g, "");

// Texte d'une case Excel (texte enrichi, formule, lien…). Les dates restent des Date.
export const valeurCellule = (v) => {
  if (v == null) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.text != null) return String(v.text);
    if (v.result !== undefined) return valeurCellule(v.result);
    if (v.error) return "";
    return "";
  }
  return v;
};
export const texte = (v) => {
  v = valeurCellule(v);
  if (v instanceof Date) return dateIso(v) || "";
  return String(v ?? "").replace(/\s+/g, " ").trim();
};

// Lignes nettoyées : cases lues, colonnes vides de fin retirées, lignes vides gardées (pour garder le n° de ligne Excel).
export function nettoyer(rows) {
  const out = (rows || []).map((r) => Array.from(r || [], valeurCellule));
  let max = 0;
  out.forEach((r) => { for (let j = r.length - 1; j >= 0; j--) if (texte(r[j]) !== "") { max = Math.max(max, j + 1); break; } });
  return out.map((r) => Array.from({ length: max }, (_, j) => r[j] ?? ""));
}

// ── Dates ──
const MOIS = { janv: 1, janvier: 1, fev: 2, fevr: 2, fevrier: 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6, juil: 7, juillet: 7, aout: 8, sept: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12 };
const iso = (y, m, d) => {
  y = Number(y); m = Number(m); d = Number(d);
  if (!y || !m || !d || m > 12 || d > 31 || y < 1900 || y > 2100) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1) return null; // 31 février…
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};
const an4 = (y) => { y = Number(y); if (String(y).length > 2) return y; const cur = new Date().getFullYear() % 100; return y <= cur ? 2000 + y : 1900 + y; };
// Date de naissance lue dans une case : vraie date Excel, numéro de série Excel, « 12/03/2016 », « 2016-03-12 », « 12 mars 2016 »…
// Toujours jour / mois / année (usage au Sénégal). Rend null si la date est illisible ou incomplète.
export function dateIso(v) {
  v = valeurCellule(v);
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    if (isNaN(v)) return null;
    // ExcelJS rend les dates en UTC ; une date saisie à minuit heure locale peut tomber la veille à 23 h : on arrondit.
    const t = new Date(v.getTime() + 12 * 3600 * 1000);
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  if (typeof v === "number") {
    if (v > 20000 && v < 80000) { const t = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
    return null;
  }
  const s = String(v).trim().replace(/\s+/g, " ");
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) return iso(m[1], m[2], m[3]);
  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/);
  if (m) return iso(an4(m[3]), m[2], m[1]);
  m = s.match(/^(\d{1,2})(?:er)?[ -]([a-zéèûô.]+)[ -](\d{2}|\d{4})$/i);
  if (m) { const mo = MOIS[sansAccent(m[2]).replace(/\.$/, "")]; return mo ? iso(an4(m[3]), mo, m[1]) : null; }
  if (/^\d{5}$/.test(s)) return dateIso(Number(s));
  return null;
}

// ── Valeurs codées ──
export function sexeDe(v) {
  const t = sansAccent(texte(v)).replace(/[^a-z]/g, "");
  if (!t) return null;
  if (/^(m|g|h|masc|masculin|garcon|homme|male|boy|gars)$/.test(t) || /^(masc|garc)/.test(t)) return "M";
  if (/^(f|fem|feminin|fille|femme|female|girl)$/.test(t) || /^(fem|fil)/.test(t)) return "F";
  return null;
}
export function ouiNon(v) {
  const t = sansAccent(texte(v));
  if (!t) return null;
  if (/^(oui|o|yes|y|x|vrai|true|1|ok|disponible|fourni)$/.test(t)) return true;
  if (/^(non|n|no|faux|false|0|aucun|absent|manquant)$/.test(t)) return false;
  return undefined;
}
// Statut PLANETE : 60 passant, 70 redoublant (accepte les mots, les codes, « R », « Redouble »…).
export function statutDe(v) {
  const t = sansAccent(texte(v));
  if (!t) return null;
  if (/^(70|r|red|redoublant|redoublante|redouble|redoublement|oui)$/.test(t) || t.startsWith("redoubl")) return 70;
  if (/^(60|p|passant|passante|admis|nouveau|nouvelle|non)$/.test(t) || t.startsWith("pass")) return 60;
  return undefined;
}
export function nationaliteDe(v) {
  const t = sansAccent(texte(v));
  if (!t) return null;
  return /^(sn|sen|senegal|senegalais|senegalaise)/.test(t) ? "SN" : "Autre";
}
export const telephoneDe = (v) => { const t = texte(v); return t ? t.replace(/[^\d+ ]/g, "").replace(/\s+/g, " ").trim().slice(0, 40) || null : null; };

// Niveau d'une classe d'après son nom (« CI A », « CE1B », « 6e A », « Petite section »…), pour rapprocher les classes.
export const niveauDeNom = (nom) => {
  const c = sansAccent(nom).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!c) return null;
  if (/^(PETITESECTION|PSECTION)/.test(c)) return "PS";
  if (/^(MOYENNESECTION|MSECTION)/.test(c)) return "MS";
  if (/^(GRANDESECTION|GSECTION)/.test(c)) return "GS";
  const m = c.match(/^(CE1|CE2|CM1|CM2|CI|CP|PS|MS|GS)/);
  if (m) return m[1];
  const r = c.match(/^(CE|CM)(II|I)(?![A-Z]{2})/);
  if (r) return `${r[1]}${r[2] === "II" ? 2 : 1}`;
  const s = c.match(/^([3-6])(E|EME|IEME)/);
  if (s) return `${s[1]}E`;
  if (/^(2NDE|SECONDE|2ND)/.test(c)) return "2NDE";
  if (/^(1ERE|PREMIERE|1RE)/.test(c)) return "1ERE";
  if (/^(TLE|TERMINALE|TERM)/.test(c)) return "TLE";
  return null;
};
// Classe de l'école qui correspond à un texte du fichier : même nom, sinon le seul de même niveau.
export function classeDe(classes, v) {
  const t = cle(v);
  if (!t) return null;
  const ex = classes.find((c) => cle(c.nom) === t);
  if (ex) return ex;
  const niv = niveauDeNom(v);
  if (niv) {
    const memes = classes.filter((c) => (c.niveau_planete || niveauDeNom(c.nom)) === niv);
    if (memes.length === 1) return memes[0];
    // « CI A » dans le fichier, « CI-A » ou « CIA » à l'école
    const lettre = memes.filter((c) => cle(c.nom).replace(/^(ci|cp|ce1|ce2|cm1|cm2|ps|ms|gs)/, "") === t.replace(/^(ci|cp|ce1|ce2|cm1|cm2|ps|ms|gs)/, ""));
    if (lettre.length === 1) return lettre[0];
  }
  return null;
}

// ── Champs d'un élève reconnus dans les en-têtes ──
// L'ordre compte : les colonnes des parents avant « Nom », la date avant le lieu.
export const CHAMPS = [
  { k: "ignorer", label: "— Ne pas importer —" },
  { k: "nom_complet", label: "Prénom et nom (même colonne)", re: /^(nom et prenoms?|prenoms? et noms?|noms? et prenoms?|nom prenoms?|prenoms? nom|nom complet|nom & prenoms?|prenoms? & nom|eleve|nom de l'eleve|nom eleve|identite|apprenant)$/ },
  { k: "pere_telephone", label: "Téléphone du père", re: /^(tel(ephone)?|contact|portable|numero|cel(lulaire)?)\.? (du )?pere$/ },
  { k: "mere_telephone", label: "Téléphone de la mère", re: /^(tel(ephone)?|contact|portable|numero|cel(lulaire)?)\.? (de la )?mere$/ },
  { k: "tuteur_telephone", label: "Téléphone du parent / tuteur", re: /^(tel(ephone)?|contact|portable|numero|cel(lulaire)?)\.? ?(du |des |d'un )?(tuteur|parents?|responsable)?$/ },
  { k: "pere_profession", label: "Profession du père", re: /^profession (du )?pere$/ },
  { k: "mere_profession", label: "Profession de la mère", re: /^profession (de la )?mere$/ },
  { k: "pere_prenom", label: "Prénom du père", re: /^prenoms? (du )?pere$/ },
  { k: "mere_prenom", label: "Prénom de la mère", re: /^prenoms? (de la )?mere$/ },
  { k: "pere_nom", label: "Nom du père (ou prénom et nom)", re: /^(nom (du )?pere|pere|nom et prenoms? (du )?pere|prenoms? et nom (du )?pere)$/ },
  { k: "mere_nom", label: "Nom de la mère (ou prénom et nom)", re: /^(nom (de la )?mere|mere|nom et prenoms? (de la )?mere|prenoms? et nom (de la )?mere)$/ },
  { k: "tuteur_nom", label: "Nom du tuteur / parent", re: /^(nom (du )?(tuteur|parent|responsable)|tuteur|parents?|responsable|nom et prenoms? (du )?(tuteur|parent))$/ },
  { k: "date_naissance", label: "Date de naissance", re: /(date.{0,6}naiss|^ne\(?e?\)? le|^nee? le|^dn$|^ddn$|^naissance$|^date de nais)/ },
  { k: "lieu_naissance", label: "Lieu de naissance", re: /(lieu.{0,6}naiss|^ne\(?e?\)? a$|^nee? a$|^lieu$)/ },
  { k: "prenom", label: "Prénom(s)", re: /^(prenoms?|prenom\(s\)|prenoms? de l'eleve|prenoms? eleve|first ?name)$/ },
  { k: "nom", label: "Nom", re: /^(nom|noms|nom de famille|nom de l'eleve|nom eleve|patronyme|last ?name)$/ },
  { k: "sexe", label: "Sexe (F / M)", re: /^(sexe|genre|s|g\/f|f\/g|m\/f|f\/m|h\/f|f\/h|sex)$/ },
  { k: "classe", label: "Classe ou niveau", re: /^(classe|niveau|section|classe actuelle|niveau d'etude|cours|salle)$/ },
  { k: "matricule", label: "Matricule (gardé tel quel)", re: /^(matricule|mat|n° matricule|no matricule|numero matricule|num matricule|matricule eleve|code eleve|id eleve|identifiant)$/ },
  { k: "adresse", label: "Adresse / quartier", re: /^(adresse|quartier|domicile|residence|adresse des parents)$/ },
  { k: "extrait_naissance", label: "Extrait de naissance (Oui / Non)", re: /(extrait|acte de naiss|bulletin de naiss|existance extrait|existence extrait)/ },
  { k: "statut_planete", label: "Statut (Passant / Redoublant)", re: /^(statut|redoublant|redouble|passant ou redoublant|statut \(passant.*)$/ },
  { k: "nationalite", label: "Nationalité", re: /^nationalite/ },
  { k: "observations", label: "Observations", re: /^(observations?|remarques?|commentaires?|notes?|infos?)$/ },
];
const LIBELLE = Object.fromEntries(CHAMPS.map((c) => [c.k, c.label]));
export const libelleChamp = (k) => LIBELLE[k] || k;
// Texte d'en-tête simplifié : « Date de Naissance\n( aaaa-mm-jj ) » → « date de naissance »
const entete = (h) => sansAccent(texte(h)).replace(/\(.*?\)/g, " ").replace(/[_*:.]/g, " ").replace(/\s+/g, " ").trim();
export function champDe(h) {
  const t = entete(h);
  if (!t) return null;
  if (/^(age|n°|no|num|numero|n|ordre|rang|#)$/.test(t)) return null;
  const c = CHAMPS.find((x) => x.re && x.re.test(t));
  return c ? c.k : null;
}

// Ligne d'en-têtes : celle (parmi les 25 premières) qui reconnaît le plus de champs, dont au moins un nom.
export function trouverEntetes(rows) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const ch = rows[i].map(champDe);
    const n = new Set(ch.filter(Boolean)).size;
    const nom = ch.includes("nom") || ch.includes("nom_complet") || ch.includes("prenom");
    if (nom && n >= 2 && (!best || n > best.n)) best = { i, n };
  }
  return best ? best.i : null;
}

// Correspondance proposée pour chaque colonne (un champ ne sert qu'une fois, sauf « ignorer »).
export function correspondance(entetes) {
  const pris = new Set();
  return entetes.map((h) => {
    const k = champDe(h);
    if (!k || pris.has(k)) return "ignorer";
    pris.add(k);
    return k;
  });
}

// Prépare une feuille : en-têtes, correspondance, lignes de données (avec leur n° de ligne Excel).
export function preparerFeuille(feuille) {
  const rows = nettoyer(feuille.rows);
  let h = trouverEntetes(rows);
  const auto = h != null;
  if (h == null) h = rows.findIndex((r) => r.some((c) => texte(c)));
  if (h < 0) return { nom: feuille.nom, entetes: [], colonnes: [], lignes: [], auto: false };
  const entetes = rows[h].map((c, j) => texte(c) || `Colonne ${j + 1}`);
  const lignes = [];
  rows.slice(h + 1).forEach((r, k) => { if (r.some((c) => texte(c))) lignes.push({ n: h + k + 2, cases: r }); });
  return { nom: feuille.nom, ligneEntetes: h + 1, entetes, colonnes: auto ? correspondance(rows[h]) : entetes.map(() => "ignorer"), lignes, auto };
}
// Score d'une feuille pour la choisir par défaut (le modèle PLANETE a une seconde feuille « Liste des valeurs »).
export const scoreFeuille = (f) => (f.auto ? 1000 : 0) + f.colonnes.filter((c) => c !== "ignorer").length * 50 + f.lignes.length;

// « DIOP Awa Marie » → nom DIOP, prénom Awa Marie. Sinon selon l'ordre choisi : nom d'abord (« Diop Awa ») ou prénom d'abord.
export function separerNom(v, ordre = "nom_prenom") {
  const mots = texte(v).split(" ").filter(Boolean);
  if (!mots.length) return { nom: "", prenom: "" };
  if (mots.length === 1) return { nom: mots[0], prenom: "" };
  const maj = (m) => m.length > 1 && m === m.toUpperCase() && m !== m.toLowerCase();
  const enMaj = mots.map(maj);
  if (enMaj.some(Boolean) && !enMaj.every(Boolean)) {
    return { nom: mots.filter((_, i) => enMaj[i]).join(" "), prenom: mots.filter((_, i) => !enMaj[i]).join(" ") };
  }
  return ordre === "prenom_nom"
    ? { prenom: mots.slice(0, -1).join(" "), nom: mots[mots.length - 1] }
    : { nom: mots[0], prenom: mots.slice(1).join(" ") };
}
// « Prénom Nom » d'un parent écrit dans une seule case : on garde le tout dans le nom (comme la fiche élève).
const majuscule = (s) => s.replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

// Une ligne du fichier → élève proposé (+ remarques). Rien n'est inventé : une valeur illisible reste vide et est signalée.
export function eleveDe(ligne, colonnes, { ordreNom = "nom_prenom" } = {}) {
  const e = {}, avert = [];
  let classeTexte = "";
  colonnes.forEach((k, j) => {
    if (!k || k === "ignorer") return;
    const brut = ligne.cases[j];
    const t = texte(brut);
    if (!t) return;
    switch (k) {
      case "nom_complet": { const s = separerNom(t, ordreNom); if (!e.nom) e.nom = s.nom; if (!e.prenom) e.prenom = s.prenom; break; }
      case "nom": e.nom = t; break;
      case "prenom": e.prenom = t; break;
      case "sexe": { const x = sexeDe(t); if (x) e.sexe = x; else avert.push(`sexe « ${t} » non reconnu`); break; }
      case "date_naissance": { const d = dateIso(brut); if (d) e.date_naissance = d; else avert.push(`date de naissance « ${t} » illisible, laissée vide`); break; }
      case "classe": classeTexte = t; break;
      case "extrait_naissance": { const x = ouiNon(t); if (x !== undefined) e.extrait_naissance = x; else avert.push(`extrait « ${t} » non reconnu`); break; }
      case "statut_planete": { const x = statutDe(t); if (x !== undefined) e.statut_planete = x; break; }
      case "nationalite": e.nationalite = nationaliteDe(t); break;
      case "pere_telephone": case "mere_telephone": case "tuteur_telephone": { const x = telephoneDe(t); if (x) e[k] = x; break; }
      case "matricule": e.matricule = t.slice(0, 30); break;
      default: e[k] = t.slice(0, 300);
    }
  });
  if (e.nom) e.nom = e.nom.toUpperCase();
  if (e.prenom) e.prenom = majuscule(e.prenom.toLowerCase() === e.prenom || e.prenom.toUpperCase() === e.prenom ? e.prenom.toLowerCase() : e.prenom);
  return { eleve: e, classeTexte, avert };
}

// Clé d'un élève pour repérer les doublons (comme l'inscription à la main) : nom + prénom sans accents ni espaces.
export const cleEleve = (e) => `${cle(e.nom)}|${cle(e.prenom)}`;
// Doublons dans le fichier : même nom et prénom, et même date de naissance si elle est connue des deux côtés.
export function doublonsFichier(lignes) {
  const vus = new Map();
  return lignes.map((l, i) => {
    const k = cleEleve(l.eleve);
    if (k === "|") return null;
    const avant = (vus.get(k) || []).find((j) => { const a = lignes[j].eleve.date_naissance, b = l.eleve.date_naissance; return !a || !b || a === b; });
    vus.set(k, [...(vus.get(k) || []), i]);
    return avant == null ? null : avant;
  });
}

// Erreurs qui empêchent d'importer une ligne.
export function erreursEleve(l) {
  const e = l.eleve, err = [];
  if (!e.nom) err.push("nom manquant");
  if (!e.prenom) err.push("prénom manquant");
  if (!e.sexe) err.push("sexe manquant");
  if (!l.classe_id) err.push("classe à choisir");
  return err;
}

// ══ Notes des bulletins ══════════════════════════════════════════════════════
// Colonnes d'un relevé de notes : une colonne par matière (le plus courant), ou une ligne par note
// (colonnes Élève, Matière, Note). Les colonnes « Moyenne », « Rang », « Total » sont calculées par Easy School : ignorées.
export const ROLES_NOTES = [
  { k: "ignorer", label: "— Ne pas importer —" },
  { k: "matricule", label: "Matricule de l'élève", re: /^(matricule|mat|n° matricule|numero matricule|code eleve|id eleve|identifiant)$/ },
  { k: "nom_complet", label: "Élève (prénom et nom)", re: /^(nom et prenoms?|prenoms? et noms?|noms? et prenoms?|nom prenoms?|prenoms? nom|nom complet|eleve|eleves|nom de l'eleve|apprenant|nom & prenoms?)$/ },
  { k: "nom", label: "Nom de l'élève", re: /^(nom|noms|nom de famille)$/ },
  { k: "prenom", label: "Prénom de l'élève", re: /^(prenoms?|prenom\(s\))$/ },
  { k: "matiere", label: "Matière (une ligne par note)", re: /^(matiere|discipline|activite|domaine|epreuve)$/ },
  { k: "note", label: "Note (une ligne par note)", re: /^(note|notes|points)$/ },
  { k: "observation", label: "Appréciation du maître", re: /^(appreciations?|observations?|remarques?|commentaires?|appreciation du maitre|appreciation generale)$/ },
  { k: "decision", label: "Décision de fin d'année", re: /^(decision|decision du conseil|decision de fin d'annee)$/ },
];
const CALCULEES = /^(moy|moyenne|moyenne generale|moy gen|total|totaux|rang|classement|mention|points|sur|bareme|coef|coefficient|age|sexe|classe|date|n°|no|num|numero|n|ordre|#)/;
export function roleNotesDe(h) {
  const t = entete(h);
  if (!t) return "ignorer";
  const r = ROLES_NOTES.find((x) => x.re && x.re.test(t));
  if (r) return r.k;
  if (CALCULEES.test(t)) return "ignorer";
  return "matiere_col"; // une colonne de notes pour une matière
}
export function trouverEntetesNotes(rows) {
  let best = null;
  for (let i = 0; i < Math.min(rows.length, 25); i++) {
    const roles = rows[i].map((h) => (texte(h) ? roleNotesDe(h) : "ignorer"));
    const eleve = roles.some((r) => ["matricule", "nom_complet", "nom", "prenom"].includes(r));
    const mats = roles.filter((r) => r === "matiere_col").length + (roles.includes("note") ? 1 : 0);
    // La ligne d'en-têtes ne contient (presque) pas de nombres
    const nombres = rows[i].filter((c) => typeof valeurCellule(c) === "number").length;
    if (eleve && mats >= 1 && nombres <= 1 && (!best || mats > best.m)) best = { i, m: mats };
  }
  return best ? best.i : null;
}
export function preparerFeuilleNotes(feuille) {
  const rows = nettoyer(feuille.rows);
  let h = trouverEntetesNotes(rows);
  const auto = h != null;
  if (h == null) h = rows.findIndex((r) => r.some((c) => texte(c)));
  if (h < 0) return { nom: feuille.nom, entetes: [], roles: [], lignes: [], auto: false };
  const entetes = rows[h].map((c, j) => texte(c) || `Colonne ${j + 1}`);
  const roles = rows[h].map((c) => (auto && texte(c) ? roleNotesDe(c) : "ignorer"));
  // Une seule colonne par rôle d'élève
  const vus = new Set();
  roles.forEach((r, j) => { if (r !== "matiere_col" && r !== "ignorer") { if (vus.has(r)) roles[j] = "ignorer"; vus.add(r); } });
  const lignes = [];
  rows.slice(h + 1).forEach((r, k) => { if (r.some((c) => texte(c))) lignes.push({ n: h + k + 2, cases: r }); });
  return { nom: feuille.nom, ligneEntetes: h + 1, entetes, roles, lignes, auto };
}
export const scoreFeuilleNotes = (f) => (f.auto ? 1000 : 0) + f.roles.filter((r) => r === "matiere_col").length * 30 + f.lignes.length;

// Note lue : « 12,5 », « 12.5 », « 7/10 » (garde 7), « abs » = absent. Rend { note } ou { absent } ou { vide } ou { erreur }.
export function noteDe(v) {
  v = valeurCellule(v);
  if (typeof v === "number") return isFinite(v) ? { note: Math.round(v * 100) / 100 } : { erreur: true };
  const t = sansAccent(texte(v));
  if (!t || t === "-" || t === "—" || t === "nc" || t === "n/c") return { vide: true };
  if (/^(abs|absent|absente|a)$/.test(t)) return { absent: true };
  const m = t.replace(/\s/g, "").match(/^(\d+(?:[.,]\d+)?)(?:\/\d+(?:[.,]\d+)?)?$/);
  if (m) return { note: Math.round(Number(m[1].replace(",", ".")) * 100) / 100 };
  return { erreur: true };
}

// Élève de la classe qui correspond à une ligne : par matricule, sinon par nom et prénom (dans les deux ordres).
export function trouverEleve(eleves, { matricule, nom, prenom, complet }) {
  if (matricule) {
    const m = eleves.find((e) => cle(e.matricule) === cle(matricule));
    if (m) return m;
  }
  const cherche = [];
  if (nom || prenom) cherche.push(cle(`${nom || ""}${prenom || ""}`), cle(`${prenom || ""}${nom || ""}`));
  if (complet) cherche.push(cle(complet));
  if (!cherche.some(Boolean)) return null;
  const trouves = eleves.filter((e) => cherche.includes(cle(`${e.nom}${e.prenom}`)) || cherche.includes(cle(`${e.prenom}${e.nom}`)));
  if (trouves.length === 1) return trouves[0];
  // Mots dans le désordre : « Awa Marie DIOP » / « DIOP Awa-Marie »
  if (!trouves.length && complet) {
    const mots = (s) => sansAccent(s).split(/[^a-z0-9]+/).filter(Boolean).sort().join(" ");
    const t = mots(complet);
    const m = eleves.filter((e) => mots(`${e.nom} ${e.prenom}`) === t);
    if (m.length === 1) return m[0];
  }
  return null;
}

// Relevé lu → notes par élève et par matière. colonnes : rôle de chaque colonne ; matiere_col = nom de la matière (en-tête).
// Rend { lignes: [{ n, texte, eleve_id?, inscription_id?, notes: { [matiere]: valeur lue }, observation, decision }], matieres: [noms] }
export function lireReleve(feuille, roles, eleves) {
  const iCol = (r) => roles.indexOf(r);
  const long = iCol("matiere") >= 0 && iCol("note") >= 0;
  const matieres = long ? [] : feuille.entetes.filter((_, j) => roles[j] === "matiere_col");
  const parEleve = new Map();
  const sortie = [];
  for (const l of feuille.lignes) {
    const val = (r) => (iCol(r) >= 0 ? texte(l.cases[iCol(r)]) : "");
    const id = { matricule: val("matricule"), nom: val("nom"), prenom: val("prenom"), complet: val("nom_complet") };
    const nomLu = [id.matricule, id.complet || `${id.nom} ${id.prenom}`.trim()].filter(Boolean).join(" · ");
    if (!nomLu) continue;
    // Lignes de total / moyenne de classe en bas du relevé
    if (/^(moyenne|total|effectif|moy|statistiques?)/.test(sansAccent(id.complet || id.nom))) continue;
    const el = trouverEleve(eleves, id);
    const k = el ? `e${el.inscription_id}` : `t${sansAccent(nomLu)}`;
    let x = parEleve.get(k);
    if (!x) { x = { n: l.n, texte: nomLu, inscription_id: el?.inscription_id || null, eleve: el || null, notes: {}, observation: "", decision: "" }; parEleve.set(k, x); sortie.push(x); }
    if (long) {
      const m = val("matiere");
      if (m) { if (!matieres.includes(m)) matieres.push(m); x.notes[m] = l.cases[iCol("note")]; }
    } else {
      feuille.entetes.forEach((h, j) => { if (roles[j] === "matiere_col") x.notes[h] = l.cases[j]; });
    }
    if (val("observation")) x.observation = val("observation");
    if (val("decision")) x.decision = val("decision");
  }
  return { lignes: sortie, matieres };
}
// Matière de la classe qui correspond à un en-tête (« Maths » → « Mathématiques »).
export function matiereDe(matieres, h) {
  const t = cle(h);
  if (!t) return null;
  const ALIAS = { maths: "mathematiques", math: "mathematiques", francais: "langueetcommunication", fr: "francais", eps: "educationphysiqueetsportive", svt: "sciencesdelavieetdelaterre", pc: "sciencesphysiques", hg: "histoireetgeographie", histogeo: "histoireetgeographie", ang: "anglais", ec: "educationcivique", edcivique: "educationcivique" };
  const ex = matieres.find((m) => cle(m.nom) === t) || matieres.find((m) => ALIAS[t] && cle(m.nom) === ALIAS[t]);
  if (ex) return ex;
  const debut = matieres.filter((m) => { const n = cle(m.nom); return n.length >= 3 && t.length >= 3 && (n.startsWith(t) || t.startsWith(n) || (ALIAS[t] && n.startsWith(ALIAS[t]))); });
  return debut.length === 1 ? debut[0] : null;
}
