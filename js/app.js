// ChainGuard Desk — Direct Zero-Key Interactive Dashboard UI
import { deskStore } from "./desk-store.js";

const fmtUsd = (n) => {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v)) return "—";
  if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
  if (v >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
  if (v >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
  return "$" + v.toFixed(2);
};

const fmtPrice = (n) => {
  const v = Number(n ?? 0);
  if (!Number.isFinite(v) || v === 0) return "—";
  if (v < 0.001) return "$" + v.toPrecision(4);
  if (v < 1) return "$" + v.toFixed(5);
  return "$" + v.toLocaleString(undefined, { maximumFractionDigits: 4 });
};

const esc = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

function renderScanResult(scan) {
  const el = document.querySelector("#scan-output");
  if (!el) return;
  if (!scan) {
    el.innerHTML = '<div class="empty-state">Pick a token above or enter any symbol / contract address to run a live DexScreener + DefiLlama risk scan.</div>';
    return;
  }
  if (!scan.ok) {
    el.innerHTML = `<div class="alert-err">Scan refused: ${esc(scan.reason)}</div>`;
    return;
  }
  const { metrics: m, assessment: a } = scan;
  const tone = a.score >= 80 ? "good" : a.score >= 60 ? "warn" : "bad";
  const badgeClass = a.policyStatus === "PASS" ? "pill-good" : "pill-bad";
  const blockedBanner = scan.blocklisted
    ? `<div class="alert-err">⛔ BLOCKLISTED BY YOUR GUARDRAIL: ${esc(scan.blocklistReason)}</div>`
    : "";

  const findingsHtml = a.findings
    .map(
      (f) => `
      <li class="finding finding-${esc(f.severity)}">
        <span class="f-code">${esc(f.code)}</span>
        <span class="f-detail">${esc(f.detail)}</span>
        <span class="f-ded">${f.deduction > 0 ? "-" + f.deduction : "PASS"}</span>
      </li>`
    )
    .join("");

  el.innerHTML = `
    ${blockedBanner}
    <div class="scan-header">
      <div>
        <div class="tok-title">
          <strong>${esc(m.symbol)}</strong>
          <span class="tok-name">${esc(m.name)}</span>
          <span class="chip">${esc(m.chain)} · ${esc(m.dex)}</span>
          <span class="chip chip-src">${esc(m.source)}</span>
        </div>
        <div class="tok-addr" title="${esc(m.address)}">${esc(m.address)}</div>
      </div>
      <div class="score-box score-${tone}">
        <div class="score-num">${a.score}<span>/100</span></div>
        <div class="score-meta">Grade ${esc(a.grade)} · ${esc(a.riskLevel)}</div>
        <div class="pill ${badgeClass}">Policy: ${esc(a.policyStatus)}</div>
      </div>
    </div>

    <div class="metrics-grid">
      <div class="m-card"><label>Price (DEX)</label><strong>${fmtPrice(m.priceUsd)}</strong><small>24h: ${Number(m.priceChange24hPct).toFixed(2)}%</small></div>
      <div class="m-card"><label>DefiLlama Oracle</label><strong>${m.oraclePriceUsd ? fmtPrice(m.oraclePriceUsd) : "N/A"}</strong><small>Div: ${m.oracleDivergencePct != null ? m.oracleDivergencePct + "%" : "—"}</small></div>
      <div class="m-card"><label>DEX Liquidity</label><strong>${fmtUsd(m.liquidityUsd)}</strong><small>FDV/Liq: ${a.derived.fdvToLiqRatio != null ? a.derived.fdvToLiqRatio + "x" : "—"}</small></div>
      <div class="m-card"><label>24h Volume</label><strong>${fmtUsd(m.volume24hUsd)}</strong><small>Vol/Liq: ${a.derived.volToLiqRatio != null ? a.derived.volToLiqRatio + "x" : "—"}</small></div>
      <div class="m-card"><label>24h Order Flow</label><strong>${m.buys24h.toLocaleString()}B / ${m.sells24h.toLocaleString()}S</strong><small>Sell share: ${a.derived.sellSharePct != null ? a.derived.sellSharePct + "%" : "—"}</small></div>
      <div class="m-card"><label>Pool Maturity</label><strong>${m.pairAgeHours != null ? Math.round(m.pairAgeHours) + "h" : "Unknown"}</strong><small>FDV: ${fmtUsd(m.fdvUsd)}</small></div>
    </div>

    <div class="action-bar">
      <button type="button" class="btn-secondary" id="btn-watch-current">+ Add to Watchlist</button>
      <button type="button" class="btn-primary" id="btn-receipt-current">🔐 Issue SHA-256 Receipt</button>
      <button type="button" class="btn-danger" id="btn-block-current">⛔ Permanent Blocklist</button>
    </div>

    <h3 class="subhead">Deterministic Risk Breakdown (Zero Black-Box)</h3>
    <ul class="findings-list">${findingsHtml}</ul>
  `;

  document.querySelector("#btn-watch-current")?.addEventListener("click", async () => {
    const res = await deskStore.addToWatchlist(m.symbol, `Score ${a.score} (${a.grade})`);
    showToast(res.ok ? `Added ${m.symbol} to Watchlist.` : res.reason, !res.ok);
  });

  document.querySelector("#btn-receipt-current")?.addEventListener("click", async () => {
    if (!window.confirm(`Issue immutable SHA-256 Audit Receipt for ${m.symbol} (Score ${a.score}/100)?`)) return;
    const res = await deskStore.issueAuditReceipt(m.symbol, "Issued via ChainGuard Desk terminal");
    showToast(res.ok ? `Issued receipt ${res.receiptId} (SHA-256 verified).` : res.reason, !res.ok);
  });

  document.querySelector("#btn-block-current")?.addEventListener("click", async () => {
    const reason = window.prompt(`Permanent Guardrail Blocklist reason for ${m.symbol}:`, a.policyBreaches[0] || "High microstructure risk");
    if (!reason) return;
    const res = await deskStore.blocklistToken(m.symbol, reason);
    showToast(res.ok ? `Permanently blocklisted ${m.symbol}.` : res.reason, !res.ok);
  });
}

function renderLists(store) {
  const wl = document.querySelector("#watchlist-body");
  if (wl) {
    wl.innerHTML = store.watchlist.length === 0
      ? '<div class="empty-state">No tokens on Watchlist yet.</div>'
      : store.watchlist
          .map(
            (w) => `<div class="list-row"><div><strong>${esc(w.symbol)}</strong> <small>${esc(w.chain)} · ${fmtPrice(w.priceUsd)}</small></div><span class="pill ${w.policyStatus === "PASS" ? "pill-good" : "pill-bad"}">${w.score} (${esc(w.grade)})</span></div>`
          )
          .join("");
  }

  const bl = document.querySelector("#blocklist-body");
  if (bl) {
    bl.innerHTML = store.blocklist.length === 0
      ? '<div class="empty-state">No blocklisted tokens. Try scanning HONEYPOT_DEMO to test the guardrail.</div>'
      : store.blocklist
          .map(
            (b) => `<div class="list-row"><div><strong>⛔ ${esc(b.symbol)}</strong><div class="muted">${esc(b.reason)}</div></div><small>${esc(b.blockedAt.slice(0, 10))}</small></div>`
          )
          .join("");
  }

  const rc = document.querySelector("#receipts-body");
  if (rc) {
    rc.innerHTML = store.receipts.length === 0
      ? '<div class="empty-state">No SHA-256 audit receipts issued yet.</div>'
      : store.receipts
          .map(
            (r, i) => `<div class="list-row">
              <div>
                <strong>${esc(r.receiptId)}</strong> · ${esc(r.payload.token.symbol)} (Score ${r.payload.verdict.score}/${esc(r.payload.verdict.grade)})
                <div class="mono-hash">SHA-256: ${esc(r.sha256.slice(0, 32))}…</div>
              </div>
              <button type="button" class="btn-xs" data-dl-receipt="${i}">JSON</button>
            </div>`
          )
          .join("");
    rc.querySelectorAll("[data-dl-receipt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rec = store.receipts[Number(btn.dataset.dlReceipt)];
        const blob = new Blob([JSON.stringify(rec, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${rec.receiptId}.json`;
        a.click();
      });
    });
  }

  // Sync policy inputs
  const p = store.policy;
  const setVal = (id, v) => {
    const el = document.querySelector(id);
    if (el && document.activeElement !== el) el.value = String(v);
  };
  setVal("#pol-min-liq", p.minLiquidityUsd);
  setVal("#pol-max-fdv", p.maxFdvToLiqRatio);
  setVal("#pol-max-wash", p.maxWashVolToLiqRatio);
  setVal("#pol-min-age", p.minPairAgeHours);

  // Sync site audit output
  const auditEl = document.querySelector("#site-audit-output");
  if (auditEl && store.lastSiteAudit) {
    const a = store.lastSiteAudit;
    auditEl.innerHTML = `
      <div class="audit-summary ${a.conformant ? "audit-pass" : "audit-fail"}">
        <strong>${a.conformant ? "✅ CONFORMANT" : "⚠️ ISSUES FOUND"} · ${a.passed}/${a.total} Checks</strong>
        <div class="muted">${esc(a.manifestUrl)}</div>
      </div>
      <ul class="findings-list">
        ${a.checks.map((c) => `<li class="finding ${c.pass ? "finding-pass" : "finding-critical"}"><span class="f-code">${esc(c.code)}</span><span class="f-detail"><b>${esc(c.name)}:</b> ${esc(c.detail)}</span><span class="f-ded">${c.pass ? "PASS" : "FAIL"}</span></li>`).join("")}
      </ul>
    `;
  }
}

function showToast(msg, isErr = false) {
  const t = document.querySelector("#cg-toast");
  if (!t) return;
  t.textContent = msg;
  t.className = "toast show " + (isErr ? "toast-err" : "toast-ok");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => { t.className = "toast"; }, 3600);
}

function init() {
  deskStore.subscribe((store) => {
    renderScanResult(store.lastScan);
    renderLists(store);
  });

  const scanForm = document.querySelector("#scan-form");
  const scanInput = document.querySelector("#scan-input");
  scanForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = scanInput.value.trim();
    if (!q) return;
    document.querySelector("#scan-output").innerHTML = '<div class="empty-state">⏳ Querying live DexScreener + DefiLlama feeds…</div>';
    await deskStore.scanToken(q);
  });

  document.querySelectorAll("[data-quick-token]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const q = btn.dataset.quickToken;
      if (scanInput) scanInput.value = q;
      document.querySelector("#scan-output").innerHTML = `<div class="empty-state">⏳ Scanning ${esc(q)}…</div>`;
      await deskStore.scanToken(q);
    });
  });

  document.querySelector("#policy-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const res = deskStore.updatePolicy({
      minLiquidityUsd: document.querySelector("#pol-min-liq").value,
      maxFdvToLiqRatio: document.querySelector("#pol-max-fdv").value,
      maxWashVolToLiqRatio: document.querySelector("#pol-max-wash").value,
      minPairAgeHours: document.querySelector("#pol-min-age").value,
    });
    showToast(res.ok ? "Risk Guardrail Policy updated & re-scored." : res.reason, !res.ok);
  });

  document.querySelector("#site-audit-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = document.querySelector("#site-audit-input").value.trim();
    if (!url) return;
    document.querySelector("#site-audit-output").innerHTML = '<div class="empty-state">⏳ Auditing Open Agentic Web MVP Profile 0.3 conformance…</div>';
    const res = await deskStore.auditSite(url);
    if (!res.ok) showToast(res.reason, true);
  });

  renderLists(deskStore);
  // Auto-load SOL on first visit so the desk is immediately alive with real numbers
  deskStore.scanToken("SOL");
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
