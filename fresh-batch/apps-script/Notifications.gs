/**
 * Fresh Batch — Gmail / MailApp Order Notifications (Notifications.gs)
 */

var FBNotifications = (function () {
  function escapeHtml_(str) {
    return String(str === undefined || str === null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatNpr_(amount) {
    return "NPR " + Math.round(FBDatabase.toNumber_(amount, 0));
  }

  function getNotificationEmail_(settingsMap) {
    var props = PropertiesService.getScriptProperties();
    var ownerEmail = FBSecurity.sanitizeEmail(props.getProperty(FB_PROP_KEYS.OWNER_EMAIL) || "");
    var sheetEmail = FBSecurity.sanitizeEmail(settingsMap.Business_Email || "");
    return ownerEmail || sheetEmail;
  }

  function sendNewOrderNotifications_(orderRecord, orderItems, settingsMap) {
    var result = {
      attempted: false,
      ownerEmailSent: false,
      customerEmailSent: false,
      error: ""
    };

    if (MailApp.getRemainingDailyQuota() <= 0) {
      result.error = "Daily MailApp email quota exhausted.";
      return result;
    }

    var ownerEnabled = settingsMap.Order_Email_Notifications === undefined
      ? true
      : FBDatabase.toBool_(settingsMap.Order_Email_Notifications);
    var customerEnabled = settingsMap.Customer_Email_Notifications === undefined
      ? true
      : FBDatabase.toBool_(settingsMap.Customer_Email_Notifications);

    var businessEmail = getNotificationEmail_(settingsMap);
    var businessName = settingsMap.Business_Name || "Fresh Batch";
    var phoneDisplay = settingsMap.Phone_Display || "";
    var addressFull = settingsMap.Address_Full || "Baneshwor, Kathmandu, Nepal";

    var itemLinesText = [];
    var itemRowsHtml = [];
    for (var i = 0; i < orderItems.length; i++) {
      var it = orderItems[i];
      itemLinesText.push(
        "- " + it.Quantity + "x " + it.Product_Name + " (" + formatNpr_(it.Line_Total) + ")"
      );
      itemRowsHtml.push(
        "<tr>" +
          "<td style='padding:6px 10px;border-bottom:1px solid #e5e7eb;'>" + escapeHtml_(it.Product_Name) + "</td>" +
          "<td style='padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:center;'>" + escapeHtml_(it.Quantity) + "</td>" +
          "<td style='padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right;'>" + escapeHtml_(formatNpr_(it.Line_Total)) + "</td>" +
        "</tr>"
      );
    }

    var summaryBlock =
      "Order ID: " + orderRecord.Order_ID + "\n" +
      "Time: " + orderRecord.Created_At + "\n" +
      "Customer: " + orderRecord.Customer_Name + " (" + orderRecord.Customer_Phone + ")\n" +
      "Fulfillment: " + orderRecord.Fulfillment_Type + "\n" +
      (orderRecord.Delivery_Address ? "Address: " + orderRecord.Delivery_Address + "\n" : "") +
      (orderRecord.Landmark ? "Landmark: " + orderRecord.Landmark + "\n" : "") +
      "Payment Method: " + orderRecord.Payment_Method + " (" + orderRecord.Payment_Status + ")\n" +
      (orderRecord.Coupon_Code ? "Coupon: " + orderRecord.Coupon_Code + " (-" + formatNpr_(orderRecord.Discount_Amount) + ")\n" : "") +
      (orderRecord.Order_Notes ? "Notes: " + orderRecord.Order_Notes + "\n" : "") +
      "\nItems:\n" + itemLinesText.join("\n") + "\n\n" +
      "Subtotal: " + formatNpr_(orderRecord.Subtotal) + "\n" +
      "Delivery Charge: " + formatNpr_(orderRecord.Delivery_Charge) + "\n" +
      "Discount: -" + formatNpr_(orderRecord.Discount_Amount) + "\n" +
      "Total: " + formatNpr_(orderRecord.Total_Amount);

    var itemsTableHtml =
      "<table style='width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px;margin:12px 0;'>" +
        "<thead><tr style='background:#1D3557;color:#ffffff;'>" +
          "<th style='padding:8px 10px;text-align:left;'>Item</th>" +
          "<th style='padding:8px 10px;text-align:center;'>Qty</th>" +
          "<th style='padding:8px 10px;text-align:right;'>Total</th>" +
        "</tr></thead>" +
        "<tbody>" + itemRowsHtml.join("") + "</tbody>" +
      "</table>" +
      "<p style='font-family:Arial,sans-serif;font-size:14px;margin:8px 0;'>" +
        "Subtotal: <strong>" + escapeHtml_(formatNpr_(orderRecord.Subtotal)) + "</strong><br/>" +
        "Delivery: <strong>" + escapeHtml_(formatNpr_(orderRecord.Delivery_Charge)) + "</strong><br/>" +
        (orderRecord.Discount_Amount > 0
          ? "Discount (" + escapeHtml_(orderRecord.Coupon_Code) + "): <strong>-" + escapeHtml_(formatNpr_(orderRecord.Discount_Amount)) + "</strong><br/>"
          : "") +
        "Grand Total: <strong style='color:#E63946;'>" + escapeHtml_(formatNpr_(orderRecord.Total_Amount)) + "</strong>" +
      "</p>";

    // 1. Owner alert email
    if (ownerEnabled && businessEmail) {
      result.attempted = true;
      try {
        var ownerHtml =
          "<div style='font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;'>" +
            "<div style='background:#1D3557;color:#FFBE0B;padding:16px 20px;'>" +
              "<h2 style='margin:0;'>New Fresh Batch Order: " + escapeHtml_(orderRecord.Order_ID) + "</h2>" +
            "</div>" +
            "<div style='padding:18px 20px;color:#263238;'>" +
              "<p style='margin:0 0 10px;'><strong>Customer:</strong> " + escapeHtml_(orderRecord.Customer_Name) + " (" + escapeHtml_(orderRecord.Customer_Phone) + ")<br/>" +
              "<strong>Type:</strong> " + escapeHtml_(orderRecord.Fulfillment_Type) + "<br/>" +
              (orderRecord.Delivery_Address ? "<strong>Address:</strong> " + escapeHtml_(orderRecord.Delivery_Address) + "<br/>" : "") +
              (orderRecord.Landmark ? "<strong>Landmark:</strong> " + escapeHtml_(orderRecord.Landmark) + "<br/>" : "") +
              "<strong>Payment:</strong> " + escapeHtml_(orderRecord.Payment_Method) + " (" + escapeHtml_(orderRecord.Payment_Status) + ")<br/>" +
              (orderRecord.Spice_Level ? "<strong>Spice:</strong> " + escapeHtml_(orderRecord.Spice_Level) + "<br/>" : "") +
              (orderRecord.Order_Notes ? "<strong>Notes:</strong> " + escapeHtml_(orderRecord.Order_Notes) + "</p>" : "</p>") +
              itemsTableHtml +
            "</div>" +
          "</div>";

        MailApp.sendEmail({
          to: businessEmail,
          subject: "[" + businessName + "] New Order " + orderRecord.Order_ID + " - " + formatNpr_(orderRecord.Total_Amount),
          body: "New website order received:\n\n" + summaryBlock,
          htmlBody: ownerHtml,
          name: businessName + " Orders"
        });
        result.ownerEmailSent = true;
      } catch (err) {
        result.error = "Owner email failed: " + String(err);
      }
    }

    // 2. Customer confirmation email (only when customer gave a valid email)
    var customerEmail = FBSecurity.sanitizeEmail(orderRecord.Customer_Email || "");
    if (customerEnabled && customerEmail && MailApp.getRemainingDailyQuota() > 0) {
      result.attempted = true;
      try {
        var custHtml =
          "<div style='font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;'>" +
            "<div style='background:#1D3557;color:#ffffff;padding:16px 20px;'>" +
              "<h2 style='margin:0;color:#FFBE0B;'>" + escapeHtml_(businessName) + "</h2>" +
              "<p style='margin:4px 0 0;font-size:13px;'>Fresh Cravings. Freshly Made.</p>" +
            "</div>" +
            "<div style='padding:18px 20px;color:#263238;'>" +
              "<p>Hi " + escapeHtml_(orderRecord.Customer_Name) + ",</p>" +
              "<p>We have received your order <strong>" + escapeHtml_(orderRecord.Order_ID) + "</strong>. Our kitchen will confirm and begin preparing it shortly.</p>" +
              itemsTableHtml +
              "<p style='font-size:13px;color:#546e7a;margin-top:16px;'>" +
                escapeHtml_(addressFull) + (phoneDisplay ? " &middot; Phone: " + escapeHtml_(phoneDisplay) : "") +
              "</p>" +
            "</div>" +
          "</div>";

        MailApp.sendEmail({
          to: customerEmail,
          subject: "Order Received (" + orderRecord.Order_ID + ") - " + businessName,
          body: "Hi " + orderRecord.Customer_Name + ",\n\nThank you for ordering from " + businessName + "!\n\n" + summaryBlock + "\n\n" + addressFull + (phoneDisplay ? "\nPhone: " + phoneDisplay : ""),
          htmlBody: custHtml,
          name: businessName
        });
        result.customerEmailSent = true;
      } catch (err) {
        result.error = (result.error ? result.error + " | " : "") + "Customer email failed: " + String(err);
      }
    }

    return result;
  }

  return {
    sendNewOrderNotifications_: sendNewOrderNotifications_
  };
})();
