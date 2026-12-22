import { assertEquals } from "jsr:@std/assert@1";
import { shapeAnswer, shapeCustomer, type Source } from "./shape.ts";

const sources: Source[] = [
  { id: "S1", label: "Tarjous #2002 · TESTI", date: "2026-12-01", line: "" },
  { id: "H1", label: "Sääntöhavainto: Tarjous · #2002", date: null, line: "" },
];

Deno.test("items citing a source that was not sent are dropped", () => {
  const out = shapeCustomer({
    summary: { text: "TESTI tiivistelmä", source_ids: ["S1", "S99"], uncertain: false },
    findings: [{ text: "tosi", source_id: "S1", uncertain: false }, { text: "keksitty", source_id: "S42", uncertain: false }, { text: "ilman lähdettä", source_id: "", uncertain: false }],
    followup_topics: [{ topic: "Mahdollinen A", reason: "r", source_id: "S1", uncertain: false }, { topic: "Mahdollinen B", reason: "r", source_id: "S7", uncertain: false }, { topic: "Mahdollinen C", reason: "r", source_id: "H1", uncertain: false }],
    next_contact: { propose: true, action: "Soita", reason: "r", message_draft: "Hei", source_id: "S500", uncertain: false },
    missing_data: [],
  }, sources);
  assertEquals(out.summary.sources.map((s) => s.id), ["S1"]);
  assertEquals(out.findings.map((f) => f.text), ["tosi"]);
  // Follow-up topics rest only on past cooperation (never on a rule finding) and are always marked uncertain.
  assertEquals(out.followup_topics.map((t) => [t.topic, t.uncertain]), [["Mahdollinen A", true]]);
  assertEquals(out.next_contact, null);
});

Deno.test("source label and date come from the server's records, not from the model", () => {
  const out = shapeCustomer({ summary: { text: "t", source_ids: ["[S1]"], uncertain: false }, findings: [{ text: "x", source_id: " S1 ", uncertain: false, label: "Keksitty lähde", date: "1999-01-01" }], followup_topics: [], next_contact: { propose: false, action: "", reason: "", message_draft: "", source_id: "", uncertain: true }, missing_data: [] }, sources);
  assertEquals(out.findings[0].source, { id: "S1", label: "Tarjous #2002 · TESTI", date: "2026-12-01" });
  assertEquals(out.summary.uncertain, false);
});

Deno.test("a summary or answer without any valid source is not shown as a statement", () => {
  const c = shapeCustomer({ summary: { text: "Asiakas haluaa ostaa", source_ids: ["S9"], uncertain: false }, findings: [], followup_topics: [], next_contact: {}, missing_data: [] }, sources);
  assertEquals(c.summary.text.includes("haluaa"), false); assertEquals(c.summary.uncertain, true);
  const a = shapeAnswer({ answer: "Keksitty vastaus", source_ids: [], uncertain: false, missing_data: ["yhteydenpitohistoria"] }, sources);
  assertEquals(a.text.includes("Keksitty"), false); assertEquals(a.uncertain, true); assertEquals(a.missing_data, ["yhteydenpitohistoria"]);
  const ok = shapeAnswer({ answer: "Tarjous on lähetetty.", source_ids: ["S1"], uncertain: false, missing_data: [] }, sources);
  assertEquals([ok.text, ok.uncertain, ok.sources.length], ["Tarjous on lähetetty.", false, 1]);
});
