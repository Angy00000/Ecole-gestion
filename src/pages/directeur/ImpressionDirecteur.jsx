// Impressions de l'Espace Directeur : fiche de visite, procès-verbal, registres matricules, patrimoine, sanctions,
// monographie et affichage (statistiques des élèves et du mobilier, emploi du temps du directeur).
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { date, today } from "../../lib/format";
import { Spinner, ErrorBox } from "../../components/ui";
import Partager from "../../components/Partager";
import { EnTete } from "../Documents";
import { SOUS_TYPES, APPRECIATIONS, JOURS_SEMAINE } from "../../lib/directeur";

const Signature = ({ etab, qui = "Le Directeur" }) => <div className="d-sign"><p>Fait à {etab.ville || "……………"}, le {date(today())}</p><p className="d-sign-t">{qui}</p></div>;
const Texte = ({ t }) => (t ? String(t).split("\n").map((l, i) => <p key={i} style={{ margin: "0 0 6px" }}>{l || "\u00a0"}</p>) : <p className="muted">—</p>);
const Bloc = ({ titre, children }) => <div style={{ marginTop: 12 }}><h3 style={{ fontSize: 14, margin: "0 0 6px", borderBottom: "1px solid #999" }}>{titre}</h3>{children}</div>;

export default function ImpressionDirecteur() {
  const s = useSession();
  const nav = useNavigate();
  const [p] = useSearchParams();
  const doc = p.get("doc") || "", id = Number(p.get("id")) || null;
  const etab = s.etablissement || {};
  const typeFiche = { visite: "visite", pv: "reunion", patrimoine: "patrimoine", sanctions: "sanction" }[doc];
  const fiches = useQuery({ queryKey: ["directeur", "fiches", typeFiche], queryFn: () => api.get("/directeur/fiches", { type: typeFiche }), enabled: !!typeFiche });
  const reg = useQuery({ queryKey: ["directeur", doc], queryFn: () => api.get(`/directeur/${doc}`), enabled: ["registre-eleves", "registre-maitres", "monographie"].includes(doc) });
  const tab = useQuery({ queryKey: ["directeur", "tableau"], queryFn: () => api.get("/directeur/tableau"), enabled: doc === "affichage" || doc === "monographie" });
  const patr = useQuery({ queryKey: ["directeur", "fiches", "patrimoine"], queryFn: () => api.get("/directeur/fiches", { type: "patrimoine" }), enabled: doc === "affichage" || doc === "monographie" });
  const qs = [fiches, reg, tab, patr].filter((x) => x.fetchStatus !== "idle" || x.data || x.error);
  if (qs.some((x) => x.isLoading)) return <Spinner />;
  const err = qs.find((x) => x.error)?.error;
  if (err) return <div style={{ padding: 32 }}><ErrorBox error={err} /></div>;
  let titre = "Document", format = "A4", contenu = null;
  const f = id ? (fiches.data || []).find((x) => x.id === id) : null;

  if (doc === "visite" && f) {
    titre = `Fiche de visite — ${f.enseignant}`;
    contenu = <article className="doc a4"><EnTete etab={etab} /><h1 className="d-title">Fiche de visite de classe</h1>
      <p className="d-num">Le {date(f.date_fiche)}{f.data.duree ? ` · durée ${f.data.duree} minutes` : ""}</p>
      <table className="b-table d-list"><tbody>
        <tr><th>Maître visité</th><td>{f.enseignant}</td></tr><tr><th>Classe</th><td>{f.classe || "—"}</td></tr>
        <tr><th>Leçon ou activité observée</th><td>{f.data.objet || "—"}</td></tr><tr><th>Appréciation</th><td>{APPRECIATIONS[f.data.appreciation] || "—"}</td></tr>
      </tbody></table>
      <Bloc titre="Observations"><Texte t={f.data.observations} /></Bloc><Bloc titre="Conseils donnés au maître"><Texte t={f.data.conseils} /></Bloc>
      <div className="ev-signes"><div>Le maître</div><div>Le Directeur</div></div></article>;
  } else if (doc === "pv" && f) {
    titre = `Procès-verbal — ${SOUS_TYPES.reunion[f.sous_type]} du ${date(f.date_fiche)}`;
    contenu = <article className="doc a4"><EnTete etab={etab} /><h1 className="d-title">Procès-verbal</h1>
      <p className="d-num">{SOUS_TYPES.reunion[f.sous_type]} · {date(f.date_fiche)}{f.data.heure ? ` à ${f.data.heure}` : ""}{f.data.lieu ? ` · ${f.data.lieu}` : ""}</p>
      {f.data.theme && <Bloc titre="Thème"><Texte t={f.data.theme} /></Bloc>}
      <Bloc titre="Ordre du jour"><Texte t={f.data.ordre_du_jour} /></Bloc>
      <Bloc titre="Présents"><Texte t={f.data.presents} /></Bloc>{f.data.absents && <Bloc titre="Absents"><Texte t={f.data.absents} /></Bloc>}
      <Bloc titre="Déroulement"><Texte t={f.data.pv} /></Bloc><Bloc titre="Décisions et recommandations"><Texte t={f.data.decisions} /></Bloc>
      <div className="ev-signes"><div>Le secrétaire de séance</div><div>Le Directeur</div></div></article>;
  } else if (doc === "registre-eleves") {
    titre = "Registre matricule des élèves"; format = "A4L";
    contenu = <article className="doc a4l etat"><EnTete etab={etab} /><h1 className="d-title">Registre matricule des élèves</h1><p className="d-num">{reg.data.length} élèves · édité le {date(today())}</p>
      <table className="b-table d-list" style={{ fontSize: 10 }}><thead><tr><th>Matricule</th><th>Prénom et nom</th><th>Sexe</th><th>Né(e) le, à</th><th>Parent ou tuteur</th><th>Téléphone</th><th>Entrée</th><th>Parcours</th><th>Sortie</th></tr></thead>
        <tbody>{reg.data.map((e) => <tr key={e.id}><td className="nw">{e.matricule}</td><td><strong>{e.prenom} {e.nom}</strong></td><td>{e.sexe === "F" ? "F" : "M"}</td><td>{e.date_naissance ? date(e.date_naissance) : ""}{e.lieu_naissance ? ` à ${e.lieu_naissance}` : ""}</td><td>{e.parent || ""}</td><td className="nw">{e.telephone || ""}</td><td className="nw">{e.date_entree ? date(e.date_entree) : ""}</td><td>{e.parcours || ""}</td><td>{e.statut && e.statut !== "actif" && e.statut !== "active" ? e.statut : ""}</td></tr>)}</tbody></table>
      <Signature etab={etab} /></article>;
  } else if (doc === "registre-maitres") {
    titre = "Registre matricule des maîtres"; format = "A4L";
    contenu = <article className="doc a4l etat"><EnTete etab={etab} /><h1 className="d-title">Registre matricule des maîtres</h1><p className="d-num">{reg.data.length} enseignants · édité le {date(today())}</p>
      <table className="b-table d-list" style={{ fontSize: 10 }}><thead><tr><th>Matricule</th><th>IEN</th><th>Prénom et nom</th><th>Sexe</th><th>Né(e) le, à</th><th>Corps, grade</th><th>Diplôme</th><th>Prise de service</th><th>Classe</th><th>Téléphone</th></tr></thead>
        <tbody>{reg.data.map((e) => <tr key={e.id}><td className="nw">{e.matricule || ""}</td><td className="nw">{e.ien || ""}</td><td><strong>{e.prenom} {e.nom}</strong></td><td>{e.sexe === "F" ? "F" : "M"}</td><td>{e.date_naissance ? date(e.date_naissance) : ""}{e.lieu_naissance ? ` à ${e.lieu_naissance}` : ""}</td><td>{[e.corps, e.grade].filter(Boolean).join(", ")}</td><td>{e.diplome || ""}</td><td className="nw">{e.date_embauche ? date(e.date_embauche) : ""}</td><td>{e.classes || ""}</td><td className="nw">{e.telephone || ""}</td></tr>)}</tbody></table>
      <Signature etab={etab} /></article>;
  } else if (doc === "patrimoine") {
    titre = "Registre du patrimoine";
    const l = fiches.data || [];
    contenu = <article className="doc a4 etat"><EnTete etab={etab} /><h1 className="d-title">Registre du patrimoine</h1><p className="d-num">{l.length} articles · édité le {date(today())}</p>
      {Object.entries(SOUS_TYPES.patrimoine).map(([k, nom]) => { const g = l.filter((x) => x.sous_type === k); return g.length ? (
        <div key={k} className="etat-classe"><h3>{nom}<span>{g.reduce((t, x) => t + (x.data.quantite || 0), 0)}</span></h3>
          <table className="b-table d-list"><thead><tr><th>Désignation</th><th>Quantité</th><th>Bon</th><th>Moyen</th><th>Mauvais</th><th>Emplacement</th><th>Origine</th></tr></thead>
            <tbody>{g.map((x) => <tr key={x.id}><td><strong>{x.data.designation}</strong></td><td>{x.data.quantite ?? ""}</td><td>{x.data.bon ?? ""}</td><td>{x.data.moyen ?? ""}</td><td>{x.data.mauvais ?? ""}</td><td>{x.data.emplacement || ""}</td><td>{x.data.origine || ""}</td></tr>)}</tbody></table></div>) : null; })}
      <Signature etab={etab} /></article>;
  } else if (doc === "sanctions") {
    titre = "Registre des sanctions";
    const l = fiches.data || [];
    contenu = <article className="doc a4 etat"><EnTete etab={etab} /><h1 className="d-title">Registre des sanctions</h1><p className="d-num">{l.filter((x) => x.sous_type === "positive").length} positives · {l.filter((x) => x.sous_type === "negative").length} négatives</p>
      <table className="b-table d-list"><thead><tr><th>Date</th><th>Élève</th><th>Classe</th><th>Type</th><th>Nature</th><th>Motif</th><th>Parents informés</th></tr></thead>
        <tbody>{l.map((x) => <tr key={x.id}><td className="nw">{date(x.date_fiche)}</td><td><strong>{x.eleve}</strong></td><td>{x.classe || ""}</td><td>{x.sous_type === "positive" ? "Positive" : "Négative"}</td><td>{x.data.nature || ""}</td><td>{x.data.motif || ""}</td><td>{x.data.parents_informes ? "Oui" : ""}</td></tr>)}</tbody></table>
      <Signature etab={etab} /></article>;
  } else if (doc === "monographie") {
    titre = "Monographie de l'école";
    const m = reg.data, e = m.etablissement || {}, t = tab.data;
    const eff = m.classes.reduce((a, c) => ({ t: a.t + c.effectif, f: a.f + c.filles }), { t: 0, f: 0 });
    const pers = m.personnel.reduce((a, x) => { a[x.service] = (a[x.service] || 0) + x.n; return a; }, {});
    contenu = <article className="doc a4"><EnTete etab={etab} /><h1 className="d-title">Monographie</h1><p className="d-num">{e.nom} · {t?.annee?.libelle || ""}</p>
      <Bloc titre="Identification"><table className="b-table d-list"><tbody>
        <tr><th>Nom</th><td>{e.nom}</td></tr><tr><th>Adresse</th><td>{[e.adresse, e.ville].filter(Boolean).join(", ")}</td></tr><tr><th>Téléphone</th><td>{e.telephones}</td></tr>
        <tr><th>Directeur</th><td>{e.directeur}</td></tr><tr><th>Autorisation</th><td>{e.autorisation}</td></tr>{e.planete?.code_ecole && <tr><th>Code école</th><td>{e.planete.code_ecole}</td></tr>}
      </tbody></table></Bloc>
      <Bloc titre="Classes et effectifs"><table className="b-table d-list"><thead><tr><th>Classe</th><th>Effectif</th><th>Filles</th><th>Garçons</th><th>Titulaire</th></tr></thead>
        <tbody>{m.classes.map((c) => <tr key={c.nom}><td>{c.nom}</td><td>{c.effectif}</td><td>{c.filles}</td><td>{c.effectif - c.filles}</td><td>{c.titulaire}</td></tr>)}</tbody>
        <tfoot><tr><td><strong>Total</strong></td><td><strong>{eff.t}</strong></td><td>{eff.f}</td><td>{eff.t - eff.f}</td><td /></tr></tfoot></table></Bloc>
      <Bloc titre="Personnel"><p>{Object.entries(pers).map(([k, n]) => `${n} ${k === "enseignant" ? "enseignant(s)" : k}`).join(" · ") || "—"}</p></Bloc>
      {t?.historique?.length > 0 && <Bloc titre="Résultats des dernières années"><table className="b-table d-list"><thead><tr><th>Année</th><th>Effectif</th><th>Promotion</th><th>Redoublement</th><th>Abandon</th><th>CFEE</th></tr></thead>
        <tbody>{t.historique.map((x) => <tr key={x.annee}><td>{x.annee}</td><td>{x.effectif.t}</td><td>{x.taux_promotion ?? "—"} %</td><td>{x.taux_redoublement ?? "—"} %</td><td>{x.taux_abandon ?? "—"} %</td><td>{x.cfee?.taux != null ? `${x.cfee.taux} %` : "—"}</td></tr>)}</tbody></table></Bloc>}
      <Bloc titre="Patrimoine"><p>{Object.entries(SOUS_TYPES.patrimoine).map(([k, l]) => { const n = (patr.data || []).filter((x) => x.sous_type === k).reduce((a, x) => a + (x.data.quantite || 0), 0); return n ? `${l} : ${n}` : null; }).filter(Boolean).join(" · ") || "—"}</p></Bloc>
      {m.sections.map(([k, l]) => m.reglages.monographie?.[k] ? <Bloc key={k} titre={l}><Texte t={m.reglages.monographie[k]} /></Bloc> : null)}
      <Signature etab={etab} /></article>;
  } else if (doc === "affichage") {
    titre = "Affichage de l'école";
    const t = tab.data, c = t.courante, l = patr.data || [];
    const mobilier = l.filter((x) => x.sous_type === "mobilier");
    const edt = [...(t.reglages.edt || [])].sort((a, b) => a.jour - b.jour || String(a.debut).localeCompare(b.debut));
    contenu = <>
      <article className="doc a4 etat"><EnTete etab={etab} /><h1 className="d-title">Statistiques des élèves</h1><p className="d-num">Année scolaire {t.annee?.libelle || ""} · au {date(today())}</p>
        {c ? <table className="b-table d-list"><thead><tr><th>Classe</th><th>Niveau</th><th>Filles</th><th>Garçons</th><th>Total</th><th>Redoublants</th></tr></thead>
          <tbody>{c.classes.map((x) => <tr key={x.id}><td>{x.nom}</td><td>{x.niveau || ""}</td><td>{x.effectif.f}</td><td>{x.effectif.g}</td><td><strong>{x.effectif.f + x.effectif.g}</strong></td><td>{x.redoublants.f + x.redoublants.g}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={2}><strong>Total</strong></td><td>{c.effectif.f}</td><td>{c.effectif.g}</td><td><strong>{c.effectif.t}</strong></td><td>{c.redoublants.t}</td></tr></tfoot></table>
          : <p>Les statistiques par classe demandent la fiche PLANETE de l'école.</p>}
        <h1 className="d-title" style={{ marginTop: 18 }}>Statistiques du mobilier</h1>
        {mobilier.length ? <table className="b-table d-list"><thead><tr><th>Mobilier</th><th>Quantité</th><th>Bon</th><th>Moyen</th><th>Mauvais</th><th>Emplacement</th></tr></thead>
          <tbody>{mobilier.map((x) => <tr key={x.id}><td>{x.data.designation}</td><td>{x.data.quantite ?? ""}</td><td>{x.data.bon ?? ""}</td><td>{x.data.moyen ?? ""}</td><td>{x.data.mauvais ?? ""}</td><td>{x.data.emplacement || ""}</td></tr>)}</tbody></table>
          : <p>Aucun mobilier saisi (Espace Directeur → Registres → Patrimoine).</p>}
      </article>
      <article className="doc a4 etat"><EnTete etab={etab} /><h1 className="d-title">Emploi du temps du directeur</h1><p className="d-num">{etab.directeur || ""}</p>
        {edt.length ? <table className="b-table d-list"><thead><tr><th>Jour</th><th>Horaire</th><th>Activité</th></tr></thead>
          <tbody>{edt.map((r, i) => <tr key={i}><td>{JOURS_SEMAINE[r.jour]}</td><td className="nw">{r.debut} - {r.fin}</td><td>{r.activite}</td></tr>)}</tbody></table>
          : <p>À remplir dans Espace Directeur → Affichage.</p>}
        <Signature etab={etab} /></article>
    </>;
  } else {
    contenu = <div className="card" style={{ maxWidth: 520, margin: "40px auto", padding: 20 }}>Document introuvable.</div>;
  }
  return (
    <div className="print-page">
      <style>{`@page { size: ${format === "A4L" ? "A4 landscape" : "A4 portrait"}; margin: 0; }`}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>{titre}</strong></span>
        <Partager format={format} nom={titre} message={`${titre} — ${etab.nom || ""}`} />
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      <div className="tickets">{contenu}</div>
    </div>
  );
}

