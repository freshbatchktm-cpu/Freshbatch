/**
 * Fresh Batch — Main API Router (Code.gs)
 *
 * Entry points:
 * - doGet(e): Read-only public endpoints (`health`, `menu`, `bootstrap`).
 * - doPost(e): Unified JSON envelope for all mutations, auth, checkout, and admin APIs.
 *   Supports both Vercel proxy envelope `{ action, proxySecret, payload }` (recommended)
 *   and direct `text/plain;charset=utf-8` JSON requests for testing.
 */

var FB_PUBLIC_ACTIONS = {
  health: true,
  menu: true,
  bootstrap: true,
  validateCoupon: true,
  createOrder: true,
  trackOrder: true,
  adminLogin: true,
  adminLogout: true,
  adminSession: true
};

var FB_ADMIN_ACTIONS = {
  adminDashboard: true,
  adminListOrders: true,
  adminGetOrder: true,
  adminUpdateOrderStatus: true,
  adminUpdatePaymentStatus: true,
  adminListProducts: true,
  adminSaveProduct: true,
  adminToggleProduct: true,
  adminListCategories: true,
  adminSaveCategory: true,
  adminListCoupons: true,
  adminSaveCoupon: true,
  adminToggleCoupon: true,
  adminGetSettings: true,
  adminSaveSettings: true,
  adminListActivity: true,
  adminUploadProductImage: true,
  adminChangePassword: true
};

