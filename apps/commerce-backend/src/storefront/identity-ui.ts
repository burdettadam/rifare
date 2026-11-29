import { loginPath } from "../modules/external-identity/browser";
import { shopSignInHeader } from "./identity";

export const shopIdentityScript = `
    const signIn = document.querySelector("#sign-in");
    const createAccount = document.querySelector("#create-account");
    const signOut = document.querySelector("#sign-out");
    const identityStatus = document.querySelector("#identity-status");
    const accountStatus = document.querySelector("#account-state");

    async function showAccount() {
      signIn.hidden = signOut.hidden = createAccount.hidden = true;
      accountStatus.textContent = "";
      const response = await fetch("/shop/account", { cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error();
      const { state } = await response.json();
      signIn.hidden = state !== "signed_out" && state !== "reauthenticate";
      signIn.textContent = state === "reauthenticate" ? "Sign in again" : "Sign in";
      signOut.hidden = state === "signed_out";
      createAccount.hidden = state !== "setup_required";
      if (state === "signed_in") accountStatus.textContent = "Signed in";
      accountCartLink.hidden = !cartEnabled || state !== "signed_in" || params.get("cart") === "account";
      if (state === "setup_required") {
        identityStatus.textContent = "Create a Rifare customer account using your verified sign-in email.";
      }
      if (state === "reauthenticate") identityStatus.textContent = "Sign in again to finish account setup.";
    }

    if (document.body.dataset.customerSignIn === "true") {
      if (params.get("sign-in") === "failed") identityStatus.textContent = "Sign-in failed. Try again.";
      showAccount().catch(() => { identityStatus.textContent = "Sign-in is unavailable. Reload to try again."; });
      signIn.addEventListener("click", async () => {
        signIn.disabled = true;
        identityStatus.textContent = "Opening sign-in…";
        try {
          const response = await fetch("${loginPath}", {
            method: "POST", headers: { "${shopSignInHeader}": "1" }, redirect: "error",
          });
          if (!response.ok) throw new Error();
          const result = await response.json();
          location.assign(result.location);
        } catch {
          identityStatus.textContent = "Sign-in could not start. Try again.";
          signIn.disabled = false;
        }
      });
      createAccount.addEventListener("click", async () => {
        createAccount.disabled = true;
        identityStatus.textContent = "Creating account…";
        try {
          const response = await fetch("/shop/account/setup", { method: "POST", redirect: "error" });
          if (!response.ok) throw new Error();
          await showAccount();
        } catch {
          identityStatus.textContent = "Account setup could not be confirmed. Reload to check your account.";
        } finally {
          createAccount.disabled = false;
        }
      });
      signOut.addEventListener("click", async () => {
        signOut.disabled = true;
        clearDelivery();
        try {
          const response = await fetch("/shop/account", { method: "POST", redirect: "error" });
          if (!response.ok) throw new Error();
          identityStatus.textContent = "Signed out of Rifare.";
          await showAccount();
        } catch {
          identityStatus.textContent = "Sign-out could not be confirmed. Try again.";
        } finally {
          signOut.disabled = false;
        }
      });
    }
`;
