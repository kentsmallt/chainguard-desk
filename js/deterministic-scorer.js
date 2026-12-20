// ChainGuard Desk — Deterministic On-Chain Microstructure & Policy Risk Engine
// Zero dependencies, pure ES module. Safe for browser, Web Worker, and Node.js.

export const DEFAULT_POLICY = Object.freeze({
  minLiquidityUsd: 100000,
  maxFdvToLiqRatio: 25,
  maxWashVolToLiqRatio: 15,
  minPairAgeHours: 24,
  maxOracleDivergencePct: 5,
  maxSellPressurePct: 75,
});

/**
 * Compute a deterministic 0-100 safety score (100 = cleanest microstructure, 0 = extreme risk)
 * with itemized deductions and policy checks. Never guesses or fabricates missing fields.
 */
export function scoreTokenMetrics(metrics, policy = DEFAULT_POLICY) {
  const p = { ...DEFAULT_POLICY, ...(policy || {}) };
  let score = 100;
  const findings = [];
  const policyBreaches = [];

  const liq = Number(metrics.liquidityUsd ?? 0);
  const vol24 = Number(metrics.volume24hUsd ?? 0);
  const fdv = Number(metrics.fdvUsd ?? 0);
  const ageHours = metrics.pairAgeHours != null ? Number(metrics.pairAgeHours) : null;
  const buys24 = Number(metrics.buys24h ?? 0);
  const sells24 = Number(metrics.sells24h ?? 0);
  const totalTx = buys24 + sells24;
  const sellSharePct = totalTx > 0 ? (sells24 / totalTx) * 100 : null;
  const fdvToLiq = liq > 0 && fdv > 0 ? fdv / liq : null;
  const volToLiq = liq > 0 ? vol24 / liq : null;
  const oracleDivPct = metrics.oracleDivergencePct != null ? Number(metrics.oracleDivergencePct) : null;

  // 1. Liquidity depth check
  if (liq <= 0) {
    score -= 45;
    findings.push({ severity: "critical", code: "NO_LIQUIDITY", deduction: 45, detail: "No verifiable DEX liquidity reported ($0)." });
    policyBreaches.push("Liquidity $0 is below minimum $" + p.minLiquidityUsd.toLocaleString());
  } else if (liq < 15000) {
    score -= 38;
    findings.push({ severity: "critical", code: "MICRO_LIQUIDITY", deduction: 38, detail: `Ultra-thin liquidity ($${Math.round(liq).toLocaleString()}): extreme rug & slippage risk.` });
    if (liq < p.minLiquidityUsd) policyBreaches.push(`Liquidity $${Math.round(liq).toLocaleString()} < policy min $${p.minLiquidityUsd.toLocaleString()}`);
  } else if (liq < 100000) {
    score -= 20;
    findings.push({ severity: "high", code: "THIN_LIQUIDITY", deduction: 20, detail: `Moderate-low liquidity ($${Math.round(liq).toLocaleString()}): vulnerable to whale impact.` });
    if (liq < p.minLiquidityUsd) policyBreaches.push(`Liquidity $${Math.round(liq).toLocaleString()} < policy min $${p.minLiquidityUsd.toLocaleString()}`);
  } else if (liq < p.minLiquidityUsd) {
    score -= 10;
    findings.push({ severity: "medium", code: "BELOW_POLICY_LIQUIDITY", deduction: 10, detail: `Liquidity $${Math.round(liq).toLocaleString()} below your custom threshold $${p.minLiquidityUsd.toLocaleString()}.` });
    policyBreaches.push(`Liquidity $${Math.round(liq).toLocaleString()} < policy min $${p.minLiquidityUsd.toLocaleString()}`);
  } else {
    findings.push({ severity: "pass", code: "DEEP_LIQUIDITY", deduction: 0, detail: `Verified DEX liquidity $${Math.round(liq).toLocaleString()} meets policy.` });
  }

  // 2. FDV / Liquidity fragility ratio (exempts deep multi-venue institutional pools >= $5M single-pool LP)
  if (fdvToLiq !== null) {
    if (liq >= 5000000) {
      findings.push({ severity: "pass", code: "MULTI_VENUE_DEPTH", deduction: 0, detail: `Single-pool LP (${Math.round(liq).toLocaleString()}) reflects deep multi-venue liquidity; single-pool FDV/Liq (${fdvToLiq.toFixed(1)}x) is non-fragile.` });
    } else {
      if (fdvToLiq > 100) {
        score -= 22;
        findings.push({ severity: "critical", code: "EXTREME_FDV_LIQ", deduction: 22, detail: `FDV/Liquidity ratio is ${fdvToLiq.toFixed(1)}x on thin LP — severe overhang & exit-liquidity trap.` });
      } else if (fdvToLiq > p.maxFdvToLiqRatio) {
        score -= 12;
        findings.push({ severity: "high", code: "HIGH_FDV_LIQ", deduction: 12, detail: `FDV/Liquidity ratio ${fdvToLiq.toFixed(1)}x exceeds policy cap (${p.maxFdvToLiqRatio}x).` });
      } else {
        findings.push({ severity: "pass", code: "HEALTHY_FDV_LIQ", deduction: 0, detail: `FDV/Liquidity ratio ${fdvToLiq.toFixed(1)}x within policy cap (${p.maxFdvToLiqRatio}x).` });
      }
      if (fdvToLiq > p.maxFdvToLiqRatio) {
        policyBreaches.push(`FDV/Liq ${fdvToLiq.toFixed(1)}x > policy max ${p.maxFdvToLiqRatio}x`);
      }
    }
  }

  // 2b. Spoofed / ghost liquidity check (huge reported LP with near-zero real 24h volume)
  if (liq >= 500000 && vol24 < 500) {
    score -= 30;
    findings.push({ severity: "critical", code: "SPOOFED_GHOST_LIQUIDITY", deduction: 30, detail: `Reported LP is ${Math.round(liq).toLocaleString()} but 24h volume is only ${vol24.toFixed(2)} — likely spoofed/illiquid clone pool.` });
    policyBreaches.push("Ghost liquidity signature (>$500K LP with <$500 24h volume)");
  }

  // 3. Wash-trading / abnormal volume-to-liquidity churn
  if (volToLiq !== null) {
    if (volToLiq > Math.max(p.maxWashVolToLiqRatio * 2, 30)) {
      score -= 18;
      findings.push({ severity: "high", code: "WASH_VOLUME_SPIKE", deduction: 18, detail: `24h Volume/Liquidity churn is ${volToLiq.toFixed(1)}x — strong wash-trading or bot-loop signature.` });
    } else if (volToLiq > p.maxWashVolToLiqRatio) {
      score -= 9;
      findings.push({ severity: "medium", code: "ELEVATED_CHURN", deduction: 9, detail: `24h Volume/Liquidity churn ${volToLiq.toFixed(1)}x exceeds policy cap (${p.maxWashVolToLiqRatio}x).` });
    }
    if (volToLiq > p.maxWashVolToLiqRatio) {
      policyBreaches.push(`24h Vol/Liq ${volToLiq.toFixed(1)}x > policy max ${p.maxWashVolToLiqRatio}x`);
    }
  }

  // 4. Pair age / fresh launch risk
  if (ageHours !== null) {
    if (ageHours < 6) {
      score -= 20;
      findings.push({ severity: "high", code: "FRESH_PAIR", deduction: 20, detail: `Pool created only ${ageHours.toFixed(1)}h ago — highest rug-pull window.` });
    } else if (ageHours < p.minPairAgeHours) {
      score -= 10;
      findings.push({ severity: "medium", code: "YOUNG_PAIR", deduction: 10, detail: `Pool age ${ageHours.toFixed(1)}h is below policy minimum (${p.minPairAgeHours}h).` });
    } else {
      const days = (ageHours / 24).toFixed(0);
      findings.push({ severity: "pass", code: "MATURE_PAIR", deduction: 0, detail: `Pool age ${days} days (${Math.round(ageHours)}h) passes maturity gate.` });
    }
    if (ageHours < p.minPairAgeHours) {
      policyBreaches.push(`Pair age ${ageHours.toFixed(1)}h < policy min ${p.minPairAgeHours}h`);
    }
  }

  // 5. Order-flow / honeypot sell-block signal
  if (totalTx >= 20 && sells24 === 0 && buys24 >= 20) {
    score -= 35;
    findings.push({ severity: "critical", code: "ZERO_SELLS_HONEYPOT", deduction: 35, detail: `${buys24} buys and 0 sells in 24h — classic honeypot / sell-lock signature.` });
    policyBreaches.push("Zero sells across 20+ buys (honeypot signature)");
  } else if (sellSharePct !== null && totalTx >= 20 && sellSharePct > p.maxSellPressurePct) {
    score -= 12;
    findings.push({ severity: "high", code: "HEAVY_DUMP_FLOW", deduction: 12, detail: `24h sells are ${sellSharePct.toFixed(1)}% of transactions (${sells24} sells vs ${buys24} buys).` });
    policyBreaches.push(`Sell share ${sellSharePct.toFixed(1)}% > policy max ${p.maxSellPressurePct}%`);
  }

  // 6. Cross-source oracle price divergence (DexScreener vs DefiLlama)
  if (oracleDivPct !== null) {
    if (oracleDivPct > p.maxOracleDivergencePct) {
      score -= 15;
      findings.push({ severity: "high", code: "ORACLE_DIVERGENCE", deduction: 15, detail: `DEX price diverges ${oracleDivPct.toFixed(2)}% from DefiLlama oracle (cap ${p.maxOracleDivergencePct}%).` });
      policyBreaches.push(`Oracle divergence ${oracleDivPct.toFixed(2)}% > policy max ${p.maxOracleDivergencePct}%`);
    } else {
      findings.push({ severity: "pass", code: "ORACLE_ALIGNED", deduction: 0, detail: `Cross-source price aligned within ${oracleDivPct.toFixed(2)}% of DefiLlama oracle.` });
    }
  }

  // 7. Explicit red flags (e.g. from contract/case-study metadata)
  if (Array.isArray(metrics.explicitFlags)) {
    for (const flag of metrics.explicitFlags) {
      const pen = Number(flag.deduction ?? 15);
      score -= pen;
      findings.push({ severity: flag.severity || "high", code: flag.code || "CONTRACT_FLAG", deduction: pen, detail: flag.detail });
      if (flag.severity === "critical" || flag.severity === "high") {
        policyBreaches.push(flag.detail);
      }
    }
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  const grade = score >= 85 ? "A" : score >= 70 ? "B" : score >= 55 ? "C" : score >= 35 ? "D" : "F";
  const riskLevel = score >= 80 ? "LOW" : score >= 60 ? "MODERATE" : score >= 40 ? "ELEVATED" : "CRITICAL";
  const policyStatus = policyBreaches.length === 0 ? "PASS" : "BREACH";

  return {
    score,
    grade,
    riskLevel,
    policyStatus,
    policyBreaches,
    derived: {
      fdvToLiqRatio: fdvToLiq !== null ? Number(fdvToLiq.toFixed(2)) : null,
      volToLiqRatio: volToLiq !== null ? Number(volToLiq.toFixed(2)) : null,
      sellSharePct: sellSharePct !== null ? Number(sellSharePct.toFixed(1)) : null,
    },
    findings,
  };
}

/**
 * Compute a real SHA-256 hex digest using Web Crypto (works in browser & Node >= 20).
 */
export async function sha256Hex(payload) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
