export function calculateMonthlyRewards(transactions, stats, month, overdueCard) {
  const monthTransactions = transactions.filter(
    transaction =>
      transaction.date.startsWith(month) &&
      transaction.type !== "t" &&
      transaction.type !== "i"
  );
  const result = stats.rp - stats.dp;
  const badges = [
    {
      icon: "🧭",
      name: "Mapa do mês",
      hint: "Registre seus movimentos",
      ok: monthTransactions.length > 0,
      points: 10
    },
    {
      icon: "☀️",
      name: "Contas em dia",
      hint: "Sem lançamentos ou faturas vencidos",
      ok: monthTransactions.length > 0 && stats.late === 0 && !overdueCard,
      points: 20
    },
    {
      icon: "🌱",
      name: "Saldo positivo",
      hint: "Receitas acima das despesas",
      ok: stats.rp > 0 && result > 0,
      points: 25
    },
    {
      icon: "🐷",
      name: "Poupança ativa",
      hint: "Guarde 10% ou mais da renda",
      ok: stats.rp > 0 && result / stats.rp >= 0.1,
      points: 30
    }
  ];

  const xp = badges.reduce((total, badge) => total + (badge.ok ? badge.points : 0), 0);
  const thresholds = [0, 25, 55, 85];
  const levels = ["Começando", "Organizador", "Planejador", "Guardião"];
  let levelIndex = 0;

  for (let index = 1; index < thresholds.length; index += 1) {
    if (xp >= thresholds[index]) levelIndex = index;
  }

  const maxLevel = levelIndex === levels.length - 1;
  const nextLevelIndex = Math.min(levelIndex + 1, levels.length - 1);
  const nextThreshold = thresholds[nextLevelIndex];

  return {
    badges,
    xp,
    level: levels[levelIndex],
    nextLevel: levels[nextLevelIndex],
    remainingXp: nextThreshold - xp,
    progress: maxLevel
      ? 100
      : Math.round(
          ((xp - thresholds[levelIndex]) /
            (nextThreshold - thresholds[levelIndex])) *
            100
        ),
    maxLevel
  };
}
