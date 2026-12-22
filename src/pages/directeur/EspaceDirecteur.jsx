// Espace Directeur : le « Cahier des charges du directeur d'école » du ministère, rangé en onglets.
// Tableau de bord (objectifs, chiffres sur 5 ans), visites de classe, contrôle et visa des cahiers, réunions et équipes,
// registres (matricules, patrimoine, visites médicales, sanctions, monographie, années passées), affichage, et le cahier lui-même.
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Printer, AlertTriangle, CheckCircle2, Target, Users, CalendarClock, Archive, LayoutPanelTop, ListChecks, Stamp } from "lucide-react";
import { api } from "../../lib/api";
import { useSession } from "../../lib/session";
import { date, today } from "../../lib/format";
import { Modal, Field, Input, Select, Textarea, Spinner, ErrorBox, Empty, Confirm, PageHead, useToast } from "../../components/ui";
import { FORMULAIRES, SOUS_TYPES, ETATS_CONTROLE, APPRECIATIONS, CAHIER, JOURS_SEMAINE, pc } from "../../lib/directeur";

const ONGLETS = [
  ["tableau", "Tableau de bord", Target], ["visites", "Visites de classe", Users], ["controle", "Contrôle et visa", Stamp],
  ["reunions", "Réunions et équipes", CalendarClock], ["registres", "Registres", Archive], ["affichage", "Affichage", LayoutPanelTop],
  ["cahier", "Le cahier des charges", ListChecks],
];
const SOUS_REGISTRES = [["matricule", "Registres matricules"], ["patrimoine", "Patrimoine"], ["medicale", "Visites médicales"], ["sanctions", "Sanctions"], ["monographie", "Monographie"], ["annees", "CFEE et années passées"]];

// ── Données partagées ──
const useTableau = () => useQuery({ queryKey: ["directeur", "tableau"], queryFn: () => api.get("/directeur/tableau") });
const useFiches = (type) => useQuery({ queryKey: ["directeur", "fiches", type], queryFn: () => api.get("/directeur/fiches", { type }) });
function useListes() {
  const s = useSession();
  const classes = useQuery({ queryKey: ["classes", s.annee?.id], queryFn: () => api.get("/classes", { annee_id: s.annee?.id }) });
  const pers = useQuery({ queryKey: ["personnel", s.annee?.id], queryFn: () => api.get("/personnel", { annee_id: s.annee?.id }) });
  const enseignants = (pers.data || []).filter((p) => p.statut === "actif" && (p.service || "enseignant") === "enseignant");
  return { classes: classes.data || [], enseignants };
}

function Stat({ label, value, sub, tone }) {
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="small muted">{label}</div>
      <div style={{ fontSize: 24, fontWeight: 700, color: tone === "red" ? "var(--coral)" : tone === "green" ? "var(--green)" : undefined }}>{value}</div>
      {sub && <div className="xs muted">{sub}</div>}
    </div>
  );
}
const fgTexte = (x) => (x ? `${x.f} filles · ${x.g} garçons` : "");

