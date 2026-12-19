/**
 * Fresh Batch — Shopping Cart, Coupon Validation & WhatsApp Inquiry (js/cart.js)
 *
 * Persists ONLY product IDs and quantities locally; live prices always refresh
 * from the catalog, and coupon discounts are always validated on the backend.
 */
window.FBCart = (function () {
  "use strict";

  var CART_STORAGE_KEY = "fb_cart_items_v2";
  var COUPON_STORAGE_KEY = "fb_cart_coupon_v2";
  var Api = window.FBApi;

  var state = {
    items: [], // [{ productId, qty }]
    coupon: null, // { code, description, discountAmount }
    fulfillmentType: "Delivery",
    drawerOpen: false,
  };

  function loadFromStorage() {
    try {
      var savedItems = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]");
      if (Array.isArray(savedItems)) {
        state.items = savedItems
          .filter(function (entry) {
            return entry && entry.productId && Number(entry.qty) > 0;
          })
          .map(function (entry) {
            return {
              productId: String(entry.productId).trim(),
              qty: Math.min(50, Math.max(1, Math.floor(Number(entry.qty)))),
            };
          });
      }
      var savedCoupon = JSON.parse(localStorage.getItem(COUPON_STORAGE_KEY) || "null");
      if (savedCoupon && savedCoupon.code) {
        state.coupon = { code: String(savedCoupon.code), description: "", discountAmount: 0 };
      }
    } catch (_) {
      state.items = [];
      state.coupon = null;
    }
  }

  function saveToStorage() {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.items));
      if (state.coupon && state.coupon.code) {
        localStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify({ code: state.coupon.code }));
      } else {
        localStorage.removeItem(COUPON_STORAGE_KEY);
      }
    } catch (_) {
      // Ignore storage errors in private browsing
    }
  }

  function getSettings() {
    return window.FBMenuUI ? window.FBMenuUI.getSettings() : window.FB_CONFIG.defaultSettings;
  }

  function getDetailedItems() {
    var detailed = [];
    for (var i = 0; i < state.items.length; i++) {
      var entry = state.items[i];
      var product = window.FBMenuUI ? window.FBMenuUI.findProductById(entry.productId) : null;
      if (!product || !product.available) continue;
      detailed.push({
        productId: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        isVeg: Boolean(product.isVeg),
        qty: entry.qty,
        lineTotal: (Number(product.price) || 0) * entry.qty,
      });
    }
    return detailed;
  }

  function getTotals() {
    var settings = getSettings();
    var detailed = getDetailedItems();
    var subtotal = detailed.reduce(function (sum, item) {
      return sum + item.lineTotal;
    }, 0);

    var deliveryCharge = 0;
    if (state.fulfillmentType === "Delivery" && subtotal > 0) {
      var freeMin = Math.max(0, Number(settings.freeDeliveryMin) || 0);
      if (freeMin > 0 && subtotal >= freeMin) {
        deliveryCharge = 0;
      } else {
        deliveryCharge = Math.max(0, Number(settings.deliveryCharge) || 0);
      }
    }

    var discountAmount = state.coupon
      ? Math.min(subtotal, Math.max(0, Number(state.coupon.discountAmount) || 0))
      : 0;

    var total = Math.max(0, subtotal + deliveryCharge - discountAmount);
    var count = detailed.reduce(function (sum, item) {
      return sum + item.qty;
    }, 0);

    return {
      items: detailed,
      count: count,
      subtotal: subtotal,
      deliveryCharge: deliveryCharge,
      discountAmount: discountAmount,
      total: total,
      couponCode: state.coupon ? state.coupon.code : "",
    };
  }

  function getItemQty(productId) {
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].productId === productId) return state.items[i].qty;
    }
    return 0;
  }

  function updateItem(productId, delta) {
    var product = window.FBMenuUI ? window.FBMenuUI.findProductById(productId) : null;
    if (delta > 0 && (!product || !product.available)) return;

    var settings = getSettings();
    if (delta > 0 && (!settings.storeOpen || !settings.onlineOrderingEnabled)) {
      window.FBMain.showToast(settings.closedMessage || "Online ordering is currently closed.");
      return;
    }

    var found = null;
    for (var i = 0; i < state.items.length; i++) {
      if (state.items[i].productId === productId) {
        found = state.items[i];
        break;
      }
    }

    if (!found && delta > 0) {
      state.items.push({ productId: productId, qty: 1 });
      window.FBMain.showToast((product ? product.name : "Item") + " added to cart");
    } else if (found) {
      found.qty = Math.min(50, found.qty + delta);
      if (found.qty <= 0) {
        state.items = state.items.filter(function (c) {
          return c.productId !== productId;
        });
      }
    }

    if (window.FBCheckout) window.FBCheckout.resetIdempotencyKey();
    saveToStorage();
    renderCartUI();
    if (window.FBMenuUI) window.FBMenuUI.renderAll();
    if (window.FBCheckout) window.FBCheckout.renderSummary();

    // Re-validate applied coupon against updated cart if subtotal changed
    if (state.coupon && state.items.length > 0) {
      revalidateCouponSilent();
    } else if (state.items.length === 0 && state.coupon) {
      state.coupon = null;
      saveToStorage();
      renderCartUI();
      if (window.FBCheckout) window.FBCheckout.renderSummary();
    }
  }

  function clearCart() {
    state.items = [];
    state.coupon = null;
    saveToStorage();
    renderCartUI();
    if (window.FBMenuUI) window.FBMenuUI.renderAll();
    if (window.FBCheckout) window.FBCheckout.renderSummary();
  }

  function setCoupon(code, discountAmount, description) {
    state.coupon = {
      code: String(code || "").trim().toUpperCase(),
      discountAmount: Number(discountAmount) || 0,
      description: String(description || ""),
    };
    saveToStorage();
    renderCartUI();
    if (window.FBCheckout) window.FBCheckout.renderSummary();
  }

  function clearCoupon() {
    state.coupon = null;
    saveToStorage();
    renderCartUI();
    if (window.FBCheckout) window.FBCheckout.renderSummary();
  }

  async function applyCouponFromInput(codeRaw, feedbackEl) {
    var code = String(codeRaw || "").trim().toUpperCase();
    if (!code) {
      if (feedbackEl) {
        feedbackEl.textContent = "Please enter a coupon code.";
        feedbackEl.className = "coupon-feedback error";
      }
      return false;
    }

    var totals = getTotals();
    if (totals.subtotal <= 0) {
      if (feedbackEl) {
        feedbackEl.textContent = "Add items to your cart before applying a coupon.";
        feedbackEl.className = "coupon-feedback error";
      }
      return false;
    }

    if (feedbackEl) {
      feedbackEl.textContent = "Checking coupon...";
      feedbackEl.className = "coupon-feedback";
    }

    var res = await Api.publicPost("validateCoupon", {
      code: code,
      items: totals.items.map(function (it) {
        return { productId: it.productId, qty: it.qty };
      }),
    });

    if (!res.ok) {
      if (feedbackEl) {
        feedbackEl.textContent = res.error || "Coupon could not be applied.";
        feedbackEl.className = "coupon-feedback error";
      }
      return false;
    }

    setCoupon(res.data.code, res.data.discountAmount, res.data.description);
    if (feedbackEl) {
      feedbackEl.textContent =
        "Applied " + res.data.code + " (-" + Api.formatNpr(res.data.discountAmount) + ")";
      feedbackEl.className = "coupon-feedback success";
    }
    window.FBMain.showToast("Coupon " + res.data.code + " applied!");
    return true;
  }

  async function revalidateCouponSilent() {
    if (!state.coupon || !state.coupon.code) return;
    var totals = getTotals();
    if (totals.subtotal <= 0) return;

    var res = await Api.publicPost("validateCoupon", {
      code: state.coupon.code,
      items: totals.items.map(function (it) {
        return { productId: it.productId, qty: it.qty };
      }),
    });

    if (res && res.ok && res.data) {
      state.coupon.discountAmount = res.data.discountAmount;
    } else {
      state.coupon = null;
    }
    saveToStorage();
    renderCartUI();
    if (window.FBCheckout) window.FBCheckout.renderSummary();
  }

  function openDrawer() {
    var backdrop = document.getElementById("drawer-backdrop");
    var drawer = document.getElementById("cart-drawer");
    if (!backdrop || !drawer) return;
    state.drawerOpen = true;
    backdrop.hidden = false;
    drawer.classList.add("open");
    drawer.setAttribute("aria-hidden", "false");
    renderCartUI();
  }

  function closeDrawer() {
    var backdrop = document.getElementById("drawer-backdrop");
    var drawer = document.getElementById("cart-drawer");
    if (!backdrop || !drawer) return;
    state.drawerOpen = false;
    backdrop.hidden = true;
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
  }

  function renderCartUI() {
    var esc = Api.escapeHtml;
    var settings = getSettings();
    var totals = getTotals();

    // Header cart count badge
    var badge = document.getElementById("header-cart-count");
    if (badge) badge.textContent = String(totals.count);

    // Mobile sticky bottom bar
    var stickyBar = document.getElementById("sticky-cart-bar");
    var stickySummary = document.getElementById("sticky-cart-summary");
    if (stickyBar && stickySummary) {
      if (totals.count > 0) {
        stickyBar.hidden = false;
        document.body.classList.add("has-sticky-cart");
        stickySummary.textContent =
          totals.count + (totals.count === 1 ? " item · " : " items · ") + Api.formatNpr(totals.total, settings.currencySymbol);
      } else {
        stickyBar.hidden = true;
        document.body.classList.remove("has-sticky-cart");
      }
    }

    // Cart items list inside drawer
    var container = document.getElementById("cart-items-container");
    if (container) {
      if (totals.items.length === 0) {
        container.innerHTML =
          '<div class="cart-empty">' +
            '<p><strong>Your cart is empty</strong></p>' +
            '<p class="muted-small">Add freshly made wraps, sandwiches, zinger burgers, fries, or combos to start your order.</p>' +
          '</div>';
      } else {
        container.innerHTML = totals.items
          .map(function (item) {
            return (
              '<div class="cart-row">' +
                '<div class="cart-row-info">' +
                  '<strong>' + esc(item.name) + '</strong>' +
                  '<span>' + esc(Api.formatNpr(item.price, settings.currencySymbol)) + ' × ' + item.qty + ' = <strong>' + esc(Api.formatNpr(item.lineTotal, settings.currencySymbol)) + '</strong></span>' +
                '</div>' +
                '<div class="qty-stepper">' +
                  '<button type="button" data-action="dec" data-id="' + esc(item.productId) + '" aria-label="Remove one">−</button>' +
                  '<span>' + item.qty + '</span>' +
                  '<button type="button" data-action="inc" data-id="' + esc(item.productId) + '" aria-label="Add one">+</button>' +
                '</div>' +
              '</div>'
            );
          })
          .join("");
      }
    }

    // Coupon section visibility & state
    var couponInput = document.getElementById("cart-coupon-input");
    var couponStatus = document.getElementById("cart-coupon-status");
    var removeCouponBtn = document.getElementById("cart-remove-coupon-btn");
    if (couponInput && state.coupon && state.coupon.code && document.activeElement !== couponInput) {
      couponInput.value = state.coupon.code;
    }
    if (removeCouponBtn) {
      removeCouponBtn.hidden = !(state.coupon && state.coupon.code);
    }
    if (couponStatus && state.coupon && state.coupon.discountAmount > 0) {
      couponStatus.textContent =
        "Code " + state.coupon.code + " applied (-" + Api.formatNpr(state.coupon.discountAmount, settings.currencySymbol) + ")";
      couponStatus.className = "coupon-feedback success";
    } else if (couponStatus && !state.coupon && couponStatus.classList.contains("success")) {
      couponStatus.textContent = "";
      couponStatus.className = "coupon-feedback";
    }

    // Totals
    var elSubtotal = document.getElementById("cart-subtotal");
    var elDelivery = document.getElementById("cart-delivery-charge");
    var elDiscountRow = document.getElementById("cart-discount-row");
    var elDiscountLabel = document.getElementById("cart-discount-label");
    var elDiscountVal = document.getElementById("cart-discount-amount");
    var elTotal = document.getElementById("cart-total");

    if (elSubtotal) elSubtotal.textContent = Api.formatNpr(totals.subtotal, settings.currencySymbol);
    if (elDelivery) {
      elDelivery.textContent =
        totals.deliveryCharge > 0
          ? Api.formatNpr(totals.deliveryCharge, settings.currencySymbol)
          : (totals.subtotal > 0 ? "As per ride fare / Free pickup" : Api.formatNpr(0, settings.currencySymbol));
    }
    if (elDiscountRow && elDiscountVal) {
      elDiscountRow.hidden = totals.discountAmount <= 0;
      if (elDiscountLabel) elDiscountLabel.textContent = "Discount (" + totals.couponCode + ")";
      elDiscountVal.textContent = "- " + Api.formatNpr(totals.discountAmount, settings.currencySymbol);
    }
    if (elTotal) elTotal.textContent = Api.formatNpr(totals.total, settings.currencySymbol);

    // WhatsApp Inquiry button (inquiry only — never creates confirmed order)
    var waBtn = document.getElementById("cart-wa-inquiry-btn");
    if (waBtn) {
      waBtn.href = Api.buildWhatsAppInquiryUrl(settings.whatsappNumber, totals.items, totals);
    }

    // Checkout button
    var checkoutBtn = document.getElementById("proceed-checkout-btn");
    if (checkoutBtn) {
      var canCheckout = totals.count > 0 && settings.storeOpen && settings.onlineOrderingEnabled;
      checkoutBtn.disabled = !canCheckout;
      if (!settings.storeOpen || !settings.onlineOrderingEnabled) {
        checkoutBtn.textContent = "Online Ordering Currently Closed";
      } else {
        checkoutBtn.textContent = totals.count === 0 ? "Add items to checkout" : "Proceed to Checkout →";
      }
    }
  }

  function init() {
    loadFromStorage();

    var openBtn = document.getElementById("open-cart-btn");
    var stickyOpen = document.getElementById("sticky-cart-open");
    var closeBtn = document.getElementById("close-cart-btn");
    var backdrop = document.getElementById("drawer-backdrop");
    var checkoutBtn = document.getElementById("proceed-checkout-btn");
    var applyBtn = document.getElementById("cart-apply-coupon-btn");
    var removeCouponBtn = document.getElementById("cart-remove-coupon-btn");
    var couponInput = document.getElementById("cart-coupon-input");

    if (openBtn) openBtn.addEventListener("click", openDrawer);
    if (stickyOpen) stickyOpen.addEventListener("click", openDrawer);
    if (closeBtn) closeBtn.addEventListener("click", closeDrawer);
    if (backdrop) backdrop.addEventListener("click", closeDrawer);

    if (checkoutBtn) {
      checkoutBtn.addEventListener("click", function () {
        if (window.FBCheckout) {
          closeDrawer();
          window.FBCheckout.openModal();
        }
      });
    }

    if (applyBtn && couponInput) {
      applyBtn.addEventListener("click", function () {
        applyCouponFromInput(couponInput.value, document.getElementById("cart-coupon-status"));
      });
      couponInput.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          applyCouponFromInput(couponInput.value, document.getElementById("cart-coupon-status"));
        }
      });
    }

    if (removeCouponBtn) {
      removeCouponBtn.addEventListener("click", function () {
        clearCoupon();
        if (couponInput) couponInput.value = "";
        var statusEl = document.getElementById("cart-coupon-status");
        if (statusEl) {
          statusEl.textContent = "Coupon removed.";
          statusEl.className = "coupon-feedback";
        }
      });
    }

    renderCartUI();
  }

  return {
    init: init,
    getItemQty: getItemQty,
    getTotals: getTotals,
    getCoupon: function () { return state.coupon; },
    updateItem: updateItem,
    clearCart: clearCart,
    setCoupon: setCoupon,
    clearCoupon: clearCoupon,
    applyCouponFromInput: applyCouponFromInput,
    setFulfillmentType: function (val) {
      state.fulfillmentType = val === "Pickup" ? "Pickup" : "Delivery";
      renderCartUI();
    },
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    renderCartUI: renderCartUI,
    onCatalogUpdated: function () {
      renderCartUI();
      if (state.coupon && state.items.length > 0) {
        revalidateCouponSilent();
      }
    },
  };
})();
