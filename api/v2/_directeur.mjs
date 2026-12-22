// Espace Directeur : le « Cahier des charges du directeur d'école » (ministère de l'Éducation nationale, DEPEE)
// traduit en outils. Fonctions pures (validation des fiches, calcul des indicateurs), utilisées par les routes /directeur.
// Toutes les fiches du directeur sont rangées dans une seule table app.dir_fiches (type, sous_type, date, liens, data jsonb).

const txt = (v, max = 4000) => (v == null || v === "" ? null : String(v).trim().slice(0, max) || null);
const ent = (v, min = 0, max = 1e6) => {
  if (v == null || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
};
const dateOk = (v) => (v == null || v === "" ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(v).slice(0, 10)) ? String(v).slice(0, 10) : undefined);
const choix = (v, liste) => (v == null || v === "" ? null : liste.includes(v) ? v : undefined);

// Types de fiches : sous-types possibles, champs de data, liens (classe, enseignant, élève) et champs obligatoires.
export const TYPES = {
  visite: {
    libelle: "Visite de classe",
    liens: ["classe_id", "enseignant_id"], requis: ["date_fiche", "enseignant_id"],
    champs: { duree: ["ent", 0, 600], objet: ["txt", 300], observations: ["txt"], conseils: ["txt"], appreciation: ["choix", ["tres_bien", "bien", "passable", "insuffisant"]] },
  },
  reunion: {
    libelle: "Réunion",
    sous_types: ["animation", "conseil_maitres", "communautes", "performances", "cge", "cellule", "equipe", "autre"], requis: ["date_fiche", "sous_type"],
    champs: { heure: ["txt", 20], duree: ["ent", 0, 1440], lieu: ["txt", 200], theme: ["txt", 300], ordre_du_jour: ["txt"], presents: ["txt"], absents: ["txt"], pv: ["txt", 20000], decisions: ["txt"] },
  },
  controle: {
    libelle: "Contrôle et visa",
    sous_types: ["preparation", "roulement", "repartition", "lecons", "compositions"],
    liens: ["classe_id", "enseignant_id"], requis: ["date_fiche", "sous_type", "classe_id"],
    champs: { etat: ["choix", ["vise", "a_revoir", "non_presente"]], periode: ["txt", 60], observation: ["txt"] },
  },
  patrimoine: {
    libelle: "Patrimoine",
    sous_types: ["mobilier", "materiel_pedagogique", "informatique", "batiment", "sport", "autre"], requis: ["sous_type"],
    champs: { designation: ["txt", 200], quantite: ["ent", 0, 100000], bon: ["ent", 0, 100000], moyen: ["ent", 0, 100000], mauvais: ["ent", 0, 100000], emplacement: ["txt", 200], origine: ["txt", 200], observation: ["txt"] },
  },
  medicale: {
    libelle: "Visite médicale",
    liens: ["classe_id", "eleve_id"], requis: ["date_fiche"],
    champs: { intervenant: ["txt", 200], objet: ["txt", 300], eleves_vus: ["ent", 0, 10000], observations: ["txt"], suite: ["txt"] },
  },
  sanction: {
    libelle: "Sanction",
    sous_types: ["positive", "negative"], liens: ["eleve_id", "classe_id"], requis: ["date_fiche", "sous_type", "eleve_id"],
    champs: { nature: ["txt", 200], motif: ["txt"], parents_informes: ["bool"] },
  },
  membre: {
    libelle: "Membre",
    sous_types: ["equipe_pedagogique", "cellule_animation", "cge"], liens: ["enseignant_id"], requis: ["sous_type"],
    champs: { nom: ["txt", 200], fonction: ["txt", 200], qualite: ["txt", 200], telephone: ["txt", 40] },
  },
  cfee: {
    libelle: "Résultats du CFEE",
    requis: [],
    champs: { annee: ["txt", 20], inscrits_f: ["ent"], inscrits_g: ["ent"], presents_f: ["ent"], presents_g: ["ent"], admis_f: ["ent"], admis_g: ["ent"], entree_6e_f: ["ent"], entree_6e_g: ["ent"] },
  },
  historique: {
    libelle: "Chiffres d'une année passée",
    requis: [],
    champs: { annee: ["txt", 20], effectif_f: ["ent"], effectif_g: ["ent"], promus_f: ["ent"], promus_g: ["ent"], redoublants_f: ["ent"], redoublants_g: ["ent"], abandons_f: ["ent"], abandons_g: ["ent"], frequentation: ["ent", 0, 100] },
  },
};

