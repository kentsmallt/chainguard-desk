// ChainGuard Desk — Single-source-of-truth state store shared by UI and Agent SiteActions
import { DEFAULT_POLICY, scoreTokenMetrics, sha256Hex } from "./deterministic-scorer.js";
import { BENCHMARK_SNAPSHOTS, fetchTokenLive } from "./market-feed.js";
import { auditAgenticManifest } from "../oaw-conformance-badge.js";

const STORAGE_KEY = "chainguard_desk_state_v1";

export class DeskStore {
  constructor() {
    this.policy = { ...DEFAULT_POLICY };
    this.watchlist = [];
    this.blocklist = [];
    this.receipts = [];
    this.lastScan = null;
    this.lastComparison = null;
    this.lastSiteAudit = null;
    this.listeners = new Set();
    this.load();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    this.save();
    for (const fn of this.listeners) {
      try {
        fn(this);
      } catch (e) {
        console.error("Store listener error", e);
      }
    }
  }

  load() {
    try {
      if (typeof localStorage === "undefined") return;
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.policy) this.policy = { ...DEFAULT_POLICY, ...parsed.policy };
      if (Array.isArray(parsed.watchlist)) this.watchlist = parsed.watchlist;
      if (Array.isArray(parsed.blocklist)) this.blocklist = parsed.blocklist;
      if (Array.isArray(parsed.receipts)) this.receipts = parsed.receipts;
    } catch {
      // Ignore corrupt storage
    }
  }

  save() {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          policy: this.policy,
          watchlist: this.watchlist,
          blocklist: this.blocklist,
          receipts: this.receipts,
        })
      );
    } catch {
      // Ignore quota errors
    }
  }

  getState() {
    return {
      ok: true,
      policy: { ...this.policy },
      watchlist: this.watchlist.slice(),
      blocklist: this.blocklist.slice(),
      receipts: this.receipts.slice(),
      benchmarkSymbols: Object.keys(BENCHMARK_SNAPSHOTS),
      lastScanSymbol: this.lastScan?.metrics?.symbol || null,
    };
  }

  isBlocklisted(symbolOrAddress) {
    const key = String(symbolOrAddress || "").trim().toUpperCase();
    return this.blocklist.find(
      (b) => b.symbol.toUpperCase() === key || (b.address && b.address.toUpperCase() === key)
    ) || null;
  }

  async scanToken(query) {
    const q = String(query || "").trim();
    if (!q) return { ok: false, reason: "Token symbol or contract address is required.", field: "query" };
    try {
      const metrics = await fetchTokenLive(q);
      const assessment = scoreTokenMetrics(metrics, this.policy);
      const blocked = this.isBlocklisted(metrics.symbol) || this.isBlocklisted(metrics.address);
      const result = {
        ok: true,
        metrics,
        assessment,
        blocklisted: Boolean(blocked),
        blocklistReason: blocked?.reason || null,
      };
      this.lastScan = result;
      this.notify();
      return result;
    } catch (err) {
      return { ok: false, reason: err.message || "Token scan failed.", field: "query" };
    }
  }

  async compareTokens(queries) {
    if (!Array.isArray(queries) || queries.length < 2 || queries.length > 4) {
      return { ok: false, reason: "Provide between 2 and 4 token symbols or addresses to compare.", field: "queries" };
    }
    const items = [];
    for (const q of queries) {
      const r = await this.scanToken(q);
      items.push(r.ok ? r : { ok: false, query: q, reason: r.reason });
    }
    const ranked = items
      .filter((x) => x.ok)
      .slice()
      .sort((a, b) => b.assessment.score - a.assessment.score);
    const out = {
      ok: true,
      comparisons: items,
      safestSymbol: ranked[0]?.metrics?.symbol || null,
      riskiestSymbol: ranked[ranked.length - 1]?.metrics?.symbol || null,
    };
    this.lastComparison = out;
    this.notify();
    return out;
  }

  async auditSite(url) {
    const u = String(url || "").trim();
    if (!u) return { ok: false, reason: "Provide an HTTPS URL of an Open Agentic Website.", field: "url" };
    try {
      const audit = await auditAgenticManifest(u);
      this.lastSiteAudit = audit;
      this.notify();
      return { ok: true, audit };
    } catch (err) {
      return { ok: false, reason: err.message || "Conformance audit failed.", field: "url" };
    }
  }

  async addToWatchlist(query, note = "") {
    const scan = await this.scanToken(query);
    if (!scan.ok) return scan;
    if (scan.blocklisted) {
      return {
        ok: false,
        reason: `${scan.metrics.symbol} is on your permanent Guardrail Blocklist (${scan.blocklistReason}) and cannot be added to Watchlist.`,
        field: "query",
      };
    }
    const idx = this.watchlist.findIndex((w) => w.symbol.toUpperCase() === scan.metrics.symbol.toUpperCase());
    const entry = {
      symbol: scan.metrics.symbol,
      name: scan.metrics.name,
      chain: scan.metrics.chain,
      address: scan.metrics.address,
      priceUsd: scan.metrics.priceUsd,
      liquidityUsd: scan.metrics.liquidityUsd,
      score: scan.assessment.score,
      grade: scan.assessment.grade,
      policyStatus: scan.assessment.policyStatus,
      note: String(note || "").trim().slice(0, 140),
      addedAt: new Date().toISOString(),
    };
    if (idx >= 0) this.watchlist[idx] = entry;
    else this.watchlist.unshift(entry);
    this.notify();
    return { ok: true, entry, watchlistCount: this.watchlist.length };
  }

  updatePolicy(patch) {
    const next = { ...this.policy };
    const fields = [
      ["minLiquidityUsd", 0, 1e11],
      ["maxFdvToLiqRatio", 1, 10000],
      ["maxWashVolToLiqRatio", 1, 1000],
      ["minPairAgeHours", 0, 100000],
      ["maxOracleDivergencePct", 0.1, 100],
      ["maxSellPressurePct", 50, 100],
    ];
    let changed = 0;
    for (const [k, min, max] of fields) {
      if (patch && patch[k] !== undefined && patch[k] !== null && patch[k] !== "") {
        const v = Number(patch[k]);
        if (!Number.isFinite(v) || v < min || v > max) {
          return { ok: false, reason: `${k} must be a number between ${min} and ${max}.`, field: k };
        }
        next[k] = v;
        changed++;
      }
    }
    if (changed === 0) {
      return { ok: false, reason: "Provide at least one policy threshold to update.", field: "policy" };
    }
    this.policy = next;
    // Re-score last scan against updated policy immediately
    if (this.lastScan?.ok) {
      this.lastScan = {
        ...this.lastScan,
        assessment: scoreTokenMetrics(this.lastScan.metrics, this.policy),
      };
    }
    this.notify();
    return { ok: true, policy: { ...this.policy } };
  }

  validateBlocklist(symbol, reason) {
    const sym = String(symbol || "").trim().toUpperCase();
    const why = String(reason || "").trim();
    if (!sym) return { ok: false, reason: "Token symbol or address is required.", field: "symbol" };
    if (why.length < 4) return { ok: false, reason: "Provide a short reason (at least 4 characters) for blocklisting.", field: "reason" };
    if (this.isBlocklisted(sym)) {
      return { ok: false, reason: `${sym} is already on the Guardrail Blocklist.`, field: "symbol" };
    }
    return { ok: true, symbol: sym, reason: why.slice(0, 200) };
  }

  async blocklistToken(symbol, reason) {
    const check = this.validateBlocklist(symbol, reason);
    if (!check.ok) return check;
    let address = "";
    let chain = "unknown";
    if (this.lastScan?.metrics?.symbol?.toUpperCase() === check.symbol) {
      address = this.lastScan.metrics.address;
      chain = this.lastScan.metrics.chain;
    } else if (BENCHMARK_SNAPSHOTS[check.symbol]) {
      address = BENCHMARK_SNAPSHOTS[check.symbol].address;
      chain = BENCHMARK_SNAPSHOTS[check.symbol].chain;
    }
    const entry = {
      symbol: check.symbol,
      address,
      chain,
      reason: check.reason,
      blockedAt: new Date().toISOString(),
    };
    this.blocklist.unshift(entry);
    // Remove from watchlist if present
    this.watchlist = this.watchlist.filter((w) => w.symbol.toUpperCase() !== check.symbol);
    if (this.lastScan?.metrics?.symbol?.toUpperCase() === check.symbol) {
      this.lastScan = { ...this.lastScan, blocklisted: true, blocklistReason: check.reason };
    }
    this.notify();
    return { ok: true, entry, blocklistCount: this.blocklist.length };
  }

  async issueAuditReceipt(query, auditorNote = "") {
    const scan = await this.scanToken(query);
    if (!scan.ok) return scan;
    const issuedAt = new Date().toISOString();
    const payload = {
      schema: "chainguard-audit-receipt/v1",
      issuedAt,
      token: {
        symbol: scan.metrics.symbol,
        name: scan.metrics.name,
        chain: scan.metrics.chain,
        address: scan.metrics.address,
        dex: scan.metrics.dex,
        source: scan.metrics.source,
      },
      metrics: {
        priceUsd: scan.metrics.priceUsd,
        oraclePriceUsd: scan.metrics.oraclePriceUsd,
        liquidityUsd: scan.metrics.liquidityUsd,
        volume24hUsd: scan.metrics.volume24hUsd,
        fdvUsd: scan.metrics.fdvUsd,
        buys24h: scan.metrics.buys24h,
        sells24h: scan.metrics.sells24h,
        pairAgeHours: scan.metrics.pairAgeHours,
      },
      policy: { ...this.policy },
      verdict: {
        score: scan.assessment.score,
        grade: scan.assessment.grade,
        riskLevel: scan.assessment.riskLevel,
        policyStatus: scan.assessment.policyStatus,
        policyBreaches: scan.assessment.policyBreaches,
      },
      auditorNote: String(auditorNote || "").trim().slice(0, 200),
    };
    const sha256 = await sha256Hex(payload);
    const receiptId = "CG-" + sha256.slice(0, 8).toUpperCase();
    const receipt = { receiptId, sha256, payload };
    this.receipts.unshift(receipt);
    this.notify();
    return { ok: true, receiptId, sha256, receipt };
  }
}

export const deskStore = new DeskStore();
