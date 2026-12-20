// ========================================
// VALIDAR REGISTROS
// ========================================

function getValidRecords(history) {
  if (!Array.isArray(history)) {
    return [];
  }

  return history.filter(
    (record) =>
      record &&
      typeof record.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(record.date) &&
      typeof record.fuel === "string" &&
      record.fuel.trim() !== "" &&
      Number.isFinite(record.amount) &&
      record.amount > 0 &&
      Number.isFinite(record.liters) &&
      record.liters > 0,
  );
}

// ========================================
// IDENTIFICAR MÊS E ANO
// ========================================

function getMonthKey(date) {
  const year = date.getFullYear();

  const month = String(
    date.getMonth() + 1,
  ).padStart(2, "0");

  return `${year}-${month}`;
}

// ========================================
// MESES DISPONÍVEIS NO HISTÓRICO
// ========================================

export function getAvailableMonths(history) {
  const records = getValidRecords(history);

  const months = [
    ...new Set([
      getMonthKey(new Date()),
      ...records.map((record) =>
        record.date.slice(0, 7),
      ),
    ]),
  ];

  return months.sort((a, b) =>
    b.localeCompare(a),
  );
}

// ========================================
// FORMATAR O NOME DO MÊS
// ========================================

export function formatMonth(month) {
  if (month === "all") {
    return "Todos os períodos";
  }

  const [year, monthNumber] = month.split("-");

  const date = new Date(
    Number(year),
    Number(monthNumber) - 1,
    1,
  );

  return date.toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric",
  });
}

// ========================================
// FILTRAR ABASTECIMENTOS
// ========================================

export function filterFuelRecords(
  history,
  {
    month = "all",
    fuel = "all",
  } = {},
) {
  const records = getValidRecords(history);

  return records.filter((record) => {
    const matchesMonth =
      month === "all" ||
      record.date.startsWith(month);

    const matchesFuel =
      fuel === "all" ||
      record.fuel === fuel;

    return matchesMonth && matchesFuel;
  });
}

// ========================================
// CALCULAR ESTATÍSTICAS
// ========================================

export function calculateFuelStatistics(history) {
  const records = getValidRecords(history);

  const totalSpent = records.reduce(
    (total, record) => total + record.amount,
    0,
  );

  const totalLiters = records.reduce(
    (total, record) => total + record.liters,
    0,
  );

  const totalRefills = records.length;

  const averageSpent =
    totalRefills > 0
      ? totalSpent / totalRefills
      : 0;

  // Agrupa os registros por combustível

  const fuelGroups = new Map();

  for (const record of records) {
    const current = fuelGroups.get(record.fuel) ?? {
      fuel: record.fuel,
      totalSpent: 0,
      totalLiters: 0,
      totalRefills: 0,
    };

    current.totalSpent += record.amount;

    current.totalLiters += record.liters;

    current.totalRefills += 1;

    fuelGroups.set(record.fuel, current);
  }

  const byFuel = [...fuelGroups.values()].map(
    (group) => ({
      ...group,

      averagePrice:
        group.totalLiters > 0
          ? group.totalSpent / group.totalLiters
          : 0,
    }),
  );

  return {
    totalSpent,
    totalLiters,
    totalRefills,
    averageSpent,
    byFuel,
  };
}

// ========================================
// EVOLUÇÃO DOS GASTOS MENSAIS
// ========================================

export function getMonthlySpending(
  history,
  numberOfMonths = 6,
) {
  const records = getValidRecords(history);

  const today = new Date();

  const totalMonths = Number.isInteger(numberOfMonths)
    ? Math.min(24, Math.max(1, numberOfMonths))
    : 6;

  const monthlyData = [];

  for (
    let index = totalMonths - 1;
    index >= 0;
    index--
  ) {
    const date = new Date(
      today.getFullYear(),
      today.getMonth() - index,
      1,
    );

    const monthKey = getMonthKey(date);

    const monthlyRecords = records.filter(
      (record) =>
        record.date.startsWith(monthKey),
    );

    const totalSpent = monthlyRecords.reduce(
      (total, record) => total + record.amount,
      0,
    );

    monthlyData.push({
      month: monthKey,

      label: date.toLocaleDateString("pt-BR", {
        month: "short",
        year: "2-digit",
      }),

      totalSpent,

      totalRefills: monthlyRecords.length,
    });
  }

  return monthlyData;
}