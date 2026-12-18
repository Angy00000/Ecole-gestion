// Catalogue des évaluations de l'école (même liste que le serveur, api/v2/index.mjs → RUBRIQUES).
// Comme au CSJB : les grandes activités se notent directement sur leurs deux lignes du bulletin
// (Ressources et Compétences), sans matière de détail à choisir.
export const RUBRIQUES = [
  { activite: "Mathématiques", domaines: true },
  { activite: "Langue et communication", domaines: true },
  { activite: "Découverte du monde", domaines: true },
  { activite: "EDD", domaines: true },
  { activite: "Anglais" },
  { activite: "Récitation / chant" },
  { activite: "Informatique" },
  { activite: "Arts plastiques" },
];
export const aDomaines = (r) => !!r?.domaines;