export const LIBELLES_SOUS_TYPES = {
  animation: "Animation pédagogique et culturelle (par quinzaine)", conseil_maitres: "Conseil des maîtres", communautes: "Réunion avec les communautés (bimestrielle)",
  performances: "Réunion mensuelle sur les performances", cge: "Comité de gestion (CGE)", cellule: "Cellule d'animation", equipe: "Équipe pédagogique", autre: "Autre réunion",
  preparation: "Cahier de préparation", roulement: "Cahier de roulement", repartition: "Répartition mensuelle", lecons: "Cahier de leçons", compositions: "Cahier de compositions",
  mobilier: "Mobilier", materiel_pedagogique: "Matériel pédagogique", informatique: "Informatique", batiment: "Bâtiment et locaux", sport: "Sport", autre_patrimoine: "Autre",
  positive: "Sanction positive", negative: "Sanction négative",
  equipe_pedagogique: "Équipe pédagogique", cellule_animation: "Cellule d'animation pédagogique et culturelle", cge: "Comité de gestion",
};

/** Valide une fiche reçue. Renvoie { ligne } (colonnes de app.dir_fiches) ou { erreur }. */
export function ficheValide(type, b) {
  const t = TYPES[type];
  if (!t) return { erreur: "Type de fiche inconnu." };
  b = b || {};
  const ligne = { type, sous_type: null, date_fiche: null, classe_id: null, enseignant_id: null, eleve_id: null, data: {} };
  if (t.sous_types) {
    const s = choix(b.sous_type, t.sous_types);
    if (s === undefined) return { erreur: "Catégorie invalide." };
    ligne.sous_type = s;
  }
  const d = dateOk(b.date_fiche);
  if (d === undefined) return { erreur: "Date invalide." };
  ligne.date_fiche = d;
  for (const k of t.liens || []) {
    const v = ent(b[k], 1, 2 ** 31 - 1);
    if (v === undefined) return { erreur: "Lien invalide." };
    ligne[k] = v;
  }
  for (const [k, [genre, a, c]] of Object.entries(t.champs)) {
    const brut = b.data ? b.data[k] : b[k];
    let v;
    if (genre === "txt") v = txt(brut, a || 4000);
    else if (genre === "ent") v = ent(brut, a ?? 0, c ?? 1e6);
    else if (genre === "choix") v = choix(brut, a);
    else if (genre === "bool") v = brut == null || brut === "" ? null : !!brut;
    if (v === undefined) return { erreur: `Valeur invalide : ${k}.` };
    if (v !== null) ligne.data[k] = v;
  }
  const NOMS = { date_fiche: "La date", sous_type: "La catégorie", classe_id: "La classe", enseignant_id: "L'enseignant", eleve_id: "L'élève" };
  for (const r of t.requis || []) if (ligne[r] == null) return { erreur: `${NOMS[r] || r} est obligatoire.` };
  if (type === "patrimoine" && !ligne.data.designation) return { erreur: "La désignation est obligatoire." };
  if (type === "membre" && !ligne.data.nom && !ligne.enseignant_id) return { erreur: "Le nom est obligatoire." };
  if ((type === "cfee" || type === "historique") && !/^\d{4}-\d{4}$/.test(ligne.data.annee || "")) return { erreur: "L'année doit s'écrire comme 2024-2025." };
  return { ligne };
}

// ── Réglages du directeur (etablissement.espace_directeur) ──
export const REGLAGES_DEFAUT = { decharge: false, objectif_cfee: 50, plafond_redoublement: 10, objectifs_qualite: "", edt: [], monographie: {} };
export const SECTIONS_MONOGRAPHIE = [
  ["historique", "Historique de l'école"], ["milieu", "Le milieu : quartier, population, activités"], ["locaux", "Les locaux et l'espace scolaire"],
  ["partenaires", "Partenaires et communauté (APE, CGE, ONG…)"], ["activites", "Activités para, péri et post-scolaires"], ["securite", "Sécurité et hygiène"],
  ["difficultes", "Difficultés et besoins"], ["projets", "Projets de l'école"],
];
export function reglagesValides(r) {
  r = r || {};
  const out = { ...REGLAGES_DEFAUT };
  out.decharge = !!r.decharge;
  const c = ent(r.objectif_cfee, 0, 100); if (c != null) out.objectif_cfee = c;
  const p = ent(r.plafond_redoublement, 0, 100); if (p != null) out.plafond_redoublement = p;
  out.objectifs_qualite = txt(r.objectifs_qualite, 4000) || "";
  out.edt = (Array.isArray(r.edt) ? r.edt : []).slice(0, 60).map((x) => ({
    jour: ent(x?.jour, 1, 6) || 1, debut: txt(x?.debut, 5) || "", fin: txt(x?.fin, 5) || "", activite: txt(x?.activite, 200) || "",
  })).filter((x) => x.activite);
  out.monographie = Object.fromEntries(SECTIONS_MONOGRAPHIE.map(([k]) => [k, txt(r.monographie?.[k], 8000) || ""]).filter(([, v]) => v));
  return out;
}

