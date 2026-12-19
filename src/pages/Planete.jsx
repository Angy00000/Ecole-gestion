import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Landmark, LayoutGrid, UserCheck, Building2, Users, Download, AlertTriangle, CheckCircle2, FileSpreadsheet, Save } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { PageHead, Spinner, ErrorBox, Field, Input, Select, useToast, Empty } from "../components/ui";
const PETITS = new Set(["de", "du", "des", "la", "le", "les", "et", "d", "l", "à", "au", "aux"]);
const sigle = (n) => {
  const mots = String(n || "").split(/[\s'’-]+/).filter((m) => m && !PETITS.has(m.toLowerCase()));
  if (mots.length < 2) return String(n || "").slice(0, 12);
  return mots.map((m) => m[0].toUpperCase()).join("").normalize("NFD").replace(/[\u0300-\u036f]/g, "").slice(0, 6);
};
import {
  NIVEAUX, ELEMENTAIRE, CYCLES_PLANETE, STATUTS, MOTIFS, NATIONALITES, LANGUES, ORPHELIN, HANDICAPS, TYPES_CLASSE, FICHE, FORMATS,
  ouiNon, nb, fichierClasse, zipClasses, nomFichier, telecharger, manques, fichierPersonnel, nomFichierPersonnel,
} from "../lib/planete";

const FG = ({ x }) => <span className="nw">{nb(x)}<span className="xs muted"> ({x?.f || 0} F · {x?.g || 0} G)</span></span>;
const date = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join("/") : "—");

function Kpi({ tone, label, value, sub }) {
  return (
    <div className="card" style={{ padding: 16 }}>
      <div className="xs muted" style={{ textTransform: "uppercase", letterSpacing: ".04em" }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: tone ? `var(--${tone})` : undefined }}>{value}</div>
      {sub && <div className="small muted">{sub}</div>}
    </div>
  );
}

function OuiNon({ value, onChange, disabled }) {
  return (
    <div className="seg" role="radiogroup">
      <button type="button" disabled={disabled} className={value === true ? "on" : ""} onClick={() => onChange(value === true ? null : true)}>Oui</button>
      <button type="button" disabled={disabled} className={value === false ? "on" : ""} onClick={() => onChange(value === false ? null : false)}>Non</button>
    </div>
  );
}

