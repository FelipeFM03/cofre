const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_TOTAL_BYTES = 48 * 1024 * 1024;
const TEXT_DECODER = new TextDecoder("utf-8");
const DATE_FORMAT_IDS = new Set([
  14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58
]);

function readU32(view, offset) {
  if (offset < 0 || offset + 4 > view.byteLength) throw new Error("Planilha Excel inválida ou incompleta.");
  return view.getUint32(offset, true);
}

function readU16(view, offset) {
  if (offset < 0 || offset + 2 > view.byteLength) throw new Error("Planilha Excel inválida ou incompleta.");
  return view.getUint16(offset, true);
}

function findEndOfDirectory(view) {
  const minimumOffset = Math.max(0, view.byteLength - 22 - 65535);
  for (let offset = view.byteLength - 22; offset >= minimumOffset; offset -= 1) {
    if (readU32(view, offset) === 0x06054b50) return offset;
  }
  throw new Error("O arquivo não parece ser uma planilha XLSX válida.");
}

function readZipEntries(buffer) {
  const view = new DataView(buffer);
  const endOffset = findEndOfDirectory(view);
  const entryCount = readU16(view, endOffset + 10);
  const directorySize = readU32(view, endOffset + 12);
  const directoryOffset = readU32(view, endOffset + 16);
  if (entryCount === 0xffff || directoryOffset === 0xffffffff) {
    throw new Error("Esta planilha Excel usa ZIP64, formato ainda não compatível.");
  }
  if (entryCount > 10000 || directoryOffset + directorySize > endOffset) {
    throw new Error("A estrutura interna da planilha Excel é inválida.");
  }

  const entries = new Map();
  let offset = directoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (readU32(view, offset) !== 0x02014b50) {
      throw new Error("Não foi possível ler os arquivos internos da planilha.");
    }

    const flags = readU16(view, offset + 8);
    const method = readU16(view, offset + 10);
    const compressedSize = readU32(view, offset + 20);
    const uncompressedSize = readU32(view, offset + 24);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    const localOffset = readU32(view, offset + 42);
    const recordEnd = offset + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > view.byteLength) throw new Error("A estrutura interna da planilha está incompleta.");

    const name = TEXT_DECODER.decode(new Uint8Array(buffer, offset + 46, nameLength));
    if (!name.endsWith("/")) {
      if (flags & 1) throw new Error("Planilhas Excel protegidas por senha não podem ser importadas.");
      if (uncompressedSize > MAX_ENTRY_BYTES) throw new Error("A planilha contém um arquivo interno grande demais.");
      entries.set(name, { method, compressedSize, uncompressedSize, localOffset });
    }
    offset = recordEnd;
  }

  return entries;
}

async function inflateRaw(data) {
  if (typeof DecompressionStream !== "function") {
    throw new Error("Este navegador não oferece suporte à descompactação de planilhas XLSX. Use CSV.");
  }

  let decompressor;
  try {
    decompressor = new DecompressionStream("deflate-raw");
  } catch {
    throw new Error("Este navegador não oferece suporte à descompactação de planilhas XLSX. Use CSV.");
  }

  const reader = new Blob([data]).stream().pipeThrough(decompressor).getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ENTRY_BYTES) {
        await reader.cancel();
        throw new Error("A planilha contém um arquivo interno grande demais.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  chunks.forEach(chunk => {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return result;
}

function xmlAttributes(tag) {
  const attributes = {};
  const pattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = pattern.exec(tag))) {
    attributes[match[1].split(":").pop().toLowerCase()] = decodeXml(match[2] ?? match[3] ?? "");
  }
  return attributes;
}

function decodeXml(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (match, entity) => {
    if (entity[0] !== "#") {
      return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[entity.toLowerCase()];
    }
    const hex = entity[1].toLowerCase() === "x";
    const number = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (!Number.isInteger(number) || number < 0 || number > 0x10ffff) return match;
    try {
      return String.fromCodePoint(number);
    } catch {
      return match;
    }
  });
}

function elements(xml, localName) {
  const escapedName = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...xml.matchAll(new RegExp(`<(?:(?:[\\w.-]+):)?${escapedName}\\b([^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${escapedName}\\s*>)`, "gi"))];
}