// ── Formulaire générique d'une fiche ──
function FicheForm({ type, fiche, initial, onClose }) {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const def = FORMULAIRES[type];
  const { classes, enseignants } = useListes();
  const [v, setV] = useState(() => fiche
    ? { sous_type: fiche.sous_type || "", date_fiche: fiche.date_fiche || "", classe_id: fiche.classe_id || "", enseignant_id: fiche.enseignant_id || "", eleve_id: fiche.eleve_id || "", ...fiche.data }
    : { date_fiche: def.champs.some((c) => c[0] === "date_fiche" && c[3]) ? today() : "", ...(initial || {}) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const eleves = useQuery({ queryKey: ["eleves", "dir", v.classe_id, s.annee?.id], queryFn: () => api.get("/eleves", { classe_id: v.classe_id, annee_id: s.annee?.id, limit: 300 }), enabled: !!v.classe_id && def.champs.some((c) => c[2] === "eleve") });
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const save = async () => {
    setBusy(true); setErr(null);
    const cols = ["sous_type", "date_fiche", "classe_id", "enseignant_id", "eleve_id"];
    const data = Object.fromEntries(Object.entries(v).filter(([k]) => !cols.includes(k)));
    const body = { type, sous_type: v.sous_type || null, date_fiche: v.date_fiche || null, classe_id: v.classe_id || null, enseignant_id: v.enseignant_id || null, eleve_id: v.eleve_id || null, data };
    try {
      if (fiche) await api.put(`/directeur/fiches/${fiche.id}`, body); else await api.post("/directeur/fiches", body);
      toast("Enregistré"); qc.invalidateQueries({ queryKey: ["directeur"] }); onClose();
    } catch (e) { setErr(e); }
    setBusy(false);
  };
  const champ = ([k, l, genre, req, opts]) => {
    const val = v[k] ?? "";
    let input;
    if (genre === "date") input = <Input type="date" value={val} onChange={(e) => set(k, e.target.value)} />;
    else if (genre === "nombre") input = <Input type="number" min="0" inputMode="numeric" value={val} onChange={(e) => set(k, e.target.value)} />;
    else if (genre === "long") input = <Textarea rows={3} value={val} onChange={(e) => set(k, e.target.value)} />;
    else if (genre === "pv") input = <Textarea rows={8} value={val} onChange={(e) => set(k, e.target.value)} />;
    else if (genre === "choix") input = <Select value={val} onChange={(e) => set(k, e.target.value)}><option value="">—</option>{Object.entries(opts).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Select>;
    else if (genre === "classe") input = <Select value={val} onChange={(e) => setV((o) => ({ ...o, classe_id: e.target.value, eleve_id: "" }))}><option value="">—</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</Select>;
    else if (genre === "enseignant") input = <Select value={val} onChange={(e) => set(k, e.target.value)}><option value="">—</option>{enseignants.map((p) => <option key={p.id} value={p.id}>{p.prenom} {p.nom}</option>)}</Select>;
    else if (genre === "eleve") input = !v.classe_id ? <div className="small muted">Choisissez d'abord la classe.</div>
      : <Select value={val} onChange={(e) => set(k, e.target.value)}><option value="">—</option>{(eleves.data?.rows || []).map((x) => <option key={x.id} value={x.id}>{x.nom} {x.prenom}</option>)}</Select>;
    else if (genre === "bool") input = <label className="check"><input type="checkbox" checked={!!v[k]} onChange={(e) => set(k, e.target.checked)} />Oui</label>;
    else input = <Input value={val} placeholder={genre === "annee" ? "2025-2026" : undefined} onChange={(e) => set(k, e.target.value)} />;
    return <Field key={k} label={l} required={req}>{input}</Field>;
  };
  const chiffres = type === "reunion" && v.sous_type === "performances";
  return (
    <Modal title={fiche ? `Modifier : ${def.titre.toLowerCase()}` : def.nouveau} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn primary" onClick={save} disabled={busy}>{busy ? "Enregistrement…" : "Enregistrer"}</button></>}>
      <ErrorBox error={err} />
      {chiffres && <InsererChiffres onInserer={(t) => set("pv", `${v.pv ? `${v.pv}\n\n` : ""}${t}`)} />}
      <div className="grid g2">{def.champs.map(champ)}</div>
    </Modal>
  );
}

// Réunion mensuelle sur les performances : le directeur insère les chiffres du moment dans le procès-verbal.
function InsererChiffres({ onInserer }) {
  const t = useTableau();
  if (!t.data) return null;
  const d = t.data, c = d.courante, h = d.historique?.[0];
  const lignes = [
    `Chiffres de l'école au ${date(d.aujourdhui)} :`,
    c && `- Effectif : ${c.effectif.t} élèves (${fgTexte(c.effectif)}).`,
    c && `- Redoublants : ${c.redoublants.t}, soit ${pc(c.taux_redoublement)} (plafond fixé : ${d.reglages.plafond_redoublement} %).`,
    h && `- Abandons et départs : ${h.abandons.t} (${fgTexte(h.abandons)}).`,
    h?.frequentation != null && `- Taux de fréquentation : ${pc(h.frequentation)}.`,
    `- Visites de classe : ${d.visites.visites_annee} cette année, ${d.visites.heures_annee} h d'encadrement.`,
  ].filter(Boolean).join("\n");
  return <div className="alert" style={{ alignItems: "center" }}><span style={{ flex: 1 }}>Réunion sur les performances : ajoutez au procès-verbal les chiffres de l'école du jour.</span><button className="btn sm primary" onClick={() => onInserer(lignes)}>Insérer les chiffres</button></div>;
}

// ── Liste générique de fiches ──
function ListeFiches({ type, colonnes, filtre, imprimer, vide, initial, titre }) {
  const q = useFiches(type), toast = useToast(), qc = useQueryClient();
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const lignes = (q.data || []).filter(filtre || (() => true));
  const supprimer = async () => { try { await api.del(`/directeur/fiches/${del.id}`); toast("Supprimé"); qc.invalidateQueries({ queryKey: ["directeur"] }); } catch (e) { toast(e.message, "error"); } setDel(null); };
  return (
    <div className="card">
      <div className="card-head"><h3>{titre || FORMULAIRES[type].titre}{q.data ? ` · ${lignes.length}` : ""}</h3><button className="btn sm primary" onClick={() => setEdit({})}><Plus size={15} />{FORMULAIRES[type].nouveau}</button></div>
      {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !lignes.length ? <div className="card-body small muted">{vide || "Rien pour l'instant."}</div> : (
        <div className="table-wrap"><table className="table"><thead><tr>{colonnes.map(([l]) => <th key={l}>{l}</th>)}<th /></tr></thead>
          <tbody>{lignes.map((f) => (
            <tr key={f.id}>{colonnes.map(([l, rendu]) => <td key={l}>{rendu(f)}</td>)}
              <td className="nw" style={{ textAlign: "right" }}>
                {imprimer && <Link className="btn sm ghost icon" to={`/directeur/imprimer?doc=${imprimer}&id=${f.id}`} title="Imprimer" aria-label="Imprimer"><Printer size={15} /></Link>}
                <button className="btn sm ghost icon" onClick={() => setEdit({ fiche: f })} aria-label="Modifier"><Pencil size={15} /></button>
                <button className="btn sm ghost icon" onClick={() => setDel(f)} aria-label="Supprimer"><Trash2 size={15} /></button>
              </td></tr>
          ))}</tbody></table></div>
      )}
      {edit && <FicheForm type={type} fiche={edit.fiche} initial={initial} onClose={() => setEdit(null)} />}
      {del && <Confirm danger title="Supprimer cette fiche ?" confirmLabel="Supprimer" message="Elle sera effacée définitivement." onConfirm={supprimer} onClose={() => setDel(null)} />}
    </div>
  );
}
const d = (f) => (f.date_fiche ? date(f.date_fiche) : "—");

// ── 1. Tableau de bord ──
function Reglages({ r }) {
  const toast = useToast(), qc = useQueryClient();
  const [v, setV] = useState({ decharge: !!r.decharge, objectif_cfee: r.objectif_cfee, plafond_redoublement: r.plafond_redoublement, objectifs_qualite: r.objectifs_qualite || "" });
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { await api.put("/directeur/reglages", v); toast("Objectifs enregistrés"); qc.invalidateQueries({ queryKey: ["directeur"] }); } catch (e) { toast(e.message, "error"); } setBusy(false); };
  return (
    <div className="card">
      <div className="card-head"><h3>Objectifs de l'école</h3><button className="btn sm primary" disabled={busy} onClick={save}>Enregistrer</button></div>
      <div className="card-body stack" style={{ gap: 12 }}>
        <label className="check"><input type="checkbox" checked={v.decharge} onChange={(e) => setV({ ...v, decharge: e.target.checked })} />Je suis un directeur déchargé (sans classe)</label>
        <div className="grid g2">
          <Field label="Objectif de réussite au CFEE (%)" hint="Le cahier des charges demande 50 %."><Input type="number" min="0" max="100" value={v.objectif_cfee} onChange={(e) => setV({ ...v, objectif_cfee: e.target.value })} /></Field>
          <Field label="Redoublement maximum (%)" hint="Le cahier des charges demande 10 % au plus."><Input type="number" min="0" max="100" value={v.plafond_redoublement} onChange={(e) => setV({ ...v, plafond_redoublement: e.target.value })} /></Field>
        </div>
        <Field label="Objectifs de qualité que l'école se fixe"><Textarea rows={3} value={v.objectifs_qualite} onChange={(e) => setV({ ...v, objectifs_qualite: e.target.value })} /></Field>
      </div>
    </div>
  );
}

function Tableau() {
  const q = useTableau();
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const t = q.data, c = t.courante, r = t.reglages, an = t.historique?.[0];
  const cfee = t.historique.find((x) => x.cfee)?.cfee;
  const redTrop = c?.taux_redoublement != null && c.taux_redoublement > r.plafond_redoublement;
  const cfeeBas = cfee?.taux != null && cfee.taux < r.objectif_cfee;
  const reunionsRetard = t.reunions.filter((x) => x.en_retard);
  const controlesRetard = t.controles.reduce((n, cl) => n + cl.rappels.filter((x) => x.en_retard).length, 0);
  return (
    <div className="stack" style={{ gap: 16 }}>
      {(redTrop || cfeeBas || !t.visites.atteint || reunionsRetard.length > 0) && (
        <div className="alert"><AlertTriangle size={18} /><div>
          {redTrop && <div><strong>Redoublement à {pc(c.taux_redoublement)}</strong>, au-dessus de {r.plafond_redoublement} %.</div>}
          {cfeeBas && <div><strong>CFEE à {pc(cfee.taux)}</strong>, en dessous de l'objectif de {r.objectif_cfee} %.</div>}
          {!t.visites.atteint && <div><strong>Visites :</strong> {t.visites.maitres} maître{t.visites.maitres > 1 ? "s" : ""} et {t.visites.heures} h depuis le {date(t.visites.du)}. {t.visites.objectif.texte}</div>}
          {reunionsRetard.map((x) => <div key={x.code}><strong>{x.libelle} :</strong> {x.derniere ? `dernière le ${date(x.derniere)}` : "aucune enregistrée"}.</div>)}
        </div></div>
      )}
      <div className="grid g4">
        <Stat label={`Élèves ${t.annee?.libelle || ""}`} value={c ? c.effectif.t : an?.effectif.t ?? "—"} sub={fgTexte(c?.effectif || an?.effectif)} />
        <Stat label="Taux de redoublement" value={pc(c?.taux_redoublement)} tone={redTrop ? "red" : "green"} sub={c ? `${c.redoublants.t} redoublants · ${fgTexte(c.redoublants)}` : "Selon PLANETE (passant / redoublant)"} />
        <Stat label="Abandons et départs" value={an ? an.abandons.t : "—"} sub={an ? `${pc(an.taux_abandon)} · ${fgTexte(an.abandons)}` : ""} tone={an?.abandons?.f > an?.abandons?.g ? "red" : undefined} />
        <Stat label="Réussite au CFEE" value={pc(cfee?.taux)} tone={cfee ? (cfeeBas ? "red" : "green") : undefined} sub={cfee ? `Objectif ${r.objectif_cfee} % · filles ${pc(cfee.taux_f)}, garçons ${pc(cfee.taux_g)}` : "À saisir dans Registres → CFEE"} />
        <Stat label="Inscrits au CI" value={c ? c.ci.t : "—"} sub={c ? fgTexte(c.ci) : ""} />
        <Stat label="Sans extrait de naissance" value={c ? c.sans_extrait.t : "—"} tone={c?.sans_extrait.t ? "red" : undefined} sub={c ? `${fgTexte(c.sans_extrait)}${c.extrait_inconnu ? ` · ${c.extrait_inconnu} non renseignés` : ""}` : ""} />
        <Stat label="Taux de fréquentation" value={pc(an?.frequentation)} sub="D'après l'appel fait dans le logiciel" />
        <Stat label="Contrôles de cahiers en retard" value={controlesRetard} tone={controlesRetard ? "red" : "green"} sub="Préparation, roulement, répartition, leçons" />
      </div>
      <div className="card">
        <div className="card-head"><h3>Statistiques des cinq dernières années</h3></div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Année</th><th>Effectif (F / G)</th><th>Promotion</th><th>Redoublement</th><th>Abandon</th><th>Fréquentation</th><th>CFEE</th></tr></thead>
          <tbody>{t.historique.map((x) => (
            <tr key={x.annee}><td><strong>{x.annee}</strong>{x.saisie_main && <div className="xs muted">saisie à la main</div>}</td>
              <td>{x.effectif.t} <span className="xs muted">({x.effectif.f} / {x.effectif.g})</span></td><td>{pc(x.taux_promotion)}</td>
              <td style={{ color: x.taux_redoublement > r.plafond_redoublement ? "var(--coral)" : undefined }}>{pc(x.taux_redoublement)} <span className="xs muted">F {pc(x.taux_redoublement_f)} · G {pc(x.taux_redoublement_g)}</span></td>
              <td>{pc(x.taux_abandon)} <span className="xs muted">F {pc(x.taux_abandon_f)} · G {pc(x.taux_abandon_g)}</span></td>
              <td>{pc(x.frequentation)}</td><td>{x.cfee ? `${pc(x.cfee.taux)} (${x.cfee.admis.t}/${x.cfee.presents.t})` : "—"}</td></tr>
          ))}</tbody></table></div>
        <div className="card-body xs muted">Promotion et redoublement : décisions de fin d'année saisies sur les bulletins. Pour les années d'avant Easy School, saisissez les chiffres dans Registres → CFEE et années passées.</div>
      </div>
      <Reglages r={r} />
    </div>
  );
}

// ── 1. Visites de classe ──
function Visites() {
  const q = useTableau();
  const v = q.data?.visites;
  return (
    <div className="stack" style={{ gap: 16 }}>
      {v && <>
        <div className="alert" style={{ alignItems: "center" }}>{v.atteint ? <CheckCircle2 size={18} style={{ color: "var(--green)" }} /> : <AlertTriangle size={18} />}
          <span><strong>{v.objectif.texte}</strong> Depuis le {date(v.du)} : {v.visites} visite{v.visites > 1 ? "s" : ""}, {v.maitres} maître{v.maitres > 1 ? "s" : ""}, {v.heures} h. Cette année : {v.visites_annee} visites, {v.heures_annee} h d'encadrement.</span></div>
        <div className="card"><div className="card-head"><h3>Suivi par maître</h3></div>
          <div className="table-wrap"><table className="table"><thead><tr><th>Maître</th><th>Visites cette année</th><th>Dernière visite</th></tr></thead>
            <tbody>{v.par_maitre.map((m) => <tr key={m.id}><td>{m.nom}</td><td>{m.nb}</td><td style={{ color: m.derniere ? undefined : "var(--coral)" }}>{m.derniere ? date(m.derniere) : "Jamais visité"}</td></tr>)}</tbody></table></div></div>
      </>}
      <ListeFiches type="visite" imprimer="visite" vide="Aucune visite. Chaque visite a sa fiche : leçon observée, observations, conseils, durée."
        colonnes={[["Date", d], ["Maître", (f) => f.enseignant], ["Classe", (f) => f.classe || "—"], ["Durée", (f) => (f.data.duree ? `${f.data.duree} min` : "—")], ["Appréciation", (f) => APPRECIATIONS[f.data.appreciation] || "—"]]} />
    </div>
  );
}

// ── 2. Contrôle et visa ──
function Controle() {
  const q = useTableau();
  return (
    <div className="stack" style={{ gap: 16 }}>
      <p className="small muted" style={{ margin: 0 }}>Le cahier des charges demande de contrôler les cahiers de préparation (au moins un jour avant), le cahier de roulement chaque semaine, les répartitions mensuelles, le cahier de leçons de chaque classe chaque semaine et les cahiers de compositions. Le cahier journal se vise dans PLANETE.</p>
      {q.data && <div className="card"><div className="card-head"><h3>Dernier contrôle par classe</h3></div>
        <div className="table-wrap"><table className="table"><thead><tr><th>Classe</th>{q.data.controles[0]?.rappels.map((x) => <th key={x.code}>{SOUS_TYPES.controle[x.code]}<div className="xs muted">tous les {x.rythme} jours</div></th>)}</tr></thead>
          <tbody>{q.data.controles.map((cl) => <tr key={cl.id}><td><strong>{cl.nom}</strong></td>{cl.rappels.map((x) => (
            <td key={x.code} style={{ color: x.en_retard ? "var(--coral)" : "var(--green)" }}>{x.derniere ? date(x.derniere) : "Jamais"}</td>))}</tr>)}</tbody></table></div></div>}
      <ListeFiches type="controle" vide="Aucun cahier visé pour l'instant."
        colonnes={[["Date", d], ["Cahier", (f) => SOUS_TYPES.controle[f.sous_type]], ["Classe", (f) => f.classe || "—"], ["Maître", (f) => f.enseignant || "—"], ["Résultat", (f) => ETATS_CONTROLE[f.data.etat] || "—"], ["Observation", (f) => f.data.observation || ""]]} />
    </div>
  );
}

// ── 3. Réunions et équipes ──
function Reunions({ sous }) {
  const q = useTableau();
  const [vue, setVue] = useState(sous === "equipes" ? "equipes" : "reunions");
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="seg"><button className={vue === "reunions" ? "on" : ""} onClick={() => setVue("reunions")}>Réunions et procès-verbaux</button><button className={vue === "equipes" ? "on" : ""} onClick={() => setVue("equipes")}>Équipes et comités</button></div>
      {vue === "reunions" ? <>
        {q.data && <div className="grid g3">{q.data.reunions.map((x) => <Stat key={x.code} label={x.libelle} value={x.derniere ? date(x.derniere) : "Aucune"} tone={x.en_retard ? "red" : "green"} sub={`À tenir tous les ${x.rythme} jours${x.depuis != null ? ` · il y a ${x.depuis} jours` : ""}`} />)}</div>}
        <ListeFiches type="reunion" imprimer="pv" vide="Aucune réunion. Chaque réunion a son procès-verbal à imprimer. Pour la réunion sur les performances, les chiffres de l'école s'insèrent d'un clic."
          colonnes={[["Date", d], ["Réunion", (f) => SOUS_TYPES.reunion[f.sous_type]], ["Thème", (f) => f.data.theme || "—"], ["Procès-verbal", (f) => (f.data.pv ? "Rédigé" : "À rédiger")]]} />
      </> : Object.entries(SOUS_TYPES.membre).map(([k, l]) => (
        <ListeFiches key={k} type="membre" titre={l} filtre={(f) => f.sous_type === k} initial={{ sous_type: k }} vide="Aucun membre."
          colonnes={[["Nom", (f) => f.enseignant || f.data.nom], ["Fonction", (f) => f.data.fonction || "—"], ["Qualité", (f) => f.data.qualite || "—"], ["Téléphone", (f) => f.data.telephone || ""]]} />
      ))}
    </div>
  );
}

// ── 4. Registres ──
function Monographie() {
  const toast = useToast(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["directeur", "monographie"], queryFn: () => api.get("/directeur/monographie") });
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const textes = v || q.data.reglages.monographie || {};
  const save = async () => { setBusy(true); try { await api.put("/directeur/reglages", { monographie: textes }); toast("Monographie enregistrée"); setV(null); qc.invalidateQueries({ queryKey: ["directeur"] }); } catch (e) { toast(e.message, "error"); } setBusy(false); };
  return (
    <div className="card">
      <div className="card-head"><h3>Monographie de l'école</h3><div className="row" style={{ gap: 8 }}><Link className="btn sm" to="/directeur/imprimer?doc=monographie"><Printer size={15} />Imprimer</Link><button className="btn sm primary" disabled={busy || !v} onClick={save}>Enregistrer</button></div></div>
      <div className="card-body stack" style={{ gap: 12 }}>
        <p className="small muted" style={{ margin: 0 }}>L'identité de l'école, les classes, les effectifs, le personnel et le patrimoine se remplissent tout seuls à l'impression. Écrivez ici le reste.</p>
        {q.data.sections.map(([k, l]) => <Field key={k} label={l}><Textarea rows={3} value={textes[k] || ""} onChange={(e) => setV({ ...textes, [k]: e.target.value })} /></Field>)}
      </div>
    </div>
  );
}

function Registres({ sous }) {
  const [, setP] = useSearchParams();
  const actuel = SOUS_REGISTRES.some(([k]) => k === sous) ? sous : "matricule";
  const aller = (k) => setP({ onglet: "registres", sous: k });
  let contenu;
  if (actuel === "matricule") contenu = (
    <div className="grid g2">
      <div className="card"><div className="card-head"><h3>Registre matricule des élèves</h3></div><div className="card-body stack" style={{ gap: 10 }}><p className="small muted" style={{ margin: 0 }}>Tous les élèves passés par l'école, par matricule : naissance, parents, date d'entrée, parcours, sortie.</p><Link className="btn primary" to="/directeur/imprimer?doc=registre-eleves"><Printer size={15} />Ouvrir le registre</Link></div></div>
      <div className="card"><div className="card-head"><h3>Registre matricule des maîtres</h3></div><div className="card-body stack" style={{ gap: 10 }}><p className="small muted" style={{ margin: 0 }}>Les enseignants : matricule, IEN, naissance, corps, grade, diplôme, prise de service, classe.</p><Link className="btn primary" to="/directeur/imprimer?doc=registre-maitres"><Printer size={15} />Ouvrir le registre</Link></div></div>
    </div>
  );
  else if (actuel === "patrimoine") contenu = <>
    <div className="row" style={{ justifyContent: "flex-end" }}><Link className="btn sm" to="/directeur/imprimer?doc=patrimoine"><Printer size={15} />Imprimer le registre du patrimoine</Link></div>
    <ListeFiches type="patrimoine" vide="Aucun article. Notez le mobilier (tables-bancs, bureaux, armoires…), le matériel et l'état des locaux."
      colonnes={[["Désignation", (f) => <strong>{f.data.designation}</strong>], ["Catégorie", (f) => SOUS_TYPES.patrimoine[f.sous_type]], ["Quantité", (f) => f.data.quantite ?? "—"], ["Bon / moyen / mauvais", (f) => `${f.data.bon ?? 0} / ${f.data.moyen ?? 0} / ${f.data.mauvais ?? 0}`], ["Emplacement", (f) => f.data.emplacement || "—"]]} />
  </>;
  else if (actuel === "medicale") contenu = <ListeFiches type="medicale" vide="Aucune visite médicale enregistrée."
    colonnes={[["Date", d], ["Objet", (f) => f.data.objet || "—"], ["Intervenant", (f) => f.data.intervenant || "—"], ["Classe ou élève", (f) => f.eleve || f.classe || "Toute l'école"], ["Élèves vus", (f) => f.data.eleves_vus ?? "—"]]} />;
  else if (actuel === "sanctions") contenu = <>
    <div className="row" style={{ justifyContent: "flex-end" }}><Link className="btn sm" to="/directeur/imprimer?doc=sanctions"><Printer size={15} />Imprimer le registre</Link></div>
    <ListeFiches type="sanction" vide="Aucune sanction. Le cahier des charges demande de proposer des sanctions positives (félicitations, encouragements) autant que négatives."
      colonnes={[["Date", d], ["Élève", (f) => f.eleve], ["Classe", (f) => f.classe || "—"], ["Type", (f) => <span className={`badge ${f.sous_type === "positive" ? "green" : "coral"}`}>{f.sous_type === "positive" ? "Positive" : "Négative"}</span>], ["Nature", (f) => f.data.nature || "—"], ["Motif", (f) => f.data.motif || ""]]} />
  </>;
  else if (actuel === "monographie") contenu = <Monographie />;
  else contenu = <>
    <ListeFiches type="cfee" vide="Saisissez les résultats du CFEE de chaque année : ils alimentent l'objectif de 50 %."
      colonnes={[["Année", (f) => <strong>{f.data.annee}</strong>], ["Présents (F / G)", (f) => `${(f.data.presents_f || 0) + (f.data.presents_g || 0)} (${f.data.presents_f || 0} / ${f.data.presents_g || 0})`], ["Admis (F / G)", (f) => `${(f.data.admis_f || 0) + (f.data.admis_g || 0)} (${f.data.admis_f || 0} / ${f.data.admis_g || 0})`], ["Réussite", (f) => { const p = (f.data.presents_f || 0) + (f.data.presents_g || 0); return p ? pc(Math.round((((f.data.admis_f || 0) + (f.data.admis_g || 0)) / p) * 1000) / 10) : "—"; }]]} />
    <ListeFiches type="historique" vide="Pour les statistiques sur cinq ans, saisissez ici les chiffres des années d'avant Easy School."
      colonnes={[["Année", (f) => <strong>{f.data.annee}</strong>], ["Effectif (F / G)", (f) => `${(f.data.effectif_f || 0) + (f.data.effectif_g || 0)} (${f.data.effectif_f || 0} / ${f.data.effectif_g || 0})`], ["Redoublants", (f) => (f.data.redoublants_f || 0) + (f.data.redoublants_g || 0)], ["Abandons", (f) => (f.data.abandons_f || 0) + (f.data.abandons_g || 0)]]} />
  </>;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="seg" style={{ flexWrap: "wrap" }}>{SOUS_REGISTRES.map(([k, l]) => <button key={k} className={actuel === k ? "on" : ""} onClick={() => aller(k)}>{l}</button>)}</div>
      {contenu}
    </div>
  );
}

