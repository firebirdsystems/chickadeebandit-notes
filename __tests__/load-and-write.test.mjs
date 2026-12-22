/**
 * A load can take many requests, and a member can save in the middle of one.
 * These run the page's own code, cut from index.html, against a hub that
 * answers when the test says so.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import * as logic from "../src/logic.js";

const src = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
const cut = (from, to) => {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`not found in index.html: ${a < 0 ? from : to}`);
  return src.slice(a, b);
};

const note = (id, updated_at) => ({ id, title: id, content: "", created_by: "m", created_at: updated_at, updated_at });

/** `hooks.read` runs after a read's rows are taken, before they are answered; `hooks.write` the same for a write. */
function page(table, hooks) {
  const fetch = async (_url, { body }) => {
    const { sql, params } = JSON.parse(body);
    if (/^SELECT/.test(sql)) {
      const rows = table.map((r) => ({ ...r }));
      await hooks.read?.();
      return { ok: true, status: 200, json: async () => ({ rows }) };
    }
    if (hooks.beforeWrite) await hooks.beforeWrite();
    const at = table.findIndex((r) => r.id === params.at(/^DELETE/.test(sql) ? 0 : -1));
    if (/^DELETE/.test(sql)) table.splice(at, 1);
    return { ok: true, status: 200, json: async () => ({ changed: 1 }) };
  };
  return new Function("fetch", "logic", `
    const { makeRowReader, mapNoteRows } = logic;
    const DB = "/db", window = {}, hubConfirm = async () => true, render = () => {}, showError = () => {}, failText = () => "";
    let notes = [], notesMap = new Map(), loaded = false; const setLoadFailed = () => {};
    ${cut("let writes = 0;", "// ── Load ")}
    ${cut("const readNotes", "// ── Render notes grid")}
    ${cut("window.removeNote", "// ── Error display")}
    return { load, removeNote: window.removeNote, ids: () => notes.map((n) => n.id) };
  `)(fetch, logic);
}

describe("deleting a note around a load", () => {
  const table = () => [note("a", "2026-01-01"), note("b", "2026-01-02")];

  it("a load whose rows were read before the delete does not bring it back", async () => {
    const hooks = {};
    const p = page(table(), hooks);
    await p.load();
    expect(p.ids()).toEqual(["b", "a"]);
    hooks.read = async () => { hooks.read = null; await p.removeNote("a"); };
    await p.load();
    expect(p.ids()).toEqual(["b"]);
  });

  it("nor does one that finishes while the delete is on its way", async () => {
    const hooks = {};
    const p = page(table(), hooks);
    await p.load();
    hooks.beforeWrite = () => p.load();
    await p.removeNote("a");
    expect(p.ids()).toEqual(["b"]);
  });
});
