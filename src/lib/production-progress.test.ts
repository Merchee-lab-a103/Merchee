import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DP_PROOF_SENT,
  FINAL_PROOF_SENT,
  progressOf,
} from "./production-progress";

const order = (state: string, history: [string, string][], over = {}) => ({
  state,
  dueDate: "2026-12-08",
  dpAmount: 100,
  finalAmount: 100,
  history: history.map(([action, at]) => ({ action, at, requestId: "x" })),
  shortages: [],
  replacementSentAt: null,
  ...over,
});

test("tahap memakai tanggal dari riwayat portal", () => {
  const p = progressOf(
    order("SEWING", [
      ["Pesanan masuk", "2026-11-20"],
      ["Pesanan diterima", "2026-11-20"],
      ["DP dikonfirmasi", "2026-11-21"],
      ["Bahan", "2026-11-24"],
      ["Jahit & sablon", "2026-11-26"],
    ]),
  );
  assert.equal(p.current, 2);
  assert.deepEqual(
    p.stages.map((s) => s.at),
    ["2026-11-21", "2026-11-24", "2026-11-26", null, null],
  );
  assert.equal(p.updatedAt, "2026-11-26");
  assert.deepEqual(p.dp, { status: "CONFIRMED", at: "2026-11-21" });
  assert.deepEqual(p.final, { status: "UNPAID", at: null });
});

test("tanpa DP, Diterima memakai tanggal pesanan diterima", () => {
  const p = progressOf(
    order("RECEIVED", [["Pesanan diterima", "2026-11-20"]], { dpAmount: 0 }),
  );
  assert.equal(p.stages[0].at, "2026-11-20");
  assert.equal(p.dp.status, "NONE");
});

test("status DP sebelum dan sesudah vendor menjawab", () => {
  assert.equal(progressOf(order("NEW", [])).dp.status, "WAITING_ACCEPT");
  // Diterima vendor, PIC belum mengirim bukti DP.
  assert.equal(progressOf(order("DP", [])).dp.status, "UNPAID");
  assert.deepEqual(
    progressOf(
      order("DP", [[DP_PROOF_SENT, "2026-11-21"]], { dpProofKey: "dp" }),
    ).dp,
    { status: "PENDING", at: "2026-11-21" },
  );
  // Bukti dikirim ulang setelah vendor bilang belum masuk: menunggu lagi.
  assert.equal(
    progressOf(
      order(
        "DP",
        [
          [DP_PROOF_SENT, "2026-11-21"],
          ["DP belum masuk", "2026-11-22"],
          [DP_PROOF_SENT, "2026-11-23"],
        ],
        { dpProofKey: "dp" },
      ),
    ).dp.status,
    "PENDING",
  );
  assert.deepEqual(
    progressOf(order("DP", [["DP belum masuk", "2026-11-22"]])).dp,
    { status: "NOT_RECEIVED", at: "2026-11-22" },
  );
});

test("pelunasan: kirim ulang bukti setelah ditolak kembali menunggu", () => {
  const sent = order("SHIPPED", [[FINAL_PROOF_SENT, "2026-12-01"]]);
  assert.equal(progressOf(sent).final.status, "PENDING");
  const rejected = order("SHIPPED", [
    [FINAL_PROOF_SENT, "2026-12-01"],
    ["Pelunasan belum masuk", "2026-12-02"],
  ]);
  assert.equal(progressOf(rejected).final.status, "NOT_RECEIVED");
  const resent = order("SHIPPED", [
    [FINAL_PROOF_SENT, "2026-12-01"],
    ["Pelunasan belum masuk", "2026-12-02"],
    [FINAL_PROOF_SENT, "2026-12-03"],
  ]);
  assert.deepEqual(progressOf(resent).final, {
    status: "PENDING",
    at: "2026-12-03",
  });
  const done = order("DONE", [
    [FINAL_PROOF_SENT, "2026-12-01"],
    ["Pelunasan dikonfirmasi", "2026-12-04"],
  ]);
  assert.deepEqual(progressOf(done).final, {
    status: "CONFIRMED",
    at: "2026-12-04",
  });
  assert.equal(progressOf(done).current, 4);
});

test("alasan vendor ikut tampil ke PIC", () => {
  const note = (action: string, text: string) => ({
    action,
    at: "2026-12-02",
    requestId: "y",
    note: text,
  });
  const dp = progressOf({
    ...order("DP", []),
    history: [note("DP belum masuk", "Belum ada dana masuk")],
  });
  assert.deepEqual(dp.dp, {
    status: "NOT_RECEIVED",
    at: "2026-12-02",
    note: "Belum ada dana masuk",
  });
  const rejected = progressOf({
    ...order("REJECTED", []),
    history: [note("Pesanan ditolak", "Kapasitas penuh")],
  });
  assert.equal(rejected.rejectReason, "Kapasitas penuh");
  assert.equal(progressOf(order("NEW", [])).rejectReason, null);
});
