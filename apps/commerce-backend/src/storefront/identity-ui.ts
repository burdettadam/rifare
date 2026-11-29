import { loginPath } from "../modules/external-identity/browser";
import { shopSignInHeader } from "./identity";

export const shopIdentityScript = `
    const signIn = document.querySelector("#sign-in");
    const signOut = document.querySelector("#sign-out");
    const identityStatus = document.querySelector("#identity-status");
    const accountStatus = document.querySelector("#account-state");

    async function showAccount() {
      signIn.hidden = signOut.hidden = true;
      accountStatus.textContent = "";
      const response = await fetch("/shop/account", { cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error();
      const { state } = await response.json();
      signIn.hidden = state !== "signed_out";
      signOut.hidden = state === "signed_out";
      if (state === "signed_in") accountStatus.textContent = "Signed in";
      if (state === "setup_required") {
        identityStatus.textContent = "Sign-in verified. Your Rifare customer account still needs setup.";
      }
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
      signOut.addEventListener("click", async () => {
        signOut.disabled = true;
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
