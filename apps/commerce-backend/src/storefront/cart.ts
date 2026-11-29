export const shopCartScript = `
    const cartRegion = document.body.dataset.cartRegion;
    const cartChannel = document.body.dataset.cartChannel;
    const cartStatus = document.querySelector("#cart-status");
    const cartLink = document.querySelector("#cart-link");
    const cartEnabled = Boolean(cartRegion && cartChannel);
    const cartStorageKey = "rifare-cart:" + key + ":" + cartRegion + ":" + cartChannel;
    const cartFields = new URLSearchParams({
      fields: "id,region_id,sales_channel_id,completed_at,currency_code,subtotal,items.id,items.title,items.variant_title,items.quantity",
    });
    let cartBusy = false;

    function updateCartLink() {
      if (!cartEnabled) return;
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
      const response = await storeRequest("/store/carts/" + id, cartFields);
      if (response.status === 404) return;
      if (!response.ok) throw new Error();
      const { cart } = await response.json();
      return usableCart(cart, id) ? cart : undefined;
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
        const item = { variant_id: variantId, quantity: 1 };
        const response = id
          ? await storeRequest("/store/carts/" + id + "/line-items", cartFields, "POST", item)
          : await storeRequest("/store/carts", cartFields, "POST", {
            region_id: cartRegion, sales_channel_id: cartChannel, items: [item],
          });
        if (!response.ok) throw new Error();
        const { cart } = await response.json();
        if (!usableCart(cart, id ?? cart?.id)) throw new Error();
        sessionStorage.setItem(cartStorageKey, cart.id);
        sayCart("Added to your cart.");
      });
    }

    function renderCart(cart) {
      const lines = document.querySelector("#cart-items");
      const subtotal = document.querySelector("#cart-subtotal");
      const items = cart?.items ?? [];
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
        subtotal.textContent = "Subtotal " + format.format(cart.subtotal);
      }
      status.textContent = items.length ? "" : "Your cart is empty.";
      document.querySelector("#cart").hidden = false;
    }

    async function removeLine(cartId, lineId) {
      await cartAction(async () => {
        if (!/^[a-zA-Z0-9_-]{1,128}$/.test(lineId) || !await readCart(cartId)) throw new Error();
        const response = await storeRequest("/store/carts/" + cartId + "/line-items/" + lineId, cartFields, "DELETE");
        if (!response.ok) throw new Error();
        const { parent: cart } = await response.json();
        if (!usableCart(cart, cartId)) throw new Error();
        renderCart(cart);
        sayCart("Item removed.");
      });
    }

    async function showCart() {
      document.querySelector("h1").textContent = "Cart";
      document.title = "Cart · Rifare";
      const back = document.querySelector("#back");
      back.href = shopUrl(offset);
      back.hidden = false;
      cartLink.hidden = true;
      status.textContent = "Loading cart…";
      try {
        const id = savedCartId();
        if (!id) {
          renderCart();
          return;
        }
        const cart = await readCart(id);
        if (!cart) sessionStorage.removeItem(cartStorageKey);
        renderCart(cart);
      } catch {
        status.textContent = "The cart could not load. Reload to try again.";
      }
    }
`;
