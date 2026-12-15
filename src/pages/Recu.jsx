import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueries, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Printer, Ban, MessageCircle, Pencil, History, Trash2, MinusCircle } from "lucide-react";
import Encaissement from "../components/Encaissement";
import Partager from "../components/Partager";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { fcfa, date, dateHeure, enLettres, libelleLigne, moisAbr, MODES } from "../lib/format";
import { Spinner, ErrorBox, Modal, Field, Input, Confirm, useToast } from "../components/ui";

// Préfixe des pastilles de mois pour les services suivis à part de la scolarité.
const PREF = { cantine_mois: "Cantine ", cours_soir: "Soir " };
// Analyse de la situation pour le reçu : détail cumulé par ligne + tout ce qui reste à payer.
function analyse(sit) {
  const mois = new Date().toISOString().slice(0, 7);
  const lignes = (sit?.lignes || []).filter((l) => l.groupe !== "autre");
  const cle = (type, m) => `${type}|${m || ""}`;
  const parCle = Object.fromEntries(lignes.map((l) => [cle(l.type, l.mois), l]));
  const reste = (l) => Math.max(l.du - l.paye, 0);
  const frais = lignes.filter((l) => l.groupe === "frais" && reste(l) > 0);
  // Le mois en cours se paie pendant le mois : il n'est « en retard » qu'une fois le mois terminé.
  const retard = lignes.filter((l) => l.groupe === "mois" && l.mois < mois && reste(l) > 0);
  const courant = lignes.filter((l) => l.groupe === "mois" && l.mois === mois && reste(l) > 0);
  const avenir = lignes.filter((l) => l.groupe === "mois" && l.mois > mois && reste(l) > 0);
  const somme = (a) => a.reduce((t, l) => t + reste(l), 0);
  return { parCle, cle, reste, frais, retard, courant, avenir, tFrais: somme(frais), tRetard: somme(retard), tCourant: somme(courant), tAvenir: somme(avenir) };
}

