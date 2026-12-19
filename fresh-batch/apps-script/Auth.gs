/**
 * Fresh Batch — Server-Side Owner Authentication & Session Engine (Auth.gs)
 *
 * Security model:
 * - Single Version 1 owner account stored strictly in ScriptProperties (salted iterated HMAC-SHA256).
 * - 256-bit cryptographically random session tokens; ONLY SHA-256 token hashes are stored server-side.
 * - Dual-layer session storage (CacheService for fast reads + ScriptProperties for persistence/revocation).
 * - Enforces absolute TTL (8h), idle TTL (2h), and brute-force lockout via CacheService rate limits.
 * - Every admin operation validates the session token server-side via validateSession().
 */

var FBAuth = (function () {
  function getSessionStoreKey_(tokenHash) {
    return FB_PROP_KEYS.SESSION_PREFIX + tokenHash.slice(0, 40);
  }

  function readActiveSessionHashes_() {
    var props = PropertiesService.getScriptProperties();
    var raw = props.getProperty(FB_PROP_KEYS.SESSION_INDEX_KEY);
    var list = FBDatabase.parseJsonSafe_(raw, []);
    return Array.isArray(list) ? list : [];
  }

  function writeActiveSessionHashes_(hashes) {
    var props = PropertiesService.getScriptProperties();
    props.setProperty(FB_PROP_KEYS.SESSION_INDEX_KEY, JSON.stringify(hashes));
  }

  function saveSessionRecord_(tokenHash, record) {
    var key = getSessionStoreKey_(tokenHash);
    var serialized = JSON.stringify(record);
    var remainingSec = Math.max(
      60,
      Math.floor((record.absoluteExpiresAt - Date.now()) / 1000)
    );

    CacheService.getScriptCache().put(key, serialized, Math.min(remainingSec, 21600));
    PropertiesService.getScriptProperties().setProperty(key, serialized);

    var index = readActiveSessionHashes_();
    if (index.indexOf(tokenHash) === -1) {
      index.push(tokenHash);
      writeActiveSessionHashes_(index);
    }
  }

  function readSessionRecord_(tokenHash) {
    var key = getSessionStoreKey_(tokenHash);
    var cached = CacheService.getScriptCache().get(key);
    if (cached) {
      return FBDatabase.parseJsonSafe_(cached, null);
    }
    var stored = PropertiesService.getScriptProperties().getProperty(key);
    if (!stored) return null;
    var parsed = FBDatabase.parseJsonSafe_(stored, null);
    if (parsed) {
      var remainingSec = Math.max(
        60,
        Math.floor((parsed.absoluteExpiresAt - Date.now()) / 1000)
      );
      CacheService.getScriptCache().put(key, stored, Math.min(remainingSec, 21600));
    }
    return parsed;
  }

  function deleteSessionRecord_(tokenHash) {
    var key = getSessionStoreKey_(tokenHash);
    CacheService.getScriptCache().remove(key);
    PropertiesService.getScriptProperties().deleteProperty(key);

    var index = readActiveSessionHashes_().filter(function (h) {
      return h !== tokenHash;
    });
    writeActiveSessionHashes_(index);
  }

  function revokeAllSessions_() {
    var index = readActiveSessionHashes_();
    var cache = CacheService.getScriptCache();
    var props = PropertiesService.getScriptProperties();
    for (var i = 0; i < index.length; i++) {
      var key = getSessionStoreKey_(index[i]);
      cache.remove(key);
      props.deleteProperty(key);
    }
    writeActiveSessionHashes_([]);
  }

  function pruneExpiredSessions_(currentIndex) {
    var now = Date.now();
    var kept = [];
    var cache = CacheService.getScriptCache();
    var props = PropertiesService.getScriptProperties();

    for (var i = 0; i < currentIndex.length; i++) {
      var hash = currentIndex[i];
      var rec = readSessionRecord_(hash);
      if (!rec || rec.absoluteExpiresAt <= now || rec.idleExpiresAt <= now) {
        var key = getSessionStoreKey_(hash);
        cache.remove(key);
        props.deleteProperty(key);
      } else {
        kept.push(hash);
      }
    }
    return kept;
  }

  function login(payload, meta) {
    var props = PropertiesService.getScriptProperties();
    var storedUser = String(props.getProperty(FB_PROP_KEYS.OWNER_USERNAME) || "").trim().toLowerCase();
    var storedSalt = String(props.getProperty(FB_PROP_KEYS.OWNER_SALT) || "");
    var storedHash = String(props.getProperty(FB_PROP_KEYS.OWNER_PASSWORD_HASH) || "");

    if (!storedUser || !storedSalt || !storedHash) {
      return {
        ok: false,
        code: "AUTH_NOT_CONFIGURED",
        error: "Owner account is not configured yet. Run configureOwnerAccount() in Apps Script."
      };
    }

    var ipHash = FBSecurity.hashIp(meta && meta.ip ? meta.ip : "unknown");
    var userLimit = FBSecurity.checkRateLimit(
      "login_user_" + ipHash,
      FB_SESSION_CONFIG.MAX_LOGIN_ATTEMPTS,
      FB_SESSION_CONFIG.LOGIN_LOCKOUT_SECONDS
    );
    if (!userLimit.allowed) {
      return {
        ok: false,
        code: "AUTH_LOCKED",
        error: "Too many login attempts. Please wait 15 minutes before trying again."
      };
    }

    var username = String((payload && payload.username) || "").trim().toLowerCase();
    var password = String((payload && payload.password) || "");

    if (!username || !password || username.length > 80 || password.length > 200) {
      return {
        ok: false,
        code: "AUTH_INVALID_CREDENTIALS",
        error: "Invalid username or password."
      };
    }

    var candidateHash = FBSecurity.hashPassword(password, storedSalt);
    var userMatches = FBSecurity.constantTimeEquals(username, storedUser);
    var passMatches = FBSecurity.constantTimeEquals(candidateHash, storedHash);

    if (!userMatches || !passMatches) {
      FBSecurity.logActivity(username || "unknown", "LOGIN_FAILED", "auth", "owner", {
        reason: "invalid_credentials"
      }, ipHash);
      return {
        ok: false,
        code: "AUTH_INVALID_CREDENTIALS",
        error: "Invalid username or password."
      };
    }

    // Successful login: clear lockout counter and issue new server-side session
    FBSecurity.resetRateLimit("login_user_" + ipHash);

    var pruned = pruneExpiredSessions_(readActiveSessionHashes_());
    writeActiveSessionHashes_(pruned);

    var now = Date.now();
    var ttlSeconds = FB_SESSION_CONFIG.ABSOLUTE_TTL_SECONDS;
    var token = FBSecurity.generateSecureToken();
    var tokenHash = FBSecurity.sha256Hex(token);

    saveSessionRecord_(tokenHash, {
      username: storedUser,
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now + FB_SESSION_CONFIG.IDLE_TTL_SECONDS * 1000,
      absoluteExpiresAt: now + ttlSeconds * 1000,
      ipHash: ipHash
    });

    FBSecurity.logActivity(storedUser, "LOGIN_SUCCESS", "auth", "owner", {
      ttlSeconds: ttlSeconds
    }, ipHash);

    return {
      ok: true,
      data: {
        sessionToken: token,
        ttlSeconds: ttlSeconds,
        expiresAt: FBDatabase.nowKathmandu_(new Date(now + ttlSeconds * 1000)),
        owner: {
          username: storedUser,
          email: props.getProperty(FB_PROP_KEYS.OWNER_EMAIL) || ""
        }
      }
    };
  }

  function validateSession(token) {
    var rawToken = String(token || "").trim();
    if (!rawToken || rawToken.length < 32 || rawToken.length > 256) {
      return null;
    }

    var tokenHash = FBSecurity.sha256Hex(rawToken);
    var record = readSessionRecord_(tokenHash);
    if (!record) return null;

    var now = Date.now();
    if (record.absoluteExpiresAt <= now || record.idleExpiresAt <= now) {
      deleteSessionRecord_(tokenHash);
      return null;
    }

    // Verify owner account still exists
    var currentUser = String(
      PropertiesService.getScriptProperties().getProperty(FB_PROP_KEYS.OWNER_USERNAME) || ""
    ).trim().toLowerCase();
    if (!currentUser || !FBSecurity.constantTimeEquals(record.username, currentUser)) {
      deleteSessionRecord_(tokenHash);
      return null;
    }

    // Sliding idle expiration capped at absolute expiration
    record.lastSeenAt = now;
    record.idleExpiresAt = Math.min(
      now + FB_SESSION_CONFIG.IDLE_TTL_SECONDS * 1000,
      record.absoluteExpiresAt
    );
    saveSessionRecord_(tokenHash, record);

    return {
      tokenHash: tokenHash,
      username: record.username,
      email: PropertiesService.getScriptProperties().getProperty(FB_PROP_KEYS.OWNER_EMAIL) || "",
      expiresAt: FBDatabase.nowKathmandu_(new Date(record.absoluteExpiresAt))
    };
  }

  function logout(payload, meta) {
    var rawToken = String((payload && payload.sessionToken) || "").trim();
    var revoked = false;
    var actor = "owner";

    if (rawToken) {
      var session = validateSession(rawToken);
      if (session) {
        actor = session.username;
        deleteSessionRecord_(session.tokenHash);
        revoked = true;
      } else {
        var tokenHash = FBSecurity.sha256Hex(rawToken);
        deleteSessionRecord_(tokenHash);
      }
    }

    if (revoked) {
      FBSecurity.logActivity(
        actor,
        "LOGOUT",
        "auth",
        "owner",
        {},
        FBSecurity.hashIp(meta && meta.ip ? meta.ip : "unknown")
      );
    }

    return {
      ok: true,
      data: { loggedOut: true }
    };
  }

  function getSessionInfo(session) {
    return {
      ok: true,
      data: {
        authenticated: true,
        owner: {
          username: session.username,
          email: session.email
        },
        expiresAt: session.expiresAt
      }
    };
  }

  function changePassword(session, payload, meta) {
    var currentPassword = String((payload && payload.currentPassword) || "");
    var newPassword = String((payload && payload.newPassword) || "");

    if (newPassword.length < 10 || newPassword.length > 128) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "New password must be between 10 and 128 characters."
      };
    }

    var props = PropertiesService.getScriptProperties();
    var storedSalt = String(props.getProperty(FB_PROP_KEYS.OWNER_SALT) || "");
    var storedHash = String(props.getProperty(FB_PROP_KEYS.OWNER_PASSWORD_HASH) || "");

    var currentHash = FBSecurity.hashPassword(currentPassword, storedSalt);
    if (!FBSecurity.constantTimeEquals(currentHash, storedHash)) {
      return {
        ok: false,
        code: "AUTH_INVALID_CREDENTIALS",
        error: "Current password is incorrect."
      };
    }

    var newSalt = FBSecurity.generateSalt();
    var newHash = FBSecurity.hashPassword(newPassword, newSalt);
    props.setProperty(FB_PROP_KEYS.OWNER_SALT, newSalt);
    props.setProperty(FB_PROP_KEYS.OWNER_PASSWORD_HASH, newHash);

    // Revoke all sessions so owner signs in fresh with new password
    revokeAllSessions_();

    FBSecurity.logActivity(
      session.username,
      "PASSWORD_CHANGED",
      "auth",
      "owner",
      {},
      FBSecurity.hashIp(meta && meta.ip ? meta.ip : "unknown")
    );

    return {
      ok: true,
      data: { passwordChanged: true, reloginRequired: true }
    };
  }

  return {
    login: login,
    validateSession: validateSession,
    logout: logout,
    getSessionInfo: getSessionInfo,
    changePassword: changePassword,
    revokeAllSessions_: revokeAllSessions_
  };
})();
