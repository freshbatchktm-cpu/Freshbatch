/**
 * Fresh Batch — Admin Authentication Controller (js/auth.js)
 *
 * Security:
 * - NEVER stores tokens or passwords in localStorage.
 * - Authentication state is strictly verified server-side on every page load
 *   via /api/gas?action=adminSession using the HttpOnly session cookie.
 */
window.FBAuth = (function () {
  "use strict";

  var Api = window.FBApi;
  var currentOwner = null;
  var onLoginCb = null;
  var onLogoutCb = null;

  function showLoginView(message) {
    var loginScreen = document.getElementById("auth-login-screen");
    var appShell = document.getElementById("admin-app-shell");
    var errEl = document.getElementById("login-error");

    currentOwner = null;
    if (appShell) appShell.hidden = true;
    if (loginScreen) loginScreen.hidden = false;

    if (errEl) {
      if (message) {
        errEl.textContent = message;
        errEl.hidden = false;
      } else {
        errEl.textContent = "";
        errEl.hidden = true;
      }
    }
  }

  function showAppShell(owner) {
    var loginScreen = document.getElementById("auth-login-screen");
    var appShell = document.getElementById("admin-app-shell");
    var userLabel = document.getElementById("owner-username-label");

    currentOwner = owner || { username: "owner" };
    if (loginScreen) loginScreen.hidden = true;
    if (appShell) appShell.hidden = false;
    if (userLabel) userLabel.textContent = currentOwner.username || "owner";
  }

  async function checkSession() {
    var res = await Api.adminPost("adminSession", {});
    if (res && res.ok && res.data && res.data.authenticated && res.data.owner) {
      showAppShell(res.data.owner);
      if (typeof onLoginCb === "function") onLoginCb(res.data.owner);
      return true;
    }
    showLoginView("");
    return false;
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    var userInput = document.getElementById("login-username");
    var passInput = document.getElementById("login-password");
    var errEl = document.getElementById("login-error");
    var submitBtn = document.getElementById("login-submit-btn");

    var username = (userInput.value || "").trim();
    var password = passInput.value || "";

    if (errEl) errEl.hidden = true;
    if (!username || !password) {
      if (errEl) {
        errEl.textContent = "Please enter both username and password.";
        errEl.hidden = false;
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Signing in...";
    }

    var res = await Api.adminPost("adminLogin", {
      username: username,
      password: password,
    });

    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = "Sign In to Dashboard";
    }

    if (!res || !res.ok) {
      if (errEl) {
        errEl.textContent = (res && res.error) || "Sign-in failed. Please check your credentials.";
        errEl.hidden = false;
      }
      passInput.value = "";
      return;
    }

    passInput.value = "";
    showAppShell(res.data.owner);
    if (typeof onLoginCb === "function") onLoginCb(res.data.owner);
  }

  async function logout() {
    await Api.adminPost("adminLogout", {});
    showLoginView("You have been signed out safely.");
    if (typeof onLogoutCb === "function") onLogoutCb();
  }

  async function changePassword(currentPassword, newPassword, confirmPassword) {
    if (newPassword.length < 10) {
      return { ok: false, error: "New password must be at least 10 characters long." };
    }
    if (newPassword !== confirmPassword) {
      return { ok: false, error: "New password and confirmation do not match." };
    }
    var res = await Api.adminPost("adminChangePassword", {
      currentPassword: currentPassword,
      newPassword: newPassword,
    });
    if (!res.ok) {
      return { ok: false, error: res.error || "Could not update password." };
    }
    return { ok: true };
  }

  function init(options) {
    onLoginCb = options && options.onLogin;
    onLogoutCb = options && options.onLogout;

    Api.setAuthExpiredHandler(function (data) {
      showLoginView((data && data.error) || "Session expired. Please sign in again.");
      if (typeof onLogoutCb === "function") onLogoutCb();
    });

    var loginForm = document.getElementById("admin-login-form");
    if (loginForm) loginForm.addEventListener("submit", handleLoginSubmit);

    var logoutBtn = document.getElementById("admin-logout-btn");
    if (logoutBtn) logoutBtn.addEventListener("click", logout);

    checkSession();
  }

  return {
    init: init,
    logout: logout,
    changePassword: changePassword,
    getOwner: function () { return currentOwner; },
  };
})();
