import { useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, ShieldCheck, Check, X } from "lucide-react";

// Conformité de l'école (pourcentage). Masquée par défaut, comme les chiffres : un clic pour l'afficher, choix gardé sur l'appareil.
const CLE = "conformite_visible";
const lire = () => { try { return localStorage.getItem(CLE) === "1"; } catch { return false; } };

export default function Conformite({ c }) {
  const [vis, setVisState] = useState(lire);
  const [detail, setDetail] = useState(false);
  const setVis = (v) => { setVisState(v); if (!v) setDetail(false); try { localStorage.setItem(CLE, v ? "1" : "0"); } catch { /* rien */ } };
  const ok = c.items.filter((x) => x.ok).length;
  return (
    <div className="card c12" style={{ padding: "12px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <ShieldCheck size={18} />
        <strong>Conformité de l'école</strong>
        {vis ? (
          <>
            <div style={{ flex: 1, minWidth: 120, height: 8, borderRadius: 8, background: "rgba(0,0,0,.08)", overflow: "hidden" }}>
              <div style={{ width: `${c.pct}%`, height: "100%", background: c.pct >= 80 ? "#15803d" : c.pct >= 50 ? "#d97706" : "#dc2626" }} />
            </div>
            <strong>{c.pct} %</strong>
            <span className="small muted">{ok}/{c.items.length}</span>
            <button className="btn sm" onClick={() => setDetail(!detail)}>{detail ? "Masquer le détail" : "Détail"}</button>
          </>
        ) : <span style={{ flex: 1 }} className="muted">• • • • •</span>}
        <button className="btn sm" onClick={() => setVis(!vis)} title={vis ? "Masquer" : "Afficher"} aria-pressed={vis}>
          {vis ? <EyeOff size={15} /> : <Eye size={15} />}<span className="hide-m">{vis ? "Masquer" : "Afficher"}</span>
        </button>
      </div>
      {vis && detail && (
        <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
          {c.items.map((x) => (
            <div key={x.l} className="small" style={{ display: "flex", gap: 8, alignItems: "center" }}>
              {x.ok ? <Check size={15} color="#15803d" /> : <X size={15} color="#dc2626" />}<span>{x.l}</span>
            </div>
          ))}
          <div className="small" style={{ marginTop: 6 }}><Link to="/parametres">Paramètres</Link> · <Link to="/archives">Archives</Link></div>
        </div>
      )}
    </div>
  );
}
