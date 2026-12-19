import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, FileSpreadsheet, AlertTriangle, CheckCircle2, Copy, ArrowLeft } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Modal, Select, Input, Spinner, ErrorBox, useToast } from "./ui";
import { feuillesExcel, feuilleCsv } from "../lib/importEdt";
import { CHAMPS, preparerFeuille, scoreFeuille, eleveDe, doublonsFichier, erreursEleve, classeDe, texte } from "../lib/importEleves";

// Lecture d'un fichier choisi : Excel (.xlsx) ou CSV (UTF-8 ou Windows, comme les exports des vieux logiciels).
export async function lireFichier(f) {
  const ext = (f.name.split(".").pop() || "").toLowerCase();
  if (ext === "xls") throw new Error("Ce fichier est au vieux format Excel (.xls). Ouvrez-le dans Excel, puis « Fichier → Enregistrer sous » et choisissez « Classeur Excel (.xlsx) » ou « CSV ». Puis choisissez ce nouveau fichier.");
  if (ext === "csv" || ext === "txt") {
    const buf = await f.arrayBuffer();
    let t;
    try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { t = new TextDecoder("windows-1252").decode(buf); }
    return feuilleCsv(t.replace(/^\uFEFF/, ""), f.name.replace(/\.[^.]+$/, ""));
  }
  if (ext !== "xlsx" && ext !== "xlsm") throw new Error("Choisissez un fichier Excel (.xlsx) ou CSV.");
  return feuillesExcel(f);
}

const ETATS = { ok: ["green", "À importer"], doublon: ["gold", "Déjà inscrit ?"], erreur: ["coral", "À corriger"], importe: ["green", "Importé"] };

