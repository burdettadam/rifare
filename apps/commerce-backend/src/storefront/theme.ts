export const shopTheme = `
  :root {
    color-scheme: light;
    --canvas: #f5f7ef;
    --surface: #fffef9;
    --ink: #122e25;
    --muted: #4e6257;
    --green: #123b2f;
    --green-hover: #205443;
    --lime: #c8ed92;
    --line: #d9e2d5;
    --soft: #edf3e7;
    --error: #922a34;
    --radius: 1rem;
    --content: 76rem;
    --display: Georgia, "Times New Roman", serif;
    font: 100% / 1.55 "Segoe UI", system-ui, sans-serif;
    color: var(--ink);
    background: var(--canvas);
  }
  *, *::before, *::after { box-sizing: border-box; }
  body { margin: 0; min-width: 0; }
  [hidden] { display: none !important; }
  a { color: var(--green); font-weight: 650; text-decoration-thickness: .08em; text-underline-offset: .18em; }
  h1, h2 { font-family: var(--display); font-weight: 500; letter-spacing: -.045em; line-height: 1.04; }
  h1 { font-size: clamp(2.65rem, 6vw, 5.25rem); margin: 0 0 1rem; }
  h2 { font-size: clamp(1.5rem, 3vw, 2.15rem); margin: 0 0 .8rem; }
  p { margin: 0 0 1rem; }
  img { display: block; max-width: 100%; }
  button, .button {
    display: inline-flex; align-items: center; justify-content: center; gap: .5em; min-height: 2.85rem;
    padding: .55rem 1rem; border: 1px solid var(--green); border-radius: .5rem;
    background: var(--green); color: white; font: inherit; font-weight: 650; line-height: 1.25;
    text-decoration: none; cursor: pointer;
  }
  :is(button, .button):hover { background: var(--green-hover); }
  button:disabled { cursor: default; color: var(--muted); background: var(--soft); border-color: var(--line); }
  :is(a, button, input, select):focus-visible { outline: .18rem solid #507b32; outline-offset: .2rem; }
  input, select { font: inherit; color: inherit; background: white; border: 1px solid #8a9b91; border-radius: .45rem; padding: .62rem .72rem; min-height: 2.8rem; }
  .site-header { background: var(--surface); border-bottom: 1px solid var(--line); }
  .site-header-inner {
    max-width: var(--content); margin: auto; min-height: 5rem; padding: .9rem clamp(1rem, 4vw, 2rem);
    display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .8rem 1.25rem;
  }
  .site-brand { display: inline-flex; align-items: center; flex: none; }
  .site-brand img { width: 7.6rem; height: auto; }
  .site-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .65rem 1.15rem; }
  .site-actions a { font-size: .94rem; text-decoration: none; }
  .site-actions a:hover { text-decoration: underline; }
  .site-actions [role=status]:empty { display: none; }
  .eyebrow { margin: 0 0 .6rem; font-size: .79rem; font-weight: 750; letter-spacing: .08em; text-transform: uppercase; }
  .muted { color: var(--muted); }
  .surface { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); }
  @media (max-width: 42rem) {
    .site-header-inner { min-height: 4.4rem; }
    .site-actions { gap: .5rem .9rem; }
  }
`;

export const shopBrand = `<a class="site-brand" href="/shop" aria-label="Rifare shop">
  <img src="/shop/media/rifare.webp" alt="Rifare" width="408" height="96">
</a>`;
