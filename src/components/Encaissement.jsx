import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Wallet, Check, Plus, X, Banknote, Smartphone, FileText, Landmark } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fcfa, initiales, moisAbr, moisLong, TYPES, MODES, today, libelleLigne } from "../lib/format";
import { Modal, Field, Input, Money, ErrorBox, Spinner, useToast } from "./ui";
const moisAnnee = (a) => { const out = []; if (!a) return out; const d = new Date(a.debut); d.setDate(1); const f = new Date(a.fin); while (d <= f) { out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); d.setMonth(d.getMonth() + 1); } return out; };

const MODE_IC = { especes: Banknote, wave: Smartphone, orange_money: Smartphone, cheque: FileText, virement: Landmark };
// Paiements mensuels suivis à part : scolarité, cantine, cours du soir.
const SERVICES_MOIS = [["mensualite", "Mensualités (scolarité)"], ["cantine_mois", "Cantine"], ["cours_soir", "Cours du soir"]];
const EXTRAS = ["cantine_jour", "fournitures", "cotisation", "cours_vacances", "transport", "autre"];

function ChoixEleve({ onPick }) {
  const s = useSession();
  const [q, setQ] = useState("");
  const [res, setRes] = useState([]);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => api.get("/eleves", { q, annee_id: s.annee?.id, limit: 8 }).then((r) => setRes(r.rows)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="stack" style={{ gap: 12, padding: "22px 0" }}>
      <div className="with-icon"><Search size={18} /><input className="input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom, prénom ou matricule de l'élève…" /></div>
      <div className="pick-list">
        {q.trim().length < 2 ? <p className="muted small">Tapez au moins deux lettres pour trouver l'élève.</p>
          : !res.length ? <p className="muted small">Aucun élève inscrit ne correspond.</p>
          : res.map((r) => (
            <button key={r.id} className="pick" onClick={() => onPick(r)}>
              <span className={`avatar ${r.sexe || ""}`}>{initiales(r.prenom, r.nom)}</span>
              <div className="grow"><strong>{r.nom} {r.prenom}</strong><span>{r.matricule}</span></div>
              <span className={`chip ${r.cycle || ""}`}>{r.classe}</span>
            </button>
          ))}
      </div>
    </div>
  );
}

