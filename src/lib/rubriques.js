// Catalogue des évaluations de l'école (même liste que le serveur, api/v2/index.mjs → RUBRIQUES).
// ressources / competences : lignes du bulletin. choix : la compétence est une seule ligne, on précise la matière évaluée.
export const RUBRIQUES = [
  { activite: "Mathématiques", ressources: ["Activités numériques", "Activités géométriques", "Activités de mesure", "Résolution de problèmes"], competences: ["Problème"] },
  { activite: "Langue et communication", ressources: ["Compréhension du texte", "Vocabulaire", "Grammaire", "Conjugaison", "Orthographe", "Lecture"], competences: ["Production d'écrits"] },
  { activite: "Découverte du monde", ressources: ["Histoire", "Géographie", "IST"], choix: ["IST", "Histoire", "Géographie"] },
  { activite: "EDD", ressources: ["Vivre ensemble", "Vivre dans son milieu"], choix: ["Vivre ensemble", "Vivre dans son milieu"] },
  { activite: "Anglais" },
  { activite: "Récitation / chant" },
  { activite: "Informatique" },
  { activite: "Arts plastiques" },
];
export const aDomaines = (r) => !!r?.ressources;
