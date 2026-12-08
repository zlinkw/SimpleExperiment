"use strict";
// Test-only in-process boundary: real cross-window ownership is covered by the
// resource-manager test, not by callers using this fixture.
const held = new Set();
exports.ledgerLease = async file => {
  if (held.has(file)) throw Object.assign(new Error("CLEANUP_LEDGER_BUSY"), { code: "CLEANUP_LEDGER_BUSY" });
  held.add(file);
  let active = true;
  return {
    assertHeld: async () => { if (!active) throw new Error("CLEANUP_LEDGER_LOST"); },
    release: async () => { if (active) { active = false; held.delete(file); } },
  };
};
