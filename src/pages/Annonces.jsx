import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, Plus, Pencil, Trash2, Save, Pin, MessageCircle, Paperclip, Upload, FileText, Eye, Users, GraduationCap, AlertTriangle, Archive, X } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { date, today } from "../lib/format";
import { Modal, Field, Input, Select, Textarea, Spinner, ErrorBox, Empty, Confirm, PageHead, useToast } from "../components/ui";
import { lienWa, TYPES_FICHIERS } from "../components/Partager";

const ORIGINE = /^https?:$/.test(location.protocol) ? location.origin : "https://ecole-gestion-eta.vercel.app";
export const lienFichier = (a) => (a.fichier_jeton ? `${ORIGINE}/api/v2/annonces/fichier/${a.fichier_jeton}` : null);
const CIBLES = { tous: "Tout le personnel", enseignants: "Enseignants", administration: "Administration" };
const taille = (o) => (o > 1024 * 1024 ? `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);
const quand = (d) => {
  const x = new Date(d);
  return `${date(d)} à ${String(x.getHours()).padStart(2, "0")}h${String(x.getMinutes()).padStart(2, "0")}`;
};
const lireDataUrl = (file) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ko(new Error("Lecture du fichier impossible.")); r.readAsDataURL(file); });

// Texte prêt à coller dans un groupe WhatsApp (parents, personnel)
const texteWhatsApp = (a, etab) => [
  a.importance === "importante" ? "⚠️ *ANNONCE IMPORTANTE*" : "📢 *ANNONCE*",
  `*${a.titre}*`,
  "",
  a.contenu || null,
  lienFichier(a) ? `\n📎 ${a.fichier_nom} : ${lienFichier(a)}` : null,
  a.pour_parents ? `\nToutes les annonces de l'école dans l'Espace parents : ${ORIGINE}/parents` : null,
  "",
  `— La Direction, ${etab?.nom || "l'école"}`,
].filter((x) => x !== null).join("\n");

export function Destinataires({ a }) {
  return (
    <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
      {a.pour_personnel && <span className="badge teal"><Users size={12} />{CIBLES[a.pour_personnel]}</span>}
      {a.pour_parents && <span className="badge gold"><GraduationCap size={12} />Parents{a.classes_noms?.length ? ` : ${a.classes_noms.join(", ")}` : " : toutes les classes"}</span>}
    </span>
  );
}

export default function Annonces() {
  const s = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [archives, setArchives] = useState(false);
  const [form, setForm] = useState(null);
  const [del, setDel] = useState(null);
  const [lecteurs, setLecteurs] = useState(null);
  const { data, isLoading, error } = useQuery({ queryKey: ["annonces", archives], queryFn: () => api.get("/annonces", { archives: archives ? 1 : "" }) });
  const gere = !!data?.gere;
  const rows = data?.rows || [];
  // Les annonces affichées sont marquées comme lues
  const marque = useRef(new Set());
  useEffect(() => {
    const a_lire = rows.filter((a) => !a.lue && !marque.current.has(a.id));
    if (!a_lire.length) return;
    a_lire.forEach((a) => marque.current.add(a.id));
    Promise.all(a_lire.map((a) => api.post(`/annonces/${a.id}/lu`).catch(() => {}))).then(() => qc.invalidateQueries({ queryKey: ["annonces-non-lues"] }));
  }, [rows, qc]);
  const supprimer = async () => {
    try { await api.del(`/annonces/${del.id}`); toast("Annonce supprimée"); qc.invalidateQueries({ queryKey: ["annonces"] }); }
    catch (e) { toast(e.message, "error"); }
    setDel(null);
  };
  const auj = today();
  return (
    <>
      <PageHead title="Annonces" sub={gere ? "Informez le personnel et les parents : notes de service, rappels, changements d'horaire, événements" : "Les informations de l'école"}>
        {gere && <button className="btn" onClick={() => setArchives(!archives)}><Archive size={16} />{archives ? "Masquer les anciennes" : "Voir les anciennes"}</button>}
        {gere && <button className="btn primary" onClick={() => setForm({})}><Plus size={17} />Nouvelle annonce</button>}
      </PageHead>
      {isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : !rows.length ? (
        <div className="card"><Empty icon={Megaphone} title="Aucune annonce" action={gere && <button className="btn primary" onClick={() => setForm({})}><Plus size={16} />Publier une annonce</button>}>
          {gere ? "Publiez une information : le personnel la voit en se connectant, les parents dans leur espace. Vous savez ensuite qui l'a lue." : "Les annonces de la direction s'afficheront ici."}
        </Empty></div>
      ) : (
        <div className="stack" style={{ gap: 14 }}>
          {rows.map((a) => {
            const expiree = a.expire_le && String(a.expire_le).slice(0, 10) < auj;
            return (
              <article key={a.id} className="card" style={{ borderLeft: `4px solid ${a.importance === "importante" ? "var(--coral)" : a.epinglee ? "var(--gold)" : "var(--teal)"}`, opacity: expiree ? 0.6 : 1 }}>
                <div className="card-body stack" style={{ gap: 10 }}>
                  <div className="between" style={{ gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
                    <div style={{ flex: "1 1 260px" }}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 6 }}>
                        {a.epinglee && <span className="badge gold"><Pin size={12} />Épinglée</span>}
                        {a.importance === "importante" && <span className="badge coral"><AlertTriangle size={12} />Importante</span>}
                        {!a.lue && !gere && <span className="badge teal">Nouveau</span>}
                        {expiree && <span className="badge">Terminée</span>}
                      </div>
                      <h3 style={{ margin: 0, fontSize: 18 }}>{a.titre}</h3>
                      <div className="xs muted" style={{ marginTop: 4 }}>{quand(a.created_at)}{a.auteur ? ` · ${a.auteur}` : ""}{a.expire_le ? ` · affichée jusqu'au ${date(a.expire_le)}` : ""}</div>
                    </div>
                    {gere && <div style={{ display: "flex", gap: 4 }}>
                      <button className="btn sm ghost icon" onClick={() => setForm(a)} aria-label="Modifier"><Pencil size={15} /></button>
                      <button className="btn sm ghost icon" onClick={() => setDel(a)} aria-label="Supprimer"><Trash2 size={15} /></button>
                    </div>}
                  </div>
                  {a.contenu && <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{a.contenu}</div>}
                  {a.fichier_jeton && <a className="pick" href={lienFichier(a)} target="_blank" rel="noreferrer" style={{ maxWidth: 420 }}>
                    <span className="avatar"><Paperclip size={18} /></span>
                    <div className="grow"><strong style={{ wordBreak: "break-all" }}>{a.fichier_nom}</strong><span>{taille(a.fichier_taille || 0)} · ouvrir</span></div>
                  </a>}
                  {gere && <div className="between" style={{ gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--line)", paddingTop: 10 }}>
                    <Destinataires a={a} />
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button className="btn sm" onClick={() => setLecteurs(a)}><Eye size={14} />Lue : {a.pour_personnel ? `${a.lectures_personnel} au personnel` : ""}{a.pour_personnel && a.pour_parents ? " · " : ""}{a.pour_parents ? `${a.lectures_parents} parent${a.lectures_parents > 1 ? "s" : ""}` : ""}</button>
                      <a className="btn sm wa" href={lienWa(null, texteWhatsApp(a, s.etablissement))} target="_blank" rel="noreferrer"><MessageCircle size={14} />Relayer sur WhatsApp</a>
                    </div>
                  </div>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {form && <AnnonceForm a={form.id ? form : null} onClose={() => setForm(null)} />}
      {lecteurs && <Lecteurs a={lecteurs} onClose={() => setLecteurs(null)} />}
      {del && <Confirm danger title="Supprimer cette annonce ?" confirmLabel="Supprimer" message={`« ${del.titre} » disparaîtra pour le personnel et les parents.`} onConfirm={supprimer} onClose={() => setDel(null)} />}
    </>
  );
}

function AnnonceForm({ a, onClose }) {
  const s = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef(null);
  const classes = useQuery({ queryKey: ["classes", s.anneeActive?.id], queryFn: () => api.get("/classes", { annee_id: s.anneeActive?.id }) });
  const [v, setV] = useState({
    titre: a?.titre || "", contenu: a?.contenu || "", importance: a?.importance || "normale", epinglee: !!a?.epinglee,
    pour_personnel: a ? a.pour_personnel || "" : "tous", pour_parents: a ? !!a.pour_parents : false, expire_le: a?.expire_le?.slice(0, 10) || "",
  });
  const [cl, setCl] = useState(new Set(a?.classes || []));
  const [file, setFile] = useState(null);
  const [retirer, setRetirer] = useState(false);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const choisir = (f) => {
    setError(null);
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) { setError(new Error("Fichier trop lourd : 3 Mo au maximum.")); return; }
    setFile(f); setRetirer(false);
  };
  const enregistrer = async () => {
    setError(null);
    if (!v.pour_personnel && !v.pour_parents) { setError(new Error("Choisissez qui reçoit l'annonce : le personnel, les parents, ou les deux.")); return; }
    setBusy(true);
    try {
      const body = { ...v, pour_personnel: v.pour_personnel || null, expire_le: v.expire_le || null, classes: v.pour_parents ? [...cl] : [] };
      if (file) Object.assign(body, { fichier: await lireDataUrl(file), fichier_nom: file.name });
      else if (retirer) body.fichier = null;
      if (a) await api.put(`/annonces/${a.id}`, body); else await api.post("/annonces", body);
      qc.invalidateQueries({ queryKey: ["annonces"] });
      toast(a ? "Annonce modifiée" : "Annonce publiée");
      onClose();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const fichierActuel = a?.fichier_jeton && !retirer && !file;
  return (
    <Modal title={a ? "Modifier l'annonce" : "Nouvelle annonce"} icon={<Megaphone size={20} />} wide onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Annuler</button>
      <button className="btn primary" onClick={enregistrer} disabled={busy || !v.titre.trim()}><Save size={16} />{busy ? "Publication…" : a ? "Enregistrer" : "Publier"}</button>
    </>}>
      <div className="stack" style={{ gap: 16 }}>
        <ErrorBox error={error} />
        <Field label="Titre" required><Input value={v.titre} onChange={set("titre")} placeholder="Ex. Sortie anticipée vendredi à 12h" maxLength={200} /></Field>
        <Field label="Message"><Textarea rows={7} value={v.contenu} onChange={set("contenu")} placeholder="Écrivez l'information à transmettre…" /></Field>
        <div className="grid g2">
          <Field label="Pour le personnel">
            <Select value={v.pour_personnel} onChange={set("pour_personnel")}>
              <option value="">— Pas pour le personnel —</option>
              {Object.entries(CIBLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Pour les parents">
            <label style={{ display: "flex", gap: 10, alignItems: "center", height: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={v.pour_parents} onChange={set("pour_parents")} />
              <span>Afficher dans l'Espace parents</span>
            </label>
          </Field>
        </div>
        {v.pour_parents && (
          <Field label="Classes concernées" hint="Sans classe cochée, l'annonce est pour les parents de toutes les classes.">
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className={`btn sm ${cl.size ? "ghost" : "primary"}`} onClick={() => setCl(new Set())}>Toutes les classes</button>
              {(classes.data || []).map((c) => (
                <button key={c.id} type="button" className={`btn sm ${cl.has(c.id) ? "primary" : ""}`}
                  onClick={() => { const n = new Set(cl); n.has(c.id) ? n.delete(c.id) : n.add(c.id); setCl(n); }}>{c.nom}</button>
              ))}
            </div>
          </Field>
        )}
        <div className="grid g3">
          <Field label="Importance"><Select value={v.importance} onChange={set("importance")}><option value="normale">Normale</option><option value="importante">Importante (en rouge)</option></Select></Field>
          <Field label="Afficher jusqu'au" hint="Vide : toujours affichée."><Input type="date" value={v.expire_le} onChange={set("expire_le")} /></Field>
          <Field label="Position">
            <label style={{ display: "flex", gap: 10, alignItems: "center", height: 44, cursor: "pointer" }}>
              <input type="checkbox" checked={v.epinglee} onChange={set("epinglee")} /><span>Épingler en haut</span>
            </label>
          </Field>
        </div>
        <Field label="Pièce jointe" hint="PDF, photo, Word, Excel ou PowerPoint — 3 Mo au maximum.">
          <input ref={input} type="file" accept={TYPES_FICHIERS} hidden onChange={(e) => { choisir(e.target.files?.[0]); e.target.value = ""; }} />
          {file || fichierActuel ? (
            <div className="pick" style={{ cursor: "default" }}>
              <span className="avatar"><FileText size={18} /></span>
              <div className="grow"><strong style={{ wordBreak: "break-all" }}>{file ? file.name : a.fichier_nom}</strong><span>{taille(file ? file.size : a.fichier_taille || 0)}</span></div>
              <button className="btn sm ghost" onClick={() => input.current?.click()}>Changer</button>
              <button className="btn sm ghost icon" onClick={() => { setFile(null); if (a?.fichier_jeton) setRetirer(true); }} aria-label="Retirer"><X size={15} /></button>
            </div>
          ) : <button className="btn" style={{ justifyContent: "center", height: 56, borderStyle: "dashed" }} onClick={() => input.current?.click()}><Upload size={18} />Joindre un fichier</button>}
        </Field>
      </div>
    </Modal>
  );
}

function Lecteurs({ a, onClose }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["annonce-lecteurs", a.id], queryFn: () => api.get(`/annonces/${a.id}/lecteurs`) });
  const Liste = ({ titre, rows, sous }) => (
    <div>
      <div className="small" style={{ fontWeight: 700, marginBottom: 6 }}>{titre} ({rows.length})</div>
      {!rows.length ? <p className="small muted">Personne pour le moment.</p> : (
        <div className="table-wrap" style={{ maxHeight: 260, overflowY: "auto" }}><table className="table"><tbody>
          {rows.map((r, i) => <tr key={i}><td><strong>{r.nom}</strong>{sous(r) && <div className="xs muted">{sous(r)}</div>}</td><td className="r xs muted">{quand(r.lu_le)}</td></tr>)}
        </tbody></table></div>
      )}
    </div>
  );
  return (
    <Modal title={`Qui a lu « ${a.titre} »`} icon={<Eye size={20} />} onClose={onClose} footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      {isLoading ? <Spinner /> : error ? <ErrorBox error={error} /> : (
        <div className="stack" style={{ gap: 16 }}>
          {a.pour_personnel && <Liste titre="Personnel" rows={data.personnel} sous={() => null} />}
          {a.pour_parents && <Liste titre="Parents (par élève)" rows={data.parents} sous={(r) => r.classe} />}
        </div>
      )}
    </Modal>
  );
}
