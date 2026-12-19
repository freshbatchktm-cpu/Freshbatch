/**
 * Fresh Batch — Database Setup, Initial Seed & Health Verification (Setup.gs)
 *
 * SAFE & IDEMPOTENT:
 * - Never overwrites or clears existing rows in any sheet.
 * - Creates any missing tabs from the 8-sheet schema with formatted frozen headers.
 * - Seeds verified Fresh Batch Categories, Products, and Settings ONLY when a sheet is empty.
 */

function setupFreshBatchDatabase() {
  var ss = FBDatabase.getSpreadsheet_();
  ss.setSpreadsheetTimeZone(FB_TIMEZONE);

  var now = FBDatabase.nowKathmandu_();
  var summary = {
    timezone: ss.getSpreadsheetTimeZone(),
    createdSheets: [],
    existingSheets: [],
    seededSheets: [],
    preservedSheets: []
  };

  for (var i = 0; i < FB_SHEET_ORDER.length; i++) {
    var sheetName = FB_SHEET_ORDER[i];
    var def = FB_SHEETS[sheetName];
    var sheet = ss.getSheetByName(sheetName);
    var isNew = false;

    if (!sheet) {
      sheet = ss.insertSheet(sheetName);
      isNew = true;
      summary.createdSheets.push(sheetName);
    } else {
      summary.existingSheets.push(sheetName);
    }

    // Write headers ONLY if row 1 is completely empty
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
    }

    // Style header row safely
    var headerRange = sheet.getRange(1, 1, 1, def.headers.length);
    headerRange
      .setBackground("#1D3557")
      .setFontColor("#FFFFFF")
      .setFontWeight("bold")
      .setVerticalAlignment("middle");
    sheet.setRowHeight(1, 32);
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, def.headers.length);

    // Seed verified Fresh Batch initial data ONLY if the sheet has no data rows
    if (sheet.getLastRow() <= 1) {
      if (sheetName === "Categories") {
        var catRows = FB_INITIAL_CATEGORIES.map(function (c) {
          return [c[0], c[1], c[2], c[3], c[4], c[5], now, now];
        });
        if (catRows.length > 0) {
          sheet.getRange(2, 1, catRows.length, def.headers.length).setValues(catRows);
          summary.seededSheets.push(sheetName + " (" + catRows.length + " rows)");
        }
      } else if (sheetName === "Products") {
        var prodRows = FB_INITIAL_PRODUCTS.map(function (p) {
          return [
            p[0], p[1], p[2], p[3], p[4], p[5], p[6],
            p[7], p[8], p[9], p[10], p[11], p[12],
            p[13], p[14], p[15], now, now
          ];
        });
        if (prodRows.length > 0) {
          sheet.getRange(2, 1, prodRows.length, def.headers.length).setValues(prodRows);
          summary.seededSheets.push(sheetName + " (" + prodRows.length + " rows)");
        }
      } else if (sheetName === "Settings") {
        var setRows = FB_INITIAL_SETTINGS.map(function (s) {
          return [s[0], s[1], s[2], s[3], s[4], now];
        });
        if (setRows.length > 0) {
          sheet.getRange(2, 1, setRows.length, def.headers.length).setValues(setRows);
          summary.seededSheets.push(sheetName + " (" + setRows.length + " rows)");
        }
      }
    } else if (!isNew) {
      summary.preservedSheets.push(sheetName + " (" + (sheet.getLastRow() - 1) + " existing rows untouched)");
    }
  }

  FBSecurity.logActivity(
    "setup",
    "SETUP_DATABASE",
    "database",
    ss.getId(),
    summary
  );

  Logger.log("Fresh Batch setup complete: " + JSON.stringify(summary, null, 2));
  return summary;
}

/**
 * Run ONCE manually from the Apps Script Editor to create the single Version 1 Owner account.
 * Credentials are hashed with a random per-owner salt + 5,000-round HMAC-SHA256 and stored
 * ONLY in ScriptProperties — NEVER in any Sheet or frontend file.
 *
 * Example test snippet (DO NOT save your real password in code — delete after running):
 *   configureOwnerAccount("owner", "YourStrongPassword123!", "Freshbatchktm@gmail.com");
 */
