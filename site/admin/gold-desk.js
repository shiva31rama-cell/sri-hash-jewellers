(function () {
  "use strict";
  let profile = {};
  let bills = [];
  let marketRates = [];
  let marketRatesConfigured = false;
  const root = document;
  const $ = (selector, scope = root) => scope.querySelector(selector);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const rupees = value => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value)||0);
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const dateText = value => value ? new Date(value).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}) : "—";
  async function api(path, options = {}) {
    const response = await fetch("/api/"+path,{credentials:"same-origin",...options,headers:{...(options.body instanceof FormData?{}:{"content-type":"application/json"}),...(options.headers||{})}});
    const payload = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(payload?.error?.message || payload?.message || "The request could not be completed.");
    return payload;
  }
  function notify(message) {
    const toast=$("#admin-toast");
    if(!toast)return;
    toast.textContent=message;toast.classList.add("show");
    clearTimeout(notify.timer);notify.timer=setTimeout(()=>toast.classList.remove("show"),3000);
  }
  function fieldValues(form) {
    const values=Object.fromEntries(new FormData(form).entries());
    values.gstEnabled=Boolean(form.elements.gstEnabled.checked);
    values.extraFields=[...document.querySelectorAll("#gold-extra-fields [data-extra-field]")].map(row=>({
      label:row.querySelector("[data-extra-label]")?.value||"",
      value:row.querySelector("[data-extra-value]")?.value||""
    })).filter(field=>field.label.trim());
    return values;
  }
  function financialPreview(values) {
    const metalType=values.metalType||"gold";
    if(!["gold","silver","platinum","palladium"].includes(metalType))return null;
    if(metalType!=="gold"&&values.purityMode!=="fineness")return null;
    const gross=number(values.grossWeight),nonGold=number(values.nonGoldWeight);
    const net=gross-nonGold,rawPurity=number(values.purityValue);
    const grades={9:375,14:585,18:750,20:833,22:916,23:958,24:999};
    const fineness=values.purityMode==="touch"?Math.round(rawPurity*10):(values.purityMode==="karat"?(grades[rawPurity]||0):rawPurity);
    const rate=number(values.ratePerGram);
    const factor=values.rateBasis==="24k999"?fineness/999:1;
    if(!(gross>0&&net>0&&net<=gross&&fineness>0&&fineness<=1000&&rate>0))return null;
    const round=v=>Math.round((v+Number.EPSILON)*100)/100;
    const base=round(net*rate*factor),pct=number(values.wastagePercent);
    let wastageWeight=0,wastage=0;
    if(values.wastageMode==="weight_pct"){wastageWeight=round(net*pct/100);wastage=round(wastageWeight*rate*factor);}
    else if(values.wastageMode==="value_pct")wastage=round(base*pct/100);
    const makingInput=number(values.makingInput);
    let making=0;
    if(values.makingMethod==="per_gram")making=round(makingInput*net);
    else if(values.makingMethod==="percent")making=round((base+wastage)*makingInput/100);
    else if(values.makingMethod==="flat")making=round(makingInput);
    const stone=number(values.stoneCharges),other=number(values.otherCharges),hallmark=number(values.hallmarkingCharges),discount=number(values.discountAmount);
    const subtotal=base+wastage+making+stone+other+hallmark;
    if([pct,makingInput,stone,other,hallmark,discount].some(n=>n<0)||pct>100||discount>subtotal)return null;
    const taxable=round(subtotal-discount);
    const gstReady=Boolean(profile.gstRegistered&&/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(profile.gstin||""))&&profile.registeredBusinessName&&profile.registeredAddress&&profile.businessState&&/^[0-9]{2}$/.test(String(profile.businessStateCode||"")));
    const gstEnabled=Boolean(values.gstEnabled&&gstReady);
    const gst= gstEnabled?round(taxable*0.03):0;
    const total=round(taxable+gst);
    const cash=number(values.cashPaid),upi=number(values.upiPaid),otherPaid=number(values.otherPaid);
    const totalPaid=round(cash+upi+otherPaid);
    const metalLabel={gold:"Gold",silver:"Silver",platinum:"Platinum",palladium:"Palladium"}[metalType];
    return {metalType,metalLabel,gross,nonGold,net,fineness,rate,factor,base,wastageWeight,wastage,making,stone,other,hallmark,discount,taxable,gst,total,totalPaid,balanceDue:round(total-totalPaid),paymentOverTotal:totalPaid>total,gstEnabled,gstReady,fineGold:round(net*fineness/1000),fineMetal:round(net*fineness/1000)};
  }
  function profiles(c,v) {
    const host=$("#gold-method-profiles");
    if(!host)return;
    if(!c){host.innerHTML='<div class="blank-state">Enter valid weight, purity and rate to compare calculation approaches.</div>';return;}
    const makingInput=number(v.makingInput),pct=number(v.wastagePercent);
    const perGram=makingInput*c.net,percent=(c.base+c.wastage)*makingInput/100,flat=makingInput;
    const weightWaste=c.net*pct/100*c.rate*c.factor,valueWaste=c.base*pct/100;
    const rows=[
      ["01","Metal value only","Net "+c.metalLabel.toLowerCase()+" × purity-adjusted rate",c.base],
      ["02","Making per gram","Metal value + making × net grams",c.base+perGram],
      ["03","Percentage making","Metal value + selected making percentage",c.base+percent],
      ["04","Fixed making charge","Metal value + fixed making fee",c.base+flat],
      ["05","Weight-based wastage","Metal value + added gold weight",c.base+weightWaste],
      ["06","Value-based wastage","Metal value + percentage of metal value",c.base+valueWaste],
      ["07","Weight wastage + making / g","Metal + weight wastage + making / g",c.base+weightWaste+perGram],
      ["08","Value wastage + % making","Metal + value wastage + percentage making",c.base+valueWaste+percent],
      ["09","Design quotation","Metal + selected making + stones + extras",c.base+c.wastage+c.making+c.stone+c.other],
      ["10","Full selected quotation","All selected charges − discount + applicable GST",c.total]
    ];
    host.innerHTML=rows.map(row=>'<div class="gold-method-row"><span>'+row[0]+'</span><div><strong>'+esc(row[1])+'</strong><small>'+esc(row[2])+'</small></div><b>'+rupees(Math.max(0,row[3]))+'</b></div>').join("")+
      '<p class="field-help">These are comparison profiles for common pricing approaches, not ten official BIS formulae. Different shops will only match when all inputs and charging policies match.</p>';
  }
  function setTaxState() {
    const toggle=$("#gold-gst-enabled"),fields=$("#gold-tax-fields"),message=$("#gold-gst-note");
    if(!toggle)return;
    const ready=Boolean(profile.gstRegistered&&/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(profile.gstin||""))&&profile.registeredBusinessName&&profile.registeredAddress&&profile.businessState&&/^[0-9]{2}$/.test(String(profile.businessStateCode||"")));
    toggle.disabled=!ready;
    if(!ready){toggle.checked=false;fields.hidden=true;message.textContent="GST invoice creation is locked. Complete and confirm the registered business details in Business profile first. You can still save non-tax estimates.";}
    else{fields.hidden=!toggle.checked;message.textContent=toggle.checked?"GST is enabled. Complete the HSN, customer and place-of-supply details before saving.":"Registration details are configured. Estimates remain non-tax until GST is enabled for this bill.";}
  }
  function configureMetalFields(form, resetPurity=false) {
    const metal=form.elements.metalType?.value||"gold";
    const labels={gold:"Gold",silver:"Silver",platinum:"Platinum",palladium:"Palladium"};
    const defaults={gold:{mode:"touch",value:"91.6"},silver:{mode:"fineness",value:"999"},platinum:{mode:"fineness",value:"950"},palladium:{mode:"fineness",value:"950"}};
    const label=labels[metal]||"Metal",isGold=metal==="gold",purityMode=form.elements.purityMode;
    if(resetPurity&&defaults[metal]){
      purityMode.value=defaults[metal].mode;
      form.elements.purityValue.value=defaults[metal].value;
      form.elements.itemName.value=label+" jewellery";
      form.elements.ratePerGram.value="";
      form.elements.rateSourceNote.value="";
    }
    [...purityMode.options].forEach(option=>{option.hidden=!isGold&&option.value!=="fineness";option.disabled=!isGold&&option.value!=="fineness";});
    const purityField=form.elements.purityValue;
    purityField.min=isGold?"0.1":"1";
    purityField.max=isGold&&purityMode.value==="touch"?"100":"1000";
    form.elements.huid.closest(".field").hidden=!isGold||form.dataset.billMode!=="true";
    form.elements.nonGoldWeight.closest(".field").querySelector("span").textContent="Non-"+label.toLowerCase()+" weight · grams";
    form.elements.ratePerGram.closest(".field").querySelector("span").textContent=label+" rate · ₹ per gram";
    $("#gold-rate-basis-label").textContent=label+" rate basis";
    form.elements.rateBasis.options[0].text=isGold?"24K / 999 reference rate":"999 pure "+label.toLowerCase()+" reference rate";
    const selected=marketRates.find(item=>item.metal===metal)||{};
    const spot=selected.spotPrice?rupees(selected.spotPrice)+" / g":"Not available";
    const business=selected.businessRate?rupees(selected.businessRate)+" / g":"Not set";
    const status=$("#gold-market-rate-status");
    if(status)status.textContent=label+" spot: "+spot+" · Owner business rate: "+business+" · INR per gram";
    const useSpot=$("#gold-use-market-rate"),useBusiness=$("#gold-use-business-rate");
    if(useSpot)useSpot.textContent="Use "+label+" spot";
    if(useBusiness)useBusiness.textContent="Use "+label+" shop rate";
    const guide=$("#gold-purity-guide");
    if(guide)guide.hidden=!isGold;
  }
  function preview() {
    const form=$("#gold-bill-form");
    if(!form)return null;
    const values=fieldValues(form),calc=financialPreview(values);
    if(!calc){
      $("#gold-live-total").textContent="Check input values";
      $("#gold-live-lines").innerHTML="";
      $("#gold-live-note").textContent="Enter a valid gross weight, net weight, purity, rate and charge values.";
      profiles(null,values);return null;
    }
    $("#gold-live-total").textContent=rupees(calc.total);
    const rows=[["Net "+calc.metalLabel.toLowerCase()+" weight",calc.net.toFixed(3)+" g"],["Fineness",Math.round(calc.fineness)+" / 1000"],["Fine-"+calc.metalLabel.toLowerCase()+" content",calc.fineMetal.toFixed(3)+" g"],[calc.metalLabel+" value",rupees(calc.base)],["Wastage",rupees(calc.wastage)],["Making",rupees(calc.making)],["Stones + extras + hallmark",rupees(calc.stone+calc.other+calc.hallmark)],["Discount","− "+rupees(calc.discount)],["GST",rupees(calc.gst)],["Paid",rupees(calc.totalPaid)],["Balance due",rupees(calc.balanceDue)]];
    $("#gold-live-lines").innerHTML=rows.map(row=>'<div><span>'+esc(row[0])+'</span><b>'+esc(row[1])+'</b></div>').join("");
    $("#gold-live-note").textContent=(values.rateBasis==="24k999"?(calc.metalType==="gold"?"Purity-adjusted against a 24K / 999 gold rate. ":"Purity-adjusted against a 999 "+calc.metalLabel.toLowerCase()+" reference. "):"Rate assumed to match the chosen purity. ")+(calc.gstEnabled?"GST included.":"No GST has been added.")+(calc.paymentOverTotal?" Payment received cannot exceed the bill total.":"");
    $("#gold-save-button").textContent=calc.gstEnabled?"Create GST customer invoice":"Create customer bill";
    profiles(calc,values);
    return calc;
  }
  function render() {
    return Promise.all([api("admin/settings"),api("admin/market-rates")]).then(([result,market])=>{
      profile=result.profile||{};
      marketRates=market.rates||[];
      marketRatesConfigured=Boolean(market.configured);
      const goldRate=marketRates.find(item=>item.metal==="gold")||{};
      const marketSpotText=goldRate.spotPrice?rupees(goldRate.spotPrice)+" / g":"Not refreshed";
      const businessRateText=goldRate.businessRate?rupees(goldRate.businessRate)+" / g":"Not set";
      const rateText="Market spot: "+marketSpotText+" · Shop rate: "+businessRateText;
      return '<div class="page-head"><div><div class="eyebrow">PRIVATE VALUATION WORKSPACE</div><h1>Metal desk</h1><p>Calculate gold, silver, platinum or palladium value, compare pricing approaches and save owner-only estimates or customer bills.</p></div></div>'+
      '<div class="notice warning">This calculator does not test metal purity or certify hallmarking. Non-tax estimates are not GST invoices or assay reports. Current unregistered business profile means GST invoice creation remains locked.</div>'+
      '<div class="gold-desk-grid"><section class="panel editor-panel"><div class="panel-head"><div><h2>Create a gold estimate</h2><small>Server recalculates every saved bill</small></div><span class="pill">PRIVATE</span></div>'+
      '<form id="gold-bill-form" class="form-grid"><input type="hidden" name="documentKind" value="customer_bill"><div id="gold-bill-workflow" class="bill-workflow-steps span-two"><div class="bill-workflow-step"><span>01</span><strong>Item</strong><small>Customer & design</small></div><div class="bill-workflow-step"><span>02</span><strong>Valuation</strong><small>Weight, purity & rate</small></div><div class="bill-workflow-step"><span>03</span><strong>Details</strong><small>Photos & own wording</small></div><div class="bill-workflow-step"><span>04</span><strong>Issue</strong><small>Payment & preview</small></div></div><div class="bill-form-section-title span-two"><span>01</span><div><strong>Customer and jewellery item</strong><small>Identify the customer and the item being billed.</small></div></div><label class="field span-two"><span>Metal for this calculation / bill</span><select name="metalType" id="gold-metal-type"><option value="gold">Gold</option><option value="silver">Silver</option><option value="platinum">Platinum</option><option value="palladium">Palladium</option></select><small class="field-help">Select the metal first. The available market and owner business rates will update below.</small></label>'+
      '<label class="field"><span>Customer name</span><input name="customerName" maxlength="120" placeholder="Optional for quick estimates"></label>'+
      '<label class="field"><span>Customer phone</span><input name="customerPhone" maxlength="20" placeholder="Optional"></label>'+
      '<label class="field"><span>Jewellery item</span><input name="itemName" maxlength="160" value="Gold jewellery" required></label>'+
      '<label class="field"><span>HUID · only after physical verification</span><input name="huid" maxlength="6" placeholder="Six-character HUID"></label>'+
      '<label class="field span-two"><span>Item description</span><textarea name="itemDescription" maxlength="1000" rows="2"></textarea></label>'+
      '<div class="bill-form-section-title span-two"><span>02</span><div><strong>Weight, purity and rate</strong><small>Use measured weight and a verified rate. Choose the rate basis carefully to avoid applying purity twice.</small></div></div>'+
      '<label class="field"><span>Gross weight · grams</span><input name="grossWeight" type="number" min="0.001" step="0.001" value="10" required></label>'+
      '<label class="field"><span>Non-metal weight · grams</span><input name="nonGoldWeight" type="number" min="0" step="0.001" value="0"></label>'+
      '<label class="field"><span>Purity input</span><select name="purityMode" id="gold-purity-mode"><option value="touch">Touch (%)</option><option value="fineness">Fineness (ppt)</option><option value="karat">Carat (K)</option></select></label>'+
      '<label class="field"><span>Purity value</span><input name="purityValue" id="gold-purity-value" type="number" min="0.1" max="1000" step="0.1" value="91.6" required></label>'+
      '<label class="field"><span>Purity label · optional</span><input name="purityLabel" maxlength="60" placeholder="e.g. 22K / 916"></label>'+
      '<label class="field"><span id="gold-rate-basis-label">Metal rate basis</span><select name="rateBasis"><option value="24k999">24K / 999 reference rate</option><option value="selected_purity">Rate already matches selected purity</option></select></label>'+
      '<label class="field span-two"><span>Metal rate · ₹ per gram</span><input name="ratePerGram" type="number" min="0.01" step="0.01" required placeholder="Enter a verified reference rate"><small class="field-help">Do not apply purity twice. Select the second option when your rate is already for the chosen purity.</small></label>'+
      '<div class="span-two market-rate-tools"><div><strong>Market reference</strong><small id="gold-market-rate-status">'+esc(rateText)+' · INR per gram</small></div><div><button class="secondary-btn" type="button" id="gold-use-market-rate">Use live spot</button> <button class="secondary-btn" type="button" id="gold-use-business-rate">Use shop rate</button></div></div>'+
      '<div class="bill-form-section-title span-two"><span>03</span><div><strong>Wastage, making and additional charges</strong><small>Enter only the charges agreed with the customer.</small></div></div>'+
      '<label class="field"><span>Wastage method</span><select name="wastageMode"><option value="none">No wastage</option><option value="weight_pct">Added gold weight (%)</option><option value="value_pct">Percentage of base gold value</option></select></label>'+
      '<label class="field"><span>Wastage percentage</span><input name="wastagePercent" type="number" min="0" max="100" step="0.01" value="0"></label>'+
      '<label class="field"><span>Making method</span><select name="makingMethod"><option value="per_gram">₹ per net gold gram</option><option value="percent">% of gold + wastage</option><option value="flat">Fixed amount per item</option></select></label>'+
      '<label class="field"><span>Making charge value</span><input name="makingInput" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>Stone charges · ₹</span><input name="stoneCharges" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>Other charges · ₹</span><input name="otherCharges" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>Hallmarking charges · ₹</span><input name="hallmarkingCharges" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>Discount · ₹</span><input name="discountAmount" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field span-two"><span>Rate source / note</span><input name="rateSourceNote" maxlength="200" placeholder="Where and when the rate was verified"></label>'+
      '<div class="bill-form-section-title span-two"><span>04</span><div><strong>Customer copy, photos and your own wording</strong><small>Choose a bill style, attach up to six photographs and write any additional customer-facing details.</small></div></div>'+
      '<label class="field"><span>Bill layout · choose 1 of 10</span><select name="billTemplate" id="gold-bill-template">'+
      '<option value="classic">01 · Classic jewellery</option><option value="royal">02 · Royal gold</option><option value="minimal">03 · Minimal clean</option><option value="ledger">04 · Detailed ledger</option><option value="product">05 · Product showcase</option><option value="hallmark">06 · Hallmark certificate style</option><option value="compact">07 · Compact receipt</option><option value="heritage">08 · Heritage frame</option><option value="modern">09 · Modern business</option><option value="premium">10 · Premium signature</option></select></label>'+
      '<section class="panel editor-panel span-two" id="gold-photo-section"><div class="panel-head"><div><h2>Bill photographs</h2><small>Attach up to six private item images</small></div><span class="pill" id="gold-photo-count">0 / 6</span></div><div class="panel-body"><label class="field"><span>Choose item photos</span><input id="gold-bill-photos" type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple><small class="field-help">Select up to six JPG, PNG, WEBP or AVIF photos. Maximum 8 MB each. Photos are stored privately in R2 and only appear inside this owner/customer bill.</small></label><div id="gold-photo-preview" class="gold-photo-preview" aria-live="polite"></div></div></section>'+
      '<label class="field span-two"><span>Your own words for the customer copy</span><textarea name="customerNotes" maxlength="3000" rows="3" placeholder="Write freely in your own words. This text appears on the customer bill and PDF."></textarea></label>'+
      '<label class="field span-two"><span>Private owner note · never printed on the customer copy</span><textarea name="notes" maxlength="1200" rows="2" placeholder="Internal note for your team only."></textarea></label>'+
      '<div class="bill-form-section-title span-two"><span>05</span><div><strong>Payment, tax and final review</strong><small>Record money already received, complete applicable tax details and review the calculated total before creating the bill.</small></div></div>'+
      '<section class="panel editor-panel span-two" id="gold-payment-fields"><div class="panel-head"><h2>Payment received</h2><small>Record money received manually; this does not collect online payments.</small></div><div class="form-grid">'+
      '<label class="field"><span>Cash received · ₹</span><input name="cashPaid" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>UPI received · ₹</span><input name="upiPaid" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>Other payment · ₹</span><input name="otherPaid" type="number" min="0" step="0.01" value="0"></label>'+
      '<label class="field"><span>UPI transaction reference</span><input name="upiReference" maxlength="100" placeholder="Optional UPI reference"></label>'+
      '<label class="field span-two"><span>Payment note</span><input name="paymentNote" maxlength="300" placeholder="Optional payment details"></label></div></section>'+
      '<section class="panel editor-panel span-two" id="gold-extra-fields-section"><div class="panel-head"><div><h2>Your custom wording & details</h2><small>Add any extra information in your own words</small></div><button class="secondary-btn" id="gold-add-extra-field" type="button">Add custom detail +</button></div><div class="panel-body"><div id="gold-extra-fields" class="form-grid"></div><small class="field-help">Add up to 12 custom sections using your own heading and full description. Use them for exchange details, old-gold deductions, stone descriptions, repair notes, delivery commitments, special terms or anything agreed with the customer. Multi-line text is saved and printed on the bill and PDF.</small></div></section>'+
      '<div class="gold-tax-panel span-two"><label class="checkline"><input type="checkbox" name="gstEnabled" id="gold-gst-enabled"> Create GST tax invoice (registered businesses only)</label>'+
      '<div id="gold-tax-fields" hidden class="form-grid">'+
      '<label class="field"><span>Recipient GSTIN · if registered</span><input name="customerGstin" maxlength="15"></label>'+
      '<label class="field"><span>HSN code</span><input name="hsnCode" maxlength="8" inputmode="numeric"></label>'+
      '<label class="field span-two"><span>Recipient billing address</span><textarea name="customerAddress" maxlength="500" rows="2"></textarea></label>'+
      '<label class="field span-two"><span>Delivery address · if required</span><textarea name="deliveryAddress" maxlength="500" rows="2"></textarea></label>'+
      '<label class="field"><span>Place of supply · state</span><input name="placeOfSupply" maxlength="80"></label>'+
      '<label class="field"><span>Place of supply · state code</span><input name="placeOfSupplyCode" maxlength="2" inputmode="numeric"></label>'+
      '<label class="field"><span>Quantity</span><input name="quantity" type="number" min="0.001" step="0.001" value="1"></label>'+
      '<label class="field"><span>Unit</span><select name="unit"><option value="PCS">Pieces</option><option value="SET">Set</option><option value="GMS">Grams</option></select></label></div>'+
      '<p id="gold-gst-note" class="field-help">GST invoice creation is locked until verified business registration details are completed.</p></div>'+
      '<div class="gold-live-box span-two"><div class="gold-live-heading"><span>LIVE CALCULATION</span><strong id="gold-live-total">₹ —</strong></div><div id="gold-live-lines" class="gold-live-lines"></div><small id="gold-live-note">Enter weight, purity and rate to calculate.</small></div>'+
      '<div class="form-actions span-two"><button class="primary-btn" id="gold-save-button" type="submit">Save non-tax estimate</button><button class="secondary-btn" id="gold-reset" type="reset">Reset</button><span id="gold-save-status" class="subtle"></span></div></form></section>'+
      '<aside class="gold-side"><section class="panel"><div class="panel-head"><h2>10 calculation profiles</h2></div><div class="panel-body"><div id="gold-method-profiles" class="gold-profile-list"><div class="blank-state">Enter values to compare.</div></div></div></section>'+
      '<section class="panel"><div class="panel-head"><h2>Live precious-metal references</h2></div><div class="panel-body"><div class="gold-quick-guide">'+marketRates.map(item=>'<p><strong>'+esc(item.metal.toUpperCase())+'</strong><br>Spot: '+(item.spotPrice?rupees(item.spotPrice)+' / g':'Not available')+'<br>Shop rate: '+(item.businessRate?rupees(item.businessRate)+' / g':'Not set')+'</p>').join('')+'</div><p class="field-help">Provider: GoldAPI.dev · INR per gram · the customer website displays the required provider attribution link.</p><button class="secondary-btn" id="gold-market-settings-link" type="button">Manage all metal rates →</button></div></section>'+
      '<section class="panel" id="gold-purity-guide"><div class="panel-head"><h2>Gold purity & testing reference</h2></div><div class="panel-body gold-quick-guide"><p><strong>IS 1417:2016</strong><br>Gold fineness grades and markings.</p><p><strong>IS 1418:2009</strong><br>Gold determination by cupellation / Fire Assay.</p><p><strong>IS 15820:2024</strong><br>General requirements for Assaying and Hallmarking Centres.</p><p><strong>IS 17278:2019</strong><br>Refined gold and silver bars for good delivery; bullion reference, not jewellery hallmarking.</p><p><strong>HUID</strong><br>Six-character alphanumeric ID. Verify using BIS Care App.</p><a href="/#gold-quality" target="_blank" rel="noopener">Open public quality guide ↗</a></div></section></aside></div>'+
      '<section class="panel gold-history-panel"><div class="panel-head"><div><h2>Saved estimates and invoices</h2><small>Private to owner portal</small></div><div><button class="action-btn" id="gold-export">Export CSV ↓</button> <button class="action-btn" id="gold-refresh">Refresh ↻</button></div></div><div class="panel-body" id="gold-bill-history"><div class="blank-state">Loading saved bills…</div></div></section><div id="gold-bill-preview" class="gold-bill-preview" hidden></div>';
    });
  }
  async function loadBills() {
    const host=$("#gold-bill-history");if(!host)return;
    try {
      const result=await api("admin/gold-bills");bills=result.bills||[];
      host.innerHTML=bills.length?'<div class="table-wrap"><table><thead><tr><th>Bill number</th><th>Document</th><th>Metal</th><th>Customer / item</th><th>Net weight</th><th>Total</th><th>Paid</th><th>Balance</th><th>Status</th><th></th></tr></thead><tbody>'+
        bills.map(b=>'<tr><td><strong>'+esc(b.bill_number)+'</strong><div class="table-sub">'+dateText(b.created_at)+'</div></td><td>'+esc((b.document_kind||"valuation_estimate").replace("_"," "))+'</td><td>'+esc(nice(b.metal_type||"gold"))+'</td><td>'+esc(b.customer_name||"Walk-in customer")+'<div class="table-sub">'+esc(b.item_name)+'</div></td><td>'+Number(b.net_gold_weight).toFixed(3)+' g</td><td><strong>'+rupees(b.grand_total)+'</strong></td><td>'+rupees(b.total_paid||0)+'</td><td>'+rupees(Math.max(0,Number(b.grand_total)-Number(b.total_paid||0)))+'</td><td><span class="pill">'+esc(b.status)+'</span><div class="table-sub">'+esc(b.bill_type.replace("_"," "))+'</div></td><td><button class="action-btn" data-gold-view="'+esc(b.id)+'">View / Print</button> '+(b.status==="issued"?'<button class="action-btn danger" data-gold-void="'+esc(b.id)+'">Void</button>':"")+'</td></tr>').join("")+
        '</tbody></table></div>':'<div class="blank-state">No bills have been saved yet.</div>';
      host.querySelectorAll("[data-gold-view]").forEach(button=>button.addEventListener("click",()=>viewBill(button.dataset.goldView)));
      host.querySelectorAll("[data-gold-void]").forEach(button=>button.addEventListener("click",()=>voidBill(button.dataset.goldVoid,button)));
    } catch(error){host.innerHTML='<div class="notice warning">'+esc(error.message)+'</div>';}
  }
  async function saveBill(event) {
    event.preventDefault();
    const form=event.currentTarget,button=$("#gold-save-button"),status=$("#gold-save-status");
    const calc=preview();
    if(!calc){status.textContent="Correct the weight, purity and rate before saving.";return;}
    if(calc.paymentOverTotal){status.textContent="Payment received cannot exceed the bill total.";return;}
    const values=fieldValues(form);
    values.documentKind="customer_bill";
    button.disabled=true;status.textContent="Saving bill snapshot…";
    let uploadedPhotoIds=[];
    try {
      const photos=[...($("#gold-bill-photos")?.files||[])];
      if(photos.length>6) throw new Error("A bill can contain up to six photos.");
      for(const photo of photos){
        if(!["image/jpeg","image/png","image/webp","image/avif"].includes(photo.type)) throw new Error("Use JPG, PNG, WEBP or AVIF for bill photographs.");
        if(photo.size>8*1024*1024) throw new Error("Each bill photograph must be 8 MB or smaller.");
      }
      if(photos.length){
        status.textContent="Uploading "+photos.length+" private bill photograph(s) to R2…";
        const upload=window.SriHashPrepareMediaUpload?await window.SriHashPrepareMediaUpload(photos):(()=>{const data=new FormData();photos.forEach(photo=>data.append("files",photo));return data;})();
        const result=await api("admin/gold-bill-photo",{method:"POST",body:upload});
        uploadedPhotoIds=(result.media||[]).map(item=>item.mediaId);
        values.imageMediaIds=uploadedPhotoIds;
        values.imageMediaId=uploadedPhotoIds[0]||"";
        if(uploadedPhotoIds.length!==photos.length) throw new Error("Not all selected photographs were stored. The bill was not created.");
      }
      status.textContent="Saving bill calculations and customer details…";
      const result=await api("admin/gold-bills",{method:"POST",body:JSON.stringify(values)});
      status.textContent="Saved "+result.bill.billNumber+".";
      notify("Customer bill saved privately.");
      const photoInput=$("#gold-bill-photos");
      if(photoInput)photoInput.value="";
      renderBillPhotoPreviews();
      await loadBills();renderBill(result.bill);
    } catch(error){
      if(uploadedPhotoIds.length){
        await Promise.allSettled(uploadedPhotoIds.map(id=>api("admin/media/"+encodeURIComponent(id),{method:"DELETE"})));
      }
      status.textContent=error.message;notify(error.message);
    }
    finally{button.disabled=false;setTaxState();}
  }
  function renderBillPhotoPreviews() {
    const input=$("#gold-bill-photos"),host=$("#gold-photo-preview"),count=$("#gold-photo-count");
    if(!input||!host)return;
    host.querySelectorAll("img[data-object-url]").forEach(image=>URL.revokeObjectURL(image.dataset.objectUrl));
    const files=[...input.files||[]];
    if(count)count.textContent=files.length+" / 6";
    host.innerHTML=files.map((file,index)=>{
      const objectUrl=URL.createObjectURL(file);
      return '<figure class="gold-photo-thumb"><img data-object-url="'+esc(objectUrl)+'" src="'+esc(objectUrl)+'" alt="'+esc(file.name)+'"><figcaption><span>'+esc(file.name)+'</span><button type="button" data-remove-bill-photo="'+index+'" aria-label="Remove '+esc(file.name)+'">Remove</button></figcaption></figure>';
    }).join("")||(input.dataset.billMode==="true"?'<p class="field-help">No photographs selected. You can attach up to six images.</p>':"");
  }
  function downloadBlob(blob, filename) {
    const url=URL.createObjectURL(blob),anchor=document.createElement("a");
    anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function exportBillImage() {
    const paper=$("#gold-bill-preview .invoice-paper");
    if(!paper){notify("Open a saved bill before exporting its image.");return;}
    const width=Math.max(760,Math.ceil(paper.scrollWidth)),height=Math.ceil(paper.scrollHeight);
    const clone=paper.cloneNode(true);
    const applyComputed=(source,target)=>{
      const computed=getComputedStyle(source),styles=[];
      for(let index=0;index<computed.length;index++){
        const property=computed[index];
        styles.push(property+":"+computed.getPropertyValue(property)+";");
      }
      target.setAttribute("style",styles.join(""));
      [...source.children].forEach((child,index)=>{
        if(target.children[index])applyComputed(child,target.children[index]);
      });
    };
    applyComputed(paper,clone);
    clone.style.width=width+"px";clone.style.maxWidth="none";clone.style.margin="0";
    clone.querySelectorAll("img").forEach(image=>{
      const source=image.getAttribute("src");
      if(source){try{image.setAttribute("src",new URL(source,location.href).href);}catch{}}
    });
    const serialized=new XMLSerializer().serializeToString(clone);
    const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="'+(width*2)+'" height="'+(height*2)+'" viewBox="0 0 '+width+' '+height+'"><foreignObject x="0" y="0" width="'+width+'" height="'+height+'"><div xmlns="http://www.w3.org/1999/xhtml">'+serialized+'</div></foreignObject></svg>';
    const svgBlob=new Blob([svg],{type:"image/svg+xml;charset=utf-8"});
    const svgUrl=URL.createObjectURL(svgBlob),image=new Image();
    const billName=($("#gold-bill-preview .invoice-toolbar strong")?.textContent||"sri-hash-bill").replace(/[^a-z0-9_-]+/gi,"-");
    image.onload=()=>{
      try{
        const canvas=document.createElement("canvas");
        canvas.width=width*2;canvas.height=height*2;
        const context=canvas.getContext("2d");
        if(!context)throw new Error("Canvas is unavailable.");
        context.fillStyle="#ffffff";context.fillRect(0,0,canvas.width,canvas.height);
        context.drawImage(image,0,0,canvas.width,canvas.height);
        canvas.toBlob(blob=>{
          if(blob)downloadBlob(blob,billName+".png");
          else downloadBlob(svgBlob,billName+".svg");
          URL.revokeObjectURL(svgUrl);
        },"image/png");
      }catch{
        downloadBlob(svgBlob,billName+".svg");URL.revokeObjectURL(svgUrl);
      }
    };
    image.onerror=()=>{downloadBlob(svgBlob,billName+".svg");URL.revokeObjectURL(svgUrl);};
    image.src=svgUrl;
    notify("Preparing the bill image…");
  }
  async function recordPayment(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form).entries());
    const button=form.querySelector('button[type="submit"]');
    const original=button?.textContent||"Save payment";
    if(button){button.disabled=true;button.textContent="Saving payment…";}
    try {
      await api("admin/gold-bills/"+encodeURIComponent(form.dataset.billId)+"/payments",{method:"POST",body:JSON.stringify(values)});
      notify("Payment entry saved.");
      await viewBill(form.dataset.billId);
      await loadBills();
    } catch(error){notify(error.message);}
    finally{if(button?.isConnected){button.disabled=false;button.textContent=original;}}
  }
  function renderBill(b) {
    const host=$("#gold-bill-preview"),row=(label,value)=>'<div class="invoice-row"><span>'+esc(label)+'</span><b>'+esc(value)+'</b></div>';
    const metalLabel=b.metalLabel||({gold:"Gold",silver:"Silver",platinum:"Platinum",palladium:"Palladium"}[b.metalType||"gold"]);
    const tax=b.gstEnabled?(b.gstMode==="inter"?row("IGST · 3%",rupees(b.gstIgst)):row("CGST · 1.5%",rupees(b.gstCgst))+row("SGST · 1.5%",rupees(b.gstSgst))):"";
    host.hidden=false;
    host.innerHTML='<div class="invoice-toolbar"><strong>'+esc(b.billNumber)+'</strong><div><button class="secondary-btn" id="gold-close">Close</button> <button class="secondary-btn" id="gold-image">Save image</button> <button class="secondary-btn" id="gold-print">Print</button> <button class="primary-btn" id="gold-pdf">Download PDF</button></div></div>'+
      (b.documentKind==="customer_bill"&&b.status==="issued"&&Number(b.balanceDue)>0?'<form id="gold-record-payment" class="panel form-grid" data-bill-id="'+esc(b.id)+'"><strong class="span-two">Record another payment · Outstanding '+rupees(b.balanceDue)+'</strong><label class="field"><span>Method</span><select name="method"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></label><label class="field"><span>Amount · ₹</span><input name="amount" type="number" min="0.01" max="'+Number(b.balanceDue)+'" step="0.01" required></label><label class="field"><span>Reference</span><input name="reference" maxlength="100"></label><label class="field"><span>Note</span><input name="note" maxlength="300"></label><div class="form-actions span-two"><button class="primary-btn" type="submit">Save payment</button></div></form>':'')+
      '<article class="invoice-paper template-'+esc(b.templateId||"classic")+'" data-template="'+esc(b.templateId||"classic")+'" style="--invoice-brand-primary:'+esc(b.businessBrandPrimaryColor||"#233b32")+';--invoice-brand-accent:'+esc(b.businessBrandAccentColor||"#b79a62")+'"><header class="invoice-heading"><div class="invoice-business-block">'+(b.businessLogoUrl?'<img class="invoice-business-logo" src="'+esc(b.businessLogoUrl)+'" alt="'+esc(b.businessName||"Business")+' logo">':"")+'<div class="invoice-business-copy"><p class="eyebrow">'+esc(b.businessBrandSubtitle||"JEWELLERS")+'</p><h2>'+esc(b.businessName||"SRI HASH Jewellers")+'</h2><p>'+esc(b.businessAddress||"Address not configured")+'</p>'+(b.businessPhone?'<p>'+esc(b.businessPhone)+'</p>':"")+(b.businessEmail?'<p>'+esc(b.businessEmail)+'</p>':"")+(b.businessGSTIN?'<p>GSTIN: '+esc(b.businessGSTIN)+'</p>':"")+(b.businessState?'<p>Registered state: '+esc(b.businessState)+(b.businessStateCode?' · code '+esc(b.businessStateCode):"")+'</p>':"")+'</div></div><div><strong>'+esc(b.billType==="tax_invoice"?"TAX INVOICE":b.documentKind==="customer_bill"?"CUSTOMER BILL":metalLabel.toUpperCase()+" VALUATION ESTIMATE")+'</strong><p>'+esc(b.billNumber)+'</p><small>'+dateText(b.createdAt)+'</small><span class="pill">'+esc(b.status)+'</span></div></header>'+
      ((b.imageUrls&&b.imageUrls.length)?'<div class="invoice-photo-grid">'+b.imageUrls.slice(0,6).map((url,index)=>'<figure><img src="'+esc(url)+'" alt="Jewellery item view '+(index+1)+'"><figcaption>View '+(index+1)+'</figcaption></figure>').join("")+'</div>':(b.imageUrl?'<img class="invoice-photo" src="'+esc(b.imageUrl)+'" alt="Jewellery item">':""))+
      '<div class="invoice-two-col"><div><small>CUSTOMER</small><strong>'+esc(b.customerName||"Walk-in customer")+'</strong><span>'+esc(b.customerPhone||"")+'</span><span>'+esc(b.customerAddress||"")+'</span>'+(b.customerGstin?'<span>GSTIN: '+esc(b.customerGstin)+'</span>':"")+(b.deliveryAddress?'<span>Delivery: '+esc(b.deliveryAddress)+'</span>':"")+'</div><div><small>ITEM DETAILS</small><strong>'+esc(b.itemName)+'</strong><span>'+esc(b.itemDescription||"")+'</span>'+(b.hsnCode?'<span>HSN: '+esc(b.hsnCode)+'</span>':"")+'<span>Quantity: '+esc(String(b.quantity||1))+' '+esc(b.unit||"PCS")+'</span></div></div>'+
      '<div class="invoice-section-title">WEIGHT & PURITY</div>'+row("Metal",metalLabel)+row("Gross weight",Number(b.grossWeight).toFixed(3)+" g")+row("Non-metal weight",Number(b.nonGoldWeight).toFixed(3)+" g")+row("Net "+metalLabel.toLowerCase()+" weight",Number(b.netMetalWeight??b.netGoldWeight).toFixed(3)+" g")+row("Purity / fineness",b.purityLabel+" · "+Number(b.finenessPpt)+" ppt")+row("Fine "+metalLabel.toLowerCase()+" content",Number(b.fineMetalContent??b.fineGoldContent).toFixed(3)+" g")+row("Rate basis",b.rateBasisLabel||(b.rateBasis==="24k999"?(metalLabel==="Gold"?"24K / 999 reference":"999 pure-metal reference"):"Selected-purity rate"))+row("Rate per gram",rupees(b.ratePerGram))+
      '<div class="invoice-section-title">PRICE BREAKDOWN</div>'+row("Base "+metalLabel.toLowerCase()+" value",rupees(b.baseMetalValue??b.baseGoldValue))+row("Wastage",rupees(b.wastageValue))+row("Making",rupees(b.makingValue))+row("Stone charges",rupees(b.stoneCharges))+row("Other charges",rupees(b.otherCharges))+row("Hallmarking",rupees(b.hallmarkingCharges))+row("Discount","− "+rupees(b.discountAmount))+row("Taxable value",rupees(b.taxableValue))+tax+(b.gstEnabled?row("Place of supply",b.placeOfSupply+" · "+b.placeOfSupplyCode)+row("Reverse charge applicable",b.reverseCharge?"Yes":"No"):"")+
      '<div class="invoice-total"><span>'+esc(b.gstEnabled?"INVOICE TOTAL":b.documentKind==="customer_bill"?"CUSTOMER BILL TOTAL":"VALUATION ESTIMATE")+'</span><b>'+rupees(b.grandTotal)+'</b></div>'+
      '<div class="invoice-section-title">PAYMENT SUMMARY</div>'+row("Cash received",rupees(b.cashPaid||0))+row("UPI received",rupees(b.upiPaid||0))+row("Other payment",rupees(b.otherPaid||0))+row("Total paid",rupees(b.totalPaid||0))+row("Balance due",rupees(b.balanceDue??b.grandTotal))+row("Payment status",b.paymentStatus||"unpaid")+(b.upiReference?row("UPI reference",b.upiReference):"")+
      ((b.payments&&b.payments.length)?'<div class="invoice-section-title">PAYMENT ENTRIES</div>'+b.payments.map(payment=>row(String(payment.method||"other").replace(/_/g," ").toUpperCase()+" · "+dateText(payment.received_at),rupees(payment.amount)+(payment.reference?" · Ref: "+payment.reference:"")+(payment.note?" · "+payment.note:""))).join(""):"")+
      ((b.extraFields&&b.extraFields.length)?'<div class="invoice-section-title">CUSTOM DETAILS</div>'+b.extraFields.map(field=>row(field.label,field.value)).join(""):"")+(b.customerNotes?'<div class="invoice-section-title">ADDITIONAL CUSTOMER NOTES</div>'+row("Notes / instructions",b.customerNotes):"")+((!b.metalType||b.metalType==="gold")&&b.huid?row("Owner-entered HUID",b.huid):"")+
      '<p class="invoice-disclaimer">'+esc(b.disclaimer)+'</p>'+(b.rateSourceNote?'<p class="invoice-disclaimer">Rate source: '+esc(b.rateSourceNote)+'</p>':"")+
      '<div class="invoice-signature"><span>Authorised signatory</span><div></div></div><footer>'+esc(b.businessName||"SRI HASH Jewellers")+' · Generated in owner portal</footer></article>';
    $("#gold-close").addEventListener("click",()=>{host.hidden=true;});
    $("#gold-record-payment")?.addEventListener("submit",recordPayment);
    $("#gold-image").addEventListener("click",exportBillImage);
    $("#gold-print").addEventListener("click",printBill);
    $("#gold-pdf").addEventListener("click",exportBillPdf);
    host.scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function viewBill(id) {try{const result=await api("admin/gold-bills/"+encodeURIComponent(id));renderBill(result.bill);}catch(error){notify(error.message);}}
  async function voidBill(id,button) {
    if(!confirm("Mark this bill as VOID? The history remains preserved. It cannot be issued again."))return;
    const original=button?.textContent||"Void";
    if(button){button.disabled=true;button.textContent="Voiding…";}
    try{await api("admin/gold-bills/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status:"void"})});await loadBills();notify("Bill marked VOID.");}
    catch(error){notify(error.message);}
    finally{if(button?.isConnected){button.disabled=false;button.textContent=original;}}
  }
  function exportBills() {
    api("admin/gold-bills").then(result=>{
      const rows=[["Bill number","Type","Metal","Status","Customer","Phone","Item","Net weight","Purity","Total","Created"]];
      (result.bills||[]).forEach(b=>rows.push([b.bill_number,b.bill_type,b.metal_type||"gold",b.status,b.customer_name,b.customer_phone,b.item_name,b.net_gold_weight,b.purity_label,b.grand_total,b.created_at]));
      const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
      const url=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download="sri-hash-metal-bills.csv";anchor.click();URL.revokeObjectURL(url);
    }).catch(error=>notify(error.message));
  }
  function printBill() {
    const title=document.title;
    const billNumber=$("#gold-bill-preview .invoice-toolbar strong")?.textContent||"SRI HASH customer bill";
    document.title="SRI HASH "+billNumber;
    document.body.classList.add("printing-gold");
    window.print();
    window.setTimeout(()=>{
      document.body.classList.remove("printing-gold");
      document.title=title;
    },1000);
  }
  function loadExternalScript(src, ready, integrity) {
    if(ready())return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const previous=[...document.scripts].find(script=>script.src===src);
      // A failed script element remains in the document. Reusing it leaves
      // later export attempts waiting forever because its error event has passed.
      if(previous)previous.remove();
      const script=document.createElement("script");
      let settled=false;
      let timeout=0;
      const finish=(error)=>{
        if(settled)return;
        settled=true;
        window.clearTimeout(timeout);
        if(error)reject(error);
        else if(ready())resolve();
        else reject(new Error("The PDF library loaded but did not expose its expected API."));
      };
      timeout=window.setTimeout(()=>finish(new Error("Timed out while loading the PDF export library. Check internet or CDN access.")),20000);
      script.addEventListener("load",()=>finish(),{once:true});
      script.addEventListener("error",()=>finish(new Error("Could not load the PDF export library from the CDN.")),{once:true});
      script.src=src;
      script.async=true;
      script.crossOrigin="anonymous";
      script.referrerPolicy="no-referrer";
      script.integrity=integrity;
      document.head.appendChild(script);
    });
  }
  async function exportBillPdf() {
    const paper=$("#gold-bill-preview .invoice-paper");
    const button=$("#gold-pdf");
    if(!paper){notify("Open a saved bill before exporting its PDF.");return;}
    const billNumber=$("#gold-bill-preview .invoice-toolbar strong")?.textContent||"sri-hash-bill";
    const filename=("sri-hash-"+billNumber).replace(/[^a-z0-9_-]+/gi,"-")+".pdf";
    if(button){button.disabled=true;button.textContent="Preparing PDF…";}
    try{
      await loadExternalScript(
        "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js",
        ()=>typeof window.html2canvas==="function",
        "sha384-ZZ1pncU3bQe8y31yfZdMFdSpttDoPmOZg2wguVK9almUodir1PghgT0eY7Mrty8H"
      );
      await loadExternalScript(
        "https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",
        ()=>Boolean(window.jspdf?.jsPDF),
        "sha384-en/ztfPSRkGfME4KIm05joYXynqzUgbsG5nMrj/xEFAHXkeZfO3yMK8QQ+mP7p1/"
      );
      const canvas=await window.html2canvas(paper,{scale:1.7,useCORS:true,allowTaint:false,backgroundColor:"#ffffff",imageTimeout:15000,logging:false,windowWidth:Math.max(paper.scrollWidth,900)});
      const PDF=window.jspdf.jsPDF;
      const pdf=new PDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
      pdf.setProperties({title:"SRI HASH "+billNumber,subject:"Customer bill",creator:"SRI HASH Jewellers owner workspace"});
      const margin=8,pageWidth=210,pageHeight=297,usableWidth=pageWidth-margin*2,usableHeight=pageHeight-margin*2;
      const sourcePageHeight=Math.max(1,Math.floor(canvas.width*usableHeight/usableWidth));
      for(let offset=0,pageIndex=0;offset<canvas.height;offset+=sourcePageHeight,pageIndex++){
        const sliceHeight=Math.min(sourcePageHeight,canvas.height-offset);
        const pageCanvas=document.createElement("canvas");
        pageCanvas.width=canvas.width;pageCanvas.height=sliceHeight;
        const context=pageCanvas.getContext("2d");
        if(!context)throw new Error("The browser could not prepare the bill PDF image.");
        context.fillStyle="#ffffff";context.fillRect(0,0,pageCanvas.width,pageCanvas.height);
        context.drawImage(canvas,0,offset,canvas.width,sliceHeight,0,0,canvas.width,sliceHeight);
        if(pageIndex>0)pdf.addPage();
        const imageData=pageCanvas.toDataURL("image/jpeg",0.94);
        const imageHeight=sliceHeight*usableWidth/canvas.width;
        pdf.addImage(imageData,"JPEG",margin,margin,usableWidth,imageHeight,undefined,"FAST");
      }
      pdf.save(filename);
      notify("PDF downloaded: "+filename);
    }catch(error){
      notify("PDF download failed: "+String(error?.message||"unknown error")+". Opening Print; choose “Save as PDF”.");
      printBill();
    }finally{
      if(button?.isConnected){button.disabled=false;button.textContent="Download PDF";}
    }
  }
  function addExtraField(label="",value="") {
    const host=$("#gold-extra-fields");
    if(!host)return;
    if(host.querySelectorAll("[data-extra-field]").length>=12){notify("A bill can contain no more than 12 additional fields.");return;}
    const row=document.createElement("div");
    row.className="form-grid span-two";
    row.dataset.extraField="true";
    row.innerHTML='<label class="field"><span>Your field title</span><input data-extra-label maxlength="100" value="'+esc(label)+'" placeholder="e.g. Old gold received / Delivery commitment"></label><label class="field span-two"><span>Write the details</span><textarea data-extra-value maxlength="1500" rows="3" placeholder="Write the full details in your own words. Line breaks are preserved on the customer copy.">'+esc(value)+'</textarea></label><div class="form-actions span-two"><button class="action-btn danger" type="button" data-remove-extra-field>Remove detail</button></div>';
    host.appendChild(row);
  }
  async function recordPayment(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form).entries());
    try {
      await api("admin/gold-bills/"+encodeURIComponent(form.dataset.billId)+"/payments",{method:"POST",body:JSON.stringify(values)});
      notify("Payment entry saved.");
      await viewBill(form.dataset.billId);
      await loadBills();
    } catch(error){notify(error.message);}
  }
  function bind(options={}) {
    const form=$("#gold-bill-form");
    if(!form)return;
    const billMode=options.mode==="bills";
    form.dataset.billMode=billMode?"true":"false";
    form.addEventListener("input",preview);form.addEventListener("change",preview);
    configureMetalFields(form,false);
    $("#gold-metal-type")?.addEventListener("change",()=>{configureMetalFields(form,true);preview();});
    $("#gold-add-extra-field")?.addEventListener("click",()=>addExtraField());
    // Keep one visible, ready-to-write custom row in bill mode so the feature
    // is obvious without requiring an extra click.
    if(billMode && !$("#gold-extra-fields [data-extra-field]"))addExtraField();
    $("#gold-use-market-rate")?.addEventListener("click",()=>{
      const metal=form.elements.metalType.value,goldRate=marketRates.find(item=>item.metal===metal)||{};
      if(!goldRate.spotPrice){notify("A verified commercial live spot rate is not available for "+metal+". Refresh market rates after the provider account is properly licensed.");return;}
      form.elements.ratePerGram.value=goldRate.spotPrice;
      form.elements.rateBasis.value="24k999";
      form.elements.rateSourceNote.value="GoldAPI.dev "+metal+" spot reference · "+(goldRate.sourceTimestamp||goldRate.fetchedAt||"timestamp unavailable");
      preview();
    });
    $("#gold-use-business-rate")?.addEventListener("click",()=>{
      const metal=form.elements.metalType.value,goldRate=marketRates.find(item=>item.metal===metal)||{};
      if(!goldRate.businessRate){notify("Set the owner-approved "+metal+" business rate in Market rates first.");return;}
      form.elements.ratePerGram.value=goldRate.businessRate;
      form.elements.rateBasis.value=goldRate.businessRateBasis||"24k999";
      form.elements.rateSourceNote.value=(goldRate.businessRateBasis==="selected_purity"?"Owner-approved rate already matching selected purity":"Owner-approved "+metal+" 999 business rate")+" · "+(goldRate.businessRateUpdatedAt||"date unavailable");
      preview();
    });
    $("#gold-market-settings-link")?.addEventListener("click",()=>document.querySelector('[data-page="market-rates"]')?.click());
    $("#gold-extra-fields")?.addEventListener("click",event=>{
      const button=event.target.closest("[data-remove-extra-field]");
      if(button){button.closest("[data-extra-field]")?.remove();preview();}
    });
    if(billMode){
      const photoInput=$("#gold-bill-photos");
      if(photoInput){
        photoInput.dataset.billMode="true";
        photoInput.addEventListener("change",event=>{
          const files=[...event.target.files||[]];
          if(files.length>6){notify("Select no more than six photographs for one bill.");event.target.value="";renderBillPhotoPreviews();return;}
          const oversized=files.find(file=>file.size>8*1024*1024);
          if(oversized){notify(oversized.name+" is larger than 8 MB. Choose smaller images.");event.target.value="";renderBillPhotoPreviews();return;}
          renderBillPhotoPreviews();
        });
        $("#gold-photo-preview")?.addEventListener("click",event=>{
          const button=event.target.closest("[data-remove-bill-photo]");
          if(!button)return;
          const files=[...photoInput.files||[]],removeIndex=Number(button.dataset.removeBillPhoto);
          if(!Number.isInteger(removeIndex)||removeIndex<0||removeIndex>=files.length)return;
          const transfer=new DataTransfer();
          files.filter((file,index)=>index!==removeIndex).forEach(file=>transfer.items.add(file));
          photoInput.files=transfer.files;
          renderBillPhotoPreviews();
        });
        renderBillPhotoPreviews();
      }
    }
    form.elements.gstEnabled?.addEventListener("change",()=>{setTaxState();preview();});
    $("#gold-purity-mode")?.addEventListener("change",()=>{
      const field=$("#gold-purity-value");
      field.value=form.elements.purityMode.value==="touch"?"91.6":form.elements.purityMode.value==="karat"?"22":(form.elements.metalType.value==="gold"?"916":form.elements.metalType.value==="silver"?"999":"950");
      preview();
    });
    $("#gold-reset")?.addEventListener("click",()=>setTimeout(()=>{configureMetalFields(form,false);setTaxState();preview();},0));
    if(billMode) {
      form.addEventListener("submit",saveBill);
      $("#gold-refresh")?.addEventListener("click",loadBills);
      $("#gold-export")?.addEventListener("click",exportBills);
      $("#gold-settings-link")?.addEventListener("click",()=>document.querySelector('[data-page="settings"]')?.click());
      setTaxState();
      loadBills();
    }
    preview();
  }
  window.SriHashGoldDesk={render,bind};
})();