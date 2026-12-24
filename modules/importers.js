import { pad } from "./money.js";

const fold = value =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

function makeDate(year, month, day) {
  year = Number(year);
  month = Number(month);
  day = Number(day);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) {
    return "";
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDate(value) {
  value = String(value || "").trim();
  let match;
  if ((match = value.match(/^(\d{4})(\d{2})(\d{2})/))) {
    return makeDate(match[1], match[2], match[3]);
  }
  if ((match = value.match(/^(\d{4})-(\d{2})-(\d{2})/))) {
    return makeDate(match[1], match[2], match[3]);
  }
  if ((match = value.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/))) {
    return makeDate(match[3], match[2], match[1]);
  }
  return "";
}

export function parseStatementAmount(input) {
  let value = String(input == null ? "" : input).trim();
  if (!value) return NaN;

  let negative = false;
  let match;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1).trim();
  }
  if ((match = value.match(/^(.*\d)\s*([DC])$/i))) {
    negative = negative || match[2].toUpperCase() === "D";
    value = match[1];
  }
  if (/-$/.test(value)) {
    negative = true;
    value = value.slice(0, -1).trim();
  }
  if (value[0] === "-") {
    negative = true;
    value = value.slice(1).trim();
  } else if (value[0] === "+") {
    value = value.slice(1).trim();
  }

  value = value.replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (value[0] === "-") {
    negative = true;
    value = value.slice(1);
  }

  const comma = value.lastIndexOf(",");
  const dot = value.lastIndexOf(".");
  if (comma > -1 && dot > -1) {
    value = comma > dot ? value.replace(/\./g, "").replace(",", ".") : value.replace(/,/g, "");
  } else if (comma > -1) {
    value = value.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(value)) {
    value = value.replace(/\./g, "");
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return NaN;
  const cents = Math.round(parseFloat(value) * 100);
  return negative ? -cents : cents;
}

export function decodeStatement(buffer) {
  const bytes = new Uint8Array(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function unescapeEntities(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');
}

export function parseOFX(text) {
  const getField = (block, field) => {
    const match = new RegExp(`<${field}>\\s*([^<\\r\\n]*)`, "i").exec(block);
    return match ? unescapeEntities(match[1].trim()) : "";
  };
  const rows = [];
  const statementTransactions =
    /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|<\/BANKTRANLIST>)/gi;
  const account = getField(text, "ACCTID");
  let match;

  while ((match = statementTransactions.exec(text))) {
    const block = match[1];
    const date = parseDate(getField(block, "DTPOSTED"));
    const rawAmount = getField(block, "TRNAMT");
    const amount = Math.round(
      parseFloat(rawAmount.indexOf(".") < 0 ? rawAmount.replace(",", ".") : rawAmount.replace(/,/g, "")) *
        100
    );
    if (!date || !amount) continue;

    const name = getField(block, "NAME");
    const memo = getField(block, "MEMO");
    const description = !name
      ? memo
      : !memo || fold(memo).includes(fold(name))
        ? memo.length > name.length
          ? memo
          : name
        : fold(name).includes(fold(memo))
          ? name
          : `${name} - ${memo}`;
    const id = getField(block, "FITID");

    rows.push({
      date,
      amt: amount,
      desc: description,
      ext: id ? `ofx:${account}:${id}` : ""
    });
  }

  return {
    rows,
    meta: {
      acct: account,
      kind: /<CCSTMTRS|<CREDITCARDMSGSRS/i.test(text) ? "card" : "acc"
    }
  };
}

function parseCsvRows(text) {
  const lines = text.split(/\r?\n/).filter(line => line.trim()).slice(0, 15);
  let delimiter = ";";
  let bestScore = -1;
  [";", "\t", "|", ","].forEach(candidate => {
    const counts = lines.map(line => {
      let count = 0;
      let quoted = false;
      for (let index = 0; index < line.length; index += 1) {
        if (line[index] === '"') {
          if (quoted && line[index + 1] === '"') index += 1;
          else quoted = !quoted;
        } else if (!quoted && line[index] === candidate) {
          count += 1;
        }
      }
      return count;
    });
    const frequencies = new Map();
    counts.filter(count => count > 0).forEach(count => frequencies.set(count, (frequencies.get(count) || 0) + 1));
    const [columns, consistentLines] = [...frequencies.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0] || [0, 0];
    const score = consistentLines * 100 + columns;
    if (score > bestScore) {
      bestScore = score;
      delimiter = candidate;
    }
  });

  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  const pushRow = () => {
    row.push(value);
    value = "";
    if (row.some(cell => cell.trim())) rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          value += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        value += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === delimiter) {
      row.push(value);
      value = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      pushRow();
    } else {
      value += character;
    }
  }
  pushRow();
  return rows;
}

