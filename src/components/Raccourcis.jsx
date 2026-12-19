import { Link } from "react-router-dom";
import { Users, Wallet, Shirt, Utensils, BookOpen, Sparkles, Settings, LifeBuoy, School, ChevronRight } from "lucide-react";
import { useSession } from "../lib/session";
import { menuVisible } from "./Layout";

// Une phrase simple sous chaque carte, pour savoir tout de suite à quoi elle sert.
const DESC = {
  "/eleves": "Inscrire, chercher et voir la fiche d'un élève",
  "/classes": "Les classes, les effectifs et les tarifs",
  "/listes": "Listes de classe et états à imprimer",
  "/imprimes": "Fiches et documents vierges à imprimer",
  "/planete": "Préparer l'import vers la plateforme de l'État",
  "/paiements": "Encaisser un paiement et retrouver les reçus",
  "/caisse": "L'argent entré et sorti de la caisse",
  "/factures": "Les factures de chaque mois",
  "/impayes": "Qui doit encore payer, et combien",
  "/anomalies": "Repérer les erreurs dans les paiements",
  "/recettes": "Les autres entrées d'argent",
  "/depenses": "Noter et suivre les dépenses",
  "/rapports": "Les bilans de l'argent de l'école",
  "/services/uniforme": "Tenues vendues et payées",
  "/fournitures": "Fournitures, stock et listes par classe",
  "/services/cotisation": "Cotisations pour les fêtes",
  "/services/cantine": "Inscrits et paiements de la cantine",
  "/services/cours_soir": "Inscrits et paiements des cours du soir",
  "/notes": "Saisir les notes et sortir les bulletins",
  "/absences": "Faire l'appel, absences et retards",
  "/emploi": "L'emploi du temps de chaque classe",
  "/cahier-textes": "Séances faites et devoirs donnés",
  "/affectations": "Quel professeur pour quelle matière",
  "/annonces": "Les messages de la direction",
  "/personnel": "Enseignants et autres membres du personnel",
  "/vie-scolaire": "Discipline, retards et surveillance",
  "/infirmerie": "Passages à l'infirmerie et médicaments",
  "/evenements": "Fêtes, sorties et activités",
  "/reunions": "Réunions et comptes rendus",
  "/gardien": "Alertes sur les opérations sensibles",
  "/archives": "Les papiers officiels de l'école",
  "/parametres": "Réglages, utilisateurs et sauvegardes",
  "/aide": "Poser une question ou proposer une idée",
};

// Couleur et image de chaque groupe de cartes.
const GROUPES = {
  "Élèves et classes": { icon: Users, ton: "teal" },
  "Ma classe": { icon: Users, ton: "teal" },
  "Paiements et caisse": { icon: Wallet, ton: "green" },
  "Services aux élèves": { icon: Shirt, ton: "gold" },
  "Activités à part": { icon: Utensils, ton: "coral" },
  "Notes et cours": { icon: BookOpen, ton: "azure" },
  "Vie de l'école": { icon: Sparkles, ton: "rose" },
  "L'école": { icon: Sparkles, ton: "rose" },
  "Réglages et sécurité": { icon: Settings, ton: "teal" },
  "Aide": { icon: LifeBuoy, ton: "azure" },
};

/** Accueil en cartes : toutes les rubriques du menu, rangées par groupe, en grosses cartes.
 *  Sur téléphone, chaque groupe défile de gauche à droite. Rien n'est ajouté ni retiré : ce sont les mêmes rubriques que le menu. */
export default function Raccourcis({ className = "" }) {
  const s = useSession();
  const groupes = [];
  for (const n of menuVisible(s)) {
    if (n.group) groupes.push({ nom: n.group, items: [] });
    else if (n.to !== "/" && groupes.length) groupes[groupes.length - 1].items.push(n);
  }
  const vus = groupes.filter((g) => g.items.length);
  if (!vus.length) return null;
  return (
    <section className={`raccourcis ${className}`} aria-label="Toutes les rubriques">
      <div className="racc-titre"><h2>Où voulez-vous aller ?</h2><span className="muted small">Touchez une carte pour ouvrir la rubrique.</span></div>
      {vus.map((g) => {
        const m = GROUPES[g.nom] || { icon: School, ton: "teal" };
        return (
          <div key={g.nom} className={`racc-groupe ton-${m.ton}`}>
            <h3><span className={`ic ${m.ton}`}><m.icon size={17} /></span>{g.nom}<span className="racc-n">{g.items.length}</span></h3>
            <div className="racc-rail">
              {g.items.map((n) => (
                <Link key={n.to} to={n.to} className="racc-carte">
                  <span className={`ic ${m.ton}`}><n.icon size={22} /></span>
                  <strong>{n.to === "/classes" && !s.peut("finances.lire") ? "Classes" : n.label}</strong>
                  {DESC[n.to] && <span className="d">{DESC[n.to]}</span>}
                  <ChevronRight size={16} className="go" />
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
