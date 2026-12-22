import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import EspaceParents from "./pages/EspaceParents";
import { CartesAccesImpression } from "./pages/AccesParents";
import { useSession } from "./lib/session";
import { Spinner, ErrorBox } from "./components/ui";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Eleves from "./pages/Eleves";
import Planete from "./pages/Planete";
import EspaceDirecteur from "./pages/directeur/EspaceDirecteur";
import ImpressionDirecteur from "./pages/directeur/ImpressionDirecteur";
import { MonCahierJournal, MaRemediation } from "./pages/EspaceProfPlanete";
import Programme from "./pages/Programme";
import EleveFiche from "./pages/EleveFiche";
import Classes from "./pages/Classes";
import Parametres from "./pages/Parametres";
import Encaissements from "./pages/Encaissements";
import Caisse from "./pages/Caisse";
import EncaissementGroupe from "./pages/EncaissementGroupe";
import Impayes from "./pages/Impayes";
import Depenses from "./pages/Depenses";
import Recu, { RecusLot } from "./pages/Recu";
import Personnel, { PersonnelImpression } from "./pages/Personnel";
import Notes from "./pages/Notes";
import Bulletins from "./pages/Bulletins";
import Absences from "./pages/Absences";
import Emploi, { EmploiImpression } from "./pages/Emploi";
import Recettes from "./pages/Recettes";
import Rapports from "./pages/Rapports";
import Service from "./pages/Service";
import Fournitures from "./pages/Fournitures";
import EspaceProf from "./pages/EspaceProf";
import Gardien from "./pages/Gardien";
import { ListeFournituresImpression } from "./pages/FournituresClasses";
import Vierges, { ViergesImpression } from "./pages/Vierges";
import Listes, { ListeImpression } from "./pages/Listes";
import MiseAJour from "./components/MiseAJour";
import Documents from "./pages/Documents";
import Factures, { FacturesImpression } from "./pages/Factures";
import Evenements, { EvenementFiche } from "./pages/Evenements";
import EvenementSupports from "./pages/EvenementSupports";
import Archives from "./pages/Archives";
import Infirmerie from "./pages/Infirmerie";
import VieScolaire, { VieScolaireImpression } from "./pages/VieScolaire";
import { RapportImpression as RapportInfirmerie } from "./pages/InfirmerieRapport";
import Reunions, { ReunionFiche, PvImpression } from "./pages/Reunions";
import Annonces from "./pages/Annonces";

