// <oaw-trust-badge> — Reusable Zero-Dependency Open Agentic Web MVP Profile 0.3 Trust & Conformance Auditor
// Drop into any Open Agentic Website:
//   <script type="module" src="https://kentsmallt.github.io/chainguard-desk/oaw-conformance-badge.js"></script>
//   <oaw-trust-badge manifest="./agent-manifest.json"></oaw-trust-badge>
// License: Apache-2.0 (Shared for the Open Agentic Web community)

const SECRET_PATTERN = /(sk-[a-zA-Z0-9]{20,}|sk-or-v1-[a-zA-Z0-9]{20,}|AIza[0-9A-Za-z_-]{35}|ghp_[a-zA-Z0-9]{30,})/;

/**
 * Audit any Open Agentic Website URL or manifest URL directly from the browser.
 * Checks HTTPS, public manifest JSON, network list, front_man, peer_policy,
 * LLM router/BYOK, resolved network JSON, grounded tools, and secret-leak scan.
 */
export async function auditAgenticManifest(targetUrl) {
  const checks = [];
  const resolved = new URL(targetUrl, globalThis.location?.href || "https://example.org/");
  const manifestUrl = resolved.pathname.endsWith(".json")
    ? resolved.href
    : new URL("agent-manifest.json", resolved.href.endsWith("/") ? resolved.href : resolved.href + "/").href;

  const isHttps = manifestUrl.startsWith("https://") || manifestUrl.startsWith("http://127.0.0.1") || manifestUrl.startsWith("http://localhost");
  checks.push({
    code: "S2",
    name: "HTTPS Transport",
    pass: isHttps,
    detail: isHttps ? "Served over HTTPS (or local dev loopback)." : "Manifest URL is not HTTPS.",
  });

  let manifestText = "";
  let manifest = null;
  try {
    const res = await fetch(manifestUrl, { mode: "cors" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    manifestText = await res.text();
    manifest = JSON.parse(manifestText);
    checks.push({ code: "M1/M2", name: "Public CORS Manifest", pass: true, detail: `Fetched ${manifestUrl} (${manifestText.length} bytes).` });
  } catch (err) {
    checks.push({ code: "M1/M2", name: "Public CORS Manifest", pass: false, detail: `Could not fetch/parse manifest: ${err.message}` });
    return summarizeAudit(manifestUrl, checks, null);
  }

  const net0 = Array.isArray(manifest.networks) ? manifest.networks[0] : null;
  const hasNetMeta = Boolean(net0 && net0.name && net0.front_man && net0.hocon);
  checks.push({
    code: "M3",
    name: "Network Entry & Front Agent",
    pass: hasNetMeta,
    detail: hasNetMeta ? `Network "${net0.name}" with front_man "${net0.front_man}".` : "Missing networks[0].name, front_man, or hocon.",
  });

  const hasRouter = Boolean(manifest.llm_router && (manifest.llm_router.base_url || manifest.llm_router.byok_router));
  checks.push({
    code: "M4",
    name: "Pluggable LLM / BYOK Router",
    pass: hasRouter,
    detail: hasRouter ? `Router: ${manifest.llm_router.byok_router || manifest.llm_router.base_url}` : "No llm_router declared.",
  });

  const hasPeerPolicy = Boolean(manifest.peer_policy && manifest.peer_policy.mode);
  checks.push({
    code: "M5",
    name: "Explicit Peer Policy",
    pass: hasPeerPolicy,
    detail: hasPeerPolicy ? `Mode: "${manifest.peer_policy.mode}", allowed_peers: ${(manifest.allowed_peers || []).length}.` : "Missing peer_policy.",
  });

  // Fetch resolved network artifact
  let netText = "";
  let netObj = null;
  let agentCount = 0;
  let groundedCount = 0;
  if (hasNetMeta) {
    const netUrl = new URL(net0.hocon, manifestUrl).href;
    try {
      const nRes = await fetch(netUrl, { mode: "cors" });
      if (!nRes.ok) throw new Error(`HTTP ${nRes.status}`);
      netText = await nRes.text();
      netObj = JSON.parse(netText);
      const tools = Array.isArray(netObj.tools) ? netObj.tools : [];
      const agents = tools.filter((t) => t && t.instructions);
      const frontFound = agents.some((t) => t.name === net0.front_man);
      const grounded = tools.filter((t) => t && (t.toolbox || t.mcp || t.class));
      agentCount = agents.length;
      groundedCount = grounded.length;

      checks.push({
        code: "N1–N6",
        name: "Resolved Portable Network",
        pass: frontFound && agents.length > 0,
        detail: `${agents.length} agent(s), front_man "${net0.front_man}" ${frontFound ? "verified" : "MISSING"}.`,
      });
      checks.push({
        code: "N10",
        name: "Grounded Capabilities",
        pass: grounded.length > 0,
        detail: `${grounded.length} grounded tool/action declaration(s) found.`,
      });
    } catch (err) {
      checks.push({ code: "N1–N6", name: "Resolved Portable Network", pass: false, detail: `Could not fetch/parse network JSON: ${err.message}` });
    }
  }

  const secretLeak = SECRET_PATTERN.test(manifestText) || SECRET_PATTERN.test(netText);
  checks.push({
    code: "F1",
    name: "Zero Secret Leaks",
    pass: !secretLeak,
    detail: secretLeak ? "Potential API key pattern detected in public files!" : "No API key patterns detected in manifest or network JSON.",
  });

  return summarizeAudit(manifestUrl, checks, {
    brand: manifest.brand || net0?.name || "Unknown Site",
    network: net0?.name || null,
    frontMan: net0?.front_man || null,
    agentCount,
    groundedCount,
    peerMode: manifest.peer_policy?.mode || null,
    allowedPeers: manifest.allowed_peers || [],
  });
}

function summarizeAudit(manifestUrl, checks, meta) {
  const passed = checks.filter((c) => c.pass).length;
  const total = checks.length;
  const conformant = total > 0 && passed === total;
  return {
    manifestUrl,
    conformant,
    passed,
    total,
    meta,
    checks,
    auditedAt: new Date().toISOString(),
  };
}

const BaseElement = typeof HTMLElement !== "undefined" ? HTMLElement : class {};
class OawTrustBadge extends BaseElement {
  connectedCallback() {
    this.attachShadow({ mode: "open" });
    this.renderLoading();
    const manifest = this.getAttribute("manifest") || "./agent-manifest.json";
    auditAgenticManifest(manifest).then((res) => this.renderResult(res));
  }

  renderLoading() {
    this.shadowRoot.innerHTML = `
      <style>
        .pill { display:inline-flex; align-items:center; gap:8px; font:600 12px/1.2 system-ui,sans-serif; padding:6px 12px; border-radius:999px; background:#111827; color:#93c5fd; border:1px solid #1e3a8a; }
      </style>
      <span class="pill">⏳ Verifying OAW MVP 0.3…</span>
    `;
  }

  renderResult(res) {
    const ok = res.conformant;
    const bg = ok ? "#052e16" : "#450a0a";
    const fg = ok ? "#86efac" : "#fca5a5";
    const bd = ok ? "#166534" : "#991b1b";
    const icon = ok ? "✓" : "!";
    const rows = res.checks
      .map((c) => `<div class="row"><span>${c.pass ? "✅" : "❌"} <b>${c.code}</b> ${c.name}</span><small>${c.detail}</small></div>`)
      .join("");
    this.shadowRoot.innerHTML = `
      <style>
        :host { display:inline-block; font-family:system-ui,-apple-system,sans-serif; }
        details { display:inline-block; }
        summary { list-style:none; cursor:pointer; display:inline-flex; align-items:center; gap:8px; font:600 12px/1.2 system-ui,sans-serif; padding:6px 12px; border-radius:999px; background:${bg}; color:${fg}; border:1px solid ${bd}; }
        summary::-webkit-details-marker { display:none; }
        .panel { margin-top:8px; padding:12px; border-radius:10px; background:#0b1220; color:#e2e8f0; border:1px solid #1e293b; max-width:440px; font-size:12px; box-shadow:0 8px 24px rgba(0,0,0,.35); }
        .row { padding:5px 0; border-bottom:1px solid #1e293b; display:flex; flex-direction:column; gap:2px; }
        .row:last-child { border-bottom:none; }
        small { color:#94a3b8; }
      </style>
      <details>
        <summary>${icon} OAW MVP 0.3 Verified · ${res.passed}/${res.total} Checks (${res.meta?.agentCount || 0} Agents)</summary>
        <div class="panel">${rows}</div>
      </details>
    `;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("oaw-trust-badge")) {
  customElements.define("oaw-trust-badge", OawTrustBadge);
}
