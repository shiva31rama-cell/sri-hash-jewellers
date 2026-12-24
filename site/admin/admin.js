async function prepareMediaUpload(files) {
  const data = new FormData();
  for (let index = 0; index < files.length; index++) {
    const source = files[index];
    let uploadFile = source;
    let thumbnail = null;
    if (["image/jpeg","image/png","image/avif"].includes(source.type) && typeof createImageBitmap === "function") {
      let bitmap = null;
      try {
        bitmap = await createImageBitmap(source);
        const maxDimension = 2560;
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const optimizedCanvas = document.createElement("canvas");
        optimizedCanvas.width = width;
        optimizedCanvas.height = height;
        optimizedCanvas.getContext("2d").drawImage(bitmap, 0, 0, width, height);
        const optimizedBlob = await new Promise(resolve => optimizedCanvas.toBlob(resolve, "image/webp", 0.82));
        const baseName = source.name.replace(/\.[^.]+$/, "") || "image";
        if (optimizedBlob && optimizedBlob.size > 0 && optimizedBlob.size < source.size) {
          uploadFile = new File([optimizedBlob], baseName + ".webp", {type:"image/webp",lastModified:source.lastModified});
        }
        const thumbScale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height));
        const thumbCanvas = document.createElement("canvas");
        thumbCanvas.width = Math.max(1, Math.round(bitmap.width * thumbScale));
        thumbCanvas.height = Math.max(1, Math.round(bitmap.height * thumbScale));
        thumbCanvas.getContext("2d").drawImage(bitmap, 0, 0, thumbCanvas.width, thumbCanvas.height);
        const thumbBlob = await new Promise(resolve => thumbCanvas.toBlob(resolve, "image/webp", 0.76));
        if (thumbBlob && thumbBlob.size > 0 && thumbBlob.size <= 512 * 1024) {
          thumbnail = new File([thumbBlob], baseName + ".thumb.webp", {type:"image/webp",lastModified:source.lastModified});
        }
      } catch {
        // Keep the original when the browser cannot decode/encode this image.
      } finally {
        bitmap?.close?.();
      }
    }
    data.append("files", uploadFile, uploadFile.name);
    if (thumbnail) {
      data.append("thumbnailIndexes", String(index));
      data.append("thumbnails", thumbnail, thumbnail.name);
    }
  }
  return data;
}
window.SriHashPrepareMediaUpload = prepareMediaUpload;