export default function App() {
  const s = useSession();
  const loc = useLocation();
  if (loc.pathname.startsWith("/parents")) return <EspaceParents />;
  if (!s.token) return <><Login /><MiseAJour /></>;
  if (s.bootError) return <div style={{ padding: 40, maxWidth: 520 }}><ErrorBox error={s.bootError} /><button className="btn" style={{ marginTop: 16 }} onClick={s.logout}>Revenir à la connexion</button></div>;
  if (!s.ready) return <Spinner />;
  return (
    <>
    <MiseAJour />
    {s.espaceProf ? (
    <Routes>
      <Route path="emploi/imprimer" element={<EmploiImpression />} />
      <Route path="bulletins/imprimer" element={<Bulletins />} />
      <Route path="reunions/:id/pv" element={<PvImpression />} />
      <Route element={<Layout />}>
        <Route index element={<EspaceProf />} />
        <Route path="cahier-journal" element={<MonCahierJournal />} />
        <Route path="remediation" element={<MaRemediation />} />
        <Route path="programme" element={<Programme />} />
        <Route path="eleves" element={<Eleves />} />
        <Route path="eleves/:id" element={<EleveFiche />} />
        <Route path="notes" element={<Notes />} />
        <Route path="absences" element={<Absences />} />
        <Route path="emploi" element={<Emploi />} />
        <Route path="reunions" element={<Reunions />} />
        <Route path="reunions/:id" element={<ReunionFiche />} />
        <Route path="annonces" element={<Annonces />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    ) : (
    <Routes>
        <Route path="recus/lot" element={<RecusLot />} />
        <Route path="recus/:id" element={<Recu />} />
        <Route path="documents" element={<Documents />} />
        <Route path="imprimes/imprimer" element={<ViergesImpression />} />
        <Route path="listes/imprimer" element={<ListeImpression />} />
        <Route path="fournitures/liste" element={<ListeFournituresImpression />} />
        <Route path="reunions/:id/pv" element={<PvImpression />} />
        {s.peut("eleves.ecrire") && <Route path="acces-parents/imprimer" element={<CartesAccesImpression />} />}
        {s.peut("pedagogie.lire") && <Route path="emploi/imprimer" element={<EmploiImpression />} />}
        {s.peut("infirmerie.lire") && <Route path="infirmerie/rapport" element={<RapportInfirmerie />} />}
        {(s.peut("surveillance.lire") || s.peut("absences.ecrire")) && <Route path="vie-scolaire/imprimer" element={<VieScolaireImpression />} />}
        {s.peut("finances.lire") && <Route path="factures/imprimer" element={<FacturesImpression />} />}
        {s.peut("evenements.lire") && <Route path="evenements/:id/imprimer" element={<EvenementSupports />} />}
        {(s.peut("personnel.lire") || s.peut("enseignants.ecrire")) && <Route path="personnel/imprimer" element={<PersonnelImpression />} />}
        {s.peut("etablissement.ecrire") && s.module("directeur") && <Route path="directeur/imprimer" element={<ImpressionDirecteur />} />}
        {s.peut("pedagogie.lire") && <Route path="bulletins/imprimer" element={<Bulletins />} />}
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="eleves" element={<Eleves />} />
          <Route path="eleves/:id" element={<EleveFiche />} />
          <Route path="classes" element={<Classes />} />
          <Route path="imprimes" element={<Vierges />} />
          <Route path="listes" element={<Listes />} />
          {s.peut("eleves.lire") && <Route path="planete" element={<Planete />} />}
          <Route path="parametres/*" element={<Parametres />} />
          <Route path="reunions" element={<Reunions />} />
          <Route path="reunions/:id" element={<ReunionFiche />} />
          <Route path="annonces" element={<Annonces />} />
          {s.gardien && <Route path="gardien" element={<Gardien />} />}
          {s.peut("etablissement.ecrire") && <Route path="archives" element={<Archives />} />}
          {s.peut("etablissement.ecrire") && <Route path="directeur" element={<EspaceDirecteur />} />}
          {(s.peut("finances.lire") || s.peut("finances.encaisser")) && <Route path="paiements" element={<Encaissements />} />}
          {s.peut("finances.lire") && <Route path="caisse" element={<Caisse />} />}
          {s.peut("finances.encaisser") && <Route path="paiements/groupe" element={<EncaissementGroupe />} />}
          {s.peut("finances.lire") && <Route path="impayes" element={<Impayes />} />}
          {s.peut("finances.lire") && <Route path="factures" element={<Factures />} />}
          {s.peut("depenses.lire") && <Route path="depenses" element={<Depenses />} />}
          {s.peut("evenements.lire") && <Route path="evenements" element={<Evenements />} />}
          {s.peut("evenements.lire") && <Route path="evenements/:id" element={<EvenementFiche />} />}
          {s.peut("depenses.lire") && <Route path="recettes" element={<Recettes />} />}
          {s.peut("infirmerie.lire") && <Route path="infirmerie" element={<Infirmerie />} />}
          {s.peut("surveillance.lire") && <Route path="vie-scolaire" element={<VieScolaire />} />}
          {s.peut("finances.lire") && <Route path="rapports" element={<Rapports />} />}
          {s.peut("finances.lire") && <Route path="services/:type" element={<Service />} />}
          {(s.peut("finances.lire") || s.peut("stock.lire")) && <Route path="fournitures" element={<Fournitures />} />}
          {s.peut("pedagogie.lire") && <Route path="notes" element={<Notes />} />}
          {s.peut("pedagogie.lire") && <Route path="absences" element={<Absences />} />}
          {(s.peut("personnel.lire") || s.peut("enseignants.ecrire")) && <Route path="personnel" element={<Personnel />} />}
          <Route path="enseignants" element={<Navigate to="/personnel?service=enseignant" replace />} />
          {s.peut("pedagogie.lire") && <Route path="emploi" element={<Emploi />} />}
          {s.peut("pedagogie.lire") && <Route path="programme" element={<Programme />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    )}
    </>
  );
}
