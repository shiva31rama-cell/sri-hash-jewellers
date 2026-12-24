const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
function readSavedDesigns() {
  try { const value=JSON.parse(localStorage.getItem("sri-hash-saved-designs")||"[]");return Array.isArray(value)?[...new Set(value.filter(id=>typeof id==="string"))].slice(0,100):[]; }
  catch { return []; }
}
const state = { profile: null, products: [], services: [], locations: [], gallery: [], marketRates: [], marketRatesEnabled: false, customerStories: [], category: "All", search: "", savedIds: readSavedDesigns(), showSaved: false };
let visitorKey = "";

async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body instanceof FormData ? {} : { "content-type": "application/json" }), ...(options.headers || {}) }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "Something went wrong. Please try again.");
  return payload;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function iconSvg(name, className = "ui-icon") {
  return `<svg class="${className}" aria-hidden="true" focusable="false"><use href="/assets/icons.svg#icon-${name}"></use></svg>`;
}
function phoneForLink(value) { return String(value || "").replace(/\D/g, ""); }
function updateSavedFilter() {
  const button=$("#saved-filter"),count=$("#saved-count");
  if(button){button.setAttribute("aria-pressed",String(state.showSaved));button.classList.toggle("active",state.showSaved);}
  if(count)count.textContent=String(state.savedIds.length);
}
function saveDesign(id) {
  const exists=state.savedIds.includes(id);
  const next=exists?state.savedIds.filter(savedId=>savedId!==id):[...state.savedIds,id].slice(-100);
  try{localStorage.setItem("sri-hash-saved-designs",JSON.stringify(next));state.savedIds=next;renderProducts();updateSavedFilter();showToast(exists?"Design removed from your saved list.":"Design saved on this device.");}
  catch{showToast("This browser could not save the design. Check its local storage settings.");}
}
function showToast(message) {
  const toast = $("#toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 3200);
}
function setStatus(element, message, kind = "") {
  if (!element) return;
  element.textContent = message;
  element.className = `form-status ${kind}`.trim();
}
function track(eventType, path = location.pathname, productId = "") {
  if (!visitorKey) return;
  api("analytics", {
    method: "POST",
    body: JSON.stringify({ visitorKey, eventType, path, productId })
  }).catch(() => {});
}
function createVisitorKey() {
  const key = "shj_visitor_v1";
  try {
    let value = sessionStorage.getItem(key);
    if (!value) {
      value = crypto.randomUUID();
      sessionStorage.setItem(key, value);
    }
    return value;
  } catch {
    return "";
  }
}
function setupAnalyticsConsent() {
  const banner = $("#analytics-consent");
  if (!banner) return;
  let consent = "";
  try { consent = localStorage.getItem("shj_analytics_consent") || ""; } catch {}
  visitorKey = consent === "yes" ? createVisitorKey() : "";
  banner.hidden = consent === "yes" || consent === "no";
  $("#analytics-accept")?.addEventListener("click", () => {
    try { localStorage.setItem("shj_analytics_consent", "yes"); } catch {}
    visitorKey = createVisitorKey();
    banner.hidden = true;
      showToast("Optional anonymous session counting is enabled.");
  });
  $("#analytics-decline")?.addEventListener("click", () => {
    try { localStorage.setItem("shj_analytics_consent", "no"); sessionStorage.removeItem("shj_visitor_v1"); } catch {}
    visitorKey = "";
    banner.hidden = true;
    showToast("Optional analytics has been declined.");
  });
  $("#privacy-settings")?.addEventListener("click", () => {
    try { localStorage.removeItem("shj_analytics_consent"); sessionStorage.removeItem("shj_visitor_v1"); } catch {}
    visitorKey = "";
    banner.hidden = false;
    banner.scrollIntoView({behavior:"smooth",block:"end"});
  });
}
function formatPhone(phone) {
  const digits = phoneForLink(phone);
  if (digits.length === 10) return `+91 ${digits.slice(0,5)} ${digits.slice(5)}`;
  return phone || "";
}
function applyProfile(profile) {
  state.profile = profile;
  const name = profile.businessName || "SRI HASH Jewellers";
  const brandText = name.toUpperCase().replace(/\s+JEWELLERS?$/i,"").trim() || name.toUpperCase();
  document.title = `${name} | ${profile.tagline || "Jewellery, chosen with care"}`;
  $("#brand-name").textContent = brandText;
  $("#footer-brand").textContent = brandText;
  $("#brand-subtitle").textContent = profile.brandSubtitle || "JEWELLERS";
  $("#footer-brand-subtitle").textContent = profile.brandSubtitle || "JEWELLERS";
  $("#top-location").textContent = profile.address || "Bhimavaram, Andhra Pradesh";
  $("#top-hours").textContent = profile.hours || "Message us through our official channels";
  $("#hero-description").textContent = profile.description || "";
  $("#business-tagline").textContent = profile.tagline || "Thoughtful jewellery, personal service.";
  $("#footer-address").textContent = profile.address || "";
  $("#privacy-notice").textContent = profile.privacyNotice || "This website displays business-approved information and links to official communication channels. Do not send payment credentials or sensitive identity documents through social media.";
  const primary = profile.brandPrimaryColor || "#233b32";
  const accent = profile.brandAccentColor || "#b79a62";
  document.documentElement.style.setProperty("--brand-primary",primary);
  document.documentElement.style.setProperty("--brand-accent",accent);
  $("#dynamic-theme-color")?.setAttribute("content",primary);
  $("#dynamic-og-title")?.setAttribute("content",name);
  $("#dynamic-og-description")?.setAttribute("content",profile.tagline||"Jewellery, chosen with care.");
  if(profile.brandOgImageUrl) $("#dynamic-og-image")?.setAttribute("content",new URL(profile.brandOgImageUrl,location.origin).href);
  if(profile.brandFaviconUrl) $("#dynamic-favicon")?.setAttribute("href",profile.brandFaviconUrl);
  const useDarkLogo=document.documentElement.dataset.theme==="dark"&&profile.brandLogoDarkUrl;
  const logoUrl=useDarkLogo||profile.brandLogoUrl||"";
  for(const id of ["brand-logo","footer-brand-logo"]){
    const logo=$("#"+id);if(!logo)continue;
    logo.hidden=!logoUrl;
    if(logoUrl)logo.src=logoUrl;
  }
  const phones=[
    ["primary-phone-link",profile.primaryPhone||""],
    ["secondary-phone-link",profile.secondaryPhone||""]
  ];
  for(const [id,phone] of phones){
    const link=$("#"+id);if(!link)continue;
    const digits=phoneForLink(phone);
    link.hidden=!digits;
    if(digits){link.href="tel:"+digits;link.textContent=formatPhone(phone);}
  }
  const email=$("#email-link");
  if(email){email.hidden=!profile.email; if(profile.email){email.href="mailto:"+profile.email;email.textContent=profile.email;}}
  const whatsapp = phoneForLink(profile.whatsappNumber);
  const social = [
    ["whatsapp-link", whatsapp ? `https://wa.me/${whatsapp}` : ""],
    ["instagram-link", profile.instagramUrl || ""],
    ["facebook-link", profile.facebookUrl || ""],
    ["youtube-link", profile.youtubeUrl || ""]
  ];
  for (const [id,href] of social) {
    const link = $("#"+id);
    if (!link) continue;
    link.hidden = !href;
    if (href) link.href = href;
  }
  $("#social-links").innerHTML = social.filter(([,href])=>href).map(([id,href]) =>
    `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${id==="whatsapp-link"?"WhatsApp":id==="instagram-link"?"Instagram":id==="facebook-link"?"Facebook":"YouTube"} ↗</a>`
  ).join("");
  if (profile.gstinPublic && profile.gstin) {
    const legal = $("#business-legal");
    legal.hidden = false;
    legal.textContent = [profile.registeredBusinessName,profile.tradeName ? `Trade name: ${profile.tradeName}` : "",profile.businessAddress,profile.businessPincode ? `PIN: ${profile.businessPincode}` : "",`GSTIN: ${profile.gstin}`,profile.hallmarkDisclosure].filter(Boolean).join(" · ");
  }
}
function renderCategories() {
  const categories = ["All", ...new Set(state.products.map(product => product.category).filter(Boolean))];
  $("#category-list").innerHTML = categories.map(category => `<button class="category-chip ${state.category === category ? "active" : ""}" type="button" data-category="${escapeHtml(category)}">${escapeHtml(category === "All" ? "All designs" : category)}</button>`).join("");
  updateSavedFilter();
  $$("#category-list [data-category]").forEach(button => button.addEventListener("click", () => {
    state.category = button.dataset.category;
    renderCategories();
    renderProducts();
  }));
}
function enquireProduct(product) {
  if (!product) return;
  track("product_interest", "/#collection", product.id);
  const message = `Hello ${state.profile?.businessName || "SRI HASH Jewellers"}. I would like to enquire about the ${product.name} (${product.category}) reference design. Please share current options and final specifications.`;
  const whatsapp = phoneForLink(state.profile?.whatsappNumber);
  if (whatsapp) window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  else {
    $("#design-dialog")?.close();
    navigateCustomer("visit");
    showToast("The owner has not configured WhatsApp yet.");
  }
}
function openDesignDetails(id) {
  const product = state.products.find(item => item.id === id);
  const dialog = $("#design-dialog");
  const host = $("#design-dialog-content");
  if (!product || !dialog || !host) return;
  const saved = state.savedIds.includes(product.id);
  const visual = product.imageUrl
    ? `<img class="design-detail-image" src="${escapeHtml(product.imageUrl)}" alt="${escapeHtml(product.name)}">`
    : `<div class="design-detail-placeholder">${iconSvg("image")}<span>Owner-approved product photo will appear here.</span></div>`;
  host.innerHTML = `
    <div class="design-detail-layout">
      <div class="design-detail-visual">${visual}</div>
      <div class="design-detail-copy">
        <span class="design-detail-category">${escapeHtml(product.category)} · REFERENCE DESIGN</span>
        <h2 id="design-dialog-title">${escapeHtml(product.name)}</h2>
        <p>${escapeHtml(product.description || "Ask the team about this design and current options.")}</p>
        <div class="design-detail-note">This is a reference design. Current availability, metal, purity, weight, specifications and final price must be confirmed with the business.</div>
        <div class="design-detail-actions">
          <button class="button button-dark" type="button" id="design-detail-enquire">Enquire about this design <span aria-hidden="true">↗</span></button>
          <button class="save-design" type="button" id="design-detail-save" aria-pressed="${String(saved)}">${iconSvg("heart")}<span>${saved ? "Saved" : "Save design"}</span></button>
        </div>
      </div>
    </div>`;
  $("#design-detail-enquire").addEventListener("click", () => enquireProduct(product));
  $("#design-detail-save").addEventListener("click", () => {
    saveDesign(product.id);
    const isSaved = state.savedIds.includes(product.id);
    const button = $("#design-detail-save");
    button.setAttribute("aria-pressed", String(isSaved));
    button.querySelector("span").textContent = isSaved ? "Saved" : "Save design";
  });
  if (!dialog.open) dialog.showModal();
}
function renderProducts() {
  const term = state.search.toLowerCase();
  const list = state.products.filter(product =>
    (state.category === "All" || product.category === state.category) &&
    `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(term) &&
    (!state.showSaved || state.savedIds.includes(product.id))
  );
  $("#catalog-count").textContent = state.showSaved
    ? `${list.length} saved design${list.length === 1 ? "" : "s"} on this device`
    : `${list.length} design${list.length === 1 ? "" : "s"} shown`;
  const empty = state.showSaved
    ? "You have not saved any designs yet. Tap Save on a design to keep it in this list on this device."
    : "No designs match that search. Try another term or choose a different category.";
  $("#product-grid").innerHTML = list.length ? list.map(product => {
    const saved = state.savedIds.includes(product.id);
    return `
    <article class="product-card">
      <button class="product-card-open" type="button" data-details="${escapeHtml(product.id)}" aria-label="View details for ${escapeHtml(product.name)}">
        <span class="product-visual">
          ${product.imageUrl ? `<img src="${escapeHtml(product.imageUrl)}" alt="" loading="lazy">` : `<span class="product-placeholder" aria-label="Owner photo has not been added"><span class="placeholder-label">PHOTO TO BE ADDED</span>${iconSvg("image", "placeholder-icon")}</span>`}
        </span>
        <span class="product-info">
          <span class="product-meta"><span>${escapeHtml(product.category)}</span><span>REFERENCE DESIGN</span></span>
          <span class="product-title">${escapeHtml(product.name)}</span>
          <span class="product-description">${escapeHtml(product.description || "Ask us about this design and current options.")}</span>
          <span class="product-view-hint">View design details <span aria-hidden="true">↗</span></span>
        </span>
      </button>
      <div class="product-card-footer">
        <button class="save-design" type="button" data-save="${escapeHtml(product.id)}" aria-pressed="${String(saved)}" aria-label="${saved ? "Remove saved design" : "Save design"}">${iconSvg("heart")}<span>${saved ? "Saved" : "Save"}</span></button>
      </div>
    </article>`;
  }).join("") : `<div class="empty-state">${empty}</div>`;
  const productGrid = $("#product-grid");
  $$("[data-save]", productGrid).forEach(button => button.addEventListener("click", () => saveDesign(button.dataset.save)));
  $$("[data-details]", productGrid).forEach(button => button.addEventListener("click", () => openDesignDetails(button.dataset.details)));
}
function renderServices() {
  const iconMap = {gem:"gem",layers:"layers",wrench:"tool","package-check":"package",star:"star",sparkle:"sparkles",default:"sparkles"};
  $("#service-grid").innerHTML = state.services.length ? state.services.map((service, index) => `
    <article class="service-card"><span class="service-number">0${index + 1} / SERVICE</span><div class="service-icon" aria-hidden="true">${iconSvg(iconMap[service.icon] || iconMap.default)}</div><h3>${escapeHtml(service.title)}</h3><p>${escapeHtml(service.description)}</p></article>
  `).join("") : '<p class="empty-state">Services will be updated soon. Contact us to discuss your requirements.</p>';
}
function renderMarketRates(data) {
  const section=$("#market-rates");
  const rates=data?.rates||[];
  if(!section)return;
  section.dataset.available=String(Boolean(data?.enabled));
  $("#market-rates-grid").innerHTML=rates.length?rates.map(rate=>`<article class="market-rate-card"><span>${escapeHtml(rate.metal.toUpperCase())}</span><strong>${new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(rate.pricePerGram)||0)}</strong><small>per gram · spot reference</small></article>`).join(""):'<div class="market-rate-empty"><strong>Live market references are temporarily unavailable.</strong><span>We do not display an unverified or outdated price. Contact the shop for a current quotation.</span></div>';
  $("#market-rates-note").innerHTML=rates.length?`Source: <a href="https://goldapi.dev/" target="_blank" rel="noopener noreferrer">GoldAPI.dev</a> live spot data · Last fetched ${escapeHtml(data.updatedAt||"time unavailable")}. These indicative prices are not an official benchmark or a guaranteed shop quotation.`:"Live data has not been refreshed successfully. No estimated price is shown.";
}
function renderCustomerStories(data) {
  const section=$("#customer-stories");
  if(!section)return;
  const stats=data?.stats||{},stories=data?.stories||[];
  $("#customer-story-stats").hidden=stories.length===0;
  $("#customer-count").textContent=Number(stats.customers||0).toLocaleString("en-IN");
  $("#completed-order-count").textContent=Number(stats.completedOrders||0).toLocaleString("en-IN");
  $("#featured-story-count").textContent=Number(stats.featuredStories||0).toLocaleString("en-IN");
  $("#customer-story-grid").innerHTML=stories.length?stories.map(story=>{
    const media=story.videoUrl?`<video controls playsinline preload="metadata" poster="${escapeHtml(story.imageUrl||"")}"><source src="${escapeHtml(story.videoUrl)}" type="${escapeHtml(story.videoType||"video/mp4")}"></video>`:story.imageUrl?`<img src="${escapeHtml(story.imageUrl)}" alt="${escapeHtml(story.designTitle)}" loading="lazy">`:'<div class="customer-story-placeholder">✦</div>';
    return `<article class="customer-story-card"><div class="customer-story-media">${media}</div><div class="customer-story-copy"><span>${escapeHtml(story.customerLabel||"Customer")}</span><h3>${escapeHtml(story.designTitle)}</h3><p>${escapeHtml(story.feedback||"A custom creation completed with our team.")}</p></div></article>`;
  }).join(""):'<div class="empty-state">No customer stories have been published yet. Approved creations will appear here when available.</div>';
}
function renderGallery() {
  const section = $("#gallery");
  const host = $("#gallery-grid");
  if (!section || !host) return;
  host.innerHTML = state.gallery.length ? state.gallery.map(item => {
    const media = item.contentType?.startsWith("video/")
      ? `<video src="${escapeHtml(item.url)}" controls playsinline preload="metadata" aria-label="${escapeHtml(item.title || "SRI HASH gallery video")}"></video>`
      : `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.title || "SRI HASH Jewellers gallery image")}" loading="lazy">`;
    return `<article class="gallery-item"><div class="gallery-media">${media}</div><div class="gallery-caption"><h3>${escapeHtml(item.title || "From SRI HASH Jewellers")}</h3><p>${escapeHtml(item.caption || "")}</p></div></article>`;
  }).join("") : '<div class="empty-state">The owner has not published gallery photographs yet. Please check back soon.</div>';
}
function renderLocations() {
  const host = $("#location-grid");
  if (!host) return;
  host.innerHTML = state.locations.length ? state.locations.map((location, index) => {
    const mapUrl = location.mapUrl || (index === 0 ? state.profile?.mapUrl : "");
    return `
    <article class="location-card">
      <span class="visit-label">LOCATION 0${index + 1}</span>
      <h3>${escapeHtml(location.title)}</h3>
      <p>${escapeHtml(location.address || "Contact us for address details")}<br>${escapeHtml(location.hours || "")}${location.phone ? `<br>${escapeHtml(location.phone)}` : ""}</p>
      ${mapUrl ? `<a class="text-link" href="${escapeHtml(mapUrl)}" target="_blank" rel="noopener noreferrer">Open directions <span aria-hidden="true">↗</span></a>` : ""}
    </article>
  `;
  }).join("") : '<div class="empty-state">Location details will be updated by the business team.</div>';
  const main = state.locations[0];
  if (main?.phone && !state.profile?.primaryPhone) $("#visit-phone").textContent = main.phone;
}
const CUSTOMER_ROUTE_VIEWS = {
  home: [".hero", ".intro-strip", "#brand-promotion", "#gold-quality", "#market-rates", "#about"],
  designs: ["#collection"],
  gallery: ["#gallery"],
  stories: ["#customer-stories"],
  services: ["#services"],
  visit: ["#visit"]
};
const CUSTOMER_ROUTE_ALIASES = {
  home:"home", collection:"designs", designs:"designs", gallery:"gallery",
  "customer-stories":"stories", stories:"stories",
  services:"services", "brand-promotion":"home", about:"home", visit:"visit"
};
let activeCustomerRoute = "home";
function routeForCustomerHash(value) {
  const raw = String(value || "").replace(/^#/, "").replace(/^[/]+/, "");
  return CUSTOMER_ROUTE_ALIASES[raw] || (CUSTOMER_ROUTE_VIEWS[raw] ? raw : null);
}
function customerRouteFromLocation() {
  return routeForCustomerHash(location.hash) || "home";
}
function navigateCustomer(page, options = {}) {
  const route = CUSTOMER_ROUTE_VIEWS[page] ? page : "home";
  const canonicalHash = "#/" + route;
  if (location.hash !== canonicalHash) {
    if (options.updateHistory === false || options.replace) history.replaceState({ customerPage: route }, "", canonicalHash);
    else history.pushState({ customerPage: route }, "", canonicalHash);
  }
  activeCustomerRoute = route;
  const main = $("#home");
  const visible = new Set(CUSTOMER_ROUTE_VIEWS[route].map(selector => $(selector, main)).filter(Boolean));
  [...main.children].forEach(child => { child.hidden = !visible.has(child); });
  if(route==="home"&&!state.marketRatesEnabled) $("#market-rates").hidden=true;
  document.body.dataset.customerPage = route;
  $$('a[href^="#"]').forEach(link => {
    const targetRoute = routeForCustomerHash(link.getAttribute("href"));
    if (targetRoute === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  const nav = $("#main-nav"), toggle = $("#menu-toggle");
  nav?.classList.remove("open");
  toggle?.setAttribute("aria-expanded", "false");
  toggle?.setAttribute("aria-label", "Open menu");
  document.documentElement.style.scrollBehavior = "auto";
  window.scrollTo(0, 0);
  requestAnimationFrame(() => document.documentElement.style.removeProperty("scroll-behavior"));
  if (visitorKey) track("page_view", "/" + route);
}
function setupCustomerRouting() {
  document.addEventListener("click", event => {
    const target = event.target;
    const link = target?.closest?.('a[href^="#"]');
    if (!link) return;
    const route = routeForCustomerHash(link.getAttribute("href"));
    if (!route) return;
    event.preventDefault();
    navigateCustomer(route);
  }, true);
  window.addEventListener("popstate", () => {
    const route = customerRouteFromLocation();
    if (route !== activeCustomerRoute) navigateCustomer(route, { updateHistory: false });
  });
  window.addEventListener("hashchange", () => {
    const route = customerRouteFromLocation();
    if (route !== activeCustomerRoute) navigateCustomer(route, { updateHistory: false });
  });
  navigateCustomer(customerRouteFromLocation(), { replace: true });
}
function applyPublicTheme(theme) {
  const allowed=["forest","ivory","dark"];
  const selected=allowed.includes(theme)?theme:"forest";
  document.documentElement.dataset.theme=selected;
  const picker=$("#public-theme-select");
  if(picker)picker.value=selected;
  localStorage.setItem("sri-hash-public-theme",selected);
  if(state.profile){
    const logoUrl=selected==="dark"&&state.profile.brandLogoDarkUrl?state.profile.brandLogoDarkUrl:state.profile.brandLogoUrl||"";
    for(const id of ["brand-logo","footer-brand-logo"]){
      const logo=$("#"+id);if(!logo)continue;
      logo.hidden=!logoUrl;
      if(logoUrl)logo.src=logoUrl;
    }
  }
}
function renderHeroShowcase() {
  const host=$("#hero-showcase-visual");
  if(!host)return;
  const chosen=state.gallery.find(item=>item.contentType?.startsWith("image/")&&item.url)||
    state.products.find(item=>item.imageUrl);
  if(chosen){
    const title=chosen.title||chosen.name||"Selected jewellery design";
    const caption=chosen.caption||chosen.description||"A selected reference from SRI HASH Jewellers.";
    host.innerHTML='<img class="hero-showcase-image" src="'+escapeHtml(chosen.url||chosen.imageUrl)+'" alt="'+escapeHtml(title)+'" fetchpriority="high"><span class="hero-photo-label">THE SRI HASH EDIT</span>';
    $("#hero-showcase-title").textContent=title;
    $("#hero-showcase-caption").textContent=caption;
  }else{
    host.innerHTML='<div class="hero-showcase-placeholder"><span>SH</span><small>JEWELLERY STUDIO</small></div><span class="hero-photo-label">THE SRI HASH EDIT</span>';
    $("#hero-showcase-title").textContent="Considered details. Timeless design.";
    $("#hero-showcase-caption").textContent="Explore the collection curated by SRI HASH Jewellers.";
  }
}
function setupNavigation() {
  const savedTheme=localStorage.getItem("sri-hash-public-theme")||"forest";
  applyPublicTheme(savedTheme);
  $("#public-theme-select")?.addEventListener("change",event=>applyPublicTheme(event.target.value));
  const toggle=$("#menu-toggle"),nav=$("#main-nav");
  toggle?.addEventListener("click",()=>{
    const open=nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded",String(open));
    toggle.setAttribute("aria-label",open?"Close menu":"Open menu");
  });
  $$("a",nav).forEach(link=>link.addEventListener("click",()=>{
    nav.classList.remove("open");
    toggle?.setAttribute("aria-expanded","false");
    toggle?.setAttribute("aria-label","Open menu");
  }));
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&nav?.classList.contains("open")){
      nav.classList.remove("open");
      toggle?.setAttribute("aria-expanded","false");
      toggle?.setAttribute("aria-label","Open menu");
      toggle?.focus();
    }
  });
}
async function init() {
  $("#copyright-year").textContent = new Date().getFullYear();
  setupAnalyticsConsent();
  setupNavigation();
  setupCustomerRouting();

  $("#catalog-search").addEventListener("input", event => {
    state.search = event.target.value.trim();
    renderProducts();
  });
  $("#saved-filter")?.addEventListener("click", () => {
    state.showSaved = !state.showSaved;
    updateSavedFilter();
    renderProducts();
  });
  $("#design-dialog-close")?.addEventListener("click", () => $("#design-dialog")?.close());
  $("#design-dialog")?.addEventListener("click", event => {
    if (event.target === $("#design-dialog")) $("#design-dialog").close();
  });

  updateSavedFilter();
  track("page_view", "/" + activeCustomerRoute);
  const requests=await Promise.allSettled([
    api("public/profile"),api("public/products"),api("public/services"),api("public/locations"),
    api("public/gallery"),api("public/market-rates"),api("public/customer-stories")
  ]);
  const value=(index,fallback)=>requests[index].status==="fulfilled"?requests[index].value:fallback;
  const failures=requests.filter(item=>item.status==="rejected");
  const profile=value(0,{profile:{}}),products=value(1,{products:[]}),services=value(2,{services:[]}),
    locations=value(3,{locations:[]}),gallery=value(4,{gallery:[]}),marketRates=value(5,{enabled:false,rates:[]}),
    customerStories=value(6,{stories:[],stats:{}});
  applyProfile(profile.profile||{});
  state.products=products.products||[];
  state.services=services.services||[];
  state.locations=locations.locations||[];
  state.gallery=gallery.gallery||[];
  state.marketRates=marketRates.rates||[];
  state.marketRatesEnabled=Boolean(marketRates.enabled);
  state.customerStories=customerStories.stories||[];
  renderCategories();
  renderProducts();
  renderServices();
  renderLocations();
  renderGallery();
  renderHeroShowcase();
  renderMarketRates(marketRates);
  if(activeCustomerRoute==="home")$("#market-rates").hidden=!state.marketRatesEnabled;
  renderCustomerStories(customerStories);
  if(failures.length)showToast("Some website content could not be loaded. Other sections remain available.");
}
document.addEventListener("DOMContentLoaded", init);