export function parseSpreadsheetRows(rows) {
  let header;
  let headerIndex = -1;

  for (let index = 0; index < Math.min(rows.length, 30) && headerIndex < 0; index += 1) {
    const candidate = rows[index].map(fold);
    let score = 0;
    candidate.forEach(value => {
      if (/^(data|date)/.test(value)) score += 1;
      if (/^(valor|amount|montante|value)|debito|credito/.test(value)) score += 1;
      if (/descri|historico|title|titulo|memo|estabelec|lancamento/.test(value)) score += 1;
    });
    if (score >= 2) {
      headerIndex = index;
      header = candidate;
    }
  }

  if (headerIndex < 0) return null;
  const columns = { date: -1, amount: -1, debit: -1, credit: -1, id: -1, description: [] };
  header.forEach((value, index) => {
    if (columns.date < 0 && /^(data|date)/.test(value) && !/saldo|vencimento|balancete/.test(value)) {
      columns.date = index;
    } else if (
      columns.amount < 0 &&
      /^(valor|amount|montante|value)/.test(value) &&
      !/saldo/.test(value)
    ) {
      columns.amount = index;
    } else if (columns.debit < 0 && /(^|\s)(debito|saidas?|retirada)/.test(value)) {
      columns.debit = index;
    } else if (columns.credit < 0 && /(^|\s)(credito|entradas?|deposito)/.test(value)) {
      columns.credit = index;
    } else if (columns.id < 0 && /^(identificador|id$|numero do documento)/.test(value)) {
      columns.id = index;
    } else if (/descri|historico|title|titulo|memo|estabelec|lancamento|detalhe|nome/.test(value) && !/data/.test(value)) {
      columns.description.push(index);
    }
  });

  if (
    columns.date < 0 ||
    (columns.amount < 0 && columns.debit < 0 && columns.credit < 0) ||
    !columns.description.length
  ) {
    return null;
  }

  const parsedRows = [];
  rows.slice(headerIndex + 1).forEach(row => {
    const date = parseDate(row[columns.date]);
    if (!date) return;

    let amount;
    if (columns.amount > -1) {
      amount = parseStatementAmount(row[columns.amount]);
    } else {
      const credit = parseStatementAmount(row[columns.credit]);
      const debit = parseStatementAmount(row[columns.debit]);
      amount = (Number.isNaN(credit) ? 0 : Math.abs(credit)) - (Number.isNaN(debit) ? 0 : Math.abs(debit));
    }

    const description = [];
    columns.description.forEach(index => {
      const cell = (row[index] || "").trim();
      if (cell && !description.includes(cell)) description.push(cell);
    });
    const text = description.join(" - ");
    if (!amount || Number.isNaN(amount) || /^(s\s?a\s?l\s?d\s?o|saldo)\b/.test(fold(text))) return;
    const id = columns.id > -1 ? (row[columns.id] || "").trim() : "";
    parsedRows.push({ date, amt: amount, desc: text, ext: id ? `csv:${id}` : "" });
  });

  return {
    rows: parsedRows,
    meta: { kind: header.includes("title") && header.includes("category") ? "card" : "" }
  };
}

export function parseCSV(text) {
  return parseSpreadsheetRows(parseCsvRows(text));
}

export const transactionLabels = { fat: "Fatura", pgcard: "Pgto. da fatura" };

