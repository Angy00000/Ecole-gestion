import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, ChevronUp, Rocket, BellRing, AlertCircle } from "lucide-react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";

// Guide de mise en route du tableau de bord : les étapes pour que l'école soit prête, cochées toutes seules,
// puis les oublis (classes sans matières, élèves sans téléphone de parent…). « Plus tard » ne fait que repousser :
// le guide revient de lui-même après quelques jours tant qu'il reste quelque chose à compléter.
const REPORT_JOURS = 3;
const cle = () => "mise-en-route-plus-tard";
const lire = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const ecrire = (k, v) => { try { localStorage.setItem(k, v); } catch { /* navigateur privé */ } };

export default function MiseEnRoute() {
  const { data } = useQuery({ queryKey: ["mise-en-route"], queryFn: () => api.get("/mise-en-route"), staleTime: 30_000 });
  const [reporte, setReporte] = useState(() => Number(lire(cle())) > Date.now());
  const [ouvert, setOuvert] = useState(true);
  const s = useSession();
  // Sans le module « Paiements et caisse » (école sans frais), une classe sans mensualité n'est pas un oubli.
  const etapes = data?.etapes || [], oublis = (data?.oublis || []).filter((o) => o.id !== "mensualite" || s.module("finances"));
  if (reporte || !etapes.length) return null;
  const faites = etapes.filter((e) => e.fait).length;
  const enRoute = faites === etapes.length;
  if (enRoute && !oublis.length) return null;
  const suivante = etapes.find((e) => !e.fait);
  const plusTard = () => { ecrire(cle(), String(Date.now() + REPORT_JOURS * 864e5)); setReporte(true); };
  return (
    <div className="card c12 mer">
      <div className="mer-head">
        <span className="mer-ico">{enRoute ? <BellRing size={20} /> : <Rocket size={20} />}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>{enRoute ? "Quelques informations à compléter" : "Mise en route de votre école"}</strong>
          <div className="small muted">{enRoute
            ? `${oublis.length} point${oublis.length > 1 ? "s" : ""} oublié${oublis.length > 1 ? "s" : ""} · ce rappel disparaît quand tout est complété`
            : `${faites} étape${faites > 1 ? "s" : ""} sur ${etapes.length} · chaque étape se coche toute seule quand elle est faite`}</div>
          {!enRoute && <div className="mer-barre"><span style={{ width: `${(faites / etapes.length) * 100}%` }} /></div>}
        </div>
        <button className="btn ghost icon sm" aria-label={ouvert ? "Replier" : "Déplier"} onClick={() => setOuvert(!ouvert)}>{ouvert ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</button>
        <button className="btn ghost sm" title={`Le guide reviendra dans ${REPORT_JOURS} jours s'il reste quelque chose à faire`} onClick={plusTard}>Plus tard</button>
      </div>
      {ouvert && !enRoute && (
        <ol className="mer-liste">
          {etapes.map((e, i) => (
            <li key={e.id} className={e.fait ? "fait" : e === suivante ? "suivante" : ""}>
              <span className="mer-num">{e.fait ? <CheckCircle2 size={20} /> : i + 1}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="mer-titre">{e.titre}</div>
                {!e.fait && <div className="small muted">{e.texte}</div>}
              </div>
              {!e.fait && <Link className={`btn sm ${e === suivante ? "primary" : ""}`} to={e.lien}>{e.bouton}</Link>}
            </li>
          ))}
        </ol>
      )}
      {ouvert && oublis.length > 0 && (
        <>
          {!enRoute && <div className="mer-sous">Déjà repéré, à compléter aussi</div>}
          <ul className="mer-liste">
            {oublis.map((o) => (
              <li key={o.id} className="oubli">
                <span className="mer-num"><AlertCircle size={18} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="mer-titre">{o.titre}</div>
                  <div className="small muted">{o.texte}</div>
                </div>
                <Link className="btn sm" to={o.lien}>{o.bouton}</Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
