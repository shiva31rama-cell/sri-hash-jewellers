import test from "node:test";
import assert from "node:assert/strict";
import { calculateGoldBill, financialYearInfo } from "../functions/_lib/gold.mjs";

const base = {
  itemName: "Gold chain",
  grossWeight: 10,
  nonGoldWeight: 0,
  purityMode: "touch",
  purityValue: 91.6,
  rateBasis: "24k999",
  ratePerGram: 10000,
  wastageMode: "none",
  wastagePercent: 0,
  makingMethod: "flat",
  makingInput: 500,
  stoneCharges: 0,
  otherCharges: 0,
  hallmarkingCharges: 0,
  discountAmount: 0,
  gstEnabled: false
};

test("22K/916 uses the 24K/999 reference purity factor once", () => {
  const bill = calculateGoldBill(base);
  assert.equal(bill.finenessPpt, 916);
  assert.equal(bill.netGoldWeight, 10);
  assert.equal(bill.baseGoldValue, 91691.69);
  assert.equal(bill.grandTotal, 92191.69);
});

test("85 Touch is represented as custom 850 fineness, not a BIS hallmark label", () => {
  const bill = calculateGoldBill({...base, purityValue: 85});
  assert.equal(bill.finenessPpt, 850);
  assert.match(bill.purityLabel, /custom input/);
});

test("87 Touch is represented as custom 870 fineness", () => {
  const bill = calculateGoldBill({...base, purityValue: 87});
  assert.equal(bill.finenessPpt, 870);
  assert.match(bill.purityLabel, /custom input/);
});

test("custom fineness can be entered directly in parts per thousand", () => {
  const bill = calculateGoldBill({...base, purityMode: "fineness", purityValue: 875});
  assert.equal(bill.finenessPpt, 875);
});

test("touch above 100 is rejected", () => {
  assert.throws(() => calculateGoldBill({...base, purityValue: 101}), /Touch must be between 0 and 100/);
});

test("a selected-purity rate is not purity-adjusted a second time", () => {
  const bill = calculateGoldBill({...base, rateBasis: "selected_purity", ratePerGram: 9000});
  assert.equal(bill.baseGoldValue, 90000);
});

test("net weight subtracts non-gold parts and weight-based wastage is separately visible", () => {
  const bill = calculateGoldBill({...base, grossWeight: 12, nonGoldWeight: 2, wastageMode: "weight_pct", wastagePercent: 2});
  assert.equal(bill.netGoldWeight, 10);
  assert.equal(bill.wastageWeight, 0.2);
  assert.equal(bill.wastageValue, 1833.83);
});

test("discount cannot exceed the bill subtotal", () => {
  assert.throws(() => calculateGoldBill({...base, discountAmount: 1000000}), /Discount cannot exceed/);
});

test("GST cannot be added without verified registration configuration", () => {
  assert.throws(() => calculateGoldBill({...base, gstEnabled: true}), /GST billing is locked/);
});

test("registered intra-state tax splits 3 percent into CGST and SGST", () => {
  const profile = {
    gstRegistered: true,
    gstin: "29ABCDE1234F1Z5",
    registeredBusinessName: "Sri Hash Jewellers",
    registeredAddress: "Bhimavaram, Andhra Pradesh",
    businessState: "Karnataka",
    businessStateCode: "29"
  };
  const bill = calculateGoldBill({...base, customerName:"Test Customer", customerAddress:"10 Test Street, Karnataka", deliveryAddress:"10 Test Street, Karnataka", gstEnabled: true, hsnCode: "7113", placeOfSupply: "Karnataka", placeOfSupplyCode: "29"}, profile);
  assert.equal(bill.gstMode, "intra");
  assert.equal(bill.gstCgst, 1382.88);
  assert.equal(bill.gstSgst, 1382.87);
  assert.equal(bill.gstIgst, 0);
  assert.equal(bill.gstAmount, 2765.75);
  assert.equal(bill.reverseCharge, false);
});

test("supplier GSTIN state prefix must match the registered state code", () => {
  const profile = {
    gstRegistered: true,
    gstin: "29ABCDE1234F1Z5",
    registeredBusinessName: "Sri Hash Jewellers",
    registeredAddress: "10 Test Street",
    businessState: "Karnataka",
    businessStateCode: "37"
  };
  assert.throws(() => calculateGoldBill({...base, gstEnabled: true, customerName:"Test Customer", hsnCode:"7113", placeOfSupply:"Karnataka", placeOfSupplyCode:"37"}, profile), /supplier GSTIN prefix must match/);
});
test("registered inter-state tax is shown as IGST", () => {
  const profile = {
    gstRegistered: true,
    gstin: "29ABCDE1234F1Z5",
    registeredBusinessName: "Sri Hash Jewellers",
    registeredAddress: "Bhimavaram, Andhra Pradesh",
    businessState: "Karnataka",
    businessStateCode: "29"
  };
  const bill = calculateGoldBill({...base, customerName:"Test Customer", customerAddress:"10 Test Street, Andhra Pradesh", deliveryAddress:"10 Test Street, Andhra Pradesh", gstEnabled: true, hsnCode: "7113", placeOfSupply: "Andhra Pradesh", placeOfSupplyCode: "37"}, profile);
  assert.equal(bill.gstMode, "inter");
  assert.equal(bill.gstCgst, 0);
  assert.equal(bill.gstSgst, 0);
  assert.equal(bill.gstIgst, 2765.75);
});

test("financial year follows India April-to-March cycle", () => {
  assert.equal(financialYearInfo(new Date("2026-03-31T18:29:59.000Z")).label, "25-26");
  assert.equal(financialYearInfo(new Date("2026-04-01T00:00:00.000Z")).label, "26-27");
});

test("customer bill requires a customer name and carries an explicit document kind", () => {
  assert.throws(() => calculateGoldBill({...base,documentKind:"customer_bill"}), /customer name/i);
  const bill=calculateGoldBill({...base,documentKind:"customer_bill",customerName:"Rama"});
  assert.equal(bill.documentKind,"customer_bill");
  assert.equal(bill.grandTotal,92191.69);
});

test("initial cash and UPI payments are separate from the bill total", () => {
  const bill=calculateGoldBill({
    ...base,documentKind:"customer_bill",customerName:"Test Customer",
    cashPaid:10000,upiPaid:2500,upiReference:"UPI-REF-123"
  });
  assert.equal(bill.grandTotal,92191.69);
  assert.equal(bill.totalPaid,12500);
  assert.equal(bill.balanceDue,79691.69);
  assert.equal(bill.paymentStatus,"partial");
  assert.equal(bill.upiReference,"UPI-REF-123");
});

test("payment amounts cannot exceed the calculated bill total", () => {
  assert.throws(() => calculateGoldBill({
    ...base,documentKind:"customer_bill",customerName:"Test Customer",
    cashPaid:100000
  }), /cannot exceed the bill total/i);
});

test("owner-defined bill fields are normalized and limited", () => {
  const bill=calculateGoldBill({
    ...base,documentKind:"customer_bill",customerName:"Test Customer",
    extraFields:[{label:"Exchange weight",value:"2.500 g"},{label:"Order note",value:"Deliver after confirmation"}]
  });
  assert.deepEqual(bill.extraFields,[
    {label:"Exchange weight",value:"2.500 g"},
    {label:"Order note",value:"Deliver after confirmation"}
  ]);
  assert.throws(()=>calculateGoldBill({
    ...base,documentKind:"customer_bill",customerName:"Test Customer",
    extraFields:Array.from({length:13},(_,i)=>({label:"Field "+i,value:"x"}))
  }), /no more than 12 additional fields/i);
});
