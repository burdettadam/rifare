import { shopCartScript } from "./cart";
import { shopIdentityScript } from "./identity-ui";

export function catalogPage(
  key: string, nonce: string, cart?: { region: string; channel: string }, signIn = false, review = false, approval = false, vehicleDemo = false,
) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shop · Rifare</title>
<style nonce="${nonce}">
  :root { font: 100%/1.5 system-ui, sans-serif; color: #21332b; background: #f7f8f2; }
  body { margin: 0; }
  header { padding: 1rem max(1.25rem, calc((100vw - 72rem) / 2)); border-bottom: 1px solid #cdd6ca;
    background: #e9efe5; font-weight: 700; letter-spacing: .03em;
    display: flex; justify-content: space-between; gap: 1rem; }
  main { box-sizing: border-box; max-width: 76rem; margin: auto; padding: 2.5rem 1.25rem; }
  h1 { font-size: clamp(2.5rem, 6vw, 4rem); line-height: 1.1; margin: 0 0 1rem; overflow-wrap: anywhere; }
  p { margin: 0 0 1rem; }
  #products { list-style: none; padding: 0; margin: 0; display: grid; gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); }
  #products li { background: #fff; border: 1px solid #cdd6ca; border-radius: .5rem; }
  #products h2 { margin: 1rem; font-size: 1.1rem; overflow-wrap: anywhere; }
  img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: #f0f3ed; }
  #details { max-width: 46rem; overflow-wrap: anywhere; }
  #details img { margin-block: 0 1.25rem; }
  #description { white-space: pre-wrap; }
  #back { display: inline-block; margin-bottom: 1rem; }
  #variants:has(button), #cart-items, #saved-account-carts { list-style: none; margin: 0 0 1rem; padding: 0; }
  #saved-account-carts li { margin-block: .5rem; }
  #cart-recovery { margin-top: 1.5rem; }
  #cart-review { margin-top: 1.5rem; }
  #review-amounts { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem 1rem; }
  #review-amounts dd { margin: 0; text-align: right; }
  :is(#variants, #cart-items) li:has(button) { display: flex; gap: 1rem; align-items: center;
    justify-content: space-between; flex-wrap: wrap; padding-block: .75rem; border-bottom: 1px solid #cdd6ca; }
  #cart { max-width: 46rem; overflow-wrap: anywhere; }
  a { color: #294c3c; text-underline-offset: .18em; }
  header div { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem; }
  nav { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
  button { font: inherit; color: #fff; background: #294c3c; border: 1px solid #294c3c;
    border-radius: .35rem; min-height: 2.75rem; padding: .35rem 1rem; cursor: pointer; }
  :is(a, button):focus-visible { outline: 3px solid #ad510c; outline-offset: 3px; }
  button:disabled { color: #40534a; background: #e9efe5; border-color: #a3b1a7; cursor: default; }
  #delivery { margin-block: 1.5rem; }
  #delivery-form:not([hidden]) { display: grid; gap: .75rem; max-width: 32rem; }
  #delivery-form label { display: grid; gap: .25rem; }
  #delivery-form :is(input, select) { font: inherit; box-sizing: border-box; width: 100%;
    color: inherit; background: white; border: 1px solid #788a7c; border-radius: .3rem; padding: .45rem; }
  [hidden] { display: none; }
</style>
<body data-publishable-key="${key}" data-cart-region="${cart?.region ?? ""}" data-cart-channel="${cart?.channel ?? ""}"
  data-customer-sign-in="${signIn}" data-cart-review="${review}" data-cart-approval="${approval}">
  <header>
    <span>Rifare</span>
    <div>
      ${vehicleDemo ? '<a href="/shop/vehicle-demo">Vehicle negotiation</a>' : ""}
      <a id="cart-link" href="/shop?cart=1" hidden>Cart</a>
      <a id="account-cart-link" href="/shop?cart=account" hidden>Account cart</a>
      <span id="account-state" role="status"></span>
      <button id="sign-in" type="button" hidden>Sign in</button>
      <button id="create-account" type="button" hidden>Create account</button>
      <button id="claim-guest-cart" type="button" hidden>Keep guest cart</button>
      <button id="sign-out" type="button" hidden>Sign out</button>
    </div>
  </header>
  <main>
    <a id="back" href="/shop" hidden>Back to shop</a>
    <h1>Shop</h1>
    <noscript><p>Enable JavaScript to browse the catalog.</p></noscript>
    <p id="status" role="status"></p>
    <p id="identity-status" role="status"></p>
    <p id="cart-status" role="status" hidden></p>
    <div id="details" hidden>
      <p id="description" hidden></p>
      <section aria-labelledby="variants-heading" hidden>
        <h2 id="variants-heading">Variants</h2>
        <ul id="variants"></ul>
      </section>
    </div>
    <section id="cart" aria-label="Shopping cart" hidden>
      <ul id="cart-items" aria-label="Cart items"></ul>
      <p id="cart-subtotal" hidden></p>
      <button id="delivery-cart" type="button" hidden>Delivery address</button>
      <section id="delivery" aria-labelledby="delivery-title" hidden>
        <h2 id="delivery-title">Delivery address</h2>
        <p id="delivery-status" role="status"></p>
        <form id="delivery-form" hidden>
          <label>First name <input name="first_name" autocomplete="shipping given-name" maxlength="200" required></label>
          <label>Last name <input name="last_name" autocomplete="shipping family-name" maxlength="200" required></label>
          <label>Address line 1 <input name="address_1" autocomplete="shipping address-line1" maxlength="200" required></label>
          <label>Address line 2 <input name="address_2" autocomplete="shipping address-line2" maxlength="200"></label>
          <label>City <input name="city" autocomplete="shipping address-level2" maxlength="200" required></label>
          <label>State or province <input name="province" autocomplete="shipping address-level1" maxlength="200"></label>
          <label>Postal code <input name="postal_code" autocomplete="shipping postal-code" maxlength="200"></label>
          <label>Country <select name="country_code" autocomplete="shipping country" required></select></label>
          <button type="submit" data-cart-action>Save delivery address</button>
        </form>
      </section>
      <button id="shipping-cart" type="button" hidden>Shipping options</button>
      <section id="shipping" aria-labelledby="shipping-title" hidden>
        <h2 id="shipping-title">Shipping options</h2>
        <p id="shipping-status" role="status"></p>
        <div id="shipping-groups"></div>
      </section>
      <button id="review-cart" type="button" hidden>Review totals</button>
      <section id="cart-review" aria-labelledby="cart-review-title" hidden>
        <h2 id="cart-review-title">Current totals</h2>
        <p id="cart-review-status" role="status"></p>
        <dl id="review-amounts"></dl>
      </section>
      <button id="checkout-preview-cart" type="button" data-cart-action hidden>Review checkout</button>
      <p id="checkout-preview-status" role="status" hidden></p>
      <button id="request-cart-approval" type="button" data-cart-action hidden>Request approval</button>
      <button id="recover-cart-approval" type="button" data-cart-action hidden>Check approval request</button>
      <p id="cart-approval-status" role="status" hidden></p>
      <button id="find-account-carts" type="button" hidden>Find an account cart</button>
      <section id="cart-recovery" aria-labelledby="cart-recovery-title" hidden>
        <h2 id="cart-recovery-title">Open account carts</h2>
        <p id="cart-recovery-status" role="status"></p>
        <ul id="saved-account-carts" aria-label="Saved account carts"></ul>
        <button id="previous-account-carts" type="button" hidden>Previous carts</button>
        <button id="next-account-carts" type="button" hidden>More carts</button>
      </section>
    </section>
    <ul id="products" aria-label="Products"></ul>
    <nav aria-label="Catalog pages" hidden>
      <button type="button" id="previous">Previous</button>
      <button type="button" id="next">Next</button>
    </nav>
  </main>
  <script type="module" nonce="${nonce}">
    const status = document.querySelector("#status");
    const list = document.querySelector("#products");
    const navigation = document.querySelector("nav");
    const previous = document.querySelector("#previous");
    const next = document.querySelector("#next");
    const key = document.body.dataset.publishableKey;
    const limit = 24;
    const params = new URLSearchParams(location.search);
    const accountCart = document.body.dataset.customerSignIn === "true" &&
      (params.get("cart") === "account" || params.get("basket") === "account");
    const initialOffset = Number(params.get("offset"));
    let offset = Number.isSafeInteger(initialOffset) && initialOffset >= 0 && initialOffset % limit === 0
      ? initialOffset : 0;

    function shopUrl(pageOffset, productId, useAccountCart = accountCart) {
      const query = new URLSearchParams();
      if (pageOffset) query.set("offset", pageOffset);
      if (productId) query.set("product", productId);
      if (useAccountCart) query.set("basket", "account");
      return query.size ? "/shop?" + query : "/shop";
    }

    function productImage(thumbnail) {
      if (!thumbnail) return;
      let source;
      try {
        source = new URL(thumbnail, location.origin);
      } catch {
        return;
      }
      if (source.username || source.password ||
          (source.origin !== location.origin && source.protocol !== "https:")) return;
      const image = document.createElement("img");
      image.src = source.href;
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => image.remove(), { once: true });
      return image;
    }

    function productCard(product, pageOffset) {
      const item = document.createElement("li");
      const image = productImage(product.thumbnail);
      if (image) item.append(image);
      const title = document.createElement("h2");
      const link = document.createElement("a");
      link.href = shopUrl(pageOffset, product.id);
      link.textContent = product.title;
      title.append(link);
      item.append(title);
      return item;
    }

    function storeRequest(path, query, method = "GET", body) {
      const headers = { "x-publishable-api-key": key };
      if (body) headers["content-type"] = "application/json";
      return fetch(path + "?" + query, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        credentials: "same-origin",
        redirect: "error",
      });
    }

    ${shopCartScript}

    ${shopIdentityScript}

    async function showProduct(productId) {
      const back = document.querySelector("#back");
      back.href = shopUrl(offset);
      back.hidden = false;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(productId)) {
        status.textContent = "This product is unavailable.";
        return;
      }
      status.textContent = "Loading product…";
      try {
        const query = new URLSearchParams({ fields: "id,title,description,thumbnail,variants.id,variants.title" });
        if (cartEnabled) query.set("sales_channel_id", cartChannel);
        const response = await storeRequest("/store/products/" + encodeURIComponent(productId), query);
        if (response.status === 404) {
          status.textContent = "This product is unavailable.";
          return;
        }
        if (!response.ok) throw new Error();
        const { product } = await response.json();
        document.querySelector("h1").textContent = product.title;
        document.title = product.title + " · Rifare";
        const details = document.querySelector("#details");
        const image = productImage(product.thumbnail);
        if (image) details.prepend(image);
        if (product.description) {
          const description = document.querySelector("#description");
          description.textContent = product.description;
          description.hidden = false;
        }
        const variants = product.variants ?? [];
        if (variants.length) {
          const items = variants.map(({ id, title }) => {
            const item = document.createElement("li");
            item.textContent = title;
            if (cartEnabled) item.append(cartButton("Add to cart", "Add " + title + " to cart", () => addVariant(id)));
            return item;
          });
          document.querySelector("#variants").replaceChildren(...items);
          details.querySelector("section").hidden = false;
        }
        details.hidden = false;
        status.textContent = "";
      } catch {
        status.textContent = "This product could not load. Reload to try again.";
      }
    }

    async function loadPage(requestedOffset) {
      const wasHidden = navigation.hidden;
      const wasPreviousDisabled = previous.disabled;
      const wasNextDisabled = next.disabled;
      previous.disabled = next.disabled = true;
      status.textContent = "Loading products…";
      const query = new URLSearchParams({ fields: "id,title,thumbnail", order: "id", limit, offset: requestedOffset });
      if (cartEnabled) query.set("sales_channel_id", cartChannel);
      try {
        const response = await storeRequest("/store/products", query);
        if (!response.ok) throw new Error();
        const { products, count } = await response.json();
        list.replaceChildren(...products.map((product) => productCard(product, requestedOffset)));
        offset = requestedOffset;
        history.replaceState(null, "", shopUrl(offset));
        updateCartLink();
        status.textContent = products.length
          ? "Showing " + (offset + 1) + "–" + (offset + products.length) + " of " + count + " products"
          : "No products are available.";
        previous.disabled = offset === 0;
        next.disabled = offset + products.length >= count || products.length === 0;
        navigation.hidden = previous.disabled && next.disabled;
      } catch {
        status.textContent = wasHidden
          ? "The catalog is unavailable. Reload to try again."
          : "This page could not load. Try again.";
        previous.disabled = wasPreviousDisabled;
        next.disabled = wasNextDisabled;
      }
    }

    previous.addEventListener("click", () => loadPage(offset - limit));
    next.addEventListener("click", () => loadPage(offset + limit));
    if (cartEnabled && (params.get("cart") === "1" || accountCart && params.get("cart") === "account")) showCart();
    else if (params.has("product")) showProduct(params.get("product"));
    else loadPage(offset);
  </script>
</body>
</html>`;
}
