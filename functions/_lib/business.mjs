import { json, fail, readJson, nowIso, text, newId, normalisePhone, validPhone } from "./http.js";

const METALS = new Set(["gold","silver","diamond","platinum","palladium","other"]);
const PAYMENT_METHODS = new Set(["cash","upi","bank_transfer","card","other"]);
function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  error.code = "VALIDATION_ERROR";
  throw error;
}

function paise(value, label, allowZero = true) {
  const raw = String(value ?? (allowZero ? "0" : "")).trim();
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(raw)) invalid(label + " must be a valid amount with up to two decimal places.");
  const [whole, fraction = ""] = raw.split(".");
  const amount = Number(whole) * 100 + Number((fraction + "00").slice(0,2));
  if (!Number.isSafeInteger(amount) || amount < 0 || (!allowZero && amount === 0)) invalid(label + " is outside the allowed range.");
  return amount;
}
function mg(value, label) {
  const raw = String(value ?? "0").trim();
  if (!/^\d{1,7}(?:\.\d{1,3})?$/.test(raw)) invalid(label + " must be a non-negative weight with up to three decimal places.");
  const [whole, fraction = ""] = raw.split(".");
  const result = Number(whole) * 1000 + Number((fraction + "000").slice(0,3));
  if (!Number.isSafeInteger(result)) invalid(label + " is outside the allowed range.");
  return result;
}
function qty(value, label = "Quantity", max = 10000) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) invalid(label + " must be a whole number between 1 and " + max + ".");
  return number;
}
function money(value) { return Number(value || 0) / 100; }
function grams(value) { return Number(value || 0) / 1000; }
function indiaDate(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());}
function code(prefix) {
  return prefix + "-" + indiaDate().slice(2).replace(/-/g,"") + "-" + crypto.randomUUID().slice(0,6).toUpperCase();
}
async function rows(statement) {
  const result = await statement.all();
  return result.results || [];
}
function validateDate(value, label) {
  const date = text(value,10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z")) || new Date(date + "T00:00:00Z").toISOString().slice(0,10) !== date) {
    invalid(label + " must be a valid YYYY-MM-DD date.");
  }
  return date;
}
function audit(env, admin, action, entityType, entityId, details = {}) {
  return env.DB.prepare(
    "INSERT INTO business_audit_log(id,actor_admin_id,action,entity_type,entity_id,details_json,created_at) VALUES(?,?,?,?,?,?,?)"
  ).bind(newId("aud"), admin?.id || "", action, entityType, entityId, JSON.stringify(details), nowIso());
}
function conditionalAudit(env, admin, action, entityType, entityId, details = {}) {
  return env.DB.prepare(
    "INSERT INTO business_audit_log(id,actor_admin_id,action,entity_type,entity_id,details_json,created_at) SELECT ?,?,?,?,?,?,? WHERE changes()>0"
  ).bind(newId("aud"), admin?.id || "", action, entityType, entityId, JSON.stringify(details), nowIso());
}
function customerView(row) {
  return {id:row.id,customerCode:row.customer_code,name:row.full_name,phone:row.phone,email:row.email,address:row.address,notes:row.notes,dateOfBirth:row.date_of_birth,anniversaryDate:row.anniversary_date,loyaltyPoints:Number(row.loyalty_points||0),status:row.status,createdAt:row.created_at};
}
function supplierView(row) {
  return {id:row.id,supplierCode:row.supplier_code,name:row.name,phone:row.phone,email:row.email,gstin:row.gstin,address:row.address,notes:row.notes,status:row.status,createdAt:row.created_at};
}
function inventoryView(row) {
  return {id:row.id,sku:row.sku,name:row.name,category:row.category,metalType:row.metal_type,grossWeight:grams(row.gross_weight_mg),stoneWeight:grams(row.stone_weight_mg),netWeight:grams(row.net_weight_mg),purityPpt:Number(row.purity_ppt||0),huid:row.huid,barcode:row.barcode,unitCost:money(row.unit_cost_paise),unitSalePrice:money(row.unit_sale_price_paise),stockQuantity:Number(row.stock_quantity||0),reorderLevel:Number(row.reorder_level||0),status:row.status,updatedAt:row.updated_at};
}
function amountFields(row) {
  return {...row,subtotal:money(row.subtotal_paise),discount:money(row.discount_paise),tax:money(row.tax_paise),total:money(row.total_paise),paid:money(row.paid_paise),balance:money(Number(row.total_paise||0)-Number(row.paid_paise||0))};
}
async function createCustomerLedger(env, customerId, entryType, refType, refId, debit, credit, note) {
  if (!customerId || (!debit && !credit)) return null;
  return env.DB.prepare(
    "INSERT INTO business_customer_ledger(id,customer_id,entry_type,reference_type,reference_id,debit_paise,credit_paise,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)"
  ).bind(newId("clg"),customerId,entryType,refType,refId,debit,credit,text(note,300),nowIso());
}
function conditionalCustomerLedger(env, customerId, entryType, refType, refId, debit, credit, note) {
  if (!customerId || (!debit && !credit)) return null;
  return env.DB.prepare(
    "INSERT INTO business_customer_ledger(id,customer_id,entry_type,reference_type,reference_id,debit_paise,credit_paise,note,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE changes()>0"
  ).bind(newId("clg"),customerId,entryType,refType,refId,debit,credit,text(note,300),nowIso());
}
async function handleBusinessRequest({request,env,path,method,url,admin}) {
  if (!path.startsWith("admin/business/")) return null;

  if (path === "admin/business/overview" && method === "GET") {
    const today = indiaDate();
    const month = today.slice(0,7);
    const [salesToday,purchasesToday,salesMonth,customers,suppliers,inventory,expensesMonth,repairs,karigarJobs,stockByMetal,outstanding] = await Promise.all([
      env.DB.prepare("SELECT COALESCE(SUM(total_paise),0) AS n FROM business_sales WHERE status='issued' AND substr(sold_at,1,10)=?").bind(today).first(),
      env.DB.prepare("SELECT COALESCE(SUM(total_paise),0) AS n FROM business_purchases WHERE status='received' AND substr(purchased_at,1,10)=?").bind(today).first(),
      env.DB.prepare("SELECT COALESCE(SUM(total_paise),0) AS n FROM business_sales WHERE status='issued' AND substr(sold_at,1,7)=?").bind(month).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM business_customers WHERE status='active'").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM business_suppliers WHERE status='active'").first(),
      env.DB.prepare("SELECT COUNT(*) AS items,COALESCE(SUM(stock_quantity),0) AS pieces FROM inventory_items WHERE status='active'").first(),
      env.DB.prepare("SELECT COALESCE(SUM(amount_paise),0) AS n FROM business_expenses WHERE status='posted' AND substr(occurred_at,1,7)=?").bind(month).first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM business_repairs WHERE status IN ('received','in_progress','ready')").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM business_karigar_jobs WHERE status IN ('assigned','in_progress')").first(),
      rows(env.DB.prepare("SELECT metal_type,COALESCE(SUM(net_weight_mg*stock_quantity),0) AS total_mg,COALESCE(SUM(stock_quantity),0) AS pieces FROM inventory_items WHERE status='active' GROUP BY metal_type ORDER BY metal_type")),
      env.DB.prepare("SELECT COALESCE((SELECT SUM(total_paise-paid_paise) FROM business_sales WHERE status='issued' AND customer_id IS NULL),0)+COALESCE((SELECT SUM(balance) FROM (SELECT SUM(debit_paise-credit_paise) AS balance FROM business_customer_ledger GROUP BY customer_id) WHERE balance>0),0) AS n").first()
    ]);
    return json({
      period:{today,month},
      salesToday:money(salesToday?.n),purchasesToday:money(purchasesToday?.n),salesMonth:money(salesMonth?.n),
      activeCustomers:Number(customers?.n||0),activeSuppliers:Number(suppliers?.n||0),
      inventoryItems:Number(inventory?.items||0),stockPieces:Number(inventory?.pieces||0),
      expensesMonth:money(expensesMonth?.n),pendingRepairs:Number(repairs?.n||0),pendingKarigarJobs:Number(karigarJobs?.n||0),
      outstandingReceivables:money(outstanding?.n),
      stockByMetal:stockByMetal.map(row=>({metalType:row.metal_type,weightGrams:grams(row.total_mg),pieces:Number(row.pieces||0)}))
    });
  }

  if (path === "admin/business/customers" && method === "GET") {
    const search = text(url.searchParams.get("q"),80).toLowerCase();
    const status = text(url.searchParams.get("status"),12) || "active";
    const data = await rows(env.DB.prepare(
      "SELECT * FROM business_customers WHERE (?='all' OR status=?) AND (?='' OR lower(full_name || ' ' || phone || ' ' || customer_code) LIKE ?) ORDER BY updated_at DESC LIMIT 500"
    ).bind(status,status,search,"%" + search + "%"));
    return json({customers:data.map(customerView)});
  }
  if (path === "admin/business/customers" && method === "POST") {
    const input = await readJson(request,8_000);
    const name = text(input.name,120), phone = normalisePhone(text(input.phone,24));
    if (!name) return fail("Customer name is required.",400,"VALIDATION_ERROR");
    if (phone && !validPhone(phone)) return fail("Enter a valid customer phone number.",400,"VALIDATION_ERROR");
    const id=newId("cus"), customerCode=code("CUS"), now=nowIso();
    await env.DB.prepare(
      "INSERT INTO business_customers(id,customer_code,full_name,phone,phone_normalized,email,address,notes,date_of_birth,anniversary_date,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)"
    ).bind(id,customerCode,name,phone,phone.replace(/\D/g,""),text(input.email,120),text(input.address,500),text(input.notes,1000),text(input.dateOfBirth,10),text(input.anniversaryDate,10),now,now).run();
    await audit(env,admin,"customer.created","customer",id,{customerCode}).run();
    return json({ok:true,id,customerCode},201);
  }
  if (path.startsWith("admin/business/customers/") && method === "PUT") {
    const id=decodeURIComponent(path.split("/")[3]||""), input=await readJson(request,8_000);
    const name=text(input.name,120), phone=normalisePhone(text(input.phone,24));
    if(!name)return fail("Customer name is required.",400,"VALIDATION_ERROR");
    if(phone&&!validPhone(phone))return fail("Enter a valid customer phone number.",400,"VALIDATION_ERROR");
    const result=await env.DB.prepare(
      "UPDATE business_customers SET full_name=?,phone=?,phone_normalized=?,email=?,address=?,notes=?,date_of_birth=?,anniversary_date=?,updated_at=? WHERE id=? AND status='active'"
    ).bind(name,phone,phone.replace(/\D/g,""),text(input.email,120),text(input.address,500),text(input.notes,1000),text(input.dateOfBirth,10),text(input.anniversaryDate,10),nowIso(),id).run();
    if(!result.meta?.changes)return fail("Customer not found or archived.",404,"NOT_FOUND");
    await audit(env,admin,"customer.updated","customer",id).run();
    return json({ok:true});
  }
  if (path.startsWith("admin/business/customers/") && path.endsWith("/archive") && method === "POST") {
    const id=decodeURIComponent(path.split("/")[3]||"");
    const result=await env.DB.prepare("UPDATE business_customers SET status='archived',updated_at=? WHERE id=? AND status='active'").bind(nowIso(),id).run();
    if(!result.meta?.changes)return fail("Customer not found or already archived.",404,"NOT_FOUND");
    await audit(env,admin,"customer.archived","customer",id).run();
    return json({ok:true});
  }
  if (path.startsWith("admin/business/customers/") && path.endsWith("/ledger") && method === "GET") {
    const id=decodeURIComponent(path.split("/")[3]||"");
    const customer=await env.DB.prepare("SELECT id,customer_code,full_name,phone FROM business_customers WHERE id=?").bind(id).first();
    if(!customer)return fail("Customer not found.",404,"NOT_FOUND");
    const entries=await rows(env.DB.prepare("SELECT * FROM business_customer_ledger WHERE customer_id=? ORDER BY created_at DESC LIMIT 500").bind(id));
    const balance=entries.reduce((sum,row)=>sum+Number(row.debit_paise||0)-Number(row.credit_paise||0),0);
    return json({customer,entries:entries.map(row=>({...row,debit:money(row.debit_paise),credit:money(row.credit_paise)})),balance:money(balance)});
  }

  if (path === "admin/business/suppliers" && method === "GET") {
    const search=text(url.searchParams.get("q"),80).toLowerCase();
    const data=await rows(env.DB.prepare("SELECT * FROM business_suppliers WHERE status='active' AND (?='' OR lower(name || ' ' || phone || ' ' || supplier_code) LIKE ?) ORDER BY name COLLATE NOCASE LIMIT 500").bind(search,"%" + search + "%"));
    return json({suppliers:data.map(supplierView)});
  }
  if (path === "admin/business/suppliers" && method === "POST") {
    const input=await readJson(request,8_000),name=text(input.name,140),phone=normalisePhone(text(input.phone,24));
    if(!name)return fail("Supplier name is required.",400,"VALIDATION_ERROR");
    if(phone&&!validPhone(phone))return fail("Enter a valid supplier phone number.",400,"VALIDATION_ERROR");
    const id=newId("sup"),supplierCode=code("SUP"),now=nowIso();
    await env.DB.prepare("INSERT INTO business_suppliers(id,supplier_code,name,phone,phone_normalized,email,gstin,address,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,supplierCode,name,phone,phone.replace(/\D/g,""),text(input.email,120),text(input.gstin,20).toUpperCase(),text(input.address,500),text(input.notes,1000),now,now).run();
    await audit(env,admin,"supplier.created","supplier",id,{supplierCode}).run();
    return json({ok:true,id,supplierCode},201);
  }

  if (path === "admin/business/inventory" && method === "GET") {
    const search=text(url.searchParams.get("q"),80).toLowerCase(),metal=text(url.searchParams.get("metal"),20),low=url.searchParams.get("low")==="1";
    const data=await rows(env.DB.prepare(
      "SELECT * FROM inventory_items WHERE status='active' AND (?='' OR metal_type=?) AND (?=0 OR stock_quantity<=reorder_level) AND (?='' OR lower(name || ' ' || sku || ' ' || category || ' ' || huid) LIKE ?) ORDER BY updated_at DESC LIMIT 500"
    ).bind(metal,metal,low?1:0,search,"%" + search + "%"));
    return json({items:data.map(inventoryView)});
  }
  if (path === "admin/business/inventory" && method === "POST") {
    const input=await readJson(request,8_000),sku=text(input.sku,64).toUpperCase().replace(/[^A-Z0-9._-]/g,"");
    const name=text(input.name,140),category=text(input.category,80),metalType=text(input.metalType,20).toLowerCase();
    if(!sku||!name||!category)return fail("SKU, item name and category are required.",400,"VALIDATION_ERROR");
    if(!METALS.has(metalType))return fail("Choose a valid metal or product type.",400,"VALIDATION_ERROR");
    const gross=mg(input.grossWeight,"Gross weight"),stone=mg(input.stoneWeight,"Stone weight");
    if(stone>gross)return fail("Stone weight cannot exceed gross weight.",400,"VALIDATION_ERROR");
    const net=gross-stone,purity=Number(input.purityPpt||0),opening=Number(input.openingQuantity||0),reorder=Number(input.reorderLevel||0);
    if(!Number.isInteger(purity)||purity<0||purity>1000)return fail("Purity must be between 0 and 1000 parts per thousand.",400,"VALIDATION_ERROR");
    if(!Number.isInteger(opening)||opening<0||opening>10000||!Number.isInteger(reorder)||reorder<0||reorder>10000)return fail("Opening stock and reorder levels must be whole numbers from 0 to 10,000.",400,"VALIDATION_ERROR");
    const cost=paise(input.unitCost,"Unit cost"),salePrice=paise(input.unitSalePrice,"Unit sale price");
    const id=newId("itm"),now=nowIso();
    const statements=[
      env.DB.prepare("INSERT INTO inventory_items(id,sku,name,category,metal_type,gross_weight_mg,stone_weight_mg,net_weight_mg,purity_ppt,huid,barcode,unit_cost_paise,unit_sale_price_paise,stock_quantity,reorder_level,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id,sku,name,category,metalType,gross,stone,net,purity,text(input.huid,40).toUpperCase(),text(input.barcode,80),cost,salePrice,opening,reorder,now,now),
      ...(opening>0?[env.DB.prepare("INSERT INTO inventory_movements(id,item_id,movement_type,quantity_delta,net_weight_mg_delta,unit_cost_paise,reference_type,reference_id,note,actor_admin_id,created_at) VALUES(?,?,'opening_stock',?,?,?,?,?,?,?,?)")
        .bind(newId("mov"),id,opening,net*opening,cost,"inventory_item",id,"Opening stock recorded at item creation.",admin?.id||"",now)]:[]),
      audit(env,admin,"inventory.item_created","inventory_item",id,{sku,openingQuantity:opening})
    ];
    await env.DB.batch(statements);
    return json({ok:true,id,sku},201);
  }
  if(path.startsWith("admin/business/inventory/")&&path.endsWith("/movements")&&method==="GET"){
    const id=decodeURIComponent(path.split("/")[3]||"");
    const item=await env.DB.prepare("SELECT id,sku,name FROM inventory_items WHERE id=?").bind(id).first();
    if(!item)return fail("Inventory item not found.",404,"NOT_FOUND");
    const movements=await rows(env.DB.prepare("SELECT * FROM inventory_movements WHERE item_id=? ORDER BY created_at DESC LIMIT 300").bind(id));
    return json({item,movements:movements.map(row=>({...row,weightGrams:grams(row.net_weight_mg_delta)}))});
  }
  if (path.startsWith("admin/business/inventory/") && path.endsWith("/adjust") && method === "POST") {
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,4_000);
    const delta=Number(input.quantityDelta),reason=text(input.reason,300);
    if(!Number.isInteger(delta)||delta===0||Math.abs(delta)>10000)return fail("Enter a non-zero whole-number stock adjustment up to 10,000 pieces.",400,"VALIDATION_ERROR");
    if(!reason)return fail("An adjustment reason is required.",400,"VALIDATION_ERROR");
    const item=await env.DB.prepare("SELECT id,sku,net_weight_mg,unit_cost_paise FROM inventory_items WHERE id=? AND status='active'").bind(id).first();
    if(!item)return fail("Inventory item not found.",404,"NOT_FOUND");
    try {
      await env.DB.batch([
        env.DB.prepare("UPDATE inventory_items SET stock_quantity=stock_quantity+?,updated_at=? WHERE id=?").bind(delta,nowIso(),id),
        env.DB.prepare("INSERT INTO inventory_movements(id,item_id,movement_type,quantity_delta,net_weight_mg_delta,unit_cost_paise,reference_type,reference_id,note,actor_admin_id,created_at) VALUES(?,?,'adjustment',?,?,?,?,?,?,?,?)")
          .bind(newId("mov"),id,delta,Number(item.net_weight_mg)*delta,Number(item.unit_cost_paise||0),"manual_adjustment",id,reason,admin?.id||"",nowIso()),
        audit(env,admin,"inventory.adjusted","inventory_item",id,{sku:item.sku,quantityDelta:delta,reason})
      ]);
    } catch(error) {
      if(String(error?.message||error).includes("CHECK constraint"))return fail("This adjustment would make stock negative. Check the current quantity.",409,"INSUFFICIENT_STOCK");
      throw error;
    }
    return json({ok:true});
  }

  if (path === "admin/business/purchases" && method === "GET") {
    const data=await rows(env.DB.prepare("SELECT p.*,s.name AS supplier_name FROM business_purchases p LEFT JOIN business_suppliers s ON s.id=p.supplier_id ORDER BY p.created_at DESC LIMIT 300"));
    return json({purchases:data.map(row=>({...amountFields(row),supplierName:row.supplier_name||row.supplier_name_snapshot}))});
  }
  if (path === "admin/business/purchases" && method === "POST") {
    const input=await readJson(request,32_000),lines=Array.isArray(input.lines)?input.lines:[];
    if(!lines.length||lines.length>30)return fail("Add between 1 and 30 purchase line items.",400,"VALIDATION_ERROR");
    const supplierId=text(input.supplierId,80);
    let supplierName=text(input.supplierName,140);
    if(supplierId){const supplier=await env.DB.prepare("SELECT id,name FROM business_suppliers WHERE id=? AND status='active'").bind(supplierId).first();if(!supplier)return fail("Select an active supplier.",400,"VALIDATION_ERROR");supplierName=supplier.name;}
    const seen=new Set(),prepared=[];
    let subtotal=0;
    for(const line of lines){
      const sku=text(line.sku,64).toUpperCase().replace(/[^A-Z0-9._-]/g,""),name=text(line.name,140),category=text(line.category,80),metal=text(line.metalType,20).toLowerCase();
      if(!sku||!name||!category||!METALS.has(metal))return fail("Every purchase line needs a SKU, name, category and valid metal type.",400,"VALIDATION_ERROR");
      if(seen.has(sku))return fail("A purchase cannot contain the same SKU more than once.",400,"DUPLICATE_SKU");
      seen.add(sku);
      const quantity=qty(line.quantity,"Purchase quantity"),gross=mg(line.grossWeight,"Gross weight"),stone=mg(line.stoneWeight,"Stone weight");
      if(stone>gross)return fail("Stone weight cannot exceed gross weight.",400,"VALIDATION_ERROR");
      const purity=Number(line.purityPpt||0);if(!Number.isInteger(purity)||purity<0||purity>1000)return fail("Purity must be between 0 and 1000 parts per thousand.",400,"VALIDATION_ERROR");
      const unitCost=paise(line.unitCost,"Unit cost",false),lineTotal=unitCost*quantity;
      if(!Number.isSafeInteger(lineTotal))return fail("Purchase line total is too large.",400,"VALIDATION_ERROR");
      const existing=await env.DB.prepare("SELECT id,metal_type,net_weight_mg,purity_ppt FROM inventory_items WHERE sku=?").bind(sku).first();
      if(existing&&(existing.metal_type!==metal||Number(existing.net_weight_mg)!==gross-stone||Number(existing.purity_ppt)!==purity))return fail("SKU "+sku+" already exists with different metal, net weight or purity. Use a new SKU for a different item.",409,"SKU_MISMATCH");
      prepared.push({sku,name,category,metal,quantity,gross,stone,net:gross-stone,purity,huid:text(line.huid,40).toUpperCase(),barcode:text(line.barcode,80),unitCost,lineTotal,itemId:existing?.id||newId("itm")});
      subtotal+=lineTotal;
    }
    const discount=paise(input.discount,"Discount"),tax=paise(input.tax,"Tax");
    if(discount>subtotal)return fail("Discount cannot exceed the purchase subtotal.",400,"VALIDATION_ERROR");
    const total=subtotal-discount+tax,paid=paise(input.paid,"Initial payment");
    if(paid>total)return fail("Initial supplier payment cannot exceed the purchase total.",400,"VALIDATION_ERROR");
    const id=newId("pur"),purchaseNumber=code("PUR"),now=nowIso(),purchasedAt=input.purchasedAt?validateDate(input.purchasedAt,"Purchase date")+"T12:00:00.000Z":indiaDate()+"T12:00:00.000Z";
    const statements=[env.DB.prepare("INSERT INTO business_purchases(id,purchase_number,supplier_id,supplier_name_snapshot,supplier_invoice_number,status,subtotal_paise,discount_paise,tax_paise,total_paise,paid_paise,notes,purchased_at,received_at,created_by,created_at,updated_at) VALUES(?,?,?,?,?,'received',?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,purchaseNumber,supplierId||null,supplierName,text(input.supplierInvoiceNumber,100),subtotal,discount,tax,total,paid,text(input.notes,1000),purchasedAt,now,admin?.id||"",now,now)];
    for(const line of prepared){
      statements.push(env.DB.prepare("INSERT INTO inventory_items(id,sku,name,category,metal_type,gross_weight_mg,stone_weight_mg,net_weight_mg,purity_ppt,huid,barcode,unit_cost_paise,stock_quantity,reorder_level,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,0,?,?) ON CONFLICT(sku) DO NOTHING")
        .bind(line.itemId,line.sku,line.name,line.category,line.metal,line.gross,line.stone,line.net,line.purity,line.huid,line.barcode,line.unitCost,now,now));
      statements.push(env.DB.prepare("UPDATE inventory_items SET stock_quantity=stock_quantity+?,unit_cost_paise=?,updated_at=? WHERE sku=?")
        .bind(line.quantity,line.unitCost,now,line.sku));
      statements.push(env.DB.prepare("INSERT INTO business_purchase_lines(id,purchase_id,item_id,sku_snapshot,item_name_snapshot,category_snapshot,metal_type_snapshot,quantity,gross_weight_mg,stone_weight_mg,net_weight_mg,purity_ppt,unit_cost_paise,line_total_paise,created_at) SELECT ?,?,id,?,?,?,?,?,?,?,?,?,?,?,? FROM inventory_items WHERE sku=?")
        .bind(newId("pln"),id,line.sku,line.name,line.category,line.metal,line.quantity,line.gross,line.stone,line.net,line.purity,line.unitCost,line.lineTotal,now,line.sku));
      statements.push(env.DB.prepare("INSERT INTO inventory_movements(id,item_id,movement_type,quantity_delta,net_weight_mg_delta,unit_cost_paise,reference_type,reference_id,note,actor_admin_id,created_at) SELECT ?,id,'purchase_in',?,?,?,?,?,?,?,? FROM inventory_items WHERE sku=?")
        .bind(newId("mov"),line.quantity,line.net*line.quantity,line.unitCost,"purchase",id,"Purchase received: "+purchaseNumber,admin?.id||"",now,line.sku));
    }
    if(paid>0){const supplierMethod=text(input.paymentMethod,20)||"cash";if(!PAYMENT_METHODS.has(supplierMethod))return fail("Choose a valid supplier payment method.",400,"VALIDATION_ERROR");statements.push(env.DB.prepare("INSERT INTO business_supplier_payments(id,purchase_id,supplier_id,method,amount_paise,reference,note,paid_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .bind(newId("spm"),id,supplierId||null,supplierMethod,paid,text(input.paymentReference,100),text(input.paymentNote,300),now,now));}
    statements.push(audit(env,admin,"purchase.received","purchase",id,{purchaseNumber,totalPaise:total,lines:prepared.length}));
    try{await env.DB.batch(statements);}catch(error){if(String(error?.message||error).includes("CHECK constraint"))return fail("The purchase could not be received because a stock constraint failed. Check the SKU and quantity details.",409,"PURCHASE_CONFLICT");throw error;}
    return json({ok:true,id,purchaseNumber,total:money(total)},201);
  }

  if(path.startsWith("admin/business/purchases/")&&path.endsWith("/payments")&&method==="POST"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,4_000);
    const amount=paise(input.amount,"Payment amount",false),methodName=text(input.method,20)||"cash";
    if(!PAYMENT_METHODS.has(methodName))return fail("Choose a valid payment method.",400,"VALIDATION_ERROR");
    const purchase=await env.DB.prepare("SELECT id,supplier_id,purchase_number,total_paise,paid_paise,status FROM business_purchases WHERE id=?").bind(id).first();
    if(!purchase)return fail("Purchase not found.",404,"NOT_FOUND");
    if(purchase.status!=="received")return fail("Payments cannot be added to a void purchase.",409,"PURCHASE_VOID");
    if(amount>Number(purchase.total_paise)-Number(purchase.paid_paise))return fail("Payment cannot exceed the outstanding supplier balance.",400,"OVERPAYMENT");
    const now=nowIso(),paymentId=newId("spm");
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE business_purchases SET paid_paise=paid_paise+?,updated_at=? WHERE id=? AND status='received' AND ?<=total_paise-paid_paise").bind(amount,now,id,amount),
      env.DB.prepare("INSERT INTO business_supplier_payments(id,purchase_id,supplier_id,method,amount_paise,reference,note,paid_at,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE changes()>0").bind(paymentId,id,purchase.supplier_id,methodName,amount,text(input.reference,100),text(input.note,300),now,now),
      audit(env,admin,"purchase.payment_recorded","purchase",id,{paymentId,amountPaise:amount,method:methodName})
    ]);
    if(!results?.[0]?.meta?.changes)return fail("Payment was not recorded. The outstanding balance may have changed; refresh and retry.",409,"OVERPAYMENT");
    return json({ok:true,paymentId,balance:money(Number(purchase.total_paise)-Number(purchase.paid_paise)-amount)});
  }

  if (path === "admin/business/sales" && method === "GET") {
    const data=await rows(env.DB.prepare("SELECT * FROM business_sales ORDER BY created_at DESC LIMIT 300"));
    return json({sales:data.map(amountFields)});
  }
  if (path === "admin/business/sales" && method === "POST") {
    const input=await readJson(request,24_000),lines=Array.isArray(input.lines)?input.lines:[];
    if(!lines.length||lines.length>20)return fail("Add between 1 and 20 sale line items.",400,"VALIDATION_ERROR");
    const customerId=text(input.customerId,80);
    let customerName=text(input.customerName,120),customerPhone=text(input.customerPhone,24);
    if(customerId){const customer=await env.DB.prepare("SELECT id,full_name,phone FROM business_customers WHERE id=? AND status='active'").bind(customerId).first();if(!customer)return fail("Select an active customer.",400,"VALIDATION_ERROR");customerName=customer.full_name;customerPhone=customer.phone;}
    const prepared=[];let subtotal=0;
    for(const line of lines){
      const itemId=text(line.itemId,80),quantity=qty(line.quantity,"Sale quantity",1000),unitPrice=paise(line.unitPrice,"Unit sale price",false);
      const item=await env.DB.prepare("SELECT id,sku,name,metal_type,net_weight_mg,stock_quantity FROM inventory_items WHERE id=? AND status='active'").bind(itemId).first();
      if(!item)return fail("One of the selected inventory items is unavailable.",409,"ITEM_UNAVAILABLE");
      if(Number(item.stock_quantity)<quantity)return fail("Insufficient stock for "+item.sku+". Available quantity: "+item.stock_quantity+".",409,"INSUFFICIENT_STOCK");
      const lineTotal=unitPrice*quantity;if(!Number.isSafeInteger(lineTotal))return fail("Sale line total is too large.",400,"VALIDATION_ERROR");
      prepared.push({item,quantity,unitPrice,lineTotal});subtotal+=lineTotal;
    }
    const discount=paise(input.discount,"Discount");if(discount>subtotal)return fail("Discount cannot exceed the sale subtotal.",400,"VALIDATION_ERROR");
    const taxRate=Number(input.taxRateBps||0);if(!Number.isInteger(taxRate)||taxRate<0||taxRate>2800)return fail("Tax rate must be between 0 and 28 percent.",400,"VALIDATION_ERROR");
    const tax=Math.round((subtotal-discount)*taxRate/10000),total=subtotal-discount+tax,paid=paise(input.paid,"Initial payment");
    if(paid>total)return fail("Initial payment cannot exceed the invoice total.",400,"VALIDATION_ERROR");
    const method=text(input.paymentMethod,20)||"cash";if(!PAYMENT_METHODS.has(method))return fail("Choose a valid payment method.",400,"VALIDATION_ERROR");
    const id=newId("sal"),invoiceNumber=code("SHJ"),now=nowIso(),soldAt=input.soldAt?validateDate(input.soldAt,"Sale date")+"T12:00:00.000Z":indiaDate()+"T12:00:00.000Z";
    const statements=[env.DB.prepare("INSERT INTO business_sales(id,invoice_number,customer_id,customer_name_snapshot,customer_phone_snapshot,status,subtotal_paise,discount_paise,tax_rate_bps,tax_paise,total_paise,paid_paise,notes,sold_at,created_by,created_at,updated_at) VALUES(?,?,?,?,?,'issued',?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,invoiceNumber,customerId||null,customerName,customerPhone,subtotal,discount,taxRate,tax,total,paid,text(input.notes,1000),soldAt,admin?.id||"",now,now)];
    for(const line of prepared){
      statements.push(env.DB.prepare("INSERT INTO business_sale_lines(id,sale_id,item_id,sku_snapshot,item_name_snapshot,metal_type_snapshot,quantity,net_weight_mg,unit_price_paise,line_total_paise,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
        .bind(newId("sln"),id,line.item.id,line.item.sku,line.item.name,line.item.metal_type,line.quantity,Number(line.item.net_weight_mg),line.unitPrice,line.lineTotal,now));
      statements.push(env.DB.prepare("UPDATE inventory_items SET stock_quantity=stock_quantity-?,updated_at=? WHERE id=?")
        .bind(line.quantity,now,line.item.id));
      statements.push(env.DB.prepare("INSERT INTO inventory_movements(id,item_id,movement_type,quantity_delta,net_weight_mg_delta,unit_cost_paise,reference_type,reference_id,note,actor_admin_id,created_at) VALUES(?,?,'sale_out',?,?,?,?,?,?,?,?)")
        .bind(newId("mov"),line.item.id,-line.quantity,-Number(line.item.net_weight_mg)*line.quantity,0,"sale",id,"Sold on invoice "+invoiceNumber,admin?.id||"",now));
    }
    if(paid>0)statements.push(env.DB.prepare("INSERT INTO business_sale_payments(id,sale_id,method,amount_paise,reference,note,received_at,created_at) VALUES(?,?,?,?,?,?,?,?)")
      .bind(newId("pay"),id,method,paid,text(input.paymentReference,100),text(input.paymentNote,300),now,now));
    if(customerId){
      statements.push(await createCustomerLedger(env,customerId,"sale","sale",id,total,0,"Invoice "+invoiceNumber));
      if(paid>0)statements.push(await createCustomerLedger(env,customerId,"payment","sale",id,0,paid,"Initial payment for "+invoiceNumber));
    }
    statements.push(audit(env,admin,"sale.created","sale",id,{invoiceNumber,totalPaise:total,lineCount:prepared.length}));
    try{await env.DB.batch(statements);}catch(error){if(String(error?.message||error).includes("CHECK constraint"))return fail("Sale not completed. Stock may have changed; refresh the inventory and try again.",409,"INSUFFICIENT_STOCK");throw error;}
    return json({ok:true,id,invoiceNumber,subtotal:money(subtotal),discount:money(discount),tax:money(tax),total:money(total),paid:money(paid),balance:money(total-paid)},201);
  }
  if(path.startsWith("admin/business/sales/")&&path.endsWith("/payments")&&method==="POST"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,4_000);
    const amount=paise(input.amount,"Payment amount",false),methodName=text(input.method,20)||"cash";
    if(!PAYMENT_METHODS.has(methodName))return fail("Choose a valid payment method.",400,"VALIDATION_ERROR");
    const sale=await env.DB.prepare("SELECT id,customer_id,invoice_number,total_paise,paid_paise,status FROM business_sales WHERE id=?").bind(id).first();
    if(!sale)return fail("Sale not found.",404,"NOT_FOUND");
    if(sale.status!=="issued")return fail("Payments cannot be added to a void sale.",409,"SALE_VOID");
    if(amount>Number(sale.total_paise)-Number(sale.paid_paise))return fail("Payment cannot exceed the outstanding invoice balance.",400,"OVERPAYMENT");
    const now=nowIso(),paymentId=newId("pay");
    const statements=[
      env.DB.prepare("UPDATE business_sales SET paid_paise=paid_paise+?,updated_at=? WHERE id=? AND status='issued' AND ?<=total_paise-paid_paise").bind(amount,now,id,amount),
      env.DB.prepare("INSERT INTO business_sale_payments(id,sale_id,method,amount_paise,reference,note,received_at,created_at) SELECT ?,?,?,?,?,?,?,? WHERE changes()>0").bind(paymentId,id,methodName,amount,text(input.reference,100),text(input.note,300),now,now),
    ];
    if(sale.customer_id)statements.push(conditionalCustomerLedger(env,sale.customer_id,"payment","sale",id,0,amount,"Payment against "+sale.invoice_number));
    statements.push(audit(env,admin,"sale.payment_received","sale",id,{paymentId,amountPaise:amount,method:methodName}));
    const results=await env.DB.batch(statements);
    if(!results?.[0]?.meta?.changes)return fail("Payment was not recorded. The outstanding balance may have changed; refresh and retry.",409,"OVERPAYMENT");
    return json({ok:true,paymentId,balance:money(Number(sale.total_paise)-Number(sale.paid_paise)-amount)});
  }

  if (path === "admin/business/expenses" && method === "GET") {
    const data=await rows(env.DB.prepare("SELECT * FROM business_expenses ORDER BY occurred_at DESC,created_at DESC LIMIT 500"));
    return json({expenses:data.map(row=>({...row,amount:money(row.amount_paise)}))});
  }
  if (path === "admin/business/expenses" && method === "POST") {
    const input=await readJson(request,8_000),category=text(input.category,80),description=text(input.description,300),amount=paise(input.amount,"Expense amount",false),methodName=text(input.paymentMethod,20)||"cash";
    if(!category||!description)return fail("Expense category and description are required.",400,"VALIDATION_ERROR");
    if(!PAYMENT_METHODS.has(methodName))return fail("Choose a valid payment method.",400,"VALIDATION_ERROR");
    const id=newId("exp"),expenseNumber=code("EXP"),now=nowIso(),occurredAt=input.date?validateDate(input.date,"Expense date")+"T12:00:00.000Z":indiaDate()+"T12:00:00.000Z";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_expenses(id,expense_number,category,description,amount_paise,payment_method,reference,status,occurred_at,created_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'posted',?,?,?,?)")
        .bind(id,expenseNumber,category,description,amount,methodName,text(input.reference,100),occurredAt,admin?.id||"",now,now),
      audit(env,admin,"expense.created","expense",id,{expenseNumber,amountPaise:amount,category})
    ]);
    return json({ok:true,id,expenseNumber},201);
  }
  if(path.startsWith("admin/business/expenses/")&&path.endsWith("/void")&&method==="POST"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,2_000),reason=text(input.reason,300);
    if(!reason)return fail("A reason is required to void an expense.",400,"VALIDATION_ERROR");
    const result=await env.DB.prepare("UPDATE business_expenses SET status='void',updated_at=? WHERE id=? AND status='posted'").bind(nowIso(),id).run();
    if(!result.meta?.changes)return fail("Expense not found or already void.",404,"NOT_FOUND");
    await audit(env,admin,"expense.voided","expense",id,{reason}).run();
    return json({ok:true});
  }


  if(path==="admin/business/metal-stock"&&method==="GET"){
    const accounts=await rows(env.DB.prepare("SELECT * FROM business_metal_accounts WHERE status='active' ORDER BY metal_type,purity_ppt DESC,label"));
    return json({accounts:accounts.map(row=>({...row,onHandGrams:grams(row.on_hand_mg)}))});
  }
  if(path==="admin/business/metal-stock"&&method==="POST"){
    const input=await readJson(request,6_000),metal=text(input.metalType,20).toLowerCase(),purity=Number(input.purityPpt),label=text(input.label,100);
    if(!["gold","silver","platinum","palladium"].includes(metal))return fail("Choose gold, silver, platinum or palladium.",400,"VALIDATION_ERROR");
    if(!Number.isInteger(purity)||purity<1||purity>1000)return fail("Purity must be between 1 and 1000 ppt.",400,"VALIDATION_ERROR");
    const opening=mg(input.openingWeight,"Opening weight"),id=newId("mta"),now=nowIso();
    const statements=[env.DB.prepare("INSERT INTO business_metal_accounts(id,metal_type,purity_ppt,label,on_hand_mg,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(id,metal,purity,label,opening,now,now)];
    if(opening>0)statements.push(env.DB.prepare("INSERT INTO business_metal_movements(id,account_id,movement_type,weight_mg_delta,reference_type,reference_id,note,actor_admin_id,created_at) VALUES(?,?,'opening',?,'metal_account',?,?,?,?)").bind(newId("mtm"),id,opening,id,text(input.note,300),admin?.id||"",now));
    statements.push(audit(env,admin,"metal_stock.account_created","metal_account",id,{metalType:metal,purityPpt:purity,openingWeightMg:opening}));
    await env.DB.batch(statements);
    return json({ok:true,id,onHandGrams:grams(opening)},201);
  }
  if(path.startsWith("admin/business/metal-stock/")&&path.endsWith("/adjust")&&method==="POST"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,4_000),weight=mg(input.weight,"Adjustment weight"),direction=text(input.direction,8),reason=text(input.reason,300);
    if(weight<=0||!["in","out"].includes(direction)||!reason)return fail("Enter a positive adjustment weight, direction and reason.",400,"VALIDATION_ERROR");
    const delta=direction==="in"?weight:-weight,kind=direction==="in"?"adjustment_in":"adjustment_out",now=nowIso();
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE business_metal_accounts SET on_hand_mg=on_hand_mg+?,updated_at=? WHERE id=? AND status='active' AND on_hand_mg+?>=0").bind(delta,now,id,delta),
      env.DB.prepare("INSERT INTO business_metal_movements(id,account_id,movement_type,weight_mg_delta,reference_type,reference_id,note,actor_admin_id,created_at) SELECT ?,?, ?,?,'manual_adjustment',?,?,?,? WHERE changes()>0")
        .bind(newId("mtm"),id,kind,delta,id,reason,admin?.id||"",now),
      conditionalAudit(env,admin,"metal_stock.adjusted","metal_account",id,{direction,weightMg:weight,reason})
    ]);
    if(!results?.[0]?.meta?.changes)return fail("Metal stock account not found or balance would become negative.",409,"INSUFFICIENT_METAL_STOCK");
    return json({ok:true});
  }
  if(path==="admin/business/metal-stock/movements"&&method==="GET"){
    const accountId=text(url.searchParams.get("accountId"),80);
    const data=await rows(env.DB.prepare("SELECT m.*,a.metal_type,a.purity_ppt,a.label FROM business_metal_movements m JOIN business_metal_accounts a ON a.id=m.account_id WHERE (?='' OR m.account_id=?) ORDER BY m.created_at DESC LIMIT 500").bind(accountId,accountId));
    return json({movements:data.map(row=>({...row,weightGrams:grams(row.weight_mg_delta)}))});
  }

  if(path==="admin/business/karigars"&&method==="GET"){
    const data=await rows(env.DB.prepare("SELECT * FROM business_karigars ORDER BY status DESC,name COLLATE NOCASE LIMIT 300"));
    return json({karigars:data});
  }
  if(path==="admin/business/karigars"&&method==="POST"){
    const input=await readJson(request,6_000),name=text(input.name,140),phone=normalisePhone(text(input.phone,24));
    if(!name)return fail("Karigar name is required.",400,"VALIDATION_ERROR");
    if(phone&&!validPhone(phone))return fail("Enter a valid karigar phone number.",400,"VALIDATION_ERROR");
    const id=newId("kar"),now=nowIso();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_karigars(id,name,phone,skill,status,created_at,updated_at) VALUES(?,?,?,?, 'active',?,?)").bind(id,name,phone,text(input.skill,140),now,now),
      audit(env,admin,"karigar.created","karigar",id,{name})
    ]);
    return json({ok:true,id},201);
  }
  if(path==="admin/business/karigar-jobs"&&method==="GET"){
    const data=await rows(env.DB.prepare("SELECT j.*,k.name AS karigar_name,a.metal_type,a.purity_ppt,a.label AS metal_account_label FROM business_karigar_jobs j JOIN business_karigars k ON k.id=j.karigar_id LEFT JOIN business_metal_accounts a ON a.id=j.metal_account_id ORDER BY j.created_at DESC LIMIT 300"));
    return json({jobs:data.map(row=>({...row,metalIssuedGrams:grams(row.metal_issued_mg),metalReturnedGrams:grams(row.metal_returned_mg),wastageGrams:grams(row.wastage_mg),makingCharge:money(row.making_charge_paise)}))});
  }
  if(path==="admin/business/karigar-jobs"&&method==="POST"){
    const input=await readJson(request,8_000),karigarId=text(input.karigarId,80),accountId=text(input.metalAccountId,80),description=text(input.description,500),issued=mg(input.metalIssuedWeight,"Metal issue weight"),making=paise(input.makingCharge,"Making charge");
    if(!karigarId||!accountId||!description||issued<=0)return fail("Select a karigar and metal account, enter a description and issue weight.",400,"VALIDATION_ERROR");
    const karigar=await env.DB.prepare("SELECT id FROM business_karigars WHERE id=? AND status='active'").bind(karigarId).first();
    const account=await env.DB.prepare("SELECT id,on_hand_mg FROM business_metal_accounts WHERE id=? AND status='active'").bind(accountId).first();
    if(!karigar||!account)return fail("Select an active karigar and metal stock account.",400,"VALIDATION_ERROR");
    if(Number(account.on_hand_mg)<issued)return fail("Insufficient fine-metal balance. Refresh the metal stock register.",409,"INSUFFICIENT_METAL_STOCK");
    const id=newId("job"),jobNumber=code("JOB"),now=nowIso(),due=input.dueDate?validateDate(input.dueDate,"Due date"):"";
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE business_metal_accounts SET on_hand_mg=on_hand_mg-?,updated_at=? WHERE id=? AND status='active' AND on_hand_mg>=?").bind(issued,now,accountId,issued),
      env.DB.prepare("INSERT INTO business_karigar_jobs(id,job_number,karigar_id,metal_account_id,description,status,metal_issued_mg,metal_returned_mg,wastage_mg,making_charge_paise,due_date,notes,created_at,updated_at) SELECT ?,?,?,?,?,'assigned',?,0,0,?,?,?, ?,? WHERE changes()>0")
        .bind(id,jobNumber,karigarId,accountId,description,issued,making,due,text(input.notes,800),now,now),
      env.DB.prepare("INSERT INTO business_metal_movements(id,account_id,movement_type,weight_mg_delta,reference_type,reference_id,note,actor_admin_id,created_at) SELECT ?,?,'karigar_issue',?,'karigar_job',?,?,?,? WHERE EXISTS(SELECT 1 FROM business_karigar_jobs WHERE id=?)")
        .bind(newId("mtm"),accountId,-issued,id,"Issued to karigar job "+jobNumber,admin?.id||"",now,id),
      conditionalAudit(env,admin,"karigar_job.created","karigar_job",id,{jobNumber,issuedMg:issued})
    ]);
    if(!results?.[0]?.meta?.changes)return fail("Metal stock changed before the issue could be saved. Refresh and retry.",409,"INSUFFICIENT_METAL_STOCK");
    if(!results?.[1]?.meta?.changes)return fail("Job was not created because the metal-stock issue could not be committed.",409,"JOB_NOT_CREATED");
    return json({ok:true,id,jobNumber},201);
  }
  if(path.startsWith("admin/business/karigar-jobs/")&&path.endsWith("/return")&&method==="POST"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,4_000),returned=mg(input.returnedWeight,"Returned metal weight"),wastage=mg(input.wastageWeight,"Wastage weight"),status=text(input.status,20)||"in_progress";
    if(!["in_progress","returned","completed"].includes(status))return fail("Choose in progress, returned or completed.",400,"VALIDATION_ERROR");
    const job=await env.DB.prepare("SELECT id,job_number,metal_account_id,metal_issued_mg,metal_returned_mg,wastage_mg,status FROM business_karigar_jobs WHERE id=?").bind(id).first();
    if(!job)return fail("Karigar job not found.",404,"NOT_FOUND");
    if(!job.metal_account_id)return fail("This job has no linked metal stock account.",409,"METAL_ACCOUNT_MISSING");
    const totalReturned=Number(job.metal_returned_mg)+returned;
    const totalWastage=Number(job.wastage_mg||0)+wastage;
    if(returned<=0)return fail("Enter a returned metal weight greater than zero.",400,"VALIDATION_ERROR");
    if(totalReturned+totalWastage>Number(job.metal_issued_mg))return fail("Returned weight plus recorded wastage cannot exceed the issued weight.",400,"INVALID_METAL_RECONCILIATION");
    if(status==="completed"&&totalReturned+totalWastage!==Number(job.metal_issued_mg))return fail("To complete the job, cumulative returned weight plus cumulative wastage must equal issued weight.",400,"METAL_RECONCILIATION_REQUIRED");
    const now=nowIso();
    const reconciliationOperator=status==="completed"?"=":"<=";
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE business_karigar_jobs SET metal_returned_mg=metal_returned_mg+?,wastage_mg=wastage_mg+?,status=?,updated_at=? WHERE id=? AND status IN ('assigned','in_progress','returned') AND metal_returned_mg+?+wastage_mg+?"+reconciliationOperator+"metal_issued_mg").bind(returned,wastage,status,now,id,returned,wastage),
      env.DB.prepare("UPDATE business_metal_accounts SET on_hand_mg=on_hand_mg+?,updated_at=? WHERE id=? AND changes()>0").bind(returned,now,job.metal_account_id),
      env.DB.prepare("INSERT INTO business_metal_movements(id,account_id,movement_type,weight_mg_delta,reference_type,reference_id,note,actor_admin_id,created_at) SELECT ?,?,'karigar_return',?,'karigar_job',?,?,?,? WHERE changes()>0").bind(newId("mtm"),job.metal_account_id,returned,id,"Returned from job "+job.job_number,admin?.id||"",now),
      conditionalAudit(env,admin,"karigar_job.metal_returned","karigar_job",id,{returnedMg:returned,wastageMg:totalWastage,status})
    ]);
    if(!results?.[0]?.meta?.changes)return fail("Return was not saved. Check job status and remaining issued weight.",409,"INVALID_METAL_RETURN");
    return json({ok:true});
  }

  if(path==="admin/business/repairs"&&method==="GET"){
    const data=await rows(env.DB.prepare("SELECT * FROM business_repairs ORDER BY created_at DESC LIMIT 300"));
    return json({repairs:data.map(row=>({...row,receivedWeightGrams:grams(row.received_weight_mg),repairCharge:money(row.repair_charge_paise)}))});
  }
  if(path==="admin/business/repairs"&&method==="POST"){
    const input=await readJson(request,8_000),customerId=text(input.customerId,80),customerName=text(input.customerName,120),customerPhone=normalisePhone(text(input.customerPhone,24)),description=text(input.itemDescription,500),received=mg(input.receivedWeight,"Received weight"),charge=paise(input.repairCharge,"Repair charge");
    let name=customerName,phone=customerPhone;
    if(customerId){const customer=await env.DB.prepare("SELECT id,full_name,phone FROM business_customers WHERE id=? AND status='active'").bind(customerId).first();if(!customer)return fail("Select an active customer.",400,"VALIDATION_ERROR");name=customer.full_name;phone=customer.phone;}
    if(!name||!validPhone(phone)||!description)return fail("Customer name, valid mobile number and jewellery description are required.",400,"VALIDATION_ERROR");
    const id=newId("rep"),repairNumber=code("REP"),now=nowIso(),due=input.expectedDeliveryDate?validateDate(input.expectedDeliveryDate,"Expected delivery date"):"";
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_repairs(id,repair_number,customer_id,customer_name_snapshot,customer_phone_snapshot,item_description,received_weight_mg,repair_charge_paise,status,expected_delivery_date,delivery_confirmed_at,notes,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,'received',?,?,?,?,?)")
        .bind(id,repairNumber,customerId||null,name,phone,description,received,charge,due,"",text(input.notes,800),now,now),
      audit(env,admin,"repair.created","repair",id,{repairNumber,receivedWeightMg:received})
    ]);
    return json({ok:true,id,repairNumber},201);
  }
  if(path.startsWith("admin/business/repairs/")&&method==="PATCH"){
    const id=decodeURIComponent(path.split("/")[3]||""),input=await readJson(request,3_000),status=text(input.status,20),allowed=["received","in_progress","ready","delivered","cancelled"];
    if(!allowed.includes(status))return fail("Choose a valid repair status.",400,"VALIDATION_ERROR");
    const now=nowIso(),deliveredAt=status==="delivered"?now:"";
    const result=await env.DB.prepare("UPDATE business_repairs SET status=?,delivery_confirmed_at=?,updated_at=? WHERE id=? AND status<>'delivered'").bind(status,deliveredAt,now,id).run();
    if(!result.meta?.changes)return fail("Repair not found or already delivered.",404,"NOT_FOUND");
    await audit(env,admin,"repair.status_changed","repair",id,{status,note:text(input.note,300)}).run();
    return json({ok:true});
  }

  if(path==="admin/business/exchanges"&&method==="GET"){
    const data=await rows(env.DB.prepare("SELECT e.*,c.customer_code,a.label AS metal_account_label FROM business_exchanges e JOIN business_customers c ON c.id=e.customer_id JOIN business_metal_accounts a ON a.id=e.metal_account_id ORDER BY e.created_at DESC LIMIT 300"));
    return json({exchanges:data.map(row=>({...row,grossWeightGrams:grams(row.gross_weight_mg),stoneWeightGrams:grams(row.stone_weight_mg),netWeightGrams:grams(row.net_weight_mg),fineWeightGrams:grams(row.fine_weight_mg),ratePerGram:money(row.rate_per_gram_paise),grossValue:money(row.gross_value_paise),deductions:money(row.deductions_paise),finalValue:money(row.final_value_paise)}))});
  }
  if(path==="admin/business/exchanges"&&method==="POST"){
    const input=await readJson(request,8_000),customerId=text(input.customerId,80),accountId=text(input.metalAccountId,80),metal=text(input.metalType,20).toLowerCase(),description=text(input.itemDescription,400);
    const gross=mg(input.grossWeight,"Gross weight"),stone=mg(input.stoneWeight,"Stone weight"),purity=Number(input.purityPpt);
    if(!customerId||!accountId||!description)return fail("Select a customer and matching fine-metal account, and describe the old-gold item.",400,"VALIDATION_ERROR");
    if(stone>gross||gross<=0)return fail("Gross weight must be greater than zero and stone weight cannot exceed it.",400,"VALIDATION_ERROR");
    if(!Number.isInteger(purity)||purity<1||purity>1000)return fail("Purity must be between 1 and 1000 ppt.",400,"VALIDATION_ERROR");
    if(!["gold","silver","platinum","palladium"].includes(metal))return fail("Choose a supported metal type.",400,"VALIDATION_ERROR");
    const approved=input.customerApproved===true||input.customerApproved==="true"||input.customerApproved==="on";
    if(!approved)return fail("Customer approval is required before recording an exchange.",400,"CUSTOMER_APPROVAL_REQUIRED");
    const customer=await env.DB.prepare("SELECT id,customer_code,full_name,phone FROM business_customers WHERE id=? AND status='active'").bind(customerId).first();
    const account=await env.DB.prepare("SELECT id,metal_type,purity_ppt FROM business_metal_accounts WHERE id=? AND status='active'").bind(accountId).first();
    if(!customer)return fail("Select an active customer.",400,"VALIDATION_ERROR");
    if(!account||account.metal_type!==metal||Number(account.purity_ppt)!==purity)return fail("Metal stock account must match the exchange metal and purity exactly.",400,"METAL_ACCOUNT_MISMATCH");
    const net=gross-stone,fine=Math.round(net*purity/1000),rate=paise(input.ratePerGram,"Rate per gram",false);
    const grossValue=Math.round(fine*rate/1000),deductions=paise(input.deductions,"Deductions");
    if(deductions>grossValue)return fail("Deductions cannot exceed the calculated exchange value.",400,"VALIDATION_ERROR");
    const finalValue=grossValue-deductions;
    if(finalValue<=0)return fail("Final exchange value must be greater than zero.",400,"VALIDATION_ERROR");
    const id=newId("exg"),exchangeNumber=code("EXG"),now=nowIso();
    const results=await env.DB.batch([
      env.DB.prepare("UPDATE business_metal_accounts SET on_hand_mg=on_hand_mg+?,updated_at=? WHERE id=? AND status='active' AND metal_type=? AND purity_ppt=?").bind(net,now,accountId,metal,purity),
      env.DB.prepare("INSERT INTO business_exchanges(id,exchange_number,customer_id,metal_account_id,customer_name_snapshot,customer_phone_snapshot,item_description,metal_type,gross_weight_mg,stone_weight_mg,net_weight_mg,purity_ppt,fine_weight_mg,rate_per_gram_paise,gross_value_paise,deductions_paise,final_value_paise,customer_approved,status,notes,created_by,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'recorded',?,?,?,? WHERE changes()>0")
        .bind(id,exchangeNumber,customerId,accountId,customer.full_name,customer.phone,description,metal,gross,stone,net,purity,fine,rate,grossValue,deductions,finalValue,text(input.notes,800),admin?.id||"",now,now),
      env.DB.prepare("INSERT INTO business_metal_movements(id,account_id,movement_type,weight_mg_delta,reference_type,reference_id,note,actor_admin_id,created_at) SELECT ?,?,'exchange_in',?,'exchange',?,?,?,? WHERE EXISTS(SELECT 1 FROM business_exchanges WHERE id=?)")
        .bind(newId("mtm"),accountId,net,id,"Old-gold exchange "+exchangeNumber,admin?.id||"",now,id),
      env.DB.prepare("INSERT INTO business_customer_ledger(id,customer_id,entry_type,reference_type,reference_id,debit_paise,credit_paise,note,created_at) SELECT ?,?,'old_gold_exchange','exchange',?,0,?,?,? WHERE EXISTS(SELECT 1 FROM business_exchanges WHERE id=?)")
        .bind(newId("clg"),customerId,id,finalValue,"Old-gold exchange "+exchangeNumber,now,id),
      env.DB.prepare("INSERT INTO business_audit_log(id,actor_admin_id,action,entity_type,entity_id,details_json,created_at) SELECT ?,?,'exchange.recorded','exchange',?,?,? WHERE EXISTS(SELECT 1 FROM business_exchanges WHERE id=?)")
        .bind(newId("aud"),admin?.id||"",id,JSON.stringify({exchangeNumber,metalType:metal,purityPpt:purity,netWeightMg:net,fineWeightMg:fine,finalValuePaise:finalValue}),now,id)
    ]);
    if(!results?.[0]?.meta?.changes)return fail("Matching metal stock account changed or is unavailable.",409,"METAL_ACCOUNT_MISMATCH");
    if(!results?.[1]?.meta?.changes)return fail("Exchange could not be recorded.",409,"EXCHANGE_NOT_RECORDED");
    return json({ok:true,id,exchangeNumber,netWeightGrams:grams(net),fineWeightGrams:grams(fine),grossValue:money(grossValue),deductions:money(deductions),finalValue:money(finalValue)},201);
  }

  if(path==="admin/business/accounts"&&method==="GET"){
    const openings=await rows(env.DB.prepare("SELECT * FROM business_account_openings ORDER BY payment_method"));
    const methods=["cash","upi","bank_transfer","card","other"];
    const accounts=await Promise.all(methods.map(async method=>{
      const opening=openings.find(row=>row.payment_method===method);
      const start=opening?.effective_from||"0000-01-01",end=indiaDate();
      const [received,supplierPaid,expenses]=await Promise.all([
        env.DB.prepare("SELECT COALESCE(SUM(amount_paise),0) AS n FROM business_sale_payments WHERE method=? AND date(received_at,'+5 hours','+30 minutes') BETWEEN ? AND ?").bind(method,start,end).first(),
        env.DB.prepare("SELECT COALESCE(SUM(amount_paise),0) AS n FROM business_supplier_payments WHERE method=? AND date(paid_at,'+5 hours','+30 minutes') BETWEEN ? AND ?").bind(method,start,end).first(),
        env.DB.prepare("SELECT COALESCE(SUM(amount_paise),0) AS n FROM business_expenses WHERE payment_method=? AND status='posted' AND date(occurred_at,'+5 hours','+30 minutes') BETWEEN ? AND ?").bind(method,start,end).first()
      ]);
      const openingPaise=Number(opening?.opening_balance_paise||0),inflow=Number(received?.n||0),outflow=Number(supplierPaid?.n||0)+Number(expenses?.n||0);
      return {method,accountLabel:opening?.account_label||"",openingConfigured:Boolean(opening),effectiveFrom:opening?.effective_from||"",openingBalance:money(openingPaise),receipts:money(inflow),supplierPayments:money(Number(supplierPaid?.n||0)),expenses:money(Number(expenses?.n||0)),closingBalance:money(openingPaise+inflow-outflow)};
    }));
    const [receivables,customerCredits,payables]=await Promise.all([
      env.DB.prepare("SELECT COALESCE((SELECT SUM(total_paise-paid_paise) FROM business_sales WHERE status='issued' AND customer_id IS NULL),0)+COALESCE((SELECT SUM(balance) FROM (SELECT SUM(debit_paise-credit_paise) AS balance FROM business_customer_ledger GROUP BY customer_id) WHERE balance>0),0) AS n").first(),
      env.DB.prepare("SELECT COALESCE(SUM(-balance),0) AS n FROM (SELECT SUM(debit_paise-credit_paise) AS balance FROM business_customer_ledger GROUP BY customer_id) WHERE balance<0").first(),
      env.DB.prepare("SELECT COALESCE(SUM(total_paise-paid_paise),0) AS n FROM business_purchases WHERE status='received'").first()
    ]);
    return json({accounts,outstandingReceivables:money(receivables?.n),customerAdvanceCredits:money(customerCredits?.n),outstandingPayables:money(payables?.n)});
  }
  if(path==="admin/business/accounts/opening"&&method==="POST"){
    const input=await readJson(request,4_000),method=text(input.method,20),label=text(input.accountLabel,100),opening=paise(input.openingBalance,"Opening balance"),effective=validateDate(input.effectiveFrom||indiaDate(),"Effective date");
    if(!PAYMENT_METHODS.has(method))return fail("Choose a valid payment account method.",400,"VALIDATION_ERROR");
    const id=newId("opn"),now=nowIso();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO business_account_openings(id,payment_method,account_label,opening_balance_paise,effective_from,notes,updated_by,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(payment_method) DO UPDATE SET account_label=excluded.account_label,opening_balance_paise=excluded.opening_balance_paise,effective_from=excluded.effective_from,notes=excluded.notes,updated_by=excluded.updated_by,updated_at=excluded.updated_at")
        .bind(id,method,label,opening,effective,text(input.notes,500),admin?.id||"",now,now),
      audit(env,admin,"account.opening_balance_set","payment_account",method,{openingBalancePaise:opening,effectiveFrom:effective,label})
    ]);
    return json({ok:true});
  }

  if(path==="admin/business/reports"&&method==="GET"){
    const today=indiaDate(),defaultFrom=today.slice(0,7)+"-01";
    const from=validateDate(url.searchParams.get("from")||defaultFrom,"Start date");
    const to=validateDate(url.searchParams.get("to")||today,"End date");
    if(from>to)return fail("Start date must be on or before the end date.",400,"VALIDATION_ERROR");
    const [sales,purchases,expenses,exchanges,metalMovements,stock]=await Promise.all([
      rows(env.DB.prepare("SELECT substr(sold_at,1,10) AS day,COUNT(*) AS count,COALESCE(SUM(total_paise),0) AS total,COALESCE(SUM(paid_paise),0) AS paid FROM business_sales WHERE status='issued' AND substr(sold_at,1,10) BETWEEN ? AND ? GROUP BY substr(sold_at,1,10) ORDER BY day DESC").bind(from,to)),
      rows(env.DB.prepare("SELECT substr(purchased_at,1,10) AS day,COUNT(*) AS count,COALESCE(SUM(total_paise),0) AS total,COALESCE(SUM(paid_paise),0) AS paid FROM business_purchases WHERE status='received' AND substr(purchased_at,1,10) BETWEEN ? AND ? GROUP BY substr(purchased_at,1,10) ORDER BY day DESC").bind(from,to)),
      rows(env.DB.prepare("SELECT substr(occurred_at,1,10) AS day,COUNT(*) AS count,COALESCE(SUM(amount_paise),0) AS total FROM business_expenses WHERE status='posted' AND substr(occurred_at,1,10) BETWEEN ? AND ? GROUP BY substr(occurred_at,1,10) ORDER BY day DESC").bind(from,to)),
      rows(env.DB.prepare("SELECT date(created_at,'+5 hours','+30 minutes') AS day,COUNT(*) AS count,COALESCE(SUM(final_value_paise),0) AS total,COALESCE(SUM(net_weight_mg),0) AS net_weight_mg FROM business_exchanges WHERE status='recorded' AND date(created_at,'+5 hours','+30 minutes') BETWEEN ? AND ? GROUP BY date(created_at,'+5 hours','+30 minutes') ORDER BY day DESC").bind(from,to)),
      rows(env.DB.prepare("SELECT a.metal_type,a.purity_ppt,COALESCE(SUM(m.weight_mg_delta),0) AS delta_mg FROM business_metal_movements m JOIN business_metal_accounts a ON a.id=m.account_id WHERE date(m.created_at,'+5 hours','+30 minutes') BETWEEN ? AND ? GROUP BY a.metal_type,a.purity_ppt ORDER BY a.metal_type,a.purity_ppt DESC").bind(from,to)),
      rows(env.DB.prepare("SELECT metal_type,COALESCE(SUM(net_weight_mg*stock_quantity),0) AS total_mg,COALESCE(SUM(stock_quantity),0) AS pieces FROM inventory_items WHERE status='active' GROUP BY metal_type ORDER BY metal_type"))
    ]);
    const sum=items=>items.reduce((value,row)=>value+Number(row.total||0),0);
    return json({
      from,to,
      sales:{total:money(sum(sales)),paid:money(sales.reduce((v,r)=>v+Number(r.paid||0),0)),count:sales.reduce((v,r)=>v+Number(r.count||0),0),byDay:sales.map(r=>({...r,total:money(r.total),paid:money(r.paid)}))},
      purchases:{total:money(sum(purchases)),paid:money(purchases.reduce((v,r)=>v+Number(r.paid||0),0)),count:purchases.reduce((v,r)=>v+Number(r.count||0),0),byDay:purchases.map(r=>({...r,total:money(r.total),paid:money(r.paid)}))},
      expenses:{total:money(sum(expenses)),count:expenses.reduce((v,r)=>v+Number(r.count||0),0),byDay:expenses.map(r=>({...r,total:money(r.total)}))},
      exchanges:{total:money(sum(exchanges)),count:exchanges.reduce((v,r)=>v+Number(r.count||0),0),netWeightGrams:grams(exchanges.reduce((v,r)=>v+Number(r.net_weight_mg||0),0)),byDay:exchanges.map(r=>({...r,total:money(r.total),netWeightGrams:grams(r.net_weight_mg)}))},
      metalMovements:metalMovements.map(r=>({...r,weightGrams:grams(r.delta_mg)})),
      currentStock:stock.map(r=>({...r,weightGrams:grams(r.total_mg)}))
    });
  }

  if(path==="admin/business/audit"&&method==="GET"){
    const data=await rows(env.DB.prepare("SELECT id,actor_admin_id,action,entity_type,entity_id,details_json,created_at FROM business_audit_log ORDER BY created_at DESC LIMIT 200"));
    return json({entries:data.map(row=>({...row,details:(()=>{try{return JSON.parse(row.details_json||"{}")}catch{return {}}})()}))});
  }

  return null;
}

export { handleBusinessRequest };
