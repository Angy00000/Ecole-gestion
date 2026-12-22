import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  ClipboardList, NotebookPen, BookMarked, Home, LayoutDashboard, Users, School, Wallet, Receipt, AlertTriangle, BookOpen, CalendarCheck,
  GraduationCap, CalendarClock, HandCoins, FileBarChart, Utensils, Shirt, PencilRuler, MoonStar, PartyPopper, FileText, Settings, Menu, LogOut, KeyRound, Moon, Sun, Search, CalendarRange, FileStack, ListChecks, ShieldCheck, Sparkles, Archive, Stethoscope, Shield, Landmark, Handshake, Megaphone } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "../lib/session";
import { moduleDeChemin, MODULES } from "../lib/modules";
import { api } from "../lib/api";
import { ROLES, initiales } from "../lib/format";
import MotDePasse from "../pages/MotDePasse";
import SearchPalette from "./SearchPalette";
import Fil, { useTablesCartes } from "./Fil";
import Cloche from "./Cloche";
import BandeauHorsLigne from "./HorsLigne";
import AnnoncesAngy from "./AnnoncesAngy";

export const NAV = [
  { to: "/", label: "Accueil", icon: Home, end: true },
  { group: "Élèves et classes" },
  { to: "/eleves", label: "Élèves", icon: Users },
  { to: "/classes", label: "Classes et tarifs", icon: School },
  { to: "/listes", label: "Listes et états", icon: ListChecks },
  { module: "imprimes", to: "/imprimes", label: "Imprimés vierges", icon: FileStack },
  { module: "planete", to: "/planete", label: "PLANETE", icon: Landmark, droit: "eleves.lire" },
  { group: "Paiements et caisse" },
  { module: "finances", to: "/paiements", label: "Encaissements", icon: Wallet, droit: ["finances.lire", "finances.encaisser"] },
  { module: "finances", to: "/caisse", label: "Caisse", icon: Landmark, droit: "finances.lire" },
  { module: "finances", to: "/factures", label: "Factures mensuelles", icon: FileText, droit: "finances.lire" },
  { module: "finances", to: "/impayes", label: "Impayés", icon: AlertTriangle, droit: "finances.lire" },
  { module: "finances", to: "/recettes", label: "Recettes diverses", icon: HandCoins, droit: "depenses.lire" },
  { module: "finances", to: "/depenses", label: "Dépenses", icon: Receipt, droit: "depenses.lire" },
  { module: "finances", to: "/rapports", label: "Rapports", icon: FileBarChart, droit: "finances.lire" },
  { group: "Services aux élèves" },
  { module: "services", to: "/services/uniforme", label: "Uniformes et tenues", icon: Shirt, droit: "finances.lire" },
  { module: "services", to: "/fournitures", label: "Fournitures et stock", icon: PencilRuler, droit: ["finances.lire", "stock.lire"] },
  { module: "services", to: "/services/cotisation", label: "Cotisation des fêtes", icon: PartyPopper, droit: "finances.lire" },
  { group: "Activités à part" },
  { module: "services", to: "/services/cantine", label: "Cantine", icon: Utensils, droit: "finances.lire" },
  { module: "services", to: "/services/cours_soir", label: "Cours du soir", icon: MoonStar, droit: "finances.lire" },
  { group: "Notes et cours" },
  { to: "/notes", label: "Notes et bulletins", icon: BookOpen, droit: "pedagogie.lire" },
  { to: "/absences", label: "Absences", icon: CalendarCheck, droit: "pedagogie.lire" },
  { to: "/emploi", label: "Emploi du temps", icon: CalendarClock, droit: "pedagogie.lire" },
  { to: "/programme", label: "Programme et manuels", icon: BookMarked, droit: "pedagogie.lire", module: "programme" },
  { group: "Vie de l'école" },
  { to: "/directeur", label: "Espace Directeur", icon: ClipboardList, droit: "etablissement.ecrire", module: "directeur" },
  { to: "/annonces", label: "Annonces", icon: Megaphone },
  { to: "/personnel", label: "Personnel", icon: GraduationCap, droit: ["personnel.lire", "enseignants.ecrire"] },
  { module: "vie_scolaire", to: "/vie-scolaire", label: "Vie scolaire", icon: Shield, droit: "surveillance.lire" },
  { module: "infirmerie", to: "/infirmerie", label: "Infirmerie", icon: Stethoscope, droit: "infirmerie.lire" },
  { module: "evenements", to: "/evenements", label: "Événements", icon: Sparkles, droit: "evenements.lire" },
  { to: "/reunions", label: "Réunions", icon: Handshake },
  { group: "Réglages et sécurité" },
  { to: "/gardien", label: "Le Gardien", icon: ShieldCheck, gardien: true },
  { module: "archives", to: "/archives", label: "Archives officielles", icon: Archive, droit: "etablissement.ecrire" },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];

// Espace enseignant : seulement sa classe — élèves, notes, absences, emploi du temps.
export const NAV_PROF = [
  { to: "/", label: "Accueil", icon: Home, end: true },
  { group: "Ma classe" },
  { to: "/eleves", label: "Mes élèves", icon: Users },
  { to: "/notes", label: "Notes et bulletins", icon: BookOpen },
  { to: "/absences", label: "Absences et appel", icon: CalendarCheck },
  { to: "/emploi", label: "Emploi du temps", icon: CalendarClock },
  { group: "L'école" },
  { to: "/annonces", label: "Annonces", icon: Megaphone },
  { to: "/reunions", label: "Réunions", icon: Handshake },
  { group: "PLANETE" },
  { to: "/cahier-journal", label: "Cahier journal", icon: NotebookPen, module: "planete" },
  { to: "/remediation", label: "Remédiation", icon: ListChecks, module: "planete" },
  { to: "/programme", label: "Programme du mois", icon: BookMarked, module: "programme" },
];

