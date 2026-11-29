import { loginPath } from "../modules/external-identity/browser";
import { shopSignInHeader } from "./identity";

export const shopIdentityScript = `
    const signIn = document.querySelector("#sign-in");
    const createAccount = document.querySelector("#create-account");
    const claimGuestCart = document.querySelector("#claim-guest-cart");
    const signOut = document.querySelector("#sign-out");
    const identityStatus = document.querySelector("#identity-status");
    const accountStatus = document.querySelector("#account-state");
    let accountRead = 0;
    let claimGuestId;

    async function showAccount() {
      const read = ++accountRead;
      claimGuestCart.hidden = true;
      claimGuestId = undefined;
      signIn.hidden = signOut.hidden = createAccount.hidden = true;
      accountStatus.textContent = "";
      const response = await fetch("/shop/account", { cache: "no-store", redirect: "error" });
      if (!response.ok) throw new Error();
      const { state } = await response.json();
      if (read !== accountRead) return;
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
      if (state === "signed_in" && cartEnabled) {
        try {
          const guest = await browserGuestCart();
          if (read !== accountRead) return;
          const local = sessionStorage.getItem(guestCartStorageKey);
          if (guest?.items?.length && (!local || local === guest.id)) {
            claimGuestId = guest.id;
            claimGuestCart.hidden = false;
          }
        } catch {
          if (read === accountRead) claimGuestCart.hidden = true;
        }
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
      claimGuestCart.addEventListener("click", async () => {
        const id = claimGuestId;
        if (!id) return;
        claimGuestCart.disabled = signOut.disabled = true;
        identityStatus.textContent = "Moving your guest cart…";
        try {
          const response = await fetch("/shop/account/cart/claim", {
            method: "POST", redirect: "error", headers: { "content-type": "application/json" },
            body: JSON.stringify({ cart_id: id }),
          });
          if (!response.ok) throw new Error();
          const { cart } = await response.json();
          if (!usableCart(cart, id)) throw new Error();
          sessionStorage.setItem(accountCartStorageKey, cart.id);
          if (sessionStorage.getItem(guestCartStorageKey) === cart.id) sessionStorage.removeItem(guestCartStorageKey);
          location.assign(accountCartLink.href);
        } catch {
          identityStatus.textContent = "The move could not be confirmed. Open Account cart to check before trying again.";
          claimGuestCart.disabled = signOut.disabled = false;
        }
      });
      signOut.addEventListener("click", async () => {
        accountRead++;
        claimGuestCart.hidden = true;
        signOut.disabled = true;
        clearDelivery();
        recoverApproval.hidden = true;
        approvalMessage("");
        try {
          const response = await fetch("/shop/account", { method: "POST", redirect: "error" });
          if (!response.ok) throw new Error();
          if (accountCart) {
            document.querySelector("main").hidden = true;
            accountStatus.textContent = "";
            location.replace(shopUrl(offset, undefined, false));
            return;
          }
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
