const GOLD_GRADES = Object.freeze({9:375,14:585,18:750,20:833,22:916,23:958,24:999});
const VALID_UNITS = new Set(["PCS","SET","GMS"]);
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export function roundMoney(value) { return Math.round((Number(value)+Number.EPSILON)*100)/100; }
function clean(value,max=1000){return String(value??"").trim().slice(0,max);}
function amount(value,label,max=100000000){
  const parsed=Number(value);
  if(!Number.isFinite(parsed)||parsed<0||parsed>max)throw new Error("Enter a valid "+label+".");
  return parsed;
}
function getFineness(input){
  const value=amount(input.purityValue,"purity",1000),mode=clean(input.purityMode||"touch",20);
  let fineness;
  if(mode==="touch"){if(value>100)throw new Error("Touch must be between 0 and 100.");fineness=Math.round(value*10);}
  else if(mode==="fineness")fineness=value;
  else if(mode==="karat"){fineness=GOLD_GRADES[value]||0;if(!fineness)throw new Error("Choose 9K, 14K, 18K, 20K, 22K, 23K or 24K.");}
  else throw new Error("Choose Touch, fineness or carat as the purity input.");
  if(fineness<=0||fineness>1000)throw new Error("Fineness must be above 0 and no more than 1000 parts per thousand.");
  return {value,mode,fineness};
}
function validateTaxDetails(input,profile,taxableValue){
  const gstin=clean(profile.gstin,15).toUpperCase(),supplierStateCode=clean(profile.businessStateCode,2);
  if(!profile.gstRegistered||!GSTIN_PATTERN.test(gstin))throw new Error("GST billing is locked until the owner confirms registration and configures a valid GSTIN.");
  if(!clean(profile.registeredBusinessName,180)||!clean(profile.registeredAddress,500)||!clean(profile.businessState,80)||!/^\d{2}$/.test(supplierStateCode))
    throw new Error("Complete the registered legal name, registered address, state and state code in Business profile first.");
  if (gstin.slice(0, 2) !== supplierStateCode) throw new Error("The supplier GSTIN prefix must match the registered business state code.");
  const customerName=clean(input.customerName,120),customerAddress=clean(input.customerAddress,500);
  const customerGstin=clean(input.customerGstin,15).toUpperCase(),deliveryAddress=clean(input.deliveryAddress,500);
  const hsnCode=clean(input.hsnCode,8),quantity=amount(input.quantity===undefined?1:input.quantity,"quantity",100000);
  const unit=clean(input.unit||"PCS",12).toUpperCase(),placeOfSupply=clean(input.placeOfSupply,80),placeOfSupplyCode=clean(input.placeOfSupplyCode,2);
  if(!customerName)throw new Error("Enter the recipient's name for the tax invoice.");
  if(!/^[0-9]{4,8}$/.test(hsnCode))throw new Error("Enter the HSN code confirmed for this item by your tax adviser.");
  if(quantity<=0||!VALID_UNITS.has(unit))throw new Error("Enter a valid quantity and unit.");
  if(customerGstin&&!GSTIN_PATTERN.test(customerGstin))throw new Error("Enter a valid recipient GSTIN or leave it blank.");
  if(customerGstin&&!customerAddress)throw new Error("Enter the registered recipient address when a recipient GSTIN is provided.");
  if(!placeOfSupply||!/^\d{2}$/.test(placeOfSupplyCode))throw new Error("Enter the place-of-supply state and its two-digit state code.");
  if(customerGstin&&customerGstin.slice(0,2)!==placeOfSupplyCode)throw new Error("Recipient GSTIN state code and place-of-supply state code do not match.");
  if(taxableValue>=50000&&!customerGstin&&(!customerAddress||!deliveryAddress))
    throw new Error("For an unregistered recipient and taxable value of ₹50,000 or more, enter recipient and delivery addresses.");
  const interState=placeOfSupplyCode!==supplierStateCode,gstAmount=roundMoney(taxableValue*0.03);
  return {customerName,customerAddress,customerGstin,deliveryAddress,hsnCode,quantity,unit,placeOfSupply,placeOfSupplyCode,
    supplierStateCode,gstMode:interState?"inter":"intra",gstRate:3,
    gstCgst:interState?0:roundMoney(gstAmount/2),gstSgst:interState?0:roundMoney(gstAmount-roundMoney(gstAmount/2)),
    gstIgst:interState?gstAmount:0,gstAmount,reverseCharge:false};
}
export function calculateGoldBill(input,profile={}){
  const metalType=clean(input.metalType||"gold",20).toLowerCase();
  const metalLabels={gold:"Gold",silver:"Silver",platinum:"Platinum",palladium:"Palladium"};
  if(!Object.prototype.hasOwnProperty.call(metalLabels,metalType))throw new Error("Choose gold, silver, platinum or palladium.");
  const metalLabel=metalLabels[metalType];
  const grossWeight=amount(input.grossWeight,"gross weight",100000);
  if(grossWeight<=0)throw new Error("Gross weight must be greater than zero.");
  const nonGoldWeight=amount(input.nonGoldWeight||0,"non-metal weight",grossWeight);
  if(nonGoldWeight>=grossWeight)throw new Error("Net "+metalLabel.toLowerCase()+" weight must be greater than zero.");
  const netGoldWeight=roundMoney(grossWeight-nonGoldWeight);
  const purityMode=clean(input.purityMode||"touch",20);
  if(metalType!=="gold"&&purityMode!=="fineness")throw new Error("For "+metalLabel.toLowerCase()+", enter purity as fineness in parts per thousand.");
  const purity=getFineness(input);
  const rateBasis=clean(input.rateBasis||"24k999",30);
  if(!["24k999","selected_purity"].includes(rateBasis))throw new Error("Choose a supported pure-metal reference or selected-purity rate basis.");
  const ratePerGram=amount(input.ratePerGram,metalLabel.toLowerCase()+" rate per gram",100000000);
  if(ratePerGram<=0)throw new Error(metalLabel+" rate must be greater than zero.");
  const purityFactor=rateBasis==="24k999"?purity.fineness/999:1;
  const baseGoldValue=roundMoney(netGoldWeight*ratePerGram*purityFactor);
  const wastageMode=clean(input.wastageMode||"none",30),wastagePercent=amount(input.wastagePercent||0,"wastage percentage",100);
  let wastageWeight=0,wastageValue=0;
  if(wastageMode==="weight_pct"){wastageWeight=roundMoney(netGoldWeight*wastagePercent/100);wastageValue=roundMoney(wastageWeight*ratePerGram*purityFactor);}
  else if(wastageMode==="value_pct")wastageValue=roundMoney(baseGoldValue*wastagePercent/100);
  else if(wastageMode!=="none")throw new Error("Choose no wastage, weight-based wastage or value-based wastage.");
  const makingMethod=clean(input.makingMethod||"per_gram",30),makingInput=amount(input.makingInput||0,"making charge",100000000);
  let makingValue=0;
  if(makingMethod==="per_gram")makingValue=roundMoney(makingInput*netGoldWeight);
  else if(makingMethod==="percent")makingValue=roundMoney((baseGoldValue+wastageValue)*makingInput/100);
  else if(makingMethod==="flat")makingValue=roundMoney(makingInput);
  else throw new Error("Choose a supported making-charge method.");
  const stoneCharges=amount(input.stoneCharges||0,"stone charges",100000000);
  const otherCharges=amount(input.otherCharges||0,"other charges",100000000);
  const hallmarkingCharges=amount(input.hallmarkingCharges||0,"hallmarking charges",100000000);
  const discountAmount=amount(input.discountAmount||0,"discount",100000000);
  const beforeDiscount=baseGoldValue+wastageValue+makingValue+stoneCharges+otherCharges+hallmarkingCharges;
  if(discountAmount>beforeDiscount)throw new Error("Discount cannot exceed the bill subtotal.");
  const taxableValue=roundMoney(beforeDiscount-discountAmount),gstEnabled=Boolean(input.gstEnabled);
  let tax={customerName:clean(input.customerName,120),customerAddress:"",customerGstin:"",deliveryAddress:"",hsnCode:"",
    quantity:amount(input.quantity===undefined?1:input.quantity,"quantity",100000),unit:clean(input.unit||"PCS",12).toUpperCase(),
    placeOfSupply:"",placeOfSupplyCode:"",supplierStateCode:"",gstRate:0,gstMode:"none",gstCgst:0,gstSgst:0,gstIgst:0,gstAmount:0};
  if(!VALID_UNITS.has(tax.unit)||tax.quantity<=0)throw new Error("Enter a valid item quantity and unit.");
  if(gstEnabled&&metalType!=="gold")throw new Error("GST tax-invoice mode for "+metalLabel.toLowerCase()+" is disabled until its metal-specific HSN and tax treatment are verified. You can still create a non-tax customer bill.");
  if(gstEnabled)tax=validateTaxDetails(input,profile,taxableValue);
  const grandTotal=roundMoney(taxableValue+tax.gstAmount);
  const documentKind=clean(input.documentKind||"valuation_estimate",30);
  if(!["valuation_estimate","customer_bill"].includes(documentKind))throw new Error("Choose a supported document type.");
  const customerName=clean(tax.customerName,120);
  if(documentKind==="customer_bill"&&!customerName)throw new Error("Enter the customer name before creating a customer bill.");
  const cashPaid=amount(input.cashPaid||0,"cash payment",100000000);
  const upiPaid=amount(input.upiPaid||0,"UPI payment",100000000);
  const otherPaid=amount(input.otherPaid||0,"other payment",100000000);
  const totalPaid=roundMoney(cashPaid+upiPaid+otherPaid);
  if(totalPaid>grandTotal)throw new Error("Total payment received cannot exceed the bill total.");
  const balanceDue=roundMoney(grandTotal-totalPaid);
  const paymentStatus=totalPaid<=0?"unpaid":balanceDue<=0?"paid":"partial";
  const extraInput=Array.isArray(input.extraFields)?input.extraFields:[];
  if(extraInput.length>12)throw new Error("A bill can contain no more than 12 additional fields.");
  const extraFields=extraInput.map(field=>({
    label:clean(field?.label,100),
    value:clean(field?.value,1500)
  })).filter(field=>field.label);
  const customerNotes=clean(input.customerNotes||"",3000);
  const upiReference=clean(input.upiReference||"",100);
  const paymentNote=clean(input.paymentNote||"",300);
  const defaultGrades={375:"9K (375)",585:"14K (585)",750:"18K (750)",833:"20K (833)",916:"22K (916)",958:"23K (958)",995:"24KS (995)",999:"24KF (999)"};
  const huid=clean(input.huid,12).toUpperCase();
  if(metalType!=="gold"&&huid)throw new Error("HUID is a gold-jewellery hallmark identifier and cannot be entered for "+metalLabel.toLowerCase()+".");
  if(huid&&!/^[A-Z0-9]{6}$/.test(huid))throw new Error("A HUID entry must be six alphanumeric characters. Only enter it after checking the physical hallmark.");
  const purityLabel=clean(input.purityLabel||"",60)||(metalType==="gold"?(defaultGrades[purity.fineness]||(purity.mode==="touch"?String(purity.value)+" Touch (custom input)":"Custom fineness "+purity.fineness)):String(purity.fineness)+" / 999 fineness");
  const fineGoldContent=roundMoney(netGoldWeight*purity.fineness/1000);
  const rateBasisLabel=rateBasis==="selected_purity"?"Rate already matches selected purity":metalType==="gold"?"24K / 999 reference":"999 pure-metal reference";
  return {...tax,metalType,metalLabel,rateBasisLabel,customerPhone:clean(input.customerPhone,20),itemName:clean(input.itemName||metalLabel+" jewellery",160),
    itemDescription:clean(input.itemDescription||"",1000),huid,grossWeight,nonGoldWeight,netGoldWeight,netMetalWeight:netGoldWeight,
    purityMode:purity.mode,purityValue:purity.value,purityLabel,
    finenessPpt:purity.fineness,fineGoldContent,fineMetalContent:fineGoldContent,
    rateBasis,ratePerGram,purityFactor,baseGoldValue,baseMetalValue:baseGoldValue,wastageMode,wastagePercent,wastageWeight,wastageValue,
    makingMethod,makingInput,makingValue,stoneCharges,otherCharges,hallmarkingCharges,discountAmount,
    taxableValue,gstEnabled,grandTotal,documentKind,
    cashPaid,upiPaid,otherPaid,totalPaid,balanceDue,paymentStatus,upiReference,paymentNote,extraFields,
    rateUpdatedAt:clean(input.rateUpdatedAt||"",40),
    rateSourceNote:clean(input.rateSourceNote||"",200),imageMediaId:clean(input.imageMediaId||"",80),
    customerNotes,notes:clean(input.notes||"",1200)};
}
export function financialYearInfo(date=new Date()){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).formatToParts(date);
  const year=Number(parts.find(part=>part.type==="year")?.value),month=Number(parts.find(part=>part.type==="month")?.value);
  const start=month>=4?year:year-1;
  return {start,label:String(start).slice(-2)+"-"+String(start+1).slice(-2)};
}
