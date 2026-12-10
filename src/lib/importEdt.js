// Import d'emplois du temps depuis un fichier : Excel, CSV, Word (lus dans le navigateur),
// photo ou PDF (lus par l'assistant côté serveur). Tout aboutit au même format :
// { classes: [{ nom, creneaux: [{ jour, heure_debut, heure_fin, texte, matiere, enseignant, salle, doute }] }] }
// puis l'administrateur vérifie et corrige avant d'enregistrer.

export const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const NOMS_JOURS = [["lundi", "lun"], ["mardi", "mar"], ["mercredi", "mer"], ["jeudi", "jeu"], ["vendredi", "ven"], ["samedi", "sam"]];
export const jourDe = (s) => {
  const t = sansAccent(s).replace(/[^a-z]/g, "");
  if (!t) return null;
  const i = NOMS_JOURS.findIndex(([l, c]) => t === l || t === c || t.startsWith(l) || (t.length <= 4 && t.startsWith(c)));
  return i >= 0 ? i + 1 : null;
};
// « 8h », « 08h30 », « 8:30 », « 8.30 », « 830 » → « 08:30 »
export const heureDe = (s) => {
  if (s instanceof Date) return `${String(s.getUTCHours()).padStart(2, "0")}:${String(s.getUTCMinutes()).padStart(2, "0")}`;
  if (typeof s === "number" && s > 0 && s < 1) { const m = Math.round(s * 1440); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; }
  const m = String(s ?? "").trim().match(/^(\d{1,2})\s*(?:[h:.]\s*(\d{2})?|(\d{2}))?\s*(?:mn|min)?$/i);
  if (!m) return null;
  const h = Number(m[1]), mn = Number(m[2] || m[3] || 0);
  if (h > 23 || mn > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(mn).padStart(2, "0")}`;
};
// « 08h00 - 09h00 », « 8h-9h », « 08:00 à 09:00 » → ["08:00", "09:00"]
export const plageDe = (s) => {
  const parts = String(s ?? "").replace(/\s+/g, " ").split(/\s*(?:-|–|—|à|a|>|\/|au)\s*/i).filter(Boolean);
  if (parts.length !== 2) return null;
  const a = heureDe(parts[0]), b = heureDe(parts[1]);
  return a && b && b > a ? [a, b] : null;
};
const texteCellule = (v) => {
  if (v == null) return "";
  if (v instanceof Date) return heureDe(v);
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((r) => r.text).join("");
    if (v.text != null) return String(v.text);
    if (v.result != null) return texteCellule(v.result);
    return "";
  }
  return String(v);
};
const PAUSE = /^(recre|recreation|pause|dejeuner|repas)/;

// Tableau « en grille » (comme sur papier) : une ligne par horaire, une colonne par jour.
function lireGrille(rows) {
  for (let h = 0; h < Math.min(rows.length, 15); h++) {
    const cols = {};
    rows[h].forEach((c, j) => { const d = jourDe(c); if (d && !Object.values(cols).includes(d)) cols[j] = d; });
    if (Object.keys(cols).length < 3) continue;
    const creneaux = [];
    for (const r of rows.slice(h + 1)) {
      // Horaire : dans une colonne avant les jours (souvent la première), en une case « 8h-9h » ou en deux cases.
      const avant = r.slice(0, Math.min(...Object.keys(cols).map(Number)));
      let plage = null;
      for (let k = 0; k < avant.length && !plage; k++) plage = plageDe(avant[k]) || (heureDe(avant[k]) && heureDe(avant[k + 1]) && heureDe(avant[k + 1]) > heureDe(avant[k]) ? [heureDe(avant[k]), heureDe(avant[k + 1])] : null);
      if (!plage) continue;
      const vals = Object.entries(cols).map(([j, d]) => [d, String(r[j] ?? "").trim()]);
      if (vals.every(([, v]) => !v || PAUSE.test(sansAccent(v)))) continue; // récréation sur toute la ligne : affichée automatiquement
      for (const [jour, v] of vals) if (v) creneaux.push({ jour, heure_debut: plage[0], heure_fin: plage[1], texte: v });
    }
    if (creneaux.length) return fusionner(creneaux);
  }
  return null;
}
// Tableau « en liste » : une ligne par créneau avec des colonnes Jour, Début, Fin, Matière…
function lireListe(rows) {
  const ent = { jour: /^jour/, debut: /^(debut|de$|heure debut|heure de debut)/, fin: /^(fin|a$|heure fin|heure de fin)/, horaire: /^(horaire|heure|creneau|plage)/,
    matiere: /^(matiere|activite|cours|discipline)/, enseignant: /^(enseignant|professeur|prof|maitre|maitresse)/, salle: /^salle/, classe: /^classe/ };
  for (let h = 0; h < Math.min(rows.length, 15); h++) {
    const idx = {};
    rows[h].forEach((c, j) => { const t = sansAccent(c); for (const [k, re] of Object.entries(ent)) if (!(k in idx) && re.test(t)) { idx[k] = j; break; } });
    if (!("jour" in idx) || !("matiere" in idx) || !(("debut" in idx && "fin" in idx) || "horaire" in idx)) continue;
    const out = {};
    for (const r of rows.slice(h + 1)) {
      const jour = jourDe(r[idx.jour]) || (Number(r[idx.jour]) >= 1 && Number(r[idx.jour]) <= 6 ? Number(r[idx.jour]) : null);
      const plage = "debut" in idx ? [heureDe(r[idx.debut]), heureDe(r[idx.fin])] : plageDe(r[idx.horaire]);
      const mat = String(r[idx.matiere] ?? "").trim();
      if (!jour || !plage?.[0] || !plage?.[1] || plage[1] <= plage[0] || !mat) continue;
      const cl = "classe" in idx ? String(r[idx.classe] ?? "").trim() : "";
      (out[cl] ||= []).push({ jour, heure_debut: plage[0], heure_fin: plage[1], matiere: mat,
        enseignant: "enseignant" in idx ? String(r[idx.enseignant] ?? "").trim() : "", salle: "salle" in idx ? String(r[idx.salle] ?? "").trim() : "" });
    }
    const classes = Object.entries(out).map(([nom, creneaux]) => ({ nom: nom || null, creneaux }));
    if (classes.length) return classes;
  }
  return null;
}
// Une même matière sur deux lignes qui se suivent (case fusionnée sur 2 h) = un seul créneau.
function fusionner(cs) {
  cs.sort((a, b) => a.jour - b.jour || a.heure_debut.localeCompare(b.heure_debut));
  const out = [];
  for (const c of cs) {
    const p = out[out.length - 1];
    if (p && p.jour === c.jour && p.heure_fin === c.heure_debut && sansAccent(p.texte) === sansAccent(c.texte)) p.heure_fin = c.heure_fin;
    else out.push({ ...c });
  }
  return out;
}
// Lit un tableau (lignes × colonnes de texte) ; nomFeuille sert de nom de classe s'il n'y en a pas dans le tableau.
export function lireTableau(rows, nomFeuille) {
  rows = rows.map((r) => r.map(texteCellule));
  const liste = lireListe(rows);
  if (liste) return liste.map((c) => ({ ...c, nom: c.nom || nomFeuille || null }));
  const grille = lireGrille(rows);
  if (!grille) return [];
  // Nom de classe écrit au-dessus du tableau : « Classe : CM1 », « Emploi du temps CE2 »…
  let nom = nomFeuille || null;
  const titres = rows.slice(0, 6).flat().map((c) => String(c));
  const pris = (re) => { for (const c of titres) { const m = c.match(re); const n = m?.[1].replace(/^[\s:\-–—]+/, "").trim(); if (n && n.length <= 30) return n; } return null; };
  nom = pris(/classe\s*(?:de\s+)?[:\-–—]?\s*([^\n]+)$/i) || pris(/emploi du temps\s*(?:de\s+la\s+|du\s+|des\s+|de\s+)?([^\n]+)$/i) || nom;
  return [{ nom, creneaux: grille }];
}
export const tableauEnTexte = (rows) => rows.map((r) => r.map(texteCellule).map((c) => c.replace(/\s+/g, " ").trim()).join(" | ")).filter((l) => l.replace(/[\s|]/g, "")).join("\n");

// ── Lecture des fichiers ──
export async function feuillesExcel(fichier) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await fichier.arrayBuffer());
  const feuilles = [];
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== "visible") return;
    const rows = [];
    ws.eachRow({ includeEmpty: true }, (row, n) => { const r = []; row.eachCell({ includeEmpty: true }, (c, j) => { r[j - 1] = c.value; }); rows[n - 1] = r; });
    feuilles.push({ nom: ws.name, rows: Array.from(rows, (r) => Array.from(r || [], (v) => v ?? "")) });
  });
  return feuilles;
}
export function feuilleCsv(texte, nom) {
  const sep = (texte.split("\n")[0].match(/;/g) || []).length >= (texte.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
  const rows = []; let r = [], c = "", q = false;
  for (let i = 0; i < texte.length; i++) {
    const ch = texte[i];
    if (q) { if (ch === '"' && texte[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === sep) { r.push(c); c = ""; }
    else if (ch === "\n") { r.push(c.replace(/\r$/, "")); rows.push(r); r = []; c = ""; }
    else c += ch;
  }
  if (c || r.length) { r.push(c); rows.push(r); }
  return [{ nom, rows }];
}
// Word : chaque tableau du document devient une feuille ; cases fusionnées recopiées.
export async function feuillesWord(fichier) {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(await fichier.arrayBuffer());
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const enfants = (el, nom) => Array.from(el.childNodes).filter((n) => n.localName === nom);
  const val = (el, nom) => { const x = el.getElementsByTagNameNS(W, nom)[0]; return x ? (x.getAttributeNS(W, "val") ?? x.getAttribute("w:val") ?? "") : null; };
  // Texte précédant le tableau (titre « Classe : … »)
  const feuilles = [];
  let avant = [];
  for (const n of Array.from(doc.getElementsByTagNameNS(W, "body")[0]?.childNodes || [])) {
    if (n.localName === "p") { const t = Array.from(n.getElementsByTagNameNS(W, "t")).map((x) => x.textContent).join(""); if (t.trim()) avant = [...avant.slice(-3), t.trim()]; continue; }
    if (n.localName !== "tbl") continue;
    const rows = [];
    for (const tr of enfants(n, "tr")) {
      const r = [];
      for (const tc of enfants(tr, "tc")) {
        const pr = enfants(tc, "tcPr")[0];
        const span = Number(pr && val(pr, "gridSpan")) || 1;
        const vm = pr ? val(pr, "vMerge") : null;
        let t = enfants(tc, "p").map((p) => Array.from(p.getElementsByTagNameNS(W, "t")).map((x) => x.textContent).join("")).filter(Boolean).join("\n");
        if (vm !== null && vm !== "restart" && rows.length) t = rows[rows.length - 1][r.length] ?? "";
        for (let k = 0; k < span; k++) r.push(t);
      }
      rows.push(r);
    }
    feuilles.push({ nom: null, rows: [...avant.map((t) => [t]), ...rows] });
    avant = [];
  }
  return feuilles;
}
// Photo : réduite et convertie en JPEG pour un envoi rapide (même en 3G) tout en restant lisible.
export async function photoCompressee(fichier, max = 2000) {
  const url = URL.createObjectURL(fichier);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("Image illisible : prenez la photo en JPEG ou PNG.")); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.85);
  } finally { URL.revokeObjectURL(url); }
}
export const enBase64 = (fichier) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(r.error); r.readAsDataURL(fichier); });

// ── Rapprochement avec les classes, matières et enseignants de l'école ──
const cle = (s) => sansAccent(s).replace(/^(m|mme|mlle|mr|monsieur|madame|mademoiselle)\.?\s+/, "").replace(/[^a-z0-9]/g, "");
export function trouver(liste, texte, nomDe) {
  const t = cle(texte);
  if (!t) return null;
  const ex = liste.find((x) => cle(nomDe(x)) === t);
  if (ex) return ex;
  const parts = liste.filter((x) => { const n = cle(nomDe(x)); return n.length >= 3 && t.length >= 3 && (n.includes(t) || t.includes(n) || (t.length >= 4 && n.startsWith(t.replace(/s$/, "")))); });
  return parts.length === 1 ? parts[0] : null;
}
// Le texte d'une case (« Maths\nM. Diop · Salle 3 ») → matière, enseignant, salle.
export function detailler(c, matieres, enseignants) {
  const nomEns = (e) => `${e.prenom} ${e.nom}`;
  let mat = c.matiere ?? null, ens = c.enseignant ?? "", salle = c.salle ?? "";
  if (mat == null) {
    const lignes = String(c.texte || "").split(/\n|\s+[·/]\s+/).map((l) => l.trim()).filter(Boolean);
    const reste = [];
    for (const l of lignes) {
      const s = l.match(/^(?:salle|sl)\s*[:.]?\s*(.+)$/i);
      if (s && !salle) salle = s[1];
      else if (!ens && (trouver(enseignants, l, nomEns) || trouver(enseignants, l, (e) => e.nom))) ens = l;
      else reste.push(l);
    }
    mat = reste.join(" – ");
  }
  const m = trouver(matieres, mat, (x) => x.nom);
  const e = ens ? (trouver(enseignants, ens, nomEns) || trouver(enseignants, ens, (x) => x.nom)) : null;
  return { matiere_id: m?.id || "", matiere_texte: m ? "" : mat, libelle: m && sansAccent(m.nom) !== sansAccent(mat) ? mat : "", enseignant_id: e?.id || "", enseignant_texte: e ? "" : ens, salle: salle || "" };
}

// ── Modèle Excel à remplir : une feuille par classe, horaires en lignes, jours en colonnes ──
export async function telechargerModele(classes, nomEcole) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const HORAIRES = [["08:00", "09:00"], ["09:00", "10:00"], ["10:00", "10:30"], ["10:30", "11:30"], ["11:30", "12:30"], ["15:00", "16:00"], ["16:00", "17:00"]];
  const jours = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
  const noms = new Set();
  for (const c of classes.length ? classes : [{ nom: "Classe" }]) {
    let nom = String(c.nom).replace(/[\\/*?:[\]]/g, " ").slice(0, 31) || "Classe";
    while (noms.has(nom)) nom = nom.slice(0, 28) + " " + noms.size;
    noms.add(nom);
    const ws = wb.addWorksheet(nom, { pageSetup: { orientation: "landscape", fitToPage: true } });
    ws.addRow([`Emploi du temps — Classe : ${c.nom}`]).font = { bold: true, size: 14 };
    ws.addRow([`${nomEcole || ""} · Dans chaque case : la matière, puis à la ligne l'enseignant et la salle (facultatifs). Modifiez les horaires librement (ex. 8h-9h). Laissez vide s'il n'y a pas cours.`]).font = { italic: true, color: { argb: "FF667085" } };
    ws.addRow([]);
    const head = ws.addRow(["Horaires", ...jours]);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.eachCell((x) => { x.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B5BE6" } }; x.alignment = { horizontal: "center" }; });
    for (const [a, b] of HORAIRES) {
      const r = ws.addRow([`${a.replace(":", "h")} - ${b.replace(":", "h")}`, ...(a === "10:00" ? Array(6).fill("Récréation") : Array(6).fill(""))]);
      r.height = 36;
      r.eachCell({ includeEmpty: true }, (x) => { x.alignment = { wrapText: true, vertical: "middle", horizontal: "center" }; x.border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } }; });
    }
    ws.getColumn(1).width = 16; for (let j = 2; j <= 7; j++) ws.getColumn(j).width = 22;
  }
  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = "Modele emploi du temps.xlsx"; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
