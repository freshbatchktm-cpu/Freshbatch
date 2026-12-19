/**
 * Fresh Batch — Phase 1 Built-In Self-Test Suite (Tests.gs)
 *
 * Run `runPhase1SelfTests()` from the Apps Script Editor after running
 * `setupFreshBatchDatabase()`. Read-only / non-destructive: does NOT create
 * fake orders or alter your live menu/settings data.
 */

function runPhase1SelfTests() {
  var results = [];

  function assert_(name, condition, detail) {
    results.push({
      test: name,
      pass: Boolean(condition),
      detail: detail || ""
    });
  }

  // 1. Verify all 8 required sheets and exact headers exist
  var health = verifyDatabaseHealth();
  assert_("All 8 sheets & headers present", health.ok, health.missingHeaders);
  assert_(
    "Spreadsheet timezone is Asia/Kathmandu",
    health.timezone === FB_TIMEZONE,
    "Actual: " + health.timezone
  );
  assert_(
    "Initial Categories seeded (8)",
    health.sheetRowCounts.Categories === 8,
    "Count: " + health.sheetRowCounts.Categories
  );
  assert_(
    "Initial Products seeded (21)",
    health.sheetRowCounts.Products === 21,
    "Count: " + health.sheetRowCounts.Products
  );
  assert_(
    "Initial Settings seeded (30)",
    health.sheetRowCounts.Settings === 30,
    "Count: " + health.sheetRowCounts.Settings
  );

  // 2. Verify Asia/Kathmandu timestamp format (+05:45)
  var ts = FBDatabase.nowKathmandu_();
  assert_(
    "Timestamp uses +05:45 Asia/Kathmandu offset",
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+05:45$/.test(ts),
    ts
  );

  // 3. Security: formula injection neutralization
  var formulaSafe = FBSecurity.safeSheetText("=IMPORTXML(\"http://evil.test\")", 100);
  assert_(
    "Formula injection prefixed safely",
    formulaSafe.charAt(0) === "'",
    formulaSafe
  );

  // 4. Security: HTML tag stripping
  var xssSafe = FBSecurity.safeSheetText("<script>alert(1)</script>Classic Wrap", 100);
  assert_(
    "Script tags stripped from input",
    xssSafe.indexOf("<script>") === -1 && xssSafe === "alert(1)Classic Wrap",
    xssSafe
  );

  // 5. Security: Nepal phone validation
  assert_("Valid NTC mobile accepted", FBSecurity.sanitizeNepalPhone("984-6222765") === "9846222765");
  assert_("Valid +977 Ncell mobile normalized", FBSecurity.sanitizeNepalPhone("+977 9812345678") === "9812345678");
  assert_("Invalid short phone rejected", FBSecurity.sanitizeNepalPhone("12345") === "");

  // 6. Security: password hash + constant-time equality
  var salt = FBSecurity.generateSalt();
  var h1 = FBSecurity.hashPassword("FreshBatchTestPass!99", salt);
  var h2 = FBSecurity.hashPassword("FreshBatchTestPass!99", salt);
  var hWrong = FBSecurity.hashPassword("WrongPass!99", salt);
  assert_("Password hashing is deterministic with same salt", h1 === h2 && h1.length === 64);
  assert_("Wrong password produces mismatch", !FBSecurity.constantTimeEquals(h1, hWrong));
  assert_("Constant-time equality matches identical strings", FBSecurity.constantTimeEquals(h1, h2));

  // 7. Public menu read returns real Fresh Batch items & hides private settings
  var menuRes = FBMenu.getPublicMenu();
  assert_(
    "Public menu returns ok with 8 categories & 21 products",
    menuRes.ok && menuRes.data.categories.length === 8 && menuRes.data.products.length === 21,
    "cats=" + menuRes.data.categories.length + ", prods=" + menuRes.data.products.length
  );
  assert_(
    "Private settings are NOT exposed in public bootstrap",
    menuRes.data.settings.Order_Email_Notifications === undefined &&
      menuRes.data.settings.Max_Upload_MB === undefined,
    "Private keys hidden"
  );

  // 8. Admin endpoints reject unauthenticated requests server-side
  var unauthRes = fbDispatchAction_("adminListOrders", {}, { ip: "test" });
  assert_(
    "Unauthenticated adminListOrders blocked server-side",
    unauthRes.ok === false && unauthRes.code === "AUTH_REQUIRED",
    unauthRes.code
  );

  // 9. Image magic-byte verification rejects spoofed SVG/HTML payload
  var fakeBytes = [60, 115, 118, 103, 62, 60, 47, 115, 118, 103, 62, 0]; // "<svg></svg>"
  var validPngHeader = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
  assert_("Spoofed SVG rejected as JPEG", FBUpload.verifyImageMagicBytes_(fakeBytes, "image/jpeg") === false);
  assert_("Valid PNG header accepted", FBUpload.verifyImageMagicBytes_(validPngHeader, "image/png") === true);

  var passed = results.filter(function (r) { return r.pass; }).length;
  var report = {
    ok: passed === results.length,
    passed: passed,
    total: results.length,
    results: results
  };
  Logger.log("Fresh Batch Phase 1 Self-Test Report:\n" + JSON.stringify(report, null, 2));
  return report;
}
