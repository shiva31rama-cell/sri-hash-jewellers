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
const state = { page: "dashboard", admin: null, profile: null, products: [], services: [], locations: [], media: [], mediaTrash: [], mediaUsage: null, gallery: [], customOrders: [], marketRates: [], marketRefresh: null, dashboard: null, analytics: null, customers: [], suppliers: [], inventory: [], purchases: [], sales: [], expenses: [], metalAccounts: [], metalMovements: [], karigars: [], karigarJobs: [], repairs: [], businessReports: null, exchanges: [], paymentAccounts: null };
const NAV = [
  ["dashboard","Overview","grid"],["products","Catalogue","gem"],["gallery","Gallery","image"],
  ["services","Services","sparkles"],["locations","Locations","map-pin"],["custom-orders","Custom orders & stories","star"],
  ["customers","Customers","star"],["suppliers","Suppliers","tool"],["inventory","Inventory","package"],["metal-stock","Metal stock","gem"],["purchases","Purchases","layers"],["pos","POS & sales","file-text"],["expenses","Expenses","chart"],["karigars","Karigars","tool"],["jobs","Karigar jobs","layers"],["repairs","Repairs","package"],["business-reports","Business reports","chart"],["exchanges","Old-gold exchange","gem"],["accounts","Accounts & cash","chart"],
  ["market-rates","Market rates","chart"],["gold","Metal calculator","calculator"],["bills","Bill creation","file-text"],
  ["media","Media library","folder"],["analytics","Reports","chart"],["settings","Business profile","settings"]
];
const MOBILE_PRIMARY=["dashboard","inventory","pos","bills"];
const MOBILE_MORE=["products","customers","suppliers","inventory","metal-stock","purchases","expenses","karigars","jobs","repairs","business-reports","exchanges","accounts","gallery","services","locations","custom-orders","market-rates","gold","media","analytics","settings"];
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
const ADMIN_TRANSLATIONS={"OVERVIEW":"అవలోకనం","STOREFRONT":"కస్టమర్ వెబ్‌సైట్","BUSINESS OPERATIONS":"వ్యాపార నిర్వహణ","BILLING":"బిల్లింగ్","BUSINESS & INSIGHTS":"వ్యాపార విశ్లేషణ","BUSINESS MANAGEMENT":"వ్యాపార నిర్వహణ","Overview":"అవలోకనం","Catalogue":"క్యాటలాగ్","Gallery":"గ్యాలరీ","Services":"సేవలు","Locations":"ప్రదేశాలు","Custom orders & stories":"కస్టమ్ ఆర్డర్లు & కథనాలు","Customers":"వినియోగదారులు","Suppliers":"సరఫరాదారులు","Inventory":"నిల్వ","Metal stock":"లోహ నిల్వ","Purchases":"కొనుగోళ్లు","POS & sales":"విక్రయాలు","Expenses":"ఖర్చులు","Karigars":"కార్మికులు","Karigar jobs":"కార్మిక పనులు","Repairs":"మరమ్మతులు","Business reports":"వ్యాపార నివేదికలు","Old-gold exchange":"పాత బంగారం మార్పిడి","Accounts & cash":"ఖాతాలు & నగదు","Market rates":"మార్కెట్ ధరలు","Metal calculator":"లోహ కాలిక్యులేటర్","Bill creation":"బిల్లు సృష్టి","Media library":"మీడియా లైబ్రరీ","Reports":"నివేదికలు","Business profile":"వ్యాపార ప్రొఫైల్","View customer website":"కస్టమర్ వెబ్‌సైట్ చూడండి","Sign out of owner portal":"యజమాని పోర్టల్ నుండి బయటకు వెళ్లండి","Sign out":"లాగ్ అవుట్","More":"మరిన్ని","More tools":"మరిన్ని సాధనాలు","Close":"మూసివేయి","Refresh":"రిఫ్రెష్","Today’s sales":"నేటి విక్రయాలు","Today’s purchases":"నేటి కొనుగోళ్లు","Sales this month":"ఈ నెల విక్రయాలు","Outstanding receivables":"వసూలు కావాల్సిన మొత్తం","Month expenses":"ఈ నెల ఖర్చులు","Active customers":"యాక్టివ్ వినియోగదారులు","Active suppliers":"యాక్టివ్ సరఫరాదారులు","Inventory pieces":"నిల్వలో ఉన్న వస్తువులు","Customer name *":"వినియోగదారు పేరు *","Mobile":"మొబైల్","Email":"ఈమెయిల్","Date of birth":"పుట్టిన తేదీ","Anniversary":"వార్షికోత్సవం","Address":"చిరునామా","Private notes":"వ్యక్తిగత గమనికలు","Save customer":"వినియోగదారుని సేవ్ చేయండి","Customer directory":"వినియోగదారుల జాబితా","SKU *":"SKU *","Item name *":"వస్తువు పేరు *","Category *":"వర్గం *","Metal type":"లోహ రకం","Gross weight (g)":"మొత్తం బరువు (గ్రా)","Stone weight (g)":"రాయి బరువు (గ్రా)","Purity (ppt)":"శుద్ధత (ppt)","Barcode / QR value":"బార్‌కోడ్ / QR విలువ","Unit selling price (₹)":"యూనిట్ విక్రయ ధర (₹)","Quantity":"పరిమాణం","Discount (₹)":"తగ్గింపు (₹)","Tax rate":"పన్ను రేటు","Payment received (₹)":"అందిన చెల్లింపు (₹)","Payment method":"చెల్లింపు విధానం","Payment reference":"చెల్లింపు రిఫరెన్స్","Sale date":"విక్రయ తేదీ","Notes":"గమనికలు","Add item":"వస్తువు జోడించండి","Remove":"తొలగించండి","Create sale & reduce stock":"విక్రయం నమోదు చేసి నిల్వ తగ్గించండి","Create sales invoice":"విక్రయ బిల్లు సృష్టించండి","Invoice items":"బిల్లు వస్తువులు","Subtotal":"ఉప మొత్తం","Tax":"పన్ను","Invoice total":"బిల్లు మొత్తం","Balance after payment":"చెల్లింపు తర్వాత బాకీ","Record an expense":"ఖర్చు నమోదు చేయండి","Save expense":"ఖర్చు సేవ్ చేయండి","Receive a purchase":"కొనుగోలు స్వీకరించండి","Register an item":"వస్తువు నమోదు చేయండి","Customer":"వినియోగదారు","Supplier":"సరఫరాదారు","Save":"సేవ్ చేయండి","Cancel":"రద్దు చేయండి"};
function applyAdminLanguage(){
 const selected=localStorage.getItem("sri-hash-admin-language")==="te"?"te":"en";
 const picker=root.querySelector("#admin-language-select");
 if(picker)picker.value=selected;
 document.documentElement.lang=selected==="te"?"te-IN":"en-IN";
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 let node;
 while((node=walker.nextNode())){
  const raw=node.nodeValue||"",trimmed=raw.trim();
  if(!trimmed)continue;
  if(node.__adminEnglishText===undefined)node.__adminEnglishText=trimmed;
  const translated=selected==="te"?(ADMIN_TRANSLATIONS[node.__adminEnglishText]||node.__adminEnglishText):node.__adminEnglishText;
  if(translated!==trimmed)node.nodeValue=raw.replace(trimmed,translated);
 }
 root.querySelectorAll("[placeholder],[aria-label],[title]").forEach(element=>{
  for(const attribute of ["placeholder","aria-label","title"]){
   if(!element.hasAttribute(attribute))continue;
   const key="__adminEnglish_"+attribute;
   if(element[key]===undefined)element[key]=element.getAttribute(attribute);
   const original=element[key];
   const translated=selected==="te"?(ADMIN_TRANSLATIONS[original]||original):original;
   if(element.getAttribute(attribute)!==translated)element.setAttribute(attribute,translated);
  }
 });
}

