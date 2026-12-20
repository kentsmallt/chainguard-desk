// Registers ChainGuard Desk's grounded operations with the Open Agentic Web browser runtime.
import { deskStore } from "./js/desk-store.js";

export function registerActions(actions) {
  actions.register({
    name: "get_desk_state",
    description: "Read current Risk Guardrail Policy thresholds, Watchlist, Blocklist, issued SHA-256 Audit Receipts, and available benchmark/case-study symbols.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    execute() {
      return deskStore.getState();
    },
  });

  actions.register({
    name: "scan_token_live",
    description: "Scan a token symbol (e.g. SOL, BONK, WIF, PEPE, USDC, HONEYPOT_DEMO, RUGPULL_DEMO) or contract address via live DexScreener + DefiLlama feeds and compute a deterministic 0-100 risk score and policy check.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: {
          type: "string",
          maxLength: 100,
          description: "Token symbol or on-chain contract address.",
        },
      },
    },
    execute(args) {
      return deskStore.scanToken(args.query);
    },
  });

  actions.register({
    name: "compare_tokens",
    description: "Compare 2 to 4 tokens side by side on liquidity depth, FDV/Liq fragility, wash-volume churn, oracle divergence, and deterministic risk score.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["queries"],
      properties: {
        queries: {
          type: "array",
          minItems: 2,
          maxItems: 4,
          items: { type: "string", maxLength: 100 },
          description: "2 to 4 token symbols or contract addresses.",
        },
      },
    },
    execute(args) {
      return deskStore.compareTokens(args.queries);
    },
  });

  actions.register({
    name: "audit_agentic_site",
    description: "Run an Open Agentic Web MVP Profile 0.3 conformance and secret-leak audit on any public HTTPS agentic website or agent-manifest.json URL.",
    effect: "read",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["url"],
      properties: {
        url: {
          type: "string",
          maxLength: 300,
          description: "HTTPS URL of the Open Agentic Website or its agent-manifest.json.",
        },
      },
    },
    execute(args) {
      return deskStore.auditSite(args.url);
    },
  });

  actions.register({
    name: "add_to_watchlist",
    description: "Scan a token and save it to the visitor's local Watchlist with an optional note. Refuses tokens on the permanent Guardrail Blocklist.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", maxLength: 100, description: "Token symbol or address." },
        note: { type: "string", maxLength: 140, description: "Optional analyst note." },
      },
    },
    execute(args) {
      return deskStore.addToWatchlist(args.query, args.note || "");
    },
  });

  actions.register({
    name: "update_risk_policy",
    description: "Update one or more Risk Guardrail Policy thresholds and immediately re-score the current token.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        minLiquidityUsd: { type: "number", minimum: 0, description: "Minimum DEX liquidity in USD." },
        maxFdvToLiqRatio: { type: "number", minimum: 1, description: "Maximum allowed FDV / Liquidity ratio." },
        maxWashVolToLiqRatio: { type: "number", minimum: 1, description: "Maximum allowed 24h Volume / Liquidity ratio." },
        minPairAgeHours: { type: "number", minimum: 0, description: "Minimum pool age in hours." },
        maxOracleDivergencePct: { type: "number", minimum: 0.1, description: "Max % price divergence vs DefiLlama oracle." },
        maxSellPressurePct: { type: "number", minimum: 50, maximum: 100, description: "Max % of 24h transactions that are sells." },
      },
    },
    execute(args) {
      return deskStore.updatePolicy(args);
    },
  });

  actions.register({
    name: "blocklist_token",
    description: "Permanently add a high-risk token to the visitor's Guardrail Blocklist and remove it from Watchlist. Irreversible: the browser always asks the visitor to confirm first.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["symbol", "reason"],
      properties: {
        symbol: { type: "string", maxLength: 100, description: "Token symbol or address to permanently blocklist." },
        reason: { type: "string", maxLength: 200, description: "Specific risk reason for blocklisting." },
      },
    },
    execute(args) {
      return deskStore.blocklistToken(args.symbol, args.reason);
    },
  });

  actions.register({
    name: "issue_audit_receipt",
    description: "Scan a token and stamp an immutable Web Crypto SHA-256 Audit Receipt (CG-XXXXXXXX) into the local audit ledger. Irreversible: the browser always asks the visitor to confirm first.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["query"],
      properties: {
        query: { type: "string", maxLength: 100, description: "Token symbol or address to certify." },
        auditorNote: { type: "string", maxLength: 200, description: "Optional note embedded in the SHA-256 receipt payload." },
      },
    },
    execute(args) {
      return deskStore.issueAuditReceipt(args.query, args.auditorNote || "");
    },
  });
}