/** Rubriques du menu que cette personne peut voir (sans groupe vide). Sert aussi à l'accueil en cartes. */
export function menuVisible(s) {
  return (s.espaceProf ? NAV_PROF : NAV).filter((n) => (!n.module || s.module(n.module)) && (!n.droit || [].concat(n.droit).some((d) => s.peut(d))) && (!n.gardien || s.gardien)).filter((n, i, arr) => !n.group || (arr[i + 1] && !arr[i + 1].group));
}

export default function Layout() {
  const s = useSession();
  const loc = useLocation();
  useTablesCartes();
  const [open, setOpen] = useState(false);
  const [mdp, setMdp] = useState(false);
  const [search, setSearch] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState(() => localStorage.getItem("eg2_theme") || "light");

  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem("eg2_theme", theme); }, [theme]);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => {
    const k = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch(true); } };
    const sc = () => setScrolled(window.scrollY > 4);
    window.addEventListener("keydown", k); window.addEventListener("scroll", sc);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("scroll", sc); };
  }, []);

  const u = s.user;
  const m = moduleDeChemin(loc.pathname);
  const moduleCache = m && !s.module(m) ? m : null;
  // Nombre d'annonces non lues (pastille dans le menu)
  const nonLues = useQuery({ queryKey: ["annonces-non-lues"], queryFn: () => api.get("/annonces/non-lues"), refetchInterval: 120e3, staleTime: 60e3 }).data?.n || 0;
  return (
    <div className="shell">
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="brand">
          <img src="/logo.png" alt="" />
          <div><strong>ESJBM</strong><span>Saint Jean Baptiste<br />de Malika</span></div>
        </div>
        <nav className="nav" aria-label="Navigation principale">
          {menuVisible(s).map((n, i) => n.group
            ? <div key={i} className="nav-group">{n.group}</div>
            : <NavLink key={n.to} to={n.to} end={n.end} className={n.soon ? "soon" : undefined}><n.icon size={19} />{n.to === "/classes" && !s.peut("finances.lire") ? "Classes" : n.label}{n.to === "/annonces" && nonLues > 0 && <span className="badge coral" style={{ marginLeft: "auto", padding: "0 8px" }}>{nonLues}</span>}</NavLink>)}
        </nav>
        <div className="side-user">
          <span className="avatar round gold">{initiales(u?.prenom, u?.nom)}</span>
          <div className="who"><strong>{u?.prenom} {u?.nom}</strong><span>{s.roles?.[u?.role] || ROLES[u?.role] || u?.role}</span></div>
          <button onClick={() => setMdp(true)} title="Changer mon mot de passe" aria-label="Changer mon mot de passe"><KeyRound size={17} /></button>
          <button onClick={s.logout} title="Se déconnecter" aria-label="Se déconnecter"><LogOut size={17} /></button>
        </div>
        <p className="side-signature">Logiciel de gestion scolaire · un produit Angy Company</p>
      </aside>

      <div className="main">
        <header className={`topbar ${scrolled ? "scrolled" : ""}`}>
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Ouvrir le menu"><Menu size={20} /></button>
          <NavLink to="/" end className="icon-btn home-btn" aria-label="Accueil" title="Accueil"><Home size={19} /></NavLink>
          <button className="gsearch" onClick={() => setSearch(true)} aria-label="Rechercher un élève">
            <Search size={18} /><span>Rechercher un élève…</span><span className="kbd">Ctrl K</span>
          </button>
          <span className="top-spacer" />
          <label className="annee-pill" title="Année scolaire affichée">
            <CalendarRange size={16} /><span>Année</span>
            <select value={s.annee?.id || ""} onChange={(e) => s.setAnnee(e.target.value)} aria-label="Année scolaire">
              {s.annees.map((a) => <option key={a.id} value={a.id}>{a.libelle}{a.active ? "" : " (archive)"}</option>)}
            </select>
          </label>
          {s.gardien && <Cloche />}
          <button className="icon-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Mode clair" : "Mode sombre"}>
            {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
          </button>
        </header>
        <BandeauHorsLigne />
        <AnnoncesAngy />
        <main className="content"><Fil />{moduleCache ? <ModuleCache code={moduleCache} /> : <Outlet />}</main>
      </div>

      {open && <div className="overlay" style={{ zIndex: 90 }} onClick={() => setOpen(false)} />}
      {mdp && <MotDePasse onClose={() => setMdp(false)} />}
      {search && <SearchPalette onClose={() => setSearch(false)} />}
    </div>
  );
}

// Page d'un module que l'école n'a pas activé : rien n'est effacé, il suffit de l'activer.
function ModuleCache({ code }) {
  const s = useSession();
  const m = MODULES.find((x) => x.code === code);
  return (
    <div className="card" style={{ maxWidth: 560, margin: "40px auto" }}>
      <div className="card-body">
        <h3 style={{ marginTop: 0 }}>{m?.titre || "Ce module"} n'est pas activé</h3>
        <p className="muted">Votre école a choisi de ne pas l'afficher. Ses données sont gardées et réapparaissent dès qu'il est activé.</p>
        {s.peut("etablissement.ecrire")
          ? <NavLink className="btn primary" to="/parametres/modules">Choisir les modules</NavLink>
          : <p className="small muted">Demandez à la direction de l'activer dans Paramètres → Modules.</p>}
      </div>
    </div>
  );
}
