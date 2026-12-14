import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Plus, Users, CalendarDays, MapPin, Clock, Pencil, Trash2, Save, MessageCircle, Check, ListTodo, FileText, Printer,
  ClipboardCheck, Search, Eye, EyeOff, Handshake,
} from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { date, dateLongue, today } from "../lib/format";
import { useServices, tousServices } from "../lib/personnel";
import { Modal, Field, Input, Select, Textarea, Spinner, ErrorBox, Empty, Confirm, PageHead, useToast } from "../components/ui";
import { lienWa } from "../components/Partager";
import Partager from "../components/Partager";
import { EnTete } from "./Documents";

export const TYPES_REUNION = { administrative: "Réunion administrative", generale: "Réunion de tout le personnel", pedagogique: "Conseil pédagogique", autre: "Autre réunion" };
const COULEUR_TYPE = { administrative: "teal", generale: "gold", pedagogique: "green", autre: "" };
const STATUTS = { prevue: "Prévue", tenue: "Tenue", annulee: "Annulée" };
const COULEUR_STATUT = { prevue: "gold", tenue: "green", annulee: "coral" };
const PRESENCES = { convoque: "Convoqué", present: "Présent", absent: "Absent", excuse: "Excusé" };
const COULEUR_PRESENCE = { convoque: "", present: "green", absent: "coral", excuse: "gold" };
const STATUTS_ACTION = { a_faire: "À faire", en_cours: "En cours", fait: "Fait" };
const COULEUR_ACTION = { a_faire: "coral", en_cours: "gold", fait: "green" };
const nomP = (p) => `${p.prenom || ""} ${p.nom || ""}`.trim();
const horaire = (r) => [r.heure, r.heure_fin].filter(Boolean).join(" – ");
const points = (txt) => String(txt || "").split("\n").map((x) => x.replace(/^\s*[-•*\d.)]+\s*/, "").trim()).filter(Boolean);
const enRetard = (a) => a.statut !== "fait" && a.echeance && String(a.echeance).slice(0, 10) < today();
const MIco = ({ I }) => <span className="ic teal" style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center" }}><I size={19} /></span>;

// Qui convoquer par défaut selon le type de réunion
const ADMIN = ["direction", "administration"];
const parDefaut = (type, personnel) => {
  if (type === "generale") return personnel.map((p) => p.id);
  if (type === "pedagogique") return personnel.filter((p) => tousServices(p).some((s) => s === "enseignant" || s === "direction")).map((p) => p.id);
  if (type === "administrative") return personnel.filter((p) => tousServices(p).some((s) => ADMIN.includes(s))).map((p) => p.id);
  return [];
};

