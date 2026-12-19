import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Megaphone, X } from "lucide-react";
import { api } from "../lib/api";

// Annonces d'Angy Company (publiées depuis la console Easy School), affichées en haut du logiciel.
// Chacun peut les fermer une par une sur son appareil.
const CLE = "annonces_angy_vues";
const lues = () => { try { return JSON.parse(localStorage.getItem(CLE) || "[]"); } catch { return []; } };

export default function AnnoncesAngy() {
  const [vues, setVues] = useState(lues);
  const { data } = useQuery({ queryKey: ["annonces-angy"], queryFn: () => api.get("/annonces-angy"), staleTime: 5 * 60e3, refetchInterval: 10 * 60e3, retry: false });
  const liste = (Array.isArray(data) ? data : []).filter((a) => !vues.includes(a.id));
  if (!liste.length) return null;
  const fermer = (id) => { const v = [...vues, id].slice(-50); setVues(v); try { localStorage.setItem(CLE, JSON.stringify(v)); } catch { /* */ } };
  return liste.map((a) => (
    <div key={a.id} className={`annonce-angy ${a.niveau === "important" ? "important" : ""}`} role="status">
      <Megaphone size={17} />
      <div><strong>{a.titre}</strong>{a.message}<span className="annonce-angy-de">Angy Company</span></div>
      <button onClick={() => fermer(a.id)} aria-label="Fermer l'annonce"><X size={16} /></button>
    </div>
  ));
}
