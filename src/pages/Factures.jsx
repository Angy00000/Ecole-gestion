import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useNavigate as useNav } from "react-router-dom";
import { ArrowLeft, Printer, FileText, MessageCircle, Search } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fcfa, date, initiales, moisLong, moisAbr, enLettres, lienWhatsApp, nombre } from "../lib/format";
import { Select, Spinner, ErrorBox, Empty, PageHead } from "../components/ui";
import { useActivite, ChoixActivite, BandeauActivite, ACTIVITES } from "../components/Activite";
import Partager from "../components/Partager";

const moisDe = (a) => { const out = []; if (!a) return out; const d = new Date(a.debut); d.setDate(1); const f = new Date(a.fin); while (d <= f) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); d.setMonth(d.getMonth() + 1); } return out; };

// « Mois seul » : uniquement la mensualité du mois, sans les retards ni les frais d'inscription.
// Libellé d'une ligne mensuelle : scolarité, cantine ou cours du soir, chacun à part.
const SERV = { mensualite: "Mensualité", cantine_mois: "Cantine", cours_soir: "Cours du soir" };
const libMois = (t, m) => `${SERV[t] || "Mensualité"} ${moisLong(m)}`;
// Lignes du mois facturé (anciennes factures sans détail : une seule ligne « Mensualité »).
const lignesMois = (r) => (r.details_mois?.length ? r.details_mois : r.du_mois > 0 ? [{ type: "mensualite", du: r.du_mois, paye: r.paye_mois, reste: r.reste_mois }] : []);
export const selonContenu = (r, seul) => (seul ? { ...r, details_retards: [], details_frais: [], arrieres: 0, frais_reste: 0, total: r.reste_mois } : r);
const ContenuFacture = ({ seul, onChange }) => (
  <div className="seg" role="radiogroup" aria-label="Contenu de la facture">
    <button className={!seul ? "on" : ""} onClick={() => onChange(false)} title="Mensualité du mois + mois en retard + frais d'inscription restants">Tout ce qui est dû</button>
    <button className={seul ? "on" : ""} onClick={() => onChange(true)} title="Seulement la mensualité du mois">Mois seul</button>
  </div>
);

export const messageFacture = (r, etab, mois) => {
  const L = [];
  lignesMois(r).filter((d) => d.reste > 0).forEach((d) => L.push(`- ${libMois(d.type, mois)} : ${fcfa(d.reste)}${d.paye ? ` (payé ${fcfa(d.paye)} sur ${fcfa(d.du)})` : ""}`));
  (r.details_retards || []).forEach((d) => L.push(`- Retard ${libMois(d.type, d.mois).toLowerCase()} : ${fcfa(d.reste)}${d.paye ? ` (payé ${fcfa(d.paye)} sur ${fcfa(d.du)})` : ""}`));
  (r.details_frais || []).forEach((d) => L.push(`- ${d.libelle} : reste ${fcfa(d.reste)}${d.paye ? ` (payé ${fcfa(d.paye)} sur ${fcfa(d.du)})` : ""}`));
  return `Bonjour ${r.parent || ""}, voici la facture de ${moisLong(mois)} pour ${r.prenom} ${r.nom} (${r.classe}) — ${etab.nom}.\n${L.join("\n")}\nTotal à payer : ${fcfa(r.total)}.\nMerci de régler au secrétariat (espèces, Wave ou Orange Money). Facture n° ${r.numero}.`;
};

