/**
 * Fresh Batch — Configuration & Schema Definitions (Config.gs)
 *
 * Central configuration for Fresh Batch (Baneshwor, Kathmandu, Nepal).
 * Timezone: Asia/Kathmandu (NPT, UTC+05:45).
 */

var FB_TIMEZONE = "Asia/Kathmandu";
var FB_CURRENCY_CODE = "NPR";
var FB_CURRENCY_SYMBOL = "NPR";
var FB_SCHEMA_VERSION = "1.0.0";

var FB_ORDER_STATUSES = [
  "New",
  "Confirmed",
  "Preparing",
  "Ready",
  "Out for Delivery",
  "Completed",
  "Cancelled"
];

var FB_PAYMENT_STATUSES = [
  "Unpaid",
  "Partially Paid",
  "Paid",
  "Refunded"
];

var FB_PAYMENT_METHODS = [
  "Cash on Delivery",
  "eSewa",
  "Khalti",
  "Fonepay / QR",
  "Bank / Card Payment"
];

var FB_SPICE_LEVELS = ["Regular", "Mild", "Spicy"];

var FB_PROP_KEYS = {
  OWNER_USERNAME: "FB_OWNER_USERNAME",
  OWNER_PASSWORD_HASH: "FB_OWNER_PASSWORD_HASH",
  OWNER_SALT: "FB_OWNER_SALT",
  OWNER_EMAIL: "FB_OWNER_EMAIL",
  PROXY_SECRET: "FB_PROXY_SECRET",
  DRIVE_FOLDER_ID: "FB_DRIVE_FOLDER_ID",
  SESSION_PREFIX: "FB_SESS_",
  SESSION_INDEX_KEY: "FB_ACTIVE_SESSIONS",
  RATE_LIMIT_PREFIX: "FB_RL_",
  IDEMPOTENCY_PREFIX: "FB_IDEM_"
};

var FB_SESSION_CONFIG = {
  ABSOLUTE_TTL_SECONDS: 8 * 60 * 60, // 8 hours
  IDLE_TTL_SECONDS: 2 * 60 * 60,     // 2 hours
  MAX_LOGIN_ATTEMPTS: 5,
  LOGIN_LOCKOUT_SECONDS: 15 * 60,    // 15 minutes
  MAX_ORDERS_PER_WINDOW: 8,
  ORDER_RATE_WINDOW_SECONDS: 10 * 60 // 10 minutes
};

/**
 * Exact 8-sheet database schema.
 * Header order is canonical; all reads/writes map columns by header name.
 */
var FB_SHEETS = {
  Products: {
    name: "Products",
    headers: [
      "Product_ID",
      "SKU",
      "Name",
      "Slug",
      "Category_ID",
      "Category_Name",
      "Description",
      "Price",
      "Original_Price",
      "Is_Veg",
      "Badge",
      "Image_URL",
      "Drive_File_ID",
      "Available",
      "Featured",
      "Display_Order",
      "Created_At",
      "Updated_At"
    ]
  },
  Categories: {
    name: "Categories",
    headers: [
      "Category_ID",
      "Name",
      "Slug",
      "Description",
      "Display_Order",
      "Active",
      "Created_At",
      "Updated_At"
    ]
  },
  Orders: {
    name: "Orders",
    headers: [
      "Order_ID",
      "Created_At",
      "Updated_At",
      "Customer_Name",
      "Customer_Phone",
      "Customer_Email",
      "Fulfillment_Type",
      "Delivery_Address",
      "Landmark",
      "Order_Notes",
      "Spice_Level",
      "Payment_Method",
      "Coupon_Code",
      "Subtotal",
      "Delivery_Charge",
      "Discount_Amount",
      "Total_Amount",
      "Order_Status",
      "Payment_Status",
      "Source",
      "Idempotency_Key",
      "Email_Sent",
      "WhatsApp_Inquiry",
      "Status_History"
    ]
  },
  Order_Items: {
    name: "Order_Items",
    headers: [
      "Order_Item_ID",
      "Order_ID",
      "Product_ID",
      "Product_Name",
      "Category_Name",
      "Quantity",
      "Unit_Price",
      "Line_Total",
      "Created_At"
    ]
  },
  Payments: {
    name: "Payments",
    headers: [
      "Payment_ID",
      "Order_ID",
      "Created_At",
      "Updated_At",
      "Payment_Method",
      "Amount_Due",
      "Amount_Paid",
      "Payment_Status",
      "Transaction_Ref",
      "Paid_At",
      "Notes",
      "Updated_By"
    ]
  },
  Coupons: {
    name: "Coupons",
    headers: [
      "Coupon_ID",
      "Code",
      "Description",
      "Discount_Type",
      "Discount_Value",
      "Min_Order_Value",
      "Max_Discount",
      "Start_Date",
      "Expiry_Date",
      "Usage_Limit",
      "Used_Count",
      "Active",
      "Created_At",
      "Updated_At"
    ]
  },
  Settings: {
    name: "Settings",
    headers: [
      "Setting_Key",
      "Setting_Value",
      "Category",
      "Description",
      "Is_Public",
      "Updated_At"
    ]
  },
  Activity_Log: {
    name: "Activity_Log",
    headers: [
      "Log_ID",
      "Timestamp",
      "Actor",
      "Action",
      "Entity_Type",
      "Entity_ID",
      "Details",
      "IP_Hash"
    ]
  }
};

