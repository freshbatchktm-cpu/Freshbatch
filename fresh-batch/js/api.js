/**
 * Fresh Batch — Unified API Client & Shared Utilities (js/api.js)
 *
 * Communicates exclusively with the same-origin Vercel proxy (/api/gas).
 * Never stores admin session tokens in localStorage; relies on HttpOnly cookies.
 */
window.FBApi = (function () {
  "use strict";

  var authExpiredHandler = null;

  function getEndpoint() {
    return (window.FB_CONFIG && window.FB_CONFIG.apiEndpoint) || "/api/gas";
  }

  function escapeHtml(str) {
    return String(str === undefined || str === null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatNpr(amount, symbol) {
    var sym = symbol || (window.FB_CONFIG && window.FB_CONFIG.defaultSettings.currencySymbol) || "NPR";
    var num = Math.round(Number(amount) || 0);
    return sym + " " + num.toLocaleString("en-US");
  }

  function isValidNepalPhone(raw) {
    var digits = String(raw || "").replace(/[\s\-()+]/g, "");
    if (digits.indexOf("977") === 0 && digits.length === 13) {
      digits = digits.slice(3);
    }
    return /^(98|97|96)\d{8}$/.test(digits) || /^0\d{8,9}$/.test(digits);
  }

  function generateIdempotencyKey() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return "ord-" + window.crypto.randomUUID();
    }
    var rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
    return "ord-" + rand;
  }

  function buildWhatsAppInquiryUrl(whatsappNumber, items, totals, note) {
    var cleanNum = String(whatsappNumber || "9779846222765").replace(/[^\d]/g, "");
    var lines = [
      "*WhatsApp Order Inquiry — Fresh Batch*",
      "_(Inquiry via website — awaiting kitchen confirmation)_",
      "",
      "*Items:*",
    ];
    (items || []).forEach(function (entry) {
      lines.push("• " + entry.qty + "× " + entry.name + " (" + formatNpr(entry.price * entry.qty) + ")");
    });
    if (totals) {
      lines.push("");
      lines.push("Estimated Subtotal: *" + formatNpr(totals.subtotal) + "*");
    }
    if (note) {
      lines.push("");
      lines.push("Note: " + note);
    }
    lines.push("");
    lines.push("Please confirm availability and total. Thank you!");
    return "https://wa.me/" + cleanNum + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  function buildSavedOrderFollowUpUrl(whatsappNumber, order) {
    var cleanNum = String(whatsappNumber || "9779846222765").replace(/[^\d]/g, "");
    var lines = [
      "*Saved Website Order — Fresh Batch*",
      "Order ID: *" + order.orderId + "*",
      "Customer: " + order.customerName + " (" + order.customerPhone + ")",
      "Type: " + order.fulfillmentType,
      "Payment: " + order.paymentMethod + " (" + order.paymentStatus + ")",
      "",
      "*Items:*",
    ];
    (order.items || []).forEach(function (it) {
      lines.push("• " + it.qty + "× " + it.name + " (" + formatNpr(it.lineTotal) + ")");
    });
    lines.push("");
    if (order.discountAmount > 0) {
      lines.push("Coupon (" + order.couponCode + "): -" + formatNpr(order.discountAmount));
    }
    lines.push("*Server-Verified Total: " + formatNpr(order.totalAmount) + "*");
    return "https://wa.me/" + cleanNum + "?text=" + encodeURIComponent(lines.join("\n"));
  }

  async function requestJson(url, options) {
    var res;
    try {
      res = await fetch(url, options);
    } catch (netErr) {
      return {
        ok: false,
        status: 0,
        code: "NETWORK_ERROR",
        error: "Could not connect to Fresh Batch servers. Please check your internet connection and try again.",
      };
    }

    var data;
    try {
      data = await res.json();
    } catch (_) {
      return {
        ok: false,
        status: res.status,
        code: "INVALID_RESPONSE",
        error: "Unexpected server response. Please try again in a moment.",
      };
    }

    if (!res.ok && data && data.ok !== false) {
      data.ok = false;
    }

    if (res.status === 401 && (data.code === "AUTH_REQUIRED" || data.code === "AUTH_INVALID_SESSION")) {
      if (typeof authExpiredHandler === "function") {
        authExpiredHandler(data);
      }
    }

    return Object.assign({ status: res.status }, data);
  }

  async function publicGet(action) {
    var url = getEndpoint() + "?action=" + encodeURIComponent(action);
    return requestJson(url, {
      method: "GET",
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
      },
    });
  }

  async function publicPost(action, payload) {
    var url = getEndpoint() + "?action=" + encodeURIComponent(action);
    return requestJson(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-FB-Request": "1",
      },
      body: JSON.stringify(payload || {}),
    });
  }

  async function adminPost(action, payload) {
    var url = getEndpoint() + "?action=" + encodeURIComponent(action);
    return requestJson(url, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-FB-Request": "1",
      },
      body: JSON.stringify(payload || {}),
    });
  }

  function setAuthExpiredHandler(fn) {
    authExpiredHandler = typeof fn === "function" ? fn : null;
  }

  return {
    escapeHtml: escapeHtml,
    formatNpr: formatNpr,
    isValidNepalPhone: isValidNepalPhone,
    generateIdempotencyKey: generateIdempotencyKey,
    buildWhatsAppInquiryUrl: buildWhatsAppInquiryUrl,
    buildSavedOrderFollowUpUrl: buildSavedOrderFollowUpUrl,
    publicGet: publicGet,
    publicPost: publicPost,
    adminPost: adminPost,
    setAuthExpiredHandler: setAuthExpiredHandler,
  };
})();
