(() => {
  "use strict";
  const origin = "https://nvan-transporter.tebi-san.chatgpt.site";
  const pendingKey = "nvan-pending-card-read";
  const params = new URLSearchParams(location.search);
  let attempted = params.get("nvan_view") === "1";
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
    if (pending && pending.until > Date.now()) attempted = true;
    sessionStorage.removeItem(pendingKey);
  } catch {}

  window.nvanReadCard = async function (cardId, api) {
    if (attempted || window.self !== window.top) return;
    attempted = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      // Keep the existing card on screen if either service is unavailable.
      const ready = await fetch(origin + "/api/digital-card/ready", {
        credentials: "omit", cache: "no-store", signal: controller.signal,
      }).then((response) => response.ok ? response.json() : null);
      clearTimeout(timer);
      if (!ready?.ready) return;
      const issued = await Promise.race([
        api("nvanIssue"),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 6000)),
      ]);
      if (!issued?.ticket || issued.protocol !== "nvan-card-v1") return;
      const returnUrl = new URL(location.href);
      returnUrl.searchParams.set("nvan_view", "1");
      try { sessionStorage.setItem(pendingKey, JSON.stringify({ until: Date.now() + 120000 })); } catch {}
      history.replaceState(null, "", returnUrl);
      location.replace(origin + "/digital-card#" + new URLSearchParams({ card: cardId, ticket: issued.ticket }));
    } catch {
      // Viewing the card never depends on the integration.
    } finally {
      clearTimeout(timer);
    }
  };
})();
