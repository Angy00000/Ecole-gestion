// Catalogue des évaluations de l'école (même liste que le serveur, api/v2/index.mjs → RUBRIQUES).
// Chaque activité à domaines se note directement sur ses deux lignes du bulletin : Ressources et Compétences, sans matière de détail.
export const RUBRIQUES = [
  { activite: "Mathématiques", ressources: [], competences: [] },
  { activite: "Langue et communication", ressources: [], competences: [] },
  { activite: "Découverte du monde", ressources: [], competences: [] },
  { activite: "EDD", ressources: [], competences: [] },
  { activite: "Anglais" },
  { activite: "Récitation / chant" },
  { activite: "Informatique" },
  { activite: "Arts plastiques" },
];
export const aDomaines = (r) => !!r?.ressources;