// ── Liste des réunions ────────────────────────────────────────────────────
export default function Reunions() {
  const s = useSession();
  const nav = useNavigate();
  const [vue, setVue] = useState("avenir");
  const [type, setType] = useState("");
  const [recherche, setRecherche] = useState("");
  const [nouvelle, setNouvelle] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["reunions", type, recherche], queryFn: () => api.get("/reunions", { type, q: recherche }) });
  const actions = useQuery({ queryKey: ["reunion-actions"], queryFn: () => api.get("/reunion-actions", { statut: "ouvertes" }) });
  const gere = !!data?.gere;
  const auj = today();
  const rows = data?.rows || [];
  const avenir = rows.filter((r) => String(r.date_reunion).slice(0, 10) >= auj && r.statut === "prevue").reverse();
  const passees = rows.filter((r) => !(String(r.date_reunion).slice(0, 10) >= auj && r.statut === "prevue"));
  const liste = vue === "avenir" ? avenir : passees;
  const ouvertes = actions.data || [];
  return (
    <>
      <PageHead title="Réunions" sub={gere ? "Réunions administratives et de tout le personnel : convocation, présences, procès-verbal et suivi des décisions" : "Les réunions auxquelles vous êtes convoqué(e) et leurs procès-verbaux"}>
        {gere && <button className="btn primary" onClick={() => setNouvelle(true)}><Plus size={17} />Nouvelle réunion</button>}
      </PageHead>
      <div className="card" style={{ marginBottom: 16 }}><div className="toolbar" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="seg">
          <button className={vue === "avenir" ? "on" : ""} onClick={() => setVue("avenir")}>À venir{avenir.length ? ` (${avenir.length})` : ""}</button>
          <button className={vue === "passees" ? "on" : ""} onClick={() => setVue("passees")}>Passées</button>
          <button className={vue === "decisions" ? "on" : ""} onClick={() => setVue("decisions")}>Décisions à suivre{ouvertes.length ? ` (${ouvertes.length})` : ""}</button>
        </div>
        {vue !== "decisions" && <>
          <div style={{ minWidth: 200 }}><Select value={type} onChange={(e) => setType(e.target.value)} aria-label="Type de réunion">
            <option value="">Tous les types</option>
            {Object.entries(TYPES_REUNION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select></div>
          <div className="grow" style={{ position: "relative", minWidth: 180 }}>
            <Search size={16} style={{ position: "absolute", left: 12, top: 12, color: "var(--muted)" }} />
            <Input style={{ paddingLeft: 36 }} value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher (titre, ordre du jour, PV)…" />
          </div>
        </>}
      </div></div>

      {vue === "decisions" ? <ListeDecisions rows={ouvertes} loading={actions.isLoading} error={actions.error} gere={gere} />
        : isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : !liste.length ? (
          <div className="card"><Empty icon={Handshake} title={vue === "avenir" ? "Aucune réunion prévue" : "Aucune réunion passée"}
            action={gere && vue === "avenir" && <button className="btn primary" onClick={() => setNouvelle(true)}><Plus size={16} />Planifier une réunion</button>}>
            {gere ? "Planifiez une réunion administrative ou de tout le personnel : le logiciel prépare la convocation WhatsApp, la feuille de présence et le procès-verbal." : "Vous verrez ici les réunions auxquelles la direction vous convoque."}
          </Empty></div>
        ) : (
          <div className="card"><div className="table-wrap"><table className="table">
            <thead><tr><th>Date</th><th>Réunion</th><th className="hide-m">Participants</th><th className="hide-m">Décisions</th><th className="r">Statut</th></tr></thead>
            <tbody>{liste.map((r) => (
              <tr key={r.id} style={{ cursor: "pointer" }} onClick={() => nav(`/reunions/${r.id}`)}>
                <td style={{ whiteSpace: "nowrap" }}><strong>{date(r.date_reunion)}</strong><div className="xs muted">{horaire(r) || "—"}</div></td>
                <td><Link to={`/reunions/${r.id}`} onClick={(e) => e.stopPropagation()}><strong>{r.titre}</strong></Link>
                  <div className="xs muted"><span className={`badge ${COULEUR_TYPE[r.type]}`} style={{ marginRight: 6 }}>{TYPES_REUNION[r.type]}</span>{r.lieu}</div></td>
                <td className="hide-m num">{r.statut === "tenue" ? `${r.presents}/${r.participants} présents` : `${r.participants} convoqué${r.participants > 1 ? "s" : ""}`}</td>
                <td className="hide-m">{r.actions ? <span className={`badge ${r.actions_ouvertes ? "gold" : "green"}`}>{r.actions_ouvertes ? `${r.actions_ouvertes} à suivre / ${r.actions}` : `${r.actions} faites`}</span> : <span className="muted">—</span>}</td>
                <td className="r" style={{ whiteSpace: "nowrap" }}>
                  {r.a_pv && (gere || r.pv_publie) && <span className="badge teal" style={{ marginRight: 6 }}><FileText size={12} />PV</span>}
                  <span className={`badge ${COULEUR_STATUT[r.statut]}`}>{STATUTS[r.statut]}</span>
                </td>
              </tr>
            ))}</tbody>
          </table></div></div>
        )}
      {nouvelle && <ReunionForm onClose={() => setNouvelle(false)} onSaved={(id) => nav(`/reunions/${id}`)} />}
    </>
  );
}

function ListeDecisions({ rows, loading, error, gere }) {
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  if (!rows.length) return <div className="card"><Empty icon={ListTodo} title="Aucune décision en attente">{gere ? "Les décisions prises en réunion, avec leur responsable et leur échéance, s'affichent ici tant qu'elles ne sont pas faites." : "Aucune décision ne vous est confiée pour le moment."}</Empty></div>;
  return (
    <div className="card"><div className="table-wrap"><table className="table">
      <thead><tr><th>Décision</th><th>Responsable</th><th>Échéance</th><th className="hide-m">Réunion</th><th className="r">Avancement</th></tr></thead>
      <tbody>{rows.map((a) => <LigneDecision key={a.id} a={a} lien />)}</tbody>
    </table></div></div>
  );
}

// Une décision : le statut se change directement (direction, ou responsable de la décision)
function LigneDecision({ a, lien, gere, mesFiches = [], onEdit, onDelete }) {
  const qc = useQueryClient();
  const toast = useToast();
  const changer = async (statut) => {
    try { await api.put(`/reunion-actions/${a.id}`, { statut }); toast("Avancement mis à jour"); qc.invalidateQueries({ queryKey: ["reunion-actions"] }); qc.invalidateQueries({ queryKey: ["reunion"] }); qc.invalidateQueries({ queryKey: ["reunions"] }); }
    catch (e) { toast(e.message, "error"); }
  };
  return (
    <tr>
      <td><strong>{a.libelle}</strong>{a.note && <div className="xs muted">{a.note}</div>}</td>
      <td>{a.responsable || <span className="muted">—</span>}</td>
      <td style={{ whiteSpace: "nowrap" }}>{a.echeance ? <span style={{ color: enRetard(a) ? "var(--coral)" : undefined, fontWeight: enRetard(a) ? 700 : undefined }}>{date(a.echeance)}{enRetard(a) ? " · en retard" : ""}</span> : <span className="muted">—</span>}</td>
      {lien && <td className="hide-m"><Link to={`/reunions/${a.reunion_id}`}>{a.reunion}</Link><div className="xs muted">{date(a.date_reunion)}</div></td>}
      <td className="r" style={{ whiteSpace: "nowrap" }}>
        <select className="select" style={{ width: "auto", display: "inline-block", height: 34 }} value={a.statut} onChange={(e) => changer(e.target.value)} aria-label="Avancement"
          disabled={!(gere || lien || mesFiches.includes(a.responsable_id))}>
          {Object.entries(STATUTS_ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        {onEdit && <button className="btn sm ghost icon" onClick={() => onEdit(a)} aria-label="Modifier"><Pencil size={15} /></button>}
        {onDelete && <button className="btn sm ghost icon" onClick={() => onDelete(a)} aria-label="Supprimer"><Trash2 size={15} /></button>}
      </td>
    </tr>
  );
}

// ── Planifier / modifier une réunion ──────────────────────────────────────
function ReunionForm({ r, onClose, onSaved }) {
  const SERVICES = useServices();
  const qc = useQueryClient();
  const toast = useToast();
  const perso = useQuery({ queryKey: ["reunions-personnel"], queryFn: () => api.get("/reunions-personnel") });
  const personnel = perso.data || [];
  const [v, setV] = useState({ type: "administrative", titre: "", date_reunion: today(), heure: "", heure_fin: "", lieu: "Salle des réunions", ordre_du_jour: "", ...(r || {}), date_reunion: (r?.date_reunion || today()).slice(0, 10) });
  const [choix, setChoix] = useState(r ? new Set(r.participants.map((p) => p.id)) : null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const selection = choix ?? new Set(parDefaut(v.type, personnel));
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const basculer = (id) => { const n = new Set(selection); n.has(id) ? n.delete(id) : n.add(id); setChoix(n); };
  const groupes = useMemo(() => Object.entries(SERVICES).map(([k, x]) => [k, x, personnel.filter((p) => (p.service || "autre") === k)]).filter(([, , l]) => l.length), [personnel, SERVICES]);
  const titreDefaut = v.type === "generale" ? "Réunion générale du personnel" : v.type === "pedagogique" ? "Conseil pédagogique" : v.type === "administrative" ? "Réunion administrative" : "";
  const enregistrer = async () => {
    setError(null); setBusy(true);
    try {
      const body = { ...v, titre: v.titre || titreDefaut, participants: [...selection] };
      delete body.participants_detail;
      const res = r ? await api.put(`/reunions/${r.id}`, pick(body)) : await api.post("/reunions", pick(body));
      qc.invalidateQueries({ queryKey: ["reunions"] }); qc.invalidateQueries({ queryKey: ["reunion", String(res.id)] });
      toast(r ? "Réunion modifiée" : "Réunion planifiée");
      onSaved?.(res.id); onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  return (
    <Modal title={r ? "Modifier la réunion" : "Planifier une réunion"} icon={<MIco I={Handshake} />} wide onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={enregistrer} disabled={busy || !v.date_reunion}><Save size={16} />{busy ? "Enregistrement…" : "Enregistrer"}</button>
    </>}>
      <div className="stack" style={{ gap: 16 }}>
        <ErrorBox error={error} />
        <div className="grid g2">
          <Field label="Type de réunion" required>
            <Select value={v.type} onChange={(e) => { setV({ ...v, type: e.target.value }); if (!r) setChoix(null); }}>
              {Object.entries(TYPES_REUNION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Titre"><Input value={v.titre} onChange={set("titre")} placeholder={titreDefaut || "Ex. Préparation de la kermesse"} /></Field>
        </div>
        <div className="grid g4">
          <Field label="Date" required><Input type="date" value={v.date_reunion} onChange={set("date_reunion")} /></Field>
          <Field label="Début"><Input value={v.heure || ""} onChange={set("heure")} placeholder="16h00" /></Field>
          <Field label="Fin"><Input value={v.heure_fin || ""} onChange={set("heure_fin")} placeholder="17h30" /></Field>
          <Field label="Lieu"><Input value={v.lieu || ""} onChange={set("lieu")} /></Field>
        </div>
        <Field label="Ordre du jour" hint="Un point par ligne. Il apparaît dans la convocation et dans le procès-verbal.">
          <Textarea rows={5} value={v.ordre_du_jour || ""} onChange={set("ordre_du_jour")} placeholder={"Bilan du mois\nPréparation des compositions\nDivers"} />
        </Field>
        <Field label={`Participants convoqués (${selection.size})`}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
            <button type="button" className="btn sm" onClick={() => setChoix(new Set(personnel.map((p) => p.id)))}>Tout le personnel</button>
            <button type="button" className="btn sm" onClick={() => setChoix(new Set(parDefaut("administrative", personnel)))}>Direction et administration</button>
            <button type="button" className="btn sm" onClick={() => setChoix(new Set(personnel.filter((p) => tousServices(p).includes("enseignant")).map((p) => p.id)))}>Enseignants</button>
            <button type="button" className="btn sm ghost" onClick={() => setChoix(new Set())}>Aucun</button>
          </div>
          {perso.isLoading ? <Spinner /> : perso.error ? <ErrorBox error={perso.error} /> : !personnel.length ? <p className="small muted">Aucun membre du personnel actif. Ajoutez le personnel dans la rubrique Personnel.</p> : (
            <div style={{ maxHeight: 300, overflowY: "auto", border: "1px solid var(--line)", borderRadius: 12, padding: "6px 12px" }}>
              {groupes.map(([k, x, l]) => (
                <div key={k} style={{ padding: "6px 0" }}>
                  <div className="xs muted" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", marginBottom: 4 }}>{x.ic} {x.nom}</div>
                  {l.map((p) => (
                    <label key={p.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "4px 0", cursor: "pointer" }}>
                      <input type="checkbox" checked={selection.has(p.id)} onChange={() => basculer(p.id)} />
                      <span className="grow">{nomP(p)}{p.poste ? <span className="muted small"> — {p.poste}</span> : null}</span>
                      {!p.telephone && <span className="xs muted">sans numéro</span>}
                    </label>
                  ))}
                </div>
              ))}
            </div>
          )}
        </Field>
      </div>
    </Modal>
  );
}
const pick = (b) => Object.fromEntries(["type", "titre", "date_reunion", "heure", "heure_fin", "lieu", "ordre_du_jour", "participants"].filter((k) => k in b).map((k) => [k, b[k]]));

// Message de convocation envoyé par WhatsApp
const messageConvocation = (r, p, etab) => {
  const odj = points(r.ordre_du_jour);
  return [
    `Bonjour ${p.prenom || ""},`.trim(),
    "",
    `Vous êtes convoqué(e) à la *${r.titre}* (${TYPES_REUNION[r.type].toLowerCase()}) :`,
    `📅 ${dateLongue(r.date_reunion)}${horaire(r) ? ` à ${horaire(r)}` : ""}`,
    r.lieu ? `📍 ${r.lieu}` : null,
    odj.length ? "\n*Ordre du jour :*" : null,
    ...odj.map((x, i) => `${i + 1}. ${x}`),
    "",
    "Votre présence est indispensable. En cas d'empêchement, merci de prévenir la direction.",
    "",
    `La Direction — ${etab?.nom || "l'école"}`,
  ].filter((x) => x !== null).join("\n");
};

// ── Fiche d'une réunion ───────────────────────────────────────────────────
const ONGLETS = [["participants", "Participants et présences", Users], ["pv", "Procès-verbal", FileText], ["decisions", "Décisions", ListTodo]];

export function ReunionFiche() {
  const { id } = useParams();
  const s = useSession();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState("participants");
  const [edit, setEdit] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const { data: r, isLoading, error } = useQuery({ queryKey: ["reunion", id], queryFn: () => api.get(`/reunions/${id}`) });
  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const gere = r.gere;
  const rafraichir = () => { qc.invalidateQueries({ queryKey: ["reunion", id] }); qc.invalidateQueries({ queryKey: ["reunions"] }); qc.invalidateQueries({ queryKey: ["reunion-actions"] }); };
  const statut = async (st) => {
    try { await api.put(`/reunions/${id}`, { statut: st }); toast(st === "tenue" ? "Réunion marquée comme tenue" : st === "annulee" ? "Réunion annulée" : "Réunion remise en prévue"); rafraichir(); }
    catch (e) { toast(e.message, "error"); }
  };
  const supprimer = async () => {
    try { await api.del(`/reunions/${id}`); toast("Réunion supprimée"); qc.invalidateQueries({ queryKey: ["reunions"] }); nav("/reunions"); }
    catch (e) { toast(e.message, "error"); }
  };
  const odj = points(r.ordre_du_jour);
  const presents = r.participants.filter((p) => p.presence === "present").length;
  const compte = { participants: r.participants.length, decisions: r.actions.length };
  return (
    <>
      <PageHead title={r.titre} sub={[TYPES_REUNION[r.type], dateLongue(r.date_reunion), horaire(r), r.lieu].filter(Boolean).join(" · ")}
        back={<button className="btn ghost icon" onClick={() => nav("/reunions")} aria-label="Retour"><ArrowLeft size={18} /></button>}>
        <span className={`badge ${COULEUR_STATUT[r.statut]}`} style={{ alignSelf: "center" }}>{STATUTS[r.statut]}</span>
        {gere && r.statut === "prevue" && <button className="btn primary" onClick={() => { statut("tenue"); setTab("participants"); }}><ClipboardCheck size={16} />Réunion tenue</button>}
        {gere && <button className="btn" onClick={() => setEdit(true)}><Pencil size={16} /><span className="hide-m">Modifier</span></button>}
        {gere && r.statut === "prevue" && <button className="btn ghost" onClick={() => statut("annulee")}>Annuler</button>}
        {gere && r.statut !== "prevue" && <button className="btn ghost" onClick={() => statut("prevue")}>Remettre en prévue</button>}
        {gere && <button className="btn ghost icon" onClick={() => setSuppr(true)} aria-label="Supprimer la réunion"><Trash2 size={17} /></button>}
      </PageHead>

      <div className="dash" style={{ marginBottom: 18 }}>
        <div className="card c8">
          <div className="card-head"><h3>Ordre du jour</h3></div>
          <div className="card-body">
            {odj.length ? <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>{odj.map((x, i) => <li key={i}>{x}</li>)}</ol> : <p className="muted small" style={{ margin: 0 }}>Aucun ordre du jour.</p>}
          </div>
        </div>
        <div className="card c4">
          <div className="card-body stack" style={{ gap: 10 }}>
            <div className="small"><CalendarDays size={15} style={{ verticalAlign: "-3px" }} /> {dateLongue(r.date_reunion)}</div>
            {horaire(r) && <div className="small"><Clock size={15} style={{ verticalAlign: "-3px" }} /> {horaire(r)}</div>}
            {r.lieu && <div className="small"><MapPin size={15} style={{ verticalAlign: "-3px" }} /> {r.lieu}</div>}
            <div className="small"><Users size={15} style={{ verticalAlign: "-3px" }} /> {r.statut === "tenue" ? `${presents} présent${presents > 1 ? "s" : ""} sur ${r.participants.length}` : `${r.participants.length} convoqué${r.participants.length > 1 ? "s" : ""}`}</div>
            {r.cree_par_nom && <div className="xs muted">Organisée par {r.cree_par_nom}</div>}
          </div>
        </div>
      </div>

      <div className="tabs" role="tablist" style={{ marginBottom: 18 }}>
        {ONGLETS.map(([k, l, I]) => <button key={k} role="tab" className={tab === k ? "on" : ""} onClick={() => setTab(k)}><I size={16} />{l}{compte[k] != null && <span className="count">{compte[k]}</span>}</button>)}
      </div>
      {tab === "participants" && <Participants r={r} gere={gere} etab={s.etablissement} onChange={rafraichir} />}
      {tab === "pv" && <Pv r={r} gere={gere} onChange={rafraichir} />}
      {tab === "decisions" && <Decisions r={r} gere={gere} onChange={rafraichir} />}

      {edit && <ReunionForm r={r} onClose={() => setEdit(false)} />}
      {suppr && <Confirm danger title="Supprimer cette réunion ?" confirmLabel="Supprimer" message={`${r.titre} du ${date(r.date_reunion)} : la feuille de présence, le procès-verbal et les décisions seront supprimés.`} onConfirm={supprimer} onClose={() => setSuppr(false)} />}
    </>
  );
}

function Participants({ r, gere, etab, onChange }) {
  const SERVICES = useServices();
  const toast = useToast();
  const [pres, setPres] = useState(() => Object.fromEntries(r.participants.map((p) => [p.id, p.presence])));
  const [busy, setBusy] = useState(false);
  const [envoyes, setEnvoyes] = useState({});
  const modifie = r.participants.some((p) => pres[p.id] !== p.presence);
  const tous = (v) => setPres(Object.fromEntries(r.participants.map((p) => [p.id, v])));
  const enregistrer = async () => {
    setBusy(true);
    try { await api.put(`/reunions/${r.id}/presences`, { presences: pres }); toast("Feuille de présence enregistrée"); onChange(); }
    catch (e) { toast(e.message, "error"); } finally { setBusy(false); }
  };
  const convoquer = (p) => {
    window.open(lienWa(p.telephone, messageConvocation(r, p, etab)), "_blank");
    setEnvoyes((x) => ({ ...x, [p.id]: true }));
    api.post(`/reunions/${r.id}/convoques`, { personnel_ids: [p.id] }).catch(() => {});
  };
  if (!r.participants.length) return <div className="card"><Empty icon={Users} title="Personne n'est convoqué">{gere ? "Cliquez sur « Modifier » pour choisir les participants." : null}</Empty></div>;
  const avecTel = r.participants.filter((p) => p.telephone).length;
  return (
    <div className="card">
      {gere && <div className="toolbar" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <span className="small muted" style={{ flex: "1 1 260px" }}>
          {r.statut === "prevue" ? `Envoyez la convocation à chacun par WhatsApp (${avecTel} numéro${avecTel > 1 ? "s" : ""} sur ${r.participants.length}). Le jour de la réunion, cochez les présences.` : "Cochez qui était présent, absent ou excusé, puis enregistrez."}
        </span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button className="btn sm" onClick={() => tous("present")}><Check size={14} />Tous présents</button>
          <button className="btn sm primary" onClick={enregistrer} disabled={!modifie || busy}><Save size={14} />{busy ? "Enregistrement…" : "Enregistrer les présences"}</button>
        </div>
      </div>}
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Participant</th><th className="hide-m">Service</th><th>Présence</th>{gere && <th className="r">Convocation</th>}</tr></thead>
        <tbody>{r.participants.map((p) => (
          <tr key={p.id}>
            <td><strong>{nomP(p)}</strong>{p.poste && <div className="xs muted">{p.poste}</div>}</td>
            <td className="hide-m">{(SERVICES[p.service] || SERVICES.autre).nom}</td>
            <td>{gere ? (
              <div className="seg" role="radiogroup" aria-label={`Présence de ${nomP(p)}`}>
                {["present", "absent", "excuse"].map((k) => <button key={k} type="button" className={pres[p.id] === k ? "on" : ""} onClick={() => setPres({ ...pres, [p.id]: pres[p.id] === k ? "convoque" : k })}>{PRESENCES[k]}</button>)}
              </div>
            ) : <span className={`badge ${COULEUR_PRESENCE[p.presence]}`}>{PRESENCES[p.presence]}</span>}</td>
            {gere && <td className="r" style={{ whiteSpace: "nowrap" }}>
              {(envoyes[p.id] || p.convoque_le) && <span className="badge green" style={{ marginRight: 8 }}><Check size={13} />Envoyée{p.convoque_le && !envoyes[p.id] ? ` le ${date(p.convoque_le)}` : ""}</span>}
              <button className={`btn sm ${envoyes[p.id] || p.convoque_le ? "" : "wa"}`} onClick={() => convoquer(p)} title={p.telephone ? `WhatsApp : ${p.telephone}` : "Aucun numéro : WhatsApp s'ouvrira et vous choisirez le contact"}>
                <MessageCircle size={15} />{envoyes[p.id] || p.convoque_le ? "Renvoyer" : "Convoquer"}
              </button>
            </td>}
          </tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

function Pv({ r, gere, onChange }) {
  const toast = useToast();
  const nav = useNavigate();
  const [pv, setPv] = useState(r.pv || "");
  const [sec, setSec] = useState(r.secretaire_seance || "");
  const [busy, setBusy] = useState(false);
  const modifie = pv !== (r.pv || "") || sec !== (r.secretaire_seance || "");
  const modele = () => setPv(points(r.ordre_du_jour).map((x, i) => `${i + 1}. ${x}\n- `).join("\n\n") + (points(r.ordre_du_jour).length ? "\n\n" : "") + "Divers\n- ");
  const enregistrer = async (extra = {}) => {
    setBusy(true);
    try { await api.put(`/reunions/${r.id}`, { pv, secretaire_seance: sec, ...extra }); toast(extra.pv_publie === true ? "PV publié au personnel convoqué" : extra.pv_publie === false ? "PV retiré : seul la direction le voit" : "Procès-verbal enregistré"); onChange(); }
    catch (e) { toast(e.message, "error"); } finally { setBusy(false); }
  };
  if (!gere) {
    if (!r.pv) return <div className="card"><Empty icon={FileText} title="Procès-verbal pas encore disponible">La direction le publiera après la réunion.</Empty></div>;
    return (
      <div className="card">
        <div className="card-head"><h3>Procès-verbal</h3><button className="btn sm" onClick={() => nav(`/reunions/${r.id}/pv`)}><Printer size={15} />Imprimer ou télécharger</button></div>
        <div className="card-body" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{r.pv}</div>
      </div>
    );
  }
  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: "wrap", gap: 8 }}>
        <h3>Procès-verbal</h3>
        <span className={`badge ${r.pv_publie ? "green" : ""}`}>{r.pv_publie ? <><Eye size={12} />Visible par les participants</> : <><EyeOff size={12} />Brouillon : visible par la direction seulement</>}</span>
      </div>
      <div className="card-body stack" style={{ gap: 14 }}>
        <Field label="Secrétaire de séance" hint="La personne qui a pris les notes pendant la réunion."><Input value={sec} onChange={(e) => setSec(e.target.value)} placeholder="Nom et prénom" /></Field>
        <Field label="Compte rendu" hint="Ce qui a été dit et décidé, point par point. Les décisions à suivre s'ajoutent dans l'onglet « Décisions » : elles figurent aussi dans le PV imprimé.">
          <Textarea rows={14} value={pv} onChange={(e) => setPv(e.target.value)} placeholder="Rédigez le compte rendu de la réunion…" />
        </Field>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!pv && points(r.ordre_du_jour).length > 0 && <button className="btn" onClick={modele}><ListTodo size={16} />Partir de l'ordre du jour</button>}
          <button className="btn primary" onClick={() => enregistrer()} disabled={!modifie || busy}><Save size={16} />Enregistrer</button>
          {r.pv_publie
            ? <button className="btn" onClick={() => enregistrer({ pv_publie: false })} disabled={busy}><EyeOff size={16} />Retirer la publication</button>
            : <button className="btn" onClick={() => enregistrer({ pv_publie: true })} disabled={busy || !pv.trim()}><Eye size={16} />Publier aux participants</button>}
          <button className="btn" onClick={() => nav(`/reunions/${r.id}/pv`)} disabled={modifie}><Printer size={16} />Imprimer ou envoyer le PV</button>
        </div>
        {modifie && <p className="xs muted" style={{ margin: 0 }}>Enregistrez avant d'imprimer.</p>}
      </div>
    </div>
  );
}

function Decisions({ r, gere, onChange }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const supprimer = async () => {
    try { await api.del(`/reunion-actions/${del.id}`); toast("Décision supprimée"); onChange(); }
    catch (e) { toast(e.message, "error"); }
    setDel(null);
  };
  return (
    <div className="card">
      <div className="card-head"><h3>Décisions et suivi</h3>{gere && <button className="btn sm primary" onClick={() => setForm({})}><Plus size={15} />Ajouter une décision</button>}</div>
      {!r.actions.length ? <div className="card-body"><p className="muted small" style={{ margin: 0 }}>{gere ? "Notez chaque décision prise avec un responsable et une échéance : vous la retrouverez dans « Décisions à suivre » jusqu'à ce qu'elle soit faite." : "Aucune décision enregistrée."}</p></div> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Décision</th><th>Responsable</th><th>Échéance</th><th className="r">Avancement</th></tr></thead>
          <tbody>{r.actions.map((a) => <LigneDecision key={a.id} a={a} gere={gere} mesFiches={r.mes_fiches} onEdit={gere ? setForm : null} onDelete={gere ? setDel : null} />)}</tbody>
        </table></div>
      )}
      {form && <DecisionForm r={r} a={form.id ? form : null} onClose={() => setForm(null)} onSaved={onChange} />}
      {del && <Confirm danger title="Supprimer cette décision ?" confirmLabel="Supprimer" message={del.libelle} onConfirm={supprimer} onClose={() => setDel(null)} />}
    </div>
  );
}

function DecisionForm({ r, a, onClose, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState({ libelle: a?.libelle || "", responsable_id: a?.responsable_id || "", echeance: a?.echeance?.slice(0, 10) || "", statut: a?.statut || "a_faire", note: a?.note || "" });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const go = async () => {
    setError(null);
    try {
      const body = { ...v, responsable_id: v.responsable_id ? Number(v.responsable_id) : null, echeance: v.echeance || null };
      if (a) await api.put(`/reunion-actions/${a.id}`, body); else await api.post(`/reunions/${r.id}/actions`, body);
      toast(a ? "Décision modifiée" : "Décision ajoutée"); onSaved(); onClose();
    } catch (e) { setError(e); }
  };
  return (
    <Modal title={a ? "Modifier la décision" : "Nouvelle décision"} icon={<MIco I={ListTodo} />} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={go} disabled={!v.libelle.trim()}><Save size={16} />Enregistrer</button>
    </>}>
      <div className="stack" style={{ gap: 14 }}>
        <ErrorBox error={error} />
        <Field label="Décision" required><Textarea rows={3} value={v.libelle} onChange={set("libelle")} placeholder="Ex. Transmettre les notes de la composition avant le 15" /></Field>
        <div className="grid g2">
          <Field label="Responsable">
            <Select value={v.responsable_id} onChange={set("responsable_id")}>
              <option value="">— Personne —</option>
              {r.participants.map((p) => <option key={p.id} value={p.id}>{nomP(p)}</option>)}
            </Select>
          </Field>
          <Field label="Échéance"><Input type="date" value={v.echeance} onChange={set("echeance")} /></Field>
        </div>
        <Field label="Avancement"><Select value={v.statut} onChange={set("statut")}>{Object.entries(STATUTS_ACTION).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Note"><Input value={v.note} onChange={set("note")} placeholder="Précision, point d'étape…" /></Field>
      </div>
    </Modal>
  );
}

// ── Procès-verbal imprimable (A4), avec PDF et envoi WhatsApp ─────────────
export function PvImpression() {
  const { id } = useParams();
  const s = useSession();
  const nav = useNavigate();
  const { data: r, isLoading, error } = useQuery({ queryKey: ["reunion", id], queryFn: () => api.get(`/reunions/${id}`) });
  if (isLoading) return <Spinner />;
  if (error) return <div style={{ padding: 32 }}><ErrorBox error={error} /></div>;
  const etab = s.etablissement;
  const tenue = r.statut === "tenue";
  const presents = r.participants.filter((p) => p.presence === "present");
  const excuses = r.participants.filter((p) => p.presence === "excuse");
  const absents = r.participants.filter((p) => p.presence === "absent");
  const odj = points(r.ordre_du_jour);
  const h3 = { margin: "16px 0 6px", fontSize: 14, color: "#123f4a" };
  const liste = (l) => l.length ? l.map((p) => `${nomP(p)}${p.poste ? ` (${p.poste})` : ""}`).join(", ") : "—";
  return (
    <div className="print-page">
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>{tenue ? "Procès-verbal" : "Convocation"}</strong> — {r.titre} du {date(r.date_reunion)}</span>
        <Partager format="A4" nom={`${tenue ? "PV" : "Convocation"}-${r.titre}-${String(r.date_reunion).slice(0, 10)}`} message={`${tenue ? "Procès-verbal" : "Convocation"} — ${r.titre} du ${dateLongue(r.date_reunion)} — ${etab.nom}`} />
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      <div className="tickets">
        <article className="doc a4 etat">
          <EnTete etab={etab} />
          <h1 className="d-title">{tenue ? "Procès-verbal de réunion" : "Convocation à une réunion"}</h1>
          <p className="d-num">{r.titre}</p>
          <table className="b-table d-list"><tbody>
            <tr><td>Type</td><td><strong>{TYPES_REUNION[r.type]}</strong></td><td>Date</td><td><strong>{dateLongue(r.date_reunion)}</strong></td></tr>
            <tr><td>Horaire</td><td><strong>{horaire(r) || "—"}</strong></td><td>Lieu</td><td><strong>{r.lieu || "—"}</strong></td></tr>
            {tenue && <tr><td>Présents</td><td><strong>{presents.length} sur {r.participants.length}</strong></td><td>Secrétaire de séance</td><td><strong>{r.secretaire_seance || "—"}</strong></td></tr>}
          </tbody></table>

          {tenue ? <>
            <h3 style={h3}>Participants</h3>
            <p style={{ fontSize: 12, margin: "2px 0" }}><strong>Présents :</strong> {liste(presents)}</p>
            <p style={{ fontSize: 12, margin: "2px 0" }}><strong>Excusés :</strong> {liste(excuses)}</p>
            <p style={{ fontSize: 12, margin: "2px 0" }}><strong>Absents :</strong> {liste(absents)}</p>
          </> : <>
            <h3 style={h3}>Personnes convoquées</h3>
            <p style={{ fontSize: 12, margin: "2px 0" }}>{liste(r.participants)}</p>
          </>}

          <h3 style={h3}>Ordre du jour</h3>
          {odj.length ? <ol style={{ fontSize: 12, margin: 0, paddingLeft: 20 }}>{odj.map((x, i) => <li key={i}>{x}</li>)}</ol> : <p style={{ fontSize: 12 }}>—</p>}

          {tenue && <>
            <h3 style={h3}>Compte rendu</h3>
            <div style={{ fontSize: 12, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{r.pv || "—"}</div>
            {r.actions.length > 0 && <>
              <h3 style={h3}>Décisions et responsables</h3>
              <table className="b-table d-list"><thead><tr><th>N°</th><th>Décision</th><th>Responsable</th><th>Échéance</th></tr></thead>
                <tbody>{r.actions.map((a, i) => <tr key={a.id}><td>{i + 1}</td><td>{a.libelle}</td><td>{a.responsable || "—"}</td><td>{a.echeance ? date(a.echeance) : "—"}</td></tr>)}</tbody></table>
            </>}
          </>}
          {!tenue && <p style={{ fontSize: 12, marginTop: 16 }}>La présence de chacun est indispensable. En cas d'empêchement, merci de prévenir la direction.</p>}

          <div className="d-sign" style={{ display: "flex", justifyContent: "space-between", gap: 24 }}>
            {tenue && <div><p>Le/La secrétaire de séance</p><p className="d-sign-t">{r.secretaire_seance || ""}</p></div>}
            <div style={{ marginLeft: "auto" }}><p>Fait à {etab.ville || "Malika"}, le {dateLongue(today())}</p><p className="d-sign-t">La Direction</p><div className="d-sign-box">{etab.directeur}</div></div>
          </div>
        </article>
      </div>
    </div>
  );
}
