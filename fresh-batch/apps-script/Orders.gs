/**
 * Fresh Batch — Server-Side Order Management & Dashboard Analytics (Orders.gs)
 *
 * Guarantees:
 * - Recalculates all prices, delivery fees, and coupon discounts strictly on the backend.
 * - Never trusts client-sent prices or discounts.
 * - Prevents duplicate submissions using idempotency keys (CacheService + Orders sheet).
 * - Generates unique Order IDs in Asia/Kathmandu timezone (FB-YYYYMMDD-XXXX).
 * - Saves atomically across Orders, Order_Items, Payments, and Coupons.Used_Count.
 * - Sends Gmail notifications only after database save succeeds.
 */

var FBOrders = (function () {
  function inList_(list, value) {
    return list.indexOf(value) !== -1;
  }

  function appendStatusHistory_(existingJson, status, actor, note) {
    var history = FBDatabase.parseJsonSafe_(existingJson, []);
    if (!Array.isArray(history)) history = [];
    history.push({
      status: status,
      at: FBDatabase.nowKathmandu_(),
      by: actor || "system",
      note: note || ""
    });
    // Keep last 30 entries so cell stays well below Sheets 50k char limit
    if (history.length > 30) {
      history = history.slice(history.length - 30);
    }
    return JSON.stringify(history);
  }

  function createOrder(payload, meta) {
    if (!payload || typeof payload !== "object") {
      return { ok: false, code: "INVALID_REQUEST", error: "Order payload is required." };
    }

    var ipHash = FBSecurity.hashIp(meta && meta.ip ? meta.ip : "unknown");
    var rate = FBSecurity.checkRateLimit(
      "order_" + ipHash,
      FB_SESSION_CONFIG.MAX_ORDERS_PER_WINDOW,
      FB_SESSION_CONFIG.ORDER_RATE_WINDOW_SECONDS
    );
    if (!rate.allowed) {
      return {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many order submissions in a short period. Please wait a few minutes or contact us on WhatsApp."
      };
    }

    // 1. Duplicate submission protection via Idempotency-Key
    var idempotencyKey = FBSecurity.sanitizeId(payload.idempotencyKey || "", 80);
    var cache = CacheService.getScriptCache();
    if (idempotencyKey) {
      var cachedOrderId = cache.get(FB_PROP_KEYS.IDEMPOTENCY_PREFIX + idempotencyKey);
      if (cachedOrderId) {
        var existingOrder = FBDatabase.findById_("Orders", "Order_ID", cachedOrderId);
        if (existingOrder) {
          return {
            ok: true,
            data: buildOrderConfirmationPayload_(existingOrder, true)
          };
        }
      }
    }

    // 2. Store & fulfillment rules from Settings
    var settingsMap = FBMenu.getSettingsMap_(false);
    var publicSettings = FBMenu.formatPublicSettings_(settingsMap);

    if (!publicSettings.storeOpen) {
      return {
        ok: false,
        code: "STORE_CLOSED",
        error: publicSettings.closedMessage || "Fresh Batch is currently closed for online orders."
      };
    }
    if (!publicSettings.onlineOrderingEnabled) {
      return {
        ok: false,
        code: "STORE_CLOSED",
        error: "Online ordering is temporarily paused. Please contact us on WhatsApp."
      };
    }

    // 3. Validate customer inputs
    var customerName = FBSecurity.safeSheetText(payload.customerName, 100);
    if (customerName.length < 2) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Please enter your full name (at least 2 characters)." };
    }

    var customerPhone = FBSecurity.sanitizeNepalPhone(payload.customerPhone);
    if (!customerPhone) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Please enter a valid 10-digit Nepal mobile number (e.g. 98XXXXXXXX)."
      };
    }

    var customerEmailRaw = String(payload.customerEmail || "").trim();
    var customerEmail = customerEmailRaw ? FBSecurity.sanitizeEmail(customerEmailRaw) : "";
    if (customerEmailRaw && !customerEmail) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Please enter a valid email address or leave it blank." };
    }

    var fulfillmentRaw = String(payload.fulfillmentType || "Delivery").trim();
    var fulfillmentType = fulfillmentRaw === "Pickup" || fulfillmentRaw === "Self-Pickup" ? "Pickup" : "Delivery";

    if (fulfillmentType === "Delivery" && !publicSettings.deliveryEnabled) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Delivery is currently unavailable. Please choose Self-Pickup." };
    }
    if (fulfillmentType === "Pickup" && !publicSettings.pickupEnabled) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Self-pickup is currently unavailable. Please choose Delivery." };
    }

    var deliveryAddress = FBSecurity.safeSheetText(payload.deliveryAddress || "", 300);
    var landmark = FBSecurity.safeSheetText(payload.landmark || "", 180);
    if (fulfillmentType === "Delivery" && deliveryAddress.length < 3 && landmark.length < 3) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Please provide your delivery address or nearest landmark."
      };
    }

    var orderNotes = FBSecurity.safeSheetText(payload.orderNotes || "", 400);
    var spiceRaw = String(payload.spiceLevel || "Regular").trim();
    var spiceLevel = inList_(FB_SPICE_LEVELS, spiceRaw) ? spiceRaw : "Regular";

    var paymentMethod = String(payload.paymentMethod || "").trim();
    if (!inList_(publicSettings.paymentMethods, paymentMethod)) {
      paymentMethod = publicSettings.paymentMethods[0] || "Cash on Delivery";
    }

    var rawItems = Array.isArray(payload.items) ? payload.items : [];
    if (rawItems.length === 0) {
      return { ok: false, code: "EMPTY_CART", error: "Your cart is empty." };
    }
    if (rawItems.length > 30) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Too many distinct items in a single order." };
    }

    var couponCodeInput = FBSecurity.sanitizeCouponCode(payload.couponCode || "");

    // 4. Atomic write lock: recalculate prices, validate coupon, save Orders + Order_Items + Payments
    var savedResult;
    try {
      savedResult = FBDatabase.withWriteLock_(function () {
        // Double-check idempotency key inside lock against recent Orders
        if (idempotencyKey) {
          var matches = FBDatabase.findRows_("Orders", function (r) {
            return String(r.Idempotency_Key || "").trim() === idempotencyKey;
          });
          if (matches.length > 0) {
            return {
              ok: true,
              data: buildOrderConfirmationPayload_(matches[0], true)
            };
          }
        }

        var allProducts = FBDatabase.readAllRows_("Products");
        var productById = Object.create(null);
        for (var p = 0; p < allProducts.length; p++) {
          var pid = String(allProducts[p].Product_ID || "").trim();
          if (pid) productById[pid] = allProducts[p];
        }

        // Consolidate quantities by Product_ID and validate against authoritative DB
        var qtyByProductId = Object.create(null);
        var orderedProductIds = [];
        for (var i = 0; i < rawItems.length; i++) {
          var entry = rawItems[i];
          var prodId = FBSecurity.sanitizeId(entry && entry.productId, 40);
          var qty = Math.floor(FBDatabase.toNumber_(entry && entry.qty, 0));
          if (!prodId || qty <= 0) {
            return {
              ok: false,
              code: "VALIDATION_ERROR",
              error: "Invalid item or quantity in cart."
            };
          }
          var product = productById[prodId];
          if (!product) {
            return {
              ok: false,
              code: "VALIDATION_ERROR",
              error: "One of the selected items is no longer on the menu."
            };
          }
          if (!FBDatabase.toBool_(product.Available)) {
            return {
              ok: false,
              code: "VALIDATION_ERROR",
              error: "'" + product.Name + "' is currently sold out. Please update your cart."
            };
          }
          if (!qtyByProductId[prodId]) {
            qtyByProductId[prodId] = 0;
            orderedProductIds.push(prodId);
          }
          qtyByProductId[prodId] += qty;
          if (qtyByProductId[prodId] > 50) {
            return {
              ok: false,
              code: "VALIDATION_ERROR",
              error: "Maximum 50 of any single item per online order."
            };
          }
        }

        var now = FBDatabase.nowKathmandu_();
        var orderId = FBDatabase.generateOrderIdUnlocked_();
        var computedItems = [];
        var subtotal = 0;

        for (var k = 0; k < orderedProductIds.length; k++) {
          var id = orderedProductIds[k];
          var prod = productById[id];
          var q = qtyByProductId[id];
          var unitPrice = Math.max(0, Math.round(FBDatabase.toNumber_(prod.Price, 0)));
          var lineTotal = unitPrice * q;
          subtotal += lineTotal;
          computedItems.push({
            Order_Item_ID: FBDatabase.generateId_("OIT"),
            Order_ID: orderId,
            Product_ID: id,
            Product_Name: String(prod.Name || ""),
            Category_Name: String(prod.Category_Name || ""),
            Quantity: q,
            Unit_Price: unitPrice,
            Line_Total: lineTotal,
            Created_At: now
          });
        }

        if (subtotal <= 0) {
          return { ok: false, code: "VALIDATION_ERROR", error: "Order subtotal must be greater than zero." };
        }

        // Validate and calculate coupon discount on backend
        var appliedCouponCode = "";
        var discountAmount = 0;
        if (couponCodeInput) {
          var couponEval = FBCoupons.evaluateCoupon_(couponCodeInput, subtotal);
          if (!couponEval.valid) {
            return {
              ok: false,
              code: couponEval.code,
              error: couponEval.error
            };
          }
          appliedCouponCode = couponEval.coupon.code;
          discountAmount = couponEval.discountAmount;
        }

        // Calculate delivery fee from Settings
        var deliveryCharge = 0;
        if (fulfillmentType === "Delivery") {
          var freeMin = Math.max(0, publicSettings.freeDeliveryMin);
          if (freeMin > 0 && subtotal >= freeMin) {
            deliveryCharge = 0;
          } else {
            deliveryCharge = Math.max(0, Math.round(publicSettings.deliveryCharge));
          }
        }

        var totalAmount = Math.max(0, subtotal + deliveryCharge - discountAmount);
        var statusHistory = appendStatusHistory_("[]", "New", "customer", "Order placed on website");

        var orderRecord = {
          Order_ID: orderId,
          Created_At: now,
          Updated_At: now,
          Customer_Name: customerName,
          Customer_Phone: customerPhone,
          Customer_Email: customerEmail,
          Fulfillment_Type: fulfillmentType,
          Delivery_Address: fulfillmentType === "Delivery" ? deliveryAddress : "Self-Pickup (Baneshwor)",
          Landmark: landmark,
          Order_Notes: orderNotes,
          Spice_Level: spiceLevel,
          Payment_Method: paymentMethod,
          Coupon_Code: appliedCouponCode,
          Subtotal: subtotal,
          Delivery_Charge: deliveryCharge,
          Discount_Amount: discountAmount,
          Total_Amount: totalAmount,
          Order_Status: "New",
          Payment_Status: "Unpaid",
          Source: "Website",
          Idempotency_Key: idempotencyKey,
          Email_Sent: false,
          WhatsApp_Inquiry: false,
          Status_History: statusHistory
        };

        // Write Orders header row
        FBDatabase.insertRowUnlocked_("Orders", orderRecord);

        // Write Order_Items snapshot rows (order-time prices)
        for (var m = 0; m < computedItems.length; m++) {
          FBDatabase.insertRowUnlocked_("Order_Items", computedItems[m]);
        }

        // Write initial Payment row
        var paymentRecord = FBPayments.createInitialPaymentUnlocked_(orderRecord);

        // Increment coupon usage count if applied
        if (appliedCouponCode) {
          FBCoupons.incrementUsageUnlocked_(appliedCouponCode);
        }

        // Cache idempotency result for 10 minutes
        if (idempotencyKey) {
          cache.put(FB_PROP_KEYS.IDEMPOTENCY_PREFIX + idempotencyKey, orderId, 600);
        }

        return {
          ok: true,
          orderRecord: orderRecord,
          computedItems: computedItems,
          paymentRecord: paymentRecord
        };
      }, 15000);
    } catch (lockErr) {
      return {
        ok: false,
        code: "DB_BUSY",
        error: lockErr.message || "Could not save order right now. Please try again."
      };
    }

    if (!savedResult.ok) {
      return savedResult;
    }

    // Return duplicate result immediately without sending duplicate emails
    if (!savedResult.orderRecord) {
      return savedResult;
    }

    // 5. Send Gmail notification AFTER database save succeeds (never blocks order confirmation)
    var emailRes = { ownerEmailSent: false, customerEmailSent: false, error: "" };
    try {
      emailRes = FBNotifications.sendNewOrderNotifications_(
        savedResult.orderRecord,
        savedResult.computedItems,
        settingsMap
      );
      if (emailRes.ownerEmailSent || emailRes.customerEmailSent) {
        FBDatabase.updateRowById_("Orders", "Order_ID", savedResult.orderRecord.Order_ID, {
          Email_Sent: true
        });
        savedResult.orderRecord.Email_Sent = true;
      }
    } catch (mailErr) {
      emailRes.error = String(mailErr);
    }

    FBSecurity.logActivity(
      "customer",
      "CREATE_ORDER",
      "order",
      savedResult.orderRecord.Order_ID,
      {
        total: savedResult.orderRecord.Total_Amount,
        fulfillment: savedResult.orderRecord.Fulfillment_Type,
        itemsCount: savedResult.computedItems.length,
        coupon: savedResult.orderRecord.Coupon_Code || ""
      },
      ipHash
    );

    var confirmation = buildOrderConfirmationPayload_(savedResult.orderRecord, false);
    confirmation.items = savedResult.computedItems.map(function (it) {
      return {
        productId: it.Product_ID,
        name: it.Product_Name,
        qty: it.Quantity,
        unitPrice: it.Unit_Price,
        lineTotal: it.Line_Total
      };
    });
    confirmation.payment = savedResult.paymentRecord;
    confirmation.emailNotificationSent = Boolean(emailRes.ownerEmailSent || emailRes.customerEmailSent);

    return { ok: true, data: confirmation };
  }

  function buildOrderConfirmationPayload_(orderRow, duplicatePrevented) {
    return {
      orderId: String(orderRow.Order_ID || ""),
      createdAt: String(orderRow.Created_At || ""),
      customerName: String(orderRow.Customer_Name || ""),
      customerPhone: String(orderRow.Customer_Phone || ""),
      fulfillmentType: String(orderRow.Fulfillment_Type || ""),
      deliveryAddress: String(orderRow.Delivery_Address || ""),
      landmark: String(orderRow.Landmark || ""),
      paymentMethod: String(orderRow.Payment_Method || ""),
      paymentStatus: String(orderRow.Payment_Status || "Unpaid"),
      orderStatus: String(orderRow.Order_Status || "New"),
      couponCode: String(orderRow.Coupon_Code || ""),
      subtotal: FBDatabase.toNumber_(orderRow.Subtotal, 0),
      deliveryCharge: FBDatabase.toNumber_(orderRow.Delivery_Charge, 0),
      discountAmount: FBDatabase.toNumber_(orderRow.Discount_Amount, 0),
      totalAmount: FBDatabase.toNumber_(orderRow.Total_Amount, 0),
      duplicatePrevented: Boolean(duplicatePrevented)
    };
  }

  /**
   * Public order lookup: requires BOTH Order ID AND matching customer phone.
   */
  function trackOrderPublic(payload) {
    var orderId = FBSecurity.sanitizeId(payload && payload.orderId, 40);
    var phone = FBSecurity.sanitizeNepalPhone(payload && payload.phone);

    if (!orderId || !phone) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Please enter both your Order ID and the phone number used for the order."
      };
    }

    var order = FBDatabase.findById_("Orders", "Order_ID", orderId);
    if (!order || !FBSecurity.constantTimeEquals(String(order.Customer_Phone || "").trim(), phone)) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "No order matched that Order ID and phone number."
      };
    }

    var items = FBDatabase.findRows_("Order_Items", function (r) {
      return String(r.Order_ID || "").trim() === orderId;
    }).map(function (it) {
      return {
        name: String(it.Product_Name || ""),
        qty: FBDatabase.toNumber_(it.Quantity, 0),
        unitPrice: FBDatabase.toNumber_(it.Unit_Price, 0),
        lineTotal: FBDatabase.toNumber_(it.Line_Total, 0)
      };
    });

    return {
      ok: true,
      data: {
        orderId: order.Order_ID,
        createdAt: order.Created_At,
        updatedAt: order.Updated_At,
        fulfillmentType: order.Fulfillment_Type,
        orderStatus: order.Order_Status,
        paymentMethod: order.Payment_Method,
        paymentStatus: order.Payment_Status,
        subtotal: FBDatabase.toNumber_(order.Subtotal, 0),
        deliveryCharge: FBDatabase.toNumber_(order.Delivery_Charge, 0),
        discountAmount: FBDatabase.toNumber_(order.Discount_Amount, 0),
        totalAmount: FBDatabase.toNumber_(order.Total_Amount, 0),
        statusHistory: FBDatabase.parseJsonSafe_(order.Status_History, []),
        items: items
      }
    };
  }

  /* -------------------- Admin Order & Dashboard Operations -------------------- */

  function adminListOrders(payload) {
    var statusFilter = String((payload && payload.status) || "").trim();
    var paymentFilter = String((payload && payload.paymentStatus) || "").trim();
    var search = String((payload && payload.search) || "").trim().toLowerCase();
    var limit = Math.min(Math.max(Number(payload && payload.limit) || 100, 1), 500);

    var orders = FBDatabase.readAllRows_("Orders");
    var allItems = FBDatabase.readAllRows_("Order_Items");
    var itemsByOrder = Object.create(null);

    for (var i = 0; i < allItems.length; i++) {
      var oid = String(allItems[i].Order_ID || "").trim();
      if (!oid) continue;
      if (!itemsByOrder[oid]) itemsByOrder[oid] = [];
      itemsByOrder[oid].push({
        productId: allItems[i].Product_ID,
        name: allItems[i].Product_Name,
        qty: FBDatabase.toNumber_(allItems[i].Quantity, 0),
        unitPrice: FBDatabase.toNumber_(allItems[i].Unit_Price, 0),
        lineTotal: FBDatabase.toNumber_(allItems[i].Line_Total, 0)
      });
    }

    var filtered = orders.filter(function (o) {
      if (statusFilter && statusFilter !== "All" && String(o.Order_Status || "") !== statusFilter) {
        return false;
      }
      if (paymentFilter && paymentFilter !== "All" && String(o.Payment_Status || "") !== paymentFilter) {
        return false;
      }
      if (search) {
        var hay = [
          o.Order_ID, o.Customer_Name, o.Customer_Phone,
          o.Delivery_Address, o.Landmark, o.Coupon_Code
        ].join(" ").toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    filtered.reverse();

    var formatted = filtered.slice(0, limit).map(function (o) {
      var id = String(o.Order_ID || "");
      return {
        orderId: id,
        createdAt: o.Created_At,
        updatedAt: o.Updated_At,
        customerName: o.Customer_Name,
        customerPhone: o.Customer_Phone,
        customerEmail: o.Customer_Email,
        fulfillmentType: o.Fulfillment_Type,
        deliveryAddress: o.Delivery_Address,
        landmark: o.Landmark,
        orderNotes: o.Order_Notes,
        spiceLevel: o.Spice_Level,
        paymentMethod: o.Payment_Method,
        couponCode: o.Coupon_Code,
        subtotal: FBDatabase.toNumber_(o.Subtotal, 0),
        deliveryCharge: FBDatabase.toNumber_(o.Delivery_Charge, 0),
        discountAmount: FBDatabase.toNumber_(o.Discount_Amount, 0),
        totalAmount: FBDatabase.toNumber_(o.Total_Amount, 0),
        orderStatus: o.Order_Status,
        paymentStatus: o.Payment_Status,
        emailSent: FBDatabase.toBool_(o.Email_Sent),
        whatsappInquiry: FBDatabase.toBool_(o.WhatsApp_Inquiry),
        statusHistory: FBDatabase.parseJsonSafe_(o.Status_History, []),
        items: itemsByOrder[id] || []
      };
    });

    return {
      ok: true,
      data: {
        orders: formatted,
        totalMatched: filtered.length
      }
    };
  }

  function adminGetOrder(payload) {
    var orderId = FBSecurity.sanitizeId(payload && payload.orderId, 40);
    if (!orderId) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Order ID is required." };
    }
    var order = FBDatabase.findById_("Orders", "Order_ID", orderId);
    if (!order) {
      return { ok: false, code: "NOT_FOUND", error: "Order not found." };
    }
    var items = FBDatabase.findRows_("Order_Items", function (r) {
      return String(r.Order_ID || "").trim() === orderId;
    });
    var payments = FBPayments.getPaymentsForOrder_(orderId);

    return {
      ok: true,
      data: {
        order: order,
        items: items,
        payments: payments,
        statusHistory: FBDatabase.parseJsonSafe_(order.Status_History, [])
      }
    };
  }

  function adminUpdateOrderStatus(session, payload) {
    var orderId = FBSecurity.sanitizeId(payload && payload.orderId, 40);
    var nextStatus = String((payload && payload.orderStatus) || "").trim();
    var note = FBSecurity.safeSheetText((payload && payload.note) || "", 200);

    if (!orderId) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Order ID is required." };
    }
    if (!inList_(FB_ORDER_STATUSES, nextStatus)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid order status. Allowed: " + FB_ORDER_STATUSES.join(", ")
      };
    }

    return FBDatabase.withWriteLock_(function () {
      var existing = FBDatabase.findById_("Orders", "Order_ID", orderId);
      if (!existing) {
        return { ok: false, code: "NOT_FOUND", error: "Order not found." };
      }

      var now = FBDatabase.nowKathmandu_();
      var nextHistory = appendStatusHistory_(existing.Status_History, nextStatus, session.username, note);
      var updated = FBDatabase.updateRowByIdUnlocked_("Orders", "Order_ID", orderId, {
        Order_Status: nextStatus,
        Status_History: nextHistory,
        Updated_At: now
      });

      FBSecurity.logActivity(session.username, "UPDATE_ORDER_STATUS", "order", orderId, {
        from: existing.Order_Status,
        to: nextStatus,
        note: note
      });

      return {
        ok: true,
        data: {
          orderId: orderId,
          orderStatus: updated.Order_Status,
          statusHistory: FBDatabase.parseJsonSafe_(updated.Status_History, []),
          updatedAt: updated.Updated_At
        }
      };
    });
  }

  function adminDashboardStats() {
    var today = FBDatabase.todayKathmandu_();
    var orders = FBDatabase.readAllRows_("Orders");
    var products = FBDatabase.readAllRows_("Products");
    var coupons = FBDatabase.readAllRows_("Coupons");

    var todayOrders = 0;
    var todaySales = 0;
    var totalSales = 0;
    var activeOrders = 0;
    var unpaidOrders = 0;
    var byStatus = {};

    for (var s = 0; s < FB_ORDER_STATUSES.length; s++) {
      byStatus[FB_ORDER_STATUSES[s]] = 0;
    }

    for (var i = 0; i < orders.length; i++) {
      var o = orders[i];
      var status = String(o.Order_Status || "New");
      var payStatus = String(o.Payment_Status || "Unpaid");
      var total = FBDatabase.toNumber_(o.Total_Amount, 0);
      var createdDay = String(o.Created_At || "").slice(0, 10);

      if (byStatus[status] !== undefined) byStatus[status] += 1;
      if (status !== "Cancelled") {
        totalSales += total;
        if (createdDay === today) {
          todayOrders += 1;
          todaySales += total;
        }
      }
      if (status === "New" || status === "Confirmed" || status === "Preparing" || status === "Ready" || status === "Out for Delivery") {
        activeOrders += 1;
      }
      if (payStatus === "Unpaid" || payStatus === "Partially Paid") {
        if (status !== "Cancelled") unpaidOrders += 1;
      }
    }

    var activeProducts = 0;
    for (var p = 0; p < products.length; p++) {
      if (FBDatabase.toBool_(products[p].Available)) activeProducts += 1;
    }
    var activeCoupons = 0;
    for (var c = 0; c < coupons.length; c++) {
      if (FBDatabase.toBool_(coupons[c].Active)) activeCoupons += 1;
    }

    var settings = FBMenu.formatPublicSettings_(FBMenu.getSettingsMap_(true));

    return {
      ok: true,
      data: {
        todayDate: today,
        todayOrders: todayOrders,
        todaySales: todaySales,
        totalOrders: orders.length,
        totalSales: totalSales,
        activeOrders: activeOrders,
        unpaidOrders: unpaidOrders,
        ordersByStatus: byStatus,
        totalProducts: products.length,
        activeProducts: activeProducts,
        activeCoupons: activeCoupons,
        storeOpen: settings.storeOpen,
        onlineOrderingEnabled: settings.onlineOrderingEnabled,
        deliveryEnabled: settings.deliveryEnabled,
        pickupEnabled: settings.pickupEnabled
      }
    };
  }

  return {
    createOrder: createOrder,
    trackOrderPublic: trackOrderPublic,
    adminListOrders: adminListOrders,
    adminGetOrder: adminGetOrder,
    adminUpdateOrderStatus: adminUpdateOrderStatus,
    adminDashboardStats: adminDashboardStats
  };
})();
