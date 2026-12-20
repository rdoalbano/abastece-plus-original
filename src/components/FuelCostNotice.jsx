import "./FuelCostNotice.css";

export default function FuelCostNotice({ tank = false }) {
  return (
    <aside className="fuel-cost-notice" role="note" aria-label="Importante: margem de segurança">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M10.3 3.8 2.5 18a1.9 1.9 0 0 0 1.7 2.8h15.6a1.9 1.9 0 0 0 1.7-2.8L13.7 3.8a1.9 1.9 0 0 0-3.4 0Z"/>
        <path d="M12 9v4.5"/><circle cx="12" cy="17" r=".65" fill="currentColor" stroke="none"/>
      </svg>
      <div>
        <strong>Importante — margem de segurança</strong>
        <p>Considere este valor apenas como referência mínima de planejamento, não como garantia. Reserve um valor extra para combustível e imprevistos. {tank ? "Não ultrapasse a capacidade nominal do tanque; planeje outro abastecimento se precisar." : "Planeje abastecimentos adicionais se necessário e não conte com a reserva para chegar ao destino."}</p>
      </div>
    </aside>
  );
}