export function Ticket({ r, etab, sit, copie, rectifie }) {
  const a = analyse(sit);
  const enRetard = a.tFrais + a.tRetard + a.tCourant;
  return (
    <article className={`ticket ${r.annule ? "void" : ""}`} data-dest={/^Souche/.test(copie || "") ? undefined : r.id}>
      {r.annule && <div className="void-stamp">ANNULÉ</div>}
      <header className="t-head">
        <img src="/logo.png" alt="" />
        <div className="t-school">
          <strong>{etab.nom}</strong>
          <span>{etab.adresse}</span>
          <span>Tél. {etab.telephones}</span>
          <span>{etab.autorisation && `Autorisation ${etab.autorisation}`}{etab.ninea && ` · NINEA ${etab.ninea}`}{etab.rccm && ` · RCCM ${etab.rccm}`}{etab.bp && ` · BP ${etab.bp}`}</span>
        </div>
      </header>
      <div className="t-title">
        <div><h1>Reçu de paiement</h1><span className="t-copy">{copie}</span></div>
        <div className="t-num"><span>N°</span><strong>{r.numero}</strong></div>
      </div>
      <dl className="t-info">
        <div><dt>Élève</dt><dd>{r.prenom} {r.nom}</dd></div>
        <div><dt>Matricule</dt><dd>{r.matricule}</dd></div>
        <div><dt>Classe</dt><dd>{r.classe} — {r.annee}</dd></div>
        <div><dt>Date</dt><dd>{date(r.date_paiement)}</dd></div>
      </dl>
      <h2 className="t-h2">Détail du paiement</h2>
      <table className="t-lines t-detail">
        <thead><tr><th>Désignation</th><th>Payé ce jour</th><th>Montant dû</th><th>Réglé au total</th><th>Reste</th></tr></thead>
        <tbody>{r.lignes.map((l, i) => {
          const s = a.parCle[a.cle(l.type, l.mois)];
          const rs = s ? a.reste(s) : null;
          return (
            <tr key={i}>
              <td>{libelleLigne(l)}</td>
              <td><strong>{fcfa(l.montant)}</strong></td>
              <td>{s ? fcfa(s.du) : "—"}</td>
              <td>{s ? fcfa(Math.min(s.paye, s.du)) : "—"}</td>
              <td className={rs > 0 ? "t-due" : "t-ok"}>{s ? (rs > 0 ? fcfa(rs) : "Soldé") : "—"}</td>
            </tr>
          );
        })}</tbody>
        <tfoot><tr><td>Total payé ce jour</td><td colSpan={4}>{fcfa(r.montant)}</td></tr></tfoot>
      </table>
      <p className="t-words">Arrêté le présent reçu à la somme de <strong>{enLettres(r.montant)} francs CFA</strong>.</p>
      <div className="t-meta"><span>Mode : <strong>{MODES[r.mode]}</strong>{r.reference ? ` (réf. ${r.reference})` : ""}</span></div>

      {sit && (
        <section className="t-reste">
          <h2 className="t-h2">Reste à payer — situation au {date(new Date())}</h2>
          {a.frais.length + a.retard.length + a.courant.length + a.avenir.length === 0 ? (
            <p className="t-solde">Tous les frais et mensualités de l'année sont soldés. Merci !</p>
          ) : (
            <>
              {a.frais.length > 0 && (
                <div className="t-grp">
                  <h3>Frais non soldés</h3>
                  {a.frais.map((l) => <div key={l.type} className="t-row"><span>{libelleLigne(l)} <em>(dû {fcfa(l.du)}, réglé {fcfa(l.paye)})</em></span><strong>{fcfa(a.reste(l))}</strong></div>)}
                </div>
              )}
              {a.retard.length > 0 && (
                <div className="t-grp">
                  <h3>Mois en retard (mois terminés)</h3>
                  {a.retard.length > 4 ? <div className="t-chips due">{a.retard.map((l) => <span key={l.type + l.mois}>{PREF[l.type] || ""}{moisAbr(l.mois)} {l.mois.slice(2, 4)} : <b>{fcfa(a.reste(l))}</b>{l.paye > 0 ? ` (sur ${fcfa(l.du)})` : ""}</span>)}<span className="t-sum">Total retard : <b>{fcfa(a.tRetard)}</b></span></div> : a.retard.map((l) => <div key={l.type + l.mois} className="t-row"><span>{libelleLigne(l)} <em>{l.paye > 0 ? `(dû ${fcfa(l.du)}, réglé ${fcfa(l.paye)})` : "(non payé)"}</em></span><strong>{fcfa(a.reste(l))}</strong></div>)}
                </div>
              )}
              {a.courant.length > 0 && (
                <div className="t-grp">
                  <h3>Mois en cours</h3>
                  {a.courant.map((l) => <div key={l.type + l.mois} className="t-row"><span>{libelleLigne(l)} <em>{l.paye > 0 ? `(dû ${fcfa(l.du)}, réglé ${fcfa(l.paye)})` : "(à payer ce mois)"}</em></span><strong>{fcfa(a.reste(l))}</strong></div>)}
                </div>
              )}
              {a.avenir.length > 0 && (
                <div className="t-grp">
                  <h3>Mois à venir</h3>
                  <div className="t-chips">{a.avenir.map((l) => <span key={l.type + l.mois}>{PREF[l.type] || ""}{moisAbr(l.mois)} {l.mois.slice(2, 4)} : <b>{fcfa(a.reste(l))}</b></span>)}</div>
                </div>
              )}
            </>
          )}
          <div className="t-totaux">
            <div><span>Total de l'année</span><strong>{fcfa(sit.total_du)}</strong></div>
            <div><span>Déjà réglé</span><strong>{fcfa(sit.total_paye)}</strong></div>
            <div className={enRetard > 0 ? "warn" : ""}><span>{a.tCourant > 0 ? "En retard + mois en cours" : "En retard"}</span><strong>{fcfa(enRetard)}</strong></div>
            <div className="main"><span>Reste sur l'année</span><strong>{fcfa(sit.reste_annee)}</strong></div>
          </div>
        </section>
      )}
      {r.note && <p className="t-note">{r.note}</p>}
      {rectifie && <p className="t-note">Reçu rectifié le {date(rectifie)}.</p>}
      <footer className="t-foot">
        <div><span>Encaissé par</span><strong>{r.encaisse_par_nom || "—"}</strong></div>
        <div className="t-sign"><span>Signature et cachet</span></div>
      </footer>
      <p className="t-motto">{etab.slogan}</p>
    </article>
  );
}

