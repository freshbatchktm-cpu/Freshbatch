/**
 * Fresh Batch — Vercel Same-Origin API Proxy (api/gas.js)
 *
 * Why this proxy exists:
 * - Google Apps Script Web Apps do not support CORS preflight (OPTIONS) or
 *   custom Authorization headers, and always 302-redirect to script.googleusercontent.com.
 * - Routing browser requests through this same-origin /api/gas endpoint:
 *     1. Eliminates CORS and opaque `no-cors` failures completely.
 *     2. Keeps APPS_SCRIPT_URL and FB_PROXY_SECRET strictly server-side.
 *     3. Stores the admin session token in an HttpOnly, Secure, SameSite=Lax cookie
 *        (never exposed to frontend JS or localStorage) and forwards it in the
 *        HTTPS POST body to Apps Script for server-side session validation.
 *
 * Zero external dependencies (uses Node.js 18+/20+ built-in fetch).
 */

"use strict";

const SESSION_COOKIE_NAME = "fb_admin_sid";
const DEFAULT_TTL_SECONDS = 8 * 60 * 60; // 8 hours
const MAX_JSON_BYTES = 128 * 1024; // 128 KB
const MAX_UPLOAD_BYTES = 7 * 1024 * 1024; // 7 MB (base64 of <= 5 MB image)
const UPSTREAM_TIMEOUT_MS = 25000;

const PUBLIC_GET_ACTIONS = new Set(["health", "menu", "bootstrap"]);

const PUBLIC_POST_ACTIONS = new Set([
  "validateCoupon",
  "createOrder",
  "trackOrder",
  "adminLogin",
  "adminLogout",
  "adminSession",
]);

const ADMIN_POST_ACTIONS = new Set([
  "adminDashboard",
  "adminListOrders",
  "adminGetOrder",
  "adminUpdateOrderStatus",
  "adminUpdatePaymentStatus",
  "adminListProducts",
  "adminSaveProduct",
  "adminToggleProduct",
  "adminListCategories",
  "adminSaveCategory",
  "adminListCoupons",
  "adminSaveCoupon",
  "adminToggleCoupon",
  "adminGetSettings",
  "adminSaveSettings",
  "adminListActivity",
  "adminUploadProductImage",
  "adminChangePassword",
]);

function getAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS || "https://freshbatch.com.np,https://www.freshbatch.com.np";
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function parseCookies(cookieHeader) {
  const out = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== "string") return out;
  const parts = cookieHeader.split(";");
  for (let i = 0; i < parts.length; i += 1) {
    const idx = parts[i].indexOf("=");
    if (idx === -1) continue;
    const key = parts[i].slice(0, idx).trim();
    const val = parts[i].slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch (_) {
        out[key] = val;
      }
    }
  }
  return out;
}

function buildSessionCookie(token, maxAgeSeconds, isSecure) {
  const safeToken = encodeURIComponent(String(token || ""));
  const attrs = [
    `${SESSION_COOKIE_NAME}=${safeToken}`,
    "Path=/api/gas",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (isSecure) {
    attrs.push("Secure");
  }
  return attrs.join("; ");
}

function isRequestSecure(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  if (proto === "https") return true;
  if (proto === "http") return false;
  return process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview";
}

function isOriginAllowed(req) {
  const origin = String(req.headers.origin || "").trim().replace(/\/+$/, "");
  const referer = String(req.headers.referer || "").trim();
  const host = String(req.headers.host || "").trim().toLowerCase();

  let candidateOrigin = origin;
  if (!candidateOrigin && referer) {
    try {
      const u = new URL(referer);
      candidateOrigin = u.origin;
    } catch (_) {
      candidateOrigin = "";
    }
  }

  // Allow same-origin requests matching Vercel host (including Vercel preview URLs)
  if (candidateOrigin) {
    try {
      const parsed = new URL(candidateOrigin);
      if (host && parsed.host.toLowerCase() === host) {
        return true;
      }
    } catch (_) {
      return false;
    }
  } else if (host && process.env.ALLOW_LOCAL_DEV === "true" && host.startsWith("localhost")) {
    return true;
  }

  const allowed = getAllowedOrigins();
  if (candidateOrigin && allowed.includes(candidateOrigin)) {
    return true;
  }

  if (process.env.ALLOW_LOCAL_DEV === "true" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(candidateOrigin)) {
    return true;
  }

  return false;
}

async function readRawBody(req, maxBytes) {
  if (req.body !== undefined && req.body !== null) {
    const str = typeof req.body === "string" ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(str, "utf8") > maxBytes) {
      const err = new Error("Request payload is too large.");
      err.statusCode = 413;
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
    return str;
  }

  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error("Request payload is too large.");
        err.statusCode = 413;
        err.code = "PAYLOAD_TOO_LARGE";
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function sendJson(res, statusCode, body, extraHeaders) {
  const headers = Object.assign(
    {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    },
    extraHeaders || {}
  );

  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(body));
}

function validateAppsScriptUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "script.google.com" &&
      parsed.pathname.startsWith("/macros/s/") &&
      parsed.pathname.endsWith("/exec")
    );
  } catch (_) {
    return false;
  }
}

