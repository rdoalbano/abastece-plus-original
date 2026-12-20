import AppIcon from "./AppIcon";
import "./Navigation.css";

const navigationItems = [
  { id: "prices", label: "Visão geral", compact: "Início", icon: "dashboard" },
  { id: "vehicle", label: "Meu veículo", compact: "Veículo", icon: "vehicle" },
  { id: "community", label: "Postos", compact: "Postos", icon: "stations" },
  { id: "trip", label: "Planejar viagem", compact: "Rota", icon: "trip" },
  { id: "calculator", label: "Calculadora", compact: "Calcular", icon: "calculator" },
  { id: "history", label: "Abastecimentos", compact: "Abast.", icon: "history" },
  { id: "trips", label: "Histórico de viagens", compact: "Viagens", icon: "trip" },
  { id: "reports", label: "Reports", compact: "Reports", icon: "reports" },
];

export default function Navigation({ activeTab, onTabChange }) {
  return (
    <nav className="app-navigation" aria-label="Navegação principal">
      {navigationItems.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`app-navigation-item ${item.id === "reports" ? "app-navigation-report" : ""} ${activeTab === item.id ? "active" : ""}`}
          aria-current={activeTab === item.id ? "page" : undefined}
          onClick={() => onTabChange(item.id)}
        >
          <span className="app-navigation-icon" aria-hidden="true">
            <AppIcon name={item.icon} />
          </span>
          <span className="nav-label">{item.label}</span>
          <span className="nav-compact">{item.compact}</span>
        </button>
      ))}
    </nav>
  );
}
