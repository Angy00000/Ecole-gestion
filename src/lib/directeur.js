// Espace Directeur : formulaires des fiches (mêmes types que api/v2/_directeur.mjs) et le cahier des charges du ministère,
// point par point, avec l'endroit d'Easy School qui y répond.

export const SOUS_TYPES = {
  reunion: { animation: "Animation pédagogique et culturelle", conseil_maitres: "Conseil des maîtres", communautes: "Réunion avec les communautés", performances: "Réunion mensuelle sur les performances", cge: "Comité de gestion (CGE)", cellule: "Cellule d'animation", equipe: "Équipe pédagogique", autre: "Autre réunion" },
  controle: { preparation: "Cahier de préparation", roulement: "Cahier de roulement", repartition: "Répartition mensuelle", lecons: "Cahier de leçons", compositions: "Cahier de compositions" },
  patrimoine: { mobilier: "Mobilier", materiel_pedagogique: "Matériel pédagogique", informatique: "Informatique", batiment: "Bâtiment et locaux", sport: "Sport", autre: "Autre" },
  sanction: { positive: "Sanction positive (félicitations, encouragement, tableau d'honneur…)", negative: "Sanction négative (avertissement, blâme…)" },
  membre: { equipe_pedagogique: "Équipe pédagogique", cellule_animation: "Cellule d'animation pédagogique et culturelle", cge: "Comité de gestion (CGE)" },
};
export const ETATS_CONTROLE = { vise: "Visé, conforme", a_revoir: "À revoir", non_presente: "Non présenté" };
export const APPRECIATIONS = { tres_bien: "Très bien", bien: "Bien", passable: "Passable", insuffisant: "Insuffisant" };

