// PLANETE : emploi du temps, cahier journal (appel et visa du directeur), compositions et remédiation,
// sur le modèle des écrans de PLANETE. Tout part de ce que l'école saisit déjà dans le logiciel.
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, CalendarDays, Save, Stamp, BookOpen } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Spinner, ErrorBox, Empty, Select, Textarea, useToast } from "../components/ui";
import { telecharger } from "../lib/planete";
import { fichierSuivi, fichierBulletins, fichierNotesPlanete, ETATS_CAHIER, ETATS_COMPO } from "../lib/planeteSuivi";
import { TRIMESTRES } from "../lib/format";

// Différences entre logiciels : page « Cahier de textes » et activation par la direction.
const LIEN_CAHIER = null;
const ACTIVER_ICI = true;

const ROUGE = "var(--coral)";
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
const LETTRES = ["L", "M", "M", "J", "V"];
const iso = (d) => d.toISOString().slice(0, 10);
export const aujourdhui = () => iso(new Date());
export const dateFr = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");
const decale = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
export const lundiDe = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return iso(x); };
const moisCourt = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

function Kpi({ tone, label, value, sub }) {
  return (
    <div className="card" style={{ padding: 14, borderLeft: `4px solid ${tone ? `var(--${tone})` : "var(--line)"}` }}>
      <div style={{ fontSize: 24, fontWeight: 800, color: tone ? `var(--${tone})` : undefined }}>{value}</div>
      <div className="small muted">{label}</div>
      {sub && <div className="xs muted">{sub}</div>}
    </div>
  );
}
const Barre = ({ pct, tone = "teal" }) => (
  <div style={{ height: 8, borderRadius: 6, background: "var(--surface-2)", overflow: "hidden", minWidth: 90 }}>
    <div style={{ width: `${Math.min(100, pct || 0)}%`, height: "100%", background: `var(--${tone})` }} />
  </div>
);

// Mise à jour nécessaire avant le cahier journal par créneau et la remédiation.
function AActiver({ quoi }) {
  const s = useSession(), qc = useQueryClient(), toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await api.post("/planete/activer"); toast(`${quoi} activé`); qc.invalidateQueries({ queryKey: ["planete"] }); }
    catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <div className="alert" style={{ fontSize: 15, alignItems: "center" }}>
      <AlertTriangle size={20} />
      <span style={{ flex: 1 }}>{ACTIVER_ICI
        ? (s.peut("etablissement.ecrire") ? `${quoi} est à activer une fois (un clic, rien n'est effacé).` : `${quoi} est à activer une fois par la direction.`)
        : `${quoi} arrive avec la mise à jour de l'école : Angy Company la fait depuis sa console, en quelques secondes.`}</span>
      {ACTIVER_ICI && s.peut("etablissement.ecrire") && <button className="btn sm primary" onClick={go} disabled={busy}>{busy ? "Activation…" : "Activer"}</button>}
    </div>
  );
}

export function Semaine({ lundi, onChange }) {
  return (
    <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <div className="seg">
        <button type="button" aria-label="Semaine précédente" onClick={() => onChange(decale(lundi, -7))}><ChevronLeft size={16} /></button>
        <button type="button" className="on" style={{ cursor: "default" }}><CalendarDays size={15} style={{ verticalAlign: -3 }} /> Du {moisCourt(lundi)} au {moisCourt(decale(lundi, 4))}</button>
        <button type="button" aria-label="Semaine suivante" onClick={() => onChange(decale(lundi, 7))}><ChevronRight size={16} /></button>
      </div>
      <button className="btn sm" onClick={() => onChange(lundiDe(aujourdhui()))}>Aujourd'hui</button>
    </div>
  );
}

const useSuivi = (cycle, lundi) => useQuery({ queryKey: ["planete", "suivi", cycle, lundi], queryFn: () => api.get("/planete/suivi", { cycle, semaine: lundi }) });

// ── Emploi du temps (grille par demi-heure, comme PLANETE) ──────────────────
const COULEURS = ["#c0392b", "#2e8b3a", "#2c4fd6", "#6a1b9a", "#00897b", "#ad1457", "#e65100", "#37474f", "#5d4037", "#1565c0"];
const couleur = (t) => { let h = 0; for (const ch of String(t || "")) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COULEURS[h % COULEURS.length]; };
const mn = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + (m || 0); };
const hm = (x) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;

