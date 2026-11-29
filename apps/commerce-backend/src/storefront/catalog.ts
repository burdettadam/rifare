export function catalogPage(key: string, nonce: string) {
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shop · Rifare</title>
<style nonce="${nonce}">
  :root { font: 100%/1.5 system-ui, sans-serif; color: #21332b; background: #f7f8f2; }
  body { margin: 0; }
  header { padding: 1rem max(1.25rem, calc((100vw - 72rem) / 2)); border-bottom: 1px solid #cdd6ca;
    background: #e9efe5; font-weight: 700; letter-spacing: .03em; }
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
  a { color: #294c3c; text-underline-offset: .18em; }
  nav { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
  button { font: inherit; color: #fff; background: #294c3c; border: 1px solid #294c3c;
    border-radius: .35rem; min-height: 2.75rem; padding: .35rem 1rem; cursor: pointer; }
  :is(a, button):focus-visible { outline: 3px solid #ad510c; outline-offset: 3px; }
  button:disabled { color: #40534a; background: #e9efe5; border-color: #a3b1a7; cursor: default; }
  [hidden] { display: none; }
</style>
<body data-publishable-key="${key}">
  <header>Rifare</header>
  <main>
    <a id="back" href="/shop" hidden>Back to shop</a>
    <h1>Shop</h1>
    <noscript><p>Enable JavaScript to browse the catalog.</p></noscript>
    <p id="status" role="status"></p>
    <div id="details" hidden>
      <p id="description" hidden></p>
      <section aria-labelledby="variants-heading" hidden>
        <h2 id="variants-heading">Variants</h2>
        <ul id="variants"></ul>
      </section>
    </div>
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
    const initialOffset = Number(params.get("offset"));
    let offset = Number.isSafeInteger(initialOffset) && initialOffset >= 0 && initialOffset % limit === 0
      ? initialOffset : 0;

    function shopUrl(pageOffset, productId) {
      const query = new URLSearchParams();
      if (pageOffset) query.set("offset", pageOffset);
      if (productId) query.set("product", productId);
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

    function storeRequest(path, query) {
      return fetch(path + "?" + query, {
        headers: { "x-publishable-api-key": key },
        credentials: "omit",
        redirect: "error",
      });
    }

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
        const query = new URLSearchParams({ fields: "id,title,description,thumbnail,variants.title" });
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
          const items = variants.map(({ title }) => {
            const item = document.createElement("li");
            item.textContent = title;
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
      try {
        const response = await storeRequest("/store/products", query);
        if (!response.ok) throw new Error();
        const { products, count } = await response.json();
        list.replaceChildren(...products.map((product) => productCard(product, requestedOffset)));
        offset = requestedOffset;
        history.replaceState(null, "", shopUrl(offset));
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
    if (params.has("product")) showProduct(params.get("product"));
    else loadPage(offset);
  </script>
</body>
</html>`;
}
