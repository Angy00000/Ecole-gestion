// Programme officiel et manuels (module « programme »).
// Direction : le programme de l'école par niveau (programme de départ + ce qu'elle ajoute depuis son guide pédagogique),
// la répartition des objectifs par mois pour chaque classe (visée par la direction), l'avancement d'après le cahier journal,
// et les manuels choisis par l'école. Enseignant : les objectifs du mois de sa classe.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookMarked, ListChecks, CalendarRange, BarChart3, Library, Plus, ClipboardPaste, Download, Pencil, Trash2, CheckCircle2, Stamp, Wand2, ShoppingBag } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { PageHead, Spinner, ErrorBox, Empty, Field, Input, Select, Textarea, Modal, Confirm, useToast } from "../components/ui";

const MOIS_NOMS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nomMois = (m) => (m ? `${MOIS_NOMS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : "");
export const moisCourant = () => new Date().toISOString().slice(0, 7);
const dateFr = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "");

export function useProgrammeInfo() {
  return useQuery({ queryKey: ["programme", "info"], queryFn: () => api.get("/programme/info"), staleTime: 60 * 60e3 });
}
export function useProgrammeClasse(classeId) {
  return useQuery({ queryKey: ["programme", "classe", classeId], queryFn: () => api.get("/programme/classe", { classe_id: classeId }), enabled: !!classeId });
}

// Objectifs rangés par activité, dans l'ordre du programme.
function parActivite(objectifs, activites) {
  const ordre = new Map((activites || []).map((a, i) => [a.code, i]));
  const g = new Map();
  for (const o of objectifs) {
    if (!g.has(o.activite)) g.set(o.activite, []);
    g.get(o.activite).push(o);
  }
  return [...g.entries()].sort((a, b) => (ordre.get(a[0]) ?? 99) - (ordre.get(b[0]) ?? 99));
}
const nomActivite = (info, code) => info?.activites?.find((a) => a.code === code)?.nom || code;

export default function Programme() {
  const s = useSession();
  const info = useProgrammeInfo();
  const [onglet, setOnglet] = useState("programme");
  if (info.isLoading) return <Spinner />;
  if (info.error) return <ErrorBox error={info.error} />;
  const pret = info.data.pret;
  const ONGLETS = [
    ["programme", "Programme", ListChecks],
    ["repartition", "Répartition par mois", CalendarRange],
    ["avancement", "Avancement", BarChart3],
    ["manuels", "Manuels", Library],
  ];
  if (s.espaceProf) {
    return (
      <>
        <PageHead title="Programme du mois" sub="Les objectifs du programme prévus pour votre classe, et ceux déjà faits d'après votre cahier journal" />
        {pret ? <ProgrammeEnseignant info={info.data} /> : <PasPret />}
      </>
    );
  }
  return (
    <>
      <PageHead title="Programme officiel et manuels" sub="Le programme de chaque niveau, sa répartition par mois, l'avancement des classes et les manuels de l'école">
        <span className="badge"><BookMarked size={14} /> Curriculum de l'Éducation de Base</span>
      </PageHead>
      {!pret ? <PasPret /> : (
        <>
          <div className="tabs" role="tablist">
            {ONGLETS.map(([k, l, I]) => <button key={k} role="tab" className={onglet === k ? "on" : ""} onClick={() => setOnglet(k)}><I size={16} />{l}</button>)}
          </div>
          {onglet === "programme" && <OngletProgramme info={info.data} />}
          {onglet === "repartition" && <OngletRepartition info={info.data} />}
          {onglet === "avancement" && <OngletAvancement />}
          {onglet === "manuels" && <OngletManuels info={info.data} />}
        </>
      )}
    </>
  );
}

// Activation une fois par la direction : quelques tables nouvelles et vides, rien n'est modifié ni effacé.
function PasPret() {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const peutActiver = s.peut("etablissement.ecrire") && !s.lectureSeule && !s.espaceProf;
  const activer = async () => {
    setBusy(true);
    try {
      await api.post("/programme/activer", {});
      await qc.invalidateQueries({ queryKey: ["programme"] });
      toast("Programme officiel activé");
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <div className="card" style={{ maxWidth: 640 }}>
      <p style={{ marginTop: 0 }}>Le programme officiel et les manuels sont à activer une fois par la direction. Rien n'est effacé : quelques tableaux vides sont ajoutés à la base de l'école.</p>
      {peutActiver
        ? <button className="btn primary" disabled={busy} onClick={activer}><BookMarked size={16} /> Activer le programme officiel</button>
        : <div className="small muted">Il faut d'abord que la direction l'active.</div>}
    </div>
  );
}

function Niveaux({ niveaux, value, onChange }) {
  return <div className="seg" role="radiogroup" aria-label="Niveau" style={{ flexWrap: "wrap" }}>{niveaux.map((n) => <button key={n} type="button" className={n === value ? "on" : ""} onClick={() => onChange(n)}>{n}</button>)}</div>;
}

// ── Programme d'un niveau ──
function OngletProgramme({ info }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const [niveau, setNiveau] = useState("CI");
  const [edit, setEdit] = useState(null);
  const [liste, setListe] = useState(false);
  const [suppr, setSuppr] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["programme", "objectifs", niveau], queryFn: () => api.get("/programme/objectifs", { niveau }) });
  const ecrit = (s.peut("etablissement.ecrire") || s.peut("classes.ecrire")) && !s.lectureSeule;
  const rafraichir = () => qc.invalidateQueries({ queryKey: ["programme"] });
  const charger = async () => {
    setBusy(true);
    try {
      const r = await api.post("/programme/charger", { niveau });
      toast(r.ajoutes ? `${r.ajoutes} objectif${r.ajoutes > 1 ? "s" : ""} ajouté${r.ajoutes > 1 ? "s" : ""}` : "Le programme de départ est déjà chargé");
      rafraichir();
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const supprimer = async () => {
    setBusy(true);
    try { await api.del(`/programme/objectifs/${suppr.id}`); toast("Objectif supprimé"); setSuppr(null); rafraichir(); }
    catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const d = q.data;
  const groupes = useMemo(() => parActivite(d?.objectifs || [], info.activites), [d, info.activites]);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <Niveaux niveaux={info.niveaux} value={niveau} onChange={setNiveau} />
      <p className="small muted" style={{ margin: 0 }}>
        Le programme de départ reprend les guides pédagogiques du ministère (CEB) là où nous avons pu les lire. Complétez-le avec le guide de l'école : chaque école garde son propre programme, et rien n'est imposé.
      </p>
      {ecrit && (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {d?.base_disponible > 0 && <button className="btn primary" disabled={busy} onClick={charger}><Download size={16} />Charger le programme de départ du {niveau}</button>}
          <button className="btn" onClick={() => setEdit({ niveau, activite: "", palier: "", intitule: "", contenus: "", seances: "" })}><Plus size={16} />Ajouter un objectif</button>
          <button className="btn" onClick={() => setListe(true)}><ClipboardPaste size={16} />Coller une liste du guide</button>
        </div>
      )}
      {d && !d.base_disponible && <div className="alert">Pas encore de programme de départ pour le {niveau} : ajoutez les objectifs depuis le guide pédagogique de l'école (« Coller une liste du guide » va plus vite).</div>}
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !d.objectifs.length
        ? <Empty icon={ListChecks} title={`Le programme du ${niveau} est vide`}>{d.base_disponible ? "Chargez le programme de départ, puis ajustez-le." : "Ajoutez les objectifs de votre guide pédagogique."}</Empty>
        : groupes.map(([act, objs]) => (
          <div className="card" key={act}>
            <div className="card-head"><h3>{nomActivite(info, act)}</h3><span className="badge">{objs.length} objectif{objs.length > 1 ? "s" : ""}</span></div>
            <div className="table-wrap"><table className="table"><tbody>
              {objs.map((o) => (
                <tr key={o.id} style={o.actif ? undefined : { opacity: 0.5 }}>
                  <td className="nw small muted" style={{ width: 80 }}>{o.palier ? `Palier ${o.palier}` : ""}</td>
                  <td><strong>{o.intitule}</strong>{o.contenus && <div className="small muted">{o.contenus}</div>}</td>
                  <td className="nw small muted" style={{ width: 90 }}>{o.seances ? `${o.seances} séance${o.seances > 1 ? "s" : ""}` : ""}</td>
                  {ecrit && <td className="nw" style={{ width: 80 }}>
                    <button className="icon-btn" aria-label="Modifier" onClick={() => setEdit(o)}><Pencil size={15} /></button>
                    <button className="icon-btn" aria-label="Supprimer" onClick={() => setSuppr(o)}><Trash2 size={15} /></button>
                  </td>}
                </tr>
              ))}
            </tbody></table></div>
          </div>
        ))}
      {edit && <ObjectifModal info={info} niveau={niveau} objectif={edit} onClose={() => setEdit(null)} onDone={rafraichir} />}
      {liste && <ListeModal info={info} niveau={niveau} onClose={() => setListe(false)} onDone={rafraichir} />}
      {suppr && <Confirm danger title="Supprimer cet objectif ?" busy={busy} confirmLabel="Supprimer"
        message={`« ${suppr.intitule} » sort du programme et des répartitions.${suppr.utilise ? ` Les ${suppr.utilise} cahier${suppr.utilise > 1 ? "s" : ""} journal déjà rempli${suppr.utilise > 1 ? "s" : ""} gardent leur texte.` : ""}`}
        onConfirm={supprimer} onClose={() => setSuppr(null)} />}
    </div>
  );
}

function ChoixActivite({ info, niveau, value, onChange }) {
  const acts = info.activites.filter((a) => !a.niveaux || a.niveaux.includes(niveau));
  const domaines = [...new Set(acts.map((a) => a.domaine))];
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} required>
      <option value="">Choisir…</option>
      {domaines.map((dm) => <optgroup key={dm} label={dm}>{acts.filter((a) => a.domaine === dm).map((a) => <option key={a.code} value={a.code}>{a.nom}</option>)}</optgroup>)}
    </Select>
  );
}

function ObjectifModal({ info, niveau, objectif, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ ...objectif, palier: objectif.palier ?? "", seances: objectif.seances ?? "", contenus: objectif.contenus ?? "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const garder = async () => {
    setBusy(true);
    try {
      const corps = { activite: f.activite, palier: f.palier, intitule: f.intitule, contenus: f.contenus, seances: f.seances };
      if (objectif.id) await api.put(`/programme/objectifs/${objectif.id}`, corps);
      else await api.post("/programme/objectifs", { ...corps, niveau });
      toast("Enregistré"); onDone(); onClose();
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <Modal title={objectif.id ? "Modifier l'objectif" : `Nouvel objectif · ${niveau}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn primary" disabled={busy || !f.activite || !f.intitule?.trim()} onClick={garder}>Enregistrer</button></>}>
      <div className="stack" style={{ gap: 12 }}>
        <Field label="Activité" required><ChoixActivite info={info} niveau={niveau} value={f.activite} onChange={set("activite")} /></Field>
        <Field label="Objectif" required><Textarea rows={2} value={f.intitule} onChange={set("intitule")} placeholder="Ce que l'élève doit savoir faire" /></Field>
        <Field label="Contenus" hint="Notions, sons, exemples (facultatif)"><Textarea rows={2} value={f.contenus} onChange={set("contenus")} /></Field>
        <div className="row" style={{ gap: 12 }}>
          <Field label="Palier"><Input type="number" min="1" max="12" value={f.palier} onChange={set("palier")} /></Field>
          <Field label="Séances prévues"><Input type="number" min="1" max="60" value={f.seances} onChange={set("seances")} /></Field>
        </div>
      </div>
    </Modal>
  );
}

