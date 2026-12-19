/**
 * Fresh Batch — Security, Validation, Sanitization & Rate Limiting (Security.gs)
 */

var FBSecurity = (function () {
  var PBKDF2_ROUNDS = 5000;

  function byteArrayToHex_(bytes) {
    var hex = "";
    for (var i = 0; i < bytes.length; i++) {
      var b = bytes[i];
      if (b < 0) b += 256;
      var str = b.toString(16);
      hex += str.length === 1 ? "0" + str : str;
    }
    return hex;
  }

  function constantTimeEquals(a, b) {
    var s1 = String(a || "");
    var s2 = String(b || "");
    if (s1.length !== s2.length) return false;
    var diff = 0;
    for (var i = 0; i < s1.length; i++) {
      diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
    }
    return diff === 0;
  }

  function sha256Hex(input) {
    var digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      String(input || ""),
      Utilities.Charset.UTF_8
    );
    return byteArrayToHex_(digest);
  }

  function generateSalt() {
    return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").slice(0, 32);
  }

  function hmacSha256Hex_(message, key) {
    var sig = Utilities.computeHmacSha256Signature(
      String(message),
      String(key),
      Utilities.Charset.UTF_8
    );
    return byteArrayToHex_(sig);
  }

  /**
   * Iterated HMAC-SHA256 password stretching using native Apps Script crypto.
   */
  function hashPassword(password, salt) {
    var digest = hmacSha256Hex_(String(password) + ":" + String(salt), String(salt));
    for (var i = 1; i < PBKDF2_ROUNDS; i++) {
      digest = hmacSha256Hex_(digest + ":" + String(password), String(salt));
    }
    return digest;
  }

  function generateSecureToken() {
    var raw = Utilities.getUuid() + "-" + Utilities.getUuid() + "-" + new Date().getTime();
    return sha256Hex(raw) + sha256Hex(raw + ":fb");
  }

  function stripControlAndHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .replace(/<[^>]*>/g, "")
      .trim();
  }

  /**
   * Prevents Google Sheets formula injection (=, +, -, @, tab, CR at start of cell)
   * while preserving readable text.
   */
  function safeSheetText(value, maxLength) {
    var clean = stripControlAndHtml(value);
    var limit = Number(maxLength) || 500;
    if (clean.length > limit) {
      clean = clean.slice(0, limit);
    }
    if (clean && /^[=+\-@\t\r]/.test(clean)) {
      clean = "'" + clean;
    }
    return clean;
  }

  function sanitizeId(value, maxLength) {
    var clean = String(value || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
    return clean.slice(0, Number(maxLength) || 64);
  }

  function sanitizeCouponCode(value) {
    var clean = String(value || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    return clean.slice(0, 32);
  }

  function sanitizeSlug(value) {
    return String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80);
  }

  /**
   * Validates and normalizes Nepal phone numbers (mobile 98/97/96 or landline 01).
   * Returns normalized string or "" if invalid.
   */
  function sanitizeNepalPhone(raw) {
    var digits = String(raw || "").replace(/[\s\-()+]/g, "");
    if (digits.indexOf("977") === 0 && digits.length === 13) {
      digits = digits.slice(3);
    }
    if (/^(98|97|96)\d{8}$/.test(digits) || /^0\d{8,9}$/.test(digits)) {
      return digits;
    }
    return "";
  }

  function sanitizeEmail(raw) {
    var clean = String(raw || "").trim().toLowerCase().slice(0, 120);
    if (!clean) return "";
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) {
      return clean;
    }
    return "";
  }

  function sanitizeUrl(raw) {
    var clean = stripControlAndHtml(raw).slice(0, 500);
    if (!clean) return "";
    if (/^https:\/\/[^\s<>"]+$/i.test(clean)) {
      return clean;
    }
    return "";
  }

  function hashIp(ipRaw) {
    var clean = String(ipRaw || "unknown").trim();
    return sha256Hex("fb-ip:" + clean).slice(0, 16);
  }

  function getScriptProps_() {
    return PropertiesService.getScriptProperties();
  }

  function verifyProxySecret(incomingSecret) {
    var configured = getScriptProps_().getProperty(FB_PROP_KEYS.PROXY_SECRET);
    // Fail closed once PROXY_SECRET is configured; allow local setup only before configuration
    if (!configured) {
      return { ok: true, enforced: false };
    }
    var provided = String(incomingSecret || "").trim();
    if (!provided || !constantTimeEquals(provided, configured)) {
      return { ok: false, enforced: true };
    }
    return { ok: true, enforced: true };
  }

  /**
   * CacheService fixed-window rate limiter.
   */
  function checkRateLimit(bucketName, maxAttempts, windowSeconds) {
    var cache = CacheService.getScriptCache();
    var key = FB_PROP_KEYS.RATE_LIMIT_PREFIX + bucketName;
    var current = Number(cache.get(key) || "0");
    if (current >= maxAttempts) {
      return { allowed: false, remaining: 0, count: current };
    }
    var next = current + 1;
    cache.put(key, String(next), Math.max(10, Number(windowSeconds) || 60));
    return { allowed: true, remaining: Math.max(0, maxAttempts - next), count: next };
  }

  function resetRateLimit(bucketName) {
    var cache = CacheService.getScriptCache();
    cache.remove(FB_PROP_KEYS.RATE_LIMIT_PREFIX + bucketName);
  }

  function logActivity(actor, action, entityType, entityId, details, ipHash) {
    try {
      var lock = LockService.getScriptLock();
      lock.waitLock(5000);
      try {
        FBDatabase.insertRowUnlocked_("Activity_Log", {
          Log_ID: FBDatabase.generateId_("LOG"),
          Timestamp: FBDatabase.nowKathmandu_(),
          Actor: safeSheetText(actor || "system", 60),
          Action: safeSheetText(action || "EVENT", 60),
          Entity_Type: safeSheetText(entityType || "", 40),
          Entity_ID: safeSheetText(entityId || "", 80),
          Details: safeSheetText(
            typeof details === "string" ? details : JSON.stringify(details || {}),
            800
          ),
          IP_Hash: safeSheetText(ipHash || "", 32)
        });
      } finally {
        lock.releaseLock();
      }
    } catch (_) {
      // Never break primary operations if activity logging fails
    }
  }

  return {
    constantTimeEquals: constantTimeEquals,
    sha256Hex: sha256Hex,
    generateSalt: generateSalt,
    hashPassword: hashPassword,
    generateSecureToken: generateSecureToken,
    safeSheetText: safeSheetText,
    sanitizeId: sanitizeId,
    sanitizeCouponCode: sanitizeCouponCode,
    sanitizeSlug: sanitizeSlug,
    sanitizeNepalPhone: sanitizeNepalPhone,
    sanitizeEmail: sanitizeEmail,
    sanitizeUrl: sanitizeUrl,
    hashIp: hashIp,
    verifyProxySecret: verifyProxySecret,
    checkRateLimit: checkRateLimit,
    resetRateLimit: resetRateLimit,
    logActivity: logActivity
  };
})();