function GrilleEmploi({ creneaux }) {
  if (!creneaux.length) return null;
  const debut = Math.floor(Math.min(...creneaux.map((c) => mn(c.heure_debut))) / 30) * 30;
  const fin = Math.ceil(Math.max(...creneaux.map((c) => mn(c.heure_fin))) / 30) * 30;
  const pas = 30, h = 34;
  const lignes = []; for (let t = debut; t < fin; t += pas) lignes.push(t);
  return (
    <div className="table-wrap" style={{ overflowX: "auto" }}>
      <div style={{ display: "grid", gridTemplateColumns: "64px repeat(5, minmax(130px, 1fr))", minWidth: 720, position: "relative" }}>
        <div />{JOURS.map((j) => <div key={j} style={{ fontWeight: 700, textAlign: "center", padding: 6 }}>{j}</div>)}
        <div style={{ position: "relative", height: lignes.length * h }}>
          {lignes.map((t, i) => <div key={t} className="xs muted" style={{ position: "absolute", top: i * h, right: 8 }}>{hm(t)}</div>)}
        </div>
        {[1, 2, 3, 4, 5].map((j) => (
          <div key={j} style={{ position: "relative", height: lignes.length * h, borderLeft: "1px solid var(--line)", background: `repeating-linear-gradient(to bottom, transparent 0 ${h - 1}px, var(--line) ${h - 1}px ${h}px)` }}>
            {creneaux.filter((c) => c.jour === j).map((c) => {
              const top = ((mn(c.heure_debut) - debut) / pas) * h, haut = ((mn(c.heure_fin) - mn(c.heure_debut)) / pas) * h;
              return (
                <div key={c.id} title={`${c.activite} · ${c.heure_debut} - ${c.heure_fin}`} style={{ position: "absolute", top: top + 1, left: 2, right: 2, height: haut - 2, borderRadius: 8, background: couleur(c.activite), color: "#fff", padding: "3px 6px", overflow: "hidden", fontSize: 12, lineHeight: 1.25 }}>
                  <div style={{ fontWeight: 700, opacity: 0.9 }}>{c.heure_debut} - {c.heure_fin} · {mn(c.heure_fin) - mn(c.heure_debut)} min</div>
                  <div>{c.activite}</div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmploiPl({ cycle }) {
  const lundi = lundiDe(aujourdhui());
  const sq = useSuivi(cycle, lundi);
  const [cid, setCid] = useState(null);
  const lignes = sq.data?.lignes || [];
  const sel = cid || lignes.find((l) => l.prevues)?.id || lignes[0]?.id;
  const q = useQuery({ queryKey: ["planete", "cahier", sel, lundi], queryFn: () => api.get("/planete/cahier", { classe_id: sel, semaine: lundi }), enabled: !!sel });
  if (sq.isLoading) return <Spinner />;
  if (sq.error) return <ErrorBox error={sq.error} />;
  if (!lignes.length) return <Empty icon={CalendarDays} title="Aucune classe pour ce cycle" />;
  const sans = lignes.filter((l) => l.sans_emploi);
  const cr = q.data?.creneaux || [];
  const minutes = cr.reduce((s, c) => s + mn(c.heure_fin) - mn(c.heure_debut), 0);
  return (
    <div className="stack" style={{ gap: 16 }}>
      {sans.length > 0 && <div className="alert" style={{ fontSize: 15, alignItems: "center" }}><AlertTriangle size={20} /><span style={{ flex: 1 }}><strong>{sans.length} classe{sans.length > 1 ? "s" : ""} sans emploi du temps</strong> : {sans.map((l) => l.nom).join(", ")}. PLANETE suit le cahier journal d'après l'emploi du temps.</span><Link className="btn sm primary" to="/emploi">Saisir l'emploi du temps</Link></div>}
      <div className="card"><div className="card-body">
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          {lignes.map((l) => <button key={l.id} type="button" className={`btn sm${sel === l.id ? " primary" : ""}`} onClick={() => setCid(l.id)} style={l.sans_emploi ? { borderColor: ROUGE, color: sel === l.id ? undefined : ROUGE } : undefined}>{l.nom}{l.niveau ? <span className="xs" style={{ opacity: 0.7 }}> {l.niveau}</span> : null}</button>)}
        </div>
      </div></div>
      <div className="card">
        <div className="card-head"><h3>Emploi du temps{q.data ? ` · ${cr.length} créneau${cr.length > 1 ? "x" : ""}, ${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")} par semaine` : ""}</h3><Link className="btn sm" to="/emploi">Modifier</Link></div>
        {q.isLoading ? <Spinner /> : q.error ? <div className="card-body"><ErrorBox error={q.error} /></div> : !cr.length
          ? <Empty icon={CalendarDays} title="Pas encore d'emploi du temps pour cette classe" action={<Link className="btn primary" to="/emploi">Saisir l'emploi du temps</Link>}>Il se saisit une fois dans « Emploi du temps » et sert ensuite au cahier journal et à l'appel.</Empty>
          : <div className="card-body"><GrilleEmploi creneaux={cr} /></div>}
      </div>
    </div>
  );
}

// ── Cahier journal : suivi de la semaine, appel et visa ─────────────────────
const FILTRES = [["toutes", "Toutes"], ["a_viser", "À viser"], ["visee", "Visées"], ["non_commencee", "Non commencées"], ["appel", "Appel incomplet"]];

function CahierClasse({ classe, lundi, onRetour }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["planete", "cahier", classe.id, lundi], queryFn: () => api.get("/planete/cahier", { classe_id: classe.id, semaine: lundi }) });
  const [txt, setTxt] = useState({});
  const [busy, setBusy] = useState(null);
  const jours = q.data?.semaine?.jours || [];
  const entree = (c, d) => (q.data?.entrees || []).find((e) => e.emploi_id === c.id && e.date_seance === d);
  const ecrit = s.peut("pedagogie.ecrire") && q.data?.cahier_pret;
  const garder = async (c, d) => {
    const k = `${c.id}|${d}`;
    if (!(k in txt) || (txt[k] || "") === (entree(c, d)?.contenu || "")) return;
    setBusy(k);
    try { await api.put("/planete/cahier", { emploi_id: c.id, date: d, contenu: txt[k] || "" }); await qc.invalidateQueries({ queryKey: ["planete"] }); setTxt((x) => { const y = { ...x }; delete y[k]; return y; }); }
    catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="row" style={{ gap: 8, alignItems: "center" }}><button className="btn sm" onClick={onRetour}><ChevronLeft size={15} />Retour au suivi</button><h3 style={{ margin: 0 }}>Cahier journal · {classe.nom}</h3></div>
      {q.data && !q.data.cahier_pret && <AActiver quoi="Le cahier journal" />}
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !q.data.creneaux.length
        ? <Empty icon={CalendarDays} title="Pas d'emploi du temps pour cette classe" action={<Link className="btn primary" to="/emploi">Saisir l'emploi du temps</Link>}>Le cahier journal suit les créneaux de l'emploi du temps.</Empty>
        : JOURS.map((j, i) => {
          const cr = q.data.creneaux.filter((c) => c.jour === i + 1);
          if (!cr.length) return null;
          const d = jours[i];
          const faits = cr.filter((c) => entree(c, d)).length;
          return (
            <div className="card" key={j}>
              <div className="card-head"><h3>{j} {dateFr(d)}</h3><span className={`badge ${faits === cr.length ? "green" : d <= aujourdhui() ? "coral" : ""}`}>{faits} / {cr.length} activité{cr.length > 1 ? "s" : ""} renseignée{faits > 1 ? "s" : ""}</span></div>
              <div className="table-wrap"><table className="table"><tbody>{cr.map((c) => {
                const e = entree(c, d), k = `${c.id}|${d}`, v = k in txt ? txt[k] : e?.contenu || "";
                return (
                  <tr key={c.id}>
                    <td className="nw small" style={{ width: 110 }}>{c.heure_debut} - {c.heure_fin}</td>
                    <td style={{ width: 220 }}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: couleur(c.activite), marginRight: 6 }} /><strong>{c.activite}</strong></td>
                    <td>{ecrit
                      ? <Textarea rows={1} value={v} placeholder="Ce qui a été fait (leçon, exercice…)" onChange={(ev) => setTxt((x) => ({ ...x, [k]: ev.target.value }))} onBlur={() => garder(c, d)} style={!v && d <= aujourdhui() ? { borderColor: ROUGE } : undefined} />
                      : <span className={v ? "" : "muted"}>{v || "Non renseignée"}</span>}</td>
                    <td style={{ width: 30 }}>{busy === k ? <Save size={15} className="muted" /> : e ? <CheckCircle2 size={16} style={{ color: "var(--green)" }} /> : null}</td>
                  </tr>
                );
              })}</tbody></table></div>
            </div>
          );
        })}
      {ecrit && <p className="small muted">Chaque activité s'enregistre dès que vous quittez la case.{LIEN_CAHIER ? <> Les séances saisies dans <Link to={LIEN_CAHIER}>Cahier de textes</Link> comptent aussi dans le suivi.</> : null}</p>}
    </div>
  );
}

export function CahierJournal({ cycle }) {
  const toast = useToast(), qc = useQueryClient();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [filtre, setFiltre] = useState("toutes");
  const [ouverte, setOuverte] = useState(null);
  const q = useSuivi(cycle, lundi);
  useEffect(() => { setOuverte(null); }, [cycle]);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data, t = d.totaux;
  if (ouverte) return <><Semaine lundi={lundi} onChange={setLundi} /><div style={{ height: 12 }} /><CahierClasse classe={ouverte} lundi={lundi} onRetour={() => setOuverte(null)} /></>;
  const viser = async (l, retirer) => {
    try { await api.post("/planete/visa", { classe_id: l.id, semaine: lundi, retirer }); toast(retirer ? "Visa retiré" : `Cahier de ${l.nom} visé`); qc.invalidateQueries({ queryKey: ["planete", "suivi"] }); }
    catch (e) { toast(e.message, "error"); }
  };
  const lignes = d.lignes.filter((l) => filtre === "toutes" || (filtre === "appel" ? l.appel_incomplet : l.etat === filtre));
  return (
    <div className="stack" style={{ gap: 16 }}>
      <Semaine lundi={lundi} onChange={setLundi} />
      {!d.cahier_pret && <AActiver quoi="Le cahier journal" />}
      <div className="card" style={{ background: "#25476a", color: "#fff", padding: 18, display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 20, fontWeight: 800 }}>Suivi des cahiers journaux</div>
          <div style={{ opacity: 0.85 }}>Semaine du {dateFr(d.semaine.lundi)} au {dateFr(d.semaine.vendredi)} · {t.classes} classe{t.classes > 1 ? "s" : ""}</div>
        </div>
        <div style={{ textAlign: "right" }}><div className="small" style={{ opacity: 0.85 }}>Taux de remplissage</div><div style={{ fontSize: 22, fontWeight: 800 }}>{t.renseignees} / {t.prevues}</div></div>
        <div style={{ width: 64, height: 64, borderRadius: "50%", display: "grid", placeItems: "center", fontWeight: 800, background: `conic-gradient(#fff ${t.taux * 3.6}deg, rgba(255,255,255,.25) 0)` }}><span style={{ width: 50, height: 50, borderRadius: "50%", display: "grid", placeItems: "center", background: "#25476a" }}>{t.taux}%</span></div>
      </div>
      <div className="grid g4">
        <Kpi label="Classes commencées" value={`${t.commencees} / ${t.classes}`} />
        <Kpi tone={t.a_viser ? "gold" : undefined} label="À viser" value={t.a_viser} />
        <Kpi tone="green" label="Semaines visées" value={t.visees} />
        <Kpi tone={t.non_commencees ? "coral" : undefined} label="Non commencées" value={t.non_commencees} />
      </div>
      <h3 style={{ margin: "4px 0 0" }}>Appel de la semaine <span className="badge">{d.jours_ecoules} jour{d.jours_ecoules > 1 ? "s" : ""} écoulé{d.jours_ecoules > 1 ? "s" : ""}</span></h3>
      <div className="grid g4">
        <Kpi tone="teal" label={`Appels faits (${t.appels_attendus ? Math.round((t.appels_faits / t.appels_attendus) * 100) : 0} %)`} value={`${t.appels_faits} / ${t.appels_attendus}`} />
        <Kpi tone="green" label="Taux de présence" value={t.taux_presence == null ? "—" : `${t.taux_presence} %`} />
        <Kpi tone={t.absences ? "coral" : undefined} label="Absences (élèves × jours)" value={t.absences} sub={t.retards ? `${t.retards} retard${t.retards > 1 ? "s" : ""}` : null} />
        <Kpi tone={t.appel_incomplet ? "coral" : undefined} label="Classes avec appel incomplet" value={t.appel_incomplet} />
      </div>
      {d.agents && <p className="small muted" style={{ margin: 0 }}>Personnel cette semaine : {d.agents.absences} absence{d.agents.absences > 1 ? "s" : ""}, {d.agents.retards} retard{d.agents.retards > 1 ? "s" : ""}.</p>}
      {t.sans_emploi > 0 && <div className="alert" style={{ alignItems: "center" }}><AlertTriangle size={18} /><span style={{ flex: 1 }}>{t.sans_emploi} classe{t.sans_emploi > 1 ? "s" : ""} sans emploi du temps : le cahier journal ne peut pas y être suivi.</span><Link className="btn sm" to="/emploi">Emploi du temps</Link></div>}
      <div className="seg" style={{ flexWrap: "wrap" }}>{FILTRES.map(([k, l]) => <button key={k} type="button" className={filtre === k ? "on" : ""} onClick={() => setFiltre(k)}>{l}</button>)}</div>
      <div className="card"><div className="table-wrap"><table className="table">
        <thead><tr><th>Classe</th><th>Enseignant</th><th>Activités renseignées</th><th>Appel (semaine)</th><th>Dernière saisie</th><th>Visa</th><th /></tr></thead>
        <tbody>{lignes.map((l) => (
          <tr key={l.id}>
            <td><strong>{l.nom}</strong><div className="xs muted">{l.niveau || ""}</div></td>
            <td className="small">{l.enseignant || "—"}</td>
            <td style={{ minWidth: 150 }}>{l.sans_emploi ? <span className="badge coral">Sans emploi du temps</span> : <><Barre pct={l.taux} /><div className="xs muted">{l.renseignees} / {l.prevues} activités · {l.taux} %</div></>}</td>
            <td><div className="row" style={{ gap: 3 }}>{l.appel.map((x, i) => {
              const futur = d.semaine.jours[i] > aujourdhui();
              return <span key={i} title={`${JOURS[i]} : ${x ? "appel fait" : futur ? "à venir" : "appel non fait"}`} style={{ width: 22, height: 22, borderRadius: 6, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800, background: x ? "var(--green-50)" : futur ? "var(--surface-2)" : "var(--coral-50)", color: x ? "var(--green)" : futur ? "var(--muted)" : ROUGE }}>{LETTRES[i]}</span>;
            })}</div><div className="xs muted">{l.appels_faits}/{d.jours_ecoules} j{l.absences ? ` · ${l.absences} abs.` : ""}</div></td>
            <td className="small">{l.derniere_saisie ? dateFr(l.derniere_saisie.slice(0, 10)) : "—"}</td>
            <td>{l.etat === "visee"
              ? <><span className="badge green"><Stamp size={12} /> Visée</span><div className="xs muted">{dateFr(l.visa.le.slice(0, 10))}{l.visa.par ? ` · ${l.visa.par}` : ""}</div>{d.peut_viser && <button className="btn sm" style={{ marginTop: 4 }} onClick={() => viser(l, true)}>Retirer</button>}</>
              : l.etat === "a_viser"
                ? (d.peut_viser ? <button className="btn sm primary" onClick={() => viser(l, false)}><Stamp size={14} />Viser</button> : <span className="badge gold">À viser</span>)
                : <span className="badge">{ETATS_CAHIER[l.etat]}</span>}</td>
            <td style={{ textAlign: "right" }}><button className="btn sm" onClick={() => setOuverte(l)} disabled={l.sans_emploi}><BookOpen size={14} />Ouvrir</button></td>
          </tr>
        ))}</tbody></table></div>
        {!lignes.length && <Empty title="Aucune classe dans ce filtre" />}
      </div>
      <p className="small muted">Les activités prévues viennent de l'emploi du temps, l'appel de la page <Link to="/absences">Absences</Link>.{LIEN_CAHIER ? <> Les séances de <Link to={LIEN_CAHIER}>Cahier de textes</Link> comptent comme activités renseignées.</> : null} La direction vise chaque semaine, comme sur PLANETE.</p>
    </div>
  );
}

// ── Compositions ────────────────────────────────────────────────────────────
export function Compositions({ cycle }) {
  const [tri, setTri] = useState(() => { const m = new Date().getMonth() + 1; return m >= 8 ? 1 : m <= 3 ? 2 : 3; });
  const q = useQuery({ queryKey: ["planete", "compositions", cycle, tri], queryFn: () => api.get("/planete/compositions", { cycle, trimestre: tri }) });
  const prochaines = useMemo(() => (q.data?.evaluations || []).filter((e) => e.etat === "a_venir").slice(0, 12), [q.data]);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const t = q.data.totaux, noms = new Map(q.data.classes.map((c) => [c.id, c.nom]));
  const retard = t.en_attente + t.partielles;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="seg">{[1, 2, 3].map((n) => <button key={n} type="button" className={tri === n ? "on" : ""} onClick={() => setTri(n)}>{n === 1 ? "1er" : `${n}e`} trimestre</button>)}</div>
      {retard > 0 && <div className="alert" style={{ fontSize: 15, alignItems: "center" }}><AlertTriangle size={20} /><span style={{ flex: 1 }}><strong>{retard} composition{retard > 1 ? "s" : ""} dont les notes ne sont pas toutes saisies.</strong> PLANETE suit la saisie des notes classe par classe.</span><Link className="btn sm primary" to="/notes">Saisir les notes</Link></div>}
      <div className="grid g4">
        <Kpi label="Compositions planifiées" value={t.planifiees} />
        <Kpi tone={t.en_attente ? "coral" : "gold"} label="Saisie en attente" value={t.en_attente} />
        <Kpi tone="teal" label="Saisies partielles" value={t.partielles} />
        <Kpi tone="green" label="Saisies complètes" value={t.completes} />
      </div>
      <div className="card"><div className="card-body">
        <div className="row" style={{ alignItems: "baseline", gap: 10 }}><span style={{ fontSize: 30, fontWeight: 800, color: "var(--green)" }}>{t.pct_completes} %</span><span className="muted">de notes complètes, sur {t.planifiees - t.a_venir} composition{t.planifiees - t.a_venir > 1 ? "s" : ""} passée{t.planifiees - t.a_venir > 1 ? "s" : ""}</span></div>
        <div style={{ margin: "8px 0" }}><Barre pct={t.pct_completes} tone="gold" /></div>
        <div className="row" style={{ gap: 6 }}><span className="badge green">Complètes {t.completes}</span><span className="badge teal">Partielles {t.partielles}</span><span className="badge gold">En attente {t.en_attente}</span></div>
      </div></div>
      <div className="card">
        <div className="card-head"><h3>Par classe</h3><Link className="btn sm" to="/notes">Notes</Link></div>
        <div className="table-wrap"><table className="table"><thead><tr><th>Classe</th><th>Élèves</th><th>Compositions</th><th>Complètes</th><th>Partielles</th><th>En attente</th><th>À venir</th></tr></thead>
          <tbody>{q.data.classes.map((c) => <tr key={c.id}><td><strong>{c.nom}</strong></td><td>{c.effectif}</td><td>{c.total || <span className="badge coral">Aucune</span>}</td><td>{c.completes}</td><td>{c.partielles}</td><td style={c.en_attente ? { color: ROUGE, fontWeight: 800 } : undefined}>{c.en_attente}</td><td>{c.a_venir}</td></tr>)}</tbody></table></div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Prochaines évaluations · {t.a_venir} à venir</h3></div>
        {prochaines.length ? <div className="table-wrap"><table className="table"><tbody>{prochaines.map((e) => <tr key={e.id}><td className="nw">{dateFr(e.date_eval)}</td><td>{noms.get(e.classe_id)}</td><td>{e.matiere}{e.libelle ? ` · ${e.libelle}` : ""}</td></tr>)}</tbody></table></div>
          : <Empty icon={CalendarDays} title="Aucune évaluation planifiée à venir">Les compositions se créent dans « Notes », avec leur date.</Empty>}
      </div>
      <NotesPlanete cycle={cycle} tri={tri} />
    </div>
  );
}

// ── Notes rangées comme PLANETE : correspondance des matières, programmation, notes par domaine ──
function NotesPlanete({ cycle, tri }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const mq = useQuery({ queryKey: ["planete", "matieres", cycle], queryFn: () => api.get("/planete/matieres", { cycle }) });
  const [choix, setChoix] = useState({});
  const [busy, setBusy] = useState(null);
  const [prog, setProg] = useState({ trimestre: tri, type: "composition", date_eval: "", codes: [] });
  const [cid, setCid] = useState("");
  const sq = useSuivi(cycle, lundiDe(aujourdhui()));
  const classes = sq.data?.lignes || [];
  const sel = cid || String(classes[0]?.id || "");
  const nq = useQuery({ queryKey: ["planete", "notes", sel, tri], queryFn: () => api.get("/planete/notes", { classe_id: sel, trimestre: tri }), enabled: !!sel });
  useEffect(() => { setProg((p) => ({ ...p, trimestre: tri })); }, [tri]);
  if (mq.isLoading) return <Spinner />;
  if (mq.error) return <ErrorBox error={mq.error} />;
  const d = mq.data;
  const options = d.referentiel.flatMap((dom) => [...(dom.code ? [[dom.code, `${dom.domaine} (domaine entier)`, dom.domaine]] : []), ...dom.matieres.map((m) => [m.code, m.nom, dom.domaine])]);
  const val = (m) => (m.nom in choix ? choix[m.nom] : m.choisi || m.devine || "");
  const aChoisir = d.matieres.filter((m) => !val(m));
  const n = Object.keys(choix).length;
  const garder = async () => {
    setBusy("corr");
    try {
      const correspondance = {}, retirer = [];
      for (const [k, v] of Object.entries(choix)) { if (v) correspondance[k] = v; else retirer.push(k); }
      await api.put("/planete/matieres", { correspondance, retirer });
      toast("Rangement enregistré"); setChoix({}); qc.invalidateQueries({ queryKey: ["planete"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  const programmer = async () => {
    setBusy("prog");
    try {
      const r = await api.post(`/planete/programmer?cycle=${cycle}`, prog);
      toast(r.creees ? `${r.creees} évaluation${r.creees > 1 ? "s" : ""} programmée${r.creees > 1 ? "s" : ""} dans ${r.classes} classe${r.classes > 1 ? "s" : ""}${r.deja ? ` (${r.deja} existaient déjà)` : ""}` : "Tout était déjà programmé : rien de créé.");
      qc.invalidateQueries({ queryKey: ["planete"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  const cocher = (codes, on) => setProg((p) => ({ ...p, codes: on ? [...new Set([...p.codes, ...codes])] : p.codes.filter((c) => !codes.includes(c)) }));
  const nd = nq.data;
  const excel = async () => {
    try { telecharger(await fichierNotesPlanete({ ecole: "", periode: TRIMESTRES[tri] || `Période ${tri}`, classes: [nd] }), `Notes_PLANETE_${String(nd.classe?.nom || "classe").replace(/[^A-Za-z0-9]+/g, "_")}_P${tri}.xlsx`); }
    catch (e) { toast(e.message, "error"); }
  };
  return (
    <>
      <h3 style={{ margin: "8px 0 0" }}>Notes rangées comme PLANETE (domaine, matière)</h3>
      <div className="alert info" style={{ alignItems: "center" }}><CheckCircle2 size={18} /><span>Ce rangement ne change rien à ce qui est enregistré : les matières, les notes et les bulletins restent exactement les mêmes. Il dit seulement dans quelle matière de PLANETE chaque matière du logiciel se range.</span></div>
      <div className="card">
        <div className="card-head"><h3>1. Où se range chaque matière dans PLANETE</h3>{d.peut_modifier && <button className="btn sm primary" disabled={!n || !!busy} onClick={garder}><Save size={15} />{busy === "corr" ? "Enregistrement…" : n ? `Enregistrer (${n})` : "Enregistrer"}</button>}</div>
        {aChoisir.length > 0 && <div className="card-body" style={{ paddingBottom: 0 }}><div className="alert" style={{ alignItems: "center", margin: 0 }}><AlertTriangle size={18} /><span>{aChoisir.length} matière{aChoisir.length > 1 ? "s" : ""} sans équivalent clair dans PLANETE : {aChoisir.map((m) => m.nom).join(", ")}. Choisissez où la ranger, ou laissez « Pas dans PLANETE ».</span></div></div>}
        <div className="table-wrap"><table className="table"><thead><tr><th>Matière du logiciel</th><th>Classes</th><th>Se range dans PLANETE</th></tr></thead>
          <tbody>{d.matieres.map((m) => {
            const v = val(m);
            return (
              <tr key={m.nom}>
                <td><strong>{m.nom}</strong>{!m.choisi && m.devine && !(m.nom in choix) && <div className="xs muted">Proposé d'après le nom, à confirmer</div>}</td>
                <td>{m.classes}</td>
                <td><Select value={v} disabled={!d.peut_modifier} onChange={(e) => setChoix((c) => ({ ...c, [m.nom]: e.target.value }))} style={{ maxWidth: 360, borderColor: v ? undefined : ROUGE }}>
                  <option value="">À choisir</option><option value="aucune">Pas dans PLANETE</option>
                  {d.referentiel.map((dom) => <optgroup key={dom.domaine} label={dom.domaine}>{options.filter((o) => o[2] === dom.domaine).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>)}
                </Select></td>
              </tr>
            );
          })}</tbody></table></div>
      </div>
      {s.peut("pedagogie.ecrire") && <div className="card">
        <div className="card-head"><h3>2. Programmer les compositions (comme PLANETE)</h3><button className="btn sm primary" disabled={!prog.codes.length || !!busy} onClick={programmer}>{busy === "prog" ? "Programmation…" : "Enregistrer"}</button></div>
        <div className="card-body stack" style={{ gap: 12 }}>
          <div className="grid g3">
            <label className="small"><span className="muted">Trimestre *</span><Select value={prog.trimestre} onChange={(e) => setProg({ ...prog, trimestre: Number(e.target.value) })}>{[1, 2, 3].map((t) => <option key={t} value={t}>{TRIMESTRES[t] || `Période ${t}`}</option>)}</Select></label>
            <label className="small"><span className="muted">Type évaluation *</span><Select value={prog.type} onChange={(e) => setProg({ ...prog, type: e.target.value })}><option value="composition">Composition</option><option value="devoir">Devoir</option></Select></label>
            <label className="small"><span className="muted">Date</span><input className="input" type="date" value={prog.date_eval} onChange={(e) => setProg({ ...prog, date_eval: e.target.value })} /></label>
          </div>
          <div className="grid g2">{d.referentiel.map((dom) => {
            const codes = [...(dom.code ? [dom.code] : []), ...dom.matieres.map((m) => m.code)];
            const tout = codes.every((c) => prog.codes.includes(c));
            return (
              <div key={dom.domaine} className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ background: "#25476a", color: "#fff", padding: "8px 12px", fontWeight: 700 }}>{dom.domaine}</div>
                <div style={{ padding: 12 }}>
                  <label className="row small" style={{ gap: 8, marginBottom: 6 }}><input type="checkbox" checked={tout} onChange={(e) => cocher(codes, e.target.checked)} />Programmer les compositions du domaine</label>
                  {dom.matieres.map((m) => (
                    <label key={m.code} className="row" style={{ gap: 8, alignItems: "flex-start", marginTop: 4 }}><input type="checkbox" checked={prog.codes.includes(m.code)} onChange={(e) => cocher([m.code], e.target.checked)} />
                      <span><strong>{m.nom}</strong><div className="xs muted">{m.sous.join(" · ")}</div></span></label>
                  ))}
                </div>
              </div>
            );
          })}</div>
          <p className="small muted" style={{ margin: 0 }}>Crée une évaluation dans chaque classe pour les matières du logiciel rangées dans les matières cochées. Une évaluation déjà créée pour ce trimestre et ce type n'est pas refaite. Les notes se saisissent ensuite dans <Link to="/notes">Notes</Link>, comme d'habitude.</p>
        </div>
      </div>}
      <div className="card">
        <div className="card-head"><h3>3. Notes de la classe, rangées comme PLANETE · {TRIMESTRES[tri] || `Période ${tri}`}</h3>
          <div className="row" style={{ gap: 8 }}><Select value={sel} onChange={(e) => setCid(e.target.value)} style={{ maxWidth: 180 }}>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select>
            <button className="btn sm" disabled={!nd?.colonnes?.length} onClick={excel}><Download size={15} />Excel</button></div></div>
        {nq.isLoading ? <Spinner /> : nq.error ? <div className="card-body"><ErrorBox error={nq.error} /></div> : !nd ? null : !nd.colonnes.length
          ? <Empty icon={CalendarDays} title="Pas de notes rangées dans PLANETE pour cette classe">Rangez les matières ci-dessus, puis saisissez les notes dans « Notes ».</Empty>
          : <>
            <div className="table-wrap"><table className="table">
              <thead>
                <tr><th rowSpan={2}>Élève</th>{[...new Set(nd.colonnes.map((c) => c.domaine))].map((dm) => <th key={dm} colSpan={nd.colonnes.filter((c) => c.domaine === dm).length} style={{ textAlign: "center", background: "var(--surface-2)" }}>{dm}</th>)}</tr>
                <tr>{nd.colonnes.map((c) => <th key={c.code} title={c.source.join(", ")}>{c.nom}<div className="xs muted">sur {c.sur}</div></th>)}</tr>
              </thead>
              <tbody>{nd.eleves.map((e) => <tr key={e.eleve_id}><td className="nw">{e.nom} {e.prenom}</td>{nd.colonnes.map((c) => <td key={c.code} style={e.notes[c.code] == null ? { color: ROUGE } : undefined}>{e.notes[c.code] ?? "—"}</td>)}</tr>)}</tbody>
            </table></div>
            {nd.hors_planete.length > 0 && <div className="card-body small muted">Pas reprises (hors PLANETE ou à ranger) : {nd.hors_planete.join(", ")}.</div>}
          </>}
      </div>
    </>
  );
}

// ── Remédiation : tests de positionnement et groupes de besoins ─────────────
export function Remediation({ cycle, classeDefaut = "" }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const [domaine, setDomaine] = useState("lecture");
  const [periode, setPeriode] = useState("debut");
  const [cid, setCid] = useState(classeDefaut ? String(classeDefaut) : "");
  const [modif, setModif] = useState({});
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["planete", "remediation", cycle, cid], queryFn: () => api.get("/planete/remediation", { cycle, classe_id: cid || undefined }) });
  useEffect(() => { setModif({}); }, [cid, domaine, periode]);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data;
  const cle = `${domaine}.${periode}`;
  const n = Object.keys(modif).length;
  const enregistrer = async () => {
    setBusy(true);
    try {
      await api.put("/planete/remediation", { domaine, periode, items: Object.entries(modif).map(([id, niveau]) => ({ inscription_id: Number(id), niveau: niveau || null })) });
      toast(`${n} test${n > 1 ? "s" : ""} enregistré${n > 1 ? "s" : ""}`); setModif({}); await qc.invalidateQueries({ queryKey: ["planete", "remediation"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const g = d.groupes[domaine];
  return (
    <div className="stack" style={{ gap: 16 }}>
      {!d.pret && <AActiver quoi="La remédiation" />}
      <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
        <div className="seg">{Object.entries(d.domaines).map(([k, l]) => <button key={k} type="button" className={domaine === k ? "on" : ""} onClick={() => setDomaine(k)}>{l}</button>)}</div>
        <div className="seg">{Object.entries(d.periodes).map(([k, l]) => <button key={k} type="button" className={periode === k ? "on" : ""} onClick={() => setPeriode(k)}>{l}</button>)}</div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Groupes de besoins · {d.domaines[domaine]}{cid ? ` · ${d.classes.find((c) => String(c.id) === String(cid))?.nom || ""}` : ""}</h3><span className="badge">{g.testes} élève{g.testes > 1 ? "s" : ""} testé{g.testes > 1 ? "s" : ""}</span></div>
        <div className="card-body"><div className="grid g3">
          {g.groupes.map((x) => (
            <div key={x.niveau} className="card" style={{ padding: 12 }}>
              <div className="row" style={{ justifyContent: "space-between" }}><strong>{x.libelle}</strong><span className="badge teal">{x.eleves.length}</span></div>
              <div className="xs muted" style={{ marginTop: 4 }}>{x.eleves.slice(0, 8).map((e) => `${e.prenom} ${e.nom}`).join(", ")}{x.eleves.length > 8 ? `… et ${x.eleves.length - 8} autres` : ""}</div>
            </div>
          ))}
        </div>
        {!g.testes && <p className="small muted" style={{ margin: "8px 0 0" }}>Aucun test saisi : choisissez une classe ci-dessous et notez le niveau de chaque élève.</p>}</div>
      </div>
      <div className="card">
        <div className="card-head"><h3>Test de positionnement · {d.periodes[periode]}</h3>
          <Select value={cid} onChange={(e) => setCid(e.target.value)} style={{ maxWidth: 220 }}><option value="">Choisir une classe…</option>{d.classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select>
        </div>
        {!cid ? <div className="card-body small muted">Choisissez une classe pour saisir le niveau atteint par chaque élève en {d.domaines[domaine].toLowerCase()}.</div> : (
          <>
            <div className="table-wrap"><table className="table"><thead><tr><th>Élève</th><th>Niveau atteint</th></tr></thead>
              <tbody>{d.eleves.map((e) => {
                const v = e.inscription_id in modif ? modif[e.inscription_id] : e.tests[cle] || "";
                return (
                  <tr key={e.inscription_id}>
                    <td>{e.nom} {e.prenom}</td>
                    <td><Select value={v} disabled={!d.pret || !s.peut("pedagogie.ecrire")} onChange={(ev) => setModif((m) => ({ ...m, [e.inscription_id]: ev.target.value }))} style={{ maxWidth: 240, borderColor: v ? undefined : ROUGE }}>
                      <option value="">Non testé</option>{d.niveaux[domaine].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </Select></td>
                  </tr>
                );
              })}</tbody></table></div>
            {s.peut("pedagogie.ecrire") && d.pret && <div className="card-body row" style={{ justifyContent: "flex-end" }}><button className="btn primary" disabled={!n || busy} onClick={enregistrer}><Save size={15} />{busy ? "Enregistrement…" : n ? `Enregistrer (${n})` : "Enregistrer"}</button></div>}
          </>
        )}
      </div>
      <p className="small muted">Niveaux de l'approche « enseigner au bon niveau » : à ajuster si les catégories de PLANETE diffèrent. Les groupes de besoins prennent le dernier test saisi de chaque élève.</p>
    </div>
  );
}

// ── Export du suivi (dans l'onglet Export PLANETE) ──────────────────────────
export function ExportSuivi({ cycle, ecole }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const lundi = lundiDe(aujourdhui());
      const [suivi, compos, remed] = await Promise.all([
        api.get("/planete/suivi", { cycle, semaine: lundi }), api.get("/planete/compositions", { cycle }), api.get("/planete/remediation", { cycle }),
      ]);
      const emplois = [];
      for (const l of suivi.lignes.filter((x) => x.prevues)) emplois.push({ nom: l.nom, creneaux: (await api.get("/planete/cahier", { classe_id: l.id, semaine: lundi })).creneaux });
      telecharger(await fichierSuivi({ ecole, suivi, compos, remed, emplois }), `Suivi_pedagogique_${cycle}_${lundi}.xlsx`);
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  return (
    <div className="card">
      <div className="card-head"><h3>Cahier journal, appel, compositions, remédiation, emplois du temps</h3><button className="btn sm primary" onClick={go} disabled={busy}><Download size={15} />{busy ? "Préparation…" : "Télécharger"}</button></div>
      <div className="card-body small muted">Un fichier Excel avec la semaine en cours (cahier journal, appel, visas), l'avancement des compositions de l'année, les groupes de besoins et l'emploi du temps de chaque classe. PLANETE ne demande pas d'import pour ces rubriques : le fichier sert de trace et pour l'inspection.</div>
    </div>
  );
}

// ── Bulletins (onglet Export) : ceux du logiciel, par classe et par période, en PDF ou en récapitulatif Excel ──
const libPeriode = (b, n) => b?.reglages?.periodes?.[n - 1]?.libelle || TRIMESTRES[n] || `Période ${n}`;
export function ExportBulletins({ classes, ecole }) {
  const toast = useToast();
  const [cid, setCid] = useState(() => String(classes[0]?.id || ""));
  const [per, setPer] = useState(1);
  const [eleve, setEleve] = useState("");
  const [busy, setBusy] = useState(null);
  const q = useQuery({ queryKey: ["bulletins", Number(cid), Number(per)], queryFn: () => api.get("/bulletins", { classe_id: cid, trimestre: per }), enabled: !!cid });
  useEffect(() => { setEleve(""); }, [cid]);
  const nb = q.data?.nb_compositions || q.data?.reglages?.periodes?.length || 3;
  const excel = async (toutes) => {
    setBusy(toutes ? "toutes" : "une");
    try {
      const liste = toutes ? await Promise.all(classes.map((c) => api.get("/bulletins", { classe_id: c.id, trimestre: per }))) : [q.data];
      const b = liste.filter((x) => x?.eleves?.length && x?.matieres?.length);
      if (!b.length) throw new Error("Aucune note saisie pour cette période dans ces classes.");
      telecharger(await fichierBulletins({ ecole, periode: libPeriode(b[0], per), bulletins: b }), `Bulletins_${toutes ? "toutes_classes" : String(q.data.classe?.nom || "classe").replace(/[^A-Za-z0-9]+/g, "_")}_P${per}.xlsx`);
    } catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  const notesPl = async () => {
    setBusy("notes");
    try {
      const liste = (await Promise.all(classes.map((c) => api.get("/planete/notes", { classe_id: c.id, trimestre: per })))).filter((x) => x.colonnes?.length && x.eleves?.length);
      if (!liste.length) throw new Error("Aucune note rangée dans PLANETE pour cette période.");
      telecharger(await fichierNotesPlanete({ ecole, periode: libPeriode(q.data, per), classes: liste }), `Notes_PLANETE_P${per}.xlsx`);
    } catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  if (!classes.length) return <div className="card"><Empty title="Aucune classe pour ce cycle" /></div>;
  const lien = `/bulletins/imprimer?classe=${cid}&trimestre=${per}${eleve ? `&eleve=${eleve}` : ""}&pdf=1`;
  const sansNotes = q.data && !q.data.matieres?.length;
  return (
    <div className="card">
      <div className="card-head"><h3>Bulletins</h3></div>
      <div className="card-body stack" style={{ gap: 12 }}>
        <div className="grid g3">
          <label className="small"><span className="muted">Classe</span><Select value={cid} onChange={(e) => setCid(e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select></label>
          <label className="small"><span className="muted">Période</span><Select value={per} onChange={(e) => setPer(Number(e.target.value))}>{Array.from({ length: nb }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{libPeriode(q.data, n)}</option>)}</Select></label>
          <label className="small"><span className="muted">Élève</span><Select value={eleve} onChange={(e) => setEleve(e.target.value)}><option value="">Toute la classe</option>{(q.data?.eleves || []).map((e) => <option key={e.eleve_id} value={e.eleve_id}>{e.nom} {e.prenom}</option>)}</Select></label>
        </div>
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : sansNotes
          && <div className="alert" style={{ alignItems: "center" }}><AlertTriangle size={18} /><span style={{ flex: 1 }}>Aucune note saisie pour {q.data.classe?.nom} à cette période : ses bulletins seraient vides.</span><Link className="btn sm" to="/notes">Saisir les notes</Link></div>}
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          {q.data && !sansNotes && <>
            <Link className="btn sm primary" to={lien}><Download size={15} />{eleve ? "Bulletin de l'élève (PDF)" : `Bulletins de la classe (PDF, ${q.data.eleves?.length || 0})`}</Link>
            <button className="btn sm" onClick={() => excel(false)} disabled={!!busy}><Download size={15} />{busy === "une" ? "Préparation…" : "Récapitulatif Excel de la classe"}</button>
          </>}
          <button className="btn sm" onClick={() => excel(true)} disabled={!!busy}><Download size={15} />{busy === "toutes" ? "Préparation…" : "Récapitulatif Excel de toutes les classes"}</button>
          <button className="btn sm" onClick={notesPl} disabled={!!busy}><Download size={15} />{busy === "notes" ? "Préparation…" : "Notes au format PLANETE (toutes les classes)"}</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Les bulletins sont ceux du logiciel, avec ses notes et ses appréciations : la page qui s'ouvre les télécharge en PDF ou les imprime. Le récapitulatif Excel donne, par élève, les notes par matière, la moyenne, le rang, la mention et l'appréciation. PLANETE n'a pas de modèle de bulletin à importer.</p>
      </div>
    </div>
  );
}
