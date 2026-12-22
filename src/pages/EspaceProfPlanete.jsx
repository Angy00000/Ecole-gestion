// Espace enseignant, sur téléphone comme sur ordinateur : le cahier journal de sa classe (activité de chaque créneau)
// et les tests de remédiation. L'enseignant remplit ; la direction garde le visa (page PLANETE).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CalendarDays, Stamp, Save } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { Spinner, ErrorBox, Empty, Textarea, useToast, PageHead } from "../components/ui";
import { Semaine, Remediation, aujourdhui, lundiDe, dateFr } from "./PlaneteSuivi";
import { ChoixObjectif, useProgrammeClasse } from "./Programme";
import { activitesDuCreneau } from "../../api/v2/_programme.mjs";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];

// Classes de l'enseignant (sa classe, ou celles qu'on lui a ouvertes), avec un choix s'il en a plusieurs.
function useMesClasses() {
  const s = useSession();
  const q = useQuery({ queryKey: ["classes", s.annee?.id], queryFn: () => api.get("/classes", { annee_id: s.annee?.id }) });
  const [choix, setChoix] = useState(null);
  const classe = q.data?.find((c) => c.id === choix) || q.data?.[0];
  const Choix = () => (q.data?.length > 1
    ? <div className="seg" style={{ flexWrap: "wrap" }}>{q.data.map((c) => <button key={c.id} type="button" className={c.id === classe?.id ? "on" : ""} onClick={() => setChoix(c.id)}>{c.nom}</button>)}</div>
    : null);
  return { q, classe, Choix };
}

