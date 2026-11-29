export const shopCartScript = `
    const cartRegion = document.body.dataset.cartRegion;
    const cartChannel = document.body.dataset.cartChannel;
    const cartStatus = document.querySelector("#cart-status");
    const cartLink = document.querySelector("#cart-link");
    const accountCartLink = document.querySelector("#account-cart-link");
    const cartEnabled = Boolean(cartRegion && cartChannel);
    const cartStorageScope = key + ":" + cartRegion + ":" + cartChannel;
    const guestCartStorageKey = "rifare-cart:" + cartStorageScope;
    const accountCartStorageKey = "rifare-account-cart:" + cartStorageScope;
    const cartStorageKey = accountCart ? accountCartStorageKey : guestCartStorageKey;
    const cartFields = new URLSearchParams({
      fields: "id,region_id,sales_channel_id,completed_at,currency_code,item_subtotal,items.id,items.title,items.variant_title,items.quantity",
    });
    let cartBusy = false;
    let recoveryBusy = false;
    let deliveryRead = 0;
    let checkoutExpectation;
    const approvalEnabled = accountCart && document.body.dataset.cartApproval === "true";
    const requestApproval = document.querySelector("#request-cart-approval");
    const recoverApproval = document.querySelector("#recover-cart-approval");
    const approvalStatus = document.querySelector("#cart-approval-status");
    const approvalPath = "/shop/account/cart/approval";
    const approvalId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const approvalMessages = {
      awaiting_approval: "Approval request is ready. Checkout is awaiting approval.",
      recovery_required: "The request could not be confirmed. Check the existing request for this cart.",
      approval_declined: "Approval was declined.",
      approval_verification_pending: "Checkout is waiting for a verified approval receipt.",
      approval_recorded: "Approval was recorded. Checkout is still pending.",
      checkout_unconfirmed: "The checkout outcome is still uncertain. Check the existing request for an update.",
      order_recorded: "Your order was recorded.",
    };

    function approvalStorageKey(id) {
      return "rifare-checkout-approval:" + cartStorageScope + ":" + id;
    }

    function pendingApproval(id) {
      const commandId = sessionStorage.getItem(approvalStorageKey(id));
      return commandId && approvalId.test(commandId) ? commandId : undefined;
    }

    function approvalMessage(text) {
      approvalStatus.hidden = !text;
      approvalStatus.textContent = text;
    }

    function updateCartLink() {
      if (!cartEnabled) return;
      accountCartLink.href = "/shop?" + new URLSearchParams({ cart: "account", offset });
      cartLink.href = "/shop?" + new URLSearchParams({ cart: "1", offset });
      cartLink.hidden = false;
    }
    updateCartLink();

    function savedCartId() {
      const id = sessionStorage.getItem(cartStorageKey);
      return id && /^cart_[a-zA-Z0-9]{1,100}$/.test(id) ? id : undefined;
    }

    function usableCart(cart, id = cart?.id) {
      return cart?.id === id && /^cart_[a-zA-Z0-9]{1,100}$/.test(id) &&
        cart.region_id === cartRegion && cart.sales_channel_id === cartChannel && !cart.completed_at;
    }

    async function readCart(id) {
      const response = accountCart
        ? await fetch("/shop/account/cart?" + new URLSearchParams({ id }), { redirect: "error" })
        : await storeRequest("/store/carts/" + id, cartFields);
      if (response.status === 404 || (!accountCart && response.status === 403)) return;
      if (!response.ok) throw new Error();
      const { cart } = await response.json();
      return usableCart(cart, id) ? cart : undefined;
    }

    function accountCartChange(input) {
      return fetch("/shop/account/cart", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify(input), redirect: "error",
      });
    }

    async function browserGuestCart() {
      const response = await fetch("/shop/guest/cart", { redirect: "error" });
      if (response.status === 404) return;
      if (!response.ok) throw new Error();
      const { cart } = await response.json();
      return usableCart(cart) ? cart : undefined;
    }

    function cartButton(label, name, action) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.cartAction = "";
      button.textContent = label;
      button.setAttribute("aria-label", name);
      button.addEventListener("click", action);
      return button;
    }

    function sayCart(message) {
      cartStatus.hidden = false;
      cartStatus.textContent = message;
    }

    async function cartAction(action) {
      if (cartBusy) return;
      cartBusy = true;
      const buttons = document.querySelectorAll("[data-cart-action]");
      buttons.forEach((button) => { button.disabled = true; });
      try {
        await action();
      } catch {
        sayCart("The cart change could not be confirmed. Check your cart before trying again.");
      } finally {
        cartBusy = false;
        buttons.forEach((button) => { button.disabled = false; });
      }
    }

    async function addVariant(variantId) {
      await cartAction(async () => {
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(variantId)) throw new Error();
        let id = savedCartId();
        if (id && !await readCart(id)) {
          sessionStorage.removeItem(cartStorageKey);
          id = undefined;
        }
        if (!id && !accountCart) id = (await browserGuestCart())?.id;
        const item = { variant_id: variantId, quantity: 1 };
        let response;
        if (accountCart) {
          response = await accountCartChange({ action: "add", variant_id: variantId, cart_id: id });
        } else if (id) {
          response = await storeRequest("/store/carts/" + id + "/line-items", cartFields, "POST", item);
        } else {
          response = await fetch("/shop/guest/cart", {
            method: "POST", redirect: "error", headers: { "content-type": "application/json" },
            body: JSON.stringify({ variant_id: variantId }),
          });
        }
        if (!response.ok) throw new Error();
        const { cart } = await response.json();
        if (!usableCart(cart, id ?? cart?.id)) throw new Error();
        sessionStorage.setItem(cartStorageKey, cart.id);
        sayCart("Added to your cart.");
      });
    }

    function renderCart(cart, approvalCartId = cart?.id) {
      const lines = document.querySelector("#cart-items");
      const subtotal = document.querySelector("#cart-subtotal");
      const items = cart?.items ?? [];
      const review = document.querySelector("#review-cart");
      const checkout = document.querySelector("#checkout-preview-cart");
      const delivery = document.querySelector("#delivery-cart");
      const shipping = document.querySelector("#shipping-cart");
      clearDelivery();
      document.querySelector("#cart-review").hidden = true;
      delivery.hidden = !accountCart || !items.some(({ requires_shipping }) => requires_shipping);
      delivery.onclick = () => cartAction(() => showDelivery(cart.id));
      shipping.hidden = delivery.hidden;
      shipping.onclick = () => cartAction(() => showShipping(cart.id));
      review.hidden = !accountCart || !items.length || document.body.dataset.cartReview !== "true";
      review.onclick = () => cartAction(() => reviewCart(cart.id));
      checkout.hidden = review.hidden;
      checkout.onclick = () => cartAction(() => reviewCheckout(cart.id));
      recoverApproval.hidden = !approvalEnabled || !approvalCartId || !pendingApproval(approvalCartId);
      recoverApproval.onclick = () => cartAction(() => contactApproval(approvalCartId, true));
      approvalMessage(recoverApproval.hidden ? "" : "Check the existing approval request for this cart.");
      lines.replaceChildren(...items.map((item) => {
        const line = document.createElement("li");
        const description = document.createElement("span");
        description.textContent = item.title + (item.variant_title ? " · " + item.variant_title : "") +
          " × " + item.quantity;
        line.append(description, cartButton("Remove", "Remove " + item.title, () => removeLine(cart.id, item.id)));
        return line;
      }));
      subtotal.hidden = !items.length;
      if (items.length) {
        const format = new Intl.NumberFormat(undefined, { style: "currency", currency: cart.currency_code });
        subtotal.textContent = "Items subtotal " + format.format(cart.item_subtotal);
      }
      status.textContent = items.length ? "" : "Your cart is empty.";
      document.querySelector("#cart").hidden = false;
    }

    function clearDelivery() {
      deliveryRead++;
      clearCheckoutPreview();
      document.querySelector("#delivery").hidden = true;
      document.querySelector("#shipping").hidden = true;
      document.querySelector("#shipping-groups").replaceChildren();
      const form = document.querySelector("#delivery-form");
      form.hidden = true;
      form.onsubmit = null;
      form.reset();
    }

    function clearCheckoutPreview() {
      checkoutExpectation = undefined;
      requestApproval.hidden = true;
      const message = document.querySelector("#checkout-preview-status");
      message.hidden = true;
      message.textContent = "";
    }

    async function reviewCheckout(id) {
      const message = document.querySelector("#checkout-preview-status");
      const read = deliveryRead;
      requestApproval.hidden = true;
      message.hidden = false;
      message.textContent = "Preparing checkout review…";
      try {
        const response = await fetch("/shop/account/cart/checkout-preview", {
          method: "POST", redirect: "error", headers: { "content-type": "application/json" },
          body: JSON.stringify({ cart_id: id, ...checkoutExpectation }),
        });
        if (read !== deliveryRead) return;
        if (response.status === 409) {
          checkoutExpectation = undefined;
          message.textContent = "Check your delivery details and cart totals, then review checkout again.";
          return;
        }
        if (!response.ok) throw new Error();
        const { command_id, expires_at, preview_proof, amount, currency } = await response.json();
        if (read !== deliveryRead) return;
        checkoutExpectation = { command_id, expires_at, preview_proof };
        message.textContent = "Total for approval " + amount + " " + currency.toUpperCase() + ". Checkout requires approval.";
        requestApproval.hidden = !approvalEnabled || Boolean(pendingApproval(id));
        requestApproval.onclick = () => cartAction(() => contactApproval(id, false));
      } catch {
        if (read !== deliveryRead) return;
        checkoutExpectation = undefined;
        message.textContent = "Checkout review could not load. Try again.";
      }
    }

    async function contactApproval(id, recovering) {
      if (!approvalEnabled) return;
      const previous = pendingApproval(id);
      const preview = checkoutExpectation;
      if (!recovering && (!preview || preview.expires_at <= Date.now())) {
        clearCheckoutPreview();
        approvalMessage(previous ? "Check the existing request for this cart." : "Review checkout again before requesting approval.");
        return;
      }
      const commandId = recovering ? previous : preview.command_id;
      if (!commandId || !approvalId.test(commandId) || (previous && commandId !== previous)) return;
      const read = deliveryRead;
      sessionStorage.setItem(approvalStorageKey(id), commandId);
      requestApproval.hidden = true;
      recoverApproval.hidden = false;
      approvalMessage(recovering ? "Checking approval request…" : "Requesting approval…");
      try {
        const response = await fetch(approvalPath + (recovering ? "/recover" : ""), {
          method: "POST", redirect: "error", headers: { "content-type": "application/json" },
          body: JSON.stringify(recovering ? { command_id: commandId } : { cart_id: id, ...preview }),
        });
        if (response.status === 409 && !recovering && !previous) {
          sessionStorage.removeItem(approvalStorageKey(id));
          if (read !== deliveryRead) return;
          clearCheckoutPreview();
          recoverApproval.hidden = true;
          approvalMessage("The checkout review changed or expired. Review checkout again.");
          return;
        }
        if (response.status !== 202) throw new Error();
        const result = await response.json();
        if (result.command_id !== commandId || !Object.hasOwn(approvalMessages, result.state)) throw new Error();
        if (read !== deliveryRead) return;
        clearCheckoutPreview();
        if (recovering && result.state === "approval_declined" && pendingApproval(id) === commandId) {
          sessionStorage.removeItem(approvalStorageKey(id));
          recoverApproval.hidden = true;
        }
        approvalMessage(approvalMessages[result.state]);
      } catch {
        if (read !== deliveryRead) return;
        const canRetry = checkoutExpectation === preview && preview?.command_id === commandId &&
          preview.expires_at > Date.now();
        requestApproval.hidden = !canRetry;
        approvalMessage(recovering && canRetry
          ? "The request could not be confirmed. You can retry the same request while this review is current."
          : "The request could not be confirmed. Check the existing request for this cart.");
      }
    }

    async function showShipping(id, feedback = "") {
      clearDelivery();
      const read = deliveryRead;
      const panel = document.querySelector("#shipping");
      const groups = document.querySelector("#shipping-groups");
      const message = document.querySelector("#shipping-status");
      panel.hidden = false;
      message.textContent = "Loading shipping options…";
      try {
        const response = await fetch("/shop/account/cart/shipping?" + new URLSearchParams({ id }), { redirect: "error" });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (read !== deliveryRead) return;
        if (result.state === "address_required") {
          message.textContent = "Save a delivery address to see shipping options.";
          return;
        }
        message.textContent = feedback || (result.options.length ? "" : "Shipping options are unavailable for this address.");
        for (const group of result.groups) {
          const list = document.createElement("ul");
          list.setAttribute("aria-label", "Shipping for " + group.items.join(", "));
          if (result.groups.length > 1) {
            const heading = document.createElement("h3");
            heading.textContent = group.items.join(", ");
            groups.append(heading);
          }
          const options = result.options.filter((option) => option.profile_id === group.id);
          for (const option of options) {
            const item = document.createElement("li");
            const rate = option.name + " · " + option.amount + " " + result.currency.toUpperCase();
            if (option.selected) {
              item.textContent = rate + " · Selected";
            } else {
              item.append(cartButton(rate, "Select " + rate, () =>
                cartAction(() => chooseShipping(id, option))));
            }
            list.append(item);
          }
          if (!options.length && result.groups.length > 1) {
            const item = document.createElement("li");
            item.textContent = "Shipping options are unavailable for these items.";
            list.append(item);
          }
          if (list.childElementCount) groups.append(list);
        }
      } catch {
        if (read === deliveryRead) message.textContent = "Shipping options could not load. Try again.";
      }
    }

    async function chooseShipping(id, option) {
      clearCheckoutPreview();
      document.querySelector("#cart-review").hidden = true;
      const message = document.querySelector("#shipping-status");
      const read = deliveryRead;
      message.textContent = "Saving shipping selection…";
      try {
        const response = await fetch("/shop/account/cart/shipping", {
          method: "POST", redirect: "error", headers: { "content-type": "application/json" },
          body: JSON.stringify({ cart_id: id, option_id: option.id, quote: option.quote }),
        });
        if (read !== deliveryRead) return;
        if (response.status === 409) return showShipping(id, "Shipping options changed. Review the current rates.");
        if (!response.ok) throw new Error();
        await showShipping(id, "Shipping selection saved.");
      } catch {
        if (read !== deliveryRead) return;
        document.querySelector("#shipping-groups").replaceChildren();
        message.textContent = "The shipping change could not be confirmed. Reopen shipping options to check.";
      }
    }

    async function showDelivery(id) {
      clearDelivery();
      const read = deliveryRead;
      const panel = document.querySelector("#delivery");
      const form = document.querySelector("#delivery-form");
      const message = document.querySelector("#delivery-status");
      panel.hidden = false;
      form.hidden = true;
      message.textContent = "Loading delivery address…";
      try {
        const response = await fetch("/shop/account/cart/delivery?" + new URLSearchParams({ id }), { redirect: "error" });
        if (!response.ok) throw new Error();
        const { address, countries } = await response.json();
        if (read !== deliveryRead) return;
        const country = form.elements.namedItem("country_code");
        const placeholder = new Option("Select a country", "");
        country.replaceChildren(placeholder, ...countries.map(({ code, name }) => new Option(name, code)));
        for (const [field, value] of Object.entries(address)) form.elements.namedItem(field).value = value;
        form.onsubmit = (event) => {
          event.preventDefault();
          return cartAction(async () => {
            clearCheckoutPreview();
            document.querySelector("#cart-review").hidden = true;
            message.textContent = "Saving delivery address…";
            try {
              const response = await fetch("/shop/account/cart/delivery", {
                method: "POST", redirect: "error", headers: { "content-type": "application/json" },
                body: JSON.stringify({ cart_id: id, address: Object.fromEntries(new FormData(form)) }),
              });
              if (!response.ok) throw new Error();
              message.textContent = "Delivery address saved.";
            } catch {
              message.textContent = "The address change could not be confirmed. Reopen the delivery address to check.";
            }
          });
        };
        form.hidden = false;
        message.textContent = "";
      } catch {
        message.textContent = "Delivery address could not load. Try again.";
      }
    }

    async function reviewCart(id) {
      clearCheckoutPreview();
      const panel = document.querySelector("#cart-review");
      const message = document.querySelector("#cart-review-status");
      const amounts = document.querySelector("#review-amounts");
      panel.hidden = false;
      amounts.replaceChildren();
      message.textContent = "Reading cart totals…";
      try {
        const response = await fetch("/shop/account/cart/review?" + new URLSearchParams({ id }), { redirect: "error" });
        if (!response.ok) throw new Error();
        const review = await response.json();
        const currency = review.currency.toUpperCase();
        const labels = [
          ["Items subtotal", "item_subtotal"], ["Shipping", "shipping_total"], ["Tax", "tax_total"],
          ["Discounts", "discount_total"], ["Credits", "credit_line_total"], ["Total", "total"],
        ];
        amounts.replaceChildren(...labels.flatMap(([label, field]) => {
          const term = document.createElement("dt");
          term.textContent = label;
          const value = document.createElement("dd");
          value.textContent = field === "shipping_total" && review.shipping_pending
            ? "Pending selection" : review.totals[field] + " " + currency;
          return [term, value];
        }));
        const time = new Intl.DateTimeFormat(undefined, { timeStyle: "medium" }).format(new Date(review.observed_at));
        message.textContent = "As of " + time + (review.shipping_pending
          ? ". The total can change after shipping is selected." : ".");
      } catch {
        message.textContent = "Cart totals could not load. Try again.";
      }
    }

    async function removeLine(cartId, lineId) {
      await cartAction(async () => {
        document.querySelector("#cart-review").hidden = true;
        clearDelivery();
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(lineId) || !await readCart(cartId)) throw new Error();
        const response = accountCart
          ? await accountCartChange({ action: "remove", cart_id: cartId, line_id: lineId })
          : await storeRequest("/store/carts/" + cartId + "/line-items/" + lineId, cartFields, "DELETE");
        if (!response.ok) throw new Error();
        const result = await response.json();
        const cart = accountCart ? result.cart : result.parent;
        if (!usableCart(cart, cartId)) throw new Error();
        renderCart(cart);
        sayCart("Item removed.");
      });
    }

    async function showSavedAccountCarts(page = 0) {
      if (recoveryBusy) return;
      recoveryBusy = true;
      const panel = document.querySelector("#cart-recovery");
      const message = document.querySelector("#cart-recovery-status");
      const saved = document.querySelector("#saved-account-carts");
      const previousPage = document.querySelector("#previous-account-carts");
      const nextPage = document.querySelector("#next-account-carts");
      panel.hidden = false;
      saved.replaceChildren();
      previousPage.hidden = nextPage.hidden = true;
      message.textContent = "Loading account carts…";
      try {
        const response = await fetch("/shop/account/cart?" + new URLSearchParams({ page }), { redirect: "error" });
        if (response.status === 401) {
          message.textContent = "Sign in to find your account carts.";
          return;
        }
        if (!response.ok) throw new Error();
        const result = await response.json();
        const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
        saved.replaceChildren(...result.carts.map((entry) => {
          const line = document.createElement("li");
          const label = "Open cart from " + format.format(new Date(entry.created_at));
          line.append(cartButton(label, label, () => cartAction(async () => {
            const cart = await readCart(entry.id);
            if (!cart) {
              message.textContent = "This cart is unavailable. Find your account carts again.";
              return;
            }
            sessionStorage.setItem(cartStorageKey, cart.id);
            renderCart(cart);
            panel.hidden = true;
            document.querySelector("#find-account-carts").focus();
          })));
          return line;
        }));
        message.textContent = result.carts.length ? "" : "There are no open account carts on this page.";
        previousPage.hidden = page === 0;
        previousPage.onclick = () => showSavedAccountCarts(page - 1);
        nextPage.hidden = !result.has_more;
        nextPage.onclick = () => showSavedAccountCarts(page + 1);
      } catch {
        message.textContent = "Account carts could not load. Try again.";
      } finally {
        recoveryBusy = false;
      }
    }

    async function showCart() {
      const title = accountCart ? "Account cart" : "Cart";
      document.querySelector("h1").textContent = title;
      document.title = title + " · Rifare";
      const back = document.querySelector("#back");
      back.href = shopUrl(offset);
      back.hidden = false;
      if (accountCart) accountCartLink.hidden = true;
      else cartLink.hidden = true;
      status.textContent = "Loading cart…";
      try {
        const id = savedCartId();
        const localCart = id ? await readCart(id) : undefined;
        const cart = localCart ?? (!accountCart ? await browserGuestCart() : undefined);
        const pendingCart = approvalEnabled && id && pendingApproval(id) ? id : undefined;
        if (id && !cart && !pendingCart) sessionStorage.removeItem(cartStorageKey);
        if (cart && cart.id !== id) sessionStorage.setItem(cartStorageKey, cart.id);
        renderCart(cart, pendingCart);
        if (accountCart) {
          const find = document.querySelector("#find-account-carts");
          find.hidden = false;
          find.onclick = () => showSavedAccountCarts();
          if (!cart) {
            status.textContent = "";
            if (!pendingCart) await showSavedAccountCarts();
          }
        }
      } catch {
        status.textContent = "The cart could not load. Reload to try again.";
      }
    }
`;