// ── Vue d'ensemble : comme le tableau de bord PLANETE ─────────────────────
function Apercu({ data, onOnglet }) {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const t = data.totaux;
  const [niv, setNiv] = useState({});
  const peutClasses = s.peut("classes.ecrire");
  const changes = Object.keys(niv).length;
  const enregistrerNiveaux = async () => {
    try {
      await api.put("/planete/classes", { classes: Object.entries(niv).map(([id, v]) => ({ id: Number(id), ...v })) });
      toast("Niveaux PLANETE enregistrés"); setNiv({});
      ["planete", "classes"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    } catch (e) { toast(e.message, "error"); }
  };
  const lignes = (l, vide) => (!l.length ? <p className="small muted" style={{ margin: 0 }}>{vide}</p> : (
    <div className="table-wrap"><table className="table"><thead><tr><th>Élève</th><th>Classe</th><th>Date de naissance</th><th>Âge</th></tr></thead>
      <tbody>{l.map((x) => <tr key={x.id}><td><Link to={`/eleves/${x.id}`}><strong>{x.prenom} {x.nom}</strong></Link></td><td>{x.classe}</td><td>{x.controle === "manquante" ? <span className="badge coral">Manquante</span> : date(x.date_naissance)}</td><td>{x.age ?? "—"}</td></tr>)}</tbody></table></div>
  ));
  return (
    <div className="stack" style={{ gap: 16 }}>
      {!data.fiche?.code_ecole && <div className="alert" style={{ alignItems: "center" }}><AlertTriangle size={18} /><span style={{ flex: 1 }}>Le code école PLANETE n'est pas encore saisi : il est écrit en haut du fichier d'import.</span>{s.peut("etablissement.ecrire") && <button className="btn sm" onClick={() => onOnglet("fiche")}>Saisir le code</button>}</div>}
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <Kpi label="Élèves" value={nb(t.effectif)} sub={`${t.effectif.f} filles · ${t.effectif.g} garçons`} />
        <Kpi label="Redoublants" value={nb(t.redoublants)} sub={`${t.redoublants.f} filles · ${t.redoublants.g} garçons`} />
        <Kpi tone="coral" label="Sans acte de naissance" value={nb(t.sans_extrait)} sub={`${t.sans_extrait.f} filles · ${t.sans_extrait.g} garçons`} />
        <Kpi tone={t.extrait_inconnu ? "gold" : undefined} label="Extrait non renseigné" value={t.extrait_inconnu} sub="à demander aux parents" />
        <Kpi tone={t.dates_invalides + t.sans_date ? "coral" : undefined} label="Dates de naissance à corriger" value={t.dates_invalides + t.sans_date} sub={`${t.dates_invalides} invalides · ${t.sans_date} manquantes`} />
        <Kpi tone={data.remplie.pct < 100 ? "gold" : "green"} label="Fiche école" value={`${data.remplie.pct} %`} sub={`${data.remplie.faits} / ${data.remplie.total} informations`} />
      </div>

      <div className="card">
        <div className="card-head"><h3>Effectifs par classe</h3>{peutClasses && changes > 0 && <button className="btn sm primary" onClick={enregistrerNiveaux}><Save size={15} />Enregistrer les niveaux</button>}</div>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Classe</th><th>Niveau PLANETE</th><th>Type</th><th>Effectif</th><th>Redoublants</th><th>Sans extrait</th><th>Non renseigné</th><th>Dates à corriger</th></tr></thead>
          <tbody>{data.classes.map((c) => {
            const v = niv[c.id] || {};
            return (
              <tr key={c.id}>
                <td><strong>{c.nom}</strong></td>
                <td>{peutClasses ? (
                  <Select value={v.niveau_planete ?? c.niveau_planete ?? c.niveau ?? ""} onChange={(e) => setNiv({ ...niv, [c.id]: { ...v, niveau_planete: e.target.value || null } })} style={{ minWidth: 90 }}>
                    <option value="">—</option>{NIVEAUX.map((n) => <option key={n} value={n}>{n}</option>)}
                  </Select>) : (c.niveau || "—")}
                  {!c.niveau && <div className="xs" style={{ color: "var(--coral)" }}>Niveau à choisir</div>}
                  {c.niveau_devine && !v.niveau_planete && <div className="xs muted">Déduit du nom</div>}
                </td>
                <td>{peutClasses ? (
                  <Select value={v.type_classe ?? c.type_classe ?? ""} onChange={(e) => setNiv({ ...niv, [c.id]: { ...v, type_classe: e.target.value || null } })}>
                    <option value="">—</option>{Object.entries(TYPES_CLASSE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </Select>) : (TYPES_CLASSE[c.type_classe] || "—")}</td>
                <td><FG x={c.effectif} /></td><td><FG x={c.redoublants} /></td><td><FG x={c.sans_extrait} /></td>
                <td>{c.extrait_inconnu || "—"}</td><td>{c.dates_invalides + c.sans_date ? <span className="badge coral">{c.dates_invalides + c.sans_date}</span> : "—"}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
        {data.classes.length > 0 && <p className="small muted" style={{ padding: "0 18px 14px", margin: 0 }}>Redoublant : élève inscrit au même niveau l'année dernière dans Easy School. Vous pouvez le changer élève par élève dans « Compléter les élèves ».</p>}
      </div>

      <div className="grid g2" style={{ alignItems: "start" }}>
        <div className="card"><div className="card-head"><h3>Dates de naissance à corriger</h3><span className="badge">{data.alertes.dates.length}</span></div><div className="card-body">{lignes(data.alertes.dates, "Aucune date manquante ou invalide.")}</div></div>
        <div className="card"><div className="card-head"><h3>Élèves sans acte de naissance</h3><span className="badge">{data.alertes.sans_extrait.length}</span></div><div className="card-body">{lignes(data.alertes.sans_extrait, "Aucun élève signalé sans extrait.")}</div></div>
      </div>
      {data.alertes.a_verifier.length > 0 && <div className="card"><div className="card-head"><h3>Âges inhabituels pour la classe (à vérifier)</h3><span className="badge">{data.alertes.a_verifier.length}</span></div><div className="card-body">{lignes(data.alertes.a_verifier, "")}</div></div>}
    </div>
  );
}

// ── Compléter les élèves d'une classe ─────────────────────────────────────
function Completer({ classes }) {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [classeId, setClasseId] = useState(params.get("classe") || classes[0]?.id || "");
  const q = useQuery({ queryKey: ["planete", "eleves", classeId], queryFn: () => api.get("/planete/eleves", { classe_id: classeId }), enabled: !!classeId });
  const [mod, setMod] = useState({});
  const [plus, setPlus] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setMod({}); }, [classeId]);
  const peut = s.peut("eleves.ecrire");
  const val = (e, k) => (mod[e.id] && k in mod[e.id] ? mod[e.id][k] : e[k]);
  const set = (e, k, v) => setMod((m) => ({ ...m, [e.id]: { ...m[e.id], [k]: v } }));
  const n = Object.keys(mod).length;
  const enregistrer = async () => {
    setBusy(true);
    try {
      const r = await api.put("/planete/eleves", { eleves: Object.entries(mod).map(([id, v]) => ({ id: Number(id), ...v })) });
      toast(`${r.eleves} élève${r.eleves > 1 ? "s" : ""} mis à jour`); setMod({});
      qc.invalidateQueries({ queryKey: ["planete"] }); qc.invalidateQueries({ queryKey: ["eleve"] }); qc.invalidateQueries({ queryKey: ["eleves"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const tousOui = () => (q.data?.eleves || []).forEach((e) => { if (val(e, "extrait_naissance") == null) set(e, "extrait_naissance", true); });
  const choisir = (id) => { setClasseId(id); setParams((p) => { const x = new URLSearchParams(p); x.set("classe", id); return x; }, { replace: true }); };
  const eleves = q.data?.eleves || [];
  return (
    <div className="card">
      <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
        <Select value={classeId} onChange={(e) => choisir(e.target.value)} style={{ maxWidth: 260 }}>
          {classes.map((c) => <option key={c.id} value={c.id}>{c.nom} — {nb(c.effectif)} élève{nb(c.effectif) > 1 ? "s" : ""}</option>)}
        </Select>
        <label className="check small"><input type="checkbox" checked={plus} onChange={(e) => setPlus(e.target.checked)} />Plus d'informations (nationalité, langue, orphelin, handicap)</label>
        <div className="row" style={{ gap: 8, marginLeft: "auto" }}>
          {peut && eleves.some((e) => val(e, "extrait_naissance") == null) && <button className="btn sm" onClick={tousOui}>Extrait « Oui » pour les non renseignés</button>}
          {peut && <button className="btn sm primary" disabled={!n || busy} onClick={enregistrer}><Save size={15} />{busy ? "Enregistrement…" : n ? `Enregistrer (${n})` : "Enregistrer"}</button>}
        </div>
      </div>
      {q.isLoading ? <Spinner /> : q.error ? <div className="card-body"><ErrorBox error={q.error} /></div> : !eleves.length ? <Empty icon={Users} title="Aucun élève dans cette classe" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Élève</th><th>Sexe</th><th>Date de naissance</th><th>Lieu de naissance</th><th>Extrait</th><th>Statut</th><th>Motif d'entrée</th>{plus && <><th>Nationalité</th><th>Langue</th><th>Orphelin</th><th>Handicap</th></>}</tr></thead>
          <tbody>{eleves.map((e) => {
            const dn = val(e, "date_naissance");
            const ctl = mod[e.id]?.date_naissance !== undefined ? null : e.controle_date;
            const st = val(e, "statut_planete");
            return (
              <tr key={e.id} style={mod[e.id] ? { background: "var(--surface-2, rgba(0,0,0,.03))" } : undefined}>
                <td><Link to={`/eleves/${e.id}`}><strong>{e.prenom} {e.nom}</strong></Link><div className="xs muted">{e.matricule}</div></td>
                <td>{peut ? <Select value={val(e, "sexe") || ""} onChange={(x) => set(e, "sexe", x.target.value || null)} style={{ minWidth: 80 }}><option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option></Select> : e.sexe === "F" ? "Fille" : e.sexe === "M" ? "Garçon" : "—"}</td>
                <td>{peut ? <Input type="date" value={dn ? String(dn).slice(0, 10) : ""} onChange={(x) => set(e, "date_naissance", x.target.value || null)} /> : date(dn)}
                  {ctl === "invalide" && <div className="xs" style={{ color: "var(--coral)" }}>Date invalide</div>}
                  {ctl === "a_verifier" && <div className="xs" style={{ color: "var(--gold)" }}>Âge inhabituel ({e.age} ans)</div>}
                  {ctl === "manquante" && <div className="xs" style={{ color: "var(--coral)" }}>Manquante</div>}</td>
                <td>{peut ? <Input value={val(e, "lieu_naissance") || ""} onChange={(x) => set(e, "lieu_naissance", x.target.value)} placeholder="Ville" /> : e.lieu_naissance || "—"}</td>
                <td><OuiNon value={val(e, "extrait_naissance")} disabled={!peut} onChange={(v) => set(e, "extrait_naissance", v)} /></td>
                <td><Select value={st ?? ""} disabled={!peut} onChange={(x) => set(e, "statut_planete", x.target.value ? Number(x.target.value) : null)}>
                  <option value="">{e.statut_planete ? "Automatique" : `Auto : ${STATUTS[e.statut]}`}</option>
                  <option value="60">Passant</option><option value="70">Redoublant</option>
                </Select></td>
                <td><Select value={val(e, "motif_entree") ?? ""} disabled={!peut} onChange={(x) => set(e, "motif_entree", x.target.value ? Number(x.target.value) : null)}>
                  <option value="">—</option>{Object.entries(MOTIFS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                {plus && <>
                  <td><Select value={val(e, "nationalite") ?? ""} disabled={!peut} onChange={(x) => set(e, "nationalite", x.target.value || null)}><option value="">—</option>{Object.entries(NATIONALITES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                  <td><Select value={val(e, "langue") ?? ""} disabled={!peut} onChange={(x) => set(e, "langue", x.target.value === "" ? null : Number(x.target.value))}><option value="">—</option>{Object.entries(LANGUES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                  <td><Select value={val(e, "orphelin") ?? ""} disabled={!peut} onChange={(x) => set(e, "orphelin", x.target.value === "" ? null : Number(x.target.value))}><option value="">—</option>{Object.entries(ORPHELIN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                  <td><Select value={val(e, "handicap") ?? ""} disabled={!peut} onChange={(x) => set(e, "handicap", x.target.value === "" ? null : Number(x.target.value))}><option value="">—</option>{Object.entries(HANDICAPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></td>
                </>}
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </div>
  );
}

// ── Fiche établissement (à recopier dans PLANETE → Etablissement → Éditer la fiche) ──
function Fiche({ data }) {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [v, setV] = useState(() => ({ ...(data.fiche || {}) }));
  const [busy, setBusy] = useState(false);
  const peut = s.peut("etablissement.ecrire");
  const set = (k, x) => setV((o) => ({ ...o, [k]: x }));
  const enregistrer = async () => {
    setBusy(true);
    try {
      const champs = [...FICHE.identification.map((c) => c[0]), ...FICHE.infrastructures.map((c) => c[0]), ...FICHE.gouvernance.map((c) => c[0])];
      await api.put("/planete/fiche", Object.fromEntries(champs.filter((k) => k in v).map((k) => [k, v[k] === "" ? null : v[k]])));
      toast("Fiche PLANETE enregistrée");
      qc.invalidateQueries({ queryKey: ["planete"] });
    } catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const bloc = (titre, liste) => (
    <div className="card"><div className="card-head"><h3>{titre}</h3></div>
      <div className="card-body">{liste.map(([k, l]) => (
        <div key={k} className="row" style={{ justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--line, rgba(0,0,0,.06))", gap: 12 }}>
          <span>{l}</span>{peut ? <OuiNon value={v[k] ?? null} onChange={(x) => set(k, x)} /> : <span className="badge">{ouiNon(v[k])}</span>}
        </div>))}</div></div>
  );
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="alert info" style={{ display: "block" }}>Ces informations sont celles de l'écran « Etablissement » de PLANETE. Une fois remplies ici, il suffit de les recopier dans PLANETE (bouton « Éditer la fiche »).</div>
      <div className="card"><div className="card-head"><h3>Identification</h3></div>
        <div className="card-body"><div className="grid g3">
          <Field label="École"><Input value={data.ecole?.nom || ""} disabled /></Field>
          {FICHE.identification.map(([k, l, type, aide]) => (
            <Field key={k} label={l} hint={aide}>
              {type === "statut" ? (
                <Select value={v[k] || ""} disabled={!peut} onChange={(e) => set(k, e.target.value || null)}><option value="">—</option><option value="public">Public</option><option value="prive">Privé</option></Select>
              ) : <Input value={v[k] ?? ""} disabled={!peut} inputMode={type === "nombre" ? "decimal" : undefined} onChange={(e) => set(k, e.target.value)} />}
            </Field>
          ))}
        </div></div></div>
      <div className="grid g2" style={{ alignItems: "start" }}>
        {bloc("Infrastructures et équipements", FICHE.infrastructures)}
        {bloc("Gouvernance", FICHE.gouvernance)}
      </div>
      {peut && <div className="row" style={{ justifyContent: "flex-end" }}><button className="btn primary" disabled={busy} onClick={enregistrer}><Save size={16} />{busy ? "Enregistrement…" : "Enregistrer la fiche"}</button></div>}
    </div>
  );
}

// ── Personnel : ce que PLANETE compte ─────────────────────────────────────
function Personnel({ p }) {
  if (!p) return <div className="card"><div className="card-body">Vous n'avez pas accès au personnel.</div></div>;
  const c = p.categories;
  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }}>
        <Kpi label="Personnel enseignant" value={c.enseignant.h + c.enseignant.f} sub={`${c.enseignant.h} hommes · ${c.enseignant.f} femmes`} />
        <Kpi label="Personnel administratif" value={c.administratif.h + c.administratif.f} sub={`${c.administratif.h} hommes · ${c.administratif.f} femmes`} />
        <Kpi label="Personnel de service" value={c.service.h + c.service.f} sub={`${c.service.h} hommes · ${c.service.f} femmes`} />
        <Kpi label="Enseignants titulaires" value={p.titulaires} sub={`${p.contractuels} contractuels`} />
      </div>
      <div className="card">
        <div className="card-head"><h3>Fiches à compléter pour PLANETE</h3><span className="badge">{p.a_completer.length}</span></div>
        {!p.a_completer.length ? <div className="card-body"><CheckCircle2 size={16} /> Tout le personnel a son corps, son statut et son sexe.</div> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Nom</th><th>Catégorie</th><th>À compléter</th></tr></thead>
            <tbody>{p.a_completer.map((x) => <tr key={x.id}><td><strong>{x.prenom} {x.nom}</strong></td><td>{x.categorie}</td><td>{x.manque.join(", ")}</td></tr>)}</tbody></table></div>
        )}
        <div className="card-body"><Link className="btn sm" to="/personnel">Ouvrir le personnel</Link><span className="small muted" style={{ marginLeft: 10 }}>Le corps et « titulaire ou contractuel » sont dans la fiche de chaque personne.</span></div>
      </div>
      <ExportPersonnel />
    </div>
  );
}

// Liste du personnel au format de l'export « Personnel » de PLANETE (onglets Personnel et Statistiques).
function ExportPersonnel() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const q = useQuery({ queryKey: ["planete", "personnel"], queryFn: () => api.get("/planete/personnel") });
  const go = async () => {
    setBusy(true);
    try { telecharger(await fichierPersonnel(q.data), nomFichierPersonnel(q.data.ecole, q.data.date)); }
    catch (e) { toast(e.message, "error"); }
    setBusy(false);
  };
  const l = q.data?.lignes || [];
  return (
    <div className="card">
      <div className="card-head"><h3>Liste du personnel (format PLANETE)</h3><button className="btn sm primary" onClick={go} disabled={!q.data || busy}><Download size={15} />{busy ? "Préparation…" : "Télécharger"}</button></div>
      {q.isLoading ? <Spinner /> : q.error ? <div className="card-body"><ErrorBox error={q.error} /></div> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>N°</th><th>IEN</th><th>Prénom</th><th>Nom</th><th>Sexe</th><th>Âge</th><th>Corps</th><th>Fonction</th><th>Catégorie</th><th>Affectation</th></tr></thead>
          <tbody>{l.map((x) => <tr key={x.n}><td>{x.n}</td><td>{x.ien}</td><td>{x.prenom}</td><td>{x.nom}</td><td>{x.sexe}</td><td>{x.age ?? ""}</td><td>{x.corps}</td><td>{x.fonction}</td><td>{x.categorie}</td><td>{x.affectation}</td></tr>)}</tbody></table></div>
      )}
      <div className="card-body small muted">Même fichier que l'export « Personnel » de PLANETE : la liste, puis l'onglet Statistiques (effectifs, pyramide des âges, corps, fonctions).</div>
    </div>
  );
}

// ── Export au format d'import PLANETE ─────────────────────────────────────
function Export({ data, cycle }) {
  const s = useSession();
  const toast = useToast();
  const [format, setFormat] = useState(() => localStorage.getItem("es_planete_format") || "mots");
  const [busy, setBusy] = useState(null);
  const q = useQuery({ queryKey: ["planete", "eleves", "tous"], queryFn: () => api.get("/planete/eleves") });
  useEffect(() => { localStorage.setItem("es_planete_format", format); }, [format]);
  const classes = data.classes;
  const eleves = q.data?.eleves || [];
  const code = data.fiche?.code_ecole || "";
  const nom = nomFichier(code || sigle(data.ecole?.nom || ""), data.annee?.libelle);
  const une = async (c) => {
    setBusy(c.id);
    try { telecharger(await fichierClasse({ codeEcole: code, nomEcole: data.ecole?.nom, eleves: eleves.filter((e) => e.classe_id === c.id), format }), nom); }
    catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  const toutes = async () => {
    setBusy("zip");
    try { telecharger(await zipClasses({ classes, eleves, codeEcole: code, nomEcole: data.ecole?.nom, nom, format }), nom.replace(/\.xlsx$/, `_${cycle}_par_classe.zip`)); }
    catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  return (
    <div className="stack" style={{ gap: 16 }}>
      {!code && <div className="alert"><AlertTriangle size={18} />Le code école PLANETE est vide : saisissez-le dans « Fiche école » pour qu'il soit écrit dans les fichiers.</div>}
      <div className="card"><div className="card-body">
        <div className="grid g2">
          <Field label="Valeurs dans le fichier" hint="Le modèle PLANETE propose Homme / Femme et Passant / Redoublant dans ses listes ; ses en-têtes parlent de H / F et 60 / 70. Si PLANETE refuse un fichier, essayez l'autre format.">
            <Select value={format} onChange={(e) => setFormat(e.target.value)}>{Object.entries(FORMATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </Field>
          <Field label="Classes">{cycle === "prescolaire" ? "Préscolaire (PS, MS, GS)" : "Élémentaire (CI à CM2)"}<span className="small muted"> · changez avec le choix en haut de la page</span></Field>
        </div>
        <p className="small muted" style={{ margin: "8px 0 0" }}>Un fichier par classe, au modèle officiel, nommé « {nom} ». PLANETE importe classe par classe et renomme le fichier lui-même.</p>
      </div></div>
      <div className="card">
        <div className="card-head"><h3>Fichiers par classe</h3><button className="btn sm primary" disabled={!classes.length || !!busy || q.isLoading} onClick={toutes}><Download size={15} />{busy === "zip" ? "Préparation…" : "Toutes les classes (ZIP)"}</button></div>
        {q.isLoading ? <Spinner /> : q.error ? <div className="card-body"><ErrorBox error={q.error} /></div> : !classes.length ? <Empty icon={FileSpreadsheet} title="Aucune classe avec un niveau PLANETE" >Choisissez le niveau de chaque classe dans « Vue d'ensemble ».</Empty> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Classe</th><th>Niveau</th><th>Élèves</th><th>Informations manquantes</th><th /></tr></thead>
            <tbody>{classes.map((c) => {
              const l = eleves.filter((e) => e.classe_id === c.id);
              const inc = l.filter((e) => manques(e).length).length;
              return (
                <tr key={c.id}>
                  <td><strong>{c.nom}</strong></td><td>{c.niveau || <span className="badge coral">À choisir</span>}</td><td>{l.length}</td>
                  <td>{inc ? <Link to={`/planete?onglet=eleves&classe=${c.id}`} className="badge gold">{inc} élève{inc > 1 ? "s" : ""} à compléter</Link> : <span className="badge green">Complet</span>}</td>
                  <td style={{ textAlign: "right" }}><button className="btn sm" disabled={!l.length || !!busy} onClick={() => une(c)}><Download size={14} />{busy === c.id ? "…" : "Télécharger"}</button></td>
                </tr>
              );
            })}</tbody></table></div>
        )}
      </div>
      {s.peut("eleves.ecrire") && <p className="small muted">Les colonnes vides du fichier (extrait, lieu de naissance…) se complètent dans « Compléter les élèves ».</p>}
    </div>
  );
}

const ONGLETS = [["apercu", "Vue d'ensemble", LayoutGrid], ["eleves", "Compléter les élèves", UserCheck], ["fiche", "Fiche école", Building2], ["personnel", "Personnel", Users], ["export", "Export PLANETE", Download]];

// Première utilisation : la direction active PLANETE une fois (ajout des informations PLANETE, sans toucher aux données).
function Activer() {
  const s = useSession(), qc = useQueryClient(), toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await api.post("/planete/activer"); toast("PLANETE activé"); qc.invalidateQueries({ queryKey: ["planete"] }); }
    catch (e) { toast(e.message, "error"); setBusy(false); }
  };
  return (
    <div className="card"><Empty icon={Landmark} title="PLANETE est à activer" action={s.peut("etablissement.ecrire") ? <button className="btn primary" onClick={go} disabled={busy}>{busy ? "Activation…" : "Activer PLANETE"}</button> : null}>
      {s.peut("etablissement.ecrire") ? "Un seul clic : le logiciel ajoute les informations demandées par PLANETE (élèves, classes, personnel). Les élèves, les classes et les paiements ne sont pas touchés." : "La direction doit l'activer une première fois."}
    </Empty></div>
  );
}
export default function Planete() {
  const [params, setParams] = useSearchParams();
  const onglet = params.get("onglet") || "apercu";
  const setOnglet = (o) => setParams((p) => { const x = new URLSearchParams(p); x.set("onglet", o); return x; });
  // Comme sur PLANETE : l'élémentaire et le préscolaire se traitent à part.
  const cycle = params.get("cycle") === "prescolaire" ? "prescolaire" : "elementaire";
  const setCycle = (c) => setParams((p) => { const x = new URLSearchParams(p); x.set("cycle", c); x.delete("classe"); return x; });
  const { data, isLoading, error } = useQuery({ queryKey: ["planete", "synthese", cycle], queryFn: () => api.get("/planete", { cycle }) });
  const parCycle = ["apercu", "eleves", "export"].includes(onglet);
  return (
    <>
      <PageHead title="PLANETE" sub={data ? `Préparer la déclaration de l'école sur PLANETE 3 · ${data.annee?.libelle || ""}` : "Préparer la déclaration de l'école sur PLANETE 3"}>
        <span className="badge"><Landmark size={14} /> Plateforme de l'État</span>
      </PageHead>
      <div className="tabs" role="tablist">
        {ONGLETS.map(([k, l, I]) => <button key={k} role="tab" className={onglet === k ? "on" : ""} onClick={() => setOnglet(k)}><I size={16} />{l}</button>)}
      </div>
      {parCycle && <div className="seg" role="radiogroup" aria-label="Cycle" style={{ margin: "0 0 16px" }}>
        {Object.entries(CYCLES_PLANETE).map(([k, l]) => <button key={k} type="button" className={cycle === k ? "on" : ""} onClick={() => setCycle(k)}>{l}{data?.cycles ? ` · ${data.cycles[k]} élève${data.cycles[k] > 1 ? "s" : ""}` : ""}</button>)}
      </div>}
      {isLoading ? <Spinner /> : error?.status === 409 ? <Activer /> : error ? <ErrorBox error={error} /> : (
        <>
          {onglet === "apercu" && <Apercu data={data} onOnglet={setOnglet} />}
          {onglet === "eleves" && (data.classes.length ? <Completer key={cycle} classes={data.classes} /> : <Empty icon={Users} title={cycle === "prescolaire" ? "Aucune classe de préscolaire cette année" : "Aucune classe d'élémentaire cette année"} />)}
          {onglet === "fiche" && <Fiche key={JSON.stringify(data.fiche)} data={data} />}
          {onglet === "personnel" && <Personnel p={data.personnel} />}
          {onglet === "export" && <Export data={data} cycle={cycle} />}
        </>
      )}
    </>
  );
}