// ── Indicateurs ──
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const fg = (f = 0, g = 0) => ({ f: Number(f) || 0, g: Number(g) || 0, t: (Number(f) || 0) + (Number(g) || 0) });

/**
 * Chiffres d'une année : à partir des inscriptions (effectifs, sorties) et des décisions de fin d'année, ou à défaut
 * des chiffres saisis à la main pour une année passée (fiche « historique »), plus les résultats du CFEE.
 */
export function indicateursAnnee({ libelle, effectif, sorties, promus, redoublants, historique, cfee, frequentation }) {
  const h = historique || null;
  const eff = effectif && effectif.t ? effectif : h ? fg(h.effectif_f, h.effectif_g) : fg();
  const pro = promus && promus.t ? promus : h ? fg(h.promus_f, h.promus_g) : fg();
  const red = redoublants && redoublants.t ? redoublants : h ? fg(h.redoublants_f, h.redoublants_g) : fg();
  const ab = sorties && sorties.t ? sorties : h ? fg(h.abandons_f, h.abandons_g) : fg();
  const base = eff.t + ab.t;
  const c = cfee || null;
  const presents = c ? fg(c.presents_f, c.presents_g) : null, admis = c ? fg(c.admis_f, c.admis_g) : null;
  return {
    annee: libelle, saisie_main: !!h && !(effectif && effectif.t),
    effectif: eff, promus: pro, redoublants: red, abandons: ab,
    taux_promotion: pct(pro.t, eff.t), taux_redoublement: pct(red.t, eff.t), taux_abandon: pct(ab.t, base),
    taux_redoublement_f: pct(red.f, eff.f), taux_redoublement_g: pct(red.g, eff.g),
    taux_abandon_f: pct(ab.f, eff.f + ab.f), taux_abandon_g: pct(ab.g, eff.g + ab.g),
    frequentation: frequentation ?? (h?.frequentation ?? null),
    cfee: c ? { inscrits: fg(c.inscrits_f, c.inscrits_g), presents, admis, taux: pct(admis.t, presents.t), taux_f: pct(admis.f, presents.f), taux_g: pct(admis.g, presents.g) } : null,
  };
}

// Visites de classe : ce que demande le cahier selon que le directeur est déchargé ou non.
export const OBJECTIF_VISITES = {
  decharge: { maitres: 2, jours: 7, heures: 10, texte: "Visiter au moins deux maîtres par semaine (dix heures d'encadrement par semaine)." },
  non_decharge: { maitres: 1, jours: 14, heures: 2, texte: "Visiter un maître tous les quinze jours (deux heures d'encadrement par quinzaine)." },
};
/** Bilan des visites sur la période en cours (semaine ou quinzaine qui se termine aujourd'hui). */
export function bilanVisites(visites, { decharge, aujourdhui }) {
  const o = OBJECTIF_VISITES[decharge ? "decharge" : "non_decharge"];
  const fin = new Date(`${aujourdhui}T12:00:00Z`);
  const debut = new Date(fin); debut.setUTCDate(debut.getUTCDate() - (o.jours - 1));
  const du = debut.toISOString().slice(0, 10);
  const dans = visites.filter((v) => v.date_fiche >= du && v.date_fiche <= aujourdhui);
  const maitres = new Set(dans.map((v) => v.enseignant_id)).size;
  const minutes = dans.reduce((t, v) => t + (Number(v.data?.duree) || 0), 0);
  const total = visites.reduce((t, v) => t + (Number(v.data?.duree) || 0), 0);
  return { objectif: o, du, au: aujourdhui, visites: dans.length, maitres, heures: Math.round(minutes / 6) / 10, atteint: maitres >= o.maitres && minutes >= o.heures * 60, heures_annee: Math.round(total / 6) / 10, visites_annee: visites.length };
}

// Rythme attendu par le cahier des charges (en jours), pour les rappels.
export const RYTHMES = { animation: 15, communautes: 61, performances: 31, roulement: 7, repartition: 31, preparation: 7, lecons: 7 };
/** Pour chaque sous-type à rythme : dernière date et retard éventuel. */
export function rappels(fiches, aujourdhui, codes) {
  const j = (a, b) => Math.round((new Date(`${b}T12:00:00Z`) - new Date(`${a}T12:00:00Z`)) / 864e5);
  return codes.map((c) => {
    const d = fiches.filter((f) => f.sous_type === c && f.date_fiche).map((f) => f.date_fiche).sort().pop() || null;
    const ecart = d ? j(d, aujourdhui) : null;
    return { code: c, libelle: LIBELLES_SOUS_TYPES[c], rythme: RYTHMES[c], derniere: d, depuis: ecart, en_retard: d == null || ecart > RYTHMES[c] };
  });
}
