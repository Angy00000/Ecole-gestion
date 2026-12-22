import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { note, date, TRIMESTRES } from "../lib/format";
import { Spinner, ErrorBox } from "../components/ui";
import Partager, { fabriquerPdf } from "../components/Partager";

const rang = (r, sexe) => `${r}${r === 1 ? (sexe === "F" ? "re" : "er") : "e"}`;

function Bulletin({ e, data, etab }) {
  const B = data.classe.bareme;
  const eff = data.stats.classes;
  const COMPOS = Array.from({ length: data.nb_compositions || 3 }, (_, i) => i + 1);
  // Regroupe les matières « Activité — Domaine — Matière » : activité, puis domaine (Ressources / Compétences)
  const groupes = [];
  e.lignes.forEach((l) => {
    const [act, dom, mat] = l.matiere.split(/\s+[—–]\s+/);
    let g = groupes[groupes.length - 1];
    if (!g || g.activite !== act || !dom) { g = { activite: act, simple: !dom, doms: [] }; groupes.push(g); }
    let d = g.doms[g.doms.length - 1];
    if (!d || d.domaine !== dom) { d = { domaine: dom, lignes: [] }; g.doms.push(d); }
    d.lignes.push({ ...l, sous: mat || "" });
  });
  groupes.forEach((g) => { g.n = g.doms.reduce((t, d) => t + d.lignes.length, 0); });
  return (
    <article className="bulletin" data-dest={e.inscription_id}>
      <header className="b-head">
        <div className="b-rep"><strong>République du Sénégal</strong><span>Un Peuple – Un But – Une Foi</span><span>Ministère de l'Éducation nationale</span></div>
        <div className="b-school"><img src="/logo.png" alt="" /><div><strong>{etab.nom}</strong><span>{etab.adresse} · Tél. {etab.telephones}</span><span>Autorisation {etab.autorisation}</span></div></div>
      </header>
      <div className="b-title">
        <h1>Bulletin de notes</h1>
        <span>{TRIMESTRES[data.trimestre]} · Année scolaire {data.classe.annee}</span>
      </div>
      <div className="b-ident">
        <div><span>Élève</span><strong>{e.prenom} {e.nom}</strong></div>
        <div><span>Matricule</span><strong>{e.matricule}</strong></div>
        <div><span>Né(e) le</span><strong>{e.date_naissance ? date(e.date_naissance) : "—"}{e.lieu_naissance ? ` à ${e.lieu_naissance}` : ""}</strong></div>
        <div><span>Classe</span><strong>{data.classe.nom} · {data.stats.effectif} élèves</strong></div>
      </div>
      <table className="b-table b-compos">
        <thead><tr><th>Activités</th><th>Domaines</th><th>Sur</th>{COMPOS.map((c) => <th key={c}>{c === 1 ? "1er" : `${c}e`} trim.</th>)}<th>Moy. gén.</th></tr></thead>
        <tbody>
          {groupes.map((g) => g.doms.map((d, di) => d.lignes.map((l, j) => (
            <tr key={l.matiere_id}>
              {di === 0 && j === 0 && <td rowSpan={g.n} className="b-act" colSpan={g.simple ? 2 : 1}>{g.activite}</td>}
              {!g.simple && j === 0 && <td rowSpan={d.lignes.length} className="b-dom">{d.domaine}</td>}
              <td>{l.bareme}</td>
              {COMPOS.map((c) => <td key={c}>{c <= data.trimestre ? note(l.notes[c - 1]) : ""}</td>)}
              <td />
            </tr>
          ))))}
          <tr className="b-tot"><td colSpan={2}>Total</td><td>{e.sur ?? data.stats.sur_total}</td>{e.compos.map((c) => <td key={c.composition}>{c.composition <= data.trimestre ? note(c.total) : ""}</td>)}<td /></tr>
          <tr className="b-tot"><td colSpan={2}>Moyenne</td><td>{B}</td>{e.compos.map((c) => <td key={c.composition}>{c.composition <= data.trimestre ? note(c.moyenne) : ""}</td>)}<td><strong>{note(e.moyenne_generale)}</strong></td></tr>
          <tr className="b-tot"><td colSpan={2}>Rang</td><td>{eff}</td>{e.compos.map((c) => <td key={c.composition}>{c.composition <= data.trimestre && c.rang ? rang(c.rang, e.sexe) : ""}</td>)}<td><strong>{e.rang_general ? rang(e.rang_general, e.sexe) : ""}</strong></td></tr>
        </tbody>
      </table>
      <div className="b-results">
        <div className="b-big"><span>Moyenne — {TRIMESTRES[data.trimestre]}</span><strong>{note(e.moyenne)}<small> / {B}</small></strong></div>
        <div><span>Rang</span><strong>{e.rang ? `${rang(e.rang, e.sexe)} / ${eff}` : "—"}</strong></div>
        <div><span>Moyenne de la classe</span><strong>{note(data.stats.moyenne)}</strong></div>
        <div><span>Plus forte / plus faible</span><strong>{note(data.stats.max)} / {note(data.stats.min)}</strong></div>
        <div><span>Absences</span><strong>{e.absences}{e.absences_justifiees ? ` (${e.absences_justifiees} justifiée${e.absences_justifiees > 1 ? "s" : ""})` : ""}{e.retards ? ` · ${e.retards} retard${e.retards > 1 ? "s" : ""}` : ""}</strong></div>
      </div>
      <div className="b-obs">
        <div className="b-box"><span>Appréciation du maître</span><p>{e.observation || e.mention || ""}</p>{e.decision && <p className="b-dec">Décision : <strong>{e.decision}</strong></p>}</div>
        <div className="b-sigs">
          <div className="b-box"><span>Le maître{data.classe.titulaire ? ` — ${data.classe.titulaire}` : ""}</span></div>
          <div className="b-box"><span>La Direction</span></div>
          <div className="b-box"><span>Signature du parent</span></div>
        </div>
      </div>
      <p className="b-motto">{etab.slogan}</p>
    </article>
  );
}