var FB_SHEET_ORDER = [
  "Categories",
  "Products",
  "Orders",
  "Order_Items",
  "Payments",
  "Coupons",
  "Settings",
  "Activity_Log"
];

/**
 * Verified Fresh Batch initial data (Baneshwor, Kathmandu).
 * Seeded ONLY into empty sheets by Setup.setupFreshBatchDatabase().
 * Existing rows are NEVER overwritten.
 */
var FB_INITIAL_CATEGORIES = [
  ["CAT-01", "Chicken Wraps", "chicken-wraps", "Freshly toasted tortilla wraps with crispy or grilled chicken", 1, true],
  ["CAT-02", "Veg Wraps", "veg-wraps", "Fresh vegetarian tortilla wraps loaded with crisp veggies and sauces", 2, true],
  ["CAT-03", "Chicken Sandwiches", "chicken-sandwiches", "Golden toasted chicken sandwiches served with crispy fries", 3, true],
  ["CAT-04", "Veg Sandwiches", "veg-sandwiches", "Toasted vegetable and cheese sandwiches served with crispy fries", 4, true],
  ["CAT-05", "Burgers & Snacks", "burgers-and-snacks", "Crispy zinger burgers and spiced chicken sausage snacks", 5, true],
  ["CAT-06", "Classic Fries", "classic-fries", "Golden crisp french fries with signature seasonings", 6, true],
  ["CAT-07", "Loaded Fries", "loaded-fries", "Golden fries loaded with cheese sauce, mayo and toppings", 7, true],
  ["CAT-08", "Combos", "combos", "Curated Fresh Batch value meal combos", 8, true]
];

