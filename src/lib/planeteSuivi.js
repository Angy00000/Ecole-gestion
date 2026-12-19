// PLANETE : fichier Excel du suivi pédagogique (cahier journal et appel de la semaine, compositions,
// remédiation, emplois du temps). Fait à partir des écrans de PLANETE, pour garder une trace ou la montrer à l'inspection.

const BLEU = "FF25476A", ROUGE = "FFE0673F", VERT = "FF2E9E6A";
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const dateFr = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");
export const ETATS_CAHIER = { visee: "Visée", a_viser: "À viser", non_commencee: "Non commencée" };
export const ETATS_COMPO = { complete: "Complète", partielle: "Partielle", en_attente: "En attente", a_venir: "À venir" };

const entete = (ws, ligne, titres, largeurs) => {
  titres.forEach((t, i) => {
    const c = ws.getCell(ligne, i + 1);
    c.value = t; c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BLEU } };
    c.alignment = { vertical: "middle", wrapText: true };
    if (largeurs?.[i]) ws.getColumn(i + 1).width = largeurs[i];
  });
};
const titre = (ws, ecole, t, sous) => {
  ws.getCell("A1").value = ecole; ws.getCell("A1").font = { bold: true, size: 14, color: { argb: BLEU } };
  ws.getCell("A2").value = t; ws.getCell("A2").font = { bold: true, size: 12 };
  if (sous) ws.getCell("A3").value = sous;
};

