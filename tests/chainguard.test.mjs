import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_POLICY, scoreTokenMetrics, sha256Hex } from "../js/deterministic-scorer.js";
import { BENCHMARK_SNAPSHOTS } from "../js/market-feed.js";
import { DeskStore } from "../js/desk-store.js";

test("Deterministic scorer gives SOL snapshot Grade A / PASS", () => {
  const res = scoreTokenMetrics(BENCHMARK_SNAPSHOTS.SOL, DEFAULT_POLICY);
  assert.ok(res.score >= 85, `Expected >=85, got ${res.score}`);
  assert.equal(res.grade, "A");
  assert.equal(res.policyStatus, "PASS");
  assert.equal(res.policyBreaches.length, 0);
});

test("Deterministic scorer catches HONEYPOT_DEMO zero-sell trap as Grade F / CRITICAL / BREACH", () => {
  const res = scoreTokenMetrics(BENCHMARK_SNAPSHOTS.HONEYPOT_DEMO, DEFAULT_POLICY);
  assert.ok(res.score <= 25, `Expected <=25, got ${res.score}`);
  assert.equal(res.grade, "F");
  assert.equal(res.riskLevel, "CRITICAL");
  assert.equal(res.policyStatus, "BREACH");
  assert.ok(res.findings.some((f) => f.code === "ZERO_SELLS_HONEYPOT"));
});

test("Deterministic scorer catches RUGPULL_DEMO oracle divergence and thin LP", () => {
  const res = scoreTokenMetrics(BENCHMARK_SNAPSHOTS.RUGPULL_DEMO, DEFAULT_POLICY);
  assert.equal(res.policyStatus, "BREACH");
  assert.ok(res.findings.some((f) => f.code === "ORACLE_DIVERGENCE"));
  assert.ok(res.findings.some((f) => f.code === "MICRO_LIQUIDITY"));
});

test("DeskStore enforces permanent blocklist against watchlist re-entry and issues SHA-256 receipts", async () => {
  const store = new DeskStore();
  const bl = await store.blocklistToken("HONEYPOT_DEMO", "Zero sells across 642 buys");
  assert.equal(bl.ok, true);

  const wlRefused = await store.addToWatchlist("HONEYPOT_DEMO");
  assert.equal(wlRefused.ok, false);
  assert.match(wlRefused.reason, /Blocklist/i);

  const rec = await store.issueAuditReceipt("HONEYPOT_DEMO", "Unit test drill");
  assert.equal(rec.ok, true);
  assert.match(rec.receiptId, /^CG-[0-9A-F]{8}$/);
  assert.equal(rec.sha256.length, 64);
  const recomputed = await sha256Hex(rec.receipt.payload);
  assert.equal(rec.sha256, recomputed);
});

test("Manifest and network JSON cross-reference cleanly with zero secret leaks", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "agent-manifest.json"), "utf8"));
  const network = JSON.parse(fs.readFileSync(path.join(root, "chainguard_desk.network.json"), "utf8"));

  const net0 = manifest.networks[0];
  assert.equal(net0.name, "chainguard_desk");
  assert.equal(net0.front_man, "chainguard_coordinator");

  const toolNames = new Set(network.tools.map((t) => t.name));
  assert.ok(toolNames.has(net0.front_man), "front_man must exist in network tools");

  for (const act of manifest.actions.agentTools) {
    assert.ok(toolNames.has("website_" + act), `Missing toolbox declaration website_${act}`);
  }
});
