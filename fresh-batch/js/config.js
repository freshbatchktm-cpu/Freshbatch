/**
 * Fresh Batch — Public Frontend Configuration (js/config.js)
 *
 * Contains ZERO secrets, passwords, or private tokens.
 * Live products, prices, coupons, hours, and store toggles are synced
 * dynamically from Google Sheets via /api/gas (Vercel Serverless Proxy).
 */
window.FB_CONFIG = {
  brandName: "Fresh Batch",
  tagline: "Fresh Cravings. Freshly Made.",
  domain: "https://www.freshbatch.com.np",
  apiEndpoint: "/api/gas",

  orderStatuses: [
    "New",
    "Confirmed",
    "Preparing",
    "Ready",
    "Out for Delivery",
    "Completed",
    "Cancelled",
  ],

  paymentStatuses: [
    "Unpaid",
    "Partially Paid",
    "Paid",
    "Refunded",
  ],

  spiceLevels: ["Regular", "Mild", "Spicy"],

  // Used only as initial display fallback until live Google Sheets settings load
  defaultSettings: {
    businessName: "Fresh Batch",
    tagline: "Fresh Cravings. Freshly Made.",
    phoneDisplay: "984-6222765",
    phoneRaw: "9846222765",
    whatsappNumber: "9779846222765",
    businessEmail: "Freshbatchktm@gmail.com",
    addressFull: "Baneshwor, Kathmandu, Nepal",
    areaServed: "Baneshwor & Kathmandu (within 10 km) + Pathao",
    openingHours: "11:00 AM - 8:00 PM (Daily)",
    mapsUrl: "https://maps.app.goo.gl/xkBXKR8ExyNTdYwUA",
    reviewUrl: "https://maps.app.goo.gl/xkBXKR8ExyNTdYwUA",
    instagramUrl: "",
    facebookUrl: "",
    tiktokUrl: "",
    currencyCode: "NPR",
    currencySymbol: "NPR",
    storeOpen: true,
    onlineOrderingEnabled: true,
    deliveryEnabled: true,
    pickupEnabled: true,
    deliveryCharge: 0,
    freeDeliveryMin: 0,
    deliveryPolicy: "Delivery within 10 km at standard ride-sharing fare, or order via Pathao.",
    pickupPolicy: "Please inform us at least 15 minutes before pickup. We will notify you once freshly prepared.",
    paymentMethods: [
      "Cash on Delivery",
      "eSewa",
      "Khalti",
      "Fonepay / QR",
      "Bank / Card Payment",
    ],
    closedMessage: "We are currently closed. Opening hours: 11:00 AM - 8:00 PM (Daily).",
    announcementBanner: "Freshly made wraps, zinger burgers, sandwiches & loaded fries in Baneshwor.",
  },

  // Used only as initial display fallback until live Google Sheets categories load
  defaultCategories: [
    { id: "CAT-01", name: "Chicken Wraps", slug: "chicken-wraps", displayOrder: 1 },
    { id: "CAT-02", name: "Veg Wraps", slug: "veg-wraps", displayOrder: 2 },
    { id: "CAT-03", name: "Chicken Sandwiches", slug: "chicken-sandwiches", displayOrder: 3 },
    { id: "CAT-04", name: "Veg Sandwiches", slug: "veg-sandwiches", displayOrder: 4 },
    { id: "CAT-05", name: "Burgers & Snacks", slug: "burgers-and-snacks", displayOrder: 5 },
    { id: "CAT-06", name: "Classic Fries", slug: "classic-fries", displayOrder: 6 },
    { id: "CAT-07", name: "Loaded Fries", slug: "loaded-fries", displayOrder: 7 },
    { id: "CAT-08", name: "Combos", slug: "combos", displayOrder: 8 },
  ],

  // Used only as initial display fallback until live Google Sheets products load
  defaultProducts: [
    { id: "PRD-001", name: "Classic Chicken Wrap", categoryId: "CAT-01", category: "Chicken Wraps", description: "Tortilla filled with crispy or grilled chicken, lettuce, cabbage, fries and mayonnaise", price: 225, originalPrice: null, isVeg: false, badge: "Bestseller", image: "", available: true, featured: true, displayOrder: 1 },
    { id: "PRD-002", name: "Chicken Cheese Wrap", categoryId: "CAT-01", category: "Chicken Wraps", description: "Chicken strips, creamy cheese sauce, lettuce, fries and mayonnaise in a toasted tortilla", price: 249, originalPrice: null, isVeg: false, badge: "Chef's Pick", image: "", available: true, featured: true, displayOrder: 2 },
    { id: "PRD-003", name: "Classic Veg Wrap", categoryId: "CAT-02", category: "Veg Wraps", description: "Tortilla filled with fresh lettuce, cabbage, cucumber, tomato, fries and mayonnaise", price: 190, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 3 },
    { id: "PRD-004", name: "Veg Cheese Wrap", categoryId: "CAT-02", category: "Veg Wraps", description: "Tortilla filled with lettuce, cabbage, cucumber, tomato, fries, cheese sauce and mayonnaise", price: 200, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 4 },
    { id: "PRD-005", name: "Classic Chicken Sandwich", categoryId: "CAT-03", category: "Chicken Sandwiches", description: "Crispy or grilled chicken, lettuce, cucumber, onion and mayonnaise served with fries", price: 185, originalPrice: null, isVeg: false, badge: "", image: "", available: true, featured: false, displayOrder: 5 },
    { id: "PRD-006", name: "Veg Cheese Sandwich", categoryId: "CAT-04", category: "Veg Sandwiches", description: "Toasted bread, capsicum, onion, tomato, vegetables and creamy cheese sauce with fries", price: 169, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 6 },
    { id: "PRD-007", name: "Veg Sandwich", categoryId: "CAT-04", category: "Veg Sandwiches", description: "Toasted bread with crisp capsicum, onion, tomato, mixed vegetables and creamy dressing with fries", price: 169, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 7 },
    { id: "PRD-008", name: "Mini Zinger Burger", categoryId: "CAT-05", category: "Burgers & Snacks", description: "Crispy, juicy chicken fillet in spicy seasoning with fresh lettuce and creamy mayo in a soft bun", price: 150, originalPrice: null, isVeg: false, badge: "", image: "", available: true, featured: false, displayOrder: 8 },
    { id: "PRD-009", name: "Zinger Burger", categoryId: "CAT-05", category: "Burgers & Snacks", description: "Full-size crispy, juicy spiced chicken fillet topped with fresh lettuce and creamy mayo in a soft bun", price: 180, originalPrice: null, isVeg: false, badge: "Bestseller", image: "", available: true, featured: true, displayOrder: 9 },
    { id: "PRD-010", name: "Chicken Sausage", categoryId: "CAT-05", category: "Burgers & Snacks", description: "Deep-fried chicken sausage tossed with aromatic masala", price: 45, originalPrice: null, isVeg: false, badge: "", image: "", available: true, featured: false, displayOrder: 10 },
    { id: "PRD-011", name: "Double Chicken Sausage", categoryId: "CAT-05", category: "Burgers & Snacks", description: "Two deep-fried chicken sausages tossed with aromatic masala", price: 80, originalPrice: null, isVeg: false, badge: "", image: "", available: true, featured: false, displayOrder: 11 },
    { id: "PRD-012", name: "Classic Fries", categoryId: "CAT-06", category: "Classic Fries", description: "Golden crispy french fries with classic salt seasoning", price: 120, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 12 },
    { id: "PRD-013", name: "Peri Peri Fries", categoryId: "CAT-06", category: "Classic Fries", description: "Crispy fries tossed with zesty, spicy peri peri seasoning", price: 145, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 13 },
    { id: "PRD-014", name: "Masala Fries", categoryId: "CAT-06", category: "Classic Fries", description: "Golden fries coated with our special spicy masala seasoning", price: 145, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 14 },
    { id: "PRD-015", name: "Chicken Loaded Fries", categoryId: "CAT-07", category: "Loaded Fries", description: "Crispy chicken bites, golden fries, cheese sauce, mayonnaise and smoky BBQ drizzle", price: 299, originalPrice: null, isVeg: false, badge: "Bestseller", image: "", available: true, featured: true, displayOrder: 15 },
    { id: "PRD-016", name: "Spicy Chicken Loaded Fries", categoryId: "CAT-07", category: "Loaded Fries", description: "Spicy chicken bites, golden fries, cheese sauce, chilli mayo and chilli flakes", price: 299, originalPrice: null, isVeg: false, badge: "Spicy", image: "", available: true, featured: false, displayOrder: 16 },
    { id: "PRD-017", name: "Veg Loaded Fries", categoryId: "CAT-07", category: "Loaded Fries", description: "Golden fries topped with sauteed vegetables, capsicum, onion, cheese sauce and mayo", price: 200, originalPrice: null, isVeg: true, badge: "", image: "", available: true, featured: false, displayOrder: 17 },
    { id: "PRD-018", name: "Wrap & Peri Peri Combo", categoryId: "CAT-08", category: "Combos", description: "1 Classic Chicken Wrap + 1 Peri Peri Fries", price: 329, originalPrice: 370, isVeg: false, badge: "Bestseller", image: "", available: true, featured: true, displayOrder: 18 },
    { id: "PRD-019", name: "Zinger Crunch Box", categoryId: "CAT-08", category: "Combos", description: "1 Zinger Burger + 1 Classic Fries + 1 Chicken Sausage", price: 299, originalPrice: 345, isVeg: false, badge: "Great Value", image: "", available: true, featured: false, displayOrder: 19 },
    { id: "PRD-020", name: "Veg Cheese & Masala Combo", categoryId: "CAT-08", category: "Combos", description: "1 Veg Cheese Wrap + 1 Masala Fries", price: 299, originalPrice: 345, isVeg: true, badge: "Veg Special", image: "", available: true, featured: false, displayOrder: 20 },
    { id: "PRD-021", name: "Squad Sharing Feast", categoryId: "CAT-08", category: "Combos", description: "2 Classic Chicken Wraps + 1 Zinger Burger + 1 Chicken Loaded Fries", price: 829, originalPrice: 929, isVeg: false, badge: "Save NPR 100", image: "", available: true, featured: true, displayOrder: 21 },
  ],

  /**
   * Resolves a safe local fallback food photo when a product has no custom
   * Google Drive Image_URL configured yet.
   */
  resolveFallbackImage: function (item) {
    if (item && item.image && String(item.image).trim() !== "") {
      return String(item.image).trim();
    }
    var text = (((item && item.name) || "") + " " + ((item && item.category) || "")).toLowerCase();
    if (text.indexOf("combo") !== -1 || text.indexOf("feast") !== -1) {
      return "images/hero-spread.jpg";
    }
    if (text.indexOf("loaded") !== -1 || text.indexOf("fries") !== -1) {
      return "images/loaded-fries.jpg";
    }
    if (text.indexOf("sandwich") !== -1) {
      return "images/sandwich.jpg";
    }
    if (text.indexOf("burger") !== -1 || text.indexOf("zinger") !== -1 || text.indexOf("sausage") !== -1) {
      return "images/zinger-burger.jpg";
    }
    if (text.indexOf("veg") !== -1 && text.indexOf("wrap") !== -1) {
      return "images/veg-wrap.jpg";
    }
    if (text.indexOf("wrap") !== -1) {
      return "images/chicken-wrap.jpg";
    }
    return "images/hero-spread.jpg";
  },
};
