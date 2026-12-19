import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, X, CheckCircle2 } from "lucide-react";
import { api } from "../lib/api";

// Annonces d'Angy Company, bien visibles : à la première ouverture, une fenêtre à fermer avec « J'ai lu » ;
// ensuite un bandeau coloré en haut du logiciel, jusqu'à ce que la personne le ferme (sur cet appareil).
const CLE = "annonces_angy_vues";
const CLE_LUES = "annonces_angy_lues";
const lire = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]"); } catch { return []; } };
const garder = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v.slice(-50))); } catch { /* */ } };

export default function AnnoncesAngy() {
  const [vues, setVues] = useState(() => lire(CLE));
  const [lues, setLues] = useState(() => lire(CLE_LUES));
  const { data } = useQuery({ queryKey: ["annonces-angy"], queryFn: () => api.get("/annonces-angy"), staleTime: 5 * 60e3, refetchInterval: 10 * 60e3, retry: false });
  const liste = (Array.isArray(data) ? data : []).filter((a) => !vues.includes(a.id));
  const nouvelles = liste.filter((a) => !lues.includes(a.id));
  const bouton = useRef(null);
  useEffect(() => { if (nouvelles.length) bouton.current?.focus(); }, [nouvelles.length]);
  if (!liste.length) return null;
  const fermer = (id) => { const v = [...vues, id]; setVues(v); garder(CLE, v); };
  const jaiLu = () => { const l = [...lues, ...nouvelles.map((a) => a.id)]; setLues(l); garder(CLE_LUES, l); };
  return (
    <>
      {liste.map((a) => (
        <div key={a.id} className={`annonce-forte ${a.niveau === "important" ? "important" : ""}`} role="status">
          <span className="annonce-forte-ic"><Megaphone size={20} /></span>
          <div>
            <strong>{a.titre}</strong>
            <span>{a.message}</span>
          </div>
          <button onClick={() => fermer(a.id)} aria-label="Fermer l'annonce" title="Fermer l'annonce"><X size={18} /></button>
        </div>
      ))}
      {nouvelles.length > 0 && (
        <div className="annonce-fenetre-fond">
          <div className={`annonce-fenetre ${nouvelles.some((a) => a.niveau === "important") ? "important" : ""}`} role="dialog" aria-modal="true" aria-labelledby="annonce-fenetre-titre">
            <div className="annonce-fenetre-tete">
              <span className="annonce-forte-ic"><Megaphone size={24} /></span>
              <div><small>Annonce d'Angy Company</small><h2 id="annonce-fenetre-titre">{nouvelles.length > 1 ? `${nouvelles.length} nouvelles annonces` : nouvelles[0].titre}</h2></div>
            </div>
            <div className="annonce-fenetre-corps">
              {nouvelles.map((a) => (
                <div key={a.id}>
                  {nouvelles.length > 1 && <strong>{a.titre}</strong>}
                  <p>{a.message}</p>
                </div>
              ))}
            </div>
            <button ref={bouton} className="annonce-fenetre-ok" onClick={jaiLu}><CheckCircle2 size={18} />J'ai lu</button>
          </div>
        </div>
      )}
    </>
  );
}