export async function fichierSuivi({ ecole, suivi, compos, remed, emplois }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  if (suivi) {
    const ws = wb.addWorksheet("Cahier journal", { views: [{ state: "frozen", ySplit: 6 }] });
    const t = suivi.totaux;
    titre(ws, ecole, "Suivi des cahiers journaux", `Semaine du ${dateFr(suivi.semaine.lundi)} au ${dateFr(suivi.semaine.vendredi)} · taux de remplissage ${t.renseignees} / ${t.prevues} (${t.taux} %)`);
    ws.getCell("A4").value = `Appels faits : ${t.appels_faits} / ${t.appels_attendus} · Taux de présence : ${t.taux_presence == null ? "—" : `${t.taux_presence} %`} · Absences : ${t.absences} · Retards : ${t.retards} · Classes avec appel incomplet : ${t.appel_incomplet}`;
    entete(ws, 6, ["Classe", "Niveau", "Enseignant", "Activités renseignées", "Activités prévues", "Taux", ...JOURS.map((j) => `Appel ${j.toLowerCase()}`), "Absences", "Retards", "Dernière saisie", "Visa"], [14, 8, 24, 12, 12, 8, 10, 10, 10, 10, 10, 10, 10, 18, 26]);
    suivi.lignes.forEach((l, i) => {
      const r = ws.getRow(7 + i);
      r.values = [l.nom, l.niveau || "", l.enseignant || "", l.renseignees, l.prevues, `${l.taux} %`,
        ...l.appel.map((x, j) => (x ? "Fait" : suivi.semaine.jours[j] > new Date().toISOString().slice(0, 10) ? "" : "Non fait")),
        l.absences, l.retards, l.derniere_saisie || "", l.visa ? `Visée le ${dateFr(l.visa.le)} ${l.visa.par ? `par ${l.visa.par}` : ""}` : ETATS_CAHIER[l.etat]];
      for (let j = 7; j <= 11; j++) { const c = r.getCell(j); if (c.value === "Non fait") c.font = { color: { argb: ROUGE }, bold: true }; if (c.value === "Fait") c.font = { color: { argb: VERT } }; }
      if (!l.prevues) { r.getCell(5).value = "Sans emploi du temps"; r.getCell(5).font = { color: { argb: ROUGE }, bold: true }; }
    });
  }
  if (compos) {
    const ws = wb.addWorksheet("Compositions", { views: [{ state: "frozen", ySplit: 5 }] });
    const t = compos.totaux;
    titre(ws, ecole, "Compositions : avancement de la saisie des notes", `${compos.trimestre ? `Trimestre ${compos.trimestre} · ` : ""}${t.planifiees} composition(s) planifiée(s) · ${t.pct_completes} % de notes complètes · Complètes ${t.completes} · Partielles ${t.partielles} · En attente ${t.en_attente} · À venir ${t.a_venir}`);
    entete(ws, 5, ["Classe", "Matière", "Libellé", "Date", "Élèves", "Notes saisies", "État"], [14, 26, 22, 12, 10, 12, 14]);
    const noms = new Map((compos.classes || []).map((c) => [c.id, c.nom]));
    compos.evaluations.forEach((e, i) => {
      const r = ws.getRow(6 + i);
      r.values = [noms.get(e.classe_id) || "", e.matiere, e.libelle || "", dateFr(e.date_eval), e.effectif, e.saisies, ETATS_COMPO[e.etat]];
      if (e.etat === "en_attente" || e.etat === "partielle") r.getCell(7).font = { color: { argb: ROUGE }, bold: true };
    });
  }
  if (remed) {
    const ws = wb.addWorksheet("Remédiation");
    titre(ws, ecole, "Remédiation : groupes de besoins", "Dernier test de positionnement saisi pour chaque élève");
    let r = 5;
    for (const [d, lib] of Object.entries(remed.domaines)) {
      const g = remed.groupes[d];
      const c = ws.getCell(r, 1); c.value = `${lib} · ${g.testes} élève(s) testé(s)`; c.font = { bold: true, color: { argb: BLEU }, size: 12 }; r++;
      entete(ws, r, ["Groupe (niveau)", "Élèves", "Liste"], [26, 10, 90]); r++;
      for (const x of g.groupes) { ws.getRow(r).values = [x.libelle, x.eleves.length, x.eleves.map((e) => `${e.prenom} ${e.nom} (${e.classe})`).join(", ")]; ws.getCell(r, 3).alignment = { wrapText: true }; r++; }
      r++;
    }
  }
  for (const em of emplois || []) {
    const ws = wb.addWorksheet(`EDT ${em.nom}`.replace(/[\\/?*[\]:]/g, "-").slice(0, 31));
    titre(ws, ecole, `Emploi du temps · ${em.nom}`, `${em.creneaux.length} créneau(x) par semaine`);
    entete(ws, 5, ["Horaire", ...JOURS], [14, 26, 26, 26, 26, 26]);
    const heures = [...new Set(em.creneaux.map((c) => `${c.heure_debut}-${c.heure_fin}`))].sort();
    heures.forEach((h, i) => {
      const row = ws.getRow(6 + i);
      row.getCell(1).value = h.replace("-", " - ");
      for (let j = 1; j <= 5; j++) row.getCell(j + 1).value = em.creneaux.filter((c) => c.jour === j && `${c.heure_debut}-${c.heure_fin}` === h).map((c) => c.activite).join(" / ");
      row.alignment = { wrapText: true, vertical: "top" };
    });
  }
  if (!wb.worksheets.length) wb.addWorksheet("Vide");
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// Bulletins : récapitulatif Excel d'une ou plusieurs classes pour une période (élèves, notes par matière,
// total, moyenne, rang, mention, appréciation). Les bulletins eux-mêmes restent ceux du logiciel (PDF).
const arrondi = (x) => (x == null || Number.isNaN(Number(x)) ? "" : Math.round(Number(x) * 100) / 100);
export async function fichierBulletins({ ecole, periode, bulletins }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  for (const b of bulletins) {
    const ws = wb.addWorksheet(String(b.classe?.nom || "Classe").replace(/[\\/?*[\]:]/g, "-").slice(0, 31), { views: [{ state: "frozen", xSplit: 4, ySplit: 5 }] });
    const sur = b.matieres.reduce((t, m) => t + (Number(m.bareme) || 0), 0);
    titre(ws, ecole, `Bulletins · ${b.classe?.nom || ""} · ${periode}`, `${b.classe?.annee || ""} · ${b.stats?.effectif || 0} élève(s) · moyenne de la classe ${arrondi(b.stats?.moyenne)} sur ${b.classe?.bareme || ""}`);
    entete(ws, 5, ["N°", "Matricule", "Nom", "Prénom", "Sexe", ...b.matieres.map((m) => `${m.nom} (sur ${m.bareme})`), `Total (sur ${sur})`, `Moyenne (sur ${b.classe?.bareme || ""})`, "Rang", "Mention", "Moyenne générale", "Rang général", "Absences", "Retards", "Appréciation", "Décision"],
      [5, 12, 18, 20, 6, ...b.matieres.map(() => 14), 12, 12, 8, 14, 12, 10, 10, 9, 30, 16]);
    b.eleves.forEach((e, i) => {
      ws.getRow(6 + i).values = [i + 1, e.matricule || "", String(e.nom || "").toUpperCase(), e.prenom, e.sexe === "M" ? "G" : e.sexe || "",
        ...b.matieres.map((_, k) => arrondi(e.lignes?.[k]?.moyenne)), arrondi(e.total), arrondi(e.moyenne), e.rang ?? "", e.mention || "",
        arrondi(e.moyenne_generale), e.rang_general ?? "", e.absences || 0, e.retards || 0, e.observation || "", e.decision || ""];
    });
  }
  if (!wb.worksheets.length) wb.addWorksheet("Vide");
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// Notes rangées comme PLANETE (domaine → matière), une feuille par classe. Les notes viennent du bulletin du logiciel.
export async function fichierNotesPlanete({ ecole, periode, classes }) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  for (const n of classes) {
    const ws = wb.addWorksheet(String(n.classe?.nom || "Classe").replace(/[\\/?*[\]:]/g, "-").slice(0, 31), { views: [{ state: "frozen", xSplit: 4, ySplit: 6 }] });
    titre(ws, ecole, `Notes au format PLANETE · ${n.classe?.nom || ""} · ${periode}`, n.hors_planete?.length ? `Matières hors PLANETE (non reprises) : ${n.hors_planete.join(", ")}` : "Toutes les matières sont rangées dans PLANETE");
    const cols = n.colonnes;
    // Ligne 5 : domaines, ligne 6 : matières.
    ["N°", "Matricule", "Nom", "Prénom"].forEach((t, i) => { ws.getCell(6, i + 1).value = t; });
    cols.forEach((c, i) => { ws.getCell(5, 5 + i).value = c.domaine; ws.getCell(6, 5 + i).value = `${c.nom} (sur ${c.sur})`; });
    for (const r of [5, 6]) for (let i = 1; i <= 4 + cols.length; i++) {
      const c = ws.getCell(r, i); c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.alignment = { wrapText: true, vertical: "middle" };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: r === 5 ? "FF1B3550" : BLEU } };
    }
    [5, 12, 18, 20, ...cols.map(() => 18)].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.getRow(6).height = 32;
    n.eleves.forEach((e, i) => {
      ws.getRow(7 + i).values = [i + 1, e.matricule || "", String(e.nom || "").toUpperCase(), e.prenom, ...cols.map((c) => (e.notes[c.code] == null ? "" : e.notes[c.code]))];
    });
  }
  if (!wb.worksheets.length) wb.addWorksheet("Vide");
  return new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