// Champs des formulaires. genre : date | texte | long | nombre | choix | classe | enseignant | eleve | bool | annee
export const FORMULAIRES = {
  visite: {
    titre: "Fiche de visite de classe", nouveau: "Nouvelle visite",
    champs: [
      ["date_fiche", "Date de la visite", "date", true], ["enseignant_id", "Maître visité", "enseignant", true], ["classe_id", "Classe", "classe"],
      ["duree", "Durée (minutes)", "nombre"], ["objet", "Leçon ou activité observée", "texte"], ["observations", "Observations", "long"],
      ["conseils", "Conseils donnés au maître", "long"], ["appreciation", "Appréciation", "choix", false, APPRECIATIONS],
    ],
  },
  reunion: {
    titre: "Réunion", nouveau: "Nouvelle réunion",
    champs: [
      ["sous_type", "Réunion", "choix", true, SOUS_TYPES.reunion], ["date_fiche", "Date", "date", true], ["heure", "Heure", "texte"], ["duree", "Durée (minutes)", "nombre"],
      ["lieu", "Lieu", "texte"], ["theme", "Thème", "texte"], ["ordre_du_jour", "Ordre du jour", "long"], ["presents", "Présents", "long"], ["absents", "Absents", "long"],
      ["pv", "Procès-verbal (déroulement)", "pv"], ["decisions", "Décisions et recommandations", "long"],
    ],
  },
  controle: {
    titre: "Contrôle et visa", nouveau: "Viser un cahier",
    champs: [
      ["sous_type", "Cahier contrôlé", "choix", true, SOUS_TYPES.controle], ["classe_id", "Classe", "classe", true], ["enseignant_id", "Maître", "enseignant"],
      ["date_fiche", "Date du contrôle", "date", true], ["periode", "Période contrôlée (semaine, mois…)", "texte"], ["etat", "Résultat", "choix", false, ETATS_CONTROLE], ["observation", "Observation", "long"],
    ],
  },
  patrimoine: {
    titre: "Article du patrimoine", nouveau: "Ajouter un article",
    champs: [
      ["sous_type", "Catégorie", "choix", true, SOUS_TYPES.patrimoine], ["designation", "Désignation (table-banc, armoire, tableau…)", "texte", true], ["quantite", "Quantité", "nombre"],
      ["bon", "En bon état", "nombre"], ["moyen", "État moyen", "nombre"], ["mauvais", "Mauvais état", "nombre"], ["emplacement", "Emplacement (salle, magasin…)", "texte"],
      ["origine", "Origine (achat, don, État…)", "texte"], ["date_fiche", "Date d'acquisition", "date"], ["observation", "Observation", "long"],
    ],
  },
  medicale: {
    titre: "Visite médicale", nouveau: "Nouvelle visite médicale",
    champs: [
      ["date_fiche", "Date", "date", true], ["intervenant", "Intervenant (poste de santé, infirmier, médecin…)", "texte"], ["objet", "Objet (vaccination, dépistage, déparasitage…)", "texte"],
      ["classe_id", "Classe concernée", "classe"], ["eleve_id", "Élève (si visite individuelle)", "eleve"], ["eleves_vus", "Nombre d'élèves vus", "nombre"],
      ["observations", "Observations", "long"], ["suite", "Suite à donner", "long"],
    ],
  },
  sanction: {
    titre: "Sanction", nouveau: "Nouvelle sanction",
    champs: [
      ["sous_type", "Type", "choix", true, SOUS_TYPES.sanction], ["classe_id", "Classe", "classe"], ["eleve_id", "Élève", "eleve", true], ["date_fiche", "Date", "date", true],
      ["nature", "Nature (félicitations, avertissement…)", "texte"], ["motif", "Motif", "long"], ["parents_informes", "Parents informés", "bool"],
    ],
  },
  membre: {
    titre: "Membre", nouveau: "Ajouter un membre",
    champs: [
      ["sous_type", "Instance", "choix", true, SOUS_TYPES.membre], ["enseignant_id", "Membre du personnel (sinon, le nom ci-dessous)", "enseignant"], ["nom", "Prénom et nom", "texte"],
      ["fonction", "Fonction dans l'instance (président, trésorier…)", "texte"], ["qualite", "Qualité (maître, parent, élu local, APE…)", "texte"], ["telephone", "Téléphone", "texte"],
    ],
  },
  cfee: {
    titre: "Résultats du CFEE", nouveau: "Saisir les résultats d'une année",
    champs: [
      ["annee", "Année scolaire (ex. 2025-2026)", "annee", true], ["inscrits_f", "Inscrits filles", "nombre"], ["inscrits_g", "Inscrits garçons", "nombre"],
      ["presents_f", "Présents filles", "nombre"], ["presents_g", "Présents garçons", "nombre"], ["admis_f", "Admises filles", "nombre"], ["admis_g", "Admis garçons", "nombre"],
      ["entree_6e_f", "Admises en 6e filles", "nombre"], ["entree_6e_g", "Admis en 6e garçons", "nombre"],
    ],
  },
  historique: {
    titre: "Chiffres d'une année passée", nouveau: "Saisir une année passée",
    champs: [
      ["annee", "Année scolaire (ex. 2022-2023)", "annee", true], ["effectif_f", "Effectif filles", "nombre"], ["effectif_g", "Effectif garçons", "nombre"],
      ["promus_f", "Promues filles", "nombre"], ["promus_g", "Promus garçons", "nombre"], ["redoublants_f", "Redoublantes filles", "nombre"], ["redoublants_g", "Redoublants garçons", "nombre"],
      ["abandons_f", "Abandons filles", "nombre"], ["abandons_g", "Abandons garçons", "nombre"], ["frequentation", "Taux de fréquentation (%)", "nombre"],
    ],
  },
};

