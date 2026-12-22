import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { UserPlus, Users, Wallet, CalendarDays, ArrowUpRight, TrendingUp, Utensils, Sparkles, School, ChevronRight, AlertTriangle, PenLine, CalendarCheck, Eye, EyeOff } from "lucide-react";
import { TYPES_COURTS } from "../lib/format";
import { api } from "../lib/api";
import Conformite from "../components/Conformite";
import { useSession } from "../lib/session";
import { fcfa, date, initiales, nombre, CYCLES } from "../lib/format";
import Raccourcis from "../components/Raccourcis";
import { LayoutGrid, BarChart3 } from "lucide-react";
import { Spinner, ErrorBox, Empty } from "../components/ui";
import { Ring, Donut, ClassBars, AreaChart } from "../components/charts";
import MiseEnRoute from "../components/MiseEnRoute";

const TYPES = { inscription: "Inscription", uniforme: "Uniforme", mensualite: "Mensualité", cantine: "Cantine", cantine_mois: "Cantine (mois)", cours_soir: "Cours du soir", fournitures: "Fournitures", cours_vacances: "Cours de vacances", autre: "Autre" };
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

function progression(annee) {
  if (!annee) return { pct: 0, label: "" };
  const now = new Date(), d = new Date(annee.debut), f = new Date(annee.fin);
  if (now < d) { const j = Math.ceil((d - now) / 864e5); return { pct: 0, big: `J-${j}`, label: "avant la rentrée" }; }
  if (now > f) return { pct: 1, big: "100 %", label: "année terminée" };
  const p = (now - d) / (f - d);
  return { pct: p, big: `${Math.round(p * 100)} %`, label: "de l'année écoulée" };
}

// Mode discret : les montants sont masqués (choix gardé sur l'appareil).
const CLE_DISCRET = "eg2_discret";
const lireDiscret = () => { try { return localStorage.getItem(CLE_DISCRET) === "1"; } catch { return false; } };
const MASQUE = "• • • • •";

function Kpi({ icon: Icon, tone, label, value, unit, sub }) {
  return (
    <div className="card kpi c3">
      <div className="top"><span className="label">{label}</span><span className={`ic ${tone}`}><Icon size={21} /></span></div>
      <div className="value">{value}{unit && <small>{unit}</small>}</div>
      <div className="sub">{sub}</div>
    </div>
  );
}