function shell() {
  const navGroups = [
    ["OVERVIEW",["dashboard"]],
    ["STOREFRONT",["products","gallery","services","locations","custom-orders"]],
    ["BUSINESS OPERATIONS",["customers","suppliers","inventory","metal-stock","purchases","pos","exchanges","expenses","karigars","jobs","repairs","accounts"]],
    ["BILLING",["market-rates","gold","bills"]],
    ["BUSINESS & INSIGHTS",["business-reports","media","analytics","settings"]]
  ];
  const links = navGroups.map(([heading,ids]) => `<div class="nav-group"><span class="nav-group-title">${heading}</span>${ids.map(id=>{const item=NAV.find(row=>row[0]===id);return item?`<button type="button" data-page="${id}" class="${state.page===id?"active":""}"><span class="nav-icon">${iconSvg(item[2])}</span><span>${item[1]}</span></button>`:"";}).join("")}</div>`).join("");
  const mobilePrimary=MOBILE_PRIMARY.map(id=>{const item=NAV.find(row=>row[0]===id);return `<button type="button" data-page="${id}" class="${state.page===id?"active":""}">${iconSvg(item[2])}<span>${item[1]}</span></button>`;}).join("");
  const mobileMore=MOBILE_MORE.map(id=>{const item=NAV.find(row=>row[0]===id);return `<button type="button" data-page="${id}">${iconSvg(item[2])}<span>${item[1]}</span></button>`;}).join("");
  const moreIsActive=MOBILE_MORE.includes(state.page);
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="side-brand" href="/">${state.profile?.brandLogoMediaId ? `<img class="side-brand-logo" src="/api/media/${encodeURIComponent(state.profile.brandLogoMediaId)}" alt="">` : ""}<span><strong>SRI HASH</strong><small>OWNER WORKSPACE</small></span></a>
        <div class="side-caption">BUSINESS MANAGEMENT</div>
        <nav class="side-nav" aria-label="Owner navigation">${links}</nav>
        <div class="side-bottom"><a href="/" target="_blank" rel="noopener">↗ View customer website</a><button id="logout-button" type="button">Sign out of owner portal</button></div>
      </aside>
      <main class="admin-main">
        <header class="topbar"><div class="topbar-title"><small>OWNER WORKSPACE / SRI HASH</small><strong id="current-page-title">${NAV.find(item => item[0] === state.page)?.[1] || "Overview"}</strong></div><div class="topbar-right"><label class="admin-theme-control"><span class="sr-only">Owner workspace theme</span><select class="theme-select" id="admin-theme-select" aria-label="Choose owner workspace theme"><option value="forest">Forest</option><option value="ivory">Ivory</option><option value="dark">Midnight</option></select></label><label class="admin-language-control"><span class="sr-only">Owner workspace language</span><select class="theme-select" id="admin-language-select" aria-label="Choose owner workspace language"><option value="en">English</option><option value="te">తెలుగు</option></select></label><div class="owner-pill"><span class="owner-avatar" aria-hidden="true">O</span><span>${esc(state.admin?.email || "Owner")}</span></div><button class="topbar-logout" id="topbar-logout" type="button" aria-label="Sign out of owner portal">Sign out</button></div></header>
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
  const themeSelect=$("#admin-theme-select");
  const applyTheme=theme=>{
    const selected=["forest","ivory","dark"].includes(theme)?theme:"forest";
    document.documentElement.dataset.theme=selected;
    if(themeSelect)themeSelect.value=selected;
    localStorage.setItem("sri-hash-admin-theme",selected);
  };
  applyTheme(localStorage.getItem("sri-hash-admin-theme")||"forest");
  themeSelect?.addEventListener("change",event=>applyTheme(event.target.value));
  const languageSelect=$("#admin-language-select");
  applyAdminLanguage();
  languageSelect?.addEventListener("change",event=>{localStorage.setItem("sri-hash-admin-language",event.target.value==="te"?"te":"en");applyAdminLanguage();});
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
  const shortcuts=[
    ["products","Add jewellery design","Publish or update a customer-facing catalogue item.","gem"],
    ["media","Upload photographs","Manage product, gallery and brand media.","image"],
    ["bills","Create customer bill","Calculate, attach photos and save a branded bill.","file-text"],
    ["settings","Update business profile","Change logo, contact details and social links.","settings"]
  ];
  return `
    ${pageHeader("OWNER OVERVIEW","Your business workspace","A clear starting point for the storefront, customer content and billing.",'<a class="dashboard-storefront-link" href="/" target="_blank" rel="noopener">View customer website ↗</a>')}
    <section class="dashboard-intro">
      <div><span class="dashboard-kicker">SRI HASH JEWELLERS · OWNER CONSOLE</span><h2>Manage the details.<br><em>Keep the experience polished.</em></h2><p>Use the workflow below to keep the customer website current and handle day-to-day shop billing.</p></div>
      <div class="dashboard-intro-mark" aria-hidden="true"><span>SH</span><small>OWNER</small></div>
    </section>
    <div class="stat-grid dashboard-stat-grid">
      <article class="stat-card"><div class="stat-label">Website views · 30 days</div><div class="stat-value">${Number(stats.pageViews30d||0).toLocaleString("en-IN")}</div><div class="stat-foot">Opt-in page views</div></article>
      <article class="stat-card"><div class="stat-label">Browser sessions · 30 days</div><div class="stat-value">${Number(stats.uniqueVisitors30d||0).toLocaleString("en-IN")}</div><div class="stat-foot">Session IDs, not verified people</div></article>
      <article class="stat-card"><div class="stat-label">Published designs</div><div class="stat-value">${Number(stats.publishedProducts||0).toLocaleString("en-IN")}</div><div class="stat-foot">Visible on the customer website</div></article>
      <article class="stat-card"><div class="stat-label">Saved bills</div><div class="stat-value">${Number(stats.totalBills||0).toLocaleString("en-IN")}</div><div class="stat-foot">Private estimates and customer bills</div></article>
      <article class="stat-card"><div class="stat-label">Completed custom orders</div><div class="stat-value">${Number(stats.completedCustomOrders||0).toLocaleString("en-IN")}</div><div class="stat-foot">Based on owner records</div></article>
      <article class="stat-card"><div class="stat-label">Featured customer stories</div><div class="stat-value">${Number(stats.featuredCustomerStories||0).toLocaleString("en-IN")}</div><div class="stat-foot">Published with customer permission</div></article>
    </div>
    <section class="panel dashboard-flow-panel">
      <div class="panel-head"><div><span class="dashboard-kicker">RECOMMENDED OWNER WORKFLOW</span><h2>Keep the customer journey up to date</h2></div><small>Four practical steps</small></div>
      <div class="dashboard-flow">
        <article><span>01</span><div><strong>Prepare your media</strong><p>Upload clear jewellery photographs and brand assets.</p><button type="button" data-open-page="media">Open media library ↗</button></div></article>
        <article><span>02</span><div><strong>Publish the collection</strong><p>Add designs, categories and gallery entries for customers to browse.</p><button type="button" data-open-page="products">Manage catalogue ↗</button></div></article>
        <article><span>03</span><div><strong>Keep business details accurate</strong><p>Review the logo, contact links, location and published information.</p><button type="button" data-open-page="settings">Edit business profile ↗</button></div></article>
        <article><span>04</span><div><strong>Create a clear customer bill</strong><p>Enter verified weight, purity, rate, charges, custom notes and payment.</p><button type="button" data-open-page="bills">Create a bill ↗</button></div></article>
      </div>
    </section>
    <div class="dashboard-shortcuts">
      ${shortcuts.map((item,index)=>`<button type="button" class="dashboard-shortcut" data-open-page="${item[0]}"><span class="shortcut-icon">${iconSvg(item[3])}</span><span><strong>${item[1]}</strong><small>${item[2]}</small></span><b>↗</b></button>`).join("")}
    </div>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">CUSTOMER INTERACTIONS</span><h2>Website activity</h2></div><small>Last 30 days</small></div><div class="panel-body"><div class="bar-list">${eventRows||'<p class="subtle">Opt-in activity will appear as customers browse the website.</p>'}</div><p class="subtle dashboard-footnote">Analytics are collected only after visitor consent. Session totals are not verified unique people.</p></div></section>
      <section class="panel dashboard-help-panel"><div class="panel-head"><div><span class="dashboard-kicker">QUICK REFERENCE</span><h2>Where to manage things</h2></div></div><div class="panel-body"><div class="dashboard-link-list">
        <button type="button" data-open-page="market-rates"><span>Market references</span><small>Refresh spot data and set shop-applied rates</small><b>↗</b></button>
        <button type="button" data-open-page="custom-orders"><span>Custom orders & stories</span><small>Track private work and approved customer stories</small><b>↗</b></button>
        <button type="button" data-open-page="analytics"><span>Reports</span><small>Review first-party website activity</small><b>↗</b></button>
      </div></div></section>
    </div>`;
}
function renderProducts() {
  return `
    ${pageHeader("STOREFRONT / CATALOGUE","Jewellery catalogue","Create polished product cards for the customer website. Add the design details, select or upload a photograph, then preview its publication status.")}
    <section class="panel editor-panel product-editor-panel">
      <div class="panel-head"><div><span class="dashboard-kicker">DESIGN EDITOR</span><h2 id="product-editor-title">Add a jewellery design</h2><small>Fields marked * are required.</small></div><span class="pill">PUBLIC CATALOGUE</span></div>
      <div class="panel-body"><form id="product-form" class="form-grid">
        <input type="hidden" name="id">
        <label class="field"><span>Design name *</span><input name="name" required maxlength="120" placeholder="e.g. Antique temple necklace"></label>
        <label class="field"><span>Category *</span><input name="category" required maxlength="60" list="product-category-suggestions" placeholder="e.g. Necklaces"><datalist id="product-category-suggestions"><option value="Necklaces"><option value="Chains"><option value="Rings"><option value="Bangles"><option value="Earrings"><option value="Pendants"><option value="Bridal sets"></datalist></label>
        <label class="field span-two"><span>Customer-facing description</span><textarea name="description" maxlength="800" rows="3" placeholder="Describe the design style, visible details and what customers should ask about. Avoid unverified price or stock claims."></textarea><small class="field-help">This description is shown on the public design details view.</small></label>
        <div class="product-image-workflow span-two">
          <div class="product-image-select"><label class="field"><span>Choose a photo from Media library</span><select name="imageId" id="product-image"><option value="">No photo selected</option></select></label><small class="field-help">Only active public images can be used in the customer catalogue.</small></div>
          <div class="product-photo-upload"><label class="field"><span>Or upload a new photo here</span><input id="product-photo-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif"><small class="field-help">One image · JPG, PNG, WEBP or AVIF · up to 8 MB.</small></label><div class="product-upload-status" id="product-photo-status" role="status" aria-live="polite">Choose an existing image or upload a new one.</div></div>
          <div class="product-image-preview" id="product-image-preview"><div class="product-image-placeholder">PHOTO PREVIEW</div></div>
        </div>
        <label class="field"><span>Display order</span><input name="sortOrder" type="number" min="0" step="1" value="0"><small class="field-help">Lower numbers appear earlier.</small></label>
        <label class="checkline product-publish-check"><input name="published" type="checkbox" checked> Publish this design on the customer website</label>
        <div class="form-actions span-two"><button class="primary-btn" type="submit">Save design</button><button class="secondary-btn" id="reset-product" type="button">Clear form</button><span class="form-inline-status" id="product-save-status" role="status" aria-live="polite"></span></div>
      </form></div>
    </section>
    <section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">PUBLISHED CONTENT</span><h2>All catalogue designs</h2></div><small>${state.products.length} records</small></div><div class="panel-body"><div class="item-list">${state.products.map(item => `
      <div class="list-item product-admin-row"><div class="item-main">${item.imageUrl ? `<img class="item-thumb" src="${esc(item.imageUrl)}" alt="" loading="lazy">` : '<div class="item-thumb">SH</div>'}<div><div class="item-title">${esc(item.name)}</div><div class="item-meta">${esc(item.category)} · ${item.published?"Published":"Hidden"}</div></div></div><div class="item-actions"><button class="action-btn" data-edit-product="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-product="${esc(item.id)}">Delete</button></div></div>`).join("") || '<div class="blank-state"><strong>No designs yet</strong>Add your first design using the editor above.</div>'}</div></div></section>`;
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
  const form=$("#product-form");
  const select=$("#product-image");
  const previewHost=$("#product-image-preview");
  const uploadInput=$("#product-photo-upload");
  const uploadStatus=$("#product-photo-status");
  const saveStatus=$("#product-save-status");
  const showSelectedPhoto=()=>{
    const selected=state.media.find(media=>media.id===select?.value);
    if(!previewHost)return;
    previewHost.innerHTML=selected
      ? '<img src="'+esc(selected.url||('/api/media/'+selected.id))+'" alt="Selected product photo preview"><span>SELECTED PHOTO</span>'
      : '<div class="product-image-placeholder">PHOTO PREVIEW</div>';
  };
  select?.addEventListener("change",showSelectedPhoto);
  uploadInput?.addEventListener("change",async()=>{
    const file=uploadInput.files?.[0];
    if(!file)return;
    if(!["image/jpeg","image/png","image/webp","image/avif"].includes(file.type)){
      uploadStatus.textContent="Choose a JPG, PNG, WEBP or AVIF image.";uploadInput.value="";return;
    }
    if(file.size>8*1024*1024){
      uploadStatus.textContent="The selected image is larger than 8 MB.";uploadInput.value="";return;
    }
    uploadInput.disabled=true;uploadStatus.textContent="Optimizing and uploading image…";
    try{
      const payload=await prepareMediaUpload([file]);
      const result=await api("admin/media",{method:"POST",body:payload});
      const created=result.media?.[0];
      if(!created?.id)throw new Error("The upload finished without returning a media ID.");
      await refreshMedia();
      select.value=created.id;
      showSelectedPhoto();
      uploadStatus.textContent="Uploaded and selected: "+(created.fileName||file.name);
      notify("Product photograph uploaded and selected.");
    }catch(error){uploadStatus.textContent=error.message;notify(error.message);}
    finally{uploadInput.disabled=false;}
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(form).entries());
    values.published=form.elements.published.checked;
    values.sortOrder=Number(values.sortOrder||0);
    const submit=form.querySelector('button[type="submit"]');
    submit.disabled=true;submit.textContent=values.id?"Saving changes…":"Publishing design…";
    if(saveStatus)saveStatus.textContent="Saving catalogue record…";
    try{
      if(values.id)await api(`admin/products/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});
      else await api("admin/products",{method:"POST",body:JSON.stringify(values)});
      const latest=await api("admin/products");state.products=latest.products||[];
      notify("Catalogue design saved.");
      navigate("products");
    }catch(error){if(saveStatus)saveStatus.textContent=error.message;notify(error.message);}
    finally{if(submit.isConnected){submit.disabled=false;submit.textContent="Save design";}}
  });
  $("#reset-product").addEventListener("click",()=>{
    form.reset();form.elements.id.value="";$("#product-editor-title").textContent="Add a jewellery design";
    if(uploadInput)uploadInput.value="";
    if(uploadStatus)uploadStatus.textContent="Choose an existing image or upload a new one.";
    if(saveStatus)saveStatus.textContent="";
    showSelectedPhoto();
  });
  root.querySelectorAll("[data-edit-product]").forEach(button=>button.addEventListener("click",()=>{
    const item=state.products.find(row=>row.id===button.dataset.editProduct);if(!item)return;
    form.elements.id.value=item.id;form.elements.name.value=item.name;form.elements.category.value=item.category;
    form.elements.description.value=item.description;form.elements.sortOrder.value=item.sortOrder;
    form.elements.published.checked=item.published;form.elements.imageId.value=item.imageId||"";
    $("#product-editor-title").textContent="Edit jewellery design";
    if(uploadStatus)uploadStatus.textContent="Replace the selected photo or keep the current one.";
    showSelectedPhoto();form.scrollIntoView({behavior:"smooth",block:"center"});
  }));
  root.querySelectorAll("[data-delete-product]").forEach(button=>button.addEventListener("click",async()=>{
    const item=state.products.find(row=>row.id===button.dataset.deleteProduct);
    if(!item||!confirm(`Delete “${item.name}” from the catalogue? Its uploaded photo will remain in Media library.`))return;
    const original=button.textContent;button.disabled=true;button.textContent="Deleting…";
    try{
      await api(`admin/products/${encodeURIComponent(item.id)}`,{method:"DELETE"});
      const latest=await api("admin/products");state.products=latest.products||[];
      navigate("products");notify("Design removed from the catalogue.");
    }catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
  showSelectedPhoto();
}
function renderServices() {
  return `
    ${pageHeader("STOREFRONT / SERVICES","Services & craftsmanship","Describe the services your business actually offers. Published service cards appear on the public storefront.")}
    <div class="workflow-steps"><article><span>01</span><div><strong>Name the service</strong><small>Use a clear customer-facing title.</small></div></article><article><span>02</span><div><strong>Explain it simply</strong><small>Describe what the shop provides without unsupported claims.</small></div></article><article><span>03</span><div><strong>Publish when ready</strong><small>Only published services appear on the website.</small></div></article></div>
    <section class="panel editor-panel"><div class="panel-head"><div><span class="dashboard-kicker">SERVICE EDITOR</span><h2 id="service-form-title">Add a service</h2></div></div><div class="panel-body"><form id="service-form" class="form-grid"><input type="hidden" name="id">
      <label class="field"><span>Service title *</span><input name="title" required maxlength="100"></label>
      <label class="field"><span>Icon key</span><select name="icon"><option value="gem">Gem</option><option value="layers">Layers</option><option value="wrench">Service</option><option value="package-check">Delivery</option><option value="sparkles">Sparkles</option></select></label>
      <label class="field span-two"><span>Description</span><textarea name="description" maxlength="800"></textarea></label>
      <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
      <label class="checkline"><input name="published" type="checkbox" checked> Show on website</label>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save service</button><button class="secondary-btn" id="reset-service" type="button">Clear</button><span id="service-save-status" class="form-inline-status" role="status"></span></div></form></div></section>
    <section class="panel"><div class="panel-head"><h2>Services</h2><small>${state.services.length} records</small></div><div class="panel-body"><div class="item-list">${state.services.map(item=>`<div class="list-item"><div><div class="item-title">${esc(item.title)}</div><div class="item-meta">${esc(item.description)} · ${item.published?"Published":"Hidden"}</div></div><div class="item-actions"><button class="action-btn" data-edit-service="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-service="${esc(item.id)}">Delete</button></div></div>`).join("")||'<div class="blank-state">No services configured.</div>'}</div></div></section>`;
}
function bindServiceForm() {
  const form=$("#service-form"),status=$("#service-save-status");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());values.published=form.elements.published.checked;values.sortOrder=Number(values.sortOrder||0);
    const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Saving service…";
    if(status)status.textContent="Saving…";
    try{if(values.id)await api(`admin/services/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});else await api("admin/services",{method:"POST",body:JSON.stringify(values)});const latest=await api("admin/services");state.services=latest.services||[];navigate("services");notify("Service saved.");}
    catch(error){if(status)status.textContent=error.message;notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent="Save service";}}
  });
  $("#reset-service").addEventListener("click",()=>{form.reset();form.elements.id.value="";$("#service-form-title").textContent="Add a service";if(status)status.textContent="";});
  root.querySelectorAll("[data-edit-service]").forEach(button=>button.addEventListener("click",()=>{const item=state.services.find(row=>row.id===button.dataset.editService);if(!item)return;form.elements.id.value=item.id;form.elements.title.value=item.title;form.elements.icon.value=item.icon;form.elements.description.value=item.description;form.elements.sortOrder.value=item.sortOrder;form.elements.published.checked=item.published;$("#service-form-title").textContent="Edit service";form.scrollIntoView({behavior:"smooth",block:"center"});}));
  root.querySelectorAll("[data-delete-service]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Delete this service?"))return;const original=button.textContent;button.disabled=true;button.textContent="Deleting…";try{await api(`admin/services/${encodeURIComponent(button.dataset.deleteService)}`,{method:"DELETE"});const latest=await api("admin/services");state.services=latest.services||[];navigate("services");notify("Service deleted.");}catch(error){notify(error.message);}finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}}));
}
function renderLocations() {
  return `
    ${pageHeader("STOREFRONT / VISIT","Locations & hours","Keep address, phone, directions and opening hours clear so customers know how to reach the shop.")}
    <div class="notice">Keep location details accurate. Customers see published entries on the website. Leave optional details blank rather than adding unverified information.</div>
    <section class="panel editor-panel"><div class="panel-head"><div><span class="dashboard-kicker">LOCATION EDITOR</span><h2 id="location-form-title">Add a location</h2></div></div><div class="panel-body"><form id="location-form" class="form-grid"><input type="hidden" name="id">
      <label class="field"><span>Location name *</span><input name="title" required maxlength="100" placeholder="Main location / service area"></label>
      <label class="field"><span>Contact phone</span><input name="phone" maxlength="30" placeholder="+91…"></label>
      <label class="field span-two"><span>Full address / service area</span><textarea name="address" maxlength="300" placeholder="Enter a real address only when confirmed"></textarea></label>
      <label class="field span-two"><span>Google Maps directions URL</span><input name="mapUrl" type="url" maxlength="500" placeholder="https://maps.google.com/…"></label>
      <label class="field"><span>Business hours</span><input name="hours" maxlength="120" placeholder="Contact via WhatsApp or social media"></label>
      <label class="field"><span>Display order</span><input name="sortOrder" type="number" value="0"></label>
      <label class="checkline span-two"><input name="published" type="checkbox" checked> Show on website</label>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save location</button><button class="secondary-btn" id="reset-location" type="button">Clear</button><span id="location-save-status" class="form-inline-status" role="status"></span></div>
    </form></div></section>
    <section class="panel"><div class="panel-head"><h2>Saved locations</h2><small>${state.locations.length} records</small></div><div class="panel-body"><div class="item-list">${state.locations.map(item=>`<div class="list-item"><div><div class="item-title">${esc(item.title)}</div><div class="item-meta">${esc(item.address)} · ${esc(item.hours)}</div></div><div class="item-actions"><button class="action-btn" data-edit-location="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-location="${esc(item.id)}">Delete</button></div></div>`).join("")||'<div class="blank-state">No locations saved.</div>'}</div></div></section>`;
}
function bindLocationForm() {
  const form=$("#location-form"),status=$("#location-save-status");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());values.published=form.elements.published.checked;values.sortOrder=Number(values.sortOrder||0);
    const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Saving location…";if(status)status.textContent="Saving…";
    try{if(values.id)await api(`admin/locations/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});else await api("admin/locations",{method:"POST",body:JSON.stringify(values)});const latest=await api("admin/locations");state.locations=latest.locations||[];navigate("locations");notify("Location saved.");}
    catch(error){if(status)status.textContent=error.message;notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent="Save location";}}
  });
  $("#reset-location").addEventListener("click",()=>{form.reset();form.elements.id.value="";$("#location-form-title").textContent="Add a location";if(status)status.textContent="";});
  root.querySelectorAll("[data-edit-location]").forEach(button=>button.addEventListener("click",()=>{const item=state.locations.find(row=>row.id===button.dataset.editLocation);if(!item)return;for(const key of ["id","title","phone","address","mapUrl","hours","sortOrder"])form.elements[key].value=item[key]??"";form.elements.published.checked=item.published;$("#location-form-title").textContent="Edit location";form.scrollIntoView({behavior:"smooth",block:"center"});}));
  root.querySelectorAll("[data-delete-location]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("Delete this location?"))return;const original=button.textContent;button.disabled=true;button.textContent="Deleting…";try{await api(`admin/locations/${encodeURIComponent(button.dataset.deleteLocation)}`,{method:"DELETE"});const latest=await api("admin/locations");state.locations=latest.locations||[];navigate("locations");notify("Location deleted.");}catch(error){notify(error.message);}finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}}));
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
async function refreshMediaUsage(usage) {
  usage=usage||await api("admin/media/usage");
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
  const [active,trash,usage]=await Promise.all([api("admin/media"),api("admin/media/trash"),api("admin/media/usage")]);
  state.media=active.media||[];state.mediaTrash=trash.media||[];
  await refreshMediaUsage(usage);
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
      
      notify(result.warning||"Media metadata saved.");
    } catch(error) { notify(error.message); }
  }));
}
function bindMediaDelete() {
  root.querySelectorAll("[data-delete-media]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Move this file to Trash? It will be hidden from the website. You can restore it later."))return;
    const original=button.textContent;button.disabled=true;button.textContent="Moving…";
    try{await api(`admin/media/${encodeURIComponent(button.dataset.deleteMedia)}`,{method:"DELETE"});await refreshMediaGrid();notify("Media moved to Trash.");}
    catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
}
function bindMediaTrash() {
  root.querySelectorAll("[data-restore-media]").forEach(button=>button.addEventListener("click",async()=>{
    const original=button.textContent;button.disabled=true;button.textContent="Restoring…";
    try{await api(`admin/media/${encodeURIComponent(button.dataset.restoreMedia)}/restore`,{method:"POST",body:"{}"});await refreshMediaGrid();notify("Media restored.");}
    catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
  root.querySelectorAll("[data-permanent-media]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Permanently delete this trashed file from R2? This cannot be undone."))return;
    const original=button.textContent;button.disabled=true;button.textContent="Deleting…";
    try{await api(`admin/media/${encodeURIComponent(button.dataset.permanentMedia)}/permanent`,{method:"DELETE"});await refreshMediaGrid();notify("Media permanently deleted.");}
    catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
  const emptyTrashButton=$("#empty-media-trash");
  if(emptyTrashButton) emptyTrashButton.onclick=async()=>{
    if(!state.mediaTrash.length)return;
    if(!confirm(`Permanently delete all ${state.mediaTrash.length} files in Trash from R2? This cannot be undone.`))return;
    const original=emptyTrashButton.textContent;emptyTrashButton.disabled=true;emptyTrashButton.textContent="Deleting all…";
    try{const result=await api("admin/media/trash/empty",{method:"POST",body:"{}"});await refreshMediaGrid();notify(result.failedCount?`Deleted ${result.deleted||0} files; ${result.failedCount} could not be deleted. Retry those items individually.`:`Permanently deleted ${result.deleted||0} files.`);}
    catch(error){notify(error.message);}
    finally{if(emptyTrashButton.isConnected){emptyTrashButton.disabled=false;emptyTrashButton.textContent=original;}}
  };
}
function bindMediaForm() {
  const form=$("#media-form");
  form.addEventListener("submit",async event=>{
    event.preventDefault();const button=$("button[type=submit]",form),status=$("#media-status");
    button.disabled=true;status.textContent="Uploading…";
    try{const input=$("#media-files");const data=await prepareMediaUpload([...input.files]);status.textContent="Compressing images and uploading…";await api("admin/media",{method:"POST",body:data});form.reset();statusMessage(status,"Upload complete. Supported images were optimized and thumbnails generated.",true);await refreshMediaGrid();}
    catch(error){statusMessage(status,error.message);}
    finally{button.disabled=false;}
  });
}
function renderGallery() {
  const mediaOptions=state.media.filter(item=>item.visibility==="public").map(item=>`<option value="${esc(item.id)}">${esc(item.file_name)} · ${esc(item.content_type)}</option>`).join("");
  return `
    ${pageHeader("STOREFRONT / GALLERY","Visual gallery","Build the public photo and video gallery from approved public media. Upload files once, then reuse them across the storefront.",'<button type="button" class="secondary-btn" data-open-page="media">Open media library ↗</button>')}
    <div class="workflow-steps"><article><span>01</span><div><strong>Upload media</strong><small>Add the image or video to Media library and mark it public.</small></div></article><article><span>02</span><div><strong>Describe the item</strong><small>Add a useful title and a short accurate caption.</small></div></article><article><span>03</span><div><strong>Publish</strong><small>Choose whether the item appears in the customer gallery.</small></div></article></div>
    <section class="panel editor-panel"><div class="panel-head"><div><span class="dashboard-kicker">GALLERY EDITOR</span><h2 id="gallery-form-title">Add a gallery item</h2><small>Only active public media can be published.</small></div><span class="pill">CUSTOMER VIEW</span></div>
      <div class="panel-body"><form id="gallery-form" class="form-grid">
        <input type="hidden" name="id">
        <div class="gallery-media-workflow span-two">
          <label class="field"><span>Choose existing public media *</span><select name="mediaId" id="gallery-media-select" required><option value="">Choose an image or video</option>${mediaOptions}</select><small class="field-help">Only active public files appear here.</small></label>
          <label class="field"><span>Or upload a new image / video</span><input id="gallery-media-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm"><small class="field-help">Images up to 8 MB · videos up to 15 MB.</small><small id="gallery-upload-status" class="form-inline-status" role="status" aria-live="polite">Choose existing media or upload a new file.</small></label>
          <div class="gallery-media-preview span-two" id="gallery-media-preview"><span>Select a media file to preview it here.</span></div>
        </div>
        <label class="field"><span>Gallery title</span><input name="title" maxlength="120" placeholder="e.g. Traditional craftsmanship"></label>
        <label class="field"><span>Display order</span><input name="sortOrder" type="number" min="0" value="0"><small class="field-help">Lower numbers appear first.</small></label>
        <label class="field span-two"><span>Customer-facing caption</span><textarea name="caption" maxlength="500" rows="2" placeholder="A short, accurate caption about this photograph or video."></textarea></label>
        <label class="checkline span-two"><input name="published" type="checkbox" checked> Publish this item on the customer website</label>
        <div class="form-actions span-two"><button class="primary-btn" type="submit">Save gallery item</button><button class="secondary-btn" id="reset-gallery" type="button">Clear form</button><span id="gallery-save-status" class="form-inline-status" role="status"></span></div>
      </form></div>
    </section>
    <section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">PUBLISHED CONTENT</span><h2>Gallery items</h2></div><small>${state.gallery.length} records</small></div><div class="panel-body"><div class="item-list">
      ${state.gallery.map(item=>`<div class="list-item"><div class="item-main">${item.contentType.startsWith("image/")?`<img class="item-thumb" src="${esc(item.url)}" alt="" loading="lazy">`:'<div class="item-thumb">▶</div>'}<div><div class="item-title">${esc(item.title||item.fileName)}</div><div class="item-meta">${esc(item.caption||item.fileName)} · ${item.published?"Published":"Hidden"}</div></div></div><div class="item-actions"><button class="action-btn" data-edit-gallery="${esc(item.id)}">Edit</button><button class="action-btn danger" data-delete-gallery="${esc(item.id)}">Delete</button></div></div>`).join("")||'<div class="blank-state"><strong>No gallery items yet</strong>Upload a photo or video in Media library, then add it here.</div>'}
    </div></div></section>`;
}
async function refreshGallery() {
  const result = await api("admin/gallery");
  state.gallery = result.gallery || [];
}
function bindGalleryForm() {
  const form=$("#gallery-form"),mediaSelect=$("#gallery-media-select"),preview=$("#gallery-media-preview"),saveStatus=$("#gallery-save-status");
  const uploadInput=$("#gallery-media-upload"),uploadStatus=$("#gallery-upload-status");
  const showPreview=()=>{
    const media=state.media.find(item=>item.id===mediaSelect?.value);
    if(!preview)return;
    if(!media){preview.innerHTML="<span>Select a media file to preview it here.</span>";return;}
    const url=media.url||("/api/media/"+encodeURIComponent(media.id));
    preview.innerHTML=media.content_type.startsWith("image/")
      ?'<img src="'+esc(url)+'" alt="Selected gallery preview"><small>'+esc(media.file_name)+'</small>'
      :'<video src="'+esc(url)+'" controls playsinline preload="metadata"></video><small>'+esc(media.file_name)+'</small>';
  };
  mediaSelect?.addEventListener("change",showPreview);
  uploadInput?.addEventListener("change",async()=>{
    const file=uploadInput.files?.[0];if(!file)return;
    const allowed=["image/jpeg","image/png","image/webp","image/avif","video/mp4","video/webm"];
    if(!allowed.includes(file.type)){uploadStatus.textContent="Choose JPG, PNG, WEBP, AVIF, MP4 or WEBM.";uploadInput.value="";return;}
    const limit=file.type.startsWith("video/")?15*1024*1024:8*1024*1024;
    if(file.size>limit){uploadStatus.textContent="The selected file exceeds the "+(limit/1024/1024)+" MB limit.";uploadInput.value="";return;}
    uploadInput.disabled=true;uploadStatus.textContent="Optimizing and uploading to public Media library…";
    try{
      const prepared=await prepareMediaUpload([file]);
      const result=await api("admin/media",{method:"POST",body:prepared});
      const media=result.media?.[0];if(!media?.id)throw new Error("Upload finished without a saved media ID.");
      await refreshMedia();
      if(![...mediaSelect.options].some(option=>option.value===media.id)){
        const option=document.createElement("option");option.value=media.id;option.textContent=media.fileName||file.name;mediaSelect.appendChild(option);
      }
      mediaSelect.value=media.id;showPreview();
      uploadStatus.textContent="Uploaded and selected: "+(media.fileName||file.name);
      notify("Gallery media uploaded and selected.");
    }catch(error){uploadStatus.textContent=error.message;notify(error.message);}
    finally{uploadInput.disabled=false;}
  });
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const values=Object.fromEntries(new FormData(form).entries());
    values.published=form.elements.published.checked;values.sortOrder=Number(values.sortOrder||0);
    const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Saving gallery item…";
    if(saveStatus)saveStatus.textContent="Saving…";
    try{
      if(values.id)await api(`admin/gallery/${encodeURIComponent(values.id)}`,{method:"PUT",body:JSON.stringify(values)});
      else await api("admin/gallery",{method:"POST",body:JSON.stringify(values)});
      navigate("gallery");notify("Gallery item saved.");
    }catch(error){if(saveStatus)saveStatus.textContent=error.message;notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent="Save gallery item";}}
  });
  $("#reset-gallery").addEventListener("click",()=>{
    form.reset();form.elements.id.value="";$("#gallery-form-title").textContent="Add a gallery item";
    if(uploadInput)uploadInput.value="";
    if(uploadStatus)uploadStatus.textContent="Choose existing media or upload a new file.";
    if(saveStatus)saveStatus.textContent="";showPreview();
  });
  root.querySelectorAll("[data-edit-gallery]").forEach(button=>button.addEventListener("click",()=>{
    const item=state.gallery.find(row=>row.id===button.dataset.editGallery);if(!item)return;
    form.elements.id.value=item.id;form.elements.mediaId.value=item.mediaId;form.elements.title.value=item.title||"";
    form.elements.caption.value=item.caption||"";form.elements.sortOrder.value=item.sortOrder;form.elements.published.checked=item.published;
    $("#gallery-form-title").textContent="Edit gallery item";showPreview();form.scrollIntoView({behavior:"smooth",block:"center"});
  }));
  root.querySelectorAll("[data-delete-gallery]").forEach(button=>button.addEventListener("click",async()=>{
    const item=state.gallery.find(row=>row.id===button.dataset.deleteGallery);
    if(!item||!confirm("Remove this item from the website gallery? The uploaded media file will remain in the media library."))return;
    const original=button.textContent;button.disabled=true;button.textContent="Deleting…";
    try{await api(`admin/gallery/${encodeURIComponent(item.id)}`,{method:"DELETE"});navigate("gallery");notify("Gallery item removed.");}
    catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
  showPreview();
}
function renderMarketRates() {
  const configured=Boolean(state.marketRatesConfigured);
  const refresh=state.marketRefresh||{};
  const fmtTime=value=>value?new Date(value).toLocaleString("en-IN",{dateStyle:"medium",timeStyle:"short"}):"Not recorded";
  const refreshCard='<section class="panel market-refresh-status"><div class="panel-head"><h2>Refresh activity</h2><span class="pill">'+esc(nice(refresh.lastStatus||"never"))+'</span></div><div class="panel-body"><div class="market-refresh-meta"><span>Last attempt</span><strong>'+esc(fmtTime(refresh.lastAttemptAt))+'</strong><span>Last successful refresh</span><strong>'+esc(fmtTime(refresh.lastSuccessAt))+'</strong><span>Last error code</span><strong>'+esc(refresh.lastErrorCode||"None")+'</strong></div><small class="field-help">The server enforces one refresh attempt per 10 minutes, including failed provider requests and concurrent clicks.</small></div></section>';
  const cards=state.marketRates.map(rate=>`<article class="panel market-rate-card"><div class="panel-head"><div><h2>${esc(nice(rate.metal))}</h2><small>${esc(rate.source||"GoldAPI.dev spot")}</small></div><span class="pill">${rate.spotPrice?"Fresh quote":rate.fetchedAt?"Stale quote":"Not refreshed"}</span></div><div class="panel-body"><div class="market-spot"><span>Market reference · INR / g</span><strong>${rate.spotPrice?new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(rate.spotPrice):"—"}</strong><small>Provider timestamp: ${esc(rate.sourceTimestamp||"Not available")}</small><small>Fetched: ${esc(rate.fetchedAt||"Never")}</small></div><label class="field"><span>Business rate · ₹ per gram</span><input type="number" min="0.01" step="0.01" data-business-rate="${esc(rate.metal)}" value="${rate.businessRate??""}" placeholder="Owner-approved rate"></label><label class="field"><span>${rate.metal==="gold"?"Gold business-rate basis":"999 "+nice(rate.metal)+" business-rate basis"}</span><select data-rate-basis="${esc(rate.metal)}"><option value="24k999" ${(rate.businessRateBasis||"24k999")==="24k999"?"selected":""}>${rate.metal==="gold"?"24K / 999 reference":"999 pure-metal reference"}</option><option value="selected_purity" ${rate.businessRateBasis==="selected_purity"?"selected":""}>Already matches selected purity</option></select></label><label class="checkline"><input type="checkbox" data-public-rate="${esc(rate.metal)}" ${rate.publicEnabled?"checked":""}> Show this metal on the customer website</label><small class="field-help">Business rate last updated: ${esc(rate.businessRateUpdatedAt||"Not set")}</small><button class="primary-btn" type="button" data-save-metal="${esc(rate.metal)}">Save ${esc(nice(rate.metal))} settings</button></div></article>`).join("");
  return pageHeader("MARKET DATA","Precious-metal rates","Review reference prices separately from the shop's own billing rates. Live refresh requires a valid provider key.",'<button class="primary-btn" type="button" id="refresh-market-rates" ${configured?"":"disabled title=\"Add the GoldAPI.dev key to enable live refresh\""}>Refresh live rates ↻</button>')+
    (configured?'<div class="notice success market-provider-setup"><strong>Provider key is configured.</strong><p>Use Refresh live rates to verify the provider response and request a complete four-metal INR-per-gram snapshot. Refresh attempts are limited by a 10-minute cooldown.</p></div>':'<div class="notice warning market-provider-setup"><strong>Live provider is not connected.</strong><p>The Worker cannot fetch genuine live prices until a valid GoldAPI.dev key is stored as the Cloudflare Worker secret <code>GOLDAPI_DEV_API_KEY</code>. You can still save and use shop-entered rates below.</p><p><a href="https://goldapi.dev/" target="_blank" rel="noopener">Open GoldAPI.dev account ↗</a></p><p>After recovering or creating your key, run <code>npx wrangler secret put GOLDAPI_DEV_API_KEY --config wrangler.toml</code> in your project terminal, then deploy the Worker. Never paste the key into source code.</p></div>')+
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
  return pageHeader("CUSTOMER RELATIONSHIPS","Custom orders & stories","Record bespoke jewellery work handled through the shop, WhatsApp or in person. Only completed work with explicit customer permission can be published.",'<button type="button" class="secondary-btn" data-open-page="media">Open media library ↗</button>')+
    `<div class="stat-grid"><article class="stat-card"><div class="stat-label">Recorded custom orders</div><div class="stat-value">${orders.length}</div><div class="stat-foot">All statuses</div></article><article class="stat-card"><div class="stat-label">Completed orders</div><div class="stat-value">${completed}</div><div class="stat-foot">Based on owner records</div></article><article class="stat-card"><div class="stat-label">Published stories</div><div class="stat-value">${stories}</div><div class="stat-foot">Customer consent recorded</div></article></div>
    <section class="panel editor-panel"><div class="panel-head"><h2 id="custom-order-form-title">Add a custom order / customer story</h2><small>Internal customer details stay private</small></div><form id="custom-order-form" class="form-grid"><input type="hidden" name="id">
      <div class="workflow-group-heading span-two"><span>01</span><div><strong>Customer & order details</strong><small>Private contact information and internal progress tracking.</small></div></div>
      <label class="field"><span>Customer full name · private</span><input name="customerName" maxlength="120" required></label>
      <label class="field"><span>Customer phone · private</span><input name="customerPhone" type="tel" maxlength="20" required></label>
      <label class="field"><span>Public display label</span><input name="customerDisplayName" maxlength="100" value="Customer" placeholder="e.g. Customer from Bhimavaram"></label>
      <label class="field"><span>Design / custom work title</span><input name="designTitle" maxlength="160" required></label>
      <label class="field"><span>Order status</span><select name="status"><option value="enquiry">Enquiry</option><option value="accepted">Accepted</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label>
      <div class="workflow-group-heading span-two"><span>02</span><div><strong>Design media</strong><small>Select public media or upload a cleared photo/video directly in this form after customer permission is confirmed.</small></div></div>
      <div class="custom-media-workflow span-two">
        <div class="custom-media-column">
          <label class="field"><span>Customer photo / design image</span><select name="imageMediaId" id="custom-order-image"><option value="">No image selected</option>${imageOptions}</select></label>
          <label class="field"><span>Or upload a new photo here</span><input id="custom-order-image-upload" type="file" accept="image/jpeg,image/png,image/webp,image/avif"><small class="field-help">JPG, PNG, WEBP or AVIF · maximum 8 MB.</small></label>
          <div id="custom-order-image-preview" class="custom-media-preview"><span>Photo preview</span></div>
          <small id="custom-order-image-status" class="form-inline-status" role="status" aria-live="polite">Choose an existing photo or upload one.</small>
        </div>
        <div class="custom-media-column">
          <label class="field"><span>Customer video / making video</span><select name="videoMediaId" id="custom-order-video"><option value="">No video selected</option>${videoOptions}</select></label>
          <label class="field"><span>Or upload a new video here</span><input id="custom-order-video-upload" type="file" accept="video/mp4,video/webm"><small class="field-help">MP4 or WEBM · maximum 15 MB.</small></label>
          <div id="custom-order-video-preview" class="custom-media-preview"><span>Video preview</span></div>
          <small id="custom-order-video-status" class="form-inline-status" role="status" aria-live="polite">Choose an existing video or upload one.</small>
        </div>
      </div>
      <div class="workflow-group-heading span-two"><span>03</span><div><strong>Private notes & publication permission</strong><small>Internal notes stay private. A public story requires explicit customer consent and completed order status.</small></div></div>
      <label class="field span-two"><span>Private design notes</span><textarea name="designNotes" maxlength="1200" rows="2"></textarea></label>
      <label class="field span-two"><span>Customer feedback · approved wording only</span><textarea name="customerFeedback" maxlength="1200" rows="3"></textarea></label>
      <label class="checkline span-two"><input name="publicConsent" type="checkbox"> Customer explicitly agreed to publish their selected story, feedback and attached media</label>
      <label class="checkline span-two"><input name="published" type="checkbox"> Publish this story on the customer website (requires completed status and consent)</label>
      <div class="notice warning span-two">Customer photos and videos uploaded here are added to the public Media library. Obtain explicit permission before uploading. Publishing the story still requires completed status and the consent checkbox. If permission is withdrawn later, remove the media references from the order/story before moving the file to Trash.</div>
      <div class="form-actions span-two"><button class="primary-btn" type="submit">Save custom order</button><button class="secondary-btn" type="reset" id="reset-custom-order">Reset form</button><span id="custom-order-save-status" class="form-inline-status" role="status" aria-live="polite"></span></div>
    </form></section>
    <section class="panel"><div class="panel-head"><h2>Custom order records</h2><small>${orders.length} records</small></div><div class="panel-body"><div class="item-list">${rows||'<div class="blank-state">No custom orders recorded yet.</div>'}</div></div></section>`;
}
function bindCustomOrders() {
  const form=$("#custom-order-form"),saveStatus=$("#custom-order-save-status");
  const imageSelect=$("#custom-order-image"),videoSelect=$("#custom-order-video");
  const imagePreview=$("#custom-order-image-preview"),videoPreview=$("#custom-order-video-preview");
  const previewMedia=(select,host)=>{
    const media=state.media.find(item=>item.id===select?.value);
    if(!host)return;
    if(!media){host.innerHTML="<span>"+(select===imageSelect?"Photo preview":"Video preview")+"</span>";return;}
    const url=media.url||("/api/media/"+encodeURIComponent(media.id));
    host.innerHTML=media.content_type.startsWith("video/")
      ?'<video src="'+esc(url)+'" controls playsinline preload="metadata"></video><small>'+esc(media.file_name)+'</small>'
      :'<img src="'+esc(url)+'" alt="Selected customer media preview"><small>'+esc(media.file_name)+'</small>';
  };
  imageSelect?.addEventListener("change",()=>previewMedia(imageSelect,imagePreview));
  videoSelect?.addEventListener("change",()=>previewMedia(videoSelect,videoPreview));
  form.elements.publicConsent.addEventListener("change",()=>{
    const allowed=form.elements.publicConsent.checked;
    ["custom-order-image-upload","custom-order-video-upload"].forEach(id=>{
      const input=$("#"+id);if(input)input.disabled=!allowed;
    });
    if(!allowed){
      if(imageSelect.value||videoSelect.value){
        // These assets are public Media-library objects. When permission is
        // withdrawn, remove their links from the customer-order record first.
        imageSelect.value="";videoSelect.value="";
        form.elements.published.checked=false;
        previewMedia(imageSelect,imagePreview);previewMedia(videoSelect,videoPreview);
        if(saveStatus)saveStatus.textContent="Customer permission was withdrawn. Save this order to remove its public-media references; then move unused files to Media Trash.";
      }
      $("#custom-order-image-status").textContent="Public upload is locked until customer permission is confirmed.";
      $("#custom-order-video-status").textContent="Public upload is locked until customer permission is confirmed.";
    }else{
      $("#custom-order-image-status").textContent="Permission confirmed. You may upload an approved photo.";
      $("#custom-order-video-status").textContent="Permission confirmed. You may upload an approved video.";
    }
  });
  ["custom-order-image-upload","custom-order-video-upload"].forEach(id=>{const input=$("#"+id);if(input)input.disabled=!form.elements.publicConsent.checked;});
  const uploadFor=async({inputId,select,preview,statusId,type,maxBytes,types})=>{
    const input=$("#"+inputId),status=$("#"+statusId);
    input?.addEventListener("change",async()=>{
      const file=input.files?.[0];if(!file)return;
      if(!form.elements.publicConsent.checked){
        if(status)status.textContent="Confirm that the customer has explicitly agreed to public use before uploading this media.";
        input.value="";return;
      }
      if(!types.includes(file.type)){if(status)status.textContent="Unsupported file type. Choose "+types.join(" or ")+ ".";input.value="";return;}
      if(file.size>maxBytes){if(status)status.textContent="File exceeds "+(maxBytes/1024/1024)+" MB.";input.value="";return;}
      input.disabled=true;if(status)status.textContent="Uploading to the public media library…";
      try{
        const prepared=await prepareMediaUpload([file]);
        const result=await api("admin/media",{method:"POST",body:prepared});
        const media=result.media?.[0];
        if(!media?.id)throw new Error("Upload finished without a media ID.");
        await refreshMedia();
        // The custom-order editor keeps a scoped select list; append the new
        // asset there before selecting it rather than assuming a live option exists.
        if(![...select.options].some(option=>option.value===media.id)){
          const option=document.createElement("option");
          option.value=media.id;option.textContent=media.fileName||file.name;
          select.appendChild(option);
        }
        select.value=media.id;
        previewMedia(select,preview);
        if(status)status.textContent="Uploaded and selected: "+(media.fileName||file.name);
        notify(type+" uploaded and selected.");
      }catch(error){if(status)status.textContent=error.message;notify(error.message);}
      finally{input.disabled=false;}
    });
  };
  uploadFor({inputId:"custom-order-image-upload",select:imageSelect,preview:imagePreview,statusId:"custom-order-image-status",type:"Customer photo",maxBytes:8*1024*1024,types:["image/jpeg","image/png","image/webp","image/avif"]});
  uploadFor({inputId:"custom-order-video-upload",select:videoSelect,preview:videoPreview,statusId:"custom-order-video-status",type:"Customer video",maxBytes:15*1024*1024,types:["video/mp4","video/webm"]});
  form.addEventListener("submit",async event=>{
    event.preventDefault();const values=Object.fromEntries(new FormData(form).entries());
    values.publicConsent=form.elements.publicConsent.checked;values.published=form.elements.published.checked;
    const id=values.id;delete values.id;
    const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="Saving order…";
    if(saveStatus)saveStatus.textContent="Saving customer order and publication preferences…";
    try{
      if(id)await api("admin/custom-orders/"+encodeURIComponent(id),{method:"PUT",body:JSON.stringify(values)});
      else await api("admin/custom-orders",{method:"POST",body:JSON.stringify(values)});
      notify("Custom order saved.");navigate("custom-orders");
    }catch(error){if(saveStatus)saveStatus.textContent=error.message;notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent="Save custom order";}}
  });
  $("#reset-custom-order")?.addEventListener("click",()=>{
    form.elements.id.value="";$("#custom-order-form-title").textContent="Add a custom order / customer story";
    if(saveStatus)saveStatus.textContent="";
    if($("#custom-order-image-upload"))$("#custom-order-image-upload").value="";
    if($("#custom-order-video-upload"))$("#custom-order-video-upload").value="";
    if($("#custom-order-image-status"))$("#custom-order-image-status").textContent="Public upload is locked until customer permission is confirmed.";
    if($("#custom-order-video-status"))$("#custom-order-video-status").textContent="Public upload is locked until customer permission is confirmed.";
    ["custom-order-image-upload","custom-order-video-upload"].forEach(id=>{const input=$("#"+id);if(input)input.disabled=true;});
    previewMedia(imageSelect,imagePreview);previewMedia(videoSelect,videoPreview);
  });
  root.querySelectorAll("[data-edit-custom-order]").forEach(button=>button.addEventListener("click",()=>{
    const item=state.customOrders.find(row=>row.id===button.dataset.editCustomOrder);if(!item)return;
    for(const key of ["id","customer_name","customer_phone","customer_display_name","design_title","design_notes","status","customer_feedback","image_media_id","video_media_id"]) {
      const map={customer_name:"customerName",customer_phone:"customerPhone",customer_display_name:"customerDisplayName",design_title:"designTitle",design_notes:"designNotes",customer_feedback:"customerFeedback",image_media_id:"imageMediaId",video_media_id:"videoMediaId"};
      const field=form.elements[map[key]||key];if(field)field.value=item[key]??"";
    }
    form.elements.publicConsent.checked=item.publicConsent;form.elements.published.checked=item.published;
    previewMedia(imageSelect,imagePreview);previewMedia(videoSelect,videoPreview);
    $("#custom-order-image-status").textContent=item.image_media_id?"Current photo loaded.":"No photo selected.";
    $("#custom-order-video-status").textContent=item.video_media_id?"Current video loaded.":"No video selected.";
    ["custom-order-image-upload","custom-order-video-upload"].forEach(id=>{const input=$("#"+id);if(input)input.disabled=!form.elements.publicConsent.checked;});
    $("#custom-order-form-title").textContent="Edit custom order";form.scrollIntoView({behavior:"smooth",block:"start"});
  }));
  root.querySelectorAll("[data-delete-custom-order]").forEach(button=>button.addEventListener("click",async()=>{
    if(!confirm("Delete this custom order record? This will also remove its public story."))return;
    const original=button.textContent;button.disabled=true;button.textContent="Deleting…";
    try{await api("admin/custom-orders/"+encodeURIComponent(button.dataset.deleteCustomOrder),{method:"DELETE"});notify("Custom order deleted.");navigate("custom-orders");}
    catch(error){notify(error.message);}
    finally{if(button.isConnected){button.disabled=false;button.textContent=original;}}
  }));
}
function renderSettings() {
  const p=state.profile||{};
  const fields=[
    ["businessName","Public business name",p.businessName,"text"],["brandSubtitle","Brand subtitle",p.brandSubtitle,"text"],["tagline","Tagline",p.tagline,"text"],["primaryPhone","Primary contact number",p.primaryPhone,"tel"],
    ["secondaryPhone","Alternate contact number",p.secondaryPhone,"tel"],["whatsappNumber","WhatsApp number · include country code",p.whatsappNumber,"tel"],["email","Business email",p.email,"email"],
    ["address","Public service area / address",p.address,"text"],["hours","Business hours",p.hours,"text"],["mapUrl","Google Maps directions URL",p.mapUrl,"url"],
    ["instagramUrl","Instagram profile URL",p.instagramUrl,"url"],["facebookUrl","Facebook page URL",p.facebookUrl,"url"],
    ["youtubeUrl","YouTube channel URL",p.youtubeUrl,"url"]
  ];
  const legalFields=[
    ["registeredBusinessName","Registered legal name",p.registeredBusinessName,"text"],
    ["tradeName","Trade / shop name",p.tradeName,"text"],["gstin","GSTIN",p.gstin,"text"],
    ["registeredAddress","Registered address (GST certificate)",p.registeredAddress,"text"],
    ["businessState","Registered state",p.businessState,"text"],
    ["businessStateCode","State code (2 digits)",p.businessStateCode,"text"],
    ["businessAddress","Public business address (optional)",p.businessAddress,"text"],
    ["businessPincode","Registered PIN code (6 digits)",p.businessPincode,"text"]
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
        <div class="brand-palette-preview span-two" id="brand-palette-preview"><div class="brand-palette-swatches"><span data-primary-swatch></span><span data-accent-swatch></span></div><div><strong>SRI HASH · Brand palette</strong><small>Preview the colours used for the public brand highlights and new bill templates.</small></div></div>
        <div class="notice span-two">The logo, favicon and social-sharing image are selected independently. For best results use a transparent PNG/WebP logo, a square favicon and a 1200 × 630 social-sharing image.</div>
      </div></section>
      <section class="panel editor-panel span-two"><div class="panel-head"><div><span class="dashboard-kicker">01 · CUSTOMER-FACING BRAND</span><h2>Business identity & contact</h2><small>These details are visible to customers on the public website.</small></div></div><div class="panel-body"><div class="form-grid">
        ${fields.map(([key,label,value,type])=>`<label class="field"><span>${esc(label)}</span><input name="${key}" type="${type}" maxlength="500" value="${esc(value||"")}"></label>`).join("")}
        <label class="field span-two"><span>Business description</span><textarea name="description" maxlength="1800" rows="3" placeholder="Describe the business and the customer experience in clear, factual language.">${esc(p.description)}</textarea><small class="field-help">Shown in the customer-facing hero and business information.</small></label>
        <label class="field span-two"><span>Hallmark / product disclosure (only verified claims)</span><textarea name="hallmarkDisclosure" maxlength="240" rows="2">${esc(p.hallmarkDisclosure)}</textarea></label>
      </div></div></section>
      <section class="panel editor-panel span-two"><div class="panel-head"><div><span class="dashboard-kicker">02 · LEGAL & TAX PROFILE</span><h2>Registered business information</h2><small>Keep private business records accurate. Only publish tax details when you explicitly enable the option below.</small></div></div><div class="panel-body"><div class="form-grid">
        ${legalFields.map(([key,label,value,type])=>`<label class="field"><span>${esc(label)}</span><input name="${key}" type="${type}" maxlength="500" value="${esc(value||"")}"></label>`).join("")}
        <label class="checkline span-two"><input name="gstRegistered" type="checkbox" ${p.gstRegistered?"checked":""}> I confirm this business is currently GST registered and the GSTIN and registered details above are accurate.</label>
        <label class="checkline span-two"><input name="gstinPublic" type="checkbox" ${p.gstinPublic?"checked":""}> Publish the registered name, GSTIN and registered address on the customer website.</label>
        <div class="notice warning span-two">Do not enable GST invoicing or publish GST details until the registration data is verified. GST calculation remains locked unless the complete registration profile is valid.</div>
      </div></div></section>
      <section class="panel editor-panel span-two"><div class="panel-head"><div><span class="dashboard-kicker">03 · STORE FRONT & PRIVACY</span><h2>Customer presentation settings</h2><small>Control public pricing visibility and the customer-facing privacy notice.</small></div></div><div class="panel-body"><div class="form-grid">
        <label class="checkline span-two"><input name="marketRatesPublic" type="checkbox" ${p.marketRatesPublic!==false?"checked":""}> Display owner-approved live metal reference rates on the customer website.</label>
        <label class="field span-two"><span>Privacy notice</span><textarea name="privacyNotice" maxlength="1800" rows="3">${esc(p.privacyNotice)}</textarea><small class="field-help">The notice appears in the public website footer.</small></label>
        <div class="notice span-two">Office branches, addresses, branch phone numbers and opening hours are managed separately in Locations. Gold and other metal prices are managed in Market rates.</div>
        <div class="form-actions span-two"><button class="primary-btn" type="submit">Save complete business profile</button><span class="subtle">Selected images are previewed first, uploaded to R2, then published with the profile.</span></div><div class="auth-status span-two" id="settings-status" role="status" aria-live="polite"></div>
      </div></div></section>
    </form>`;
}
function bindSettingsForm() {
  const form=$("#settings-form");
  const status=$("#settings-status");
  const saveButton=form.querySelector("button[type=submit]");
  const palettePreview=$("#brand-palette-preview");
  const updatePalettePreview=()=>{
    const primary=form.elements.brandPrimaryColor?.value||"#233b32";
    const accent=form.elements.brandAccentColor?.value||"#b79a62";
    if(palettePreview){
      palettePreview.style.setProperty("--preview-primary",primary);
      palettePreview.style.setProperty("--preview-accent",accent);
      palettePreview.querySelector("[data-primary-swatch]").style.background=primary;
      palettePreview.querySelector("[data-accent-swatch]").style.background=accent;
    }
  };
  form.elements.brandPrimaryColor?.addEventListener("input",updatePalettePreview);
  form.elements.brandAccentColor?.addEventListener("input",updatePalettePreview);
  updatePalettePreview();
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

function indiaBusinessDateInput(){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata"}).format(new Date());}
function businessMoney(value){return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value)||0);}
function businessDate(value){return value?new Date(value).toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}):"—";}
function businessStatus(value){return '<span class="business-status">'+esc(nice(value))+'</span>';}
async function loadBusinessLists(){
 const [c,s,i,p,v,e]=await Promise.all([api("admin/business/customers"),api("admin/business/suppliers"),api("admin/business/inventory"),api("admin/business/purchases"),api("admin/business/sales"),api("admin/business/expenses")]);
 state.customers=c.customers||[];state.suppliers=s.suppliers||[];state.inventory=i.items||[];state.purchases=p.purchases||[];state.sales=v.sales||[];state.expenses=e.expenses||[];
}
function renderCustomers(){
 return pageHeader("BUSINESS OPERATIONS / CRM","Customers","Owner-managed customer profiles and purchase/payment records.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Add a customer</h2></div><div class="panel-body"><form id="biz-customer-form" class="form-grid">'+
 '<label class="field"><span>Customer name *</span><input name="name" required maxlength="120"></label><label class="field"><span>Mobile</span><input name="phone" type="tel" maxlength="24"></label>'+
 '<label class="field"><span>Email</span><input name="email" type="email" maxlength="120"></label><label class="field"><span>Date of birth</span><input name="dateOfBirth" type="date"></label>'+
 '<label class="field"><span>Anniversary</span><input name="anniversaryDate" type="date"></label><label class="field span-two"><span>Address</span><textarea name="address" rows="2" maxlength="500"></textarea></label>'+
 '<label class="field span-two"><span>Private notes</span><textarea name="notes" rows="2" maxlength="1000"></textarea></label><div class="form-actions span-two"><button class="primary-btn" type="submit">Save customer</button><span id="biz-customer-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Customer directory</h2><small>'+state.customers.length+' active</small></div><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Mobile</th><th>ID</th><th>Added</th><th></th></tr></thead><tbody>'+
 (state.customers.length?state.customers.map(x=>'<tr><td><strong class="table-primary">'+esc(x.name)+'</strong><div class="table-sub">'+esc(x.email||x.address||"")+'</div></td><td>'+esc(x.phone||"—")+'</td><td>'+esc(x.customerCode)+'</td><td>'+businessDate(x.createdAt)+'</td><td><button class="action-btn" type="button" data-biz-customer-ledger="'+esc(x.id)+'">Ledger</button> <button class="action-btn danger" type="button" data-biz-archive-customer="'+esc(x.id)+'">Archive</button></td></tr>').join(""):'<tr><td colspan="5"><div class="blank-state">No customers yet.</div></td></tr>')+'</tbody></table></div></section><dialog id="biz-customer-ledger-dialog" class="business-history-dialog"><div class="panel-head"><div><span class="dashboard-kicker">CUSTOMER ACCOUNT</span><h2 id="biz-customer-ledger-title">Customer ledger</h2><p id="biz-customer-ledger-balance" class="subtle"></p></div><button type="button" class="action-btn" id="biz-customer-ledger-close">Close</button></div><div class="table-wrap" id="biz-customer-ledger-body"></div></dialog>';
}
function bindCustomers(){
 const form=$("#biz-customer-form"),status=$("#biz-customer-status");
 form.addEventListener("submit",async e=>{e.preventDefault();const b=form.querySelector("button");b.disabled=true;const data=Object.fromEntries(new FormData(form).entries());try{await api("admin/business/customers",{method:"POST",body:JSON.stringify(data)});await loadBusinessLists();navigate("customers");notify("Customer saved.");}catch(err){status.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-biz-archive-customer]").forEach(b=>b.addEventListener("click",async()=>{if(!confirm("Archive this customer? Existing financial records are retained."))return;b.disabled=true;try{await api("admin/business/customers/"+encodeURIComponent(b.dataset.bizArchiveCustomer)+"/archive",{method:"POST",body:"{}"});await loadBusinessLists();navigate("customers");notify("Customer archived.");}catch(err){notify(err.message);b.disabled=false;}}));

 root.querySelectorAll("[data-biz-customer-ledger]").forEach(button=>button.addEventListener("click",async()=>{
   button.disabled=true;
   try{
     const data=await api("admin/business/customers/"+encodeURIComponent(button.dataset.bizCustomerLedger)+"/ledger");
     const title=$("#biz-customer-ledger-title"),balance=$("#biz-customer-ledger-balance"),host=$("#biz-customer-ledger-body"),dialog=$("#biz-customer-ledger-dialog");
     title.textContent=(data.customer?.full_name||"Customer")+" · "+(data.customer?.customer_code||"");
     balance.textContent="Net ledger balance: "+businessMoney(data.balance)+" (debit increases the customer balance; credit reduces it).";
     host.innerHTML='<table><thead><tr><th>Date</th><th>Entry</th><th>Reference</th><th>Debit</th><th>Credit</th><th>Note</th></tr></thead><tbody>'+
       ((data.entries||[]).map(x=>'<tr><td>'+businessDate(x.created_at)+'</td><td>'+esc(nice(x.entry_type))+'</td><td>'+esc(x.reference_type||"")+' '+esc(x.reference_id||"")+'</td><td>'+businessMoney(x.debit)+'</td><td>'+businessMoney(x.credit)+'</td><td>'+esc(x.note||"")+'</td></tr>').join("")||'<tr><td colspan="6">No ledger entries yet.</td></tr>')+'</tbody></table>';
     dialog.showModal();
   }catch(error){notify(error.message);}
   finally{button.disabled=false;}
 }));
 $("#biz-customer-ledger-close")?.addEventListener("click",()=>$("#biz-customer-ledger-dialog")?.close());
}
function renderSuppliers(){
 return pageHeader("BUSINESS OPERATIONS / PROCUREMENT","Suppliers","Maintain supplier contacts for purchase records.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Add a supplier</h2></div><div class="panel-body"><form id="biz-supplier-form" class="form-grid">'+
 '<label class="field"><span>Supplier name *</span><input name="name" required maxlength="140"></label><label class="field"><span>Mobile</span><input name="phone" type="tel" maxlength="24"></label>'+
 '<label class="field"><span>Email</span><input name="email" type="email" maxlength="120"></label><label class="field"><span>GSTIN</span><input name="gstin" maxlength="20"></label>'+
 '<label class="field span-two"><span>Address</span><textarea name="address" rows="2" maxlength="500"></textarea></label><div class="form-actions span-two"><button class="primary-btn" type="submit">Save supplier</button><span id="biz-supplier-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Supplier directory</h2><small>'+state.suppliers.length+' active</small></div><div class="table-wrap"><table><thead><tr><th>Supplier</th><th>Mobile</th><th>GSTIN</th><th>ID</th></tr></thead><tbody>'+
 (state.suppliers.length?state.suppliers.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+esc(x.phone||"—")+'</td><td>'+esc(x.gstin||"—")+'</td><td>'+esc(x.supplierCode)+'</td></tr>').join(""):'<tr><td colspan="4"><div class="blank-state">No suppliers yet.</div></td></tr>')+'</tbody></table></div></section>';
}
function bindSuppliers(){const f=$("#biz-supplier-form"),st=$("#biz-supplier-status");f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{await api("admin/business/suppliers",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadBusinessLists();navigate("suppliers");notify("Supplier saved.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});}
function renderInventory(){
 const metals=[["gold","Gold"],["silver","Silver"],["diamond","Diamond"],["platinum","Platinum"],["palladium","Palladium"],["other","Other"]];
 return pageHeader("BUSINESS OPERATIONS / STOCK","Inventory & stock","Register identified items, track piece quantity and preserve stock movement history.")+
 '<div class="notice warning">Use one SKU for a consistent item specification. Stock adjustments require a reason and are recorded in the audit trail.</div>'+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Register an item</h2></div><div class="panel-body"><form id="biz-inventory-form" class="form-grid">'+
 '<label class="field"><span>SKU *</span><input name="sku" required maxlength="64"></label><label class="field"><span>Item name *</span><input name="name" required maxlength="140"></label>'+
 '<label class="field"><span>Category *</span><input name="category" required maxlength="80"></label><label class="field"><span>Metal type</span><select name="metalType">'+metals.map(x=>'<option value="'+x[0]+'">'+x[1]+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>Gross weight (g)</span><input name="grossWeight" type="number" min="0" step="0.001" value="0"></label><label class="field"><span>Stone weight (g)</span><input name="stoneWeight" type="number" min="0" step="0.001" value="0"></label>'+
 '<label class="field"><span>Purity (ppt)</span><input name="purityPpt" type="number" min="0" max="1000" value="0"></label><label class="field"><span>HUID</span><input name="huid" maxlength="40"></label>'+
 '<label class="field"><span>Barcode / QR value</span><input name="barcode" maxlength="80"></label><label class="field"><span>Opening stock</span><input name="openingQuantity" type="number" min="0" max="10000" value="0"></label>'+
 '<label class="field"><span>Reorder level</span><input name="reorderLevel" type="number" min="0" max="10000" value="0"></label><label class="field"><span>Unit cost (₹)</span><input name="unitCost" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field"><span>Unit selling price (₹)</span><input name="unitSalePrice" type="number" min="0" step="0.01" value="0"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Save item</button><span id="biz-inventory-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Stock register</h2><small>'+state.inventory.length+' SKUs</small></div><div class="table-wrap"><table><thead><tr><th>Item / SKU</th><th>Metal</th><th>Net weight</th><th>Purity</th><th>Qty</th><th>Reorder</th><th>Price</th><th></th></tr></thead><tbody>'+
 (state.inventory.length?state.inventory.map(x=>'<tr><td><strong>'+esc(x.name)+'</strong><div class="table-sub">'+esc(x.sku)+' · '+esc(x.category)+(x.huid?' · '+esc(x.huid):'')+'</div></td><td>'+esc(nice(x.metalType))+'</td><td>'+Number(x.netWeight).toFixed(3)+' g</td><td>'+x.purityPpt+' ppt</td><td><strong>'+x.stockQuantity+'</strong></td><td>'+x.reorderLevel+'</td><td>'+businessMoney(x.unitSalePrice)+'</td><td><details class="stock-adjust-details"><summary>Adjust</summary><form data-biz-stock-adjust="'+esc(x.id)+'" class="stock-adjust-form"><input name="quantityDelta" type="number" required placeholder="+/- qty"><input name="reason" required maxlength="300" placeholder="Reason"><button class="action-btn" type="submit">Save</button></form></details><button type="button" class="action-btn" data-biz-stock-history="'+esc(x.id)+'">History</button></td></tr>').join(""):'<tr><td colspan="8"><div class="blank-state">No stock items yet. Register an item or receive a purchase.</div></td></tr>')+
 '</tbody></table></div></section><dialog id="biz-stock-history-dialog" class="business-history-dialog"><div class="panel-head"><div><span class="dashboard-kicker">STOCK TRACEABILITY</span><h2 id="biz-stock-history-title">Item movement history</h2></div><button type="button" class="action-btn" id="biz-stock-history-close">Close</button></div><div class="table-wrap" id="biz-stock-history-body"></div></dialog>';
}
function bindInventory(){
 const f=$("#biz-inventory-form"),st=$("#biz-inventory-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{await api("admin/business/inventory",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadBusinessLists();navigate("inventory");notify("Inventory item registered.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-biz-stock-adjust]").forEach(f=>f.addEventListener("submit",async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f).entries()),b=f.querySelector("button");b.disabled=true;try{await api("admin/business/inventory/"+encodeURIComponent(f.dataset.bizStockAdjust)+"/adjust",{method:"POST",body:JSON.stringify({quantityDelta:Number(d.quantityDelta),reason:d.reason})});await loadBusinessLists();navigate("inventory");notify("Stock movement recorded.");}catch(err){notify(err.message);b.disabled=false;}}));

 root.querySelectorAll("[data-biz-stock-history]").forEach(button=>button.addEventListener("click",async()=>{
   button.disabled=true;
   try{
     const data=await api("admin/business/inventory/"+encodeURIComponent(button.dataset.bizStockHistory)+"/movements");
     const host=$("#biz-stock-history-body"),title=$("#biz-stock-history-title"),dialog=$("#biz-stock-history-dialog");
     title.textContent=(data.item?.sku||"")+" · "+(data.item?.name||"");
     host.innerHTML='<table><thead><tr><th>Date</th><th>Movement</th><th>Quantity</th><th>Weight</th><th>Reference</th><th>Note</th></tr></thead><tbody>'+
       ((data.movements||[]).map(x=>'<tr><td>'+businessDate(x.created_at)+'</td><td>'+esc(nice(x.movement_type))+'</td><td>'+Number(x.quantity_delta||0)+'</td><td>'+Number(x.weightGrams||0).toFixed(3)+' g</td><td>'+esc(x.reference_type||"")+' '+esc(x.reference_id||"")+'</td><td>'+esc(x.note||"")+'</td></tr>').join("")||'<tr><td colspan="6">No movements recorded.</td></tr>')+'</tbody></table>';
     dialog.showModal();
   }catch(error){notify(error.message);}
   finally{button.disabled=false;}
 }));
 $("#biz-stock-history-close")?.addEventListener("click",()=>$("#biz-stock-history-dialog")?.close());
}
function renderPurchases(){
 return pageHeader("BUSINESS OPERATIONS / PROCUREMENT","Purchase receiving","Receive stock from suppliers. The purchase, inventory and stock movement are recorded together.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Receive a purchase</h2></div><div class="panel-body"><form id="biz-purchase-form" class="form-grid">'+
 '<label class="field"><span>Supplier</span><select name="supplierId"><option value="">Other / walk-in supplier</option>'+state.suppliers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>Supplier invoice reference</span><input name="supplierInvoiceNumber" maxlength="100"></label><label class="field"><span>Purchase date</span><input name="purchasedAt" type="date" value="'+indiaBusinessDateInput()+'"></label>'+
 '<label class="field"><span>SKU *</span><input name="sku" required maxlength="64"></label><label class="field"><span>Item name *</span><input name="name" required maxlength="140"></label>'+
 '<label class="field"><span>Category *</span><input name="category" required maxlength="80"></label><label class="field"><span>Metal type</span><select name="metalType"><option value="gold">Gold</option><option value="silver">Silver</option><option value="diamond">Diamond</option><option value="platinum">Platinum</option><option value="other">Other</option></select></label>'+
 '<label class="field"><span>Gross weight (g)</span><input name="grossWeight" type="number" step="0.001" min="0" value="0"></label><label class="field"><span>Stone weight (g)</span><input name="stoneWeight" type="number" step="0.001" min="0" value="0"></label>'+
 '<label class="field"><span>Purity (ppt)</span><input name="purityPpt" type="number" min="0" max="1000" value="0"></label><label class="field"><span>Quantity received</span><input name="quantity" type="number" min="1" max="1000" value="1"></label>'+
 '<label class="field"><span>Unit cost (₹)</span><input name="unitCost" type="number" min="0.01" step="0.01" required></label><label class="field"><span>Discount (₹)</span><input name="discount" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field"><span>Tax / charges (₹)</span><input name="tax" type="number" min="0" step="0.01" value="0"></label><label class="field"><span>Initial payment (₹)</span><input name="paid" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field"><span>Payment method</span><select name="paymentMethod"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></label><label class="field"><span>Payment reference</span><input name="paymentReference" maxlength="100"></label>'+
 '<label class="field span-two"><span>Notes</span><textarea name="notes" rows="2" maxlength="1000"></textarea></label><div class="notice span-two">A repeated SKU can receive more pieces only when metal type, net weight and purity match its existing specification. Use a different SKU for a different specification.</div>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Receive purchase & update stock</button><span id="biz-purchase-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Purchase register</h2><small>'+state.purchases.length+' records</small></div><div class="table-wrap"><table><thead><tr><th>Purchase</th><th>Supplier</th><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Action</th></tr></thead><tbody>'+
  (state.purchases.length?state.purchases.map(x=>'<tr><td>'+esc(x.purchase_number)+'</td><td>'+esc(x.supplierName||"—")+'</td><td>'+businessDate(x.purchased_at)+'</td><td>'+businessMoney(x.total)+'</td><td>'+businessMoney(x.paid)+'</td><td>'+businessMoney(x.balance)+'</td><td>'+(x.status==="received"&&x.balance>0?'<button type="button" class="action-btn" data-biz-purchase-payment="'+esc(x.id)+'">Record payment</button>':businessStatus(x.status))+'</td></tr>').join(""):'<tr><td colspan="7"><div class="blank-state">No purchases recorded yet.</div></td></tr>')+'</tbody></table></div></section>'
}
function bindPurchases(){
 const f=$("#biz-purchase-form"),st=$("#biz-purchase-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f).entries()),b=f.querySelector("button");b.disabled=true;
 const line={sku:v.sku,name:v.name,category:v.category,metalType:v.metalType,grossWeight:v.grossWeight,stoneWeight:v.stoneWeight,purityPpt:v.purityPpt,quantity:Number(v.quantity),unitCost:v.unitCost};
 try{const r=await api("admin/business/purchases",{method:"POST",body:JSON.stringify({...v,lines:[line]})});await loadBusinessLists();navigate("purchases");notify("Purchase "+r.purchaseNumber+" received and stock updated.");}
 catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-biz-purchase-payment]").forEach(b=>b.addEventListener("click",async()=>{
   const amount=prompt("Supplier payment amount in rupees:");if(amount===null||!amount.trim())return;
   const method=prompt("Payment method: cash, upi, bank_transfer, card or other","cash");if(method===null)return;
   const reference=prompt("Payment reference (optional):","")||"";b.disabled=true;
   try{await api("admin/business/purchases/"+encodeURIComponent(b.dataset.bizPurchasePayment)+"/payments",{method:"POST",body:JSON.stringify({amount,method:method.trim().toLowerCase(),reference})});await loadBusinessLists();navigate("purchases");notify("Supplier payment recorded.");}
   catch(err){notify(err.message);b.disabled=false;}
 }));
}
function posLineMarkup(stock,index){
 const options=stock.map(x=>'<option value="'+esc(x.id)+'" data-price="'+esc(x.unitSalePrice)+'" data-stock="'+esc(x.stockQuantity)+'">'+esc(x.sku)+' · '+esc(x.name)+' · '+x.stockQuantity+' available</option>').join("");
 return '<article class="pos-line" data-pos-line><div class="pos-line-head"><strong>Item '+(index+1)+'</strong><button class="action-btn" type="button" data-pos-remove '+(index===0?'disabled':'')+'>Remove</button></div>'+
 '<label class="field"><span>Inventory item *</span><select name="itemId" '+(index===0?'id="biz-pos-item"':'')+' required><option value="">Choose stock</option>'+options+'</select></label>'+
 '<label class="field"><span>Quantity</span><input name="quantity" type="number" min="1" max="1000" value="1" required></label>'+
 '<label class="field"><span>Unit selling price (₹)</span><input name="unitPrice" '+(index===0?'id="biz-pos-price"':'')+' type="number" min="0.01" step="0.01" required></label>'+
 '<div class="pos-line-total"><span>Line total</span><strong data-pos-line-total>₹0.00</strong></div></article>';
}
function updatePosTotals(form){
 let subtotal=0;
 form.querySelectorAll("[data-pos-line]").forEach(row=>{
  const quantity=Math.max(0,Number(row.querySelector('[name="quantity"]')?.value||0));
  const price=Math.max(0,Number(row.querySelector('[name="unitPrice"]')?.value||0));
  const line=Number.isFinite(quantity*price)?quantity*price:0;
  subtotal+=line;
  row.querySelector("[data-pos-line-total]").textContent=businessMoney(line);
 });
 const discount=Math.max(0,Number(form.elements.discount?.value||0));
 const rate=Math.max(0,Number(form.elements.taxRateBps?.value||0));
 const taxable=Math.max(0,subtotal-discount);
 const tax=Math.round(taxable*rate/100)/100;
 const total=taxable+tax;
 const paid=Math.max(0,Number(form.elements.paid?.value||0));
 const summary=form.querySelector("#biz-pos-totals");
 if(summary){
  summary.querySelector("[data-pos-subtotal]").textContent=businessMoney(subtotal);
  summary.querySelector("[data-pos-tax]").textContent=businessMoney(tax);
  summary.querySelector("[data-pos-total]").textContent=businessMoney(total);
  summary.querySelector("[data-pos-balance]").textContent=businessMoney(Math.max(0,total-paid));
 }
}
function renderPos(){
 const stock=state.inventory.filter(x=>x.stockQuantity>0);
 return pageHeader("BUSINESS OPERATIONS / POINT OF SALE","POS & sales","Create a multi-item sales invoice. Stock, payment and customer ledger entries are posted together.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Create sales invoice</h2><small>Up to 20 stock items per invoice.</small></div><div class="panel-body"><form id="biz-pos-form" class="form-grid">'+
 '<label class="field"><span>Customer</span><select name="customerId"><option value="">Walk-in customer</option>'+state.customers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.customerCode)+'</option>').join("")+'</select></label>'+
 '<div class="pos-lines-wrap span-two"><div class="pos-lines-head"><div><h3>Invoice items</h3><p>Select stock items and quantities. Prices are captured on this invoice.</p></div><button class="action-btn" id="biz-pos-add-line" type="button" '+(stock.length?'':'disabled')+'>＋ Add item</button></div><div id="biz-pos-lines">'+(stock.length?posLineMarkup(stock,0):'<div class="blank-state">No available stock. Receive or register inventory before creating a sale.</div>')+'</div></div>'+
 '<label class="field"><span>Discount (₹)</span><input name="discount" type="number" min="0" step="0.01" value="0"></label><label class="field"><span>Tax rate</span><select name="taxRateBps"><option value="0">0%</option><option value="300">3%</option><option value="500">5%</option><option value="1200">12%</option><option value="1800">18%</option><option value="2800">28%</option></select></label>'+
 '<label class="field"><span>Payment received (₹)</span><input name="paid" type="number" min="0" step="0.01" value="0"></label><label class="field"><span>Payment method</span><select name="paymentMethod"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></label>'+
 '<label class="field"><span>Payment reference</span><input name="paymentReference" maxlength="100"></label><label class="field"><span>Sale date</span><input name="soldAt" type="date" value="'+indiaBusinessDateInput()+'"></label>'+
 '<label class="field span-two"><span>Notes</span><textarea name="notes" rows="2" maxlength="1000"></textarea></label>'+
 '<div class="pos-totals span-two" id="biz-pos-totals"><div><span>Subtotal</span><strong data-pos-subtotal>₹0.00</strong></div><div><span>Tax</span><strong data-pos-tax>₹0.00</strong></div><div><span>Invoice total</span><strong data-pos-total>₹0.00</strong></div><div><span>Balance after payment</span><strong data-pos-balance>₹0.00</strong></div></div>'+
 '<div class="notice span-two">This stock-ledger POS records SKU-level sales and payment movements. It does not replace the existing detailed gold bill workflow or statutory GST invoice review. Historical rates and amounts are stored with each sale.</div>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit" '+(stock.length?'':'disabled')+'>Create sale & reduce stock</button><span id="biz-pos-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Recent sales</h2><small>'+state.sales.length+' invoices</small></div><div class="table-wrap"><table><thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th></th></tr></thead><tbody>'+
 (state.sales.length?state.sales.map(x=>'<tr><td>'+esc(x.invoice_number)+'</td><td>'+esc(x.customer_name_snapshot||"Walk-in")+'</td><td>'+businessDate(x.sold_at)+'</td><td>'+businessMoney(x.total)+'</td><td>'+businessMoney(x.paid)+'</td><td>'+businessMoney(x.balance)+'</td><td>'+(x.status==="issued"&&x.balance>0?'<button class="action-btn" data-biz-collect="'+esc(x.id)+'" type="button">Collect</button>':businessStatus(x.status))+'</td></tr>').join(""):'<tr><td colspan="7"><div class="blank-state">No sales recorded yet.</div></td></tr>')+'</tbody></table></div></section>';
}
function bindPos(){
 const f=$("#biz-pos-form"),st=$("#biz-pos-status"),linesRoot=$("#biz-pos-lines");
 if(!f)return;
 const stock=state.inventory.filter(x=>x.stockQuantity>0);
 const add=$("#biz-pos-add-line");
 add?.addEventListener("click",()=>{
  const count=linesRoot.querySelectorAll("[data-pos-line]").length;
  if(count>=20)return;
  linesRoot.insertAdjacentHTML("beforeend",posLineMarkup(stock,count));
  linesRoot.querySelectorAll("[data-pos-remove]").forEach(button=>button.disabled=false);
  if(count+1>=20)add.disabled=true;
  updatePosTotals(f);
 });
 linesRoot?.addEventListener("click",event=>{
  const button=event.target.closest("[data-pos-remove]");
  if(!button)return;
  const rows=linesRoot.querySelectorAll("[data-pos-line]");
  if(rows.length<=1)return;
  button.closest("[data-pos-line]")?.remove();
  linesRoot.querySelectorAll("[data-pos-line]").forEach((row,index)=>{
   row.querySelector(".pos-line-head strong").textContent="Item "+(index+1);
   row.querySelector("[data-pos-remove]").disabled=linesRoot.querySelectorAll("[data-pos-line]").length===1;
  });
  if(add)add.disabled=false;
  updatePosTotals(f);
 });
 linesRoot?.addEventListener("change",event=>{
  const select=event.target.closest('select[name="itemId"]');
  if(select){
   const option=select.selectedOptions[0],price=select.closest("[data-pos-line]")?.querySelector('[name="unitPrice"]');
   if(option?.dataset.price&&price)price.value=option.dataset.price;
  }
  updatePosTotals(f);
 });
 f.addEventListener("input",()=>updatePosTotals(f));
 updatePosTotals(f);
 f.addEventListener("submit",async e=>{
  e.preventDefault();
  const rows=[...f.querySelectorAll("[data-pos-line]")];
  const saleLines=rows.map(row=>({
   itemId:row.querySelector('[name="itemId"]').value,
   quantity:Number(row.querySelector('[name="quantity"]').value),
   unitPrice:row.querySelector('[name="unitPrice"]').value
  }));
  if(!saleLines.length||saleLines.some(line=>!line.itemId||!Number.isInteger(line.quantity)||line.quantity<1||!line.unitPrice||Number(line.unitPrice)<=0)){
   st.textContent="Choose a stock item, valid quantity and selling price for every invoice line.";
   return;
  }
  const v=Object.fromEntries(new FormData(f).entries()),b=f.querySelector('button[type="submit"]');
  const body={customerId:v.customerId,discount:v.discount,taxRateBps:Number(v.taxRateBps),paid:v.paid,paymentMethod:v.paymentMethod,paymentReference:v.paymentReference,soldAt:v.soldAt,notes:v.notes,lines:saleLines};
  b.disabled=true;st.textContent="Posting invoice and stock movements…";
  try{const r=await api("admin/business/sales",{method:"POST",body:JSON.stringify(body)});await loadBusinessLists();navigate("pos");notify("Sale "+r.invoiceNumber+" posted and stock reduced.");}
  catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}
 });
 root.querySelectorAll("[data-biz-collect]").forEach(b=>b.addEventListener("click",async()=>{
  const amount=prompt("Payment amount in rupees:");if(amount===null||!amount.trim())return;
  const method=prompt("Payment method: cash, upi, bank_transfer, card or other","cash");if(method===null)return;
  b.disabled=true;
  try{await api("admin/business/sales/"+encodeURIComponent(b.dataset.bizCollect)+"/payments",{method:"POST",body:JSON.stringify({amount,method:method.trim().toLowerCase()})});await loadBusinessLists();navigate("pos");notify("Payment collected and ledger updated.");}
  catch(err){notify(err.message);b.disabled=false;}
 }));
}

function renderExpenses(){
 return pageHeader("BUSINESS OPERATIONS / ACCOUNTS","Expenses","Record shop operating expenses. Voided entries remain in the register and audit history.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Record an expense</h2></div><div class="panel-body"><form id="biz-expense-form" class="form-grid">'+
 '<label class="field"><span>Category</span><select name="category"><option>Rent</option><option>Electricity</option><option>Staff payment</option><option>Transport</option><option>Maintenance</option><option>Packaging</option><option>Bank charges</option><option>Other</option></select></label>'+
 '<label class="field"><span>Amount (₹) *</span><input name="amount" type="number" min="0.01" step="0.01" required></label><label class="field"><span>Payment method</span><select name="paymentMethod"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></label>'+
 '<label class="field"><span>Date</span><input name="date" type="date" value="'+indiaBusinessDateInput()+'"></label><label class="field span-two"><span>Description *</span><input name="description" required maxlength="300"></label><label class="field span-two"><span>Reference / receipt</span><input name="reference" maxlength="100"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Save expense</button><span id="biz-expense-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Expense register</h2><small>'+state.expenses.length+' entries</small></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Expense</th><th>Mode</th><th>Reference</th><th>Amount</th><th></th></tr></thead><tbody>'+
 (state.expenses.length?state.expenses.map(x=>'<tr><td>'+businessDate(x.occurred_at)+'</td><td><strong>'+esc(x.category)+'</strong><div class="table-sub">'+esc(x.description)+'</div></td><td>'+esc(nice(x.payment_method))+'</td><td>'+esc(x.reference||"—")+'</td><td>'+businessMoney(x.amount)+'</td><td>'+(x.status==="posted"?'<button class="action-btn danger" data-biz-void-expense="'+esc(x.id)+'" type="button">Void</button>':businessStatus(x.status))+'</td></tr>').join(""):'<tr><td colspan="6"><div class="blank-state">No expenses recorded yet.</div></td></tr>')+'</tbody></table></div></section>';
}
function bindExpenses(){
 const f=$("#biz-expense-form"),st=$("#biz-expense-status");f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{await api("admin/business/expenses",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadBusinessLists();navigate("expenses");notify("Expense recorded.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-biz-void-expense]").forEach(b=>b.addEventListener("click",async()=>{const reason=prompt("Reason for voiding this expense:");if(reason===null||!reason.trim())return;b.disabled=true;try{await api("admin/business/expenses/"+encodeURIComponent(b.dataset.bizVoidExpense)+"/void",{method:"POST",body:JSON.stringify({reason:reason.trim()})});await loadBusinessLists();navigate("expenses");notify("Expense voided; history retained.");}catch(err){notify(err.message);b.disabled=false;}}));
}


function renderMetalStock(){
 return pageHeader("BUSINESS OPERATIONS / METAL LEDGER","Fine-metal stock","Track shop-owned fine gold, silver, platinum and palladium by purity. Karigar issues and returns update these balances with a movement record.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Create a metal stock account</h2></div><div class="panel-body"><form id="biz-metal-form" class="form-grid">'+
 '<label class="field"><span>Metal</span><select name="metalType"><option value="gold">Gold</option><option value="silver">Silver</option><option value="platinum">Platinum</option><option value="palladium">Palladium</option></select></label>'+
 '<label class="field"><span>Purity (ppt)</span><input name="purityPpt" type="number" min="1" max="1000" value="999" required></label>'+
 '<label class="field"><span>Account label</span><input name="label" maxlength="100" placeholder="22K raw metal / workshop stock"></label>'+
 '<label class="field"><span>Opening balance (g)</span><input name="openingWeight" type="number" min="0" step="0.001" value="0"></label>'+
 '<label class="field span-two"><span>Opening note</span><input name="note" maxlength="300"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Save metal account</button><span id="biz-metal-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Metal stock balances</h2><small>'+state.metalAccounts.length+' accounts</small></div><div class="table-wrap"><table><thead><tr><th>Metal / purity</th><th>Label</th><th>Balance</th><th>Controlled adjustment</th></tr></thead><tbody>'+
 (state.metalAccounts.length?state.metalAccounts.map(x=>'<tr><td><strong>'+esc(nice(x.metal_type))+' · '+x.purity_ppt+' ppt</strong></td><td>'+esc(x.label||"—")+'</td><td><strong>'+Number(x.onHandGrams||0).toFixed(3)+' g</strong></td><td><form class="metal-adjust-form" data-metal-adjust="'+esc(x.id)+'"><select name="direction"><option value="in">Add</option><option value="out">Remove</option></select><input name="weight" type="number" min="0.001" step="0.001" required placeholder="grams"><input name="reason" required maxlength="300" placeholder="Reason"><button class="action-btn" type="submit">Post</button></form></td></tr>').join(""):'<tr><td colspan="4"><div class="blank-state">No metal stock accounts. Create one above before assigning metal to a karigar.</div></td></tr>')+
 '</tbody></table></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Recent metal movements</h2><small>Latest 300</small></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Account</th><th>Movement</th><th>Weight</th><th>Note</th></tr></thead><tbody>'+
 (state.metalMovements.length?state.metalMovements.map(x=>'<tr><td>'+businessDate(x.created_at)+'</td><td>'+esc(nice(x.metal_type))+' · '+x.purity_ppt+' ppt</td><td>'+esc(nice(x.movement_type))+'</td><td>'+Number(x.weightGrams||0).toFixed(3)+' g</td><td>'+esc(x.note||"")+'</td></tr>').join(""):'<tr><td colspan="5">No metal movements recorded yet.</td></tr>')+'</tbody></table></div></section>';
}
function bindMetalStock(){
 const f=$("#biz-metal-form"),st=$("#biz-metal-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{await api("admin/business/metal-stock",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadMetalData();navigate("metal-stock");notify("Metal stock account created.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-metal-adjust]").forEach(f=>f.addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f).entries()),b=f.querySelector("button");b.disabled=true;try{await api("admin/business/metal-stock/"+encodeURIComponent(f.dataset.metalAdjust)+"/adjust",{method:"POST",body:JSON.stringify(v)});await loadMetalData();navigate("metal-stock");notify("Metal adjustment recorded.");}catch(err){notify(err.message);b.disabled=false;}}));
}
async function loadMetalData(){
 const [accounts,movements]=await Promise.all([api("admin/business/metal-stock"),api("admin/business/metal-stock/movements")]);
 state.metalAccounts=accounts.accounts||[];state.metalMovements=movements.movements||[];
}
function renderKarigars(){
 return pageHeader("BUSINESS OPERATIONS / CRAFTSMANSHIP","Karigar directory","Register workshop partners and assign metal-controlled jobs from the fine-metal stock ledger.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Register a karigar</h2></div><div class="panel-body"><form id="biz-karigar-form" class="form-grid">'+
 '<label class="field"><span>Name *</span><input name="name" required maxlength="140"></label><label class="field"><span>Mobile</span><input name="phone" type="tel" maxlength="24"></label>'+
 '<label class="field span-two"><span>Skill / specialization</span><input name="skill" maxlength="140" placeholder="Goldsmith, stone setting, polishing…"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Save karigar</button><span id="biz-karigar-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Karigar register</h2><small>'+state.karigars.length+' records</small></div><div class="table-wrap"><table><thead><tr><th>Name</th><th>Mobile</th><th>Skill</th><th>Status</th></tr></thead><tbody>'+
 (state.karigars.length?state.karigars.map(x=>'<tr><td><strong>'+esc(x.name)+'</strong></td><td>'+esc(x.phone||"—")+'</td><td>'+esc(x.skill||"—")+'</td><td>'+businessStatus(x.status)+'</td></tr>').join(""):'<tr><td colspan="4">No karigars registered yet.</td></tr>')+'</tbody></table></div></section>';
}
function bindKarigars(){
 const f=$("#biz-karigar-form"),st=$("#biz-karigar-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{await api("admin/business/karigars",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadKarigarData();navigate("karigars");notify("Karigar saved.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
}
async function loadKarigarData(){
 const [k,j]=await Promise.all([api("admin/business/karigars"),api("admin/business/karigar-jobs")]);
 state.karigars=k.karigars||[];state.karigarJobs=j.jobs||[];
}
function renderJobs(){
 return pageHeader("BUSINESS OPERATIONS / WORKSHOP","Karigar jobs","Issue fine metal from an account, record returned weight and reconcile the balance as returned metal plus wastage.")+
 '<div class="notice warning">Metal issued is deducted from the selected fine-metal account. Only metal physically returned is added back. A job can be completed only when returned weight plus wastage exactly equals issued weight.</div>'+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Assign a workshop job</h2></div><div class="panel-body"><form id="biz-job-form" class="form-grid">'+
 '<label class="field"><span>Karigar *</span><select name="karigarId" required><option value="">Select karigar</option>'+state.karigars.filter(x=>x.status==="active").map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>Metal account *</span><select name="metalAccountId" required><option value="">Select fine-metal balance</option>'+state.metalAccounts.map(x=>'<option value="'+esc(x.id)+'">'+esc(nice(x.metal_type))+' · '+x.purity_ppt+' ppt · '+Number(x.onHandGrams).toFixed(3)+' g</option>').join("")+'</select></label>'+
 '<label class="field span-two"><span>Job description *</span><input name="description" required maxlength="500" placeholder="Design / manufacturing work"></label>'+
 '<label class="field"><span>Metal to issue (g) *</span><input name="metalIssuedWeight" type="number" min="0.001" step="0.001" required></label>'+
 '<label class="field"><span>Making charge (₹)</span><input name="makingCharge" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field"><span>Due date</span><input name="dueDate" type="date"></label><label class="field"><span>Notes</span><input name="notes" maxlength="800"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit" '+(state.karigars.length&&state.metalAccounts.length?"":"disabled")+'>Assign job & issue metal</button><span id="biz-job-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Workshop job register</h2><small>'+state.karigarJobs.length+' jobs</small></div><div class="table-wrap"><table><thead><tr><th>Job</th><th>Karigar</th><th>Metal account</th><th>Issued</th><th>Returned</th><th>Wastage</th><th>Status / action</th></tr></thead><tbody>'+
 (state.karigarJobs.length?state.karigarJobs.map(x=>'<tr><td><strong>'+esc(x.job_number)+'</strong><div class="table-sub">'+esc(x.description)+'</div></td><td>'+esc(x.karigar_name)+'</td><td>'+esc(nice(x.metal_type||""))+' · '+(x.purity_ppt||0)+' ppt</td><td>'+Number(x.metalIssuedGrams||0).toFixed(3)+' g</td><td>'+Number(x.metalReturnedGrams||0).toFixed(3)+' g</td><td>'+Number(x.wastageGrams||0).toFixed(3)+' g</td><td>'+businessStatus(x.status)+(x.status!=="completed"&&x.status!=="cancelled"?'<button type="button" class="action-btn" data-job-return="'+esc(x.id)+'">Record return</button>':"")+'</td></tr>').join(""):'<tr><td colspan="7">No workshop jobs recorded yet.</td></tr>')+
 '</tbody></table></div></section>';
}
function bindJobs(){
 const f=$("#biz-job-form"),st=$("#biz-job-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const b=f.querySelector("button");b.disabled=true;try{const r=await api("admin/business/karigar-jobs",{method:"POST",body:JSON.stringify(Object.fromEntries(new FormData(f).entries()))});await loadKarigarData();await loadMetalData();navigate("jobs");notify("Job "+r.jobNumber+" assigned and metal issued.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-job-return]").forEach(b=>b.addEventListener("click",async()=>{const returned=prompt("Metal physically returned (grams):");if(returned===null)return;const wastage=prompt("Total wastage (grams) to date:","0");if(wastage===null)return;const status=prompt("Status: in_progress, returned or completed","returned");if(status===null)return;b.disabled=true;
 try{await api("admin/business/karigar-jobs/"+encodeURIComponent(b.dataset.jobReturn)+"/return",{method:"POST",body:JSON.stringify({returnedWeight:returned,wastageWeight:wastage,status:status.trim()})});await loadKarigarData();await loadMetalData();navigate("jobs");notify("Metal return recorded.");}catch(err){notify(err.message);b.disabled=false;}}));
}
function renderRepairs(){
 return pageHeader("BUSINESS OPERATIONS / SERVICE","Repair management","Register customer-owned jewellery received for service and track progress through delivery confirmation.")+
 '<section class="panel editor-panel"><div class="panel-head"><h2>Register a repair</h2></div><div class="panel-body"><form id="biz-repair-form" class="form-grid">'+
 '<label class="field"><span>Link customer record</span><select name="customerId"><option value="">Enter customer details below</option>'+state.customers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.phone||"")+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>Customer name *</span><input name="customerName" maxlength="120"></label><label class="field"><span>Customer mobile *</span><input name="customerPhone" type="tel" maxlength="24"></label>'+
 '<label class="field span-two"><span>Jewellery / repair description *</span><textarea name="itemDescription" required maxlength="500" rows="2"></textarea></label>'+
 '<label class="field"><span>Received weight (g)</span><input name="receivedWeight" type="number" min="0" step="0.001" value="0"></label><label class="field"><span>Repair charge (₹)</span><input name="repairCharge" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field"><span>Expected delivery</span><input name="expectedDeliveryDate" type="date"></label><label class="field"><span>Private notes</span><input name="notes" maxlength="800"></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Register repair</button><span id="biz-repair-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Repair register</h2><small>'+state.repairs.length+' jobs</small></div><div class="table-wrap"><table><thead><tr><th>Repair</th><th>Customer</th><th>Item</th><th>Received</th><th>Charge</th><th>Expected</th><th>Status</th><th></th></tr></thead><tbody>'+
 (state.repairs.length?state.repairs.map(x=>'<tr><td><strong>'+esc(x.repair_number)+'</strong></td><td>'+esc(x.customer_name_snapshot)+'<div class="table-sub">'+esc(x.customer_phone_snapshot)+'</div></td><td>'+esc(x.item_description)+'</td><td>'+Number(x.receivedWeightGrams||0).toFixed(3)+' g</td><td>'+businessMoney(x.repairCharge)+'</td><td>'+businessDate(x.expected_delivery_date)+'</td><td>'+businessStatus(x.status)+'</td><td>'+(x.status!=="delivered"&&x.status!=="cancelled"?'<select data-repair-status="'+esc(x.id)+'"><option value="">Change…</option>'+["received","in_progress","ready","delivered","cancelled"].map(v=>'<option value="'+v+'">'+nice(v)+'</option>').join("")+'</select>':"")+'</td></tr>').join(""):'<tr><td colspan="8">No repair records yet.</td></tr>')+
 '</tbody></table></div></section>';
}
function bindRepairs(){
 const f=$("#biz-repair-form"),st=$("#biz-repair-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f).entries()),b=f.querySelector("button");b.disabled=true;try{await api("admin/business/repairs",{method:"POST",body:JSON.stringify(v)});const d=await api("admin/business/repairs");state.repairs=d.repairs||[];navigate("repairs");notify("Repair registered.");}catch(err){st.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 root.querySelectorAll("[data-repair-status]").forEach(sel=>sel.addEventListener("change",async()=>{if(!sel.value)return;const id=sel.dataset.repairStatus,before=sel.value;sel.disabled=true;try{await api("admin/business/repairs/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify({status:before})});const d=await api("admin/business/repairs");state.repairs=d.repairs||[];navigate("repairs");notify("Repair status updated.");}catch(err){notify(err.message);sel.disabled=false;sel.value="";}}));
}



async function loadExchanges(){
 const [customers,accounts,exchanges]=await Promise.all([
  api("admin/business/customers"),api("admin/business/metal-stock"),api("admin/business/exchanges")
 ]);
 state.customers=customers.customers||[];
 state.metalAccounts=accounts.accounts||[];
 state.exchanges=exchanges.exchanges||[];
}
function exchangeGramsToMg(value){
 const raw=String(value??"0").trim();
 if(!/^\d{1,7}(?:\.\d{1,3})?$/.test(raw))return null;
 const [whole,fraction=""]=raw.split(".");
 return Number(whole)*1000+Number((fraction+"000").slice(0,3));
}
function exchangeRupeesToPaise(value){
 const raw=String(value??"0").trim();
 if(!/^\d{1,10}(?:\.\d{1,2})?$/.test(raw))return null;
 const [whole,fraction=""]=raw.split(".");
 return Number(whole)*100+Number((fraction+"00").slice(0,2));
}
function renderExchanges(){
 const accounts=state.metalAccounts||[];
 return pageHeader("BUSINESS OPERATIONS / EXCHANGE","Old-gold exchange","Record customer-approved old jewellery valuation. The selected purity-specific fine-metal account receives the net metal weight, while the customer ledger receives the calculated exchange credit.")+
 '<div class="notice warning">Confirm the customer’s consent, metal test and weight before saving. The calculated value is a valuation record, not a cash payment. Physical received weight is added to a purity-matched metal account.</div>'+
 '<section class="panel editor-panel"><div class="panel-head"><div><span class="dashboard-kicker">EXCHANGE RECEIPT</span><h2>Register old jewellery</h2><small>Valuation is calculated again on the server before posting.</small></div></div><div class="panel-body"><form id="biz-exchange-form" class="form-grid">'+
 '<label class="field"><span>Customer *</span><select name="customerId" required><option value="">Select customer</option>'+state.customers.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.name)+' · '+esc(x.phone||x.customerCode)+'</option>').join("")+'</select></label>'+
 '<label class="field"><span>Fine-metal account *</span><select name="metalAccountId" id="biz-exchange-account" required><option value="">Select matching purity account</option>'+accounts.map(x=>'<option value="'+esc(x.id)+'" data-metal="'+esc(x.metal_type)+'" data-purity="'+esc(x.purity_ppt)+'">'+esc(nice(x.metal_type))+' · '+x.purity_ppt+' ppt · '+Number(x.onHandGrams||0).toFixed(3)+' g available</option>').join("")+'</select></label>'+
 '<label class="field"><span>Metal type</span><input name="metalType" id="biz-exchange-metal" readonly required></label><label class="field"><span>Purity (ppt)</span><input name="purityPpt" id="biz-exchange-purity" type="number" min="1" max="1000" readonly required></label>'+
 '<label class="field"><span>Gross weight (g) *</span><input name="grossWeight" id="biz-exchange-gross" type="number" min="0.001" step="0.001" required></label>'+
 '<label class="field"><span>Stone / non-metal weight (g)</span><input name="stoneWeight" id="biz-exchange-stone" type="number" min="0" step="0.001" value="0"></label>'+
 '<label class="field"><span>Rate per gram (₹) *</span><input name="ratePerGram" id="biz-exchange-rate" type="number" min="0.01" step="0.01" required></label>'+
 '<label class="field"><span>Deductions (₹)</span><input name="deductions" id="biz-exchange-deductions" type="number" min="0" step="0.01" value="0"></label>'+
 '<label class="field span-two"><span>Item description / testing details *</span><textarea name="itemDescription" rows="2" maxlength="400" required placeholder="Old gold chain, testing result, visible condition…"></textarea></label>'+
 '<div class="exchange-preview span-two" id="biz-exchange-preview" aria-live="polite"><span>Valuation preview</span><strong>Enter weight, purity-matched account and rate</strong><small>Server-side calculation is authoritative.</small></div>'+
 '<label class="field span-two"><span>Notes</span><textarea name="notes" rows="2" maxlength="800"></textarea></label>'+
 '<label class="checkbox-field span-two"><input type="checkbox" name="customerApproved" required><span>Customer approval confirmed for this exchange valuation and metal receipt.</span></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit" '+(state.customers.length&&accounts.length?"":"disabled")+'>Confirm exchange & update records</button><span id="biz-exchange-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">EXCHANGE REGISTER</span><h2>Recent exchange receipts</h2></div><small>'+state.exchanges.length+' records</small></div><div class="table-wrap"><table><thead><tr><th>Receipt</th><th>Customer</th><th>Metal / purity</th><th>Net weight</th><th>Fine weight</th><th>Rate / g</th><th>Final credit</th><th>Date</th></tr></thead><tbody>'+
 (state.exchanges.length?state.exchanges.map(x=>'<tr><td><strong>'+esc(x.exchange_number)+'</strong><div class="table-sub">'+esc(x.item_description)+'</div></td><td>'+esc(x.customer_name_snapshot)+'</td><td>'+esc(nice(x.metal_type))+' · '+x.purity_ppt+' ppt</td><td>'+Number(x.netWeightGrams||0).toFixed(3)+' g</td><td>'+Number(x.fineWeightGrams||0).toFixed(3)+' g</td><td>'+businessMoney(x.ratePerGram)+'</td><td><strong>'+businessMoney(x.finalValue)+'</strong></td><td>'+businessDate(x.created_at)+'</td></tr>').join(""):'<tr><td colspan="8"><div class="blank-state">No exchange receipts recorded.</div></td></tr>')+
 '</tbody></table></div></section>';
}
function bindExchanges(){
 const form=$("#biz-exchange-form"),status=$("#biz-exchange-status"),account=$("#biz-exchange-account");
 const fields=["#biz-exchange-gross","#biz-exchange-stone","#biz-exchange-rate","#biz-exchange-deductions","#biz-exchange-purity"];
 const preview=$("#biz-exchange-preview");
 const updateAccount=()=>{
  const option=account.selectedOptions[0];
  $("#biz-exchange-metal").value=option?.dataset.metal||"";
  $("#biz-exchange-purity").value=option?.dataset.purity||"";
  updatePreview();
 };
 const updatePreview=()=>{
  const gross=exchangeGramsToMg($("#biz-exchange-gross").value),stone=exchangeGramsToMg($("#biz-exchange-stone").value),rate=exchangeRupeesToPaise($("#biz-exchange-rate").value),deductions=exchangeRupeesToPaise($("#biz-exchange-deductions").value),purity=Number($("#biz-exchange-purity").value||0);
  if(gross===null||stone===null||rate===null||deductions===null||!purity||stone>gross||gross<=0||rate<=0){
   preview.innerHTML='<span>Valuation preview</span><strong>Enter valid weight, purity and rate</strong><small>Gross weight must be positive and stone weight cannot exceed gross weight.</small>';return;
  }
  const net=gross-stone,fine=Math.round(net*purity/1000),grossValue=Math.round(fine*rate/1000),finalValue=grossValue-deductions;
  preview.innerHTML='<span>Estimated exchange value</span><strong>'+businessMoney(finalValue/100)+'</strong><small>Net weight '+(net/1000).toFixed(3)+' g · Fine weight '+(fine/1000).toFixed(3)+' g · Gross value '+businessMoney(grossValue/100)+' − deductions '+businessMoney(deductions/100)+'. Server recalculates before saving.</small>';
 };
 account.addEventListener("change",updateAccount);
 fields.forEach(selector=>$(selector)?.addEventListener("input",updatePreview));
 updatePreview();
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const values=Object.fromEntries(new FormData(form).entries()),button=form.querySelector('button[type="submit"]');
  if(!values.customerApproved){status.textContent="Customer approval is required.";return;}
  button.disabled=true;button.textContent="Recording exchange…";
  try{
   const result=await api("admin/business/exchanges",{method:"POST",body:JSON.stringify({...values,purityPpt:Number(values.purityPpt)})});
   await loadExchanges();await loadMetalData();await loadBusinessLists();
   navigate("exchanges");notify("Exchange "+result.exchangeNumber+" recorded. Metal and customer ledger updated.");
  }catch(error){status.textContent=error.message;notify(error.message);}
  finally{if(button.isConnected){button.disabled=false;button.textContent="Confirm exchange & update records";}}
 });
}
async function loadPaymentAccounts(){state.paymentAccounts=await api("admin/business/accounts");}
function renderAccounts(){
 const data=state.paymentAccounts||{accounts:[],outstandingReceivables:0,outstandingPayables:0};
 const configured=(data.accounts||[]).filter(x=>x.openingConfigured).length;
 return pageHeader("BUSINESS OPERATIONS / ACCOUNTS","Accounts & cash balances","Track payment-channel movement from an explicit opening balance plus recorded customer receipts, supplier payments and posted expenses.")+
 '<div class="notice warning">This is an operational cash-movement summary, not a complete statutory accounting ledger or profit calculation. Configure a verified opening balance and effective date for each payment channel. Unconfigured balances are not reliable cash-on-hand figures.</div>'+
 '<div class="business-overview-grid"><article><span>Outstanding customer receivables</span><strong>'+businessMoney(data.outstandingReceivables)+'</strong></article><article><span>Outstanding supplier payables</span><strong>'+businessMoney(data.outstandingPayables)+'</strong></article><article><span>Customer advance / exchange credits</span><strong>'+businessMoney(data.customerAdvanceCredits)+'</strong></article><article><span>Opening balances configured</span><strong>'+configured+' / '+(data.accounts||[]).length+'</strong></article><article><span>Channels requiring setup</span><strong>'+(data.accounts||[]).length-configured+'</strong></article></div>'+
 '<section class="panel editor-panel"><div class="panel-head"><div><span class="dashboard-kicker">OPENING BALANCE CONTROL</span><h2>Set payment channel opening balance</h2><small>Use a verified physical / statement balance on the effective date.</small></div></div><div class="panel-body"><form id="biz-account-opening-form" class="form-grid">'+
 '<label class="field"><span>Payment channel *</span><select name="method"><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="other">Other</option></select></label>'+
 '<label class="field"><span>Account / drawer label</span><input name="accountLabel" maxlength="100" placeholder="Main cash drawer / UPI account"></label>'+
 '<label class="field"><span>Opening balance (₹) *</span><input name="openingBalance" type="number" min="0" step="0.01" value="0" required></label>'+
 '<label class="field"><span>Effective from *</span><input name="effectiveFrom" type="date" value="'+indiaBusinessDateInput()+'" required></label>'+
 '<label class="field span-two"><span>Verification note</span><textarea name="notes" rows="2" maxlength="500" placeholder="Cash counted / bank statement reference"></textarea></label>'+
 '<div class="form-actions span-two"><button class="primary-btn" type="submit">Save opening balance</button><span id="biz-account-status" class="form-inline-status"></span></div></form></div></section>'+
 '<section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">PAYMENT CHANNEL SUMMARY</span><h2>Current channel balances</h2></div></div><div class="table-wrap"><table><thead><tr><th>Channel</th><th>Opening balance</th><th>Receipts</th><th>Supplier payments</th><th>Expenses</th><th>Calculated balance</th><th>Setup</th></tr></thead><tbody>'+
 (data.accounts||[]).map(x=>'<tr><td><strong>'+esc(nice(x.method))+'</strong><div class="table-sub">'+esc(x.accountLabel||"")+'</div></td><td>'+businessMoney(x.openingBalance)+'</td><td>'+businessMoney(x.receipts)+'</td><td>'+businessMoney(x.supplierPayments)+'</td><td>'+businessMoney(x.expenses)+'</td><td><strong>'+(x.openingConfigured?businessMoney(x.closingBalance):"Not established")+'</strong></td><td>'+businessStatus(x.openingConfigured?"configured":"opening_required")+'</td></tr>').join("")+
 '</tbody></table></div><div class="panel-body subtle">Computed balance = configured opening balance + sales payments − supplier payments − posted expenses, from the effective date onward. Other deposits, withdrawals, transfers and cash adjustments are not yet included.</div></section>';
}
function bindAccounts(){
 const form=$("#biz-account-opening-form"),status=$("#biz-account-status");
 form.addEventListener("submit",async event=>{
  event.preventDefault();const values=Object.fromEntries(new FormData(form).entries()),button=form.querySelector('button[type="submit"]');
  if(!confirm("Save or replace this payment channel's opening balance and effective date? This changes the calculated balance shown in reports."))return;
  button.disabled=true;
  try{await api("admin/business/accounts/opening",{method:"POST",body:JSON.stringify(values)});await loadPaymentAccounts();navigate("accounts");notify("Opening balance saved and audit logged.");}
  catch(error){status.textContent=error.message;notify(error.message);}
  finally{if(button.isConnected)button.disabled=false;}
 });
}

