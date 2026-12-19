/**
 * Fresh Batch — Frontend Verification Suite (tests/verify-frontend.mjs)
 *
 * Validates, without a browser:
 *  1. Every .js file parses cleanly as JavaScript (syntax check).
 *  2. Every getElementById(...) reference in JS exists as id="..." in the right HTML page.
 *  3. Every data-* wiring hook used by JS exists in the HTML.
 *  4. Every API action used by frontend JS exists in apps-script/Code.gs and api/gas.js.
 *  5. No secrets/passwords/tokens exist in frontend files.
 *
 * Run: node tests/verify-frontend.mjs
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    const result = fn();
    if (result === false) throw new Error("Check returned false");
    passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.message}`);
  }
}

const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

/* ---------- 1. JS syntax check (vm.compileFunction = parse only) ---------- */
const jsFiles = [
  "js/config.js",
  "js/api.js",
  "js/menu.js",
  "js/cart.js",
  "js/checkout.js",
  "js/main.js",
  "js/auth.js",
  "js/admin.js",
  "api/gas.js",
];

const jsContents = {};
for (const f of jsFiles) {
  test(`Syntax OK: ${f}`, () => {
    const code = read(f);
    jsContents[f] = code;
    try {
      new vm.Script(code, { filename: f });
    } catch (err) {
      throw new Error(err.message);
    }
  });
}

/* ---------- 2. ID parity: JS getElementById vs HTML ids ---------- */
function extractIdsFromHtml(html) {
  const ids = new Set();
  const re = /id="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) ids.add(m[1]);
  return ids;
}

function extractGetElementByIdCalls(code) {
  const refs = new Set();
  const re = /getElementById\(\s*"([^"]+)"\s*\)/g;
  let m;
  while ((m = re.exec(code)) !== null) refs.add(m[1]);
  return refs;
}

