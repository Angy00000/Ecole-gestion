import { NavLink, useSearchParams } from "react-router-dom";
import { School, Utensils, MoonStar } from "lucide-react";

// L'école, la cantine et les cours du soir sont gérés à part : chacun a sa caisse, ses dépenses,
// ses recettes, ses impayés et ses rapports. Les factures, elles, regroupent tout sur une seule facture par élève. Un même reçu peut contenir des lignes de plusieurs
// activités : chaque ligne est comptée dans la sienne.
export const ACTIVITES = {
  ecole: { nom: "École", titre: "École", icon: School },
  cantine: { nom: "Cantine", titre: "Espace Cantine", icon: Utensils },
  cours_soir: { nom: "Cours du soir", titre: "Espace Cours du soir", icon: MoonStar },
};

// Activité choisie dans l'adresse (?activite=cantine) ; l'école par défaut.
export function useActivite() {
  const [p, setP] = useSearchParams();
  const v = p.get("activite");
  const act = ACTIVITES[v] ? v : "ecole";
  const setAct = (a) => { const n = Object.fromEntries(p); if (a === "ecole") delete n.activite; else n.activite = a; setP(n, { replace: true }); };
  return [act, setAct];
}

export function ChoixActivite({ value, onChange }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Activité">
      {Object.entries(ACTIVITES).map(([k, a]) => { const I = a.icon; return (
        <button key={k} className={value === k ? "on" : ""} onClick={() => onChange(k)}><I size={15} />{a.nom}</button>
      ); })}
    </div>
  );
}

// Bandeau des espaces Cantine et Cours du soir : toutes leurs pages, gérées à part de l'école.
export function BandeauActivite({ act }) {
  if (!act || act === "ecole") return null;
  const a = ACTIVITES[act], I = a.icon;
  const q = `?activite=${act}`;
  const liens = [[`/services/${act}`, "Élèves et paiements"], [`/caisse${q}`, "Caisse"], [`/depenses${q}`, "Dépenses"], [`/recettes${q}`, "Recettes"],
    [`/impayes${q}`, "Impayés"], [`/factures`, "Factures (avec l'école)"], [`/rapports${q}`, "Rapport"]];
  return (
    <div className="card" style={{ marginBottom: 18, padding: "14px 18px" }}>
      <div className="row" style={{ gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span className="row" style={{ gap: 8, fontWeight: 800 }}><I size={18} />{a.titre}</span>
        <span className="xs muted">géré à part de l'école</span>
        <span className="spacer" />
        <div className="seg" style={{ flexWrap: "wrap" }}>
          {liens.map(([to, l]) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? "on" : "")}>{l}</NavLink>)}
        </div>
      </div>
    </div>
  );
}
