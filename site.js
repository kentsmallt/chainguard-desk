// Boots the Open Agentic Web browser runtime inside #agent-app.
import { deskStore } from "./js/desk-store.js";
import { ChatFollow } from "./chat-follow.js";

export class AssistantMount {
  static GREETING =
    "I am ChainGuard Desk's 4-agent risk assistant. Ask me to scan any live token (SOL, BONK, WIF, PEPE, or a contract address), run a red-flag drill on HONEYPOT_DEMO, enforce your guardrail policy, issue a SHA-256 audit receipt, or audit another Open Agentic Website.";

  static DIALOGS = {
    blocklist_token: {
      title: "Permanently blocklist this token?",
      sentence: "This adds the token to your Guardrail Blocklist and removes it from your Watchlist.",
      confirm: "Add to Blocklist",
      decline: "Do not blocklist",
    },
    issue_audit_receipt: {
      title: "Issue immutable SHA-256 audit receipt?",
      sentence: "This hashes the live metrics and policy verdict with Web Crypto SHA-256 and records it in your local ledger.",
      confirm: "Issue SHA-256 Receipt",
      decline: "Cancel receipt",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      ChatFollow.start(document.querySelector("#agent-app"));
      const needsKey =
        !booted.engine.mockLLM &&
        !booted.engine.publisherFundedLLM &&
        (!booted.engine.byokKey || booted.engine.byokKey === "demo");

      if (status) {
        status.textContent = needsKey
          ? "Zero-key dashboard is live on the left. Add a BYOK key in AI model settings below to chat with the 4-agent network."
          : "4-agent Neuro SAN network connected to this page.";
      }
      if (!needsKey) {
        const first = document.querySelector("#ns-msgs .ns-msg.bot");
        if (first) first.textContent = AssistantMount.GREETING;
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent = "Assistant runtime unavailable; direct zero-key risk terminal remains fully operational.";
      }
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const item = items[0];
      if (item.action === "blocklist_token") {
        const v = deskStore.validateBlocklist(item.arguments?.symbol, item.arguments?.reason);
        if (!v.ok) throw new Error(v.reason);
      }
      const cfg = AssistantMount.DIALOGS[item.action];
      const confirmed = await AssistantMount.openConfirmDialog(cfg, item);
      AssistantMount.keepFocusInChat();
      return confirmed;
    }
    const confirmed = await AssistantMount.defaultReview(items);
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = await AssistantMount.defaultConsent(info);
    AssistantMount.keepFocusInChat();
    return answer;
  }

  static openConfirmDialog(cfg, item) {
    return new Promise((resolve) => {
      const dlg = document.querySelector("#cg-confirm-dialog");
      if (!dlg || typeof dlg.showModal !== "function") {
        resolve(window.confirm(`${cfg.title}\n${cfg.sentence}\n${JSON.stringify(item.arguments)}`));
        return;
      }
      dlg.querySelector("#cg-dlg-title").textContent = cfg.title;
      dlg.querySelector("#cg-dlg-sentence").textContent = cfg.sentence;
      dlg.querySelector("#cg-dlg-details").textContent = JSON.stringify(item.arguments, null, 2);
      const okBtn = dlg.querySelector("#cg-dlg-confirm");
      const noBtn = dlg.querySelector("#cg-dlg-decline");
      okBtn.textContent = cfg.confirm;
      noBtn.textContent = cfg.decline;

      const finish = (val) => {
        okBtn.removeEventListener("click", onOk);
        noBtn.removeEventListener("click", onNo);
        dlg.removeEventListener("cancel", onNo);
        if (dlg.open) dlg.close();
        resolve(val);
      };
      const onOk = () => finish(true);
      const onNo = (e) => {
        if (e) e.preventDefault();
        finish(false);
      };
      okBtn.addEventListener("click", onOk);
      noBtn.addEventListener("click", onNo);
      dlg.addEventListener("cancel", onNo);
      dlg.showModal();
    });
  }

  static keepFocusInChat() {
    const input = document.querySelector("#ns-in");
    if (input && typeof input.focus === "function") input.focus();
  }
}

AssistantMount.start();