export default function Encaissement({ inscriptionId: initIns, eleve: initEleve, preset, recu, onClose, onSaved }) {
  const s = useSession();
  const toast = useToast();
  const tarif = { cours_soir: s.annee?.frais_cours_soir, cantine_jour: s.annee?.frais_cantine_jour, cotisation: s.annee?.frais_cotisation, fournitures: s.annee?.frais_fournitures, cours_vacances: s.annee?.frais_cours_vacances };
  const moisDispo = moisAnnee(s.annee);
  const moisCourant = new Date().toISOString().slice(0, 7);
  const ajouterPerso = (tp) => setExtras((x) => [...x, { type: "autre", libelle: tp.libelle, montant: tp.montant || null, fixe: true }]);
  const ajouterExtra = (t) => setExtras((x) => [...x, { type: t, ...(t === "autre" ? { libelle: "" } : {}), montant: tarif[t] || null, ...(t === "cours_soir" ? { mois: moisDispo.includes(moisCourant) ? moisCourant : moisDispo[0] } : {}), ...(t === "cantine_jour" ? { jours: 1 } : {}) }]);
  const majExtra = (k, patch) => setExtras((x) => x.map((e, i) => (`x:${i}` === k ? { ...e, ...patch } : e)));
  const qc = useQueryClient();
  const [eleve, setEleve] = useState(initEleve || null);
  const [insId, setInsId] = useState(initIns || null);
  const [sel, setSel] = useState({});          // clé -> montant
  const [extras, setExtras] = useState([]);    // {type, montant}
  const [mode, setMode] = useState(recu?.mode || "especes");
  const [date, setDate] = useState(recu?.date_paiement?.slice(0, 10) || today());
  const [reference, setReference] = useState(recu?.reference || "");
  const [note, setNote] = useState(recu?.note || "");
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const sit = useQuery({ queryKey: ["situation", insId, recu?.id || 0], queryFn: () => api.get(`/inscriptions/${insId}/situation`, recu ? { exclure_recu: recu.id } : {}), enabled: !!insId });
  const lignesDues = sit.data?.lignes.filter((l) => l.groupe !== "autre") || [];
  const frais = lignesDues.filter((l) => l.groupe === "frais");
  const mois = lignesDues.filter((l) => l.groupe === "mois" && l.du > 0);
  const key = (l) => (l.groupe === "mois" ? `m:${l.type}:${l.mois}` : `f:${l.type}`);

  // Pré-sélection intelligente : frais d'inscription restants + premier mois non soldé
  useEffect(() => {
    if (!sit.data) return;
    const s0 = {};
    if (recu) {
      // Modification : on reprend exactement les lignes du reçu
      const ex = [];
      recu.lignes.forEach((l) => {
        if (["inscription", "uniforme", "tenue_sport", "cantine"].includes(l.type) && !l.libelle) s0[`f:${l.type}`] = l.montant;
        else if (mois.some((x) => x.type === l.type && x.mois === l.mois)) s0[`m:${l.type}:${l.mois}`] = l.montant;
        else ex.push({ type: l.type, montant: l.montant, mois: l.mois || undefined, libelle: l.libelle ?? (l.type === "autre" ? "" : undefined),
          ...(l.type === "cantine_jour" ? { jours: Math.max(1, Math.round(l.montant / (tarif.cantine_jour || l.montant))) } : {}) });
      });
      setSel(s0); setExtras(ex);
      return;
    }
    if (preset) {
      // Uniformes : uniforme + tenue de sport ; cantine : frais restants, sinon repas au jour ; autres : une ligne du service.
      const cibles = preset === "uniforme" ? ["uniforme", "tenue_sport"] : [preset];
      const dus = frais.filter((l) => cibles.includes(l.type) && l.du > l.paye);
      // Cantine et cours du soir : premier mois non soldé du service s'il n'y a plus de frais à payer
      const tMois = preset === "cantine" ? "cantine_mois" : preset === "cours_soir" ? "cours_soir" : null;
      const mm = tMois && !dus.length ? mois.find((l) => l.type === tMois && l.du > l.paye) : null;
      if (mm) dus.push(mm);
      dus.forEach((f) => { s0[key(f)] = f.du - f.paye; });
      if (!dus.length && preset !== "uniforme") ajouterExtra(preset === "cantine" ? "cantine_jour" : preset);
      setSel(s0);
      return;
    }
    frais.forEach((l) => { if (l.du > l.paye) s0[key(l)] = l.du - l.paye; });
    // Premier mois non soldé de chaque service (scolarité, cantine, cours du soir), chacun sur sa propre ligne
    if (!Object.keys(s0).length) SERVICES_MOIS.forEach(([t]) => { const m = mois.find((l) => l.type === t && l.du > l.paye); if (m) s0[key(m)] = m.du - m.paye; });
    setSel(s0);
  }, [sit.data]);

  const toggle = (l) => setSel((x) => {
    const k = key(l), n = { ...x };
    if (k in n) delete n[k]; else if (l.paye < l.du) n[k] = l.du - l.paye;
    return n;
  });

  const lignes = useMemo(() => {
    const out = [];
    [...frais, ...mois].forEach((l) => { const k = key(l); if (k in sel) out.push({ type: l.type, mois: l.mois, montant: sel[k] || 0, k }); });
    extras.forEach((e, i) => out.push({ ...e, k: `x:${i}` }));
    return out;
  }, [sel, extras, sit.data]);
  const total = lignes.reduce((t, l) => t + (Number(l.montant) || 0), 0);
  const depasse = Object.keys(sel).some((k) => { const l = [...frais, ...mois].find((x) => key(x) === k); return l && (Number(sel[k]) || 0) > Math.max(l.du - l.paye, 0); });
  const blocage = total <= 0 ? "Choisissez au moins un frais ou un mois." : depasse ? "Un montant dépasse ce qui reste à payer." : lignes.some((l) => l.type === "autre" && !String(l.libelle || "").trim()) ? "Précisez le motif de la ligne « Autre »." : recu && !motif.trim() ? "Écrivez le motif de la correction (en haut à droite) pour enregistrer." : "";
  const dueDe = (k) => { const l = [...frais, ...mois].find((x) => key(x) === k); return l ? Math.max(l.du - l.paye, 0) : null; };

  const save = async () => {
    setBusy(true); setError(null);
    try {
      if (recu) {
        const r = await api.put(`/recus/${recu.id}`, { mode, date_paiement: date, reference, note, motif, lignes: lignes.map(({ type, mois, montant, libelle }) => ({ type, mois, montant, libelle })) });
        toast(`Reçu ${r.numero} modifié — ${fcfa(r.montant)}`);
        ["situation", "eleve", "dashboard", "recus", "recu", "impayes", "caisse", "service", "rapport"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
        onSaved?.(r); setBusy(false); return;
      }
      const r = await api.post("/recus", {
        inscription_id: insId, mode, date_paiement: date, reference,
        lignes: lignes.map(({ type, mois, montant, libelle }) => ({ type, mois, montant, libelle })),
        note: [note, ...lignes.filter((l) => l.type === "cantine_jour").map((l) => `Cantine : ${l.jours} jour(s)`)].filter(Boolean).join(" · "),
      }, { eleve: eleve ? `${eleve.prenom} ${eleve.nom}` : "", matricule: eleve?.matricule, classe: eleve?.classe || sit.data?.inscription?.classe, sexe: eleve?.sexe,
        lignes: lignes.map((l) => ({ libelle: libelleLigne(l), montant: Number(l.montant) })) });
      toast(r.hors_ligne ? `Hors ligne : reçu provisoire ${r.numero} enregistré — il sera envoyé au retour d'internet` : `Reçu ${r.numero} enregistré — ${fcfa(r.montant)}`);
      ["situation", "eleve", "dashboard", "recus", "impayes", "caisse"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onSaved?.(r);
    } catch (e) { setError(e); }
    setBusy(false);
  };

  const title = recu ? `Modifier le reçu ${recu.numero} — ${recu.prenom} ${recu.nom}` : eleve ? `Encaisser — ${eleve.prenom} ${eleve.nom}` : "Nouvel encaissement";
  return (
    <Modal wide pad={false} title={title} onClose={onClose}
      icon={<span className="ic green" style={{ width: 40, height: 40, borderRadius: 12, display: "grid", placeItems: "center" }}><Wallet size={19} /></span>}
      footer={insId && <>
        <span className="small" style={{ marginRight: "auto", color: blocage ? "var(--coral)" : "var(--muted)", fontWeight: blocage ? 700 : 400 }}>{blocage || `${lignes.length} ligne${lignes.length > 1 ? "s" : ""}`}</span>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn primary" onClick={save} disabled={busy || total <= 0 || depasse || lignes.some((l) => l.type === "autre" && !String(l.libelle || "").trim()) || (recu && !motif.trim())}><Check size={17} />{busy ? "Enregistrement…" : recu ? `Enregistrer la correction (${fcfa(total)})` : `Encaisser ${fcfa(total)}`}</button>
      </>}>
      {!insId ? <ChoixEleve onPick={(r) => { setEleve(r); setInsId(r.inscription_id); }} /> : sit.isLoading ? <Spinner /> : sit.error ? <ErrorBox error={sit.error} /> : (
        <div className="enc">
          <div className="enc-left">
            <ErrorBox error={error} />
            {recu && <div className="alert info" style={{ marginTop: 0 }}>Correction du reçu {recu.numero} : les montants « déjà payés » ci-dessous ne tiennent pas compte de ce reçu.</div>}
            <div className="enc-summary">
              <div><span className="l">Total de l'année</span><strong>{fcfa(sit.data.total_du)}</strong></div>
              <div><span className="l">Déjà payé</span><strong style={{ color: "var(--green)" }}>{fcfa(sit.data.total_paye)}</strong></div>
              <div><span className="l">Reste à payer</span><strong style={{ color: sit.data.reste_annee ? "var(--coral)" : "var(--green)" }}>{fcfa(sit.data.reste_annee)}</strong></div>
            </div>

            {frais.length > 0 && <>
              <h4 className="enc-h">Frais d'inscription</h4>
              <div className="enc-frais">
                {frais.map((l) => {
                  const k = key(l), solde = l.paye >= l.du, on = k in sel, du = Math.max(l.du - l.paye, 0);
                  const reste = on ? du - (Number(sel[k]) || 0) : 0;
                  return (
                    <div key={k} className={`frais-row ${on ? "on" : ""} ${solde ? "solde" : ""}`}>
                      <label className="frais-main">
                        <input type="checkbox" checked={on} onChange={() => toggle(l)} disabled={solde && !on} />
                        <div className="grow"><strong>{TYPES[l.type]}</strong><span>{solde ? "Réglé" : l.paye ? `${fcfa(l.paye)} déjà payé sur ${fcfa(l.du)}` : `Prix : ${fcfa(l.du)}`}</span></div>
                        {solde && !on ? <span className="badge green"><Check size={12} />Payé</span> : !on && <span className="amount">{fcfa(du)}</span>}
                      </label>
                      {on && (
                        <div className="frais-pay">
                          <span>Montant payé maintenant</span>
                          <Money value={sel[k]} onChange={(v) => setSel({ ...sel, [k]: v })} aria-label={`Montant payé ${TYPES[l.type]}`} />
                          <span className={`frais-reste ${reste > 0 ? "due" : ""}`}>{reste > 0 ? `Reste ${fcfa(reste)}` : reste < 0 ? "Dépasse le prix" : "Complet"}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>}

            {SERVICES_MOIS.filter(([t]) => t === "mensualite" || mois.some((l) => l.type === t)).map(([t, titre]) => <div key={t}>
            <h4 className="enc-h">{titre} {sit.data.inscription.annee}</h4>
            <div className="months">
              {mois.filter((l) => l.type === t).map((l) => {
                const k = key(l), on = k in sel, solde = l.paye >= l.du, partiel = l.paye > 0 && !solde;
                return (
                  <button key={k} type="button" className={`month ${on ? "on" : ""} ${solde ? "paid" : partiel ? "partial" : ""}`} onClick={() => toggle(l)} disabled={solde && !on} title={solde ? `${moisLong(l.mois)} : déjà payé` : moisLong(l.mois)}>
                    <span className="mn">{moisAbr(l.mois)}</span>
                    <span className="mv">{solde ? <Check size={16} /> : fcfa(l.du - l.paye).replace(" F", "")}</span>
                    <span className="ms">{solde ? "Payé" : partiel ? "Partiel" : on ? "Choisi" : "À payer"}</span>
                  </button>
                );
              })}
            </div>
            </div>)}

            <h4 className="enc-h">Autres paiements</h4>
            <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
              {EXTRAS.map((t) => <button key={t} type="button" className="btn sm" onClick={() => ajouterExtra(t)}><Plus size={14} />{TYPES[t]}</button>)}
              {s.typesPaiement.map((tp) => <button key={tp.id} type="button" className="btn sm" onClick={() => ajouterPerso(tp)}><Plus size={14} />{tp.libelle}</button>)}
            </div>
          </div>

          <div className="enc-right">
            {recu && <div className="motif-box">
              <Field label="Motif de la correction (obligatoire)" required hint={`Ancien montant : ${fcfa(recu.montant)}. La correction est gardée dans l'historique du reçu.`}>
                <Input value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : erreur de mois, mauvais montant…" aria-label="Motif de la correction" autoFocus />
              </Field>
            </div>}
            <h4 className="enc-h" style={{ marginTop: recu ? 16 : 0 }}>Détail du reçu</h4>
            {depasse && <div className="alert" style={{ marginBottom: 10 }}>Un montant dépasse ce qui reste à payer pour ce frais ou ce mois. Corrigez-le avant d'encaisser.</div>}
            {lignes.length > 0 && <p className="xs muted" style={{ marginTop: -6 }}>Paiement incomplet ? Tapez le montant réellement versé : le reste sera conservé et apparaîtra sur la facture.</p>}
            <div className="lines">
              {!lignes.length && <p className="muted small">Sélectionnez les frais ou les mois à encaisser.</p>}
              {lignes.map((l) => (
                <div key={l.k} className="line">
                  <span className="grow">{l.type === "cours_soir" ? <span className="line-opt">Cours du soir
                      <select className="select sm" value={l.mois} onChange={(e) => majExtra(l.k, { mois: e.target.value })} aria-label="Mois">{moisDispo.map((m) => <option key={m} value={m}>{moisLong(m)}</option>)}</select></span>
                    : l.type === "cantine_jour" ? <span className="line-opt">Cantine
                      <input className="input sm" type="number" min="1" value={l.jours} onChange={(e) => { const j = Math.max(1, Number(e.target.value) || 1); majExtra(l.k, { jours: j, montant: j * (tarif.cantine_jour || 0) }); }} aria-label="Nombre de jours" /> jour{l.jours > 1 ? "s" : ""}</span>
                    : l.type === "autre" && !l.fixe ? <input className="input sm" style={{ width: "100%" }} value={l.libelle} placeholder="Motif du paiement…" onChange={(e) => majExtra(l.k, { libelle: e.target.value })} aria-label="Motif" autoFocus />
                    : libelleLigne(l)}</span>
                  <Money value={l.montant} onChange={(v) => l.k.startsWith("x:")
                    ? setExtras(extras.map((e, i) => (`x:${i}` === l.k ? { ...e, montant: v } : e)))
                    : setSel({ ...sel, [l.k]: v })} aria-label={`Montant ${libelleLigne(l)}`} />
                  {dueDe(l.k) != null && (Number(l.montant) || 0) < dueDe(l.k) && <span className="line-reste">reste {fcfa(dueDe(l.k) - (Number(l.montant) || 0))}</span>}
                  <button className="btn ghost icon sm" onClick={() => l.k.startsWith("x:") ? setExtras(extras.filter((_, i) => `x:${i}` !== l.k)) : setSel(Object.fromEntries(Object.entries(sel).filter(([k]) => k !== l.k)))} aria-label="Retirer"><X size={15} /></button>
                </div>
              ))}
            </div>
            <div className="enc-total"><span>Total</span><strong>{fcfa(total)}</strong></div>

            <Field label="Mode de paiement">
              <div className="modes">
                {Object.entries(MODES).map(([k, l]) => { const I = MODE_IC[k]; return <button key={k} type="button" className={`mode ${mode === k ? "on" : ""} m-${k}`} onClick={() => setMode(k)}><I size={16} />{l}</button>; })}
              </div>
            </Field>
            <div className="grid g2" style={{ gap: 12 }}>
              <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} max={today()} /></Field>
              <Field label={mode === "cheque" ? "N° de chèque" : mode === "especes" ? "Référence" : "N° de transaction"}><Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={mode === "especes" ? "Facultatif" : ""} /></Field>
            </div>
            <Field label="Remarque"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Facultatif" /></Field>
          </div>
        </div>
      )}
    </Modal>
  );
}
