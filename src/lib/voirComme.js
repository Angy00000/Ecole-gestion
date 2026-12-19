// « Voir comme » depuis la console Angy Company : la session porte « lec » (lecture seule) et le nom de la personne.
// Un bandeau fixe le rappelle tant que cette session est ouverte ; « Quitter » ferme la session.
// Le serveur refuse de toute façon toute modification avec ce jeton.
export function bandeauVoirComme(cle) {
  try {
    const t = localStorage.getItem(cle);
    if (!t) return;
    const o = JSON.parse(decodeURIComponent(escape(atob(t.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")))));
    if (!o.lec) return;
    const d = document.createElement("div");
    d.setAttribute("role", "status");
    d.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;gap:12px;align-items:center;justify-content:center;flex-wrap:wrap;padding:10px 14px;background:#7a3cc4;color:#fff;font:600 14px/1.35 system-ui,sans-serif;box-shadow:0 -4px 16px rgba(0,0,0,.18)";
    const s = document.createElement("span");
    s.textContent = `Vous voyez l'écran de ${o.nom || "ce compte"}, en lecture seule : rien ne peut être modifié.`;
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = "Quitter";
    b.style.cssText = "border:0;border-radius:8px;padding:6px 14px;background:#fff;color:#7a3cc4;font:inherit;cursor:pointer";
    b.onclick = () => { localStorage.removeItem(cle); location.replace("/"); };
    d.append(s, b);
    document.body.appendChild(d);
  } catch { /* pas de bandeau */ }
}