export function MonCahierJournal() {
  const s = useSession(), toast = useToast(), qc = useQueryClient();
  const { q: cq, classe, Choix } = useMesClasses();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [txt, setTxt] = useState({});
  const [busy, setBusy] = useState(null);
  const q = useQuery({ queryKey: ["planete", "cahier", classe?.id, lundi], queryFn: () => api.get("/planete/cahier", { classe_id: classe.id, semaine: lundi }), enabled: !!classe });
  // Programme officiel (module « programme ») : l'enseignant relie chaque créneau à un objectif du programme de sa classe.
  const pq = useProgrammeClasse(s.module("programme") ? classe?.id : null);
  if (cq.isLoading) return <Spinner />;
  if (cq.error) return <ErrorBox error={cq.error} />;
  if (!classe) return <Empty icon={CalendarDays} title="Aucune classe ne vous est encore attribuée">Demandez à la direction de vous attribuer votre classe.</Empty>;
  const d = q.data;
  const jours = d?.semaine?.jours || [];
  const entree = (c, j) => (d?.entrees || []).find((e) => e.emploi_id === c.id && e.date_seance === j);
  const ecrit = s.peut("pedagogie.ecrire") && d?.cahier_pret && !s.lectureSeule;
  const garder = async (c, j) => {
    const k = `${c.id}|${j}`;
    if (!(k in txt) || (txt[k] || "") === (entree(c, j)?.contenu || "")) return;
    setBusy(k);
    try {
      await api.put("/planete/cahier", { emploi_id: c.id, date: j, contenu: txt[k] || "" });
      await qc.invalidateQueries({ queryKey: ["planete", "cahier", classe.id, lundi] });
      setTxt((x) => { const y = { ...x }; delete y[k]; return y; });
      toast("Enregistré");
    } catch (e) { toast(e.message, "error"); }
    setBusy(null);
  };
  const choisirObjectif = async (c, j, id) => {
    const k = `${c.id}|${j}`, e = entree(c, j);
    const avant = pq.data?.objectifs?.find((o) => o.id === e?.objectif_id);
    const texte = k in txt ? txt[k] : e?.contenu || "";
    // Texte vide ou encore égal à l'intitulé de l'objectif d'avant : l'intitulé du nouvel objectif le remplace.
    const contenu = !texte || (avant && texte === avant.intitule) ? "" : texte;
    setBusy(k);
    try {
      await api.put("/planete/cahier", { emploi_id: c.id, date: j, contenu, objectif_id: id });
      await Promise.all([qc.invalidateQueries({ queryKey: ["planete", "cahier", classe.id, lundi] }), qc.invalidateQueries({ queryKey: ["programme", "classe", classe.id] })]);
      setTxt((x) => { const y = { ...x }; delete y[k]; return y; });
      toast(id ? "Objectif enregistré" : "Objectif retiré");
    } catch (err) { toast(err.message, "error"); }
    setBusy(null);
  };
  const nomObjectif = (id) => pq.data?.objectifs?.find((o) => o.id === id)?.intitule;
  return (
    <>
      <PageHead title="Cahier journal" sub={`Classe de ${classe.nom} · ce que vous avez fait à chaque créneau de l'emploi du temps`} />
      <div className="stack" style={{ gap: 14 }}>
        <Choix />
        <Semaine lundi={lundi} onChange={setLundi} />
        {d?.visa
          ? <div className="alert" style={{ alignItems: "center" }}><Stamp size={18} /><span>Semaine visée par la direction{d.visa.par ? ` (${d.visa.par})` : ""} le {dateFr(d.visa.le)}.</span></div>
          : d && <p className="small muted" style={{ margin: 0 }}>La direction vise la semaine une fois le cahier rempli.</p>}
        {d && !d.cahier_pret && <div className="alert">Le cahier journal n'est pas encore activé pour l'école : la direction s'en occupe.</div>}
        {q.isLoading ? <Spinner /> : q.error ? <ErrorBox error={q.error} /> : !d.creneaux.length
          ? <Empty icon={CalendarDays} title="Pas encore d'emploi du temps">Le cahier journal suit les créneaux de l'emploi du temps de votre classe. La direction le saisit.</Empty>
          : JOURS.map((nom, i) => {
            const cr = d.creneaux.filter((c) => c.jour === i + 1);
            if (!cr.length) return null;
            const j = jours[i];
            const faits = cr.filter((c) => entree(c, j)).length;
            const passe = j && j <= aujourdhui();
            return (
              <div className="card" key={nom}>
                <div className="card-head"><h3>{nom} {dateFr(j)}</h3><span className={`badge ${faits === cr.length ? "green" : passe ? "coral" : ""}`}>{faits} / {cr.length}</span></div>
                <div className="card-body stack" style={{ gap: 12 }}>
                  {cr.map((c) => {
                    const e = entree(c, j), k = `${c.id}|${j}`, v = k in txt ? txt[k] : e?.contenu || "";
                    return (
                      <div key={c.id}>
                        <div className="row small" style={{ gap: 8, alignItems: "center", marginBottom: 4 }}>
                          <span className="muted nw">{c.heure_debut} - {c.heure_fin}</span><strong style={{ flex: 1 }}>{c.activite}</strong>
                          {busy === k ? <Save size={15} className="muted" /> : e ? <CheckCircle2 size={16} style={{ color: "var(--green)" }} /> : null}
                        </div>
                        {ecrit
                          ? <Textarea rows={2} value={v} placeholder="Leçon, objectif, ce qui a été fait…" onChange={(ev) => setTxt((x) => ({ ...x, [k]: ev.target.value }))} onBlur={() => garder(c, j)} style={!v && passe ? { borderColor: "var(--coral)" } : undefined} />
                          : <div className={v ? "small" : "small muted"}>{v || "Non renseignée"}</div>}
                        {ecrit && pq.data?.objectifs?.length > 0 && <ChoixObjectif programme={pq.data} mois={j?.slice(0, 7)} activites={activitesDuCreneau(c.activite)} value={e?.objectif_id} disabled={busy === k} onChange={(id) => choisirObjectif(c, j, id)} />}
                        {!ecrit && e?.objectif_id && nomObjectif(e.objectif_id) && <div className="xs muted">Objectif du programme : {nomObjectif(e.objectif_id)}</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        {ecrit && <p className="small muted" style={{ margin: 0 }}>Chaque activité s'enregistre dès que vous quittez la case.</p>}
      </div>
    </>
  );
}

export function MaRemediation() {
  const { q, classe, Choix } = useMesClasses();
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorBox error={q.error} />;
  return (
    <>
      <PageHead title="Remédiation" sub="Tests de positionnement en lecture et en mathématiques, puis les groupes de besoins de votre classe" />
      <div className="stack" style={{ gap: 14 }}>
        <Choix />
        {classe ? <Remediation key={classe.id} classeDefaut={classe.id} /> : <Empty icon={CalendarDays} title="Aucune classe ne vous est encore attribuée">Demandez à la direction de vous attribuer votre classe.</Empty>}
      </div>
    </>
  );
}