async function callAppsScript(action, payload) {
  const baseUrl = (process.env.APPS_SCRIPT_URL || "").trim();
  if (!validateAppsScriptUrl(baseUrl)) {
    const err = new Error("Server misconfiguration: APPS_SCRIPT_URL is missing or invalid.");
    err.statusCode = 500;
    err.code = "CONFIG_ERROR";
    throw err;
  }

  const proxySecret = (process.env.FB_PROXY_SECRET || "").trim();
  const envelope = {
    action,
    proxySecret,
    payload: payload || {},
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  let response;
  try {
    response = await fetch(baseUrl, {
      method: "POST",
      redirect: "follow",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
        Accept: "application/json",
      },
      body: JSON.stringify(envelope),
      signal: controller.signal,
    });
  } catch (networkErr) {
    clearTimeout(timer);
    const isAbort = networkErr && networkErr.name === "AbortError";
    const err = new Error(
      isAbort
        ? "Backend request timed out. Please try again."
        : "Unable to reach Fresh Batch backend. Please try again."
    );
    err.statusCode = isAbort ? 504 : 502;
    err.code = isAbort ? "UPSTREAM_TIMEOUT" : "UPSTREAM_NETWORK_ERROR";
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (_) {
    const err = new Error(
      "Backend returned a non-JSON response. Verify the Apps Script Web App is deployed with access set to Anyone."
    );
    err.statusCode = 502;
    err.code = "UPSTREAM_INVALID_JSON";
    throw err;
  }

  return { status: response.status, data: parsed };
}

function mapErrorToHttpStatus(result) {
  if (!result || result.ok) return 200;
  switch (result.code) {
    case "VALIDATION_ERROR":
    case "INVALID_REQUEST":
    case "STORE_CLOSED":
    case "COUPON_INVALID":
    case "EMPTY_CART":
      return 400;
    case "AUTH_REQUIRED":
    case "AUTH_INVALID_CREDENTIALS":
    case "AUTH_INVALID_SESSION":
      return 401;
    case "AUTH_LOCKED":
    case "FORBIDDEN":
    case "RATE_LIMITED":
      return 429;
    case "NOT_FOUND":
      return 404;
    case "DUPLICATE_ITEM":
    case "CONFLICT":
      return 409;
    default:
      return 500;
  }
}

async function handleProxyRequest(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  const isSecure = isRequestSecure(req);

  if (method !== "GET" && method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return sendJson(res, 405, {
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      error: "Only GET and POST requests are supported.",
    });
  }

  let action = "";
  let payload = {};

  if (method === "GET") {
    const parsedUrl = new URL(req.url || "/", `https://${req.headers.host || "localhost"}`);
    action = String(parsedUrl.searchParams.get("action") || "bootstrap").trim();

    if (!PUBLIC_GET_ACTIONS.has(action)) {
      return sendJson(res, 400, {
        ok: false,
        code: "INVALID_REQUEST",
        error: "Unsupported GET action.",
      });
    }
  } else {
    // CSRF protection on all state-changing / auth POST endpoints
    if (!isOriginAllowed(req)) {
      return sendJson(res, 403, {
        ok: false,
        code: "FORBIDDEN",
        error: "Cross-origin request blocked.",
      });
    }

    if (String(req.headers["x-fb-request"] || "") !== "1") {
      return sendJson(res, 403, {
        ok: false,
        code: "FORBIDDEN",
        error: "Missing required request verification header.",
      });
    }

    action = String(
      (req.query && req.query.action) ||
        new URL(req.url || "/", `https://${req.headers.host || "localhost"}`).searchParams.get("action") ||
        ""
    ).trim();

    const isKnownPost = PUBLIC_POST_ACTIONS.has(action) || ADMIN_POST_ACTIONS.has(action);
    if (!isKnownPost) {
      return sendJson(res, 400, {
        ok: false,
        code: "INVALID_REQUEST",
        error: "Unsupported POST action.",
      });
    }

    const maxBytes = action === "adminUploadProductImage" ? MAX_UPLOAD_BYTES : MAX_JSON_BYTES;
    let rawBody;
    try {
      rawBody = await readRawBody(req, maxBytes);
    } catch (bodyErr) {
      return sendJson(res, bodyErr.statusCode || 400, {
        ok: false,
        code: bodyErr.code || "INVALID_REQUEST",
        error: bodyErr.message || "Could not read request body.",
      });
    }

    if (rawBody && rawBody.trim()) {
      try {
        const parsedBody = JSON.parse(rawBody);
        if (parsedBody && typeof parsedBody === "object" && !Array.isArray(parsedBody)) {
          payload = parsedBody;
        } else {
          throw new Error("Body must be a JSON object.");
        }
      } catch (_) {
        return sendJson(res, 400, {
          ok: false,
          code: "INVALID_REQUEST",
          error: "Invalid JSON request body.",
        });
      }
    }

    // Strip any browser-supplied sessionToken, proxySecret, or _clientIp; only trust server/cookie values
    delete payload.sessionToken;
    delete payload.proxySecret;
    delete payload._clientIp;

    const forwardedFor = String(req.headers["x-forwarded-for"] || (req.socket && req.socket.remoteAddress) || "");
    const clientIp = forwardedFor.split(",")[0].trim();
    if (clientIp) {
      payload._clientIp = clientIp;
    }

    const cookies = parseCookies(req.headers.cookie || "");
    const cookieToken = cookies[SESSION_COOKIE_NAME] || "";

    if (ADMIN_POST_ACTIONS.has(action)) {
      if (!cookieToken) {
        return sendJson(res, 401, {
          ok: false,
          code: "AUTH_REQUIRED",
          error: "Owner sign-in required.",
        });
      }
      payload.sessionToken = cookieToken;
    } else if (action === "adminLogout" || action === "adminSession") {
      if (cookieToken) {
        payload.sessionToken = cookieToken;
      }
    }
  }

  try {
    const upstream = await callAppsScript(action, payload);
    const result = upstream.data || {
      ok: false,
      code: "UPSTREAM_ERROR",
      error: "Empty response from backend.",
    };

    const extraHeaders = {};
    if (method === "GET" && result.ok && (action === "menu" || action === "bootstrap")) {
      extraHeaders["Cache-Control"] = "public, max-age=15, stale-while-revalidate=30";
    }

    if (action === "adminLogin" && result.ok && result.data && result.data.sessionToken) {
      const ttl = Math.min(
        Math.max(Number(result.data.ttlSeconds) || DEFAULT_TTL_SECONDS, 300),
        86400
      );
      extraHeaders["Set-Cookie"] = buildSessionCookie(result.data.sessionToken, ttl, isSecure);
      // Never expose the raw session token to browser JS
      const sanitizedData = Object.assign({}, result.data);
      delete sanitizedData.sessionToken;
      delete sanitizedData.ttlSeconds;
      result.data = sanitizedData;
    } else if (
      action === "adminLogout" ||
      (result.code === "AUTH_REQUIRED" || result.code === "AUTH_INVALID_SESSION")
    ) {
      extraHeaders["Set-Cookie"] = buildSessionCookie("", 0, isSecure);
    }

    const statusCode = mapErrorToHttpStatus(result);
    return sendJson(res, statusCode, result, extraHeaders);
  } catch (err) {
    return sendJson(res, err.statusCode || 502, {
      ok: false,
      code: err.code || "PROXY_ERROR",
      error: err.message || "Unexpected backend communication error.",
    });
  }
}

module.exports = handleProxyRequest;
module.exports._internals = {
  parseCookies,
  buildSessionCookie,
  isOriginAllowed,
  validateAppsScriptUrl,
  mapErrorToHttpStatus,
  PUBLIC_GET_ACTIONS,
  PUBLIC_POST_ACTIONS,
  ADMIN_POST_ACTIONS,
};