export function tagOf(description) {
  const value = fold(description);
  if (/pagamento (recebido|efetuado)|obrigado pelo pagamento/.test(value)) return "pgcard";
  if (/pag(amento|to)?\.? ?(de |da |do )?fatura|pgto\.? ?fat|pag\.? ?fat|fatura (do )?cart|pagamento cart|pgto cart/.test(value)) return "fat";
  if (/\bpix\b/.test(value)) return "Pix";
  if (/\bted\b/.test(value)) return "TED";
  if (/\bdoc\b/.test(value)) return "DOC";
  if (/deb\.? ?aut|debito automatico|\bdda\b/.test(value)) return "Déb. automático";
  if (/boleto|cobranca|titulo|convenio|arrecad|pagamento de conta/.test(value)) return "Boleto";
  if (/compra.*debito|debito.*compra|comp\.? deb|compra cart/.test(value)) return "Débito";
  if (/saque/.test(value)) return "Saque";
  if (/tarifa|anuidade|cesta de serv|pacote de serv|\biof\b|encargo|juros|multa|\bmora\b/.test(value)) return "Tarifa/Juros";
  if (/rendimento|rentab|dividendo/.test(value)) return "Rendimento";
  if (/aplicacao|resgate|\brdb\b|\bcdb\b/.test(value)) return "Investimento";
  if (/estorno|reembolso|devolucao/.test(value)) return "Estorno";
  if (/salario|folha pag|proventos/.test(value)) return "Salário";
  if (/transfer/.test(value)) return "Transferência";
  return "";
}

export function parcel(description) {
  const match =
    description.match(/parc(?:ela)?\.?\s*[:=-]?\s*(\d{1,2})\s*(?:\/|de|-)\s*(\d{1,2})/i) ||
    description.match(/\((\d{1,2})\/(\d{1,2})\)/) ||
    description.match(/\s(\d{1,2})\/(\d{1,2})\s*$/);
  if (!match) return null;

  const number = Number(match[1]);
  const total = Number(match[2]);
  return total < 2 || total > 48 || number < 1 || number > total
    ? null
    : { n: number, of: total, s: match[0] };
}

function titleCase(value) {
  if (/[a-zà-ÿ]/.test(value)) return value;
  return value
    .toLowerCase()
    .replace(/(^|[\s\-\/*.])([a-zà-ÿ])/g, (match, prefix, letter) => prefix + letter.toUpperCase())
    .replace(/ (De|Da|Do|Das|Dos|E|Em|Na|No|Para|Com) /g, match => match.toLowerCase());
}

export function cleanDescription(description, tag, outgoing) {
  let value = String(description || "").replace(/\s+/g, " ").trim();
  if (tag === "Pix") {
    const segments = value.split(/\s+-\s+/).filter(Boolean);
    const kept = segments.filter(segment => {
      const normalized = fold(segment);
      return (
        !/^(pix|transfer|transf|recebid|enviad|pagamento|compra)/.test(normalized) &&
        !/[\d•*]{3}\.[\d•*]{3}/.test(segment) &&
        !/^[\d\s.\-]+$/.test(segment) &&
        !/agencia|conta:|banco|\(\d{4}\)/.test(normalized)
      );
    });
    const name = (kept[0] || segments[1] || segments[0] || "")
      .replace(/^pix\s*(enviado|recebido)?\s*[-:]?\s*/i, "")
      .trim();
    return `Pix ${outgoing ? "enviado" : "recebido"}${name ? ` · ${titleCase(name)}` : ""}`;
  }

  value = value
    .replace(/^compra\s+(no\s+)?(d[eé]bito|cr[eé]dito|cart[aã]o)\s*(em\s+|-\s*|:\s*)?/i, "")
    .replace(/\b\d{6,}\b/g, "")
    .replace(/[\s\-–:]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return titleCase(value) || "Lançamento";
}

export function normalizeDescription(description) {
  return fold(description)
    .replace(/\(\d+\/\d+\)/g, "")
    .replace(/pix (enviado|recebido)/, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 22);
}
