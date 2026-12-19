import { useEffect } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { Home, ChevronRight } from "lucide-react";
import { useSession } from "../lib/session";
import { menuVisible } from "./Layout";

/** « Où vous êtes » (comme Bati Pro) : une ligne en haut de chaque page
 *  Accueil › groupe, puis les rubriques du même groupe en pastilles, la page ouverte en couleur.
 *  On passe d'une page à sa voisine sans rouvrir le menu. */
export default function Fil() {
  const s = useSession();
  const { pathname } = useLocation();
  if (pathname === "/") return null;
  let groupe = null, courant = null, best = -1;
  const groupes = [];
  for (const n of menuVisible(s)) {
    if (n.group) { groupe = { nom: n.group, items: [] }; groupes.push(groupe); continue; }
    if (n.to === "/" || !groupe) continue;
    groupe.items.push(n);
    if ((pathname === n.to || pathname.startsWith(n.to + "/")) && n.to.length > best) { best = n.to.length; courant = groupe; }
  }
  if (!courant) return null;
  return (
    <nav className="fil" aria-label="Où vous êtes">
      <Link to="/" className="fil-home"><Home size={15} />Accueil</Link>
      <ChevronRight size={14} className="fil-sep" />
      <span className="fil-groupe">{courant.nom}</span>
      {courant.items.length > 1 && <ChevronRight size={14} className="fil-sep" />}
      {courant.items.length > 1 && <div className="fil-pages">
        {courant.items.map((n) => <NavLink key={n.to} to={n.to} className="fil-page"><n.icon size={15} />{n.to === "/classes" && !s.peut("finances.lire") ? "Classes" : n.label}</NavLink>)}
      </div>}
    </nav>
  );
}

/** Sur téléphone, les tableaux deviennent des cartes : chaque case reçoit le nom de sa colonne.
 *  Les tableaux de saisie (avec des champs à remplir) restent des tableaux. */
function etiqueter(racine) {
  racine.querySelectorAll("table.table").forEach((t) => {
    const ths = [...t.querySelectorAll(":scope > thead th")].map((th) => th.textContent.trim());
    if (!ths.length || t.closest(".no-cartes") || t.querySelector("tbody input, tbody select, tbody textarea")) { t.classList.remove("table-cartes"); return; }
    t.classList.add("table-cartes");
    t.querySelectorAll(":scope > tbody > tr").forEach((tr) => {
      let i = 0;
      for (const td of tr.children) {
        const l = ths[i] || "";
        if (td.getAttribute("data-label") !== l) td.setAttribute("data-label", l);
        i += Number(td.getAttribute("colspan")) || 1;
      }
    });
  });
}

export function useTablesCartes() {
  const { pathname } = useLocation();
  useEffect(() => {
    const racine = document.querySelector(".content");
    if (!racine || typeof MutationObserver === "undefined") return;
    let f = 0;
    const lancer = () => { cancelAnimationFrame(f); f = requestAnimationFrame(() => etiqueter(racine)); };
    lancer();
    const obs = new MutationObserver(lancer);
    obs.observe(racine, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(f); };
  }, [pathname]);
}