function ListeModal({ info, niveau, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ activite: "", palier: "", seances: "", texte: "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const n = f.texte.split(/\r?\n/).filter((l) => l.trim().length >= 3).length;
  const garder = async () => {
    setBusy(true);
    try {
      const r = await api.post("/programme/objectifs/lot", { ...f, niveau });
      toast(`${r.ajoutes} objectif${r.ajoutes > 1 ? "s" : ""} ajouté${r.ajoutes > 1 ? "s" : ""}`); onDone(); onClose();
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <Modal title={`Coller une liste du guide · ${niveau}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn primary" disabled={busy || !f.activite || !n} onClick={garder}>Ajouter {n || ""} objectif{n > 1 ? "s" : ""}</button></>}>
      <div className="stack" style={{ gap: 12 }}>
        <Field label="Activité" required><ChoixActivite info={info} niveau={niveau} value={f.activite} onChange={set("activite")} /></Field>
        <div className="row" style={{ gap: 12 }}>
          <Field label="Palier"><Input type="number" min="1" max="12" value={f.palier} onChange={set("palier")} /></Field>
          <Field label="Séances par objectif"><Input type="number" min="1" max="60" value={f.seances} onChange={set("seances")} /></Field>
        </div>
        <Field label="Objectifs" hint="Un objectif par ligne ; les puces et numéros sont retirés"><Textarea rows={8} value={f.texte} onChange={set("texte")} /></Field>
      </div>
    </Modal>
  );
}

// ── Répartition par mois d'une classe ──
function useClassesAnnee() {
  const s = useSession();
  return useQuery({ queryKey: ["classes", s.annee?.id], queryFn: () => api.get("/classes", { annee_id: s.annee?.id }) });
}
function ChoixClasse({ classes, value, onChange }) {
  return <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>{classes.map((c) => <button key={c.id} type="button" className={`btn sm${value === c.id ? " primary" : ""}`} onClick={() => onChange(c.id)}>{c.nom}</button>)}</div>;
}

function OngletRepartition({ info }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const cq = useClassesAnnee();
  const [cid, setCid] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refaire, setRefaire] = useState(false);
  const classe = cq.data?.find((c) => c.id === cid) || cq.data?.[0];
  const q = useProgrammeClasse(classe?.id);
  const ecrit = (s.peut("etablissement.ecrire") || s.peut("classes.ecrire")) && !s.lectureSeule;
  const vise = s.peut("etablissement.ecrire") && !s.lectureSeule;
  const rafraichir = () => qc.invalidateQueries({ queryKey: ["programme"] });
  const auto = async (tout) => {
    setBusy(true);
    try { const r = await api.post("/programme/repartition/auto", { classe_id: classe.id, tout }); toast(r.places ? `${r.places} objectif${r.places > 1 ? "s" : ""} placé${r.places > 1 ? "s" : ""}` : "Tout est déjà placé"); setRefaire(false); rafraichir(); }
    catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const deplacer = async (o, mois) => {
    try { await api.put("/programme/repartition", { classe_id: classe.id, objectif_id: o.id, mois: mois || null }); rafraichir(); }
    catch (e) { toast(e.message, "error"); }
  };
  const viser = async (mois, retirer) => {
    try { await api.post("/programme/repartition/visa", { classe_id: classe.id, mois, retirer }); toast(retirer ? "Visa retiré" : "Mois visé"); rafraichir(); }
    catch (e) { toast(e.message, "error"); }
  };
  if (cq.isLoading) return <Spinner />;
  if (cq.error) return <ErrorBox error={cq.error} />;
  if (!cq.data?.length) return <Empty icon={CalendarRange} title="Aucune classe cette année">Créez les classes de l'année pour répartir le programme.</Empty>;
  const d = q.data;
  const nonPlaces = (d?.objectifs || []).filter((o) => !o.mois);
  return (
    <div className="stack" style={{ gap: 14 }}>
      <ChoixClasse classes={cq.data} value={classe?.id} onChange={setCid} />
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : d.sans_niveau
        ? <div className="alert">Cette classe n'a pas de niveau PLANETE (CI à CM2) : choisissez-le dans PLANETE → Classes.</div>
        : !d.objectifs.length ? <Empty icon={ListChecks} title={`Le programme du ${d.classe.niveau} est vide`}>Chargez ou ajoutez les objectifs dans l'onglet Programme.</Empty>
          : (
            <>
              {ecrit && (
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  {nonPlaces.length > 0 && <button className="btn primary" disabled={busy} onClick={() => auto(false)}><Wand2 size={16} />Répartir les {nonPlaces.length} objectifs non placés</button>}
                  <button className="btn" disabled={busy} onClick={() => setRefaire(true)}>Tout répartir à nouveau</button>
                </div>
              )}
              <p className="small muted" style={{ margin: 0 }}>Chaque activité avance à son rythme, d'après le nombre de séances prévues. Déplacez un objectif en changeant son mois ; la direction vise chaque mois.</p>
              {d.mois.map((m) => {
                const objs = d.objectifs.filter((o) => o.mois === m);
                const v = d.visas?.[m];
                return (
                  <div className="card" key={m}>
                    <div className="card-head">
                      <h3 style={{ textTransform: "capitalize" }}>{nomMois(m)}</h3>
                      <span className="badge">{objs.filter((o) => o.fois > 0).length} / {objs.length} fait{objs.length > 1 ? "s" : ""}</span>
                      {v ? <span className="badge green"><Stamp size={13} /> Visé le {dateFr(v.le)}</span> : null}
                      {vise && objs.length > 0 && <button className="btn sm" onClick={() => viser(m, !!v)}>{v ? "Retirer le visa" : "Viser le mois"}</button>}
                    </div>
                    {objs.length ? <LignesObjectifs info={info} objs={objs} mois={d.mois} ecrit={ecrit} onMove={deplacer} /> : <div className="card-body small muted">Rien de prévu ce mois.</div>}
                  </div>
                );
              })}
              {nonPlaces.length > 0 && (
                <div className="card">
                  <div className="card-head"><h3>Pas encore placés</h3><span className="badge coral">{nonPlaces.length}</span></div>
                  <LignesObjectifs info={info} objs={nonPlaces} mois={d.mois} ecrit={ecrit} onMove={deplacer} />
                </div>
              )}
            </>
          )}
      {refaire && <Confirm title="Tout répartir à nouveau ?" busy={busy} confirmLabel="Répartir"
        message="Les mois déjà choisis pour cette classe sont remplacés par une nouvelle répartition. Les cahiers journaux ne changent pas, et les visas restent dans le journal."
        onConfirm={() => auto(true)} onClose={() => setRefaire(false)} />}
    </div>
  );
}

function LignesObjectifs({ info, objs, mois, ecrit, onMove }) {
  return (
    <div className="table-wrap"><table className="table"><tbody>
      {objs.map((o) => (
        <tr key={o.id}>
          <td className="nw small muted" style={{ width: 170 }}>{nomActivite(info, o.activite)}</td>
          <td>{o.intitule}{o.fois > 0 && <div className="xs" style={{ color: "var(--green)" }}><CheckCircle2 size={12} /> Fait {o.fois > 1 ? `${o.fois} fois` : ""}{o.dernier ? `, dernière fois le ${dateFr(o.dernier)}` : ""}</div>}</td>
          <td className="nw" style={{ width: 170 }}>
            {ecrit
              ? <Select value={o.mois || ""} onChange={(e) => onMove(o, e.target.value)} aria-label="Mois">
                <option value="">Non placé</option>
                {mois.map((m) => <option key={m} value={m}>{nomMois(m)}</option>)}
              </Select>
              : <span className="small muted">{o.mois ? nomMois(o.mois) : "Non placé"}</span>}
          </td>
        </tr>
      ))}
    </tbody></table></div>
  );
}

// ── Avancement des classes ──
function OngletAvancement() {
  const s = useSession();
  const q = useQuery({ queryKey: ["programme", "avancement", s.annee?.id], queryFn: () => api.get("/programme/avancement", { annee_id: s.annee?.id }) });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const lignes = q.data.classes.filter((c) => c.niveau && c.programme > 0);
  if (!lignes.length) return <Empty icon={BarChart3} title="Pas encore d'avancement à montrer">Chargez le programme d'un niveau, répartissez-le, puis les enseignants choisissent l'objectif du jour dans leur cahier journal.</Empty>;
  return (
    <div className="card">
      <div className="card-head"><h3>Avancement au mois de {nomMois(q.data.mois)}</h3></div>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>Classe</th><th>Niveau</th><th>Objectifs du programme</th><th>Prévus à ce jour</th><th>Faits</th><th>Retard</th><th>Dernier objectif fait</th></tr></thead>
        <tbody>{lignes.map((c) => {
          const retard = Math.max(0, c.prevus - c.faits);
          return (
            <tr key={c.id}>
              <td><strong>{c.nom}</strong></td><td>{c.niveau}</td><td>{c.programme}{c.repartis < c.programme ? <span className="xs muted"> ({c.programme - c.repartis} non placés)</span> : null}</td>
              <td>{c.prevus}</td><td>{c.faits}</td>
              <td>{retard ? <span className="badge coral">{retard}</span> : <span className="badge green">À jour</span>}</td>
              <td className="small muted">{dateFr(c.dernier) || "—"}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
    </div>
  );
}

// ── Manuels de l'école ──
function OngletManuels({ info }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const [niveau, setNiveau] = useState("CI");
  const [edit, setEdit] = useState(null);
  const [suppr, setSuppr] = useState(null);
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["programme", "manuels"], queryFn: () => api.get("/programme/manuels") });
  const ecrit = (s.peut("etablissement.ecrire") || s.peut("classes.ecrire")) && !s.lectureSeule;
  const rafraichir = () => qc.invalidateQueries({ queryKey: ["programme", "manuels"] });
  const liste = (q.data || []).filter((m) => m.niveau === niveau);
  const disc = (c) => info.disciplines.find((x) => x.code === c)?.nom || c;
  const basculer = async (m) => {
    try { await api.put(`/programme/manuels/${m.id}`, { a_fournir: !m.a_fournir }); rafraichir(); } catch (e) { toast(e.message, "error"); }
  };
  const versFournitures = async () => {
    setBusy(true);
    try {
      const r = await api.post("/programme/manuels/fournitures", { niveau, annee_id: s.annee?.id });
      toast(r.ajoutes ? `${r.ajoutes} ligne${r.ajoutes > 1 ? "s" : ""} ajoutée${r.ajoutes > 1 ? "s" : ""} sur ${r.classes} liste${r.classes > 1 ? "s" : ""} de fournitures` : "Les listes de fournitures ont déjà ces manuels (ou aucune classe de ce niveau)");
      qc.invalidateQueries({ queryKey: ["fournitures-classes"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const supprimer = async () => {
    setBusy(true);
    try { await api.del(`/programme/manuels/${suppr.id}`); setSuppr(null); rafraichir(); toast("Manuel retiré"); } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <div className="stack" style={{ gap: 14 }}>
      <Niveaux niveaux={info.niveaux} value={niveau} onChange={setNiveau} />
      <div className="alert" style={{ alignItems: "flex-start" }}>
        <Library size={18} />
        <span className="small">Depuis la circulaire du 21 octobre 2025, les écoles privées utilisent seulement les manuels homologués, comme le public. La liste officielle s'obtient auprès de l'IEF. Depuis novembre 2026, une liste de fournitures ne peut pas exiger une année d'édition précise : Easy School met seulement le titre et l'éditeur.</span>
      </div>
      {ecrit && (
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="btn primary" onClick={() => setEdit({ niveau, discipline: "", titre: "", editeur: "", edition: "", isbn: "", note: "", a_fournir: true })}><Plus size={16} />Ajouter un manuel</button>
          {liste.some((m) => m.a_fournir) && <button className="btn" disabled={busy} onClick={versFournitures}><ShoppingBag size={16} />Mettre sur les listes de fournitures du {niveau}</button>}
        </div>
      )}
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !liste.length
        ? <Empty icon={Library} title={`Aucun manuel choisi pour le ${niveau}`}>Ajoutez les manuels que l'école utilise dans chaque discipline.</Empty>
        : (
          <div className="card"><div className="table-wrap"><table className="table">
            <thead><tr><th>Discipline</th><th>Manuel</th><th>Éditeur</th><th>À fournir</th>{ecrit && <th />}</tr></thead>
            <tbody>{liste.map((m) => (
              <tr key={m.id}>
                <td className="small">{disc(m.discipline)}</td>
                <td><strong>{m.titre}</strong>{(m.edition || m.note) && <div className="xs muted">{[m.edition, m.note].filter(Boolean).join(" · ")}</div>}</td>
                <td className="small">{m.editeur || "—"}</td>
                <td>{ecrit ? <input type="checkbox" checked={m.a_fournir} onChange={() => basculer(m)} aria-label="À mettre sur la liste de fournitures" /> : m.a_fournir ? "Oui" : "Non"}</td>
                {ecrit && <td className="nw">
                  <button className="icon-btn" aria-label="Modifier" onClick={() => setEdit(m)}><Pencil size={15} /></button>
                  <button className="icon-btn" aria-label="Retirer" onClick={() => setSuppr(m)}><Trash2 size={15} /></button>
                </td>}
              </tr>
            ))}</tbody>
          </table></div></div>
        )}
      {edit && <ManuelModal info={info} niveau={niveau} manuel={edit} onClose={() => setEdit(null)} onDone={rafraichir} />}
      {suppr && <Confirm danger title="Retirer ce manuel ?" busy={busy} confirmLabel="Retirer" message={`« ${suppr.titre} » sort de la liste des manuels du ${suppr.niveau}. Les listes de fournitures déjà faites ne changent pas.`} onConfirm={supprimer} onClose={() => setSuppr(null)} />}
    </div>
  );
}

function ManuelModal({ info, niveau, manuel, onClose, onDone }) {
  const toast = useToast();
  const [f, setF] = useState({ ...manuel, editeur: manuel.editeur || "", edition: manuel.edition || "", isbn: manuel.isbn || "", note: manuel.note || "" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const suggestions = info.catalogue.filter((c) => c.niveau === niveau && (!f.discipline || c.discipline === f.discipline));
  const prendre = (i) => { const c = suggestions[Number(i)]; if (c) setF((x) => ({ ...x, discipline: c.discipline, titre: c.titre, editeur: c.editeur })); };
  const garder = async () => {
    setBusy(true);
    try {
      const corps = { discipline: f.discipline, titre: f.titre, editeur: f.editeur, edition: f.edition, isbn: f.isbn, note: f.note, a_fournir: f.a_fournir };
      if (manuel.id) await api.put(`/programme/manuels/${manuel.id}`, corps);
      else await api.post("/programme/manuels", { ...corps, niveau });
      toast("Enregistré"); onDone(); onClose();
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <Modal title={manuel.id ? "Modifier le manuel" : `Nouveau manuel · ${niveau}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn primary" disabled={busy || !f.discipline || !f.titre?.trim()} onClick={garder}>Enregistrer</button></>}>
      <div className="stack" style={{ gap: 12 }}>
        {!manuel.id && suggestions.length > 0 && (
          <Field label="Manuels repérés chez les éditeurs" hint="Vérifiez auprès de l'IEF qu'il est agréé">
            <Select value="" onChange={(e) => prendre(e.target.value)}>
              <option value="">Choisir pour remplir…</option>
              {suggestions.map((c, i) => <option key={i} value={i}>{c.titre} · {c.editeur}</option>)}
            </Select>
          </Field>
        )}
        <Field label="Discipline" required>
          <Select value={f.discipline} onChange={set("discipline")}><option value="">Choisir…</option>{info.disciplines.map((d) => <option key={d.code} value={d.code}>{d.nom}</option>)}</Select>
        </Field>
        <Field label="Titre" required><Input value={f.titre} onChange={set("titre")} /></Field>
        <div className="row" style={{ gap: 12 }}>
          <Field label="Éditeur"><Input value={f.editeur} onChange={set("editeur")} /></Field>
          <Field label="Édition" hint="Pour l'école seulement, pas sur la liste"><Input value={f.edition} onChange={set("edition")} /></Field>
        </div>
        <Field label="Note"><Input value={f.note} onChange={set("note")} placeholder="Ex. livre de l'élève et cahier d'activités" /></Field>
        <label className="row small" style={{ gap: 8, alignItems: "center" }}><input type="checkbox" checked={f.a_fournir} onChange={set("a_fournir")} />À mettre sur la liste de fournitures</label>
      </div>
    </Modal>
  );
}

// ── Espace enseignant : objectifs du mois de sa classe ──
function ProgrammeEnseignant({ info }) {
  const s = useSession();
  const cq = useQuery({ queryKey: ["classes", s.annee?.id], queryFn: () => api.get("/classes", { annee_id: s.annee?.id }) });
  const [cid, setCid] = useState(null);
  const [mois, setMois] = useState(moisCourant());
  const classe = cq.data?.find((c) => c.id === cid) || cq.data?.[0];
  const q = useProgrammeClasse(classe?.id);
  if (cq.isLoading) return <Spinner />;
  if (cq.error) return <ErrorBox error={cq.error} />;
  if (!classe) return <Empty icon={ListChecks} title="Aucune classe ne vous est encore attribuée">Demandez à la direction de vous attribuer votre classe.</Empty>;
  const d = q.data;
  const objs = (d?.objectifs || []).filter((o) => o.mois === mois);
  const v = d?.visas?.[mois];
  return (
    <div className="stack" style={{ gap: 14 }}>
      {cq.data.length > 1 && <ChoixClasse classes={cq.data} value={classe.id} onChange={setCid} />}
      {d && d.mois.length > 0 && (
        <Select value={mois} onChange={(e) => setMois(e.target.value)} aria-label="Mois" style={{ maxWidth: 240 }}>
          {d.mois.map((m) => <option key={m} value={m}>{nomMois(m)}</option>)}
        </Select>
      )}
      {v && <div className="alert" style={{ alignItems: "center" }}><Stamp size={18} /><span>Répartition du mois visée par la direction{v.par ? ` (${v.par})` : ""} le {dateFr(v.le)}.</span></div>}
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : d.sans_niveau
        ? <div className="alert">Votre classe n'a pas encore de niveau (CI à CM2) : la direction le choisit.</div>
        : !objs.length ? <Empty icon={CalendarRange} title={`Rien de prévu en ${nomMois(mois)}`}>La direction répartit le programme de la classe par mois.</Empty>
          : parActivite(objs, info.activites).map(([act, liste]) => (
            <div className="card" key={act}>
              <div className="card-head"><h3>{nomActivite(info, act)}</h3><span className="badge">{liste.filter((o) => o.fois > 0).length} / {liste.length}</span></div>
              <div className="card-body stack" style={{ gap: 8 }}>
                {liste.map((o) => (
                  <div key={o.id} className="row" style={{ gap: 8, alignItems: "flex-start" }}>
                    {o.fois > 0 ? <CheckCircle2 size={16} style={{ color: "var(--green)", flexShrink: 0, marginTop: 2 }} /> : <span style={{ width: 16, flexShrink: 0 }} />}
                    <div><div className="small"><strong>{o.intitule}</strong></div>{o.contenus && <div className="xs muted">{o.contenus}</div>}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
      <p className="small muted" style={{ margin: 0 }}>Un objectif est coché dès que vous le choisissez pour un créneau dans votre cahier journal.</p>
    </div>
  );
}

// ── Choix de l'objectif du jour (cahier journal) ──
// Les objectifs du mois de la classe d'abord (ceux de l'activité du créneau en tête), puis le reste du programme.
export function ChoixObjectif({ programme, mois, activites, value, onChange, disabled }) {
  if (!programme?.objectifs?.length) return null;
  const objs = programme.objectifs;
  const cible = new Set(activites || []);
  const duMois = objs.filter((o) => o.mois === mois);
  const tete = duMois.filter((o) => cible.has(o.activite));
  const autresMois = duMois.filter((o) => !cible.has(o.activite));
  const reste = objs.filter((o) => o.mois !== mois && (!cible.size || cible.has(o.activite)));
  const lib = (o) => `${o.fois > 0 ? "✓ " : ""}${o.intitule}`.slice(0, 110);
  return (
    <Select value={value || ""} disabled={disabled} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)} aria-label="Objectif du programme" style={{ marginTop: 4 }}>
      <option value="">Objectif du programme…</option>
      {tete.length > 0 && <optgroup label="Prévus ce mois pour cette activité">{tete.map((o) => <option key={o.id} value={o.id}>{lib(o)}</option>)}</optgroup>}
      {autresMois.length > 0 && <optgroup label="Autres objectifs du mois">{autresMois.map((o) => <option key={o.id} value={o.id}>{lib(o)}</option>)}</optgroup>}
      {reste.length > 0 && <optgroup label="Reste du programme">{reste.map((o) => <option key={o.id} value={o.id}>{lib(o)}</option>)}</optgroup>}
    </Select>
  );
}
