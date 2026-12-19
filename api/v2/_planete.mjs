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