export default function ImportEleves({ classes, onClose }) {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const fichierRef = useRef();
  const [etape, setEtape] = useState("fichier");
  const [erreur, setErreur] = useState(null);
  const [nomFichier, setNomFichier] = useState("");
  const [feuilles, setFeuilles] = useState([]);
  const [iFeuille, setIFeuille] = useState(0);
  const [colonnes, setColonnes] = useState([]);
  const [ordreNom, setOrdreNom] = useState("nom_prenom");
  const [classeUnique, setClasseUnique] = useState("");
  const [corresp, setCorresp] = useState({}); // texte de classe du fichier → id de classe
  const [lignes, setLignes] = useState([]);
  const [verif, setVerif] = useState(null); // réponse du serveur, par ligne
  const [filtre, setFiltre] = useState("tous");
  const [type, setType] = useState("nouvelle");
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState(null);

  const feuille = feuilles[iFeuille];
  const choisirFeuille = (i, fs = feuilles) => {
    const f = fs[i];
    setIFeuille(i);
    setColonnes(f.colonnes);
    // Classes lues dans le fichier → classes de l'école (proposition)
    const j = f.colonnes.indexOf("classe");
    const c = {};
    if (j >= 0) for (const l of f.lignes) { const t = texte(l.cases[j]); if (t && !(t in c)) c[t] = classeDe(classes, t)?.id ? String(classeDe(classes, t).id) : ""; }
    setCorresp(c);
  };
  const choisir = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErreur(null); setEtape("lecture"); setNomFichier(f.name);
    try {
      const fs = (await lireFichier(f)).map(preparerFeuille).filter((x) => x.lignes.length);
      if (!fs.length) throw new Error("Aucune ligne trouvée dans ce fichier.");
      const ordre = fs.map((x, i) => [scoreFeuille(x), i]).sort((a, b) => b[0] - a[0]);
      setFeuilles(fs);
      choisirFeuille(ordre[0][1], fs);
      setEtape("colonnes");
    } catch (x) { setErreur(x); setEtape("fichier"); }
  };

  const classeCol = colonnes.indexOf("classe");
  const valeursClasse = Object.keys(corresp);
  const aNomComplet = colonnes.includes("nom_complet");
  const manque = !colonnes.includes("nom") && !aNomComplet ? "Indiquez la colonne du nom de l'élève." : !colonnes.includes("prenom") && !aNomComplet ? "Indiquez la colonne du prénom (ou une colonne « Prénom et nom »)." : null;
  const setCol = (j, k) => setColonnes(colonnes.map((c, x) => (x === j ? k : k !== "ignorer" && c === k ? "ignorer" : c)));

  const construire = () => feuille.lignes.map((l) => {
    const x = eleveDe(l, colonnes, { ordreNom });
    const cid = classeCol >= 0 ? (corresp[x.classeTexte] || classeUnique) : classeUnique;
    return { n: l.n, eleve: x.eleve, classeTexte: x.classeTexte, classe_id: cid ? Number(cid) : null, avert: x.avert, confirmer: false };
  });
  const corps = (ls, verifier) => ({ verifier, type_inscription: type, annee_id: s.annee?.id,
    lignes: ls.map((l) => ({ eleve: l.eleve, classe_id: l.classe_id, confirmer_doublon: l.confirmer })) });
  const verifier = async (ls = construire()) => {
    setErreur(null); setEnvoi(true);
    try {
      const r = await api.post("/eleves/import", corps(ls, true));
      setLignes(ls); setVerif(r.lignes); setEtape("verif"); setFiltre(r.lignes.some((x) => x.etat !== "ok") ? "a_voir" : "tous");
    } catch (x) { setErreur(x); }
    setEnvoi(false);
  };
  const importer = async () => {
    setErreur(null); setEnvoi(true);
    try {
      const r = await api.post("/eleves/import", corps(lignes, false));
      setVerif(r.lignes); setResultat(r); setEtape("fini");
      qc.invalidateQueries({ queryKey: ["eleves"] }); qc.invalidateQueries({ queryKey: ["classes"] }); qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast(`${r.importes} élève${r.importes > 1 ? "s" : ""} importé${r.importes > 1 ? "s" : ""}`);
    } catch (x) { setErreur(x); }
    setEnvoi(false);
  };

  // État affiché d'une ligne : erreurs locales (après correction à l'écran) puis réponse du serveur.
  const etatDe = (l, i) => {
    const v = verif?.[i];
    if (v?.etat === "importe") return "importe";
    const loc = erreursEleve(l);
    if (loc.length) return "erreur";
    if (v?.erreurs?.some((e) => !/manquant|à choisir|classe inconnue/.test(e))) return "erreur";
    if ((v?.doublon || v?.doublon_fichier != null) && !l.confirmer) return "doublon";
    return "ok";
  };
  const etats = lignes.map(etatDe);
  const nb = (k) => etats.filter((e) => e === k).length;
  const maj = (i, ch) => setLignes(lignes.map((l, k) => (k === i ? { ...l, ...ch, eleve: { ...l.eleve, ...(ch.eleve || {}) } } : l)));
  const visibles = lignes.map((l, i) => i).filter((i) => filtre === "tous" || (filtre === "a_voir" ? etats[i] === "erreur" || etats[i] === "doublon" : etats[i] === filtre));
  const doublonsLocaux = useMemo(() => doublonsFichier(lignes), [lignes]);

  const pied = etape === "colonnes" ? <>
    <button className="btn" onClick={() => setEtape("fichier")}><ArrowLeft size={16} />Autre fichier</button>
    <button className="btn primary" disabled={!!manque || envoi} onClick={() => verifier()}>{envoi ? "Vérification…" : `Vérifier les ${feuille?.lignes.length || 0} lignes`}</button>
  </> : etape === "verif" ? <>
    <button className="btn" onClick={() => setEtape("colonnes")}><ArrowLeft size={16} />Colonnes</button>
    <button className="btn primary" disabled={!nb("ok") || envoi} onClick={importer}>{envoi ? "Import en cours…" : `Importer ${nb("ok")} élève${nb("ok") > 1 ? "s" : ""}`}</button>
  </> : etape === "fini" ? <button className="btn primary" onClick={onClose}>Terminer</button> : null;

  return (
    <Modal wide title="Importer des élèves" icon={<FileSpreadsheet size={20} />} onClose={onClose} footer={pied}>
      <ErrorBox error={erreur} />
      {etape === "fichier" && <div className="stack" style={{ gap: 14 }}>
        <p style={{ margin: 0 }}>Reprenez d'un coup tous les élèves de votre ancien logiciel, d'un tableau Excel ou de la liste PLANETE.
          Vous choisissez quelle colonne va où, puis vous vérifiez avant que rien ne soit enregistré.</p>
        <button className="imp-carte" onClick={() => fichierRef.current?.click()}>
          <Upload size={22} /><strong>Choisir le fichier</strong>
          <span>Excel (.xlsx) ou CSV. Le fichier d'import PLANETE est reconnu tel quel. Les en-têtes peuvent être sur n'importe quelle ligne.</span>
        </button>
        <input ref={fichierRef} type="file" hidden accept=".xlsx,.xlsm,.csv,.txt,.xls" onChange={choisir} />
        <div className="imp-info">Votre ancien logiciel a presque toujours un bouton « Exporter » ou « Exporter vers Excel » sur la liste des élèves. Un fichier par classe ou un seul fichier pour toute l'école : les deux marchent.</div>
      </div>}

      {etape === "lecture" && <Spinner />}

      {etape === "colonnes" && feuille && <div className="stack" style={{ gap: 16 }}>
        <div className="row" style={{ flexWrap: "wrap", gap: 10 }}>
          <span><strong>{nomFichier}</strong> · {feuille.lignes.length} lignes{feuille.ligneEntetes ? ` · en-têtes ligne ${feuille.ligneEntetes}` : ""}</span>
          {feuilles.length > 1 && <Select value={iFeuille} onChange={(e) => choisirFeuille(Number(e.target.value))} style={{ width: "auto" }}>
            {feuilles.map((f, i) => <option key={i} value={i}>Feuille « {f.nom} » ({f.lignes.length} lignes)</option>)}
          </Select>}
        </div>
        {!feuille.auto && <div className="imp-info">Les colonnes n'ont pas été reconnues : indiquez ce que contient chacune.</div>}
        <div className="table-wrap">
          <table className="table imp-grille">
            <thead><tr><th>Colonne du fichier</th><th>Exemples</th><th>Va dans</th></tr></thead>
            <tbody>{feuille.entetes.map((h, j) => (
              <tr key={j} className={colonnes[j] === "ignorer" ? "muted" : ""}>
                <td><strong>{h}</strong></td>
                <td className="small muted">{feuille.lignes.slice(0, 3).map((l) => texte(l.cases[j])).filter(Boolean).join(" · ") || "—"}</td>
                <td><Select value={colonnes[j]} onChange={(e) => setCol(j, e.target.value)}>{CHAMPS.map((c) => <option key={c.k} value={c.k}>{c.label}</option>)}</Select></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {aNomComplet && <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <span>Dans « Prénom et nom », quand rien n'est en majuscules :</span>
          <Select value={ordreNom} onChange={(e) => setOrdreNom(e.target.value)} style={{ width: "auto" }}>
            <option value="nom_prenom">le nom vient d'abord (Diop Awa)</option>
            <option value="prenom_nom">le prénom vient d'abord (Awa Diop)</option>
          </Select>
        </div>}
        {classeCol >= 0 && valeursClasse.length > 0 ? <div className="stack" style={{ gap: 8 }}>
          <strong>Classes du fichier → classes de l'école ({s.annee?.libelle})</strong>
          <div className="table-wrap"><table className="table imp-grille"><tbody>{valeursClasse.map((v) => (
            <tr key={v}><td>« {v} »</td><td>
              <Select value={corresp[v]} onChange={(e) => setCorresp({ ...corresp, [v]: e.target.value })}>
                <option value="">Choisir la classe…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </Select>
            </td></tr>
          ))}</tbody></table></div>
          {valeursClasse.some((v) => !corresp[v]) && <span className="small muted">Les élèves d'une classe non choisie seront à corriger à l'étape suivante.</span>}
        </div> : <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
          <span>Classe de tous ces élèves :</span>
          <Select value={classeUnique} onChange={(e) => setClasseUnique(e.target.value)} style={{ width: "auto", minWidth: 180 }}>
            <option value="">Choisir…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </Select>
        </div>}
        {!classes.length && <div className="alert"><AlertTriangle size={18} />Créez d'abord les classes de l'année dans « Classes et tarifs ».</div>}
        {manque && <div className="alert"><AlertTriangle size={18} />{manque}</div>}
      </div>}

      {(etape === "verif" || etape === "fini") && <div className="stack" style={{ gap: 14 }}>
        {etape === "fini" ? <div className="alert" style={{ background: "var(--green-50)", color: "var(--green)" }}><CheckCircle2 size={18} />
          {resultat.importes} élève{resultat.importes > 1 ? "s" : ""} inscrit{resultat.importes > 1 ? "s" : ""} en {s.annee?.libelle}.{lignes.length - resultat.importes > 0 ? ` ${lignes.length - resultat.importes} ligne(s) non importée(s), listées ci-dessous.` : ""}</div>
          : <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
            <span className="badge green">{nb("ok")} à importer</span>
            {nb("doublon") > 0 && <span className="badge gold">{nb("doublon")} déjà inscrits ?</span>}
            {nb("erreur") > 0 && <span className="badge coral">{nb("erreur")} à corriger</span>}
            <span className="spacer" />
            <Select value={type} onChange={(e) => setType(e.target.value)} style={{ width: "auto" }} aria-label="Type d'inscription">
              <option value="nouvelle">Compter comme nouvelles inscriptions</option>
              <option value="reinscription">Compter comme réinscriptions</option>
            </Select>
          </div>}
        <div className="seg">
          {[["tous", "Toutes"], ["a_voir", "À voir"], ["ok", "À importer"]].map(([k, t]) => <button key={k} className={filtre === k ? "on" : ""} onClick={() => setFiltre(k)}>{t}</button>)}
        </div>
        <div className="table-wrap" style={{ maxHeight: 460, overflow: "auto" }}>
          <table className="table imp-grille">
            <thead><tr><th>Ligne</th><th>Nom</th><th>Prénom(s)</th><th>Sexe</th><th>Né(e) le</th><th>Classe</th><th>État</th></tr></thead>
            <tbody>{visibles.map((i) => {
              const l = lignes[i], v = verif?.[i] || {}, et = etats[i], modif = et === "erreur" && etape !== "fini";
              const motifs = [...new Set([...erreursEleve(l), ...(v.erreurs || []).filter((e) => !/manquant|à choisir|classe inconnue/.test(e))])];
              return (
                <tr key={i} className={et === "erreur" ? "a-voir" : ""}>
                  <td className="num muted">{l.n}</td>
                  <td>{modif ? <Input value={l.eleve.nom || ""} onChange={(e) => maj(i, { eleve: { nom: e.target.value.toUpperCase() } })} /> : l.eleve.nom}</td>
                  <td>{modif ? <Input value={l.eleve.prenom || ""} onChange={(e) => maj(i, { eleve: { prenom: e.target.value } })} /> : l.eleve.prenom}</td>
                  <td>{modif ? <Select value={l.eleve.sexe || ""} onChange={(e) => maj(i, { eleve: { sexe: e.target.value || undefined } })}><option value="">?</option><option value="F">F</option><option value="M">M</option></Select> : l.eleve.sexe}</td>
                  <td className="num">{l.eleve.date_naissance ? l.eleve.date_naissance.split("-").reverse().join("/") : <span className="muted">—</span>}</td>
                  <td>{modif ? <Select value={l.classe_id || ""} onChange={(e) => maj(i, { classe_id: Number(e.target.value) || null })}><option value="">Choisir…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select>
                    : classes.find((c) => c.id === l.classe_id)?.nom || <span className="muted">{l.classeTexte || "—"}</span>}</td>
                  <td>
                    <span className={`badge ${ETATS[et][0]}`}>{ETATS[et][1]}</span>
                    {motifs.length > 0 && <div className="small" style={{ color: "var(--coral)" }}>{motifs.join(", ")}</div>}
                    {v.doublon && <div className="small muted"><Copy size={12} /> {v.doublon.nom}, matricule {v.doublon.matricule}{v.doublon.classe ? `, ${v.doublon.classe}` : ", pas inscrit cette année"}</div>}
                    {v.doublon_fichier != null && !v.doublon && <div className="small muted"><Copy size={12} /> même élève qu'à la ligne {lignes[v.doublon_fichier]?.n}</div>}
                    {!v.doublon && v.doublon_fichier == null && doublonsLocaux[i] != null && <div className="small muted"><Copy size={12} /> même élève qu'à la ligne {lignes[doublonsLocaux[i]]?.n}</div>}
                    {(v.doublon || v.doublon_fichier != null) && etape !== "fini" && <label className="small row" style={{ gap: 6 }}><input type="checkbox" checked={l.confirmer} onChange={(e) => maj(i, { confirmer: e.target.checked })} />C'est un autre enfant : l'importer</label>}
                    {l.avert.length > 0 && <div className="small muted">{l.avert.join(" · ")}</div>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        {etape === "verif" && <p className="small muted" style={{ margin: 0 }}>Les élèves « Déjà inscrit ? » ne sont pas importés, sauf si vous cochez « C'est un autre enfant ». Les lignes à corriger se corrigent ici, ou dans le fichier puis on recommence.
          Les frais (cantine, réductions…) se règlent ensuite sur la fiche de chaque élève.</p>}
      </div>}
    </Modal>
  );
}