export default function Factures() {
  const s = useSession();
  const nav = useNavigate();
  const mois = moisDe(s.annee);
  // On ne facture que les mois déjà commencés : jamais un mois à venir.
  const ceMois = new Date().toISOString().slice(0, 7);
  const moisOk = mois.filter((x) => x <= ceMois);
  const def = moisOk[moisOk.length - 1] || mois[0];
  const [m, setM] = useState(def);
  const [classe, setClasse] = useState("");
  const [tous, setTous] = useState(false);
  const [seul, setSeul] = useState(false);
  const [q, setQ] = useState("");
  const classes = useQuery({ queryKey: ["classes", s.annee?.id], queryFn: () => api.get("/classes", { annee_id: s.annee?.id }) });
  const [act, setAct] = useActivite();
  const { data, isLoading, error } = useQuery({ queryKey: ["factures", m, classe, s.annee?.id, act], queryFn: () => api.get("/factures", { mois: m, classe_id: classe, annee_id: s.annee?.id, activite: act }), enabled: !!m });
  const rows = (data?.rows || []).map((r) => selonContenu(r, seul)).filter((r) => (tous || r.total > 0) && (!q || `${r.nom} ${r.prenom} ${r.matricule}`.toLowerCase().includes(q.toLowerCase())));
  const imprimer = (eleve) => nav(`/factures/imprimer?mois=${m}${act !== "ecole" ? `&activite=${act}` : ""}${classe ? `&classe=${classe}` : ""}${eleve ? `&eleve=${eleve}` : ""}${tous ? "&tous=1" : ""}${seul ? "&seul=1" : ""}`);
  const totalVue = seul ? (data?.rows || []).reduce((t, r) => t + r.reste_mois, 0) : data?.total;
  const aPayerVue = seul ? (data?.rows || []).filter((r) => r.reste_mois > 0).length : data?.a_payer;

  return (
    <>
      <BandeauActivite act={act} />
      <PageHead title={act === "ecole" ? "Factures de l'école" : `Factures — ${ACTIVITES[act].nom}`} sub={`Mois en cours et mois passés uniquement — ${moisLong(m)}`}>
        <ChoixActivite value={act} onChange={setAct} />
        {rows.length > 0 && <button className="btn primary" onClick={() => imprimer()}><Printer size={17} />Imprimer {rows.length} facture{rows.length > 1 ? "s" : ""}</button>}
      </PageHead>
      {data && (
        <div className="dash" style={{ marginBottom: 22 }}>
          <div className="card kpi c4"><div className="top"><span className="label">Factures à remettre</span><span className="ic teal"><FileText size={20} /></span></div><div className="value">{aPayerVue}</div><div className="sub">élèves qui ont un montant à payer</div></div>
          <div className="card kpi c8"><div className="top"><span className="label">Montant total facturé pour {moisLong(m)}</span></div><div className="value">{nombre(totalVue)}<small>F</small></div><div className="sub">{seul ? `mensualité de ${moisLong(m)} seulement` : "mensualité du mois + retards + frais d'inscription restants"}</div></div>
        </div>
      )}
      <div className="card">
        <div className="toolbar">
          <Select value={m} onChange={(e) => setM(e.target.value)} aria-label="Mois">{(moisOk.length ? moisOk : mois.slice(0, 1)).map((x) => <option key={x} value={x}>Facture de {moisLong(x)}</option>)}</Select>
          <Select value={classe} onChange={(e) => setClasse(e.target.value)} aria-label="Classe"><option value="">Toutes les classes</option>{classes.data?.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select>
          <ContenuFacture seul={seul} onChange={setSeul} />
          <div className="with-icon"><Search size={18} /><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un élève…" /></div>
          <span className="spacer" />
          <label className="check small"><input type="checkbox" checked={tous} onChange={(e) => setTous(e.target.checked)} />Inclure les élèves à jour</label>
        </div>
        {isLoading ? <Spinner /> : error ? <div style={{ padding: 18 }}><ErrorBox error={error} /></div> : !rows.length ? (
          <Empty icon={FileText} title="Aucune facture à remettre">Tous les élèves sont à jour pour {moisLong(m)}.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Élève</th><th>Classe</th><th className="r">Mois</th>{!seul && <><th className="r hide-m">Retards</th><th className="r hide-m">Frais d'entrée</th></>}<th className="r">Total</th><th /></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.inscription_id}>
                  <td><div className="person"><span className={`avatar ${r.sexe || ""}`}>{initiales(r.prenom, r.nom)}</span><div><strong>{r.nom} {r.prenom}</strong><span>{r.numero}</span></div></div></td>
                  <td><span className={`chip ${r.cycle}`}>{r.classe}</span></td>
                  <td className="r num">{r.reste_mois ? fcfa(r.reste_mois) : <span className="muted">—</span>}</td>
                  {!seul && <><td className="r num hide-m">{r.arrieres ? <span style={{ color: "var(--coral)" }}>{fcfa(r.arrieres)}</span> : <span className="muted">—</span>}</td>
                  <td className="r num hide-m">{r.frais_reste ? fcfa(r.frais_reste) : <span className="muted">—</span>}</td></>}
                  <td className="r amount">{fcfa(r.total)}</td>
                  <td className="r" style={{ whiteSpace: "nowrap" }}>
                    {r.telephone && r.total > 0 && <a className="btn sm wa" href={lienWhatsApp(r.telephone, messageFacture(r, s.etablissement, m))} target="_blank" rel="noreferrer" title="Envoyer par WhatsApp"><MessageCircle size={15} /></a>}
                    <button className="btn sm" style={{ marginLeft: 6 }} onClick={() => imprimer(r.eleve_id)}><Printer size={15} /><span className="hide-m">Imprimer</span></button>
                  </td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function Facture({ r, mois, etab, act = "ecole" }) {
  return (
    <article className="ticket facture" data-dest={r.inscription_id}>
      <header className="t-head">
        <img src="/logo.png" alt="" />
        <div className="t-school"><strong>{etab.nom}</strong><span>{etab.adresse}</span><span>Tél. {etab.telephones}</span>
          <span>{etab.autorisation && `Autorisation ${etab.autorisation}`}{etab.ninea && ` · NINEA ${etab.ninea}`}{etab.rccm && ` · RCCM ${etab.rccm}`}</span></div>
      </header>
      <div className="t-title">
        <div><h1>{act === "ecole" ? "Facture" : `Facture ${ACTIVITES[act].nom.toLowerCase()}`}</h1><span className="t-copy">Mois de {moisLong(mois)}</span></div>
        <div className="t-num"><span>N°</span><strong>{r.numero}</strong></div>
      </div>
      <dl className="t-info">
        <div><dt>Élève</dt><dd>{r.prenom} {r.nom}</dd></div>
        <div><dt>Matricule</dt><dd>{r.matricule}</dd></div>
        <div><dt>Classe</dt><dd>{r.classe}</dd></div>
        <div><dt>Date</dt><dd>{date(new Date().toISOString().slice(0, 10))}</dd></div>
      </dl>
      <table className="t-lines">
        <thead><tr><th>Désignation</th><th>Montant</th></tr></thead>
        <tbody>
          {lignesMois(r).map((d) => <tr key={`m-${d.type}`}><td>{libMois(d.type, mois)}{d.paye > 0 ? <small className="t-sub">payé {fcfa(d.paye)} sur {fcfa(d.du)}</small> : null}</td><td>{fcfa(d.reste)}</td></tr>)}
          {(r.details_retards || []).map((d) => <tr key={`${d.mois}-${d.type}`}><td>Retard — {libMois(d.type, d.mois).toLowerCase()}{d.paye > 0 ? <small className="t-sub">payé {fcfa(d.paye)} sur {fcfa(d.du)}</small> : null}</td><td>{fcfa(d.reste)}</td></tr>)}
          {(r.details_frais || []).map((d) => <tr key={d.type}><td>{d.libelle}{d.paye > 0 ? <small className="t-sub">payé {fcfa(d.paye)} sur {fcfa(d.du)}</small> : <small className="t-sub">non payé</small>}</td><td>{fcfa(d.reste)}</td></tr>)}
          {r.total === 0 && <tr><td>Aucun montant dû pour ce mois. Merci !</td><td>0 F</td></tr>}
        </tbody>
        <tfoot><tr><td>Total à payer</td><td>{fcfa(r.total)}</td></tr></tfoot>
      </table>
      {r.total > 0 && <p className="t-words">Arrêtée la présente facture à la somme de <strong>{enLettres(r.total)} francs CFA</strong>.</p>}
      <p className="t-note" style={{ fontStyle: "normal" }}>Paiement au secrétariat : espèces, Wave ou Orange Money. Merci de présenter cette facture lors du règlement.{mois.endsWith("-01") || mois.endsWith("-02") ? " Janvier et février incluent chacun une moitié de la mensualité de juin." : ""}</p>
      <footer className="t-foot"><div><span>Pour la Direction</span><strong>{etab.directeur || ""}</strong></div><div className="t-sign"><span>Cachet</span></div></footer>
      <p className="t-motto">{etab.slogan}</p>
    </article>
  );
}

export function FacturesImpression() {
  const s = useSession();
  const nav = useNav();
  const [p, setP] = useSearchParams();
  const mois = p.get("mois"), tous = p.get("tous") === "1", seul = p.get("seul") === "1";
  const changerSeul = (v) => { const n = new URLSearchParams(p); if (v) n.set("seul", "1"); else n.delete("seul"); setP(n, { replace: true }); };
  const act = ACTIVITES[p.get("activite")] ? p.get("activite") : "ecole";
  const { data, isLoading, error } = useQuery({ queryKey: ["factures", mois, p.get("classe") || "", p.get("eleve") || "", s.annee?.id, act], queryFn: () => api.get("/factures", { mois, classe_id: p.get("classe"), eleve_id: p.get("eleve"), annee_id: s.annee?.id, activite: act }) });
  if (isLoading) return <Spinner />;
  if (error) return <div style={{ padding: 32 }}><ErrorBox error={error} /></div>;
  const rows = data.rows.map((r) => selonContenu(r, seul)).filter((r) => tous || p.get("eleve") || r.total > 0);
  return (
    <div className="print-page">
      <style>{"@page { size: A5 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>{rows.length} facture{rows.length > 1 ? "s" : ""}</strong> — {moisLong(mois)}</span>
        <ContenuFacture seul={seul} onChange={changerSeul} />
        {rows.length > 0 && <Partager format="A5" nom={rows.length === 1 ? `Facture-${mois}-${rows[0].nom}-${rows[0].prenom}` : `Factures-${mois}`} telephone={rows.length === 1 ? rows[0].telephone : null} eleveId={rows.length === 1 ? rows[0].eleve_id : null} message={rows.length === 1 ? messageFacture(rows[0], s.etablissement, mois) : `Factures ${moisLong(mois)} — ${s.etablissement?.nom}`}
          destinataires={rows.map((r) => ({ cle: r.inscription_id, nom: `${r.nom} ${r.prenom}`, telephone: r.telephone, eleve_id: r.eleve_id, fichier: `Facture-${mois}-${r.nom}-${r.prenom}`, message: messageFacture(r, s.etablissement, mois) }))} />}
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      <div className="tickets">{rows.map((r) => <Facture key={r.inscription_id} r={r} mois={mois} etab={s.etablissement} act={act} />)}</div>
    </div>
  );
}
