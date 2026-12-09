// Signing and verification stay in this trusted server. No signing keys are
// sent to the browser or to N-VAN TRANSPORTER.
const NVAN_ORIGIN = "https://nvan-transporter.tebi-san.chatgpt.site";
const NVAN_CARD_BASE = "https://tebi-chu.github.io/digital-rider-card/";
const NVAN_PROTOCOL = "nvan-card-v1";
const NVAN_TICKET_MS = 120000;

function nvanResult_(value) {
  return json_(Object.assign({ ok: true, protocol: NVAN_PROTOCOL }, value));
}

function nvanValidId_(value) {
  return typeof value === "string" && value.length <= 60 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value);
}

function nvanViewUrl_(id) {
  return NVAN_CARD_BASE + "?id=" + encodeURIComponent(id) + "&nvan_view=1";
}

function nvanSecret_() {
  const properties = PropertiesService.getScriptProperties();
  let key = properties.getProperty("NVAN_INTEGRATION_KEY");
  if (key) return key;
  const lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    key = properties.getProperty("NVAN_INTEGRATION_KEY");
    if (!key) {
      key = randomToken_() + randomToken_();
      properties.setProperty("NVAN_INTEGRATION_KEY", key);
    }
    return key;
  } finally { lock.releaseLock(); }
}

function nvanSignature_(payload, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, key)).replace(/=+$/, "");
}

function nvanRoute_(body) {
  if (PropertiesService.getScriptProperties().getProperty("NVAN_ENABLED") === "0") {
    return nvanResult_({ enabled: false });
  }
  if (body.action === "nvanHealth") return nvanResult_({ enabled: true });
  if (body.action === "nvanCardInfo") {
    const exists = nvanValidId_(body.cardId) && Boolean(getProfile_(body.cardId));
    return nvanResult_({ exists: exists, cardId: body.cardId, url: exists ? nvanViewUrl_(body.cardId) : null });
  }
  if (body.action === "nvanIssue") {
    const id = body.slug;
    if (!nvanValidId_(id) || !getProfile_(id)) return nvanResult_({ ticket: null });
    ensureMigrationLockdown_();
    if (pinRequired_(id) && !validSession_(id, text_(body.token, 300))) return nvanResult_({ ticket: null });
    const issuedAt = Date.now();
    const receipt = { cardId: id, url: nvanViewUrl_(id), audience: NVAN_ORIGIN,
      issuedAt: issuedAt, expiresAt: issuedAt + NVAN_TICKET_MS, jti: randomToken_() };
    const payload = Utilities.base64EncodeWebSafe(JSON.stringify(receipt), Utilities.Charset.UTF_8).replace(/=+$/, "");
    const ticket = payload + "." + nvanSignature_(payload, nvanSecret_());
    CacheService.getScriptCache().put("nvan-read:" + digest_(ticket), "1", NVAN_TICKET_MS / 1000);
    return nvanResult_({ ticket: ticket });
  }
  if (body.action === "nvanRedeem") {
    const ticket = body.token;
    const key = PropertiesService.getScriptProperties().getProperty("NVAN_INTEGRATION_KEY");
    if (typeof ticket !== "string" || !key || body.audience !== NVAN_ORIGIN ||
        !/^[A-Za-z0-9_-]{20,1800}\.[A-Za-z0-9_-]{43}$/.test(ticket)) return nvanResult_({ receipt: null });
    const parts = ticket.split(".");
    if (!constantEqual_(parts[1], nvanSignature_(parts[0], key))) return nvanResult_({ receipt: null });
    let receipt;
    try { receipt = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString("UTF-8")); }
    catch (_) { return nvanResult_({ receipt: null }); }
    const now = Date.now();
    if (!receipt || !nvanValidId_(receipt.cardId) || receipt.audience !== NVAN_ORIGIN ||
        !/^[a-f0-9]{64}$/.test(receipt.jti) ||
        !Number.isSafeInteger(receipt.issuedAt) || !Number.isSafeInteger(receipt.expiresAt) ||
        receipt.issuedAt > now + 5000 || receipt.expiresAt <= now ||
        receipt.expiresAt - receipt.issuedAt !== NVAN_TICKET_MS ||
        receipt.url !== nvanViewUrl_(receipt.cardId) || !getProfile_(receipt.cardId)) {
      return nvanResult_({ receipt: null });
    }
    const lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      const cache = CacheService.getScriptCache();
      const cacheKey = "nvan-read:" + digest_(ticket);
      if (cache.get(cacheKey) !== "1") return nvanResult_({ receipt: null });
      cache.remove(cacheKey);
      return nvanResult_({ receipt: receipt });
    } finally { lock.releaseLock(); }
  }
  return nvanResult_({ receipt: null });
}
