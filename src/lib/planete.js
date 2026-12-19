// PLANETE 3 (plateforme scolaire de l'État) : valeurs acceptées et fabrication des fichiers d'import.
// Le fichier part du modèle officiel (public/planete/modele-import-eleves.xlsx) : mêmes feuilles,
// mêmes en-têtes, mêmes listes de valeurs. Un fichier par classe, comme PLANETE l'importe.

export const NIVEAUX = ["PS", "MS", "GS", "CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const ELEMENTAIRE = ["CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const STATUTS = { 60: "Passant", 70: "Redoublant" };
export const MOTIFS = { 10: "Orienté", 20: "Transfert", 30: "Examen" };
export const NATIONALITES = { SN: "Sénégal", Autre: "Autre que Sénégal" };
export const LANGUES = { "-99": "Inconnu", 1: "Wolof", 2: "Pulaar" };
export const ORPHELIN = { 0: "Aucun", 1: "De père", 2: "De mère", 3: "De père et de mère" };
export const HANDICAPS = { 0: "Aucun", 1: "Visuel", 2: "Parole", 3: "Auditif", 4: "Mental", 5: "Moteur", 6: "Auditif et de la parole", 7: "Autre" };
export const TYPES_CLASSE = { flux_unique: "Flux unique", multigrade: "Multigrade" };
export const STATUTS_AGENT = { titulaire: "Titulaire", contractuel: "Contractuel" };
// Suggestions pour le corps d'un agent (champ libre : chaque école peut écrire le sien).
export const CORPS = ["Instituteur", "Instituteur adjoint", "Professeur d'enseignement moyen (PEM)", "Professeur d'enseignement secondaire (PES)", "Professeur contractuel", "Maître contractuel", "Volontaire de l'éducation", "Directeur d'école", "Personnel administratif"];

// Fiche établissement, dans l'ordre des écrans de PLANETE.
export const FICHE = {
  identification: [
    ["code_ecole", "Code école PLANETE", "texte", "10 chiffres, en haut de l'écran PLANETE (ex. 3377551282)"],
    ["statut_ecole", "Public ou privé", "statut"],
    ["cycle", "Cycle", "texte", "Élémentaire, préscolaire…"],
    ["ia", "Inspection d'académie (IA)", "texte", "Ex. IA PIKINE GUEDIAWAYE"],
    ["ief", "Inspection (IEF)", "texte", "Ex. IEF KEUR MASSAR"],
    ["district", "District", "texte"],
    ["code_chapitre", "Code chapitre", "texte"],
    ["departement", "Département", "texte"],
    ["commune", "Ville / village", "texte"],
    ["annee_creation", "Année de création", "nombre"],
    ["circulaire_creation", "Circulaire / arrêté de création", "texte"],
    ["salles_classe", "Nombre de salles de classe", "nombre"],
    ["gps_lat", "Latitude GPS", "nombre", "Ex. 14.7645"],
    ["gps_lng", "Longitude GPS", "nombre", "Ex. -17.3660"],
  ],
  infrastructures: [
    ["electricite", "Existence électricité"], ["eau", "Alimentation en eau"], ["bloc_sanitaire", "Bloc sanitaire fonctionnel"],
    ["reseau_telephonique", "Réseau téléphonique"], ["cloture", "Existence clôture"], ["internet", "Connexion internet"],
    ["cantine", "Cantine scolaire"], ["bibliotheque", "Bibliothèque"], ["infirmerie", "Infirmerie"],
    ["cour_recreation", "Cour de récréation"], ["terrain_sport", "Terrain de sport"], ["personnel_service", "Personnel de service"],
  ],
  gouvernance: [
    ["reglement_interieur", "Règlement intérieur"], ["cge", "Comité de gestion (CGE)"], ["projet_etablissement", "Projet d'établissement"],
    ["gouvernement_eleves", "Gouvernement d'élèves"], ["cellules_pedagogiques", "Cellules pédagogiques"], ["clubs_eleves", "Clubs d'élèves"],
  ],
};

export const ouiNon = (v) => (v === true ? "Oui" : v === false ? "Non" : "Non renseigné");
export const nb = (x) => (x ? x.f + x.g : 0);

// Format des valeurs dans le fichier. « mots » : les listes déroulantes du modèle (Homme / Femme, Passant / Redoublant),
// celles que le modèle accepte dans ses cellules. « codes » : les codes notés en en-tête (H / F, 60 / 70).
export const FORMATS = { mots: "Comme les listes du modèle (Homme, Femme, Passant, Redoublant)", codes: "En codes (H, F, 60, 70)" };
const valeurSexe = (s, format) => (s === "F" ? (format === "codes" ? "F" : "Femme") : s === "M" ? (format === "codes" ? "H" : "Homme") : "");
const valeurStatut = (st, format) => (format === "codes" ? st : STATUTS[st] || "");
const PREMIERE_LIGNE = 8;

let modele = null;
const chargerModele = async () => {
  if (!modele) {
    const r = await fetch("/planete/modele-import-eleves.xlsx");
    if (!r.ok) throw new Error("Modèle PLANETE introuvable. Rechargez la page puis réessayez.");
    modele = await r.arrayBuffer();
  }
  return modele.slice(0);
};

// Fichier d'import PLANETE pour une liste d'élèves (une classe). Renvoie un Blob .xlsx.
export async function fichierClasse({ codeEcole, nomEcole, eleves, format = "mots" }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await chargerModele());
  const ws = wb.getWorksheet("Données");
  ws.getCell("B3").value = codeEcole || "";
  ws.getCell("B4").value = nomEcole || "";
  const fin = Math.max(PREMIERE_LIGNE + eleves.length - 1, 64);
  eleves.forEach((e, i) => {
    const row = ws.getRow(PREMIERE_LIGNE + i);
    const vals = [
      (e.prenom || "").trim().toUpperCase(), (e.nom || "").trim().toUpperCase(), e.date_naissance ? String(e.date_naissance).slice(0, 10) : "",
      (e.lieu_naissance || "").trim(), e.controle_date !== "invalide" && e.age >= 0 ? e.age : "", valeurSexe(e.sexe, format),
      e.extrait_naissance === true ? "Oui" : e.extrait_naissance === false ? "Non" : "", e.niveau || "", valeurStatut(e.statut, format),
    ];
    vals.forEach((v, j) => { row.getCell(j + 1).value = v === "" ? null : v; });
    row.commit();
  });
  // Listes déroulantes du modèle (Excel les garde à la place des listes d'origine, sur toute la liste d'élèves).
  const L = "'Liste des valeurs Valide '";
  const liste = (plage, formule) => ws.dataValidations.add(plage, { type: "list", allowBlank: true, showInputMessage: true, promptTitle: "Sélectionner dans cette liste", prompt: "Sélectionner dans cette liste", formulae: [formule] });
  liste(`F${PREMIERE_LIGNE}:F${fin}`, format === "codes" ? `${L}!$A$2:$A$3` : `${L}!$B$2:$B$3`);
  liste(`G${PREMIERE_LIGNE}:G${fin}`, '"Oui,Non"');
  liste(`H${PREMIERE_LIGNE}:H${Math.max(fin, 285)}`, `${L}!$D$29:$D$37`);
  liste(`I${PREMIERE_LIGNE}:I${fin}`, format === "codes" ? `${L}!$D$8:$D$9` : `${L}!$E$8:$E$9`);
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// Nom de fichier gardé pour toutes les classes (PLANETE renomme lui-même le fichier importé).
export const nomFichier = (sigle, annee) => `import_eleves_${(sigle || "ecole").replace(/[^A-Za-z0-9]+/g, "_")}_${(annee || "").replace(/[^0-9-]+/g, "")}.xlsx`.replace(/_\.xlsx$/, ".xlsx");
export const nomDossier = (c) => String(c.nom || c.niveau || "classe").replace(/[\\/:*?"<>|]+/g, "-").trim();

export const telecharger = (blob, nom) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30e3);
};

// Toutes les classes dans un ZIP : un dossier par classe, chacun avec son fichier.
export async function zipClasses({ classes, eleves, codeEcole, nomEcole, nom, format }) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const c of classes) {
    const liste = eleves.filter((e) => e.classe_id === c.id);
    if (!liste.length) continue;
    zip.folder(nomDossier(c)).file(nom, await fichierClasse({ codeEcole, nomEcole, eleves: liste, format }));
  }
  return zip.generateAsync({ type: "blob" });
}

// Ce qui manque à un élève pour l'import (colonnes obligatoires du modèle).
export const manques = (e) => [
  !e.date_naissance && "date de naissance", e.controle_date === "invalide" && "date à corriger", !e.lieu_naissance && "lieu de naissance",
  !e.sexe && "sexe", e.extrait_naissance == null && "extrait", !e.niveau && "niveau",
].filter(Boolean);