function configureOwnerAccount(username, password, ownerEmail) {
  var cleanUser = String(username || "").trim().toLowerCase();
  var cleanPass = String(password || "");
  var cleanEmail = FBSecurity.sanitizeEmail(ownerEmail || "");

  if (cleanUser.length < 4 || !/^[a-z0-9._-]+$/.test(cleanUser)) {
    throw new Error("Username must be at least 4 characters (letters, numbers, ., _, -).");
  }
  if (cleanPass.length < 10) {
    throw new Error("Owner password must be at least 10 characters long.");
  }

  var salt = FBSecurity.generateSalt();
  var hash = FBSecurity.hashPassword(cleanPass, salt);
  var props = PropertiesService.getScriptProperties();

  props.setProperty(FB_PROP_KEYS.OWNER_USERNAME, cleanUser);
  props.setProperty(FB_PROP_KEYS.OWNER_SALT, salt);
  props.setProperty(FB_PROP_KEYS.OWNER_PASSWORD_HASH, hash);
  if (cleanEmail) {
    props.setProperty(FB_PROP_KEYS.OWNER_EMAIL, cleanEmail);
  }

  // Revoke any previously active sessions
  FBAuth.revokeAllSessions_();

  FBSecurity.logActivity("setup", "OWNER_CONFIGURED", "auth", cleanUser, {
    emailConfigured: Boolean(cleanEmail)
  });

  Logger.log("Owner account configured securely for username: " + cleanUser);
  return { ok: true, username: cleanUser };
}

/**
 * Sets or generates the shared secret between Vercel (/api/gas) and Apps Script.
 * Run `configureProxySecret()` with no arguments to auto-generate a 48-character secret,
 * then copy the logged value into Vercel Environment Variables as `FB_PROXY_SECRET`.
 */
function configureProxySecret(customSecret) {
  var secret = String(customSecret || "").trim();
  if (!secret) {
    secret = "fbps_" + FBSecurity.generateSalt() + FBSecurity.generateSalt().slice(0, 16);
  }
  if (secret.length < 24) {
    throw new Error("Proxy secret must be at least 24 characters long.");
  }

  PropertiesService.getScriptProperties().setProperty(FB_PROP_KEYS.PROXY_SECRET, secret);
  FBSecurity.logActivity("setup", "PROXY_SECRET_UPDATED", "security", "proxy", {
    length: secret.length
  });

  Logger.log("PROXY_SECRET saved to ScriptProperties. Copy this into Vercel FB_PROXY_SECRET:");
  Logger.log(secret);
  return { ok: true, secretLength: secret.length };
}

/**
 * Read-only diagnostic check for Phase 1 verification.
 */
function verifyDatabaseHealth() {
  var ss = FBDatabase.getSpreadsheet_();
  var props = PropertiesService.getScriptProperties();
  var sheetCounts = {};
  var missingHeaders = {};

  for (var i = 0; i < FB_SHEET_ORDER.length; i++) {
    var name = FB_SHEET_ORDER[i];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheetCounts[name] = "MISSING";
      missingHeaders[name] = FB_SHEETS[name].headers;
      continue;
    }
    sheetCounts[name] = Math.max(0, sheet.getLastRow() - 1);
    var actual = FBDatabase.readSheetHeaders_(sheet);
    var expected = FB_SHEETS[name].headers;
    var missing = [];
    for (var j = 0; j < expected.length; j++) {
      if (actual.indexOf(expected[j]) === -1) {
        missing.push(expected[j]);
      }
    }
    if (missing.length > 0) {
      missingHeaders[name] = missing;
    }
  }

  var driveFolderId = props.getProperty(FB_PROP_KEYS.DRIVE_FOLDER_ID);
  var driveFolderOk = false;
  if (driveFolderId) {
    try {
      DriveApp.getFolderById(driveFolderId);
      driveFolderOk = true;
    } catch (_) {
      driveFolderOk = false;
    }
  }

  return {
    ok: Object.keys(missingHeaders).length === 0,
    schemaVersion: FB_SCHEMA_VERSION,
    timezone: ss.getSpreadsheetTimeZone(),
    nowKathmandu: FBDatabase.nowKathmandu_(),
    sheetRowCounts: sheetCounts,
    missingHeaders: missingHeaders,
    ownerConfigured: Boolean(
      props.getProperty(FB_PROP_KEYS.OWNER_USERNAME) &&
      props.getProperty(FB_PROP_KEYS.OWNER_PASSWORD_HASH) &&
      props.getProperty(FB_PROP_KEYS.OWNER_SALT)
    ),
    proxySecretConfigured: Boolean(props.getProperty(FB_PROP_KEYS.PROXY_SECRET)),
    driveFolderConfigured: driveFolderOk,
    remainingDailyEmailQuota: MailApp.getRemainingDailyQuota()
  };
}
