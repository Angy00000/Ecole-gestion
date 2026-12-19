// ═══════════════════════════════════════════════════════════════════════════
//  PLANETE 3 (plateforme scolaire de l'État) : ce que l'école doit y déclarer.
//  Fonctions pures, sans accès à la base : niveaux, contrôles des élèves, statut
//  passant / redoublant, fiche établissement. Utilisées par les routes /planete.
// ═══════════════════════════════════════════════════════════════════════════

// Niveaux acceptés par PLANETE (feuille « Liste des valeurs Valide » du modèle d'import).
export const NIVEAUX = ["PS", "MS", "GS", "CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const ELEMENTAIRE = ["CI", "CP", "CE1", "CE2", "CM1", "CM2"];
// Âge habituel au 31 décembre de l'année scolaire, pour repérer les dates de naissance à vérifier.
const AGE_HABITUEL = { PS: 3, MS: 4, GS: 5, CI: 6, CP: 7, CE1: 8, CE2: 9, CM1: 10, CM2: 11 };

// Valeurs codées de PLANETE.
export const CODES = {
  sexe: { M: "H", F: "F" },
  statut: { 60: "Passant", 70: "Redoublant" },
  motif_entree: { 10: "Orienté", 20: "Transfert", 30: "Examen" },
  nationalite: { SN: "Sénégal", Autre: "Autre que Sénégal" },
  langue: { "-99": "Inconnu", 1: "Wolof", 2: "Pulaar" },
  orphelin: { 0: "Aucun", 1: "De père", 2: "De mère", 3: "De père et de mère" },
  handicap: { 0: "Aucun", 1: "Visuel", 2: "Parole", 3: "Auditif", 4: "Mental", 5: "Moteur", 6: "Auditif et de la parole", 7: "Autre" },
  type_classe: { flux_unique: "Flux unique", multigrade: "Multigrade" },
};

// Niveau PLANETE déduit du nom de la classe : « CI A », « cia », « CE1A », « CM 2 B », « Petite section »…
export const niveauDeNom = (nom) => {
  const s = String(nom || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const c = s.replace(/[^A-Z0-9]/g, "");
  if (/^(PETITESECTION|PSECTION)/.test(c)) return "PS";
  if (/^(MOYENNESECTION|MSECTION)/.test(c)) return "MS";
  if (/^(GRANDESECTION|GSECTION)/.test(c)) return "GS";
  const m = c.match(/^(CE1|CE2|CM1|CM2|CI|CP|PS|MS|GS)/);
  if (m) return m[1];
  // « CE I », « CM II » en chiffres romains
  const r = c.match(/^(CE|CM)(II|I)(?![A-Z]{2})/);
  if (r) return `${r[1]}${r[2] === "II" ? 2 : 1}`;
  return null;
};
export const niveauDe = (classe) => (classe?.niveau_planete && NIVEAUX.includes(classe.niveau_planete) ? classe.niveau_planete : niveauDeNom(classe?.nom));

// Âge en années révolues à une date donnée (aaaa-mm-jj).
export const ageA = (naissance, ref) => {
  if (!naissance) return null;
  const [y, m, d] = String(naissance).slice(0, 10).split("-").map(Number);
  const [ry, rm, rd] = String(ref).slice(0, 10).split("-").map(Number);
  if (!y || !ry) return null;
  return ry - y - (rm < m || (rm === m && rd < d) ? 1 : 0);
};

// Contrôle de la date de naissance, comme le tableau de bord PLANETE (« dates de naissance invalides »).
//  - "manquante" : pas de date ; "invalide" : date future, trop ancienne ou âge impossible ;
//  - "a_verifier" : âge très éloigné de l'âge habituel du niveau (souvent une faute de frappe).
export const controleDate = (naissance, niveau, refAnnee) => {
  if (!naissance) return "manquante";
  const dn = String(naissance).slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dn) || dn > today || dn < "1990-01-01") return "invalide";
  const age = ageA(dn, refAnnee || today);
  // Moins de 2 ans : impossible à partir de la PS ; normal en garderie (classe sans niveau PLANETE).
  if (age == null || age > 20 || (niveau && age < 2)) return "invalide";
  const h = AGE_HABITUEL[niveau];
  if (h != null && Math.abs(age - h) > 3) return "a_verifier";
  return null;
};

