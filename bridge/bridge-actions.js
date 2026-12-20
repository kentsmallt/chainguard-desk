// Peer-callable read-only actions shared by ChainGuard Desk via ./bridge/action-bridge.html
import { DEFAULT_POLICY, scoreTokenMetrics } from "../js/deterministic-scorer.js";
import { BENCHMARK_SNAPSHOTS, fetchTokenLive } from "../js/market-feed.js";
import { auditAgenticManifest } from "../oaw-conformance-badge.js";

class BridgeActions {
  static CALLERS = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_desk_state",
      description: "Read ChainGuard Desk default risk policy and available benchmark/case-study symbols.",
      effect: "read",
      callers: BridgeActions.CALLERS,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      async execute() {
        return {
          ok: true,
          site: "ChainGuard Desk",
          defaultPolicy: DEFAULT_POLICY,
          benchmarkSymbols: Object.keys(BENCHMARK_SNAPSHOTS),
        };
      },
    });

    actions.register({
      name: "scan_token_live",
      description: "Scan a token symbol or contract address via live DexScreener + DefiLlama feeds and compute a deterministic 0-100 risk score.",
      effect: "read",
      callers: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Token symbol (e.g. SOL, BONK, HONEYPOT_DEMO) or contract address." },
        },
        required: ["query"],
        additionalProperties: false,
      },
      async execute(args) {
        try {
          const metrics = await fetchTokenLive(args.query);
          const assessment = scoreTokenMetrics(metrics, DEFAULT_POLICY);
          return { ok: true, metrics, assessment };
        } catch (err) {
          return { ok: false, reason: err.message, field: "query" };
        }
      },
    });

    actions.register({
      name: "compare_tokens",
      description: "Compare 2 to 4 tokens side by side on deterministic risk score, liquidity, and policy status.",
      effect: "read",
      callers: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {
          queries: {
            type: "array",
            items: { type: "string" },
            minItems: 2,
            maxItems: 4,
            description: "List of 2 to 4 token symbols or addresses.",
          },
        },
        required: ["queries"],
        additionalProperties: false,
      },
      async execute(args) {
        const results = [];
        for (const q of args.queries) {
          try {
            const metrics = await fetchTokenLive(q);
            const assessment = scoreTokenMetrics(metrics, DEFAULT_POLICY);
            results.push({ ok: true, query: q, metrics, assessment });
          } catch (err) {
            results.push({ ok: false, query: q, reason: err.message });
          }
        }
        return { ok: true, comparisons: results };
      },
    });

    actions.register({
      name: "audit_agentic_site",
      description: "Run an Open Agentic Web MVP Profile 0.3 conformance audit on a public HTTPS site or agent-manifest.json URL.",
      effect: "read",
      callers: BridgeActions.CALLERS,
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string", description: "HTTPS URL of the Open Agentic Website or agent-manifest.json." },
        },
        required: ["url"],
        additionalProperties: false,
      },
      async execute(args) {
        try {
          const audit = await auditAgenticManifest(args.url);
          return { ok: true, audit };
        } catch (err) {
          return { ok: false, reason: err.message, field: "url" };
        }
      },
    });
  }
}

export function registerActions(actions) {
  BridgeActions.registerActions(actions);
}
