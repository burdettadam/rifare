import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { shopBrand, shopTheme } from "../../../storefront/theme";
import { negotiateVehicle, vehicleDemoProduct, vehicleOffer } from "../../../storefront/vehicle-negotiation";

const path = "/shop/vehicle-demo";
const demoMoney = (minor: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(minor / 100);
function prepare(res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

export function GET(_req: MedusaRequest, res: MedusaResponse) {
  prepare(res);
  const id = vehicleDemoProduct();
  if (!id) return res.status(404).end();
  const nonce = randomBytes(18).toString("base64");
  res.setHeader("Content-Security-Policy", `default-src 'none'; img-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vehicle negotiation | Rifare</title>
<style nonce="${nonce}">${shopTheme}
main { max-width: var(--content); margin: auto; padding: clamp(1.4rem, 4vw, 3rem) clamp(1rem, 4vw, 2rem) 4rem; }
.vehicle-hero { display: grid; grid-template-columns: minmax(0, .9fr) minmax(0, 1.1fr); align-items: stretch;
  color: white; background: var(--green); border-radius: 1.25rem; overflow: hidden; }
.vehicle-intro { align-self: center; padding: clamp(1.5rem, 5vw, 3.5rem); }
.vehicle-intro .eyebrow { color: var(--lime); }
.vehicle-intro h1 { margin-bottom: 1rem; }
.vehicle-intro p:last-child { color: #e4eee6; margin: 0; max-width: 35ch; }
.vehicle-hero img { width: 100%; height: 100%; align-self: stretch; min-height: 22rem; object-fit: cover; }
.workspace { display: grid; grid-template-columns: minmax(0, .86fr) minmax(0, 1.14fr); gap: 1.2rem; align-items: start; margin-top: 1.35rem; }
.panel { padding: clamp(1rem, 3vw, 1.7rem); }
dl { margin: 0 0 1.4rem; }
dl > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .6rem; padding: .55rem 0; border-bottom: 1px solid var(--line); }
dd { margin: 0; font-weight: 650; font-variant-numeric: tabular-nums; }
form { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: .75rem; }
label { display: grid; gap: .35rem; font-weight: 650; }
input { width: 100%; font-variant-numeric: tabular-nums; }
ol { list-style-position: inside; padding: 0; margin: .1rem 0 1rem; }
li { padding: .7rem 0; border-bottom: 1px solid var(--line); }
#status { font-weight: 750; }
#results:not([data-outcome]) #status { color: var(--muted); }
#checkout { padding: 1.1rem; border-radius: .68rem; background: var(--soft); }
#checkout p { margin: .6rem 0 0; color: var(--muted); }
@media (max-width: 47rem) {
  .vehicle-hero, .workspace { grid-template-columns: 1fr; }
  .vehicle-hero img { min-height: 0; aspect-ratio: 16 / 9; }
}
@media (max-width: 28rem) { form { grid-template-columns: 1fr; } }
</style></head><body>
<header class="site-header"><div class="site-header-inner">${shopBrand}<div class="site-actions"><a href="/shop">Browse shop</a></div></div></header>
<main>
<section class="vehicle-hero" aria-labelledby="vehicle-title">
<div class="vehicle-intro"><p class="eyebrow">Vehicle negotiation demo</p>
<h1 id="vehicle-title">${vehicleOffer.title}</h1>
<p>Set an all-in budget and see how the buyer agent responds to the dealer's counteroffers.</p></div>
<img src="/shop/media/alder.webp" alt="Illustration of the fictional Alder Touring" fetchpriority="high">
</section>
<div class="workspace">
<section class="panel surface" aria-labelledby="vehicle-terms"><h2 id="vehicle-terms">Price and fees</h2><dl>
<div><dt>Dealer asking price</dt><dd>${demoMoney(vehicleOffer.listingMinor)}</dd></div><div><dt>Dealer documentation</dt><dd>${demoMoney(vehicleOffer.dealerFeeMinor)}</dd></div>
<div><dt>Estimated tax and title</dt><dd>${demoMoney(vehicleOffer.taxAndTitleMinor)}</dd></div><div><dt>Delivery</dt><dd>${demoMoney(vehicleOffer.deliveryMinor)}</dd></div>
</dl><form><label>Buyer budget (USD)<input name="budget" inputmode="decimal" value="${(vehicleOffer.demoBudgetMinor / 100).toFixed(2)}" maxlength="9" required></label>
<button type="submit">Run negotiation</button></form></section>
<section class="panel surface" id="results"><h2>Offer history</h2><ol id="rounds"></ol>
<p id="status" role="status">Set your budget to see the offers and counteroffers.</p><aside id="checkout" hidden><a class="button" href="/shop?product=${id}">Review the vehicle in Rifare</a>
<p>Compare the cart total with the agreed terms. Approval is required before any purchase.</p></aside></section>
</div></main><script nonce="${nonce}">
const form=document.querySelector("form"), results=document.querySelector("#results"), rounds=document.querySelector("#rounds");
const status=document.querySelector("#status"), checkout=document.querySelector("#checkout"), button=form.querySelector("button");
const dollars=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const money=(minor)=>dollars.format(minor/100);
form.addEventListener("submit",async(event)=>{
 event.preventDefault();delete results.dataset.outcome;checkout.hidden=true;rounds.replaceChildren();status.textContent="Running negotiation...";button.disabled=true;
 try {
   const input=String(new FormData(form).get("budget")).trim();
   if(!/^[0-9]{1,6}(?:[.][0-9]{1,2})?$/.test(input))throw Error("Enter a budget in dollars and cents.");
   const [whole,fraction=""]=input.split(".");
   const budgetMinor=Number(whole)*100+Number(fraction.padEnd(2,"0"));
   const response=await fetch("${path}",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({budgetMinor})});
   const result=await response.json();
   if(!response.ok)throw Error(result.error);
   for(const round of result.rounds){
     const item=document.createElement("li");
     item.textContent="Agent offered "+money(round.bidMinor)+". Dealer "+(round.accepted?"accepted ":"countered at ")+money(round.dealerMinor)+" ("+money(round.dealerTotalMinor)+" including fees).";
     rounds.append(item);
   }
   status.textContent=result.agreement?"Agreed total: "+money(result.agreement.totalMinor)+". Within buyer budget.":"No agreement within the buyer budget.";
   results.dataset.outcome=result.agreement?"agreed":"no-agreement";
   checkout.hidden=!result.agreement;
 }catch(error){status.textContent=error.message||"Negotiation could not run.";}
 finally{button.disabled=false;}
});
</script></body></html>`);
}

export function POST(req: MedusaRequest, res: MedusaResponse) {
  prepare(res);
  if (!vehicleDemoProduct()) return res.status(404).end();
  const origin = process.env.RIFARE_WEB_ORIGIN?.replace(/\/$/, "");
  if (!origin || req.headers.origin !== origin) return res.status(403).json({ error: "Request refused." });
  const body = req.body;
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 ||
      !("budgetMinor" in body) || typeof body.budgetMinor !== "number") return res.status(400).json({ error: "Enter a buyer budget." });
  try {
    return res.json(negotiateVehicle(body.budgetMinor));
  } catch (error) {
    return res.status(400).json({ error: error instanceof Error ? error.message : "Invalid budget." });
  }
}