// Statut PLANETE : 70 (redoublant) si l'élève était au même niveau l'année précédente, sinon 60 (passant).
// Un choix fait à la main sur la fiche (statut_planete) passe avant le calcul.
export const statutPlanete = (eleve, niveau, niveauAvant) => {
  if (eleve?.statut_planete === 60 || eleve?.statut_planete === 70) return eleve.statut_planete;
  if (niveau && niveauAvant && niveau === niveauAvant) return 70;
  return 60;
};

// ── Validation des champs PLANETE d'un élève ──────────────────────────────
const entierDans = (v, liste) => (v === null || v === "" || v === undefined ? null : liste.includes(Number(v)) ? Number(v) : undefined);
export const CHAMPS_ELEVE = ["extrait_naissance", "nationalite", "langue", "orphelin", "handicap", "motif_entree", "statut_planete"];
export const valeursEleve = (src) => {
  const out = {};
  for (const k of CHAMPS_ELEVE) {
    if (!src || !(k in src)) continue;
    const v = src[k];
    let x;
    if (k === "extrait_naissance") x = v === null || v === "" ? null : v === true || v === "oui" || v === "true" ? true : v === false || v === "non" || v === "false" ? false : undefined;
    else if (k === "nationalite") x = v === null || v === "" ? null : ["SN", "Autre"].includes(v) ? v : undefined;
    else if (k === "langue") x = entierDans(v, Object.keys(CODES.langue).map(Number));
    else if (k === "orphelin") x = entierDans(v, [0, 1, 2, 3]);
    else if (k === "handicap") x = entierDans(v, [0, 1, 2, 3, 4, 5, 6, 7]);
    else if (k === "motif_entree") x = entierDans(v, [10, 20, 30]);
    else if (k === "statut_planete") x = entierDans(v, [60, 70]);
    if (x === undefined) throw Object.assign(new Error(`Valeur non acceptée par PLANETE pour « ${k.replace(/_/g, " ")} ».`), { status: 400 });
    out[k] = x;
  }
  return out;
};

// ── Fiche établissement PLANETE (stockée dans etablissement.planete) ─────
export const FICHE_TEXTE = ["code_ecole", "nom_planete", "statut_ecole", "cycle", "ia", "ief", "district", "code_chapitre", "departement", "commune", "circulaire_creation"];
export const FICHE_NOMBRE = ["annee_creation", "salles_classe", "gps_lat", "gps_lng"];
export const FICHE_OUINON = [
  "electricite", "eau", "bloc_sanitaire", "reseau_telephonique", "cloture", "internet", "cantine", "bibliotheque", "infirmerie",
  "cour_recreation", "terrain_sport", "personnel_service",
  "reglement_interieur", "cge", "projet_etablissement", "gouvernement_eleves", "cellules_pedagogiques", "clubs_eleves",
];
export const ficheValide = (src) => {
  const f = {};
  for (const k of FICHE_TEXTE) {
    if (!src || !(k in src)) continue;
    const v = src[k] == null ? "" : String(src[k]).trim().slice(0, 200);
    f[k] = v || null;
  }
  if (f.code_ecole && !/^[0-9A-Za-z-]{4,20}$/.test(f.code_ecole)) throw Object.assign(new Error("Le code école PLANETE ne contient que des chiffres (exemple : 3377551282)."), { status: 400 });
  if (f.statut_ecole && !["public", "prive"].includes(f.statut_ecole)) throw Object.assign(new Error("Statut de l'école : public ou privé."), { status: 400 });
  for (const k of FICHE_NOMBRE) {
    if (!src || !(k in src)) continue;
    const v = src[k];
    if (v === null || v === "") { f[k] = null; continue; }
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n)) throw Object.assign(new Error(`Nombre attendu pour « ${k.replace(/_/g, " ")} ».`), { status: 400 });
    f[k] = n;
  }
  if (f.annee_creation != null && (f.annee_creation < 1800 || f.annee_creation > 2100 || !Number.isInteger(f.annee_creation))) throw Object.assign(new Error("Année de création invalide."), { status: 400 });
  if (f.gps_lat != null && Math.abs(f.gps_lat) > 90) throw Object.assign(new Error("Latitude invalide."), { status: 400 });
  if (f.gps_lng != null && Math.abs(f.gps_lng) > 180) throw Object.assign(new Error("Longitude invalide."), { status: 400 });
  for (const k of FICHE_OUINON) {
    if (!src || !(k in src)) continue;
    const v = src[k];
    f[k] = v === true || v === false ? v : null;
  }
  return f;
};
// Part de la fiche remplie (pour savoir ce qui manque avant de la recopier dans PLANETE).
export const ficheRemplie = (f = {}) => {
  const champs = ["code_ecole", "statut_ecole", "ia", "ief", "departement", "commune", "annee_creation", ...FICHE_OUINON];
  const faits = champs.filter((k) => f[k] !== undefined && f[k] !== null && f[k] !== "").length;
  return { faits, total: champs.length, pct: Math.round((faits / champs.length) * 100) };
};

