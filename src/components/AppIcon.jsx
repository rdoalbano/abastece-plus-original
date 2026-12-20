// Ícones lineares originais do Abastece+, sem dependências adicionais.
function IconShape({ name }) {
  switch (name) {
    case "dashboard":
      return <><path d="M4 18a9 9 0 1 1 16 0"/><path d="M5.5 12.5h2M12 5v2M18.5 12.5h-2M7.4 7.9l1.4 1.4M16.6 7.9l-1.4 1.4M12 14l4-4"/><circle cx="12" cy="14" r="1.4"/><path d="M7 20h10"/></>;
    case "trip":
      return <><circle cx="5" cy="18" r="2.2"/><path d="M7.2 18H15a4 4 0 0 0 0-8h-3a2.5 2.5 0 0 1 0-5h4.8"/><circle cx="19" cy="5" r="2.2"/></>;
    case "vehicle":
      return <><path d="m5 11 1.6-4.4A2.4 2.4 0 0 1 8.9 5h6.2a2.4 2.4 0 0 1 2.3 1.6L19 11M5 11h14a2 2 0 0 1 2 2v4a1 1 0 0 1-1 1h-1v2h-3v-2H8v2H5v-2H4a1 1 0 0 1-1-1v-4a2 2 0 0 1 2-2Z"/><path d="M7 14.5h2M15 14.5h2M10 15.5h4"/></>;
    case "calculator":
      return <><rect x="5" y="3" width="14" height="18" rx="2.5"/><rect x="8" y="6" width="8" height="4" rx=".7"/><path d="M8 14h2m-1-1v2m5-1h2M8 18h2m4 0h2"/></>;
    case "history":
      return <><rect x="4" y="3" width="11" height="18" rx="2"/><rect x="7" y="6" width="5" height="5" rx=".7"/><path d="M3 21h13M15 13h1a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6a3 3 0 0 0-1-2.2L18 6"/><path d="m18 6-1.2 1.2L19 10"/></>;
    case "stations":
      return <><path d="M20 9.7C20 15.1 12 21 12 21S4 15.1 4 9.7a8 8 0 0 1 16 0Z"/><rect x="9" y="6" width="5" height="7" rx="1"/><path d="M10.4 8.5h2.2M14 10.5h.7a1 1 0 0 1 1 1v1M8.5 13h6"/></>;
    case "reports":
      return <><path d="M20 4H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h3v3l4-3h9a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"/><path d="M7 8h10M7 12h7"/></>;
    case "bug":
      return <><rect x="7" y="6" width="10" height="13" rx="5"/><path d="M12 6V4M9 4l1.5 2M15 4l-1.5 2M4 9h3m10 0h3M4 13h3m10 0h3M5 18l3-2m8 0 3 2M8 11h8M12 11v8"/></>;
    case "idea":
      return <><path d="M8 15.7a6 6 0 1 1 8 0c-.8.7-1.3 1.5-1.3 2.3H9.3c0-.8-.5-1.6-1.3-2.3ZM10 21h4M12 1v1M3 9H1m22 0h-2M4 3l1.5 1.5M20 3l-1.5 1.5"/></>;
    case "account":
      return <><circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9" r="2.8"/><path d="M5.2 18.6a7.1 7.1 0 0 1 13.6 0"/></>;
    default:
      return null;
  }
}

export default function AppIcon({ name, size = 24, className }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <IconShape name={name} />
    </svg>
  );
}
