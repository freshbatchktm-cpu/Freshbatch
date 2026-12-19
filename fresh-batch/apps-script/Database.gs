/**
 * Fresh Batch — Google Sheets Database Layer (Database.gs)
 *
 * Provides header-mapped CRUD, Asia/Kathmandu timestamps, unique ID generation,
 * and LockService write serialization across all 8 Fresh Batch sheets.
 */

var FBDatabase = (function () {
  var NUMERIC_COLUMNS = {
    Price: true,
    Original_Price: true,
    Display_Order: true,
    Subtotal: true,
    Delivery_Charge: true,
    Discount_Amount: true,
    Total_Amount: true,
    Quantity: true,
    Unit_Price: true,
    Line_Total: true,
    Amount_Due: true,
    Amount_Paid: true,
    Discount_Value: true,
    Min_Order_Value: true,
    Max_Discount: true,
    Usage_Limit: true,
    Used_Count: true
  };

  function getSpreadsheet_() {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      throw new Error("No active Google Spreadsheet bound to this Apps Script project.");
    }
    return ss;
  }

  function nowKathmandu_(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    return Utilities.formatDate(d, FB_TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss") + "+05:45";
  }

  function todayKathmandu_(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    return Utilities.formatDate(d, FB_TIMEZONE, "yyyy-MM-dd");
  }

  function getSheet_(sheetName) {
    return getSpreadsheet_().getSheetByName(sheetName);
  }

  function getSchemaHeaders_(sheetName) {
    var def = FB_SHEETS[sheetName];
    return def ? def.headers.slice() : [];
  }

  function readSheetHeaders_(sheet) {
    if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) {
      return [];
    }
    var raw = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      out.push(String(raw[i] || "").trim());
    }
    return out;
  }

  function readAllRows_(sheetName) {
    var sheet = getSheet_(sheetName);
    if (!sheet || sheet.getLastRow() < 2) {
      return [];
    }
    var values = sheet.getDataRange().getValues();
    var headers = values[0];
    var rows = [];
    for (var i = 1; i < values.length; i++) {
      var obj = {};
      var hasAny = false;
      for (var j = 0; j < headers.length; j++) {
        var key = String(headers[j] || "").trim();
        if (!key) continue;
        var val = values[i][j];
        if (val instanceof Date) {
          val = nowKathmandu_(val);
        }
        obj[key] = val;
        if (val !== "" && val !== null && val !== undefined) {
          hasAny = true;
        }
      }
      if (hasAny) {
        Object.defineProperty(obj, "_rowNumber", {
          value: i + 1,
          enumerable: false
        });
        rows.push(obj);
      }
    }
    return rows;
  }

  function findById_(sheetName, idColumn, idValue) {
    var target = String(idValue || "").trim();
    if (!target) return null;
    var rows = readAllRows_(sheetName);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][idColumn] || "").trim() === target) {
        return rows[i];
      }
    }
    return null;
  }

  function findRows_(sheetName, predicateFn) {
    var rows = readAllRows_(sheetName);
    var matched = [];
    for (var i = 0; i < rows.length; i++) {
      if (predicateFn(rows[i])) {
        matched.push(rows[i]);
      }
    }
    return matched;
  }

  function prepareCellValue_(columnName, value) {
    if (value === undefined || value === null) return "";
    if (typeof value === "boolean") return value;
    if (typeof value === "number" && isFinite(value)) return value;
    if (NUMERIC_COLUMNS[columnName]) {
      if (value === "") return "";
      var num = Number(value);
      return isFinite(num) ? num : "";
    }
    if (typeof value === "string") {
      // Preserve ISO timestamps and IDs cleanly; neutralize formula prefixes
      if (/^[=+\-@\t\r]/.test(value)) {
        return "'" + value;
      }
      return value;
    }
    return String(value);
  }

  /**
   * Internal unlocked insert. Caller MUST hold LockService when writing concurrently.
   */
  function insertRowUnlocked_(sheetName, recordObj) {
    var sheet = getSheet_(sheetName);
    if (!sheet) {
      throw new Error("Required sheet not found: " + sheetName + ". Run setupFreshBatchDatabase() first.");
    }
    var headers = readSheetHeaders_(sheet);
    if (headers.length === 0) {
      headers = getSchemaHeaders_(sheetName);
      if (headers.length === 0) {
        throw new Error("No headers defined for sheet: " + sheetName);
      }
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    }
    var row = [];
    for (var i = 0; i < headers.length; i++) {
      var key = headers[i];
      row.push(prepareCellValue_(key, recordObj[key]));
    }
    sheet.appendRow(row);
    return recordObj;
  }

  function insertRow_(sheetName, recordObj) {
    return withWriteLock_(function () {
      return insertRowUnlocked_(sheetName, recordObj);
    });
  }

  /**
   * Internal unlocked update by ID column. Caller MUST hold LockService.
   */
  function updateRowByIdUnlocked_(sheetName, idColumn, idValue, patchObj) {
    var sheet = getSheet_(sheetName);
    if (!sheet || sheet.getLastRow() < 2) return null;

    var headers = readSheetHeaders_(sheet);
    var idColIdx = headers.indexOf(idColumn);
    if (idColIdx === -1) {
      throw new Error("ID column '" + idColumn + "' not found in sheet: " + sheetName);
    }

    var target = String(idValue || "").trim();
    var lastRow = sheet.getLastRow();
    var idValues = sheet.getRange(2, idColIdx + 1, lastRow - 1, 1).getValues();

    var foundRowNum = -1;
    for (var i = 0; i < idValues.length; i++) {
      if (String(idValues[i][0] || "").trim() === target) {
        foundRowNum = i + 2;
        break;
      }
    }
    if (foundRowNum === -1) return null;

    var currentRowValues = sheet.getRange(foundRowNum, 1, 1, headers.length).getValues()[0];
    var updatedRecord = {};
    var nextRowValues = [];

    for (var j = 0; j < headers.length; j++) {
      var key = headers[j];
      if (Object.prototype.hasOwnProperty.call(patchObj, key)) {
        nextRowValues.push(prepareCellValue_(key, patchObj[key]));
      } else {
        nextRowValues.push(currentRowValues[j]);
      }
      updatedRecord[key] = nextRowValues[j];
    }

    sheet.getRange(foundRowNum, 1, 1, headers.length).setValues([nextRowValues]);
    return updatedRecord;
  }

  function updateRowById_(sheetName, idColumn, idValue, patchObj) {
    return withWriteLock_(function () {
      return updateRowByIdUnlocked_(sheetName, idColumn, idValue, patchObj);
    });
  }

  function withWriteLock_(fn, timeoutMs) {
    var lock = LockService.getScriptLock();
    var waitMs = Number(timeoutMs) || 15000;
    if (!lock.tryLock(waitMs)) {
      throw new Error("Database is busy processing another request. Please retry in a moment.");
    }
    try {
      return fn();
    } finally {
      lock.releaseLock();
    }
  }

  function generateId_(prefix) {
    var rand = Utilities.getUuid().replace(/-/g, "").slice(0, 8).toUpperCase();
    return String(prefix || "ID") + "-" + rand;
  }

  /**
   * Generates a unique human-friendly Order ID in Asia/Kathmandu date format:
   * FB-YYYYMMDD-XXXX (e.g., FB-20261217-4821).
   * Must be called inside write lock so duplicate IDs cannot be issued concurrently.
   */
  function generateOrderIdUnlocked_() {
    var datePart = Utilities.formatDate(new Date(), FB_TIMEZONE, "yyyyMMdd");
    var existing = readAllRows_("Orders");
    var existingSet = Object.create(null);
    for (var i = 0; i < existing.length; i++) {
      existingSet[String(existing[i].Order_ID || "").trim()] = true;
    }

    for (var attempt = 0; attempt < 25; attempt++) {
      var randNum = Math.floor(1000 + Math.random() * 9000);
      var candidate = "FB-" + datePart + "-" + randNum;
      if (!existingSet[candidate]) {
        return candidate;
      }
    }
    return "FB-" + datePart + "-" + Utilities.getUuid().replace(/-/g, "").slice(0, 6).toUpperCase();
  }

  function toBool_(val) {
    if (typeof val === "boolean") return val;
    var s = String(val === undefined || val === null ? "" : val).trim().toLowerCase();
    return s === "true" || s === "yes" || s === "1" || s === "veg";
  }

  function toNumber_(val, fallback) {
    if (val === "" || val === null || val === undefined) {
      return fallback !== undefined ? fallback : 0;
    }
    var n = Number(val);
    return isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function parseJsonSafe_(str, fallback) {
    if (!str) return fallback;
    try {
      return JSON.parse(String(str));
    } catch (_) {
      return fallback;
    }
  }

  return {
    getSpreadsheet_: getSpreadsheet_,
    nowKathmandu_: nowKathmandu_,
    todayKathmandu_: todayKathmandu_,
    getSheet_: getSheet_,
    getSchemaHeaders_: getSchemaHeaders_,
    readSheetHeaders_: readSheetHeaders_,
    readAllRows_: readAllRows_,
    findById_: findById_,
    findRows_: findRows_,
    insertRowUnlocked_: insertRowUnlocked_,
    insertRow_: insertRow_,
    updateRowByIdUnlocked_: updateRowByIdUnlocked_,
    updateRowById_: updateRowById_,
    withWriteLock_: withWriteLock_,
    generateId_: generateId_,
    generateOrderIdUnlocked_: generateOrderIdUnlocked_,
    toBool_: toBool_,
    toNumber_: toNumber_,
    parseJsonSafe_: parseJsonSafe_
  };
})();