var FB_INITIAL_PRODUCTS = [
  // Chicken Wraps
  ["PRD-001", "FB-CW-01", "Classic Chicken Wrap", "classic-chicken-wrap", "CAT-01", "Chicken Wraps", "Tortilla filled with crispy or grilled chicken, lettuce, cabbage, fries and mayonnaise", 225, "", false, "Bestseller", "", "", true, true, 1],
  ["PRD-002", "FB-CW-02", "Chicken Cheese Wrap", "chicken-cheese-wrap", "CAT-01", "Chicken Wraps", "Chicken strips, creamy cheese sauce, lettuce, fries and mayonnaise in a toasted tortilla", 249, "", false, "Chef's Pick", "", "", true, true, 2],

  // Veg Wraps
  ["PRD-003", "FB-VW-01", "Classic Veg Wrap", "classic-veg-wrap", "CAT-02", "Veg Wraps", "Tortilla filled with fresh lettuce, cabbage, cucumber, tomato, fries and mayonnaise", 190, "", true, "", "", "", true, false, 3],
  ["PRD-004", "FB-VW-02", "Veg Cheese Wrap", "veg-cheese-wrap", "CAT-02", "Veg Wraps", "Tortilla filled with lettuce, cabbage, cucumber, tomato, fries, cheese sauce and mayonnaise", 200, "", true, "", "", "", true, false, 4],

  // Chicken Sandwiches
  ["PRD-005", "FB-CS-01", "Classic Chicken Sandwich", "classic-chicken-sandwich", "CAT-03", "Chicken Sandwiches", "Crispy or grilled chicken, lettuce, cucumber, onion and mayonnaise served with fries", 185, "", false, "", "", "", true, false, 5],

  // Veg Sandwiches
  ["PRD-006", "FB-VS-01", "Veg Cheese Sandwich", "veg-cheese-sandwich", "CAT-04", "Veg Sandwiches", "Toasted bread, capsicum, onion, tomato, vegetables and creamy cheese sauce with fries", 169, "", true, "", "", "", true, false, 6],
  ["PRD-007", "FB-VS-02", "Veg Sandwich", "veg-sandwich", "CAT-04", "Veg Sandwiches", "Toasted bread with crisp capsicum, onion, tomato, mixed vegetables and creamy dressing with fries", 169, "", true, "", "", "", true, false, 7],

  // Burgers & Snacks
  ["PRD-008", "FB-BS-01", "Mini Zinger Burger", "mini-zinger-burger", "CAT-05", "Burgers & Snacks", "Crispy, juicy chicken fillet in spicy seasoning with fresh lettuce and creamy mayo in a soft bun", 150, "", false, "", "", "", true, false, 8],
  ["PRD-009", "FB-BS-02", "Zinger Burger", "zinger-burger", "CAT-05", "Burgers & Snacks", "Full-size crispy, juicy spiced chicken fillet topped with fresh lettuce and creamy mayo in a soft bun", 180, "", false, "Bestseller", "", "", true, true, 9],
  ["PRD-010", "FB-BS-03", "Chicken Sausage", "chicken-sausage", "CAT-05", "Burgers & Snacks", "Deep-fried chicken sausage tossed with aromatic masala", 45, "", false, "", "", "", true, false, 10],
  ["PRD-011", "FB-BS-04", "Double Chicken Sausage", "double-chicken-sausage", "CAT-05", "Burgers & Snacks", "Two deep-fried chicken sausages tossed with aromatic masala", 80, "", false, "", "", "", true, false, 11],

  // Classic Fries
  ["PRD-012", "FB-CF-01", "Classic Fries", "classic-fries", "CAT-06", "Classic Fries", "Golden crispy french fries with classic salt seasoning", 120, "", true, "", "", "", true, false, 12],
  ["PRD-013", "FB-CF-02", "Peri Peri Fries", "peri-peri-fries", "CAT-06", "Classic Fries", "Crispy fries tossed with zesty, spicy peri peri seasoning", 145, "", true, "", "", "", true, false, 13],
  ["PRD-014", "FB-CF-03", "Masala Fries", "masala-fries", "CAT-06", "Classic Fries", "Golden fries coated with our special spicy masala seasoning", 145, "", true, "", "", "", true, false, 14],

  // Loaded Fries
  ["PRD-015", "FB-LF-01", "Chicken Loaded Fries", "chicken-loaded-fries", "CAT-07", "Loaded Fries", "Crispy chicken bites, golden fries, cheese sauce, mayonnaise and smoky BBQ drizzle", 299, "", false, "Bestseller", "", "", true, true, 15],
  ["PRD-016", "FB-LF-02", "Spicy Chicken Loaded Fries", "spicy-chicken-loaded-fries", "CAT-07", "Loaded Fries", "Spicy chicken bites, golden fries, cheese sauce, chilli mayo and chilli flakes", 299, "", false, "Spicy", "", "", true, false, 16],
  ["PRD-017", "FB-LF-03", "Veg Loaded Fries", "veg-loaded-fries", "CAT-07", "Loaded Fries", "Golden fries topped with sauteed vegetables, capsicum, onion, cheese sauce and mayo", 200, "", true, "", "", "", true, false, 17],

  // Combos
  ["PRD-018", "FB-CB-01", "Wrap & Peri Peri Combo", "wrap-and-peri-peri-combo", "CAT-08", "Combos", "1 Classic Chicken Wrap + 1 Peri Peri Fries", 329, 370, false, "Bestseller", "", "", true, true, 18],
  ["PRD-019", "FB-CB-02", "Zinger Crunch Box", "zinger-crunch-box", "CAT-08", "Combos", "1 Zinger Burger + 1 Classic Fries + 1 Chicken Sausage", 299, 345, false, "Great Value", "", "", true, false, 19],
  ["PRD-020", "FB-CB-03", "Veg Cheese & Masala Combo", "veg-cheese-and-masala-combo", "CAT-08", "Combos", "1 Veg Cheese Wrap + 1 Masala Fries", 299, 345, true, "Veg Special", "", "", true, false, 20],
  ["PRD-021", "FB-CB-04", "Squad Sharing Feast", "squad-sharing-feast", "CAT-08", "Combos", "2 Classic Chicken Wraps + 1 Zinger Burger + 1 Chicken Loaded Fries", 829, 929, false, "Save NPR 100", "", "", true, true, 21]
];

