/**
 * Fresh Batch — Server-Side Coupon Engine & Admin Management (Coupons.gs)
 *
 * All coupon rules (active status, start/expiry dates in Asia/Kathmandu,
 * usage limits, minimum order value, percentage vs fixed discounts, and
 * maximum discount caps) are strictly evaluated on the backend.
 */

var FBCoupons = (function () {
  function isValidIsoDate_(str) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(str || "").trim());
  }

  function formatCoupon_(r) {
    return {
      id: String(r.Coupon_ID || "").trim(),
      code: String(r.Code || "").trim().toUpperCase(),
      description: String(r.Description || "").trim(),
      discountType: String(r.Discount_Type || "").trim().toUpperCase(),
      discountValue: FBDatabase.toNumber_(r.Discount_Value, 0),
      minOrderValue: Math.max(0, FBDatabase.toNumber_(r.Min_Order_Value, 0)),
      maxDiscount: Math.max(0, FBDatabase.toNumber_(r.Max_Discount, 0)),
      startDate: String(r.Start_Date || "").trim(),
      expiryDate: String(r.Expiry_Date || "").trim(),
      usageLimit: Math.max(0, Math.round(FBDatabase.toNumber_(r.Usage_Limit, 0))),
      usedCount: Math.max(0, Math.round(FBDatabase.toNumber_(r.Used_Count, 0))),
      active: FBDatabase.toBool_(r.Active),
      createdAt: String(r.Created_At || ""),
      updatedAt: String(r.Updated_At || "")
    };
  }

  /**
   * Pure backend coupon evaluation against current Asia/Kathmandu date and server subtotal.
   */
  function evaluateCoupon_(codeRaw, subtotal) {
    var code = FBSecurity.sanitizeCouponCode(codeRaw);
    var cleanSubtotal = Math.max(0, Math.round(FBDatabase.toNumber_(subtotal, 0)));

    if (!code) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "Please enter a coupon code."
      };
    }

    var rows = FBDatabase.readAllRows_("Coupons");
    var found = null;
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].Code || "").trim().toUpperCase() === code) {
        found = formatCoupon_(rows[i]);
        break;
      }
    }

    if (!found) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "Coupon code not found."
      };
    }

    if (!found.active) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "This coupon is currently inactive."
      };
    }

    var today = FBDatabase.todayKathmandu_();
    if (found.startDate && isValidIsoDate_(found.startDate) && today < found.startDate) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "This coupon is not active yet (starts " + found.startDate + ")."
      };
    }

    if (found.expiryDate && isValidIsoDate_(found.expiryDate) && today > found.expiryDate) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "This coupon expired on " + found.expiryDate + "."
      };
    }

    if (found.usageLimit > 0 && found.usedCount >= found.usageLimit) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "This coupon has reached its usage limit."
      };
    }

    if (cleanSubtotal < found.minOrderValue) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "Minimum order of NPR " + found.minOrderValue + " required for code " + found.code + "."
      };
    }

    var discount = 0;
    if (found.discountType === "PERCENTAGE") {
      var pct = Math.min(Math.max(found.discountValue, 0), 100);
      discount = Math.round((cleanSubtotal * pct) / 100);
    } else if (found.discountType === "FIXED") {
      discount = Math.round(Math.max(0, found.discountValue));
    } else {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "Coupon configuration is invalid."
      };
    }

    if (found.maxDiscount > 0 && discount > found.maxDiscount) {
      discount = found.maxDiscount;
    }
    if (discount > cleanSubtotal) {
      discount = cleanSubtotal;
    }
    if (discount <= 0) {
      return {
        valid: false,
        code: "COUPON_INVALID",
        error: "This coupon does not apply a discount to your current subtotal."
      };
    }

    return {
      valid: true,
      coupon: found,
      discountAmount: discount,
      finalAmount: Math.max(0, cleanSubtotal - discount)
    };
  }

  function validateCouponPublic(payload) {
    var code = payload && payload.code;
    var items = Array.isArray(payload && payload.items) ? payload.items : [];

    // If items are supplied, compute authoritative subtotal from Products sheet
    var subtotal = 0;
    if (items.length > 0) {
      var products = FBDatabase.readAllRows_("Products");
      var productMap = Object.create(null);
      for (var i = 0; i < products.length; i++) {
        var pid = String(products[i].Product_ID || "").trim();
        if (pid) productMap[pid] = products[i];
      }
      for (var j = 0; j < items.length; j++) {
        var line = items[j];
        var prod = productMap[FBSecurity.sanitizeId(line && line.productId, 40)];
        var qty = Math.floor(FBDatabase.toNumber_(line && line.qty, 0));
        if (!prod || !FBDatabase.toBool_(prod.Available) || qty <= 0) continue;
        subtotal += FBDatabase.toNumber_(prod.Price, 0) * Math.min(qty, 50);
      }
    } else {
      subtotal = Math.max(0, Math.round(FBDatabase.toNumber_(payload && payload.subtotal, 0)));
    }

    var res = evaluateCoupon_(code, subtotal);
    if (!res.valid) {
      return { ok: false, code: res.code, error: res.error };
    }

    return {
      ok: true,
      data: {
        code: res.coupon.code,
        description: res.coupon.description,
        discountType: res.coupon.discountType,
        discountValue: res.coupon.discountValue,
        discountAmount: res.discountAmount,
        subtotal: subtotal,
        totalAfterDiscount: res.finalAmount
      }
    };
  }

  function incrementUsageUnlocked_(couponCode) {
    var code = FBSecurity.sanitizeCouponCode(couponCode);
    if (!code) return;
    var rows = FBDatabase.readAllRows_("Coupons");
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i].Code || "").trim().toUpperCase() === code) {
        var nextCount = Math.max(0, Math.round(FBDatabase.toNumber_(rows[i].Used_Count, 0))) + 1;
        FBDatabase.updateRowByIdUnlocked_("Coupons", "Coupon_ID", rows[i].Coupon_ID, {
          Used_Count: nextCount,
          Updated_At: FBDatabase.nowKathmandu_()
        });
        return;
      }
    }
  }

  /* -------------------- Admin Coupon Management -------------------- */

  function adminListCoupons() {
    var coupons = FBDatabase.readAllRows_("Coupons").map(formatCoupon_);
    return { ok: true, data: { coupons: coupons } };
  }

  function adminSaveCoupon(session, payload) {
    var code = FBSecurity.sanitizeCouponCode(payload.code);
    if (!code || code.length < 3) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Coupon code must be at least 3 characters (A-Z, 0-9, -, _)."
      };
    }

    var discountType = String(payload.discountType || "").trim().toUpperCase();
    if (discountType !== "PERCENTAGE" && discountType !== "FIXED") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Discount type must be PERCENTAGE or FIXED."
      };
    }

    var discountValue = Number(payload.discountValue);
    if (!isFinite(discountValue) || discountValue <= 0) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Discount value must be greater than 0."
      };
    }
    if (discountType === "PERCENTAGE" && discountValue > 100) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Percentage discount cannot exceed 100%."
      };
    }

    var minOrderValue = Math.max(0, Math.round(FBDatabase.toNumber_(payload.minOrderValue, 0)));
    var maxDiscount = Math.max(0, Math.round(FBDatabase.toNumber_(payload.maxDiscount, 0)));
    var startDate = String(payload.startDate || "").trim();
    var expiryDate = String(payload.expiryDate || "").trim();

    if (startDate && !isValidIsoDate_(startDate)) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Start date must be YYYY-MM-DD." };
    }
    if (expiryDate && !isValidIsoDate_(expiryDate)) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Expiry date must be YYYY-MM-DD." };
    }
    if (startDate && expiryDate && expiryDate < startDate) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Expiry date cannot be before start date." };
    }

    var usageLimit = Math.max(0, Math.round(FBDatabase.toNumber_(payload.usageLimit, 0)));
    var active = payload.active === undefined ? true : Boolean(payload.active);
    var description = FBSecurity.safeSheetText(payload.description || "", 200);
    var couponId = FBSecurity.sanitizeId(payload.id || payload.couponId || "", 40);
    var now = FBDatabase.nowKathmandu_();

    return FBDatabase.withWriteLock_(function () {
      var all = FBDatabase.readAllRows_("Coupons");
      for (var i = 0; i < all.length; i++) {
        var existingCode = String(all[i].Code || "").trim().toUpperCase();
        var existingId = String(all[i].Coupon_ID || "").trim();
        if (existingCode === code && existingId !== couponId) {
          return {
            ok: false,
            code: "DUPLICATE_ITEM",
            error: "A coupon with code '" + code + "' already exists."
          };
        }
      }

      if (couponId) {
        var updated = FBDatabase.updateRowByIdUnlocked_("Coupons", "Coupon_ID", couponId, {
          Code: code,
          Description: description,
          Discount_Type: discountType,
          Discount_Value: discountValue,
          Min_Order_Value: minOrderValue,
          Max_Discount: maxDiscount,
          Start_Date: startDate,
          Expiry_Date: expiryDate,
          Usage_Limit: usageLimit,
          Active: active,
          Updated_At: now
        });
        if (!updated) {
          return { ok: false, code: "NOT_FOUND", error: "Coupon not found." };
        }
        FBSecurity.logActivity(session.username, "UPDATE_COUPON", "coupon", couponId, {
          code: code,
          active: active
        });
        return { ok: true, data: { coupon: formatCoupon_(updated) } };
      }

      var newId = FBDatabase.generateId_("CPN");
      var created = FBDatabase.insertRowUnlocked_("Coupons", {
        Coupon_ID: newId,
        Code: code,
        Description: description,
        Discount_Type: discountType,
        Discount_Value: discountValue,
        Min_Order_Value: minOrderValue,
        Max_Discount: maxDiscount,
        Start_Date: startDate,
        Expiry_Date: expiryDate,
        Usage_Limit: usageLimit,
        Used_Count: 0,
        Active: active,
        Created_At: now,
        Updated_At: now
      });
      FBSecurity.logActivity(session.username, "CREATE_COUPON", "coupon", newId, {
        code: code,
        discountType: discountType,
        discountValue: discountValue
      });
      return { ok: true, data: { coupon: formatCoupon_(created) } };
    });
  }

  function adminToggleCoupon(session, payload) {
    var couponId = FBSecurity.sanitizeId(payload.id || payload.couponId || "", 40);
    if (!couponId) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Coupon ID is required." };
    }
    var active = Boolean(payload.active);
    return FBDatabase.withWriteLock_(function () {
      var updated = FBDatabase.updateRowByIdUnlocked_("Coupons", "Coupon_ID", couponId, {
        Active: active,
        Updated_At: FBDatabase.nowKathmandu_()
      });
      if (!updated) {
        return { ok: false, code: "NOT_FOUND", error: "Coupon not found." };
      }
      FBSecurity.logActivity(session.username, "TOGGLE_COUPON", "coupon", couponId, {
        code: updated.Code,
        active: active
      });
      return { ok: true, data: { coupon: formatCoupon_(updated) } };
    });
  }

  return {
    formatCoupon_: formatCoupon_,
    evaluateCoupon_: evaluateCoupon_,
    validateCouponPublic: validateCouponPublic,
    incrementUsageUnlocked_: incrementUsageUnlocked_,
    adminListCoupons: adminListCoupons,
    adminSaveCoupon: adminSaveCoupon,
    adminToggleCoupon: adminToggleCoupon
  };
})();
