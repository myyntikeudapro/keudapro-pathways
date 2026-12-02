import { describe, it, expect } from "vitest";
import { buildCallPayload, buildImportCommand, buildSourceDocs, lockedBusinessIdConflict, normalizeCallExtras, IMPORT_FIELDS, type ImportForm } from "./offerImport";
import { pickRecorderMime } from "@/components/admin/CallNotesRecorder";

const transcript = "--- Puhelun muistiinpanot ---\nSoitin Liisalle. Lähetän tarjouksen perjantaina. Asiakas haluaa kaksi toteutusta keväällä.";
const blank = Object.fromEntries(IMPORT_FIELDS.map((k) => [k, ""])) as ImportForm["values"];

describe("kortille lukittu tuonti", () => {
  it("eri Y-tunnus lähteessä estää kirjauksen kortille", () => {
    expect(lockedBusinessIdConflict("0109862-8", "1635143-8")).toMatch(/eri Y-tunnus/);
  });
  it("sama tai puuttuva Y-tunnus sallitaan", () => {
    expect(lockedBusinessIdConflict("0109862-8", "01098628")).toBeNull();
    expect(lockedBusinessIdConflict("0109862-8", null)).toBeNull();
  });
  it("lukitus lähetetään tietokannalle vain kortilta tehdyssä tuonnissa", () => {
    const f: ImportForm = { leadId: "l1", expectedClose: "2027-01-31", serviceKey: null, sourceText: transcript, values: { ...blank, organization_name: "Esimerkki Oy", business_id: "0109862-8", service: "Aseptiikka", implementations: "1", unit_price: "900" } };
    expect(buildImportCommand({ ...f, lockedToLead: true }, "op-12345678").args.p).toMatchObject({ locked_to_lead: true, lead_id: "l1" });
    expect("locked_to_lead" in buildImportCommand(f, "op-12345678").args.p).toBe(false);
  });
});

describe("puhelun sanelu", () => {
  it("litteroitu teksti tallentuu omana lähteenään ilman ääntä tai tiedostoa", () => {
    expect(buildSourceDocs({ pdf: null, email: "", call: "  Soitin Liisalle.  " })).toEqual([{ kind: "call", name: null, text: "Soitin Liisalle.", storage_path: null }]);
  });
  it("jatkotoimi, jonka lainausta ei löydy tekstistä, hylätään", () => {
    const x = normalizeCallExtras({ call_summary: { value: "Tarjous lähtee perjantaina.", confidence: "varma", quote: "Lähetän tarjouksen perjantaina" }, next_steps: [
      { title: "Lähetä tarjous", due_date: "2026-12-04", quote: "Lähetän tarjouksen perjantaina" },
      { title: "Soita toimitusjohtajalle", due_date: "2026-12-07", quote: "Soitan toimitusjohtajalle maanantaina" },
    ] }, transcript);
    expect(x.next_steps.map((s) => s.title)).toEqual(["Lähetä tarjous"]);
    expect(x.next_steps[0]).toMatchObject({ due_on: "2026-12-04", include: true });
    expect(x.summary.confidence).toBe("varma");
  });
  it("virheellinen päivämäärä jää tyhjäksi ja estää kirjauksen kunnes myyjä valitsee päivän", () => {
    const x = normalizeCallExtras({ next_steps: [{ title: "Lähetä tarjous", due_date: "2026-02-31", quote: "Lähetän tarjouksen perjantaina" }] }, transcript);
    expect(x.next_steps[0].due_on).toBeNull();
    expect(buildCallPayload("", false, x.next_steps).ok).toBe(false);
    const fixed = buildCallPayload("Yhteenveto", true, [{ ...x.next_steps[0], due_on: "2026-12-04" }]);
    expect(fixed).toEqual({ ok: true, payload: { summary: "Yhteenveto", next_steps: [{ title: "Lähetä tarjous", due_on: "2026-12-04" }] } });
  });
  it("valitsematta jätettyjä jatkotoimia tai yhteenvetoa ei kirjata", () => {
    const res = buildCallPayload("Yhteenveto", false, [{ title: "Lähetä tarjous", due_on: null, quote: "q", include: false }]);
    expect(res).toEqual({ ok: true, payload: { summary: null, next_steps: [] } });
  });
});

describe("sanelun äänimuoto", () => {
  it("iPhone-selain saa mp4-muodon, muut webm/opus-muodon", () => {
    expect(pickRecorderMime((t) => t.startsWith("audio/mp4"))).toBe("audio/mp4");
    expect(pickRecorderMime((t) => t.startsWith("audio/webm"))).toBe("audio/webm;codecs=opus");
    expect(pickRecorderMime(() => false)).toBeNull();
  });
});
