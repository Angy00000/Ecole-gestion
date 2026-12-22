// Modules que chaque école choisit d'activer (Paramètres → Modules, ou la console).
// Un module désactivé est seulement caché : ses pages, ses données et son API restent intactes.
// etablissement.modules = { code: true | false } ; une clé absente prend la valeur « defaut » du module.
// Aucun réglage enregistré (null) = tout ce qui existait avant reste visible.

export const BASE = "Élèves, classes, listes et états, notes et bulletins, absences et appel, emploi du temps, personnel, annonces, paramètres";

export const MODULES = [
  { code: "finances", titre: "Paiements et caisse", sub: "Encaissements, reçus, caisse, factures mensuelles, impayés, recettes, dépenses, rapports. À désactiver pour une école publique sans frais de scolarité.", defaut: true },
  { code: "services", titre: "Services aux élèves", sub: "Cantine, cours du soir, uniformes, cotisation des fêtes, fournitures et stock.", defaut: true, requiert: "finances" },
  { code: "planete", titre: "PLANETE", sub: "Fiche PLANETE des élèves, cahier journal et visa, compositions, remédiation, exports pour la plateforme de l'État.", defaut: true },
  { code: "vie_scolaire", titre: "Vie scolaire", sub: "Surveillance, discipline et suivi des élèves.", defaut: true },
  { code: "infirmerie", titre: "Infirmerie", sub: "Passages à l'infirmerie, stock de médicaments, rapports.", defaut: true },
  { code: "evenements", titre: "Événements", sub: "Fêtes, kermesses, journées culturelles, réunions : budget, tâches, invitations.", defaut: true },
  { code: "imprimes", titre: "Imprimés vierges", sub: "Fiches d'inscription, autorisations, règlements, convocations à imprimer.", defaut: true },
  { code: "archives", titre: "Archives officielles", sub: "NINEA, autorisation d'ouverture, RCCM, contrats et autres documents de l'école.", defaut: true },
  { code: "directeur", titre: "Espace Directeur", sub: "Le cahier des charges du directeur d'école : objectifs (CFEE, redoublement), statistiques sur 5 ans, visites de classe, contrôle et visa des cahiers, réunions avec procès-verbal, équipes, registres, patrimoine, sanctions, monographie, affichage.", defaut: false },
  { code: "programme", titre: "Programme officiel et manuels", sub: "Objectifs du programme par classe, répartition par mois visée par la direction, objectif du jour dans le cahier journal, manuels de l'école et liste de fournitures.", defaut: false },
];

const PAR_CODE = Object.fromEntries(MODULES.map((m) => [m.code, m]));

/** Le module est-il actif pour cette école ? (inconnu ou sans réglage : actif) */
export function moduleActif(etab, code) {
  if (!code) return true;
  const m = PAR_CODE[code];
  if (!m) return true;
  const reglage = etab?.modules && typeof etab.modules === "object" ? etab.modules : null;
  const ok = reglage && typeof reglage[code] === "boolean" ? reglage[code] : m.defaut;
  return ok && (!m.requiert || moduleActif(etab, m.requiert));
}

// Pages de chaque module (début du chemin).
const CHEMINS = [
  ["/paiements", "finances"], ["/caisse", "finances"], ["/factures", "finances"], ["/impayes", "finances"],
  ["/recettes", "finances"], ["/depenses", "finances"], ["/rapports", "finances"], ["/recus", "finances"],
  ["/services", "services"], ["/fournitures", "services"],
  ["/planete", "planete"], ["/cahier-journal", "planete"], ["/remediation", "planete"],
  ["/evenements", "evenements"],
  ["/vie-scolaire", "vie_scolaire"], ["/infirmerie", "infirmerie"], ["/anomalies", "finances"],
  ["/imprimes", "imprimes"],
  ["/archives", "archives"],
  ["/directeur", "directeur"],
  ["/programme", "programme"],
];

/** Module dont dépend une page, ou null pour les pages de base. */
export function moduleDeChemin(chemin) {
  const p = String(chemin || "");
  const t = CHEMINS.find(([c]) => p === c || p.startsWith(`${c}/`) || p.startsWith(`${c}?`));
  return t ? t[1] : null;
}

// Droits qu'un module désactivé retire de l'affichage (boutons, cartes du tableau de bord, menus).
const DROITS = {
  finances: ["finances.", "recus.", "depenses.", "stock."],
  evenements: ["evenements."],
};

/** Le droit est-il caché par un module désactivé ? */
export function droitMasque(etab, droit) {
  return Object.entries(DROITS).some(([code, prefixes]) => !moduleActif(etab, code) && prefixes.some((p) => String(droit).startsWith(p)));
}

/** Réglage complet (chaque module avec sa valeur), pour l'écran de choix. */
export function reglageModules(etab) {
  return Object.fromEntries(MODULES.map((m) => [m.code, etab?.modules && typeof etab.modules[m.code] === "boolean" ? etab.modules[m.code] : m.defaut]));
}
