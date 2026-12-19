/**
 * Fresh Batch — Menu, Categories & Settings Service (Menu.gs)
 */

var FBMenu = (function () {
  function getSettingsMap_(publicOnly) {
    var rows = FBDatabase.readAllRows_("Settings");
    var map = {};
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var key = String(r.Setting_Key || "").trim();
      if (!key) continue;
      if (publicOnly && !FBDatabase.toBool_(r.Is_Public)) continue;
      map[key] = String(r.Setting_Value === undefined || r.Setting_Value === null ? "" : r.Setting_Value);
    }
    return map;
  }

  function formatPublicSettings_(rawMap) {
    var methodsRaw = rawMap.Payment_Methods || FB_PAYMENT_METHODS.join(",");
    var paymentMethods = methodsRaw
      .split(",")
      .map(function (m) { return m.trim(); })
      .filter(Boolean);

    return {
      businessName: rawMap.Business_Name || "Fresh Batch",
      tagline: rawMap.Tagline || "Fresh Cravings. Freshly Made.",
      phoneDisplay: rawMap.Phone_Display || "",
      phoneRaw: rawMap.Phone_Raw || "",
      whatsappNumber: rawMap.WhatsApp_Number || "",
      businessEmail: rawMap.Business_Email || "",
      addressFull: rawMap.Address_Full || "Baneshwor, Kathmandu, Nepal",
      areaServed: rawMap.Area_Served || "",
      openingHours: rawMap.Opening_Hours || "",
      mapsUrl: rawMap.Maps_Url || "",
      reviewUrl: rawMap.Review_Url || "",
      instagramUrl: rawMap.Instagram_Url || "",
      facebookUrl: rawMap.Facebook_Url || "",
      tiktokUrl: rawMap.TikTok_Url || "",
      currencyCode: rawMap.Currency_Code || FB_CURRENCY_CODE,
      currencySymbol: rawMap.Currency_Symbol || FB_CURRENCY_SYMBOL,
      storeOpen: FBDatabase.toBool_(rawMap.Store_Open),
      onlineOrderingEnabled: FBDatabase.toBool_(rawMap.Online_Ordering_Enabled),
      deliveryEnabled: FBDatabase.toBool_(rawMap.Delivery_Enabled),
      pickupEnabled: FBDatabase.toBool_(rawMap.Pickup_Enabled),
      deliveryCharge: Math.max(0, FBDatabase.toNumber_(rawMap.Delivery_Charge, 0)),
      freeDeliveryMin: Math.max(0, FBDatabase.toNumber_(rawMap.Free_Delivery_Min, 0)),
      deliveryPolicy: rawMap.Delivery_Policy || "",
      pickupPolicy: rawMap.Pickup_Policy || "",
      paymentMethods: paymentMethods.length ? paymentMethods : FB_PAYMENT_METHODS.slice(),
      closedMessage: rawMap.Closed_Message || "",
      announcementBanner: rawMap.Announcement_Banner || ""
    };
  }

  function resolveProductImage_(imageUrl, driveFileId) {
    var cleanUrl = String(imageUrl || "").trim();
    if (cleanUrl) return cleanUrl;
    var cleanId = String(driveFileId || "").trim();
    if (cleanId) {
      return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(cleanId) + "&sz=w800";
    }
    return "";
  }

  function formatProduct_(r) {
    var originalPrice = FBDatabase.toNumber_(r.Original_Price, 0);
    var price = FBDatabase.toNumber_(r.Price, 0);
    return {
      id: String(r.Product_ID || "").trim(),
      sku: String(r.SKU || "").trim(),
      name: String(r.Name || "").trim(),
      slug: String(r.Slug || "").trim(),
      categoryId: String(r.Category_ID || "").trim(),
      category: String(r.Category_Name || "").trim(),
      description: String(r.Description || "").trim(),
      price: price,
      originalPrice: originalPrice > price ? originalPrice : null,
      isVeg: FBDatabase.toBool_(r.Is_Veg),
      badge: String(r.Badge || "").trim(),
      image: resolveProductImage_(r.Image_URL, r.Drive_File_ID),
      driveFileId: String(r.Drive_File_ID || "").trim(),
      available: FBDatabase.toBool_(r.Available),
      featured: FBDatabase.toBool_(r.Featured),
      displayOrder: FBDatabase.toNumber_(r.Display_Order, 999),
      updatedAt: String(r.Updated_At || "")
    };
  }

  function formatCategory_(r) {
    return {
      id: String(r.Category_ID || "").trim(),
      name: String(r.Name || "").trim(),
      slug: String(r.Slug || "").trim(),
      description: String(r.Description || "").trim(),
      displayOrder: FBDatabase.toNumber_(r.Display_Order, 999),
      active: FBDatabase.toBool_(r.Active),
      updatedAt: String(r.Updated_At || "")
    };
  }

  function getPublicMenu() {
    var categories = FBDatabase.readAllRows_("Categories")
      .filter(function (c) { return FBDatabase.toBool_(c.Active); })
      .map(formatCategory_)
      .sort(function (a, b) { return a.displayOrder - b.displayOrder; });

    var products = FBDatabase.readAllRows_("Products")
      .filter(function (p) { return FBDatabase.toBool_(p.Available); })
      .map(formatProduct_)
      .sort(function (a, b) { return a.displayOrder - b.displayOrder; });

    var settings = formatPublicSettings_(getSettingsMap_(true));

    return {
      ok: true,
      data: {
        categories: categories,
        products: products,
        settings: settings,
        serverTime: FBDatabase.nowKathmandu_()
      }
    };
  }

  /* -------------------- Admin Category Operations -------------------- */

  function adminListCategories() {
    var categories = FBDatabase.readAllRows_("Categories")
      .map(formatCategory_)
      .sort(function (a, b) { return a.displayOrder - b.displayOrder; });
    return { ok: true, data: { categories: categories } };
  }

  function adminSaveCategory(session, payload) {
    var name = FBSecurity.safeSheetText(payload.name, 80);
    if (!name) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Category name is required." };
    }

    var categoryId = FBSecurity.sanitizeId(payload.id || "", 40);
    var slug = FBSecurity.sanitizeSlug(payload.slug || name);
    var description = FBSecurity.safeSheetText(payload.description || "", 300);
    var displayOrder = Math.max(1, Math.round(FBDatabase.toNumber_(payload.displayOrder, 1)));
    var active = payload.active === undefined ? true : Boolean(payload.active);
    var now = FBDatabase.nowKathmandu_();

    return FBDatabase.withWriteLock_(function () {
      if (categoryId) {
        var updated = FBDatabase.updateRowByIdUnlocked_("Categories", "Category_ID", categoryId, {
          Name: name,
          Slug: slug,
          Description: description,
          Display_Order: displayOrder,
          Active: active,
          Updated_At: now
        });
        if (!updated) {
          return { ok: false, code: "NOT_FOUND", error: "Category not found." };
        }
        FBSecurity.logActivity(session.username, "UPDATE_CATEGORY", "category", categoryId, { name: name });
        return { ok: true, data: { category: formatCategory_(updated) } };
      }

      var newId = FBDatabase.generateId_("CAT");
      var created = FBDatabase.insertRowUnlocked_("Categories", {
        Category_ID: newId,
        Name: name,
        Slug: slug,
        Description: description,
        Display_Order: displayOrder,
        Active: active,
        Created_At: now,
        Updated_At: now
      });
      FBSecurity.logActivity(session.username, "CREATE_CATEGORY", "category", newId, { name: name });
      return { ok: true, data: { category: formatCategory_(created) } };
    });
  }

  /* -------------------- Admin Product Operations -------------------- */

  function adminListProducts() {
    var products = FBDatabase.readAllRows_("Products")
      .map(formatProduct_)
      .sort(function (a, b) { return a.displayOrder - b.displayOrder; });
    return { ok: true, data: { products: products } };
  }

  function adminSaveProduct(session, payload) {
    var name = FBSecurity.safeSheetText(payload.name, 120);
    if (!name) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Product name is required." };
    }

    var price = Number(payload.price);
    if (!isFinite(price) || price < 0 || price > 100000) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Valid product price (NPR) is required." };
    }
    price = Math.round(price);

    var originalPriceRaw = payload.originalPrice;
    var originalPrice = "";
    if (originalPriceRaw !== "" && originalPriceRaw !== null && originalPriceRaw !== undefined) {
      var parsedOrig = Number(originalPriceRaw);
      if (!isFinite(parsedOrig) || parsedOrig < 0) {
        return { ok: false, code: "VALIDATION_ERROR", error: "Original price must be a valid number." };
      }
      originalPrice = parsedOrig > price ? Math.round(parsedOrig) : "";
    }

    var categoryId = FBSecurity.sanitizeId(payload.categoryId || "", 40);
    var categoryName = FBSecurity.safeSheetText(payload.category || payload.categoryName || "", 80);
    if (categoryId && !categoryName) {
      var catRow = FBDatabase.findById_("Categories", "Category_ID", categoryId);
      if (catRow) categoryName = String(catRow.Name || "");
    }
    if (!categoryName) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Product category is required." };
    }

    var productId = FBSecurity.sanitizeId(payload.id || payload.productId || "", 40);
    var sku = FBSecurity.safeSheetText(payload.sku || "", 40);
    var slug = FBSecurity.sanitizeSlug(payload.slug || name);
    var description = FBSecurity.safeSheetText(payload.description || "", 500);
    var isVeg = Boolean(payload.isVeg);
    var badge = FBSecurity.safeSheetText(payload.badge || "", 40);
    var imageUrl = FBSecurity.sanitizeUrl(payload.image || payload.imageUrl || "");
    var driveFileId = FBSecurity.sanitizeId(payload.driveFileId || "", 100);
    var available = payload.available === undefined ? true : Boolean(payload.available);
    var featured = Boolean(payload.featured);
    var displayOrder = Math.max(1, Math.round(FBDatabase.toNumber_(payload.displayOrder, 100)));
    var now = FBDatabase.nowKathmandu_();

    return FBDatabase.withWriteLock_(function () {
      if (productId) {
        var patch = {
          Name: name,
          Slug: slug,
          Category_ID: categoryId,
          Category_Name: categoryName,
          Description: description,
          Price: price,
          Original_Price: originalPrice,
          Is_Veg: isVeg,
          Badge: badge,
          Image_URL: imageUrl,
          Available: available,
          Featured: featured,
          Display_Order: displayOrder,
          Updated_At: now
        };
        if (sku) patch.SKU = sku;
        if (driveFileId) patch.Drive_File_ID = driveFileId;

        var updated = FBDatabase.updateRowByIdUnlocked_("Products", "Product_ID", productId, patch);
        if (!updated) {
          return { ok: false, code: "NOT_FOUND", error: "Product not found." };
        }
        FBSecurity.logActivity(session.username, "UPDATE_PRODUCT", "product", productId, {
          name: name,
          price: price,
          available: available
        });
        return { ok: true, data: { product: formatProduct_(updated) } };
      }

      var newId = FBDatabase.generateId_("PRD");
      var created = FBDatabase.insertRowUnlocked_("Products", {
        Product_ID: newId,
        SKU: sku || newId,
        Name: name,
        Slug: slug,
        Category_ID: categoryId,
        Category_Name: categoryName,
        Description: description,
        Price: price,
        Original_Price: originalPrice,
        Is_Veg: isVeg,
        Badge: badge,
        Image_URL: imageUrl,
        Drive_File_ID: driveFileId,
        Available: available,
        Featured: featured,
        Display_Order: displayOrder,
        Created_At: now,
        Updated_At: now
      });
      FBSecurity.logActivity(session.username, "CREATE_PRODUCT", "product", newId, {
        name: name,
        price: price
      });
      return { ok: true, data: { product: formatProduct_(created) } };
    });
  }

  function adminToggleProduct(session, payload) {
    var productId = FBSecurity.sanitizeId(payload.id || payload.productId || "", 40);
    if (!productId) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Product ID is required." };
    }
    var available = Boolean(payload.available);
    var now = FBDatabase.nowKathmandu_();

    return FBDatabase.withWriteLock_(function () {
      var updated = FBDatabase.updateRowByIdUnlocked_("Products", "Product_ID", productId, {
        Available: available,
        Updated_At: now
      });
      if (!updated) {
        return { ok: false, code: "NOT_FOUND", error: "Product not found." };
      }
      FBSecurity.logActivity(session.username, "TOGGLE_PRODUCT", "product", productId, {
        available: available
      });
      return { ok: true, data: { product: formatProduct_(updated) } };
    });
  }

  /* -------------------- Admin Settings Operations -------------------- */

  function adminGetSettings() {
    var rows = FBDatabase.readAllRows_("Settings");
    var items = rows.map(function (r) {
      return {
        key: String(r.Setting_Key || "").trim(),
        value: String(r.Setting_Value === undefined || r.Setting_Value === null ? "" : r.Setting_Value),
        category: String(r.Category || "").trim(),
        description: String(r.Description || "").trim(),
        isPublic: FBDatabase.toBool_(r.Is_Public),
        updatedAt: String(r.Updated_At || "")
      };
    });
    return { ok: true, data: { settings: items } };
  }

  function adminSaveSettings(session, payload) {
    var updates = payload && payload.settings;
    if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Settings object is required." };
    }

    var now = FBDatabase.nowKathmandu_();
    return FBDatabase.withWriteLock_(function () {
      var existing = FBDatabase.readAllRows_("Settings");
      var byKey = Object.create(null);
      for (var i = 0; i < existing.length; i++) {
        var k = String(existing[i].Setting_Key || "").trim();
        if (k) byKey[k] = existing[i];
      }

      var changedKeys = [];
      var keys = Object.keys(updates);
      for (var j = 0; j < keys.length; j++) {
        var settingKey = FBSecurity.sanitizeId(keys[j], 60);
        if (!settingKey || !byKey[settingKey]) continue;

        var val = updates[keys[j]];
        var strVal;
        if (typeof val === "boolean") {
          strVal = val ? "TRUE" : "FALSE";
        } else if (byKey[settingKey].Category === "social" || settingKey.indexOf("_Url") !== -1) {
          strVal = FBSecurity.sanitizeUrl(val);
        } else if (settingKey === "Business_Email") {
          strVal = FBSecurity.sanitizeEmail(val);
        } else if (settingKey === "WhatsApp_Number" || settingKey === "Phone_Raw") {
          strVal = String(val || "").replace(/[^\d]/g, "").slice(0, 20);
        } else {
          strVal = FBSecurity.safeSheetText(val, 500);
        }

        FBDatabase.updateRowByIdUnlocked_("Settings", "Setting_Key", settingKey, {
          Setting_Value: strVal,
          Updated_At: now
        });
        changedKeys.push(settingKey);
      }

      FBSecurity.logActivity(session.username, "UPDATE_SETTINGS", "settings", changedKeys.join(","), {
        count: changedKeys.length
      });

      return {
        ok: true,
        data: {
          updatedKeys: changedKeys,
          publicSettings: formatPublicSettings_(getSettingsMap_(true))
        }
      };
    });
  }

  function adminListActivity(payload) {
    var limit = Math.min(Math.max(Number(payload && payload.limit) || 100, 1), 500);
    var rows = FBDatabase.readAllRows_("Activity_Log");
    rows.reverse();
    return {
      ok: true,
      data: {
        logs: rows.slice(0, limit)
      }
    };
  }

  return {
    getSettingsMap_: getSettingsMap_,
    formatPublicSettings_: formatPublicSettings_,
    resolveProductImage_: resolveProductImage_,
    getPublicMenu: getPublicMenu,
    adminListCategories: adminListCategories,
    adminSaveCategory: adminSaveCategory,
    adminListProducts: adminListProducts,
    adminSaveProduct: adminSaveProduct,
    adminToggleProduct: adminToggleProduct,
    adminGetSettings: adminGetSettings,
    adminSaveSettings: adminSaveSettings,
    adminListActivity: adminListActivity
  };
})();
