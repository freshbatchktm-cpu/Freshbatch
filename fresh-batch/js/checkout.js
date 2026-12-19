/**
 * Fresh Batch — Checkout, Server-Verified Ordering & Order Tracking (js/checkout.js)
 *
 * Guarantees:
 * - Order confirmation is shown ONLY after the backend confirms database saving.
 * - Uses a unique idempotencyKey per checkout attempt to prevent duplicate orders.
 * - Displays authoritative server-recalculated subtotal, delivery charge, coupon
 *   discount, and grand total returned by Apps Script.
 */
window.FBCheckout = (function () {
  "use strict";

  var Api = window.FBApi;
  var idempotencyKey = "";
  var submitting = false;

  function getSettings() {
    return window.FBMenuUI ? window.FBMenuUI.getSettings() : window.FB_CONFIG.defaultSettings;
  }

  function resetIdempotencyKey() {
    idempotencyKey = Api.generateIdempotencyKey();
  }

  function populatePaymentMethods(methods) {
    var select = document.getElementById("co-payment");
    if (!select) return;
    var list = Array.isArray(methods) && methods.length
      ? methods
      : window.FB_CONFIG.defaultSettings.paymentMethods;
    select.innerHTML = list
      .map(function (m) {
        return '<option value="' + Api.escapeHtml(m) + '">' + Api.escapeHtml(m) + '</option>';
      })
      .join("");
  }

  function syncFulfillmentOptions(settings) {
    var deliveryRadio = document.querySelector('input[name="fulfillmentType"][value="Delivery"]');
    var pickupRadio = document.querySelector('input[name="fulfillmentType"][value="Pickup"]');
    var deliveryCard = document.getElementById("choice-delivery-card");
    var pickupCard = document.getElementById("choice-pickup-card");

    if (deliveryRadio && deliveryCard) {
      deliveryRadio.disabled = !settings.deliveryEnabled;
      deliveryCard.classList.toggle("disabled", !settings.deliveryEnabled);
    }
    if (pickupRadio && pickupCard) {
      pickupRadio.disabled = !settings.pickupEnabled;
      pickupCard.classList.toggle("disabled", !settings.pickupEnabled);
    }

    if (deliveryRadio && deliveryRadio.disabled && pickupRadio && !pickupRadio.disabled) {
      pickupRadio.checked = true;
    } else if (pickupRadio && pickupRadio.disabled && deliveryRadio && !deliveryRadio.disabled) {
      deliveryRadio.checked = true;
    }

    updateFulfillmentUI();
  }

  function getSelectedFulfillment() {
    var checked = document.querySelector('input[name="fulfillmentType"]:checked');
    return checked && checked.value === "Pickup" ? "Pickup" : "Delivery";
  }

  function updateFulfillmentUI() {
    var settings = getSettings();
    var type = getSelectedFulfillment();
    var isPickup = type === "Pickup";

    if (window.FBCart) {
      window.FBCart.setFulfillmentType(type);
    }

    var pickupBanner = document.getElementById("pickup-notice-box");
    var addressGroup = document.getElementById("co-address-group");
    var addressInput = document.getElementById("co-address");
    var landmarkLabel = document.getElementById("co-landmark-label");
    var landmarkInput = document.getElementById("co-landmark");
    var deliveryNote = document.getElementById("co-delivery-note");

    if (pickupBanner) {
      pickupBanner.hidden = !isPickup;
      pickupBanner.innerHTML =
        "<strong>Self-Pickup Notice:</strong> " + Api.escapeHtml(settings.pickupPolicy);
    }

    if (addressGroup && addressInput) {
      addressGroup.hidden = isPickup;
      addressInput.required = !isPickup;
    }
    if (landmarkLabel && landmarkInput) {
      landmarkLabel.textContent = isPickup
        ? "Preferred Pickup Time / Note (optional)"
        : "Nearest Landmark (Baneshwor / Kathmandu)";
      landmarkInput.placeholder = isPickup
        ? "e.g. Picking up in 20 minutes"
        : "e.g. Near Eyeplex Mall, Mid Baneshwor";
    }
    if (deliveryNote) {
      deliveryNote.textContent = isPickup
        ? "Self-Pickup: NPR 0 delivery fee."
        : settings.deliveryCharge > 0
          ? "Delivery fee: " + Api.formatNpr(settings.deliveryCharge, settings.currencySymbol) + " (free above " + Api.formatNpr(settings.freeDeliveryMin, settings.currencySymbol) + ")."
          : settings.deliveryPolicy;
    }

    renderSummary();
  }

  function renderSummary() {
    var settings = getSettings();
    var totals = window.FBCart ? window.FBCart.getTotals() : { items: [], subtotal: 0, deliveryCharge: 0, discountAmount: 0, total: 0, couponCode: "" };
    var esc = Api.escapeHtml;

    var itemsEl = document.getElementById("co-items-summary");
    if (itemsEl) {
      itemsEl.innerHTML = totals.items.length
        ? totals.items
            .map(function (item) {
              return (
                '<div class="co-item-line">' +
                  '<span>' + item.qty + '× ' + esc(item.name) + '</span>' +
                  '<strong>' + esc(Api.formatNpr(item.lineTotal, settings.currencySymbol)) + '</strong>' +
                '</div>'
              );
            })
            .join("")
        : '<div class="muted-small">Your cart is empty.</div>';
    }

    var elSub = document.getElementById("co-subtotal");
    var elDel = document.getElementById("co-delivery");
    var elDiscRow = document.getElementById("co-discount-row");
    var elDiscLabel = document.getElementById("co-discount-label");
    var elDiscVal = document.getElementById("co-discount");
    var elTotal = document.getElementById("co-total");
    var coCouponInput = document.getElementById("co-coupon-input");
    var coCouponStatus = document.getElementById("co-coupon-status");

    if (elSub) elSub.textContent = Api.formatNpr(totals.subtotal, settings.currencySymbol);
    if (elDel) {
      elDel.textContent =
        totals.deliveryCharge > 0
          ? Api.formatNpr(totals.deliveryCharge, settings.currencySymbol)
          : "NPR 0 (Ride fare applies on delivery)";
    }
    if (elDiscRow && elDiscVal) {
      elDiscRow.hidden = totals.discountAmount <= 0;
      if (elDiscLabel) elDiscLabel.textContent = "Discount (" + totals.couponCode + ")";
      elDiscVal.textContent = "- " + Api.formatNpr(totals.discountAmount, settings.currencySymbol);
    }
    if (elTotal) elTotal.textContent = Api.formatNpr(totals.total, settings.currencySymbol);

    var activeCoupon = window.FBCart ? window.FBCart.getCoupon() : null;
    if (coCouponInput && activeCoupon && activeCoupon.code && document.activeElement !== coCouponInput) {
      coCouponInput.value = activeCoupon.code;
    }
    if (coCouponStatus && activeCoupon && activeCoupon.discountAmount > 0) {
      coCouponStatus.textContent =
        "Coupon " + activeCoupon.code + " applied (-" + Api.formatNpr(activeCoupon.discountAmount, settings.currencySymbol) + ")";
      coCouponStatus.className = "coupon-feedback success";
    }
  }

  function openModal() {
    var settings = getSettings();
    var totals = window.FBCart ? window.FBCart.getTotals() : { count: 0 };
    if (totals.count === 0) {
      window.FBMain.showToast("Add at least one item before checking out.");
      return;
    }

    if (!idempotencyKey) resetIdempotencyKey();

    var form = document.getElementById("checkout-form");
    var successView = document.getElementById("checkout-success-view");
    var errBox = document.getElementById("co-error");
    var modal = document.getElementById("checkout-modal");

    if (form) form.hidden = false;
    if (successView) successView.hidden = true;
    if (errBox) errBox.hidden = true;

    populatePaymentMethods(settings.paymentMethods);
    syncFulfillmentOptions(settings);
    renderSummary();

    if (modal) modal.hidden = false;
  }

  function closeModal() {
    var modal = document.getElementById("checkout-modal");
    if (modal) modal.hidden = true;
  }

  function showFieldError(msg) {
    var errBox = document.getElementById("co-error");
    if (!errBox) return;
    errBox.textContent = msg;
    errBox.hidden = false;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;

    var errBox = document.getElementById("co-error");
    if (errBox) errBox.hidden = true;

    var totals = window.FBCart ? window.FBCart.getTotals() : { items: [] };
    if (!totals.items || totals.items.length === 0) {
      showFieldError("Your cart is empty.");
      return;
    }

    var fulfillmentType = getSelectedFulfillment();
    var customerName = (document.getElementById("co-name").value || "").trim();
    var customerPhone = (document.getElementById("co-phone").value || "").trim();
    var customerEmail = (document.getElementById("co-email").value || "").trim();
    var deliveryAddress = (document.getElementById("co-address").value || "").trim();
    var landmark = (document.getElementById("co-landmark").value || "").trim();
    var paymentMethod = document.getElementById("co-payment").value || "Cash on Delivery";
    var spiceLevel = document.getElementById("co-spice").value || "Regular";
    var orderNotes = (document.getElementById("co-notes").value || "").trim();
    var couponCode = (document.getElementById("co-coupon-input").value || "").trim().toUpperCase();

    if (customerName.length < 2) {
      showFieldError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!Api.isValidNepalPhone(customerPhone)) {
      showFieldError("Please enter a valid 10-digit Nepal mobile number (e.g. 9846222765).");
      return;
    }
    if (customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(customerEmail)) {
      showFieldError("Please enter a valid email address or leave the email field blank.");
      return;
    }
    if (fulfillmentType === "Delivery" && deliveryAddress.length < 3 && landmark.length < 3) {
      showFieldError("Please enter your delivery address or nearest landmark.");
      return;
    }

    if (!idempotencyKey) resetIdempotencyKey();

    var submitBtn = document.getElementById("co-submit-btn");
    submitting = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Saving Order to Kitchen...";
    }

    var res = await Api.publicPost("createOrder", {
      idempotencyKey: idempotencyKey,
      customerName: customerName,
      customerPhone: customerPhone,
      customerEmail: customerEmail,
      fulfillmentType: fulfillmentType,
      deliveryAddress: deliveryAddress,
      landmark: landmark,
      paymentMethod: paymentMethod,
      spiceLevel: spiceLevel,
      orderNotes: orderNotes,
      couponCode: couponCode,
      items: totals.items.map(function (it) {
        return { productId: it.productId, qty: it.qty };
      }),
    });

    submitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Place Order";
    }

    // Strict requirement: Show order confirmation ONLY after successful database save
    if (!res || !res.ok || !res.data || !res.data.orderId) {
      showFieldError(
        (res && res.error) ||
          "We could not save your order to the database. Please try again or message us on WhatsApp."
      );
      return;
    }

    var saved = res.data;
    var settings = getSettings();
    var esc = Api.escapeHtml;

    document.getElementById("confirmed-order-id").textContent = saved.orderId;
    document.getElementById("confirmed-message").textContent = saved.duplicatePrevented
      ? "Your order was already received safely (duplicate prevented). Review your verified summary below."
      : "Your order has been saved to our Fresh Batch kitchen! Keep your Order ID to track status anytime.";

    var itemsHtml = (saved.items || [])
      .map(function (it) {
        return (
          '<div class="co-item-line">' +
            '<span>' + it.qty + '× ' + esc(it.name) + ' (' + esc(Api.formatNpr(it.unitPrice, settings.currencySymbol)) + ')</span>' +
            '<strong>' + esc(Api.formatNpr(it.lineTotal, settings.currencySymbol)) + '</strong>' +
          '</div>'
        );
      })
      .join("");

    document.getElementById("confirmed-summary").innerHTML =
      '<div class="confirmed-meta">' +
        '<div><strong>Status:</strong> ' + esc(saved.orderStatus) + ' · <strong>Payment:</strong> ' + esc(saved.paymentMethod) + ' (' + esc(saved.paymentStatus) + ')</div>' +
        '<div><strong>Type:</strong> ' + esc(saved.fulfillmentType) + (saved.deliveryAddress ? ' · ' + esc(saved.deliveryAddress) : '') + '</div>' +
        '<div><strong>Placed:</strong> ' + esc(saved.createdAt) + '</div>' +
      '</div>' +
      '<div class="confirmed-items">' + itemsHtml + '</div>' +
      '<div class="confirmed-totals">' +
        '<div><span>Subtotal</span><strong>' + esc(Api.formatNpr(saved.subtotal, settings.currencySymbol)) + '</strong></div>' +
        '<div><span>Delivery</span><strong>' + esc(Api.formatNpr(saved.deliveryCharge, settings.currencySymbol)) + '</strong></div>' +
        (saved.discountAmount > 0
          ? '<div class="discount-line"><span>Coupon (' + esc(saved.couponCode) + ')</span><strong>- ' + esc(Api.formatNpr(saved.discountAmount, settings.currencySymbol)) + '</strong></div>'
          : '') +
        '<div class="grand-total"><span>Grand Total</span><strong>' + esc(Api.formatNpr(saved.totalAmount, settings.currencySymbol)) + '</strong></div>' +
      '</div>';

    var waFollowUp = document.getElementById("confirmed-wa-link");
    if (waFollowUp) {
      waFollowUp.href = Api.buildSavedOrderFollowUpUrl(settings.whatsappNumber, saved);
    }

    var trackBtn = document.getElementById("confirmed-track-btn");
    if (trackBtn) {
      trackBtn.dataset.orderId = saved.orderId;
      trackBtn.dataset.phone = saved.customerPhone;
    }

    window.FBCart.clearCart();
    resetIdempotencyKey();

    document.getElementById("checkout-form").hidden = true;
    document.getElementById("checkout-success-view").hidden = false;
  }

  /* -------------------- Order Tracking Modal -------------------- */

  function openTrackModal(prefillOrderId, prefillPhone) {
    var modal = document.getElementById("track-order-modal");
    var idInput = document.getElementById("track-order-id");
    var phoneInput = document.getElementById("track-phone");
    var resultBox = document.getElementById("track-result");
    var errBox = document.getElementById("track-error");

    if (errBox) errBox.hidden = true;
    if (resultBox && !prefillOrderId) {
      resultBox.hidden = true;
      resultBox.innerHTML = "";
    }
    if (idInput && prefillOrderId) idInput.value = prefillOrderId;
    if (phoneInput && prefillPhone) phoneInput.value = prefillPhone;
    if (modal) modal.hidden = false;

    if (prefillOrderId && prefillPhone) {
      handleTrackSubmit(new Event("submit"));
    }
  }

  function closeTrackModal() {
    var modal = document.getElementById("track-order-modal");
    if (modal) modal.hidden = true;
  }

  async function handleTrackSubmit(e) {
    e.preventDefault();
    var idInput = document.getElementById("track-order-id");
    var phoneInput = document.getElementById("track-phone");
    var errBox = document.getElementById("track-error");
    var resultBox = document.getElementById("track-result");
    var submitBtn = document.getElementById("track-submit-btn");

    var orderId = (idInput.value || "").trim().toUpperCase();
    var phone = (phoneInput.value || "").trim();

    if (errBox) errBox.hidden = true;
    if (!orderId || !Api.isValidNepalPhone(phone)) {
      if (errBox) {
        errBox.textContent = "Please enter both your Order ID (e.g. FB-20261217-4821) and the 10-digit phone number used on the order.";
        errBox.hidden = false;
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Checking...";
    }

    var res = await Api.publicPost("trackOrder", { orderId: orderId, phone: phone });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Track Order";
    }

    if (!res || !res.ok || !res.data) {
      if (errBox) {
        errBox.textContent = (res && res.error) || "Order not found.";
        errBox.hidden = false;
      }
      if (resultBox) resultBox.hidden = true;
      return;
    }

    var d = res.data;
    var esc = Api.escapeHtml;
    var statuses = ["New", "Confirmed", "Preparing", "Ready", "Out for Delivery", "Completed"];
    var isCancelled = d.orderStatus === "Cancelled";
    var activeIdx = statuses.indexOf(d.orderStatus);

    var stepsHtml = isCancelled
      ? '<div class="track-cancelled-pill">Order Cancelled</div>'
      : '<div class="track-timeline">' +
          statuses
            .map(function (st, idx) {
              var cls = idx < activeIdx ? "done" : idx === activeIdx ? "current" : "";
              return '<div class="track-step ' + cls + '"><span>' + esc(st) + '</span></div>';
            })
            .join("") +
        '</div>';

    var itemsHtml = (d.items || [])
      .map(function (it) {
        return (
          '<div class="co-item-line">' +
            '<span>' + it.qty + '× ' + esc(it.name) + '</span>' +
            '<strong>' + esc(Api.formatNpr(it.lineTotal)) + '</strong>' +
          '</div>'
        );
      })
      .join("");

    resultBox.innerHTML =
      '<div class="track-card">' +
        '<div class="track-card-head">' +
          '<div><strong>' + esc(d.orderId) + '</strong><small>' + esc(d.createdAt) + '</small></div>' +
          '<span class="status-pill ' + (isCancelled ? "status-cancelled" : "status-active") + '">' + esc(d.orderStatus) + '</span>' +
        '</div>' +
        stepsHtml +
        '<div class="track-meta">' +
          '<span><strong>Fulfillment:</strong> ' + esc(d.fulfillmentType) + '</span>' +
          '<span><strong>Payment:</strong> ' + esc(d.paymentMethod) + ' (' + esc(d.paymentStatus) + ')</span>' +
        '</div>' +
        '<div class="track-items">' + itemsHtml + '</div>' +
        '<div class="track-total">' +
          '<span>Total Amount' + (d.discountAmount > 0 ? ' (Coupon ' + esc(d.couponCode) + ': -' + esc(Api.formatNpr(d.discountAmount)) + ')' : '') + '</span>' +
          '<strong>' + esc(Api.formatNpr(d.totalAmount)) + '</strong>' +
        '</div>' +
      '</div>';
    resultBox.hidden = false;
  }

  function init() {
    resetIdempotencyKey();
    populatePaymentMethods(getSettings().paymentMethods);

    document.querySelectorAll('input[name="fulfillmentType"]').forEach(function (radio) {
      radio.addEventListener("change", updateFulfillmentUI);
    });

    var form = document.getElementById("checkout-form");
    if (form) form.addEventListener("submit", handleSubmit);

    var closeBtn = document.getElementById("close-checkout-btn");
    var doneBtn = document.getElementById("done-order-btn");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (doneBtn) doneBtn.addEventListener("click", closeModal);

    var coApplyBtn = document.getElementById("co-apply-coupon-btn");
    var coCouponInput = document.getElementById("co-coupon-input");
    var coRemoveBtn = document.getElementById("co-remove-coupon-btn");
    if (coApplyBtn && coCouponInput && window.FBCart) {
      coApplyBtn.addEventListener("click", function () {
        window.FBCart.applyCouponFromInput(coCouponInput.value, document.getElementById("co-coupon-status"));
      });
    }
    if (coRemoveBtn && window.FBCart) {
      coRemoveBtn.addEventListener("click", function () {
        window.FBCart.clearCoupon();
        if (coCouponInput) coCouponInput.value = "";
        var s = document.getElementById("co-coupon-status");
        if (s) {
          s.textContent = "Coupon removed.";
          s.className = "coupon-feedback";
        }
      });
    }

    var confirmedTrackBtn = document.getElementById("confirmed-track-btn");
    if (confirmedTrackBtn) {
      confirmedTrackBtn.addEventListener("click", function () {
        var oid = confirmedTrackBtn.dataset.orderId;
        var ph = confirmedTrackBtn.dataset.phone;
        closeModal();
        openTrackModal(oid, ph);
      });
    }

    // Track order triggers
    ["open-track-btn", "mobile-track-btn", "footer-track-btn"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener("click", function () {
          openTrackModal("", "");
        });
      }
    });

    var closeTrackBtn = document.getElementById("close-track-btn");
    if (closeTrackBtn) closeTrackBtn.addEventListener("click", closeTrackModal);

    var trackForm = document.getElementById("track-order-form");
    if (trackForm) trackForm.addEventListener("submit", handleTrackSubmit);
  }

  return {
    init: init,
    openModal: openModal,
    closeModal: closeModal,
    openTrackModal: openTrackModal,
    renderSummary: renderSummary,
    resetIdempotencyKey: resetIdempotencyKey,
    onSettingsUpdated: function (settings) {
      populatePaymentMethods(settings.paymentMethods);
      syncFulfillmentOptions(settings);
    },
  };
})();
