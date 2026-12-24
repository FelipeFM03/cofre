import test from "node:test";
import assert from "node:assert/strict";
import {
  parseCSV,
  parseOFX,
  parseStatementAmount,
  parcel,
  tagOf
} from "../modules/importers.js";

test("parses CSV dates, signed amounts, descriptions, and transaction IDs", () => {
  const parsed = parseCSV(
    "Data;Descrição;Valor;Identificador\n08/03/2026;Mercado Central;-12,50;mov-1"
  );

  assert.deepEqual(parsed.rows, [
    {
      date: "2026-03-08",
      amt: -1250,
      desc: "Mercado Central",
      ext: "csv:mov-1"
    }
  ]);
});

test("detects comma-separated files without splitting commas inside quoted descriptions", () => {
  const parsed = parseCSV(
    'Data,Descrição,Valor,Identificador\n08/03/2026,"Café, Centro",-12.50,mov-2'
  );

  assert.equal(parsed.rows[0].desc, "Café, Centro");
  assert.equal(parsed.rows[0].amt, -1250);
  assert.equal(parsed.rows[0].ext, "csv:mov-2");
});

test("parses OFX transactions and identifies card statements", () => {
  const parsed = parseOFX(
    "<OFX><CCSTMTRS><ACCTID>123</ACCTID><STMTTRN><DTPOSTED>20260308120000"
      + "</DTPOSTED><TRNAMT>-45.67</TRNAMT><NAME>Mercado</NAME><FITID>abc</FITID>"
      + "</STMTTRN></CCSTMTRS></OFX>"
  );

  assert.equal(parsed.meta.kind, "card");
  assert.deepEqual(parsed.rows, [
    {
      date: "2026-03-08",
      amt: -4567,
      desc: "Mercado",
      ext: "ofx:123:abc"
    }
  ]);
});

test("classifies common statements and installment descriptions", () => {
  assert.equal(parseStatementAmount("(1.234,56)"), -123456);
  assert.equal(tagOf("Pix recebido"), "Pix");
  assert.deepEqual(parcel("Notebook parcela 2/10"), { n: 2, of: 10, s: "parcela 2/10" });
});
