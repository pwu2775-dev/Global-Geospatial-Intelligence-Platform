import ProductionDashboard from "./ProductionDashboard";
import "./production.css";
export type ProductionDestination = "power" | "economy" | "analysis" | "layers";
export default function ProductionPanel({onNavigate}: {onNavigate?: (destination: ProductionDestination) => void}) {
  return <section className="production-panel"><ProductionDashboard onNavigate={onNavigate}/></section>;
}
