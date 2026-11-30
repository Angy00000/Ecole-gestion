import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Plus, Check, Pencil, Trash2, MessageCircle } from "lucide-react";
import { api } from "../lib/api";
import { date, today } from "../lib/format";
import { useSession } from "../lib/session";
import { Modal, Field, Input, Select, Textarea, Spinner, ErrorBox, Empty, Confirm, useToast } from "./ui";

// Échéances administratives de l'école (déclarations, renouvellement du bail, de l'assurance, de l'autorisation…).
// L'école saisit ses propres dates ; le tableau de bord prévient avant ; « Fait » passe à la prochaine date si elle se répète.
export const RECUR = { aucune: "Une seule fois", mensuelle: "Chaque mois", trimestrielle: "Chaque trimestre", annuelle: "Chaque année" };
export const quand = (j) => (j < 0 ? `en retard de ${-j} j` : j === 0 ? "aujourd'hui" : `dans ${j} j`);
const wa = (texte) => `https://wa.me/?text=${encodeURIComponent(texte)}`;

export default function Echeances() {
  const s = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["echeances"], queryFn: () => api.get("/echeances") });
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const recharger = () => { qc.invalidateQueries({ queryKey: ["echeances"] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const fait = async (r) => {
    try { await api.post(`/echeances/${r.id}/fait`); toast(r.repetition === "aucune" ? "Échéance terminée" : "Fait : prochaine date enregistrée"); recharger(); }
    catch (e) { toast(e.message, "error"); }
  };
  const supprimer = async () => {
    try { await api.del(`/echeances/${del.id}`); toast("Échéance supprimée"); recharger(); } catch (e) { toast(e.message, "error"); }
    setDel(null);
  };
  const nomEcole = s.etablissement?.nom || "l'école";
  return (
    <div className="card" style={{ marginTop: 22 }}>
      <div className="card-head" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <CalendarClock size={18} /><h3 style={{ margin: 0, flex: 1 }}>Échéances et rappels</h3>
        <button className="btn sm primary" onClick={() => setEdit({})}><Plus size={15} />Nouvelle échéance</button>
      </div>
      <div className="card-body">
        <p className="small muted" style={{ marginTop: 0 }}>Notez vos dates à ne pas rater : déclarations fiscales, IPRES / CSS, renouvellement du bail, de l'assurance, de l'autorisation… Le tableau de bord vous prévient quelques jours avant.</p>
        {isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : !data.rows.length ? <Empty title="Aucune échéance" text="Ajoutez vos dates importantes." /> : (
          <div style={{ display: "grid", gap: 8 }}>
            {data.rows.map((r) => (
              <div key={r.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid rgba(0,0,0,.06)", opacity: r.active ? 1 : 0.5 }}>
                <div style={{ flex: 1, minWidth: 180 }}>
                  <strong>{r.libelle}</strong>
                  <div className="xs muted">{date(r.date_echeance)} · {RECUR[r.repetition] || r.repetition}{r.fait_le ? ` · fait le ${date(r.fait_le)}` : ""}{r.note ? ` · ${r.note}` : ""}</div>
                </div>
                {r.active && <span className="badge" style={{ background: r.jours < 0 ? "#fdeae8" : r.jours <= r.prevenir ? "#fff4e0" : "rgba(0,0,0,.06)", color: r.jours < 0 ? "#b42318" : r.jours <= r.prevenir ? "#9a5b00" : "inherit" }}>{quand(Number(r.jours))}</span>}
                {r.active && <button className="btn sm primary" onClick={() => fait(r)}><Check size={14} />Fait</button>}
                <a className="btn sm" target="_blank" rel="noreferrer" href={wa(`Rappel ${nomEcole} : ${r.libelle} — à faire avant le ${date(r.date_echeance)}.`)} title="Envoyer sur WhatsApp"><MessageCircle size={14} /></a>
                <button className="btn sm" onClick={() => setEdit(r)} title="Modifier"><Pencil size={14} /></button>
                <button className="btn sm" onClick={() => setDel(r)} title="Supprimer"><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
      {edit && <EcheanceModal r={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); recharger(); }} />}
      {del && <Confirm title="Supprimer cette échéance ?" message={del.libelle} confirmLabel="Supprimer" danger onConfirm={supprimer} onClose={() => setDel(null)} />}
    </div>
  );
}

function EcheanceModal({ r, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ libelle: "", date_echeance: today(), repetition: "mensuelle", prevenir: 7, note: "", active: true, ...r });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setError(null);
    try {
      const d = { libelle: v.libelle, date_echeance: v.date_echeance, repetition: v.repetition, prevenir: Number(v.prevenir) || 7, note: v.note || null, active: !!v.active };
      if (r.id) await api.put(`/echeances/${r.id}`, d); else await api.post("/echeances", d);
      toast("Échéance enregistrée"); onDone();
    } catch (e) { setError(e); }
    setBusy(false);
  };
  return (
    <Modal title={r.id ? "Modifier l'échéance" : "Nouvelle échéance"} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose} disabled={busy}>Annuler</button>
      <button className="btn primary" onClick={save} disabled={busy || !v.libelle.trim() || !v.date_echeance}>Enregistrer</button>
    </>}>
      {error && <ErrorBox error={error} />}
      <Field label="Échéance"><Input value={v.libelle} onChange={set("libelle")} placeholder="Ex. : déclaration mensuelle des impôts, renouvellement du bail…" /></Field>
      <Field label="Prochaine date"><Input type="date" value={v.date_echeance?.slice(0, 10) || ""} onChange={set("date_echeance")} /></Field>
      <Field label="Se répète"><Select value={v.repetition} onChange={set("repetition")}>{Object.entries(RECUR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      <Field label="Prévenir combien de jours avant"><Input type="number" min="0" value={v.prevenir} onChange={set("prevenir")} /></Field>
      <Field label="Note"><Textarea value={v.note || ""} onChange={set("note")} placeholder="Où, comment, montant habituel…" /></Field>
      {r.id && <label className="row" style={{ gap: 8, alignItems: "center" }}><input type="checkbox" checked={!!v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />Active</label>}
    </Modal>
  );
}
