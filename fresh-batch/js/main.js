/**
 * Fresh Batch — Storefront Bootstrapper & UI Interactions (js/main.js)
 */
window.FBMain = (function () {
  "use strict";

  var toastTimer = null;

  function showToast(message) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = String(message || "");
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2800);
  }

  function initMobileNav() {
    var btn = document.getElementById("mobile-menu-btn");
    var drawer = document.getElementById("mobile-drawer");
    if (!btn || !drawer) return;

    function setOpen(open) {
      drawer.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      var icon = btn.querySelector("[data-nav-icon]");
      if (icon) icon.textContent = open ? "✕" : "☰";
    }

    btn.addEventListener("click", function () {
      setOpen(drawer.hidden);
    });

    drawer.querySelectorAll("a, button").forEach(function (el) {
      el.addEventListener("click", function () {
        setOpen(false);
      });
    });
  }

  function initPolicyModal() {
    var openBtn = document.getElementById("open-policy-btn");
    var closeBtn = document.getElementById("close-policy-btn");
    var modal = document.getElementById("policy-modal");

    if (openBtn && modal) {
      openBtn.addEventListener("click", function () {
        modal.hidden = false;
      });
    }
    if (closeBtn && modal) {
      closeBtn.addEventListener("click", function () {
        modal.hidden = true;
      });
    }
    if (modal) {
      modal.addEventListener("click", function (e) {
        if (e.target === modal) modal.hidden = true;
      });
    }
  }

  function initGlobalKeyHandlers() {
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (window.FBCart) window.FBCart.closeDrawer();
        if (window.FBCheckout) {
          window.FBCheckout.closeModal();
          var trackModal = document.getElementById("track-order-modal");
          if (trackModal) trackModal.hidden = true;
        }
        var policyModal = document.getElementById("policy-modal");
        if (policyModal) policyModal.hidden = true;
      }
    });

    ["checkout-modal", "track-order-modal"].forEach(function (id) {
      var m = document.getElementById(id);
      if (m) {
        m.addEventListener("click", function (e) {
          if (e.target === m) m.hidden = true;
        });
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initMobileNav();
    initPolicyModal();
    initGlobalKeyHandlers();
    if (window.FBMenuUI) window.FBMenuUI.init();
    if (window.FBCart) window.FBCart.init();
    if (window.FBCheckout) window.FBCheckout.init();
  });

  return {
    showToast: showToast,
  };
})();