// Plusieurs reçus à imprimer d'un coup (encaissement groupé) : /recus/lot?ids=1,2,3
export function RecusLot() {
  const s = useSession();
  const nav = useNavigate();
  const [p] = useSearchParams();
  const ids = (p.get("ids") || "").split(",").map(Number).filter(Boolean);
  const [deux, setDeux] = useState(false);
  const res = useQueries({ queries: ids.map((id) => ({ queryKey: ["recu", String(id)], queryFn: () => api.get(`/recus/${id}`) })) });
  const charge = res.filter((x) => x.data).length;
  if (charge < ids.length && !res.some((x) => x.error)) return <div className="loading"><div className="spinner" /><p className="small muted" style={{ marginTop: 12 }}>Préparation des reçus… {charge}/{ids.length}</p></div>;
  const etab = s.etablissement;
  const ok = res.filter((x) => x.data).map((x) => x.data);
  const total = ok.reduce((t, d) => t + d.recu.montant, 0);
  return (
    <div className="print-page">
      <style>{"@page { size: A5 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>{ok.length} reçus</strong> — {fcfa(total)}</span>
        <label className="check small"><input type="checkbox" checked={deux} onChange={(e) => setDeux(e.target.checked)} />Imprimer aussi les souches</label>
        <Partager format="A5" nom={`Recus-${ok.length}`} message={`${ok.length} reçus — ${fcfa(total)}`}
          destinataires={ok.filter((d) => !d.recu.annule).map((d) => ({ cle: d.recu.id, nom: `${d.recu.nom} ${d.recu.prenom}`, telephone: d.recu.telephone, eleve_id: d.recu.eleve_id, fichier: `Recu-${d.recu.numero}-${d.recu.nom}-${d.recu.prenom}`, message: `Bonjour, ${etab.nom} vous envoie le reçu n° ${d.recu.numero} de ${fcfa(d.recu.montant)} pour ${d.recu.prenom} ${d.recu.nom}.` }))} />
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      {res.some((x) => x.error) && <div className="alert" style={{ maxWidth: 640, margin: "0 auto 16px" }}>Certains reçus n'ont pas pu être chargés.</div>}
      <div className="tickets">
        {ok.map((d) => [
          <Ticket key={d.recu.id} r={d.recu} etab={etab} sit={d.situation} copie="Exemplaire parent" />,
          deux && <Ticket key={`${d.recu.id}s`} r={d.recu} etab={etab} sit={d.situation} copie="Souche — école" />,
        ])}
      </div>
    </div>
  );
}

export default function Recu() {
  const { id } = useParams();
  if (String(id).startsWith("h-")) return <RecuProvisoire qid={String(id).slice(2)} />;
  return <RecuServeur id={id} />;
}

// Reçu fait hors ligne : affiché depuis l'appareil, avec un numéro provisoire, jusqu'à l'envoi au serveur.
function RecuProvisoire({ qid }) {
  const s = useSession();
  const nav = useNavigate();
  const [it, setIt] = useState(undefined);
  useEffect(() => {
    let vivant = true;
    const charger = () => import("../lib/horsLigne").then(({ elementFile }) => elementFile(qid)).then((x) => {
      if (!vivant) return;
      if (x?.statut === "envoye" && x.resultat?.id) nav(`/recus/${x.resultat.id}`, { replace: true }); else setIt(x || null);
    });
    charger(); const t = setInterval(charger, 5000);
    return () => { vivant = false; clearInterval(t); };
  }, [qid, nav]);
  if (it === undefined) return <Spinner />;
  if (!it) return <div style={{ padding: 32 }}><ErrorBox error={new Error("Reçu provisoire introuvable sur cet appareil.")} /></div>;
  const etab = s.etablissement, a = it.apercu || {}, total = it.body.lignes.reduce((t, l) => t + Number(l.montant || 0), 0);
  return (
    <div className="print-page">
      <style>{"@page { size: A5 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow"><strong>Reçu provisoire {it.provisoire}</strong> — {it.statut === "refuse" ? "refusé par le serveur" : "en attente d'envoi"}</span>
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      <div className="tickets">
        <article className="ticket">
          <header className="t-head"><img src="/logo.png" alt="" /><div className="t-school"><strong>{etab.nom}</strong><span>{etab.adresse}</span><span>Tél. {etab.telephones}</span></div></header>
          <div className="t-prov">REÇU PROVISOIRE N° {it.provisoire} — saisi hors ligne le {new Date(it.cree_le).toLocaleString("fr-FR")}</div>
          <p><strong>Élève :</strong> {a.eleve || "—"}{a.matricule ? ` · ${a.matricule}` : ""}{a.classe ? ` · ${a.classe}` : ""}</p>
          <table className="t-table" style={{ width: "100%" }}><tbody>
            {(a.lignes || it.body.lignes).map((l, i) => <tr key={i}><td>{l.libelle || l.type}</td><td style={{ textAlign: "right" }}>{fcfa(l.montant)}</td></tr>)}
            <tr><td><strong>Total versé</strong></td><td style={{ textAlign: "right" }}><strong>{fcfa(total)}</strong></td></tr>
          </tbody></table>
          <p className="xs" style={{ marginTop: 6 }}>Montant en lettres : {enLettres(total)} francs CFA · Mode : {MODES[it.body.mode] || it.body.mode} · Date : {date(it.body.date_paiement || it.cree_le)}</p>
          <p className="xs muted" style={{ marginTop: 6 }}>Le reçu définitif (avec son numéro officiel) sera disponible dès le retour d'internet.</p>
          <footer className="t-foot"><div><span>Encaissé par</span><strong>{s.user?.prenom} {s.user?.nom}</strong></div><div className="t-sign"><span>Signature et cachet</span></div></footer>
        </article>
      </div>
    </div>
  );
}

function RecuServeur({ id }) {
  const s = useSession();
  const nav = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();
  const [annul, setAnnul] = useState(false);
  const [motif, setMotif] = useState("");
  const [deux, setDeux] = useState(false);
  const [edit, setEdit] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const [retrait, setRetrait] = useState(null);
  const [motifR, setMotifR] = useState("");
  const { data, isLoading, error } = useQuery({ queryKey: ["recu", id], queryFn: () => api.get(`/recus/${id}`) });

  if (isLoading) return <Spinner />;
  if (error) return <div style={{ padding: 32 }}><ErrorBox error={error} /></div>;
  const r = data.recu, etab = s.etablissement;
  const sit = data.situation, reste = sit.reste_annee;
  const det = analyse(sit);

  const annuler = async () => {
    try { await api.post(`/recus/${id}/annuler`, { motif }); toast(`Reçu ${r.numero} annulé`); ["recu", "recus", "situation", "eleve", "dashboard", "impayes", "caisse"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); setAnnul(false); }
    catch (e) { toast(e.message, "error"); }
  };
  const msg = `Bonjour, l'${etab.nom} confirme la réception de ${fcfa(r.montant)} pour ${r.prenom} ${r.nom} (${r.classe}), reçu n° ${r.numero} du ${date(r.date_paiement)}. Détail : ${r.lignes.map((l) => `${libelleLigne(l)} ${fcfa(l.montant)}`).join(", ")}.${det.frais.length ? ` Frais restants : ${det.frais.map((l) => `${libelleLigne(l)} ${fcfa(det.reste(l))}`).join(", ")}.` : ""}${det.retard.length ? ` Mois en retard : ${det.retard.map((l) => `${libelleLigne(l).replace("Mensualité ", "")} ${fcfa(det.reste(l))}`).join(", ")}.` : ""}${det.courant.length ? ` Mois en cours : ${det.courant.map((l) => `${libelleLigne(l).replace("Mensualité ", "")} ${fcfa(det.reste(l))}`).join(", ")}.` : ""} Reste sur l'année : ${fcfa(reste)}. Merci.`;

  return (
    <div className="print-page">
      <style>{"@page { size: A5 portrait; margin: 0; }"}</style>
      <div className="print-bar">
        <button className="btn" onClick={() => nav(-1)}><ArrowLeft size={17} />Retour</button>
        <span className="grow" />
        <label className="check small"><input type="checkbox" checked={deux} onChange={(e) => setDeux(e.target.checked)} />Imprimer aussi la souche</label>
        {!r.annule && <Partager format="A5" nom={`Recu-${r.numero}-${r.nom}-${r.prenom}`} telephone={r.telephone} eleveId={r.eleve_id} message={msg} />}
        {data.modifiable && <button className="btn" onClick={() => setEdit(true)}><Pencil size={17} />Modifier</button>}
        {data.supprimable && <button className="btn danger" onClick={() => setSuppr(true)}><Trash2 size={17} />Supprimer</button>}
        {s.peut("finances.annuler") && !r.annule && <button className="btn danger" onClick={() => setAnnul(true)}><Ban size={17} />Annuler</button>}
        <button className="btn primary" onClick={() => window.print()}><Printer size={17} />Imprimer</button>
      </div>
      {r.annule && <div className="alert" style={{ maxWidth: 640, margin: "0 auto 16px" }}>Reçu annulé le {dateHeure(r.annule_le)} par {r.annule_par_nom} — motif : {r.annule_motif}</div>}
      <div className="tickets">
        <Ticket r={r} etab={etab} sit={sit} copie="Exemplaire parent" rectifie={data.historique?.[0]?.created_at} />
        {deux && <Ticket r={r} etab={etab} sit={sit} copie="Souche — école" rectifie={data.historique?.[0]?.created_at} />}
      </div>
      {data.modifiable && !r.lignes.some((l) => l.type === "article") && (
        <div className="card historique">
          <div className="card-head" style={{ paddingBottom: 6 }}><MinusCircle size={18} /><h3>Retirer une ligne enregistrée par erreur</h3></div>
          <p className="small muted" style={{ padding: "0 20px 10px" }}>{r.lignes.length > 1
            ? "Une mensualité ou un frais coché par erreur ? Retirez seulement cette ligne : le reste du reçu est conservé et le mois redevient « à payer »."
            : "Ce reçu n'a qu'une seule ligne : pour l'enlever, utilisez « Supprimer » (le jour même) ou « Annuler » en haut de la page."}</p>
          {r.lignes.length > 1 && <ul className="feed">
            {r.lignes.map((l) => (
              <li key={l.id} style={{ cursor: "default", alignItems: "center" }}>
                <div className="grow"><strong>{libelleLigne(l)}</strong><span>{fcfa(l.montant)}</span></div>
                <button className="btn sm danger" onClick={() => { setRetrait(l); setMotifR(""); }}><MinusCircle size={15} />Retirer</button>
              </li>
            ))}
          </ul>}
        </div>
      )}
      {data.historique?.length > 0 && (
        <div className="card historique">
          <div className="card-head" style={{ paddingBottom: 12 }}><History size={18} /><h3>Historique des corrections</h3></div>
          <ul className="feed">
            {data.historique.map((h) => (
              <li key={h.id} style={{ cursor: "default", alignItems: "flex-start" }}>
                <div className="grow">
                  <strong>{dateHeure(h.created_at)} — {h.par}</strong>
                  <span>Motif : {h.motif}</span>
                  <div className="small" style={{ marginTop: 6 }}>
                    <span className="muted">Avant : </span>{fcfa(h.avant.montant)} ({MODES[h.avant.mode]}) — {(h.avant.lignes || []).map(libelleLigne).join(", ")}<br />
                    <span className="muted">Après : </span>{fcfa(h.apres.montant)} ({MODES[h.apres.mode]}) — {(h.apres.lignes || []).map(libelleLigne).join(", ")}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {suppr && <Confirm danger title={`Supprimer le reçu ${r.numero} ?`} confirmLabel="Supprimer définitivement"
        message={`Le reçu de ${fcfa(r.montant)} pour ${r.prenom} ${r.nom} sera effacé et les mois ou frais redeviendront « à payer ». Utilisez cette option uniquement pour une erreur faite aujourd'hui à l'encaissement. La suppression reste tracée dans le journal.`}
        onConfirm={async () => {
          try {
            const x = await api.del(`/recus/${id}`);
            toast(`Reçu ${r.numero} supprimé`);
            ["recus", "situation", "eleve", "dashboard", "impayes", "caisse", "service", "rapport", "factures"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            nav(`/eleves/${x.eleve_id}`, { replace: true });
          } catch (e) { toast(e.message, "error"); setSuppr(false); }
        }} onClose={() => setSuppr(false)} />}
      {edit && <Encaissement recu={r} inscriptionId={r.inscription_id} eleve={r} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
      {retrait && (
        <Modal title={`Retirer « ${libelleLigne(retrait)} » ?`} onClose={() => setRetrait(null)} footer={<>
          <button className="btn" onClick={() => setRetrait(null)}>Garder</button>
          <button className="btn danger" disabled={!motifR.trim()} onClick={async () => {
            try {
              await api.post(`/recus/${id}/retirer-ligne`, { paiement_id: retrait.id, motif: motifR });
              toast(`${libelleLigne(retrait)} retiré(e) du reçu ${r.numero}`);
              ["recu", "recus", "situation", "eleve", "dashboard", "impayes", "caisse", "service", "rapport", "factures"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
              setRetrait(null);
            } catch (e) { toast(e.message, "error"); }
          }}>Retirer {fcfa(retrait.montant)}</button>
        </>}>
          <div className="stack" style={{ gap: 14 }}>
            <p>Le reçu {r.numero} passera de <strong>{fcfa(r.montant)}</strong> à <strong>{fcfa(r.montant - retrait.montant)}</strong>. {retrait.type === "mensualite" ? `${libelleLigne(retrait).replace("Mensualité ", "Le mois de ")} redeviendra « à payer ».` : "Ce montant redeviendra « à payer »."} La correction est gardée dans l'historique du reçu.</p>
            <Field label="Motif" required><Input value={motifR} onChange={(e) => setMotifR(e.target.value)} autoFocus placeholder="Mois coché par erreur…" /></Field>
          </div>
        </Modal>
      )}
      {annul && (
        <Modal title={`Annuler le reçu ${r.numero}`} onClose={() => setAnnul(false)} footer={<>
          <button className="btn" onClick={() => setAnnul(false)}>Garder le reçu</button>
          <button className="btn danger" onClick={annuler} disabled={!motif.trim()}>Annuler le reçu</button>
        </>}>
          <div className="stack" style={{ gap: 14 }}>
            <p>Le reçu restera visible, barré, et son montant sera retiré des totaux. Cette action est enregistrée dans le journal.</p>
            <Field label="Motif" required><Input value={motif} onChange={(e) => setMotif(e.target.value)} autoFocus placeholder="Erreur de montant, doublon…" /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
