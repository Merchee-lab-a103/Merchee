import { test } from "node:test";
import assert from "node:assert/strict";

import { canOpenPhase, phasePath, poPhase } from "./phase-steps";

const closed = (currentStep: number) =>
  ({ status: "CLOSED", currentStep }) as const;
const open = (po: Parameters<typeof canOpenPhase>[0]) =>
  [1, 2, 3, 4, 5, 6, 7].filter((phase) => canOpenPhase(po, phase));

test("poPhase: currentStep BE (6 tahap) digeser karena Bayar vendor = fase 4", () => {
  assert.equal(poPhase({ status: "DRAFT", currentStep: 1 }), 1);
  assert.equal(poPhase({ status: "OPEN", currentStep: 2 }), 2);
  assert.equal(poPhase(closed(3)), 3);
  assert.equal(poPhase(closed(4)), 5);
  assert.equal(poPhase(closed(5)), 6);
  assert.equal(poPhase(closed(6)), 7);
  assert.equal(poPhase(closed(1)), 3); // nilai lama tetap di rentang 3–7
  assert.equal(poPhase({ status: "COMPLETED", currentStep: 6 }), 7);
});

test("canOpenPhase: tahap terbuka per kelompok", () => {
  assert.deepEqual(open({ status: "DRAFT", currentStep: 1 }), [1]);
  assert.deepEqual(open({ status: "OPEN", currentStep: 2 }), [1, 2]);
  assert.deepEqual(open(closed(3)), [1, 2, 3, 4]);
  assert.deepEqual(open(closed(4)), [1, 2, 3, 4, 5]);
  // PO staff: Keuangan menunggu semua bidang selesai; PO umum bersama Pembagian.
  assert.deepEqual(open(closed(5)), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(open(closed(6)), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(
    open({ ...closed(5), targetType: "GENERAL" }),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.deepEqual(
    open({ status: "COMPLETED", currentStep: 6 }),
    [1, 2, 3, 4, 5, 6, 7],
  );
});

test("phasePath: fase ke halaman", () => {
  assert.equal(phasePath("po1", 1), "/dashboard/po/po1/barang");
  assert.equal(phasePath("po1", 4), "/dashboard/po/po1/bayar-vendor");
  assert.equal(phasePath("po1", 7), "/dashboard/po/po1/keuangan");
});
