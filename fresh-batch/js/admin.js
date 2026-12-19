/**
 * Fresh Batch — Owner Admin Dashboard Controller (js/admin.js)
 *
 * Manages:
 * - Dashboard KPIs & instant Store Open / Ordering / Delivery / Pickup toggles
 * - Orders search, filtering, detail inspection, status updates & payment updates
 * - Products & Categories CRUD + Google Drive image uploads
 * - Coupons CRUD & active toggles
 * - Business Settings, Activity Log audit & Password updates
 */
window.FBAdmin = (function () {
  "use strict";

  var Api = window.FBApi;
  var CFG = window.FBConfig || window.FB_CONFIG;
  var esc = Api.escapeHtml;

  var state = {
    activeTab: "overview",
    categories: [],
    products: [],
    orders: [],
    coupons: [],
    settingsList: [],
    settingsMap: {},
    loadedTabs: {},
  };

  function showToast(msg, isError) {
    var el = document.getElementById("admin-toast");
    if (!el) return;
    el.textContent = String(msg || "");
    el.classList.toggle("error", Boolean(isError));
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      el.hidden = true;
    }, 3200);
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".admin-nav-btn[data-tab]").forEach(function (btn) {
      btn.classList.toggle("active", btn.dataset.tab === tabName);
    });
    document.querySelectorAll(".admin-tab-panel[data-panel]").forEach(function (panel) {
      panel.hidden = panel.dataset.panel !== tabName;
    });
    var titleEl = document.getElementById("admin-page-title");
    if (titleEl) {
      var labels = {
        overview: "Dashboard Overview",
        orders: "Orders & Payments",
        products: "Menu Products & Categories",
        coupons: "Coupons & Discounts",
        settings: "Business Settings & Security",
      };
      titleEl.textContent = labels[tabName] || "Fresh Batch Admin";
    }

    if (tabName === "overview") loadDashboard();
    if (tabName === "orders") loadOrders();
    if (tabName === "products") loadProductsAndCategories();
    if (tabName === "coupons") loadCoupons();
    if (tabName === "settings") loadSettingsAndActivity();
  }

  /* ==================== 1. OVERVIEW & QUICK TOGGLES ==================== */

  async function loadDashboard() {
    var res = await Api.adminPost("adminDashboard", {});
    if (!res || !res.ok || !res.data) {
      showToast((res && res.error) || "Failed to load dashboard.", true);
      return;
    }
    var d = res.data;
    setText("kpi-today-orders", d.todayOrders);
    setText("kpi-today-sales", Api.formatNpr(d.todaySales));
    setText("kpi-active-orders", d.activeOrders);
    setText("kpi-unpaid-orders", d.unpaidOrders);
    setText("kpi-total-orders", d.totalOrders);
    setText("kpi-total-sales", Api.formatNpr(d.totalSales));
    setText("kpi-products", d.activeProducts + " / " + d.totalProducts);
    setText("kpi-coupons", d.activeCoupons);
    setText("kpi-today-date", "Today (" + d.todayDate + ")");

    setTogglePill("toggle-store-open", d.storeOpen, "Store Open", "Store Closed");
    setTogglePill("toggle-online-ordering", d.onlineOrderingEnabled, "Online Ordering ON", "Online Ordering OFF");
    setTogglePill("toggle-delivery", d.deliveryEnabled, "Delivery ON", "Delivery OFF");
    setTogglePill("toggle-pickup", d.pickupEnabled, "Pickup ON", "Pickup OFF");

    // Load recent 8 orders for quick glance
    var ordRes = await Api.adminPost("adminListOrders", { limit: 8 });
    var tbody = document.getElementById("recent-orders-tbody");
    if (tbody && ordRes && ordRes.ok && ordRes.data) {
      state.orders = ordRes.data.orders || [];
      tbody.innerHTML = renderOrderRowsHtml(state.orders, true);
    }
  }

  function setTogglePill(id, isOn, onLabel, offLabel) {
    var btn = document.getElementById(id);
    if (!btn) return;
    btn.dataset.state = isOn ? "true" : "false";
    btn.textContent = isOn ? onLabel : offLabel;
    btn.className = "toggle-pill " + (isOn ? "on" : "off");
  }

  async function quickToggleSetting(btnId, settingKey, onLabel, offLabel) {
    var btn = document.getElementById(btnId);
    if (!btn) return;
    var nextVal = btn.dataset.state !== "true";
    btn.disabled = true;

    var payload = { settings: {} };
    payload.settings[settingKey] = nextVal;

    var res = await Api.adminPost("adminSaveSettings", payload);
    btn.disabled = false;

    if (!res || !res.ok) {
      showToast((res && res.error) || "Failed to update setting.", true);
      return;
    }
    setTogglePill(btnId, nextVal, onLabel, offLabel);
    showToast("Updated " + settingKey + " to " + (nextVal ? "ON" : "OFF"));
  }

  /* ==================== 2. ORDERS & PAYMENTS ==================== */

  async function loadOrders() {
    var search = (document.getElementById("orders-search") || {}).value || "";
    var status = (document.getElementById("orders-status-filter") || {}).value || "All";
    var paymentStatus = (document.getElementById("orders-payment-filter") || {}).value || "All";
    var tbody = document.getElementById("orders-tbody");

    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty">Loading orders...</td></tr>';
    }

    var res = await Api.adminPost("adminListOrders", {
      search: search.trim(),
      status: status,
      paymentStatus: paymentStatus,
      limit: 200,
    });

    if (!res || !res.ok || !res.data) {
      if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" class="table-empty">' + esc((res && res.error) || "Could not load orders.") + '</td></tr>';
      }
      return;
    }

    state.orders = res.data.orders || [];
    if (tbody) {
      tbody.innerHTML = renderOrderRowsHtml(state.orders, false);
    }
  }

  function renderOrderRowsHtml(orders, compact) {
    if (!orders || orders.length === 0) {
      return '<tr><td colspan="' + (compact ? 6 : 8) + '" class="table-empty">No orders found.</td></tr>';
    }
    return orders
      .map(function (o) {
        var itemsSummary = (o.items || [])
          .map(function (it) { return it.qty + "× " + it.name; })
          .join(", ");
        var badgeClass = getOrderBadgeClass(o.orderStatus);
        var payClass = getPayBadgeClass(o.paymentStatus);

        if (compact) {
          return (
            '<tr>' +
              '<td><strong>' + esc(o.orderId) + '</strong><small class="cell-sub">' + esc(o.createdAt) + '</small></td>' +
              '<td>' + esc(o.customerName) + '<small class="cell-sub">' + esc(o.customerPhone) + '</small></td>' +
              '<td>' + esc(o.fulfillmentType) + '</td>' +
              '<td><strong>' + esc(Api.formatNpr(o.totalAmount)) + '</strong></td>' +
              '<td><span class="badge ' + badgeClass + '">' + esc(o.orderStatus) + '</span></td>' +
              '<td><button type="button" class="btn-mini" data-open-order="' + esc(o.orderId) + '">Manage</button></td>' +
            '</tr>'
          );
        }

        return (
          '<tr>' +
            '<td><strong>' + esc(o.orderId) + '</strong><small class="cell-sub">' + esc(o.createdAt) + '</small></td>' +
            '<td><strong>' + esc(o.customerName) + '</strong><small class="cell-sub">' + esc(o.customerPhone) + '</small></td>' +
            '<td>' + esc(o.fulfillmentType) + '<small class="cell-sub">' + esc(o.landmark || o.deliveryAddress || "") + '</small></td>' +
            '<td><div class="items-snippet">' + esc(itemsSummary || "—") + '</div>' +
              (o.couponCode ? '<small class="cell-sub">Coupon: ' + esc(o.couponCode) + '</small>' : '') +
            '</td>' +
            '<td><strong>' + esc(Api.formatNpr(o.totalAmount)) + '</strong><small class="cell-sub">' + esc(o.paymentMethod) + '</small></td>' +
            '<td><span class="badge ' + badgeClass + '">' + esc(o.orderStatus) + '</span></td>' +
            '<td><span class="badge ' + payClass + '">' + esc(o.paymentStatus) + '</span></td>' +
            '<td><button type="button" class="btn-mini" data-open-order="' + esc(o.orderId) + '">Manage</button></td>' +
          '</tr>'
        );
      })
      .join("");
  }

  function getOrderBadgeClass(status) {
    if (status === "Completed") return "badge-green";
    if (status === "Cancelled") return "badge-red";
    if (status === "New") return "badge-yellow";
    return "badge-navy";
  }

  function getPayBadgeClass(status) {
    if (status === "Paid") return "badge-green";
    if (status === "Refunded") return "badge-red";
    if (status === "Partially Paid") return "badge-yellow";
    return "badge-muted";
  }

  async function openOrderModal(orderId) {
    var modal = document.getElementById("order-detail-modal");
    var body = document.getElementById("order-detail-body");
    if (!modal || !body) return;

    body.innerHTML = '<p class="table-empty">Loading order details...</p>';
    modal.hidden = false;

    var res = await Api.adminPost("adminGetOrder", { orderId: orderId });
    if (!res || !res.ok || !res.data) {
      body.innerHTML = '<p class="field-error">' + esc((res && res.error) || "Could not load order.") + '</p>';
      return;
    }

    var o = res.data.order;
    var items = res.data.items || [];
    var payments = res.data.payments || [];
    var payment = payments[0] || null;
    var history = res.data.statusHistory || [];
    var waDigits = String(o.Customer_Phone || "").replace(/[^\d]/g, "");
    if (waDigits.length === 10) waDigits = "977" + waDigits;

    var statusOptions = CFG.orderStatuses
      .map(function (st) {
        return '<option value="' + esc(st) + '"' + (st === o.Order_Status ? " selected" : "") + '>' + esc(st) + '</option>';
      })
      .join("");

    var payStatusOptions = CFG.paymentStatuses
      .map(function (st) {
        return '<option value="' + esc(st) + '"' + (st === o.Payment_Status ? " selected" : "") + '>' + esc(st) + '</option>';
      })
      .join("");

    var payMethodOptions = CFG.defaultSettings.paymentMethods
      .map(function (m) {
        return '<option value="' + esc(m) + '"' + (m === o.Payment_Method ? " selected" : "") + '>' + esc(m) + '</option>';
      })
      .join("");

    var itemsHtml = items
      .map(function (it) {
        return (
          '<tr>' +
            '<td>' + esc(it.Product_Name) + '</td>' +
            '<td>' + esc(it.Quantity) + '</td>' +
            '<td>' + esc(Api.formatNpr(it.Unit_Price)) + '</td>' +
            '<td><strong>' + esc(Api.formatNpr(it.Line_Total)) + '</strong></td>' +
          '</tr>'
        );
      })
      .join("");

    var historyHtml = history.length
      ? history
          .slice()
          .reverse()
          .map(function (h) {
            return (
              '<li><strong>' + esc(h.status) + '</strong> · ' + esc(h.at) + ' (' + esc(h.by || "system") + ')' +
              (h.note ? ' — ' + esc(h.note) : '') + '</li>'
            );
          })
          .join("")
      : '<li class="muted-small">No history recorded yet.</li>';

    body.innerHTML =
      '<div class="order-modal-grid">' +
        '<div class="detail-card">' +
          '<div class="detail-head">' +
            '<h4>' + esc(o.Order_ID) + '</h4>' +
            '<a href="https://wa.me/' + esc(waDigits) + '?text=' + encodeURIComponent("Hi " + o.Customer_Name + ", this is Fresh Batch regarding your order " + o.Order_ID + ".") + '" target="_blank" rel="noopener noreferrer" class="btn-mini">💬 WhatsApp Customer</a>' +
          '</div>' +
          '<p class="detail-lines">' +
            '<strong>Customer:</strong> ' + esc(o.Customer_Name) + ' (' + esc(o.Customer_Phone) + ')<br/>' +
            (o.Customer_Email ? '<strong>Email:</strong> ' + esc(o.Customer_Email) + '<br/>' : '') +
            '<strong>Fulfillment:</strong> ' + esc(o.Fulfillment_Type) + '<br/>' +
            '<strong>Address:</strong> ' + esc(o.Delivery_Address || "—") + (o.Landmark ? ' (Landmark: ' + esc(o.Landmark) + ')' : '') + '<br/>' +
            '<strong>Spice:</strong> ' + esc(o.Spice_Level || "Regular") + ' · <strong>Placed:</strong> ' + esc(o.Created_At) + '<br/>' +
            (o.Order_Notes ? '<strong>Notes:</strong> ' + esc(o.Order_Notes) : '') +
          '</p>' +
          '<table class="mini-table">' +
            '<thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead>' +
            '<tbody>' + itemsHtml + '</tbody>' +
          '</table>' +
          '<div class="detail-totals">' +
            '<div><span>Subtotal</span><strong>' + esc(Api.formatNpr(o.Subtotal)) + '</strong></div>' +
            '<div><span>Delivery</span><strong>' + esc(Api.formatNpr(o.Delivery_Charge)) + '</strong></div>' +
            (Number(o.Discount_Amount) > 0 ? '<div><span>Discount (' + esc(o.Coupon_Code) + ')</span><strong>- ' + esc(Api.formatNpr(o.Discount_Amount)) + '</strong></div>' : '') +
            '<div class="grand"><span>Grand Total</span><strong>' + esc(Api.formatNpr(o.Total_Amount)) + '</strong></div>' +
          '</div>' +
        '</div>' +

        '<div class="detail-actions-col">' +
          '<form id="admin-order-status-form" class="detail-card">' +
            '<h4>Update Order Status</h4>' +
            '<input type="hidden" id="edit-order-id" value="' + esc(o.Order_ID) + '" />' +
            '<div class="form-group">' +
              '<label for="edit-order-status">Order Status</label>' +
              '<select id="edit-order-status">' + statusOptions + '</select>' +
            '</div>' +
            '<div class="form-group">' +
              '<label for="edit-order-note">Status Note (optional)</label>' +
              '<input type="text" id="edit-order-note" placeholder="e.g. Handed to Pathao rider" />' +
            '</div>' +
            '<button type="submit" class="btn btn-navy btn-sm btn-full">Save Order Status</button>' +
          '</form>' +

          '<form id="admin-payment-status-form" class="detail-card">' +
            '<h4>Update Payment</h4>' +
            '<div class="form-group">' +
              '<label for="edit-payment-status">Payment Status</label>' +
              '<select id="edit-payment-status">' + payStatusOptions + '</select>' +
            '</div>' +
            '<div class="form-row-2">' +
              '<div class="form-group">' +
                '<label for="edit-payment-method">Method</label>' +
                '<select id="edit-payment-method">' + payMethodOptions + '</select>' +
              '</div>' +
              '<div class="form-group">' +
                '<label for="edit-payment-amount">Amount Paid (NPR)</label>' +
                '<input type="number" id="edit-payment-amount" min="0" step="1" value="' + esc(payment ? payment.amountPaid : 0) + '" />' +
              '</div>' +
            '</div>' +
            '<div class="form-group">' +
              '<label for="edit-payment-ref">Transaction Ref (optional)</label>' +
              '<input type="text" id="edit-payment-ref" value="' + esc(payment ? payment.transactionRef : "") + '" placeholder="eSewa / Fonepay ref" />' +
            '</div>' +
            '<div class="form-group">' +
              '<label for="edit-payment-notes">Payment Notes</label>' +
              '<input type="text" id="edit-payment-notes" value="' + esc(payment ? payment.notes : "") + '" placeholder="Optional note" />' +
            '</div>' +
            '<button type="submit" class="btn btn-red btn-sm btn-full">Save Payment Update</button>' +
          '</form>' +

          '<div class="detail-card">' +
            '<h4>Status History</h4>' +
            '<ul class="history-list">' + historyHtml + '</ul>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.getElementById("admin-order-status-form").addEventListener("submit", handleOrderStatusSave);
    document.getElementById("admin-payment-status-form").addEventListener("submit", handlePaymentStatusSave);
  }

  async function handleOrderStatusSave(e) {
    e.preventDefault();
    var orderId = document.getElementById("edit-order-id").value;
    var orderStatus = document.getElementById("edit-order-status").value;
    var note = document.getElementById("edit-order-note").value;

    var res = await Api.adminPost("adminUpdateOrderStatus", {
      orderId: orderId,
      orderStatus: orderStatus,
      note: note,
    });
    if (!res || !res.ok) {
      showToast((res && res.error) || "Failed to update order status.", true);
      return;
    }
    showToast("Order " + orderId + " updated to " + orderStatus);
    openOrderModal(orderId);
    if (state.activeTab === "orders") loadOrders();
    if (state.activeTab === "overview") loadDashboard();
  }

  async function handlePaymentStatusSave(e) {
    e.preventDefault();
    var orderId = document.getElementById("edit-order-id").value;
    var paymentStatus = document.getElementById("edit-payment-status").value;
    var paymentMethod = document.getElementById("edit-payment-method").value;
    var amountPaid = Number(document.getElementById("edit-payment-amount").value) || 0;
    var transactionRef = document.getElementById("edit-payment-ref").value;
    var notes = document.getElementById("edit-payment-notes").value;

    var res = await Api.adminPost("adminUpdatePaymentStatus", {
      orderId: orderId,
      paymentStatus: paymentStatus,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      transactionRef: transactionRef,
      notes: notes,
    });
    if (!res || !res.ok) {
      showToast((res && res.error) || "Failed to update payment.", true);
      return;
    }
    showToast("Payment for " + orderId + " saved as " + paymentStatus);
    openOrderModal(orderId);
    if (state.activeTab === "orders") loadOrders();
    if (state.activeTab === "overview") loadDashboard();
  }

  /* ==================== 3. PRODUCTS & CATEGORIES ==================== */

  async function loadProductsAndCategories() {
    var results = await Promise.all([
      Api.adminPost("adminListProducts", {}),
      Api.adminPost("adminListCategories", {}),
    ]);

    if (results[0] && results[0].ok && results[0].data) {
      state.products = results[0].data.products || [];
    }
    if (results[1] && results[1].ok && results[1].data) {
      state.categories = results[1].data.categories || [];
    }

    renderProductsTable();
    renderCategoriesTable();
  }

  function renderProductsTable() {
    var tbody = document.getElementById("products-tbody");
    if (!tbody) return;

    var search = ((document.getElementById("products-search") || {}).value || "").trim().toLowerCase();
    var catFilter = (document.getElementById("products-category-filter") || {}).value || "All";

    // Populate category filter select
    var catSelect = document.getElementById("products-category-filter");
    if (catSelect) {
      var currentVal = catSelect.value || "All";
      var opts = ['<option value="All">All Categories</option>'].concat(
        state.categories.map(function (c) {
          return '<option value="' + esc(c.name) + '"' + (c.name === currentVal ? " selected" : "") + '>' + esc(c.name) + '</option>';
        })
      );
      catSelect.innerHTML = opts.join("");
    }

    var filtered = state.products.filter(function (p) {
      if (catFilter !== "All" && p.category !== catFilter) return false;
      if (search) {
        var hay = (p.name + " " + p.category + " " + p.sku + " " + p.description).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="table-empty">No products match your filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map(function (p) {
        var imgSrc = CFG.resolveFallbackImage(p);
        return (
          '<tr>' +
            '<td><img src="' + esc(imgSrc) + '" alt="' + esc(p.name) + '" class="prod-thumb" onerror="this.onerror=null;this.src=\'images/hero-spread.jpg\';" /></td>' +
            '<td><strong>' + esc(p.name) + '</strong><small class="cell-sub">' + esc(p.id) + (p.badge ? ' · ' + esc(p.badge) : '') + '</small></td>' +
            '<td>' + esc(p.category) + '</td>' +
            '<td><span class="veg-dot ' + (p.isVeg ? 'veg' : 'nonveg') + '"></span> ' + (p.isVeg ? 'Veg' : 'Non-Veg') + '</td>' +
            '<td><strong>' + esc(Api.formatNpr(p.price)) + '</strong>' +
              (p.originalPrice ? '<small class="cell-sub">Orig: ' + esc(Api.formatNpr(p.originalPrice)) + '</small>' : '') +
            '</td>' +
            '<td>' +
              '<button type="button" class="toggle-pill ' + (p.available ? 'on' : 'off') + '" data-toggle-product="' + esc(p.id) + '" data-next-avail="' + (!p.available) + '">' +
                (p.available ? 'Available' : 'Disabled') +
              '</button>' +
            '</td>' +
            '<td><button type="button" class="btn-mini" data-edit-product="' + esc(p.id) + '">Edit / Photo</button></td>' +
          '</tr>'
        );
      })
      .join("");
  }

  function renderCategoriesTable() {
    var tbody = document.getElementById("categories-tbody");
    if (!tbody) return;
    if (state.categories.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="table-empty">No categories found.</td></tr>';
      return;
    }
    tbody.innerHTML = state.categories
      .map(function (c) {
        return (
          '<tr>' +
            '<td><strong>' + esc(c.name) + '</strong><small class="cell-sub">' + esc(c.id) + '</small></td>' +
            '<td>' + esc(c.description || "—") + '</td>' +
            '<td>' + esc(c.displayOrder) + '</td>' +
            '<td><span class="badge ' + (c.active ? 'badge-green' : 'badge-muted') + '">' + (c.active ? 'Active' : 'Hidden') + '</span></td>' +
            '<td><button type="button" class="btn-mini" data-edit-category="' + esc(c.id) + '">Edit</button></td>' +
          '</tr>'
        );
      })
      .join("");
  }

  function openProductModal(productId) {
    var modal = document.getElementById("product-modal");
    var titleEl = document.getElementById("product-modal-title");
    var catSelect = document.getElementById("prod-category-id");
    if (!modal) return;

    catSelect.innerHTML = state.categories
      .map(function (c) {
        return '<option value="' + esc(c.id) + '" data-name="' + esc(c.name) + '">' + esc(c.name) + '</option>';
      })
      .join("");

    var prod = productId
      ? state.products.find(function (p) { return p.id === productId; })
      : null;

    titleEl.textContent = prod ? "Edit Product (" + prod.id + ")" : "Add New Product";
    setVal("prod-id", prod ? prod.id : "");
    setVal("prod-name", prod ? prod.name : "");
    setVal("prod-sku", prod ? prod.sku : "");
    if (prod) {
      catSelect.value = prod.categoryId || "";
    }
    setVal("prod-price", prod ? prod.price : "");
    setVal("prod-original-price", prod && prod.originalPrice ? prod.originalPrice : "");
    setVal("prod-description", prod ? prod.description : "");
    setVal("prod-badge", prod ? prod.badge : "");
    setVal("prod-order", prod ? prod.displayOrder : state.products.length + 1);
    setVal("prod-image-url", prod ? prod.image : "");
    setChecked("prod-is-veg", prod ? prod.isVeg : false);
    setChecked("prod-available", prod ? prod.available : true);
    setChecked("prod-featured", prod ? prod.featured : false);

    var preview = document.getElementById("prod-image-preview");
    var fileInput = document.getElementById("prod-image-file");
    var uploadStatus = document.getElementById("prod-upload-status");
    if (fileInput) fileInput.value = "";
    if (uploadStatus) uploadStatus.textContent = "";
    if (preview) {
      if (prod && prod.image) {
        preview.src = prod.image;
        preview.hidden = false;
      } else {
        preview.hidden = true;
      }
    }

    modal.hidden = false;
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("Failed to read file.")); };
      reader.readAsDataURL(file);
    });
  }

  async function handleImageFileSelect(file) {
    if (!file) return;
    var statusEl = document.getElementById("prod-upload-status");
    var previewEl = document.getElementById("prod-image-preview");
    var productId = (document.getElementById("prod-id").value || "").trim();

    if (file.size > 5 * 1024 * 1024) {
      if (statusEl) {
        statusEl.textContent = "Image must be 5 MB or smaller.";
        statusEl.className = "coupon-feedback error";
      }
      return;
    }

    if (statusEl) {
      statusEl.textContent = "Uploading photo to Google Drive...";
      statusEl.className = "coupon-feedback";
    }

    try {
      var dataUrl = await readFileAsDataUrl(file);
      var base64Data = dataUrl.indexOf(",") !== -1 ? dataUrl.split(",")[1] : dataUrl;

      var res = await Api.adminPost("adminUploadProductImage", {
        productId: productId,
        fileName: file.name,
        mimeType: file.type,
        base64Data: base64Data,
      });

      if (!res || !res.ok || !res.data) {
        if (statusEl) {
          statusEl.textContent = (res && res.error) || "Upload failed.";
          statusEl.className = "coupon-feedback error";
        }
        return;
      }

      setVal("prod-image-url", res.data.imageUrl);
      if (previewEl) {
        previewEl.src = res.data.imageUrl;
        previewEl.hidden = false;
      }
      if (statusEl) {
        statusEl.textContent = "Uploaded to Google Drive!" + (productId ? " Linked to " + productId + "." : " Save product to apply.");
        statusEl.className = "coupon-feedback success";
      }
      showToast("Food image uploaded to Google Drive!");
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = err.message || "Could not upload image.";
        statusEl.className = "coupon-feedback error";
      }
    }
  }

  async function handleProductSave(e) {
    e.preventDefault();
    var catSelect = document.getElementById("prod-category-id");
    var selectedOpt = catSelect.options[catSelect.selectedIndex];
    var categoryName = selectedOpt ? selectedOpt.dataset.name || selectedOpt.textContent : "";

    var payload = {
      id: (document.getElementById("prod-id").value || "").trim(),
      name: (document.getElementById("prod-name").value || "").trim(),
      sku: (document.getElementById("prod-sku").value || "").trim(),
      categoryId: catSelect.value,
      category: categoryName,
      price: Number(document.getElementById("prod-price").value),
      originalPrice: (document.getElementById("prod-original-price").value || "").trim(),
      description: (document.getElementById("prod-description").value || "").trim(),
      badge: (document.getElementById("prod-badge").value || "").trim(),
      displayOrder: Number(document.getElementById("prod-order").value) || 100,
      image: (document.getElementById("prod-image-url").value || "").trim(),
      isVeg: document.getElementById("prod-is-veg").checked,
      available: document.getElementById("prod-available").checked,
      featured: document.getElementById("prod-featured").checked,
    };

    var res = await Api.adminPost("adminSaveProduct", payload);
    if (!res || !res.ok) {
      showToast((res && res.error) || "Could not save product.", true);
      return;
    }

    document.getElementById("product-modal").hidden = true;
    showToast("Product saved successfully!");
    loadProductsAndCategories();
  }

  function openCategoryModal(categoryId) {
    var modal = document.getElementById("category-modal");
    var titleEl = document.getElementById("category-modal-title");
    if (!modal) return;

    var cat = categoryId
      ? state.categories.find(function (c) { return c.id === categoryId; })
      : null;

    titleEl.textContent = cat ? "Edit Category (" + cat.id + ")" : "Add Category";
    setVal("cat-id", cat ? cat.id : "");
    setVal("cat-name", cat ? cat.name : "");
    setVal("cat-description", cat ? cat.description : "");
    setVal("cat-order", cat ? cat.displayOrder : state.categories.length + 1);
    setChecked("cat-active", cat ? cat.active : true);
    modal.hidden = false;
  }

  async function handleCategorySave(e) {
    e.preventDefault();
    var res = await Api.adminPost("adminSaveCategory", {
      id: (document.getElementById("cat-id").value || "").trim(),
      name: (document.getElementById("cat-name").value || "").trim(),
      description: (document.getElementById("cat-description").value || "").trim(),
      displayOrder: Number(document.getElementById("cat-order").value) || 1,
      active: document.getElementById("cat-active").checked,
    });
    if (!res || !res.ok) {
      showToast((res && res.error) || "Could not save category.", true);
      return;
    }
    document.getElementById("category-modal").hidden = true;
    showToast("Category saved!");
    loadProductsAndCategories();
  }

  /* ==================== 4. COUPONS ==================== */

  async function loadCoupons() {
    var tbody = document.getElementById("coupons-tbody");
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="table-empty">Loading coupons...</td></tr>';

    var res = await Api.adminPost("adminListCoupons", {});
    if (!res || !res.ok || !res.data) {
      if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="table-empty">' + esc((res && res.error) || "Could not load coupons.") + '</td></tr>';
      return;
    }

    state.coupons = res.data.coupons || [];
    if (state.coupons.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No coupons created yet. Click <strong>+ New Coupon</strong> to create one.</td></tr>';
      return;
    }

    tbody.innerHTML = state.coupons
      .map(function (c) {
        var valLabel = c.discountType === "PERCENTAGE" ? c.discountValue + "% OFF" : Api.formatNpr(c.discountValue) + " OFF";
        var dates = (c.startDate || "Now") + " → " + (c.expiryDate || "No expiry");
        var usage = c.usedCount + (c.usageLimit > 0 ? " / " + c.usageLimit : " / ∞");
        return (
          '<tr>' +
            '<td><strong>' + esc(c.code) + '</strong><small class="cell-sub">' + esc(c.description || "") + '</small></td>' +
            '<td>' + esc(valLabel) + (c.maxDiscount > 0 ? '<small class="cell-sub">Max: ' + esc(Api.formatNpr(c.maxDiscount)) + '</small>' : '') + '</td>' +
            '<td>' + esc(Api.formatNpr(c.minOrderValue)) + '</td>' +
            '<td><small>' + esc(dates) + '</small></td>' +
            '<td>' + esc(usage) + '</td>' +
            '<td>' +
              '<button type="button" class="toggle-pill ' + (c.active ? 'on' : 'off') + '" data-toggle-coupon="' + esc(c.id) + '" data-next-active="' + (!c.active) + '">' +
                (c.active ? 'Active' : 'Inactive') +
              '</button>' +
            '</td>' +
            '<td><button type="button" class="btn-mini" data-edit-coupon="' + esc(c.id) + '">Edit</button></td>' +
          '</tr>'
        );
      })
      .join("");
  }

  function openCouponModal(couponId) {
    var modal = document.getElementById("coupon-modal");
    var titleEl = document.getElementById("coupon-modal-title");
    if (!modal) return;

    var cpn = couponId
      ? state.coupons.find(function (c) { return c.id === couponId; })
      : null;

    titleEl.textContent = cpn ? "Edit Coupon (" + cpn.code + ")" : "Create Coupon";
    setVal("cpn-id", cpn ? cpn.id : "");
    setVal("cpn-code", cpn ? cpn.code : "");
    setVal("cpn-description", cpn ? cpn.description : "");
    setVal("cpn-type", cpn ? cpn.discountType : "PERCENTAGE");
    setVal("cpn-value", cpn ? cpn.discountValue : "");
    setVal("cpn-min-order", cpn ? cpn.minOrderValue : 0);
    setVal("cpn-max-discount", cpn ? cpn.maxDiscount : 0);
    setVal("cpn-start-date", cpn ? cpn.startDate : "");
    setVal("cpn-expiry-date", cpn ? cpn.expiryDate : "");
    setVal("cpn-usage-limit", cpn ? cpn.usageLimit : 0);
    setChecked("cpn-active", cpn ? cpn.active : true);
    modal.hidden = false;
  }

  async function handleCouponSave(e) {
    e.preventDefault();
    var res = await Api.adminPost("adminSaveCoupon", {
      id: (document.getElementById("cpn-id").value || "").trim(),
      code: (document.getElementById("cpn-code").value || "").trim().toUpperCase(),
      description: (document.getElementById("cpn-description").value || "").trim(),
      discountType: document.getElementById("cpn-type").value,
      discountValue: Number(document.getElementById("cpn-value").value),
      minOrderValue: Number(document.getElementById("cpn-min-order").value) || 0,
      maxDiscount: Number(document.getElementById("cpn-max-discount").value) || 0,
      startDate: (document.getElementById("cpn-start-date").value || "").trim(),
      expiryDate: (document.getElementById("cpn-expiry-date").value || "").trim(),
      usageLimit: Number(document.getElementById("cpn-usage-limit").value) || 0,
      active: document.getElementById("cpn-active").checked,
    });
    if (!res || !res.ok) {
      showToast((res && res.error) || "Could not save coupon.", true);
      return;
    }
    document.getElementById("coupon-modal").hidden = true;
    showToast("Coupon saved!");
    loadCoupons();
  }

  /* ==================== 5. SETTINGS, ACTIVITY & SECURITY ==================== */

  async function loadSettingsAndActivity() {
    var results = await Promise.all([
      Api.adminPost("adminGetSettings", {}),
      Api.adminPost("adminListActivity", { limit: 50 }),
    ]);

    var wrap = document.getElementById("settings-form-fields");
    if (wrap && results[0] && results[0].ok && results[0].data) {
      state.settingsList = results[0].data.settings || [];
      var editable = state.settingsList.filter(function (s) {
        return s.key !== "Max_Upload_MB";
      });

      wrap.innerHTML = editable
        .map(function (s) {
          var isBool = s.value === "TRUE" || s.value === "FALSE";
          var isLong =
            s.key.indexOf("Policy") !== -1 ||
            s.key.indexOf("Banner") !== -1 ||
            s.key.indexOf("Message") !== -1 ||
            s.key === "Payment_Methods";

          var inputHtml;
          if (isBool) {
            var checked = s.value === "TRUE";
            inputHtml =
              '<label class="inline-switch">' +
                '<input type="checkbox" data-setting-key="' + esc(s.key) + '" data-setting-bool="true"' + (checked ? " checked" : "") + ' /> ' +
                '<span>' + (checked ? "Enabled" : "Disabled") + '</span>' +
              '</label>';
          } else if (isLong) {
            inputHtml = '<textarea rows="2" data-setting-key="' + esc(s.key) + '">' + esc(s.value) + '</textarea>';
          } else {
            inputHtml = '<input type="text" data-setting-key="' + esc(s.key) + '" value="' + esc(s.value) + '" />';
          }

          return (
            '<div class="form-group">' +
              '<label>' + esc(s.key.replace(/_/g, " ")) + (!s.isPublic ? ' <span class="private-tag">Private</span>' : '') + '</label>' +
              inputHtml +
              (s.description ? '<small class="muted-small">' + esc(s.description) + '</small>' : '') +
            '</div>'
          );
        })
        .join("");
    }

    var logBody = document.getElementById("activity-log-tbody");
    if (logBody && results[1] && results[1].ok && results[1].data) {
      var logs = results[1].data.logs || [];
      logBody.innerHTML = logs.length
        ? logs
            .map(function (l) {
              return (
                '<tr>' +
                  '<td><small>' + esc(l.Timestamp) + '</small></td>' +
                  '<td>' + esc(l.Actor) + '</td>' +
                  '<td><strong>' + esc(l.Action) + '</strong></td>' +
                  '<td>' + esc(l.Entity_Type) + (l.Entity_ID ? ': ' + esc(l.Entity_ID) : '') + '</td>' +
                  '<td><small>' + esc(l.Details) + '</small></td>' +
                '</tr>'
              );
            })
            .join("")
        : '<tr><td colspan="5" class="table-empty">No activity recorded yet.</td></tr>';
    }
  }

  async function handleSettingsSave(e) {
    e.preventDefault();
    var updates = {};
    document.querySelectorAll("#settings-form-fields [data-setting-key]").forEach(function (el) {
      var key = el.dataset.settingKey;
      if (el.dataset.settingBool === "true") {
        updates[key] = Boolean(el.checked);
      } else {
        updates[key] = el.value;
      }
    });

    var res = await Api.adminPost("adminSaveSettings", { settings: updates });
    if (!res || !res.ok) {
      showToast((res && res.error) || "Failed to save settings.", true);
      return;
    }
    showToast("Business settings updated!");
    loadSettingsAndActivity();
  }

  async function handlePasswordChange(e) {
    e.preventDefault();
    var cur = document.getElementById("pw-current").value;
    var next = document.getElementById("pw-new").value;
    var conf = document.getElementById("pw-confirm").value;
    var msgEl = document.getElementById("pw-msg");

    var res = await window.FBAuth.changePassword(cur, next, conf);
    if (!res.ok) {
      if (msgEl) {
        msgEl.textContent = res.error;
        msgEl.className = "field-error";
        msgEl.hidden = false;
      }
      return;
    }

    showToast("Password updated! Please sign in again.");
    setTimeout(function () {
      window.FBAuth.logout();
    }, 1000);
  }

  /* ==================== Helpers & Wiring ==================== */

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = String(text);
  }

  function setVal(id, val) {
    var el = document.getElementById(id);
    if (el) el.value = val === undefined || val === null ? "" : String(val);
  }

  function setChecked(id, checked) {
    var el = document.getElementById(id);
    if (el) el.checked = Boolean(checked);
  }

  function bindEvents() {
    // Sidebar navigation
    document.querySelectorAll(".admin-nav-btn[data-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchTab(btn.dataset.tab);
      });
    });

    // Quick store toggles on Overview
    var btnStore = document.getElementById("toggle-store-open");
    var btnOnline = document.getElementById("toggle-online-ordering");
    var btnDelivery = document.getElementById("toggle-delivery");
    var btnPickup = document.getElementById("toggle-pickup");
    if (btnStore) btnStore.addEventListener("click", function () { quickToggleSetting("toggle-store-open", "Store_Open", "Store Open", "Store Closed"); });
    if (btnOnline) btnOnline.addEventListener("click", function () { quickToggleSetting("toggle-online-ordering", "Online_Ordering_Enabled", "Online Ordering ON", "Online Ordering OFF"); });
    if (btnDelivery) btnDelivery.addEventListener("click", function () { quickToggleSetting("toggle-delivery", "Delivery_Enabled", "Delivery ON", "Delivery OFF"); });
    if (btnPickup) btnPickup.addEventListener("click", function () { quickToggleSetting("toggle-pickup", "Pickup_Enabled", "Pickup ON", "Pickup OFF"); });

    // Orders filters
    var ordSearch = document.getElementById("orders-search");
    var ordStatus = document.getElementById("orders-status-filter");
    var ordPay = document.getElementById("orders-payment-filter");
    var ordRefresh = document.getElementById("orders-refresh-btn");
    if (ordSearch) ordSearch.addEventListener("input", loadOrders);
    if (ordStatus) ordStatus.addEventListener("change", loadOrders);
    if (ordPay) ordPay.addEventListener("change", loadOrders);
    if (ordRefresh) ordRefresh.addEventListener("click", loadOrders);

    // Products & Categories actions
    var prodSearch = document.getElementById("products-search");
    var prodCatFilter = document.getElementById("products-category-filter");
    var addProdBtn = document.getElementById("add-product-btn");
    var addCatBtn = document.getElementById("add-category-btn");
    if (prodSearch) prodSearch.addEventListener("input", renderProductsTable);
    if (prodCatFilter) prodCatFilter.addEventListener("change", renderProductsTable);
    if (addProdBtn) addProdBtn.addEventListener("click", function () { openProductModal(""); });
    if (addCatBtn) addCatBtn.addEventListener("click", function () { openCategoryModal(""); });

    var prodFile = document.getElementById("prod-image-file");
    if (prodFile) {
      prodFile.addEventListener("change", function (e) {
        var f = e.target.files && e.target.files[0];
        if (f) handleImageFileSelect(f);
      });
    }

    document.getElementById("product-form").addEventListener("submit", handleProductSave);
    document.getElementById("category-form").addEventListener("submit", handleCategorySave);

    // Coupons
    var addCpnBtn = document.getElementById("add-coupon-btn");
    if (addCpnBtn) addCpnBtn.addEventListener("click", function () { openCouponModal(""); });
    document.getElementById("coupon-form").addEventListener("submit", handleCouponSave);

    // Settings & Password
    document.getElementById("settings-form").addEventListener("submit", handleSettingsSave);
    document.getElementById("change-password-form").addEventListener("submit", handlePasswordChange);

    // Global delegated buttons inside tables
    document.addEventListener("click", async function (e) {
      var openOrderBtn = e.target.closest("[data-open-order]");
      if (openOrderBtn) {
        openOrderModal(openOrderBtn.dataset.openOrder);
        return;
      }

      var editProdBtn = e.target.closest("[data-edit-product]");
      if (editProdBtn) {
        openProductModal(editProdBtn.dataset.editProduct);
        return;
      }

      var toggleProdBtn = e.target.closest("[data-toggle-product]");
      if (toggleProdBtn) {
        var pid = toggleProdBtn.dataset.toggleProduct;
        var avail = toggleProdBtn.dataset.nextAvail === "true";
        var r = await Api.adminPost("adminToggleProduct", { id: pid, available: avail });
        if (r && r.ok) {
          showToast("Product " + (avail ? "enabled" : "disabled"));
          loadProductsAndCategories();
        } else {
          showToast((r && r.error) || "Failed to update product.", true);
        }
        return;
      }

      var editCatBtn = e.target.closest("[data-edit-category]");
      if (editCatBtn) {
        openCategoryModal(editCatBtn.dataset.editCategory);
        return;
      }

      var editCpnBtn = e.target.closest("[data-edit-coupon]");
      if (editCpnBtn) {
        openCouponModal(editCpnBtn.dataset.editCoupon);
        return;
      }

      var toggleCpnBtn = e.target.closest("[data-toggle-coupon]");
      if (toggleCpnBtn) {
        var cid = toggleCpnBtn.dataset.toggleCoupon;
        var active = toggleCpnBtn.dataset.nextActive === "true";
        var cr = await Api.adminPost("adminToggleCoupon", { id: cid, active: active });
        if (cr && cr.ok) {
          showToast("Coupon " + (active ? "activated" : "deactivated"));
          loadCoupons();
        } else {
          showToast((cr && cr.error) || "Failed to update coupon.", true);
        }
        return;
      }

      if (e.target.closest("[data-close-modal]")) {
        var modal = e.target.closest(".modal");
        if (modal) modal.hidden = true;
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    bindEvents();
    window.FBAuth.init({
      onLogin: function () {
        switchTab("overview");
      },
      onLogout: function () {
        state.orders = [];
        state.products = [];
        state.coupons = [];
      },
    });
  });

  return {
    switchTab: switchTab,
  };
})();
