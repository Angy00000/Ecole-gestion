import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, ArrowLeft } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { TRIMESTRES } from "../lib/format";
const numerosPeriodes = () => Object.keys(TRIMESTRES).map(Number).sort((a, b) => a - b);
import { Modal, Select, Input, Field, Spinner, ErrorBox, useToast } from "./ui";
import { lireFichier } from "./ImportEleves";
import { ROLES_NOTES, preparerFeuilleNotes, scoreFeuilleNotes, lireReleve, noteDe, matiereDe, texte } from "../lib/importEleves";

const ROLES = [...ROLES_NOTES, { k: "matiere_col", label: "Notes d'une matière" }];

// Reprise des notes d'un ancien logiciel pour une classe et une période : une colonne par matière
// (ou une ligne par note), les élèves retrouvés par matricule ou par nom, et le bulletin se calcule tout seul.
export default function ImportNotes({ classes, classeActuelle, trimestre, onClose }) {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const fichierRef = useRef();
  const [classeId, setClasseId] = useState(String(classeActuelle?.id || classes[0]?.id || ""));
  const classe = classes.find((c) => String(c.id) === classeId);
  const [periode, setPeriode] = useState(String(trimestre || 1));
  const [type, setType] = useState("composition");
  const [sur, setSur] = useState(String(classeActuelle?.bareme || 10));
  const [etape, setEtape] = useState("fichier");
  const [erreur, setErreur] = useState(null);
  const [nomFichier, setNomFichier] = useState("");
  const [feuilles, setFeuilles] = useState([]);
  const [iFeuille, setIFeuille] = useState(0);
  const [roles, setRoles] = useState([]);
  const [choixMat, setChoixMat] = useState({}); // nom lu → id de matière, "nouvelle" ou ""
  const [choixEleve, setChoixEleve] = useState({}); // n° de ligne → inscription_id ou ""
  const [ignorerIllisibles, setIgnorer] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null);
  const [aRemplacer, setARemplacer] = useState(0);
  useEffect(() => setARemplacer(0), [choixMat, choixEleve, ignorerIllisibles, roles]);
  const creer = s.peut("classes.ecrire");

  const roster = useQuery({ queryKey: ["bulletins", Number(classeId), 1, "import"], queryFn: () => api.get("/bulletins", { classe_id: classeId, trimestre: 1 }), enabled: !!classeId });
  const mats = useQuery({ queryKey: ["matieres", Number(classeId)], queryFn: () => api.get(`/classes/${classeId}/matieres`), enabled: !!classeId });
  const eleves = roster.data?.eleves || [];
  const feuille = feuilles[iFeuille];
  const lu = useMemo(() => (feuille && roster.data ? lireReleve(feuille, roles, eleves) : null), [feuille, roles, roster.data]); // eslint-disable-line
  const B = Number(sur);

  const proposerMatieres = (noms) => {
    const c = {};
    for (const n of noms) { const m = matiereDe(mats.data || [], n); c[n] = choixMat[n] ?? (m ? String(m.id) : creer ? "nouvelle" : ""); }
    setChoixMat(c);
  };
  const choisirFeuille = (i, fs = feuilles) => { setIFeuille(i); setRoles(fs[i].roles); setChoixEleve({}); };
  const choisir = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErreur(null); setEtape("lecture"); setNomFichier(f.name);
    try {
      const fs = (await lireFichier(f)).map(preparerFeuilleNotes).filter((x) => x.lignes.length);
      if (!fs.length) throw new Error("Aucune ligne trouvée dans ce fichier.");
      const ordre = fs.map((x, i) => [scoreFeuilleNotes(x), i]).sort((a, b) => b[0] - a[0]);
      setFeuilles(fs); choisirFeuille(ordre[0][1], fs); setChoixMat({});
      setEtape("colonnes");
    } catch (x) { setErreur(x); setEtape("fichier"); }
  };
  const allerVerif = () => { proposerMatieres(lu.matieres); setEtape("verif"); };

  // Lignes prêtes : élève choisi, notes des matières gardées, notes illisibles repérées.
  const lignes = (lu?.lignes || []).map((l) => {
    const insc = l.n in choixEleve ? Number(choixEleve[l.n]) || null : l.inscription_id;
    const notes = {}, illisibles = [];
    for (const [m, v] of Object.entries(l.notes)) {
      if (!choixMat[m]) continue;
      const x = noteDe(v);
      if (x.vide) continue;
      if (x.absent) { notes[m] = "abs"; continue; }
      if (x.erreur || x.note > B || x.note < 0) { illisibles.push(m); continue; }
      notes[m] = x.note;
    }
    return { ...l, insc, notes, illisibles };
  });
  const gardees = lignes.filter((l) => l.insc);
  const nonTrouves = lignes.filter((l) => !l.insc).length;
  const nbIllisibles = gardees.reduce((t, l) => t + l.illisibles.length, 0);
  const nbNotes = gardees.reduce((t, l) => t + Object.keys(l.notes).length, 0);
  const deuxFois = new Set(gardees.map((l) => l.insc).filter((x, i, a) => a.indexOf(x) !== i));
  const matsGardees = (lu?.matieres || []).filter((m) => choixMat[m]);
  const manqueEleve = !roles.some((r) => ["matricule", "nom_complet", "nom", "prenom"].includes(r));
  const manqueNotes = !roles.includes("matiere_col") && !(roles.includes("matiere") && roles.includes("note"));
  const pret = gardees.length && nbNotes && (!nbIllisibles || ignorerIllisibles) && !deuxFois.size && Number.isInteger(B) && B > 0;

  const importer = async (remplacer = false) => {
    setErreur(null); setEnvoi(true);
    const corps = {
        classe_id: Number(classeId), trimestre: Number(periode), type, bareme: B,
        matieres: matsGardees.map((m) => (choixMat[m] === "nouvelle" ? { cle: m, nouvelle: m } : { cle: m, matiere_id: Number(choixMat[m]) })),
        lignes: gardees.map((l) => ({ ligne: l.n, inscription_id: l.insc, notes: l.notes, observation: l.observation, decision: l.decision })),
    };
    try {
      // Avant d'écrire : des notes déjà importées changeraient-elles ? Alors on demande d'abord.
      if (!remplacer) {
        const v = await api.post("/notes/import", { ...corps, verifier: true });
        if (v.remplacees) { setARemplacer(v.remplacees); setEnvoi(false); return; }
      }
      const r = await api.post("/notes/import", { ...corps, remplacer });
      setARemplacer(0); setResultat(r); setEtape("fini");
      ["evaluations", "bulletins", "matieres", "classes"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast(`${r.notes} notes importées`);
    } catch (x) { setErreur(x); }
    setEnvoi(false);
  };

  const pied = etape === "colonnes" ? <>
    <button className="btn" onClick={() => setEtape("fichier")}><ArrowLeft size={16} />Autre fichier</button>
    <button className="btn primary" disabled={manqueEleve || manqueNotes || !lu || !mats.data} onClick={allerVerif}>Continuer</button>
  </> : etape === "verif" ? <>
    <button className="btn" onClick={() => setEtape("colonnes")}><ArrowLeft size={16} />Colonnes</button>
    {aRemplacer > 0 ? <button className="btn danger" disabled={envoi} onClick={() => importer(true)}>{envoi ? "Import en cours…" : `Remplacer ${aRemplacer} note${aRemplacer > 1 ? "s" : ""}`}</button>
      : <button className="btn primary" disabled={!pret || envoi} onClick={() => importer(false)}>{envoi ? "Import en cours…" : `Importer ${nbNotes} notes`}</button>}
  </> : etape === "fini" ? <button className="btn primary" onClick={onClose}>Terminer</button> : null;

  return (
    <Modal wide title="Importer des notes" icon={<FileSpreadsheet size={20} />} onClose={onClose} footer={pied}>
      <ErrorBox error={erreur} />
      {etape === "fichier" && <div className="stack" style={{ gap: 14 }}>
        <p style={{ margin: 0 }}>Reprenez les notes de l'ancien logiciel (relevé de notes, export Excel des bulletins). Une classe et une période à la fois :
          chaque matière devient une évaluation, et le bulletin se calcule tout seul.</p>
        <div className="grid-2" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <Field label="Classe"><Select value={classeId} onChange={(e) => { setClasseId(e.target.value); setChoixMat({}); setChoixEleve({}); const c = classes.find((x) => String(x.id) === e.target.value); if (c?.bareme) setSur(String(c.bareme)); }}>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select></Field>
          <Field label="Période"><Select value={periode} onChange={(e) => setPeriode(e.target.value)}>{numerosPeriodes().map((t) => <option key={t} value={t}>{TRIMESTRES[t]}</option>)}</Select></Field>
          <Field label="Type de notes"><Select value={type} onChange={(e) => setType(e.target.value)}><option value="composition">Composition</option><option value="devoir">Devoir</option></Select></Field>
          <Field label="Notes sur" hint="Barème des notes du fichier"><Input type="number" min="1" max="100" value={sur} onChange={(e) => setSur(e.target.value)} /></Field>
        </div>
        <button className="imp-carte" disabled={!classeId} onClick={() => fichierRef.current?.click()}>
          <Upload size={22} /><strong>Choisir le relevé de notes</strong>
          <span>Excel (.xlsx) ou CSV : une ligne par élève et une colonne par matière, ou une ligne par note (élève, matière, note). Les colonnes Moyenne, Rang et Total sont recalculées par Easy School.</span>
        </button>
        <input ref={fichierRef} type="file" hidden accept=".xlsx,.xlsm,.csv,.txt,.xls" onChange={choisir} />
      </div>}

      {(etape === "lecture" || (etape !== "fichier" && etape !== "fini" && (roster.isLoading || mats.isLoading))) && <Spinner />}

      {etape === "colonnes" && feuille && <div className="stack" style={{ gap: 14 }}>
        <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
          <span><strong>{nomFichier}</strong> · {classe?.nom} · {TRIMESTRES[periode]} · {feuille.lignes.length} lignes</span>
          {feuilles.length > 1 && <Select value={iFeuille} onChange={(e) => choisirFeuille(Number(e.target.value))} style={{ width: "auto" }}>
            {feuilles.map((f, i) => <option key={i} value={i}>Feuille « {f.nom} » ({f.lignes.length} lignes)</option>)}
          </Select>}
        </div>
        <div className="table-wrap" style={{ maxHeight: 420, overflow: "auto" }}>
          <table className="table imp-grille">
            <thead><tr><th>Colonne du fichier</th><th>Exemples</th><th>Contient</th></tr></thead>
            <tbody>{feuille.entetes.map((h, j) => (
              <tr key={j} className={roles[j] === "ignorer" ? "muted" : ""}>
                <td><strong>{h}</strong></td>
                <td className="small muted">{feuille.lignes.slice(0, 3).map((l) => texte(l.cases[j])).filter(Boolean).join(" · ") || "—"}</td>
                <td><Select value={roles[j]} onChange={(e) => setRoles(roles.map((r, x) => (x === j ? e.target.value : e.target.value !== "matiere_col" && e.target.value !== "ignorer" && r === e.target.value ? "ignorer" : r)))}>
                  {ROLES.map((r) => <option key={r.k} value={r.k}>{r.label}</option>)}
                </Select></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {manqueEleve && <div className="alert"><AlertTriangle size={18} />Indiquez la colonne qui donne l'élève (matricule ou nom).</div>}
        {!manqueEleve && manqueNotes && <div className="alert"><AlertTriangle size={18} />Indiquez au moins une colonne de notes.</div>}
      </div>}

      {etape === "verif" && lu && mats.data && <div className="stack" style={{ gap: 14 }}>
        <strong>Matières du relevé → matières de {classe?.nom}</strong>
        <div className="table-wrap"><table className="table imp-grille"><tbody>{lu.matieres.map((m) => (
          <tr key={m}><td>« {m} »</td><td>
            <Select value={choixMat[m] ?? ""} onChange={(e) => setChoixMat({ ...choixMat, [m]: e.target.value })}>
              <option value="">Ne pas importer</option>
              {creer && <option value="nouvelle">Créer la matière « {m} » (sur {sur})</option>}
              {mats.data.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
            </Select>
          </td></tr>
        ))}</tbody></table></div>
        <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <span className="badge green">{gardees.length} élève{gardees.length > 1 ? "s" : ""} · {nbNotes} notes</span>
          {nonTrouves > 0 && <span className="badge gold">{nonTrouves} ligne{nonTrouves > 1 ? "s" : ""} sans élève</span>}
          {nbIllisibles > 0 && <span className="badge coral">{nbIllisibles} note{nbIllisibles > 1 ? "s" : ""} illisible{nbIllisibles > 1 ? "s" : ""} ou au-dessus de {sur}</span>}
        </div>
        {nbIllisibles > 0 && <label className="row small" style={{ gap: 6 }}><input type="checkbox" checked={ignorerIllisibles} onChange={(e) => setIgnorer(e.target.checked)} />Importer sans ces notes (sinon, corrigez le fichier ou « Notes sur »)</label>}
        {aRemplacer > 0 && <div className="alert"><AlertTriangle size={18} />{aRemplacer} note{aRemplacer > 1 ? "s" : ""} déjà importée{aRemplacer > 1 ? "s" : ""} pour cette période {aRemplacer > 1 ? "seraient remplacées" : "serait remplacée"} par celles du fichier. Les autres évaluations et les appréciations déjà écrites ne sont pas touchées. Confirmez avec « Remplacer », ou fermez sans rien changer.</div>}
        {deuxFois.size > 0 && <div className="alert"><AlertTriangle size={18} />Un même élève est choisi pour deux lignes : corrigez la colonne « Élève ».</div>}
        <div className="table-wrap" style={{ maxHeight: 420, overflow: "auto" }}>
          <table className="table imp-grille">
            <thead><tr><th>Lu dans le fichier</th><th>Élève</th>{matsGardees.map((m) => <th key={m}>{m}</th>)}</tr></thead>
            <tbody>{lignes.map((l) => (
              <tr key={l.n} className={!l.insc || l.illisibles.length || deuxFois.has(l.insc) ? "a-voir" : ""}>
                <td className="small">{l.texte}</td>
                <td><Select value={l.insc || ""} onChange={(e) => setChoixEleve({ ...choixEleve, [l.n]: e.target.value })}>
                  <option value="">— Ne pas importer —</option>
                  {eleves.map((e) => <option key={e.inscription_id} value={e.inscription_id}>{e.nom} {e.prenom} ({e.matricule})</option>)}
                </Select></td>
                {matsGardees.map((m) => <td key={m} className="num" style={l.illisibles.includes(m) ? { color: "var(--coral)", fontWeight: 700 } : undefined}>
                  {l.illisibles.includes(m) ? texte(l.notes[m] ?? lu.lignes.find((x) => x.n === l.n)?.notes[m]) || "?" : l.notes[m] === "abs" ? "Abs." : l.notes[m] ?? <span className="muted">—</span>}
                </td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Chaque matière devient une {type === "composition" ? "composition" : "évaluation"} « Reprise de l'ancien logiciel » du {TRIMESTRES[periode]}. Les évaluations déjà saisies ne sont jamais modifiées ; réimporter le même fichier ne crée pas de doublon, et une note qui changerait est d'abord signalée.</p>
      </div>}

      {etape === "fini" && resultat && <div className="alert" style={{ background: "var(--green-50)", color: "var(--green)" }}><CheckCircle2 size={18} />
        {resultat.notes} notes de {resultat.eleves} élèves importées pour {classe?.nom}, {TRIMESTRES[periode]}{resultat.appreciations ? `, avec ${resultat.appreciations} appréciations` : ""}. Les bulletins sont prêts dans « Classement et bulletins ».</div>}
    </Modal>
  );
}
