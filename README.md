# 🛡️ ChainGuard Desk — Open Agentic On-Chain Risk Intelligence

**Live Open Agentic Website:** https://kentsmallt.github.io/chainguard-desk/  
**Manifest:** https://kentsmallt.github.io/chainguard-desk/agent-manifest.json  
**Portable 4-Agent Network:** https://kentsmallt.github.io/chainguard-desk/chainguard_desk.network.json  
**Peer Action Bridge:** https://kentsmallt.github.io/chainguard-desk/bridge/action-bridge.html  

Built for the **Open Agentic Web Challenge** (Cognizant AI Lab × MIT Project NANDA × Mozilla.ai × AWS).  
100% browser-native, zero backend, zero paid API keys, strict **MVP Profile 0.3** conformance verified with Cognizant's official Stage 1 conformance suite (`conformance/check_site.mjs`).

---

## Why ChainGuard Desk?

Retail crypto and DeFi users lose billions every year to thin-liquidity traps, wash-volume bot loops, oracle manipulation, and zero-sell honeypots — yet most "AI crypto bots" are closed, server-hosted black boxes that hallucinate risk verdicts.

**ChainGuard Desk** turns on-chain due diligence into an **open, inspectable, peer-callable Open Agentic Website**:
- **Live Public On-Chain Feeds (Zero API Key, CORS `*`):** Queries **DexScreener** and **DefiLlama** directly from the visitor's browser (with deterministic verified fallback snapshots + two red-flag security case studies, `HONEYPOT_DEMO` and `RUGPULL_DEMO`, for offline/sandbox drills).
- **Deterministic 0–100 Risk Engine (Zero Black-Box Hallucination):** Every score, letter grade (A–F), policy breach, and itemized deduction is computed deterministically in `js/deterministic-scorer.js`.
- **Portable 4-Agent Neuro SAN Network:**
  1. `chainguard_coordinator` (Front Agent) — routes requests, synthesizes grounded verdicts, and manages consented peer calls.
  2. `market_microstructure_analyst` — inspects liquidity depth, FDV/LP fragility, 24h volume/LP wash churn, buy/sell skew, pool maturity, and DefiLlama oracle divergence.
  3. `risk_policy_officer` — enforces custom guardrail thresholds, manages Watchlist, and executes irreversible actions (`blocklist_token`, `issue_audit_receipt`) behind explicit visitor confirmation dialogs.
  4. `conformance_inspector` — live-audits any Open Agentic Website URL against MVP Profile 0.3 rules.
- **Cryptographic SHA-256 Audit Receipts:** Uses Web Crypto (`crypto.subtle.digest("SHA-256", ...)`) to stamp immutable, downloadable JSON audit receipts (`CG-XXXXXXXX`).
- **Real Cross-Site Peer Interoperability (Bidirectional):**
  - **Outbound (with visitor consent cards):** Calls verified live peers [Ask the Sender](https://ask-the-sender.github.io/) (phishing/impersonation verification) and [Upstream](https://brandosabatini.github.io/upstream-agent/) (live AI/cloud outage verification) under a `closed` `peer_policy`.
  - **Inbound (callable by any peer):** Exposes 4 read-only grounded actions (`get_desk_state`, `scan_token_live`, `compare_tokens`, `audit_agentic_site`) through `./bridge/action-bridge.html`.

---

## Reusable Community Component: `<oaw-trust-badge>`

To support the broader Open Agentic Web ecosystem, ChainGuard Desk ships a standalone, zero-dependency Web Component (`oaw-conformance-badge.js`) that any builder can drop onto their site in **2 lines of HTML** to live-verify HTTPS, CORS, `agent-manifest.json`, resolved network JSON, `front_man`, `peer_policy`, grounded tools, and secret-leak checks:

```html
<script type="module" src="https://kentsmallt.github.io/chainguard-desk/oaw-conformance-badge.js"></script>
<oaw-trust-badge manifest="./agent-manifest.json"></oaw-trust-badge>
```

It also exports `auditAgenticManifest(url)` for programmatic use in both browsers and Node.js.

---

## Verification & Local Testing

```bash
# Run deterministic unit & manifest cross-reference tests (Node >= 20)
node --test tests/chainguard.test.mjs
```

Verified against Cognizant's official Stage 1 conformance checker (`conformance/check_site.mjs`):
- File checks `S1, S2, M1–M5, L1, N1–N12, F1, R1`: **PASS**
- Live Chrome page checks `P1, P3, P4 (irreversible confirmation), P5 (peer consent), P6 (key isolation)`: **PASS**

---

## License

Apache-2.0 (including the bundled Cognizant Open Agentic Web reference browser runtime in `./runtime/`).