// ── 4. Affichage ──
function Affichage() {
  const toast = useToast(), qc = useQueryClient();
  const q = useTableau();
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  const edt = rows || q.data.reglages.edt || [];
  const maj = (i, k, x) => setRows(edt.map((r, j) => (j === i ? { ...r, [k]: x } : r)));
  const save = async () => { setBusy(true); try { await api.put("/directeur/reglages", { edt }); toast("Emploi du temps enregistré"); setRows(null); qc.invalidateQueries({ queryKey: ["directeur"] }); } catch (e) { toast(e.message, "error"); } setBusy(false); };
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="card"><div className="card-head"><h3>À afficher dans l'école</h3></div>
        <div className="card-body stack" style={{ gap: 10 }}>
          <p className="small muted" style={{ margin: 0 }}>Le cahier des charges demande d'afficher l'emploi du temps des classes, la liste nominative du personnel, les statistiques des élèves et du mobilier, et l'emploi du temps du directeur.</p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <Link className="btn primary" to="/directeur/imprimer?doc=affichage"><Printer size={15} />Statistiques et emploi du temps du directeur</Link>
            <Link className="btn" to="/emploi/imprimer"><Printer size={15} />Emplois du temps des classes</Link>
            <Link className="btn" to="/personnel/imprimer?doc=liste&service=enseignant"><Printer size={15} />Liste nominative du personnel</Link>
          </div>
        </div></div>
      <div className="card">
        <div className="card-head"><h3>Emploi du temps du directeur</h3><div className="row" style={{ gap: 8 }}><button className="btn sm" onClick={() => setRows([...edt, { jour: 1, debut: "08:00", fin: "10:00", activite: "" }])}><Plus size={15} />Ajouter</button><button className="btn sm primary" disabled={busy || !rows} onClick={save}>Enregistrer</button></div></div>
        {!edt.length ? <div className="card-body small muted">Ajoutez les moments de la semaine : visites de classe, contrôle des cahiers, réception des parents, travail administratif, classe (si vous n'êtes pas déchargé)…</div> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Jour</th><th>Début</th><th>Fin</th><th>Activité</th><th /></tr></thead>
            <tbody>{edt.map((r, i) => <tr key={i}>
              <td><Select value={r.jour} onChange={(e) => maj(i, "jour", Number(e.target.value))}>{JOURS_SEMAINE.slice(1).map((j, n) => <option key={j} value={n + 1}>{j}</option>)}</Select></td>
              <td><Input type="time" value={r.debut} onChange={(e) => maj(i, "debut", e.target.value)} /></td>
              <td><Input type="time" value={r.fin} onChange={(e) => maj(i, "fin", e.target.value)} /></td>
              <td><Input value={r.activite} onChange={(e) => maj(i, "activite", e.target.value)} placeholder="Visites de classe…" /></td>
              <td><button className="btn sm ghost icon" aria-label="Retirer" onClick={() => setRows(edt.filter((_, j) => j !== i))}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>
        )}
      </div>
    </div>
  );
}

// ── Le cahier des charges, point par point ──
function Cahier() {
  return (
    <div className="stack" style={{ gap: 16 }}>
      <p className="small muted" style={{ margin: 0 }}>Cahier des charges du directeur d'école (ministère de l'Éducation nationale, Direction de l'Éducation préscolaire et de l'Enseignement élémentaire). Pour chaque point, l'endroit d'Easy School où il se fait.</p>
      {CAHIER.map((r) => (
        <div className="card" key={r.rubrique}><div className="card-head"><h3>{r.rubrique}…</h3></div>
          <div className="table-wrap"><table className="table"><tbody>{r.points.map(([p, lien, ou]) => {
            const to = lien.startsWith("#") ? `/directeur?onglet=${lien.slice(1).split("/")[0]}${lien.includes("/") ? `&sous=${lien.split("/")[1]}` : ""}` : lien;
            return <tr key={p}><td>{p}</td><td className="nw"><Link to={to}>{ou}</Link></td></tr>;
          })}</tbody></table></div></div>
      ))}
    </div>
  );
}

