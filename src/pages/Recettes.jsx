import { Fragment, useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { Plus, Pencil, Trash2, Receipt, HandCoins } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fcfa, date, CATEGORIES_RECETTES as CATEGORIES, MODES, today, moisNom } from "../lib/format";
import { useActivite, ChoixActivite, BandeauActivite, ACTIVITES } from "../components/Activite";
import { Modal, Field, Input, Select, Money, Spinner, ErrorBox, Empty, Confirm, PageHead, useToast, Periode, periodes } from "../components/ui";

const TEINTES = ["var(--teal)", "var(--gold)", "var(--coral)", "var(--azure)", "var(--rose)", "var(--green)", "#8b6fd6", "#5a8f9c", "#c9a227", "#7c9197", "#b4412f"];

function RecetteForm({ dep, act = "ecole", onClose, onSaved }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [v, setV] = useState(dep || { activite: act, date_recette: today(), categorie: "dons", libelle: "", montant: null, mode: "especes", payeur: "", reference: "", note: "" });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    setError(null);
    try {
      const { id, created_at, saisi_par, saisi_par_nom, annee_id, ...d } = v;
      if (dep) await api.put(`/recettes/${dep.id}`, { ...d, date_recette: d.date_recette.slice(0, 10) }); else await api.post("/recettes", d);
      toast(dep ? "Recette modifiée" : `Recette de ${fcfa(v.montant)} enregistrée`);
      ["recettes", "caisse", "dashboard", "rapport"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onSaved?.(v.date_recette?.slice(0, 10)); onClose();
    } catch (e) { setError(e); }
  };
  return (
    <Modal title={dep ? "Modifier la recette" : "Nouvelle recette"} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={!v.libelle || !v.montant}>Enregistrer</button>
    </>}>
      <div className="stack" style={{ gap: 14 }}>
        <ErrorBox error={error} />
        <Field label="Libellé" required><Input value={v.libelle} onChange={set("libelle")} autoFocus placeholder="Don de l'APE, location de la cour…" /></Field>
        <div className="grid g2">
          <Field label="Montant" required><Money value={v.montant} onChange={(x) => setV({ ...v, montant: x })} /></Field>
          <Field label="Date"><Input type="date" value={v.date_recette?.slice(0, 10)} onChange={set("date_recette")} max={today()} /></Field>
          <Field label="Catégorie"><Select value={v.categorie} onChange={set("categorie")}>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Mode de paiement"><Select value={v.mode} onChange={set("mode")}>{Object.entries(MODES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Payeur"><Input value={v.payeur || ""} onChange={set("payeur")} placeholder="Personne, organisme…" /></Field>
          <Field label="N° de facture / pièce"><Input value={v.reference || ""} onChange={set("reference")} /></Field>
        </div>
        <Field label="Activité" hint="La cantine et les cours du soir ont leurs propres comptes, à part de l'école."><Select value={v.activite || "ecole"} onChange={set("activite")}>{Object.entries(ACTIVITES).map(([k, a]) => <option key={k} value={k}>{a.nom}</option>)}</Select></Field>
        <Field label="Remarque"><Input value={v.note || ""} onChange={set("note")} /></Field>
      </div>
    </Modal>
  );
}

