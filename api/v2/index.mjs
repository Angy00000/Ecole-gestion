import zlib from "node:zlib";
// ═══════════════════════════════════════════════════════════════════════════
//  Ecole-gestion — API v2
//  Fonction Vercel (déployée avec le site). Aucune dépendance : SQL via l'endpoint HTTP Neon.
// ═══════════════════════════════════════════════════════════════════════════
import crypto from "node:crypto";
import * as PL from "./_planete.mjs";
import * as DIR from "./_directeur.mjs";
import * as PR from "./_programme.mjs";

// ── SQL ────────────────────────────────────────────────────────────────────
const CONN = process.env.DATABASE_URL;
const HOST = new URL(CONN).hostname;
const PARSE = {
  16: (v) => v === "t", 20: Number, 21: Number, 23: Number, 700: Number, 701: Number, 1700: Number,
  114: JSON.parse, 3802: JSON.parse,
};
const toParam = (p) => (p === undefined || p === null ? null : typeof p === "object" ? JSON.stringify(p) : String(p));
const mapRows = (b) => {
  const f = b.fields || [];
  return (b.rows || []).map((row) => {
    const o = {};
    for (const { name, dataTypeID } of f) {
      const v = row[name];
      o[name] = v == null ? null : PARSE[dataTypeID] ? PARSE[dataTypeID](v) : v;
    }
    return o;
  });
};
const post = async (body) => {
  const r = await fetch(`https://${HOST}/sql`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Neon-Connection-String": CONN, "Neon-Raw-Text-Output": "true" },
    body: JSON.stringify(body),
  });
  const b = await r.json();
  if (!r.ok) throw new HttpError(400, humanize(b.message || `Erreur base ${r.status}`));
  return b;
};
const q = async (query, params = []) => mapRows(await post({ query, params: params.map(toParam) }));
const one = async (query, params) => (await q(query, params))[0] || null;
const tx = async (list) => (await post({ queries: list.map(([query, params = []]) => ({ query, params: params.map(toParam) })) })).results.map(mapRows);

const humanize = (m) => {
  if (/duplicate key.*email/i.test(m)) return "Cet email est déjà utilisé.";
  if (/duplicate key.*matricule/i.test(m)) return "Ce matricule existe déjà.";
  if (/duplicate key.*eleve_id, annee_id/i.test(m) || /inscriptions_eleve_id_annee_id/i.test(m)) return "Cet élève est déjà inscrit pour cette année.";
  if (/duplicate key.*annee_id, nom/i.test(m)) return "Une classe porte déjà ce nom pour cette année.";
  if (/violates foreign key/i.test(m)) return "Impossible : cet élément est utilisé ailleurs.";
  if (/invalid input syntax for type date/i.test(m)) return "Date invalide.";
  return m;
};

// ── Erreurs & réponses ────────────────────────────────────────────────────
class HttpError extends Error { constructor(status, message, data) { super(message); this.status = status; this.data = data; } }
const fail = (status, message, data) => { throw new HttpError(status, message, data); };
// Nom ou prénom comparés sans tenir compte des majuscules, des espaces en trop ni des accents simples.
const NORM = (col) => `translate(lower(regexp_replace(trim(${col}), '\\s+', ' ', 'g')), 'éèêëàâäîïôöûüùç', 'eeeeaaaiioouuuc')`;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });

// ── Sessions signées ──────────────────────────────────────────────────────
let SECRET;
const secret = async () => (SECRET ||= (await one("select value from public.app_secret where key='auth'")).value);
const b64 = (s) => Buffer.from(s).toString("base64url");
const hmac = (p, k) => crypto.createHmac("sha256", k).update(p).digest("base64url");
const makeToken = async (u) => {
  const p = b64(JSON.stringify({ id: u.id, role: u.role, exp: Date.now() + 12 * 3600e3 }));
  return `${p}.${hmac(p, await secret())}`;
};
const readToken = async (t) => {
  try {
    const [p, s] = (t || "").split(".");
    if (!p || !s) return null;
    const good = hmac(p, await secret());
    if (s.length !== good.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(good))) return null;
    const d = JSON.parse(Buffer.from(p, "base64url").toString());
    return d.exp > Date.now() ? d : null;
  } catch { return null; }
};

// ── Droits ────────────────────────────────────────────────────────────────
const DROITS = {
  admin:      ["*"],
  direction:  ["stock.lire", "stock.ecrire", "eleves.lire", "eleves.ecrire", "eleves.supprimer", "classes.ecrire", "etablissement.ecrire", "annees.ecrire", "journal.lire",
               "finances.lire", "finances.encaisser", "finances.annuler", "depenses.lire", "depenses.ecrire",
               "pedagogie.lire", "pedagogie.ecrire", "enseignants.ecrire", "absences.ecrire", "evenements.lire", "evenements.ecrire", "personnel.lire",
               "infirmerie.lire", "infirmerie.ecrire", "surveillance.lire", "surveillance.ecrire", "reunions.ecrire", "annonces.ecrire"],
  comptable:  ["stock.lire", "eleves.lire", "finances.lire", "finances.encaisser", "depenses.lire", "depenses.ecrire", "evenements.lire", "personnel.lire", "reunions.ecrire"],
  secretaire: ["eleves.lire", "eleves.ecrire", "pedagogie.lire", "absences.ecrire", "evenements.lire", "evenements.ecrire", "personnel.lire", "infirmerie.lire", "infirmerie.ecrire", "reunions.ecrire", "annonces.ecrire"],
  professeur: ["eleves.lire", "pedagogie.lire", "pedagogie.ecrire", "absences.ecrire"],
  // Infirmerie : passages à l'infirmerie et fiches santé, sans argent ni pédagogie
  infirmier:  ["eleves.lire", "infirmerie.lire", "infirmerie.ecrire"],
  // Surveillant général : discipline, appel et retards, sorties, présence du personnel
  surveillant: ["eleves.lire", "pedagogie.lire", "absences.ecrire", "surveillance.lire", "surveillance.ecrire", "personnel.lire", "infirmerie.lire"],
  // Magasinier : fournitures et stock (articles, entrées, sorties, kits remis), sans voir l'argent de l'école.
  magasinier: ["stock.lire", "stock.ecrire", "eleves.lire"],
};
const CODES_DROITS = ["stock.lire", "stock.ecrire", "eleves.lire", "eleves.ecrire", "eleves.supprimer", "classes.ecrire", "pedagogie.lire", "pedagogie.ecrire", "absences.ecrire", "enseignants.ecrire",
  "finances.lire", "finances.encaisser", "finances.annuler", "depenses.lire", "depenses.ecrire", "etablissement.ecrire", "annees.ecrire", "journal.lire", "utilisateurs", "evenements.lire", "evenements.ecrire", "personnel.lire", "infirmerie.lire", "infirmerie.ecrire", "surveillance.lire", "surveillance.ecrire", "reunions.ecrire", "annonces.ecrire"];
const LIBELLES_ROLES = { admin: "Administrateur", direction: "Direction", comptable: "Comptable", secretaire: "Secrétariat", professeur: "Enseignant", infirmier: "Infirmerie", surveillant: "Surveillant général", magasinier: "Magasinier" };
// Rôles créés ou modifiés dans Paramètres (table app.roles), rechargés toutes les 30 s.
let ROLES_PERSO = {}, ROLES_AT = 0;
const chargerRoles = async (force) => {
  if (!force && Date.now() - ROLES_AT < 30e3) return;
  const rows = await q("select code, libelle, droits, classe_seule from app.roles");
  ROLES_PERSO = Object.fromEntries(rows.map((x) => [x.code, x]));
  ROLES_AT = Date.now();
};
const droitsRole = (role) => (role === "admin" ? ["*"] : ROLES_PERSO[role]?.droits || DROITS[role] || []);
const tousLesRoles = () => {
  const out = {};
  for (const code of Object.keys(DROITS)) out[code] = { code, libelle: ROLES_PERSO[code]?.libelle || LIBELLES_ROLES[code], droits: droitsRole(code), systeme: true, classe_seule: ROLES_PERSO[code]?.classe_seule ?? code === "professeur" };
  for (const [code, x] of Object.entries(ROLES_PERSO)) if (!out[code]) out[code] = { code, libelle: x.libelle, droits: x.droits, systeme: false, classe_seule: x.classe_seule };
  return out;
};
// Droits effectifs : ceux choisis pour la personne (s'ils existent), sinon ceux de son rôle. L'administrateur a toujours tout.
const droitsDe = (u) => {
  if (!u) return [];
  if (typeof u === "string") return droitsRole(u);
  if (u.role === "admin") return ["*"];
  return Array.isArray(u.droits) ? u.droits : droitsRole(u.role);
};
const peut = (u, droit) => droitsDe(u).some((d) => d === "*" || d === droit);
// Encaisser implique de connaître les tarifs de l'élève, mais pas de voir les encaissements ni les ventes.
const voitArgent = (u) => ["finances.lire", "finances.encaisser"].some((d) => peut(u, d));
// Pour les comptes sans accès aux finances (secrétaire…) : on retire tous les montants des réponses.
const ARGENT_CLASSE = ["frais_inscription", "uniforme", "tenue_sport", "cours_soir", "mensualite", "mensualite_jan_fev", "mensualite_cantine", "mensualite_cantine_jan_fev", "frais_cantine", "prix_uniforme", "prix_tenue", "prix_cours_soir"];
const ARGENT_INSC = ["mensualite_speciale", "reduction_inscription", "frais_reste", "montant_uniforme", "montant_tenue", "montant_frais_cantine", "montant_cantine_mois", "montant_cours_soir"];
const sansArgent = (ctx, row) => {
  if (!row || voitArgent(ctx.user)) return row;
  const o = { ...row };
  if (typeof o.mensualite_cantine === "number") o.cantine_dispo = o.mensualite_cantine > 0;
  if (typeof o.cours_soir === "number") o.cours_soir_dispo = o.cours_soir > 0;
  if (typeof o.prix_cours_soir === "number") o.cours_soir_dispo = o.prix_cours_soir > 0;
  // Les cases cochées (uniforme, cantine, cours_soir de l'inscription) sont des booléens : on les garde.
  for (const k of ARGENT_CLASSE) if (typeof o[k] === "number") delete o[k];
  for (const k of ARGENT_INSC) delete o[k];
  return o;
};
// Enseignant limité à sa classe : classes dont il est titulaire (via la fiche enseignant liée à son compte).
const classesAutorisees = async (ctx) => {
  if (!ctx.user?.classe_seule || ctx.user.role === "admin") return null;
  if (ctx._classes) return ctx._classes;
  // Sa classe (titulaire) + les autres classes auxquelles la direction lui a donné accès (ex. maître qui a deux classes).
  const rows = await q(`select c.id from app.classes c join app.enseignants e on e.id=c.titulaire_id where e.utilisateur_id=$1
    union select ac.classe_id from app.acces_classes ac join app.enseignants e on e.id=ac.enseignant_id where e.utilisateur_id=$1`, [ctx.user.id]);
  return (ctx._classes = rows.map((x) => x.id));
};
const verifierClasse = async (ctx, classeId) => {
  const ok = await classesAutorisees(ctx);
  if (ok && classeId != null && classeId !== "" && !ok.includes(Number(classeId))) fail(403, "Vous n'avez accès qu'à votre classe.");
};
const verifierEleve = async (ctx, eleveId) => {
  const ok = await classesAutorisees(ctx);
  if (!ok) return;
  const r = await one("select 1 as ok from app.inscriptions where eleve_id=$1 and classe_id = any($2::int[])", [eleveId, `{${ok.join(",")}}`]);
  if (!r) fail(403, "Vous n'avez accès qu'aux élèves de votre classe.");
};
// Espace enseignant : un compte limité à sa classe n'a accès qu'à ses élèves, ses notes, ses absences et son emploi du temps.
const ESPACE_PROF = new Set(["GET /auth/me", "POST /auth/password", "GET /bootstrap", "GET /annees", "GET /classes", "GET /dashboard",
  "GET /eleves", "GET /eleves/:id", "GET /classes/:id/matieres", "GET /evaluations", "POST /evaluations", "PUT /evaluations/:id", "DELETE /evaluations/:id",
  "GET /evaluations/:id/notes", "PUT /evaluations/:id/notes", "GET /bulletins", "PUT /appreciations", "GET /appel", "PUT /appel",
  "GET /absences", "PUT /absences/:id", "DELETE /absences/:id", "GET /emploi", "GET /planete/cahier", "PUT /planete/cahier", "GET /planete/remediation", "PUT /planete/remediation", "GET /programme/info", "GET /programme/classe",
  "GET /reunions", "GET /reunions/:id", "GET /reunion-actions", "PUT /reunion-actions/:id",
  "GET /annonces", "GET /annonces/non-lues", "POST /annonces/:id/lu", "GET /annonces-angy"]);
const espaceProf = (u) => !!u?.classe_seule && u.role !== "admin";
const exige = (ctx, droit) => { if (!peut(ctx.user, droit)) fail(403, "Vous n'avez pas les droits pour cette action."); };
const exigeUn = (ctx, droits) => { if (!droits.some((d) => peut(ctx.user, d))) fail(403, "Vous n'avez pas les droits pour cette action."); };

const journal = async (ctx, action, entite, entite_id, details) => {
  await q("insert into app.journal (utilisateur_id, action, entite, entite_id, details) values ($1,$2,$3,$4,$5)",
    [ctx.user?.id, action, entite, entite_id, details || null]).catch(() => {});
  await gardien(ctx, action, entite, entite_id, details || {}).catch((e) => console.error("gardien", e));
};

// ── Le Gardien : prévient la direction des opérations sensibles (comme dans AngyOS) ──
const F = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/\u202f|\u00a0/g, " ")} F`;
const MOIS_G = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const moisG = (m) => { if (!m) return ""; const [y, mo] = String(m).slice(0, 7).split("-"); return `${MOIS_G[Number(mo) - 1]} ${y}`; };
const voitGardien = (u) => !!u && (u.role === "admin" || u.role === "direction" || peut(u, "journal.lire"));
const alerter = (ctx, kind, niveau, titre, message, lien, cle) =>
  q("insert into app.alertes (kind, niveau, titre, message, lien, auteur_id, auteur, cle) values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (cle) do nothing",
    [kind, niveau, titre.slice(0, 120), message.slice(0, 600), lien || null, ctx.user?.id || null, ctx.user ? `${ctx.user.prenom} ${ctx.user.nom}`.trim() : null, cle || null]);
const eleveDeRecu = (id) => one("select e.id, e.prenom, e.nom, c.nom as classe from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id where r.id=$1", [id]);
const eleveDeInsc = (id) => one("select e.id, e.prenom, e.nom, c.nom as classe from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id where i.id=$1", [id]);
const nomEl = (e) => e ? `${e.prenom} ${e.nom} (${e.classe})` : "un élève";
async function gardien(ctx, action, entite, id, d) {
  const qui = ctx.user ? `${ctx.user.prenom} ${ctx.user.nom}`.trim() : "quelqu'un";
  const k = `${action}:${entite}`;
  if (k === "annulation:recu") {
    const e = await eleveDeRecu(id);
    return alerter(ctx, "recu_annule", "grave", "Reçu annulé", `Le reçu n° ${d.numero} de ${F(d.montant)} pour ${nomEl(e)} a été annulé par ${qui}. Motif : ${d.motif || "—"}.`, `/recus/${id}`);
  }
  if (k === "suppression:recu")
    return alerter(ctx, "recu_supprime", "grave", "Reçu supprimé", `Le reçu n° ${d.numero} de ${F(d.montant)} (${d.eleve}) a été supprimé par ${qui}. Détail : ${d.detail || "—"}.`, null);
  if (k === "modification:recu") {
    const e = await eleveDeRecu(id);
    if (d.ligne_retiree) return alerter(ctx, "recu_modifie", "attention", "Ligne retirée d'un reçu",
      `${qui} a retiré « ${d.ligne_retiree}${d.mois ? " " + moisG(d.mois) : ""} » (${F(d.montant)}) du reçu n° ${d.numero} de ${nomEl(e)}. Motif : ${d.motif || "—"}.`, `/recus/${id}`);
    const baisse = Number(d.apres) < Number(d.avant);
    return alerter(ctx, "recu_modifie", baisse ? "grave" : "attention", baisse ? "Reçu modifié à la baisse" : "Reçu modifié",
      `${qui} a modifié le reçu n° ${d.numero} de ${nomEl(e)} : ${F(d.avant)} → ${F(d.apres)}. Motif : ${d.motif || "—"}.`, `/recus/${id}`);
  }
  if (k === "encaissement:recu") {
    const r = await one(`select r.inscription_id, r.montant, r.date_paiement, (current_date - r.date_paiement) as retard,
        (select count(*) from app.recus x where x.inscription_id=r.inscription_id and x.id<>r.id and not x.annule and x.montant=r.montant and x.created_at > now() - interval '15 minutes') as doublons
      from app.recus r where r.id=$1`, [id]);
    if (!r) return;
    const e = await eleveDeRecu(id);
    if (Number(r.doublons) > 0) await alerter(ctx, "doublon", "attention", "Encaissement en double ?", `${qui} a enregistré deux fois ${F(r.montant)} pour ${nomEl(e)} en moins de 15 minutes (reçu n° ${d.numero}). Vérifiez qu'il ne s'agit pas d'une erreur.`, `/recus/${id}`);
    if (Number(r.retard) > 7) await alerter(ctx, "antidate", "attention", "Paiement antidaté", `Le reçu n° ${d.numero} de ${F(r.montant)} pour ${nomEl(e)} a été daté de ${r.retard} jours en arrière par ${qui}.`, `/recus/${id}`);
    return;
  }
  if (k === "suppression:depense" && d.montant != null)
    return alerter(ctx, "depense_supprimee", "attention", "Dépense supprimée", `${qui} a supprimé la dépense « ${d.libelle} » de ${F(d.montant)}.`, "/depenses");
  if (k === "modification:depense" && d.avant != null && Number(d.avant) !== Number(d.montant))
    return alerter(ctx, "depense_modifiee", "attention", "Dépense modifiée", `${qui} a modifié la dépense « ${d.libelle} » : ${F(d.avant)} → ${F(d.montant)}.`, "/depenses");
  if (k === "suppression:recette" && d.montant != null)
    return alerter(ctx, "recette_supprimee", "grave", "Recette supprimée", `${qui} a supprimé la recette « ${d.libelle} » de ${F(d.montant)}.`, "/recettes");
  if (k === "modification:recette" && d.avant != null && Number(d.montant) < Number(d.avant))
    return alerter(ctx, "recette_modifiee", "grave", "Recette modifiée à la baisse", `${qui} a modifié la recette « ${d.libelle} » : ${F(d.avant)} → ${F(d.montant)}.`, "/recettes");
  if (k === "annulation:salaire")
    return alerter(ctx, "salaire_annule", "attention", "Paiement de salaire annulé", `${qui} a annulé le paiement du salaire de ${d.nom} (${moisG(d.mois)}, ${F(d.montant)}). La dépense correspondante a été retirée.${d.motif ? ` Motif : ${d.motif}.` : ""}`, "/personnel");
  if (k === "suppression:evenement")
    return alerter(ctx, "evenement_supprime", "grave", "Événement supprimé", `${qui} a supprimé l'événement « ${d.titre} »${Number(d.encaisse) ? ` (${F(d.encaisse)} déjà encaissés)` : ""}, avec ses cartes, invités et budget.`, "/evenements");
  if (k === "modification:carte_soutien" && d.avant != null && Number(d.paye) < Number(d.avant))
    return alerter(ctx, "carte_modifiee", "grave", "Carte de soutien modifiée à la baisse", `${qui} a modifié la carte de soutien n° ${d.libelle} : ${F(d.avant)} → ${F(d.paye)} encaissés.`, d.evenement_id ? `/evenements/${d.evenement_id}` : "/evenements");
  if (k === "suppression:carte_soutien" && Number(d.paye) > 0)
    return alerter(ctx, "carte_supprimee", "grave", "Carte de soutien supprimée", `${qui} a supprimé la carte de soutien n° ${d.libelle} (${F(d.paye)} encaissés).`, d.evenement_id ? `/evenements/${d.evenement_id}` : "/evenements");
  if (k === "suppression:budget_evenement" && d.sens === "recette" && Number(d.montant) > 0)
    return alerter(ctx, "recette_supprimee", "grave", "Recette d'événement supprimée", `${qui} a supprimé la recette « ${d.libelle} » de ${F(d.montant)}.`, d.evenement_id ? `/evenements/${d.evenement_id}` : "/evenements");
  if (k === "modification:budget_evenement" && d.sens === "recette" && d.avant != null && Number(d.montant) < Number(d.avant))
    return alerter(ctx, "recette_modifiee", "grave", "Recette d'événement modifiée à la baisse", `${qui} a modifié la recette « ${d.libelle} » : ${F(d.avant)} → ${F(d.montant)}.`, d.evenement_id ? `/evenements/${d.evenement_id}` : "/evenements");
  if (k === "suppression:eleve" || k === "sortie:eleve")
    return alerter(ctx, "eleve_retire", "attention", k === "sortie:eleve" ? "Élève sorti de l'école" : "Élève supprimé",
      `${qui} a ${k === "sortie:eleve" ? "marqué comme sorti" : "supprimé"} ${d.nom || "un élève"}.`, k === "sortie:eleve" ? `/eleves/${id}` : null);
  if ((action === "mois_retire") && entite === "inscription") {
    const e = await eleveDeInsc(id);
    return alerter(ctx, "mois_retire", "attention", "Mois retiré de la scolarité", `${qui} a retiré ${moisG(d.mois)} de la scolarité de ${nomEl(e)} (plus rien à payer pour ce mois). Motif : ${d.motif || "—"}.`, e ? `/eleves/${e.id}` : null);
  }
  if (k === "modification:inscription") {
    if (!d.faveurs) return;
    d = d.faveurs;
    const faveurs = [];
    if (d.gratuit === true) faveurs.push("scolarité gratuite");
    if (d.inscription_offerte === true) faveurs.push("inscription offerte");
    if (Number(d.reduction_inscription) > 0) faveurs.push(`réduction de ${F(d.reduction_inscription)} sur l'inscription`);
    if (Number(d.mensualite_speciale) > 0) faveurs.push(`mensualité spéciale de ${F(d.mensualite_speciale)}`);
    if (!faveurs.length) return;
    const e = await eleveDeInsc(id);
    return alerter(ctx, "faveur", "attention", "Réduction accordée", `${qui} a accordé à ${nomEl(e)} : ${faveurs.join(", ")}.`, e ? `/eleves/${e.id}` : null);
  }
  if (k === "creation:mouvement_stock" && (d.sens === "sortie" || (d.sens === "ajustement" && Number(d.quantite) < 0)))
    return alerter(ctx, "retrait_stock", "attention", "Stock retiré à la main", `${qui} a retiré ${Math.abs(d.quantite)} × ${d.article} du stock (${d.sens === "sortie" ? "sortie" : "ajustement"}).`, "/fournitures");
  if (k === "suppression:mouvement_stock")
    return alerter(ctx, "retrait_stock", "attention", "Mouvement de stock supprimé", `${qui} a supprimé un mouvement de stock (${d.sens}, ${d.quantite}).`, "/fournitures");
  if (k === "suppression:evaluation")
    return alerter(ctx, "notes_supprimees", "attention", "Évaluation supprimée", `${qui} a supprimé une évaluation${d.libelle ? ` « ${d.libelle} »` : ""} et toutes ses notes.`, "/notes");
  if (entite === "utilisateur" && (action === "creation" || action === "modification"))
    return alerter(ctx, "acces", "info", action === "creation" ? "Nouveau compte créé" : "Compte modifié", `${qui} a ${action === "creation" ? "créé le compte" : "modifié le compte"} ${d.email || ""}${d.role ? ` (rôle : ${d.role})` : ""}${d.droits ? " — accès changés" : ""}${d.mot_de_passe ? " — mot de passe réinitialisé" : ""}${d.actif === false ? " — compte désactivé" : ""}.`, "/parametres/utilisateurs");
  if (entite === "role" && action !== "creation")
    return alerter(ctx, "acces", "info", "Rôle modifié", `${qui} a ${action === "suppression" ? "supprimé" : "modifié"} le rôle « ${d.code} ».`, "/parametres/roles");
}

// Bilan de la journée : envoyé à partir de 18 h (heure de Dakar) à la première consultation ;
// si personne n'a ouvert le logiciel le soir, il arrive le lendemain matin (bilan de la veille).
async function bilanJour(decalage) {
  const r = await one(`select (current_date - $1::int)::text as jour,
      (select coalesce(sum(montant),0) from app.recus where not annule and created_at::date = current_date - $1::int) as encaisse,
      (select count(*) from app.recus where not annule and created_at::date = current_date - $1::int) as nb,
      (select coalesce(sum(montant),0) from app.depenses where created_at::date = current_date - $1::int) as depenses,
      (select count(*) from app.inscriptions where created_at::date = current_date - $1::int) as inscriptions,
      (select count(*) from app.absences where date_absence = current_date - $1::int) as absences,
      (select count(*) from app.alertes where kind<>'resume' and created_at::date = current_date - $1::int) as alertes,
      exists (select 1 from app.alertes where cle = 'resume-' || (current_date - $1::int)::text) as deja`, [decalage]).catch(() => null);
  if (!r || r.deja || (Number(r.nb) === 0 && Number(r.depenses) === 0 && Number(r.alertes) === 0)) return;
  const [, m, j] = r.jour.split("-");
  const msg = `Encaissé : ${F(r.encaisse)} (${r.nb} reçu${r.nb > 1 ? "s" : ""}) · Dépenses : ${F(r.depenses)} · Reste en caisse du jour : ${F(r.encaisse - r.depenses)} · Nouvelles inscriptions : ${r.inscriptions}` +
    (Number(r.absences) ? ` · Absences : ${r.absences}` : "") +
    (Number(r.alertes) ? ` · ${r.alertes} alerte${r.alertes > 1 ? "s" : ""} du Gardien.` : " · Aucune opération suspecte.");
  await alerter({}, "resume", "info", `${decalage ? "Bilan du" : "Bilan de la journée —"} ${Number(j)} ${MOIS_G[Number(m) - 1]}`, msg, "/rapports", `resume-${r.jour}`);
}
async function bilanVeille() {
  if (new Date().getUTCHours() >= 18) await bilanJour(0);
  await bilanJour(1);
}

// ── Validation ────────────────────────────────────────────────────────────
const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj && k in obj).map((k) => [k, obj[k] === "" ? null : obj[k]]));
const COLS_ELEVE = ["nom","prenom","sexe","date_naissance","lieu_naissance","adresse","pere_nom","pere_prenom","pere_profession","pere_telephone","mere_nom","mere_prenom","mere_profession","mere_telephone","tuteur_nom","tuteur_telephone","observations","statut","extrait_naissance","nationalite","langue","orphelin","handicap","motif_entree","statut_planete","prescolaire"];
const COLS_CLASSE = ["nom","cycle","niveau_planete","type_classe","ordre","capacite","titulaire_id","bareme","frais_inscription","uniforme","tenue_sport","cours_soir","mensualite","mensualite_jan_fev","mensualite_cantine","mensualite_cantine_jan_fev","frais_cantine"];
const COLS_INSC = ["classe_id","cantine","cours_soir","uniforme","tenue_sport","reduction_inscription","statut","mensualite_speciale","gratuit","inscription_offerte","date_inscription","type","cantine_debut","cantine_fin","cours_soir_debut","cours_soir_fin"];
const COLS_ETAB = ["nom","slogan","adresse","telephones","email","site_web","ninea","bp","autorisation","logo","directeur","ville","fiche_infos","textes","modules","rccm","forme_juridique","ipres_numero","css_numero","taux_at","cotisations_auto"];
const insertSql = (table, data) => {
  const k = Object.keys(data);
  return [`insert into ${table} (${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")}) returning *`, k.map((c) => data[c])];
};
const updateSql = (table, id, data, extra = "") => {
  const k = Object.keys(data);
  if (!k.length) fail(400, "Rien à modifier.");
  return [`update ${table} set ${k.map((c, i) => `${c}=$${i + 1}`).join(",")}${extra} where id=$${k.length + 1} returning *`, [...k.map((c) => data[c]), id]];
};
const requis = (obj, champs) => {
  for (const [k, label] of champs) if (obj?.[k] == null || String(obj[k]).trim() === "") fail(400, `${label} est obligatoire.`);
};
const USER_COLS = "id, nom, prenom, email, role, actif, dernier_login, created_at, droits, classe_seule";
const anneeCourante = async (id) => id ? Number(id) : (await one("select id from app.annees where active"))?.id;

// ═══════════════════════════════════════════════════════════════════════════
//  ROUTES
// ═══════════════════════════════════════════════════════════════════════════
const routes = [];
const route = (method, pattern, handler, { public: pub = false } = {}) => {
  const keys = [];
  const re = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), "([^/]+)")) + "/?$");
  routes.push({ method, re, keys, handler, pub, pattern });
};

// ── Authentification ──────────────────────────────────────────────────────
const MAX_ECHECS = 5, BLOCAGE_MIN = 15;
route("POST", "/auth/login", async ({ body }) => {
  const email = String(body.email || "").trim().toLowerCase();
  const { n } = await one(`select count(*) as n from app.echecs_connexion where lower(email)=$1 and created_at > now() - interval '${BLOCAGE_MIN} minutes'`, [email]);
  if (n >= MAX_ECHECS) fail(429, `Trop de tentatives échouées pour ce compte. Réessayez dans ${BLOCAGE_MIN} minutes.`);
  const u = await one(
    `update app.utilisateurs set dernier_login = now()
     where lower(email)=lower($1) and actif and mot_de_passe = crypt($2, mot_de_passe)
     returning ${USER_COLS}`, [body.email?.trim() || "", body.mot_de_passe || ""]);
  if (!u) {
    await q("insert into app.echecs_connexion (email) values ($1)", [email]);
    const reste = MAX_ECHECS - n - 1;
    fail(401, reste > 0 ? `Email ou mot de passe incorrect. ${reste} essai${reste > 1 ? "s" : ""} restant${reste > 1 ? "s" : ""} avant blocage.` : `Email ou mot de passe incorrect. Compte bloqué ${BLOCAGE_MIN} minutes.`);
  }
  await q("delete from app.echecs_connexion where lower(email)=$1 or created_at < now() - interval '1 day'", [email]);
  await journal({ user: u }, "connexion", "utilisateur", u.id);
  return { user: u, token: await makeToken(u) };
}, { public: true });

route("GET", "/auth/me", async (ctx) => ({ user: ctx.user }));

// ══ Pont avec la console Easy School (Angy Company) ═════════════════════════════════
// La console voit le résumé de l'école et peut l'ouvrir en mode support. Chaque demande porte un jeton
// signé avec le secret partagé PONT_CONSOLE_SECRET (variable d'environnement), valable 5 minutes au plus.
const pontJeton = (t) => {
  const cle = process.env.PONT_CONSOLE_SECRET || "";
  if (cle.length < 32) return null;
  const [p, s] = String(t || "").split(".");
  if (!p || !s) return null;
  const bon = hmac(p, cle);
  if (s.length !== bon.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(bon))) return null;
  try { const o = JSON.parse(Buffer.from(p, "base64url").toString()); return o.exp > Date.now() && o.exp < Date.now() + 5 * 60e3 ? o : null; } catch { return null; }
};
const adminPrincipal = () => one(`select ${USER_COLS} from app.utilisateurs where actif and role='admin' order by id limit 1`);
route("GET", "/pont/resume", async (ctx) => {
  const o = pontJeton(ctx.query.t);
  if (!o || o.action !== "resume") fail(401, "Accès refusé.");
  const admin = await adminPrincipal();
  if (!admin) fail(404, "Aucun administrateur actif.");
  await chargerRoles();
  const tb = routes.find((x) => x.method === "GET" && x.pattern === "/dashboard");
  const d = await tb.handler({ user: admin, query: {}, params: {}, body: {} });
  const etab = await one("select nom, ville, telephones from app.etablissement where id=1");
  const act = await one("select max(dernier_login) as derniere_connexion, count(*) filter (where actif) as comptes from app.utilisateurs");
  // Chiffres seulement : pas la liste des derniers paiements (noms des élèves) ni l'historique détaillé
  const f = d.finances ? { jour: d.finances.jour, mois: d.finances.mois, annee: d.finances.annee, depenses_mois: d.finances.depenses_mois, impayes: d.finances.impayes } : null;
  return { etablissement: { nom: etab?.nom, ville: etab?.ville }, effectif: { total: d.effectif?.total }, finances: f, documents: d.documents, ...act };
}, { public: true });
// « Voir comme » : session d'une personne précise, en lecture seule, 1 heure, notée dans le journal.
route("POST", "/pont/voir", async (ctx) => {
  const o = pontJeton(ctx.body?.t);
  if (!o || o.action !== "voir") fail(401, "Lien expiré : rouvrez l'école depuis la console.");
  const u = await one(`select ${USER_COLS} from app.utilisateurs where id=$1 and actif`, [Number(o.utilisateur_id) || 0]);
  if (!u) fail(404, "Compte introuvable ou bloqué.");
  await journal({ user: u }, "voir comme (console Angy Company, lecture seule)", "utilisateur", u.id, { par: String(o.par || "console").slice(0, 80) });
  const p = b64(JSON.stringify({ id: u.id, role: u.role, lec: 1, nom: `${u.prenom || ""} ${u.nom || ""}`.trim(), exp: Date.now() + 3600e3 }));
  return { user: { ...u, doit_changer_mdp: false }, token: `${p}.${hmac(p, await secret())}` };
}, { public: true });
route("POST", "/pont/support", async (ctx) => {
  const o = pontJeton(ctx.body?.t);
  if (!o || o.action !== "support") fail(401, "Lien expiré : rouvrez l'école depuis la console.");
  const admin = await adminPrincipal();
  if (!admin) fail(404, "Aucun administrateur actif.");
  await journal({ user: admin }, "mode support (console Angy Company)", "utilisateur", admin.id, { par: String(o.par || "console").slice(0, 80) });
  return { user: admin, token: await makeToken(admin) };
}, { public: true });

// Annonces d'Angy Company publiées depuis la console Easy School : l'école vient les lire par le pont signé
// (même secret PONT_CONSOLE_SECRET). Rien n'est enregistré ici ; en cas de souci, aucune annonce, l'école continue normalement.
const EASY_SCHOOL = (process.env.EASY_SCHOOL_URL || "https://easyschool.pro").replace(/\/+$/, "");
let annoncesAngy = { t: 0, rows: [] };
route("GET", "/annonces-angy", async () => {
  const cle = process.env.PONT_CONSOLE_SECRET || "";
  if (cle.length < 32) return [];
  if (Date.now() - annoncesAngy.t < 60e3) return annoncesAngy.rows;
  let rows = annoncesAngy.rows;
  try {
    const p = b64(JSON.stringify({ action: "annonces", exp: Date.now() + 2 * 60e3 }));
    const r = await fetch(`${EASY_SCHOOL}/api/v2/plateforme/pont/annonces?t=${encodeURIComponent(`${p}.${hmac(p, cle)}`)}`, { signal: AbortSignal.timeout(5000) });
    const d = await r.json().catch(() => null);
    if (r.ok && Array.isArray(d)) rows = d.slice(0, 5).map((a) => ({ id: Number(a.id), titre: String(a.titre || "").slice(0, 120), message: String(a.message || "").slice(0, 2000), niveau: a.niveau === "important" ? "important" : "info", debut: a.debut }));
    else console.error("annonces-angy", r.status);
  } catch (e) { console.error("annonces-angy", e?.message); }
  annoncesAngy = { t: Date.now(), rows };
  return rows;
});

// ══ Espace parents : matricule de l'élève + code parent (remis par l'école) ══════════
const tokenParent = async (eleveId) => {
  const p = b64(JSON.stringify({ parent: eleveId, exp: Date.now() + 120 * 864e5 }));
  return `${p}.${hmac(p, await secret())}`;
};
const lireParent = async (req) => {
  const t = await readToken(req);
  if (!t?.parent) fail(401, "Session parent expirée : reconnectez-vous avec le matricule et le code.");
  return Number(t.parent);
};
route("POST", "/eleves/:id/code-parent", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  const r = await one("update app.eleves set code_parent=app.nouveau_code_parent() where id=$1 returning code_parent", [ctx.params.id]);
  await journal(ctx, "modification", "eleve", Number(ctx.params.id), { code_parent: "nouveau" });
  return r;
});
route("GET", "/parents/codes", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const p = [annee]; let w = "";
  if (ctx.query.classe_id) { p.push(ctx.query.classe_id); w = ` and i.classe_id=$${p.length}`; }
  return q(`select e.id, e.matricule, e.prenom, e.nom, e.code_parent, c.nom as classe, c.ordre,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone
    from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id
    where i.annee_id=$1 and i.statut='active'${w} order by c.ordre, e.nom, e.prenom`, p);
});
route("POST", "/parents/connexion", async ({ body }) => {
  const mat = String(body.matricule || "").trim().toUpperCase(), code = String(body.code || "").trim().toUpperCase().replace(/\s/g, "");
  const cle = `parent:${mat}`;
  const { n } = await one(`select count(*) as n from app.echecs_connexion where email=$1 and created_at > now() - interval '${BLOCAGE_MIN} minutes'`, [cle]);
  if (n >= MAX_ECHECS) fail(429, `Trop d'essais. Réessayez dans ${BLOCAGE_MIN} minutes.`);
  const e = await one("select id, prenom, nom from app.eleves where upper(matricule)=$1 and code_parent=$2 and statut<>'sorti'", [mat, code]);
  if (!e) { await q("insert into app.echecs_connexion (email) values ($1)", [cle]); fail(401, "Matricule ou code incorrect. Vérifiez la carte remise par l'école."); }
  await q("delete from app.echecs_connexion where email=$1", [cle]);
  return { token: await tokenParent(e.id), eleve: { id: e.id, prenom: e.prenom, nom: e.nom } };
}, { public: true });
route("GET", "/parents/enfant", async (ctx) => {
  const id = await lireParent(ctx.token);
  const e = await one("select id, matricule, prenom, nom, sexe, date_naissance, statut from app.eleves where id=$1 and statut<>'sorti'", [id]);
  if (!e) fail(401, "Cet élève n'est plus inscrit. Contactez l'école.");
  const [etab] = await q("select nom, adresse, telephones, ville from app.etablissement where id=1");
  const ins = await one(`select i.id, i.classe_id, c.nom as classe, a.libelle as annee, t.prenom || ' ' || t.nom as titulaire
    from app.inscriptions i join app.annees a on a.id=i.annee_id and a.active join app.classes c on c.id=i.classe_id left join app.enseignants t on t.id=c.titulaire_id
    where i.eleve_id=$1 and i.statut='active' order by i.id desc limit 1`, [id]);
  if (!ins) return { eleve: e, etablissement: etab, inscription: null, annonces: await annoncesParent(id, null).catch(() => []) };
  const [recus, notes, absences, edt, fournitures] = await tx([
    [`select r.id, r.numero, r.date_paiement::text, r.montant, r.mode, r.annule,
        (select json_agg(json_build_object('type', p.type, 'mois', to_char(p.mois,'YYYY-MM'), 'montant', p.montant, 'libelle', p.libelle) order by p.mois nulls first, p.id) from app.paiements p where p.recu_id=r.id) as lignes
      from app.recus r where r.inscription_id=$1 and not r.annule order by r.date_paiement desc, r.id desc`, [ins.id]],
    [`select ev.id, ev.libelle, ev.type, ev.trimestre, ev.date_eval::text as date, ev.bareme, m.nom as matiere, n.note, n.absent
      from app.evaluations ev join app.matieres m on m.id=ev.matiere_id left join app.notes n on n.evaluation_id=ev.id and n.inscription_id=$2
      where ev.classe_id=$1 order by ev.date_eval desc nulls last, ev.id desc`, [ins.classe_id, ins.id]],
    [`select date_absence::text as date, moment, type, justifiee, motif from app.absences where inscription_id=$1 order by date_absence desc`, [ins.id]],
    [`select t.jour, to_char(t.heure_debut,'HH24:MI') as heure_debut, to_char(t.heure_fin,'HH24:MI') as heure_fin, t.libelle, m.nom as matiere
      from app.emploi_temps t left join app.matieres m on m.id=t.matiere_id where t.classe_id=$1 order by t.jour, t.heure_debut, t.id`, [ins.classe_id]],
    ["select libelle, quantite, remarque, prix from app.fournitures_classe where classe_id=$1 order by ordre, id", [ins.classe_id]],
  ]);
  const sit = await situation(ins.id);
  const bulletins = [];
  for (const tri of [1, 2, 3]) {
    if (!notes.some((n) => n.trimestre === tri && n.note != null)) continue;
    const b = await calculerBulletins(ins.classe_id, tri);
    const r = b.eleves.find((x) => x.inscription_id === ins.id);
    if (r) bulletins.push({ trimestre: tri, moyenne: r.moyenne, rang: r.rang, total: r.total, sur: r.sur, moyenne_generale: r.moyenne_generale, rang_general: r.rang_general, mention: r.mention, effectif: b.stats.effectif, moyenne_classe: b.stats.moyenne,
      bareme: b.classe.bareme, lignes: r.lignes, observation: r.observation, decision: r.decision, absences: r.absences, retards: r.retards });
  }
  const annonces = await annoncesParent(id, ins.classe_id).catch(() => []);
  return { eleve: e, etablissement: etab, inscription: ins, situation: sit, recus, notes, absences, emploi: edt, fournitures, bulletins, annonces };
}, { public: true });

route("POST", "/auth/password", async (ctx) => {
  const { ancien, nouveau } = ctx.body;
  if (!nouveau || nouveau.length < 8) fail(400, "Le nouveau mot de passe doit faire au moins 8 caractères.");
  const r = await one(`update app.utilisateurs set mot_de_passe = crypt($1, gen_salt('bf'))
    where id=$2 and mot_de_passe = crypt($3, mot_de_passe) returning id`, [nouveau, ctx.user.id, ancien || ""]);
  if (!r) fail(400, "L'ancien mot de passe est incorrect.");
  await journal(ctx, "changement_mot_de_passe", "utilisateur", ctx.user.id);
  return { ok: true };
});

// ── Démarrage de l'app : tout le référentiel en un appel ──────────────────
route("GET", "/bootstrap", async (ctx) => {
  const [[etab], annees, types] = await tx([
    ["select * from app.etablissement where id=1"],
    ["select * from app.annees order by debut desc"],
    ["select * from app.types_paiement where actif order by libelle"],
  ]);
  const argent = peut(ctx.user, "finances.lire");
  const sansFrais = (a) => argent ? a : Object.fromEntries(Object.entries(a).filter(([k]) => !k.startsWith("frais_")));
  return { user: ctx.user, etablissement: etab, annees: annees.map(sansFrais), types_paiement: argent ? types : [], droits: droitsDe(ctx.user), gardien: voitGardien(ctx.user), classes_autorisees: await classesAutorisees(ctx),
    roles: Object.fromEntries(Object.values(tousLesRoles()).map((x) => [x.code, x.libelle])) };
});

// ── Établissement ─────────────────────────────────────────────────────────
// Modules choisis par l'école : { code: true | false } (voir src/lib/modules.js). Un module désactivé est seulement caché.
const CODES_MODULES = ["finances", "services", "planete", "vie_scolaire", "infirmerie", "evenements", "imprimes", "archives", "directeur", "programme"];
function modulesValides(m) {
  if (m == null) return null;
  if (typeof m !== "object" || Array.isArray(m)) fail(400, "Réglage des modules invalide.");
  return Object.fromEntries(CODES_MODULES.filter((k) => typeof m[k] === "boolean").map((k) => [k, m[k]]));
}
route("PUT", "/etablissement", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const d = pick(ctx.body, COLS_ETAB);
  if ("modules" in d) { d.modules = modulesValides(d.modules); await q("alter table app.etablissement add column if not exists modules jsonb"); }
  if ("taux_at" in d) d.taux_at = Math.min(10, Math.max(0, Number(d.taux_at) || 1));
  if ("nom" in d) requis(d, [["nom", "Le nom de l'école"]]);
  const r = await one(...updateSql("app.etablissement", 1, d, ", updated_at=now()"));
  await journal(ctx, "modification", "etablissement", 1);
  return r;
});

// ── Années scolaires ──────────────────────────────────────────────────────
route("GET", "/annees", async (ctx) => (await q(
  `select a.*, (select count(*) from app.inscriptions i where i.annee_id=a.id and i.statut='active') as effectif
   from app.annees a order by debut desc`)).map((a) => peut(ctx.user, "finances.lire") ? a : Object.fromEntries(Object.entries(a).filter(([k]) => !k.startsWith("frais_")))));

route("POST", "/annees", async (ctx) => {
  exige(ctx, "annees.ecrire");
  const { libelle, debut, fin, copier_de } = ctx.body;
  requis(ctx.body, [["libelle", "Le libellé"], ["debut", "La date de début"], ["fin", "La date de fin"]]);
  const a = await one("insert into app.annees (libelle, debut, fin) values ($1,$2,$3) returning *", [libelle, debut, fin]);
  if (copier_de) await tx([
    [`insert into app.classes (annee_id, ${(await colsClasse()).join(",")})
     select $1, ${(await colsClasse()).join(",")} from app.classes where annee_id=$2`, [a.id, copier_de]],
    [`insert into app.matieres (classe_id, nom, coefficient, bareme, ordre, enseignant_id)
     select cn.id, m.nom, m.coefficient, m.bareme, m.ordre, m.enseignant_id
     from app.matieres m join app.classes co on co.id=m.classe_id and co.annee_id=$2
     join app.classes cn on cn.annee_id=$1 and cn.nom=co.nom`, [a.id, copier_de]],
  ]);
  await journal(ctx, "creation", "annee", a.id, { libelle });
  return a;
});

route("PUT", "/annees/:id", async (ctx) => {
  exige(ctx, "annees.ecrire");
  return one(...updateSql("app.annees", ctx.params.id, pick(ctx.body, ["libelle", "debut", "fin", "frais_cours_soir", "frais_cantine_jour", "frais_cotisation", "frais_fournitures", "frais_cours_vacances"])));
});

route("POST", "/annees/:id/activer", async (ctx) => {
  exige(ctx, "annees.ecrire");
  await tx([
    ["update app.annees set active=false where active"],
    ["update app.annees set active=true where id=$1", [ctx.params.id]],
  ]);
  await journal(ctx, "activation", "annee", Number(ctx.params.id));
  return { ok: true };
});

// ── Classes & tarifs ──────────────────────────────────────────────────────
route("GET", "/classes", async (ctx) => {
  const annee = await anneeCourante(ctx.query.annee_id);
  return q(`select c.*, t.prenom || ' ' || t.nom as titulaire,
      (select count(*) from app.matieres m where m.classe_id=c.id) as nb_matieres,
      (select count(*) from app.inscriptions i where i.classe_id=c.id and i.statut='active') as effectif,
      (select count(*) filter (where e.sexe='F') from app.inscriptions i join app.eleves e on e.id=i.eleve_id where i.classe_id=c.id and i.statut='active') as filles
    from app.classes c left join app.enseignants t on t.id=c.titulaire_id where c.annee_id=$1 order by c.ordre, c.nom`, [annee]).then(async (rows) => { const ok = await classesAutorisees(ctx); return rows.filter((x) => !ok || ok.includes(x.id)).map((x) => sansArgent(ctx, x)); });
});

route("POST", "/classes", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const d = pick(ctx.body, COLS_CLASSE);
  requis(d, [["nom", "Le nom de la classe"]]);
  await verifClassePl(d);
  d.annee_id = await anneeCourante(ctx.body.annee_id);
  const r = await one(...insertSql("app.classes", d));
  await journal(ctx, "creation", "classe", r.id, { nom: r.nom });
  return r;
});

route("PUT", "/classes/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const dc = pick(ctx.body, COLS_CLASSE);
  await verifClassePl(dc);
  const r = await one(...updateSql("app.classes", ctx.params.id, dc));
  await journal(ctx, "modification", "classe", r.id, { nom: r.nom });
  return r;
});

route("DELETE", "/classes/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const n = await one("select count(*) as n from app.inscriptions where classe_id=$1", [ctx.params.id]);
  if (n.n > 0) fail(400, `Impossible : ${n.n} élève(s) sont inscrits dans cette classe.`);
  await q("delete from app.classes where id=$1", [ctx.params.id]);
  await journal(ctx, "suppression", "classe", Number(ctx.params.id));
  return { ok: true };
});

// ── Tableau de bord ───────────────────────────────────────────────────────
route("GET", "/dashboard", async (ctx) => {
  const annee = await anneeCourante(ctx.query.annee_id);
  const voitFinances = peut(ctx.user, "finances.lire");
  const okCl = await classesAutorisees(ctx);
  const filtre = okCl ? ` and i.classe_id = any('{${okCl.join(",") || 0}}'::int[])` : "";
  const filtreC = okCl ? ` and c.id = any('{${okCl.join(",") || 0}}'::int[])` : "";
  const [[eff], classes, recentes, [fin], paiements, evolution] = await tx([
    [`select count(*) as total,
        count(*) filter (where e.sexe='F') as filles,
        count(*) filter (where e.sexe='M') as garcons,
        count(*) filter (where i.type='nouvelle') as nouveaux,
        count(*) filter (where i.type='reinscription') as reinscrits,
        count(*) filter (where i.cantine) as cantine
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id
      where i.annee_id=$1 and i.statut='active'${filtre}`, [annee]],
    [`select c.id, c.nom, c.cycle, c.capacite, count(i.id) as effectif
      from app.classes c left join app.inscriptions i on i.classe_id=c.id and i.statut='active'
      where c.annee_id=$1${filtreC} group by c.id order by c.ordre`, [annee]],
    [`select e.id, e.matricule, e.nom, e.prenom, e.sexe, c.nom as classe, c.cycle, i.date_inscription, i.type
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id
      where i.annee_id=$1${filtre} order by i.created_at desc limit 6`, [annee]],
    // Chiffres de l'école seule : la cantine et les cours du soir ont leurs propres espaces.
    [`select coalesce(sum(p.montant) filter (where r.date_paiement=current_date),0) as jour,
        coalesce(sum(p.montant) filter (where date_trunc('month',r.date_paiement)=date_trunc('month',current_date)),0) as mois,
        coalesce(sum(p.montant),0) as annee,
        count(distinct r.id) filter (where r.date_paiement=current_date) as nb_jour,
        (select coalesce(sum(d.montant),0) from app.depenses d where d.activite='ecole' and date_trunc('month',d.date_depense)=date_trunc('month',current_date)) as depenses_mois
      from app.paiements p join app.recus r on r.id=p.recu_id join app.inscriptions i on i.id=r.inscription_id
      where i.annee_id=$1 and not r.annule and ${condAct("ecole")}`, [annee]],
    [`select r.id, r.numero, r.montant, r.mode, r.date_paiement, e.id as eleve_id, e.nom, e.prenom,
        (select string_agg(distinct p.type, ',') from app.paiements p where p.recu_id=r.id) as types
      from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id
      where i.annee_id=$1 and not r.annule order by r.created_at desc limit 6`, [annee]],
    [`select to_char(d, 'YYYY-MM') as mois, coalesce((select sum(p.montant) from app.paiements p join app.recus r on r.id=p.recu_id
        where date_trunc('month', r.date_paiement)=d and not r.annule and ${condAct("ecole")}),0) as montant
      from generate_series(date_trunc('month', current_date) - interval '5 months', date_trunc('month', current_date), interval '1 month') d
      order by d`],
  ]);
  let impayes = null;
  if (voitFinances) {
    // Retards = jusqu'au mois précédent (le mois en cours n'est pas encore en retard).
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    const r = await one(`select coalesce(sum(v),0) as total, count(*) filter (where v > 0) as eleves from (select ${resteAct("ecole")} as v from (${SQL_IMPAYES}) x) y`, [annee, d.toISOString().slice(0, 10)]);
    impayes = r;
  }
  // Documents officiels (Paramètres → Archives) : expirés, expirent dans 60 jours, essentiels manquants
  let documents = null;
  if (peut(ctx.user, "etablissement.ecrire")) {
    try {
      const [[d]] = await tx([[`select
        count(*) filter (where date_expiration < current_date) as expires,
        count(*) filter (where date_expiration >= current_date and date_expiration <= current_date + 60) as bientot,
        (select string_agg(x, ',') from unnest(array['ninea','autorisation','rccm','statuts']) x where not exists (select 1 from app.archives a2 where a2.type = x)) as manquants,
        (select string_agg(titre || ' (' || to_char(date_expiration, 'DD/MM/YYYY') || ')', ', ' order by date_expiration) from app.archives where date_expiration <= current_date + 60) as liste
        from app.archives`]]);
      documents = d;
      // Conformité de l'école : numéros officiels saisis, documents essentiels classés, rien d'expiré
      const [et] = await q("select ninea, autorisation, rccm, cotisations_auto, ipres_numero, css_numero from app.etablissement where id=1");
      const manque = (d.manquants || "").split(",").filter(Boolean);
      const items = [
        { l: "NINEA saisi dans les paramètres", ok: !!et?.ninea },
        { l: "N° d'autorisation d'ouverture saisi", ok: !!et?.autorisation },
        { l: "RCCM saisi", ok: !!et?.rccm },
        { l: "NINEA classé dans les archives", ok: !manque.includes("ninea") },
        { l: "Autorisation d'ouverture classée", ok: !manque.includes("autorisation") },
        { l: "RCCM classé", ok: !manque.includes("rccm") },
        { l: "Statuts classés", ok: !manque.includes("statuts") },
        { l: "Aucun document expiré", ok: !(Number(d.expires) > 0) },
      ];
      if (et?.cotisations_auto) items.push({ l: "N° employeur IPRES saisi", ok: !!et.ipres_numero }, { l: "N° employeur CSS saisi", ok: !!et.css_numero });
      try {
        documents.echeances = await q("select id, libelle, date_echeance, (date_echeance - current_date) as jours from app.echeances where active and date_echeance <= current_date + prevenir order by date_echeance limit 8");
      } catch { documents.echeances = []; }
      documents.conformite = { items, pct: Math.round((items.filter((x) => x.ok).length / items.length) * 100) };
    } catch { documents = null; }
  }
  return {
    effectif: eff, classes, recentes, documents,
    finances: voitFinances ? { ...fin, paiements, evolution, impayes } : null,
  };
});

// ── Élèves ────────────────────────────────────────────────────────────────
const SORTS = { nom: "e.nom, e.prenom", matricule: "e.matricule", classe: "c.ordre, e.nom", recent: "e.created_at desc" };

route("GET", "/eleves", async (ctx) => {
  exige(ctx, "eleves.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const { q: recherche, classe_id, sexe, statut = "actif", sort = "nom", inscrits = "oui" } = ctx.query;
  const limit = Math.min(Number(ctx.query.limit) || 50, 500);
  const page = Math.max(Number(ctx.query.page) || 1, 1);
  const where = ["1=1"]; const p = [annee];
  if (statut !== "tous") { p.push(statut); where.push(`e.statut=$${p.length}`); }
  if (inscrits === "oui") where.push("i.id is not null");
  if (inscrits === "non") where.push("i.id is null");
  if (classe_id) { p.push(classe_id); where.push(`i.classe_id=$${p.length}`); }
  const okCl = await classesAutorisees(ctx);
  if (okCl) { p.push(`{${okCl.join(",") || 0}}`); where.push(`i.classe_id = any($${p.length}::int[])`); }
  if (sexe) { p.push(sexe); where.push(`e.sexe=$${p.length}`); }
  if (recherche) {
    p.push(`%${recherche.trim().toLowerCase()}%`);
    where.push(`(lower(e.nom || ' ' || e.prenom) like $${p.length} or lower(e.prenom || ' ' || e.nom) like $${p.length}
      or lower(e.matricule) like $${p.length} or coalesce(e.pere_telephone,'') || coalesce(e.mere_telephone,'') || coalesce(e.tuteur_telephone,'') like $${p.length})`);
  }
  const base = `from app.eleves e
    left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=$1
    left join app.classes c on c.id=i.classe_id
    where ${where.join(" and ")}`;
  const [rows, [{ total }]] = await tx([
    [`select e.id, e.matricule, e.nom, e.prenom, e.sexe, e.date_naissance, e.statut,
        coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
        nullif(trim(coalesce(e.pere_prenom,'') || ' ' || coalesce(e.pere_nom,'')), '') as pere, e.pere_telephone,
        nullif(trim(coalesce(e.mere_prenom,'') || ' ' || coalesce(e.mere_nom,'')), '') as mere, e.mere_telephone, e.tuteur_nom, e.tuteur_telephone, e.lieu_naissance, e.adresse, e.prescolaire,
        i.date_inscription, 
        i.id as inscription_id, i.cantine, i.cours_soir, i.type as type_inscription, i.statut as statut_inscription, i.gratuit, i.mensualite_speciale, i.inscription_offerte, i.reduction_inscription, i.uniforme as a_uniforme, i.tenue_sport as a_tenue,
        case when i.id is null then null else (case when i.inscription_offerte then 0 else greatest(c.frais_inscription - i.reduction_inscription, 0) end + case when i.uniforme then c.uniforme else 0 end + case when i.tenue_sport then c.tenue_sport else 0 end + case when i.cantine then c.frais_cantine else 0 end)
          - coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule where pa.inscription_id=i.id and pa.type in ('inscription','uniforme','tenue_sport','cantine')),0) end as frais_reste,
        c.id as classe_id, c.nom as classe, c.cycle
      ${base} order by ${SORTS[sort] || SORTS.nom} limit ${limit} offset ${(page - 1) * limit}`, p],
    [`select count(*) as total ${base}`, p],
  ]);
  return { rows: rows.map((x) => sansArgent(ctx, x)), total, page, limit };
});

route("GET", "/eleves/:id", async (ctx) => {
  await verifierEleve(ctx, ctx.params.id);
  exige(ctx, "eleves.lire");
  const id = ctx.params.id;
  const [[eleve], inscriptions, paiements] = await tx([
    ["select * from app.eleves where id=$1", [id]],
    [`select i.*, a.libelle as annee, a.active as annee_active, a.debut::text as annee_debut, c.nom as classe, c.cycle,
        c.frais_inscription, c.uniforme as prix_uniforme, c.tenue_sport as prix_tenue, c.mensualite, c.mensualite_jan_fev, c.mensualite_cantine, c.mensualite_cantine_jan_fev, c.frais_cantine, c.cours_soir as prix_cours_soir
      from app.inscriptions i join app.annees a on a.id=i.annee_id join app.classes c on c.id=i.classe_id
      where i.eleve_id=$1 order by a.debut desc`, [id]],
    peut(ctx.user, "finances.lire")
      ? [`select r.*, a.libelle as annee, i.annee_id, u.prenom || ' ' || u.nom as encaisse_par_nom,
            (select json_agg(json_build_object('type', p.type, 'mois', to_char(p.mois,'YYYY-MM'), 'montant', p.montant, 'libelle', p.libelle) order by p.mois nulls first, p.id) from app.paiements p where p.recu_id=r.id) as lignes
          from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.annees a on a.id=i.annee_id
          left join app.utilisateurs u on u.id=r.encaisse_par
          where i.eleve_id=$1 order by r.date_paiement desc, r.id desc`, [id]]
      : ["select null where false"],
  ]);
  if (!eleve) fail(404, "Élève introuvable.");
  const absences = peut(ctx.user, "pedagogie.lire") ? await q(`select a.id, a.date_absence, a.moment, a.type, a.justifiee, a.motif, i.annee_id
    from app.absences a join app.inscriptions i on i.id=a.inscription_id where i.eleve_id=$1 order by a.date_absence desc limit 100`, [id]) : [];
  if (!peut(ctx.user, "eleves.ecrire")) delete eleve.code_parent;
  return { eleve, inscriptions: inscriptions.map((i) => sansArgent(ctx, i)), paiements, absences };
});

const prochainMatricule = async (anneeId) => {
  const a = await one("select extract(year from debut)::int as an from app.annees where id=$1", [anneeId]);
  const r = await one(
    `select coalesce(max(nullif(split_part(matricule,'-',2),'')::int),0)+1 as n from app.eleves
     where matricule like $1 and split_part(matricule,'-',2) ~ '^[0-9]+$'`, [`${a.an}-%`]);
  return `${a.an}-${String(r.n).padStart(3, "0")}`;
};

route("GET", "/eleves-matricule", async (ctx) => ({ matricule: await prochainMatricule(await anneeCourante(ctx.query.annee_id)) }));

// Sans accès aux finances, on ne peut pas toucher à la formule ni aux réductions.
const FORMULE = ["mensualite_speciale", "gratuit", "inscription_offerte", "reduction_inscription"];
const sansFormule = (ctx, ins) => {
  if (!ins || peut(ctx.user, "finances.lire")) return ins;
  const o = { ...ins }; for (const k of FORMULE) delete o[k]; return o;
};
route("POST", "/eleves", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  const e = await verifElevePl(pick(ctx.body.eleve, COLS_ELEVE));
  const ins = sansFormule(ctx, ctx.body.inscription);
  requis(e, [["nom", "Le nom"], ["prenom", "Le prénom"], ["sexe", "Le sexe"]]);
  requis(ins, [["classe_id", "La classe"]]);
  const annee = await anneeCourante(ins.annee_id);
  e.matricule = ctx.body.eleve.matricule?.trim() || await prochainMatricule(annee);
  e.nom = e.nom.trim().toUpperCase();
  e.prenom = e.prenom.trim();
  // Pas de doublon d'élève : même nom et prénom (et même date de naissance si elle est connue des deux côtés), sauf homonyme confirmé.
  if (!ctx.body.confirmer_doublon) {
    const deja = await one(`select e.id, e.matricule, e.nom, e.prenom, c.nom as classe, i.statut from app.eleves e
        left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=$4 left join app.classes c on c.id=i.classe_id
      where ${NORM("e.nom")} = ${NORM("$1")} and ${NORM("e.prenom")} = ${NORM("$2")}
        and (e.date_naissance is null or $3::date is null or e.date_naissance = $3::date)
      order by (i.statut='active') desc nulls last limit 1`, [e.nom, e.prenom, e.date_naissance || null, annee]);
    if (deja) fail(409, `${deja.prenom} ${deja.nom} existe déjà (matricule ${deja.matricule}${deja.classe ? `, ${deja.classe}` : ""}${deja.statut && deja.statut !== "active" ? `, ${deja.statut}` : ""}). Si c'est le même enfant, ouvrez sa fiche (changement de classe, réinscription) au lieu d'en créer une nouvelle.`, { doublon: { eleve_id: deja.id, matricule: deja.matricule, classe: deja.classe } });
  }
  const k = Object.keys(e);
  const r = await one(
    `with e as (insert into app.eleves (${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")}) returning *),
     i as (insert into app.inscriptions (eleve_id, annee_id, classe_id, type, cantine, date_inscription, mensualite_speciale, gratuit, inscription_offerte, uniforme, tenue_sport, reduction_inscription, cours_soir)
           select e.id, $${k.length + 1}, $${k.length + 2}, $${k.length + 3}, $${k.length + 4}, coalesce($${k.length + 5}::date, current_date), $${k.length + 6}::int, $${k.length + 7}::boolean, $${k.length + 8}::boolean, $${k.length + 9}::boolean, $${k.length + 10}::boolean, $${k.length + 11}::int, $${k.length + 12}::boolean from e returning id)
     select e.id, e.matricule, e.nom, e.prenom, (select id from i) as inscription_id from e`,
    [...k.map((c) => e[c]), annee, ins.classe_id, ins.type || "nouvelle", !!ins.cantine, ins.date_inscription || null, ins.gratuit ? null : (Number(ins.mensualite_speciale) || null), !!ins.gratuit, !!ins.inscription_offerte, !!ins.uniforme, !!ins.tenue_sport, ins.inscription_offerte ? 0 : Math.max(0, Number(ins.reduction_inscription) || 0), !!ins.cours_soir]);
  await journal(ctx, "inscription", "eleve", r.id, { matricule: r.matricule, nom: `${r.prenom} ${r.nom}` });
  return r;
});

// ── Import d'élèves depuis l'ancien logiciel (fichier Excel / CSV ou modèle PLANETE, lu et vérifié à l'écran) ──
// verifier: true → rien n'est écrit, chaque ligne revient avec ses erreurs et ses doublons (fichier ou école).
// Sinon : les lignes sans erreur sont inscrites en une seule fois ; un doublon n'est importé que s'il est confirmé.
const TYPES_ELEVE = { date_naissance: "date", extrait_naissance: "boolean", prescolaire: "boolean", langue: "integer", orphelin: "integer", handicap: "integer", motif_entree: "integer", statut_planete: "integer" };
const IMPORT_MAX = 3000;
route("POST", "/eleves/import", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  const brut = Array.isArray(ctx.body?.lignes) ? ctx.body.lignes : [];
  if (!brut.length) fail(400, "Aucun élève à importer.");
  if (brut.length > IMPORT_MAX) fail(400, `${brut.length} lignes : importez au plus ${IMPORT_MAX} élèves à la fois (un fichier par cycle, par exemple).`);
  const annee = await anneeCourante(ctx.body.annee_id);
  if (!annee) fail(400, "Aucune année scolaire active : activez l'année en cours dans les paramètres.");
  const type = ctx.body.type_inscription === "reinscription" ? "reinscription" : "nouvelle";
  const classes = new Map((await q("select id, nom from app.classes where annee_id=$1", [annee])).map((c) => [c.id, c.nom]));
  const isoOk = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d)) && d >= "1950-01-01" && d <= new Date().toISOString().slice(0, 10);
  const lignes = await Promise.all(brut.map(async (l, i) => {
    const erreurs = [];
    let e = {};
    try { e = await verifElevePl(pick(l?.eleve || {}, COLS_ELEVE)); } catch (x) { erreurs.push(x.message); e = await sansV12(pick(l?.eleve || {}, COLS_ELEVE.filter((c) => !PL.CHAMPS_ELEVE.includes(c))), "eleves"); }
    delete e.statut;
    for (const [k, v] of Object.entries(e)) if (typeof v === "string") e[k] = v.replace(/\s+/g, " ").trim().slice(0, 300) || null;
    e.nom = e.nom ? e.nom.toUpperCase() : null;
    if (!e.nom) erreurs.push("nom manquant");
    if (!e.prenom) erreurs.push("prénom manquant");
    if (e.sexe && !["M", "F"].includes(e.sexe)) e.sexe = null;
    if (!e.sexe) erreurs.push("sexe manquant");
    if (e.date_naissance && !isoOk(e.date_naissance)) { erreurs.push("date de naissance invalide"); }
    const classe_id = Number(l?.classe_id) || null;
    if (!classe_id) erreurs.push("classe à choisir");
    else if (!classes.has(classe_id)) erreurs.push("classe inconnue pour cette année");
    const matricule = String(l?.eleve?.matricule ?? "").replace(/\s+/g, " ").trim().slice(0, 30) || null;
    return { i, e, classe_id, matricule, erreurs, confirmer: !!l?.confirmer_doublon };
  }));
  // Doublons dans le fichier (même nom et prénom, même date si connue des deux côtés) et matricules répétés.
  const cleNom = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const vus = new Map(), mats = new Map();
  for (const l of lignes) {
    const k = `${cleNom(l.e.nom)}|${cleNom(l.e.prenom)}`;
    if (l.e.nom && l.e.prenom) {
      const avant = (vus.get(k) || []).find((x) => !x.e.date_naissance || !l.e.date_naissance || x.e.date_naissance === l.e.date_naissance);
      if (avant) l.doublon_fichier = avant.i;
      vus.set(k, [...(vus.get(k) || []), l]);
    }
    if (l.matricule) { const m = l.matricule.toUpperCase(); if (mats.has(m)) l.erreurs.push(`matricule ${l.matricule} répété dans le fichier`); else mats.set(m, l.i); }
  }
  // Doublons avec les élèves déjà enregistrés, et matricules déjà pris.
  const cherche = lignes.filter((l) => l.e.nom && l.e.prenom).map((l) => ({ i: l.i, nom: l.e.nom, prenom: l.e.prenom, dn: l.e.date_naissance || null }));
  const [deja, pris] = await tx([
    [`select distinct on (x.i) x.i, e.id, e.matricule, e.nom, e.prenom, c.nom as classe
      from jsonb_to_recordset($1::jsonb) as x(i int, nom text, prenom text, dn date)
      join app.eleves e on ${NORM("e.nom")} = ${NORM("x.nom")} and ${NORM("e.prenom")} = ${NORM("x.prenom")}
        and (e.date_naissance is null or x.dn is null or e.date_naissance = x.dn)
      left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=$2 left join app.classes c on c.id=i.classe_id
      order by x.i, (i.id is not null) desc`, [JSON.stringify(cherche), annee]],
    ["select matricule from app.eleves where upper(matricule) in (select jsonb_array_elements_text($1::jsonb))", [JSON.stringify([...mats.keys()])]],
  ]);
  const dejaPar = new Map(deja.map((d) => [d.i, d]));
  const prisSet = new Set(pris.map((p) => String(p.matricule).toUpperCase()));
  for (const l of lignes) {
    const d = dejaPar.get(l.i);
    if (d) l.doublon = { eleve_id: d.id, matricule: d.matricule, classe: d.classe || null, nom: `${d.prenom} ${d.nom}` };
    if (l.matricule && prisSet.has(l.matricule.toUpperCase())) l.erreurs.push(`matricule ${l.matricule} déjà utilisé à l'école`);
  }
  const etat = (l) => (l.erreurs.length ? "erreur" : (l.doublon || l.doublon_fichier != null) && !l.confirmer ? "doublon" : "ok");
  const resultat = lignes.map((l) => ({ i: l.i, etat: etat(l), erreurs: l.erreurs, doublon: l.doublon || null, doublon_fichier: l.doublon_fichier ?? null }));
  if (ctx.body.verifier) return { lignes: resultat, a_importer: resultat.filter((r) => r.etat === "ok").length };

  const aFaire = lignes.filter((l) => etat(l) === "ok");
  if (!aFaire.length) return { importes: 0, lignes: resultat };
  // Matricules : celui de l'ancien logiciel s'il est libre, sinon la suite de l'école (2026-001, 2026-002…).
  const pref = (await one("select extract(year from debut)::int as an from app.annees where id=$1", [annee])).an;
  let n = Number(String(await prochainMatricule(annee)).split("-")[1]);
  const utilises = new Set([...mats.keys()]);
  for (const l of aFaire) {
    if (!l.matricule) { let m; do { m = `${pref}-${String(n++).padStart(3, "0")}`; } while (utilises.has(m.toUpperCase())); l.matricule = m; utilises.add(m.toUpperCase()); }
  }
  const cols = [...new Set(aFaire.flatMap((l) => Object.keys(l.e)))].filter((c) => COLS_ELEVE.includes(c) && c !== "statut");
  const def = ["n int", "matricule text", "classe_id int", ...cols.map((c) => `${c} ${TYPES_ELEVE[c] || "text"}`)].join(", ");
  const data = aFaire.map((l, k) => ({ n: k, matricule: l.matricule, classe_id: l.classe_id, ...Object.fromEntries(cols.map((c) => [c, l.e[c] ?? (c === "bulletin_naissance" || c === "prescolaire" ? false : null)])) }));
  const coursSoir = true; // comme l'inscription à la main dans cette école
  const [r] = await tx([[
    `with src as (select * from jsonb_to_recordset($1::jsonb) as x(${def})),
     e as (insert into app.eleves (matricule, ${cols.join(", ")}) select matricule, ${cols.join(", ")} from src order by n returning id, matricule),
     i as (insert into app.inscriptions (eleve_id, annee_id, classe_id, type, cantine, date_inscription, gratuit, inscription_offerte, uniforme, tenue_sport, reduction_inscription, cours_soir)
           select e.id, $2, src.classe_id, $3, false, current_date, false, false, false, false, 0, $4 from e join src on src.matricule = e.matricule returning id)
     select (select count(*) from e)::int as eleves, (select count(*) from i)::int as inscriptions`,
    [JSON.stringify(data), annee, type, coursSoir]]]);
  await journal(ctx, "import", "eleve", null, { nombre: r[0]?.eleves || 0, annee_id: annee });
  const faits = new Set(aFaire.map((l) => l.i));
  return { importes: r[0]?.eleves || 0, lignes: resultat.map((x) => (faits.has(x.i) ? { ...x, etat: "importe" } : x)) };
});

route("PUT", "/eleves/:id", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  await verifierEleve(ctx, ctx.params.id);
  const d = await verifElevePl(pick(ctx.body, COLS_ELEVE));
  if (d.nom) d.nom = d.nom.trim().toUpperCase();
  const r = await one(...updateSql("app.eleves", ctx.params.id, d, ", updated_at=now()"));
  if (!r) fail(404, "Élève introuvable.");
  await journal(ctx, "modification", "eleve", r.id, { champs: Object.keys(d) });
  return r;
});

route("DELETE", "/eleves/:id", async (ctx) => {
  exige(ctx, "eleves.supprimer");
  const el = await one("select prenom, nom from app.eleves where id=$1", [ctx.params.id]);
  const nomE = el ? `${el.prenom} ${el.nom}` : null;
  const n = await one(`select count(*) as n from app.recus r join app.inscriptions i on i.id=r.inscription_id where i.eleve_id=$1`, [ctx.params.id]);
  if (n.n > 0) {
    await tx([
      ["update app.eleves set statut='sorti', updated_at=now() where id=$1", [ctx.params.id]],
      // L'élève sorti ne compte plus dans les effectifs, les impayés ni les factures de l'année en cours.
      ["update app.inscriptions set statut='abandon' where eleve_id=$1 and statut='active' and annee_id=(select id from app.annees where active)", [ctx.params.id]],
    ]);
    await journal(ctx, "sortie", "eleve", Number(ctx.params.id), { nom: nomE });
    return { ok: true, archive: true };
  }
  await q("delete from app.eleves where id=$1", [ctx.params.id]);
  await journal(ctx, "suppression", "eleve", Number(ctx.params.id), { nom: nomE });
  return { ok: true, archive: false };
});

// Remettre un élève archivé (« sorti ») parmi les élèves, avec son inscription de l'année en cours.
route("POST", "/eleves/:id/reactiver", async (ctx) => {
  exige(ctx, "eleves.supprimer");
  const el = await one("select prenom, nom, statut from app.eleves where id=$1", [ctx.params.id]);
  if (!el) fail(404, "Élève introuvable.");
  await tx([
    ["update app.eleves set statut='actif', updated_at=now() where id=$1", [ctx.params.id]],
    ["update app.inscriptions set statut='active' where eleve_id=$1 and statut='abandon' and annee_id=(select id from app.annees where active)", [ctx.params.id]],
  ]);
  await journal(ctx, "reactivation", "eleve", Number(ctx.params.id), { nom: `${el.prenom} ${el.nom}` });
  return { ok: true };
});

// ── Inscriptions / réinscriptions ─────────────────────────────────────────
route("POST", "/eleves/:id/inscriptions", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  requis(ctx.body, [["classe_id", "La classe"]]);
  ctx.body = sansFormule(ctx, ctx.body);
  const annee = await anneeCourante(ctx.body.annee_id);
  const r = await one(
    `insert into app.inscriptions (eleve_id, annee_id, classe_id, type, cantine, date_inscription, mensualite_speciale, gratuit, inscription_offerte, uniforme, tenue_sport, reduction_inscription, cours_soir)
     values ($1,$2,$3,$4,$5,coalesce($6::date,current_date),$7::int,$8::boolean,$9::boolean,$10::boolean,$11::boolean,$12::int,$13::boolean) returning *`,
    [ctx.params.id, annee, ctx.body.classe_id, ctx.body.type || "reinscription", !!ctx.body.cantine, ctx.body.date_inscription || null,
     ctx.body.gratuit ? null : (Number(ctx.body.mensualite_speciale) || null), !!ctx.body.gratuit, !!ctx.body.inscription_offerte, !!ctx.body.uniforme, !!ctx.body.tenue_sport, ctx.body.inscription_offerte ? 0 : Math.max(0, Number(ctx.body.reduction_inscription) || 0), !!ctx.body.cours_soir]);
  await q("update app.eleves set statut='actif' where id=$1", [ctx.params.id]);
  await journal(ctx, "reinscription", "eleve", Number(ctx.params.id), { annee_id: annee });
  return r;
});

route("PUT", "/inscriptions/:id", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  if (ctx.body.classe_id) {
    const ok = await one("select 1 as ok from app.classes c join app.inscriptions i on i.annee_id=c.annee_id where c.id=$1 and i.id=$2", [ctx.body.classe_id, ctx.params.id]);
    if (!ok) fail(400, "Cette classe n'appartient pas à la même année scolaire.");
  }
  const av = await one("select gratuit, inscription_offerte, reduction_inscription, mensualite_speciale from app.inscriptions where id=$1", [ctx.params.id]);
  const r = await one(...updateSql("app.inscriptions", ctx.params.id, pick(sansFormule(ctx, ctx.body), COLS_INSC)));
  // Pour le Gardien : seulement les avantages qui viennent d'être accordés
  const nouv = {};
  if (r.gratuit && !av?.gratuit) nouv.gratuit = true;
  if (r.inscription_offerte && !av?.inscription_offerte) nouv.inscription_offerte = true;
  if (Number(r.reduction_inscription) > Number(av?.reduction_inscription || 0)) nouv.reduction_inscription = r.reduction_inscription;
  if (r.mensualite_speciale && Number(r.mensualite_speciale) !== Number(av?.mensualite_speciale || 0)) nouv.mensualite_speciale = r.mensualite_speciale;
  await journal(ctx, "modification", "inscription", r.id, { ...pick(ctx.body, COLS_INSC), faveurs: nouv });
  return r;
});


// ═══ FINANCES ══════════════════════════════════════════════════════════════
const MODES = ["especes", "wave", "orange_money", "cheque", "virement"];
const TYPES_LIGNE = ["inscription", "uniforme", "tenue_sport", "cantine", "mensualite", "fournitures", "cours_vacances", "transport", "autre", "cours_soir", "cotisation", "cantine_jour", "article", "cantine_mois"];
// Paiements mensuels, chacun suivi à part : scolarité (« mensualite »), cantine du mois, cours du soir du mois.
const TYPES_MOIS = ["mensualite", "cantine_mois", "cours_soir"];
const LISTE_MOIS = "('mensualite','cantine_mois','cours_soir')";
// Activités gérées à part : l'école d'un côté, la cantine et les cours du soir de l'autre (chiffre d'affaires, caisse,
// dépenses, rapports et impayés séparés). Un même reçu peut mélanger les activités : chaque ligne compte pour la sienne.
const ACTS_GESTION = ["ecole", "cantine", "cours_soir"];
const TYPES_ACT = { cantine: ["cantine", "cantine_mois", "cantine_jour"], cours_soir: ["cours_soir"] };
const actGestion = (v) => (ACTS_GESTION.includes(v) ? v : "ecole");
const condAct = (a, col = "p.type") => a === "ecole"
  ? `${col} not in ('cantine','cantine_mois','cantine_jour','cours_soir')`
  : `${col} in (${TYPES_ACT[a].map((t) => `'${t}'`).join(",")})`;
// Reste à payer d'une ligne de SQL_IMPAYES (alias x) pour une activité.
const resteAct = (a) => a === "cantine" ? "(coalesce((x.reste_par_service->>'cantine_mois')::int,0) + x.frais_cantine_reste)"
  : a === "cours_soir" ? "coalesce((x.reste_par_service->>'cours_soir')::int,0)"
  : "(x.reste - coalesce((x.reste_par_service->>'cantine_mois')::int,0) - coalesce((x.reste_par_service->>'cours_soir')::int,0) - x.frais_cantine_reste)";
// Part due de chaque service pour une inscription et un mois. Donne v(type, du, sous).
const PARTS_MOIS = (ins, d) => `cross join lateral (select coalesce(app.du_mois(${ins}, ${d}),0) as tot, app.du_cantine(${ins}, ${d}) as c, app.du_soir(${ins}, ${d}) as s) zz
    cross join lateral (values ('mensualite', zz.tot - zz.c - zz.s, 0), ('cantine_mois', zz.c, 1), ('cours_soir', zz.s, 2)) v(type, du, sous)`;

// Reste à payer par inscription, mois échus jusqu'à $2 (date). Paramètres : $1 année.
const SQL_IMPAYES = `
  with ins as (
    select i.id, i.eleve_id, i.classe_id, i.cantine,
      case when i.inscription_offerte then 0 else greatest(c.frais_inscription - i.reduction_inscription, 0) end + case when i.uniforme then c.uniforme else 0 end + case when i.tenue_sport then c.tenue_sport else 0 end + case when i.cantine then c.frais_cantine else 0 end as frais,
      case when i.cantine then c.frais_cantine else 0 end as frais_cantine
    from app.inscriptions i join app.classes c on c.id=i.classe_id
    where i.annee_id=$1 and i.statut='active'),
  m as (select d from app.mois_annee($1) d where d <= $2::date),
  pay as (
    select p.inscription_id, p.type, p.mois, sum(p.montant) as montant
    from app.paiements p join app.recus r on r.id=p.recu_id and not r.annule
    group by 1,2,3),
  lignes as (
    select ins.id, m.d, v.type, v.du,
      coalesce((select montant from pay where pay.inscription_id=ins.id and pay.type=v.type and pay.mois=m.d),0) as paye
    from ins cross join m ${PARTS_MOIS("ins.id", "m.d")})
  select ins.id as inscription_id, ins.eleve_id, ins.classe_id, ins.cantine, ins.frais,
    coalesce((select sum(montant) from pay where pay.inscription_id=ins.id and pay.type in ('inscription','uniforme','tenue_sport','cantine')),0) as frais_payes,
    coalesce((select sum(du) from lignes l where l.id=ins.id),0) as mens_dues,
    coalesce((select sum(least(paye,du)) from lignes l where l.id=ins.id),0) as mens_payees,
    coalesce((select count(distinct l.d) from lignes l where l.id=ins.id and l.du > l.paye),0) as mois_impayes,
    (select string_agg(distinct to_char(l.d,'YYYY-MM'), ',' order by to_char(l.d,'YYYY-MM')) from lignes l where l.id=ins.id and l.du > l.paye) as liste_mois,
    greatest(ins.frais_cantine - coalesce((select sum(montant) from pay where pay.inscription_id=ins.id and pay.type='cantine'),0), 0) as frais_cantine_reste,
    (select json_object_agg(t.type, t.mois) from (select l.type, string_agg(to_char(l.d,'YYYY-MM'), ',' order by l.d) as mois from lignes l where l.id=ins.id and l.du > l.paye group by l.type) t) as mois_par_service,
    (select json_object_agg(t.type, t.reste) from (select l.type, sum(greatest(l.du - l.paye, 0)) as reste from lignes l where l.id=ins.id group by l.type having sum(greatest(l.du - l.paye, 0)) > 0) t) as reste_par_service,
    greatest(ins.frais - coalesce((select sum(montant) from pay where pay.inscription_id=ins.id and pay.type in ('inscription','uniforme','tenue_sport','cantine')),0), 0)
      + coalesce((select sum(greatest(du - paye, 0)) from lignes l where l.id=ins.id),0) as reste
  from ins`;

const situation = async (inscriptionId, exclure = 0) => {
  const [[ins], lignes] = await tx([
    [`select i.*, c.nom as classe, c.cycle, c.frais_inscription, c.uniforme as prix_uniforme, c.tenue_sport as prix_tenue, c.frais_cantine, a.libelle as annee
      from app.inscriptions i join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id where i.id=$1`, [inscriptionId]],
    [`with i as (select i.*, c.frais_inscription, c.uniforme as prix_uniforme, c.tenue_sport as prix_tenue, c.frais_cantine from app.inscriptions i join app.classes c on c.id=i.classe_id where i.id=$1),
      pay as (select p.type, p.mois, sum(p.montant) as m from app.paiements p join app.recus r on r.id=p.recu_id and not r.annule where p.inscription_id=$1 and r.id <> $2 group by 1,2)
      select 'frais' as groupe, x.code as type, null::text as mois, x.ordre, x.du, coalesce((select sum(m) from pay where pay.type=x.code),0) as paye, 0 as sous
      from i, lateral (values ('inscription', 1, case when i.inscription_offerte then 0 else greatest(i.frais_inscription - i.reduction_inscription, 0) end), ('uniforme', 2, case when i.uniforme then i.prix_uniforme else 0 end), ('tenue_sport', 3, case when i.tenue_sport then i.prix_tenue else 0 end), ('cantine', 4, case when i.cantine then i.frais_cantine else 0 end)) x(code, ordre, du)
      where x.du > 0 or exists (select 1 from pay where pay.type=x.code)
      union all
      select 'mois', v.type, to_char(d,'YYYY-MM'), 10, v.du, coalesce((select m from pay where pay.type=v.type and pay.mois=d),0), v.sous
      from app.mois_annee((select annee_id from i)) d ${PARTS_MOIS("$1", "d")}
      where v.type = 'mensualite' or v.du > 0 or exists (select 1 from pay where pay.type=v.type and pay.mois=d)
      union all
      select 'autre', p.type, null, 20, 0, sum(p.m), 0 from pay p where p.type not in ('inscription','uniforme','tenue_sport','cantine','mensualite','cantine_mois','cours_soir') or (p.type='cours_soir' and p.mois is null) group by p.type
      order by 4, 3, 7`, [inscriptionId, exclure || 0]],
  ]);
  if (!ins) fail(404, "Inscription introuvable.");
  const mois = new Date().toISOString().slice(0, 7);
  const totalDu = lignes.reduce((t, l) => t + l.du, 0);
  const totalPaye = lignes.filter((l) => l.groupe !== "autre").reduce((t, l) => t + Math.min(l.paye, l.du), 0);
  // En retard = frais d'inscription restants + mois déjà terminés. Le mois en cours se paie pendant le mois : il n'est pas en retard.
  const echu = lignes.filter((l) => l.groupe === "frais" || (l.groupe === "mois" && l.mois < mois)).reduce((t, l) => t + Math.max(l.du - l.paye, 0), 0);
  const courant = lignes.filter((l) => l.groupe === "mois" && l.mois === mois).reduce((t, l) => t + Math.max(l.du - l.paye, 0), 0);
  return { inscription: ins, lignes, total_du: totalDu, total_paye: totalPaye, reste_annee: Math.max(totalDu - totalPaye, 0), reste_echu: echu, reste_mois_courant: courant };
};

// Retirer (ou rétablir) un mois de la scolarité d'un élève : il n'est plus dû, donc plus d'arriéré.
route("PUT", "/inscriptions/:id/mois-retires", async (ctx) => {
  exige(ctx, "finances.annuler");
  const { mois, retirer, motif } = ctx.body || {};
  if (!/^\d{4}-\d{2}$/.test(mois || "")) fail(400, "Mois invalide.");
  if (retirer) {
    const p = await one(`select coalesce(sum(pa.montant),0) as m from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
      where pa.inscription_id=$1 and pa.type in ${LISTE_MOIS} and pa.mois=$2::date`, [ctx.params.id, `${mois}-01`]);
    if (p.m > 0) fail(400, "Ce mois a déjà été payé (en partie ou en totalité) : retirez d'abord la ligne du reçu.");
  }
  const r = await one(`update app.inscriptions set mois_retires = case when $3::boolean
      then (select coalesce(jsonb_agg(distinct v), '[]') from jsonb_array_elements_text(mois_retires || to_jsonb($2::text)) v)
      else coalesce((select jsonb_agg(v) from jsonb_array_elements_text(mois_retires) v where v <> $2), '[]') end
    where id=$1 returning id, mois_retires`, [ctx.params.id, mois, !!retirer]);
  if (!r) fail(404, "Inscription introuvable.");
  await journal(ctx, retirer ? "mois_retire" : "mois_retabli", "inscription", r.id, { mois, motif: motif || null });
  return r;
});

route("GET", "/inscriptions/:id/situation", async (ctx) => { exigeUn(ctx, ["finances.lire", "finances.encaisser"]); return situation(ctx.params.id, Number(ctx.query.exclure_recu) || 0); });

const recuComplet = async (id) => {
  const [[r], lignes] = await tx([
    [`select r.*, e.id as eleve_id, e.matricule, e.nom, e.prenom, e.sexe, c.nom as classe, a.libelle as annee, i.annee_id,
        u.prenom || ' ' || u.nom as encaisse_par_nom, ua.prenom || ' ' || ua.nom as annule_par_nom,
        coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
        coalesce(nullif(trim(coalesce(e.pere_prenom,'') || ' ' || coalesce(e.pere_nom,'')), ''), nullif(trim(coalesce(e.mere_prenom,'') || ' ' || coalesce(e.mere_nom,'')), '')) as parent
      from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id
      join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id
      left join app.utilisateurs u on u.id=r.encaisse_par left join app.utilisateurs ua on ua.id=r.annule_par
      where r.id=$1`, [id]],
    ["select id, type, to_char(mois,'YYYY-MM') as mois, montant, libelle from app.paiements where recu_id=$1 order by mois nulls first, id", [id]],
  ]);
  if (!r) fail(404, "Reçu introuvable.");
  return { ...r, lignes };
};

route("GET", "/recus/:id", async (ctx) => {
  exigeUn(ctx, ["finances.lire", "finances.encaisser"]);
  const r = await recuComplet(ctx.params.id);
  // Sans « Voir les paiements » : uniquement le reçu qu'on vient d'émettre soi-même (aujourd'hui).
  if (!peut(ctx.user, "finances.lire") && !(r.encaisse_par === ctx.user.id && String(r.created_at).slice(0, 10) === new Date().toISOString().slice(0, 10)))
    fail(403, "Vous n'avez pas les droits pour cette action.");
  const sit = await situation(r.inscription_id);
  const historique = await q(`select m.id, m.motif, m.avant, m.apres, m.created_at, u.prenom || ' ' || u.nom as par
    from app.recus_modifications m left join app.utilisateurs u on u.id=m.modifie_par where m.recu_id=$1 order by m.created_at desc`, [ctx.params.id]);
  return { recu: r, situation: { reste_annee: sit.reste_annee, reste_echu: sit.reste_echu, total_du: sit.total_du, total_paye: sit.total_paye, lignes: sit.lignes, gratuit: sit.inscription.gratuit, mensualite_speciale: sit.inscription.mensualite_speciale }, historique, modifiable: !r.annule && peutModifierRecu(ctx, r), supprimable: peutSupprimerRecu(ctx, r) };
});

route("GET", "/recus", async (ctx) => {
  exige(ctx, "finances.lire");
  const { du, au, mode, q: rech, annules } = ctx.query;
  const annee = await anneeCourante(ctx.query.annee_id);
  const where = ["i.annee_id=$1"]; const p = [annee];
  if (du) { p.push(du); where.push(`r.date_paiement >= $${p.length}`); }
  if (au) { p.push(au); where.push(`r.date_paiement <= $${p.length}`); }
  if (mode) { p.push(mode); where.push(`r.mode = $${p.length}`); }
  if (annules !== "oui") where.push("not r.annule");
  const type = TYPES_LIGNE.includes(ctx.query.type) ? ctx.query.type : null;
  if (type) { p.push(type); where.push(`exists (select 1 from app.paiements px where px.recu_id=r.id and px.type=$${p.length})`); }
  if (rech) { p.push(`%${rech.toLowerCase()}%`); where.push(`(lower(e.nom||' '||e.prenom) like $${p.length} or lower(e.prenom||' '||e.nom) like $${p.length} or lower(r.numero) like $${p.length} or lower(e.matricule) like $${p.length})`); }
  const base = `from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id where ${where.join(" and ")}`;
  const [rows, [tot], modes, types] = await tx([
    [`select r.id, r.numero, r.date_paiement, r.mode, r.montant, r.annule, r.created_at, e.id as eleve_id,
        ${type ? `(select sum(px.montant) from app.paiements px where px.recu_id=r.id and px.type='${type}') as montant_type,` : ""} e.nom, e.prenom, e.sexe, e.matricule, c.nom as classe, c.cycle,
        (select json_agg(json_build_object('type', p.type, 'mois', to_char(p.mois,'YYYY-MM'), 'montant', p.montant, 'libelle', p.libelle) order by p.mois nulls first) from app.paiements p where p.recu_id=r.id) as lignes
      ${base} order by r.date_paiement desc, r.id desc limit 300`, p],
    [`select coalesce(sum(${type ? `(select sum(px.montant) from app.paiements px where px.recu_id=r.id and px.type='${type}')` : "r.montant"}) filter (where not r.annule),0) as total,
        count(*) filter (where not r.annule) as nombre, count(distinct e.id) filter (where not r.annule) as eleves ${base}`, p],
    [`select r.mode, sum(r.montant) as montant, count(*) as nombre ${base} and not r.annule group by r.mode order by 2 desc`, p],
    [`select pa.type, sum(pa.montant) as montant from app.paiements pa join app.recus r on r.id=pa.recu_id join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id where ${where.join(" and ")} and not r.annule group by pa.type order by 2 desc`, p],
  ]);
  return { rows, total: tot.total, nombre: tot.nombre, modes, types };
});

const lignesValides = (b) => {
  if (!MODES.includes(b.mode || "especes")) fail(400, "Mode de paiement invalide.");
  const lignes = (b.lignes || []).filter((l) => Number(l.montant) > 0);
  if (!lignes.length) fail(400, "Ajoutez au moins une ligne avec un montant.");
  for (const l of lignes) {
    if (!TYPES_LIGNE.includes(l.type)) fail(400, "Type de paiement invalide.");
    if (TYPES_MOIS.includes(l.type) && !/^\d{4}-\d{2}$/.test(l.mois || "")) fail(400, "Précisez le mois pour chaque mensualité ou cours du soir.");
    if (!Number.isInteger(Number(l.montant))) fail(400, "Montant invalide.");
    if (l.type === "autre" && !String(l.libelle || "").trim()) fail(400, "Précisez le motif du paiement « Autre ».");
  }
  return lignes;
};
const valeursLignes = (lignes, params) => lignes.map((l) => { params.push(l.type, TYPES_MOIS.includes(l.type) ? `${l.mois}-01` : null, Number(l.montant), l.libelle ? String(l.libelle).trim() : null); const n = params.length; return `($${n - 3}, $${n - 2}::date, $${n - 1}::int, $${n}::text)`; });

// Refuse d'encaisser un frais ou un mois déjà soldé (ou au-delà de ce qui reste dû).
const verifierDejaPaye = async (inscriptionId, lignes, exclure = 0) => {
  const sit = await situation(inscriptionId, exclure);
  const cumul = {};
  for (const l of lignes) {
    const estMois = TYPES_MOIS.includes(l.type), estFrais = ["inscription", "uniforme", "tenue_sport", "cantine"].includes(l.type);
    if (!estMois && !estFrais) continue;
    const s = sit.lignes.find((x) => x.type === l.type && (estMois ? x.mois === l.mois : true));
    if (!s || (estMois && l.type !== "mensualite" && !s.du)) continue;
    const k = `${l.type}|${l.mois || ""}`;
    cumul[k] = (cumul[k] || 0) + Number(l.montant);
    const reste = Math.max(s.du - s.paye, 0);
    const nom = estMois ? `${({ mensualite: "La mensualité", cantine_mois: "La cantine", cours_soir: "Le cours du soir" })[l.type]} de ${["janvier","février","mars","avril","mai","juin","juillet","août","septembre","octobre","novembre","décembre"][Number(l.mois.slice(5, 7)) - 1]} ${l.mois.slice(0, 4)}` : ({ inscription: "Le droit d'inscription", uniforme: "L'uniforme", tenue_sport: "La tenue de sport", cantine: "L'inscription cantine" })[l.type];
    if (reste === 0) fail(400, `${nom} est déjà entièrement payé(e).`);
    if (cumul[k] > reste) fail(400, `${nom} : il ne reste que ${reste} F à payer.`);
  }
};

route("POST", "/recus", async (ctx) => {
  exige(ctx, "finances.encaisser");
  return creerRecu(ctx, ctx.body);
});
async function creerRecu(ctx, b) {
  requis(b, [["inscription_id", "L'élève"]]);
  // Encaissement fait hors ligne et renvoyé deux fois (coupure pendant l'envoi) : on renvoie le reçu déjà créé.
  if (b.cle_client) {
    const deja = await one("select id, numero, montant from app.recus where cle_client=$1", [String(b.cle_client)]);
    if (deja) return { ...deja, deja: true };
  }
  const lignes = lignesValides(b);
  const ins = await one("select i.id, a.libelle from app.inscriptions i join app.annees a on a.id=i.annee_id where i.id=$1", [b.inscription_id]);
  if (!ins) fail(404, "Inscription introuvable.");
  await verifierDejaPaye(b.inscription_id, lignes);
  const prefixe = "R" + ins.libelle.replace(/^\d{2}(\d{2})-\d{2}(\d{2})$/, "$1$2");
  const total = lignes.reduce((t, l) => t + Number(l.montant), 0);
  const params = [b.inscription_id, b.date_paiement || null, b.mode || "especes", total, b.reference || null, b.note || null, ctx.user.id, prefixe, b.cle_client ? String(b.cle_client).slice(0, 80) : null];
  const values = valeursLignes(lignes, params);
  const r = await one(
    `with r as (
       insert into app.recus (numero, inscription_id, date_paiement, mode, montant, reference, note, encaisse_par, cle_client)
       values ($8::text || '-' || lpad(nextval('app.recu_seq')::text, 5, '0'), $1::int, coalesce($2::date, current_date), $3::text, $4::int, $5::text, $6::text, $7::int, $9::text) returning *),
     l as (insert into app.paiements (recu_id, inscription_id, type, mois, montant, libelle)
       select r.id, r.inscription_id, v.type, v.mois, v.montant, v.libelle from r, (values ${values.join(",")}) v(type, mois, montant, libelle) returning id)
     select r.id, r.numero, r.montant, (select count(*) from l) as lignes from r`, params);
  await journal(ctx, "encaissement", "recu", r.id, { numero: r.numero, montant: r.montant });
  return r;
}

// ── Encaissement groupé : plusieurs élèves d'un coup (un reçu par élève) ──
const FRAIS_GROUPE = {
  inscription: "case when i.inscription_offerte then 0 else greatest(c.frais_inscription - i.reduction_inscription, 0) end",
  uniforme: "case when i.uniforme then c.uniforme else 0 end",
  tenue_sport: "case when i.tenue_sport then c.tenue_sport else 0 end",
  cantine: "case when i.cantine then c.frais_cantine else 0 end",
  cotisation: "nullif(a.frais_cotisation, 0)",
};
route("GET", "/encaissement-groupe", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const annee = await anneeCourante(ctx.query.annee_id);
  const type = ctx.query.type;
  if (!TYPES_LIGNE.includes(type) || type === "article") fail(400, "Choisissez ce qui est payé.");
  const p = [annee]; const w = ["i.annee_id=$1", "i.statut='active'"];
  if (ctx.query.classe_id) { p.push(Number(ctx.query.classe_id)); w.push(`i.classe_id=$${p.length}`); }
  if (type === "cours_soir") w.push("(i.cours_soir or i.cours_soir_fin is not null)");
  if (type === "cantine_mois") w.push("(i.cantine or i.cantine_fin is not null)");
  const base = `select i.id as inscription_id, e.id as eleve_id, e.nom, e.prenom, e.sexe, e.matricule, c.nom as classe, c.cycle, c.ordre`;
  const from = `from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id
    where ${w.join(" and ")} order by c.ordre, e.nom, e.prenom`;
  if (TYPES_MOIS.includes(type)) {
    // Un ou plusieurs mois : détail mois par mois (dû / déjà payé), le total est fait côté client.
    const mois = [...new Set(String(ctx.query.mois || "").split(",").filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort();
    if (!mois.length) fail(400, "Choisissez au moins un mois.");
    if (mois.length > 12) fail(400, "12 mois au maximum.");
    p.push(mois.map((m) => `${m}-01`).join(","));
    const du = `app.du_type(i.id, d, '${type}')`;
    return q(`${base},
      (select json_agg(json_build_object('mois', to_char(d,'YYYY-MM'), 'du', ${du},
         'paye', coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
           where pa.inscription_id=i.id and pa.type='${type}' and pa.mois=d),0)) order by d)
       from unnest(string_to_array($${p.length}, ',')::date[]) d) as detail
      ${from}`, p);
  }
  const du = FRAIS_GROUPE[type] || "null::int";
  return q(`${base}, ${du} as du,
      ${du !== "null::int" ? `coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
        where pa.inscription_id=i.id and pa.type='${type}'),0)` : "null::int"} as paye
    ${from}`, p);
});

route("POST", "/recus/lot", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const b = ctx.body;
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length) fail(400, "Sélectionnez au moins un élève.");
  if (items.length > 200) fail(400, "200 élèves au maximum par encaissement groupé.");
  if (!MODES.includes(b.mode || "especes")) fail(400, "Mode de paiement invalide.");
  const recus = [], erreurs = [];
  for (const it of items) {
    try {
      const r = await creerRecu(ctx, { inscription_id: it.inscription_id, lignes: it.lignes, mode: b.mode, date_paiement: b.date_paiement, reference: b.reference, note: b.note,
        cle_client: b.cle_lot ? `${String(b.cle_lot).slice(0, 60)}-${it.inscription_id}` : null });
      recus.push({ inscription_id: it.inscription_id, id: r.id, numero: r.numero, montant: r.montant, deja: !!r.deja });
    } catch (e) { erreurs.push({ inscription_id: it.inscription_id, erreur: e.message }); }
  }
  if (recus.length) await journal(ctx, "encaissement_groupe", "recu", recus[0].id, { nombre: recus.length, montant: recus.reduce((t, r) => t + r.montant, 0), erreurs: erreurs.length });
  return { recus, erreurs, total: recus.reduce((t, r) => t + r.montant, 0) };
});



// ── Factures mensuelles (avis de paiement) ──
route("GET", "/factures", async (ctx) => {
  exige(ctx, "finances.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  if (!/^\d{4}-\d{2}$/.test(ctx.query.mois || "")) fail(400, "Choisissez le mois de la facture.");
  if (ctx.query.mois > new Date().toISOString().slice(0, 7)) fail(400, "Ce mois n'a pas encore commencé : on ne peut pas encore le facturer.");
  const m1 = `${ctx.query.mois}-01`;
  const p = [annee, m1]; const w = ["1=1"];
  if (ctx.query.classe_id) { p.push(ctx.query.classe_id); w.push(`x.classe_id=$${p.length}`); }
  if (ctx.query.eleve_id) { p.push(ctx.query.eleve_id); w.push(`x.eleve_id=$${p.length}`); }
  const rows = await q(`select x.*, e.matricule, e.nom, e.prenom, e.sexe, c.nom as classe, c.cycle, c.ordre,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
      coalesce(nullif(trim(coalesce(e.mere_prenom,'')||' '||coalesce(e.mere_nom,'')),''), nullif(trim(coalesce(e.pere_prenom,'')||' '||coalesce(e.pere_nom,'')),''), e.tuteur_nom) as parent,
      app.du_mois(x.inscription_id, $2::date) as du_mois,
      coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
        where pa.inscription_id=x.inscription_id and pa.type in ${LISTE_MOIS} and pa.mois=$2::date),0) as paye_mois,
      (select json_agg(json_build_object('type', v.type, 'du', v.du, 'paye', least(v.p, v.du), 'reste', greatest(v.du - v.p, 0)) order by v.sous)
        from (select v.*, coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
          where pa.inscription_id=x.inscription_id and pa.type=v.type and pa.mois=$2::date),0) as p
          from (select 1) one ${PARTS_MOIS("x.inscription_id", "$2::date")}) v where v.du > 0) as details_mois,
      exists (select 1 from app.mois_annee($1) d where d = $2::date) as mois_dans_annee
    from (${SQL_IMPAYES}) x join app.eleves e on e.id=x.eleve_id join app.classes c on c.id=x.classe_id
    where ${w.join(" and ")} order by c.ordre, e.nom, e.prenom`, p);
  const out = rows.map((r) => {
    const resteMois = Math.max(r.du_mois - r.paye_mois, 0);
    const fraisReste = Math.max(r.frais - r.frais_payes, 0);
    const arrieres = Math.max(r.reste - resteMois - fraisReste, 0);
    const moisRetard = (r.liste_mois || "").split(",").filter((m) => m && m < ctx.query.mois);
    return { ...r, reste_mois: resteMois, frais_reste: fraisReste, arrieres, mois_retard: moisRetard, total: r.reste,
      numero: `F${ctx.query.mois.replace("-", "").slice(2)}-${r.matricule}` };
  });
  // Détail ligne par ligne : chaque frais et chaque mois en retard avec payé / dû / reste
  const ids = `{${out.map((r) => r.inscription_id).join(",")}}`;
  if (out.length) {
    const [frais, retards] = await tx([
      [`select i.id,
          case when i.inscription_offerte then 0 else greatest(c.frais_inscription - i.reduction_inscription, 0) end as du_inscription,
          case when i.uniforme then c.uniforme else 0 end as du_uniforme,
          case when i.tenue_sport then c.tenue_sport else 0 end as du_tenue_sport,
          case when i.cantine then c.frais_cantine else 0 end as du_cantine,
          (select coalesce(json_object_agg(t, m), '{}') from (select pa.type as t, sum(pa.montant) as m from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
            where pa.inscription_id=i.id and pa.type in ('inscription','uniforme','tenue_sport','cantine') group by pa.type) z) as payes
        from app.inscriptions i join app.classes c on c.id=i.classe_id where i.id = any($1::int[])`, [ids]],
      [`select * from (select i.id, to_char(d,'YYYY-MM') as mois, v.type, v.sous, v.du,
          coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule
            where pa.inscription_id=i.id and pa.type=v.type and pa.mois=d),0) as paye
        from app.inscriptions i cross join app.mois_annee($2) d ${PARTS_MOIS("i.id", "d")}
        where i.id = any($1::int[]) and d < $3::date and v.du > 0) z where z.du > z.paye
        order by z.id, z.mois, z.sous`, [ids, annee, m1]],
    ]);
    const LIB = { inscription: "Droit d'inscription", uniforme: "Uniforme", tenue_sport: "Tenue de sport", cantine: "Inscription cantine" };
    out.forEach((r) => {
      const f = frais.find((x) => x.id === r.inscription_id);
      r.details_frais = f ? Object.keys(LIB).map((t) => ({ type: t, libelle: LIB[t], du: f[`du_${t}`], paye: Math.min(f.payes?.[t] || 0, f[`du_${t}`]) }))
        .filter((x) => x.du > x.paye).map((x) => ({ ...x, reste: x.du - x.paye })) : [];
      r.details_retards = retards.filter((x) => x.id === r.inscription_id).map((x) => ({ mois: x.mois, type: x.type, du: x.du, paye: x.paye, reste: x.du - x.paye }));
      r.details_mois = (r.details_mois || []).filter((x) => x.reste > 0 || x.paye > 0);
    });
  }
  // Factures séparées : école par défaut, ou cantine / cours du soir (?activite=…), chacune avec ses seules lignes.
  const act = ctx.query.activite === "tout" ? null : actGestion(ctx.query.activite);
  if (act) {
    const garde = (t) => act === "cantine" ? ["cantine", "cantine_mois"].includes(t) : act === "cours_soir" ? t === "cours_soir" : !["cantine", "cantine_mois", "cours_soir"].includes(t);
    const somme = (l, k) => l.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    out.forEach((r) => {
      r.details_mois = (r.details_mois || []).filter((x) => garde(x.type));
      r.details_retards = (r.details_retards || []).filter((x) => garde(x.type));
      r.details_frais = (r.details_frais || []).filter((x) => garde(x.type));
      r.du_mois = somme(r.details_mois, "du"); r.paye_mois = somme(r.details_mois, "paye"); r.reste_mois = somme(r.details_mois, "reste");
      r.arrieres = somme(r.details_retards, "reste"); r.frais_reste = somme(r.details_frais, "reste");
      r.total = r.reste_mois + r.arrieres + r.frais_reste; r.reste = r.total;
      r.mois_retard = [...new Set(r.details_retards.map((x) => x.mois))];
      if (act !== "ecole") r.numero = `${r.numero}-${act === "cantine" ? "C" : "S"}`;
    });
  }
  const garder = act && act !== "ecole" ? out.filter((r) => r.du_mois > 0 || r.total > 0) : out;
  return { mois: ctx.query.mois, activite: act || "tout", rows: garder, total: garder.reduce((t, r) => t + r.total, 0), a_payer: garder.filter((r) => r.total > 0).length };
});


// ── Suppression d'un reçu (erreur à l'encaissement, le jour même uniquement) ──
const memeJour = (r) => String(r.created_at).slice(0, 10) === new Date().toISOString().slice(0, 10);
const peutSupprimerRecu = (ctx, r) => memeJour(r) && (peut(ctx.user, "finances.annuler") || (peut(ctx.user, "finances.encaisser") && r.encaisse_par === ctx.user.id));
route("DELETE", "/recus/:id", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const r = await recuComplet(ctx.params.id);
  if (!peutSupprimerRecu(ctx, r)) fail(403, memeJour(r)
    ? "Seuls la direction et la personne qui a encaissé peuvent supprimer ce reçu."
    : "Un reçu ne peut être supprimé que le jour même. Utilisez « Modifier » ou « Annuler ».");
  await q("delete from app.recus where id=$1", [ctx.params.id]);
  await journal(ctx, "suppression", "recu", Number(ctx.params.id), {
    numero: r.numero, montant: r.montant, eleve: `${r.prenom} ${r.nom}`, mode: r.mode,
    detail: r.lignes.map((l) => `${l.type}${l.mois ? " " + l.mois : ""} ${l.montant}`).join(", "),
  });
  return { ok: true, eleve_id: r.eleve_id };
});

// ── Modification d'un reçu (corrections) ──
const peutModifierRecu = (ctx, r) => peut(ctx.user, "finances.annuler")
  || (peut(ctx.user, "finances.encaisser") && r.encaisse_par === ctx.user.id && String(r.created_at).slice(0, 10) === new Date().toISOString().slice(0, 10));
route("PUT", "/recus/:id", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const b = ctx.body;
  requis(b, [["motif", "Le motif de la modification"]]);
  const avant = await recuComplet(ctx.params.id);
  if (avant.annule) fail(400, "Un reçu annulé ne peut pas être modifié.");
  if (avant.lignes.some((l) => l.type === "article")) fail(400, "Un reçu de vente de fournitures ne se modifie pas : supprimez-le (le jour même) ou annulez-le, puis refaites la vente.");
  if (!peutModifierRecu(ctx, avant)) fail(403, "Seule la direction peut modifier ce reçu. La personne qui a encaissé peut le corriger uniquement le jour même.");
  const lignes = lignesValides(b);
  await verifierDejaPaye(avant.inscription_id, lignes, avant.id);
  const total = lignes.reduce((t, l) => t + Number(l.montant), 0);
  const params = [ctx.params.id, b.date_paiement || null, b.mode || "especes", total, b.reference || null, b.note || null];
  const values = valeursLignes(lignes, params);
  await tx([
    [`update app.recus set date_paiement=coalesce($2::date, date_paiement), mode=$3::text, montant=$4::int, reference=$5::text, note=$6::text where id=$1::int`, params.slice(0, 6)],
    ["delete from app.paiements where recu_id=$1", [ctx.params.id]],
    [`insert into app.paiements (recu_id, inscription_id, type, mois, montant, libelle)
      select $1::int, (select inscription_id from app.recus where id=$1::int), v.type, v.mois, v.montant, v.libelle from (values ${values.join(",").replace(/\$(\d+)/g, (m, n) => `$${Number(n) - 5}`)}) v(type, mois, montant, libelle)`, [ctx.params.id, ...params.slice(6)]],
  ]);
  const apres = await recuComplet(ctx.params.id);
  const resume = (r) => ({ date: r.date_paiement, mode: r.mode, montant: r.montant, reference: r.reference, lignes: r.lignes });
  await q("insert into app.recus_modifications (recu_id, modifie_par, motif, avant, apres) values ($1,$2,$3,$4,$5)", [ctx.params.id, ctx.user.id, b.motif, resume(avant), resume(apres)]);
  await journal(ctx, "modification", "recu", Number(ctx.params.id), { numero: avant.numero, avant: avant.montant, apres: apres.montant, motif: b.motif });
  return { ok: true, id: Number(ctx.params.id), numero: apres.numero, montant: apres.montant };
});

// Retirer une seule ligne (ex. une mensualité cochée par erreur) sans toucher au reste du reçu.
route("POST", "/recus/:id/retirer-ligne", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const b = ctx.body;
  requis(b, [["motif", "Le motif"]]);
  const avant = await recuComplet(ctx.params.id);
  if (avant.annule) fail(400, "Ce reçu est annulé.");
  if (!peutModifierRecu(ctx, avant)) fail(403, "Seule la direction peut modifier ce reçu. La personne qui a encaissé peut le corriger uniquement le jour même.");
  const ligne = avant.lignes.find((l) => l.id === Number(b.paiement_id));
  if (!ligne) fail(404, "Ligne introuvable sur ce reçu.");
  if (ligne.type === "article") fail(400, "Une vente de fournitures s'annule avec le reçu entier.");
  if (avant.lignes.length === 1) fail(400, "C'est la seule ligne du reçu : supprimez ou annulez le reçu entier.");
  await tx([
    ["delete from app.paiements where id=$1 and recu_id=$2", [ligne.id, avant.id]],
    ["update app.recus set montant = montant - $2 where id=$1", [avant.id, ligne.montant]],
  ]);
  const apres = await recuComplet(ctx.params.id);
  const resume = (r) => ({ date: r.date_paiement, mode: r.mode, montant: r.montant, reference: r.reference, lignes: r.lignes });
  await q("insert into app.recus_modifications (recu_id, modifie_par, motif, avant, apres) values ($1,$2,$3,$4,$5)", [avant.id, ctx.user.id, b.motif, resume(avant), resume(apres)]);
  await journal(ctx, "modification", "recu", avant.id, { numero: avant.numero, ligne_retiree: ligne.type, mois: ligne.mois, montant: ligne.montant, motif: b.motif });
  return { ok: true, montant: apres.montant };
});

route("POST", "/recus/:id/annuler", async (ctx) => {
  exige(ctx, "finances.annuler");
  requis(ctx.body, [["motif", "Le motif d'annulation"]]);
  const r = await one(`update app.recus set annule=true, annule_motif=$2, annule_par=$3, annule_le=now() where id=$1 and not annule returning id, numero, montant`,
    [ctx.params.id, ctx.body.motif, ctx.user.id]);
  if (!r) fail(400, "Ce reçu est déjà annulé ou n'existe pas.");
  await journal(ctx, "annulation", "recu", r.id, { numero: r.numero, montant: r.montant, motif: ctx.body.motif });
  return { ok: true };
});

route("GET", "/impayes", async (ctx) => {
  exige(ctx, "finances.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const jusqua = /^\d{4}-\d{2}$/.test(ctx.query.mois || "") ? `${ctx.query.mois}-01` : new Date().toISOString().slice(0, 10);
  const p = [annee, jusqua]; const where = ["x.reste > 0"];
  if (ctx.query.classe_id) { p.push(ctx.query.classe_id); where.push(`x.classe_id=$${p.length}`); }
  if (ctx.query.q) { p.push(`%${ctx.query.q.toLowerCase()}%`); where.push(`(lower(e.nom||' '||e.prenom) like $${p.length} or lower(e.prenom||' '||e.nom) like $${p.length} or lower(e.matricule) like $${p.length})`); }
  const rows = await q(`select x.*, e.matricule, e.nom, e.prenom, e.sexe, c.nom as classe, c.cycle,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
      coalesce(nullif(trim(coalesce(e.mere_prenom,'')||' '||coalesce(e.mere_nom,'')),''), nullif(trim(coalesce(e.pere_prenom,'')||' '||coalesce(e.pere_nom,'')),'')) as parent,
      (select max(rl.created_at) from app.relances rl where rl.inscription_id=x.inscription_id) as derniere_relance,
      (select count(*) from app.relances rl where rl.inscription_id=x.inscription_id)::int as nb_relances
    from (${SQL_IMPAYES}) x join app.eleves e on e.id=x.eleve_id join app.classes c on c.id=x.classe_id
    where ${where.join(" and ")} order by x.reste desc, e.nom`, p);
  // Par défaut : l'école seule. La cantine et les cours du soir ont leurs propres impayés (?activite=cantine|cours_soir|tout).
  const act = ctx.query.activite === "tout" ? null : actGestion(ctx.query.activite);
  if (act) {
    const garder = [];
    for (const r of rows) {
      const rp = r.reste_par_service || {}, mp = r.mois_par_service || {};
      const fraisEcole = Math.max(r.reste - (rp.cantine_mois || 0) - (rp.cours_soir || 0) - (rp.mensualite || 0) - r.frais_cantine_reste, 0);
      const reste = act === "cantine" ? (rp.cantine_mois || 0) + r.frais_cantine_reste : act === "cours_soir" ? (rp.cours_soir || 0) : (rp.mensualite || 0) + fraisEcole;
      const mois = act === "cantine" ? mp.cantine_mois : act === "cours_soir" ? mp.cours_soir : mp.mensualite;
      const fraisDus = act === "cantine" ? r.frais_cantine_reste : act === "ecole" ? fraisEcole : 0;
      if (reste > 0) garder.push({ ...r, reste, liste_mois: mois || null, frais: fraisDus, frais_payes: 0 });
    }
    rows.splice(0, rows.length, ...garder.sort((a, b) => b.reste - a.reste));
  }
  const parClasse = {};
  rows.forEach((r) => { parClasse[r.classe] = (parClasse[r.classe] || 0) + r.reste; });
  return { rows, total: rows.reduce((t, r) => t + r.reste, 0), jusqua, par_classe: parClasse, activite: act || "tout" };
});

// Relance d'un parent pour un impayé (message WhatsApp envoyé) : on garde la trace pour ne pas relancer deux fois.
route("POST", "/relances", async (ctx) => {
  exige(ctx, "finances.lire");
  const b = ctx.body;
  if (!b.inscription_id) fail(400, "Élève manquant.");
  const r = await one(`insert into app.relances (inscription_id, montant, jusqua, telephone, saisi_par) values ($1,$2,$3,$4,$5) returning *`,
    [b.inscription_id, Math.round(Number(b.montant)) || null, /^\d{4}-\d{2}/.test(b.jusqua || "") ? `${String(b.jusqua).slice(0, 7)}-01` : null, b.telephone || null, ctx.user.id]);
  await journal(ctx, "relance", "inscription", Number(b.inscription_id), { montant: r.montant });
  return r;
});

route("GET", "/caisse", async (ctx) => {
  exige(ctx, "finances.lire");
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.date || "") ? ctx.query.date : new Date().toISOString().slice(0, 10);
  const act = actGestion(ctx.query.activite);
  const [recus, depenses, recettes] = await tx([
    [`select r.id, r.numero, r.mode, (select sum(p.montant) from app.paiements p where p.recu_id=r.id and ${condAct(act)})::int as montant, r.montant as montant_recu, r.annule, r.created_at, e.nom, e.prenom, e.matricule, c.nom as classe,
        u.prenom || ' ' || u.nom as encaisse_par_nom,
        (select string_agg(distinct p.type, ',') from app.paiements p where p.recu_id=r.id) as types
      from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id
      left join app.utilisateurs u on u.id=r.encaisse_par where r.date_paiement=$1 and exists (select 1 from app.paiements p where p.recu_id=r.id and ${condAct(act)}) order by r.created_at`, [jour]],
    [`select d.*, u.prenom || ' ' || u.nom as saisi_par_nom from app.depenses d left join app.utilisateurs u on u.id=d.saisi_par where d.date_depense=$1 and d.activite=$2 order by d.created_at`, [jour, act]],
    [`select x.*, u.prenom || ' ' || u.nom as saisi_par_nom from app.recettes x left join app.utilisateurs u on u.id=x.saisi_par where x.date_recette=$1 and x.activite=$2 order by x.created_at`, [jour, act]],
  ]);
  const modes = {};
  for (const m of MODES) modes[m] = { entrees: 0, sorties: 0 };
  recus.filter((r) => !r.annule).forEach((r) => (modes[r.mode].entrees += r.montant));
  depenses.forEach((d) => (modes[d.mode].sorties += d.montant));
  recettes.forEach((x) => (modes[x.mode].entrees += x.montant));
  const entrees = recus.filter((r) => !r.annule).reduce((t, r) => t + r.montant, 0) + recettes.reduce((t, x) => t + x.montant, 0);
  const sorties = depenses.reduce((t, d) => t + d.montant, 0);
  return { date: jour, activite: act, recus, depenses, recettes, modes, entrees, sorties, solde: entrees - sorties };
});

// Combien il y a en caisse : total des entrées (reçus non annulés + recettes diverses) − total des sorties (dépenses).
// Calculé depuis le début, et sur la période choisie, par mode de paiement.
route("GET", "/caisse/solde", async (ctx) => {
  exige(ctx, "finances.lire");
  const du = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.du || "") ? ctx.query.du : "1900-01-01";
  const au = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.au || "") ? ctx.query.au : "2999-12-31";
  const act = actGestion(ctx.query.activite);
  const sql = (cond) => `
    select m.mode,
      coalesce((select sum(p.montant) from app.paiements p join app.recus r on r.id=p.recu_id where not r.annule and r.mode=m.mode and ${condAct(act)} ${cond("r.date_paiement")}), 0)::bigint as encaissements,
      coalesce((select sum(x.montant) from app.recettes x where x.mode=m.mode and x.activite='${act}' ${cond("x.date_recette")}), 0)::bigint as recettes,
      coalesce((select sum(d.montant) from app.depenses d where d.mode=m.mode and d.activite='${act}' ${cond("d.date_depense")}), 0)::bigint as depenses
    from unnest($1::text[]) as m(mode)`;
  const modes = `{${MODES.join(",")}}`;
  const [total, periode, [premier]] = await tx([
    [sql(() => ""), [modes]],
    [sql((c) => `and ${c} between $2::date and $3::date`), [modes, du, au]],
    ["select least((select min(date_paiement) from app.recus), (select min(date_recette) from app.recettes), (select min(date_depense) from app.depenses)) as depuis"],
  ]);
  const calc = (rows) => {
    const par_mode = rows.map((r) => {
      const entrees = Number(r.encaissements) + Number(r.recettes), sorties = Number(r.depenses);
      return { mode: r.mode, encaissements: Number(r.encaissements), recettes: Number(r.recettes), entrees, sorties, solde: entrees - sorties };
    });
    const sum = (k) => par_mode.reduce((t, x) => t + x[k], 0);
    return { par_mode, encaissements: sum("encaissements"), recettes: sum("recettes"), entrees: sum("entrees"), sorties: sum("sorties"), solde: sum("solde") };
  };
  return { activite: act, total: calc(total), periode: { du: ctx.query.du || null, au: ctx.query.au || null, ...calc(periode) }, depuis: premier?.depuis || null };
});

// ── Dépenses ──
const COLS_DEP = ["date_depense", "categorie", "libelle", "montant", "mode", "beneficiaire", "reference", "note", "activite"];
route("GET", "/depenses", async (ctx) => {
  exige(ctx, "depenses.lire");
  const { du, au, categorie } = ctx.query;
  const where = ["1=1"]; const p = [];
  if (ctx.query.activite !== "tout") { p.push(actGestion(ctx.query.activite)); where.push(`d.activite = $${p.length}`); }
  if (du) { p.push(du); where.push(`d.date_depense >= $${p.length}`); }
  if (au) { p.push(au); where.push(`d.date_depense <= $${p.length}`); }
  if (categorie) { p.push(categorie); where.push(`d.categorie = $${p.length}`); }
  const w = where.join(" and ");
  const [rows, cats, [tot]] = await tx([
    [`select d.*, u.prenom || ' ' || u.nom as saisi_par_nom from app.depenses d left join app.utilisateurs u on u.id=d.saisi_par where ${w} order by d.date_depense desc, d.id desc limit 500`, p],
    [`select categorie, sum(montant) as montant, count(*) as nombre from app.depenses d where ${w} group by 1 order by 2 desc`, p],
    [`select coalesce(sum(montant),0) as total, count(*) as nombre from app.depenses d where ${w}`, p],
  ]);
  return { rows, categories: cats, total: tot.total, nombre: tot.nombre };
});
route("POST", "/depenses", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const d = pick(ctx.body, COLS_DEP);
  requis(d, [["libelle", "Le libellé"], ["montant", "Le montant"]]);
  if (!(Number(d.montant) > 0)) fail(400, "Le montant doit être positif.");
  d.saisi_par = ctx.user.id;
  d.annee_id = await anneeCourante(ctx.body.annee_id);
  if (d.activite) d.activite = actGestion(d.activite);
  const r = await one(...insertSql("app.depenses", d));
  await journal(ctx, "creation", "depense", r.id, { libelle: r.libelle, montant: r.montant });
  return r;
});
route("PUT", "/depenses/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const av = await one("select montant from app.depenses where id=$1", [ctx.params.id]);
  const dm = pick(ctx.body, COLS_DEP); if (dm.activite) dm.activite = actGestion(dm.activite);
  const r = await one(...updateSql("app.depenses", ctx.params.id, dm));
  await journal(ctx, "modification", "depense", r.id, { libelle: r.libelle, montant: r.montant, avant: av?.montant });
  return r;
});
route("DELETE", "/depenses/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const r = await one("delete from app.depenses where id=$1 returning id, libelle, montant", [ctx.params.id]);
  await journal(ctx, "suppression", "depense", Number(ctx.params.id), r);
  return { ok: true };
});






// ── Événements (anniversaires, fêtes, kermesses, journées culturelles…) ──
// Un événement, ses cartes de soutien numérotées, ses invités, son budget et les tâches du comité.
const EVT_COLS = ["titre", "type", "accroche", "sous_titre", "slogan", "date_evt", "heure", "lieu", "description", "programme", "contact", "theme", "statut", "textes", "couleurs", "image"];
// Liste sans la photo (lourde) : seulement l'indication qu'il y en a une.
const EVT_LISTE = "e.id, e.titre, e.type, e.accroche, e.sous_titre, e.slogan, e.date_evt, e.heure, e.lieu, e.description, e.programme, e.contact, e.theme, e.statut, e.textes, e.couleurs, (e.image is not null) as a_image, e.created_by, e.created_at";
const EVT_SOUS = {
  cartes: { table: "app.evt_cartes", cols: ["numero", "categorie", "montant", "vendeur", "detenteur", "telephone", "statut", "paye", "date_vente", "note"], ordre: "numero", entite: "carte_soutien" },
  invites: { table: "app.evt_invites", cols: ["civilite", "nom", "qualite", "organisation", "telephone", "categorie", "places", "table_no", "statut", "present", "note"], ordre: "nom, id", requis: [["nom", "Le nom"]], entite: "invite" },
  budget: { table: "app.evt_budget", cols: ["sens", "categorie", "libelle", "montant", "prevu", "date_op", "note"], ordre: "date_op desc, id desc", requis: [["libelle", "Le libellé"]], entite: "budget_evenement" },
  taches: { table: "app.evt_taches", cols: ["libelle", "responsable", "echeance", "fait"], ordre: "fait, echeance nulls last, id", requis: [["libelle", "La tâche"]], entite: "tache_evenement" },
};
const sousEvt = (t) => EVT_SOUS[t] || fail(404, "Rubrique inconnue.");
const STATS_EVT = `
  (select count(*) from app.evt_cartes c where c.evenement_id=e.id) as cartes_total,
  (select count(*) from app.evt_cartes c where c.evenement_id=e.id and c.statut='vendue') as cartes_vendues,
  (select coalesce(sum(c.paye),0) from app.evt_cartes c where c.evenement_id=e.id and c.statut<>'annulee') as cartes_encaisse,
  (select coalesce(sum(c.montant),0) from app.evt_cartes c where c.evenement_id=e.id and c.statut<>'annulee') as cartes_valeur,
  (select count(*) from app.evt_invites i where i.evenement_id=e.id) as invites_total,
  (select count(*) from app.evt_invites i where i.evenement_id=e.id and i.statut='confirme') as invites_confirmes,
  (select coalesce(sum(i.places),0) from app.evt_invites i where i.evenement_id=e.id and i.statut<>'excuse') as places,
  (select coalesce(sum(b.montant),0) from app.evt_budget b where b.evenement_id=e.id and b.sens='recette' and not b.prevu) as recettes,
  (select coalesce(sum(b.montant),0) from app.evt_budget b where b.evenement_id=e.id and b.sens='depense' and not b.prevu) as depenses,
  (select coalesce(sum(b.montant),0) from app.evt_budget b where b.evenement_id=e.id and b.sens='depense' and b.prevu) as depenses_prevues,
  (select count(*) from app.evt_taches t where t.evenement_id=e.id) as taches_total,
  (select count(*) from app.evt_taches t where t.evenement_id=e.id and t.fait) as taches_faites`;
const evtValide = (d) => {
  if ("programme" in d) d.programme = Array.isArray(d.programme) ? d.programme.filter((p) => p && (p.titre || p.heure)).slice(0, 40) : [];
  if (d.theme && !["ecole", "prestige", "festif", "perso"].includes(d.theme)) d.theme = "ecole";
  // Textes modifiés sur les supports : { clé: texte }, chaînes courtes seulement.
  if ("textes" in d) d.textes = Object.fromEntries(Object.entries(d.textes && typeof d.textes === "object" ? d.textes : {})
    .filter(([k, v]) => /^[a-z0-9_]{1,40}$/.test(k) && typeof v === "string").slice(0, 80).map(([k, v]) => [k, v.slice(0, 600)]));
  if ("couleurs" in d && d.couleurs != null) {
    const c = d.couleurs, hex = (x) => (/^#[0-9a-f]{6}$/i.test(x || "") ? x : null);
    d.couleurs = { fond: hex(c.fond), fond2: hex(c.fond2), accent: hex(c.accent), texte: hex(c.texte) };
  }
  if ("image" in d && d.image != null) {
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d.image)) fail(400, "Image invalide.");
    if (d.image.length > 1_400_000) fail(400, "Image trop lourde (1 Mo au maximum).");
  }
  return d;
};
route("GET", "/evenements", async (ctx) => {
  exige(ctx, "evenements.lire");
  return q(`select ${EVT_LISTE}, ${STATS_EVT} from app.evenements e order by (e.statut='preparation') desc, e.date_evt desc nulls first, e.id desc`);
});
route("GET", "/evenements/:id", async (ctx) => {
  exige(ctx, "evenements.lire");
  const e = await one(`select e.*, ${STATS_EVT} from app.evenements e where e.id=$1`, [ctx.params.id]);
  if (!e) fail(404, "Événement introuvable.");
  const [cartes, invites, budget, taches] = await tx(Object.values(EVT_SOUS).map((t) => [`select * from ${t.table} where evenement_id=$1 order by ${t.ordre}`, [e.id]]));
  return { ...e, cartes, invites, budget, taches };
});
route("POST", "/evenements", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const d = evtValide(pick(ctx.body, EVT_COLS));
  requis(d, [["titre", "Le titre"]]);
  d.created_by = ctx.user.id;
  const r = await one(...insertSql("app.evenements", d));
  await journal(ctx, "creation", "evenement", r.id, { titre: r.titre });
  return r;
});
route("PUT", "/evenements/:id", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const d = evtValide(pick(ctx.body, EVT_COLS));
  const r = await one(...updateSql("app.evenements", ctx.params.id, d));
  if (!r) fail(404, "Événement introuvable.");
  // Pas de journal pour chaque petit texte retouché sur un support : seulement pour les vraies modifications.
  if (Object.keys(d).some((k) => k !== "textes")) await journal(ctx, "modification", "evenement", r.id, { titre: r.titre });
  return r;
});
route("DELETE", "/evenements/:id", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const e = await one(`select e.titre, ${STATS_EVT} from app.evenements e where e.id=$1`, [ctx.params.id]);
  if (!e) fail(404, "Événement introuvable.");
  await q("delete from app.evenements where id=$1", [ctx.params.id]);
  await journal(ctx, "suppression", "evenement", Number(ctx.params.id), { titre: e.titre, encaisse: Number(e.cartes_encaisse) + Number(e.recettes) });
  return { ok: true };
});
// Série de cartes de soutien numérotées (ex. 100 cartes de 5 000 F)
route("POST", "/evenements/:id/cartes/serie", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const nombre = Math.floor(Number(ctx.body.nombre)), montant = Math.floor(Number(ctx.body.montant));
  if (!(nombre > 0 && nombre <= 2000)) fail(400, "Indiquez un nombre de cartes entre 1 et 2000.");
  if (!(montant > 0)) fail(400, "Indiquez le montant de la carte.");
  const e = await one("select id, coalesce((select max(numero) from app.evt_cartes where evenement_id=$1),0) as dernier from app.evenements where id=$1", [ctx.params.id]);
  if (!e) fail(404, "Événement introuvable.");
  const debut = Number(ctx.body.debut) > 0 ? Math.floor(Number(ctx.body.debut)) : Number(e.dernier) + 1;
  const r = await one(`with n as (insert into app.evt_cartes (evenement_id, numero, categorie, montant, vendeur, statut)
      select $1, g, $4, $5, $6, case when $6::text is null then 'disponible' else 'remise' end from generate_series($2::int, $2::int + $3::int - 1) g
      on conflict (evenement_id, numero) do nothing returning numero)
    select count(*) as crees, min(numero) as du, max(numero) as au from n`,
    [e.id, debut, nombre, String(ctx.body.categorie || "").trim() || null, montant, String(ctx.body.vendeur || "").trim() || null]);
  await journal(ctx, "creation", "cartes_soutien", e.id, { nombre: Number(r.crees), montant, du: r.du, au: r.au });
  return r;
});
// Remettre plusieurs cartes à un vendeur (membre du comité, enseignant…)
route("POST", "/evenements/:id/cartes/remise", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const du = Number(ctx.body.du), au = Number(ctx.body.au), vendeur = String(ctx.body.vendeur || "").trim();
  if (!(du > 0 && au >= du)) fail(400, "Indiquez les numéros de cartes (du … au …).");
  if (!vendeur) fail(400, "Indiquez à qui les cartes sont remises.");
  const r = await one(`with u as (update app.evt_cartes set vendeur=$4, statut=case when statut='disponible' then 'remise' else statut end
      where evenement_id=$1 and numero between $2 and $3 and statut in ('disponible','remise') returning 1) select count(*) as n from u`, [ctx.params.id, du, au, vendeur]);
  await journal(ctx, "modification", "cartes_soutien", Number(ctx.params.id), { remise: vendeur, du, au, n: Number(r.n) });
  return r;
});
route("POST", "/evenements/:id/:sous", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const t = sousEvt(ctx.params.sous);
  const d = pick(ctx.body, t.cols);
  if (t.requis) requis(d, t.requis);
  d.evenement_id = Number(ctx.params.id);
  const r = await one(...insertSql(t.table, d));
  await journal(ctx, "creation", t.entite, r.id, { evenement_id: d.evenement_id, libelle: r.libelle || r.nom || r.numero, montant: r.montant });
  return r;
});
route("PUT", "/evt/:sous/:rid", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const t = sousEvt(ctx.params.sous);
  const av = await one(`select * from ${t.table} where id=$1`, [ctx.params.rid]);
  if (!av) fail(404, "Élément introuvable.");
  const d = pick(ctx.body, t.cols);
  if (t === EVT_SOUS.cartes && d.statut === "vendue" && !d.date_vente && !av.date_vente) d.date_vente = new Date().toISOString().slice(0, 10);
  const r = await one(...updateSql(t.table, ctx.params.rid, d));
  await journal(ctx, "modification", t.entite, r.id, { evenement_id: r.evenement_id, libelle: r.libelle || r.nom || r.numero, montant: r.montant, paye: r.paye, avant: t === EVT_SOUS.cartes ? av.paye : av.montant, sens: r.sens });
  return r;
});
route("DELETE", "/evt/:sous/:rid", async (ctx) => {
  exige(ctx, "evenements.ecrire");
  const t = sousEvt(ctx.params.sous);
  const r = await one(`delete from ${t.table} where id=$1 returning *`, [ctx.params.rid]);
  if (!r) fail(404, "Élément introuvable.");
  await journal(ctx, "suppression", t.entite, r.id, { evenement_id: r.evenement_id, libelle: r.libelle || r.nom || r.numero, montant: r.montant, paye: r.paye, sens: r.sens });
  return { ok: true };
});

// ── Archives : validation ──
const ARCH_TYPES = ["ninea", "autorisation", "rccm", "statuts", "foncier", "fiscal", "social", "assurance", "contrat", "diplome", "autre"];
const ARCH_COLS = ["type", "titre", "reference", "organisme", "date_delivrance", "date_expiration", "note"];
const ARCH_FICHIER_MAX = 3_500_000; // ≈ 2,6 Mo une fois décodé (reste sous les limites du proxy Vercel)
const ARCH_LISTE = `a.id, a.type, a.titre, a.reference, a.organisme, a.date_delivrance, a.date_expiration, a.note,
  a.created_at, a.updated_at, u.prenom || ' ' || u.nom as ajoute_par_nom`;
const archValide = (body = {}) => {
  const d = {};
  for (const k of ARCH_COLS) if (k in body) d[k] = body[k] === "" ? null : body[k];
  if ("type" in d && !ARCH_TYPES.includes(d.type)) d.type = "autre";
  for (const k of ["titre", "reference", "organisme"]) if (d[k] != null) d[k] = String(d[k]).trim().slice(0, 200) || null;
  if (d.note != null) d.note = String(d.note).slice(0, 2000);
  return d;
};
// Un fichier (page, recto, verso…) : PDF ou photo encodés en data URL.
const ARCH_MAX_FICHIERS = 20;
const archFichierValide = (body = {}) => {
  const m = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.fichier || ""));
  if (!m) fail(400, "Fichier invalide : seuls les PDF et les photos (JPEG, PNG, WebP) sont acceptés.");
  if (body.fichier.length > ARCH_FICHIER_MAX) fail(400, "Fichier trop lourd (2,5 Mo au maximum). Scannez en qualité plus basse ou en plusieurs pages.");
  return { fichier: body.fichier, type: m[1], taille: Math.floor((m[2].length * 3) / 4),
    nom: String(body.fichier_nom || "document").replace(/[\\/:*?"<>|]/g, "_").slice(0, 120) };
};
const ARCH_FICHIERS_JSON = `coalesce((select json_agg(json_build_object('id', f.id, 'nom', f.nom, 'type', f.type, 'taille', f.taille) order by f.ordre, f.id)
  from app.archives_fichiers f where f.archive_id = a.id), '[]'::json) as fichiers`;

// Archives officielles (NINEA, autorisation, RCCM, statuts…) : réservées à qui peut modifier l'établissement.
const journalArch = (ctx, action, id, details) => journal(ctx, action, "archive", id, details);
// ── Échéances administratives (rappels) ──
const ECH_REP = { aucune: null, mensuelle: "1 month", trimestrielle: "3 months", annuelle: "1 year" };
const echValide = (b) => {
  const libelle = String(b.libelle || "").trim().slice(0, 200);
  if (!libelle) fail(400, "Indiquez l'échéance.");
  if (!/^\d{4}-\d{2}-\d{2}/.test(b.date_echeance || "")) fail(400, "Indiquez la date.");
  const repetition = b.repetition in ECH_REP ? b.repetition : "aucune";
  return [libelle, String(b.date_echeance).slice(0, 10), repetition, Math.min(90, Math.max(0, Number(b.prevenir) || 7)), b.note ? String(b.note).slice(0, 500) : null, b.active !== false];
};
route("GET", "/echeances", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  return { rows: await q("select *, (date_echeance - current_date) as jours from app.echeances order by active desc, date_echeance, id") };
});
route("POST", "/echeances", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  return one("insert into app.echeances (libelle, date_echeance, repetition, prevenir, note, active) values ($1,$2,$3,$4,$5,$6) returning *", echValide(ctx.body));
});
route("PUT", "/echeances/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const r = await one("update app.echeances set libelle=$1, date_echeance=$2, repetition=$3, prevenir=$4, note=$5, active=$6 where id=$7 returning *", [...echValide(ctx.body), ctx.params.id]);
  if (!r) fail(404, "Échéance introuvable.");
  return r;
});
route("POST", "/echeances/:id/fait", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const e = await one("select * from app.echeances where id=$1", [ctx.params.id]);
  if (!e) fail(404, "Échéance introuvable.");
  const pas = ECH_REP[e.repetition];
  if (pas) return one(`update app.echeances set fait_le=current_date, date_echeance=(date_echeance + interval '${pas}')::date where id=$1 returning *`, [e.id]);
  return one("update app.echeances set fait_le=current_date, active=false where id=$1 returning *", [e.id]);
});
route("DELETE", "/echeances/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await q("delete from app.echeances where id=$1", [ctx.params.id]);
  return { ok: true };
});

route("GET", "/archives", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const query = ctx.query;
  const where = ["1=1"], p = [];
  if (query.type) { p.push(query.type); where.push(`a.type = $${p.length}`); }
  if (query.recherche) { p.push(`%${String(query.recherche).trim().toLowerCase()}%`); where.push(`lower(concat_ws(' ', a.titre, a.reference, a.organisme, a.note, (select string_agg(f.nom, ' ') from app.archives_fichiers f where f.archive_id = a.id))) like $${p.length}`); }
  const [rows, [tot]] = await tx([
    [`select ${ARCH_LISTE}, ${ARCH_FICHIERS_JSON} from app.archives a left join app.utilisateurs u on u.id=a.ajoute_par where ${where.join(" and ")} order by a.type, a.titre, a.id`, p],
    [`select count(*) as total, count(*) filter (where date_expiration < current_date) as expires,
        count(*) filter (where date_expiration >= current_date and date_expiration < current_date + 60) as bientot,
        count(*) filter (where not exists (select 1 from app.archives_fichiers f where f.archive_id = a.id)) as sans_scan from app.archives a`],
  ]);
  return { rows, ...tot };
});
const lireFichierArchive = async (ctx, id, fid) => {
  exige(ctx, "etablissement.ecrire");
  const r = await one(`select f.id, f.fichier, f.nom as fichier_nom, f.type as fichier_type from app.archives_fichiers f
    where f.archive_id=$1 ${fid ? "and f.id=$2" : ""} order by f.ordre, f.id limit 1`, fid ? [id, fid] : [id]);
  if (!r?.fichier) fail(404, "Aucun scan pour ce document.");
  await journalArch(ctx, "consultation", Number(id), { fichier: r.fichier_nom });
  return r;
};
route("GET", "/archives/:id/fichier", (ctx) => lireFichierArchive(ctx, ctx.params.id, null));
route("GET", "/archives/:id/fichiers/:fid", (ctx) => lireFichierArchive(ctx, ctx.params.id, ctx.params.fid));
route("POST", "/archives/:id/fichiers", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const id = Number(ctx.params.id);
  const f = archFichierValide(ctx.body);
  const ok = await one(`select (select count(*) from app.archives_fichiers where archive_id=$1) as nb, exists (select 1 from app.archives where id=$1) as existe`, [id]);
  if (!ok.existe) fail(404, "Document introuvable.");
  if (ok.nb >= ARCH_MAX_FICHIERS) fail(400, `${ARCH_MAX_FICHIERS} fichiers au maximum par document.`);
  const r = await one(`insert into app.archives_fichiers (archive_id, ordre, nom, type, taille, fichier, ajoute_par)
    values ($1, (select coalesce(max(ordre), 0) + 1 from app.archives_fichiers where archive_id=$1), $2, $3, $4, $5, $6)
    returning id, nom, type, taille`, [id, f.nom, f.type, f.taille, f.fichier, ctx.user.id]);
  await q("update app.archives set updated_at=now() where id=$1", [id]);
  await journalArch(ctx, "ajout_fichier", id, { fichier: r.nom });
  return r;
});
route("DELETE", "/archives/:id/fichiers/:fid", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const r = await one("delete from app.archives_fichiers where id=$1 and archive_id=$2 returning id, nom", [ctx.params.fid, ctx.params.id]);
  if (!r) fail(404, "Fichier introuvable.");
  await q("update app.archives set updated_at=now() where id=$1", [ctx.params.id]);
  await journalArch(ctx, "retrait_fichier", Number(ctx.params.id), { fichier: r.nom });
  return { ok: true };
});
route("POST", "/archives", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const d = archValide(ctx.body);
  if (!d.titre) fail(400, "Le titre est obligatoire.");
  d.ajoute_par = ctx.user.id;
  const k = Object.keys(d);
  const r = await one(`insert into app.archives (${k.join(",")}) values (${k.map((_, i) => `$${i + 1}`).join(",")}) returning id, type, titre, reference, organisme, date_delivrance, date_expiration, note, created_at`, k.map((c) => d[c]));
  await journalArch(ctx, "creation", r.id, { titre: r.titre, type: r.type });
  return r;
});
route("PUT", "/archives/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const d = archValide(ctx.body);
  if ("titre" in d && !d.titre) fail(400, "Le titre est obligatoire.");
  const k = Object.keys(d);
  if (!k.length) fail(400, "Rien à modifier.");
  const r = await one(`update app.archives set ${k.map((c, i) => `${c}=$${i + 1}`).join(",")}, updated_at=now() where id=$${k.length + 1} returning id, titre, type`, [...k.map((c) => d[c]), ctx.params.id]);
  if (!r) fail(404, "Document introuvable.");
  await journalArch(ctx, "modification", r.id, { titre: r.titre });
  return r;
});
route("DELETE", "/archives/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const r = await one(`delete from app.archives where id=$1 returning id, titre, type, reference`, [ctx.params.id]);
  if (!r) fail(404, "Document introuvable.");
  await journalArch(ctx, "suppression", r.id, r);
  const qui = `${ctx.user.prenom || ""} ${ctx.user.nom || ""}`.trim() || "quelqu'un";
  await alerter(ctx, "archive_supprimee", "grave", "Document officiel supprimé", `${qui} a supprimé le document officiel « ${r.titre} »${r.reference ? ` (n° ${r.reference})` : ""} et ses fichiers des archives de l'école.`, "/archives").catch(() => {});
  return { ok: true };
});

// ── Sauvegarde complète des données ──
const construireSauvegarde = async () => {
  const T = {
    eleves: "select * from app.eleves order by nom, prenom",
    inscriptions: `select i.*, a.libelle as annee, c.nom as classe, e.matricule, e.nom, e.prenom from app.inscriptions i join app.annees a on a.id=i.annee_id join app.classes c on c.id=i.classe_id join app.eleves e on e.id=i.eleve_id order by a.debut, c.ordre, e.nom`,
    recus: `select r.*, e.matricule, e.nom, e.prenom, u.prenom || ' ' || u.nom as encaisse_par_nom from app.recus r join app.inscriptions i on i.id=r.inscription_id join app.eleves e on e.id=i.eleve_id left join app.utilisateurs u on u.id=r.encaisse_par order by r.id`,
    paiements: "select p.*, r.numero from app.paiements p join app.recus r on r.id=p.recu_id order by p.id",
    depenses: "select * from app.depenses order by date_depense, id",
    personnel_absences: "select * from app.personnel_absences order by date_debut, id",
    salaires: "select * from app.salaires order by mois, personnel_id",
    evenements: "select * from app.evenements order by id",
    evt_cartes: "select * from app.evt_cartes order by evenement_id, numero",
    evt_invites: "select * from app.evt_invites order by evenement_id, nom",
    evt_budget: "select * from app.evt_budget order by evenement_id, date_op",
    evt_taches: "select * from app.evt_taches order by evenement_id, id",
    articles: "select * from app.articles order by nom",
    mouvements_stock: "select m.*, a.nom as article from app.mouvements_stock m join app.articles a on a.id=m.article_id order by m.date_mouvement, m.id",
    recettes: "select * from app.recettes order by date_recette, id",
    classes: "select c.*, a.libelle as annee from app.classes c join app.annees a on a.id=c.annee_id order by a.debut, c.ordre",
    matieres: "select m.*, c.nom as classe from app.matieres m join app.classes c on c.id=m.classe_id order by c.id, m.ordre",
    enseignants: "select * from app.enseignants order by nom",
    evaluations: "select ev.*, m.nom as matiere, c.nom as classe from app.evaluations ev join app.matieres m on m.id=ev.matiere_id join app.classes c on c.id=ev.classe_id order by ev.id",
    notes: "select n.*, e.matricule, e.nom, e.prenom from app.notes n join app.inscriptions i on i.id=n.inscription_id join app.eleves e on e.id=i.eleve_id order by n.evaluation_id",
    appreciations: "select * from app.appreciations",
    absences: "select a.*, e.matricule, e.nom, e.prenom from app.absences a join app.inscriptions i on i.id=a.inscription_id join app.eleves e on e.id=i.eleve_id order by a.date_absence",
    emploi_temps: "select * from app.emploi_temps order by classe_id, jour, heure_debut",
    annees: "select * from app.annees order by debut",
    etablissement: "select * from app.etablissement",
    utilisateurs: "select id, nom, prenom, email, role, actif, dernier_login, created_at from app.utilisateurs order by id",
    types_paiement: "select * from app.types_paiement",
    sante_eleves: "select * from app.sante_eleves order by eleve_id",
    infirmerie_passages: "select * from app.infirmerie_passages order by date_passage, id",
    infirmerie_produits: "select * from app.infirmerie_produits order by id",
    infirmerie_mouvements: "select * from app.infirmerie_mouvements order by date_mvt, id",
    discipline: "select * from app.discipline order by date_fait, id",
    sorties_eleves: "select * from app.sorties_eleves order by date_sortie, id",
    sorties_personnel: "select * from app.sorties_personnel order by date_sortie, id",
    personnel_pointage: "select * from app.personnel_pointage order by date_jour, personnel_id",
    relances: "select * from app.relances order by id",
  };
  const noms = Object.keys(T);
  const res = await tx(noms.map((n) => [T[n]]));
  return { date: new Date().toISOString(), tables: Object.fromEntries(noms.map((n, i) => [n, res[i]])) };
};
route("GET", "/sauvegarde", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const d = await construireSauvegarde();
  await q("update app.etablissement set derniere_sauvegarde=now() where id=1");
  await journal(ctx, "sauvegarde", "etablissement", 1);
  return d;
});

// Sauvegarde automatique de nuit (appelée par Vercel Cron). Gardée 30 jours, compressée, dans la base.
// Sans risque si quelqu'un l'appelle : elle ne renvoie aucune donnée et ne tourne qu'une fois toutes les 20 heures.
route("GET", "/sauvegarde-auto", async (ctx) => {
  const derniere = await one("select max(created_at) as d from app.sauvegardes where auto");
  if (derniere?.d && Date.now() - new Date(derniere.d).getTime() < 20 * 3600e3) return { ok: true, deja: true };
  const d = await construireSauvegarde();
  const json = JSON.stringify(d);
  const gz = zlib.gzipSync(Buffer.from(json), { level: 9 });
  const lignes = Object.values(d.tables).reduce((t, x) => t + x.length, 0);
  await tx([
    ["insert into app.sauvegardes (auto, taille, lignes, contenu) values (true, $1, $2, decode($3,'base64'))", [gz.length, lignes, gz.toString("base64")]],
    ["delete from app.sauvegardes where created_at < now() - interval '30 days'"],
  ]);
  return { ok: true, taille: gz.length, lignes };
}, { public: true });
route("GET", "/sauvegardes", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  return q("select id, auto, taille, lignes, created_at from app.sauvegardes order by created_at desc limit 60");
});
route("GET", "/sauvegardes/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  const r = await one("select encode(contenu,'base64') as b64, created_at from app.sauvegardes where id=$1", [ctx.params.id]);
  if (!r) fail(404, "Sauvegarde introuvable.");
  return JSON.parse(zlib.gunzipSync(Buffer.from(r.b64, "base64")).toString());
});

// ── Types de paiement personnalisés ──
route("GET", "/types-paiement", async (ctx) => { exige(ctx, "finances.lire"); return q("select * from app.types_paiement order by actif desc, libelle"); });
route("POST", "/types-paiement", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  requis(ctx.body, [["libelle", "Le nom du type"]]);
  const r = await one("insert into app.types_paiement (libelle, montant) values ($1, $2) returning *", [ctx.body.libelle.trim(), Number(ctx.body.montant) || 0]);
  await journal(ctx, "creation", "type_paiement", r.id, { libelle: r.libelle });
  return r;
});
route("PUT", "/types-paiement/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  return one(...updateSql("app.types_paiement", ctx.params.id, pick(ctx.body, ["libelle", "montant", "actif"])));
});
route("DELETE", "/types-paiement/:id", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await q("delete from app.types_paiement where id=$1", [ctx.params.id]);
  return { ok: true };
});

// ── Services : cantine, uniformes, fournitures, cours du soir, cotisations ──
const SERVICES = {
  uniforme:    { du: "case when i.uniforme then c.uniforme else 0 end + case when i.tenue_sport then c.tenue_sport else 0 end", types: ["uniforme", "tenue_sport"] },
  fournitures: { du: "a.frais_fournitures", types: ["fournitures"] },
  cotisation:  { du: "a.frais_cotisation", types: ["cotisation"] },
  // Attendu = frais d'inscription cantine + cantine des mois échus ; cours du soir = mois échus.
  cantine:     { du: "case when i.cantine then c.frais_cantine else 0 end + coalesce((select sum(app.du_cantine(i.id, d)) from app.mois_annee(i.annee_id) d where d <= date_trunc('month', now())::date), 0)", types: ["cantine", "cantine_mois", "cantine_jour"] },
  cours_soir:  { du: "coalesce((select sum(app.du_soir(i.id, d)) from app.mois_annee(i.annee_id) d where d <= date_trunc('month', now())::date), 0)", types: ["cours_soir"] },
};
route("GET", "/services/:type", async (ctx) => {
  exige(ctx, "finances.lire");
  const sv = SERVICES[ctx.params.type];
  if (!sv) fail(404, "Service inconnu.");
  const annee = await anneeCourante(ctx.query.annee_id);
  const p = [annee, sv.types]; const w = ["i.annee_id=$1", "i.statut='active'"];
  if (ctx.query.classe_id) { p.push(ctx.query.classe_id); w.push(`i.classe_id=$${p.length}`); }
  const rows = await q(`select i.id as inscription_id, e.id as eleve_id, e.matricule, e.nom, e.prenom, e.sexe, c.nom as classe, c.cycle, i.cantine, i.uniforme as a_uniforme, i.tenue_sport as a_tenue, i.fournitures_remises, i.cours_soir as inscrit_soir, c.cours_soir > 0 as soir_dispo,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
      ${sv.du} as du,
      coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule where pa.inscription_id=i.id and pa.type = any($2::text[])),0) as paye,
      coalesce((select sum(pa.montant) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule where pa.inscription_id=i.id and pa.type='cantine_jour'),0) as paye_jour,
      (select string_agg(distinct to_char(pa.mois,'YYYY-MM'), ',') from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule where pa.inscription_id=i.id and pa.type = any($2::text[]) and pa.mois is not null) as mois,
      (select max(r.date_paiement) from app.paiements pa join app.recus r on r.id=pa.recu_id and not r.annule where pa.inscription_id=i.id and pa.type = any($2::text[])) as dernier
    from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id
    where ${w.join(" and ")} order by c.ordre, e.nom, e.prenom`, [annee, `{${sv.types.join(",")}}`, ...p.slice(2)]);
  const total = rows.reduce((t, r) => t + r.paye, 0);
  const attendu = rows.reduce((t, r) => t + (r.du || 0), 0);
  return { type: ctx.params.type, rows, total, attendu, payeurs: rows.filter((r) => r.paye > 0).length };
});

// ═══ FOURNITURES : stock, mouvements, ventes ═══════════════════════════════
const COLS_ART = ["nom", "categorie", "unite", "prix_achat", "prix_vente", "seuil", "actif"];
const SQL_STOCK = `coalesce((select sum(case when m.sens in ('entree','ajustement') then m.quantite else -m.quantite end)
  from app.mouvements_stock m left join app.recus r on r.id=m.recu_id where m.article_id=a.id and not coalesce(r.annule, false)), 0)`;
const stockDe = async (id) => (await one(`select ${SQL_STOCK} as stock from app.articles a where a.id=$1`, [id]))?.stock ?? 0;

route("GET", "/articles", async (ctx) => {
  exigeUn(ctx, ["finances.lire", "stock.lire"]);
  return q(`select a.*, ${SQL_STOCK} as stock,
      coalesce((select sum(m.quantite) from app.mouvements_stock m join app.recus r on r.id=m.recu_id and not r.annule where m.article_id=a.id and m.sens='vente'),0) as vendus
    from app.articles a order by a.actif desc, a.nom`);
});
// Catalogue pour vendre : nom, prix de vente et stock, sans les prix d'achat ni le total des ventes.
route("GET", "/catalogue-vente", async (ctx) => {
  exige(ctx, "finances.encaisser");
  return q(`select a.id, a.nom, a.unite, a.prix_vente, a.actif, ${SQL_STOCK} as stock
    from app.articles a where a.actif and a.prix_vente > 0 order by a.nom`);
});
route("POST", "/articles", async (ctx) => {
  exigeUn(ctx, ["depenses.ecrire", "stock.ecrire"]);
  const d = pick(ctx.body, COLS_ART);
  requis(d, [["nom", "Le nom de l'article"]]);
  const r = await one(...insertSql("app.articles", d));
  if (Number(ctx.body.stock_initial) > 0)
    await q("insert into app.mouvements_stock (article_id, sens, quantite, prix_unitaire, note, saisi_par) values ($1,'ajustement',$2,$3,'Stock initial',$4)", [r.id, Number(ctx.body.stock_initial), r.prix_achat, ctx.user.id]);
  await journal(ctx, "creation", "article", r.id, { nom: r.nom });
  return r;
});
route("PUT", "/articles/:id", async (ctx) => {
  exigeUn(ctx, ["depenses.ecrire", "stock.ecrire"]);
  const r = await one(...updateSql("app.articles", ctx.params.id, pick(ctx.body, COLS_ART)));
  await journal(ctx, "modification", "article", r.id, { nom: r.nom });
  return r;
});

route("GET", "/mouvements", async (ctx) => {
  exigeUn(ctx, ["finances.lire", "stock.lire"]);
  const w = ["1=1"]; const p = [];
  if (ctx.query.article_id) { p.push(ctx.query.article_id); w.push(`m.article_id=$${p.length}`); }
  if (ctx.query.sens) { p.push(ctx.query.sens); w.push(`m.sens=$${p.length}`); }
  if (ctx.query.du) { p.push(ctx.query.du); w.push(`m.date_mouvement >= $${p.length}`); }
  if (ctx.query.au) { p.push(ctx.query.au); w.push(`m.date_mouvement <= $${p.length}`); }
  return q(`select m.*, a.nom as article, a.unite, c.nom as classe, r.numero as recu_numero, r.annule as recu_annule,
      e.id as eleve_id, e.nom as eleve_nom, e.prenom as eleve_prenom, u.prenom || ' ' || u.nom as saisi_par_nom
    from app.mouvements_stock m join app.articles a on a.id=m.article_id left join app.classes c on c.id=m.classe_id
    left join app.recus r on r.id=m.recu_id left join app.inscriptions i on i.id=r.inscription_id left join app.eleves e on e.id=i.eleve_id
    left join app.utilisateurs u on u.id=m.saisi_par
    where ${w.join(" and ")} order by m.date_mouvement desc, m.id desc limit 500`, p);
});
route("POST", "/mouvements", async (ctx) => {
  exigeUn(ctx, ["depenses.ecrire", "stock.ecrire"]);
  const b = ctx.body;
  if (!["entree", "sortie", "ajustement"].includes(b.sens)) fail(400, "Type de mouvement invalide.");
  const qte = Number(b.quantite);
  if (!Number.isInteger(qte) || qte === 0 || (b.sens !== "ajustement" && qte < 0)) fail(400, "Quantité invalide.");
  const art = await one("select * from app.articles where id=$1", [b.article_id]);
  if (!art) fail(404, "Article introuvable.");
  const stock = await stockDe(art.id);
  if ((b.sens === "sortie" && qte > stock) || (b.sens === "ajustement" && stock + qte < 0)) fail(400, `Stock insuffisant : il reste ${stock} ${art.unite}(s) de ${art.nom}.`);
  const pu = Math.max(Number(b.prix_unitaire) || 0, 0);
  let depenseId = null;
  if (b.sens === "entree" && b.creer_depense && peut(ctx.user, "depenses.ecrire") && pu * qte > 0) {
    const d = await one(...insertSql("app.depenses", { date_depense: b.date_mouvement || new Date().toISOString().slice(0, 10), categorie: "fournitures",
      libelle: `Achat ${art.nom} × ${qte}`, montant: pu * qte, mode: MODES.includes(b.mode) ? b.mode : "especes", beneficiaire: b.destinataire || null,
      saisi_par: ctx.user.id, annee_id: await anneeCourante() }));
    depenseId = d.id;
  }
  const r = await one(...insertSql("app.mouvements_stock", { article_id: art.id, sens: b.sens, quantite: qte, prix_unitaire: pu,
    date_mouvement: b.date_mouvement || null, destinataire: b.destinataire || null, classe_id: b.classe_id || null, note: b.note || null,
    depense_id: depenseId, saisi_par: ctx.user.id }));
  if (b.sens === "entree" && pu > 0 && pu !== art.prix_achat) await q("update app.articles set prix_achat=$2 where id=$1", [art.id, pu]);
  await journal(ctx, "creation", "mouvement_stock", r.id, { article: art.nom, sens: b.sens, quantite: qte });
  return r;
});
route("DELETE", "/mouvements/:id", async (ctx) => {
  exigeUn(ctx, ["depenses.ecrire", "stock.ecrire"]);
  const m = await one("select * from app.mouvements_stock where id=$1", [ctx.params.id]);
  if (!m) fail(404, "Mouvement introuvable.");
  if (m.sens === "vente") fail(400, "Une vente s'annule depuis son reçu.");
  if (m.sens === "entree" || (m.sens === "ajustement" && m.quantite > 0)) {
    const stock = await stockDe(m.article_id);
    if (stock - m.quantite < 0) fail(400, "Impossible : une partie de ce stock a déjà été sortie ou vendue.");
  }
  await q("delete from app.mouvements_stock where id=$1", [m.id]);
  await journal(ctx, "suppression", "mouvement_stock", m.id, { sens: m.sens, quantite: m.quantite });
  return { ok: true, depense_id: m.depense_id };
});

// Liste des fournitures demandées par classe (pour les parents) et besoins pour les kits.
route("GET", "/fournitures-classes", async (ctx) => {
  exige(ctx, "eleves.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  return q(`select f.*, c.nom as classe, c.ordre as classe_ordre, a.nom as article, a.unite, a.prix_vente,
      ${SQL_STOCK.replace(/a\.id/g, "f.article_id")} as stock,
      (select count(*) from app.inscriptions i where i.classe_id=c.id and i.statut='active') as effectif
    from app.fournitures_classe f join app.classes c on c.id=f.classe_id and c.annee_id=$1 left join app.articles a on a.id=f.article_id
    order by c.ordre, f.ordre, f.id`, [annee]);
});
route("PUT", "/classes/:id/fournitures", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const items = (ctx.body.items || []).filter((x) => String(x.libelle || "").trim());
  const list = [["delete from app.fournitures_classe where classe_id=$1", [ctx.params.id]]];
  items.forEach((x, i) => list.push(["insert into app.fournitures_classe (classe_id, article_id, libelle, quantite, remarque, ordre, prix) values ($1,$2,$3,$4,$5,$6,$7)",
    [ctx.params.id, x.article_id || null, String(x.libelle).trim(), Math.max(1, Number(x.quantite) || 1), x.remarque || null, i + 1, Number(x.prix) > 0 ? Math.round(Number(x.prix)) : null]]));
  await tx(list);
  await journal(ctx, "modification", "fournitures_classe", Number(ctx.params.id), { articles: items.length });
  return { ok: true, nombre: items.length };
});

route("POST", "/ventes", async (ctx) => {
  exige(ctx, "finances.encaisser");
  const b = ctx.body;
  requis(b, [["inscription_id", "L'élève"]]);
  if (!MODES.includes(b.mode || "especes")) fail(400, "Mode de paiement invalide.");
  const items = (b.articles || []).filter((x) => Number(x.quantite) > 0);
  if (!items.length) fail(400, "Ajoutez au moins un article.");
  const arts = await q("select a.*, " + SQL_STOCK + " as stock from app.articles a where a.id = any($1::int[])", [`{${items.map((x) => Number(x.article_id)).join(",")}}`]);
  const lignes = items.map((x) => {
    const a = arts.find((y) => y.id === Number(x.article_id));
    if (!a) fail(404, "Article introuvable.");
    const qte = Number(x.quantite), pu = Number(x.prix ?? a.prix_vente);
    if (!Number.isInteger(qte) || !Number.isInteger(pu) || pu <= 0) fail(400, `Prix ou quantité invalide pour ${a.nom}.`);
    const deja = items.filter((y) => Number(y.article_id) === a.id).reduce((t, y) => t + Number(y.quantite), 0);
    if (deja > a.stock) fail(400, `Stock insuffisant : il reste ${a.stock} ${a.unite}(s) de ${a.nom}.`);
    return { a, qte, pu };
  });
  const ins = await one("select i.id, a.libelle from app.inscriptions i join app.annees a on a.id=i.annee_id where i.id=$1", [b.inscription_id]);
  if (!ins) fail(404, "Inscription introuvable.");
  const prefixe = "R" + ins.libelle.replace(/^\d{2}(\d{2})-\d{2}(\d{2})$/, "$1$2");
  const total = lignes.reduce((t, l) => t + l.qte * l.pu, 0);
  const p = [b.inscription_id, b.date_paiement || null, b.mode || "especes", total, b.reference || null, b.note || null, ctx.user.id, prefixe];
  const vals = lignes.map((l) => { p.push(l.a.id, l.qte, l.pu, `${l.a.nom} × ${l.qte}`); const n = p.length; return `($${n - 3}::int, $${n - 2}::int, $${n - 1}::int, $${n}::text)`; });
  const r = await one(
    `with r as (
       insert into app.recus (numero, inscription_id, date_paiement, mode, montant, reference, note, encaisse_par)
       values ($8::text || '-' || lpad(nextval('app.recu_seq')::text, 5, '0'), $1::int, coalesce($2::date, current_date), $3::text, $4::int, $5::text, $6::text, $7::int) returning *),
     v(article_id, quantite, pu, libelle) as (values ${vals.join(",")}),
     l as (insert into app.paiements (recu_id, inscription_id, type, montant, libelle) select r.id, r.inscription_id, 'article', v.quantite * v.pu, v.libelle from r, v returning id),
     m as (insert into app.mouvements_stock (article_id, date_mouvement, sens, quantite, prix_unitaire, recu_id, saisi_par)
       select v.article_id, r.date_paiement, 'vente', v.quantite, v.pu, r.id, $7::int from r, v returning id)
     select r.id, r.numero, r.montant, (select count(*) from l) as lignes, (select count(*) from m) as mouvements from r`, p);
  await journal(ctx, "vente", "recu", r.id, { numero: r.numero, montant: r.montant });
  return r;
});

route("PUT", "/inscriptions/:id/fournitures-remises", async (ctx) => {
  exigeUn(ctx, ["finances.encaisser", "stock.ecrire"]);
  const r = await one("update app.inscriptions set fournitures_remises=$2 where id=$1 returning id, fournitures_remises", [ctx.params.id, ctx.body.remis ? (ctx.body.date || new Date().toISOString().slice(0, 10)) : null]);
  if (!r) fail(404, "Inscription introuvable.");
  await journal(ctx, "modification", "inscription", r.id, { fournitures_remises: r.fournitures_remises });
  return r;
});

// ── Recettes diverses (hors élèves) ──
const COLS_REC = ["date_recette", "categorie", "libelle", "montant", "mode", "payeur", "reference", "note", "activite"];
route("GET", "/recettes", async (ctx) => {
  exige(ctx, "depenses.lire");
  const { du, au, categorie } = ctx.query;
  const where = ["1=1"]; const p = [];
  if (ctx.query.activite !== "tout") { p.push(actGestion(ctx.query.activite)); where.push(`x.activite = $${p.length}`); }
  if (du) { p.push(du); where.push(`x.date_recette >= $${p.length}`); }
  if (au) { p.push(au); where.push(`x.date_recette <= $${p.length}`); }
  if (categorie) { p.push(categorie); where.push(`x.categorie = $${p.length}`); }
  const w = where.join(" and ");
  const [rows, cats, [tot]] = await tx([
    [`select x.*, u.prenom || ' ' || u.nom as saisi_par_nom from app.recettes x left join app.utilisateurs u on u.id=x.saisi_par where ${w} order by x.date_recette desc, x.id desc limit 500`, p],
    [`select categorie, sum(montant) as montant, count(*) as nombre from app.recettes x where ${w} group by 1 order by 2 desc`, p],
    [`select coalesce(sum(montant),0) as total, count(*) as nombre from app.recettes x where ${w}`, p],
  ]);
  return { rows, categories: cats, total: tot.total, nombre: tot.nombre };
});
route("POST", "/recettes", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const d = pick(ctx.body, COLS_REC);
  requis(d, [["libelle", "Le libellé"], ["montant", "Le montant"]]);
  if (!(Number(d.montant) > 0)) fail(400, "Le montant doit être positif.");
  d.saisi_par = ctx.user.id;
  d.annee_id = await anneeCourante(ctx.body.annee_id);
  if (d.activite) d.activite = actGestion(d.activite);
  const r = await one(...insertSql("app.recettes", d));
  await journal(ctx, "creation", "recette", r.id, { libelle: r.libelle, montant: r.montant });
  return r;
});
route("PUT", "/recettes/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const av = await one("select montant from app.recettes where id=$1", [ctx.params.id]);
  const dm = pick(ctx.body, COLS_REC); if (dm.activite) dm.activite = actGestion(dm.activite);
  const r = await one(...updateSql("app.recettes", ctx.params.id, dm));
  await journal(ctx, "modification", "recette", r.id, { libelle: r.libelle, montant: r.montant, avant: av?.montant });
  return r;
});
route("DELETE", "/recettes/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const r = await one("delete from app.recettes where id=$1 returning id, libelle, montant", [ctx.params.id]);
  await journal(ctx, "suppression", "recette", Number(ctx.params.id), r);
  return { ok: true };
});

// ── Infirmerie : fiches santé et passages ──
const COLS_SANTE = ["groupe_sanguin", "allergies", "maladies", "traitements", "vaccins", "medecin", "urgence_nom", "urgence_telephone", "remarques",
  "autorisation_medicaments", "medicaments_autorises", "autorisation_date", "autorisation_par"];
const COLS_PASSAGE = ["eleve_id", "date_passage", "heure", "motif", "symptomes", "temperature", "soins", "medicaments", "suite", "parents_prevenus", "note"];
const SUITES = ["classe", "repos", "maison", "hopital"];
const verifierPassage = (d) => {
  if (d.suite != null && !SUITES.includes(d.suite)) fail(400, "Suite donnée inconnue.");
  if (d.temperature != null && d.temperature !== "" && !(Number(d.temperature) >= 30 && Number(d.temperature) <= 45)) fail(400, "La température doit être entre 30 et 45 °C.");
};
// Stock d'un produit = entrées − sorties − périmés ± ajustements ; péremption = lot non retiré le plus proche
const SQL_STOCK_INF = `select p.*,
    coalesce((select sum(case m.type when 'entree' then m.quantite when 'ajustement' then m.quantite else -m.quantite end)
      from app.infirmerie_mouvements m where m.produit_id=p.id), 0)::int as stock,
    (select min(m.peremption) from app.infirmerie_mouvements m where m.produit_id=p.id and m.type='entree' and not m.retire and m.peremption is not null) as peremption,
    (select max(m.date_mvt) from app.infirmerie_mouvements m where m.produit_id=p.id and m.type='entree') as dernier_achat
  from app.infirmerie_produits p`;
const SQL_PASSAGES = `select p.*, e.nom, e.prenom, e.matricule, e.sexe, c.nom as classe, c.cycle,
    coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
    nullif(trim(coalesce(s.allergies,'')), '') as allergies, s.autorisation_medicaments,
    u.prenom || ' ' || u.nom as saisi_par_nom,
    coalesce((select json_agg(json_build_object('produit_id', m.produit_id, 'nom', pr.nom, 'unite', pr.unite, 'quantite', m.quantite) order by m.id)
      from app.infirmerie_mouvements m join app.infirmerie_produits pr on pr.id=m.produit_id where m.passage_id=p.id), '[]'::json) as produits
  from app.infirmerie_passages p join app.eleves e on e.id=p.eleve_id
  left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=p.annee_id
  left join app.classes c on c.id=i.classe_id
  left join app.sante_eleves s on s.eleve_id=e.id
  left join app.utilisateurs u on u.id=p.saisi_par`;
// Médicaments donnés pendant un passage : sorties de stock liées au passage
const verifierProduits = async (produits, passageId) => {
  if (!Array.isArray(produits)) return [];
  const lignes = produits.map((x) => ({ produit_id: Number(x.produit_id), quantite: Math.round(Number(x.quantite)) })).filter((x) => x.produit_id && x.quantite);
  if (lignes.some((x) => !(x.quantite > 0))) fail(400, "La quantité doit être positive.");
  if (!lignes.length) return [];
  const ids = [...new Set(lignes.map((x) => x.produit_id))];
  const stocks = await q(`select x.id, x.nom, x.unite, x.stock + coalesce((select sum(m.quantite) from app.infirmerie_mouvements m where m.produit_id=x.id and m.passage_id=$2), 0) as dispo
    from (${SQL_STOCK_INF} where p.id = any($1::int[])) x`, [`{${ids.join(",")}}`, passageId || 0]);
  for (const id of ids) {
    const st = stocks.find((x) => x.id === id);
    if (!st) fail(400, "Produit inconnu.");
    const besoin = lignes.filter((x) => x.produit_id === id).reduce((t, x) => t + x.quantite, 0);
    if (besoin > Number(st.dispo)) fail(400, `Stock insuffisant pour ${st.nom} : il en reste ${st.dispo} ${st.unite}.`);
  }
  return lignes;
};
const enregistrerProduits = async (ctx, passageId, datePassage, lignes) => {
  await tx([
    ["delete from app.infirmerie_mouvements where passage_id=$1", [passageId]],
    ...lignes.map((x) => [`insert into app.infirmerie_mouvements (produit_id, type, quantite, date_mvt, passage_id, saisi_par) values ($1,'sortie',$2,$3,$4,$5)`,
      [x.produit_id, x.quantite, String(datePassage).slice(0, 10), passageId, ctx.user.id]]),
  ]);
};

// ── Stock de l'infirmerie ──
const FORMES = ["comprime", "sirop", "pommade", "gouttes", "injectable", "pansement", "materiel", "autre"];
const COLS_PRODUIT = ["nom", "forme", "unite", "seuil", "note", "actif"];
route("GET", "/infirmerie/produits", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const tous = ctx.query.tous === "1";
  return q(`select x.*, (x.stock <= x.seuil) as bas, (x.peremption is not null and x.peremption <= current_date + 30 and x.stock > 0) as perime_bientot
    from (${SQL_STOCK_INF} ${tous ? "" : "where p.actif"}) x order by x.actif desc, lower(x.nom)`);
});
route("POST", "/infirmerie/produits", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const d = pick(ctx.body, COLS_PRODUIT);
  requis(d, [["nom", "Le nom du produit"]]);
  if (d.forme && !FORMES.includes(d.forme)) fail(400, "Forme inconnue.");
  const r = await one(...insertSql("app.infirmerie_produits", d));
  // Stock de départ (inventaire) : une entrée
  const init = Math.round(Number(ctx.body.stock_initial) || 0);
  if (init > 0) await q(`insert into app.infirmerie_mouvements (produit_id, type, quantite, peremption, note, saisi_par) values ($1,'entree',$2,$3,'Stock de départ',$4)`,
    [r.id, init, ctx.body.peremption || null, ctx.user.id]);
  await journal(ctx, "creation", "produit_infirmerie", r.id, { nom: r.nom });
  return r;
});
route("PUT", "/infirmerie/produits/:id", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const d = pick(ctx.body, COLS_PRODUIT);
  if (d.forme && !FORMES.includes(d.forme)) fail(400, "Forme inconnue.");
  const r = await one(...updateSql("app.infirmerie_produits", ctx.params.id, d));
  if (!r) fail(404, "Produit introuvable.");
  await journal(ctx, "modification", "produit_infirmerie", r.id, { nom: r.nom });
  return r;
});
route("DELETE", "/infirmerie/produits/:id", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const n = await one("select count(*)::int as n from app.infirmerie_mouvements where produit_id=$1", [ctx.params.id]);
  // Un produit déjà utilisé est seulement retiré de la liste, pour garder l'historique.
  const r = n?.n ? await one("update app.infirmerie_produits set actif=false where id=$1 returning id, nom", [ctx.params.id])
    : await one("delete from app.infirmerie_produits where id=$1 returning id, nom", [ctx.params.id]);
  if (!r) fail(404, "Produit introuvable.");
  await journal(ctx, n?.n ? "archivage" : "suppression", "produit_infirmerie", r.id, { nom: r.nom });
  return { ok: true, archive: !!n?.n };
});
route("GET", "/infirmerie/mouvements", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const { produit_id, du, au, type } = ctx.query;
  const where = ["1=1"]; const p = [];
  if (produit_id) { p.push(produit_id); where.push(`m.produit_id=$${p.length}`); }
  if (du) { p.push(du); where.push(`m.date_mvt >= $${p.length}`); }
  if (au) { p.push(au); where.push(`m.date_mvt <= $${p.length}`); }
  if (type) { p.push(type); where.push(`m.type=$${p.length}`); }
  return q(`select m.*, pr.nom as produit, pr.unite, e.nom || ' ' || e.prenom as eleve, u.prenom || ' ' || u.nom as saisi_par_nom
    from app.infirmerie_mouvements m join app.infirmerie_produits pr on pr.id=m.produit_id
    left join app.infirmerie_passages ps on ps.id=m.passage_id left join app.eleves e on e.id=ps.eleve_id
    left join app.utilisateurs u on u.id=m.saisi_par
    where ${where.join(" and ")} order by m.date_mvt desc, m.id desc limit 500`, p);
});
// Entrée (achat, don), sortie hors passage, produits périmés retirés, correction d'inventaire
route("POST", "/infirmerie/mouvements", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const b = ctx.body;
  const type = b.type;
  if (!["entree", "sortie", "perime", "ajustement"].includes(type)) fail(400, "Type de mouvement inconnu.");
  const produit = await one(`select x.* from (${SQL_STOCK_INF}) x where x.id=$1`, [b.produit_id]);
  if (!produit) fail(400, "Choisissez un produit.");
  let qte = Math.round(Number(b.quantite));
  if (type === "ajustement") {
    // On saisit le stock compté ; on enregistre la différence.
    const compte = Math.round(Number(b.stock_compte));
    if (!(compte >= 0)) fail(400, "Indiquez le stock compté.");
    qte = compte - produit.stock;
    if (!qte) fail(400, "Le stock compté est déjà celui du logiciel : rien à corriger.");
  } else {
    if (!(qte > 0)) fail(400, "La quantité doit être positive.");
    if (type !== "entree" && qte > produit.stock) fail(400, `Il ne reste que ${produit.stock} ${produit.unite} de ${produit.nom}.`);
  }
  const prix = b.prix_total ? Math.round(Number(b.prix_total)) : null;
  if (prix != null && !(prix > 0)) fail(400, "Le prix doit être positif.");
  const date = b.date_mvt || new Date().toISOString().slice(0, 10);
  let depense = null;
  // Achat : enregistré aussi dans les Dépenses de l'école (catégorie Infirmerie)
  if (type === "entree" && prix && b.depense) {
    depense = await one(`insert into app.depenses (date_depense, categorie, libelle, montant, mode, beneficiaire, reference, note, saisi_par, annee_id)
      values ($1,'infirmerie',$2,$3,$4,$5,$6,'Achat infirmerie',$7,$8) returning id`,
      [date, `Infirmerie : ${produit.nom} (${qte} ${produit.unite})`, prix, MODES.includes(b.mode) ? b.mode : "especes", b.fournisseur || null, b.reference || null, ctx.user.id, await anneeCourante()]);
    await journal(ctx, "creation", "depense", depense.id, { libelle: `Infirmerie : ${produit.nom}`, montant: prix });
  }
  const r = await one(`insert into app.infirmerie_mouvements (produit_id, type, quantite, date_mvt, peremption, lot, prix_total, fournisseur, note, depense_id, saisi_par)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
    [produit.id, type, qte, date, type === "entree" ? b.peremption || null : null, b.lot || null, type === "entree" ? prix : null, b.fournisseur || null, b.note || null, depense?.id || null, ctx.user.id]);
  // Produits périmés retirés : les lots dépassés ne sont plus signalés
  if (type === "perime") await q("update app.infirmerie_mouvements set retire=true where produit_id=$1 and type='entree' and peremption <= current_date + 30", [produit.id]);
  await journal(ctx, "creation", "mouvement_infirmerie", r.id, { produit: produit.nom, type, quantite: qte, depense: depense?.id });
  return r;
});
route("DELETE", "/infirmerie/mouvements/:id", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const m = await one("select * from app.infirmerie_mouvements where id=$1", [ctx.params.id]);
  if (!m) fail(404, "Mouvement introuvable.");
  if (m.passage_id) fail(400, "Ce médicament a été donné lors d'un passage : modifiez le passage.");
  await tx([
    ["delete from app.infirmerie_mouvements where id=$1", [m.id]],
    ...(m.depense_id ? [["delete from app.depenses where id=$1", [m.depense_id]]] : []),
  ]);
  await journal(ctx, "suppression", "mouvement_infirmerie", m.id, { produit_id: m.produit_id, type: m.type, quantite: m.quantite, depense: m.depense_id });
  return { ok: true };
});

// ── Rapport de l'infirmerie sur une période ──
route("GET", "/infirmerie/rapport", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const du = ctx.query.du || "2000-01-01", au = ctx.query.au || "2999-12-31";
  const P = [du, au];
  const base = `from app.infirmerie_passages p join app.eleves e on e.id=p.eleve_id
    left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=p.annee_id left join app.classes c on c.id=i.classe_id
    where p.date_passage between $1 and $2`;
  const [[tot], mois, classes, motifs, suites, eleves, produits, [achats], stock] = await tx([
    [`select count(*)::int as passages, count(distinct p.eleve_id)::int as eleves,
        count(*) filter (where p.suite='maison')::int as maison, count(*) filter (where p.suite='hopital')::int as hopital,
        count(*) filter (where p.parents_prevenus)::int as parents_prevenus,
        round(avg(p.temperature) filter (where p.temperature >= 37.5), 1) as fievre_moy, count(*) filter (where p.temperature >= 38)::int as fievres ${base}`, P],
    [`select to_char(p.date_passage,'YYYY-MM') as mois, count(*)::int as n ${base} group by 1 order by 1`, P],
    [`select coalesce(c.nom,'—') as classe, count(*)::int as n, count(distinct p.eleve_id)::int as eleves ${base} group by c.nom, c.ordre order by c.ordre nulls last`, P],
    [`select initcap(lower(trim(p.motif))) as motif, count(*)::int as n ${base} group by 1 order by 2 desc limit 10`, P],
    [`select p.suite, count(*)::int as n ${base} group by 1 order by 2 desc`, P],
    [`select e.nom || ' ' || e.prenom as eleve, c.nom as classe, count(*)::int as n ${base} group by e.id, e.nom, e.prenom, c.nom having count(*) >= 3 order by 3 desc limit 15`, P],
    [`select pr.nom, pr.unite, sum(m.quantite) filter (where m.type='sortie')::int as donnes, sum(m.quantite) filter (where m.type='entree')::int as entres,
        sum(m.quantite) filter (where m.type='perime')::int as perimes
      from app.infirmerie_mouvements m join app.infirmerie_produits pr on pr.id=m.produit_id
      where m.date_mvt between $1 and $2 group by pr.id, pr.nom, pr.unite order by 3 desc nulls last, 1`, P],
    [`select coalesce(sum(prix_total),0)::int as montant, count(*) filter (where prix_total is not null)::int as nombre
      from app.infirmerie_mouvements where type='entree' and date_mvt between $1 and $2`, P],
    [`select x.nom, x.unite, x.stock, x.seuil, x.peremption from (${SQL_STOCK_INF} where p.actif) x
      where x.stock <= x.seuil or (x.peremption <= current_date + 30 and x.stock > 0) order by x.stock - x.seuil`],
  ]);
  return { du: ctx.query.du || null, au: ctx.query.au || null, totaux: tot, mois, classes, motifs, suites, eleves_frequents: eleves, produits, achats, alertes_stock: stock };
});

route("GET", "/infirmerie", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const { du, au, suite, classe_id } = ctx.query;
  const where = ["1=1"]; const p = [];
  if (du) { p.push(du); where.push(`p.date_passage >= $${p.length}`); }
  if (au) { p.push(au); where.push(`p.date_passage <= $${p.length}`); }
  if (suite) { p.push(suite); where.push(`p.suite = $${p.length}`); }
  if (classe_id) { p.push(classe_id); where.push(`i.classe_id = $${p.length}`); }
  const w = where.join(" and ");
  const [rows, motifs, [st], [jour], [alertes], [stk]] = await tx([
    [`${SQL_PASSAGES} where ${w} order by p.date_passage desc, p.heure desc nulls last, p.id desc limit 500`, p],
    [`select lower(trim(p.motif)) as motif, count(*)::int as nombre from app.infirmerie_passages p join app.eleves e on e.id=p.eleve_id
        left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=p.annee_id where ${w} group by 1 order by 2 desc limit 6`, p],
    [`select count(*)::int as total, count(distinct p.eleve_id)::int as eleves,
        count(*) filter (where p.suite in ('maison','hopital'))::int as renvoyes,
        count(*) filter (where not p.parents_prevenus and p.suite in ('maison','hopital'))::int as sans_parents
      from app.infirmerie_passages p join app.eleves e on e.id=p.eleve_id left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=p.annee_id where ${w}`, p],
    ["select count(*)::int as n from app.infirmerie_passages where date_passage = current_date"],
    [`select count(*)::int as n from app.sante_eleves s join app.eleves e on e.id=s.eleve_id
        where e.statut='actif' and (nullif(trim(coalesce(s.allergies,'')),'') is not null or nullif(trim(coalesce(s.maladies,'')),'') is not null)`],
    [`select count(*) filter (where x.stock <= x.seuil)::int as bas, count(*) filter (where x.peremption <= current_date + 30 and x.stock > 0)::int as peremption
        from (${SQL_STOCK_INF} where p.actif) x`],
  ]);
  return { rows, motifs, stats: { ...st, aujourdhui: jour.n, alertes: alertes.n, stock_bas: stk?.bas || 0, peremption: stk?.peremption || 0 } };
});
// Élèves à surveiller : allergies, maladies ou traitements connus
route("GET", "/infirmerie/alertes", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  return q(`select s.*, e.id, e.nom, e.prenom, e.matricule, e.sexe, c.nom as classe, c.cycle,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone
    from app.sante_eleves s join app.eleves e on e.id=s.eleve_id and e.statut='actif'
    left join app.inscriptions i on i.eleve_id=e.id and i.annee_id=$1
    left join app.classes c on c.id=i.classe_id
    where coalesce(trim(s.allergies),'') <> '' or coalesce(trim(s.maladies),'') <> '' or coalesce(trim(s.traitements),'') <> ''
    order by c.ordre nulls last, e.nom, e.prenom`, [annee]);
});
route("GET", "/eleves/:id/sante", async (ctx) => {
  exige(ctx, "infirmerie.lire");
  const [[fiche], passages] = await tx([
    ["select s.*, u.prenom || ' ' || u.nom as maj_par_nom from app.sante_eleves s left join app.utilisateurs u on u.id=s.maj_par where s.eleve_id=$1", [ctx.params.id]],
    [`${SQL_PASSAGES} where p.eleve_id=$1 order by p.date_passage desc, p.id desc limit 200`, [ctx.params.id]],
  ]);
  return { fiche: fiche || null, passages };
});
route("PUT", "/eleves/:id/sante", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const d = pick(ctx.body, COLS_SANTE);
  const cols = Object.keys(d);
  const vals = cols.map((k) => d[k]);
  const r = await one(`insert into app.sante_eleves (eleve_id, ${[...cols, "maj_par"].join(", ")}, updated_at)
      values ($1, ${cols.map((_, i) => `$${i + 2}`).concat(`$${cols.length + 2}`).join(", ")}, now())
    on conflict (eleve_id) do update set ${cols.map((k) => `${k}=excluded.${k}`).concat("maj_par=excluded.maj_par", "updated_at=now()").join(", ")}
    returning *`, [ctx.params.id, ...vals, ctx.user.id]);
  await journal(ctx, "modification", "fiche_sante", Number(ctx.params.id), { champs: cols });
  return r;
});
route("POST", "/infirmerie", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const d = pick(ctx.body, COLS_PASSAGE);
  requis(d, [["eleve_id", "L'élève"], ["motif", "Le motif"]]);
  verifierPassage(d);
  d.saisi_par = ctx.user.id;
  d.annee_id = await anneeCourante(ctx.body.annee_id);
  const lignes = await verifierProduits(ctx.body.produits, null);
  const r = await one(...insertSql("app.infirmerie_passages", d));
  await enregistrerProduits(ctx, r.id, r.date_passage, lignes);
  await journal(ctx, "creation", "passage_infirmerie", r.id, { eleve_id: r.eleve_id, date: r.date_passage, suite: r.suite });
  return r;
});
route("PUT", "/infirmerie/:id", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const d = pick(ctx.body, COLS_PASSAGE.filter((k) => k !== "eleve_id"));
  verifierPassage(d);
  const lignes = Array.isArray(ctx.body.produits) ? await verifierProduits(ctx.body.produits, Number(ctx.params.id)) : null;
  const r = await one(...updateSql("app.infirmerie_passages", ctx.params.id, d));
  if (!r) fail(404, "Passage introuvable.");
  if (lignes) await enregistrerProduits(ctx, r.id, r.date_passage, lignes);
  await journal(ctx, "modification", "passage_infirmerie", r.id, { eleve_id: r.eleve_id, suite: r.suite });
  return r;
});
route("DELETE", "/infirmerie/:id", async (ctx) => {
  exige(ctx, "infirmerie.ecrire");
  const r = await one("delete from app.infirmerie_passages where id=$1 returning id, eleve_id, date_passage", [ctx.params.id]);
  if (!r) fail(404, "Passage introuvable.");
  await journal(ctx, "suppression", "passage_infirmerie", r.id, r);
  return { ok: true };
});

// ── Documents envoyés aux parents par lien (WhatsApp) ──
// Le fichier est gardé 180 jours ; le lien contient un jeton secret impossible à deviner.
const PARTAGE_MAX = 3 * 1024 * 1024; // 3 Mo (limite d'envoi de Vercel : 4,5 Mo encodés)
const PARTAGE_TYPES = {
  "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};
route("POST", "/partages", async (ctx) => {
  exigeUn(ctx, ["eleves.lire", "finances.lire", "finances.encaisser", "pedagogie.lire"]);
  const m = /^data:([\w.+\/-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(ctx.body.fichier || ""));
  if (!m || !PARTAGE_TYPES[m[1]]) fail(400, "Type de fichier non accepté : PDF, photo (JPEG, PNG), Word, Excel ou PowerPoint.");
  const taille = Math.floor((m[2].length * 3) / 4);
  if (taille > PARTAGE_MAX) fail(400, "Fichier trop lourd : 3 Mo au maximum.");
  let nom = String(ctx.body.nom || "document").replace(/[\\/:*?"<>|\r\n]/g, "_").trim().slice(0, 120) || "document";
  if (!nom.toLowerCase().endsWith("." + PARTAGE_TYPES[m[1]])) nom += "." + PARTAGE_TYPES[m[1]];
  const jeton = crypto.randomBytes(18).toString("base64url");
  const eleve = Number(ctx.body.eleve_id) || null;
  const [, [r]] = await tx([
    ["delete from app.documents_partages where expire_le < now()"],
    [`insert into app.documents_partages (jeton, nom, type_mime, taille, contenu, eleve_id, telephone, envoye_par)
      values ($1,$2,$3,$4,decode($5,'base64'),$6,$7,$8) returning id, jeton, nom, taille, expire_le`,
      [jeton, nom, m[1], taille, m[2], eleve, ctx.body.telephone ? String(ctx.body.telephone).slice(0, 40) : null, ctx.user.id]],
  ]);
  await journal(ctx, "envoi_document", "eleve", eleve, { nom, taille });
  return r;
});
// Historique des documents envoyés pour un élève
route("GET", "/eleves/:id/partages", async (ctx) => {
  exige(ctx, "eleves.lire");
  return q(`select d.id, d.jeton, d.nom, d.type_mime, d.taille, d.telephone, d.vues, d.vu_le, d.expire_le, d.created_at,
      u.prenom || ' ' || u.nom as envoye_par_nom
    from app.documents_partages d left join app.utilisateurs u on u.id=d.envoye_par
    where d.eleve_id=$1 and d.expire_le > now() order by d.created_at desc limit 100`, [ctx.params.id]);
});
route("DELETE", "/partages/:id", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  const r = await one("delete from app.documents_partages where id=$1 returning id, nom, eleve_id", [ctx.params.id]);
  if (!r) fail(404, "Document introuvable.");
  await journal(ctx, "suppression_document", "eleve", r.eleve_id, { nom: r.nom });
  return { ok: true };
});
// Lien public ouvert par le parent : renvoie le fichier lui-même.
route("GET", "/d/:jeton", async (ctx) => {
  const r = await one(`update app.documents_partages set vues = vues + 1, vu_le = now()
    where jeton=$1 and expire_le > now() returning nom, type_mime, encode(contenu,'base64') as b64`, [ctx.params.jeton]);
  if (!r) return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;padding:32px;text-align:center"><h2>Document introuvable</h2><p>Ce lien a expiré ou a été supprimé. Merci de contacter l'école.</p></body>`,
    { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", ...CORS } });
  const inline = r.type_mime === "application/pdf" || r.type_mime.startsWith("image/");
  return new Response(Buffer.from(r.b64, "base64"), { status: 200, headers: {
    "Content-Type": r.type_mime,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(r.nom)}`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Referrer-Policy": "no-referrer",
  } });
}, { public: true });

// ── Vie scolaire (surveillant général) ──
const auj = () => new Date().toISOString().slice(0, 10);
const inscriptionActive = async (eleveId) => {
  const r = await one(`select i.id, i.annee_id, c.nom as classe from app.inscriptions i join app.annees a on a.id=i.annee_id join app.classes c on c.id=i.classe_id
    where i.eleve_id=$1 and a.active and i.statut='active'`, [eleveId]);
  if (!r) fail(400, "Cet élève n'est pas inscrit cette année.");
  return r;
};
const ELEVE_COLS = `e.nom, e.prenom, e.matricule, e.sexe, coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
  (select c.nom from app.inscriptions i join app.annees a on a.id=i.annee_id and a.active join app.classes c on c.id=i.classe_id where i.eleve_id=e.id limit 1) as classe`;

// Tableau du jour
route("GET", "/vie-scolaire/jour", async (ctx) => {
  exige(ctx, "surveillance.lire");
  const jour = ctx.query.date || auj();
  const annee = await anneeCourante();
  await schemaSortiesPerso();
  const [classes, absences, sorties, incidents, convocations, exclusions, [perso], sortiesPerso] = await tx([
    [`select c.id, c.nom, c.cycle, (select count(*) from app.inscriptions i where i.classe_id=c.id and i.statut='active')::int as effectif,
        exists (select 1 from app.journal j where j.action='appel' and j.entite='classe' and j.entite_id=c.id and j.details->>'date'=$2::text) as appel_fait,
        (select count(*) from app.absences a join app.inscriptions i on i.id=a.inscription_id where i.classe_id=c.id and a.date_absence=$2::date and a.type='absence')::int as absents,
        (select count(*) from app.absences a join app.inscriptions i on i.id=a.inscription_id where i.classe_id=c.id and a.date_absence=$2::date and a.type='retard')::int as retards
      from app.classes c where c.annee_id=$1 order by c.ordre, c.nom`, [annee, jour]],
    [`select a.id, a.type, a.moment, a.justifiee, a.motif, e.id as eleve_id, ${ELEVE_COLS}
      from app.absences a join app.inscriptions i on i.id=a.inscription_id join app.eleves e on e.id=i.eleve_id
      where a.date_absence=$1 order by a.type desc, e.nom`, [jour]],
    [`select s.*, ${ELEVE_COLS} from app.sorties_eleves s join app.eleves e on e.id=s.eleve_id where s.date_sortie=$1 order by s.heure_sortie nulls last, s.id`, [jour]],
    [`select d.*, ${ELEVE_COLS} from app.discipline d join app.eleves e on e.id=d.eleve_id where d.date_fait=$1 order by d.id desc`, [jour]],
    [`select d.*, ${ELEVE_COLS} from app.discipline d join app.eleves e on e.id=d.eleve_id
      where d.convocation and coalesce(d.convocation_statut,'prevue')='prevue' and d.convocation_date >= $1::date - 7 order by d.convocation_date, d.convocation_heure nulls last limit 30`, [jour]],
    [`select d.*, ${ELEVE_COLS} from app.discipline d join app.eleves e on e.id=d.eleve_id
      where d.type='exclusion_temporaire' and $1::date between d.date_debut and coalesce(d.date_fin, d.date_debut) order by e.nom`, [jour]],
    [`select count(*) filter (where e.statut='actif')::int as total,
        count(p.id) filter (where p.statut='present')::int as presents, count(p.id) filter (where p.statut='retard')::int as retards,
        count(p.id) filter (where p.statut='absent')::int as absents, count(*) filter (where e.statut='actif' and p.id is null)::int as non_pointes
      from app.enseignants e left join app.personnel_pointage p on p.personnel_id=e.id and p.date_jour=$1 where e.statut='actif'`, [jour]],
    [`${SQL_SORTIES_PERSO} where s.date_sortie=$1::date order by s.heure_sortie nulls last, s.id`, [jour]],
  ]);
  return { date: jour, classes, absences, sorties, incidents, convocations, exclusions, personnel: perso, sorties_personnel: sortiesPerso };
});

// Retard au portail : l'élève arrive en retard, on note l'heure et on imprime un billet d'entrée.
route("POST", "/vie-scolaire/retards", async (ctx) => {
  exigeUn(ctx, ["surveillance.ecrire", "absences.ecrire"]);
  const b = ctx.body;
  const ins = await inscriptionActive(b.eleve_id);
  const jour = b.date || auj();
  const heure = /^\d{2}:\d{2}$/.test(b.heure || "") ? b.heure : new Date().toTimeString().slice(0, 5);
  const moment = heure < "12:00" ? "matin" : "apres_midi";
  const motif = `Arrivé(e) à ${heure.replace(":", "h")}${b.motif ? ` · ${String(b.motif).slice(0, 200)}` : ""}`;
  const [, [r]] = await tx([
    ["delete from app.absences where inscription_id=$1 and date_absence=$2 and moment in ($3,'journee')", [ins.id, jour, moment]],
    [`insert into app.absences (inscription_id, date_absence, moment, type, justifiee, motif, saisi_par) values ($1,$2,$3,'retard',$4,$5,$6) returning *`,
      [ins.id, jour, moment, !!b.justifiee, motif, ctx.user.id]],
  ]);
  const e = await one(`select e.id as eleve_id, ${ELEVE_COLS} from app.eleves e where e.id=$1`, [b.eleve_id]);
  const n = await one(`select count(*)::int as n from app.absences a where a.inscription_id=$1 and a.type='retard'`, [ins.id]);
  await journal(ctx, "retard", "eleve", Number(b.eleve_id), { date: jour, heure });
  return { ...r, ...e, heure, retards_annee: n.n };
});

// Discipline
const TYPES_DISC = ["observation", "avertissement", "blame", "retenue", "exclusion_temporaire", "exclusion_definitive", "felicitation"];
const COLS_DISC = ["eleve_id", "date_fait", "heure", "categorie", "type", "description", "sanction", "date_debut", "date_fin", "signale_par",
  "convocation", "convocation_date", "convocation_heure", "convocation_statut", "parents_prevenus"];
const verifierDisc = (d) => {
  if (d.type && !TYPES_DISC.includes(d.type)) fail(400, "Type de mesure inconnu.");
  if (d.convocation_statut && !["prevue", "venue", "absente"].includes(d.convocation_statut)) fail(400, "Statut de convocation inconnu.");
  if (d.type === "exclusion_temporaire" && !d.date_debut) fail(400, "Indiquez la date de début de l'exclusion.");
  if (d.date_fin && d.date_debut && d.date_fin < d.date_debut) fail(400, "La date de fin est avant la date de début.");
  if (d.convocation === false) { d.convocation_date = null; d.convocation_heure = null; d.convocation_statut = null; }
  else if (d.convocation && !d.convocation_statut) d.convocation_statut = "prevue";
};
route("GET", "/discipline", async (ctx) => {
  exige(ctx, "surveillance.lire");
  const { du, au, eleve_id, type, classe_id } = ctx.query;
  const w = ["1=1"]; const p = [];
  if (du) { p.push(du); w.push(`d.date_fait >= $${p.length}`); }
  if (au) { p.push(au); w.push(`d.date_fait <= $${p.length}`); }
  if (eleve_id) { p.push(eleve_id); w.push(`d.eleve_id = $${p.length}`); }
  if (type) { p.push(type); w.push(`d.type = $${p.length}`); }
  if (classe_id) { p.push(classe_id); w.push(`exists (select 1 from app.inscriptions i where i.eleve_id=d.eleve_id and i.classe_id=$${p.length})`); }
  const [rows, parEleve] = await tx([
    [`select d.*, e.id as eleve_id, ${ELEVE_COLS}, u.prenom || ' ' || u.nom as saisi_par_nom
      from app.discipline d join app.eleves e on e.id=d.eleve_id left join app.utilisateurs u on u.id=d.saisi_par
      where ${w.join(" and ")} order by d.date_fait desc, d.id desc limit 500`, p],
    [`select e.id as eleve_id, ${ELEVE_COLS}, count(*) filter (where d.type<>'felicitation')::int as n,
        count(*) filter (where d.type in ('blame','exclusion_temporaire','exclusion_definitive'))::int as graves
      from app.discipline d join app.eleves e on e.id=d.eleve_id where ${w.join(" and ")}
      group by e.id having count(*) filter (where d.type<>'felicitation') >= 2 order by n desc, graves desc limit 15`, p],
  ]);
  return { rows, par_eleve: parEleve };
});
route("POST", "/discipline", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const d = pick(ctx.body, COLS_DISC);
  requis(d, [["eleve_id", "L'élève"], ["categorie", "Le motif"]]);
  verifierDisc(d);
  d.annee_id = (await inscriptionActive(d.eleve_id)).annee_id;
  d.saisi_par = ctx.user.id;
  const r = await one(...insertSql("app.discipline", d));
  await journal(ctx, "creation", "discipline", r.id, { eleve_id: r.eleve_id, type: r.type, categorie: r.categorie });
  return r;
});
route("PUT", "/discipline/:id", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const d = pick(ctx.body, COLS_DISC.filter((k) => k !== "eleve_id"));
  verifierDisc(d);
  const r = await one(...updateSql("app.discipline", ctx.params.id, d));
  if (!r) fail(404, "Fiche introuvable.");
  await journal(ctx, "modification", "discipline", r.id, { eleve_id: r.eleve_id, type: r.type });
  return r;
});
route("DELETE", "/discipline/:id", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const r = await one("delete from app.discipline where id=$1 returning id, eleve_id, type, categorie", [ctx.params.id]);
  if (!r) fail(404, "Fiche introuvable.");
  await journal(ctx, "suppression", "discipline", r.id, r);
  return { ok: true };
});

// Sorties pendant les heures de cours
const COLS_SORTIE = ["eleve_id", "date_sortie", "heure_sortie", "motif", "accompagnant", "lien", "piece", "autorise_par", "retour", "heure_retour", "note"];
route("GET", "/sorties", async (ctx) => {
  exige(ctx, "surveillance.lire");
  const { du, au, eleve_id } = ctx.query;
  const w = ["1=1"]; const p = [];
  if (du) { p.push(du); w.push(`s.date_sortie >= $${p.length}`); }
  if (au) { p.push(au); w.push(`s.date_sortie <= $${p.length}`); }
  if (eleve_id) { p.push(eleve_id); w.push(`s.eleve_id = $${p.length}`); }
  return q(`select s.*, e.id as eleve_id, ${ELEVE_COLS}, u.prenom || ' ' || u.nom as saisi_par_nom
    from app.sorties_eleves s join app.eleves e on e.id=s.eleve_id left join app.utilisateurs u on u.id=s.saisi_par
    where ${w.join(" and ")} order by s.date_sortie desc, s.heure_sortie desc nulls last, s.id desc limit 500`, p);
});
route("POST", "/sorties", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const d = pick(ctx.body, COLS_SORTIE);
  requis(d, [["eleve_id", "L'élève"], ["motif", "Le motif"]]);
  d.annee_id = (await inscriptionActive(d.eleve_id)).annee_id;
  d.saisi_par = ctx.user.id;
  const r = await one(...insertSql("app.sorties_eleves", d));
  await journal(ctx, "creation", "sortie", r.id, { eleve_id: r.eleve_id, motif: r.motif });
  return { ...r, ...(await one(`select ${ELEVE_COLS} from app.eleves e where e.id=$1`, [r.eleve_id])) };
});
route("PUT", "/sorties/:id", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const r = await one(...updateSql("app.sorties_eleves", ctx.params.id, pick(ctx.body, COLS_SORTIE.filter((k) => k !== "eleve_id"))));
  if (!r) fail(404, "Sortie introuvable.");
  await journal(ctx, "modification", "sortie", r.id, { eleve_id: r.eleve_id, retour: r.retour });
  return r;
});
route("DELETE", "/sorties/:id", async (ctx) => {
  exige(ctx, "surveillance.ecrire");
  const r = await one("delete from app.sorties_eleves where id=$1 returning id, eleve_id, motif", [ctx.params.id]);
  if (!r) fail(404, "Sortie introuvable.");
  await journal(ctx, "suppression", "sortie", r.id, r);
  return { ok: true };
});

// Documents à imprimer : billet d'entrée (retard), bon de sortie, convocation des parents
route("GET", "/vie-scolaire/document/:doc/:id", async (ctx) => {
  exigeUn(ctx, ["surveillance.lire", "absences.ecrire"]);
  const { doc, id } = ctx.params;
  const sql = {
    billet: `select a.*, a.date_absence as date_doc, e.id as eleve_id, ${ELEVE_COLS},
        (select count(*) from app.absences x where x.inscription_id=a.inscription_id and x.type='retard')::int as retards_annee
      from app.absences a join app.inscriptions i on i.id=a.inscription_id join app.eleves e on e.id=i.eleve_id where a.id=$1 and a.type='retard'`,
    sortie: `select s.*, s.date_sortie as date_doc, e.id as eleve_id, ${ELEVE_COLS} from app.sorties_eleves s join app.eleves e on e.id=s.eleve_id where s.id=$1`,
    convocation: `select d.*, d.date_fait as date_doc, e.id as eleve_id, ${ELEVE_COLS},
        nullif(trim(coalesce(e.pere_prenom,'') || ' ' || coalesce(e.pere_nom,'')), '') as pere, nullif(trim(coalesce(e.mere_prenom,'') || ' ' || coalesce(e.mere_nom,'')), '') as mere, e.tuteur_nom
      from app.discipline d join app.eleves e on e.id=d.eleve_id where d.id=$1`,
    sortie_personnel: `${SQL_SORTIES_PERSO} where s.id=$1`,
  }[doc];
  if (!sql) fail(404, "Document inconnu.");
  if (doc === "sortie_personnel") await schemaSortiesPerso();
  const r = await one(sql, [id]);
  if (!r) fail(404, "Document introuvable.");
  return r;
});

// Sorties du personnel pendant les heures de travail (bon de sortie, remplaçant, retour)
let tableSortiesPerso = null; // la table est créée au premier usage
const schemaSortiesPerso = () => (tableSortiesPerso ||= q(`create table if not exists app.sorties_personnel (
    id serial primary key, personnel_id integer not null references app.enseignants(id) on delete cascade,
    date_sortie date not null default current_date, heure_sortie text, heure_retour_prevue text, motif text not null,
    autorise_par text, remplacant_id integer references app.enseignants(id) on delete set null,
    retour boolean not null default false, heure_retour text, note text,
    saisi_par integer references app.utilisateurs(id), created_at timestamptz not null default now())`).catch((e) => { tableSortiesPerso = null; throw e; }));
const COLS_SORTIE_PERSO = ["personnel_id", "date_sortie", "heure_sortie", "heure_retour_prevue", "motif", "autorise_par", "remplacant_id", "retour", "heure_retour", "note"];
const SQL_SORTIES_PERSO = `select s.*, e.nom, e.prenom, e.service, e.poste, e.telephone,
    (select string_agg(c.nom, ', ' order by c.ordre) from app.classes c join app.annees a on a.id=c.annee_id and a.active where c.titulaire_id=e.id) as classes,
    r.prenom || ' ' || r.nom as remplacant, u.prenom || ' ' || u.nom as saisi_par_nom
  from app.sorties_personnel s join app.enseignants e on e.id=s.personnel_id
  left join app.enseignants r on r.id=s.remplacant_id left join app.utilisateurs u on u.id=s.saisi_par`;
route("GET", "/sorties-personnel", async (ctx) => {
  exigeUn(ctx, ["surveillance.lire", "enseignants.ecrire"]);
  await schemaSortiesPerso();
  const { du, au, personnel_id } = ctx.query;
  const w = ["1=1"]; const p = [];
  if (du) { p.push(du); w.push(`s.date_sortie >= $${p.length}::date`); }
  if (au) { p.push(au); w.push(`s.date_sortie <= $${p.length}::date`); }
  if (personnel_id) { p.push(personnel_id); w.push(`s.personnel_id = $${p.length}::int`); }
  return q(`${SQL_SORTIES_PERSO} where ${w.join(" and ")} order by s.date_sortie desc, s.heure_sortie desc nulls last, s.id desc limit 500`, p);
});
route("POST", "/sorties-personnel", async (ctx) => {
  exigeUn(ctx, ["surveillance.ecrire", "enseignants.ecrire"]);
  await schemaSortiesPerso();
  const d = pick(ctx.body, COLS_SORTIE_PERSO);
  requis(d, [["personnel_id", "La personne"], ["motif", "Le motif"]]);
  if (d.remplacant_id && Number(d.remplacant_id) === Number(d.personnel_id)) fail(400, "Le remplaçant doit être une autre personne.");
  d.saisi_par = ctx.user.id;
  const r = await one(...insertSql("app.sorties_personnel", d));
  await journal(ctx, "creation", "sortie_personnel", r.id, { personnel_id: r.personnel_id, motif: r.motif });
  return r;
});
route("PUT", "/sorties-personnel/:id", async (ctx) => {
  exigeUn(ctx, ["surveillance.ecrire", "enseignants.ecrire"]);
  await schemaSortiesPerso();
  const d = pick(ctx.body, COLS_SORTIE_PERSO.filter((k) => k !== "personnel_id"));
  const r = await one(...updateSql("app.sorties_personnel", ctx.params.id, d));
  if (!r) fail(404, "Sortie introuvable.");
  await journal(ctx, "modification", "sortie_personnel", r.id, { personnel_id: r.personnel_id, retour: r.retour });
  return r;
});
route("DELETE", "/sorties-personnel/:id", async (ctx) => {
  exigeUn(ctx, ["surveillance.ecrire", "enseignants.ecrire"]);
  await schemaSortiesPerso();
  const r = await one("delete from app.sorties_personnel where id=$1 returning id, personnel_id, motif", [ctx.params.id]);
  if (!r) fail(404, "Sortie introuvable.");
  await journal(ctx, "suppression", "sortie_personnel", r.id, r);
  return { ok: true };
});

// Présence du personnel (pointage du jour). Les retards et absences vont aussi dans les absences du personnel.
route("GET", "/pointage", async (ctx) => {
  exigeUn(ctx, ["surveillance.lire", "enseignants.ecrire"]);
  const jour = ctx.query.date || auj();
  const rows = await q(`select e.id, e.nom, e.prenom, e.sexe, e.service, e.poste, e.telephone, e.horaires,
      p.statut, p.heure_arrivee, p.remplacant_id, p.note,
      (select string_agg(c.nom, ', ' order by c.ordre) from app.classes c join app.annees a on a.id=c.annee_id and a.active where c.titulaire_id=e.id) as classes,
      (select a.type from app.personnel_absences a where a.personnel_id=e.id and not a.pointage and a.type<>'retard'
        and $1::date between a.date_debut and coalesce(a.date_fin, a.date_debut) limit 1) as absence_prevue
    from app.enseignants e left join app.personnel_pointage p on p.personnel_id=e.id and p.date_jour=$1
    where e.statut='actif' order by (coalesce(e.service,'autre')='enseignant') desc, e.nom, e.prenom`, [jour]);
  return { date: jour, rows };
});
route("PUT", "/pointage", async (ctx) => {
  exigeUn(ctx, ["surveillance.ecrire", "enseignants.ecrire"]);
  const jour = ctx.body.date || auj();
  const items = (ctx.body.items || []).filter((x) => x.personnel_id && ["present", "retard", "absent"].includes(x.statut));
  const ids = items.map((x) => Number(x.personnel_id));
  if (!ids.length) fail(400, "Aucune présence à enregistrer.");
  const list = [
    [`delete from app.personnel_pointage where date_jour=$1 and personnel_id = any($2::int[])`, [jour, `{${ids.join(",")}}`]],
    [`delete from app.personnel_absences where pointage and date_debut=$1 and personnel_id = any($2::int[])`, [jour, `{${ids.join(",")}}`]],
  ];
  for (const x of items) {
    const h = /^\d{2}:\d{2}$/.test(x.heure_arrivee || "") ? x.heure_arrivee : null;
    list.push([`insert into app.personnel_pointage (date_jour, personnel_id, statut, heure_arrivee, remplacant_id, note, saisi_par) values ($1,$2,$3,$4,$5,$6,$7)`,
      [jour, x.personnel_id, x.statut, h, x.remplacant_id || null, x.note || null, ctx.user.id]]);
    if (x.statut !== "present") list.push([`insert into app.personnel_absences (personnel_id, date_debut, type, justifiee, motif, saisi_par, pointage) values ($1,$2,$3,$4,$5,$6,true)`,
      [x.personnel_id, jour, x.statut === "retard" ? "retard" : "absence", !!x.justifiee,
        [x.statut === "retard" && h ? `Arrivé(e) à ${h.replace(":", "h")}` : null, x.note].filter(Boolean).join(" · ") || null, ctx.user.id]]);
  }
  await tx(list);
  await journal(ctx, "pointage", "personnel", null, { date: jour, presents: items.filter((x) => x.statut === "present").length, retards: items.filter((x) => x.statut === "retard").length, absents: items.filter((x) => x.statut === "absent").length });
  return { ok: true };
});
route("GET", "/pointage/bilan", async (ctx) => {
  exigeUn(ctx, ["surveillance.lire", "enseignants.ecrire"]);
  const mois = /^\d{4}-\d{2}$/.test(ctx.query.mois || "") ? ctx.query.mois : auj().slice(0, 7);
  await schemaSortiesPerso();
  return q(`select e.id, e.nom, e.prenom, e.service,
      (select count(*) from app.sorties_personnel s where s.personnel_id=e.id and to_char(s.date_sortie,'YYYY-MM')=$1)::int as sorties,
      count(p.id) filter (where p.statut='present')::int as presents, count(p.id) filter (where p.statut='retard')::int as retards,
      count(p.id) filter (where p.statut='absent')::int as absents, count(p.id)::int as jours_pointes
    from app.enseignants e left join app.personnel_pointage p on p.personnel_id=e.id and to_char(p.date_jour,'YYYY-MM')=$1
    where e.statut='actif' group by e.id order by (coalesce(e.service,'autre')='enseignant') desc, e.nom`, [mois]);
});

// ── Rapport financier sur une période ──
route("GET", "/rapport", async (ctx) => {
  exige(ctx, "finances.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const a = await one("select * from app.annees where id=$1", [annee]);
  const debutAnnee = (await one(`select least($2::date, (select min(r.date_paiement) from app.recus r join app.inscriptions i on i.id=r.inscription_id where i.annee_id=$1))::text as d`, [annee, `${a.debut.slice(0, 4)}-07-01`])).d;
  const du = ctx.query.du || debutAnnee, au = ctx.query.au || new Date().toISOString().slice(0, 10);
  const voitDepenses = peut(ctx.user, "depenses.lire");
  // Chaque activité a son propre bilan : l'école par défaut, la cantine ou les cours du soir à part.
  const act = actGestion(ctx.query.activite);
  const ca = condAct(act);
  const P = `from app.paiements p join app.recus r on r.id=p.recu_id where not r.annule and ${ca}`;
  const PC = `from app.paiements p join app.recus r on r.id=p.recu_id join app.inscriptions i on i.id=r.inscription_id join app.classes c on c.id=i.classe_id where not r.annule and ${ca}`;
  const [parType, parMode, parMois, recettes, depenses, parClasse, [nb], resume] = await tx([
    [`select p.type, sum(p.montant) as montant, count(distinct r.id) as recus ${P} and r.date_paiement between $1 and $2 group by 1 order by 2 desc`, [du, au]],
    [`select r.mode, sum(p.montant) as montant, count(distinct r.id) as nombre ${P} and r.date_paiement between $1 and $2 group by 1 order by 2 desc`, [du, au]],
    [`select to_char(d,'YYYY-MM') as mois,
        coalesce((select sum(p.montant) ${P} and date_trunc('month', r.date_paiement)=d and r.date_paiement between $1 and $2),0) as eleves,
        coalesce((select sum(montant) from app.recettes x where x.activite=$3 and date_trunc('month', x.date_recette)=d and x.date_recette between $1 and $2),0) as autres,
        coalesce((select sum(montant) from app.depenses y where y.activite=$3 and date_trunc('month', y.date_depense)=d and y.date_depense between $1 and $2),0) as depenses
      from generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), interval '1 month') d order by d`, [du, au, act]],
    [`select categorie, sum(montant) as montant, count(*) as nombre from app.recettes where activite=$3 and date_recette between $1 and $2 group by 1 order by 2 desc`, [du, au, act]],
    [`select categorie, sum(montant) as montant, count(*) as nombre from app.depenses where activite=$3 and date_depense between $1 and $2 group by 1 order by 2 desc`, [du, au, act]],
    [`select c.nom as classe, c.ordre, sum(p.montant) as montant ${PC} and r.date_paiement between $1 and $2 group by c.nom, c.ordre order by c.ordre`, [du, au]],
    [`select count(distinct r.id) as recus, count(distinct r.inscription_id) as eleves ${P} and r.date_paiement between $1 and $2`, [du, au]],
    // Résumé des trois activités côte à côte (même période)
    [`select a.act as activite,
        coalesce((select sum(p.montant) from app.paiements p join app.recus r on r.id=p.recu_id where not r.annule and r.date_paiement between $1 and $2
          and (case when p.type in ('cantine','cantine_mois','cantine_jour') then 'cantine' when p.type='cours_soir' then 'cours_soir' else 'ecole' end)=a.act),0) as eleves,
        coalesce((select sum(montant) from app.recettes x where x.activite=a.act and x.date_recette between $1 and $2),0) as autres,
        coalesce((select sum(montant) from app.depenses y where y.activite=a.act and y.date_depense between $1 and $2),0) as depenses
      from unnest(array['ecole','cantine','cours_soir']) a(act)`, [du, au]],
  ]);
  const imp = await one(`select coalesce(sum(v),0) as total, count(*) filter (where v > 0) as eleves from (select ${resteAct(act)} as v from (${SQL_IMPAYES}) x) y`, [annee, au]);
  const totEleves = parMode.reduce((t, m) => t + m.montant, 0);
  const totAutres = recettes.reduce((t, m) => t + m.montant, 0);
  const totDep = voitDepenses ? depenses.reduce((t, m) => t + m.montant, 0) : null;
  const parActivite = resume.map((x) => ({ activite: x.activite, entrees: Number(x.eleves) + Number(x.autres), eleves: Number(x.eleves), autres: Number(x.autres),
    depenses: voitDepenses ? Number(x.depenses) : null, resultat: voitDepenses ? Number(x.eleves) + Number(x.autres) - Number(x.depenses) : null }));
  return { du, au, debut_annee: debutAnnee, annee: a.libelle, activite: act, par_activite: parActivite, par_type: parType, par_mode: parMode, par_mois: parMois.map((m) => voitDepenses ? m : { ...m, depenses: null }),
    recettes, depenses: voitDepenses ? depenses : [], par_classe: parClasse, nb,
    totaux: { eleves: totEleves, autres: totAutres, entrees: totEleves + totAutres, depenses: totDep, solde: totDep == null ? null : totEleves + totAutres - totDep },
    impayes: imp };
});

// ═══ PÉDAGOGIE ═════════════════════════════════════════════════════════════
const COLS_ENS = ["nom", "prenom", "sexe", "telephone", "email", "adresse", "specialite", "diplome", "date_embauche", "salaire", "statut", "observations", "service", "poste", "contrat", "horaires", "contact_urgence", "autres_services", "declare_ipres", "cadre", "ipres_numero", "corps", "statut_agent", ...PL.CHAMPS_AGENT];
// Services en plus du service principal (ex. surveillant qui fait aussi partie de l'administration), stockés « a,b ».
const nettoyerServices = (d, connus = SERVICES_PERSO) => {
  if (!("autres_services" in d)) return;
  const l = [...new Set((Array.isArray(d.autres_services) ? d.autres_services : String(d.autres_services || "").split(",")).map((x) => String(x).trim()))]
    .filter((x) => connus.includes(x) && x !== d.service);
  d.autres_services = l.length ? l.join(",") : null;
};
const estEnseignantSql = "(coalesce(e.service, 'enseignant')='enseignant' or ',' || coalesce(e.autres_services, '') || ',' like '%,enseignant,%')";
route("GET", "/enseignants", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  return q(`select e.*,
      (select string_agg(c.nom, ', ' order by c.ordre) from app.classes c where c.titulaire_id=e.id and c.annee_id=$1) as classes_titulaire,
      (select string_agg(distinct m.nom, ', ') from app.matieres m join app.classes c on c.id=m.classe_id and c.annee_id=$1 where m.enseignant_id=e.id) as matieres,
      (select count(*) from app.emploi_temps t join app.classes c on c.id=t.classe_id and c.annee_id=$1 where t.enseignant_id=e.id) as creneaux,
      (select c.id from app.classes c where c.titulaire_id=e.id and c.annee_id=$1 order by c.ordre limit 1) as classe_id,
      (select u.email from app.utilisateurs u where u.id=e.utilisateur_id) as compte
    from app.enseignants e where ${estEnseignantSql} order by e.statut, e.nom, e.prenom`, [annee]).then((rows) => peut(ctx.user, "finances.lire") ? rows : rows.map(({ salaire, ...x }) => x));
});
// École primaire : un enseignant titulaire par classe.
const affecterClasse = async (ensId, classeId) => {
  const annee = await anneeCourante();
  await q("update app.classes set titulaire_id=null where titulaire_id=$1 and annee_id=$2", [ensId, annee]);
  if (classeId) await q("update app.classes set titulaire_id=$1 where id=$2", [ensId, classeId]);
};
route("POST", "/enseignants", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const d = pick(ctx.body, COLS_ENS);
  requis(d, [["nom", "Le nom"], ["prenom", "Le prénom"]]);
  await verifAgentPl(d);
  d.nom = d.nom.trim().toUpperCase();
  // Pas de doublon dans le personnel : même nom et même prénom = même personne, sauf confirmation explicite (homonyme).
  if (!ctx.body.confirmer_doublon) {
    const deja = await one(`select id, nom, prenom, service from app.enseignants where ${NORM("nom")} = ${NORM("$1")} and ${NORM("prenom")} = ${NORM("$2")} limit 1`, [d.nom, d.prenom]);
    if (deja) fail(409, `${deja.prenom} ${deja.nom} est déjà dans le personnel. Ouvrez sa fiche pour la compléter au lieu d'en créer une deuxième.`);
  }
  if (d.service && !(await servicesConnus()).includes(d.service)) d.service = "autre";
  nettoyerServices(d, await servicesConnus());
  const r = await one(...insertSql("app.enseignants", d));
  if ("classe_id" in ctx.body) await affecterClasse(r.id, ctx.body.classe_id);
  await journal(ctx, "creation", "enseignant", r.id, { nom: `${r.prenom} ${r.nom}` });
  return r;
});
route("PUT", "/enseignants/:id", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const d = pick(ctx.body, COLS_ENS);
  await verifAgentPl(d);
  if (d.nom) d.nom = d.nom.trim().toUpperCase();
  if (d.service && !(await servicesConnus()).includes(d.service)) d.service = "autre";
  nettoyerServices(d, await servicesConnus());
  // seul un enseignant (service principal ou en plus) est titulaire d'une classe
  if (d.service && d.service !== "enseignant" && !String(d.autres_services || "").split(",").includes("enseignant")) ctx.body.classe_id = null;
  const r = Object.keys(d).length ? await one(...updateSql("app.enseignants", ctx.params.id, d)) : { id: Number(ctx.params.id) };
  if ("classe_id" in ctx.body) await affecterClasse(r.id, ctx.body.classe_id);
  await journal(ctx, "modification", "enseignant", r.id);
  return r;
});
route("DELETE", "/enseignants/:id", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const id = ctx.params.id;
  await tx([
    ["update app.classes set titulaire_id=null where titulaire_id=$1", [id]],
    ["update app.matieres set enseignant_id=null where enseignant_id=$1", [id]],
    ["update app.emploi_temps set enseignant_id=null where enseignant_id=$1", [id]],
    ["delete from app.enseignants where id=$1", [id]],
  ]);
  await journal(ctx, "suppression", "enseignant", Number(id));
  return { ok: true };
});

// ═══ PERSONNEL : toute l'équipe (enseignants compris), absences et congés, salaires ═══
// Les membres du personnel sont dans app.enseignants (champ « service ») : les enseignants gardent leurs liens
// avec les classes, matières et emploi du temps ; les autres services n'apparaissent pas dans ces listes.
const SERVICES_PERSO = ["direction", "administration", "enseignant", "surveillance", "infirmerie", "cantine", "garderie", "entretien", "gardiennage", "transport", "magasin", "autre"];
// Fonctions ajoutées par l'école (magasinier, bibliothécaire, coursier…), gardées dans app.etablissement.services_perso.
let colFonctions = null;
const assurerFonctions = () => (colFonctions ||= q("alter table app.etablissement add column if not exists services_perso jsonb").catch((e) => { colFonctions = null; throw e; }));
const fonctionsPerso = async () => {
  try { await assurerFonctions(); } catch { /* colonne ajoutée par la mise à jour */ }
  try { const r = await one("select services_perso from app.etablissement order by id limit 1"); return Array.isArray(r?.services_perso) ? r.services_perso : []; } catch { return []; }
};
const servicesConnus = async () => [...SERVICES_PERSO, ...(await fonctionsPerso()).map((x) => x.code)];
route("PUT", "/fonctions", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  try { await assurerFonctions(); } catch { fail(400, "Le logiciel de l'école doit être mis à jour avant d'ajouter des fonctions."); }
  const avant = await fonctionsPerso();
  const pris = new Set(SERVICES_PERSO);
  const liste = []; const demandes = [];
  for (const x of Array.isArray(ctx.body.liste) ? ctx.body.liste : []) {
    const nom = String(x?.nom || "").trim().slice(0, 50);
    if (!nom) continue;
    let code = avant.some((a) => a.code === x.code) && !pris.has(x.code) ? x.code : `f_${slug(nom) || "fonction"}`.slice(0, 32);
    for (let i = 2, base = code; pris.has(code); i++) code = `${base}_${i}`;
    pris.add(code);
    const f = { code, nom, ic: String(x.ic || "").trim().slice(0, 8) || "👤", poste: String(x.poste || "").trim().slice(0, 60) };
    liste.push(f);
    if (x.creer_role) demandes.push(f);
  }
  for (const a of avant.filter((a) => !liste.some((x) => x.code === a.code))) {
    const n = await one("select count(*) as n from app.enseignants where service=$1", [a.code]);
    if (Number(n.n) > 0) fail(400, `La fonction « ${a.nom} » a encore ${n.n} personne(s). Changez-les de fonction avant de la retirer.`);
  }
  await q("update app.etablissement set services_perso=$1::jsonb", [JSON.stringify(liste)]);
  // Rôle de connexion du même nom, si demandé : ses accès se règlent ensuite dans Paramètres → Rôles.
  const roles = [];
  if (demandes.length && peut(ctx.user, "utilisateurs")) {
    for (const f of demandes) {
      const code = slug(f.nom);
      if (!code || tousLesRoles()[code]) continue;
      await q("insert into app.roles (code, libelle, droits, classe_seule) values ($1,$2,$3::jsonb,false) on conflict (code) do nothing", [code, f.poste || f.nom, JSON.stringify(["eleves.lire"])]);
      roles.push(f.poste || f.nom);
    }
    if (roles.length) await chargerRoles(true);
  }
  await journal(ctx, "modification", "fonctions", null, { fonctions: liste.map((x) => x.nom).join(", ") });
  return { liste, roles };
});
const TYPES_ABS_PERSO = ["absence", "retard", "conge", "permission", "maladie", "formation"];
const peutVoirPersonnel = (u) => peut(u, "personnel.lire") || peut(u, "enseignants.ecrire");
route("GET", "/personnel", async (ctx) => {
  if (!peutVoirPersonnel(ctx.user)) fail(403, "Accès refusé.");
  const annee = await anneeCourante(ctx.query.annee_id);
  const rows = await q(`select e.*,
      (select string_agg(c.nom, ', ' order by c.ordre) from app.classes c where c.titulaire_id=e.id and c.annee_id=$1) as classes_titulaire,
      (select string_agg(distinct m.nom, ', ') from app.matieres m join app.classes c on c.id=m.classe_id and c.annee_id=$1 where m.enseignant_id=e.id) as matieres,
      (select c.id from app.classes c where c.titulaire_id=e.id and c.annee_id=$1 order by c.ordre limit 1) as classe_id,
      (select u.email from app.utilisateurs u where u.id=e.utilisateur_id) as compte,
      (select count(*) from app.personnel_absences a where a.personnel_id=e.id and a.type<>'retard' and a.date_debut >= date_trunc('month', current_date)) as absences_mois,
      (select count(*) from app.personnel_absences a where a.personnel_id=e.id and a.type='retard' and a.date_debut >= date_trunc('month', current_date)) as retards_mois,
      exists (select 1 from app.personnel_absences a where a.personnel_id=e.id and current_date between a.date_debut and coalesce(a.date_fin, a.date_debut) and a.type<>'retard') as absent_aujourdhui
    from app.enseignants e order by e.statut, array_position(string_to_array($2,','), coalesce(e.service,'autre')), e.nom, e.prenom`, [annee, SERVICES_PERSO.join(",")]);
  return peut(ctx.user, "finances.lire") ? rows : rows.map(({ salaire, ...x }) => x);
});

// Absences, retards, congés
const COLS_ABS_PERSO = ["personnel_id", "date_debut", "date_fin", "type", "justifiee", "motif"];
route("GET", "/personnel/absences", async (ctx) => {
  if (!peutVoirPersonnel(ctx.user)) fail(403, "Accès refusé.");
  const du = ctx.query.du || null, au = ctx.query.au || null;
  const p = [du, au]; let w = "($1::date is null or coalesce(a.date_fin, a.date_debut) >= $1::date) and ($2::date is null or a.date_debut <= $2::date)";
  if (ctx.query.personnel_id) { p.push(ctx.query.personnel_id); w += ` and a.personnel_id=$${p.length}`; }
  return q(`select a.*, e.prenom, e.nom, e.service, e.poste, (coalesce(a.date_fin, a.date_debut) - a.date_debut + 1) as jours
    from app.personnel_absences a join app.enseignants e on e.id=a.personnel_id where ${w} order by a.date_debut desc, e.nom`, p);
});
const absValide = (d) => {
  if (d.type && !TYPES_ABS_PERSO.includes(d.type)) fail(400, "Type d'absence invalide.");
  if (d.date_fin && d.date_debut && d.date_fin < d.date_debut) fail(400, "La date de fin est avant la date de début.");
  return d;
};
route("POST", "/personnel/absences", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const d = absValide(pick(ctx.body, COLS_ABS_PERSO));
  requis(d, [["personnel_id", "La personne"], ["date_debut", "La date"]]);
  d.saisi_par = ctx.user.id;
  const r = await one(...insertSql("app.personnel_absences", d));
  await journal(ctx, "creation", "absence_personnel", r.id, { personnel_id: r.personnel_id, type: r.type, date: r.date_debut });
  return r;
});
route("PUT", "/personnel/absences/:id", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const r = await one(...updateSql("app.personnel_absences", ctx.params.id, absValide(pick(ctx.body, COLS_ABS_PERSO))));
  await journal(ctx, "modification", "absence_personnel", r.id, { personnel_id: r.personnel_id, type: r.type });
  return r;
});
route("DELETE", "/personnel/absences/:id", async (ctx) => {
  exige(ctx, "enseignants.ecrire");
  const r = await one("delete from app.personnel_absences where id=$1 returning id, personnel_id, type", [ctx.params.id]);
  await journal(ctx, "suppression", "absence_personnel", Number(ctx.params.id), r);
  return { ok: true };
});

// Salaires du mois : une ligne par membre du personnel en poste (préparée à partir du salaire de la fiche).
const moisValide = (m) => { if (!/^\d{4}-\d{2}$/.test(m || "")) fail(400, "Choisissez le mois."); return `${m}-01`; };
// Cotisations sociales (Sénégal) des salaires non payés : IPRES régime général 5,6 % salarié / 8,4 % employeur jusqu'à 432 000 F,
// régime cadres 2,4 % / 3,6 % de 432 000 à 1 296 000 F, CSS employeur 7 % + accidents du travail (taux de l'école) jusqu'à 63 000 F.
// C'est un choix de l'école (Paramètres, désactivé par défaut) : option désactivée, rien n'est calculé ni retenu.
// Seulement pour le personnel coché « déclaré à l'IPRES / CSS ». La part salarié est retenue sur le net.
const COTIS_ON = "e.declare_ipres and coalesce((select cotisations_auto from app.etablissement where id=1), false)";
const SQL_COTIS = (where) => `update app.salaires s set
    cotisation = case when ${COTIS_ON} then round(least(s.montant + s.primes, 432000) * 0.056
      + case when e.cadre then greatest(0, least(s.montant + s.primes, 1296000) - 432000) * 0.024 else 0 end)::int else 0 end,
    charges = case when ${COTIS_ON} then round(least(s.montant + s.primes, 432000) * 0.084
      + case when e.cadre then greatest(0, least(s.montant + s.primes, 1296000) - 432000) * 0.036 else 0 end
      + least(s.montant + s.primes, 63000) * (7 + coalesce((select taux_at from app.etablissement where id=1), 1)) / 100)::int else 0 end
  from app.enseignants e where e.id = s.personnel_id and s.paye_le is null and ${where}`;
route("GET", "/salaires", async (ctx) => {
  exige(ctx, "finances.lire");
  const m1 = moisValide(ctx.query.mois);
  await q(SQL_COTIS("s.mois = $1::date"), [m1]);
  return q(`select e.id as personnel_id, e.prenom, e.nom, e.service, e.poste, e.contrat, e.telephone, e.salaire as salaire_base, e.statut,
      s.id, s.montant, s.primes, s.retenues, s.cotisation, s.charges, e.declare_ipres, e.cadre, e.ipres_numero, (s.montant + s.primes - s.retenues - s.cotisation) as net, s.paye_le, s.mode, s.depense_id, s.note,
      (select count(*) from app.personnel_absences a where a.personnel_id=e.id and a.type<>'retard' and a.date_debut >= $1::date and a.date_debut < ($1::date + interval '1 month')) as absences,
      (select count(*) from app.personnel_absences a where a.personnel_id=e.id and a.type='retard' and a.date_debut >= $1::date and a.date_debut < ($1::date + interval '1 month')) as retards
    from app.enseignants e left join app.salaires s on s.personnel_id=e.id and s.mois=$1::date
    where e.statut='actif' or s.id is not null
    order by array_position(string_to_array($2,','), coalesce(e.service,'autre')), e.nom, e.prenom`, [m1, SERVICES_PERSO.join(",")]);
});
route("POST", "/salaires/preparer", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const m1 = moisValide(ctx.body.mois);
  const r = await one(`with n as (insert into app.salaires (personnel_id, mois, montant, saisi_par)
      select e.id, $1::date, e.salaire, $2 from app.enseignants e where e.statut='actif' and coalesce(e.salaire,0) > 0
      on conflict (personnel_id, mois) do nothing returning 1) select count(*) as n from n`, [m1, ctx.user.id]);
  return r;
});
const COLS_SAL = ["montant", "primes", "retenues", "note"];
route("POST", "/salaires", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const d = pick(ctx.body, COLS_SAL);
  d.personnel_id = Number(ctx.body.personnel_id) || fail(400, "La personne est obligatoire.");
  d.mois = moisValide(ctx.body.mois);
  d.saisi_par = ctx.user.id;
  return one(...insertSql("app.salaires", d));
});
route("PUT", "/salaires/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const av = await one("select * from app.salaires where id=$1", [ctx.params.id]);
  if (!av) fail(404, "Salaire introuvable.");
  if (av.paye_le) fail(400, "Ce salaire est déjà payé : annulez d'abord le paiement pour le modifier.");
  const d = pick(ctx.body, COLS_SAL);
  for (const k of ["montant", "primes", "retenues"]) if (k in d) d[k] = Math.max(0, Math.round(Number(d[k]) || 0));
  return one(...updateSql("app.salaires", ctx.params.id, d));
});
route("DELETE", "/salaires/:id", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const av = await one("select paye_le from app.salaires where id=$1", [ctx.params.id]);
  if (av?.paye_le) fail(400, "Ce salaire est déjà payé : annulez d'abord le paiement.");
  await q("delete from app.salaires where id=$1", [ctx.params.id]);
  return { ok: true };
});
// Payer : le salaire net est enregistré dans les dépenses (catégorie Salaires).
route("POST", "/salaires/:id/payer", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  await q(SQL_COTIS("s.id = $1"), [ctx.params.id]);
  const s = await one(`select s.*, (s.montant + s.primes - s.retenues - s.cotisation) as net, e.prenom, e.nom, e.service from app.salaires s join app.enseignants e on e.id=s.personnel_id where s.id=$1`, [ctx.params.id]);
  if (!s) fail(404, "Salaire introuvable.");
  if (s.paye_le) fail(400, "Ce salaire est déjà payé.");
  if (!(Number(s.net) > 0)) fail(400, "Le montant à payer est nul.");
  const mode = MODES.includes(ctx.body.mode) ? ctx.body.mode : "especes";
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(ctx.body.date || "") ? ctx.body.date : new Date().toISOString().slice(0, 10);
  const annee = await anneeCourante();
  const nom = `${s.prenom} ${s.nom}`;
  const [[dep]] = await tx([
    // Personnel de la cantine : salaire compté dans les dépenses de la cantine, pas de l'école.
    [`insert into app.depenses (annee_id, date_depense, categorie, libelle, montant, mode, beneficiaire, note, saisi_par, activite) values ($1,$2,'salaires',$3,$4,$5,$6,$7,$8,$9) returning id`,
      [annee, jour, `Salaire ${moisG(s.mois)} — ${nom}`, s.net, mode, nom, s.primes || s.retenues ? `Base ${s.montant} F, primes ${s.primes} F, retenues ${s.retenues} F` : null, ctx.user.id, s.service === "cantine" ? "cantine" : "ecole"]],
  ]);
  const r = await one("update app.salaires set paye_le=$2, mode=$3, depense_id=$4 where id=$1 returning *", [s.id, jour, mode, dep.id]);
  await journal(ctx, "paiement", "salaire", s.id, { nom, mois: s.mois, montant: s.net });
  return r;
});
route("POST", "/salaires/:id/annuler", async (ctx) => {
  exige(ctx, "depenses.ecrire");
  const s = await one(`select s.*, (s.montant + s.primes - s.retenues - s.cotisation) as net, e.prenom, e.nom, e.service from app.salaires s join app.enseignants e on e.id=s.personnel_id where s.id=$1`, [ctx.params.id]);
  if (!s?.paye_le) fail(400, "Ce salaire n'est pas payé.");
  await tx([
    ["delete from app.depenses where id=$1", [s.depense_id]],
    ["update app.salaires set paye_le=null, mode=null, depense_id=null where id=$1", [s.id]],
  ]);
  await journal(ctx, "annulation", "salaire", s.id, { nom: `${s.prenom} ${s.nom}`, mois: s.mois, montant: s.net, motif: ctx.body.motif });
  return { ok: true };
});


// ── Structure des matières : Activité — Domaine (Ressources / Compétences) — Matière ──
const ACTIVITES = {
  "Langue et communication": ["Lecture", "Grammaire", "Conjugaison", "Orthographe", "Vocabulaire", "Production d'écrits", "Communication orale", "Écriture", "Poésie / récitation", "Langage", "Graphisme / Écriture"],
  "Mathématiques": ["Mathématiques"],
  "Découverte du monde": ["Histoire", "Géographie", "Initiation scientifique et technologique"],
  "EDD": ["Vivre ensemble", "Vivre dans son milieu", "Éducation religieuse", "Éducation aux valeurs"],
};
const sansAccent = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const activiteDe = (nom) => {
  for (const [a, l] of Object.entries(ACTIVITES)) if (l.some((x) => sansAccent(x) === sansAccent(nom))) return a;
  return nom;
};
// Détails d'une matière d'après les libellés de l'emploi du temps (« Activités numériques – 45 min » → « Activités numériques »).
const detailsEmploi = (nom, libelles) => {
  const vus = new Map();
  let liste = libelles;
  if (typeof liste === "string") { try { liste = JSON.parse(liste); } catch { liste = []; } }
  (Array.isArray(liste) ? liste : []).forEach((l) => {
    let x = String(l).replace(/\s*[–—-]\s*\d+\s*(min|h)\b.*$/i, "").trim();
    x = x.replace(new RegExp(`^${nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[–—-]\\s*`, "i"), "").trim();
    x.split(/\s*\/\s*/).forEach((y) => {
      y = y.replace(/^Lecture\s*[–—-]\s*/i, "Lecture – ").trim();
      if (!y) return;
      y = y.charAt(0).toUpperCase() + y.slice(1);
      const k = sansAccent(y).replace(/s\b/g, "");
      if (!vus.has(k)) vus.set(k, y);
    });
  });
  const l = [...vus.values()].sort((a, b) => a.localeCompare(b, "fr"));
  return l.length > 1 ? l : [nom];
};
// Catalogue des évaluations de l'école (même liste que src/lib/rubriques.js).
// Comme au CSJB : les grandes activités se notent directement sur « Activité — Ressources » ou « Activité — Compétences ».
const RUBRIQUES = [
  { activite: "Mathématiques", domaines: true },
  { activite: "Langue et communication", domaines: true },
  { activite: "Découverte du monde", domaines: true },
  { activite: "EDD", domaines: true },
  { activite: "Anglais" },
  { activite: "Récitation / chant" },
  { activite: "Informatique" },
  { activite: "Arts plastiques" },
];
// Trouve ou crée dans la classe la matière d'une rubrique : « Activité — Ressources », « Activité — Compétences » ou « Activité ».
const matiereRubrique = async (classe_id, r) => {
  const i = RUBRIQUES.findIndex((x) => x.activite === r?.activite);
  if (i < 0) fail(400, "Matière inconnue.");
  const cat = RUBRIQUES[i];
  let nom = cat.activite, ordre = (i + 1) * 100;
  if (cat.domaines) {
    if (r.domaine === "ressources") nom += " — Ressources";
    else if (r.domaine === "competences") { nom += " — Compétences"; ordre += 50; }
    else fail(400, "Choisissez Ressources ou Compétences.");
  }
  const ex = await one("select id from app.matieres where classe_id=$1 and lower(nom)=lower($2)", [classe_id, nom]);
  if (ex) { await q("update app.matieres set ordre=$2 where id=$1", [ex.id, ordre]); return ex.id; }
  const c = await one("select titulaire_id from app.classes where id=$1", [classe_id]);
  const n = await one(`insert into app.matieres (classe_id, nom, coefficient, bareme, ordre, enseignant_id) values ($1,$2,1,10,$3,$4) returning id`,
    [classe_id, nom, ordre, c?.titulaire_id || null]);
  return n.id;
};

// ── Matières ──
route("GET", "/classes/:id/matieres", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await verifierClasse(ctx, ctx.params.id);
  const rows = await q(`select m.*, e.prenom || ' ' || e.nom as enseignant,
      (select count(*)::int from app.emploi_temps t where t.matiere_id=m.id) as creneaux,
      (select json_agg(distinct t.libelle) from app.emploi_temps t where t.matiere_id=m.id and t.libelle is not null)::text as libelles
    from app.matieres m left join app.enseignants e on e.id=m.enseignant_id
    where m.classe_id=$1 order by m.ordre, m.nom`, [ctx.params.id]);
  return rows.map(({ libelles, ...m }) => { const a = activiteDe(m.nom); return { ...m, activite: a, domaines: a in ACTIVITES, details: detailsEmploi(m.nom, libelles) }; });
});
// Barème d'une matière : la note maximale (10, 20, ou le total de points d'un domaine, ex. 40, 60, 24…).
const baremeMatiere = (d) => {
  if (d.bareme === undefined || d.bareme === null || d.bareme === "") { delete d.bareme; return; }
  const b = Number(d.bareme);
  if (!Number.isInteger(b) || b < 1 || b > 200) fail(400, "Le barème d'une matière doit être un nombre entier entre 1 et 200.");
  d.bareme = b;
};
route("POST", "/matieres", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const d = pick(ctx.body, ["classe_id", "nom", "coefficient", "bareme", "ordre", "enseignant_id"]);
  requis(d, [["classe_id", "La classe"], ["nom", "Le nom de la matière"]]);
  baremeMatiere(d);
  return one(...insertSql("app.matieres", d));
});
route("PUT", "/matieres/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const d = pick(ctx.body, ["nom", "coefficient", "bareme", "ordre", "enseignant_id"]);
  baremeMatiere(d);
  return one(...updateSql("app.matieres", ctx.params.id, d));
});
route("DELETE", "/matieres/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const n = await one("select count(*) as n from app.evaluations where matiere_id=$1", [ctx.params.id]);
  if (n.n > 0) fail(400, `Impossible : ${n.n} évaluation(s) existent pour cette matière.`);
  await q("delete from app.matieres where id=$1", [ctx.params.id]);
  return { ok: true };
});

// ── Évaluations & notes ──
const verifierEvaluation = async (ctx, id) => {
  if (!(await classesAutorisees(ctx))) return;
  const ev = await one("select classe_id from app.evaluations where id=$1", [id]);
  if (ev) await verifierClasse(ctx, ev.classe_id);
};
const verifierAbsence = async (ctx, id) => {
  if (!(await classesAutorisees(ctx))) return;
  const a = await one("select i.classe_id from app.absences a join app.inscriptions i on i.id=a.inscription_id where a.id=$1", [id]);
  if (a) await verifierClasse(ctx, a.classe_id);
};
route("GET", "/evaluations", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  const { classe_id, trimestre } = ctx.query;
  requis(ctx.query, [["classe_id", "La classe"]]);
  const p = [classe_id]; let w = "ev.classe_id=$1";
  if (trimestre) { p.push(trimestre); w += " and ev.trimestre=$2"; }
  return q(`select ev.*, m.nom as matiere, m.ordre as matiere_ordre,
      (select count(*) from app.notes n where n.evaluation_id=ev.id and (n.note is not null or n.absent)) as saisies,
      (select round(avg(n.note), 2) from app.notes n where n.evaluation_id=ev.id and n.note is not null) as moyenne,
      (select count(*) from app.inscriptions i where i.classe_id=ev.classe_id and i.statut='active') as effectif
    from app.evaluations ev join app.matieres m on m.id=ev.matiere_id where ${w}
    order by ev.trimestre, m.ordre, ev.date_eval, ev.id`, p);
});
route("POST", "/evaluations", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  const d = pick(ctx.body, ["classe_id", "matiere_id", "trimestre", "type", "libelle", "date_eval", "bareme"]);
  if (ctx.body.rubrique && d.classe_id) d.matiere_id = await matiereRubrique(d.classe_id, ctx.body.rubrique);
  requis(d, [["classe_id", "La classe"], ["matiere_id", "La matière"], ["trimestre", "Le trimestre"]]);
  if (!d.bareme) d.bareme = (await one("select bareme from app.matieres where id=$1", [d.matiere_id])).bareme;
  d.created_by = ctx.user.id;
  const r = await one(...insertSql("app.evaluations", d));
  await journal(ctx, "creation", "evaluation", r.id, { type: r.type, trimestre: r.trimestre });
  return r;
});
route("PUT", "/evaluations/:id", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await verifierEvaluation(ctx, ctx.params.id);
  const d = pick(ctx.body, ["matiere_id", "trimestre", "type", "libelle", "date_eval", "bareme"]);
  if (ctx.body.rubrique) {
    const ev = await one("select classe_id from app.evaluations where id=$1", [ctx.params.id]);
    if (ev) d.matiere_id = await matiereRubrique(ev.classe_id, ctx.body.rubrique);
  }
  return one(...updateSql("app.evaluations", ctx.params.id, d));
});
route("DELETE", "/evaluations/:id", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await verifierEvaluation(ctx, ctx.params.id);
  const ev = await one("select e.libelle, c.nom as classe from app.evaluations e left join app.classes c on c.id=e.classe_id where e.id=$1", [ctx.params.id]).catch(() => null);
  await q("delete from app.evaluations where id=$1", [ctx.params.id]);
  await journal(ctx, "suppression", "evaluation", Number(ctx.params.id), ev ? { libelle: `${ev.libelle}${ev.classe ? " (" + ev.classe + ")" : ""}` } : null);
  return { ok: true };
});
route("GET", "/evaluations/:id/notes", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await verifierEvaluation(ctx, ctx.params.id);
  const [[ev], rows] = await tx([
    [`select ev.*, m.nom as matiere, c.nom as classe from app.evaluations ev join app.matieres m on m.id=ev.matiere_id join app.classes c on c.id=ev.classe_id where ev.id=$1`, [ctx.params.id]],
    [`select i.id as inscription_id, e.id as eleve_id, e.matricule, e.nom, e.prenom, e.sexe, n.note, coalesce(n.absent,false) as absent
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id
      left join app.notes n on n.inscription_id=i.id and n.evaluation_id=$1
      where i.classe_id=(select classe_id from app.evaluations where id=$1) and i.statut='active' order by e.nom, e.prenom`, [ctx.params.id]],
  ]);
  if (!ev) fail(404, "Évaluation introuvable.");
  return { evaluation: ev, notes: rows };
});
route("PUT", "/evaluations/:id/notes", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await verifierEvaluation(ctx, ctx.params.id);
  const ev = await one("select bareme from app.evaluations where id=$1", [ctx.params.id]);
  if (!ev) fail(404, "Évaluation introuvable.");
  const list = (ctx.body.notes || []).map((n) => {
    const note = n.note === "" || n.note == null ? null : Number(String(n.note).replace(",", "."));
    if (note != null && (isNaN(note) || note < 0 || note > ev.bareme)) fail(400, `Note invalide (${n.note}) : elle doit être entre 0 et ${ev.bareme}.`);
    return [`insert into app.notes (evaluation_id, inscription_id, note, absent, updated_at) values ($1,$2,$3,$4,now())
      on conflict (evaluation_id, inscription_id) do update set note=excluded.note, absent=excluded.absent, updated_at=now()`,
      [ctx.params.id, n.inscription_id, note, !!n.absent]];
  });
  if (list.length) await tx(list);
  await journal(ctx, "saisie_notes", "evaluation", Number(ctx.params.id), { nombre: list.length });
  return { ok: true, nombre: list.length };
});

// ── Bulletins ──
// École Saint Jean Baptiste : 3 trimestres (une composition par trimestre), même calcul que le Centre. Chaque matière (domaine) est notée « sur » son barème ;
// moyenne d'une composition = total des points ÷ total des SUR × barème de la classe (pas de coefficient).
const COMPOSITIONS = { 1: [10, 11, 12], 2: [1, 2, 3], 3: [4, 5, 6] };
const NB_COMPOS = 3;
const mention = (m, b) => {
  const x = (m / b) * 20;
  return x >= 16 ? "Excellent travail" : x >= 14 ? "Très bien" : x >= 12 ? "Bien" : x >= 10 ? "Assez bien" : x >= 8 ? "Passable, peut mieux faire" : "Insuffisant, doit redoubler d'efforts";
};
const classer = (liste, cle, rangCle) => {
  const ok = liste.filter((r) => r[cle] != null).sort((a, b) => b[cle] - a[cle]);
  ok.forEach((r, i) => { r[rangCle] = i > 0 && Math.abs(r[cle] - ok[i - 1][cle]) < 1e-9 ? ok[i - 1][rangCle] : i + 1; });
  return ok;
};
route("GET", "/bulletins", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  requis(ctx.query, [["classe_id", "La classe"]]);
  return calculerBulletins(ctx.query.classe_id, Number(ctx.query.trimestre) || 1);
});
const calculerBulletins = async (classe_id, tri) => {
  tri = Math.min(Math.max(Number(tri) || 1, 1), NB_COMPOS);
  const [[classe], matieres, eleves, notes, apps, abs] = await tx([
    [`select c.*, a.libelle as annee, a.debut, a.fin, t.prenom || ' ' || t.nom as titulaire from app.classes c join app.annees a on a.id=c.annee_id left join app.enseignants t on t.id=c.titulaire_id where c.id=$1`, [classe_id]],
    [`select m.*, e.prenom || ' ' || e.nom as enseignant from app.matieres m left join app.enseignants e on e.id=m.enseignant_id
      where m.classe_id=$1 and exists (select 1 from app.evaluations ev where ev.matiere_id=m.id) order by m.ordre, m.nom`, [classe_id]],
    [`select i.id as inscription_id, e.id as eleve_id, e.matricule, e.nom, e.prenom, e.sexe, e.date_naissance, e.lieu_naissance,
        coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id where i.classe_id=$1 and i.statut='active' order by e.nom, e.prenom`, [classe_id]],
    [`select ev.matiere_id, ev.type, ev.bareme, ev.trimestre, n.inscription_id, n.note from app.notes n join app.evaluations ev on ev.id=n.evaluation_id
      where ev.classe_id=$1 and ev.trimestre<=$2 and n.note is not null`, [classe_id, tri]],
    [`select ap.* from app.appreciations ap join app.inscriptions i on i.id=ap.inscription_id where i.classe_id=$1 and ap.trimestre=$2`, [classe_id, tri]],
    [`select ab.inscription_id, count(*) filter (where ab.type='absence') as absences, count(*) filter (where ab.type='absence' and ab.justifiee) as justifiees, count(*) filter (where ab.type='retard') as retards
      from app.absences ab join app.inscriptions i on i.id=ab.inscription_id
      where i.classe_id=$1 and extract(month from ab.date_absence) = any($2::int[]) group by 1`, [classe_id, `{${COMPOSITIONS[tri].join(",")}}`]],
  ]);
  if (!classe) fail(404, "Classe introuvable.");
  const B = classe.bareme;
  // Note d'un élève dans une matière pour une composition, ramenée au « sur » de la matière.
  // Les compositions priment ; à défaut, la moyenne des devoirs.
  const noteDe = (el, m, c) => {
    const ns = notes.filter((n) => n.inscription_id === el.inscription_id && n.matiere_id === m.id && n.trimestre === c);
    const compos = ns.filter((n) => n.type === "composition");
    const liste = compos.length ? compos : ns;
    if (!liste.length) return null;
    return liste.reduce((t, n) => t + (Number(n.note) / n.bareme) * m.bareme, 0) / liste.length;
  };
  // Bulletin regroupé : une ligne par « Activité — Domaine » (ex. Mathématiques — Ressources sur 40) qui additionne
  // les notes de ses ressources / compétences. Le « sur » de la ligne = somme des « sur » des éléments évalués dans la classe.
  const groupes = [];
  matieres.forEach((m) => {
    const p = m.nom.split(/\s+—\s+/);
    const cle = p.length >= 3 ? p.slice(0, 2).join(" — ") : m.nom;
    let g = groupes.find((x) => x.nom === cle);
    if (!g) { g = { id: m.id, nom: cle, mats: [], enseignant: m.enseignant }; groupes.push(g); }
    g.mats.push(m);
  });
  const evalues = {};
  for (let c = 1; c <= NB_COMPOS; c++) evalues[c] = new Set(notes.filter((n) => n.trimestre === c).map((n) => n.matiere_id));
  const surGroupe = (g, c) => g.mats.filter((m) => evalues[c].has(m.id)).reduce((t, m) => t + m.bareme, 0) || null;
  const noteGroupe = (el, g, c) => {
    const vs = g.mats.filter((m) => evalues[c].has(m.id)).map((m) => noteDe(el, m, c));
    return vs.some((v) => v != null) ? vs.reduce((t, v) => t + (v || 0), 0) : null;
  };
  const surCour = groupes.map((g) => surGroupe(g, tri) || Math.max(0, ...Array.from({ length: tri }, (_, i) => surGroupe(g, i + 1) || 0)) || g.mats.reduce((t, m) => t + m.bareme, 0));
  const res = eleves.map((el) => {
    const compos = [];
    for (let c = 1; c <= NB_COMPOS; c++) {
      let total = 0, sur = 0;
      const ns = groupes.map((g) => { const v = c <= tri ? noteGroupe(el, g, c) : null; if (v != null) { total += v; sur += surGroupe(g, c); } return v; });
      compos.push({ composition: c, notes: ns, total: sur ? total : null, sur: sur || null, moyenne: sur ? (total / sur) * B : null });
    }
    const cur = compos[tri - 1];
    const lignes = groupes.map((g, k) => ({ matiere_id: g.id, matiere: g.nom, bareme: surCour[k], coefficient: 1,
      moyenne: cur.notes[k], notes: compos.map((x) => x.notes[k]), enseignant: g.enseignant }));
    const faites = compos.filter((x) => x.composition <= tri && x.moyenne != null);
    const ap = apps.find((a) => a.inscription_id === el.inscription_id);
    const ab = abs.find((a) => a.inscription_id === el.inscription_id);
    return { ...el, lignes, compos: compos.map(({ notes, ...x }) => x), total: cur.total, sur: cur.sur, moyenne: cur.moyenne,
      moyenne_generale: faites.length ? faites.reduce((t, x) => t + x.moyenne, 0) / faites.length : null,
      observation: ap?.observation || null, decision: ap?.decision || null,
      absences: ab?.absences || 0, absences_justifiees: ab?.justifiees || 0, retards: ab?.retards || 0 };
  });
  // Rang à chaque composition et sur la moyenne générale
  for (let c = 1; c <= NB_COMPOS; c++) {
    const tmp = res.map((r) => ({ r, m: r.compos[c - 1].moyenne }));
    classer(tmp, "m", "rang").forEach((x) => { x.r.compos[c - 1].rang = x.rang; });
  }
  const classes = classer(res, "moyenne", "rang");
  classes.forEach((r) => { r.mention = mention(r.moyenne, B); });
  classer(res, "moyenne_generale", "rang_general");
  const moys = classes.map((r) => r.moyenne);
  const parMatiere = groupes.map((m, k) => { const v = res.map((r) => r.lignes[k].moyenne).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  return {
    classe, trimestre: tri, nb_compositions: NB_COMPOS, matieres: groupes.map((g, k) => ({ id: g.id, nom: g.nom, bareme: surCour[k], coefficient: 1 })), eleves: res,
    stats: { effectif: res.length, classes: classes.length, moyenne: moys.length ? moys.reduce((a, b) => a + b, 0) / moys.length : null,
      max: moys.length ? Math.max(...moys) : null, min: moys.length ? Math.min(...moys) : null,
      admis: moys.filter((m) => m >= B / 2).length, par_matiere: parMatiere,
      sur_total: surCour.reduce((t, x) => t + x, 0) },
  };
};
// Texte court d'une saisie (espaces resserrés, longueur limitée).
const texteImport = (x, n = 80) => String(x ?? "").replace(/\s+/g, " ").replace(/—/g, "-").trim().slice(0, n);
// ── Import des notes d'un ancien logiciel (relevé Excel / CSV lu et vérifié à l'écran) ──
// Une évaluation par matière (« Reprise de l'ancien logiciel », du type et de la période choisis), puis les notes.
// Réimporter le même relevé met à jour ses propres notes (après confirmation si elles changent), sans doublon ; les autres évaluations
// ne sont jamais touchées, et une appréciation déjà écrite est gardée. Rien n'est écrit si une note est invalide.
route("POST", "/notes/import", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  const b = ctx.body || {};
  requis(b, [["classe_id", "La classe"], ["trimestre", "La période"]]);
  const classe_id = Number(b.classe_id);
  await verifierClasse(ctx, classe_id);
  const classe = await one("select id, nom, titulaire_id, bareme from app.classes where id=$1", [classe_id]);
  if (!classe) fail(404, "Classe introuvable.");
  const tri = Number(b.trimestre);
  if (!Number.isInteger(tri) || tri < 1 || tri > NB_COMPOS) fail(400, "Période invalide.");
  const type = b.type === "devoir" ? "devoir" : "composition";
  const bareme = Number(b.bareme);
  if (!Number.isInteger(bareme) || bareme < 1 || bareme > 100) fail(400, "« Notes sur » doit être un nombre entier entre 1 et 100.");
  const libelle = texteImport(b.libelle, 60) || "Reprise de l'ancien logiciel";
  const mats = (Array.isArray(b.matieres) ? b.matieres : []).filter((m) => m && (m.matiere_id || texteImport(m.nouvelle, 120)));
  if (!mats.length) fail(400, "Choisissez au moins une matière à importer.");
  if (mats.some((m) => !m.matiere_id) && !peut(ctx.user, "classes.ecrire")) fail(403, "Créer une matière demande le droit de modifier les classes : choisissez une matière existante.");
  const existantes = await q("select id, nom from app.matieres where classe_id=$1", [classe_id]);
  for (const m of mats) {
    if (m.matiere_id) {
      if (!existantes.some((x) => x.id === Number(m.matiere_id))) fail(400, "Une matière choisie n'appartient pas à cette classe.");
    }
  }
  const inscrits = new Set((await q("select id from app.inscriptions where classe_id=$1 and statut='active'", [classe_id])).map((r) => r.id));
  const lignes = (Array.isArray(b.lignes) ? b.lignes : []).filter((l) => l && inscrits.has(Number(l.inscription_id)));
  if (!lignes.length) fail(400, "Aucun élève de la classe reconnu dans le relevé.");
  const erreurs = [];
  const parMat = new Map(mats.map((m) => [String(m.cle), []]));
  const deja = new Set();
  for (const l of lignes) {
    const id = Number(l.inscription_id);
    if (deja.has(id)) { erreurs.push(`un élève apparaît deux fois (ligne ${l.ligne || "?"})`); continue; }
    deja.add(id);
    for (const m of mats) {
      const v = l.notes?.[m.cle];
      if (v === undefined || v === null || v === "") continue;
      if (v === "abs") { parMat.get(String(m.cle)).push({ inscription_id: id, note: null, absent: true }); continue; }
      const x = Number(String(v).replace(",", "."));
      if (!isFinite(x) || x < 0 || x > bareme) { erreurs.push(`ligne ${l.ligne || "?"}, ${texteImport(m.cle, 40)} : ${texteImport(v, 12)} n'est pas une note sur ${bareme}`); continue; }
      parMat.get(String(m.cle)).push({ inscription_id: id, note: Math.round(x * 100) / 100, absent: false });
    }
  }
  if (erreurs.length) fail(400, `${erreurs.length} note(s) à corriger : ${erreurs.slice(0, 5).join(" ; ")}${erreurs.length > 5 ? "…" : ""}`, { erreurs });
  const nbNotes = [...parMat.values()].reduce((t, l) => t + l.length, 0);
  const apps = lignes.filter((l) => texteImport(l.observation, 500) || texteImport(l.decision, 80));
  // Notes déjà importées par une reprise précédente (même classe, période, type, barème) qui changeraient : jamais remplacées sans confirmation.
  const evsAvant = await q("select id, matiere_id from app.evaluations where classe_id=$1 and trimestre=$2 and type=$3 and libelle=$4 and bareme=$5", [classe_id, tri, type, libelle, bareme]);
  let remplacees = 0;
  if (evsAvant.length) {
    const avant = await q("select evaluation_id, inscription_id, note, absent from app.notes where evaluation_id = any($1::int[]) and (note is not null or absent)", [`{${evsAvant.map((e) => e.id).join(",")}}`]);
    const parEv = new Map(evsAvant.map((e) => [e.matiere_id, e.id]));
    const cle = (ev, i) => `${ev}|${i}`;
    const ex = new Map(avant.map((n) => [cle(n.evaluation_id, n.inscription_id), n]));
    for (const m of mats) {
      const mid = m.matiere_id ? Number(m.matiere_id) : existantes.find((x) => x.nom.toLowerCase() === texteImport(m.nouvelle, 120).toLowerCase())?.id;
      const ev = mid && parEv.get(mid);
      if (!ev) continue;
      for (const n of parMat.get(String(m.cle))) {
        const a = ex.get(cle(ev, n.inscription_id));
        if (a && (!!a.absent !== n.absent || (a.note == null ? null : Number(a.note)) !== n.note)) remplacees++;
      }
    }
  }
  if (b.verifier) return { notes: nbNotes, eleves: lignes.length, appreciations: apps.length, remplacees };
  if (remplacees && !b.remplacer) fail(409, `${remplacees} note(s) déjà importée(s) pour cette période seraient remplacées : confirmez pour les remplacer.`, { remplacees });
  // Matières à créer (même « sur » que le relevé), puis évaluations, puis notes : le tout d'un seul coup.
  const nouvelles = mats.filter((m) => !m.matiere_id).map((m) => texteImport(m.nouvelle, 120));
  const idMat = new Map(mats.filter((m) => m.matiere_id).map((m) => [String(m.cle), Number(m.matiere_id)]));
  if (nouvelles.length) {
    const r = await q(`with x as (select n, ord from jsonb_array_elements_text($2::jsonb) with ordinality as t(n, ord)),
        base as (select coalesce(max(ordre), 0) as o from app.matieres where classe_id=$1)
      insert into app.matieres (classe_id, nom, coefficient, bareme, ordre, enseignant_id)
      select $1, x.n, 1, $3, base.o + x.ord * 10, $4 from x, base
      where not exists (select 1 from app.matieres m where m.classe_id = $1 and lower(m.nom) = lower(x.n))`, [classe_id, JSON.stringify([...new Set(nouvelles)]), bareme, classe.titulaire_id]);
    void r;
    const toutes = await q("select id, nom from app.matieres where classe_id=$1", [classe_id]);
    for (const m of mats.filter((x) => !x.matiere_id)) {
      const t = toutes.find((x) => x.nom.toLowerCase() === texteImport(m.nouvelle, 120).toLowerCase());
      if (t) idMat.set(String(m.cle), t.id);
    }
  }
  const evals = [];
  for (const m of mats) {
    const mid = idMat.get(String(m.cle));
    if (!mid || !parMat.get(String(m.cle)).length) continue;
    let ev = await one("select id from app.evaluations where classe_id=$1 and matiere_id=$2 and trimestre=$3 and type=$4 and libelle=$5 and bareme=$6 order by id limit 1", [classe_id, mid, tri, type, libelle, bareme]);
    if (!ev) ev = await one("insert into app.evaluations (classe_id, matiere_id, trimestre, type, libelle, bareme, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id", [classe_id, mid, tri, type, libelle, bareme, ctx.user.id]);
    evals.push([`insert into app.notes (evaluation_id, inscription_id, note, absent, updated_at)
        select $1, x.inscription_id, x.note, x.absent, now() from jsonb_to_recordset($2::jsonb) as x(inscription_id int, note numeric, absent boolean)
        on conflict (evaluation_id, inscription_id) do update set note=excluded.note, absent=excluded.absent, updated_at=now()`, [ev.id, JSON.stringify(parMat.get(String(m.cle)))]]);
  }
  if (apps.length) evals.push([`insert into app.appreciations (inscription_id, trimestre, observation, decision)
      select x.i, $2, nullif(x.o, ''), nullif(x.d, '') from jsonb_to_recordset($1::jsonb) as x(i int, o text, d text)
      on conflict (inscription_id, trimestre) do update set observation=coalesce(app.appreciations.observation, excluded.observation), decision=coalesce(app.appreciations.decision, excluded.decision)`,
    [JSON.stringify(apps.map((l) => ({ i: Number(l.inscription_id), o: texteImport(l.observation, 500), d: texteImport(l.decision, 80) }))), tri]]);
  if (evals.length) await tx(evals);
  await journal(ctx, "import_notes", "classe", classe_id, { classe: classe.nom, trimestre: tri, notes: nbNotes, matieres: evals.length - (apps.length ? 1 : 0) });
  return { ok: true, notes: nbNotes, eleves: lignes.length, matieres: mats.length, appreciations: apps.length };
});

route("PUT", "/appreciations", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  const { inscription_id, trimestre, observation, decision } = ctx.body;
  requis(ctx.body, [["inscription_id", "L'élève"], ["trimestre", "Le trimestre"]]);
  await q(`insert into app.appreciations (inscription_id, trimestre, observation, decision) values ($1,$2,$3,$4)
    on conflict (inscription_id, trimestre) do update set observation=excluded.observation, decision=excluded.decision`,
    [inscription_id, trimestre, observation || null, decision || null]);
  return { ok: true };
});

// ── Absences ──
route("GET", "/appel", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  requis(ctx.query, [["classe_id", "La classe"]]);
  const jour = ctx.query.date || new Date().toISOString().slice(0, 10);
  const rows = await q(`select i.id as inscription_id, e.id as eleve_id, e.matricule, e.nom, e.prenom, e.sexe,
      coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone,
      (select json_agg(json_build_object('id', a.id, 'type', a.type, 'moment', a.moment, 'justifiee', a.justifiee, 'motif', a.motif)) from app.absences a where a.inscription_id=i.id and a.date_absence=$2) as marques
    from app.inscriptions i join app.eleves e on e.id=i.eleve_id where i.classe_id=$1 and i.statut='active' order by e.nom, e.prenom`, [ctx.query.classe_id, jour]);
  return { date: jour, rows };
});
route("PUT", "/appel", async (ctx) => {
  exige(ctx, "absences.ecrire");
  const { classe_id, date: jour, items } = ctx.body;
  requis(ctx.body, [["classe_id", "La classe"], ["date", "La date"]]);
  const list = [[`delete from app.absences a using app.inscriptions i where a.inscription_id=i.id and i.classe_id=$1 and a.date_absence=$2`, [classe_id, jour]]];
  (items || []).filter((it) => it.statut === "absent" || it.statut === "retard").forEach((it) => list.push([
    `insert into app.absences (inscription_id, date_absence, moment, type, justifiee, motif, saisi_par) values ($1,$2,$3,$4,$5,$6,$7)`,
    [it.inscription_id, jour, it.moment || "journee", it.statut === "retard" ? "retard" : "absence", !!it.justifiee, it.motif || null, ctx.user.id]]));
  await tx(list);
  await journal(ctx, "appel", "classe", Number(classe_id), { date: jour, absents: list.length - 1 });
  return { ok: true, marques: list.length - 1 };
});
route("GET", "/absences", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const { du, au, classe_id, eleve_id } = ctx.query;
  const p = [annee]; const w = ["i.annee_id=$1"];
  if (du) { p.push(du); w.push(`a.date_absence >= $${p.length}`); }
  if (au) { p.push(au); w.push(`a.date_absence <= $${p.length}`); }
  if (classe_id) { p.push(classe_id); w.push(`i.classe_id=$${p.length}`); }
  if (eleve_id) { p.push(eleve_id); w.push(`i.eleve_id=$${p.length}`); }
  const okCl = await classesAutorisees(ctx);
  if (okCl) { p.push(`{${okCl.join(",") || 0}}`); w.push(`i.classe_id = any($${p.length}::int[])`); }
  const base = `from app.absences a join app.inscriptions i on i.id=a.inscription_id join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id where ${w.join(" and ")}`;
  const [rows, parEleve, [tot]] = await tx([
    [`select a.*, e.id as eleve_id, e.nom, e.prenom, e.sexe, e.matricule, c.nom as classe, c.cycle ${base} order by a.date_absence desc, e.nom limit 500`, p],
    [`select e.id as eleve_id, e.nom, e.prenom, e.sexe, c.nom as classe, c.cycle, count(*) filter (where a.type='absence') as absences,
        count(*) filter (where a.type='absence' and not a.justifiee) as non_justifiees, count(*) filter (where a.type='retard') as retards,
        coalesce(e.mere_telephone, e.pere_telephone, e.tuteur_telephone) as telephone
      ${base} group by e.id, c.nom, c.cycle order by 7 desc, 6 desc limit 30`, p],
    [`select count(*) filter (where a.type='absence') as absences, count(*) filter (where a.type='absence' and not a.justifiee) as non_justifiees, count(*) filter (where a.type='retard') as retards ${base}`, p],
  ]);
  return { rows, par_eleve: parEleve, ...tot };
});
route("PUT", "/absences/:id", async (ctx) => {
  exige(ctx, "absences.ecrire");
  await verifierAbsence(ctx, ctx.params.id);
  return one(...updateSql("app.absences", ctx.params.id, pick(ctx.body, ["justifiee", "motif", "moment"])));
});
route("DELETE", "/absences/:id", async (ctx) => {
  exige(ctx, "absences.ecrire");
  await verifierAbsence(ctx, ctx.params.id);
  await q("delete from app.absences where id=$1", [ctx.params.id]);
  return { ok: true };
});

// ── Emploi du temps ──
route("GET", "/emploi", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  const annee = await anneeCourante(ctx.query.annee_id);
  const p = [annee]; let w = "c.annee_id=$1";
  if (ctx.query.classe_id) { p.push(ctx.query.classe_id); w += ` and t.classe_id=$${p.length}`; }
  const okCl = await classesAutorisees(ctx);
  if (okCl) { p.push(`{${okCl.join(",") || 0}}`); w += ` and t.classe_id = any($${p.length}::int[])`; }
  if (ctx.query.enseignant_id) { p.push(ctx.query.enseignant_id); w += ` and t.enseignant_id=$${p.length}`; }
  return q(`select t.id, t.classe_id, t.jour, to_char(t.heure_debut,'HH24:MI') as heure_debut, to_char(t.heure_fin,'HH24:MI') as heure_fin,
      t.matiere_id, t.libelle, t.enseignant_id, t.salle, m.nom as matiere, c.nom as classe, e.prenom || ' ' || e.nom as enseignant
    from app.emploi_temps t join app.classes c on c.id=t.classe_id left join app.matieres m on m.id=t.matiere_id left join app.enseignants e on e.id=t.enseignant_id
    where ${w} order by t.jour, t.heure_debut, t.id`, p);
});
// Import des emplois du temps officiels : remplace matières (sans évaluation) et créneaux des classes concernées.
route("POST", "/emploi/importer", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const { slots, mats } = ctx.body || {};
  const annee = await anneeCourante();
  const classes = await q("select id, nom, bareme from app.classes where annee_id=$1", [annee]);
  let n = 0, m = 0;
  for (const c of classes) {
    if (!slots?.[c.nom]) continue;
    await tx([
      ["delete from app.emploi_temps where classe_id=$1", [c.id]],
      ["delete from app.matieres x where x.classe_id=$1 and not exists (select 1 from app.evaluations e where e.matiere_id=x.id)", [c.id]],
    ]);
    const exist = await q("select id, nom from app.matieres where classe_id=$1", [c.id]);
    const ids = Object.fromEntries(exist.map((x) => [x.nom, x.id]));
    for (const [i, nom] of (mats[c.nom] || []).entries()) {
      if (ids[nom]) continue;
      ids[nom] = (await one("insert into app.matieres (classe_id, nom, coefficient, bareme, ordre) values ($1,$2,1,$3,$4) returning id", [c.id, nom, c.bareme || 10, i + 1])).id; m++;
    }
    const rows = slots[c.nom].filter((r) => r[0] >= 1 && r[0] <= 6);
    for (let k = 0; k < rows.length; k += 40) {
      const part = rows.slice(k, k + 40), p = [c.id];
      const vals = part.map((r) => { p.push(r[0], r[1], r[2], r[4] ? ids[r[4]] ?? null : null, String(r[3]).slice(0, 200)); const b = p.length; return `($1,$${b - 4}::int,$${b - 3}::time,$${b - 2}::time,$${b - 1}::int,$${b})`; });
      await q(`insert into app.emploi_temps (classe_id, jour, heure_debut, heure_fin, matiere_id, libelle) values ${vals.join(",")}`, p);
      n += part.length;
    }
  }
  await journal(ctx, "import", "emploi_temps", null, { creneaux: n, matieres: m });
  return { ok: true, creneaux: n, matieres: m };
});
const COLS_EDT = ["classe_id", "jour", "heure_debut", "heure_fin", "matiere_id", "libelle", "enseignant_id", "salle"];
const conflitEdt = async (d, id) => {
  if (!d.enseignant_id) return;
  const c = await one(`select c.nom from app.emploi_temps t join app.classes c on c.id=t.classe_id
    where t.enseignant_id=$1 and t.jour=$2 and t.heure_debut < $4::time and t.heure_fin > $3::time and t.id <> coalesce($5, 0) limit 1`,
    [d.enseignant_id, d.jour, d.heure_debut, d.heure_fin, id || null]);
  if (c) fail(400, `Cet enseignant a déjà cours en ${c.nom} sur ce créneau.`);
};
route("POST", "/emploi", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const d = pick(ctx.body, COLS_EDT);
  requis(d, [["classe_id", "La classe"], ["jour", "Le jour"], ["heure_debut", "L'heure de début"], ["heure_fin", "L'heure de fin"]]);
  await conflitEdt(d);
  return one(...insertSql("app.emploi_temps", d));
});
route("PUT", "/emploi/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const d = pick(ctx.body, COLS_EDT);
  await conflitEdt({ ...d }, Number(ctx.params.id));
  return one(...updateSql("app.emploi_temps", ctx.params.id, d));
});
route("DELETE", "/emploi/:id", async (ctx) => {
  exige(ctx, "classes.ecrire");
  await q("delete from app.emploi_temps where id=$1", [ctx.params.id]);
  return { ok: true };
});

// Lecture d'un emploi du temps en photo, PDF ou tableau difficile, par l'assistant (Claude).
// Rien n'est enregistré ici : le résultat est vérifié et corrigé par l'administrateur avant « /emploi/enregistrer ».
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const heureNette = (h) => { const m = String(h ?? "").trim().match(/^(\d{1,2})\s*[h:.]\s*(\d{2})?$/i); return m && Number(m[1]) < 24 ? `${m[1].padStart(2, "0")}:${m[2] || "00"}` : null; };
const PROMPT_EDT = (classes, matieres, enseignants) => `Tu lis l'emploi du temps d'une école (Sénégal, langue française) sur le document joint.
Recopie FIDÈLEMENT chaque créneau, case par case. N'invente rien : une case vide reste absente.
Règles :
- jour : 1=lundi, 2=mardi, 3=mercredi, 4=jeudi, 5=vendredi, 6=samedi.
- heures au format HH:MM sur 24 h (8h30 → 08:30 ; « 3h » l'après-midi → 15:00).
- Une case fusionnée sur plusieurs lignes d'horaires = un seul créneau de l'heure de début de la première ligne à l'heure de fin de la dernière.
- Une case fusionnée sur plusieurs jours = un créneau identique pour chacun de ces jours.
- Ligne « Récréation » ou « Pause » identique sur tous les jours : ne pas la recopier (elle est ajoutée automatiquement).
- matiere : le texte principal de la case tel qu'il est écrit (ex. « Activités numériques – 45 min », « EPS », « Accueil »).
- enseignant et salle : seulement s'ils sont écrits dans la case ou dans la colonne prévue, sinon "".
- S'il y a plusieurs emplois du temps (plusieurs classes), fais une entrée par classe avec son nom tel qu'écrit.
- doute : true si la case est mal lisible, coupée, raturée ou si tu n'es pas sûr de l'heure ou du texte.
- Avant de répondre, relis le document ligne par ligne et vérifie que chaque case a été recopiée une fois, au bon jour et à la bonne heure.
Pour t'aider à reconnaître l'écriture (ne remplace pas ce qui est écrit par ces noms s'ils diffèrent vraiment) :
classes de l'école : ${classes.join(", ") || "—"}
matières connues : ${matieres.join(", ") || "—"}
enseignants : ${enseignants.join(", ") || "—"}
Réponds UNIQUEMENT avec ce JSON, sans texte autour :
{"classes":[{"nom":"CM1","creneaux":[{"jour":1,"heure_debut":"08:00","heure_fin":"09:00","matiere":"Mathématiques","enseignant":"","salle":"","doute":false}]}],"remarques":"ce qui était illisible ou incertain, en une phrase, sinon vide"}`;
route("POST", "/emploi/lire", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const cle = process.env.ANTHROPIC_API_KEY;
  if (!cle) fail(503, "La lecture des photos et des PDF n'est pas encore activée. Utilisez le modèle Excel, ou prévenez Angy Company.");
  const { images, pdf, texte } = ctx.body || {};
  const contenu = [];
  const data = (u) => { const m = String(u || "").match(/^data:([\w/+.-]+);base64,(.+)$/); return m ? { type: m[1], data: m[2] } : null; };
  for (const u of (Array.isArray(images) ? images : []).slice(0, 6)) {
    const d = data(u);
    if (!d || !/^image\/(jpeg|png|webp|gif)$/.test(d.type)) fail(400, "Format d'image non pris en charge : utilisez JPEG ou PNG.");
    contenu.push({ type: "image", source: { type: "base64", media_type: d.type, data: d.data } });
  }
  if (pdf) {
    const d = data(pdf);
    if (!d || d.type !== "application/pdf") fail(400, "Fichier PDF illisible.");
    contenu.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: d.data } });
  }
  if (texte) contenu.push({ type: "text", text: `Tableau extrait du fichier (colonnes séparées par « | ») :\n${String(texte).slice(0, 60000)}` });
  if (!contenu.length) fail(400, "Aucun document à lire.");
  const annee = await anneeCourante();
  const [cls, mats, ens] = await tx([
    ["select nom from app.classes where annee_id=$1 order by nom", [annee]],
    ["select distinct m.nom from app.matieres m join app.classes c on c.id=m.classe_id where c.annee_id=$1 order by 1", [annee]],
    ["select prenom || ' ' || nom as n from app.enseignants where statut='actif' order by nom", []],
  ]);
  contenu.push({ type: "text", text: PROMPT_EDT(cls.map((x) => x.nom), mats.map((x) => x.nom).slice(0, 150), ens.map((x) => x.n).slice(0, 150)) });
  let r;
  try {
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", signal: AbortSignal.timeout(55000),
      headers: { "content-type": "application/json", "x-api-key": cle, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: process.env.EDT_IA_MODELE || "claude-sonnet-5-5", max_tokens: 16000, temperature: 0, messages: [{ role: "user", content: contenu }] }),
    });
  } catch { fail(504, "La lecture a pris trop de temps. Réessayez, ou envoyez une photo par classe."); }
  const out = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("emploi/lire", r.status, JSON.stringify(out).slice(0, 500)); fail(502, "Le service de lecture n'a pas répondu correctement. Réessayez dans un instant."); }
  const brut = (out.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let res;
  try { res = JSON.parse(brut.slice(brut.indexOf("{"), brut.lastIndexOf("}") + 1)); } catch { fail(422, "Le document n'a pas pu être lu comme un emploi du temps. Essayez une photo plus nette, prise bien en face."); }
  const classes = (Array.isArray(res.classes) ? res.classes : []).map((c) => ({
    nom: c?.nom ? String(c.nom).slice(0, 60) : null,
    creneaux: (Array.isArray(c?.creneaux) ? c.creneaux : []).map((x) => ({
      jour: Number(x?.jour), heure_debut: heureNette(x?.heure_debut), heure_fin: heureNette(x?.heure_fin),
      matiere: String(x?.matiere ?? "").trim().slice(0, 200), enseignant: String(x?.enseignant ?? "").trim().slice(0, 100),
      salle: String(x?.salle ?? "").trim().slice(0, 50), doute: !!x?.doute,
    })).filter((x) => x.jour >= 1 && x.jour <= 6 && x.heure_debut && x.heure_fin && x.matiere),
  })).filter((c) => c.creneaux.length);
  if (!classes.length) fail(422, "Aucun créneau trouvé sur ce document. Vérifiez que la photo montre bien tout le tableau, nette et prise en face.");
  return { classes, remarques: String(res.remarques || "").slice(0, 500) };
});

// Enregistrement d'un emploi du temps importé (après vérification) pour une classe, en une seule fois.
route("POST", "/emploi/enregistrer", async (ctx) => {
  exige(ctx, "classes.ecrire");
  const { classe_id, mode, creneaux } = ctx.body || {};
  const classe = await one("select id, nom, bareme from app.classes where id=$1", [classe_id]);
  if (!classe) fail(404, "Classe introuvable.");
  if (!Array.isArray(creneaux) || !creneaux.length) fail(400, "Aucun créneau à enregistrer.");
  if (creneaux.length > 300) fail(400, "Trop de créneaux pour une seule classe.");
  const remplacer = mode !== "ajouter";
  const mats = await q("select id, nom from app.matieres where classe_id=$1", [classe.id]);
  const idsMat = new Set(mats.map((m) => m.id));
  const parNom = Object.fromEntries(mats.map((m) => [m.nom.trim().toLowerCase(), m.id]));
  const lignes = creneaux.map((c, i) => {
    const l = `Ligne ${i + 1}`;
    const jour = Number(c.jour);
    if (!(jour >= 1 && jour <= 6)) fail(400, `${l} : jour invalide.`);
    if (!HEURE.test(c.heure_debut || "") || !HEURE.test(c.heure_fin || "")) fail(400, `${l} : heure invalide (format 08:30).`);
    if (c.heure_fin <= c.heure_debut) fail(400, `${l} : l'heure de fin doit être après l'heure de début.`);
    const matiere_id = c.matiere_id ? Number(c.matiere_id) : null;
    if (matiere_id && !idsMat.has(matiere_id)) fail(400, `${l} : cette matière n'appartient pas à la classe ${classe.nom}.`);
    const nouvelle = !matiere_id && c.matiere_nouvelle ? String(c.matiere_nouvelle).trim().slice(0, 100) : null;
    const libelle = c.libelle ? String(c.libelle).trim().slice(0, 200) : null;
    if (!matiere_id && !nouvelle && !libelle) fail(400, `${l} : indiquez la matière ou l'activité.`);
    return { jour, heure_debut: c.heure_debut, heure_fin: c.heure_fin, matiere_id, nouvelle, libelle, enseignant_id: c.enseignant_id ? Number(c.enseignant_id) : null, salle: c.salle ? String(c.salle).trim().slice(0, 50) : null };
  });
  // Un enseignant ne peut pas être à deux endroits en même temps : dans l'import lui-même et avec les autres classes.
  const ens = [...new Set(lignes.map((x) => x.enseignant_id).filter(Boolean))];
  if (ens.length) {
    const connus = await q("select id from app.enseignants where id = any($1::int[])", [`{${ens.join(",")}}`]);
    if (connus.length !== ens.length) fail(400, "Un des enseignants choisis n'existe plus.");
    const chevauche = (a, b) => a.heure_debut < b.heure_fin && b.heure_debut < a.heure_fin;
    for (let i = 0; i < lignes.length; i++) for (let j = i + 1; j < lignes.length; j++) {
      const a = lignes[i], b = lignes[j];
      if (a.enseignant_id && a.enseignant_id === b.enseignant_id && a.jour === b.jour && chevauche(a, b)) fail(400, `Lignes ${i + 1} et ${j + 1} : le même enseignant a deux cours en même temps.`);
    }
    const annee = await anneeCourante();
    const autres = await q(`select t.enseignant_id, t.jour, to_char(t.heure_debut,'HH24:MI') as heure_debut, to_char(t.heure_fin,'HH24:MI') as heure_fin, c.nom as classe,
        e.prenom || ' ' || e.nom as enseignant
      from app.emploi_temps t join app.classes c on c.id=t.classe_id join app.enseignants e on e.id=t.enseignant_id
      where c.annee_id=$1 and t.enseignant_id = any($2::int[])${remplacer ? " and t.classe_id <> $3" : ""}`, remplacer ? [annee, `{${ens.join(",")}}`, classe.id] : [annee, `{${ens.join(",")}}`]);
    const pb = [];
    lignes.forEach((a, i) => { const o = autres.find((b) => b.enseignant_id === a.enseignant_id && b.jour === a.jour && chevauche(a, b)); if (o) pb.push(`ligne ${i + 1} : ${o.enseignant} a déjà cours en ${o.classe} (${o.heure_debut}–${o.heure_fin})`); });
    if (pb.length) fail(400, `Conflit d'enseignant — ${pb.slice(0, 4).join(" ; ")}${pb.length > 4 ? ` ; et ${pb.length - 4} autre(s)` : ""}.`);
  }
  // Nouvelles matières (une seule fois chacune, ou reprise d'une matière du même nom).
  let creees = 0;
  for (const x of lignes) {
    if (!x.nouvelle) continue;
    const k = x.nouvelle.toLowerCase();
    if (!parNom[k]) { parNom[k] = (await one("insert into app.matieres (classe_id, nom, coefficient, bareme, ordre) values ($1,$2,1,$3,(select coalesce(max(ordre),0)+1 from app.matieres where classe_id=$1)) returning id", [classe.id, x.nouvelle, classe.bareme || 10])).id; creees++; }
    x.matiere_id = parNom[k];
  }
  const ops = remplacer ? [["delete from app.emploi_temps where classe_id=$1", [classe.id]]] : [];
  for (let k = 0; k < lignes.length; k += 40) {
    const p = [classe.id];
    const vals = lignes.slice(k, k + 40).map((x) => {
      p.push(x.jour, x.heure_debut, x.heure_fin, x.matiere_id, x.libelle, x.enseignant_id, x.salle);
      const b = p.length;
      return `($1,$${b - 6}::int,$${b - 5}::time,$${b - 4}::time,$${b - 3}::int,$${b - 2},$${b - 1}::int,$${b})`;
    });
    ops.push([`insert into app.emploi_temps (classe_id, jour, heure_debut, heure_fin, matiere_id, libelle, enseignant_id, salle) values ${vals.join(",")}`, p]);
  }
  await tx(ops);
  await journal(ctx, "import", "emploi_temps", classe.id, { classe: classe.nom, creneaux: lignes.length, matieres: creees, mode: remplacer ? "remplacer" : "ajouter" });
  return { ok: true, creneaux: lignes.length, matieres: creees };
});

// ── Guide de mise en route : les étapes pour que l'école soit prête, cochées toutes seules quand elles sont faites ──
route("GET", "/mise-en-route", async (ctx) => {
  if (!peut(ctx.user, "etablissement.ecrire")) return { etapes: [], oublis: [] };
  const [[r]] = await tx([[`select
      (select nullif(trim(coalesce(adresse, '')), '') is not null and nullif(trim(coalesce(telephones, '')), '') is not null from app.etablissement where id = 1) as infos,
      (select logo is not null and logo <> '' from app.etablissement where id = 1) as logo,
      exists (select 1 from app.annees where active) as annee,
      exists (select 1 from app.classes c join app.annees a on a.id = c.annee_id and a.active) as classes,
      exists (select 1 from app.enseignants) as personnel,
      exists (select 1 from app.matieres m join app.classes c on c.id = m.classe_id join app.annees a on a.id = c.annee_id and a.active) as matieres,
      exists (select 1 from app.inscriptions i join app.annees a on a.id = i.annee_id and a.active) as eleves,
      exists (select 1 from app.emploi_temps t join app.classes c on c.id = t.classe_id join app.annees a on a.id = c.annee_id and a.active) as emploi,
      (select count(*) > 1 from app.utilisateurs where actif) as equipe`]]);
  const E = (id, titre, texte, lien, bouton) => ({ id, titre, texte, lien, bouton, fait: !!r?.[id] });
  // Oublis : ce qui manque encore une fois l'école en route (rappelé tant que ce n'est pas complété).
  const [[o]] = await tx([[`with an as (select id from app.annees where active limit 1),
      cl as (select c.* from app.classes c join an on an.id = c.annee_id),
      el as (select e.* from app.eleves e join app.inscriptions i on i.eleve_id = e.id join an on an.id = i.annee_id where e.statut = 'actif')
    select
      (select array_to_string(array[case when nullif(trim(coalesce(ninea, '')), '') is null then 'NINEA' end,
              case when nullif(trim(coalesce(email, '')), '') is null then 'email' end,
              case when nullif(trim(coalesce(directeur, '')), '') is null then 'nom du directeur' end], '|') from app.etablissement where id = 1) as ecole,
      (select string_agg(nom, '|' order by ordre, nom) from cl where cycle <> 'garderie' and not exists (select 1 from app.matieres m where m.classe_id = cl.id)) as sans_matieres,
      (select string_agg(nom, '|' order by ordre, nom) from cl where coalesce(mensualite, 0) = 0) as sans_mensualite,
      (select string_agg(nom, '|' order by ordre, nom) from cl where titulaire_id is null and cycle <> 'garderie') as sans_titulaire,
      (select string_agg(nom, '|' order by ordre, nom) from cl where exists (select 1 from app.emploi_temps t join cl c2 on c2.id = t.classe_id)
          and not exists (select 1 from app.emploi_temps t where t.classe_id = cl.id)) as sans_emploi,
      (select count(*) from el where nullif(trim(coalesce(pere_telephone, '')), '') is null and nullif(trim(coalesce(mere_telephone, '')), '') is null
          and nullif(trim(coalesce(tuteur_telephone, '')), '') is null) as eleves_sans_contact,
      (select count(*) from el where date_naissance is null) as eleves_sans_naissance,
      (select count(*) from app.enseignants where statut = 'actif' and nullif(trim(coalesce(telephone, '')), '') is null) as personnel_sans_telephone`]]);
  for (const k of ["ecole", "sans_matieres", "sans_mensualite", "sans_titulaire", "sans_emploi"]) o[k] = o?.[k] ? String(o[k]).split("|").filter(Boolean) : [];
  const liste = (a) => (a.length > 4 ? `${a.slice(0, 4).join(", ")} et ${a.length - 4} autre${a.length > 5 ? "s" : ""}` : a.join(", "));
  const nb = (n, un, plusieurs) => `${n} ${Number(n) > 1 ? plusieurs : un}`;
  const oublis = [];
  if (o?.ecole?.length) oublis.push({ id: "ecole", titre: `Informations de l'école : ${o.ecole.join(", ")}`, texte: "Elles apparaissent sur les reçus, les bulletins et les certificats.", lien: "/parametres/etablissement", bouton: "Compléter" });
  if (o?.sans_matieres?.length) oublis.push({ id: "matieres", titre: `${nb(o.sans_matieres.length, "classe", "classes")} sans matières : ${liste(o.sans_matieres)}`, texte: "Sans matières, pas de notes ni de bulletins pour ces classes.", lien: "/classes", bouton: "Ajouter les matières" });
  if (o?.sans_mensualite?.length) oublis.push({ id: "mensualite", titre: `${nb(o.sans_mensualite.length, "classe", "classes")} sans mensualité : ${liste(o.sans_mensualite)}`, texte: "Les factures et les impayés de ces classes seront à zéro.", lien: "/classes", bouton: "Fixer les tarifs" });
  if (o?.sans_titulaire?.length) oublis.push({ id: "titulaire", titre: `${nb(o.sans_titulaire.length, "classe", "classes")} sans enseignant titulaire : ${liste(o.sans_titulaire)}`, texte: "Le titulaire apparaît sur les bulletins et peut faire l'appel de sa classe.", lien: "/classes", bouton: "Choisir les titulaires" });
  if (o?.sans_emploi?.length) oublis.push({ id: "emploi", titre: `${nb(o.sans_emploi.length, "classe", "classes")} sans emploi du temps : ${liste(o.sans_emploi)}`, texte: "Les parents et les enseignants de ces classes ne voient aucun horaire.", lien: "/emploi", bouton: "Compléter" });
  if (Number(o?.eleves_sans_contact)) oublis.push({ id: "contacts", titre: `${nb(o.eleves_sans_contact, "élève", "élèves")} sans aucun téléphone de parent`, texte: "Impossible de prévenir la famille en cas d'absence ou de retard de paiement.", lien: "/eleves", bouton: "Voir les élèves" });
  if (Number(o?.eleves_sans_naissance)) oublis.push({ id: "naissance", titre: `${nb(o.eleves_sans_naissance, "élève", "élèves")} sans date de naissance`, texte: "Elle est nécessaire pour les certificats de scolarité et les listes officielles.", lien: "/eleves", bouton: "Voir les élèves" });
  if (Number(o?.personnel_sans_telephone)) oublis.push({ id: "personnel", titre: `${nb(o.personnel_sans_telephone, "membre du personnel", "membres du personnel")} sans téléphone`, texte: "Utile pour joindre rapidement l'équipe.", lien: "/personnel", bouton: "Compléter" });
  return { oublis, etapes: [
    E("infos", "Les informations de l'école", "Adresse, téléphones, email, NINEA… Elles apparaissent sur les reçus, les bulletins et les certificats.", "/parametres/etablissement", "Compléter"),
    E("logo", "Le logo de l'école", "Il s'affiche dans le logiciel et sur tous les documents imprimés.", "/parametres/etablissement", "Ajouter le logo"),
    E("annee", "L'année scolaire", "Créez l'année en cours (ex. 2026-2027) avec ses dates de rentrée et de fin.", "/parametres/annees", "Créer l'année"),
    E("classes", "Les classes et leurs tarifs", "Chaque classe avec ses frais d'inscription et sa mensualité.", "/classes", "Créer les classes"),
    E("personnel", "Le personnel", "Enseignants et autres membres de l'équipe, avec leurs salaires si vous le souhaitez.", "/personnel", "Ajouter le personnel"),
    E("matieres", "Les matières et coefficients", "Dans « Classes et tarifs », bouton Matières de chaque classe : les matières notées et leurs coefficients, pour les bulletins.", "/classes", "Ajouter les matières"),
    E("eleves", "Les élèves", "Inscrivez chaque élève dans sa classe, avec les contacts des parents.", "/eleves", "Inscrire les élèves"),
    E("emploi", "L'emploi du temps", "Saisissez-le, ou importez-le depuis Excel, Word, un PDF ou une photo.", "/emploi", "Faire l'emploi du temps"),
    E("equipe", "Les comptes de l'équipe", "Un compte pour la secrétaire, le comptable ou les enseignants, chacun avec ses droits.", "/parametres/utilisateurs", "Créer les comptes"),
  ] };
});


// ── Utilisateurs (admin) ──────────────────────────────────────────────────
route("GET", "/droits", async (ctx) => {
  exige(ctx, "utilisateurs");
  const R = tousLesRoles();
  return { codes: CODES_DROITS, roles: Object.fromEntries(Object.entries(R).map(([k, x]) => [k, x.droits])), liste: Object.values(R),
    nb: Object.fromEntries((await q("select role, count(*) as n from app.utilisateurs group by role")).map((x) => [x.role, x.n])) };
});
const slug = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
route("POST", "/roles", async (ctx) => {
  exige(ctx, "utilisateurs");
  requis(ctx.body, [["libelle", "Le nom du rôle"]]);
  const code = slug(ctx.body.libelle);
  if (!code || DROITS[code] || ROLES_PERSO[code]) fail(400, "Un rôle porte déjà ce nom.");
  await q("insert into app.roles (code, libelle, droits, classe_seule) values ($1,$2,$3::jsonb,$4)", [code, ctx.body.libelle.trim(), droitsValides(ctx.body.droits) || "[]", !!ctx.body.classe_seule]);
  await chargerRoles(true);
  await journal(ctx, "creation", "role", null, { code, libelle: ctx.body.libelle });
  return tousLesRoles()[code];
});
route("PUT", "/roles/:code", async (ctx) => {
  exige(ctx, "utilisateurs");
  const code = ctx.params.code;
  if (code === "admin") fail(400, "Le rôle Administrateur a toujours tous les droits.");
  const R = tousLesRoles()[code];
  if (!R) fail(404, "Rôle introuvable.");
  await q(`insert into app.roles (code, libelle, droits, classe_seule) values ($1,$2,$3::jsonb,$4)
    on conflict (code) do update set libelle=excluded.libelle, droits=excluded.droits, classe_seule=excluded.classe_seule`,
    [code, (ctx.body.libelle || R.libelle).trim(), droitsValides(ctx.body.droits ?? R.droits), ctx.body.classe_seule ?? R.classe_seule]);
  await chargerRoles(true);
  await journal(ctx, "modification", "role", null, { code });
  return tousLesRoles()[code];
});
route("DELETE", "/roles/:code", async (ctx) => {
  exige(ctx, "utilisateurs");
  const code = ctx.params.code;
  const n = await one("select count(*) as n from app.utilisateurs where role=$1", [code]);
  if (n.n > 0) fail(400, `Ce rôle est utilisé par ${n.n} compte(s). Changez-leur de rôle d'abord.`);
  await q("delete from app.roles where code=$1", [code]);
  await chargerRoles(true);
  await journal(ctx, "suppression", "role", null, { code });
  return { ok: true, systeme: !!DROITS[code] };
});
const droitsValides = (x) => (Array.isArray(x) ? JSON.stringify([...new Set(x.filter((c) => CODES_DROITS.includes(c)))]) : null);
// Compte enseignant : on choisit directement sa classe ; la fiche enseignant est créée et liée automatiquement.
// Fiche Personnel liée au compte : celle déjà liée, sinon la fiche existante de même nom (sans compte), sinon une nouvelle.
const ficheDuCompte = async (userId) => {
  let e = await one("select id from app.enseignants where utilisateur_id=$1", [userId]);
  if (e) return e;
  const u = await one("select nom, prenom, email from app.utilisateurs where id=$1", [userId]);
  e = await one(`select id from app.enseignants where utilisateur_id is null
      and ${NORM("nom")} = ${NORM("$1")} and ${NORM("prenom")} = ${NORM("$2")}
    order by id limit 1`, [u.nom, u.prenom]);
  if (e) { await q("update app.enseignants set utilisateur_id=$2, email=coalesce(email, $3) where id=$1", [e.id, userId, u.email]); return e; }
  return one("insert into app.enseignants (nom, prenom, email, statut, utilisateur_id) values (upper($1), $2, $3, 'actif', $4) returning id", [u.nom, u.prenom, u.email, userId]);
};
const classePourCompte = async (userId, classeId) => {
  const existe = await one("select id from app.enseignants where utilisateur_id=$1", [userId]);
  if (!existe && !classeId) return;
  const e = existe || await ficheDuCompte(userId);
  await affecterClasse(e.id, classeId || null);
};
// Autres classes accessibles (en plus de sa classe de titulaire) : notes, appel, élèves et emploi du temps de ces classes.
const accesPourCompte = async (userId, ids) => {
  const liste = [...new Set((Array.isArray(ids) ? ids : []).map(Number).filter((x) => Number.isInteger(x) && x > 0))];
  const existe = await one("select id from app.enseignants where utilisateur_id=$1", [userId]);
  if (!existe && !liste.length) return;
  const e = existe || await ficheDuCompte(userId);
  await q("delete from app.acces_classes where enseignant_id=$1", [e.id]);
  if (liste.length) await q(`insert into app.acces_classes (enseignant_id, classe_id) select $1, c.id from app.classes c
    where c.id = any($2::int[]) and c.titulaire_id is distinct from $1 on conflict do nothing`, [e.id, `{${liste.join(",")}}`]);
};
const lierEnseignant = async (userId, ensId) => {
  await q("update app.enseignants set utilisateur_id=null where utilisateur_id=$1", [userId]);
  if (ensId) await q("update app.enseignants set utilisateur_id=$1 where id=$2", [userId, ensId]);
};
route("GET", "/utilisateurs", async (ctx) => {
  exige(ctx, "utilisateurs");
  return q(`select ${USER_COLS.split(", ").map((c) => "u." + c).join(", ")}, e.id as enseignant_id, e.prenom || ' ' || e.nom as enseignant,
      (select string_agg(c.nom, ', ' order by c.ordre) from app.classes c join app.annees a on a.id=c.annee_id and a.active where c.titulaire_id=e.id) as classes,
      (select c.id from app.classes c join app.annees a on a.id=c.annee_id and a.active where c.titulaire_id=e.id order by c.ordre limit 1) as classe_id,
      (select coalesce(json_agg(c.id order by c.ordre), '[]') from app.acces_classes ac join app.classes c on c.id=ac.classe_id join app.annees a on a.id=c.annee_id and a.active where ac.enseignant_id=e.id) as autres_classes,
      (select string_agg(c.nom, ', ' order by c.ordre) from app.acces_classes ac join app.classes c on c.id=ac.classe_id join app.annees a on a.id=c.annee_id and a.active where ac.enseignant_id=e.id) as autres_classes_noms
    from app.utilisateurs u left join app.enseignants e on e.utilisateur_id=u.id order by u.nom, u.prenom`);
});

route("POST", "/utilisateurs", async (ctx) => {
  exige(ctx, "utilisateurs");
  const b = ctx.body;
  requis(b, [["nom", "Le nom"], ["prenom", "Le prénom"], ["email", "L'email"], ["mot_de_passe", "Le mot de passe"], ["role", "Le rôle"]]);
  if (!tousLesRoles()[b.role]) fail(400, "Rôle inconnu.");
  if (b.mot_de_passe.length < 8) fail(400, "Le mot de passe doit faire au moins 8 caractères.");
  const r = await one(`insert into app.utilisateurs (nom, prenom, email, mot_de_passe, role, droits, classe_seule)
    values ($1,$2,lower($3),crypt($4, gen_salt('bf')),$5,$6::jsonb,$7) returning ${USER_COLS}`, [b.nom.trim(), b.prenom.trim(), b.email.trim(), b.mot_de_passe, b.role, droitsValides(b.droits), !!b.classe_seule]);
  if (b.enseignant_id) await lierEnseignant(r.id, b.enseignant_id);
  if ("classe_id" in b) await classePourCompte(r.id, b.classe_id);
  if ("autres_classes" in b) await accesPourCompte(r.id, b.autres_classes);
  await journal(ctx, "creation", "utilisateur", r.id, { email: r.email, role: r.role });
  return r;
});

route("PUT", "/utilisateurs/:id", async (ctx) => {
  exige(ctx, "utilisateurs");
  const d = pick(ctx.body, ["nom", "prenom", "email", "role", "actif", "classe_seule"]);
  if (d.role && !tousLesRoles()[d.role]) fail(400, "Rôle inconnu.");
  if ("droits" in ctx.body) d.droits = droitsValides(ctx.body.droits);
  if (Number(ctx.params.id) === ctx.user.id && (d.actif === false || (d.role && d.role !== "admin")))
    fail(400, "Vous ne pouvez pas retirer vos propres droits d'administrateur.");
  const list = [];
  if (Object.keys(d).length) list.push(updateSql("app.utilisateurs", ctx.params.id, d));
  if (ctx.body.mot_de_passe) {
    if (ctx.body.mot_de_passe.length < 8) fail(400, "Le mot de passe doit faire au moins 8 caractères.");
    list.push(["update app.utilisateurs set mot_de_passe=crypt($1, gen_salt('bf')) where id=$2", [ctx.body.mot_de_passe, ctx.params.id]]);
  }
  if (list.length) await tx(list);
  if ("enseignant_id" in ctx.body) await lierEnseignant(Number(ctx.params.id), ctx.body.enseignant_id);
  if ("classe_id" in ctx.body) await classePourCompte(Number(ctx.params.id), ctx.body.classe_id);
  if ("autres_classes" in ctx.body) await accesPourCompte(Number(ctx.params.id), ctx.body.autres_classes);
  const cible = await one("select email from app.utilisateurs where id=$1", [ctx.params.id]);
  await journal(ctx, "modification", "utilisateur", Number(ctx.params.id), { ...d, email: cible?.email, droits: "droits" in ctx.body ? true : undefined, mot_de_passe: ctx.body.mot_de_passe ? "réinitialisé" : undefined });
  return one(`select ${USER_COLS} from app.utilisateurs where id=$1`, [ctx.params.id]);
});

// ── Journal ───────────────────────────────────────────────────────────────
route("GET", "/alertes", async (ctx) => {
  if (!voitGardien(ctx.user)) fail(403, "Le Gardien est réservé à la direction.");
  await bilanVeille().catch(() => {});
  const lim = Math.min(Number(ctx.query.limit) || 50, 200);
  const [rows, [vu]] = await tx([
    ["select a.*, (a.auteur_id = $2) as moi from app.alertes a order by a.created_at desc limit $1", [lim, ctx.user.id]],
    ["select vu_jusqua from app.alertes_vues where utilisateur_id=$1", [ctx.user.id]],
  ]);
  const depuis = vu?.vu_jusqua || "1970-01-01";
  const n = await one("select count(*) as n from app.alertes where created_at > $1 and coalesce(auteur_id,0) <> $2", [depuis, ctx.user.id]);
  return { rows, non_lues: Number(n.n), vu_jusqua: vu?.vu_jusqua || null };
});
route("POST", "/alertes/vues", async (ctx) => {
  if (!voitGardien(ctx.user)) fail(403, "Le Gardien est réservé à la direction.");
  await q("insert into app.alertes_vues (utilisateur_id, vu_jusqua) values ($1, now()) on conflict (utilisateur_id) do update set vu_jusqua=now()", [ctx.user.id]);
  return { ok: true };
});
route("GET", "/journal", async (ctx) => {
  exige(ctx, "journal.lire");
  // Filtres facultatifs (console « Gérer ») : personne, période, action, mot cherché dans le détail.
  const p = [], w = [];
  const f = ctx.query;
  if (/^\d+$/.test(f.utilisateur_id || "")) { p.push(Number(f.utilisateur_id)); w.push(`j.utilisateur_id=$${p.length}`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.du || "")) { p.push(f.du); w.push(`j.created_at >= $${p.length}::date`); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(f.au || "")) { p.push(f.au); w.push(`j.created_at < $${p.length}::date + 1`); }
  if (f.action) { p.push(String(f.action).slice(0, 60)); w.push(`j.action=$${p.length}`); }
  if (f.recherche) { p.push(`%${String(f.recherche).slice(0, 60)}%`); w.push(`(j.details::text ilike $${p.length} or j.action ilike $${p.length} or j.entite ilike $${p.length})`); }
  p.push(Math.min(Number(f.limit) || 100, 500));
  return q(`select j.*, u.prenom || ' ' || u.nom as utilisateur from app.journal j
    left join app.utilisateurs u on u.id=j.utilisateur_id ${w.length ? "where " + w.join(" and ") : ""} order by j.created_at desc limit $${p.length}`, p);
});

// ═══ RÉUNIONS : réunions administratives et réunions de tout le personnel ═══
// La direction (droit « reunions.ecrire ») planifie, convoque, note les présences, rédige le PV et suit les décisions.
// Chaque membre du personnel qui a un compte voit les réunions où il est convoqué, et le PV une fois publié.
let tablesReunions = null; // tables créées au premier usage
const schemaReunions = () => (tablesReunions ||= tx([
  [`create table if not exists app.reunions (
    id serial primary key, type text not null default 'administrative', titre text not null, date_reunion date not null,
    heure text, heure_fin text, lieu text, ordre_du_jour text, statut text not null default 'prevue',
    pv text, pv_publie boolean not null default false, secretaire_seance text,
    cree_par integer references app.utilisateurs(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now())`],
  [`create table if not exists app.reunion_participants (
    reunion_id integer not null references app.reunions(id) on delete cascade,
    personnel_id integer not null references app.enseignants(id) on delete cascade,
    presence text not null default 'convoque', convoque_le timestamptz, primary key (reunion_id, personnel_id))`],
  [`create table if not exists app.reunion_actions (
    id serial primary key, reunion_id integer not null references app.reunions(id) on delete cascade, libelle text not null,
    responsable_id integer references app.enseignants(id) on delete set null, echeance date, statut text not null default 'a_faire',
    note text, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`],
]).catch((e) => { tablesReunions = null; throw e; }));
const TYPES_REUNION = ["administrative", "generale", "pedagogique", "autre"];
const STATUTS_REUNION = ["prevue", "tenue", "annulee"];
const PRESENCES = ["convoque", "present", "absent", "excuse"];
const STATUTS_ACTION = ["a_faire", "en_cours", "fait"];
const COLS_REUNION = ["type", "titre", "date_reunion", "heure", "heure_fin", "lieu", "ordre_du_jour", "statut", "pv", "pv_publie", "secretaire_seance"];
const gereReunions = (u) => peut(u, "reunions.ecrire") || peut(u, "etablissement.ecrire");
const exigeReunions = (ctx) => { if (!gereReunions(ctx.user)) fail(403, "Seule la direction organise les réunions."); };
// Fiches du personnel liées au compte connecté
const mesFiches = async (ctx) => (ctx._fiches ||= (await q("select id from app.enseignants where utilisateur_id=$1", [ctx.user.id])).map((x) => x.id));
const tableau = (ids) => `{${ids.map(Number).filter(Boolean).join(",")}}`;
const reunionValide = (d) => {
  if (d.type && !TYPES_REUNION.includes(d.type)) fail(400, "Type de réunion invalide.");
  if (d.statut && !STATUTS_REUNION.includes(d.statut)) fail(400, "Statut invalide.");
  if ("titre" in d && d.titre != null) d.titre = String(d.titre).trim();
  if ("pv_publie" in d) d.pv_publie = !!d.pv_publie;
  return d;
};
// Participants : liste d'identifiants, ou « tous » pour tout le personnel actif
const idsParticipants = async (v) => {
  if (v === "tous") return (await q("select id from app.enseignants where coalesce(statut,'actif')='actif'")).map((x) => x.id);
  return Array.isArray(v) ? [...new Set(v.map(Number).filter(Boolean))] : null;
};
const fixerParticipants = (reunionId, ids) => tx([
  ["delete from app.reunion_participants where reunion_id=$1 and not (personnel_id = any($2::int[]))", [reunionId, tableau(ids)]],
  ["insert into app.reunion_participants (reunion_id, personnel_id) select $1, x from unnest($2::int[]) x on conflict do nothing", [reunionId, tableau(ids)]],
]);
// Accès à une réunion : la direction voit tout ; le personnel, seulement les réunions où il est convoqué.
const reunionVisible = async (ctx, id) => {
  const r = await one("select * from app.reunions where id=$1", [id]);
  if (!r) fail(404, "Réunion introuvable.");
  if (gereReunions(ctx.user)) return r;
  const moi = await mesFiches(ctx);
  const ok = moi.length && await one("select 1 as ok from app.reunion_participants where reunion_id=$1 and personnel_id = any($2::int[])", [id, tableau(moi)]);
  if (!ok) fail(403, "Vous n'êtes pas convoqué(e) à cette réunion.");
  return r;
};
const SQL_LISTE_REUNIONS = `select r.id, r.type, r.titre, r.date_reunion, r.heure, r.heure_fin, r.lieu, r.statut, r.pv_publie, (r.pv is not null and r.pv <> '') as a_pv,
    (select count(*)::int from app.reunion_participants p where p.reunion_id=r.id) as participants,
    (select count(*)::int from app.reunion_participants p where p.reunion_id=r.id and p.presence='present') as presents,
    (select count(*)::int from app.reunion_actions a where a.reunion_id=r.id) as actions,
    (select count(*)::int from app.reunion_actions a where a.reunion_id=r.id and a.statut<>'fait') as actions_ouvertes
  from app.reunions r`;

route("GET", "/reunions", async (ctx) => {
  await schemaReunions();
  const w = ["1=1"], p = [];
  if (!gereReunions(ctx.user)) {
    p.push(tableau(await mesFiches(ctx)));
    w.push(`exists (select 1 from app.reunion_participants x where x.reunion_id=r.id and x.personnel_id = any($${p.length}::int[]))`);
  }
  if (ctx.query.type) { p.push(ctx.query.type); w.push(`r.type=$${p.length}`); }
  if (ctx.query.q) { p.push(`%${ctx.query.q}%`); w.push(`(r.titre ilike $${p.length} or r.ordre_du_jour ilike $${p.length} or r.pv ilike $${p.length})`); }
  return { rows: await q(`${SQL_LISTE_REUNIONS} where ${w.join(" and ")} order by r.date_reunion desc, r.heure desc nulls last, r.id desc limit 500`, p), gere: gereReunions(ctx.user) };
});
route("GET", "/reunions/:id", async (ctx) => {
  await schemaReunions();
  const r = await reunionVisible(ctx, ctx.params.id);
  const gere = gereReunions(ctx.user);
  const [participants, actions] = await tx([
    [`select p.personnel_id as id, p.presence, p.convoque_le, e.nom, e.prenom, e.service, e.poste, e.telephone, e.sexe
      from app.reunion_participants p join app.enseignants e on e.id=p.personnel_id where p.reunion_id=$1
      order by array_position(string_to_array($2,','), coalesce(e.service,'autre')), e.nom, e.prenom`, [r.id, SERVICES_PERSO.join(",")]],
    [`select a.*, e.prenom || ' ' || e.nom as responsable from app.reunion_actions a left join app.enseignants e on e.id=a.responsable_id
      where a.reunion_id=$1 order by a.statut='fait', a.echeance nulls last, a.id`, [r.id]],
  ]);
  const auteur = r.cree_par ? await one("select prenom || ' ' || nom as nom from app.utilisateurs where id=$1", [r.cree_par]) : null;
  // Le PV n'est montré au personnel qu'une fois publié par la direction
  const out = { ...r, cree_par_nom: auteur?.nom || null, participants, actions, gere, mes_fiches: await mesFiches(ctx) };
  if (!gere && !r.pv_publie) out.pv = null;
  if (!gere) for (const x of participants) delete x.telephone;
  return out;
});
route("POST", "/reunions", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const d = reunionValide(pick(ctx.body, COLS_REUNION));
  requis(d, [["titre", "Le titre"], ["date_reunion", "La date"]]);
  d.cree_par = ctx.user.id;
  const r = await one(...insertSql("app.reunions", d));
  const ids = await idsParticipants(ctx.body.participants);
  if (ids) await fixerParticipants(r.id, ids);
  await journal(ctx, "creation", "reunion", r.id, { titre: r.titre, date: r.date_reunion, participants: ids?.length || 0 });
  return r;
});
route("PUT", "/reunions/:id", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const d = reunionValide(pick(ctx.body, COLS_REUNION));
  if ("titre" in d) requis(d, [["titre", "Le titre"]]);
  if ("date_reunion" in d) requis(d, [["date_reunion", "La date"]]);
  const r = Object.keys(d).length ? await one(...updateSql("app.reunions", ctx.params.id, d, ", updated_at=now()")) : await one("select * from app.reunions where id=$1", [ctx.params.id]);
  if (!r) fail(404, "Réunion introuvable.");
  const ids = await idsParticipants(ctx.body.participants);
  if (ids) await fixerParticipants(r.id, ids);
  await journal(ctx, "modification", "reunion", r.id, { titre: r.titre, statut: r.statut, pv_publie: r.pv_publie });
  return r;
});
route("DELETE", "/reunions/:id", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const r = await one("delete from app.reunions where id=$1 returning id, titre, date_reunion", [ctx.params.id]);
  if (!r) fail(404, "Réunion introuvable.");
  await journal(ctx, "suppression", "reunion", r.id, { titre: r.titre, date: r.date_reunion });
  return { ok: true };
});
// Feuille de présence : { presences: { personnel_id: "present" | "absent" | "excuse" | "convoque" } }
route("PUT", "/reunions/:id/presences", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const lignes = Object.entries(ctx.body.presences || {}).filter(([, v]) => PRESENCES.includes(v));
  if (!lignes.length) fail(400, "Aucune présence à enregistrer.");
  await tx(lignes.map(([pid, v]) => ["update app.reunion_participants set presence=$3 where reunion_id=$1 and personnel_id=$2", [ctx.params.id, pid, v]]));
  await journal(ctx, "modification", "presences_reunion", Number(ctx.params.id), { n: lignes.length });
  return { ok: true };
});
// Convocations envoyées (WhatsApp) : on garde la date pour savoir qui a déjà été prévenu
route("POST", "/reunions/:id/convoques", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const ids = await idsParticipants(ctx.body.personnel_ids);
  if (!ids?.length) return { ok: true };
  await q("update app.reunion_participants set convoque_le=now() where reunion_id=$1 and personnel_id = any($2::int[])", [ctx.params.id, tableau(ids)]);
  return { ok: true };
});

// Décisions et suivi : chaque décision a un responsable, une échéance et un statut
const COLS_ACTION = ["libelle", "responsable_id", "echeance", "statut", "note"];
const actionValide = (d) => {
  if (d.statut && !STATUTS_ACTION.includes(d.statut)) fail(400, "Statut invalide.");
  if ("libelle" in d) requis(d, [["libelle", "La décision"]]);
  return d;
};
route("GET", "/reunion-actions", async (ctx) => {
  await schemaReunions();
  const w = ["1=1"], p = [];
  if (!gereReunions(ctx.user)) { p.push(tableau(await mesFiches(ctx))); w.push(`a.responsable_id = any($${p.length}::int[])`); }
  if (ctx.query.statut === "ouvertes") w.push("a.statut<>'fait'");
  return q(`select a.*, e.prenom || ' ' || e.nom as responsable, r.titre as reunion, r.date_reunion, r.type as reunion_type
    from app.reunion_actions a join app.reunions r on r.id=a.reunion_id left join app.enseignants e on e.id=a.responsable_id
    where ${w.join(" and ")} order by a.statut='fait', a.echeance nulls last, r.date_reunion desc, a.id limit 500`, p);
});
route("POST", "/reunions/:id/actions", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const d = actionValide(pick(ctx.body, COLS_ACTION));
  requis(d, [["libelle", "La décision"]]);
  d.reunion_id = Number(ctx.params.id);
  const r = await one(...insertSql("app.reunion_actions", d));
  await journal(ctx, "creation", "decision_reunion", r.id, { reunion_id: r.reunion_id, libelle: r.libelle });
  return r;
});
route("PUT", "/reunion-actions/:id", async (ctx) => {
  await schemaReunions();
  const a = await one("select * from app.reunion_actions where id=$1", [ctx.params.id]);
  if (!a) fail(404, "Décision introuvable.");
  let d;
  if (gereReunions(ctx.user)) d = actionValide(pick(ctx.body, COLS_ACTION));
  else {
    // Le responsable d'une décision peut seulement en changer l'avancement et ajouter une note
    if (!(await mesFiches(ctx)).includes(a.responsable_id)) fail(403, "Seul le responsable de cette décision peut la mettre à jour.");
    d = actionValide(pick(ctx.body, ["statut", "note"]));
  }
  const r = await one(...updateSql("app.reunion_actions", a.id, d, ", updated_at=now()"));
  await journal(ctx, "modification", "decision_reunion", r.id, { statut: r.statut });
  return r;
});
route("DELETE", "/reunion-actions/:id", async (ctx) => {
  exigeReunions(ctx);
  await schemaReunions();
  const r = await one("delete from app.reunion_actions where id=$1 returning id, reunion_id, libelle", [ctx.params.id]);
  if (!r) fail(404, "Décision introuvable.");
  await journal(ctx, "suppression", "decision_reunion", r.id, r);
  return { ok: true };
});
// Personnel à convoquer (pour la direction)
route("GET", "/reunions-personnel", async (ctx) => {
  exigeReunions(ctx);
  return q(`select e.id, e.nom, e.prenom, e.service, e.autres_services, e.poste, e.telephone, e.statut, e.utilisateur_id is not null as a_compte
    from app.enseignants e where coalesce(e.statut,'actif')='actif'
    order by array_position(string_to_array($1,','), coalesce(e.service,'autre')), e.nom, e.prenom`, [SERVICES_PERSO.join(",")]);
});

// ═══ ANNONCES : informations de l'école pour le personnel et les parents ═══
// Publiées par la direction / le secrétariat (droit « annonces.ecrire »). Le personnel les lit dans le logiciel,
// les parents dans l'espace parents (toutes les classes ou certaines). On garde qui les a lues.
let tablesAnnonces = null;
const schemaAnnonces = () => (tablesAnnonces ||= tx([
  [`create table if not exists app.annonces (
    id serial primary key, titre text not null, contenu text, importance text not null default 'normale', epinglee boolean not null default false,
    pour_personnel text, pour_parents boolean not null default false, classes integer[] not null default '{}',
    expire_le date, fichier bytea, fichier_nom text, fichier_type text, fichier_taille integer, fichier_jeton text unique,
    auteur_id integer references app.utilisateurs(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now())`],
  [`create table if not exists app.annonces_lectures (annonce_id integer not null references app.annonces(id) on delete cascade,
    utilisateur_id integer not null references app.utilisateurs(id) on delete cascade, lu_le timestamptz not null default now(), primary key (annonce_id, utilisateur_id))`],
  [`create table if not exists app.annonces_lectures_parents (annonce_id integer not null references app.annonces(id) on delete cascade,
    eleve_id integer not null references app.eleves(id) on delete cascade, lu_le timestamptz not null default now(), primary key (annonce_id, eleve_id))`],
]).catch((e) => { tablesAnnonces = null; throw e; }));
const CIBLES_PERSO = ["tous", "enseignants", "administration"];
const gereAnnonces = (u) => peut(u, "annonces.ecrire") || peut(u, "etablissement.ecrire");
const exigeAnnonces = (ctx) => { if (!gereAnnonces(ctx.user)) fail(403, "Seuls la direction et le secrétariat publient les annonces."); };
// Un compte « enseignant » est limité à sa classe (ou a le rôle professeur) ; les autres comptes sont l'administration.
const estEnseignant = (u) => u.role === "professeur" || (!!u.classe_seule && u.role !== "admin");
const ciblesDe = (u) => ["tous", estEnseignant(u) ? "enseignants" : "administration"];
const COLS_ANNONCE = "a.id, a.titre, a.contenu, a.importance, a.epinglee, a.pour_personnel, a.pour_parents, array_to_json(a.classes) as classes, a.expire_le, a.fichier_nom, a.fichier_type, a.fichier_taille, a.fichier_jeton, a.created_at, a.updated_at";
const enCours = "(a.expire_le is null or a.expire_le >= current_date)";
const annonceValide = async (b) => {
  const d = {};
  if ("titre" in b) { d.titre = String(b.titre || "").trim().slice(0, 200); if (!d.titre) fail(400, "Le titre est obligatoire."); }
  if ("contenu" in b) d.contenu = b.contenu ? String(b.contenu).slice(0, 20000) : null;
  if ("importance" in b) d.importance = b.importance === "importante" ? "importante" : "normale";
  if ("epinglee" in b) d.epinglee = !!b.epinglee;
  if ("pour_personnel" in b) d.pour_personnel = CIBLES_PERSO.includes(b.pour_personnel) ? b.pour_personnel : null;
  if ("pour_parents" in b) d.pour_parents = !!b.pour_parents;
  if ("classes" in b) d.classes = `{${(Array.isArray(b.classes) ? b.classes : []).map(Number).filter(Boolean).join(",")}}`;
  if ("expire_le" in b) d.expire_le = b.expire_le || null;
  if (b.fichier === null) Object.assign(d, { fichier: null, fichier_nom: null, fichier_type: null, fichier_taille: null, fichier_jeton: null });
  else if (b.fichier) {
    const m = /^data:([\w.+\/-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(b.fichier));
    if (!m || !PARTAGE_TYPES[m[1]]) fail(400, "Type de fichier non accepté : PDF, photo (JPEG, PNG), Word, Excel ou PowerPoint.");
    const taille = Math.floor((m[2].length * 3) / 4);
    if (taille > PARTAGE_MAX) fail(400, "Fichier trop lourd : 3 Mo au maximum.");
    let nom = String(b.fichier_nom || "document").replace(/[\\/:*?"<>|\r\n]/g, "_").trim().slice(0, 120) || "document";
    if (!nom.toLowerCase().endsWith("." + PARTAGE_TYPES[m[1]])) nom += "." + PARTAGE_TYPES[m[1]];
    Object.assign(d, { fichier: m[2], fichier_nom: nom, fichier_type: m[1], fichier_taille: taille, fichier_jeton: crypto.randomBytes(18).toString("base64url") });
  }
  return d;
};
// insert/update avec le fichier décodé côté base (decode(...,'base64'))
const ecrireAnnonce = async (id, d) => {
  const k = Object.keys(d);
  const val = (c, i) => (c === "fichier" && d.fichier ? `decode($${i},'base64')` : c === "classes" ? `$${i}::int[]` : `$${i}`);
  const params = k.map((c) => d[c]);
  if (id == null) return one(`insert into app.annonces (${k.join(",")}) values (${k.map((c, i) => val(c, i + 1)).join(",")}) returning id`, params);
  if (!k.length) fail(400, "Rien à modifier.");
  return one(`update app.annonces set ${k.map((c, i) => `${c}=${val(c, i + 1)}`).join(",")}, updated_at=now() where id=$${k.length + 1} returning id`, [...params, id]);
};
const nomsClasses = async (rows) => {
  const ids = [...new Set(rows.flatMap((r) => r.classes || []))];
  if (!ids.length) return rows;
  const cl = Object.fromEntries((await q(`select id, nom from app.classes where id = any($1::int[])`, [`{${ids.join(",")}}`])).map((c) => [c.id, c.nom]));
  return rows.map((r) => ({ ...r, classes_noms: (r.classes || []).map((i) => cl[i]).filter(Boolean) }));
};

route("GET", "/annonces", async (ctx) => {
  await schemaAnnonces();
  const gere = gereAnnonces(ctx.user);
  const p = [ctx.user.id];
  const w = gere ? (ctx.query.archives ? "true" : enCours) : `${enCours} and a.pour_personnel = any($2::text[])`;
  if (!gere) p.push(`{${ciblesDe(ctx.user).join(",")}}`);
  const rows = await q(`select ${COLS_ANNONCE}, u.prenom || ' ' || u.nom as auteur,
      exists (select 1 from app.annonces_lectures l where l.annonce_id=a.id and l.utilisateur_id=$1) as lue
      ${gere ? `, (select count(*)::int from app.annonces_lectures l where l.annonce_id=a.id) as lectures_personnel,
        (select count(*)::int from app.annonces_lectures_parents l where l.annonce_id=a.id) as lectures_parents` : ""}
    from app.annonces a left join app.utilisateurs u on u.id=a.auteur_id
    where ${w} order by a.epinglee desc, a.created_at desc limit 300`, p);
  return { rows: await nomsClasses(rows), gere };
});
route("GET", "/annonces/non-lues", async (ctx) => {
  await schemaAnnonces();
  const r = await one(`select count(*)::int as n from app.annonces a where ${enCours} and a.pour_personnel = any($2::text[])
    and not exists (select 1 from app.annonces_lectures l where l.annonce_id=a.id and l.utilisateur_id=$1)`, [ctx.user.id, `{${ciblesDe(ctx.user).join(",")}}`]);
  return { n: r?.n || 0 };
});
route("POST", "/annonces/:id/lu", async (ctx) => {
  await schemaAnnonces();
  await q("insert into app.annonces_lectures (annonce_id, utilisateur_id) select id, $2 from app.annonces where id=$1 on conflict do nothing", [ctx.params.id, ctx.user.id]);
  return { ok: true };
});
route("GET", "/annonces/:id/lecteurs", async (ctx) => {
  exigeAnnonces(ctx);
  await schemaAnnonces();
  const [perso, parents] = await tx([
    [`select u.prenom || ' ' || u.nom as nom, u.role, l.lu_le from app.annonces_lectures l join app.utilisateurs u on u.id=l.utilisateur_id where l.annonce_id=$1 order by l.lu_le desc`, [ctx.params.id]],
    [`select e.prenom || ' ' || e.nom as nom, c.nom as classe, l.lu_le from app.annonces_lectures_parents l join app.eleves e on e.id=l.eleve_id
      left join app.inscriptions i on i.eleve_id=e.id and i.statut='active' and i.annee_id=(select id from app.annees where active)
      left join app.classes c on c.id=i.classe_id where l.annonce_id=$1 order by l.lu_le desc`, [ctx.params.id]],
  ]);
  return { personnel: perso, parents };
});
route("POST", "/annonces", async (ctx) => {
  exigeAnnonces(ctx);
  await schemaAnnonces();
  const d = await annonceValide({ titre: "", ...ctx.body });
  if (!d.pour_personnel && !d.pour_parents) fail(400, "Choisissez qui reçoit l'annonce : le personnel, les parents, ou les deux.");
  d.auteur_id = ctx.user.id;
  const r = await ecrireAnnonce(null, d);
  await q("insert into app.annonces_lectures (annonce_id, utilisateur_id) values ($1,$2) on conflict do nothing", [r.id, ctx.user.id]);
  await journal(ctx, "creation", "annonce", r.id, { titre: d.titre, personnel: d.pour_personnel, parents: d.pour_parents });
  return r;
});
route("PUT", "/annonces/:id", async (ctx) => {
  exigeAnnonces(ctx);
  await schemaAnnonces();
  const r = await ecrireAnnonce(ctx.params.id, await annonceValide(ctx.body));
  if (!r) fail(404, "Annonce introuvable.");
  await journal(ctx, "modification", "annonce", r.id);
  return r;
});
route("DELETE", "/annonces/:id", async (ctx) => {
  exigeAnnonces(ctx);
  await schemaAnnonces();
  const r = await one("delete from app.annonces where id=$1 returning id, titre", [ctx.params.id]);
  if (!r) fail(404, "Annonce introuvable.");
  await journal(ctx, "suppression", "annonce", r.id, { titre: r.titre });
  return { ok: true };
});
// Pièce jointe : lien public avec un jeton secret (comme les documents envoyés aux parents)
route("GET", "/annonces/fichier/:jeton", async (ctx) => {
  await schemaAnnonces();
  const r = await one("select fichier_nom as nom, fichier_type as type_mime, encode(fichier,'base64') as b64 from app.annonces where fichier_jeton=$1 and fichier is not null", [ctx.params.jeton]);
  if (!r) return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:system-ui;padding:32px;text-align:center"><h2>Document introuvable</h2><p>Cette pièce jointe a été retirée. Merci de contacter l'école.</p></body>`,
    { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", ...CORS } });
  const inline = r.type_mime === "application/pdf" || r.type_mime.startsWith("image/");
  return new Response(Buffer.from(r.b64, "base64"), { status: 200, headers: {
    "Content-Type": r.type_mime, "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(r.nom)}`,
    "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Referrer-Policy": "no-referrer", ...CORS,
  } });
}, { public: true });
// Espace parents : annonces pour toutes les classes ou pour la classe de l'enfant
const annoncesParent = async (eleveId, classeId) => {
  await schemaAnnonces();
  return q(`select ${COLS_ANNONCE}, exists (select 1 from app.annonces_lectures_parents l where l.annonce_id=a.id and l.eleve_id=$1) as lue
    from app.annonces a where ${enCours} and a.pour_parents and (cardinality(a.classes)=0 or $2::int = any(a.classes))
    order by a.epinglee desc, a.created_at desc limit 50`, [eleveId, classeId || 0]);
};
route("POST", "/parents/annonces/lu", async (ctx) => {
  const id = await lireParent(ctx.token);
  await schemaAnnonces();
  const ids = (Array.isArray(ctx.body.ids) ? ctx.body.ids : []).map(Number).filter(Boolean);
  if (ids.length) await q("insert into app.annonces_lectures_parents (annonce_id, eleve_id) select x, $2 from unnest($1::int[]) x join app.annonces a on a.id=x and a.pour_parents on conflict do nothing", [`{${ids.join(",")}}`, id]);
  return { ok: true };
}, { public: true });

// ═══════════════════════════════════════════════════════════════════════════
//  PLANETE 3 : préparer ce que l'école déclare sur la plateforme de l'État
//  (élèves au format d'import, contrôles, fiche établissement, personnel).
// ═══════════════════════════════════════════════════════════════════════════
const plOk = (fn, ...a) => { try { return fn(...a); } catch (e) { fail(e.status || 400, e.message); } };
// Les colonnes PLANETE s'ajoutent une seule fois, par la direction (bouton « Activer PLANETE » de la page PLANETE).
// Tant qu'elles n'existent pas, les champs PLANETE sont ignorés et tout le reste fonctionne comme avant.
const COLS_PLANETE_SQL = [
  "alter table app.eleves add column if not exists extrait_naissance boolean",
  "alter table app.eleves add column if not exists nationalite text",
  "alter table app.eleves add column if not exists langue int",
  "alter table app.eleves add column if not exists orphelin int",
  "alter table app.eleves add column if not exists handicap int",
  "alter table app.eleves add column if not exists motif_entree int",
  "alter table app.eleves add column if not exists statut_planete int",
  "alter table app.classes add column if not exists niveau_planete text",
  "alter table app.classes add column if not exists type_classe text",
  "alter table app.enseignants add column if not exists corps text",
  "alter table app.enseignants add column if not exists statut_agent text",
  "alter table app.etablissement add column if not exists planete jsonb not null default '{}'",
  "alter table app.enseignants add column if not exists ien text, add column if not exists matricule text, add column if not exists date_naissance date, add column if not exists lieu_naissance text, add column if not exists email_pro text, add column if not exists grade text, add column if not exists code_specialite text, add column if not exists categorie_planete text",
  // Cahier journal par créneau et remédiation (tables nouvelles, vides au départ).
  "create table if not exists app.cahier_textes (id integer generated by default as identity primary key, classe_id integer not null references app.classes(id) on delete cascade, matiere_id integer references app.matieres(id) on delete set null, enseignant_id integer references app.enseignants(id) on delete set null, date_seance date not null default current_date, contenu text not null, devoirs text, pour_le date, created_by integer, created_at timestamptz default now())",
  "alter table app.cahier_textes add column if not exists emploi_id integer",
  "create table if not exists app.positionnements (id integer generated by default as identity primary key, inscription_id integer not null references app.inscriptions(id) on delete cascade, domaine text not null, periode text not null default 'debut', niveau text not null, date_test date not null default current_date, saisi_par integer, created_at timestamptz default now(), unique (inscription_id, domaine, periode))",
];
let PLANETE_PRET = false;
const planetePret = async () => {
  if (!PLANETE_PRET) {
    const r = await one(`select count(*)::int as n from information_schema.columns where table_schema='app' and (
      (table_name='eleves' and column_name='statut_planete') or (table_name='classes' and column_name='type_classe')
      or (table_name='enseignants' and column_name='statut_agent') or (table_name='etablissement' and column_name='planete')
      or (table_name='enseignants' and column_name='categorie_planete'))`);
    PLANETE_PRET = r?.n === 5;
  }
  return PLANETE_PRET;
};
const CHAMPS_V12 = { eleves: PL.CHAMPS_ELEVE, classes: ["niveau_planete", "type_classe"], enseignants: ["corps", "statut_agent", ...PL.CHAMPS_AGENT] };
const sansV12 = async (d, table) => { if (!(await planetePret())) for (const k of CHAMPS_V12[table]) delete d[k]; return d; };
const colsClasse = async () => ((await planetePret()) ? COLS_CLASSE : COLS_CLASSE.filter((c) => !CHAMPS_V12.classes.includes(c)));
// Cahier journal et remédiation : ajoutés par la même activation (rejouable, rien n'est effacé).
let SUIVI_PRET = false;
const suiviPret = async () => {
  if (!SUIVI_PRET) {
    const r = await one(`select to_regclass('app.positionnements') is not null as p, exists (select 1 from information_schema.columns where table_schema='app' and table_name='cahier_textes' and column_name='emploi_id') as c`);
    SUIVI_PRET = !!(r?.p && r?.c);
  }
  return SUIVI_PRET;
};
const cahierPret = suiviPret, remediationPrete = suiviPret;
// Programme officiel et manuels : tables ajoutées une fois par la direction (bouton « Activer », rien n'est effacé).
let PROGRAMME_PRET = false;
const programmePret = async () => {
  if (!PROGRAMME_PRET) {
    const r = await one(`select to_regclass('app.programme_objectifs') is not null and to_regclass('app.programme_repartition') is not null
      and to_regclass('app.programme_manuels') is not null as t,
      exists (select 1 from information_schema.columns where table_schema='app' and table_name='cahier_textes' and column_name='objectif_id') as c`);
    PROGRAMME_PRET = !!(r?.t && r?.c);
  }
  return PROGRAMME_PRET;
};
const SQL_PROGRAMME = [
  "create table if not exists app.programme_objectifs (id integer generated by default as identity primary key, niveau text not null, activite text not null, palier integer, ordre integer not null default 0, intitule text not null, contenus text, seances integer, base_code text, actif boolean not null default true, created_at timestamptz not null default now())",
  "create unique index if not exists programme_objectifs_base_code on app.programme_objectifs (base_code) where base_code is not null",
  "create index if not exists programme_objectifs_niveau on app.programme_objectifs (niveau, activite, ordre)",
  "create table if not exists app.programme_repartition (classe_id integer not null references app.classes(id) on delete cascade, objectif_id integer not null references app.programme_objectifs(id) on delete cascade, mois text not null check (mois ~ '^[0-9]{4}-[0-9]{2}$'), primary key (classe_id, objectif_id))",
  "create table if not exists app.programme_manuels (id integer generated by default as identity primary key, niveau text not null, discipline text not null, titre text not null, editeur text, edition text, isbn text, note text, a_fournir boolean not null default true, ordre integer not null default 0, created_at timestamptz not null default now())",
  "alter table app.cahier_textes add column if not exists objectif_id integer references app.programme_objectifs(id) on delete set null",
  "create index if not exists cahier_textes_objectif on app.cahier_textes (classe_id, objectif_id) where objectif_id is not null",
];
const exigePlanete = async () => { if (!(await planetePret())) fail(409, "PLANETE n'est pas encore activé : la direction l'active une fois depuis la page PLANETE."); };
route("POST", "/planete/activer", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await tx(COLS_PLANETE_SQL.map((x) => [x]));
  PLANETE_PRET = false; SUIVI_PRET = false;
  await planetePret();
  return { ok: true };
});
const verifClassePl = async (d) => { await sansV12(d, "classes"); controleClassePl(d); };
const controleClassePl = (d) => {
  if ("niveau_planete" in d && d.niveau_planete != null && !PL.NIVEAUX.includes(d.niveau_planete)) fail(400, "Niveau PLANETE invalide (PS, MS, GS, CI, CP, CE1, CE2, CM1 ou CM2).");
  if ("type_classe" in d && d.type_classe != null && !PL.CODES.type_classe[d.type_classe]) fail(400, "Type de classe : flux unique ou multigrade.");
};
const verifAgentPl = async (d) => {
  await sansV12(d, "enseignants");
  if ("statut_agent" in d && d.statut_agent != null && !PL.STATUTS_AGENT.includes(d.statut_agent)) fail(400, "Statut de l'agent : titulaire ou contractuel.");
  if ("corps" in d && d.corps != null) d.corps = String(d.corps).trim().slice(0, 120) || null;
  Object.assign(d, plOk(PL.valeursAgent, d));
};
const verifElevePl = async (d) => (await sansV12(d, "eleves"), Object.assign(d, plOk(PL.valeursEleve, d)));

const donneesPlanete = async (ctx) => {
  await exigePlanete();
  const annee = await anneeCourante(ctx.query?.annee_id);
  if (!annee) fail(400, "Aucune année scolaire active : activez l'année en cours dans les paramètres.");
  const [[a], eleves, classes, [etab]] = await tx([
    ["select id, libelle, debut::text as debut, fin::text as fin from app.annees where id=$1", [annee]],
    [`select e.id, e.matricule, e.prenom, e.nom, e.sexe, e.date_naissance::text as date_naissance, e.lieu_naissance, e.extrait_naissance,
        e.nationalite, e.langue, e.orphelin, e.handicap, e.motif_entree, e.statut_planete, i.classe_id, i.type as type_inscription,
        (select p.classe_id from app.inscriptions p join app.annees ap on ap.id=p.annee_id
          where p.eleve_id=e.id and ap.debut < a.debut order by ap.debut desc limit 1) as classe_avant
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id join app.annees a on a.id=i.annee_id
      where i.annee_id=$1 and i.statut='active' order by e.nom, e.prenom`, [annee]],
    ["select id, nom, cycle, ordre, niveau_planete, type_classe, annee_id from app.classes order by ordre, nom"],
    ["select nom, ville, adresse, telephones, email, directeur, planete from app.etablissement where id=1"],
  ]);
  if (!a) fail(404, "Année scolaire introuvable.");
  const ok = await classesAutorisees(ctx);
  let el = ok ? eleves.filter((e) => ok.includes(e.classe_id)) : eleves;
  let cl = ok ? classes.filter((c) => c.annee_id !== annee || ok.includes(c.id)) : classes;
  // Élémentaire et préscolaire séparés, comme sur PLANETE (?cycle=elementaire|prescolaire ; sans : toute l'école).
  const cycleDe = new Map(cl.map((c) => [c.id, PL.cycleClasse(c)]));
  const cycles = { elementaire: 0, prescolaire: 0 };
  for (const e of el) { const k = cycleDe.get(e.classe_id); if (k in cycles) cycles[k]++; }
  const cycle = PL.CYCLES_PLANETE.includes(ctx.query?.cycle) ? ctx.query.cycle : null;
  if (cycle) {
    el = el.filter((e) => cycleDe.get(e.classe_id) === cycle);
    cl = cl.filter((c) => c.annee_id !== annee || cycleDe.get(c.id) === cycle);
  }
  return { annee: a, etab: etab || {}, cycle, cycles, s: PL.synthese(el, cl, annee, `${a.debut.slice(0, 4)}-12-31`) };
};

// Personnel tel que PLANETE le compte : administratif / enseignant (H / F), titulaires / contractuels, corps.
const personnelPlanete = async () => {
  const rows = await q("select id, prenom, nom, sexe, service, poste, corps, statut_agent, contrat, date_naissance from app.enseignants where statut='actif' order by nom, prenom");
  const cats = { administratif: { h: 0, f: 0 }, enseignant: { h: 0, f: 0 }, service: { h: 0, f: 0 } };
  let titulaires = 0, contractuels = 0;
  const a_completer = [];
  for (const p of rows) {
    const cat = PL.categoriePersonnel(p.service);
    cats[cat][p.sexe === "F" ? "f" : "h"]++;
    if (cat === "enseignant") { if (p.statut_agent === "titulaire") titulaires++; else if (p.statut_agent === "contractuel") contractuels++; }
    const manque = [];
    if (!p.sexe) manque.push("sexe");
    if (cat !== "service" && !p.corps) manque.push("corps");
    if (cat === "enseignant" && !p.statut_agent) manque.push("titulaire ou contractuel");
    if (!p.date_naissance) manque.push("date de naissance");
    if (manque.length) a_completer.push({ id: p.id, prenom: p.prenom, nom: p.nom, categorie: cat, manque });
  }
  return { total: rows.length, categories: cats, titulaires, contractuels, a_completer };
};

const alerteEleve = (x, classes) => ({ id: x.id, prenom: x.prenom, nom: x.nom, classe: classes.get(x.classe_id) || "", date_naissance: x.date_naissance, age: x.age, controle: x.controle_date });

route("GET", "/planete", async (ctx) => {
  exige(ctx, "eleves.lire");
  const { annee, etab, s, cycle, cycles } = await donneesPlanete(ctx);
  const noms = new Map(s.classes.map((c) => [c.id, c.nom]));
  const fiche = etab.planete || {};
  const limite = (l) => l.slice(0, 400);
  return {
    annee, ecole: { nom: etab.nom, ville: etab.ville, adresse: etab.adresse, telephones: etab.telephones, email: etab.email, directeur: etab.directeur },
    cycle, cycles, fiche, remplie: PL.ficheRemplie(fiche), classes: s.classes, totaux: s.totaux,
    alertes: {
      sans_extrait: limite(s.lignes.filter((x) => x.extrait_naissance === false).map((x) => alerteEleve(x, noms))),
      dates: limite(s.lignes.filter((x) => x.controle_date === "invalide" || x.controle_date === "manquante").map((x) => alerteEleve(x, noms))),
      a_verifier: limite(s.lignes.filter((x) => x.controle_date === "a_verifier").map((x) => alerteEleve(x, noms))),
    },
    personnel: peutVoirPersonnel(ctx.user) ? await personnelPlanete() : null,
  };
});

// Résumé pour le tableau de bord (alerte « régularisation des données élèves »).
// Liste du personnel au format de l'export « Personnel » de PLANETE (liste + statistiques).
route("GET", "/planete/personnel", async (ctx) => {
  exige(ctx, "eleves.lire");
  if (!peutVoirPersonnel(ctx.user)) fail(403, "Vous n'avez pas accès au personnel.");
  await exigePlanete();
  const aid = await anneeCourante(ctx.query?.annee_id);
  const annee = aid ? await one("select libelle from app.annees where id=$1", [aid]) : null;
  const etab = await one("select nom, planete from app.etablissement where id=1");
  const rows = await q(`select prenom, nom, sexe, date_naissance::text as date_naissance, lieu_naissance, telephone, email, email_pro, ien, matricule,
      corps, grade, poste, service, code_specialite, specialite, categorie_planete, statut_agent, contrat
    from app.enseignants where statut='actif' order by nom, prenom`);
  const ref = new Date().toISOString().slice(0, 10);
  return { ecole: etab?.planete?.nom_planete || String(etab?.nom || "").toUpperCase(), annee: annee?.libelle || "", date: ref, ...PL.personnelFormatPlanete(rows, ref) };
});
route("GET", "/planete/resume", async (ctx) => {
  exige(ctx, "eleves.lire");
  if (!(await planetePret())) return { pas_pret: true };
  const { etab, s } = await donneesPlanete(ctx);
  return { totaux: s.totaux, code_ecole: etab.planete?.code_ecole || null, remplie: PL.ficheRemplie(etab.planete || {}) };
});

// Élèves d'une classe (ou de toutes) avec leurs informations PLANETE : saisie rapide et export.
route("GET", "/planete/eleves", async (ctx) => {
  exige(ctx, "eleves.lire");
  const { annee, etab, s } = await donneesPlanete(ctx);
  const cid = ctx.query.classe_id ? Number(ctx.query.classe_id) : null;
  const lignes = s.lignes.filter((x) => !cid || x.classe_id === cid).map((x) => ({
    id: x.id, matricule: x.matricule, prenom: x.prenom, nom: x.nom, sexe: x.sexe, date_naissance: x.date_naissance, lieu_naissance: x.lieu_naissance,
    age: x.age, extrait_naissance: x.extrait_naissance, nationalite: x.nationalite, langue: x.langue, orphelin: x.orphelin, handicap: x.handicap,
    motif_entree: x.motif_entree, statut_planete: x.statut_planete, statut: x.statut, niveau: x.niveau, classe_id: x.classe_id, controle_date: x.controle_date,
    manque: x.manque,
  }));
  return { annee, ecole: { nom: etab.nom, code_ecole: etab.planete?.code_ecole || null }, classes: s.classes, eleves: lignes };
});

// Saisie groupée : extrait de naissance, statut, nationalité… (et date / lieu de naissance pour corriger).
route("PUT", "/planete/eleves", async (ctx) => {
  exige(ctx, "eleves.ecrire");
  await exigePlanete();
  const liste = Array.isArray(ctx.body?.eleves) ? ctx.body.eleves : [];
  if (!liste.length) fail(400, "Rien à enregistrer.");
  if (liste.length > 600) fail(400, "Trop d'élèves à la fois (600 au plus).");
  const ok = await classesAutorisees(ctx);
  if (ok) {
    const ids = liste.map((x) => Number(x.id)).filter(Number.isInteger);
    const r = await q("select distinct eleve_id from app.inscriptions where eleve_id = any($1::int[]) and classe_id = any($2::int[])", [`{${ids.join(",")}}`, `{${ok.join(",")}}`]);
    if (r.length !== new Set(ids).size) fail(403, "Vous n'avez accès qu'aux élèves de votre classe.");
  }
  const ops = [];
  for (const x of liste) {
    const id = Number(x.id);
    if (!Number.isInteger(id)) fail(400, "Élève invalide.");
    const d = plOk(PL.valeursEleve, x);
    if ("lieu_naissance" in x) d.lieu_naissance = x.lieu_naissance == null ? null : String(x.lieu_naissance).trim().slice(0, 120) || null;
    if ("date_naissance" in x) {
      const v = x.date_naissance ? String(x.date_naissance).slice(0, 10) : null;
      if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail(400, "Date de naissance : format aaaa-mm-jj.");
      d.date_naissance = v;
    }
    if ("sexe" in x) { if (x.sexe != null && !["F", "M"].includes(x.sexe)) fail(400, "Sexe : F ou M."); d.sexe = x.sexe; }
    if (Object.keys(d).length) ops.push(updateSql("app.eleves", id, d, ", updated_at=now()"));
  }
  if (!ops.length) fail(400, "Rien à enregistrer.");
  await tx(ops);
  await journal(ctx, "modification_planete", "eleve", null, { eleves: ops.length });
  return { ok: true, eleves: ops.length };
});

route("PUT", "/planete/fiche", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await exigePlanete();
  const f = plOk(PL.ficheValide, ctx.body || {});
  if (!Object.keys(f).length) fail(400, "Rien à enregistrer.");
  const r = await one("update app.etablissement set planete = coalesce(planete, '{}'::jsonb) || $1::jsonb, updated_at=now() where id=1 returning planete", [f]);
  await journal(ctx, "modification_planete", "etablissement", 1, { champs: Object.keys(f) });
  return { fiche: r.planete, remplie: PL.ficheRemplie(r.planete) };
});

// Niveau PLANETE et type de chaque classe (en une fois).
route("PUT", "/planete/classes", async (ctx) => {
  exige(ctx, "classes.ecrire");
  await exigePlanete();
  const liste = Array.isArray(ctx.body?.classes) ? ctx.body.classes : [];
  const ops = liste.map((x) => {
    const d = pick(x, ["niveau_planete", "type_classe"]);
    controleClassePl(d);
    if (!Number.isInteger(Number(x.id)) || !Object.keys(d).length) fail(400, "Classe invalide.");
    return updateSql("app.classes", Number(x.id), d);
  });
  if (!ops.length) fail(400, "Rien à enregistrer.");
  await tx(ops);
  await journal(ctx, "modification_planete", "classe", null, { classes: ops.length });
  return { ok: true };
});

// ═══ PLANETE : suivi pédagogique (emploi du temps, cahier journal, compositions, remédiation) ═══
// Lit ce que l'école saisit déjà (emploi du temps, appel, absences, cahier de textes, notes) : rien n'est saisi deux fois.
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);
// Classes de l'année en cours pour un cycle PLANETE (élémentaire / préscolaire), avec titulaire et effectif.
const classesSuivi = async (ctx) => {
  const annee = await anneeCourante(ctx.query?.annee_id);
  if (!annee) fail(400, "Aucune année scolaire active : activez l'année en cours dans les paramètres.");
  const rows = await q(`select c.id, c.nom, c.cycle, c.ordre, c.niveau_planete, e.prenom || ' ' || e.nom as enseignant,
      (select count(*)::int from app.inscriptions i where i.classe_id=c.id and i.statut='active') as effectif
    from app.classes c left join app.enseignants e on e.id=c.titulaire_id where c.annee_id=$1 order by c.ordre, c.nom`, [annee]);
  const ok = await classesAutorisees(ctx);
  const cycle = PL.CYCLES_PLANETE.includes(ctx.query?.cycle) ? ctx.query.cycle : null;
  const cl = rows.filter((c) => (!ok || ok.includes(c.id)) && (!cycle || PL.cycleClasse(c) === cycle)).map((c) => ({ ...c, niveau: PL.niveauDe(c) }));
  return { annee, classes: cl, ids: `{${cl.map((c) => c.id).join(",") || 0}}`, effectifs: new Map(cl.map((c) => [c.id, Number(c.effectif) || 0])) };
};
const semaineDemandee = (ctx) => PL.semaineDe(ctx.query?.semaine || aujourdhuiIso());

// Tableau de suivi de la semaine : cahier journal, appel, absences des élèves et du personnel, visa.
route("GET", "/planete/suivi", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  const { classes, ids, effectifs } = await classesSuivi(ctx);
  const sem = semaineDemandee(ctx);
  const cahierOk = await cahierPret();
  const [creneaux, cahier, appels, absences, visas, agents] = await tx([
    ["select id, classe_id, jour from app.emploi_temps where classe_id = any($1::int[])", [ids]],
    cahierOk
      ? ["select classe_id, to_char(created_at, 'YYYY-MM-DD HH24:MI') as saisi_le from app.cahier_textes where classe_id = any($1::int[]) and date_seance between $2 and $3", [ids, sem.lundi, sem.vendredi]]
      : ["select null::int as classe_id, null as saisi_le where false"],
    [`select distinct entite_id as classe_id, details->>'date' as date from app.journal where action='appel' and entite='classe'
      and entite_id = any($1::int[]) and details->>'date' between $2 and $3`, [ids, sem.lundi, sem.vendredi]],
    [`select i.classe_id, a.type from app.absences a join app.inscriptions i on i.id=a.inscription_id
      where i.classe_id = any($1::int[]) and a.date_absence between $2 and $3`, [ids, sem.lundi, sem.vendredi]],
    [`select distinct on (j.entite_id) j.entite_id as classe_id, j.action, to_char(j.created_at, 'YYYY-MM-DD HH24:MI') as le,
        coalesce(u.prenom || ' ' || u.nom, '') as par
      from app.journal j left join app.utilisateurs u on u.id=j.utilisateur_id
      where j.action in ('visa_cahier', 'visa_retire') and j.entite='classe' and j.entite_id = any($1::int[]) and j.details->>'semaine'=$2
      order by j.entite_id, j.created_at desc, j.id desc`, [ids, sem.lundi]],
    [`select type, count(*)::int as n from app.personnel_absences where date_debut <= $2 and coalesce(date_fin, date_debut) >= $1 group by type`, [sem.lundi, sem.vendredi]],
  ]);
  const s = PL.suiviCahier({
    classes, creneaux, cahier, appels, absences, effectifs, semaine: sem, aujourdhui: aujourdhuiIso(),
    visas: visas.filter((v) => v.action === "visa_cahier").map((v) => ({ classe_id: v.classe_id, le: v.le, par: v.par })),
  });
  const ag = { absences: 0, retards: 0 };
  for (const r of agents) ag[r.type === "retard" ? "retards" : "absences"] += r.n;
  return { ...s, agents: peutVoirPersonnel(ctx.user) ? ag : null, cahier_pret: cahierOk, peut_viser: peut(ctx.user, "etablissement.ecrire") };
});

// Visa du directeur sur le cahier journal d'une classe pour une semaine (ou retrait du visa).
route("POST", "/planete/visa", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await exigePlanete();
  const cid = Number(ctx.body?.classe_id);
  if (!Number.isInteger(cid)) fail(400, "Classe invalide.");
  if (!(await one("select id from app.classes where id=$1", [cid]))) fail(404, "Classe introuvable.");
  const sem = PL.semaineDe(ctx.body?.semaine);
  await journal(ctx, ctx.body?.retirer ? "visa_retire" : "visa_cahier", "classe", cid, { semaine: sem.lundi });
  return { ok: true, semaine: sem.lundi };
});

// Cahier journal d'une classe pour une semaine : créneaux de l'emploi du temps et activité renseignée pour chacun.
route("GET", "/planete/cahier", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  requis(ctx.query, [["classe_id", "La classe"]]);
  await verifierClasse(ctx, ctx.query.classe_id);
  const sem = semaineDemandee(ctx);
  const cahierOk = await cahierPret();
  const [creneaux, entrees] = await tx([
    [`select t.id, t.jour, to_char(t.heure_debut, 'HH24:MI') as heure_debut, to_char(t.heure_fin, 'HH24:MI') as heure_fin, t.matiere_id,
        coalesce(m.nom, t.libelle, 'Activité') as activite
      from app.emploi_temps t left join app.matieres m on m.id=t.matiere_id
      where t.classe_id=$1 and t.jour between 1 and 5 order by t.jour, t.heure_debut`, [ctx.query.classe_id]],
    cahierOk
      ? [`select id, emploi_id, matiere_id, date_seance::text as date_seance, contenu, devoirs${(await programmePret()) ? ", objectif_id" : ""} from app.cahier_textes
          where classe_id=$1 and date_seance between $2 and $3 order by date_seance, id`, [ctx.query.classe_id, sem.lundi, sem.vendredi]]
      : ["select null::int as id where false"],
  ]);
  // Visa de la direction pour cette semaine (montré à l'enseignant ; seule la direction vise).
  const visa = await one(`select j.action, to_char(j.created_at, 'YYYY-MM-DD HH24:MI') as le, coalesce(u.prenom || ' ' || u.nom, '') as par
    from app.journal j left join app.utilisateurs u on u.id=j.utilisateur_id
    where j.action in ('visa_cahier', 'visa_retire') and j.entite='classe' and j.entite_id=$1 and j.details->>'semaine'=$2
    order by j.created_at desc, j.id desc limit 1`, [Number(ctx.query.classe_id), sem.lundi]);
  return { semaine: sem, creneaux, entrees, cahier_pret: cahierOk, visa: visa?.action === "visa_cahier" ? { le: visa.le, par: visa.par } : null };
});

// Renseigner (ou effacer) l'activité d'un créneau du cahier journal.
route("PUT", "/planete/cahier", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await exigePlanete();
  if (!(await cahierPret())) fail(409, "Le cahier journal n'est pas encore activé : la direction l'active depuis la page PLANETE.");
  const b = ctx.body || {};
  const t = await one("select id, classe_id, jour, matiere_id from app.emploi_temps where id=$1", [Number(b.emploi_id) || 0]);
  if (!t) fail(404, "Créneau introuvable dans l'emploi du temps.");
  await verifierClasse(ctx, t.classe_id);
  const date = String(b.date || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, "Date invalide.");
  if (((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1 !== Number(t.jour)) fail(400, "Ce créneau n'a pas lieu ce jour-là.");
  let contenu = String(b.contenu || "").trim().slice(0, 2000);
  // Programme officiel : l'objectif du programme choisi pour ce créneau ; sans texte, l'intitulé sert d'activité.
  const avecObjectif = "objectif_id" in b && (await programmePret());
  let objectif = null;
  if (avecObjectif && b.objectif_id != null && b.objectif_id !== "") {
    objectif = await one("select id, intitule from app.programme_objectifs where id=$1", [Number(b.objectif_id) || 0]);
    if (!objectif) fail(404, "Objectif du programme introuvable.");
    if (!contenu) contenu = objectif.intitule.slice(0, 2000);
  }
  const deja = await one("select id from app.cahier_textes where classe_id=$1 and emploi_id=$2 and date_seance=$3 order by id limit 1", [t.classe_id, t.id, date]);
  if (!contenu) {
    if (deja) await q("delete from app.cahier_textes where id=$1", [deja.id]);
    return { ok: true, efface: !!deja };
  }
  if (deja) {
    if (avecObjectif) await q("update app.cahier_textes set contenu=$2, objectif_id=$3 where id=$1", [deja.id, contenu, objectif?.id ?? null]);
    else await q("update app.cahier_textes set contenu=$2 where id=$1", [deja.id, contenu]);
    return { ok: true, id: deja.id };
  }
  const ens = await one("select id from app.enseignants where utilisateur_id=$1", [ctx.user.id]);
  const r = avecObjectif
    ? await one(`insert into app.cahier_textes (classe_id, matiere_id, enseignant_id, date_seance, contenu, created_by, emploi_id, objectif_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [t.classe_id, t.matiere_id, ens?.id || null, date, contenu, ctx.user.id, t.id, objectif?.id ?? null])
    : await one(`insert into app.cahier_textes (classe_id, matiere_id, enseignant_id, date_seance, contenu, created_by, emploi_id)
      values ($1,$2,$3,$4,$5,$6,$7) returning id`, [t.classe_id, t.matiere_id, ens?.id || null, date, contenu, ctx.user.id, t.id]);
  return { ok: true, id: r.id };
});

// Compositions : avancement de la saisie des notes, par classe, pour un trimestre.
route("GET", "/planete/compositions", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  const { classes, ids, effectifs } = await classesSuivi(ctx);
  const tri = [1, 2, 3].includes(Number(ctx.query.trimestre)) ? Number(ctx.query.trimestre) : null;
  const evaluations = await q(`select v.id, v.classe_id, v.trimestre, v.type, v.libelle, v.date_eval::text as date_eval, m.nom as matiere,
      (select count(*)::int from app.notes n join app.inscriptions i on i.id=n.inscription_id
        where n.evaluation_id=v.id and i.statut='active' and (n.note is not null or n.absent)) as saisies
    from app.evaluations v join app.matieres m on m.id=v.matiere_id
    where v.classe_id = any($1::int[]) and v.type='composition' and ($2::int is null or v.trimestre=$2) order by v.date_eval, m.ordre, m.nom`, [ids, tri]);
  const s = PL.suiviCompositions({ evaluations, effectifs, aujourdhui: aujourdhuiIso() });
  const parClasse = classes.map((c) => {
    const evs = s.evaluations.filter((e) => e.classe_id === c.id);
    return { id: c.id, nom: c.nom, niveau: c.niveau, effectif: effectifs.get(c.id) || 0, total: evs.length,
      completes: evs.filter((e) => e.etat === "complete").length, partielles: evs.filter((e) => e.etat === "partielle").length,
      en_attente: evs.filter((e) => e.etat === "en_attente").length, a_venir: evs.filter((e) => e.etat === "a_venir").length };
  });
  return { trimestre: tri, classes: parClasse, totaux: s.totaux, evaluations: s.evaluations };
});

// Remédiation : tests de positionnement (lecture, mathématiques) et groupes de besoins.
route("GET", "/planete/remediation", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  const pret = await remediationPrete();
  const { classes, ids } = await classesSuivi(ctx);
  const base = { pret, domaines: PL.DOMAINES_REMEDIATION, niveaux: PL.NIVEAUX_REMEDIATION, periodes: PL.PERIODES_REMEDIATION, classes: classes.map((c) => ({ id: c.id, nom: c.nom, niveau: c.niveau })) };
  if (!pret) return { ...base, groupes: PL.groupesBesoins([]), eleves: [] };
  const rows = await q(`select p.inscription_id, i.eleve_id, e.prenom, e.nom, c.nom as classe, i.classe_id, p.domaine, p.periode, p.niveau, p.date_test::text as date_test
    from app.positionnements p join app.inscriptions i on i.id=p.inscription_id join app.eleves e on e.id=i.eleve_id join app.classes c on c.id=i.classe_id
    where i.classe_id = any($1::int[]) and i.statut='active'`, [ids]);
  const cid = Number(ctx.query.classe_id) || null;
  let eleves = [];
  if (cid) {
    await verifierClasse(ctx, cid);
    eleves = (await q(`select i.id as inscription_id, e.id as eleve_id, e.prenom, e.nom, e.sexe from app.inscriptions i join app.eleves e on e.id=i.eleve_id
      where i.classe_id=$1 and i.statut='active' order by e.nom, e.prenom`, [cid])).map((x) => ({
      ...x, tests: Object.fromEntries(rows.filter((r) => r.inscription_id === x.inscription_id).map((r) => [`${r.domaine}.${r.periode}`, r.niveau])),
    }));
  }
  const filtre = cid ? rows.filter((r) => r.classe_id === cid) : rows;
  return { ...base, groupes: PL.groupesBesoins(filtre), eleves, testes: new Set(rows.map((r) => r.inscription_id)).size };
});
route("PUT", "/planete/remediation", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await exigePlanete();
  if (!(await remediationPrete())) fail(409, "La remédiation n'est pas encore activée : voir la page PLANETE.");
  const b = ctx.body || {};
  const err = PL.positionnementValide({ domaine: b.domaine, periode: b.periode });
  if (err) fail(400, err);
  const items = Array.isArray(b.items) ? b.items : [];
  if (!items.length || items.length > 200) fail(400, "Rien à enregistrer.");
  const insc = items.map((x) => Number(x.inscription_id));
  if (insc.some((x) => !Number.isInteger(x))) fail(400, "Élève invalide.");
  const cls = await q("select distinct classe_id from app.inscriptions where id = any($1::int[])", [`{${insc.join(",")}}`]);
  for (const c of cls) await verifierClasse(ctx, c.classe_id);
  const ops = items.map((x) => {
    const e = PL.positionnementValide({ domaine: b.domaine, periode: b.periode, niveau: x.niveau || null });
    if (e) fail(400, e);
    return x.niveau
      ? [`insert into app.positionnements (inscription_id, domaine, periode, niveau, saisi_par) values ($1,$2,$3,$4,$5)
          on conflict (inscription_id, domaine, periode) do update set niveau=excluded.niveau, date_test=current_date, saisi_par=excluded.saisi_par`,
        [Number(x.inscription_id), b.domaine, b.periode || "debut", x.niveau, ctx.user.id]]
      : ["delete from app.positionnements where inscription_id=$1 and domaine=$2 and periode=$3", [Number(x.inscription_id), b.domaine, b.periode || "debut"]];
  });
  await tx(ops);
  await journal(ctx, "positionnement", "classe", cls[0]?.classe_id || null, { domaine: b.domaine, periode: b.periode || "debut", eleves: ops.length });
  return { ok: true, eleves: ops.length };
});

// ═══ PLANETE : notes rangées comme PLANETE (domaine → matière), sans toucher aux matières ni aux notes ═══
// La correspondance « matière du logiciel → matière PLANETE » est gardée dans la fiche PLANETE de l'école
// (etablissement.planete.correspondance) : les matières, les notes et les bulletins restent tels quels.
const lireCorrespondance = async () => (await one("select planete->'correspondance' as c from app.etablissement where id=1"))?.c || {};
route("GET", "/planete/matieres", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  const { ids } = await classesSuivi(ctx);
  const corr = await lireCorrespondance();
  const rows = await q(`select m.nom, count(distinct m.classe_id)::int as classes,
      (select count(*)::int from app.evaluations v join app.matieres m2 on m2.id=v.matiere_id where m2.nom=m.nom and m2.classe_id = any($1::int[])) as evaluations
    from app.matieres m where m.classe_id = any($1::int[]) group by m.nom order by m.nom`, [ids]);
  return {
    referentiel: PL.REFERENTIEL_NOTES, codes: PL.CODES_NOTES,
    matieres: rows.map((r) => {
      const choisi = r.nom in corr ? corr[r.nom] : null;
      return { ...r, choisi, devine: PL.devinerMatiere(r.nom), code: choisi === "aucune" ? null : choisi || PL.devinerMatiere(r.nom) };
    }),
    peut_modifier: peut(ctx.user, "etablissement.ecrire"),
  };
});
route("PUT", "/planete/matieres", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await exigePlanete();
  let c;
  try { c = PL.correspondanceValide(ctx.body?.correspondance); } catch (e) { fail(400, e.message); }
  const retirer = (Array.isArray(ctx.body?.retirer) ? ctx.body.retirer : []).map((x) => String(x).slice(0, 160));
  if (!Object.keys(c).length && !retirer.length) fail(400, "Rien à enregistrer.");
  await q(`update app.etablissement set planete = jsonb_set(coalesce(planete, '{}'::jsonb), '{correspondance}',
      (coalesce(planete->'correspondance', '{}'::jsonb) - $2::text[]) || $1::jsonb), updated_at=now() where id=1`, [c, `{${retirer.map((x) => `"${x.replace(/["\\]/g, "")}"`).join(",")}}`]);
  await journal(ctx, "modification_planete", "etablissement", 1, { correspondance: Object.keys(c).length, retirees: retirer.length });
  return { ok: true };
});

// Notes d'une classe pour une période, regroupées par domaine et matière PLANETE (calculées comme le bulletin).
route("GET", "/planete/notes", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigePlanete();
  requis(ctx.query, [["classe_id", "La classe"]]);
  await verifierClasse(ctx, ctx.query.classe_id);
  const b = await calculerBulletins(ctx.query.classe_id, Number(ctx.query.trimestre) || 1);
  const r = PL.notesPlanete(b, await lireCorrespondance());
  return { classe: { id: b.classe?.id, nom: b.classe?.nom, annee: b.classe?.annee }, trimestre: b.trimestre, nb_compositions: b.nb_compositions || b.reglages?.periodes?.length || 3, reglages: b.reglages || null, ...r };
});

// Programmer les compositions comme sur PLANETE : une période, un type, des matières PLANETE cochées →
// une évaluation par classe du cycle et par matière du logiciel qui y correspond. Rien n'est créé en double.
route("POST", "/planete/programmer", async (ctx) => {
  exige(ctx, "pedagogie.ecrire");
  await exigePlanete();
  const b = ctx.body || {};
  const tri = Number(b.trimestre);
  if (!Number.isInteger(tri) || tri < 1 || tri > 6) fail(400, "Choisissez la période.");
  const type = b.type === "devoir" ? "devoir" : "composition";
  const codes = (Array.isArray(b.codes) ? b.codes : []).filter((c) => PL.CODES_NOTES[c]);
  if (!codes.length) fail(400, "Cochez au moins une matière.");
  const date = b.date_eval ? String(b.date_eval).slice(0, 10) : null;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, "Date invalide.");
  const { ids } = await classesSuivi(ctx);
  const corr = await lireCorrespondance();
  const mats = await q(`select m.id, m.classe_id, m.nom, m.bareme,
      exists (select 1 from app.evaluations v where v.matiere_id=m.id and v.trimestre=$2 and v.type=$3) as deja
    from app.matieres m where m.classe_id = any($1::int[])`, [ids, tri, type]);
  const cibles = mats.filter((m) => codes.includes(PL.matierePlanete(m.nom, corr)));
  const nouvelles = cibles.filter((m) => !m.deja);
  if (nouvelles.length) await tx(nouvelles.map((m) => [
    `insert into app.evaluations (classe_id, matiere_id, trimestre, type, date_eval, bareme, created_by) values ($1,$2,$3,$4,coalesce($5::date, current_date),$6,$7)`,
    [m.classe_id, m.id, tri, type, date, m.bareme, ctx.user.id]]));
  await journal(ctx, "programmation_planete", "evaluation", null, { trimestre: tri, type, creees: nouvelles.length });
  return { creees: nouvelles.length, deja: cibles.length - nouvelles.length, classes: new Set(nouvelles.map((m) => m.classe_id)).size };
});

// ═══ Espace Directeur : le cahier des charges du directeur d'école (module « Espace Directeur ») ═══
// Fiches du directeur dans app.dir_fiches (version 16) ; indicateurs calculés depuis ce que l'école saisit déjà.
const DROIT_DIR = "etablissement.ecrire";
let DIR_PRET = false;
const directeurPret = async () => {
  if (!DIR_PRET) {
    const r = await one(`select to_regclass('app.dir_fiches') is not null as t, exists (select 1 from information_schema.columns where table_schema='app' and table_name='etablissement' and column_name='espace_directeur') as c`);
    DIR_PRET = !!(r?.t && r?.c);
  }
  return DIR_PRET;
};
const exigeDirecteur = async (ctx) => {
  exige(ctx, DROIT_DIR);
  if (!(await directeurPret())) fail(409, "L'Espace Directeur est à activer une fois par la direction (bouton « Activer », rien n'est effacé).");
};
// Activation (une fois, rejouable) : une table et une colonne ajoutées, rien n'est modifié ni effacé.
const SQL_DIRECTEUR = [
  "create table if not exists app.dir_fiches (id integer generated by default as identity primary key, type text not null, sous_type text, date_fiche date, classe_id integer references app.classes(id) on delete set null, enseignant_id integer references app.enseignants(id) on delete set null, eleve_id integer references app.eleves(id) on delete cascade, data jsonb not null default '{}'::jsonb, created_by integer, created_at timestamp with time zone not null default now(), updated_at timestamp with time zone not null default now())",
  "create index if not exists dir_fiches_type_date on app.dir_fiches (type, date_fiche)",
  "alter table app.etablissement add column if not exists espace_directeur jsonb not null default '{}'::jsonb",
];
route("GET", "/directeur/etat", async (ctx) => { exige(ctx, DROIT_DIR); return { pret: await directeurPret() }; });
route("POST", "/directeur/activer", async (ctx) => {
  exige(ctx, DROIT_DIR);
  await tx(SQL_DIRECTEUR.map((x) => [x]));
  DIR_PRET = false;
  await journal(ctx, "directeur_active", "etablissement", 1);
  return { ok: await directeurPret() };
});
const lireReglagesDir = async () => ({ ...DIR.REGLAGES_DEFAUT, ...((await one("select espace_directeur as r from app.etablissement where id=1"))?.r || {}) });

route("GET", "/directeur/reglages", async (ctx) => { await exigeDirecteur(ctx); return lireReglagesDir(); });
route("PUT", "/directeur/reglages", async (ctx) => {
  await exigeDirecteur(ctx);
  const r = DIR.reglagesValides({ ...(await lireReglagesDir()), ...(ctx.body || {}) });
  await q("update app.etablissement set espace_directeur=$1, updated_at=now() where id=1", [r]);
  await journal(ctx, "directeur_reglages", "etablissement", 1);
  return r;
});

// Fiches (visites, réunions, contrôles, patrimoine, visites médicales, sanctions, équipes, CFEE, années passées).
route("GET", "/directeur/fiches", async (ctx) => {
  await exigeDirecteur(ctx);
  const type = String(ctx.query.type || "");
  if (!DIR.TYPES[type]) fail(400, "Type de fiche inconnu.");
  const du = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.du || "") ? ctx.query.du : null;
  const au = /^\d{4}-\d{2}-\d{2}$/.test(ctx.query.au || "") ? ctx.query.au : null;
  return q(`select f.id, f.type, f.sous_type, f.date_fiche::text as date_fiche, f.classe_id, f.enseignant_id, f.eleve_id, f.data,
      to_char(f.created_at, 'YYYY-MM-DD HH24:MI') as cree_le, c.nom as classe, coalesce(en.prenom || ' ' || en.nom, '') as enseignant,
      coalesce(el.prenom || ' ' || el.nom, '') as eleve, el.matricule, el.sexe
    from app.dir_fiches f left join app.classes c on c.id=f.classe_id left join app.enseignants en on en.id=f.enseignant_id left join app.eleves el on el.id=f.eleve_id
    where f.type=$1 and ($2::text is null or f.sous_type=$2) and ($3::date is null or f.date_fiche >= $3) and ($4::date is null or f.date_fiche <= $4)
    order by f.date_fiche desc nulls last, f.id desc limit 2000`, [type, ctx.query.sous_type || null, du, au]);
});
const enregistrerFiche = async (ctx, id) => {
  await exigeDirecteur(ctx);
  const v = DIR.ficheValide(String(ctx.body?.type || ""), ctx.body);
  if (v.erreur) fail(400, v.erreur);
  const l = v.ligne;
  const vals = [l.type, l.sous_type, l.date_fiche, l.classe_id, l.enseignant_id, l.eleve_id, l.data];
  const r = id
    ? await one(`update app.dir_fiches set type=$1, sous_type=$2, date_fiche=$3, classe_id=$4, enseignant_id=$5, eleve_id=$6, data=$7, updated_at=now() where id=$8 returning id`, [...vals, id])
    : await one(`insert into app.dir_fiches (type, sous_type, date_fiche, classe_id, enseignant_id, eleve_id, data, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [...vals, ctx.user.id]);
  if (!r) fail(404, "Fiche introuvable.");
  await journal(ctx, id ? "directeur_fiche_modifiee" : "directeur_fiche", "dir_fiche", r.id, { type: l.type, sous_type: l.sous_type });
  return r;
};
route("POST", "/directeur/fiches", (ctx) => enregistrerFiche(ctx, null));
route("PUT", "/directeur/fiches/:id", (ctx) => enregistrerFiche(ctx, Number(ctx.params.id)));
route("DELETE", "/directeur/fiches/:id", async (ctx) => {
  await exigeDirecteur(ctx);
  const r = await one("delete from app.dir_fiches where id=$1 returning id, type", [Number(ctx.params.id)]);
  if (!r) fail(404, "Fiche introuvable.");
  await journal(ctx, "directeur_fiche_supprimee", "dir_fiche", r.id, { type: r.type });
  return { ok: true };
});

// Tableau de bord du directeur : indicateurs de l'année et des années passées (5 au plus), visites, rappels, alertes.
route("GET", "/directeur/tableau", async (ctx) => {
  await exigeDirecteur(ctx);
  const reglages = await lireReglagesDir();
  const auj = aujourdhuiIso();
  const [annees, inscr, decisions, fiches, absences, appels] = await tx([
    ["select id, libelle, debut::text as debut, fin::text as fin, active from app.annees order by debut desc"],
    [`select i.annee_id, coalesce(e.sexe, 'M') as sexe, count(*) filter (where i.statut='active')::int as actifs, count(*) filter (where i.statut='abandon')::int as sorties
      from app.inscriptions i join app.eleves e on e.id=i.eleve_id group by i.annee_id, coalesce(e.sexe, 'M')`],
    [`select i.annee_id, coalesce(e.sexe, 'M') as sexe, a.decision from app.appreciations a join app.inscriptions i on i.id=a.inscription_id join app.eleves e on e.id=i.eleve_id
      where a.decision is not null and i.statut='active' and a.trimestre = (select max(a2.trimestre) from app.appreciations a2 where a2.inscription_id=a.inscription_id and a2.decision is not null)`],
    [`select id, type, sous_type, date_fiche::text as date_fiche, classe_id, enseignant_id, data from app.dir_fiches
      where type in ('visite','reunion','controle','cfee','historique','sanction','patrimoine')`],
    [`select i.annee_id, count(*)::int as n from app.absences a join app.inscriptions i on i.id=a.inscription_id where a.type='absence' group by i.annee_id`],
    [`select j.entite_id as classe_id, j.details->>'date' as date from app.journal j where j.action='appel' and j.entite='classe' group by j.entite_id, j.details->>'date'`],
  ]);
  const active = annees.find((a) => a.active) || annees[0];
  const sexe = (rows, f) => { const x = { f: 0, g: 0 }; for (const r of rows) { const n = f(r); if (r.sexe === "F") x.f += n; else x.g += n; } x.t = x.f + x.g; return x; };
  const effClasse = new Map((await q("select classe_id, count(*)::int as n from app.inscriptions where statut='active' group by classe_id")).map((r) => [r.classe_id, r.n]));
  const parAnnee = annees.slice(0, 5).map((a) => {
    const ins = inscr.filter((r) => r.annee_id === a.id), dec = decisions.filter((r) => r.annee_id === a.id);
    const h = fiches.find((f) => f.type === "historique" && f.data?.annee === a.libelle)?.data || null;
    const cfee = fiches.find((f) => f.type === "cfee" && f.data?.annee === a.libelle)?.data || null;
    let frequentation = null;
    const ap = appels.filter((r) => r.date >= a.debut && r.date <= a.fin);
    if (ap.length) {
      const possibles = ap.reduce((t, r) => t + (effClasse.get(r.classe_id) || 0), 0);
      const abs = absences.find((r) => r.annee_id === a.id)?.n || 0;
      frequentation = possibles ? Math.max(0, Math.round((1 - abs / possibles) * 1000) / 10) : null;
    }
    return DIR.indicateursAnnee({
      libelle: a.libelle, historique: h, cfee, frequentation: a.id === active?.id || frequentation != null ? frequentation : null,
      effectif: sexe(ins, (r) => r.actifs), sorties: sexe(ins, (r) => r.sorties),
      promus: sexe(dec, (r) => (/^admis/i.test(r.decision) ? 1 : 0)), redoublants: sexe(dec, (r) => (/redoubl/i.test(r.decision) ? 1 : 0)),
    });
  });
  // Années passées saisies à la main, d'avant Easy School.
  const connues = new Set(parAnnee.map((x) => x.annee));
  const anciennes = fiches.filter((f) => f.type === "historique" && f.data?.annee && !connues.has(f.data.annee))
    .map((f) => DIR.indicateursAnnee({ libelle: f.data.annee, historique: f.data, cfee: fiches.find((c) => c.type === "cfee" && c.data?.annee === f.data.annee)?.data || null }));
  const historique = [...parAnnee, ...anciennes].sort((x, y) => String(y.annee).localeCompare(String(x.annee))).slice(0, 5);
  // Année en cours : redoublants et extraits selon PLANETE (statut passant / redoublant), inscriptions au CI.
  let courante = null;
  if ((await planetePret()) && active) {
    try {
      const { s } = await donneesPlanete({ ...ctx, query: { annee_id: active.id } });
      const ci = s.classes.filter((c) => c.niveau === "CI");
      courante = {
        effectif: { ...s.totaux.effectif, t: s.totaux.effectif.f + s.totaux.effectif.g },
        redoublants: { ...s.totaux.redoublants, t: s.totaux.redoublants.f + s.totaux.redoublants.g },
        sans_extrait: { ...s.totaux.sans_extrait, t: s.totaux.sans_extrait.f + s.totaux.sans_extrait.g },
        extrait_inconnu: s.totaux.extrait_inconnu,
        ci: ci.reduce((t, c) => ({ f: t.f + c.effectif.f, g: t.g + c.effectif.g, t: t.t + c.effectif.f + c.effectif.g }), { f: 0, g: 0, t: 0 }),
        classes: s.classes.filter((c) => c.effectif.f + c.effectif.g > 0).map((c) => ({ id: c.id, nom: c.nom, niveau: c.niveau, effectif: c.effectif, redoublants: c.redoublants })),
      };
      courante.taux_redoublement = courante.effectif.t ? Math.round((courante.redoublants.t / courante.effectif.t) * 1000) / 10 : null;
    } catch { courante = null; }
  }
  const visites = fiches.filter((f) => f.type === "visite" && f.date_fiche && (!active || (f.date_fiche >= active.debut && f.date_fiche <= active.fin)));
  const enseignants = await q("select id, prenom, nom from app.enseignants where statut='actif' and service='enseignant' order by nom, prenom").catch(() => []);
  const derniereVisite = enseignants.map((e) => ({ id: e.id, nom: `${e.prenom} ${e.nom}`, derniere: visites.filter((v) => v.enseignant_id === e.id).map((v) => v.date_fiche).sort().pop() || null, nb: visites.filter((v) => v.enseignant_id === e.id).length }));
  const reunions = fiches.filter((f) => f.type === "reunion"), controles = fiches.filter((f) => f.type === "controle");
  const classesActives = active ? await q("select id, nom from app.classes where annee_id=$1 order by ordre, nom", [active.id]) : [];
  const controlesParClasse = classesActives.map((c) => ({ id: c.id, nom: c.nom, rappels: DIR.rappels(controles.filter((f) => f.classe_id === c.id), auj, ["preparation", "roulement", "repartition", "lecons"]) }));
  const sanctions = fiches.filter((f) => f.type === "sanction" && active && f.date_fiche >= active.debut && f.date_fiche <= active.fin);
  return {
    aujourdhui: auj, annee: active ? { id: active.id, libelle: active.libelle } : null, reglages,
    courante, historique,
    visites: { ...DIR.bilanVisites(visites, { decharge: reglages.decharge, aujourdhui: auj }), par_maitre: derniereVisite },
    reunions: DIR.rappels(reunions, auj, ["animation", "communautes", "performances"]),
    controles: controlesParClasse,
    sanctions: { positives: sanctions.filter((f) => f.sous_type === "positive").length, negatives: sanctions.filter((f) => f.sous_type === "negative").length },
    patrimoine: { articles: fiches.filter((f) => f.type === "patrimoine").length },
  };
});

// Registres matricules : élèves (tous ceux passés par l'école) et maîtres (le personnel enseignant).
route("GET", "/directeur/registre-eleves", async (ctx) => {
  await exigeDirecteur(ctx);
  return q(`select e.id, e.matricule, e.nom, e.prenom, e.sexe, e.date_naissance::text as date_naissance, e.lieu_naissance, to_jsonb(e)->>'nationalite' as nationalite, to_jsonb(e)->>'extrait_naissance' as extrait_naissance,
      coalesce(nullif(trim(coalesce(e.pere_prenom,'') || ' ' || coalesce(e.pere_nom,'')), ''), nullif(trim(coalesce(e.mere_prenom,'') || ' ' || coalesce(e.mere_nom,'')), ''), e.tuteur_nom) as parent,
      coalesce(e.pere_telephone, e.mere_telephone, e.tuteur_telephone) as telephone, e.adresse, e.statut,
      (select min(i.date_inscription)::text from app.inscriptions i where i.eleve_id=e.id) as date_entree,
      (select c.nom from app.inscriptions i join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id where i.eleve_id=e.id order by a.debut desc limit 1) as derniere_classe,
      (select string_agg(a.libelle || ' : ' || c.nom, ' · ' order by a.debut) from app.inscriptions i join app.classes c on c.id=i.classe_id join app.annees a on a.id=i.annee_id where i.eleve_id=e.id) as parcours
    from app.eleves e order by nullif(regexp_replace(coalesce(e.matricule,''), '\\D', '', 'g'), '')::numeric nulls last, e.matricule, e.nom`);
});
route("GET", "/directeur/registre-maitres", async (ctx) => {
  await exigeDirecteur(ctx);
  return q(`select e.id, to_jsonb(e)->>'matricule' as matricule, to_jsonb(e)->>'ien' as ien, e.nom, e.prenom, e.sexe, to_jsonb(e)->>'date_naissance' as date_naissance, to_jsonb(e)->>'lieu_naissance' as lieu_naissance, to_jsonb(e)->>'corps' as corps, to_jsonb(e)->>'grade' as grade, to_jsonb(e)->>'statut_agent' as statut_agent,
      e.diplome, e.specialite, e.date_embauche::text as date_embauche, e.telephone, e.poste, e.statut,
      (select string_agg(c.nom, ', ') from app.classes c join app.annees a on a.id=c.annee_id and a.active where c.titulaire_id=e.id) as classes
    from app.enseignants e where coalesce(e.service, 'enseignant') = 'enseignant' order by e.nom, e.prenom`);
});

// Monographie : l'identité de l'école, ses chiffres, son personnel et son patrimoine, plus les textes du directeur.
route("GET", "/directeur/monographie", async (ctx) => {
  await exigeDirecteur(ctx);
  const [[etab], classes, personnel, patrimoine] = await tx([
    ["select x.nom, x.slogan, x.adresse, x.ville, x.telephones, x.email, x.directeur, x.autorisation, to_jsonb(x)->>'ninea' as ninea, to_jsonb(x)->'planete' as planete, x.espace_directeur from app.etablissement x where x.id=1"],
    [`select c.nom, c.cycle, c.capacite, count(i.id) filter (where i.statut='active')::int as effectif,
        count(i.id) filter (where i.statut='active' and e.sexe='F')::int as filles, coalesce(en.prenom || ' ' || en.nom, '') as titulaire
      from app.classes c join app.annees a on a.id=c.annee_id and a.active left join app.inscriptions i on i.classe_id=c.id left join app.eleves e on e.id=i.eleve_id
      left join app.enseignants en on en.id=c.titulaire_id group by c.id, en.prenom, en.nom order by c.ordre, c.nom`],
    ["select coalesce(service, 'enseignant') as service, sexe, count(*)::int as n from app.enseignants where statut='actif' group by 1, 2"],
    ["select sous_type, data from app.dir_fiches where type='patrimoine'"],
  ]);
  return { etablissement: { ...etab, espace_directeur: undefined }, reglages: { ...DIR.REGLAGES_DEFAUT, ...(etab?.espace_directeur || {}) }, sections: DIR.SECTIONS_MONOGRAPHIE, classes, personnel, patrimoine };
});

// ═══ Programme officiel et manuels (module « programme ») ═══
// Le programme de l'école (copie du programme de départ, ajustable), sa répartition par mois pour chaque classe,
// l'avancement d'après le cahier journal, et les manuels choisis par l'école. Voir api/v2/_programme.mjs.
const exigeProgramme = async () => { if (!(await programmePret())) fail(409, "Le programme officiel est à activer une fois par la direction (page Programme et manuels, bouton « Activer »)."); };
const exigeEditionProgramme = (ctx) => exigeUn(ctx, ["etablissement.ecrire", "classes.ecrire"]);
const erreurPR = (fn) => { try { return fn(); } catch (e) { fail(e.status || 400, e.message); } };
const classeProgramme = async (ctx, id) => {
  const cid = Number(id);
  if (!Number.isInteger(cid)) fail(400, "Classe invalide.");
  await verifierClasse(ctx, cid);
  const c = await one(`select c.id, c.nom, to_jsonb(c)->>'niveau_planete' as niveau_planete, c.annee_id, a.debut::text as debut, a.fin::text as fin
    from app.classes c join app.annees a on a.id=c.annee_id where c.id=$1`, [cid]);
  if (!c) fail(404, "Classe introuvable.");
  return { ...c, niveau: PL.niveauDe(c) };
};
const COLS_OBJ = "id, niveau, activite, palier, ordre, intitule, contenus, seances, base_code, actif";

// Activation (une fois, rejouable) : trois tables nouvelles et vides, une colonne vide sur le cahier de textes.
route("POST", "/programme/activer", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await tx(SQL_PROGRAMME.map((x) => [x]));
  PROGRAMME_PRET = false;
  await journal(ctx, "programme_active", "etablissement", 1);
  return { ok: await programmePret() };
});

route("GET", "/programme/info", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  return { pret: await programmePret(), niveaux: PR.NIVEAUX_PROGRAMME, activites: PR.ACTIVITES, base: PR.resumeBase(),
    disciplines: PR.DISCIPLINES_MANUELS, catalogue: PR.CATALOGUE_MANUELS };
});

route("GET", "/programme/objectifs", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigeProgramme();
  const niveau = erreurPR(() => PR.niveauValide(ctx.query.niveau));
  const rows = await q(`select ${COLS_OBJ}, (select count(*)::int from app.cahier_textes ct where ct.objectif_id=o.id) as utilise
    from app.programme_objectifs o where niveau=$1 order by palier nulls last, ordre, id`, [niveau]);
  return { niveau, objectifs: rows, base_disponible: PR.objectifsDeBase(niveau).length };
});

// Charger le programme de départ d'un niveau (ce qui est déjà chargé n'est pas recopié ; rien n'est remplacé).
route("POST", "/programme/charger", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const niveau = erreurPR(() => PR.niveauValide(ctx.body?.niveau));
  const base = PR.objectifsDeBase(niveau);
  if (!base.length) fail(409, `Le programme de départ du ${niveau} n'est pas encore disponible : ajoutez les objectifs depuis votre guide pédagogique.`);
  const deja = new Set((await q("select base_code from app.programme_objectifs where base_code is not null")).map((x) => x.base_code));
  const nouveaux = base.filter((o) => !deja.has(o.base_code));
  if (nouveaux.length) await tx(nouveaux.map((o) => [`insert into app.programme_objectifs (niveau, activite, palier, ordre, intitule, contenus, seances, base_code)
    values ($1,$2,$3,$4,$5,$6,$7,$8)`, [niveau, o.activite, o.palier, o.ordre, o.intitule, o.contenus, o.seances, o.base_code]]));
  await journal(ctx, "programme_charge", "programme", null, { niveau, ajoutes: nouveaux.length });
  return { ajoutes: nouveaux.length, deja: base.length - nouveaux.length };
});

route("POST", "/programme/objectifs", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const o = erreurPR(() => PR.objectifValide(ctx.body || {}));
  if (o.ordre == null) o.ordre = ((await one("select max(ordre) as m from app.programme_objectifs where niveau=$1", [o.niveau]))?.m || 0) + 10;
  const r = await one(...insertSql("app.programme_objectifs", o));
  await journal(ctx, "creation", "programme_objectif", r.id, { niveau: r.niveau, intitule: r.intitule });
  return r;
});

// Ajouter d'un coup une liste d'objectifs collée depuis le guide (un par ligne).
route("POST", "/programme/objectifs/lot", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const b = ctx.body || {};
  const commun = erreurPR(() => PR.objectifValide({ niveau: b.niveau, activite: b.activite, intitule: "x", palier: b.palier, seances: b.seances }));
  const lignes = PR.lignesObjectifs(b.texte);
  if (!lignes.length) fail(400, "Collez au moins un objectif (un par ligne).");
  const depart = ((await one("select max(ordre) as m from app.programme_objectifs where niveau=$1", [commun.niveau]))?.m || 0) + 10;
  await tx(lignes.map((l, i) => [`insert into app.programme_objectifs (niveau, activite, palier, ordre, intitule, seances) values ($1,$2,$3,$4,$5,$6)`,
    [commun.niveau, commun.activite, commun.palier ?? null, depart + i * 10, l, commun.seances ?? null]]));
  await journal(ctx, "programme_liste", "programme", null, { niveau: commun.niveau, activite: commun.activite, ajoutes: lignes.length });
  return { ajoutes: lignes.length };
});

route("PUT", "/programme/objectifs/:id", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const o = erreurPR(() => PR.objectifValide(ctx.body || {}, true));
  delete o.niveau;
  const r = await one(...updateSql("app.programme_objectifs", Number(ctx.params.id), o));
  if (!r) fail(404, "Objectif introuvable.");
  return r;
});

// Supprimer un objectif : il sort des répartitions ; les cahiers journaux déjà remplis gardent leur texte.
route("DELETE", "/programme/objectifs/:id", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const r = await one("delete from app.programme_objectifs where id=$1 returning id, niveau, intitule", [Number(ctx.params.id)]);
  if (!r) fail(404, "Objectif introuvable.");
  await journal(ctx, "suppression", "programme_objectif", r.id, { niveau: r.niveau, intitule: r.intitule });
  return { ok: true };
});

// Programme d'une classe : objectifs de son niveau, mois prévu, fait ou non d'après le cahier journal, visas des répartitions.
route("GET", "/programme/classe", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigeProgramme();
  const c = await classeProgramme(ctx, ctx.query.classe_id);
  const mois = PR.moisAnnee(c.debut, c.fin);
  if (!c.niveau || !PR.NIVEAUX_PROGRAMME.includes(c.niveau)) return { classe: c, mois, objectifs: [], visas: {}, sans_niveau: true };
  const [objectifs, visas] = await tx([
    [`select o.id, o.activite, o.palier, o.ordre, o.intitule, o.contenus, o.seances, r.mois,
        (select count(*)::int from app.cahier_textes ct where ct.classe_id=$2 and ct.objectif_id=o.id) as fois,
        (select max(ct.date_seance)::text from app.cahier_textes ct where ct.classe_id=$2 and ct.objectif_id=o.id) as dernier
      from app.programme_objectifs o left join app.programme_repartition r on r.objectif_id=o.id and r.classe_id=$2
      where o.niveau=$1 and o.actif order by o.palier nulls last, o.ordre, o.id`, [c.niveau, c.id]],
    [`select distinct on (j.details->>'mois') j.details->>'mois' as mois, j.action, to_char(j.created_at, 'YYYY-MM-DD HH24:MI') as le,
        coalesce(u.prenom || ' ' || u.nom, '') as par
      from app.journal j left join app.utilisateurs u on u.id=j.utilisateur_id
      where j.action in ('visa_repartition', 'visa_repartition_retire') and j.entite='classe' and j.entite_id=$1
      order by j.details->>'mois', j.created_at desc, j.id desc`, [c.id]],
  ]);
  return { classe: c, mois, objectifs, visas: Object.fromEntries(visas.filter((v) => v.action === "visa_repartition").map((v) => [v.mois, { le: v.le, par: v.par }])) };
});

route("PUT", "/programme/repartition", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const c = await classeProgramme(ctx, ctx.body?.classe_id);
  const mois = erreurPR(() => PR.moisValide(ctx.body?.mois));
  const o = await one("select id, niveau from app.programme_objectifs where id=$1", [Number(ctx.body?.objectif_id) || 0]);
  if (!o) fail(404, "Objectif introuvable.");
  if (o.niveau !== c.niveau) fail(400, `Cet objectif est du programme du ${o.niveau}, pas de cette classe (${c.niveau || "niveau inconnu"}).`);
  if (mois && !PR.moisAnnee(c.debut, c.fin).includes(mois)) fail(400, "Ce mois n'est pas dans l'année scolaire de la classe.");
  if (mois) await q(`insert into app.programme_repartition (classe_id, objectif_id, mois) values ($1,$2,$3)
    on conflict (classe_id, objectif_id) do update set mois=excluded.mois`, [c.id, o.id, mois]);
  else await q("delete from app.programme_repartition where classe_id=$1 and objectif_id=$2", [c.id, o.id]);
  return { ok: true };
});

// Répartir automatiquement les objectifs pas encore placés (ou tous, avec « tout »), au rythme de chaque activité.
route("POST", "/programme/repartition/auto", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const c = await classeProgramme(ctx, ctx.body?.classe_id);
  if (!PR.NIVEAUX_PROGRAMME.includes(c.niveau)) fail(400, "Donnez d'abord un niveau PLANETE à cette classe (page PLANETE → Classes).");
  const mois = PR.moisAnnee(c.debut, c.fin);
  const tout = ctx.body?.tout === true;
  const [objectifs, placees] = await tx([
    ["select id, activite, palier, ordre, seances from app.programme_objectifs where niveau=$1 and actif", [c.niveau]],
    ["select objectif_id, mois from app.programme_repartition where classe_id=$1", [c.id]],
  ]);
  if (!objectifs.length) fail(409, `Le programme du ${c.niveau} est vide : chargez le programme de départ ou ajoutez des objectifs.`);
  const deja = tout ? {} : Object.fromEntries(placees.map((p) => [p.objectif_id, p.mois]));
  const plan = PR.repartirAuto(objectifs, mois, deja);
  const ids = Object.keys(plan);
  if (ids.length) await tx([
    ...(tout ? [["delete from app.programme_repartition where classe_id=$1", [c.id]]] : []),
    ...ids.map((id) => [`insert into app.programme_repartition (classe_id, objectif_id, mois) values ($1,$2,$3)
      on conflict (classe_id, objectif_id) do update set mois=excluded.mois`, [c.id, Number(id), plan[id]]]),
  ]);
  await journal(ctx, "repartition_auto", "classe", c.id, { places: ids.length, tout });
  return { places: ids.length };
});

// Visa de la direction sur la répartition d'un mois (ou retrait du visa), comme le visa du cahier journal.
route("POST", "/programme/repartition/visa", async (ctx) => {
  exige(ctx, "etablissement.ecrire");
  await exigeProgramme();
  const c = await classeProgramme(ctx, ctx.body?.classe_id);
  const mois = erreurPR(() => PR.moisValide(ctx.body?.mois));
  if (!mois) fail(400, "Mois manquant.");
  await journal(ctx, ctx.body?.retirer ? "visa_repartition_retire" : "visa_repartition", "classe", c.id, { mois });
  return { ok: true, mois };
});

// Avancement de chaque classe de l'année : objectifs prévus jusqu'au mois en cours, faits d'après le cahier journal.
route("GET", "/programme/avancement", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigeProgramme();
  const annee = await anneeCourante(ctx.query.annee_id);
  const ce_mois = String(ctx.query.mois || new Date().toISOString().slice(0, 7)).slice(0, 7);
  const [classes, totaux, prevus, faits] = await tx([
    ["select c.id, c.nom, to_jsonb(c)->>'niveau_planete' as niveau_planete, c.ordre from app.classes c where c.annee_id=$1 order by c.ordre, c.nom", [annee]],
    ["select niveau, count(*)::int as n from app.programme_objectifs where actif group by niveau"],
    ["select r.classe_id, count(*)::int as n, count(*) filter (where r.mois <= $2)::int as a_date from app.programme_repartition r join app.classes c on c.id=r.classe_id and c.annee_id=$1 join app.programme_objectifs o on o.id=r.objectif_id and o.actif group by r.classe_id", [annee, ce_mois]],
    ["select ct.classe_id, count(distinct ct.objectif_id)::int as n, max(ct.date_seance)::text as dernier from app.cahier_textes ct join app.classes c on c.id=ct.classe_id and c.annee_id=$1 where ct.objectif_id is not null group by ct.classe_id", [annee]],
  ]);
  const ok = await classesAutorisees(ctx);
  const tot = Object.fromEntries(totaux.map((t) => [t.niveau, t.n]));
  const pv = Object.fromEntries(prevus.map((p) => [p.classe_id, p]));
  const fa = Object.fromEntries(faits.map((f) => [f.classe_id, f]));
  return {
    mois: ce_mois,
    classes: classes.filter((c) => !ok || ok.includes(c.id)).map((c) => {
      const niveau = PL.niveauDe(c);
      return { id: c.id, nom: c.nom, niveau, programme: tot[niveau] || 0, repartis: pv[c.id]?.n || 0, prevus: pv[c.id]?.a_date || 0, faits: fa[c.id]?.n || 0, dernier: fa[c.id]?.dernier || null };
    }),
  };
});

// ── Manuels choisis par l'école, par niveau et discipline ──
route("GET", "/programme/manuels", async (ctx) => {
  exige(ctx, "pedagogie.lire");
  await exigeProgramme();
  return q("select id, niveau, discipline, titre, editeur, edition, isbn, note, a_fournir, ordre from app.programme_manuels order by niveau, discipline, ordre, id");
});
route("POST", "/programme/manuels", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const m = erreurPR(() => PR.manuelValide(ctx.body || {}));
  const r = await one(...insertSql("app.programme_manuels", m));
  await journal(ctx, "creation", "programme_manuel", r.id, { niveau: r.niveau, titre: r.titre });
  return r;
});
route("PUT", "/programme/manuels/:id", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const m = erreurPR(() => PR.manuelValide(ctx.body || {}, true));
  const r = await one(...updateSql("app.programme_manuels", Number(ctx.params.id), m));
  if (!r) fail(404, "Manuel introuvable.");
  return r;
});
route("DELETE", "/programme/manuels/:id", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const r = await one("delete from app.programme_manuels where id=$1 returning id, niveau, titre", [Number(ctx.params.id)]);
  if (!r) fail(404, "Manuel introuvable.");
  await journal(ctx, "suppression", "programme_manuel", r.id, { niveau: r.niveau, titre: r.titre });
  return { ok: true };
});
// Mettre les manuels « à fournir » sur la liste de fournitures des classes de l'année (sans année d'édition imposée).
// Ce qui est déjà sur une liste n'est pas ajouté deux fois ; rien n'est retiré.
route("POST", "/programme/manuels/fournitures", async (ctx) => {
  exigeEditionProgramme(ctx);
  await exigeProgramme();
  const annee = await anneeCourante(ctx.body?.annee_id);
  const niveau = ctx.body?.niveau ? erreurPR(() => PR.niveauValide(ctx.body.niveau)) : null;
  const [manuels, classes, lignes] = await tx([
    ["select niveau, titre, editeur from app.programme_manuels where a_fournir order by niveau, discipline, ordre, id"],
    ["select c.id, c.nom, to_jsonb(c)->>'niveau_planete' as niveau_planete from app.classes c where c.annee_id=$1", [annee]],
    ["select f.classe_id, lower(f.libelle) as l, f.ordre from app.fournitures_classe f join app.classes c on c.id=f.classe_id and c.annee_id=$1", [annee]],
  ]);
  const ajouts = [];
  const touchees = new Set();
  for (const c of classes) {
    const n = PL.niveauDe(c);
    if (!n || (niveau && n !== niveau)) continue;
    const presentes = new Set(lignes.filter((l) => l.classe_id === c.id).map((l) => l.l));
    let ordre = Math.max(0, ...lignes.filter((l) => l.classe_id === c.id).map((l) => l.ordre || 0));
    for (const m of manuels.filter((x) => x.niveau === n)) {
      const lib = PR.libelleFourniture(m);
      if (presentes.has(lib.toLowerCase())) continue;
      presentes.add(lib.toLowerCase());
      ordre += 1;
      ajouts.push(["insert into app.fournitures_classe (classe_id, libelle, quantite, remarque, ordre) values ($1,$2,1,$3,$4)", [c.id, lib, "Manuel (toute édition agréée)", ordre]]);
      touchees.add(c.id);
    }
  }
  if (ajouts.length) await tx(ajouts);
  await journal(ctx, "manuels_fournitures", "programme", null, { ajoutes: ajouts.length, classes: touchees.size, niveau });
  return { ajoutes: ajouts.length, classes: touchees.size };
});

// ── Santé ─────────────────────────────────────────────────────────────────
route("GET", "/", async () => {
  const [[base], [a]] = await tx([
    ["select (select count(*) from app.eleves) as eleves, (select count(*) from app.classes) as classes, now() as heure"],
    ["select libelle from app.annees where active"],
  ]);
  return { ok: true, service: "ecole-gestion api v2", annee: a?.libelle, base };
}, { public: true });

// ═══════════════════════════════════════════════════════════════════════════
export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    // Vercel : /api/v2/xxx est réécrit en /api/v2?__p=xxx (voir vercel.json).
    const rewritten = url.searchParams.get("__p");
    url.searchParams.delete("__p");
    const path = rewritten !== null ? "/" + rewritten.replace(/^\/+/, "") : url.pathname.replace(/^\/api(\/v2)?/, "") || "/";
    try {
      for (const r of routes) {
        if (r.method !== request.method) continue;
        const m = path.match(r.re);
        if (!m) continue;
        const ctx = {
          params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])),
          query: Object.fromEntries(url.searchParams),
          body: ["POST", "PUT"].includes(request.method) ? await request.json().catch(() => ({})) : {},
          token: (request.headers.get("authorization") || "").replace(/^Bearer /, ""),
        };
        if (!r.pub) {
          const t = await readToken((request.headers.get("authorization") || "").replace(/^Bearer /, ""));
          if (!t || t.parent) fail(401, "Session expirée, reconnectez-vous.");
          ctx.user = await one(`select ${USER_COLS} from app.utilisateurs where id=$1 and actif`, [t.id]);
          if (!ctx.user) fail(401, "Compte désactivé.");
          // « Voir comme » depuis la console Angy Company : l'écran de la personne, sans rien pouvoir modifier.
          if (t.lec) {
            if (request.method !== "GET") fail(403, "« Voir comme » : lecture seule, rien ne peut être modifié. Ouvrez l'école en mode support depuis la console pour agir.");
            ctx.user = { ...ctx.user, doit_changer_mdp: false };
          }
          await chargerRoles();
          if (espaceProf(ctx.user) && !ESPACE_PROF.has(`${r.method} ${r.pattern}`)) fail(403, "L'espace enseignant donne accès seulement à votre classe : élèves, notes, absences et emploi du temps.");
          await verifierClasse(ctx, ctx.query.classe_id ?? ctx.body?.classe_id);
        }
        const out = await r.handler(ctx);
        return out instanceof Response ? out : json(out);
      }
      return json({ error: "Route inconnue." }, 404);
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return json({ error: e.message || "Erreur serveur.", ...(e instanceof HttpError && e.data ? e.data : {}) }, e.status || 500);
    }
  },
};
