/**
 * Fresh Batch — Payment Records & Status Management (Payments.gs)
 */

var FBPayments = (function () {
  function formatPayment_(r) {
    return {
      paymentId: String(r.Payment_ID || "").trim(),
      orderId: String(r.Order_ID || "").trim(),
      createdAt: String(r.Created_At || ""),
      updatedAt: String(r.Updated_At || ""),
      paymentMethod: String(r.Payment_Method || "").trim(),
      amountDue: FBDatabase.toNumber_(r.Amount_Due, 0),
      amountPaid: FBDatabase.toNumber_(r.Amount_Paid, 0),
      paymentStatus: String(r.Payment_Status || "Unpaid").trim(),
      transactionRef: String(r.Transaction_Ref || "").trim(),
      paidAt: String(r.Paid_At || ""),
      notes: String(r.Notes || "").trim(),
      updatedBy: String(r.Updated_By || "").trim()
    };
  }

  function createInitialPaymentUnlocked_(orderRecord) {
    var now = FBDatabase.nowKathmandu_();
    var record = {
      Payment_ID: FBDatabase.generateId_("PAY"),
      Order_ID: orderRecord.Order_ID,
      Created_At: now,
      Updated_At: now,
      Payment_Method: orderRecord.Payment_Method || "Cash on Delivery",
      Amount_Due: FBDatabase.toNumber_(orderRecord.Total_Amount, 0),
      Amount_Paid: 0,
      Payment_Status: "Unpaid",
      Transaction_Ref: "",
      Paid_At: "",
      Notes: "",
      Updated_By: "system"
    };
    FBDatabase.insertRowUnlocked_("Payments", record);
    return formatPayment_(record);
  }

  function getPaymentsForOrder_(orderId) {
    var target = String(orderId || "").trim();
    return FBDatabase.findRows_("Payments", function (r) {
      return String(r.Order_ID || "").trim() === target;
    }).map(formatPayment_);
  }

  function adminUpdatePaymentStatus(session, payload) {
    var orderId = FBSecurity.sanitizeId(payload.orderId || "", 40);
    var status = String(payload.paymentStatus || "").trim();
    var amountPaidRaw = payload.amountPaid;
    var transactionRef = FBSecurity.safeSheetText(payload.transactionRef || "", 100);
    var notes = FBSecurity.safeSheetText(payload.notes || "", 300);

    if (!orderId) {
      return { ok: false, code: "VALIDATION_ERROR", error: "Order ID is required." };
    }
    if (FB_PAYMENT_STATUSES.indexOf(status) === -1) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid payment status. Allowed: " + FB_PAYMENT_STATUSES.join(", ")
      };
    }

    var now = FBDatabase.nowKathmandu_();
    return FBDatabase.withWriteLock_(function () {
      var order = FBDatabase.findById_("Orders", "Order_ID", orderId);
      if (!order) {
        return { ok: false, code: "NOT_FOUND", error: "Order not found." };
      }

      var amountDue = Math.max(0, FBDatabase.toNumber_(order.Total_Amount, 0));
      var payments = getPaymentsForOrder_(orderId);
      var existingPayment = payments.length > 0 ? payments[0] : null;

      var amountPaid;
      if (status === "Paid") {
        amountPaid = amountPaidRaw !== undefined && amountPaidRaw !== ""
          ? Math.max(0, Math.round(FBDatabase.toNumber_(amountPaidRaw, amountDue)))
          : amountDue;
      } else if (status === "Unpaid") {
        amountPaid = amountPaidRaw !== undefined && amountPaidRaw !== ""
          ? Math.max(0, Math.round(FBDatabase.toNumber_(amountPaidRaw, 0)))
          : 0;
      } else {
        amountPaid = Math.max(0, Math.round(FBDatabase.toNumber_(amountPaidRaw, existingPayment ? existingPayment.amountPaid : 0)));
      }

      var updatedPayment;
      if (existingPayment) {
        var paymentPatch = {
          Amount_Due: amountDue,
          Amount_Paid: amountPaid,
          Payment_Status: status,
          Transaction_Ref: transactionRef || existingPayment.transactionRef,
          Notes: notes || existingPayment.notes,
          Paid_At: status === "Paid" ? (existingPayment.paidAt || now) : existingPayment.paidAt,
          Updated_By: session.username,
          Updated_At: now
        };
        if (payload.paymentMethod && FB_PAYMENT_METHODS.indexOf(payload.paymentMethod) !== -1) {
          paymentPatch.Payment_Method = payload.paymentMethod;
        }
        var row = FBDatabase.updateRowByIdUnlocked_("Payments", "Payment_ID", existingPayment.paymentId, paymentPatch);
        updatedPayment = formatPayment_(row);
      } else {
        var createdRec = {
          Payment_ID: FBDatabase.generateId_("PAY"),
          Order_ID: orderId,
          Created_At: now,
          Updated_At: now,
          Payment_Method: payload.paymentMethod || order.Payment_Method || "Cash on Delivery",
          Amount_Due: amountDue,
          Amount_Paid: amountPaid,
          Payment_Status: status,
          Transaction_Ref: transactionRef,
          Paid_At: status === "Paid" ? now : "",
          Notes: notes,
          Updated_By: session.username
        };
        FBDatabase.insertRowUnlocked_("Payments", createdRec);
        updatedPayment = formatPayment_(createdRec);
      }

      FBDatabase.updateRowByIdUnlocked_("Orders", "Order_ID", orderId, {
        Payment_Status: status,
        Payment_Method: updatedPayment.paymentMethod,
        Updated_At: now
      });

      FBSecurity.logActivity(session.username, "UPDATE_PAYMENT", "payment", orderId, {
        paymentStatus: status,
        amountPaid: amountPaid,
        amountDue: amountDue
      });

      return {
        ok: true,
        data: {
          payment: updatedPayment,
          orderPaymentStatus: status
        }
      };
    });
  }

  return {
    formatPayment_: formatPayment_,
    createInitialPaymentUnlocked_: createInitialPaymentUnlocked_,
    getPaymentsForOrder_: getPaymentsForOrder_,
    adminUpdatePaymentStatus: adminUpdatePaymentStatus
  };
})();