// Le cahier des charges, rubrique par rubrique, et où chaque point se fait dans Easy School.
// lien : onglet de l'Espace Directeur (#…) ou page du logiciel.
export const CAHIER = [
  { rubrique: "Veiller", points: [
    ["à disposer de locaux fonctionnels et accueillants", "#registres/patrimoine", "Patrimoine et état des locaux"],
    ["à se fixer des objectifs de qualité", "#tableau", "Objectifs de l'école (tableau de bord)"],
    ["à tenir à jour les documents de gestion : registres matricules (maîtres, élèves)", "#registres/matricule", "Registres matricules"],
    ["fichier des élèves", "/eleves", "Élèves"],
    ["monographie", "#registres/monographie", "Monographie"],
    ["cahier de supervision et cahier de visites", "#visites", "Visites de classe"],
    ["cahier de visites médicales", "#registres/medicale", "Visites médicales"],
    ["cahier de conseils de maîtres", "#reunions", "Réunions (conseil des maîtres)"],
    ["registre du patrimoine", "#registres/patrimoine", "Patrimoine"],
    ["à une utilisation rationnelle des ressources matérielles et humaines", "/personnel", "Personnel, patrimoine"],
    ["aux statistiques des cinq dernières années, globales et par sexe : effectifs, promotion, redoublement, abandon, réussite aux examens, fréquentation", "#tableau", "Tableau de bord (5 ans)"],
    ["à la bonne conservation et à la sécurité des archives", "/archives", "Archives officielles et sauvegardes"],
    ["à l'engagement, la motivation, la cohésion de l'équipe pédagogique", "#reunions", "Équipes et réunions"],
    ["à l'ordre et la discipline", "#registres/sanctions", "Sanctions"],
    ["au respect du temps d'apprentissage", "/planete", "Emploi du temps et cahier journal"],
    ["à l'assiduité et la ponctualité des maîtres et des élèves", "/absences", "Appel et absences du personnel"],
    ["à une bonne circulation de l'information", "#reunions", "Réunions et procès-verbaux"],
    ["à rendre compte à l'autorité supérieure", "/planete", "Exports PLANETE et espace inspecteur"],
    ["aux activités para, péri et post-scolaires", "/evenements", "Événements"],
  ] },
  { rubrique: "Mettre en place", points: [
    ["une équipe pédagogique performante", "#reunions/equipes", "Équipes"],
    ["une cellule d'animation pédagogique et culturelle", "#reunions/equipes", "Équipes"],
    ["un comité de gestion impliquant la communauté", "#reunions/equipes", "Équipes (CGE)"],
  ] },
  { rubrique: "Organiser", points: [
    ["une séance d'animation pédagogique et culturelle par quinzaine (4 heures)", "#reunions", "Réunions : rappel tous les 15 jours"],
    ["une réunion bimestrielle avec les communautés", "#reunions", "Réunions : rappel tous les 2 mois"],
    ["des échanges entre maîtres, par niveaux et entre niveaux", "#reunions", "Réunions"],
    ["des actions de formation et d'encadrement", "#visites", "Visites et réunions"],
    ["une réunion mensuelle de l'équipe sur les performances des élèves", "#reunions", "Réunion avec les chiffres déjà remplis"],
  ] },
  { rubrique: "Réaliser", points: [
    ["50 % de réussite au CFEE", "#tableau", "Objectif CFEE"],
    ["10 % de redoublement au maximum", "#tableau", "Alerte redoublement"],
    ["visites : deux maîtres par semaine (déchargés), un maître par quinzaine (non déchargés)", "#visites", "Compteur de visites"],
  ] },
  { rubrique: "Afficher", points: [
    ["l'emploi du temps des classes", "#affichage", "Dossier d'affichage"],
    ["la liste nominative du personnel", "#affichage", "Dossier d'affichage"],
    ["les statistiques des élèves et du mobilier", "#affichage", "Dossier d'affichage"],
    ["l'emploi du temps du directeur", "#affichage", "Dossier d'affichage"],
  ] },
  { rubrique: "Contribuer", points: [
    ["à l'inscription au CI", "#tableau", "Effectif du CI"],
    ["au maintien des filles à l'école", "#tableau", "Abandons par sexe"],
    ["à l'accès aux pièces d'état civil (extraits de naissance)", "/planete", "Élèves sans extrait"],
  ] },
  { rubrique: "Contrôler et viser", points: [
    ["les cahiers de préparation (au moins un jour avant)", "#controle", "Contrôle et visa"],
    ["le cahier de roulement (une fois par semaine)", "#controle", "Contrôle et visa"],
    ["les répartitions mensuelles", "#controle", "Contrôle et visa"],
    ["le cahier de leçons par classe et par semaine", "#controle", "Contrôle et visa"],
    ["les cahiers de compositions", "#controle", "Contrôle et visa"],
  ] },
  { rubrique: "Proposer", points: [
    ["des sanctions positives et négatives", "#registres/sanctions", "Sanctions"],
  ] },
];

export const JOURS_SEMAINE = ["", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
export const pc = (x) => (x == null ? "—" : `${String(x).replace(".", ",")} %`);