async function loadBusinessReports(from,to){
 const query=new URLSearchParams({from,to});
 state.businessReports=await api("admin/business/reports?"+query.toString());
}
function renderBusinessReports(){
 const data=state.businessReports||{sales:{},purchases:{},expenses:{},exchanges:{},metalMovements:[],currentStock:[]};
 const moneyValue=value=>businessMoney(value||0);
 return pageHeader("BUSINESS & INSIGHTS / REPORTS","Business reports","Date-filtered sales, purchases, expenses, fine-metal movements and current inventory. Totals use posted transactions only.")+
 '<section class="panel"><div class="panel-head"><div><span class="dashboard-kicker">REPORT FILTER</span><h2>Choose report period</h2></div><button type="button" class="action-btn" id="biz-report-export">Export CSV</button></div><div class="panel-body"><form id="biz-report-filter" class="form-grid">'+
 '<label class="field"><span>From</span><input name="from" type="date" required value="'+esc(data.from||new Date().toISOString().slice(0,8)+"01")+'"></label>'+
 '<label class="field"><span>To</span><input name="to" type="date" required value="'+esc(data.to||indiaBusinessDateInput())+'"></label>'+
 '<div class="form-actions span-two"><button type="submit" class="primary-btn">Apply report filter</button><span id="biz-report-status" class="form-inline-status"></span></div></form></div></section>'+
 '<div class="business-overview-grid">'+
 '<article><span>Sales</span><strong>'+moneyValue(data.sales.total)+'</strong><small>'+Number(data.sales.count||0)+' invoices</small></article>'+
 '<article><span>Purchases</span><strong>'+moneyValue(data.purchases.total)+'</strong><small>'+Number(data.purchases.count||0)+' receipts</small></article>'+
 '<article><span>Expenses</span><strong>'+moneyValue(data.expenses.total)+'</strong><small>'+Number(data.expenses.count||0)+' entries</small></article>'+
 '<article><span>Old-gold exchange credits</span><strong>'+moneyValue(data.exchanges.total)+'</strong><small>'+Number(data.exchanges.count||0)+' exchange receipts · '+Number(data.exchanges.netWeightGrams||0).toFixed(3)+' g net metal</small></article>'+
 '<article><span>Sales less purchases & expenses</span><strong>'+moneyValue(Number(data.sales.total||0)-Number(data.purchases.total||0)-Number(data.expenses.total||0))+'</strong><small>Cash-flow comparison, not accounting profit</small></article></div>'+
 '<section class="panel"><div class="panel-head"><h2>Daily sales</h2></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Invoices</th><th>Sales</th><th>Paid</th></tr></thead><tbody>'+
 ((data.sales.byDay||[]).map(x=>'<tr><td>'+businessDate(x.day)+'</td><td>'+x.count+'</td><td>'+moneyValue(x.total)+'</td><td>'+moneyValue(x.paid)+'</td></tr>').join("")||'<tr><td colspan="4">No sales in this period.</td></tr>')+
 '</tbody></table></div></section>'+
 '<div class="grid-two"><section class="panel"><div class="panel-head"><h2>Purchases</h2></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Receipts</th><th>Total</th><th>Paid</th></tr></thead><tbody>'+
 ((data.purchases.byDay||[]).map(x=>'<tr><td>'+businessDate(x.day)+'</td><td>'+x.count+'</td><td>'+moneyValue(x.total)+'</td><td>'+moneyValue(x.paid)+'</td></tr>').join("")||'<tr><td colspan="4">No purchases.</td></tr>')+
 '</tbody></table></div></section><section class="panel"><div class="panel-head"><h2>Expenses</h2></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Entries</th><th>Total</th></tr></thead><tbody>'+
 ((data.expenses.byDay||[]).map(x=>'<tr><td>'+businessDate(x.day)+'</td><td>'+x.count+'</td><td>'+moneyValue(x.total)+'</td></tr>').join("")||'<tr><td colspan="3">No expenses.</td></tr>')+
 '</tbody></table></div></section></div>'+
 '<section class="panel"><div class="panel-head"><h2>Fine-metal movement totals</h2></div><div class="table-wrap"><table><thead><tr><th>Metal</th><th>Purity</th><th>Net movement</th></tr></thead><tbody>'+
 ((data.metalMovements||[]).map(x=>'<tr><td>'+esc(nice(x.metal_type))+'</td><td>'+x.purity_ppt+' ppt</td><td>'+Number(x.weightGrams||0).toFixed(3)+' g</td></tr>').join("")||'<tr><td colspan="3">No fine-metal movements in this period.</td></tr>')+
 '</tbody></table></div></section>'+
 '<section class="panel"><div class="panel-head"><h2>Current inventory snapshot</h2></div><div class="table-wrap"><table><thead><tr><th>Metal</th><th>Pieces</th><th>Weight</th></tr></thead><tbody>'+
 ((data.currentStock||[]).map(x=>'<tr><td>'+esc(nice(x.metal_type))+'</td><td>'+Number(x.pieces||0)+'</td><td>'+Number(x.weightGrams||0).toFixed(3)+' g</td></tr>').join("")||'<tr><td colspan="3">No inventory items.</td></tr>')+
 '</tbody></table></div></section>';
}
function bindBusinessReports(){
 const f=$("#biz-report-filter"),status=$("#biz-report-status");
 f.addEventListener("submit",async e=>{e.preventDefault();const v=Object.fromEntries(new FormData(f).entries()),b=f.querySelector("button");b.disabled=true;try{await loadBusinessReports(v.from,v.to);navigate("business-reports");}catch(err){status.textContent=err.message;notify(err.message);}finally{if(b.isConnected)b.disabled=false;}});
 $("#biz-report-export")?.addEventListener("click",()=>{
  const d=state.businessReports;if(!d)return;
  const rows=[["Type","Date","Count","Total INR","Paid INR"]];
  for(const x of d.sales.byDay||[])rows.push(["Sales",x.day,x.count,x.total,x.paid]);
  for(const x of d.purchases.byDay||[])rows.push(["Purchases",x.day,x.count,x.total,x.paid]);
  for(const x of d.expenses.byDay||[])rows.push(["Expenses",x.day,x.count,x.total,""]);
  for(const x of d.exchanges.byDay||[])rows.push(["Old gold exchange",x.day,x.count,x.total,""]);
  const csv=rows.map(row=>row.map(value=>'"'+String(value??"").replace(/"/g,'""')+'"').join(",")).join("\\r\\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");link.href=url;link.download="sri-hash-business-report-"+d.from+"-to-"+d.to+".csv";document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
 });
}

async function renderPage() {
  const title=NAV.find(item=>item[0]===state.page)?.[1]||"Overview";
  $("#current-page-title").textContent=title;
  const content=$("#page-content");
  try {
    if(state.page==="dashboard") {
      content.innerHTML=renderDashboard()+
        '<section class="panel business-overview-panel"><div class="panel-head"><div><span class="dashboard-kicker">OWNER WORKSPACE 2.0</span><h2>Daily business operations</h2><small>Live totals from posted sales, purchases, stock and expenses.</small></div><button class="action-btn" type="button" id="refresh-business-overview">Refresh</button></div><div class="panel-body" id="business-overview-content"><div class="blank-state">Loading operational figures…</div></div></section>';
      const refreshOverview=async()=>{
        const host=$("#business-overview-content");if(!host)return;
        try{
          const data=await api("admin/business/overview");
          const cards=[
            ["Today’s sales",data.salesToday],["Today’s purchases",data.purchasesToday],
            ["Sales this month",data.salesMonth],["Outstanding receivables",data.outstandingReceivables],
            ["Month expenses",data.expensesMonth]
          ];
          host.innerHTML='<div class="business-overview-grid">'+cards.map(([label,value])=>'<article><span>'+esc(label)+'</span><strong>'+new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(value)||0)+'</strong></article>').join("")+
            '<article><span>Active customers</span><strong>'+Number(data.activeCustomers||0).toLocaleString("en-IN")+'</strong></article><article><span>Active suppliers</span><strong>'+Number(data.activeSuppliers||0).toLocaleString("en-IN")+'</strong></article><article><span>Inventory pieces</span><strong>'+Number(data.stockPieces||0).toLocaleString("en-IN")+'</strong></article><article><span>Pending repairs / karigar jobs</span><strong>'+Number(data.pendingRepairs||0)+' / '+Number(data.pendingKarigarJobs||0)+'</strong></article></div>'+
            '<div class="business-metal-summary">'+(data.stockByMetal||[]).map(item=>'<span>'+esc(nice(item.metalType))+': <strong>'+Number(item.weightGrams||0).toFixed(3)+' g</strong> · '+Number(item.pieces||0)+' pcs</span>').join("")+'</div>';
        }catch(error){host.innerHTML='<div class="notice warning">Operational summary is not available yet. Check whether migration 0013 has been applied. '+esc(error.message)+'</div>';}
      };
      $("#refresh-business-overview")?.addEventListener("click",refreshOverview);
      await refreshOverview();
    }
    if(state.page==="customers") { await loadBusinessLists();content.innerHTML=renderCustomers();bindCustomers(); }
    if(state.page==="suppliers") { await loadBusinessLists();content.innerHTML=renderSuppliers();bindSuppliers(); }
    if(state.page==="inventory") { const d=await api("admin/business/inventory");state.inventory=d.items||[];content.innerHTML=renderInventory();bindInventory(); }
    if(state.page==="purchases") { const [s,p]=await Promise.all([api("admin/business/suppliers"),api("admin/business/purchases")]);state.suppliers=s.suppliers||[];state.purchases=p.purchases||[];content.innerHTML=renderPurchases();bindPurchases(); }
    if(state.page==="pos") { const [c,i,v]=await Promise.all([api("admin/business/customers"),api("admin/business/inventory"),api("admin/business/sales")]);state.customers=c.customers||[];state.inventory=i.items||[];state.sales=v.sales||[];content.innerHTML=renderPos();bindPos(); }
    if(state.page==="expenses") { const d=await api("admin/business/expenses");state.expenses=d.expenses||[];content.innerHTML=renderExpenses();bindExpenses(); }
    if(state.page==="metal-stock") { await loadMetalData();content.innerHTML=renderMetalStock();bindMetalStock(); }
    if(state.page==="karigars") { const d=await api("admin/business/karigars");state.karigars=d.karigars||[];content.innerHTML=renderKarigars();bindKarigars(); }
    if(state.page==="jobs") { await Promise.all([loadKarigarData(),loadMetalData()]);content.innerHTML=renderJobs();bindJobs(); }
    if(state.page==="repairs") { const [r,c]=await Promise.all([api("admin/business/repairs"),api("admin/business/customers")]);state.repairs=r.repairs||[];state.customers=c.customers||[];content.innerHTML=renderRepairs();bindRepairs(); }
    if(state.page==="exchanges") { await loadExchanges();content.innerHTML=renderExchanges();bindExchanges(); }
    if(state.page==="accounts") { await loadPaymentAccounts();content.innerHTML=renderAccounts();bindAccounts(); }
    if(state.page==="business-reports") { const now=indiaBusinessDateInput(),from=state.businessReports?.from||now.slice(0,8)+"01",to=state.businessReports?.to||now;await loadBusinessReports(from,to);content.innerHTML=renderBusinessReports();bindBusinessReports(); }
        if(state.page==="products") { content.innerHTML=renderProducts();await refreshMedia();bindProductForm(); }
    if(state.page==="gallery") { await Promise.all([refreshMedia(),refreshGallery()]); content.innerHTML=renderGallery(); bindGalleryForm(); }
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
          ["customerName","customerPhone","itemName","huid","itemDescription","purityLabel","rateSourceNote","customerNotes","notes","cashPaid","upiPaid","otherPaid","upiReference","paymentNote"].forEach(name => {
            const field=form.elements.namedItem(name);
            if(field?.closest(".field")) field.closest(".field").hidden=true;
          });
          $("#gold-bill-workflow")?.setAttribute("hidden","");
          $("#gold-photo-section")?.setAttribute("hidden","");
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
          form?.addEventListener("submit", event => {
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
    if(state.page==="analytics") { content.innerHTML=renderAnalytics();await refreshAnalytics(); }
    content.querySelectorAll("[data-open-page]").forEach(button=>button.addEventListener("click",()=>navigate(button.dataset.openPage)));
  } catch(error) {
    content.innerHTML=`<div class="notice warning">${esc(error.message)}</div><button class="secondary-btn" id="retry-page">Try again</button>`;
    content.querySelector("#retry-page")?.addEventListener("click",renderPage);
  }
  applyAdminLanguage();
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
