import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { parseSpreadsheetRows } from "../modules/importers.js";
import { parseXLSX } from "../modules/xlsx.js";

function createXlsx(entries) {
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;

  entries.forEach(([name, text]) => {
    const nameBytes = Buffer.from(name);
    const content = Buffer.from(text);
    const compressed = deflateRawSync(content);
    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    nameBytes.copy(local, 30);
    localRecords.push(local, compressed);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(content.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(localOffset, 42);
    nameBytes.copy(central, 46);
    centralRecords.push(central);
    localOffset += local.length + compressed.length;
  });

  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  const archive = Buffer.concat([...localRecords, centralDirectory, end]);
  return archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength);
}

const workbookEntries = [
  [
    "xl/workbook.xml",
    '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Extrato" sheetId="1" r:id="rId1"/></sheets></workbook>'
  ],
  [
    "xl/_rels/workbook.xml.rels",
    '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
  ],
  [
    "xl/sharedStrings.xml",
    "<sst><si><t>Data</t></si><si><t>Descrição</t></si><si><t>Valor</t></si><si><t>Identificador</t></si><si><r><t>Mercado &amp; Feira</t></r><r><t> local</t></r></si></sst>"
  ],
  [
    "xl/styles.xml",
    '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>'
  ],
  [
    "xl/worksheets/sheet1.xml",
    '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" s="1"><v>46089</v></c><c r="B2" t="s"><v>4</v></c><c r="C2"><v>-12.50</v></c><c r="D2" t="inlineStr"><is><t>mov-1</t></is></c></row></sheetData></worksheet>'
  ]
];

test("reads a compressed XLSX sheet, shared strings, and formatted dates", async () => {
  const rows = await parseXLSX(createXlsx(workbookEntries));
  assert.deepEqual(rows[1], ["08/03/2026", "Mercado & Feira local", "-12.50", "mov-1"]);

  const parsed = parseSpreadsheetRows(rows);
  assert.deepEqual(parsed.rows, [
    {
      date: "2026-03-08",
      amt: -1250,
      desc: "Mercado & Feira local",
      ext: "csv:mov-1"
    }
  ]);
});

test("reports invalid or unsupported spreadsheet files", async () => {
  await assert.rejects(() => parseXLSX(new ArrayBuffer(16)), /até 20 MB/);
  await assert.rejects(() => parseXLSX(new ArrayBuffer(32)), /XLSX válida/);
});
