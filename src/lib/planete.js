// PLANETE 3 (plateforme scolaire de l'État) : valeurs acceptées et fabrication des fichiers d'import.
// Le fichier part du modèle officiel (public/planete/modele-import-eleves.xlsx) : mêmes feuilles,
// mêmes en-têtes, mêmes listes de valeurs. Un fichier par classe, comme PLANETE l'importe.

export const NIVEAUX = ["PS", "MS", "GS", "CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const ELEMENTAIRE = ["CI", "CP", "CE1", "CE2", "CM1", "CM2"];
export const CYCLES_PLANETE = { elementaire: "Élémentaire (CI à CM2)", prescolaire: "Préscolaire (PS, MS, GS)" };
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
    ["nom_planete", "Nom de l'école sur PLANETE", "texte", "Tel qu'écrit sur PLANETE (ex. CPEE SAINT JEAN BAPTISTE)"],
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
export const FORMATS = { mots: "En mots : Homme / Femme, Passant / Redoublant (conseillé)", codes: "En codes : H / F, 60 / 70" };

// Fiche école : fichier à garder ou à recopier dans PLANETE (Etablissement, « Éditer la fiche »).
export async function fichierFiche({ ecole, fiche }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Fiche école");
  ws.getColumn(1).width = 46; ws.getColumn(2).width = 40;
  ws.getCell("A1").value = ecole; ws.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF25476A" } };
  ws.getCell("A2").value = "Fiche établissement PLANETE";
  let r = 4;
  const titre = (t) => { const c = ws.getCell(r, 1); c.value = t; c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF25476A" } }; ws.getCell(r, 2).fill = c.fill; r++; };
  const ligne = (l, v) => { ws.getCell(r, 1).value = l; ws.getCell(r, 2).value = v == null || v === "" ? "Non renseigné" : v; if (v == null || v === "") ws.getCell(r, 2).font = { color: { argb: "FFE0673F" }, bold: true }; r++; };
  titre("Identification");
  for (const [k, l, type] of FICHE.identification) ligne(l, type === "statut" ? ({ public: "Public", prive: "Privé" })[fiche[k]] : fiche[k]);
  r++; titre("Infrastructures et équipements");
  for (const [k, l] of FICHE.infrastructures) ligne(l, fiche[k] == null ? null : ouiNon(fiche[k]));
  r++; titre("Gouvernance");
  for (const [k, l] of FICHE.gouvernance) ligne(l, fiche[k] == null ? null : ouiNon(fiche[k]));
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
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
// Ce qui manque à un élève pour la feuille d'import (liste calculée par le serveur quand elle est fournie).
export const MANQUES = { date: "date de naissance", date_fausse: "date à corriger", lieu: "lieu de naissance", sexe: "sexe", extrait: "extrait de naissance", niveau: "niveau de la classe" };
export const manques = (e) => Array.isArray(e.manque) ? e.manque.map((k) => MANQUES[k] || k) : [
  !e.date_naissance && "date de naissance", e.controle_date === "invalide" && "date à corriger", !e.lieu_naissance && "lieu de naissance",
  !e.sexe && "sexe", e.extrait_naissance == null && "extrait", !e.niveau && "niveau",
].filter(Boolean);

// ── Liste du personnel : même fichier que l'export « Personnel » de PLANETE (onglets Personnel et Statistiques) ──
export const CATEGORIES_AGENT = { administratif: "Administratif", operationnel: "Opérationnel" };
const BLEU = "FF25476A", GRIS = "FFEEF2F6";
const COLONNES_PERSONNEL = [
  ["N°", "n", 6, "center"], ["IEN", "ien", 14, "center"], ["Matricule", "matricule", 14, "center"], ["Prénom", "prenom", 22], ["Nom", "nom", 20],
  ["Sexe", "sexe", 7, "center"], ["Date de naissance", "date_naissance", 17, "center"], ["Âge", "age", 7, "center"], ["Lieu de naissance", "lieu_naissance", 20],
  ["Téléphone", "telephone", 15, "center"], ["E-mail", "email", 26], ["E-mail professionnel", "email_pro", 26], ["Corps", "corps", 22], ["Grade", "grade", 20],
  ["Fonction", "fonction", 24], ["Code spécialité", "code_specialite", 13, "center"], ["Spécialité", "specialite", 26], ["Catégorie", "categorie", 15], ["Affectation", "affectation", 22],
];
const bord = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
const dateExcel = (iso) => { const [y, m, j] = String(iso).split("-").map(Number); return new Date(Date.UTC(y, m - 1, j)); };
const jjmmaaaa = (iso) => String(iso).slice(0, 10).split("-").reverse().join("/");
export const nomFichierPersonnel = (ecole, date) => `Personnel_${String(ecole || "ECOLE").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}_${date}.xlsx`;
export async function fichierPersonnel({ ecole, annee, date, lignes, stats }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Personnel", { views: [{ state: "frozen", xSplit: 5, ySplit: 6 }] });
  const der = COLONNES_PERSONNEL.length;
  COLONNES_PERSONNEL.forEach(([, , w], i) => { ws.getColumn(i + 1).width = w; });
  const titre = (r, texte, font) => { ws.mergeCells(r, 1, r, der); const c = ws.getCell(r, 1); c.value = texte; c.font = { name: "Calibri", size: 11, color: { argb: "FF000000" }, ...font }; c.alignment = { horizontal: "center" }; };
  titre(1, ecole, { bold: true, size: 14, color: { argb: BLEU } });
  titre(2, "Liste du personnel", { bold: true, size: 12 });
  titre(3, `Année scolaire : ${annee}`, {});
  titre(4, `Effectif : ${stats.total}  |  Hommes : ${stats.hommes}  |  Femmes : ${stats.femmes}  |  Administratif : ${stats.administratif}  |  Opérationnel : ${stats.operationnel}`, { bold: true });
  COLONNES_PERSONNEL.forEach(([t], i) => {
    const c = ws.getCell(6, i + 1);
    c.value = t; c.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLEU } }; c.alignment = { horizontal: "center" }; c.border = bord;
  });
  lignes.forEach((l, k) => {
    COLONNES_PERSONNEL.forEach(([, cle, , al], i) => {
      const c = ws.getCell(7 + k, i + 1);
      let v = l[cle];
      if (cle === "date_naissance") { v = v ? dateExcel(v) : null; c.numFmt = "dd/mm/yyyy"; }
      c.value = v === "" ? null : v;
      c.font = { name: "Calibri", size: 11, color: { argb: "FF000000" } };
      if (al) c.alignment = { horizontal: al };
      c.border = bord;
    });
  });
  const st = wb.addWorksheet("Statistiques");
  [38, 14, 14, 14, 14].forEach((w, i) => { st.getColumn(i + 1).width = w; });
  const noir = { name: "Calibri", size: 11, color: { argb: "FF000000" } };
  st.getCell("A1").value = "Statistiques du personnel"; st.getCell("A1").font = { ...noir, bold: true, size: 14, color: { argb: BLEU } }; st.mergeCells("A1:E1");
  st.getCell("A2").value = `${ecole} - Année scolaire ${annee}`; st.getCell("A2").font = noir; st.mergeCells("A2:E2");
  let r = 4;
  const bandeau = (texte) => { st.mergeCells(r, 1, r, 5); const c = st.getCell(r, 1); c.value = texte; c.font = { ...noir, bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLEU } }; r++; };
  const entete = (cols) => { cols.forEach((t, i) => { const c = st.getCell(r, i + 1); c.value = t; c.font = { ...noir, bold: true }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GRIS } }; c.border = bord; if (i) c.alignment = { horizontal: "center" }; }); r++; };
  const ligne = (vals, colPart = vals.length - 1) => { vals.forEach((v, i) => { const c = st.getCell(r, i + 1); c.value = v; c.font = noir; c.border = bord; if (i) c.alignment = { horizontal: "center" }; if (i === colPart) c.numFmt = "0.0%"; }); r++; };
  bandeau("EFFECTIFS"); entete(["Libellé", "Nombre", "Part", null, null]);
  stats.effectifs.forEach((x) => ligne([x.libelle, x.nombre, x.part, null, null], 2));
  r++;
  const tableau = (titreT, premiere, liste) => { bandeau(titreT); entete([premiere, "Hommes", "Femmes", "Total", "Part"]); liste.forEach((x) => ligne([x.libelle, x.hommes, x.femmes, x.total, x.part])); r++; };
  tableau(`PYRAMIDE DES ÂGES (âge révolu au ${jjmmaaaa(date)})`, "Tranche d'âge", stats.pyramide);
  tableau("RÉPARTITION PAR CORPS", "Corps", stats.corps);
  tableau("RÉPARTITION PAR FONCTION", "Fonction", stats.fonctions);
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