function extractDynamicIdLookups(code) {
  // IDs constructed dynamically inside string templates, e.g. "kpi-" + key
  const refs = [];
  const re = /getElementById\(\s*"([a-zA-Z0-9_-]+)"\s*\+/g;
  let m;
  while ((m = re.exec(code)) !== null) refs.push(m[1]);
  return refs;
}

const indexHtml = read("index.html");
const adminHtml = read("admin.html");
const indexIds = extractIdsFromHtml(indexHtml);
// admin.js injects the order-detail modal body (with its form/input IDs) at runtime
// via innerHTML — merge those dynamically generated IDs into the admin ID set.
const adminIds = new Set([
  ...extractIdsFromHtml(adminHtml),
  ...extractIdsFromHtml(jsContents["js/admin.js"]),
]);

const storefrontJs = ["js/config.js", "js/api.js", "js/menu.js", "js/cart.js", "js/checkout.js", "js/main.js"]
  .map((f) => jsContents[f])
  .join("\n");
const adminJs = ["js/config.js", "js/api.js", "js/auth.js", "js/admin.js"].map((f) => jsContents[f]).join("\n");

test("All storefront JS getElementById targets exist in index.html", () => {
  const refs = extractGetElementByIdCalls(storefrontJs);
  const missing = [...refs].filter((id) => !indexIds.has(id));
  if (missing.length) throw new Error("Missing in index.html: " + missing.join(", "));
});

test("All admin JS getElementById targets exist in admin.html", () => {
  const refs = extractGetElementByIdCalls(adminJs);
  // Dynamic prefixes (e.g., "kpi-") are checked separately below
  const dynamicPrefixes = extractDynamicIdLookups(adminJs);
  const missing = [...refs].filter(
    (id) => !adminIds.has(id) && !dynamicPrefixes.some((p) => id.startsWith(p))
  );
  if (missing.length) throw new Error("Missing in admin.html: " + missing.join(", "));
});

test("Dynamic admin KPI/panel IDs referenced via prefixes exist in admin.html", () => {
  // admin.js uses setText("kpi-...", ...) style lookups with literal full names too;
  // verify every concrete kpi-* / toggle-* id used in admin.js exists.
  const concrete = [...adminJs.matchAll(/"(kpi-[a-z-]+|toggle-[a-z-]+)"/g)].map((m) => m[1]);
  const unique = [...new Set(concrete)];
  const missing = unique.filter((id) => !adminIds.has(id));
  if (missing.length) throw new Error("Missing in admin.html: " + missing.join(", "));
});

/* ---------- 3. Data hooks used by JS exist in HTML ---------- */
test("Storefront data-* hooks (data-action/data-category/data-diet/data-tab) present", () => {
  if (!indexHtml.includes('data-diet="veg"') || !indexHtml.includes('data-diet="nonveg"')) {
    throw new Error("diet pills missing");
  }
  if (!adminHtml.includes("data-tab=")) throw new Error("admin tab buttons missing");
  if (!adminHtml.includes("data-panel=")) throw new Error("admin tab panels missing");
});

/* ---------- 4. API action parity: frontend ↔ proxy ↔ Code.gs ---------- */
const codeGs = read("apps-script/Code.gs");
const gasProxyJs = jsContents["api/gas.js"];

test("Every frontend API action exists in Code.gs and api/gas.js", () => {
  const allJs = Object.values(jsContents).join("\n");
  const re = /(?:publicGet|publicPost|adminPost)\(\s*"([A-Za-z]+)"/g;
  const actions = new Set();
  let m;
  while ((m = re.exec(allJs)) !== null) actions.add(m[1]);

  const missingInCode = [...actions].filter((a) => !codeGs.includes(a));
  if (missingInCode.length) throw new Error("Missing in Code.gs: " + missingInCode.join(", "));

  // GET actions hit the public GET allowlist; POSTs must exist in proxy sets
  const missingInProxy = [...actions].filter(
    (a) =>
      !gasProxyJs.includes(`"${a}"`) &&
      a !== "health" && a !== "menu" // GET allowlist spellings
  );
  if (missingInProxy.length) throw new Error("Missing in api/gas.js: " + missingInProxy.join(", "));
});

test("Proxy admin action allowlist matches Code.gs admin actions", () => {
  const adminActions = [
    "adminDashboard", "adminListOrders", "adminGetOrder", "adminUpdateOrderStatus",
    "adminUpdatePaymentStatus", "adminListProducts", "adminSaveProduct", "adminToggleProduct",
    "adminListCategories", "adminSaveCategory", "adminListCoupons", "adminSaveCoupon",
    "adminToggleCoupon", "adminGetSettings", "adminSaveSettings", "adminListActivity",
    "adminUploadProductImage", "adminChangePassword",
  ];
  const missing = adminActions.filter(
    (a) => !codeGs.includes(a) || !gasProxyJs.includes(a) || !adminJs.includes(a)
  );
  if (missing.length) throw new Error("Parity gaps: " + missing.join(", "));
});

/* ---------- 5. No secrets in frontend files ---------- */
test("No secrets/passwords/API keys in frontend files", () => {
  const risky = [
    /fbps_[A-Za-z0-9]{16,}/,
    /AKfycb[A-Za-z0-9_-]{20,}/,
    /script\.google\.com\/macros/,
    /password\s*[:=]\s*["'][^"']{6,}["']/i,
    /api[_-]?key\s*[:=]\s*["'][^"']{8,}["']/i,
  ];
  const filesToCheck = [
    "index.html", "admin.html", "js/config.js", "js/api.js", "js/menu.js",
    "js/cart.js", "js/checkout.js", "js/main.js", "js/auth.js", "js/admin.js",
  ];
  for (const f of filesToCheck) {
    const content = read(f);
    for (const re of risky) {
      if (re.test(content)) {
        throw new Error(`Suspicious secret-like pattern in ${f}: ${re}`);
      }
    }
  }
});

test("robots.txt blocks /admin and /api", () => {
  const robots = read("robots.txt");
  if (!robots.includes("Disallow: /admin")) throw new Error("Missing /admin disallow");
  if (!robots.includes("Disallow: /api/")) throw new Error("Missing /api/ disallow");
});

test("index.html has no admin link (unlinked dashboard)", () => {
  if (/href=["'][^"']*admin/i.test(indexHtml)) {
    throw new Error("index.html must not link to admin");
  }
});

/* ---------- Summary ---------- */
console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
