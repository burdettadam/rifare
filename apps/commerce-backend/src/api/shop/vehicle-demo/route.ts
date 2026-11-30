import { randomBytes } from "node:crypto";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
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
  res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`);
  res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Vehicle negotiation | Rifare</title>
<style nonce="${nonce}">
*{box-sizing:border-box}body{margin:0;background:#f7f8f2;color:#21332b;font:16px/1.55 system-ui,sans-serif}
header,main{width:min(100% - 2rem,53rem);margin:auto}header{padding:1.1rem 0}a{color:#26513e;font-weight:650}main{padding:2rem 0 4rem}
h1{font-size:clamp(2rem,5vw,3.5rem);margin:.25rem 0}.panel{background:white;border:1px solid #cdd6ca;border-radius:.7rem;padding:1.25rem;margin:1.2rem 0}
dl{display:grid;grid-template-columns:1fr auto;gap:.3rem 1rem}dd{margin:0}form{display:flex;flex-wrap:wrap;align-items:end;gap:1rem}
label{display:grid;gap:.3rem}input,button{font:inherit;padding:.6rem;border-radius:.35rem;border:1px solid #617c6b}button{background:#26513e;color:white;cursor:pointer}
li{padding:.5rem 0;border-bottom:1px solid #e3e8e1}aside{border-left:.2rem solid #26513e;padding-left:1rem;margin-top:1rem}
</style></head><body>
<header><a href="/shop">Rifare shop</a></header><main>
<h1>${vehicleOffer.title}</h1>
<p>Run a staged car negotiation. The buyer agent makes offers subject to your all-in budget.</p>
<section class="panel" aria-label="Vehicle and fees"><dl>
<dt>Dealer asking price</dt><dd>${demoMoney(vehicleOffer.listingMinor)}</dd><dt>Dealer documentation</dt><dd>${demoMoney(vehicleOffer.dealerFeeMinor)}</dd>
<dt>Estimated tax and title</dt><dd>${demoMoney(vehicleOffer.taxAndTitleMinor)}</dd><dt>Delivery</dt><dd>${demoMoney(vehicleOffer.deliveryMinor)}</dd>
</dl><form><label>Buyer budget (USD)<input name="budget" inputmode="decimal" value="${(vehicleOffer.demoBudgetMinor / 100).toFixed(2)}" maxlength="9" required></label>
<button type="submit">Run negotiation</button></form></section>
<section class="panel" id="results" hidden><h2>Offer history</h2><ol id="rounds"></ol>
<p id="status" role="status"></p><aside id="checkout" hidden><a href="/shop?product=${id}">Review the vehicle in Rifare</a>
<p>Compare the cart total with the agreed terms. Approval is required before any purchase.</p></aside></section>
</main><script nonce="${nonce}">
const form=document.querySelector("form"), results=document.querySelector("#results"), rounds=document.querySelector("#rounds");
const status=document.querySelector("#status"), checkout=document.querySelector("#checkout"), button=form.querySelector("button");
const dollars=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const money=(minor)=>dollars.format(minor/100);
form.addEventListener("submit",async(event)=>{
 event.preventDefault();results.hidden=false;checkout.hidden=true;rounds.replaceChildren();status.textContent="";button.disabled=true;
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
