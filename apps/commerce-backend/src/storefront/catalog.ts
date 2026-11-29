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
  h1 { font-size: clamp(2.5rem, 6vw, 4rem); line-height: 1.1; margin: 0 0 1rem; }
  p { margin: 0 0 1rem; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); }
  li { background: #fff; border: 1px solid #cdd6ca; border-radius: .5rem; overflow: hidden; }
  li h2 { margin: 1rem; font-size: 1.1rem; overflow-wrap: anywhere; }
  img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: contain; background: #f0f3ed; }
  nav { display: flex; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
  button { font: inherit; color: #fff; background: #294c3c; border: 1px solid #294c3c;
    border-radius: .35rem; min-height: 2.75rem; padding: .35rem 1rem; cursor: pointer; }
  button:focus-visible { outline: 3px solid #ad510c; outline-offset: 3px; }
  button:disabled { color: #40534a; background: #e9efe5; border-color: #a3b1a7; cursor: default; }
  [hidden] { display: none; }
</style>
<body data-publishable-key="${key}">
  <header>Rifare</header>
  <main>
    <h1>Shop</h1>
    <noscript><p>Enable JavaScript to browse the catalog.</p></noscript>
    <p id="status" role="status"></p>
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
    let offset = 0;

    function productCard(product) {
      const item = document.createElement("li");
      if (product.thumbnail) {
        try {
          const source = new URL(product.thumbnail, location.origin);
          if (!source.username && !source.password &&
              (source.origin === location.origin || source.protocol === "https:")) {
            const image = document.createElement("img");
            image.src = source.href;
            image.alt = "";
            image.loading = "lazy";
            image.addEventListener("error", () => image.remove(), { once: true });
            item.append(image);
          }
        } catch {
          // A missing thumbnail does not prevent showing the product.
        }
      }
      const title = document.createElement("h2");
      title.textContent = product.title;
      item.append(title);
      return item;
    }

    async function loadPage(requestedOffset) {
      const wasHidden = navigation.hidden;
      const wasPreviousDisabled = previous.disabled;
      const wasNextDisabled = next.disabled;
      previous.disabled = next.disabled = true;
      status.textContent = "Loading products…";
      const query = new URLSearchParams({ fields: "id,title,thumbnail", order: "id", limit, offset: requestedOffset });
      try {
        const response = await fetch("/store/products?" + query, {
          headers: { "x-publishable-api-key": key },
          credentials: "omit",
          redirect: "error",
        });
        if (!response.ok) throw new Error();
        const { products, count } = await response.json();
        list.replaceChildren(...products.map(productCard));
        offset = requestedOffset;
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
    loadPage(0);
  </script>
</body>
</html>`;
}