function fbJsonResponse_(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function fbExtractRequestMeta_(e) {
  var param = (e && e.parameter) || {};
  var ip =
    param.clientIp ||
    (e && e.headers && (e.headers["x-forwarded-for"] || e.headers["X-Forwarded-For"])) ||
    "unknown";
  return {
    ip: String(ip).split(",")[0].trim(),
    userAgent: String(param.userAgent || "").slice(0, 160)
  };
}

function fbDispatchAction_(action, payload, meta) {
  var cleanAction = String(action || "").trim();
  if (!cleanAction) {
    return { ok: false, code: "INVALID_REQUEST", error: "Action is required." };
  }

  if (!FB_PUBLIC_ACTIONS[cleanAction] && !FB_ADMIN_ACTIONS[cleanAction]) {
    return { ok: false, code: "INVALID_REQUEST", error: "Unknown API action: " + cleanAction };
  }

  try {
    // 1. Public endpoints
    if (cleanAction === "health") {
      return { ok: true, data: verifyDatabaseHealth() };
    }
    if (cleanAction === "menu" || cleanAction === "bootstrap") {
      return FBMenu.getPublicMenu();
    }
    if (cleanAction === "validateCoupon") {
      return FBCoupons.validateCouponPublic(payload);
    }
    if (cleanAction === "createOrder") {
      return FBOrders.createOrder(payload, meta);
    }
    if (cleanAction === "trackOrder") {
      return FBOrders.trackOrderPublic(payload);
    }
    if (cleanAction === "adminLogin") {
      return FBAuth.login(payload, meta);
    }
    if (cleanAction === "adminLogout") {
      return FBAuth.logout(payload, meta);
    }
    if (cleanAction === "adminSession") {
      var checkedSession = FBAuth.validateSession(payload && payload.sessionToken);
      if (!checkedSession) {
        return { ok: false, code: "AUTH_INVALID_SESSION", error: "Session expired. Please sign in again." };
      }
      return FBAuth.getSessionInfo(checkedSession);
    }

    // 2. Strictly authenticated Owner Admin endpoints
    var session = FBAuth.validateSession(payload && payload.sessionToken);
    if (!session) {
      return {
        ok: false,
        code: "AUTH_REQUIRED",
        error: "Authentication required. Please sign in to the Fresh Batch Admin Dashboard."
      };
    }

    switch (cleanAction) {
      case "adminDashboard":
        return FBOrders.adminDashboardStats();
      case "adminListOrders":
        return FBOrders.adminListOrders(payload);
      case "adminGetOrder":
        return FBOrders.adminGetOrder(payload);
      case "adminUpdateOrderStatus":
        return FBOrders.adminUpdateOrderStatus(session, payload);
      case "adminUpdatePaymentStatus":
        return FBPayments.adminUpdatePaymentStatus(session, payload);
      case "adminListProducts":
        return FBMenu.adminListProducts();
      case "adminSaveProduct":
        return FBMenu.adminSaveProduct(session, payload);
      case "adminToggleProduct":
        return FBMenu.adminToggleProduct(session, payload);
      case "adminListCategories":
        return FBMenu.adminListCategories();
      case "adminSaveCategory":
        return FBMenu.adminSaveCategory(session, payload);
      case "adminListCoupons":
        return FBCoupons.adminListCoupons();
      case "adminSaveCoupon":
        return FBCoupons.adminSaveCoupon(session, payload);
      case "adminToggleCoupon":
        return FBCoupons.adminToggleCoupon(session, payload);
      case "adminGetSettings":
        return FBMenu.adminGetSettings();
      case "adminSaveSettings":
        return FBMenu.adminSaveSettings(session, payload);
      case "adminListActivity":
        return FBMenu.adminListActivity(payload);
      case "adminUploadProductImage":
        return FBUpload.adminUploadProductImage(session, payload);
      case "adminChangePassword":
        return FBAuth.changePassword(session, payload, meta);
      default:
        return { ok: false, code: "INVALID_REQUEST", error: "Unhandled action." };
    }
  } catch (err) {
    return {
      ok: false,
      code: "SERVER_ERROR",
      error: "Server error while processing request: " + String(err && err.message ? err.message : err)
    };
  }
}

function doGet(e) {
  try {
    var action = String((e && e.parameter && e.parameter.action) || "bootstrap").trim();
    if (action !== "health" && action !== "menu" && action !== "bootstrap") {
      return fbJsonResponse_({
        ok: false,
        code: "INVALID_REQUEST",
        error: "GET supports only health, menu, or bootstrap actions.",
        timestamp: FBDatabase.nowKathmandu_()
      });
    }

    var res = fbDispatchAction_(action, {}, fbExtractRequestMeta_(e));
    res.timestamp = FBDatabase.nowKathmandu_();
    return fbJsonResponse_(res);
  } catch (err) {
    return fbJsonResponse_({
      ok: false,
      code: "SERVER_ERROR",
      error: String(err),
      timestamp: FBDatabase.nowKathmandu_()
    });
  }
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) || "{}";
    if (rawBody.length > 8 * 1024 * 1024) {
      return fbJsonResponse_({
        ok: false,
        code: "PAYLOAD_TOO_LARGE",
        error: "Request exceeds maximum size.",
        timestamp: FBDatabase.nowKathmandu_()
      });
    }

    var body;
    try {
      body = JSON.parse(rawBody);
    } catch (_) {
      return fbJsonResponse_({
        ok: false,
        code: "INVALID_REQUEST",
        error: "Invalid JSON payload.",
        timestamp: FBDatabase.nowKathmandu_()
      });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return fbJsonResponse_({
        ok: false,
        code: "INVALID_REQUEST",
        error: "JSON body must be an object.",
        timestamp: FBDatabase.nowKathmandu_()
      });
    }

    var action = String(body.action || (e && e.parameter && e.parameter.action) || "").trim();
    var proxySecret = String(body.proxySecret || "").trim();
    var secretCheck = FBSecurity.verifyProxySecret(proxySecret);

    // Allow `health` check even without secret if needed; enforce strictly for everything else once configured
    if (action !== "health" && !secretCheck.ok) {
      return fbJsonResponse_({
        ok: false,
        code: "FORBIDDEN",
        error: "Unauthorized API client.",
        timestamp: FBDatabase.nowKathmandu_()
      });
    }

    var payload = (body.payload && typeof body.payload === "object" && !Array.isArray(body.payload))
      ? body.payload
      : body;

    var meta = fbExtractRequestMeta_(e);
    if (payload && payload._clientIp) {
      meta.ip = String(payload._clientIp).slice(0, 64);
    }

    var result = fbDispatchAction_(action, payload, meta);
    result.timestamp = FBDatabase.nowKathmandu_();
    return fbJsonResponse_(result);
  } catch (err) {
    return fbJsonResponse_({
      ok: false,
      code: "SERVER_ERROR",
      error: String(err),
      timestamp: FBDatabase.nowKathmandu_()
    });
  }
}