// Personnel : catégories PLANETE (administratif, enseignant, service).
const ADMINISTRATIF = new Set(["direction", "administration", "surveillance", "magasin"]);
export const categoriePersonnel = (service) => (service === "enseignant" || !service ? "enseignant" : ADMINISTRATIF.has(service) ? "administratif" : "service");
export const STATUTS_AGENT = ["titulaire", "contractuel"];

// PLANETE sépare l'élémentaire (CI à CM2) et le préscolaire (PS, MS, GS). Une classe sans niveau PLANETE
// suit son cycle dans le logiciel ; collège et lycée ne sont dans aucun des deux.
export const PRESCOLAIRE = ["PS", "MS", "GS"];
export const CYCLES_PLANETE = ["elementaire", "prescolaire"];
export const cycleClasse = (c) => {
  if (!c) return null;
  const n = niveauDe(c);
  if (PRESCOLAIRE.includes(n)) return "prescolaire";
  if (ELEMENTAIRE.includes(n)) return "elementaire";
  if (c.cycle === "prescolaire" || c.cycle === "garderie") return "prescolaire";
  if (c.cycle === "college" || c.cycle === "lycee" || c.cycle === "secondaire") return null;
  return "elementaire";
};

// Informations obligatoires de la feuille d'import PLANETE qui manquent pour un élève.
export const MANQUES = { date: "date de naissance", date_fausse: "date à corriger", lieu: "lieu de naissance", sexe: "sexe", extrait: "extrait de naissance", niveau: "niveau de la classe" };
export const manqueEleve = (e, niveau, controle) => [
  !e.date_naissance && "date", controle === "invalide" && "date_fausse", !e.lieu_naissance && "lieu", !e.sexe && "sexe",
  e.extrait_naissance == null && "extrait", !niveau && "niveau",
].filter(Boolean);

// Synthèse PLANETE d'une école, à partir des élèves de l'année (inscriptions actives) et des classes.
//  eleves : [{ id, prenom, nom, sexe, date_naissance, lieu_naissance, extrait_naissance, statut_planete, classe_id, classe_avant }]
//  classes : toutes les classes (toutes années) [{ id, nom, niveau_planete, cycle, annee_id }]
export const synthese = (eleves, classes, anneeActive, refAnnee) => {
  const parId = new Map(classes.map((c) => [c.id, c]));
  const lignes = eleves.map((e) => {
    const c = parId.get(e.classe_id);
    const niveau = niveauDe(c);
    const avant = e.classe_avant ? niveauDe(parId.get(e.classe_avant)) : null;
    const statut = statutPlanete(e, niveau, avant);
    const date = controleDate(e.date_naissance, niveau, refAnnee);
    return { ...e, niveau, statut, controle_date: date, age: ageA(e.date_naissance, new Date().toISOString().slice(0, 10)), manque: manqueEleve(e, niveau, date) };
  });
  const parClasse = classes.filter((c) => c.annee_id === anneeActive).map((c) => {
    const l = lignes.filter((x) => x.classe_id === c.id);
    const n = (f) => ({ f: l.filter((x) => x.sexe === "F" && f(x)).length, g: l.filter((x) => x.sexe !== "F" && f(x)).length });
    return {
      id: c.id, nom: c.nom, ordre: c.ordre, cycle: c.cycle, niveau: niveauDe(c), niveau_planete: c.niveau_planete || null, niveau_devine: !c.niveau_planete && !!niveauDeNom(c.nom),
      type_classe: c.type_classe || null,
      effectif: n(() => true), redoublants: n((x) => x.statut === 70), sans_extrait: n((x) => x.extrait_naissance === false), extrait_inconnu: l.filter((x) => x.extrait_naissance == null).length,
      dates_invalides: l.filter((x) => x.controle_date === "invalide").length, sans_date: l.filter((x) => x.controle_date === "manquante").length,
      a_verifier: l.filter((x) => x.controle_date === "a_verifier").length, sans_lieu: l.filter((x) => !x.lieu_naissance).length,
      sans_sexe: l.filter((x) => !x.sexe).length, incomplets: l.filter((x) => x.manque.length).length,
      pret: !!niveauDe(c) && l.length > 0 && !l.some((x) => x.manque.length),
    };
  });
  const total = (k) => parClasse.reduce((t, c) => ({ f: t.f + c[k].f, g: t.g + c[k].g }), { f: 0, g: 0 });
  return {
    lignes, classes: parClasse,
    totaux: {
      effectif: total("effectif"), redoublants: total("redoublants"), sans_extrait: total("sans_extrait"),
      extrait_inconnu: parClasse.reduce((t, c) => t + c.extrait_inconnu, 0),
      dates_invalides: parClasse.reduce((t, c) => t + c.dates_invalides, 0), sans_date: parClasse.reduce((t, c) => t + c.sans_date, 0),
      a_verifier: parClasse.reduce((t, c) => t + c.a_verifier, 0), sans_lieu: parClasse.reduce((t, c) => t + c.sans_lieu, 0),
      sans_niveau: parClasse.filter((c) => !c.niveau && c.effectif.f + c.effectif.g > 0).length,
      sans_sexe: parClasse.reduce((t, c) => t + c.sans_sexe, 0), incomplets: parClasse.reduce((t, c) => t + c.incomplets, 0),
      classes_pretes: parClasse.filter((c) => c.pret).length, classes_avec_eleves: parClasse.filter((c) => c.effectif.f + c.effectif.g > 0).length,
    },
  };
};