export default function Recettes() {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const [du, setDu] = useState(() => periodes(s.annee).annee.du);
  const [au, setAu] = useState(() => periodes(s.annee).annee.au);
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [act, setAct] = useActivite();
  const f = { du, au, categorie: cat, activite: act };
  const { data, isLoading, error, isFetching } = useQuery({ queryKey: ["recettes", f], queryFn: () => api.get("/recettes", f), placeholderData: keepPreviousData });
  const peut = s.peut("depenses.ecrire");
  const supprimer = async () => {
    try { await api.del(`/recettes/${del.id}`); toast("Recette supprimée"); ["recettes", "caisse", "dashboard", "rapport"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); }
    catch (e) { toast(e.message, "error"); }
    setDel(null);
  };
  const total = data?.total || 0;

  return (
    <>
      <BandeauActivite act={act} />
      <PageHead title={act === "ecole" ? "Recettes diverses" : `Recettes diverses — ${ACTIVITES[act].nom}`} sub={act === "ecole" ? "Argent reçu en dehors des paiements des élèves" : `Activité ${ACTIVITES[act].nom.toLowerCase()}, gérée à part de l'école`}>
        <ChoixActivite value={act} onChange={setAct} />
        {peut && <button className="btn primary" onClick={() => setEdit("new")}><Plus size={17} />Nouvelle recette</button>}
      </PageHead>
      {data && (
        <div className="dash" style={{ marginBottom: 22 }}>
          <div className="card kpi c4">
            <div className="top"><span className="label">Total des recettes</span><span className="ic green"><HandCoins size={20} /></span></div>
            <div className="value" style={{ color: "var(--green)" }}>{fcfa(total)}</div>
            <div className="sub">{data.nombre} opération{data.nombre > 1 ? "s" : ""} du {date(du)} au {date(au)}</div>
          </div>
          <div className="card c8">
            <div className="card-head"><h3>Répartition par catégorie</h3></div>
            <div className="card-body">
              {data.categories.length ? <>
                <div className="fill" style={{ height: 14, borderRadius: 8 }}>{data.categories.map((c, i) => <i key={c.categorie} title={CATEGORIES[c.categorie]} style={{ width: `${(c.montant / total) * 100}%`, background: TEINTES[i % TEINTES.length] }} />)}</div>
                <div className="legend" style={{ marginTop: 14 }}>{data.categories.map((c, i) => <span key={c.categorie}><i className="dot" style={{ background: TEINTES[i % TEINTES.length] }} />{CATEGORIES[c.categorie]} <strong>{fcfa(c.montant)}</strong></span>)}</div>
              </> : <p className="muted">Aucune recette sur la période.</p>}
            </div>
          </div>
        </div>
      )}
      <div className="card">
        <div className="toolbar">
          <Periode annee={s.annee} du={du} au={au} onChange={(d, f) => { setDu(d); setAu(f); }} />
          <Select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Catégorie"><option value="">Toutes les catégories</option>{Object.entries(CATEGORIES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
        </div>
        {isLoading ? <Spinner /> : error ? <div style={{ padding: 18 }}><ErrorBox error={error} /></div> : !data.rows.length ? (
          <Empty icon={Receipt} title="Aucune recette" action={peut && <button className="btn primary" onClick={() => setEdit("new")}><Plus size={16} />Enregistrer une recette</button>}>Aucune recette sur cette période.</Empty>
        ) : (
          <div className="table-wrap" style={{ opacity: isFetching ? 0.65 : 1 }}>
            <table className="table">
              <thead><tr><th>Date</th><th>Libellé</th><th className="hide-m">Catégorie</th><th className="hide-m">Payeur</th><th className="hide-m">Mode</th><th className="r">Montant</th>{peut && <th />}</tr></thead>
              <tbody>{data.rows.map((d, i) => (
                <Fragment key={d.id}>{(i === 0 || data.rows[i - 1].date_recette.slice(0, 7) !== d.date_recette.slice(0, 7)) && <tr className="mois-row"><td colSpan={9}>{moisNom(d.date_recette.slice(0, 7))} {d.date_recette.slice(0, 4)} <span className="xs muted">· {fcfa(data.rows.filter((x) => x.date_recette.slice(0, 7) === d.date_recette.slice(0, 7)).reduce((t, x) => t + x.montant, 0))}</span></td></tr>}
                <tr>
                  <td className="num">{date(d.date_recette)}</td>
                  <td><strong>{d.libelle}</strong>{d.reference && <div className="xs muted">Pièce {d.reference}</div>}</td>
                  <td className="hide-m"><span className="badge">{CATEGORIES[d.categorie]}</span></td>
                  <td className="hide-m">{d.payeur || "—"}</td>
                  <td className="hide-m">{MODES[d.mode]}</td>
                  <td className="r amount" style={{ color: "var(--green)" }}>{fcfa(d.montant)}</td>
                  {peut && <td className="r" style={{ whiteSpace: "nowrap" }}>
                    <button className="btn sm ghost icon" onClick={() => setEdit(d)} aria-label="Modifier"><Pencil size={15} /></button>
                    <button className="btn sm ghost icon" onClick={() => setDel(d)} aria-label="Supprimer"><Trash2 size={15} /></button>
                  </td>}
                </tr></Fragment>))}</tbody>
            </table>
          </div>
        )}
      </div>
      {edit && <RecetteForm act={act} dep={edit === "new" ? null : edit} onClose={() => setEdit(null)} onSaved={(d) => { if (d && d < du) setDu(d); if (d && d > au) setAu(d); }} />}
      {del && <Confirm danger title="Supprimer cette recette ?" confirmLabel="Supprimer" message={`${del.libelle} — ${fcfa(del.montant)}`} onConfirm={supprimer} onClose={() => setDel(null)} />}
    </>
  );
}