// Nom du fichier PDF : un élève ou toute la classe.
const nomPdf = (eleves, data) => eleves.length === 1 ? `Bulletin-T${data.trimestre}-${eleves[0].nom}-${eleves[0].prenom}` : `Bulletins-${data.classe.nom}-T${data.trimestre}`;

// Attend que les bulletins soient affichés (polices, logo, réduction) avant de les capturer.
async function attendreAffichage() {
  await new Promise((r) => setTimeout(r, 300));
  try { await document.fonts?.ready; } catch { /* rien */ }
  const imgs = [...document.querySelectorAll(".print-page img")].filter((i) => !i.complete);
  await Promise.all(imgs.map((i) => new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); })));
  await new Promise((r) => setTimeout(r, 300));
}

export default function Bulletins() {
  const s = useSession();
  const nav = useNavigate();
  const [p] = useSearchParams();
  const classe = p.get("classe"), trimestre = p.get("trimestre") || 1, seul = p.get("eleve");
  const { data, isLoading, error } = useQuery({ queryKey: ["bulletins", Number(classe), Number(trimestre)], queryFn: () => api.get("/bulletins", { classe_id: classe, trimestre }) });
  // « PDF de la classe » : la page s'ouvre et télécharge tout de suite un seul PDF, un bulletin par page.
  const auto = p.get("pdf") === "1";
  const [pdf, setPdf] = useState(auto ? { etat: "attente" } : null);
  const lance = useRef(false);
  useEffect(() => {
    if (!auto || !data || lance.current) return;
    const liste = data.eleves.filter((e) => !seul || String(e.eleve_id) === seul);
    if (!liste.length) { setPdf(null); return; }
    lance.current = true;
    (async () => {
      try {
        await attendreAffichage();
        const file = await fabriquerPdf("A4", nomPdf(liste, data));
        const a = document.createElement("a"); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        setPdf({ etat: "ok", nom: file.name });
      } catch (e) {
        setPdf({ etat: "erreur", message: e?.message || "Le PDF n'a pas pu être préparé." });
      }
    })();
  }, [auto, data, seul]);
  if (isLoading) return <Spinner />;
  if (error) return <div style={{ padding: 32 }}><ErrorBox error={error} /></div>;
  const eleves = data.eleves.filter((e) => !seul || String(e.eleve_id) === seul);
  return (
    <div className="print-page">
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>{eleves.length} bulletin{eleves.length > 1 ? "s" : ""}</strong> — {data.classe.nom}, {TRIMESTRES[data.trimestre]}</span>
        {pdf && <span className="small" style={{ flexBasis: "100%", order: 9, color: pdf.etat === "erreur" ? "var(--coral)" : undefined }}>{pdf.etat === "attente" ? `Préparation du PDF (${eleves.length} bulletin${eleves.length > 1 ? "s" : ""}, un par page)…` : pdf.etat === "ok" ? `PDF téléchargé : ${pdf.nom}. Il est prêt à imprimer, un bulletin par page. Si le téléchargement ne s'est pas lancé, utilisez le bouton PDF.` : `${pdf.message} Réessayez avec le bouton PDF.`}</span>}
        {eleves.length > 0 && <Partager format="A4" nom={eleves.length === 1 ? `Bulletin-T${data.trimestre}-${eleves[0].nom}-${eleves[0].prenom}` : `Bulletins-${data.classe.nom}-T${data.trimestre}`} telephone={eleves.length === 1 ? eleves[0].telephone : null} eleveId={eleves.length === 1 ? eleves[0].eleve_id : null} message={eleves.length === 1 ? `Bonjour, voici le bulletin du ${TRIMESTRES[data.trimestre]} de ${eleves[0].prenom} ${eleves[0].nom} (${data.classe.nom}). ${s.etablissement?.nom}` : `Bulletins ${data.classe.nom} — ${TRIMESTRES[data.trimestre]}`}
          destinataires={eleves.map((e) => ({ cle: e.inscription_id, nom: `${e.nom} ${e.prenom}`, telephone: e.telephone, eleve_id: e.eleve_id, fichier: `Bulletin-T${data.trimestre}-${e.nom}-${e.prenom}`, message: `Bonjour, voici le bulletin du ${TRIMESTRES[data.trimestre]} de ${e.prenom} ${e.nom} (${data.classe.nom}). ${s.etablissement?.nom}` }))} />}
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      <div className="tickets">{eleves.map((e) => <Bulletin key={e.inscription_id} e={e} data={data} etab={s.etablissement} />)}</div>
    </div>
  );
}