const root = document.querySelector("#admin-root");
const toast = document.querySelector("#admin-toast");
const state = { page: "dashboard", admin: null, profile: null, products: [], services: [], locations: [], media: [], mediaTrash: [], mediaUsage: null, gallery: [], customOrders: [], marketRates: [], marketRefresh: null, dashboard: null, analytics: null, reviews: [] };
const NAV = [
  ["dashboard","Overview","grid"],["products","Catalogue","gem"],["gallery","Gallery","image"],
  ["services","Services","sparkles"],["locations","Locations","map-pin"],["custom-orders","Custom orders & stories","star"],
  ["market-rates","Market rates","chart"],["gold","Metal calculator","calculator"],["bills","Bill creation","file-text"],
  ["reviews","Google reviews","star"],["media","Media library","folder"],["analytics","Reports","chart"],["settings","Business profile","settings"]
];
const MOBILE_PRIMARY=["dashboard","products","gold","bills"];
const MOBILE_MORE=["gallery","services","locations","custom-orders","market-rates","reviews","media","analytics","settings"];
function adminPageFromHash() {
  const requested = location.hash.startsWith("#/") ? location.hash.slice(2) : "";
  return NAV.some(item => item[0] === requested) ? requested : "dashboard";
}
const $ = (sel, scope = root) => scope.querySelector(sel);
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[ch]);
const moneyDate = value => value ? new Date(value).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}) : "—";
const nice = value => String(value || "").replace(/_/g," ").replace(/\b\w/g, char => char.toUpperCase());
const iconSvg=name=>`<svg class="ui-icon" aria-hidden="true" focusable="false"><use href="/assets/icons.svg#icon-${name}"></use></svg>`;
async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body instanceof FormData ? {} : { "content-type": "application/json" }), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "Request failed.");
  return payload;
}
function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => toast.classList.remove("show"), 3000);
}
function statusMessage(element, message, success = false) {
  element.textContent = message;
  element.className = `auth-status ${success ? "success" : ""}`.trim();
}
function renderAuth(mode = "login", message = "") {
  root.innerHTML = `
    <div class="auth-wrap">
      <section class="auth-brand-panel">
        <a class="auth-brand" href="/"><span><strong>SRI HASH</strong><small>JEWELLERS</small></span></a>
        <div class="auth-pitch"><span class="auth-eyebrow">OWNER WORKSPACE</span><h1>One place to manage<br><em>your business.</em></h1><p>Manage your jewellery catalogue, business information, photographs, gold calculations and customer bills.</p></div>
        <div class="auth-bottom">PRIVATE ACCESS · SRI HASH JEWELLERS</div>
      </section>
      <section class="auth-panel">
        <span class="auth-eyebrow">${mode === "setup" ? "FIRST-TIME CONFIGURATION" : "SECURE OWNER ACCESS"}</span>
        <h2>${mode === "setup" ? "Create the owner account" : "Welcome back."}</h2>
        <p>${mode === "setup" ? "Create the first admin account once. The setup token is a Cloudflare secret—not your website password." : "Sign in to manage your business website."}</p>
        <form class="auth-form" id="auth-form">
          ${mode === "setup" ? '<label class="auth-field"><span>One-time setup token</span><input name="setupToken" type="password" required autocomplete="off"></label>' : ""}
          <label class="auth-field"><span>Admin email</span><input name="email" type="email" required autocomplete="username" maxlength="120" placeholder="owner@example.com"></label>
          <label class="auth-field"><span>Password</span><input name="password" type="password" required autocomplete="${mode === "setup" ? "new-password" : "current-password"}" minlength="${mode === "setup" ? "12" : "1"}" maxlength="128" placeholder="${mode === "setup" ? "At least 12 characters" : "Your password"}"></label>
          <button class="primary-btn" type="submit">${mode === "setup" ? "Create owner account" : "Sign in to owner portal"}</button>
          <div class="auth-status" id="auth-status" role="status">${esc(message)}</div>
        </form>
        <button class="link-btn" id="auth-switch" type="button">${mode === "setup" ? "Already created an owner account? Sign in" : "First time here? Set up the owner account"}</button>
        <div class="auth-hint">Keep this portal private. Do not share your admin password or setup token. The first-time setup route locks automatically after the first admin account is created.</div>
      </section>
    </div>`;
  $("#auth-switch").addEventListener("click", () => renderAuth(mode === "setup" ? "login" : "setup"));
  $("#auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget, button = $("button[type=submit]", form), status = $("#auth-status");
    const data = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    button.textContent = mode === "setup" ? "Creating account…" : "Signing in…";
    try {
      await api(mode === "setup" ? "admin/setup" : "admin/login", { method: "POST", body: JSON.stringify(data) });
      await enterApp();
    } catch (error) {
      statusMessage(status, error.message);
      button.disabled = false;
      button.textContent = mode === "setup" ? "Create owner account" : "Sign in to owner portal";
    }
  });
}
function shell() {
  const navGroups = [
    ["OVERVIEW",["dashboard"]],
    ["STOREFRONT",["products","gallery","services","locations","custom-orders"]],
    ["BILLING",["market-rates","gold","bills"]],
    ["BUSINESS & INSIGHTS",["reviews","media","analytics","settings"]]
  ];
  const links = navGroups.map(([heading,ids]) => `<div class="nav-group"><span class="nav-group-title">${heading}</span>${ids.map(id=>{const item=NAV.find(row=>row[0]===id);return item?`<button type="button" data-page="${id}" class="${state.page===id?"active":""}"><span class="nav-icon">${iconSvg(item[2])}</span><span>${item[1]}</span></button>`:"";}).join("")}</div>`).join("");
  const mobilePrimary=MOBILE_PRIMARY.map(id=>{const item=NAV.find(row=>row[0]===id);return `<button type="button" data-page="${id}" class="${state.page===id?"active":""}">${iconSvg(item[2])}<span>${item[1]}</span></button>`;}).join("");
  const mobileMore=MOBILE_MORE.map(id=>{const item=NAV.find(row=>row[0]===id);return `<button type="button" data-page="${id}">${iconSvg(item[2])}<span>${item[1]}</span></button>`;}).join("");
  const moreIsActive=MOBILE_MORE.includes(state.page);
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="side-brand" href="/"><img class="side-brand-logo" src="${state.profile?.brandLogoMediaId ? `/api/media/${encodeURIComponent(state.profile.brandLogoMediaId)}` : ""}" alt="" ${state.profile?.brandLogoMediaId ? "" : "hidden"}><span><strong>SRI HASH</strong><small>OWNER WORKSPACE</small></span></a>
        <div class="side-caption">BUSINESS MANAGEMENT</div>
        <nav class="side-nav" aria-label="Owner navigation">${links}</nav>
        <div class="side-bottom"><a href="/" target="_blank" rel="noopener">↗ View customer website</a><button id="logout-button" type="button">Sign out of owner portal</button></div>
      </aside>
      <main class="admin-main">
        <header class="topbar"><div class="topbar-title"><small>OWNER WORKSPACE / SRI HASH</small><strong id="current-page-title">${NAV.find(item => item[0] === state.page)?.[1] || "Overview"}</strong></div><div class="topbar-right"><button class="theme-toggle" id="admin-theme-toggle" type="button" aria-label="Toggle colour theme">◐ <span>Theme</span></button><div class="owner-pill"><span class="owner-avatar" aria-hidden="true">O</span><span>${esc(state.admin?.email || "Owner")}</span></div><button class="topbar-logout" id="topbar-logout" type="button" aria-label="Sign out of owner portal">Sign out</button></div></header>
        <div class="content" id="page-content"><div class="blank-state">Loading your business workspace…</div></div>
      </main>
    </div>
    <nav class="mobile-admin-nav" aria-label="Owner workspace navigation">${mobilePrimary}<button type="button" id="mobile-more-toggle" class="${moreIsActive?"active":""}" aria-expanded="false" aria-controls="mobile-more-panel">${iconSvg("more")}<span>More</span></button></nav>
    <section class="mobile-more-backdrop" id="mobile-more-panel" hidden><div class="mobile-more-sheet" role="dialog" aria-label="More owner workspace sections">
      <div class="mobile-more-head"><strong>More tools</strong><button type="button" class="mobile-more-close" id="mobile-more-close">Close</button></div>
      <div class="mobile-more-grid">${mobileMore}</div>
      <div class="mobile-more-footer"><a href="/" target="_blank" rel="noopener">View customer website ↗</a><button type="button" id="mobile-logout">Sign out</button></div>
    </div></section>`;
  root.querySelectorAll("[data-page]").forEach(button=>button.addEventListener("click",()=>{
    navigate(button.dataset.page);
    const panel=$("#mobile-more-panel"),toggle=$("#mobile-more-toggle");
    if(panel)panel.hidden=true;
    if(toggle)toggle.setAttribute("aria-expanded","false");
  }));
  const mobileMoreToggle=$("#mobile-more-toggle");
  mobileMoreToggle?.addEventListener("click",()=>{
    const panel=$("#mobile-more-panel");panel.hidden=!panel.hidden;
    mobileMoreToggle.setAttribute("aria-expanded",String(!panel.hidden));
  });
  $("#mobile-more-close")?.addEventListener("click",()=>{
    $("#mobile-more-panel").hidden=true;mobileMoreToggle?.setAttribute("aria-expanded","false");
  });
  $("#mobile-logout")?.addEventListener("click",logout);
  $("#logout-button")?.addEventListener("click", logout);
  $("#topbar-logout")?.addEventListener("click", logout);
  const themeButton=$("#admin-theme-toggle");
  const applyTheme=theme=>{document.documentElement.dataset.theme=theme;localStorage.setItem("sri-hash-admin-theme",theme);};
  applyTheme(localStorage.getItem("sri-hash-admin-theme")||"light");
  themeButton?.addEventListener("click",()=>applyTheme(document.documentElement.dataset.theme==="dark"?"light":"dark"));
}
async function loadData() {
  const [dashboard, profile, products, services, locations] = await Promise.all([
    api("admin/dashboard"),api("admin/settings"),api("admin/products"),api("admin/services"),api("admin/locations")
  ]);
  state.dashboard = dashboard;
  state.profile = profile.profile;
  state.products = products.products;
  state.services = services.services;
  state.locations = locations.locations;
}
async function enterApp() {
  try {
    const session = await api("admin/session");
    state.admin = session.admin;
    await loadData();
    shell();
    renderPage();
  } catch {
    renderAuth();
  }
}
function navigate(page, options = {}) {
  state.page = NAV.some(item => item[0] === page) ? page : "dashboard";
  const nextHash = "#/" + state.page;
  if (options.updateUrl !== false && location.hash !== nextHash) history.pushState({ adminPage: state.page }, "", nextHash);
  shell();
  renderPage();
  window.scrollTo(0, 0);
}
function pageHeader(label, title, description, action = "") {
  return `<div class="page-head"><div><div class="eyebrow">${esc(label)}</div><h1>${esc(title)}</h1><p>${esc(description || "")}</p></div>${action}</div>`;
}
function renderDashboard() {
  const stats=state.dashboard?.stats||{},events=state.dashboard?.eventTotals||[];
  const maxEvent=Math.max(...events.map(item=>Number(item.total)),1);
  const eventRows=events.map(item=>`<div class="bar-row"><span>${nice(item.event_type)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,Math.round(Number(item.total)/maxEvent*100))}%"></div></div><strong>${item.total}</strong></div>`).join("");
  return `
    ${pageHeader("BUSINESS AT A GLANCE","Good to see you.","Manage the public jewellery showcase, business information and private billing workspace.")}
    <div class="stat-grid">
      <article class="stat-card"><div class="stat-label">Website views · 30 days</div><div class="stat-value">${Number(stats.pageViews30d||0).toLocaleString("en-IN")}</div><div class="stat-foot">Opt-in page views</div></article>
      <article class="stat-card"><div class="stat-label">Opt-in browser sessions · 30 days</div><div class="stat-value">${Number(stats.uniqueVisitors30d||0).toLocaleString("en-IN")}</div><div class="stat-foot">Session IDs, not people</div></article>
      <article class="stat-card"><div class="stat-label">Published designs</div><div class="stat-value">${Number(stats.publishedProducts||0).toLocaleString("en-IN")}</div><div class="stat-foot">Customer-facing catalogue</div></article>
      <article class="stat-card"><div class="stat-label">Saved bills</div><div class="stat-value">${Number(stats.totalBills||0).toLocaleString("en-IN")}</div><div class="stat-foot">Private estimates and customer bills</div></article>
      <article class="stat-card"><div class="stat-label">Customers with completed custom work</div><div class="stat-value">${Number(stats.completedCustomCustomers||0).toLocaleString("en-IN")}</div><div class="stat-foot">Distinct customer phone records</div></article>
      <article class="stat-card"><div class="stat-label">Completed custom orders</div><div class="stat-value">${Number(stats.completedCustomOrders||0).toLocaleString("en-IN")}</div><div class="stat-foot">Recorded in the owner workspace</div></article>
      <article class="stat-card"><div class="stat-label">Featured customer stories</div><div class="stat-value">${Number(stats.featuredCustomerStories||0).toLocaleString("en-IN")}</div><div class="stat-foot">Published with customer permission</div></article>
    </div>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-head"><h2>Owner workspace</h2><small>Quick access</small></div><div class="panel-body"><div class="item-list">
        <div class="list-item"><div><div class="item-title">Jewellery catalogue</div><div class="item-meta">Add, edit, publish or hide designs.</div></div><button class="action-btn" data-open-page="products">Manage</button></div>
        <div class="list-item"><div><div class="item-title">Media library</div><div class="item-meta">Manage photographs and business assets.</div></div><button class="action-btn" data-open-page="media">Open</button></div>
        <div class="list-item"><div><div class="item-title">Live metal rates</div><div class="item-meta">Refresh spot references and set business rates.</div></div><button class="action-btn" data-open-page="market-rates">Manage</button></div>
        <div class="list-item"><div><div class="item-title">Custom orders & customer stories</div><div class="item-meta">Track customer design work and publish approved photos/videos.</div></div><button class="action-btn" data-open-page="custom-orders">Manage</button></div>
        <div class="list-item"><div><div class="item-title">Gold calculator</div><div class="item-meta">Estimate metal value without creating a bill.</div></div><button class="action-btn" data-open-page="gold">Calculate</button></div>
        <div class="list-item"><div><div class="item-title">Customer bill creation</div><div class="item-meta">Record customer, item, photos and payments.</div></div><button class="action-btn" data-open-page="bills">Create bill</button></div>
      </div></div></section>
      <section class="panel"><div class="panel-head"><h2>Website activity</h2><small>Last 30 days</small></div><div class="panel-body"><div class="bar-list">${eventRows||'<p class="subtle">Activity will appear as customers browse the website.</p>'}</div><p class="subtle" style="margin:18px 0 0">Analytics are opt-in. Session totals are not verified people.</p></div></section>
    </div>`;
}
function renderProducts() {
  return `
    ${pageHeader("CATALOGUE MANAGEMENT","Jewellery catalogue","Add, edit, publish or hide designs. Product photos are uploaded to your private media bucket.")}
    <section class="panel editor-panel"><h2 id="product-editor-title">Add a design</h2><form id="product-form" class="form-grid">
      <input type="hidden" name="id">
      <label class="field"><span>Design name *</span><input name="name" required maxlength="120" placeholder="e.g. Temple necklace set"></label>
      <label class="field"><span>Category *</span><input name="category" required maxlength="60" placeholder="e.g. Necklaces"></label>
      <label class="field span-two"><span>Description</span><textarea name="description" maxlength="800" placeholder="Describe this reference design…"></textarea></label>
      <label class="field"><span>Product photo</span><select name="imageId" id="product-image"><option value="">No photo selected</option></select><small class="field-help">Upload photos in Media library first.</small></label>
      <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
      <label class="checkline span-two"><input name="published" type="checkbox" checked> Visible on the customer website</label>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save design</button><button class="secondary-btn" id="reset-product" type="button">Clear form</button></div>
    </form></section>
    <section class="panel"><div class="panel-head"><h2>All designs</h2><small>${state.products.length} records</small></div><div class="panel-body"><div class="item-list">${state.products.map(item => `
      <div class="list-item"><div class="item-main">${item.imageUrl ? `<img class="item-thumb" src="${esc(item.imageUrl)}" alt="">` : '<div class="item-thumb">SH</div>'}<div><div class="item-title">${esc(item.name)}</div><div class="item-meta">${esc(item.category)} · ${item.published?"Published":"Hidden"}</div></div></div><div class="item-actions"><button class="action-btn" data-edit-product="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-product="${esc(item.id)}">Delete</button></div></div>`).join("") || '<div class="blank-state">No designs yet.</div>'}</div></div></section>`;
}
async function refreshMedia() {
  const result = await api("admin/media");
  state.media = result.media || [];
  const select = $("#product-image");
  if (select) {
    const selected = select.value;
    select.innerHTML = '<option value="">No photo selected</option>' + state.media.filter(m => m.content_type.startsWith("image/") && m.visibility === "public").map(m => `<option value="${esc(m.id)}">${esc(m.file_name)}</option>`).join("");
    if (selected) select.value = selected;
  }
}
function bindProductForm() {
  const form = $("#product-form");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    values.published = form.elements.published.checked;
    values.sortOrder = Number(values.sortOrder || 0);
    try {
      if (values.id) await api(`admin/products/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});
      else await api("admin/products",{method:"POST",body:JSON.stringify(values)});
      await loadData(); await refreshMedia(); navigate("products"); notify("Catalogue saved.");
    } catch(error){ notify(error.message); }
  });
  $("#reset-product").addEventListener("click", () => { form.reset(); form.elements.id.value=""; $("#product-editor-title").textContent="Add a design"; });
  root.querySelectorAll("[data-edit-product]").forEach(button => button.addEventListener("click", () => {
    const item = state.products.find(row => row.id === button.dataset.editProduct);
    if (!item) return;
    form.elements.id.value=item.id;form.elements.name.value=item.name;form.elements.category.value=item.category;
    form.elements.description.value=item.description;form.elements.sortOrder.value=item.sortOrder;
    form.elements.published.checked=item.published;form.elements.imageId.value=item.imageId || "";
    $("#product-editor-title").textContent="Edit design";
    form.scrollIntoView({behavior:"smooth",block:"center"});
  }));
  root.querySelectorAll("[data-delete-product]").forEach(button => button.addEventListener("click", async () => {
    const item=state.products.find(row=>row.id===button.dataset.deleteProduct);
    if(!item || !confirm(`Delete “${item.name}” from the catalogue?`)) return;
    try {await api(`admin/products/${encodeURIComponent(item.id)}`,{method:"DELETE"});await loadData();navigate("products");notify("Design deleted.");}catch(error){notify(error.message);}
  }));
}
function renderServices() {
  return `
    ${pageHeader("WHAT YOU OFFER","Services","Keep customer-facing services clear, current and honest.")}
    <section class="panel editor-panel"><h2 id="service-form-title">Add a service</h2><form id="service-form" class="form-grid"><input type="hidden" name="id">
      <label class="field"><span>Service title *</span><input name="title" required maxlength="100"></label>
      <label class="field"><span>Icon key</span><select name="icon"><option value="gem">Gem</option><option value="layers">Layers</option><option value="wrench">Service</option><option value="package-check">Delivery</option><option value="sparkles">Sparkles</option></select></label>
      <label class="field span-two"><span>Description</span><textarea name="description" maxlength="800"></textarea></label>
      <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
      <label class="checkline"><input name="published" type="checkbox" checked> Show on website</label>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save service</button><button class="secondary-btn" id="reset-service" type="button">Clear</button></div></form></section>
    <section class="panel"><div class="panel-head"><h2>Services</h2><small>${state.services.length} records</small></div><div class="panel-body"><div class="item-list">${state.services.map(item=>`<div class="list-item"><div><div class="item-title">${esc(item.title)}</div><div class="item-meta">${esc(item.description)} · ${item.published?"Published":"Hidden"}</div></div><div class="item-actions"><button class="action-btn" data-edit-service="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-service="${esc(item.id)}">Delete</button></div></div>`).join("")||'<div class="blank-state">No services configured.</div>'}</div></div></section>`;
}
function bindServiceForm() {
  const form=$("#service-form");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());values.published=form.elements.published.checked;values.sortOrder=Number(values.sortOrder||0);
    try{if(values.id)await api(`admin/services/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});else await api("admin/services",{method:"POST",body:JSON.stringify(values)});await loadData();navigate("services");notify("Service saved.");}catch(error){notify(error.message);}
  });
  $("#reset-service").addEventListener("click",()=>{form.reset();form.elements.id.value="";$("#service-form-title").textContent="Add a service";});
  root.querySelectorAll("[data-edit-service]").forEach(button=>button.addEventListener("click",()=>{const item=state.services.find(row=>row.id===button.dataset.editService);if(!item)return;form.elements.id.value=item.id;form.elements.title.value=item.title;form.elements.icon.value=item.icon;form.elements.description.value=item.description;form.elements.sortOrder.value=item.sortOrder;form.elements.published.checked=item.published;$("#service-form-title").textContent="Edit service";form.scrollIntoView({behavior:"smooth",block:"center"});}));
  root.querySelectorAll("[data-delete-service]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Delete this service?"))return;try{await api(`admin/services/${encodeURIComponent(button.dataset.deleteService)}`,{method:"DELETE"});await loadData();navigate("services");notify("Service deleted.");}catch(error){notify(error.message);}}));
}
function renderLocations() {
  return `
    ${pageHeader("WHERE CUSTOMERS CAN REACH YOU","Locations & hours","Manage your service area, address, directions, contact number and published hours.")}
    <section class="panel editor-panel"><h2 id="location-form-title">Add a location</h2><form id="location-form" class="form-grid"><input type="hidden" name="id">
      <label class="field"><span>Location name *</span><input name="title" required maxlength="100" placeholder="Main location / service area"></label>
      <label class="field"><span>Contact phone</span><input name="phone" maxlength="30" placeholder="+91…"></label>
      <label class="field span-two"><span>Full address / service area</span><textarea name="address" maxlength="300" placeholder="Enter a real address only when confirmed"></textarea></label>
      <label class="field span-two"><span>Google Maps directions URL</span><input name="mapUrl" type="url" maxlength="500" placeholder="https://maps.google.com/…"></label>
      <label class="field"><span>Business hours</span><input name="hours" maxlength="120" placeholder="Contact via WhatsApp or social media"></label>
      <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
      <label class="checkline span-two"><input name="published" type="checkbox" checked> Show on website</label>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save location</button><button class="secondary-btn" id="reset-location" type="button">Clear</button></div>
    </form></section>
    <section class="panel"><div class="panel-head"><h2>Saved locations</h2><small>${state.locations.length} records</small></div><div class="panel-body"><div class="item-list">${state.locations.map(item=>`<div class="list-item"><div><div class="item-title">${esc(item.title)}</div><div class="item-meta">${esc(item.address)} · ${esc(item.hours)}</div></div><div class="item-actions"><button class="action-btn" data-edit-location="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-location="${esc(item.id)}">Delete</button></div></div>`).join("")||'<div class="blank-state">No locations saved.</div>'}</div></div></section>`;
}
function bindLocationForm() {
  const form=$("#location-form");
  form.addEventListener("submit",async event=>{event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());values.published=form.elements.published.checked;values.sortOrder=Number(values.sortOrder||0);try{if(values.id)await api(`admin/locations/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});else await api("admin/locations",{method:"POST",body:JSON.stringify(values)});await loadData();navigate("locations");notify("Location saved.");}catch(error){notify(error.message);}});
  $("#reset-location").addEventListener("click",()=>{form.reset();form.elements.id.value="";$("#location-form-title").textContent="Add a location";});
  root.querySelectorAll("[data-edit-location]").forEach(button=>button.addEventListener("click",()=>{const item=state.locations.find(row=>row.id===button.dataset.editLocation);if(!item)return;for(const key of ["id","title","phone","address","mapUrl","hours","sortOrder"])form.elements[key].value=item[key]??"";form.elements.published.checked=item.published;$("#location-form-title").textContent="Edit location";form.scrollIntoView({behavior:"smooth",block:"center"});}));
  root.querySelectorAll("[data-delete-location]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Delete this location?"))return;try{await api(`admin/locations/${encodeURIComponent(button.dataset.deleteLocation)}`,{method:"DELETE"});await loadData();navigate("locations");notify("Location deleted.");}catch(error){notify(error.message);}}));
}
function renderMedia() {
  return `
    ${pageHeader("PHOTOGRAPHY & ASSETS","Media library","Upload, organize and safely remove business media. Normal deletion moves a file to Trash; permanent deletion is a separate owner action.")}
    <section class="panel"><div class="panel-head"><h2>Storage usage</h2><small>Tracked app-managed media</small></div><div class="panel-body" id="media-usage" aria-live="polite"><span class="field-help">Calculating storage footprint…</span></div></section>
    <section class="panel editor-panel"><h2>Upload images or videos</h2><form id="media-form" class="form-grid"><label class="field span-two"><span>Choose files · up to 8 at a time</span><input type="file" name="files" id="media-files" accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm" multiple required><small class="field-help">Images up to 8 MB each. JPEG/PNG/AVIF images are resized to a maximum 2560 px and converted to WebP when smaller. A 480 px WebP thumbnail is stored separately. Animated GIF and unsupported browser formats are kept as uploaded. Videos up to 15 MB each.</small></label><div class="form-actions span-two"><button class="primary-btn" type="submit">Upload to media library</button></div><div class="auth-status span-two" id="media-status"></div></form></section>
    <section class="panel"><div class="panel-head"><h2>Active media</h2><small id="media-count">${state.media.length} files</small></div><div class="panel-body"><div class="media-filters"><label class="field"><span>Search files</span><input type="search" id="media-search" placeholder="Search file name…"></label><label class="field"><span>File type</span><select id="media-type-filter"><option value="all">All types</option><option value="image">Images</option><option value="video">Videos</option></select></label><label class="field"><span>Visibility</span><select id="media-visibility-filter"><option value="all">All visibility</option><option value="public">Public</option><option value="private">Private</option></select></label></div><div class="media-grid" id="media-grid">${state.media.map(media=>mediaCard(media)).join("")||'<div class="blank-state">No active media yet.</div>'}</div></div></section>
    <section class="panel"><div class="panel-head"><div><h2>Trash</h2><small id="media-trash-count">${state.mediaTrash.length} files</small></div><button class="action-btn danger" id="empty-media-trash" type="button">Empty Trash</button></div><div class="panel-body"><div class="media-grid" id="media-trash-grid">${state.mediaTrash.map(media=>mediaCard(media,true)).join("")||'<div class="blank-state">Trash is empty.</div>'}</div></div></section>`;
}
function mediaCard(media,trashed=false) {
  const previewUrl=trashed?`/api/admin/media/${encodeURIComponent(media.id)}/preview`:(media.thumbnailUrl||media.url);
  const visual=media.content_type.startsWith("image/")?`<img src="${esc(previewUrl)}" alt="" loading="lazy">`:`<video src="${esc(previewUrl)}" muted preload="metadata"></video>`;
  const action=trashed
    ?'<button class="action-btn" data-restore-media="'+esc(media.id)+'">Restore</button> <button class="action-btn danger" data-permanent-media="'+esc(media.id)+'">Delete forever</button>'
    :'<button class="action-btn danger" data-delete-media="'+esc(media.id)+'">Move to Trash</button>';
  const dateLabel=media.created_at?new Date(media.created_at).toLocaleDateString("en-IN"):"Date unavailable";
  const edit=trashed?"":'<details class="media-metadata"><summary>Edit metadata</summary><form data-media-metadata="'+esc(media.id)+'"><label class="field"><span>Display file name</span><input name="fileName" value="'+esc(media.file_name)+'" maxlength="100" required></label><label class="field"><span>Visibility</span><select name="visibility"><option value="public" '+(media.visibility==="public"?"selected":"")+'>Public</option><option value="private" '+(media.visibility==="private"?"selected":"")+'>Private</option></select></label><small class="field-help">Visibility changes are blocked while referenced. Previously cached/downloaded public copies cannot be recalled.</small><button class="action-btn" type="submit">Save metadata</button></form></details>';
  return `<article class="media-card">${visual}<div class="media-card-info"><strong title="${esc(media.file_name)}">${esc(media.file_name)}</strong><small>${(media.size_bytes/1024/1024).toFixed(2)} MB original · ${esc(media.content_type)}</small><small>${media.thumbnail_size_bytes?((media.thumbnail_size_bytes/1024).toFixed(1)+" KB thumbnail · "):""}${dateLabel} · ${esc(media.visibility||"")}</small><small>${Number(media.reference_count||0)} reference(s)</small><br>${trashed?'<small>Trashed: '+esc(media.deleted_at||"")+'</small><br>':""}${edit}${action}</div></article>`;
}
function formatMediaBytes(value) {
  const bytes=Math.max(0,Number(value)||0);
  if(bytes<1024)return bytes+" B";
  if(bytes<1024*1024)return (bytes/1024).toFixed(1)+" KB";
  if(bytes<1024*1024*1024)return (bytes/1024/1024).toFixed(2)+" MB";
  return (bytes/1024/1024/1024).toFixed(2)+" GB";
}
async function refreshMediaUsage() {
  const usage=await api("admin/media/usage");
  state.mediaUsage=usage;
  const host=$("#media-usage");
  if(!host)return;
  const percent=usage.referenceBytes?Math.min(100,Math.round(usage.trackedBytes/usage.referenceBytes*100)):0;
  const statusLabel=usage.status==="critical"?"Critical — nearing the reference threshold":usage.status==="warning"?"Warning — review large files":"Within the configured warning threshold";
  host.innerHTML='<div class="media-usage-head"><strong>'+formatMediaBytes(usage.trackedBytes)+'</strong><span>'+percent+'% of 10 GB reference</span></div><div class="media-usage-track" role="progressbar" aria-label="Tracked media storage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'"><span class="media-usage-fill '+esc(usage.status)+'" style="width:'+percent+'%"></span></div><div class="media-usage-stats"><span>Active: '+formatMediaBytes(usage.activeBytes)+' ('+usage.activeCount+' files)</span><span>Trash: '+formatMediaBytes(usage.trashBytes)+' ('+usage.trashCount+' files)</span><span>Thumbnails: '+usage.thumbnailCount+'</span></div><p class="field-help">'+esc(statusLabel)+'. '+esc(usage.note||"")+' The 10 GB figure is the standard R2 free storage allowance; billing is measured as GB-month, not an instantaneous hard cap.</p>';
}
function renderActiveMediaGrid() {
  const query=($("#media-search")?.value||"").trim().toLowerCase();
  const type=$("#media-type-filter")?.value||"all";
  const visibility=$("#media-visibility-filter")?.value||"all";
  const filtered=state.media.filter(media=>(!query||media.file_name.toLowerCase().includes(query))&&(type==="all"||(type==="image"?media.content_type.startsWith("image/"):media.content_type.startsWith("video/")))&&(visibility==="all"||media.visibility===visibility));
  const grid=$("#media-grid");
  if(grid){grid.innerHTML=filtered.map(media=>mediaCard(media)).join("")||'<div class="blank-state">No files match these filters.</div>';bindMediaDelete();bindMediaMetadata();}
}
async function refreshMediaGrid() {
  const [active,trash]=await Promise.all([api("admin/media"),api("admin/media/trash")]);
  state.media=active.media||[];state.mediaTrash=trash.media||[];
  await refreshMediaUsage();
  renderActiveMediaGrid();
  const trashGrid=$("#media-trash-grid");if(trashGrid){trashGrid.innerHTML=state.mediaTrash.map(media=>mediaCard(media,true)).join("")||'<div class="blank-state">Trash is empty.</div>';bindMediaTrash();}
  if($("#media-search")) $("#media-search").oninput=renderActiveMediaGrid;
  if($("#media-type-filter")) $("#media-type-filter").onchange=renderActiveMediaGrid;
  if($("#media-visibility-filter")) $("#media-visibility-filter").onchange=renderActiveMediaGrid;
  const count=$("#media-count");if(count)count.textContent=`${state.media.length} files`;
  const trashCount=$("#media-trash-count");if(trashCount)trashCount.textContent=`${state.mediaTrash.length} files`;
}
function bindMediaMetadata() {
  root.querySelectorAll("[data-media-metadata]").forEach(form=>form.addEventListener("submit",async event=>{
    event.preventDefault();
    const id=form.dataset.mediaMetadata;
    const values=Object.fromEntries(new FormData(form).entries());
    try {
      const result=await api(`admin/media/${encodeURIComponent(id)}/metadata`,{method:"PATCH",body:JSON.stringify(values)});
      await refreshMediaGrid();
      await refreshMedia();
      notify(result.warning||"Media metadata saved.");
    } catch(error) { notify(error.message); }
  }));
}
function bindMediaDelete() {
  root.querySelectorAll("[data-delete-media]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Move this file to Trash? It will be hidden from the website. You can restore it later."))return;
    try{await api(`admin/media/${encodeURIComponent(button.dataset.deleteMedia)}`,{method:"DELETE"});await refreshMediaGrid();await refreshMedia();notify("Media moved to Trash.");}
    catch(error){notify(error.message);}
  }));
}
function bindMediaTrash() {
  root.querySelectorAll("[data-restore-media]").forEach(button=>button.addEventListener("click",async()=>{
    try{await api(`admin/media/${encodeURIComponent(button.dataset.restoreMedia)}/restore`,{method:"POST",body:"{}"});await refreshMediaGrid();await refreshMedia();notify("Media restored.");}
    catch(error){notify(error.message);}
  }));
  root.querySelectorAll("[data-permanent-media]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Permanently delete this trashed file from R2? This cannot be undone."))return;
    try{await api(`admin/media/${encodeURIComponent(button.dataset.permanentMedia)}/permanent`,{method:"DELETE"});await refreshMediaGrid();notify("Media permanently deleted.");}
    catch(error){notify(error.message);}
  }));
  const emptyTrashButton=$("#empty-media-trash");
  if(emptyTrashButton) emptyTrashButton.onclick=async()=>{
    if(!state.mediaTrash.length)return;
    if(!confirm(`Permanently delete all ${state.mediaTrash.length} files in Trash from R2? This cannot be undone.`))return;
    try{const result=await api("admin/media/trash/empty",{method:"POST",body:"{}"});await refreshMediaGrid();notify(`Permanently deleted ${result.deleted||0} files.`);}
    catch(error){notify(error.message);}
  };
}
function bindMediaForm() {
  const form=$("#media-form");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const button=$("button[type=submit]",form),status=$("#media-status");
    button.disabled=true;status.textContent="Uploading…";
    try{const input=$("#media-files");const data=await prepareMediaUpload([...input.files]);status.textContent="Compressing images and uploading…";await api("admin/media",{method:"POST",body:data});form.reset();statusMessage(status,"Upload complete. Supported images were optimized and thumbnails generated.",true);await refreshMediaGrid();await refreshMedia();}
    catch(error){statusMessage(status,error.message);}
    finally{button.disabled=false;}
  });
}
function renderGallery() {
  const mediaOptions = state.media.filter(item => item.visibility === "public").map(item => `<option value="${esc(item.id)}">${esc(item.file_name)} · ${esc(item.content_type)}</option>`).join("");
  return `
    ${pageHeader("VISUAL STORYTELLING","Website gallery","Select uploaded images or short videos to display in the public gallery. Only approved public media can be added.")}
    <section class="panel editor-panel"><h2 id="gallery-form-title">Add a gallery item</h2>
      <form id="gallery-form" class="form-grid">
        <input type="hidden" name="id">
        <label class="field span-two"><span>Media file *</span><select name="mediaId" required><option value="">Choose from media library</option>${mediaOptions}</select><small class="field-help">Upload a file first in Media library if it is not listed.</small></label>
        <label class="field"><span>Title</span><input name="title" maxlength="120" placeholder="e.g. Traditional craftsmanship"></label>
        <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
        <label class="field span-two"><span>Caption</span><textarea name="caption" maxlength="500" placeholder="A short, accurate caption…"></textarea></label>
        <label class="checkline span-two"><input name="published" type="checkbox" checked> Show this item in the public website gallery</label>
        <div class="form-actions span-two"><button class="primary-btn" type="submit">Save gallery item</button><button class="secondary-btn" id="reset-gallery" type="button">Clear form</button></div>
      </form>
    </section>
    <section class="panel"><div class="panel-head"><h2>Gallery items</h2><small>${state.gallery.length} records</small></div><div class="panel-body"><div class="item-list">
      ${state.gallery.map(item => `<div class="list-item"><div class="item-main">${item.contentType.startsWith("image/") ? `<img class="item-thumb" src="${esc(item.url)}" alt="">` : '<div class="item-thumb">▶</div>'}<div><div class="item-title">${esc(item.title || item.fileName)}</div><div class="item-meta">${esc(item.caption || item.fileName)} · ${item.published ? "Published" : "Hidden"}</div></div></div><div class="item-actions"><button class="action-btn" data-edit-gallery="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-gallery="${esc(item.id)}">Delete</button></div></div>`).join("") || '<div class="blank-state">No gallery items yet. Upload a photo or video, then add it here.</div>'}
    </div></div></section>`;
}
async function refreshGallery() {
  const result = await api("admin/gallery");
  state.gallery = result.gallery || [];
}
function bindGalleryForm() {
  const form = $("#gallery-form");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    values.published = form.elements.published.checked;
    values.sortOrder = Number(values.sortOrder || 0);
    try {
      if (values.id) await api(`admin/gallery/${encodeURIComponent(values.id)}`, {method:"PUT", body:JSON.stringify(values)});
      else await api("admin/gallery", {method:"POST", body:JSON.stringify(values)});
      await refreshGallery();
      navigate("gallery");
      notify("Gallery item saved.");
    } catch (error) {
      notify(error.message);
    }
  });
  $("#reset-gallery").addEventListener("click", () => {
    form.reset();
    form.elements.id.value = "";
    $("#gallery-form-title").textContent = "Add a gallery item";
  });
  root.querySelectorAll("[data-edit-gallery]").forEach(button => button.addEventListener("click", () => {
    const item = state.gallery.find(row => row.id === button.dataset.editGallery);
    if (!item) return;
    form.elements.id.value = item.id;
    form.elements.mediaId.value = item.mediaId;
    form.elements.title.value = item.title || "";
    form.elements.caption.value = item.caption || "";
    form.elements.sortOrder.value = item.sortOrder;
    form.elements.published.checked = item.published;
    $("#gallery-form-title").textContent = "Edit gallery item";
    form.scrollIntoView({behavior:"smooth",block:"center"});
  }));
  root.querySelectorAll("[data-delete-gallery]").forEach(button => button.addEventListener("click", async () => {
    const item = state.gallery.find(row => row.id === button.dataset.deleteGallery);
    if (!item || !confirm("Remove this item from the website gallery? The uploaded media file will remain in the media library.")) return;
    try {
      await api(`admin/gallery/${encodeURIComponent(item.id)}`, {method:"DELETE"});
      await refreshGallery();
      navigate("gallery");
      notify("Gallery item removed.");
    } catch (error) {
      notify(error.message);
    }
  }));
}
function renderMarketRates() {
  const configured=Boolean(state.marketRatesConfigured);
  const refresh=state.marketRefresh||{};
  const fmtTime=value=>value?new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"Not recorded";
  const refreshCard='<section class="panel market-refresh-status"><div class="panel-head"><h2>Refresh activity</h2><span class="pill">'+esc(nice(refresh.lastStatus||"never"))+'</span></div><div class="panel-body"><div class="market-refresh-meta"><span>Last attempt</span><strong>'+esc(fmtTime(refresh.lastAttemptAt))+'</strong><span>Last successful refresh</span><strong>'+esc(fmtTime(refresh.lastSuccessAt))+'</strong><span>Last error code</span><strong>'+esc(refresh.lastErrorCode||"None")+'</strong></div><small class="field-help">The server enforces one refresh attempt per 10 minutes, including failed provider requests and concurrent clicks.</small></div></section>';
  const cards=state.marketRates.map(rate=>`<article class="panel market-rate-card"><div class="panel-head"><div><h2>${esc(nice(rate.metal))}</h2><small>${esc(rate.source||"GoldAPI.dev spot")}</small></div><span class="pill">${rate.fetchedAt?"Cached":"Not refreshed"}</span></div><div class="panel-body"><div class="market-spot"><span>Market reference · INR / g</span><strong>${rate.spotPrice?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(rate.spotPrice):"—"}</strong><small>Provider timestamp: ${esc(rate.sourceTimestamp||"Not available")}</small><small>Fetched: ${esc(rate.fetchedAt||"Never")}</small></div><label class="field"><span>Business rate · ₹ per gram</span><input type="number" min="0.01" step="0.01" data-business-rate="${esc(rate.metal)}" value="${rate.businessRate??""}" placeholder="Owner-approved rate"></label><label class="field"><span>${rate.metal==="gold"?"Gold business-rate basis":"999 "+nice(rate.metal)+" business-rate basis"}</span><select data-rate-basis="${esc(rate.metal)}"><option value="24k999" ${(rate.businessRateBasis||"24k999")==="24k999"?"selected":""}>${rate.metal==="gold"?"24K / 999 reference":"999 pure-metal reference"}</option><option value="selected_purity" ${rate.businessRateBasis==="selected_purity"?"selected":""}>Already matches selected purity</option></select></label><label class="checkline"><input type="checkbox" data-public-rate="${esc(rate.metal)}" ${rate.publicEnabled?"checked":""}> Show this metal on the customer website</label><small class="field-help">Business rate last updated: ${esc(rate.businessRateUpdatedAt||"Not set")}</small><button class="primary-btn" type="button" data-save-metal="${esc(rate.metal)}">Save ${esc(nice(rate.metal))} settings</button></div></article>`).join("");
  return pageHeader("MARKET DATA","Precious-metal rates","Refresh live spot references, set the shop's own applied rates and choose which metals customers can see.",'<button class="primary-btn" type="button" id="refresh-market-rates">Refresh live rates ↻</button>')+
    (configured?"":'<div class="notice warning">Live rate refresh is not configured. Add GOLDAPI_DEV_API_KEY as a Cloudflare Worker secret. GoldAPI.dev permits commercial use on its Free plan when a visible attribution link appears beside public prices; this storefront displays that link. The Free plan allows 100 provider requests/hour. This application uses four requests per refresh and enforces a 10-minute cooldown (at most 24 calls/hour through this route).</div>')+
    '<div class="notice">Market spot is a reference only. The business rate is the rate the owner chooses to use in billing. A saved bill keeps its original rate snapshot even when market prices change.</div>'+
    refreshCard+
    '<div class="market-rate-grid">'+(cards||'<div class="blank-state">No rate records are available. Apply the latest database migration first.</div>')+'</div>';
}
function bindMarketRates() {
  $("#refresh-market-rates")?.addEventListener("click",async event=>{
    const button=event.currentTarget;button.disabled=true;button.textContent="Refreshing…";
    try{await api("admin/market-rates/refresh",{method:"POST",body:"{}"});const data=await api("admin/market-rates");state.marketRates=data.rates||[];state.marketRatesConfigured=data.configured;state.marketRefresh=data.refresh||null;$("#page-content").innerHTML=renderMarketRates();bindMarketRates();notify("Live metal reference rates refreshed.");}
    catch(error){try{const data=await api("admin/market-rates");state.marketRates=data.rates||[];state.marketRatesConfigured=data.configured;state.marketRefresh=data.refresh||null;$("#page-content").innerHTML=renderMarketRates();bindMarketRates();}catch{}notify(error.message);}
    finally{button.disabled=false;button.textContent="Refresh live rates ↻";}
  });
  root.querySelectorAll("[data-save-metal]").forEach(button=>button.addEventListener("click",async()=>{
    const metal=button.dataset.saveMetal,rate=$(`[data-business-rate="${metal}"]`)?.value||"",publicEnabled=$(`[data-public-rate="${metal}"]`)?.checked||false,businessRateBasis=$(`[data-rate-basis="${metal}"]`)?.value||"24k999";
    try{await api("admin/market-rates",{method:"PUT",body:JSON.stringify({metal,businessRate:rate,businessRateBasis,publicEnabled})});const data=await api("admin/market-rates");state.marketRates=data.rates||[];state.marketRatesConfigured=data.configured;state.marketRefresh=data.refresh||null;$("#page-content").innerHTML=renderMarketRates();bindMarketRates();notify(nice(metal)+" settings saved.");}
    catch(error){notify(error.message);}
  }));
}
function renderCustomOrders() {
  const imageOptions=state.media.filter(item=>item.visibility==="public"&&item.content_type.startsWith("image/")).map(item=>`<option value="${esc(item.id)}">${esc(item.file_name)}</option>`).join("");
  const videoOptions=state.media.filter(item=>item.visibility==="public"&&item.content_type.startsWith("video/")).map(item=>`<option value="${esc(item.id)}">${esc(item.file_name)}</option>`).join("");
  const orders=state.customOrders||[];
  const completed=orders.filter(item=>item.status==="completed").length;
  const stories=orders.filter(item=>item.status==="completed"&&item.public_consent&&item.published).length;
  const rows=orders.map(item=>`<article class="list-item"><div><div class="item-title">${esc(item.design_title)} · ${esc(item.customer_name)}</div><div class="item-meta">${esc(item.customer_phone)} · ${esc(nice(item.status))} · ${item.published?"Published customer story":"Private record"}</div></div><div class="list-actions"><button class="action-btn" type="button" data-edit-custom-order="${esc(item.id)}">Edit</button><button class="action-btn danger" type="button" data-delete-custom-order="${esc(item.id)}">Delete</button></div></article>`).join("");
  return pageHeader("CUSTOMER RELATIONSHIPS","Custom orders & stories","Record bespoke jewellery work handled through the shop, WhatsApp or in person. Only completed work with explicit customer permission can be published.")+
    `<div class="stat-grid"><article class="stat-card"><div class="stat-label">Recorded custom orders</div><div class="stat-value">${orders.length}</div><div class="stat-foot">All statuses</div></article><article class="stat-card"><div class="stat-label">Completed orders</div><div class="stat-value">${completed}</div><div class="stat-foot">Based on owner records</div></article><article class="stat-card"><div class="stat-label">Published stories</div><div class="stat-value">${stories}</div><div class="stat-foot">Customer consent recorded</div></article></div>
    <section class="panel editor-panel"><div class="panel-head"><h2 id="custom-order-form-title">Add a custom order / customer story</h2><small>Internal customer details stay private</small></div><form id="custom-order-form" class="form-grid"><input type="hidden" name="id">
      <label class="field"><span>Customer full name · private</span><input name="customerName" maxlength="120" required></label>
      <label class="field"><span>Customer phone · private</span><input name="customerPhone" type="tel" maxlength="20" required></label>
      <label class="field"><span>Public display label</span><input name="customerDisplayName" maxlength="100" value="Customer" placeholder="e.g. Customer from Bhimavaram"></label>
      <label class="field"><span>Design / custom work title</span><input name="designTitle" maxlength="160" required></label>
      <label class="field"><span>Order status</span><select name="status"><option value="enquiry">Enquiry</option><option value="accepted">Accepted</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
      <label class="field"><span>Customer photo / design image</span><select name="imageMediaId"><option value="">No image</option>${imageOptions}</select></label>
      <label class="field"><span>Customer video / making video</span><select name="videoMediaId"><option value="">No video</option>${videoOptions}</select></label>
      <label class="field span-two"><span>Private design notes</span><textarea name="designNotes" maxlength="1200" rows="2"></textarea></label>
      <label class="field span-two"><span>Customer feedback · approved wording only</span><textarea name="customerFeedback" maxlength="1200" rows="3"></textarea></label>
      <label class="checkline span-two"><input name="publicConsent" type="checkbox"> Customer explicitly agreed to publish their selected story, feedback and attached media</label>
      <label class="checkline span-two"><input name="published" type="checkbox"> Publish this story on the customer website (requires completed status and consent)</label>
      <div class="notice span-two">Upload images and videos first in Media library, then select them here. Do not publish a customer's name, face, voice, feedback or private order information without permission.</div>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save custom order</button><button class="secondary-btn" type="reset" id="reset-custom-order">Reset form</button></div>
    </form></section>
    <section class="panel"><div class="panel-head"><h2>Custom order records</h2><small>${orders.length} records</small></div><div class="panel-body"><div class="item-list">${rows||'<div class="blank-state">No custom orders recorded yet.</div>'}</div></div></section>`;
}
function bindCustomOrders() {
  const form=$("#custom-order-form");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());
    values.publicConsent=form.elements.publicConsent.checked;values.published=form.elements.published.checked;
    const id=values.id;delete values.id;
    try{if(id)await api("admin/custom-orders/"+encodeURIComponent(id),{method:"PUT",body:JSON.stringify(values)});else await api("admin/custom-orders",{method:"POST",body:JSON.stringify(values)});notify("Custom order saved.");navigate("custom-orders");}
    catch(error){notify(error.message);}
  });
  $("#reset-custom-order")?.addEventListener("click",()=>{form.elements.id.value="";$("#custom-order-form-title").textContent="Add a custom order / customer story";});
  root.querySelectorAll("[data-edit-custom-order]").forEach(button=>button.addEventListener("click",()=>{
    const item=state.customOrders.find(row=>row.id===button.dataset.editCustomOrder);if(!item)return;
    for(const key of ["id","customer_name","customer_phone","customer_display_name","design_title","design_notes","status","customer_feedback","image_media_id","video_media_id"]) {
      const map={customer_name:"customerName",customer_phone:"customerPhone",customer_display_name:"customerDisplayName",design_title:"designTitle",design_notes:"designNotes",customer_feedback:"customerFeedback",image_media_id:"imageMediaId",video_media_id:"videoMediaId"};
      const field=form.elements[map[key]||key];if(field)field.value=item[key]??"";
    }
    form.elements.publicConsent.checked=item.publicConsent;form.elements.published.checked=item.published;
    $("#custom-order-form-title").textContent="Edit custom order";form.scrollIntoView({behavior:"smooth",block:"start"});
  }));
  root.querySelectorAll("[data-delete-custom-order]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Delete this custom order record? This will also remove its public story."))return;
    try{await api("admin/custom-orders/"+encodeURIComponent(button.dataset.deleteCustomOrder),{method:"DELETE"});notify("Custom order deleted.");navigate("custom-orders");}
    catch(error){notify(error.message);}
  }));
}
function renderSettings() {
  const p=state.profile||{};
  const fields=[
    ["businessName","Public business name",p.businessName,"text"],["brandSubtitle","Brand subtitle",p.brandSubtitle,"text"],["tagline","Tagline",p.tagline,"text"],["primaryPhone","Primary contact number",p.primaryPhone,"tel"],
    ["secondaryPhone","Alternate contact number",p.secondaryPhone,"tel"],["whatsappNumber","WhatsApp number · include country code",p.whatsappNumber,"tel"],["email","Business email",p.email,"email"],
    ["address","Public service area / address",p.address,"text"],["hours","Business hours",p.hours,"text"],["mapUrl","Google Maps directions URL",p.mapUrl,"url"],
    ["googleReviewUrl","Google review request link",p.googleReviewUrl,"url"],["instagramUrl","Instagram profile URL",p.instagramUrl,"url"],["facebookUrl","Facebook page URL",p.facebookUrl,"url"],
    ["youtubeUrl","YouTube channel URL",p.youtubeUrl,"url"],["registeredBusinessName","Registered legal name (optional)",p.registeredBusinessName,"text"],
    ["tradeName","Trade / shop name (optional)",p.tradeName,"text"],["gstin","GSTIN (optional)",p.gstin,"text"],["registeredAddress","Registered address (GST certificate)",p.registeredAddress,"text"],["businessState","Registered state",p.businessState,"text"],["businessStateCode","State code (2 digits)",p.businessStateCode,"text"],["businessAddress","Public business address (optional)",p.businessAddress,"text"],["businessPincode","Registered PIN code (6 digits)",p.businessPincode,"text"]
  ];
  const assets=[
    ["brandLogoMediaId","brandLogoFile","Main website logo"],
    ["brandLogoDarkMediaId","brandLogoDarkFile","Dark-background logo"],
    ["brandFaviconMediaId","brandFaviconFile","Favicon / browser icon"],
    ["brandOgImageMediaId","brandOgImageFile","Social sharing / preview image"]
  ];
  return `
    ${pageHeader("BUSINESS INFORMATION","Business profile","One owner-controlled source for the public brand, contact details, social links, office locations and website assets. Saved changes are reflected on the live customer website.") }
    <div class="notice warning">Use only business-approved images and verified legal/tax details. Replacing a logo does not change old bills already issued; new bills use the current business profile snapshot.</div>
    <form id="settings-form" class="form-grid">
      <section class="panel editor-panel span-two"><div class="panel-head"><h2>Brand identity & website assets</h2><small>Upload to R2, then publish to the storefront</small></div><div class="form-grid">
        ${assets.map(([id,file,label])=>`<input type="hidden" name="${id}" value="${esc(p[id]||"")}"><label class="field"><span>${esc(label)}</span><input type="file" name="${file}" accept="image/jpeg,image/png,image/webp,image/avif" data-brand-file="${file}"><small class="field-help" data-brand-file-status="${file}">${p[id]?"Current image is saved. Choose a file to replace it.":"No image selected yet."}</small>${p[id]?`<img class="profile-asset-preview" src="/api/media/${encodeURIComponent(p[id])}" alt="Current ${esc(label)} preview" loading="lazy">`:""}<img class="profile-asset-preview" data-selected-preview="${file}" alt="Selected ${esc(label.toLowerCase())} preview" hidden></label>`).join("")}
        <label class="field"><span>Primary brand colour</span><input name="brandPrimaryColor" type="color" value="${esc(p.brandPrimaryColor||"#233b32")}"></label>
        <label class="field"><span>Accent brand colour</span><input name="brandAccentColor" type="color" value="${esc(p.brandAccentColor||"#b79a62")}"></label>
        <div class="notice span-two">The logo, favicon and social-sharing image are selected independently. For best results use a transparent PNG/WebP logo, a square favicon and a 1200 × 630 social-sharing image.</div>
      </div></section>
      <section class="panel editor-panel span-two"><div class="panel-head"><h2>Business profile & public contact</h2><small>Publicly displayed details</small></div><div class="form-grid">
        ${fields.map(([key,label,value,type])=>`<label class="field"><span>${esc(label)}</span><input name="${key}" type="${type}" maxlength="500" value="${esc(value||"")}"></label>`).join("")}
        <label class="field span-two"><span>Business description</span><textarea name="description" maxlength="1800">${esc(p.description)}</textarea></label>
        <label class="field span-two"><span>Hallmark / product disclosure (only verified claims)</span><textarea name="hallmarkDisclosure" maxlength="240">${esc(p.hallmarkDisclosure)}</textarea></label>
        <label class="field span-two"><span>Privacy notice</span><textarea name="privacyNotice" maxlength="1800">${esc(p.privacyNotice)}</textarea></label>
        <label class="checkline span-two"><input name="gstRegistered" type="checkbox" ${p.gstRegistered?"checked":""}> I confirm this business is currently GST registered and the GSTIN and registered details above are accurate</label>
        <label class="checkline span-two"><input name="gstinPublic" type="checkbox" ${p.gstinPublic?"checked":""}> Publish the registered name, GSTIN and registered address on the customer website</label>
        <label class="checkline span-two"><input name="marketRatesPublic" type="checkbox" ${p.marketRatesPublic!==false?"checked":""}> Display owner-approved live metal reference rates on the customer website</label>
        <div class="notice warning span-two">Office branches, addresses, branch phone numbers and opening hours are managed separately in the Locations module. Gold market references are managed in Market rates.</div>
        <div class="form-actions span-two"><button class="primary-btn" type="submit">Save complete business profile</button><span class="subtle">Choose a logo, preview it, then save. Upload and profile publishing happen together; the customer website updates on refresh.</span></div><div class="auth-status span-two" id="settings-status" role="status" aria-live="polite"></div>
      </div></section>
    </form>`;
}
function bindSettingsForm() {
  const form=$("#settings-form");
  const status=$("#settings-status");
  const saveButton=form.querySelector("button[type=submit]");
  const assetFields=[
    ["brandLogoMediaId","brandLogoFile","Main website logo"],
    ["brandLogoDarkMediaId","brandLogoDarkFile","Dark-background logo"],
    ["brandFaviconMediaId","brandFaviconFile","Favicon / browser icon"],
    ["brandOgImageMediaId","brandOgImageFile","Social sharing / preview image"]
  ];

  // Preview the chosen file immediately, before it is uploaded or published.
  for(const [id,file] of assetFields){
    const input=form.elements[file];
    const preview=form.querySelector(`[data-selected-preview="${file}"]`);
    const fileStatus=form.querySelector(`[data-brand-file-status="${file}"]`);
    input?.addEventListener("change",()=>{
      const selected=input.files?.[0];
      if(preview?.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
      if(!selected){
        if(preview){preview.hidden=true;preview.removeAttribute("src");delete preview.dataset.objectUrl;}
        if(fileStatus)fileStatus.textContent=form.elements[id]?.value
          ?"Current image is saved. Choose a file to replace it."
          :"No image selected yet.";
        return;
      }
      if(!selected.type.startsWith("image/")){
        input.value="";
        if(fileStatus)fileStatus.textContent="Choose a supported image file (JPG, PNG, WEBP or AVIF).";
        return;
      }
      const objectUrl=URL.createObjectURL(selected);
      if(preview){preview.src=objectUrl;preview.hidden=false;preview.dataset.objectUrl=objectUrl;}
      if(fileStatus)fileStatus.textContent=`Selected: ${selected.name} · ${(selected.size/1024).toFixed(1)} KB. Click Save complete business profile to upload and publish it.`;
    });
  }

  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(form).entries());
    saveButton.disabled=true;
    saveButton.textContent="Saving profile…";
    statusMessage(status,"Preparing business profile…");
    try{
      for(const [id,file,label] of assetFields){
        const selected=form.elements[file]?.files?.[0];
        const existing=form.elements[id]?.value||"";
        if(selected){
          statusMessage(status,`Uploading ${label} to Cloudflare R2…`);
          const upload=await prepareMediaUpload([selected]);
          const uploaded=await api("admin/media",{method:"POST",body:upload});
          const uploadedId=uploaded.media?.[0]?.id;
          if(!uploadedId)throw new Error(`${label} upload did not return a saved media ID. Please retry.`);
          values[id]=uploadedId;
        }else values[id]=existing;
        delete values[file];
      }
      values.gstinPublic=form.elements.gstinPublic.checked;
      values.gstRegistered=form.elements.gstRegistered.checked;
      values.marketRatesPublic=form.elements.marketRatesPublic.checked;
      statusMessage(status,"Saving profile and publishing the selected brand assets…");
      const result=await api("admin/settings",{method:"PUT",body:JSON.stringify({profile:values})});
      state.profile=result.profile;
      notify("Business profile saved. Reload the customer website to see the new logo and contact details.");
      await renderPage();
    }catch(error){
      statusMessage(status,error.message||"The profile could not be saved. Please try again.");
      notify(error.message||"The profile could not be saved. Please try again.");
    }finally{
      if(saveButton.isConnected){
        saveButton.disabled=false;
        saveButton.textContent="Save complete business profile";
      }
    }
  });
}
function renderReviews() {
  return pageHeader("REPUTATION","Google reviews","Review imported Google feedback, see the public Google review link clicks and refresh the connected Business Profile.")+
    '<div class="stat-grid"><article class="stat-card"><div class="stat-label">Google review link clicks</div><div class="stat-value" id="review-click-count">—</div><div class="stat-foot">Clicks through this website only</div></article><article class="stat-card"><div class="stat-label">Google reviews on profile</div><div class="stat-value" id="synced-review-count">—</div><div class="stat-foot">Total reported by Google, when connected</div></article><article class="stat-card"><div class="stat-label">Average Google rating</div><div class="stat-value" id="google-average-rating">—</div><div class="stat-foot">Google Business Profile rating</div></article></div>'+
    '<div class="notice warning">A click on “Write a Google review” does not prove a review was submitted. Google does not return that completion event to this website. Google only exposes the public reviewer profile data they share; anonymous reviewers remain anonymous and private contact details are not supplied.</div>'+
    '<section class="panel editor-panel"><div class="panel-head"><div><h2>Google Business Profile connection</h2><small id="google-sync-status">Checking connection status…</small></div><button class="primary-btn" id="sync-google-reviews" type="button">Sync Google reviews ↻</button></div><p class="subtle" id="google-sync-note">Review sync requires a verified location, Google API access and owner-authorised OAuth credentials.</p><div class="form-actions"><a class="secondary-btn" href="https://business.google.com/" target="_blank" rel="noopener">Open Google Business Profile ↗</a><a class="secondary-btn" href="https://developers.google.com/my-business/content/prereqs" target="_blank" rel="noopener">Google API access requirements ↗</a></div></section>'+
    '<section class="panel"><div class="panel-head"><div><h2>Imported Google reviews</h2><small id="google-last-sync">Not synced yet</small></div></div><div class="panel-body" id="google-review-list"><div class="blank-state">Loading saved Google reviews…</div></div></section>';
}
function googlePhotoUrl(value) {
  try { const parsed=new URL(String(value||"")); return parsed.protocol==="https:"?parsed.href:""; } catch { return ""; }
}
async function refreshReviews(sync=false) {
  const result=await api("admin/reviews"+(sync?"?sync=true":""));
  $("#review-click-count").textContent=Number(result.reviewLinkClicks||0).toLocaleString("en-IN");
  const cachedReviewCount=Number(result.reviews?.length||0);
  $("#synced-review-count").textContent=result.connected&&result.totalReviewCount!==null&&result.totalReviewCount!==undefined?Number(result.totalReviewCount).toLocaleString("en-IN"):cachedReviewCount?cachedReviewCount.toLocaleString("en-IN")+" cached":"—";
  $("#google-average-rating").textContent=result.averageRating!==null&&result.averageRating!==undefined?Number(result.averageRating).toFixed(1)+" / 5":"—";
  $("#google-sync-status").textContent=result.connected?"Connected · verified Google Business Profile":result.configured?"Credentials present · connection not yet verified":"Not connected";
  $("#google-sync-note").textContent=result.connectionNote||"No connection details are available.";
  $("#google-last-sync").textContent=result.syncedAt?"Last synced "+moneyDate(result.syncedAt):"Not synced yet";
  const target=$("#google-review-list");
  const reviews=result.reviews||[];
  target.innerHTML=reviews.length?reviews.map(review=>{
    let media=[];
    try { media=JSON.parse(review.media_json||"[]"); } catch {}
    const avatar=googlePhotoUrl(review.reviewer_photo_url);
    const avatarHtml=avatar?'<img class="google-review-avatar" src="'+esc(avatar)+'" alt="" loading="lazy">':'<span class="google-review-avatar fallback">G</span>';
    const mediaHtml=media.map(item=>{
      const photo=googlePhotoUrl(item.thumbnailUrl),video=googlePhotoUrl(item.videoUrl);
      if(!photo&&!video)return "";
      return '<a class="google-review-media" href="'+esc(video||photo)+'" target="_blank" rel="noopener">'+(photo?'<img src="'+esc(photo)+'" alt="'+esc(item.thumbnailLabel||"Google review media")+'" loading="lazy">':'<span>Open review video ↗</span>')+'</a>';
    }).join("");
    return '<article class="review-card google-review-card"><div class="review-top"><div class="google-review-author">'+avatarHtml+'<div><strong>'+esc(review.reviewer_name||"Google user")+'</strong><small>'+moneyDate(review.created_at)+'</small></div></div><span class="review-stars">'+("★".repeat(Number(review.rating)||0))+("☆".repeat(5-(Number(review.rating)||0)))+'</span></div><p>'+esc(review.comment||"Rating only — no written comment.")+'</p>'+(mediaHtml?'<div class="google-review-media-list">'+mediaHtml+'</div>':"")+(review.reply?'<div class="google-review-reply"><strong>Business reply</strong><p>'+esc(review.reply)+'</p></div>':"")+'</article>';
  }).join(""):'<div class="blank-state"><strong>No Google reviews imported yet.</strong><p>'+esc(result.connectionNote||"Connect and sync a verified Business Profile to import real reviews.")+'</p></div>';
  const button=$("#sync-google-reviews");
  if(button)button.onclick=async()=>{
    button.disabled=true;button.textContent="Syncing…";
    try { await refreshReviews(true); }
    catch(error) { notify(error.message); }
    finally { button.disabled=false;button.textContent="Sync Google reviews ↻"; }
  };
}
function renderAnalytics() {
  return `
    ${pageHeader("SITE PERFORMANCE","Website reports","A practical summary of browsing activity, popular catalogue items and customer actions.")}
    <div class="notice">Reports are collected by this website after visitor consent. Totals count opt-in browser sessions, not verified unique people. They are first-party measurements, not Google Analytics.</div>
    <section class="panel"><div class="panel-head"><h2>Daily website activity</h2><small>Last 30 days</small></div><div class="panel-body"><div class="bar-list" id="daily-bars"><div class="blank-state">Loading report…</div></div></div></section>
    <section class="panel" style="margin-top:15px"><div class="panel-head"><h2>Catalogue performance</h2><small>Product enquiry clicks</small></div><div class="table-wrap"><table><thead><tr><th>Design</th><th>Category</th><th>Enquiry clicks</th></tr></thead><tbody id="product-report"></tbody></table></div></section>
    <section class="panel" style="margin-top:15px"><div class="panel-head"><h2>Customer actions</h2></div><div class="panel-body"><div class="bar-list" id="event-bars"></div></div></section>`;
}
async function refreshAnalytics() {
  const data=await api("admin/analytics");
  const daily=$("#daily-bars");
  const max=Math.max(...data.daily.map(row=>Number(row.views)),1);
  daily.innerHTML=data.daily.length?data.daily.map(row=>`<div class="bar-row"><span>${moneyDate(row.day)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,Math.round(Number(row.views)/max*100))}%"></div></div><strong>${row.views}</strong></div>`).join(""):'<p class="subtle">No page views yet. Activity will appear as customers browse the website.</p>';
  $("#product-report").innerHTML=data.products?.length?data.products.map(row=>`<tr><td>${esc(row.name)}</td><td>${esc(row.category)}</td><td>${row.views}</td></tr>`).join(""):'<tr><td colspan="3">No catalogue views yet.</td></tr>';
  $("#event-bars").innerHTML=data.events?.length?data.events.map(row=>`<div class="bar-row"><span>${nice(row.event_type)}</span><div class="bar-track"><div class="bar-fill" style="width:${Math.max(2,Math.round(Number(row.total)/Math.max(...data.events.map(e=>Number(e.total)),1)*100))}%"></div></div><strong>${row.total}</strong></div>`).join(""):'<p class="subtle">No customer actions recorded yet.</p>';
}
async function renderPage() {
  const title=NAV.find(item=>item[0]===state.page)?.[1]||"Overview";
  $("#current-page-title").textContent=title;
  const content=$("#page-content");
  try {
    if(state.page==="dashboard") content.innerHTML=renderDashboard();
        if(state.page==="products") { content.innerHTML=renderProducts();await refreshMedia();bindProductForm(); }
    if(state.page==="gallery") { await refreshMedia(); await refreshGallery(); content.innerHTML=renderGallery(); bindGalleryForm(); }
    if(state.page==="services") { content.innerHTML=renderServices();bindServiceForm(); }
    if(state.page==="locations") { content.innerHTML=renderLocations();bindLocationForm(); }
    if(state.page==="market-rates") { const data=await api("admin/market-rates");state.marketRates=data.rates||[];state.marketRatesConfigured=data.configured;state.marketRefresh=data.refresh||null;content.innerHTML=renderMarketRates();bindMarketRates(); }
    if(state.page==="custom-orders") { const [orders,media]=await Promise.all([api("admin/custom-orders"),api("admin/media")]);state.customOrders=orders.orders||[];state.media=media.media||[];content.innerHTML=renderCustomOrders();bindCustomOrders(); }
        if(state.page==="media") { content.innerHTML=renderMedia();bindMediaForm();await refreshMediaGrid(); }
    if(state.page==="gold" || state.page==="bills") {
      content.innerHTML=await window.SriHashGoldDesk.render();
      content.classList.toggle("bill-creator-view", state.page==="bills");
      content.classList.toggle("gold-calculator-view", state.page==="gold");
      window.SriHashGoldDesk.bind({mode:state.page});
      const form=$("#gold-bill-form");
      const heading=content.querySelector(".page-head");
      if(state.page==="gold") {
        if(heading) {
          heading.querySelector("h1").textContent="Metal calculator";
          heading.querySelector("p").textContent="Admin-only gold valuation workspace. Compare purity, weight, rate, making and wastage assumptions without creating a bill.";
        }
        content.querySelector(".editor-panel .panel-head h2").textContent="Metal calculation inputs";
        if(form) {
          ["customerName","customerPhone","itemName","huid","itemDescription","purityLabel","rateSourceNote","cashPaid","upiPaid","otherPaid","upiReference","paymentNote"].forEach(name => {
            const field=form.elements.namedItem(name);
            if(field?.closest(".field")) field.closest(".field").hidden=true;
          });
          $("#gold-bill-photos")?.closest(".field")?.setAttribute("hidden","");
          $("#gold-payment-fields")?.setAttribute("hidden","");
          $("#gold-extra-fields-section")?.setAttribute("hidden","");
          $("#gold-photo-preview")?.setAttribute("hidden","");
          $("#gold-bill-template")?.closest(".field")?.setAttribute("hidden","");
          $(".gold-tax-panel")?.setAttribute("hidden","");
          $("#gold-save-button")?.setAttribute("hidden","");
          $("#gold-save-status")?.setAttribute("hidden","");
          $(".gold-history-panel")?.setAttribute("hidden","");
          $("#gold-bill-preview")?.setAttribute("hidden","");
          form.addEventListener("submit", event => {
            event.preventDefault();
            event.stopImmediatePropagation();
          }, true);
        }
      } else {
        if(heading) {
          heading.querySelector(".eyebrow").textContent="PRIVATE BILLING WORKSPACE";
          heading.querySelector("h1").textContent="Create a bill";
          heading.querySelector("p").textContent="Enter customer and jewellery details, verify the gold inputs, select a bill layout and preview the branded document before printing or saving it.";
        }
        content.querySelector(".editor-panel .panel-head h2").textContent="Customer, item and gold details";
        const customerNameField=form?.elements.namedItem("customerName");
        if(customerNameField) {
          customerNameField.required=true;
          customerNameField.placeholder="Enter customer name";
        }
        content.querySelector(".gold-side")?.remove();
        $("#gold-save-button").textContent="Create customer bill";
      }
    }
    if(state.page==="settings") { content.innerHTML=renderSettings();bindSettingsForm(); }
    if(state.page==="reviews") { content.innerHTML=renderReviews();await refreshReviews(); }
    if(state.page==="analytics") { content.innerHTML=renderAnalytics();await refreshAnalytics(); }
    content.querySelectorAll("[data-open-page]").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.openPage)));
  } catch(error) {
    content.innerHTML=`<div class="notice warning">${esc(error.message)}</div><button class="secondary-btn" id="retry-page">Try again</button>`;
    $("#retry-page").addEventListener("click",renderPage);
  }
}
async function logout() {
  try { await api("admin/logout",{method:"POST",body:"{}"}); } catch {}
  state.admin=null;
  renderAuth("login","You have signed out.");
}
window.addEventListener("popstate", () => {
  const page = adminPageFromHash();
  if(page !== state.page) navigate(page, { updateUrl: false });
});
window.addEventListener("hashchange", () => {
  const page = adminPageFromHash();
  if(page !== state.page) navigate(page, { updateUrl: false });
});
document.addEventListener("DOMContentLoaded",async()=>{
  state.page = adminPageFromHash();
  if (location.hash !== "#/" + state.page) {
    history.replaceState({ adminPage: state.page }, "", "#/" + state.page);
  }
  try { const session=await api("admin/session");state.admin=session.admin;await loadData();shell();renderPage(); }
  catch { renderAuth(); }
});
