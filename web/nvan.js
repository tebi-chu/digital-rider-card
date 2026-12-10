(() => {
  "use strict";
  const origin = "https://nvan-transporter.tebi-san.chatgpt.site";
  const pendingKey = "nvan-pending-card-read";
  const params = new URLSearchParams(location.search);
  let attempted = params.get("nvan_view") === "1";
  let running = false;
  let lastRead;
  function notice(text, open = false) {
    document.getElementById("nvan-read-notice")?.remove();
    if (!text) return;
    const box = document.createElement("aside");
    box.id = "nvan-read-notice";
    box.className = "nvan-read-notice";
    box.setAttribute("role", "status");
    const message = document.createElement("p");
    message.textContent = text;
    box.append(message);
    if (open) {
      const link = document.createElement("a");
      link.href = origin + "/";
      link.target = "_self";
      link.textContent = "N-VAN TRANSPORTERを開く";
      box.append(link);
    }
    document.body.insertBefore(box, document.getElementById("app"));
  }
  if (attempted && ["registered", "pending"].includes(params.get("nvan_read"))) {
    notice(params.get("nvan_read") === "registered"
      ? "N-VAN TRANSPORTERに名刺を登録しました。"
      : "読み取りを保存しました。「みんなのN-VAN」で名刺アイコンを表示するには、一度下の「N-VAN TRANSPORTERを開く」から進み、ログインしてください。", true);
    const cleaned = new URL(location.href);
    cleaned.searchParams.delete("nvan_read");
    history.replaceState(null, "", cleaned.href);
  }
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
    if (pending && pending.until > Date.now()) attempted = true;
    sessionStorage.removeItem(pendingKey);
  } catch {}

  window.nvanReadCard = async function (cardId, api) {
    if (attempted || running || window.self !== window.top) return;
    lastRead = { cardId, api };
    running = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    let issueTimer;
    try {
      // Keep the existing card on screen if either service is unavailable.
      const ready = await fetch(origin + "/api/digital-card/ready", {
        credentials: "omit", cache: "no-store", signal: controller.signal,
      }).then((response) => response.ok ? response.json() : null);
      clearTimeout(timer);
      if (!ready?.ready) return;
      notice("N-VAN TRANSPORTERへの読み取りを保存しています。少しお待ちください。");
      const issued = await Promise.race([
        api("nvanIssue"),
        new Promise((_, reject) => { issueTimer = setTimeout(() => reject(new Error("timeout")), 15000); }),
      ]);
      if (!issued?.ticket || issued.protocol !== "nvan-card-v1") return;
      const returnUrl = new URL(location.href);
      returnUrl.searchParams.set("nvan_view", "1");
      try { sessionStorage.setItem(pendingKey, JSON.stringify({ until: Date.now() + 120000 })); } catch {}
      history.replaceState(null, "", returnUrl);
      attempted = true;
      location.replace(origin + "/digital-card#" + new URLSearchParams({ card: cardId, ticket: issued.ticket }));
    } catch {
      // Viewing the card never depends on the integration.
    } finally {
      clearTimeout(timer);
      clearTimeout(issueTimer);
      running = false;
      if (!attempted) notice("");
    }
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && lastRead && !attempted && !running) {
      void window.nvanReadCard(lastRead.cardId, lastRead.api);
    }
  });
})();