// ── Liste du personnel au format de l'export « Personnel » de PLANETE (deux onglets : liste et statistiques) ──
// Informations propres à PLANETE sur la fiche d'un membre du personnel.
export const CHAMPS_AGENT = ["ien", "matricule", "date_naissance", "lieu_naissance", "email_pro", "grade", "code_specialite", "categorie_planete"];
export const CATEGORIES_AGENT = { administratif: "Administratif", operationnel: "Opérationnel" };
export const valeursAgent = (d) => {
  const o = {};
  for (const k of ["ien", "matricule", "lieu_naissance", "email_pro", "grade", "code_specialite"]) {
    if (!(k in d)) continue;
    o[k] = d[k] == null ? null : String(d[k]).trim().slice(0, 120) || null;
  }
  if ("date_naissance" in d) {
    const v = d.date_naissance ? String(d.date_naissance).slice(0, 10) : null;
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { const e = new Error("Date de naissance du personnel : format aaaa-mm-jj."); e.status = 400; throw e; }
    o.date_naissance = v;
  }
  if ("categorie_planete" in d) {
    const v = d.categorie_planete || null;
    if (v && !CATEGORIES_AGENT[v]) { const e = new Error("Catégorie PLANETE : administratif ou opérationnel."); e.status = 400; throw e; }
    o.categorie_planete = v;
  }
  return o;
};
const ageRevolu = (naissance, ref) => {
  if (!naissance) return null;
  const [y, m, j] = String(naissance).slice(0, 10).split("-").map(Number);
  const [ry, rm, rj] = String(ref).slice(0, 10).split("-").map(Number);
  if (!y) return null;
  return ry - y - (rm < m || (rm === m && rj < j) ? 1 : 0);
};
// Catégorie PLANETE : celle choisie sur la fiche, sinon enseignant → opérationnel, les autres services → administratif.
export const categorieAgent = (p) => p.categorie_planete || (!p.service || p.service === "enseignant" ? "operationnel" : "administratif");
const PRESTATAIRES = new Set(["vacataire", "prestataire", "stagiaire"]);
// rows : personnel actif [{ prenom, nom, sexe, date_naissance, lieu_naissance, telephone, email, email_pro, ien, matricule,
//   corps, grade, poste, service, code_specialite, specialite, categorie_planete, statut_agent, contrat }], ref : date « aaaa-mm-jj ».
export const personnelFormatPlanete = (rows, ref) => {
  const lignes = rows.map((p, i) => {
    const age = ageRevolu(p.date_naissance, ref);
    return {
      n: i + 1, ien: p.ien || "", matricule: p.matricule || "", prenom: p.prenom || "", nom: String(p.nom || "").toUpperCase(),
      sexe: p.sexe === "F" ? "F" : p.sexe === "M" ? "H" : "", date_naissance: p.date_naissance ? String(p.date_naissance).slice(0, 10) : null,
      age: age != null && age >= 0 ? age : null, lieu_naissance: p.lieu_naissance || "", telephone: p.telephone || "", email: p.email || "",
      email_pro: p.email_pro || "", corps: p.corps || "NON RENSEIGNé", grade: p.grade || "",
      fonction: p.poste || (!p.service || p.service === "enseignant" ? "Enseignant" : ""), code_specialite: p.code_specialite || "",
      specialite: p.specialite || "", categorie: CATEGORIES_AGENT[categorieAgent(p)],
      affectation: p.statut_agent === "titulaire" ? "Titulaire" : p.statut_agent === "contractuel" ? "Contractuel" : "",
    };
  });
  const total = rows.length;
  const part = (n) => (total ? n / total : 0);
  const h = rows.filter((p) => p.sexe === "M").length, f = rows.filter((p) => p.sexe === "F").length;
  const adm = rows.filter((p) => categorieAgent(p) === "administratif").length;
  const ope = total - adm;
  const compl = rows.filter((p) => PRESTATAIRES.has(String(p.contrat || "").toLowerCase())).length;
  const groupe = (cle) => {
    const m = new Map();
    rows.forEach((p, i) => {
      const k = cle(p, lignes[i]);
      const x = m.get(k.cle) || { libelle: k.libelle, ordre: k.ordre ?? 0, hommes: 0, femmes: 0, total: 0 };
      if (p.sexe === "M") x.hommes++; else if (p.sexe === "F") x.femmes++;
      x.total++; m.set(k.cle, x);
    });
    return [...m.values()].map((x) => ({ ...x, part: part(x.total) }));
  };
  const pyramide = groupe((p, l) => (l.age == null ? { cle: "?", libelle: "Âge non renseigné", ordre: 999 } : { cle: Math.floor(l.age / 10), libelle: `${Math.floor(l.age / 10) * 10} - ${Math.floor(l.age / 10) * 10 + 9} ans`, ordre: Math.floor(l.age / 10) }))
    .sort((a, b) => a.ordre - b.ordre).map(({ ordre, ...x }) => x);
  const parTotal = (a, b) => b.total - a.total || a.libelle.localeCompare(b.libelle, "fr");
  const corps = groupe((p) => ({ cle: p.corps || "", libelle: p.corps || "Non renseigné" })).sort(parTotal).map(({ ordre, ...x }) => x);
  const fonctions = groupe((p, l) => ({ cle: l.fonction, libelle: l.fonction || "Non renseigné" })).sort(parTotal).map(({ ordre, ...x }) => x);
  return {
    lignes,
    stats: {
      effectifs: [
        { libelle: "Effectif total", nombre: total, part: total ? 1 : 0 },
        { libelle: "Hommes", nombre: h, part: part(h) },
        { libelle: "Femmes", nombre: f, part: part(f) },
        { libelle: "Personnel administratif", nombre: adm, part: part(adm) },
        { libelle: "Personnel opérationnel", nombre: ope, part: part(ope) },
        { libelle: "Compléments horaires / prestataires", nombre: compl, part: part(compl) },
      ],
      pyramide, corps, fonctions, total, hommes: h, femmes: f, administratif: adm, operationnel: ope,
    },
  };
};

