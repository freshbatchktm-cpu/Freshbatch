/**
 * Fresh Batch — Dynamic Storefront Menu & Live Sheet Sync (js/menu.js)
 */
window.FBMenuUI = (function () {
  "use strict";

  var CFG = window.FB_CONFIG;
  var Api = window.FBApi;

  var state = {
    synced: false,
    settings: Object.assign({}, CFG.defaultSettings),
    categories: CFG.defaultCategories.slice(),
    products: CFG.defaultProducts.slice(),
    activeCategory: "All",
    activeDiet: "all",
    searchQuery: "",
  };

  function resolveImage(product) {
    return CFG.resolveFallbackImage(product);
  }

  function hydrateCatalog(categories, products) {
    var catById = Object.create(null);
    (categories || []).forEach(function (c) {
      catById[c.id] = c.name;
    });

    state.products = (products || []).map(function (p) {
      var catName = p.category || catById[p.categoryId] || "Menu";
      return Object.assign({}, p, {
        category: catName,
        resolvedImage: resolveImage(p),
      });
    });
  }

  function applySettingsToPage() {
    var s = state.settings;
    var esc = Api.escapeHtml;

    // Top announcement & hours strip
    var bannerEl = document.getElementById("top-banner-text");
    if (bannerEl && s.announcementBanner) {
      bannerEl.textContent = s.announcementBanner;
    }
    var hoursStrip = document.getElementById("top-hours-text");
    if (hoursStrip && s.openingHours) {
      hoursStrip.textContent = s.openingHours;
    }
    var hoursAbout = document.getElementById("about-hours-text");
    if (hoursAbout && s.openingHours) {
      hoursAbout.textContent = s.openingHours;
    }
    var addressEl = document.getElementById("about-address-text");
    if (addressEl && s.addressFull) {
      addressEl.textContent = s.addressFull;
    }
    var areaEl = document.getElementById("about-area-text");
    if (areaEl && s.areaServed) {
      areaEl.textContent = s.areaServed;
    }
    var deliveryPolicyEl = document.getElementById("about-delivery-policy");
    if (deliveryPolicyEl && s.deliveryPolicy) {
      deliveryPolicyEl.textContent = s.deliveryPolicy;
    }
    var pickupPolicyEl = document.getElementById("about-pickup-policy");
    if (pickupPolicyEl && s.pickupPolicy) {
      pickupPolicyEl.textContent = s.pickupPolicy;
    }

    // Store closed / paused alert banner
    var statusBanner = document.getElementById("store-status-banner");
    var statusMsg = document.getElementById("store-status-message");
    if (statusBanner && statusMsg) {
      if (!s.storeOpen) {
        statusMsg.textContent = s.closedMessage || "Fresh Batch is currently closed. Opening hours: " + s.openingHours;
        statusBanner.hidden = false;
      } else if (!s.onlineOrderingEnabled) {
        statusMsg.textContent = "Online ordering is temporarily paused. You can still browse our menu or message us on WhatsApp.";
        statusBanner.hidden = false;
      } else {
        statusBanner.hidden = true;
      }
    }

    // Contact links (phone, WhatsApp, email, maps)
    var phoneHref = "tel:" + String(s.phoneRaw || s.phoneDisplay || "").replace(/[^\d+]/g, "");
    var waDigits = String(s.whatsappNumber || "9779846222765").replace(/[^\d]/g, "");
    var waHref = "https://wa.me/" + waDigits;

    ["hero-phone-link", "contact-phone-link", "footer-phone-link"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.href = phoneHref;
        el.textContent = s.phoneDisplay || "984-6222765";
      }
    });

    ["hero-wa-link", "contact-wa-link", "footer-wa-link", "floating-wa-btn"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) {
        el.href = waHref + "?text=" + encodeURIComponent("Hi Fresh Batch! I have a question about ordering.");
      }
    });

    ["contact-email-link", "footer-email-link"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && s.businessEmail) {
        el.href = "mailto:" + s.businessEmail;
        el.textContent = s.businessEmail;
      }
    });

    ["hero-maps-link", "contact-maps-link", "contact-maps-btn", "footer-maps-link"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && s.mapsUrl) {
        el.href = s.mapsUrl;
      }
    });

    // Dynamic Social Links (only render configured non-empty links — never fake URLs)
    var socialWrap = document.getElementById("footer-social-links");
    if (socialWrap) {
      var links = [];
      if (s.instagramUrl) {
        links.push('<a href="' + esc(s.instagramUrl) + '" target="_blank" rel="noopener noreferrer">Instagram</a>');
      }
      if (s.facebookUrl) {
        links.push('<a href="' + esc(s.facebookUrl) + '" target="_blank" rel="noopener noreferrer">Facebook</a>');
      }
      if (s.tiktokUrl) {
        links.push('<a href="' + esc(s.tiktokUrl) + '" target="_blank" rel="noopener noreferrer">TikTok</a>');
      }
      if (s.mapsUrl) {
        links.push('<a href="' + esc(s.mapsUrl) + '" target="_blank" rel="noopener noreferrer">Google Maps</a>');
      }
      socialWrap.innerHTML = links.join("");
    }

    // Menu sync badge
    var syncNote = document.getElementById("menu-sync-note");
    if (syncNote) {
      syncNote.textContent = state.synced
        ? "Live menu synced from Fresh Batch kitchen · All prices in NPR."
        : "All prices in NPR. Tap + Add to build your order.";
    }
  }

  function renderStepperHtml(productId, disabled) {
    var esc = Api.escapeHtml;
    if (disabled) {
      return '<button type="button" class="add-btn" disabled>Sold Out</button>';
    }
    var qty = window.FBCart ? window.FBCart.getItemQty(productId) : 0;
    if (qty <= 0) {
      return (
        '<button type="button" class="add-btn" data-action="add" data-id="' +
        esc(productId) +
        '">+ Add</button>'
      );
    }
    return (
      '<div class="qty-stepper" aria-label="Quantity controls">' +
        '<button type="button" data-action="dec" data-id="' + esc(productId) + '" aria-label="Decrease quantity">−</button>' +
        '<span>' + qty + '</span>' +
        '<button type="button" data-action="inc" data-id="' + esc(productId) + '" aria-label="Increase quantity">+</button>' +
      '</div>'
    );
  }

  function renderProductCardHtml(item, isComboCard) {
    var esc = Api.escapeHtml;
    var canOrder = item.available && state.settings.storeOpen && state.settings.onlineOrderingEnabled;
    var savings = item.originalPrice && item.originalPrice > item.price
      ? item.originalPrice - item.price
      : 0;

    return (
      '<article class="' + (isComboCard ? "combo-card" : "menu-card") + '">' +
        '<div class="card-media">' +
          '<img src="' + esc(item.resolvedImage) + '" alt="' + esc(item.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'images/hero-spread.jpg\';" />' +
          (item.badge ? '<span class="card-badge">' + esc(item.badge) + '</span>' : "") +
        '</div>' +
        '<div class="card-body">' +
          '<div class="item-title-row">' +
            '<span class="veg-mark ' + (item.isVeg ? "" : "nonveg") + '" title="' + (item.isVeg ? "Vegetarian" : "Non-Vegetarian") + '"></span>' +
            '<h3 class="card-title">' + esc(item.name) + '</h3>' +
          '</div>' +
          '<p class="card-desc">' + esc(item.description) + '</p>' +
          '<div class="card-footer">' +
            '<div class="price-block">' +
              '<span class="price-now">' + esc(Api.formatNpr(item.price, state.settings.currencySymbol)) + '</span>' +
              (savings > 0
                ? '<span class="price-meta"><span class="price-old">' + esc(Api.formatNpr(item.originalPrice, state.settings.currencySymbol)) + '</span><span class="save-tag">Save ' + esc(Api.formatNpr(savings, state.settings.currencySymbol)) + '</span></span>'
                : "") +
            '</div>' +
            renderStepperHtml(item.id, !item.available) +
          '</div>' +
          (!canOrder && item.available ? '<small class="paused-note">Online ordering paused</small>' : "") +
        '</div>' +
      '</article>'
    );
  }

  function renderCategoryTabs() {
    var container = document.getElementById("category-tabs");
    if (!container) return;
    var esc = Api.escapeHtml;

    var catNames = ["All"];
    state.categories.forEach(function (c) {
      if (c.name && catNames.indexOf(c.name) === -1) catNames.push(c.name);
    });
    state.products.forEach(function (p) {
      if (p.category && catNames.indexOf(p.category) === -1) catNames.push(p.category);
    });

    if (catNames.indexOf(state.activeCategory) === -1) {
      state.activeCategory = "All";
    }

    container.innerHTML = catNames
      .map(function (cat) {
        return (
          '<button type="button" role="tab" aria-selected="' +
          (state.activeCategory === cat ? "true" : "false") +
          '" class="cat-tab ' +
          (state.activeCategory === cat ? "active" : "") +
          '" data-category="' +
          esc(cat) +
          '">' +
          esc(cat) +
          '</button>'
        );
      })
      .join("");
  }

  function renderCombosSection() {
    var section = document.getElementById("combos");
    var grid = document.getElementById("combos-grid");
    if (!grid) return;

    var combos = state.products.filter(function (p) {
      return String(p.category || "").toLowerCase() === "combos";
    });
    if (section) {
      section.hidden = combos.length === 0;
    }

    var query = state.searchQuery.toLowerCase();
    var filtered = combos.filter(function (item) {
      var matchesDiet =
        state.activeDiet === "all" ||
        (state.activeDiet === "veg" && item.isVeg) ||
        (state.activeDiet === "nonveg" && !item.isVeg);
      var matchesSearch =
        !query ||
        item.name.toLowerCase().indexOf(query) !== -1 ||
        item.description.toLowerCase().indexOf(query) !== -1;
      return matchesDiet && matchesSearch;
    });

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="menu-empty">No combos match your current filter.</div>';
      return;
    }

    grid.innerHTML = filtered
      .map(function (item) {
        return renderProductCardHtml(item, true);
      })
      .join("");
  }

  function renderMenuGrid() {
    var grid = document.getElementById("menu-grid");
    if (!grid) return;

    var query = state.searchQuery.toLowerCase();
    var filtered = state.products.filter(function (item) {
      var matchesCat =
        state.activeCategory === "All" || item.category === state.activeCategory;
      var matchesDiet =
        state.activeDiet === "all" ||
        (state.activeDiet === "veg" && item.isVeg) ||
        (state.activeDiet === "nonveg" && !item.isVeg);
      var matchesSearch =
        !query ||
        item.name.toLowerCase().indexOf(query) !== -1 ||
        item.description.toLowerCase().indexOf(query) !== -1 ||
        item.category.toLowerCase().indexOf(query) !== -1;
      return matchesCat && matchesDiet && matchesSearch;
    });

    if (filtered.length === 0) {
      grid.innerHTML =
        '<div class="menu-empty">No menu items match your search or filter. Try selecting <strong>All</strong> or clearing search.</div>';
      return;
    }

    grid.innerHTML = filtered
      .map(function (item) {
        return renderProductCardHtml(item, false);
      })
      .join("");
  }

  function renderAll() {
    renderCategoryTabs();
    renderCombosSection();
    renderMenuGrid();
  }

  async function syncFromBackend() {
    var res = await Api.publicGet("bootstrap");
    if (res && res.ok && res.data) {
      state.synced = true;
      if (res.data.settings) {
        state.settings = Object.assign({}, CFG.defaultSettings, res.data.settings);
      }
      if (Array.isArray(res.data.categories) && res.data.categories.length > 0) {
        state.categories = res.data.categories;
      }
      if (Array.isArray(res.data.products) && res.data.products.length > 0) {
        hydrateCatalog(state.categories, res.data.products);
      }
      applySettingsToPage();
      renderAll();
      if (window.FBCart) window.FBCart.onCatalogUpdated(state.products, state.settings);
      if (window.FBCheckout) window.FBCheckout.onSettingsUpdated(state.settings);
    } else {
      applySettingsToPage();
      renderAll();
    }
  }

  function init() {
    hydrateCatalog(state.categories, state.products);
    applySettingsToPage();
    renderAll();

    // Search input
    var searchInput = document.getElementById("menu-search");
    if (searchInput) {
      searchInput.addEventListener("input", function (e) {
        state.searchQuery = String(e.target.value || "").trim();
        renderCombosSection();
        renderMenuGrid();
      });
    }

    // Category & diet pill clicks + Add/Inc/Dec buttons
    document.addEventListener("click", function (e) {
      var actionBtn = e.target.closest("[data-action][data-id]");
      if (actionBtn && window.FBCart) {
        var action = actionBtn.dataset.action;
        var id = actionBtn.dataset.id;
        if (action === "add" || action === "inc") {
          window.FBCart.updateItem(id, 1);
        } else if (action === "dec") {
          window.FBCart.updateItem(id, -1);
        }
        return;
      }

      var catBtn = e.target.closest(".cat-tab[data-category]");
      if (catBtn) {
        state.activeCategory = catBtn.dataset.category;
        renderCategoryTabs();
        renderMenuGrid();
        return;
      }

      var dietBtn = e.target.closest(".diet-pill[data-diet]");
      if (dietBtn) {
        state.activeDiet = dietBtn.dataset.diet;
        document.querySelectorAll(".diet-pill").forEach(function (btn) {
          btn.classList.toggle("active", btn === dietBtn);
        });
        renderCombosSection();
        renderMenuGrid();
      }
    });

    syncFromBackend();
  }

  return {
    init: init,
    renderAll: renderAll,
    getSettings: function () { return state.settings; },
    getProducts: function () { return state.products; },
    findProductById: function (id) {
      for (var i = 0; i < state.products.length; i++) {
        if (state.products[i].id === id) return state.products[i];
      }
      return null;
    },
    isSynced: function () { return state.synced; },
  };
})();