function elementValues(xml, localName) {
  const escapedName = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...xml.matchAll(new RegExp(`<(?:(?:[\\w.-]+):)?${escapedName}\\b[^>]*>([\\s\\S]*?)<\\/(?:(?:[\\w.-]+):)?${escapedName}\\s*>`, "gi"))]
    .map(match => decodeXml(match[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")));
}

function firstElementTag(xml, localName) {
  const escapedName = localName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<(?:(?:[\\w.-]+):)?${escapedName}\\b[^>]*>`, "i"));
  return match ? match[0] : "";
}

function resolveTarget(sourcePath, target) {
  const parts = (target.startsWith("/") ? target.slice(1) : `${sourcePath.slice(0, sourcePath.lastIndexOf("/") + 1)}${target}`)
    .split("/");
  const resolved = [];
  parts.forEach(part => {
    if (!part || part === ".") return;
    if (part === "..") resolved.pop();
    else resolved.push(part);
  });
  return resolved.join("/");
}

function columnIndex(reference) {
  const letters = /^([A-Z]+)/i.exec(reference);
  if (!letters) throw new Error("A planilha contém uma coluna com formato inválido.");
  return [...letters[1].toUpperCase()].reduce((index, letter) => index * 26 + letter.charCodeAt(0) - 64, 0) - 1;
}

function isDateFormat(formatId, formatCode) {
  if (DATE_FORMAT_IDS.has(formatId)) return true;
  const format = formatCode
    .replace(/"[^"]*"/g, "")
    .replace(/\\./g, "")
    .replace(/\[[^\]]*\]/g, "");
  return /(?:y{1,4}|d{1,4}|m{1,4})/i.test(format);
}

function excelDate(serial, date1904) {
  const base = Date.UTC(date1904 ? 1904 : 1899, date1904 ? 0 : 11, date1904 ? 1 : 30);
  const date = new Date(base + Math.floor(Number(serial)) * 86400000);
  return `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
}

function readStyles(xml) {
  const formats = new Map();
  elements(xml, "numFmt").forEach(match => {
    const attributes = xmlAttributes(match[0]);
    formats.set(Number(attributes.numfmtid), attributes.formatcode || "");
  });

  const cellFormats = elements(xml, "cellXfs")[0];
  if (!cellFormats) return [];
  return elements(cellFormats[2], "xf").map(match => {
    const formatId = Number(xmlAttributes(match[0]).numfmtid || 0);
    return isDateFormat(formatId, formats.get(formatId) || "") ? "date" : "";
  });
}

function parseSheet(xml, sharedStrings, styles, date1904) {
  const parsedRows = [];
  const rowMatches = elements(xml, "row");
  rowMatches.forEach(rowMatch => {
    const cells = [];
    elements(rowMatch[2], "c").forEach(cellMatch => {
      const attributes = xmlAttributes(cellMatch[0]);
      if (!attributes.r) return;
      const column = columnIndex(attributes.r);
      if (column > 16383) throw new Error("A planilha excede o limite de colunas do Excel.");
      const type = attributes.t || "";
      const value = elementValues(cellMatch[2], "v")[0] ?? "";
      let cell = value;

      if (type === "inlineStr") {
        cell = elementValues(cellMatch[2], "t").join("");
      } else if (type === "s") {
        cell = sharedStrings[Number(value)] ?? "";
      } else if (type === "b") {
        cell = value === "1" ? "TRUE" : "FALSE";
      } else if (type === "d") {
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) {
          cell = `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
        }
      } else if (type !== "str" && type !== "e" && styles[Number(attributes.s)] === "date" && value !== "") {
        cell = excelDate(value, date1904);
      }
      cells[column] = cell;
    });
    parsedRows.push(cells.map(value => value ?? ""));
  });
  return parsedRows;
}

export async function parseXLSX(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 22 || buffer.byteLength > MAX_FILE_BYTES) {
    throw new Error("O arquivo XLSX deve ter até 20 MB.");
  }

  const entries = readZipEntries(buffer);
  const loaded = new Map();
  let totalBytes = 0;

  const readEntry = async path => {
    if (loaded.has(path)) return loaded.get(path);
    const entry = entries.get(path);
    if (!entry) throw new Error(`A planilha não contém ${path}.`);

    const view = new DataView(buffer);
    const localOffset = entry.localOffset;
    if (readU32(view, localOffset) !== 0x04034b50) {
      throw new Error("A estrutura interna da planilha Excel é inválida.");
    }
    const nameLength = readU16(view, localOffset + 26);
    const extraLength = readU16(view, localOffset + 28);
    const dataOffset = localOffset + 30 + nameLength + extraLength;
    const dataEnd = dataOffset + entry.compressedSize;
    if (dataEnd > view.byteLength) throw new Error("A planilha está incompleta.");

    const compressed = new Uint8Array(buffer, dataOffset, entry.compressedSize);
    let data;
    if (entry.method === 0) {
      data = compressed.slice();
    } else if (entry.method === 8) {
      data = await inflateRaw(compressed);
    } else {
      throw new Error("A planilha usa um método de compactação ainda não compatível.");
    }
    if (data.byteLength !== entry.uncompressedSize) {
      throw new Error("Não foi possível verificar um arquivo interno da planilha.");
    }
    totalBytes += data.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) throw new Error("A planilha descompactada excede o limite de 48 MB.");
    const text = TEXT_DECODER.decode(data);
    loaded.set(path, text);
    return text;
  };

  const workbook = await readEntry("xl/workbook.xml");
  const sheetTag = firstElementTag(workbook, "sheet");
  if (!sheetTag) throw new Error("Não encontrei uma aba de dados na planilha Excel.");

  const workbookProperties = firstElementTag(workbook, "workbookPr");
  const date1904 = xmlAttributes(workbookProperties).date1904 === "1";
  const sheetAttributes = xmlAttributes(sheetTag);
  const relationshipFile = await readEntry("xl/_rels/workbook.xml.rels");
  const relationship = elements(relationshipFile, "Relationship").find(
    match => xmlAttributes(match[0]).id === sheetAttributes.id
  );
  const target = relationship && xmlAttributes(relationship[0]).target;
  if (!target || (xmlAttributes(relationship[0]).targetmode || "").toLowerCase() === "external") {
    throw new Error("Não foi possível localizar a primeira aba da planilha.");
  }
  const sheetPath = resolveTarget("xl/workbook.xml", target);
  if (!sheetPath.startsWith("xl/worksheets/")) {
    throw new Error("O caminho da primeira aba da planilha é inválido.");
  }
  const sharedStrings = entries.has("xl/sharedStrings.xml")
    ? elements(await readEntry("xl/sharedStrings.xml"), "si").map(match => elementValues(match[2], "t").join(""))
    : [];
  const styles = entries.has("xl/styles.xml")
    ? readStyles(await readEntry("xl/styles.xml"))
    : [];
  const rows = parseSheet(await readEntry(sheetPath), sharedStrings, styles, date1904);

  return rows.filter(row => row.some(cell => String(cell).trim())).map(row => row.map(String));
}
