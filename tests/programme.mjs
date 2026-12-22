// Tests des fonctions du programme officiel et des manuels : PGHOST=… PGPORT=… node tests/programme.mjs
// (même base locale que tests/e2e.mjs : db/plateforme.sql, db/console-v2.sql, db/inspection.sql et un compte console angy@test.sn / console123).
const PR = await import("../api/v2/_programme.mjs");
let ok = 0, ko = 0;
const verif = (nom, cond, info) => { if (cond) { ok++; console.log("  ✓", nom); } else { ko++; console.log("  ✗", nom, info ? JSON.stringify(info).slice(0, 400) : ""); } };

console.log("Fonctions du programme");
verif("mois de l'année octobre → juillet", PR.moisAnnee("2026-10-01", "2027-07-31").join(",") === "2026-10,2026-11,2026-12,2027-01,2027-02,2027-03,2027-04,2027-05,2027-06,2027-07");
verif("liste collée : puces et numéros retirés", PR.lignesObjectifs("1. Compter jusqu'à 20\n- Lire les nombres\n\n• Ranger\nab").join("|") === "Compter jusqu'à 20|Lire les nombres|Ranger");
verif("créneau « Activités numériques » → numérique", PR.activitesDuCreneau("Activités numériques").join() === "numerique");
verif("créneau « Mathématiques » → les 4 activités", PR.activitesDuCreneau("Mathématiques").length === 4);
verif("créneau « Lecture » → lecture", PR.activitesDuCreneau("Lecture – 30 min").includes("lecture"));
verif("programme de départ : codes uniques", (() => { const c = PR.NIVEAUX_PROGRAMME.flatMap((n) => PR.objectifsDeBase(n).map((o) => o.base_code)); return new Set(c).size === c.length; })());
verif("programme de départ : activités connues", PR.NIVEAUX_PROGRAMME.every((n) => PR.objectifsDeBase(n).every((o) => PR.CODES_ACTIVITES.includes(o.activite))));
const plan = PR.repartirAuto([{ id: 1, activite: "lecture", palier: 1, ordre: 1, seances: 2 }, { id: 2, activite: "lecture", palier: 2, ordre: 2, seances: 2 }, { id: 3, activite: "numerique", palier: 1, ordre: 1, seances: 4 }], ["2026-10", "2026-11"]);
verif("répartition auto : chaque activité étalée sur l'année", plan[1] === "2026-10" && plan[2] === "2026-11" && plan[3] === "2026-11", plan);
verif("répartition auto : objectifs déjà placés gardés", !("1" in PR.repartirAuto([{ id: 1, activite: "lecture", ordre: 1 }], ["2026-10"], { 1: "2026-10" })));
verif("libellé fourniture sans année d'édition", PR.libelleFourniture({ titre: "Mathématiques CI", editeur: "Didactikos", edition: "2025" }) === "Mathématiques CI (Didactikos)");
verif("objectif : activité inconnue refusée", (() => { try { PR.objectifValide({ niveau: "CI", activite: "x", intitule: "a" }); return false; } catch (e) { return e.status === 400; } })());

console.log(`\n${ok} ok, ${ko} en échec`);
if (ko) process.exit(1);
