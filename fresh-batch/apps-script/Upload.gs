/**
 * Fresh Batch — Google Drive Product Image Uploads (Upload.gs)
 *
 * Security & reliability:
 * - Admin-authenticated only.
 * - Validates MIME type AND decoded binary magic bytes (JPEG, PNG, WebP only).
 * - Enforces configurable max file size (default 5 MB).
 * - Auto-creates dedicated Drive folder ("Fresh Batch Product Images").
 * - Replaces existing product images safely by archiving old files rather than deleting permanently.
 */

var FBUpload = (function () {
  var FOLDER_NAME = "Fresh Batch Product Images";
  var ARCHIVE_FOLDER_NAME = "Archived_Images";

  var ALLOWED_TYPES = {
    "image/jpeg": { ext: "jpg", label: "JPEG" },
    "image/png": { ext: "png", label: "PNG" },
    "image/webp": { ext: "webp", label: "WebP" }
  };

  function getOrCreateRootFolder_() {
    var props = PropertiesService.getScriptProperties();
    var savedId = props.getProperty(FB_PROP_KEYS.DRIVE_FOLDER_ID);
    if (savedId) {
      try {
        return DriveApp.getFolderById(savedId);
      } catch (_) {
        // Folder was deleted or inaccessible; recreate below
      }
    }

    var existing = DriveApp.getFoldersByName(FOLDER_NAME);
    var folder = existing.hasNext() ? existing.next() : DriveApp.createFolder(FOLDER_NAME);
    props.setProperty(FB_PROP_KEYS.DRIVE_FOLDER_ID, folder.getId());
    return folder;
  }

  function getOrCreateArchiveFolder_(rootFolder) {
    var sub = rootFolder.getFoldersByName(ARCHIVE_FOLDER_NAME);
    return sub.hasNext() ? sub.next() : rootFolder.createFolder(ARCHIVE_FOLDER_NAME);
  }

  /**
   * Verifies actual binary file signature (magic bytes) so spoofed MIME types
   * (e.g., HTML/SVG/JS disguised as image/jpeg) are rejected.
   */
  function verifyImageMagicBytes_(bytes, mimeType) {
    if (!bytes || bytes.length < 12) return false;
    var b0 = bytes[0] < 0 ? bytes[0] + 256 : bytes[0];
    var b1 = bytes[1] < 0 ? bytes[1] + 256 : bytes[1];
    var b2 = bytes[2] < 0 ? bytes[2] + 256 : bytes[2];
    var b3 = bytes[3] < 0 ? bytes[3] + 256 : bytes[3];

    if (mimeType === "image/jpeg") {
      return b0 === 0xff && b1 === 0xd8 && b2 === 0xff;
    }
    if (mimeType === "image/png") {
      return b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47;
    }
    if (mimeType === "image/webp") {
      var riff = String.fromCharCode(b0, b1, b2, b3);
      var b8 = bytes[8] < 0 ? bytes[8] + 256 : bytes[8];
      var b9 = bytes[9] < 0 ? bytes[9] + 256 : bytes[9];
      var b10 = bytes[10] < 0 ? bytes[10] + 256 : bytes[10];
      var b11 = bytes[11] < 0 ? bytes[11] + 256 : bytes[11];
      var webp = String.fromCharCode(b8, b9, b10, b11);
      return riff === "RIFF" && webp === "WEBP";
    }
    return false;
  }

  function adminUploadProductImage(session, payload) {
    var mimeType = String((payload && payload.mimeType) || "").trim().toLowerCase();
    var base64Data = String((payload && payload.base64Data) || "").trim();
    var productId = FBSecurity.sanitizeId((payload && payload.productId) || "", 40);
    var rawFileName = FBSecurity.safeSheetText((payload && payload.fileName) || "product", 60);

    if (!ALLOWED_TYPES[mimeType]) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Only JPEG, PNG, and WebP images are supported."
      };
    }

    // Strip optional data URL prefix (e.g., "data:image/jpeg;base64,...")
    var commaIdx = base64Data.indexOf(",");
    if (base64Data.indexOf("data:") === 0 && commaIdx !== -1) {
      base64Data = base64Data.slice(commaIdx + 1);
    }

    if (!base64Data || base64Data.length < 16) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Image data is missing."
      };
    }

    var settingsMap = FBMenu.getSettingsMap_(false);
    var maxMb = Math.min(Math.max(FBDatabase.toNumber_(settingsMap.Max_Upload_MB, 5), 1), 10);
    var maxBytes = maxMb * 1024 * 1024;

    // Base64 decodes to ~3/4 of string length; check before allocating byte array
    var approxBytes = Math.floor((base64Data.replace(/\s+/g, "").length * 3) / 4);
    if (approxBytes > maxBytes) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Image exceeds maximum size of " + maxMb + " MB."
      };
    }

    var bytes;
    try {
      bytes = Utilities.base64Decode(base64Data);
    } catch (_) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid base64 image payload."
      };
    }

    if (!bytes || bytes.length === 0 || bytes.length > maxBytes) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Image exceeds maximum size of " + maxMb + " MB."
      };
    }

    if (!verifyImageMagicBytes_(bytes, mimeType)) {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "File contents do not match a valid " + ALLOWED_TYPES[mimeType].label + " image."
      };
    }

    var ext = ALLOWED_TYPES[mimeType].ext;
    var cleanBase = rawFileName.replace(/\.[^.]+$/, "").replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 40) || "item";
    var finalName = (productId ? productId + "-" : "") + cleanBase + "-" + Date.now() + "." + ext;

    var rootFolder = getOrCreateRootFolder_();
    var blob = Utilities.newBlob(bytes, mimeType, finalName);
    var file = rootFolder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    var fileId = file.getId();
    var directUrl = "https://drive.google.com/thumbnail?id=" + encodeURIComponent(fileId) + "&sz=w800";

    // If linked to an existing product, safely archive its old Drive file and update Products sheet
    if (productId) {
      FBDatabase.withWriteLock_(function () {
        var existing = FBDatabase.findById_("Products", "Product_ID", productId);
        if (existing && existing.Drive_File_ID && existing.Drive_File_ID !== fileId) {
          try {
            var oldFile = DriveApp.getFileById(String(existing.Drive_File_ID));
            var archiveFolder = getOrCreateArchiveFolder_(rootFolder);
            oldFile.moveTo(archiveFolder);
          } catch (_) {
            // Old file may already be removed or outside folder; continue update
          }
        }
        if (existing) {
          FBDatabase.updateRowByIdUnlocked_("Products", "Product_ID", productId, {
            Image_URL: directUrl,
            Drive_File_ID: fileId,
            Updated_At: FBDatabase.nowKathmandu_()
          });
        }
      });
    }

    FBSecurity.logActivity(session.username, "UPLOAD_PRODUCT_IMAGE", "product", productId || fileId, {
      fileId: fileId,
      mimeType: mimeType,
      sizeBytes: bytes.length
    });

    return {
      ok: true,
      data: {
        fileId: fileId,
        imageUrl: directUrl,
        fileName: finalName,
        sizeBytes: bytes.length
      }
    };
  }

  return {
    adminUploadProductImage: adminUploadProductImage,
    verifyImageMagicBytes_: verifyImageMagicBytes_
  };
})();