// ═══ Suivi pédagogique (écrans Emploi du temps, Cahier journal, Compositions, Remédiation de PLANETE) ═══
// Tout part de ce que l'école saisit déjà : emploi du temps, appel, absences, cahier de textes, notes.

const iso = (d) => d.toISOString().slice(0, 10);
// Semaine de classe (lundi → vendredi) qui contient la date donnée.
export const semaineDe = (date) => {
  const d = new Date(`${/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) ? date : iso(new Date())}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = lundi
  const lundi = new Date(d); lundi.setUTCDate(d.getUTCDate() - dow);
  const jours = [0, 1, 2, 3, 4].map((i) => { const x = new Date(lundi); x.setUTCDate(lundi.getUTCDate() + i); return iso(x); });
  return { lundi: jours[0], vendredi: jours[4], jours };
};

// Durée d'un créneau en minutes ("08:00" → "09:30" = 90).
export const minutes = (de, a) => {
  const m = (t) => { const [h, mn] = String(t || "").split(":").map(Number); return h * 60 + (mn || 0); };
  return Math.max(0, m(a) - m(de));
};

// Cahier journal : par classe, activités prévues (emploi du temps) et renseignées (cahier de textes),
// appel de chaque jour, absences, visa du directeur. Règle de PLANETE : une semaine se vise une fois remplie.
export const suiviCahier = ({ classes, creneaux, cahier, appels, absences, visas, effectifs, semaine, aujourdhui }) => {
  const ecoules = semaine.jours.filter((j) => j <= aujourdhui);
  const lignes = classes.map((c) => {
    const cr = creneaux.filter((t) => t.classe_id === c.id && t.jour >= 1 && t.jour <= 5);
    const prevues = cr.length;
    const ct = cahier.filter((x) => x.classe_id === c.id);
    const renseignees = Math.min(prevues || ct.length, ct.length);
    const appel = semaine.jours.map((j) => appels.some((x) => x.classe_id === c.id && x.date === j));
    const visa = visas.find((v) => v.classe_id === c.id) || null;
    const etat = visa ? "visee" : !ct.length ? "non_commencee" : "a_viser";
    const derniere = ct.reduce((m, x) => (x.saisi_le > m ? x.saisi_le : m), "") || null;
    return {
      id: c.id, nom: c.nom, niveau: c.niveau, enseignant: c.enseignant || null, effectif: effectifs.get(c.id) || 0,
      prevues, renseignees, taux: prevues ? Math.round((renseignees / prevues) * 100) : 0, sans_emploi: !prevues,
      appel, appels_faits: appel.filter((x, i) => x && semaine.jours[i] <= aujourdhui).length,
      appel_incomplet: ecoules.some((j) => !appels.some((x) => x.classe_id === c.id && x.date === j)),
      absences: absences.filter((a) => a.classe_id === c.id && a.type !== "retard").length,
      retards: absences.filter((a) => a.classe_id === c.id && a.type === "retard").length,
      derniere_saisie: derniere, visa, etat,
    };
  });
  const prevues = lignes.reduce((s, l) => s + l.prevues, 0), renseignees = lignes.reduce((s, l) => s + l.renseignees, 0);
  const appelsAttendus = lignes.length * ecoules.length, appelsFaits = lignes.reduce((s, l) => s + l.appels_faits, 0);
  // Taux de présence : sur les jours où l'appel a été fait, élèves présents / élèves attendus.
  const presences = lignes.reduce((s, l) => s + l.appels_faits * l.effectif, 0);
  const absJour = lignes.reduce((s, l) => s + l.absences, 0);
  return {
    semaine, jours_ecoules: ecoules.length, lignes,
    totaux: {
      classes: lignes.length, commencees: lignes.filter((l) => l.renseignees > 0).length,
      a_viser: lignes.filter((l) => l.etat === "a_viser").length, visees: lignes.filter((l) => l.etat === "visee").length,
      non_commencees: lignes.filter((l) => l.etat === "non_commencee").length,
      prevues, renseignees, taux: prevues ? Math.round((renseignees / prevues) * 100) : 0,
      appels_faits: appelsFaits, appels_attendus: appelsAttendus,
      taux_presence: presences ? Math.max(0, Math.round(((presences - absJour) / presences) * 1000) / 10) : null,
      absences: absJour, retards: lignes.reduce((s, l) => s + l.retards, 0),
      appel_incomplet: lignes.filter((l) => l.appel_incomplet).length,
      sans_emploi: lignes.filter((l) => l.sans_emploi).length,
    },
  };
};

// Compositions : avancement de la saisie des notes (complète / partielle / en attente) et prochaines évaluations.
export const suiviCompositions = ({ evaluations, effectifs, aujourdhui }) => {
  const evs = evaluations.map((e) => {
    const effectif = effectifs.get(e.classe_id) || 0;
    const saisies = Number(e.saisies) || 0;
    const a_venir = e.date_eval > aujourdhui;
    const etat = a_venir ? "a_venir" : effectif && saisies >= effectif ? "complete" : saisies > 0 ? "partielle" : "en_attente";
    return { ...e, effectif, saisies, etat };
  });
  const passees = evs.filter((e) => e.etat !== "a_venir");
  const n = (k) => passees.filter((e) => e.etat === k).length;
  return {
    evaluations: evs,
    totaux: {
      planifiees: evs.length, en_attente: n("en_attente"), partielles: n("partielle"), completes: n("complete"),
      a_venir: evs.filter((e) => e.etat === "a_venir").length,
      pct_completes: passees.length ? Math.round((n("complete") / passees.length) * 100) : 0,
    },
  };
};

// Remédiation : test de positionnement en lecture et en mathématiques, puis groupes de besoins.
// Niveaux de l'approche « enseigner au bon niveau » utilisée dans les écoles du Sénégal.
export const DOMAINES_REMEDIATION = { lecture: "Lecture", maths: "Mathématiques" };
export const NIVEAUX_REMEDIATION = {
  lecture: [["debutant", "Débutant"], ["lettre", "Lettre"], ["mot", "Mot"], ["paragraphe", "Paragraphe"], ["histoire", "Histoire"]],
  maths: [["debutant", "Débutant"], ["chiffre", "Nombres à 1 chiffre"], ["nombre", "Nombres à 2 chiffres"], ["addition", "Addition"], ["soustraction", "Soustraction"], ["multiplication", "Multiplication"], ["division", "Division"]],
};
export const PERIODES_REMEDIATION = { debut: "Test de début", milieu: "Test de mi-parcours", fin: "Test de fin" };
export const positionnementValide = (x) => {
  const domaine = String(x?.domaine || ""), periode = String(x?.periode || "debut");
  if (!DOMAINES_REMEDIATION[domaine]) return "Domaine : lecture ou mathématiques.";
  if (!PERIODES_REMEDIATION[periode]) return "Test : début, mi-parcours ou fin.";
  if (x.niveau != null && !NIVEAUX_REMEDIATION[domaine].some(([k]) => k === x.niveau)) return "Niveau inconnu pour ce domaine.";
  return null;
};
// Groupes de besoins : élèves regroupés par niveau atteint, par domaine (le dernier test saisi compte).
export const groupesBesoins = (rows) => {
  const out = {};
  for (const [d, niveaux] of Object.entries(NIVEAUX_REMEDIATION)) {
    const dernier = new Map();
    for (const r of rows.filter((x) => x.domaine === d)) {
      const ordre = Object.keys(PERIODES_REMEDIATION).indexOf(r.periode);
      const prev = dernier.get(r.eleve_id);
      if (!prev || ordre > prev.ordre) dernier.set(r.eleve_id, { ...r, ordre });
    }
    const vals = [...dernier.values()];
    out[d] = { testes: vals.length, groupes: niveaux.map(([k, l]) => ({ niveau: k, libelle: l, eleves: vals.filter((v) => v.niveau === k).map((v) => ({ id: v.eleve_id, prenom: v.prenom, nom: v.nom, classe: v.classe })) })) };
  }
  return out;
};

// ═══ Notes : référentiel de PLANETE (écran Compositions → programmer) ═══
// Domaine → matière → sous-matières, tel que PLANETE l'affiche pour l'élémentaire.
export const REFERENTIEL_NOTES = [
  { domaine: "Anglais", matieres: [{ code: "anglais", nom: "Anglais", sous: ["Anglais"] }] },
  { domaine: "Arabe", matieres: [{ code: "arabe", nom: "Arabe", sous: ["Arabe", "Éducation religieuse"] }] },
  { domaine: "Éducation à la science et à la vie sociale", code: "esvs", matieres: [
    { code: "ddm", nom: "Découverte du monde", sous: ["Géographie", "Histoire", "Initiation à la science et à la technologie"] },
    { code: "edd", nom: "Éducation au développement durable", sous: ["Vivre dans son milieu", "Vivre ensemble"] }] },
  { domaine: "Éducation physique, sportive et artistique", code: "epsa", matieres: [
    { code: "art", nom: "Éducation artistique", sous: ["Arts plastiques", "Arts scéniques", "Éducation artistique", "Éducation musicale"] },
    { code: "eps", nom: "Éducation physique et sportive", sous: ["Activités physiques", "Activités sportives"] }] },
  { domaine: "Langue et communication", code: "lc", matieres: [
    { code: "ce", nom: "Communication écrite", sous: ["Écriture", "Lecture", "Production d'écrits", "Renforcement pédagogique"] },
    { code: "co", nom: "Communication orale", sous: ["Langage", "Récitation"] }] },
  { domaine: "Mathématiques", matieres: [{ code: "maths", nom: "Mathématiques", sous: ["Activité de mesure", "Activités de résolution de problèmes", "Activités géométriques", "Activités numériques"] }] },
];
// Une matière du logiciel qui couvre tout un domaine (ex. « Langue et communication » sur le bulletin) se range au niveau du domaine.
export const CODES_NOTES = Object.fromEntries(REFERENTIEL_NOTES.flatMap((d) => [
  ...(d.code ? [[d.code, { code: d.code, nom: `${d.domaine} (domaine entier)`, domaine: d.domaine, sous: d.matieres.map((m) => m.nom), entier: true }]] : []),
  ...d.matieres.map((m) => [m.code, { ...m, domaine: d.domaine }])]));
const COLONNES_NOTES = REFERENTIEL_NOTES.flatMap((d) => [...(d.code ? [d.code] : []), ...d.matieres.map((m) => m.code)]).map((c) => CODES_NOTES[c]);
const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[’']/g, " ");
const REGLES_NOTES = [
  ["anglais", /anglais/], ["arabe", /arabe|religi|coran/],
  ["ce", /lecture|ecriture|graphisme|production|renforcement|communication ecrite|orthographe|grammaire|conjugaison|dictee|redaction/],
  ["co", /langage|recitation|communication orale|vocabulaire|poesie|conte|expression orale/],
  ["edd", /developpement durable|\bedd\b|vivre dans|vdsm|vivre ensemble|valeurs|civique|environnement|hygiene/],
  ["ddm", /decouverte du monde|geograph|histoire|initiation scien|\bist\b|scien/],
  ["maths", /math|calcul|numeriqu|geometri|mesure|resolution|probleme/],
  ["eps", /education physique|\beps\b|sport|psychomotric|motricite/],
  ["art", /\barts?\b|chant|musi|dessin|scenique|plastique|artistique/],
];
// Matière PLANETE d'après le nom d'une matière du logiciel, seulement quand c'est sans ambiguïté
// (une seule matière PLANETE possible) ; sinon rien : l'école choisit elle-même.
export const devinerMatiere = (nom) => {
  const n = norm(nom);
  const codes = [...new Set(REGLES_NOTES.filter(([, re]) => re.test(n)).map(([c]) => c))];
  if (codes.length === 1) return codes[0];
  // Nom du domaine lui-même (« Langue et communication — Ressources ») : rangé au niveau du domaine.
  if (!codes.length) return REFERENTIEL_NOTES.find((d) => d.code && n.includes(norm(d.domaine)))?.code || null;
  return null;
};
// Correspondance enregistrée par l'école, sinon devinée ; « aucune » = pas dans PLANETE.
export const matierePlanete = (nom, corr = {}) => {
  const n = String(nom || "").trim();
  const k = [n, n.split(/\s+—\s+/)[0]].find((x) => x in corr);
  if (k) return corr[k] === "aucune" ? null : corr[k];
  return devinerMatiere(n);
};
export const correspondanceValide = (src) => {
  const out = {};
  for (const [k, v] of Object.entries(src || {})) {
    const nom = String(k).trim().slice(0, 160);
    if (!nom) continue;
    if (v !== "aucune" && !CODES_NOTES[v]) throw Object.assign(new Error(`Matière PLANETE inconnue pour « ${nom} ».`), { status: 400 });
    out[nom] = v;
  }
  return out;
};
// Notes d'une classe regroupées comme PLANETE (domaine → matière), à partir du bulletin calculé par le logiciel.
export const notesPlanete = (b, corr = {}) => {
  const codes = (b.matieres || []).map((m) => matierePlanete(m.nom, corr));
  const colonnes = COLONNES_NOTES.map((c) => ({ code: c.code, nom: c.nom, domaine: c.domaine }))
    .map((c) => ({ ...c, sur: (b.matieres || []).reduce((t, m, k) => t + (codes[k] === c.code ? Number(m.bareme) || 0 : 0), 0), source: (b.matieres || []).filter((_, k) => codes[k] === c.code).map((m) => m.nom) }))
    .filter((c) => c.sur > 0);
  const eleves = (b.eleves || []).map((e) => ({
    eleve_id: e.eleve_id, matricule: e.matricule, nom: e.nom, prenom: e.prenom, sexe: e.sexe,
    notes: Object.fromEntries(colonnes.map((c) => {
      const ls = (e.lignes || []).filter((_, k) => codes[k] === c.code && e.lignes[k].moyenne != null);
      return [c.code, ls.length ? Math.round(ls.reduce((t, l) => t + Number(l.moyenne), 0) * 100) / 100 : null];
    })),
    moyenne: e.moyenne, rang: e.rang,
  }));
  return { colonnes, eleves, hors_planete: (b.matieres || []).filter((_, k) => !codes[k]).map((m) => m.nom) };
};