var FB_INITIAL_SETTINGS = [
  // Public storefront settings
  ["Business_Name", "Fresh Batch", "brand", "Restaurant display name", true],
  ["Tagline", "Fresh Cravings. Freshly Made.", "brand", "Brand tagline", true],
  ["Phone_Display", "984-6222765", "contact", "Formatted phone number", true],
  ["Phone_Raw", "9846222765", "contact", "Dialable phone number", true],
  ["WhatsApp_Number", "9779846222765", "contact", "WhatsApp number with country code (digits only)", true],
  ["Business_Email", "Freshbatchktm@gmail.com", "contact", "Business contact and notification email", true],
  ["Address_Full", "Baneshwor, Kathmandu, Nepal", "location", "Kitchen address", true],
  ["Area_Served", "Baneshwor & Kathmandu (within 10 km) + Pathao", "location", "Delivery coverage summary", true],
  ["Opening_Hours", "11:00 AM - 8:00 PM (Daily)", "hours", "Business hours", true],
  ["Maps_Url", "https://maps.app.goo.gl/xkBXKR8ExyNTdYwUA", "location", "Google Maps location link", true],
  ["Review_Url", "https://maps.app.goo.gl/xkBXKR8ExyNTdYwUA", "social", "Google Maps review link", true],
  ["Instagram_Url", "", "social", "Instagram profile URL (add in Settings)", true],
  ["Facebook_Url", "", "social", "Facebook page URL (add in Settings)", true],
  ["TikTok_Url", "", "social", "TikTok profile URL (add in Settings)", true],
  ["Currency_Code", "NPR", "commerce", "Store currency code", true],
  ["Currency_Symbol", "NPR", "commerce", "Displayed currency label", true],
  ["Store_Open", "TRUE", "operations", "Master store open/closed toggle", true],
  ["Online_Ordering_Enabled", "TRUE", "operations", "Enable or disable online ordering", true],
  ["Delivery_Enabled", "TRUE", "operations", "Enable or disable delivery fulfillment", true],
  ["Pickup_Enabled", "TRUE", "operations", "Enable or disable self-pickup fulfillment", true],
  ["Delivery_Charge", "0", "commerce", "Flat delivery charge in NPR (0 = ride-sharing fare applies)", true],
  ["Free_Delivery_Min", "0", "commerce", "Minimum subtotal for free delivery (0 = disabled)", true],
  ["Delivery_Policy", "Delivery within 10 km at standard ride-sharing fare, or order via Pathao.", "commerce", "Delivery policy note", true],
  ["Pickup_Policy", "Please inform us at least 15 minutes before pickup. We will notify you once freshly prepared.", "commerce", "Self-pickup note", true],
  ["Payment_Methods", "Cash on Delivery,eSewa,Khalti,Fonepay / QR,Bank / Card Payment", "commerce", "Comma-separated accepted payment methods", true],
  ["Closed_Message", "We are currently closed. Opening hours: 11:00 AM - 8:00 PM (Daily).", "operations", "Banner shown when store is closed", true],
  ["Announcement_Banner", "Freshly made wraps, zinger burgers, sandwiches & loaded fries in Baneshwor.", "brand", "Top announcement text", true],

  // Private backend settings (never returned to public bootstrap)
  ["Order_Email_Notifications", "TRUE", "notifications", "Email owner on every new confirmed website order", false],
  ["Customer_Email_Notifications", "TRUE", "notifications", "Email customer confirmation when customer provides email", false],
  ["Max_Upload_MB", "5", "uploads", "Maximum food image upload size in MB", false]
];