export default function Dashboard() {
  const s = useSession();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const vue = params.get("vue") === "cartes" ? "cartes" : "tableau";
  const choisirVue = (v) => setParams(v === "cartes" ? { vue: "cartes" } : {}, { replace: true });
  const [discret, setDiscretState] = useState(lireDiscret);
  const setDiscret = (v) => { setDiscretState(v); try { localStorage.setItem(CLE_DISCRET, v ? "1" : "0"); } catch { /* rien */ } };
  const F = (n) => (discret ? MASQUE : n);
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard", s.annee?.id],
    queryFn: () => api.get("/dashboard", { annee_id: s.annee?.id }),
  });
  // Régularisation des données élèves pour PLANETE (comme le tableau de bord de la plateforme de l'État).
  const pl = useQuery({ queryKey: ["planete", "resume"], queryFn: () => api.get("/planete/resume"), enabled: s.peut("eleves.lire"), staleTime: 5 * 60e3 });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const e = data.effectif, f = data.finances;
  const now = new Date();
  const salut = now.getHours() < 12 ? "Bonjour" : now.getHours() < 18 ? "Bon après-midi" : "Bonsoir";
  const prog = progression(s.annee);
  const capa = data.classes.reduce((t, c) => t + (c.capacite || 0), 0);

  const derniere = s.etablissement?.derniere_sauvegarde;
  const rappel = s.peut("etablissement.ecrire") && (!derniere || Date.now() - new Date(derniere) > 7 * 864e5);
  return (
    <div className="accueil" style={{ marginTop: 14 }}>
      <section className="hero lattice">
        <div className="grow">
          <span className="date"><CalendarDays size={15} />{JOURS[now.getDay()]} {now.getDate()} {MOIS[now.getMonth()]} {now.getFullYear()}</span>
          {f && <button className="btn sm glass" style={{ float: "right", marginTop: -4 }} onClick={() => setDiscret(!discret)} aria-pressed={discret} title={discret ? "Afficher les montants" : "Masquer les montants (discrétion)"}>
            {discret ? <Eye size={15} /> : <EyeOff size={15} />}<span className="hide-m">{discret ? "Afficher les chiffres" : "Masquer les chiffres"}</span>
          </button>}
          <h2>{salut} {s.user.prenom}</h2>
          <p>Année scolaire {s.annee?.libelle} · {nombre(e.total)} élève{e.total > 1 ? "s" : ""} inscrit{e.total > 1 ? "s" : ""} dans {data.classes.length} classes{capa ? ` pour ${capa} places` : ""}.</p>
          <div className="actions">
            {s.peut("eleves.ecrire") && <Link className="btn gold" to="/eleves?nouveau=1"><UserPlus size={18} />Inscrire un élève</Link>}
            <Link className="btn glass" to="/eleves"><Users size={18} />Voir les élèves</Link>
            {s.peut("pedagogie.ecrire") && !s.peut("finances.lire") ? <>
              <Link className="btn glass" to="/notes"><PenLine size={18} />Saisir des notes</Link>
              {s.peut("absences.ecrire") && <Link className="btn glass" to="/absences"><CalendarCheck size={18} />Faire l'appel</Link>}
            </> : <Link className="btn glass" to="/classes"><School size={18} />{s.peut("finances.lire") ? "Classes et tarifs" : "Classes"}</Link>}
          </div>
        </div>
        <div className="hero-ring">
          <Ring value={prog.pct} />
          <div className="in"><strong>{prog.big}</strong><span>{prog.label}</span></div>
        </div>
      </section>
      {/* Accueil partagé en deux : les cartes « Où aller » et le tableau de bord (chiffres).
          Grand écran : tableau de bord à gauche, cartes à droite. Téléphone et tablette : deux onglets, chacun en haut de la page. */}
      <div className="seg accueil-onglets" role="tablist">
        <button role="tab" aria-selected={vue === "tableau"} className={vue === "tableau" ? "on" : ""} onClick={() => choisirVue("tableau")}><BarChart3 size={16} />Tableau de bord</button>
        <button role="tab" aria-selected={vue === "cartes"} className={vue === "cartes" ? "on" : ""} onClick={() => choisirVue("cartes")}><LayoutGrid size={16} />Où aller</button>
      </div>
      <div className={`accueil-split vue-${vue}`}>
        <div className="dash accueil-tdb">
          <h2 className="accueil-tdb-titre c12">Tableau de bord</h2>
      <MiseEnRoute />
      {s.module("planete") && pl.data?.totaux && (() => {
        const t = pl.data.totaux, sans = t.sans_extrait.f + t.sans_extrait.g, dates = t.dates_invalides + t.sans_date;
        const points = [
          !pl.data.code_ecole && "code école PLANETE à saisir",
          t.incomplets > 0 && `${t.incomplets} élève${t.incomplets > 1 ? "s" : ""} à compléter`,
          dates > 0 && `${dates} date${dates > 1 ? "s" : ""} de naissance à corriger`,
          t.sans_lieu > 0 && `${t.sans_lieu} lieu${t.sans_lieu > 1 ? "x" : ""} de naissance manquant${t.sans_lieu > 1 ? "s" : ""}`,
          t.extrait_inconnu > 0 && `${t.extrait_inconnu} extrait${t.extrait_inconnu > 1 ? "s" : ""} non renseigné${t.extrait_inconnu > 1 ? "s" : ""}`,
          sans > 0 && `${sans} élève${sans > 1 ? "s" : ""} sans acte de naissance`,
          pl.data.remplie && pl.data.remplie.pct < 100 && `fiche école remplie à ${pl.data.remplie.pct} %`,
        ].filter(Boolean);
        if (!points.length) return null;
        return (
          <div className="alert c12" style={{ margin: 0, alignItems: "center", border: "2px solid var(--coral)", fontSize: 14 }}>
            <AlertTriangle size={22} />
            <span style={{ flex: 1 }}><strong>PLANETE, à compléter avant l'import : </strong>{points.join(" · ")}.</span>
            <Link className="btn sm primary" to="/planete">Compléter</Link>
          </div>
        );
      })()}
      {rappel && <div className="alert c12" style={{ margin: 0, alignItems: "center" }}><span style={{ flex: 1 }}>{derniere ? "Votre dernière sauvegarde date de plus d'une semaine." : "Aucune sauvegarde des données n'a encore été faite."}</span><Link className="btn sm" to="/parametres/sauvegarde">Faire la sauvegarde</Link></div>}
      {s.module("archives") && data.documents?.conformite && <Conformite c={data.documents.conformite} />}
      {s.module("archives") && data.documents?.echeances?.length > 0 && (
        <div className="alert c12" style={{ margin: 0, alignItems: "center" }}>
          <AlertTriangle size={18} />
          <span style={{ flex: 1 }}><strong>Échéances : </strong>{data.documents.echeances.map((e) => `${e.libelle} (${Number(e.jours) < 0 ? `en retard de ${-e.jours} j` : Number(e.jours) === 0 ? "aujourd'hui" : `dans ${e.jours} j`})`).join(" · ")}</span>
          <Link className="btn sm" to="/archives">Voir</Link>
        </div>
      )}
      {s.module("archives") && data.documents && (Number(data.documents.expires) > 0 || Number(data.documents.bientot) > 0 || data.documents.manquants) && (
        <div className="alert c12" style={{ margin: 0, alignItems: "center" }}>
          <AlertTriangle size={18} />
          <span style={{ flex: 1 }}>
            {Number(data.documents.expires) > 0 && <><strong>{data.documents.expires} document(s) officiel(s) expiré(s).</strong> </>}
            {Number(data.documents.bientot) > 0 && <>{data.documents.bientot} expire(nt) dans moins de 60 jours. </>}
            {data.documents.liste && <span className="small">{data.documents.liste}. </span>}
            {data.documents.manquants && <span className="small">À classer : {data.documents.manquants.split(",").map((x) => ({ ninea: "NINEA", autorisation: "autorisation d'ouverture", rccm: "RCCM", statuts: "statuts" }[x] || x)).join(", ")}.</span>}
          </span>
          <Link className="btn sm" to="/archives">Voir les archives</Link>
        </div>
      )}


      <Kpi icon={Users} tone="teal" label="Élèves inscrits" value={nombre(e.total)} sub={<><Sparkles size={14} />{e.nouveaux} nouveaux · {e.reinscrits} réinscrits</>} />
      {f ? <>
        <Kpi icon={AlertTriangle} tone="coral" label="Reste à recouvrer" value={F(nombre(f.impayes?.total || 0))} unit={discret ? null : "F"} sub={<Link to="/impayes" style={{ color: "inherit" }}>{f.impayes?.eleves || 0} élève{f.impayes?.eleves > 1 ? "s" : ""} en retard →</Link>} />
        <Kpi icon={Wallet} tone="green" label="École — encaissé aujourd'hui" value={F(nombre(f.jour))} unit={discret ? null : "F"} sub={discret ? "Montants masqués" : `${f.nb_jour} paiement${f.nb_jour > 1 ? "s" : ""} enregistré${f.nb_jour > 1 ? "s" : ""}`} />
        <Kpi icon={TrendingUp} tone="gold" label="École — encaissé ce mois" value={F(nombre(f.mois))} unit={discret ? null : "F"} sub={discret ? "Montants masqués" : `${fcfa(f.annee)} depuis le début de l'année`} />
      </> : <>
        <Kpi icon={Utensils} tone="coral" label="Demi-pensionnaires" value={nombre(e.cantine)} sub={`${e.total ? Math.round((e.cantine / e.total) * 100) : 0} % des élèves`} />
        <Kpi icon={School} tone="gold" label="Classes ouvertes" value={data.classes.length} sub="pour l'année en cours" />
        <Kpi icon={Users} tone="rose" label="Filles" value={e.filles} sub={`et ${e.garcons} garçons`} />
      </>}

      <div className="card c8">
        <div className="card-head"><h3>Effectifs par classe</h3>
          <div className="legend">{Object.entries(CYCLES).map(([k, l]) => <span key={k}><i className="dot" style={{ background: `var(--${k === "garderie" ? "gold" : k === "prescolaire" ? "coral" : "teal"})` }} />{l}</span>)}</div>
        </div>
        <div className="card-body"><ClassBars data={data.classes} /></div>
      </div>

      <div className="card c4">
        <div className="card-head"><h3>Répartition</h3></div>
        <div className="card-body donut-wrap" style={{ flexDirection: "column", alignItems: "stretch" }}>
          <Donut parts={[{ label: "Filles", value: e.filles, color: "var(--rose)" }, { label: "Garçons", value: e.garcons, color: "var(--azure)" }]}
            center={<div className="donut-center"><strong style={{ fontSize: 30, display: "block", lineHeight: 1 }}>{e.total}</strong><span className="xs muted">élèves</span></div>} />
          <div className="stat-rows" style={{ marginTop: 18 }}>
            <div className="stat-row"><i className="dot" style={{ background: "var(--rose)" }} /><span className="l">Filles</span><span className="v">{e.filles}</span><span className="p">{e.total ? Math.round((e.filles / e.total) * 100) : 0} %</span></div>
            <div className="stat-row"><i className="dot" style={{ background: "var(--azure)" }} /><span className="l">Garçons</span><span className="v">{e.garcons}</span><span className="p">{e.total ? Math.round((e.garcons / e.total) * 100) : 0} %</span></div>
            <div className="stat-row" style={{ borderTop: "1px dashed var(--line-2)", paddingTop: 12 }}><Utensils size={14} className="muted" /><span className="l">Cantine</span><span className="v">{e.cantine}</span><span className="p">{e.total ? Math.round((e.cantine / e.total) * 100) : 0} %</span></div>
          </div>
        </div>
      </div>

      {f && (
        <div className="card c7">
          <div className="card-head"><h3>Encaissements de l'école</h3><span className="badge teal">6 derniers mois, hors cantine et cours du soir</span><Link className="link" to="/paiements">Voir les reçus <ChevronRight size={15} /></Link></div>
          <div className="card-body" style={discret ? { position: "relative" } : undefined}>
            <div style={discret ? { filter: "blur(14px)", pointerEvents: "none", userSelect: "none" } : undefined} aria-hidden={discret}><AreaChart data={f.evolution} /></div>
            {discret && <button className="btn sm" style={{ position: "absolute", inset: 0, margin: "auto", width: "fit-content", height: "fit-content" }} onClick={() => setDiscret(false)}><Eye size={15} />Afficher les chiffres</button>}
          </div>
        </div>
      )}

      {f && (
        <div className="card c5">
          <div className="card-head"><h3>Derniers paiements</h3></div>
          {f.paiements.length ? (
            <ul className="feed">
              {f.paiements.map((p) => (
                <li key={p.id} onClick={() => nav(`/recus/${p.id}`)}>
                  <span className="ic green" style={{ width: 38, height: 38, borderRadius: 12, display: "grid", placeItems: "center" }}><ArrowUpRight size={18} /></span>
                  <div className="grow"><strong>{p.prenom} {p.nom}</strong><span>{(p.types || "").split(",").map((t) => TYPES_COURTS[t]).join(", ")} · {date(p.date_paiement)}</span></div>
                  <span className="amount plus">{discret ? MASQUE : `+${fcfa(p.montant)}`}</span>
                </li>
              ))}
            </ul>
          ) : <Empty icon={Wallet} title="Aucun paiement">Les encaissements s'afficheront ici.</Empty>}
        </div>
      )}

      <div className="card c12">
        <div className="card-head"><h3>Dernières inscriptions</h3><Link className="link" to="/eleves">Tous les élèves <ChevronRight size={15} /></Link></div>
        {data.recentes.length ? (
          <div className="table-wrap" style={{ marginTop: 14 }}>
            <table className="table">
              <thead><tr><th>Élève</th><th>Matricule</th><th>Classe</th><th className="hide-m">Type</th><th className="hide-m">Date</th><th /></tr></thead>
              <tbody>
                {data.recentes.map((r) => (
                  <tr key={r.id} className="click" onClick={() => nav(`/eleves/${r.id}`)}>
                    <td><div className="person"><span className={`avatar ${r.sexe || ""}`}>{initiales(r.prenom, r.nom)}</span><div><strong>{r.nom} {r.prenom}</strong><span>{r.sexe === "F" ? "Fille" : "Garçon"}</span></div></div></td>
                    <td className="num">{r.matricule}</td>
                    <td><span className={`chip ${r.cycle || ""}`}>{r.classe}</span></td>
                    <td className="hide-m">{r.type === "nouvelle" ? <span className="badge gold">Nouvelle</span> : <span className="badge teal">Réinscription</span>}</td>
                    <td className="hide-m num">{date(r.date_inscription)}</td>
                    <td className="r"><ChevronRight size={18} className="go" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={Users} title="Aucune inscription pour l'instant" action={s.peut("eleves.ecrire") && <Link className="btn primary" to="/eleves?nouveau=1"><UserPlus size={16} />Inscrire le premier élève</Link>}>
            Les inscriptions de l'année {s.annee?.libelle} apparaîtront ici.
          </Empty>
        )}
      </div>
        </div>
        <aside className="accueil-cartes"><Raccourcis /></aside>
      </div>
    </div>
  );
}
