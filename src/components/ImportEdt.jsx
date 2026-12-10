import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, Camera, FileSpreadsheet, Trash2, Plus, AlertTriangle, Eye, EyeOff } from "lucide-react";
import { api } from "../lib/api";
import { JOURS } from "../lib/format";
import { Modal, Select, Input, Spinner, ErrorBox, useToast } from "./ui";
import { lireTableau, tableauEnTexte, feuillesExcel, feuilleCsv, feuillesWord, photoCompressee, enBase64, detailler, trouver, sansAccent, telechargerModele } from "../lib/importEdt";

// Activités sans notes : on les garde comme libellé, pas comme matière.
const ACTIVITE = /^(accueil|rituel|recre|pause|priere|sortie|rangement|gouter|sieste|repas|dejeuner|cantine|rassemblement|montee|levee|chant|hygiene)/;
const MAX_ENVOI = 3_600_000;

// Une ligne à vérifier à partir d'un créneau lu.
function ligneDe(c, matieres, enseignants) {
  const d = detailler(c, matieres, enseignants);
  const texte = d.matiere_texte;
  let choix = d.matiere_id || "", nom = "", libelle = d.libelle;
  if (!choix) {
    choix = ACTIVITE.test(sansAccent(texte)) ? "activite" : "nouvelle";
    nom = choix === "nouvelle" ? texte.split(/\s+[–-]\s+|\s*\(/)[0].trim() : texte;
    if (choix === "nouvelle" && nom !== texte) libelle = texte;
  }
  return { jour: c.jour, heure_debut: c.heure_debut, heure_fin: c.heure_fin, choix: String(choix), nom, libelle, texte: c.texte || c.matiere || "",
    enseignant_id: d.enseignant_id ? String(d.enseignant_id) : "", enseignant_texte: d.enseignant_texte, salle: d.salle, doute: !!c.doute };
}

function BlocClasse({ bloc, classes, enseignants, onChange }) {
  const mats = useQuery({ queryKey: ["matieres", Number(bloc.classe_id)], queryFn: () => api.get(`/classes/${bloc.classe_id}/matieres`), enabled: !!bloc.classe_id });
  // (Re)construit les lignes quand la classe cible change : les matières reconnues dépendent de la classe.
  useEffect(() => {
    if (!mats.data || bloc.pour === bloc.classe_id) return;
    onChange({ ...bloc, pour: bloc.classe_id, lignes: bloc.brut.map((c) => ligneDe(c, mats.data, enseignants)) });
  }, [mats.data, bloc.classe_id]); // eslint-disable-line
  const maj = (i, v) => onChange({ ...bloc, lignes: bloc.lignes.map((l, k) => (k === i ? { ...l, ...v, doute: false } : l)) });
  const aVoir = (l) => l.doute || l.enseignant_texte && !l.enseignant_id || (l.choix !== "" && !/^\d+$/.test(l.choix) && !l.nom.trim()) || l.choix === "" || !(l.heure_fin > l.heure_debut);
  const nbVoir = (bloc.lignes || []).filter(aVoir).length;
  return (
    <div className={`card imp-bloc ${bloc.garder ? "" : "off"}`}>
      <div className="imp-bloc-head">
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={bloc.garder} onChange={(e) => onChange({ ...bloc, garder: e.target.checked })} /><strong>Lu : {bloc.nom || "Emploi du temps"}</strong></label>
        <span className="muted small">→ classe</span>
        <Select value={bloc.classe_id || ""} onChange={(e) => onChange({ ...bloc, classe_id: e.target.value })} style={{ width: "auto", minWidth: 140 }}>
          <option value="">Choisir…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
        </Select>
        <Select value={bloc.mode} onChange={(e) => onChange({ ...bloc, mode: e.target.value })} style={{ width: "auto" }}>
          <option value="remplacer">Remplacer l'emploi du temps actuel</option>
          <option value="ajouter">Ajouter aux créneaux existants</option>
        </Select>
        {nbVoir > 0 && <span className="badge gold"><AlertTriangle size={13} />{nbVoir} à vérifier</span>}
      </div>
      {bloc.erreur && <ErrorBox error={bloc.erreur} />}
      {!bloc.classe_id ? <p className="muted small" style={{ padding: "4px 18px 16px" }}>Choisissez la classe de l'école qui correspond à ce tableau.</p>
        : !bloc.lignes ? <Spinner /> : (
        <div className="table-wrap">
          <table className="table imp-table">
            <thead><tr><th>Jour</th><th>Début</th><th>Fin</th><th>Matière ou activité</th><th>Enseignant</th><th>Salle</th><th /></tr></thead>
            <tbody>{bloc.lignes.map((l, i) => (
              <tr key={i} className={aVoir(l) ? "a-voir" : ""} title={l.doute ? "Case mal lisible sur le document : vérifiez-la" : undefined}>
                <td><Select value={l.jour} onChange={(e) => maj(i, { jour: Number(e.target.value) })}>{Object.entries(JOURS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select></td>
                <td><Input type="time" value={l.heure_debut} onChange={(e) => maj(i, { heure_debut: e.target.value })} /></td>
                <td><Input type="time" value={l.heure_fin} onChange={(e) => maj(i, { heure_fin: e.target.value })} /></td>
                <td>
                  <Select value={l.choix} onChange={(e) => maj(i, { choix: e.target.value, nom: /^\d+$/.test(e.target.value) ? "" : l.nom || l.texte })}>
                    <option value="">Choisir…</option>
                    {mats.data?.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
                    <option value="nouvelle">＋ Nouvelle matière…</option>
                    <option value="activite">Activité sans notes (accueil, sport…)</option>
                  </Select>
                  {!/^\d+$/.test(l.choix) && l.choix && <Input value={l.nom} placeholder={l.choix === "nouvelle" ? "Nom de la matière" : "Nom de l'activité"} onChange={(e) => maj(i, { nom: e.target.value })} />}
                  {l.texte && sansAccent(l.texte) !== sansAccent(l.nom) && <span className="muted imp-lu">Lu : « {l.texte.replace(/\n/g, " · ")} »</span>}
                </td>
                <td>
                  <Select value={l.enseignant_id} onChange={(e) => maj(i, { enseignant_id: e.target.value, enseignant_texte: e.target.value ? "" : l.enseignant_texte })}>
                    <option value="">—</option>{enseignants.map((x) => <option key={x.id} value={x.id}>{x.prenom} {x.nom}</option>)}
                  </Select>
                  {l.enseignant_texte && !l.enseignant_id && <span className="imp-lu warn">Lu : « {l.enseignant_texte} » — non trouvé dans le personnel</span>}
                </td>
                <td><Input value={l.salle} onChange={(e) => maj(i, { salle: e.target.value })} style={{ width: 80 }} /></td>
                <td><button className="btn ghost icon sm" aria-label="Supprimer la ligne" onClick={() => onChange({ ...bloc, lignes: bloc.lignes.filter((_, k) => k !== i) })}><Trash2 size={15} /></button></td>
              </tr>
            ))}</tbody>
          </table>
          <div style={{ padding: "10px 18px 16px" }}>
            <button className="btn sm" onClick={() => { const p = bloc.lignes[bloc.lignes.length - 1]; onChange({ ...bloc, lignes: [...bloc.lignes, { jour: p?.jour || 1, heure_debut: p?.heure_fin || "08:00", heure_fin: p?.heure_fin ? p.heure_fin.replace(/^(\d\d)/, (h) => String(Math.min(23, Number(h) + 1)).padStart(2, "0")) : "09:00", choix: "", nom: "", libelle: "", texte: "", enseignant_id: "", enseignant_texte: "", salle: "", doute: false }] }); }}><Plus size={15} />Ajouter une ligne</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ImportEdt({ classes, classeActuelle, nomEcole, onClose }) {
  const toast = useToast();
  const qc = useQueryClient();
  const ens = useQuery({ queryKey: ["enseignants"], queryFn: () => api.get("/enseignants") });
  const enseignants = useMemo(() => (ens.data || []).filter((x) => x.statut === "actif"), [ens.data]);
  const [etape, setEtape] = useState("choix");
  const [erreur, setErreur] = useState(null);
  const [blocs, setBlocs] = useState([]);
  const [remarques, setRemarques] = useState("");
  const [apercus, setApercus] = useState([]);
  const [voirDoc, setVoirDoc] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const fichierRef = useRef(), photoRef = useRef();
  useEffect(() => () => apercus.forEach((u) => URL.revokeObjectURL(u)), [apercus]);

  const preparer = (lues) => {
    const pris = new Set();
    setBlocs(lues.filter((c) => c.creneaux.length).map((c, i) => {
      let cl = c.nom ? trouver(classes.filter((x) => !pris.has(x.id)), c.nom, (x) => x.nom) : null;
      if (!cl && lues.length === 1) cl = classeActuelle;
      if (cl) pris.add(cl.id);
      return { id: i, nom: c.nom, brut: c.creneaux, classe_id: cl ? String(cl.id) : "", pour: null, lignes: null, mode: "remplacer", garder: true };
    }));
    setEtape("verif");
  };
  const lireIA = async (corps) => {
    const r = await api.post("/emploi/lire", corps);
    setRemarques(r.remarques || "");
    return r.classes;
  };
  const choisir = async (e) => {
    const fichiers = Array.from(e.target.files || []);
    e.target.value = "";
    if (!fichiers.length) return;
    setErreur(null); setRemarques(""); setEtape("lecture");
    try {
      const ext = (f) => (f.name.split(".").pop() || "").toLowerCase();
      const images = fichiers.filter((f) => f.type.startsWith("image/") || ["jpg", "jpeg", "png", "heic", "webp"].includes(ext(f)));
      const autres = fichiers.filter((f) => !images.includes(f));
      if (images.length && autres.length) throw new Error("Choisissez soit des photos, soit un seul fichier (Excel, Word, PDF).");
      if (autres.length > 1) throw new Error("Choisissez un seul fichier à la fois.");
      setApercus(images.map((f) => URL.createObjectURL(f)));
      if (images.length) {
        if (images.length > 6) throw new Error("6 photos au maximum à la fois.");
        const datas = [];
        for (const f of images) datas.push(await photoCompressee(f, images.length > 2 ? 1600 : 2000));
        if (datas.reduce((s, d) => s + d.length, 0) > MAX_ENVOI) throw new Error("Les photos sont trop lourdes ensemble : envoyez-les en deux fois.");
        return preparer(await lireIA({ images: datas }));
      }
      const f = autres[0], x = ext(f);
      if (x === "pdf") {
        if (f.size > MAX_ENVOI * 0.74) throw new Error("PDF trop lourd (2,5 Mo maximum). Prenez plutôt une photo de chaque page.");
        return preparer(await lireIA({ pdf: await enBase64(f) }));
      }
      let feuilles;
      if (x === "xlsx" || x === "xlsm") feuilles = await feuillesExcel(f);
      else if (x === "csv" || x === "txt") feuilles = feuilleCsv(await f.text(), f.name.replace(/\.\w+$/, ""));
      else if (x === "docx") feuilles = await feuillesWord(f);
      else if (x === "xls" || x === "doc") throw new Error(`Ancien format .${x} : ouvrez le fichier puis « Enregistrer sous » en .${x}x, ou envoyez une photo.`);
      else throw new Error("Format non pris en charge. Formats acceptés : Excel, CSV, Word, PDF ou photo.");
      const lues = feuilles.flatMap((s) => lireTableau(s.rows, s.nom));
      if (lues.some((c) => c.creneaux.length)) return preparer(lues);
      // Tableau dans une mise en page inhabituelle : on le confie à l'assistant sous forme de texte.
      const texte = feuilles.map((s) => `${s.nom ? `Feuille « ${s.nom} »\n` : ""}${tableauEnTexte(s.rows)}`).join("\n\n").trim();
      if (!texte) throw new Error("Le fichier ne contient aucun tableau.");
      preparer(await lireIA({ texte }));
    } catch (err) { setErreur(err); setEtape("choix"); }
  };

  const enregistrer = async () => {
    const aFaire = blocs.filter((b) => b.garder);
    if (!aFaire.length) return toast("Cochez au moins un tableau à enregistrer.", "error");
    if (aFaire.some((b) => !b.classe_id)) return toast("Choisissez la classe de chaque tableau coché.", "error");
    const ids = aFaire.map((b) => b.classe_id);
    if (new Set(ids).size !== ids.length && aFaire.some((b) => b.mode === "remplacer")) return toast("Deux tableaux vont dans la même classe : choisissez « Ajouter » pour le second, ou décochez-en un.", "error");
    for (const b of aFaire) if (b.lignes?.some((l) => !l.choix || (!/^\d+$/.test(l.choix) && !l.nom.trim()))) return toast(`${classes.find((c) => String(c.id) === b.classe_id)?.nom} : chaque ligne doit avoir une matière ou une activité.`, "error");
    if (aFaire.some((b) => b.mode === "remplacer") && !window.confirm(`L'emploi du temps actuel de ${aFaire.filter((b) => b.mode === "remplacer").map((b) => classes.find((c) => String(c.id) === b.classe_id)?.nom).join(", ")} sera remplacé. Continuer ?`)) return;
    setEnvoi(true);
    let total = 0, faits = [];
    for (const b of aFaire) {
      try {
        const r = await api.post("/emploi/enregistrer", { classe_id: Number(b.classe_id), mode: b.mode, creneaux: b.lignes.map((l) => {
          const id = /^\d+$/.test(l.choix) ? Number(l.choix) : null;
          return { jour: l.jour, heure_debut: l.heure_debut, heure_fin: l.heure_fin, matiere_id: id, matiere_nouvelle: l.choix === "nouvelle" ? l.nom.trim() : null,
            libelle: l.choix === "activite" ? l.nom.trim() : (l.libelle || null), enseignant_id: l.enseignant_id ? Number(l.enseignant_id) : null, salle: l.salle || null };
        }) });
        total += r.creneaux; faits.push(b.id);
      } catch (err) {
        setBlocs((bs) => bs.map((x) => (x.id === b.id ? { ...x, erreur: err } : faits.includes(x.id) ? { ...x, garder: false } : x)));
        setEnvoi(false);
        ["emploi", "emploi-tout", "matieres"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
        return toast(faits.length ? "Une partie a été enregistrée ; corrigez le tableau signalé puis réessayez." : err.message, "error");
      }
    }
    ["emploi", "emploi-tout", "matieres", "enseignants"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    toast(`${total} créneau${total > 1 ? "x" : ""} enregistré${total > 1 ? "s" : ""}`);
    onClose();
  };

  const nbLignes = blocs.filter((b) => b.garder).reduce((s, b) => s + (b.lignes?.length || 0), 0);
  return (
    <Modal wide title="Importer un emploi du temps" onClose={onClose} footer={etape === "verif" ? <>
      <button className="btn" style={{ marginRight: "auto" }} onClick={() => { setEtape("choix"); setBlocs([]); }}>Autre fichier</button>
      <button className="btn" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={enregistrer} disabled={envoi || !nbLignes}>{envoi ? "Enregistrement…" : `Enregistrer ${nbLignes} créneau${nbLignes > 1 ? "x" : ""}`}</button>
    </> : null}>
      {etape === "choix" && (
        <div className="stack" style={{ gap: 16 }}>
          <ErrorBox error={erreur} />
          <p style={{ margin: 0 }}>Envoyez l'emploi du temps sous la forme que vous avez : <strong>Excel, Word, CSV, PDF ou photo</strong> (même prise au téléphone). Rien n'est enregistré avant que vous ayez vérifié.</p>
          <div className="imp-choix">
            <button className="imp-carte" onClick={() => fichierRef.current.click()}><Upload size={26} /><strong>Choisir un fichier</strong><span>Excel, Word, CSV, PDF ou photos (plusieurs classes possibles)</span></button>
            <button className="imp-carte" onClick={() => photoRef.current.click()}><Camera size={26} /><strong>Prendre une photo</strong><span>Bien à plat, en face, tout le tableau visible</span></button>
            <button className="imp-carte" onClick={() => telechargerModele(classes, nomEcole).catch((e) => setErreur(e))}><FileSpreadsheet size={26} /><strong>Modèle Excel</strong><span>Une feuille par classe, à remplir puis importer : le plus sûr</span></button>
          </div>
          <input ref={fichierRef} type="file" hidden multiple accept=".xlsx,.xlsm,.xls,.csv,.txt,.docx,.doc,.pdf,image/*" onChange={choisir} />
          <input ref={photoRef} type="file" hidden accept="image/*" capture="environment" onChange={choisir} />
        </div>
      )}
      {etape === "lecture" && <div style={{ padding: 40, textAlign: "center" }}><Spinner /><p className="muted">Lecture de l'emploi du temps… (jusqu'à une minute pour une photo)</p></div>}
      {etape === "verif" && (
        <div className="stack" style={{ gap: 14 }}>
          <div className="imp-info">
            Vérifiez chaque ligne avant d'enregistrer. Les lignes <span className="imp-pastille" /> sont à regarder de près : case mal lisible, matière ou enseignant non reconnu.
            {remarques && <div style={{ marginTop: 6 }}><strong>Remarque de la lecture :</strong> {remarques}</div>}
          </div>
          {apercus.length > 0 && (
            <div>
              <button className="btn sm" onClick={() => setVoirDoc(!voirDoc)}>{voirDoc ? <EyeOff size={15} /> : <Eye size={15} />}{voirDoc ? "Masquer" : "Voir"} le document envoyé</button>
              {voirDoc && <div className="imp-apercus">{apercus.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Document envoyé" /></a>)}</div>}
            </div>
          )}
          {!ens.data ? <Spinner /> : blocs.map((b) => <BlocClasse key={b.id} bloc={b} classes={classes} enseignants={enseignants} onChange={(nb) => setBlocs((bs) => bs.map((x) => (x.id === nb.id ? { ...nb, erreur: null } : x)))} />)}
        </div>
      )}
    </Modal>
  );
}
