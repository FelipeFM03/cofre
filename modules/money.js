export function pad(value) {
  return String(value).padStart(2, "0");
}

export function today() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseMoney(input) {
  let value = String(input).replace(/R\$|\s/g, "");
  if (!value) return 0;

  const negative = value[0] === "-";
  if (negative) value = value.slice(1);
  if (value.includes(",")) value = value.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(value)) value = value.replace(/\./g, "");

  const match = value.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return NaN;

  const cents = Number(match[1]) * 100 + Number((match[2] || "").padEnd(2, "0") || 0);
  return negative ? -cents : cents;
}

export function formatPlain(cents) {
  return `${cents < 0 ? "-" : ""}${Math.floor(Math.abs(cents) / 100)},${pad(Math.abs(cents) % 100)}`;
}

export function formatBRL(cents) {
  return `${cents < 0 ? "-" : ""}R$ ${Math.floor(Math.abs(cents) / 100).toLocaleString("pt-BR")},${pad(Math.abs(cents) % 100)}`;
}

export function monthLabel(month) {
  const [year, value] = month.split("-");
  return new Date(Number(year), Number(value) - 1, 1).toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric"
  });
}

export function shiftMonth(month, delta) {
  const [yearValue, monthValue] = month.split("-").map(Number);
  const date = new Date(yearValue, monthValue - 1 + delta, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export function formatDate(date) {
  return date.split("-").reverse().join("/");
}