function EspaceDirecteurContenu() {
  const [p, setP] = useSearchParams();
  const onglet = ONGLETS.some(([k]) => k === p.get("onglet")) ? p.get("onglet") : "tableau";
  const sous = p.get("sous");
  const vue = useMemo(() => ({ tableau: <Tableau />, visites: <Visites />, controle: <Controle />, reunions: <Reunions sous={sous} />, registres: <Registres sous={sous} />, affichage: <Affichage />, cahier: <Cahier /> }[onglet]), [onglet, sous]);
  return (
    <>
      <PageHead title="Espace Directeur" sub="Le cahier des charges du directeur d'école : objectifs, visites, contrôles, réunions, registres et affichage." />
      <div className="seg" style={{ flexWrap: "wrap", marginBottom: 16 }}>
        {ONGLETS.map(([k, l, I]) => <button key={k} className={onglet === k ? "on" : ""} onClick={() => setP({ onglet: k })}><I size={15} style={{ verticalAlign: -3, marginRight: 4 }} />{l}</button>)}
      </div>
      {vue}
    </>
  );
}


// L'Espace Directeur s'active une fois (un clic de la direction) : il ajoute sa table, rien n'est effacé.
export default function EspaceDirecteur() {
  const toast = useToast(), qc = useQueryClient();
  const q = useQuery({ queryKey: ["directeur", "etat"], queryFn: () => api.get("/directeur/etat") });
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  if (q.data.pret) return <EspaceDirecteurContenu />;
  const activer = async () => { setBusy(true); try { await api.post("/directeur/activer"); toast("Espace Directeur activé"); qc.invalidateQueries({ queryKey: ["directeur"] }); } catch (e) { toast(e.message, "error"); } setBusy(false); };
  return (
    <>
      <PageHead title="Espace Directeur" sub="Le cahier des charges du directeur d'école : objectifs, visites, contrôles, réunions, registres et affichage." />
      <div className="card" style={{ maxWidth: 620 }}><div className="card-body stack" style={{ gap: 12 }}>
        <p style={{ margin: 0 }}>L'Espace Directeur est à activer une fois. Cela ajoute ses registres à la base de l'école : rien n'est effacé ni modifié.</p>
        <div><button className="btn primary" onClick={activer} disabled={busy}>{busy ? "Activation…" : "Activer l'Espace Directeur"}</button></div>
      </div></div>
    </>
  );
}
