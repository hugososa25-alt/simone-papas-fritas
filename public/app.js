let menu = { products: [], toppings: [], sauces: [], categories: [] };
let orders = [];
let selectedProductIndex = null;
let productChosenByUser = false;
let selectedCategoryName = "Papas y comidas";
let selectedToppings = [];
let selectedSauces = [];
let itemQty = 1;
let cart = [];
let paymentReceiptData = "";
let paymentReceiptName = "";

try {
  const savedCart = JSON.parse(sessionStorage.getItem("simoneCart") || "[]");
  if (Array.isArray(savedCart)) cart = savedCart;
} catch(e) {}
let delivery = "Envío a domicilio";
let tableNumber = null;
let tableReservationToken = sessionStorage.getItem("simoneTableReservationToken") || "";
let availableImages = [];

function ensureTableReservationToken() {
  if (!tableReservationToken) {
    tableReservationToken = "mesa_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 12);
    sessionStorage.setItem("simoneTableReservationToken", tableReservationToken);
  }
  return tableReservationToken;
}

async function api(path, options) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options
  });
  if (!res.ok) throw new Error("Error");
  return res.json();
}

async function loadMenu() {
  menu = await api("/api/menu");

  try {
    orders = sessionStorage.getItem("simoneAdmin")==="1" ? await api("/api/orders") : [];
  } catch(e) {
    orders = [];
  }

  try {
    availableImages = sessionStorage.getItem("simoneAdmin")==="1" ? await api("/api/images") : [];
  } catch(e) {
    availableImages = [];
  }

  resetSelections();
  render();
  renderProductImageSelector();
}

function renderProductImageSelector() {
  const selector = get("newProductImage");
  const preview = get("newProductImagePreview");

  if (!selector || !availableImages.length) return;

  const previousValue = selector.value;

  selector.innerHTML = availableImages.map(img => {
    const imagePath = typeof img === "string" ? img : img.path;
    const imageName = typeof img === "string"
      ? img.replace(/^img\//, "")
      : (img.name || imagePath.replace(/^img\//, ""));

    return `<option value="${imagePath}">${imageName}</option>`;
  }).join("");

  if (availableImages.some(img => (typeof img === "string" ? img : img.path) === previousValue)) {
    selector.value = previousValue;
  }

  if (preview && selector.value) {
    preview.src = selector.value;
  }

  selector.onchange = function() {
    if (preview) preview.src = this.value;
  };
}

function money(n) {
  return "$" + Number(n || 0).toLocaleString("es-AR");
}

function get(id) {
  return document.getElementById(id);
}

function val(id) {
  return get(id).value.trim();
}

function activeProducts() {
  return menu.products.filter(p => {
    if (!p.active) return false;
    const publication = p.publication || "both";
    if (tableNumber !== null) return publication !== "takeaway";
    return publication !== "table";
  });
}

function activeToppings() {
  return menu.toppings.filter(t => t.active);
}

function activeSauces() {
  return menu.sauces.filter(s => s.active);
}

function activeCategories() {
  return (menu.categories || []).filter(c => c.active !== false);
}

function categoryName(id) {
  const c = (menu.categories || []).find(x => Number(x.id) === Number(id));
  return c ? c.name : "Papas y comidas";
}

function currentProduct() {
  const arr = activeProducts();
  if (selectedProductIndex === null || !arr[selectedProductIndex]) return null;
  return arr[selectedProductIndex];
}

function resetSelections() {
  selectedToppings = [];
  selectedSauces = [];
  itemQty = 1;
}

function selectProduct(i) {
  selectedProductIndex = i;
  productChosenByUser = true;
  resetSelections();
  render();

  const customize = get("customize");
  if (customize && customize.style.display !== "none") {
    customize.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function scrollToCategory(categoryNameToFind) {
  const category = activeCategories().find(c =>
    String(c.name || "").trim().toLowerCase() ===
    String(categoryNameToFind || "").trim().toLowerCase()
  );

  if (!category) return;

  selectedCategoryName = category.name;
  productChosenByUser = false;
  selectedProductIndex = null;
  resetSelections();

  const customize = get("customize");
  if (customize) customize.style.display = "none";

  render();

  const grid = get("productsGrid");
  if (grid) {
    grid.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }
}

function toggle(type, name) {
  const arr = type === "topping" ? selectedToppings : selectedSauces;
  const idx = arr.indexOf(name);

  if (idx >= 0) {
    arr.splice(idx, 1);
  } else {
    arr.push(name);
  }

  render();
}

function changeQty(n) {
  itemQty = Math.max(1, itemQty + n);
  render();
}

function addToCart() {
  const p = currentProduct();
  if (!p) return;

  cart.push({
    productId: p.id,
    product: p.name,
    image: p.image || "",
    detail: p.detail || "",
    quantity: itemQty,
    unitPrice: p.price,
    total: p.price * itemQty,
    mode: p.mode,
    toppings:
      p.mode === "toppings"
        ? selectedToppings.slice()
        : [],
    sauces:
      p.mode === "directo"
        ? []
        : selectedSauces.slice()
  });

  resetOrderRequestId();
  resetSelections();
  render();
  showCartToast("✅ Agregado al carrito");
}

function showCartToast(message) {
  let toast = document.getElementById("cartToast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "cartToast";
    toast.style.cssText = "position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:90;background:#19b83e;color:white;padding:12px 18px;border-radius:999px;font-weight:900;box-shadow:0 8px 25px rgba(0,0,0,.45);";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.style.display = "block";
  clearTimeout(window.__simoneToastTimer);
  window.__simoneToastTimer = setTimeout(() => toast.style.display = "none", 1800);
}

async function handlePaymentReceipt(input) {
  const file = input && input.files ? input.files[0] : null;
  const status = get("paymentReceiptStatus");
  if (!file) {
    paymentReceiptData = "";
    paymentReceiptName = "";
    if (status) { status.textContent = "Todavía no adjuntaste un comprobante."; status.classList.remove("ready"); }
    return;
  }
  if (!file.type.startsWith("image/")) {
    input.value = "";
    return alert("El comprobante debe ser una imagen.");
  }
  if (status) { status.textContent = "Preparando comprobante..."; status.classList.remove("ready"); }
  try {
    paymentReceiptData = await compressReceiptImage(file);
    paymentReceiptName = file.name || "comprobante.jpg";
    if (status) { status.textContent = "✅ Comprobante adjuntado: " + paymentReceiptName; status.classList.add("ready"); }
    if (delivery !== "Consumo en mesa" && get("payment")?.value === "Mercado Pago") {
      const missing = orderDataMissing();
      if (missing) {
        if (status) status.textContent = "Comprobante listo. " + missing + " Luego tocá CONFIRMAR PEDIDO.";
        alert(missing + " El comprobante quedó adjuntado. Al completar los datos, tocá CONFIRMAR PEDIDO.");
      } else {
        await sendOrder(true);
      }
    }
  } catch(e) {
    paymentReceiptData = "";
    paymentReceiptName = "";
    input.value = "";
    if (status) status.textContent = "No se pudo cargar el comprobante.";
    alert("No se pudo preparar el comprobante. Probá con otra imagen.");
  }
}

function compressReceiptImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const maxSide = 1200;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function removeCartItem(i) {
  resetOrderRequestId();
  cart.splice(i, 1);
  render();
}

function cartTotal() {
  return cart.reduce((s, i) => s + Number(i.total || 0), 0);
}

function openCart() {
  get("cartDrawer").classList.add("active");
  if (!history.state || history.state.simoneView !== "cart") {
    history.pushState({ simoneView: "cart" }, "", location.href);
  }
  render();
}

function closeCart(fromPopState = false) {
  get("cartDrawer").classList.remove("active");
  if (!fromPopState && history.state && history.state.simoneView === "cart") {
    history.back();
  }
}

function activateTableMode(n) {
  tableNumber = n;
  delivery = "Consumo en mesa";

  const btn = get("tableDeliveryButton");
  if (btn) {
    btn.style.display = "block";
    document.querySelectorAll(".delivery button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  }

  const notice = get("tableOrderNotice");
  if (notice) {
    notice.style.display = "block";
    notice.textContent = `🪑 Consumo en mesa — Mesa ${tableNumber}`;
  }

  render();
}

async function detectTableFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("mesa");
  const n = Number(raw);

  // Mantiene compatibilidad con los QR/enlaces individuales existentes.
  if (Number.isInteger(n) && n >= 1 && n <= 15) {
    activateTableMode(n);
    return;
  }

  // QR unico: https://simonepf.com.ar/?mesa=seleccionar
  if (String(raw || "").toLowerCase() === "seleccionar") {
    await showTableSelector();
  }
}

function ensureTableSelectorStyles() {
  if (get("simoneTableSelectorStyles")) return;
  const style = document.createElement("style");
  style.id = "simoneTableSelectorStyles";
  style.textContent = `
    .mesa-selector-overlay{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:99999;display:flex;align-items:center;justify-content:center;padding:18px}
    .mesa-selector-box{width:min(620px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:22px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.35);color:#171717}
    .mesa-selector-box h2{margin:0 0 6px;font-size:27px;text-align:center}
    .mesa-selector-box .intro{text-align:center;color:#666;margin:0 0 18px}
    .mesa-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:11px}
    .mesa-choice{border:2px solid #dedede;border-radius:15px;padding:16px 8px;background:#fff;font-weight:900;font-size:17px;cursor:pointer;min-height:72px}
    .mesa-choice.available{border-color:#79bd8f;background:#eef9f1;color:#176b37}
    .mesa-choice.busy{border-color:#efb1b1;background:#fff0f0;color:#b42c2c;cursor:not-allowed;opacity:.78}
    .mesa-refresh{width:100%;margin-top:15px;border:0;border-radius:12px;padding:13px;background:#f6c900;color:#111;font-weight:900;cursor:pointer}
    .mesa-loading{text-align:center;padding:25px 5px;font-weight:800;color:#666}
    @media(max-width:480px){.mesa-grid{grid-template-columns:repeat(3,1fr)}.mesa-selector-box{padding:17px}.mesa-choice{font-size:15px;padding:13px 5px}}
  `;
  document.head.appendChild(style);
}

async function showTableSelector() {
  ensureTableSelectorStyles();

  let overlay = get("simoneTableSelector");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "simoneTableSelector";
    overlay.className = "mesa-selector-overlay";
    document.body.appendChild(overlay);
  }

  overlay.style.display = "flex";
  overlay.innerHTML = `
    <div class="mesa-selector-box">
      <h2>🪑 Elegí tu mesa</h2>
      <p class="intro">Seleccioná la mesa donde estás sentado.</p>
      <div class="mesa-loading">Consultando mesas disponibles...</div>
    </div>`;

  try {
    const tables = await api("/api/tables/availability?token=" + encodeURIComponent(ensureTableReservationToken()));
    const availableCount = tables.filter(t => t.available).length;

    overlay.innerHTML = `
      <div class="mesa-selector-box">
        <h2>🪑 Elegí tu mesa</h2>
        <p class="intro">${availableCount} mesa${availableCount === 1 ? "" : "s"} disponible${availableCount === 1 ? "" : "s"}. Las ocupadas no se pueden seleccionar.</p>
        <div class="mesa-grid">
          ${tables.map(t => `
            <button class="mesa-choice ${t.available ? "available" : "busy"}"
              ${t.available ? `onclick="chooseAvailableTable(${t.tableNumber})"` : "disabled"}>
              Mesa ${t.tableNumber}<br><small>${t.available ? "● Disponible" : "● Ocupada"}</small>
            </button>
          `).join("")}
        </div>
        <button class="mesa-refresh" onclick="showTableSelector()">↻ ACTUALIZAR MESAS</button>
      </div>`;
  } catch (e) {
    overlay.innerHTML = `
      <div class="mesa-selector-box">
        <h2>🪑 Elegí tu mesa</h2>
        <p class="intro">No pudimos consultar las mesas en este momento.</p>
        <button class="mesa-refresh" onclick="showTableSelector()">REINTENTAR</button>
      </div>`;
  }
}

async function chooseAvailableTable(n) {
  n = Number(n);
  if (!Number.isInteger(n) || n < 1 || n > 15) return;

  const token = ensureTableReservationToken();

  try {
    const res = await fetch(`/api/tables/${n}/reserve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      alert(data.error || "La mesa acaba de ser ocupada. Elegí otra mesa.");
      await showTableSelector();
      return;
    }

    activateTableMode(n);
    const overlay = get("simoneTableSelector");
    if (overlay) overlay.style.display = "none";
    history.replaceState(null, "", `/?mesa=${n}`);
  } catch (e) {
    alert("No se pudo reservar la mesa. Intentá nuevamente.");
    await showTableSelector();
  }
}


function setDelivery(v, btn) {
  resetOrderRequestId();
  delivery = v;

  document
    .querySelectorAll(".delivery button")
    .forEach(b => b.classList.remove("active"));

  btn.classList.add("active");
  render();
}

function showAdmin(id, btn) {
  document
    .querySelectorAll(".admin-section")
    .forEach(x => x.classList.remove("active"));

  get(id).classList.add("active");

  document
    .querySelectorAll(".admin-tabs button")
    .forEach(x => x.classList.remove("active"));

  btn.classList.add("active");
}

function requestAdminAccess() {
  get("adminLoginDrawer").classList.add("active");
}

function closeAdminLogin() {
  get("adminLoginDrawer").classList.remove("active");
}

async function loginAdmin() {
  try {
    const res = await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        password: val("adminPassword")
      })
    });

    if (res.ok) {
      sessionStorage.setItem("simoneAdmin", "1");
      closeAdminLogin();
      showAdminPage();
      await loadMenu();
    }
  } catch(e) {
    get("adminLoginError").textContent = "Contraseña incorrecta";
  }
}

function showAdminPage() {
  get("clientePage").classList.remove("active");
  get("adminPage").classList.add("active");
  history.replaceState(null, "", "/admin");
  render();
}

function logoutAdmin() {
  sessionStorage.removeItem("simoneAdmin");
  get("adminPage").classList.remove("active");
  get("clientePage").classList.add("active");
  history.replaceState(null, "", "/");
}

function checkAdminRoute() {
  if (location.pathname === "/admin") {
    if (sessionStorage.getItem("simoneAdmin") === "1") {
      showAdminPage();
    } else {
      requestAdminAccess();
    }
  }
}



/* ==========================================
   MIS SIMONES - CLIENTE Y ADMINISTRADOR
========================================== */
let loyaltyPhone = sessionStorage.getItem("simoneLoyaltyPhone") || "";
let loyaltyData = null;

function normalizeSimonePhone(value) {
  let phone = String(value || "").replace(/\D/g, "");
  if (phone.startsWith("54")) phone = phone.slice(2);
  if (phone.startsWith("0")) phone = phone.slice(1);
  if (phone.startsWith("15")) phone = phone.slice(2);
  return phone;
}

function validSimonePhone(value) {
  return /^3772\d{6}$/.test(normalizeSimonePhone(value));
}

// Para pedidos aceptamos celulares argentinos de distintas caracteristicas.
// Mis Simones mantiene su validacion original de 3772.
function normalizeOrderPhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("54")) digits = digits.slice(2);
  if (digits.startsWith("9") && digits.length === 11) digits = digits.slice(1);
  if (digits.startsWith("0")) digits = digits.slice(1);
  // Quita el 15 de un celular escrito como 03772 15 XXXXXX.
  if (digits.length === 12 && digits.slice(4, 6) === "15") digits = digits.slice(0, 4) + digits.slice(6);
  if (digits.length === 12 && digits.slice(3, 5) === "15") digits = digits.slice(0, 3) + digits.slice(5);
  return digits;
}
function validOrderPhone(value) {
  const digits = normalizeOrderPhone(value);
  return /^\d{10}$/.test(digits) && !digits.startsWith("0");
}

let orderSubmitting = false;
function currentOrderRequestId() {
  let id = sessionStorage.getItem("simoneOrderRequestId");
  if (!id) {
    id = "pedido_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 14);
    sessionStorage.setItem("simoneOrderRequestId", id);
  }
  return id;
}
function resetOrderRequestId() {
  sessionStorage.removeItem("simoneOrderRequestId");
}
function orderDataMissing() {
  if (!cart.length) return "Agregá productos al carrito.";
  if (!val("name")) return "Completá tu nombre.";
  if (!validOrderPhone(val("phone"))) return "Ingresá un teléfono argentino válido con código de área.";
  if (delivery === "Envío a domicilio" && !val("address")) return "Completá la dirección de entrega.";
  if (delivery === "Envío a domicilio" && !val("neighborhood")) return "Completá el barrio.";
  return "";
}
function updateCheckoutButton() {
  const button = document.querySelector(".send-whatsapp-btn");
  if (!button) return;
  const isCash = get("payment")?.value === "Efectivo";
  const isTable = delivery === "Consumo en mesa";
  button.textContent = orderSubmitting
    ? "⏳ GUARDANDO PEDIDO..."
    : (isCash && !isTable ? "✅ CONFIRMAR PEDIDO EN EFECTIVO" : "✅ CONFIRMAR PEDIDO");
  button.disabled = orderSubmitting;
  const notice = get("cashConfirmationNotice");
  if (notice) notice.style.display = (isCash && !isTable && cart.length) ? "block" : "none";
  const summary = get("cashConfirmationTotal");
  if (summary) summary.textContent = money(cartTotal());
}

function ensureLoyaltyStyles() {
  if (get("simoneLoyaltyStyles")) return;
  const style = document.createElement("style");
  style.id = "simoneLoyaltyStyles";
  style.textContent = `
    .simones-promo{margin:16px auto 20px;max-width:980px;background:linear-gradient(135deg,#fff4b8,#ffd52d);color:#171717;border:2px solid #111;border-radius:20px;padding:18px;box-shadow:0 8px 24px rgba(0,0,0,.15)}
    .simones-promo h2{margin:0 0 6px;font-size:26px}.simones-promo p{margin:5px 0}.simones-btn{border:0;border-radius:12px;background:#111;color:#fff;font-weight:900;padding:12px 18px;cursor:pointer;margin-top:10px}
    .simones-overlay{position:fixed;inset:0;background:rgba(0,0,0,.72);z-index:100000;display:flex;align-items:center;justify-content:center;padding:16px}.simones-box{width:min(620px,100%);max-height:90vh;overflow:auto;background:#fff;color:#171717;border-radius:22px;padding:20px}.simones-close{float:right;border:0;background:#eee;border-radius:999px;width:36px;height:36px;font-size:20px;cursor:pointer}.simones-balance{font-size:42px;font-weight:1000;text-align:center;margin:12px 0}.simones-reward{border:1px solid #ddd;border-radius:14px;padding:12px;margin:10px 0}.simones-reward.available{border:2px solid #20a64a;background:#effbf2}.simones-history{border-top:1px solid #ddd;padding:9px 0}.simones-phone{width:100%;padding:12px;border:1px solid #bbb;border-radius:10px;font-size:17px}.simones-admin{margin-top:24px;padding:16px;border:2px solid #f0c400;border-radius:16px;background:#fffdf2;color:#171717}.simones-admin h2,.simones-admin h3,.simones-admin p,.simones-admin small,.simones-admin b,.simones-admin summary,.simones-admin details{color:#171717}.simones-admin-row{display:grid;grid-template-columns:90px 1fr 1fr auto;gap:8px;align-items:center;margin:9px 0}.simones-admin-row input,.simones-admin-row select{padding:9px;border:1px solid #bbb;border-radius:8px}.simones-admin-row button{padding:9px;border:0;border-radius:8px;font-weight:800;cursor:pointer}@media(max-width:620px){.simones-admin-row{grid-template-columns:1fr}.simones-balance{font-size:36px}}
  `;
  document.head.appendChild(style);
}

function ensureLoyaltyPromo() {
  ensureLoyaltyStyles();
  if (get("simonesPromo")) return;
  const productsGrid = get("productsGrid");
  if (!productsGrid || !productsGrid.parentNode) return;
  const card = document.createElement("div");
  card.id = "simonesPromo";
  card.className = "simones-promo";
  card.innerHTML = `<h2>⭐ JUNTÁ SIMONES</h2><p><b>Sumá 1 Simone por compra</b> de Papas y comidas.</p><p>Canjeá tus Simones por premios y seguí acumulando.</p><button class="simones-btn" onclick="openMisSimones()">VER MIS SIMONES</button>`;
  productsGrid.parentNode.insertBefore(card, productsGrid);
}

async function openMisSimones() {
  ensureLoyaltyStyles();
  let overlay = get("misSimonesOverlay");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "misSimonesOverlay";
    overlay.className = "simones-overlay";
    document.body.appendChild(overlay);
  }
  overlay.style.display = "flex";
  overlay.innerHTML = `<div class="simones-box"><button class="simones-close" onclick="closeMisSimones()">×</button><h2>⭐ Mis Simones</h2><p>Ingresá tu celular para consultar tu saldo.</p><label><b>Celular (sin 0 y sin 15)</b></label><input id="simonesPhoneInput" class="simones-phone" inputmode="numeric" maxlength="10" placeholder="3772XXXXXX" value="${loyaltyPhone}"><button class="simones-btn" style="width:100%" onclick="loadMisSimones()">VER MIS SIMONES</button><div id="simonesContent"></div></div>`;
  if (loyaltyPhone) await loadMisSimones();
}

function closeMisSimones() {
  const overlay = get("misSimonesOverlay");
  if (overlay) overlay.style.display = "none";
}

async function loadMisSimones() {
  const input = get("simonesPhoneInput");
  const phone = normalizeSimonePhone(input ? input.value : loyaltyPhone);
  const content = get("simonesContent");
  if (!validSimonePhone(phone)) {
    if (content) content.innerHTML = `<p style="color:#b00020;font-weight:800">Ingresá un celular válido: 3772XXXXXX.</p>`;
    return;
  }
  loyaltyPhone = phone;
  sessionStorage.setItem("simoneLoyaltyPhone", phone);
  if (input) input.value = phone;
  try {
    loyaltyData = await api("/api/loyalty/" + encodeURIComponent(phone));
    renderMisSimones();
  } catch(e) {
    if (content) content.innerHTML = `<p>No se pudo consultar Mis Simones en este momento.</p>`;
  }
}

function renderMisSimones() {
  const content = get("simonesContent");
  if (!content || !loyaltyData) return;
  const balance = Number(loyaltyData.balance || 0);
  const rewards = Array.isArray(loyaltyData.rewards) ? loyaltyData.rewards.slice().sort((a,b)=>Number(a.simones)-Number(b.simones)) : [];
  const history = Array.isArray(loyaltyData.history) ? loyaltyData.history : [];
  content.innerHTML = `
    <div class="simones-balance">${balance} <span style="font-size:20px">Simone${balance === 1 ? "" : "s"}</span></div>
    <h3>🎁 Premios</h3>
    ${rewards.length ? rewards.map(r => { const ok = balance >= Number(r.simones); return `<div class="simones-reward ${ok ? "available" : ""}"><b>${Number(r.simones)} Simones → ${r.label}</b><br><small>${ok ? "✅ Premio disponible" : `Te faltan ${Math.max(0, Number(r.simones)-balance)} Simone(s)`}</small>${ok ? `<br><button class="simones-btn" onclick="redeemSimones(${r.id})">CANJEAR</button>` : ""}</div>`; }).join("") : "<p>No hay premios activos.</p>"}
    <h3>📋 Historial</h3>
    ${history.length ? history.map(h => `<div class="simones-history"><b>${new Date(h.createdAt).toLocaleDateString("es-AR")}</b> · ${h.type === "redeem" ? (h.reward || "Canje") : `${h.source || "Compra"}${h.orderId ? ` – Pedido #${h.orderId}` : ""}`}<br><b>${Number(h.amount) > 0 ? "+" : ""}${h.amount} Simone${Math.abs(Number(h.amount)) === 1 ? "" : "s"}</b> · Saldo ${h.balance}</div>`).join("") : "<p>Todavía no tenés movimientos.</p>"}
  `;
}

async function redeemSimones(rewardId) {
  if (!loyaltyPhone || !loyaltyData) return;
  const reward = (loyaltyData.rewards || []).find(r => Number(r.id) === Number(rewardId));
  if (!reward) return;
  if (!confirm(`¿Canjear ${reward.simones} Simones por ${reward.label}?`)) return;
  try {
    const result = await api(`/api/loyalty/${encodeURIComponent(loyaltyPhone)}/redeem`, { method:"POST", body:JSON.stringify({ rewardId:Number(rewardId) }) });
    const product = (menu.products || []).find(p => Number(p.id) === Number(result.reward.productId));
    cart.push({
      productId: Number(result.reward.productId), product: result.reward.label, image: product?.image || "", detail: "🎁 CANJE MIS SIMONES", quantity: 1, unitPrice: 0, total: 0, mode: "directo", toppings: [], sauces: [], loyaltyReward: true, rewardId: result.reward.id
    });
    loyaltyData.balance = result.balance;
    closeMisSimones();
    render();
    openCart();
    alert("Canje realizado. El premio fue agregado al carrito por $0.");
  } catch(e) {
    alert("No se pudo realizar el canje. Verificá tu saldo e intentá nuevamente.");
  }
}

async function loadAdminLoyalty() {
  const box = get("simonesAdminBox");
  if (!box) return;
  try {
    const [rewards, customers] = await Promise.all([
      api("/api/admin/loyalty/rewards"),
      api("/api/admin/loyalty/customers")
    ]);

    const movementText = (h) => {
      if (!h) return "Sin movimientos";
      if (h.type === "redeem") {
        return `🎁 Canje: ${h.reward || "Premio"}`;
      }
      if (h.type === "manual_credit") {
        return `➕ Carga manual${h.reason ? " · " + h.reason : ""}`;
      }
      if (h.type === "manual_debit") {
        return `➖ Ajuste manual${h.reason ? " · " + h.reason : ""}`;
      }
      return `🛒 ${h.source || "Compra"}${h.orderId ? " · Pedido #" + h.orderId : ""}`;
    };

    const movementDate = (value) => {
      if (!value) return "";
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("es-AR");
    };

    const customerHtml = customers.length
      ? customers.map(c => {
          const last = c.lastMovement;
          return `<details class="simones-reward" style="margin:10px 0;background:#fff;color:#171717">
            <summary style="cursor:pointer;list-style:none;color:#171717">
              <div style="display:grid;grid-template-columns:minmax(180px,1.5fr) minmax(180px,1.3fr) 110px;gap:12px;align-items:center;color:#171717">
                <div>
                  <b style="font-size:17px;color:#171717">${c.name || "Sin nombre"}</b><br>
                  <small style="color:#555">📱 ${c.phone}</small>
                </div>
                <div>
                  <b style="color:#171717">Ganados: ${c.earned || 0}</b> · <b style="color:#171717">Canjeados: ${c.redeemed || 0}</b><br>
                  <small style="color:#555">Último: ${movementText(last)}</small>
                  ${last?.createdAt ? `<br><small style="color:#777">${movementDate(last.createdAt)}</small>` : ""}
                </div>
                <div style="text-align:right">
                  <div style="font-size:21px;font-weight:900;color:#171717">⭐ ${c.balance || 0}</div>
                  <small style="color:#555">Saldo</small>
                </div>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
                <span style="font-weight:800;color:#8a6500">▼ VER HISTORIAL</span>
                ${Number(c.balance || 0) > 0 ? `<button type="button" onclick="event.preventDefault();event.stopPropagation();manualDebitSimone('${c.phone}')" style="border:0;border-radius:8px;padding:8px 12px;background:#111;color:#fff;font-weight:800;cursor:pointer">− QUITAR 1 SIMONE</button>` : ""}
              </div>
            </summary>
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid #ddd;color:#171717">
              ${(c.history || []).length
                ? c.history.slice().reverse().map(h => `
                    <div class="simones-history" style="color:#171717">
                      <b style="color:#171717">${movementDate(h.createdAt)}</b><br>
                      <span style="color:#333">${movementText(h)}</span><br>
                      <b style="color:#171717">${Number(h.amount) > 0 ? "+" : ""}${h.amount} Simone${Math.abs(Number(h.amount)) === 1 ? "" : "s"}</b>
                      <span style="color:#555"> · Saldo después del movimiento: ${h.balance}</span>
                    </div>`).join("")
                : "<small style='color:#555'>Sin movimientos.</small>"}
            </div>
          </details>`;
        }).join("")
      : "<p style='color:#171717'>Todavía no hay clientes con Simones.</p>";

    box.innerHTML = `
      <h2 style="color:#171717">⭐ Programa Mis Simones</h2>

      <div class="simones-reward" style="margin:14px 0;padding:14px;background:#fff;color:#171717">
        <h3 style="margin-top:0;color:#171717">➕ Carga manual de Simones</h3>
        <p style="margin-top:-4px;color:#555">Para recuperar una compra anterior o corregir un caso excepcional.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input id="manualSimoneName" placeholder="Nombre del cliente">
          <input id="manualSimonePhone" inputmode="numeric" maxlength="10" placeholder="Celular 3772XXXXXX">
          <input id="manualSimoneAmount" type="number" min="1" max="20" value="1" placeholder="Cantidad">
          <input id="manualSimoneReason" placeholder="Motivo, ej: Pedido 01/10">
        </div>
        <button class="simones-btn" style="width:100%;margin-top:10px" onclick="manualCreditSimones()">AGREGAR SIMONES</button>
      </div>

      <h3 style="color:#171717">👥 Clientes</h3>
      <p style="margin-top:-6px;color:#555">Cada fila corresponde a un celular distinto. Tocá VER HISTORIAL para ver si el Simone vino de un pedido, una carga manual o un canje.</p>

      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0">
        <div class="simones-reward" style="text-align:center;background:#fff;color:#171717"><small style="color:#555">Clientes</small><br><b style="font-size:22px;color:#171717">${customers.length}</b></div>
        <div class="simones-reward" style="text-align:center;background:#fff;color:#171717"><small style="color:#555">Simones activos</small><br><b style="font-size:22px;color:#171717">${customers.reduce((n,c)=>n+Number(c.balance||0),0)}</b></div>
        <div class="simones-reward" style="text-align:center;background:#fff;color:#171717"><small style="color:#555">Canjeados</small><br><b style="font-size:22px;color:#171717">${customers.reduce((n,c)=>n+Number(c.redeemed||0),0)}</b></div>
      </div>

      <div>${customerHtml}</div>

      <hr style="margin:22px 0">
      <h3 style="color:#171717">🎁 Premios</h3>
      <p style="color:#555">Configurá los premios que verá el cliente.</p>
      ${rewards.map(r => `<div class="simones-admin-row"><input type="number" min="1" value="${r.simones}" onchange="updateLoyaltyReward(${r.id},{simones:Number(this.value)})"><select onchange="updateLoyaltyReward(${r.id},{productId:Number(this.value)})">${(menu.products||[]).map(p=>`<option value="${p.id}" ${Number(p.id)===Number(r.productId)?"selected":""}>${p.name}</option>`).join("")}</select><input value="${r.label || ""}" onchange="updateLoyaltyReward(${r.id},{label:this.value})"><button onclick="updateLoyaltyReward(${r.id},{active:${r.active===false?"true":"false"}})">${r.active===false?"Pausado":"Activo"}</button></div>`).join("")}
      <hr>
      <h3 style="color:#171717">Agregar premio</h3>
      <div class="simones-admin-row"><input id="newRewardSimones" type="number" min="1" placeholder="Simones"><select id="newRewardProduct">${(menu.products||[]).map(p=>`<option value="${p.id}">${p.name}</option>`).join("")}</select><input id="newRewardLabel" placeholder="Nombre del premio"><button onclick="addLoyaltyReward()">AGREGAR</button></div>
    `;
  } catch(e) {
    box.innerHTML = "<p style='color:#171717'>No se pudo cargar el Programa Mis Simones.</p>";
  }
}

function ensureAdminLoyalty() {
  if (get("simonesAdminBox")) return;
  const adminPage = get("adminPage");
  if (!adminPage) return;
  const box = document.createElement("div");
  box.id = "simonesAdminBox";
  box.className = "simones-admin";
  adminPage.appendChild(box);
  loadAdminLoyalty();
}



async function manualDebitSimone(phone) {
  const reason = prompt("Motivo para quitar 1 Simone:", "Corrección / prueba");
  if (reason === null) return;
  if (!String(reason).trim()) return alert("Indicá el motivo.");

  if (!confirm(`¿Quitar 1 Simone al celular ${phone}?`)) return;

  try {
    const result = await api("/api/admin/loyalty/manual-debit", {
      method: "POST",
      body: JSON.stringify({ phone, amount: 1, reason: String(reason).trim() })
    });
    alert(`Listo. Nuevo saldo: ${result.balance} Simone${Number(result.balance) === 1 ? "" : "s"}.`);
    await loadAdminLoyalty();
  } catch (e) {
    alert("No se pudo quitar el Simone. Verificá que el cliente tenga saldo.");
  }
}

async function manualCreditSimones() {
  const name = String(get("manualSimoneName")?.value || "").trim();
  const phone = normalizeSimonePhone(get("manualSimonePhone")?.value || "");
  const amount = Number(get("manualSimoneAmount")?.value || 1);
  const reason = String(get("manualSimoneReason")?.value || "").trim();

  if (!validSimonePhone(phone)) {
    return alert("Ingresá un celular válido: 3772XXXXXX.");
  }
  if (!Number.isInteger(amount) || amount < 1 || amount > 20) {
    return alert("La cantidad debe ser entre 1 y 20 Simones.");
  }
  if (!reason) {
    return alert("Indicá el motivo de la carga manual.");
  }
  if (!confirm(`¿Agregar ${amount} Simone${amount === 1 ? "" : "s"} al celular ${phone}?`)) return;

  try {
    const result = await api("/api/admin/loyalty/manual-credit", {
      method: "POST",
      body: JSON.stringify({ name, phone, amount, reason })
    });
    alert(`Listo. Nuevo saldo: ${result.balance} Simone${Number(result.balance) === 1 ? "" : "s"}.`);
    await loadAdminLoyalty();
  } catch (e) {
    alert("No se pudo realizar la carga manual.");
  }
}

async function updateLoyaltyReward(id, data) {
  await api("/api/admin/loyalty/rewards/" + id, { method:"PATCH", body:JSON.stringify(data) });
  await loadAdminLoyalty();
}

async function addLoyaltyReward() {
  const simones = Number(get("newRewardSimones")?.value || 0);
  const productId = Number(get("newRewardProduct")?.value || 0);
  const label = String(get("newRewardLabel")?.value || "").trim();
  if (!simones || !productId) return alert("Completá cantidad de Simones y producto.");
  await api("/api/admin/loyalty/rewards", { method:"POST", body:JSON.stringify({simones,productId,label}) });
  await loadAdminLoyalty();
}

function render() {
  // El acceso a Mis Simones está en la cabecera.
  if (get("adminPage")?.classList.contains("active")) ensureAdminLoyalty();
  const p = currentProduct();

  const products = activeProducts();
  const toppings = activeToppings();
  const sauces = activeSauces();

  const categories = activeCategories();
  let selectedCategory = categories.find(c =>
    String(c.name || "").trim().toLowerCase() ===
    String(selectedCategoryName || "").trim().toLowerCase()
  );

  if (!selectedCategory && categories.length) {
    selectedCategory = categories[0];
    selectedCategoryName = selectedCategory.name;
  }

  displayStore(products);
  document.querySelectorAll('.category-quickbar button').forEach(btn => btn.setAttribute('aria-pressed',String(btn.textContent.trim()===selectedCategory?.name)));
  if (selectedCategory) {
    const items = products
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => Number(x.categoryId || 1) === Number(selectedCategory.id));

    get("productsGrid").innerHTML = `
      <div id="categoria-${selectedCategory.id}" class="product-category-section" style="grid-column:1/-1;width:100%;scroll-margin-top:90px;">
        <h2 style="margin:22px 0 14px;">${selectedCategory.name}</h2>
      </div>
      ${items.map(({ x, i }) => `
        <button type="button"
          class="card ${i === selectedProductIndex ? "active" : ""}"
          onclick="selectProduct(${i})"
        >
          ${i === selectedProductIndex ? '<span class="check">✓</span>' : ""}
          <span class="shot ${artPositions.has(x.name)?'art':''}" style="--pos:${artPositions.get(x.name)||'center'}">${artPositions.has(x.name)?'':'<img loading="lazy" alt="" src="'+x.image+'">'}</span>
          <div class="body">
            <h3>${x.name}</h3>
            <div class="price">${money(x.price)}</div><span class="choose">Elegir</span>
          </div>
        </button>
      `).join("")}
    `;
  } else {
    get("productsGrid").innerHTML = "";
  }

  const customize = get("customize");

  if (!productChosenByUser || !p) {
    if (customize) customize.style.display = "none";
  } else {
    if (customize) customize.style.display = "block";

    get("selectedImage").src = p.image;
    get("selectedName").textContent = p.name;
    get("selectedPrice").textContent = money(p.price);
    get("qtyText").textContent = itemQty;

    /*
      MODOS:
      toppings     = toppings + salsas
      solo_salsas  = solamente salsas
      directo      = sin toppings ni salsas
    */

    const toppingsBlock = get("toppingsBlock");
    const saucesBlock = get("saucesBlock");

    if (p.mode === "toppings") {
      toppingsBlock.style.display = "block";
      saucesBlock.style.display = "block";
    } else if (p.mode === "solo_salsas") {
      toppingsBlock.style.display = "none";
      saucesBlock.style.display = "block";
    } else {
      toppingsBlock.style.display = "none";
      saucesBlock.style.display = "none";
    }
  }

  const totalCartItems = cart.reduce((s, i) => s + Number(i.quantity), 0);
  get("cartCount").textContent = totalCartItems;
  const mobileCartBar = get("mobileCartBar");
  const mobileCartCount = get("mobileCartCount");
  const mobileCartTotal = get("mobileCartTotal");
  if (mobileCartCount) mobileCartCount.textContent = totalCartItems;
  if (mobileCartTotal) mobileCartTotal.textContent = money(cartTotal());
  if (mobileCartBar) mobileCartBar.style.display = cart.length ? "flex" : "none";
  try { sessionStorage.setItem("simoneCart", JSON.stringify(cart)); } catch(e) {}

  get("toppingsGrid").innerHTML = toppings.map(t => `
    <div
      class="card topping-card ${selectedToppings.includes(t.name) ? "active" : ""}"
      onclick="toggle('topping','${t.name}')"
    >
      ${selectedToppings.includes(t.name) ? '<span class="check">✓</span>' : ""}
      <img src="${t.image}" alt="${t.name}">
      <div class="body">
        <h3>${t.name}</h3>
      </div>
    </div>
  `).join("");

  get("saucesGrid").innerHTML = sauces.map(s => `
    <div
      class="card topping-card ${selectedSauces.includes(s.name) ? "active" : ""}"
      onclick="toggle('sauce','${s.name}')"
    >
      ${selectedSauces.includes(s.name) ? '<span class="check">✓</span>' : ""}
      <img src="${s.image}" alt="${s.name}">
      <div class="body">
        <h3>${s.name}</h3>
      </div>
    </div>
  `).join("");

  renderCart();
  renderAdmin();
  renderOrders();
}

function renderCart() {
  const fullCart = cart.length
    ? cart.map((item, i) => `
      <div class="cart-item">

        <h3>${item.quantity} x ${item.product}</h3>

        ${item.detail
          ? `<p>${item.detail}</p>`
          : ""
        }

        ${item.toppings.length
          ? `<p><b>Toppings:</b> ${item.toppings.join(", ")}</p>`
          : ""
        }

        ${item.mode !== "directo"
          ? `<p><b>Salsas:</b> ${item.sauces.join(", ") || "Sin salsas"}</p>`
          : ""
        }

        <p><b>Subtotal:</b> ${money(item.total)}</p>

        <button
          class="remove"
          onclick="removeCartItem(${i})"
        >
          Eliminar
        </button>

      </div>
    `).join("")
    : '<div class="cart-item"><p>El carrito está vacío.</p></div>';

  get("cartItems").innerHTML = fullCart;
  get("cartTotal").textContent = money(cartTotal());

  const sideCount = get("sideCartCount");
  if (sideCount) {
    sideCount.textContent =
      cart.reduce((s, i) => s + Number(i.quantity), 0);
  }

  const sideTotal = get("sideCartTotal");
  if (sideTotal) {
    sideTotal.textContent = money(cartTotal());
  }

  const sideItems = get("sideCartItems");

  if (sideItems) {
    sideItems.innerHTML = cart.length
      ? cart.map(item => `
        <div class="side-cart-item">

          <h3>${item.quantity} x ${item.product}</h3>

          ${item.mode !== "directo"
            ? `<p>${item.sauces.join(", ") || "Sin salsas"}</p>`
            : ""
          }

          <p><b>${money(item.total)}</b></p>

        </div>
      `).join("")
      : '<div class="side-cart-item"><p>Aún no agregaste productos.</p></div>';
  }

  const whatsappButton =
    document.querySelector(".send-whatsapp-btn");

  if (whatsappButton) {
    whatsappButton.style.display =
      cart.length > 0 ? "block" : "none";
  }
  updateCheckoutButton();

  const selectedPayment = get("payment").value;

  get("cashWith").style.display =
    selectedPayment === "Efectivo"
      ? "block"
      : "none";

  const mpBox = get("mercadoPagoBox");
  const mpTotal = get("mercadoPagoTotal");
  const mpNote = get("mercadoPagoDeliveryNote");
  if (mpBox) mpBox.style.display = selectedPayment === "Mercado Pago" ? "block" : "none";
  if (mpTotal) mpTotal.textContent = `Total de productos: ${money(cartTotal())}`;
  if (mpNote) {
    mpNote.textContent = delivery === "Envío a domicilio"
      ? "El costo de envío se confirma según tu dirección y no está incluido en este total."
      : "Este es el total a abonar.";
  }

  const isTable = delivery === "Consumo en mesa";
  ["address", "neighborhood", "reference"].forEach(id => {
    const el = get(id);
    if (el) el.style.display = isTable ? "none" : "block";
  });
}


async function sendOrder(automatic = false) {
  if (orderSubmitting) return;
  if (cart.length === 0) {
    return alert("Agregá productos al carrito");
  }

  const isTableCheckout = delivery === "Consumo en mesa";
  if (!isTableCheckout) {
    const missing = orderDataMissing();
    if (missing) return alert(missing);
  }
  const name = val("name") || "Sin completar";
  const phone = isTableCheckout ? normalizeSimonePhone(val("phone")) : normalizeOrderPhone(val("phone"));
  if (isTableCheckout && !validSimonePhone(phone)) {
    return alert("Ingresá tu celular con formato 3772XXXXXX, sin 0 y sin 15.");
  }
  const phoneInput = get("phone");
  if (phoneInput) phoneInput.value = phone;
  if (validSimonePhone(phone)) {
    loyaltyPhone = phone;
    sessionStorage.setItem("simoneLoyaltyPhone", phone);
  }
  const address = delivery === "Consumo en mesa"
    ? `Mesa ${tableNumber}`
    : (val("address") || "Sin completar");
  const neighborhood = delivery === "Consumo en mesa"
    ? "Consumo en mesa"
    : (val("neighborhood") || "Sin completar");
  const reference = val("reference") || "Sin referencia";
  const notes = val("notes") || "Sin aclaraciones";
  const payment = get("payment").value;
  const cashWith = val("cashWith");

  if (payment === "Mercado Pago" && !paymentReceiptData) {
    return alert("Adjuntá el comprobante de Mercado Pago para continuar.");
  }

  const order = {
    clientRequestId: delivery === "Consumo en mesa" ? undefined : currentOrderRequestId(),
    customer: {
      name,
      phone,
      address,
      neighborhood,
      reference
    },
    items: cart.slice(),
    total: cartTotal(),
    notes,
    delivery,
    tableNumber: delivery === "Consumo en mesa" ? tableNumber : null,
    tableReservationToken: delivery === "Consumo en mesa" ? tableReservationToken : "",
    payment,
    cashWith,
    paymentReceipt: payment === "Mercado Pago" ? paymentReceiptData : "",
    paymentReceiptName: payment === "Mercado Pago" ? paymentReceiptName : ""
  };

  let msg = "🍟 NUEVO PEDIDO SIMONE%0A%0A";

  msg +=
    `Cliente: ${name}%0A` +
    `Teléfono: ${phone}%0A%0A` +
    `PEDIDO:%0A`;

  cart.forEach((it, idx) => {

    msg +=
      `${idx + 1}) ${it.quantity} x ${it.product} - ${money(it.unitPrice)} c/u%0A`;

    if (it.detail) {
      msg += `Detalle: ${it.detail}%0A`;
    }

    if (it.toppings.length) {
      msg +=
        `Toppings: ${it.toppings.join(", ")}%0A`;
    }

    if (it.mode !== "directo") {
      msg +=
        `Salsas: ${it.sauces.join(", ") || "Sin salsas"}%0A`;
    }

    msg +=
      `Subtotal: ${money(it.total)}%0A%0A`;
  });

  msg +=
    `Aclaraciones: ${notes}%0A%0A` +
    `ENTREGA:%0A` +
    `Modalidad: ${delivery}${delivery === "Consumo en mesa" ? ` - Mesa ${tableNumber}` : ""}%0A` +
    `Dirección: ${
      delivery === "Envío a domicilio"
        ? address
        : delivery === "Consumo en mesa"
          ? `Mesa ${tableNumber}`
          : "Retira por Madariaga 809"
    }%0A`;

  if (delivery === "Envío a domicilio") {
    msg += `Barrio: ${neighborhood}%0A`;
  }

  msg +=
    `Referencia: ${reference}%0A%0A` +
    `PAGO:%0A` +
    `Forma de pago: ${payment}%0A`;

  if (payment === "Mercado Pago") {
    msg += "Pago por Mercado Pago - comprobante adjuntado en Simone.%0A";
  }

  if (payment === "Efectivo" && cashWith) {
    msg += `Paga con: ${cashWith}%0A`;
  }

  msg +=
    `%0AEnvío: ${delivery === "Envío a domicilio" ? "Según dirección (no incluido)" : "No corresponde"}%0A` +
    `TOTAL PRODUCTOS: ${money(cartTotal())}`;

  orderSubmitting = true;
  updateCheckoutButton();
  let res, watch;
  try {
    watch=await watchCredentials().catch(()=>({}));
    order.simoneWatchHash=watch.hash;
    res = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify(order)
    });
  } catch (error) {
    alert("No se pudo confirmar el pedido. Revisá tu conexión y volvé a tocar CONFIRMAR PEDIDO. No vuelvas a pagar.");
    orderSubmitting = false;
    updateCheckoutButton();
    return;
  }

  rememberPurchase(order.items,res.id,res.duplicate?null:watch.key);
  // El pedido ya está guardado. No dependemos de WhatsApp ni de la recarga del menú.
  loyaltyData = null;
  if (delivery === "Consumo en mesa") {
    alert(`Pedido #${res.id} enviado. Acercate a caja para confirmar el pago. Mesa ${tableNumber}.`);
  } else {
    alert(`✅ PEDIDO #${res.id} RECIBIDO EN SIMONE. ${payment === "Mercado Pago" ? "Comprobante recibido, pago pendiente de verificación." : "Pago en efectivo pendiente."} No necesitás enviarlo por WhatsApp.`);
  }

  cart = [];
  paymentReceiptData = "";
  paymentReceiptName = "";
  sessionStorage.removeItem("simoneCart");
  resetOrderRequestId();
  const receiptInput = get("paymentReceipt");
  if (receiptInput) receiptInput.value = "";
  const receiptStatus = get("paymentReceiptStatus");
  if (receiptStatus) { receiptStatus.textContent = "Todavía no adjuntaste un comprobante."; receiptStatus.classList.remove("ready"); }
  closeCart();
  orderSubmitting = false;
  try { await loadMenu(); } catch (e) { render(); }
  render();
}

function renderAdmin() {
  if (!get("adminProducts")) return;
  ensureNewProductPublicationSelector();

  const newProductCategory = get("newProductCategory");
  if (newProductCategory) {
    const previousCategory = newProductCategory.value;
    newProductCategory.innerHTML = (menu.categories || []).filter(c => c.active !== false).map(c =>
      `<option value="${c.id}">${c.name}</option>`
    ).join("");
    if ([...newProductCategory.options].some(o => o.value === previousCategory)) {
      newProductCategory.value = previousCategory;
    }
  }

  get("adminProducts").innerHTML =
    menu.products.map(p => `
      <div class="admin-row">

        <input
          value="${p.name}"
          onchange="updateProduct(${p.id},{name:this.value})"
        >

        <input
          type="number"
          value="${p.price}"
          onchange="updateProduct(${p.id},{price:Number(this.value)})"
        >

        <select onchange="updateProduct(${p.id},{categoryId:Number(this.value)})">
          ${(menu.categories || []).map(c => `
            <option value="${c.id}" ${Number(p.categoryId || 1) === Number(c.id) ? "selected" : ""}>${c.name}</option>
          `).join("")}
        </select>

        <select onchange="updateProduct(${p.id},{mode:this.value})">
          <option value="toppings" ${p.mode === "toppings" ? "selected" : ""}>Toppings + Salsas</option>
          <option value="solo_salsas" ${p.mode === "solo_salsas" ? "selected" : ""}>Solo Salsas</option>
          <option value="directo" ${p.mode === "directo" ? "selected" : ""}>Sin personalización</option>
        </select>

        <select onchange="updateProduct(${p.id},{publication:this.value})" title="Dónde publicar">
          <option value="both" ${(p.publication || "both") === "both" ? "selected" : ""}>Mesas + Llevar/Delivery</option>
          <option value="table" ${p.publication === "table" ? "selected" : ""}>Solo Mesas</option>
          <option value="takeaway" ${p.publication === "takeaway" ? "selected" : ""}>Solo Llevar/Delivery</option>
        </select>

        <button
          class="switch ${p.active ? "" : "off"}"
          onclick="updateProduct(${p.id},{active:${!p.active}})"
        >
          ${p.active ? "Activo" : "Pausado"}
        </button>

      </div>
    `).join("");

  get("adminToppings").innerHTML =
    menu.toppings.map(t => `
      <div class="admin-row two">

        <input
          value="${t.name}"
          onchange="updateTopping(${t.id},{name:this.value})"
        >

        <button
          class="switch ${t.active ? "" : "off"}"
          onclick="updateTopping(${t.id},{active:${!t.active}})"
        >
          ${t.active ? "Activo" : "Pausado"}
        </button>

      </div>
    `).join("");

  const adminCategories = get("adminCategories");
  if (adminCategories) {
    adminCategories.innerHTML = (menu.categories || []).map(c => `
      <div class="admin-row two">
        <input value="${c.name}" onchange="updateCategory(${c.id},{name:this.value})">
        <button class="switch ${c.active === false ? "off" : ""}" onclick="updateCategory(${c.id},{active:${c.active === false ? "true" : "false"}})">
          ${c.active === false ? "Pausada" : "Activa"}
        </button>
      </div>
    `).join("");
  }

  get("adminSauces").innerHTML =
    menu.sauces.map(s => `
      <div class="admin-row two">

        <input
          value="${s.name}"
          onchange="updateSauce(${s.id},{name:this.value})"
        >

        <button
          class="switch ${s.active ? "" : "off"}"
          onclick="updateSauce(${s.id},{active:${!s.active}})"
        >
          ${s.active ? "Activo" : "Pausado"}
        </button>

      </div>
    `).join("");
}


function ensureSimonesJumpInOrders() {
  const ordersList = get("ordersList");
  if (!ordersList || get("jumpToMisSimones")) return;

  const btn = document.createElement("button");
  btn.id = "jumpToMisSimones";
  btn.type = "button";
  btn.className = "btn";
  btn.style.cssText = "margin:0 0 14px 0;padding:11px 16px;font-weight:900;";
  btn.textContent = "⭐ IR A MIS SIMONES";
  btn.onclick = function() {
    const box = get("simonesAdminBox");
    if (box) box.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  ordersList.parentNode.insertBefore(btn, ordersList);
}

function renderOrders() {
  if (!get("ordersList")) return;
  ensureSimonesJumpInOrders();

  const today =
    new Date().toISOString().slice(0, 10);

  const todayOrders =
    (orders || []).filter(
      o => (o.createdAt || "").slice(0, 10) === today
    );

  const sales =
    todayOrders.reduce(
      (s, o) => s + Number(o.total || 0),
      0
    );

  get("salesToday").textContent =
    money(sales);

  get("ordersToday").textContent =
    todayOrders.length;

  get("avgTicket").textContent =
    money(
      todayOrders.length
        ? Math.round(sales / todayOrders.length)
        : 0
    );

  get("pendingOrders").textContent =
    (orders || []).filter(
      o => o.status === "Pendiente"
    ).length;

  get("ordersList").innerHTML =
    orders.length
      ? orders.map(o => `
        <div class="order-card">

          <h3>
            Pedido #${o.id} - ${o.status}
          </h3>

          <p>
            <b>Cliente:</b>
            ${o.customer?.name || ""}
          </p>

          <p>
            <b>Tel:</b>
            ${o.customer?.phone || ""}
          </p>

          <p>
            <b>Items:</b>
            ${(o.items || [])
              .map(i => `${i.quantity} x ${i.product}`)
              .join(" / ")}
          </p>

          <p>
            <b>Total:</b>
            ${money(o.total)}
          </p>

          ${typeof o.paymentReceipt === "string" && o.paymentReceipt.startsWith("data:image/") ? `
            <div style="margin:10px 0;padding:10px;border:1px solid #333;border-radius:12px;">
              <b>📎 Comprobante Mercado Pago</b><br>
              <img src="${o.paymentReceipt}" alt="Comprobante Pedido #${o.id}" style="margin-top:8px;max-width:220px;max-height:280px;object-fit:contain;border-radius:10px;cursor:pointer;" onclick="window.open(this.src,'_blank')">
            </div>` : ""}

          <div class="order-actions">

            <select
              onchange="updateOrderStatus(${o.id},this.value)"
            >

              <option
                ${o.status === "Pendiente" ? "selected" : ""}
              >
                Pendiente
              </option>

              <option
                ${o.status === "Preparando" ? "selected" : ""}
              >
                Preparando
              </option>

              <option
                ${o.status === "Listo" ? "selected" : ""}
              >
                Listo
              </option>

              <option
                ${o.status === "Entregado" ? "selected" : ""}
              >
                Entregado
              </option>

            </select>

            <button
              class="btn"
              onclick="printOrder(${o.id})"
            >
              Imprimir
            </button>

          </div>

        </div>
      `).join("")
      : '<div class="order-card"><p>Todavía no hay pedidos.</p></div>';
}

async function updateProduct(id, data) {
  await api("/api/products/" + id, {
    method: "PATCH",
    body: JSON.stringify(data)
  });

  await loadMenu();
}

async function updateTopping(id, data) {
  await api("/api/toppings/" + id, {
    method: "PATCH",
    body: JSON.stringify(data)
  });

  await loadMenu();
}

async function updateSauce(id, data) {
  await api("/api/sauces/" + id, {
    method: "PATCH",
    body: JSON.stringify(data)
  });

  await loadMenu();
}


/* ==========================================
   AGREGAR PRODUCTO
   AHORA GUARDA:
   nombre
   precio
   descripción
   modo
   imagen
========================================== */

function ensureNewProductPublicationSelector() {
  if (get("newProductPublication")) return;
  const mode = get("newProductMode");
  if (!mode || !mode.parentNode) return;

  const wrap = document.createElement("div");
  wrap.style.marginTop = "12px";
  wrap.innerHTML = `
    <label style="display:block;font-weight:800;margin-bottom:6px;">¿Dónde publicar?</label>
    <select id="newProductPublication" style="width:100%;padding:11px;border-radius:10px;">
      <option value="both">Mesas + Llevar/Delivery</option>
      <option value="table">Solo Mesas</option>
      <option value="takeaway">Solo Llevar/Delivery</option>
    </select>
    <small style="display:block;margin-top:5px;opacity:.75;">Si no elegís una opción especial, se publica en ambos.</small>
  `;
  mode.insertAdjacentElement("afterend", wrap);
}

async function addProduct() {

  const name =
    val("newProductName");

  const price =
    Number(val("newProductPrice"));

  const detail =
    val("newProductDetail");

  const mode =
    get("newProductMode").value;

  const image =
    get("newProductImage").value;

  const categoryId = get("newProductCategory")
    ? Number(get("newProductCategory").value)
    : 1;

  const publication = get("newProductPublication")
    ? get("newProductPublication").value
    : "both";

  if (!name || !price) {
    return alert("Completá nombre y precio");
  }

  await api("/api/products", {
    method: "POST",
    body: JSON.stringify({
      name,
      price,
      detail,
      mode,
      image,
      categoryId,
      publication
    })
  });

  get("newProductName").value = "";
  get("newProductPrice").value = "";
  get("newProductDetail").value = "";

  await loadMenu();

  alert("Producto agregado correctamente");
}

async function updateCategory(id, data) {
  await api("/api/categories/" + id, {
    method: "PATCH",
    body: JSON.stringify(data)
  });
  await loadMenu();
}

async function addCategory() {
  const input = get("newCategoryName");
  const name = input ? input.value.trim() : "";
  if (!name) return alert("Escribí el nombre de la categoría");

  await api("/api/categories", {
    method: "POST",
    body: JSON.stringify({ name })
  });

  input.value = "";
  await loadMenu();
  alert("Categoría agregada correctamente");
}

async function addTopping() {
  const name = val("newToppingName");

  if (!name) return;

  await api("/api/toppings", {
    method: "POST",
    body: JSON.stringify({ name })
  });

  await loadMenu();
}

async function addSauce() {
  const name = val("newSauceName");

  if (!name) return;

  await api("/api/sauces", {
    method: "POST",
    body: JSON.stringify({ name })
  });

  await loadMenu();
}

async function updateOrderStatus(id, status) {
  await api("/api/orders/" + id, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });

  await loadMenu();
}

function printOrder(id) {
  const o = orders.find(x => x.id === id);
  if (!o) return;

  const items = (o.items || []).map(it => `
    <div class="item">
      <div class="item-title">${it.quantity} x ${it.product}</div>
      ${it.detail ? `<div>${it.detail}</div>` : ""}
      ${it.toppings?.length ? `<div><b>Toppings:</b> ${it.toppings.join(", ")}</div>` : ""}
      ${it.mode !== "directo" ? `<div><b>Salsas:</b> ${(it.sauces || []).join(", ") || "Sin salsas"}</div>` : ""}
      <div><b>Subtotal:</b> ${money(it.total)}</div>
    </div>
  `).join("");

  const cashLine = o.payment === "Efectivo" && o.cashWith
    ? `<div><b>Paga con:</b> ${o.cashWith}</div>` : "";

  const notesLine = o.notes && o.notes !== "Sin aclaraciones"
    ? `<div class="important"><b>Aclaraciones:</b> ${o.notes}</div>` : "";

  const ticket = `
<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Pedido #${o.id}</title>
<style>
  @page { size: 80mm 297mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; width: 80mm; background: #fff; color: #000;
    font-family: Arial, Helvetica, sans-serif;
  }
  body { padding: 4mm 4mm 3mm 4mm; }
  .ticket { width: 72mm; margin: 0; padding: 0; font-size: 12px; line-height: 1.28; }
  .center { text-align: center; }
  .title { font-size: 18px; font-weight: 800; margin: 0 0 2px; }
  .order-number { font-size: 17px; font-weight: 800; margin: 4px 0 2px; }
  .separator { border-top: 1px dashed #000; margin: 7px 0; }
  .item { padding: 4px 0 6px; border-bottom: 1px dashed #000; }
  .item-title { font-size: 14px; font-weight: 800; margin-bottom: 2px; }
  .total { font-size: 18px; font-weight: 900; margin: 7px 0 4px; }
  .important { margin-top: 5px; font-size: 13px; }
  .footer { text-align: center; margin-top: 8px; font-weight: 700; }
</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="title">SIMONE PAPAS FRITAS</div>
      <div>Madariaga 809</div>
      <div class="order-number">PEDIDO #${o.id}</div>
      <div>${new Date(o.createdAt).toLocaleString("es-AR")}</div>
    </div>
    <div class="separator"></div>
    <div><b>Cliente:</b> ${o.customer?.name || ""}</div>
    <div><b>Tel:</b> ${o.customer?.phone || ""}</div>
    <div><b>Entrega:</b> ${o.delivery || ""}</div>
    ${o.delivery === "Envío a domicilio" ? `
      <div><b>Dirección:</b> ${o.customer?.address || ""}</div>
      <div><b>Barrio:</b> ${o.customer?.neighborhood || ""}</div>` : ""}
    <div><b>Referencia:</b> ${o.customer?.reference || ""}</div>
    <div class="separator"></div>
    ${items}
    ${notesLine}
    <div class="separator"></div>
    <div><b>Pago:</b> ${o.payment || ""}</div>
    ${cashLine}
    <div><b>Envío:</b> Según distancia</div>
    <div class="total">TOTAL: ${money(o.total)}</div>
    <div class="separator"></div>
    <div class="footer">Gracias por tu compra</div>
  </div>
<script>
window.onload=function(){setTimeout(function(){window.print();},250);};
<\/script>
</body>
</html>`;

  const printWindow = window.open("", "_blank", "width=420,height=700");
  if (!printWindow) {
    alert("El navegador bloqueó la ventana de impresión. Permití las ventanas emergentes para Simone.");
    return;
  }
  printWindow.document.open();
  printWindow.document.write(ticket);
  printWindow.document.close();
}

[
  "name",
  "phone",
  "address",
  "neighborhood",
  "reference",
  "notes",
  "cashWith",
  "payment"
].forEach(id => {

  const el = get(id);

  if (el) {
    el.addEventListener(
      "input",
      render
    );
  }

});

// Navegación interna: el primer "Atrás" vuelve dentro de Simone antes de salir.
(function setupSimoneNavigation() {
  if (!history.state || !history.state.simoneBase) {
    history.replaceState({ simoneBase: true }, "", location.href);
    history.pushState({ simoneView: "home" }, "", location.href);
  }
  window.addEventListener("popstate", () => {
    const drawer = get("cartDrawer");
    if (drawer && drawer.classList.contains("active")) {
      closeCart(true);
    }
  });
})();


function mountStore(){
 const style=document.createElement('style');
 style.textContent=`#clientePage .intro,#simonesPromo,.cover:has(+ #clientePage.active),#productsGrid .product-category-section{display:none}
#clientePage{padding:0 clamp(7px,2vw,18px) 32px}
#clientePage .main-col>.panel:first-child{background:none;border:0;box-shadow:none;padding:0;overflow:visible}
.store-head,.store-row,#mobileCartBar{display:flex;align-items:center;justify-content:space-between}
.store-head{padding:10px 3px;gap:8px;background:black}
.store-head button,.store-row,#promo,#productsGrid button.card{cursor:pointer;color:white;font:700 15px Arial}
.store-head button{border:1px solid #ffda00;border-radius:32px;padding:8px 11px;background:#090909;white-space:nowrap}
.store-head b,.store-row strong,.store-row i{color:#ffda00}
.brand{width:min(42%,186px);aspect-ratio:345/115;background:var(--simone-art) 3.9% 3.65%/263.77% auto no-repeat;display:flex;align-items:center;justify-content:center;font:bold italic 30px Georgia;color:gold}
.store-row{width:100%;text-align:left;gap:10px;padding:10px 12px;background:linear-gradient(115deg,#232326,#101012);border:1px solid #333;border-radius:12px;margin-bottom:8px}
.store-row i{font:24px Arial}.store-row span{flex:1}.store-row strong{font-size:13px}
#progress{display:block;height:5px;margin-top:6px;background:#494949;border-radius:6px;overflow:hidden}
#progress b{height:100%;background:gold;display:block;transition:width .3s}
#trackDetail{font-size:14px;margin:8px;line-height:1.45}
#clientePage [hidden]{display:none!important}
#promo{background:#912800;isolation:isolate;position:relative;overflow:hidden;border:1px solid #bc5806;border-radius:13px;width:100%;margin-bottom:8px;text-align:left;padding:8px 12px;display:grid;align-content:center;gap:3px;min-height:clamp(108px,27vw,196px)}
#promo:before{content:"";position:absolute;inset:0;background:var(--simone-art) 51% 20.15%/104.5% auto no-repeat;z-index:-2}
#promo:after{content:"";position:absolute;inset:0;background:linear-gradient(95deg,#912600 0%,#962a00 38%,transparent 54%);z-index:-1}
#promo b{font-size:clamp(21px,5.7vw,38px);font-weight:900;line-height:.98}
#promo span{font-size:clamp(11px,3vw,18px);text-shadow:0 1px 3px #561700}
#promo strong,.choose,#mobileCartBar{color:#090909;background:linear-gradient(115deg,#ffdf00,#ffbd00)}
#promo strong{width:fit-content;padding:3px 11px;border-radius:30px;font-size:clamp(16px,4vw,25px)}
#clientePage .category-quickbar{margin:0;padding:4px 0 9px;grid-template-columns:1.45fr 1fr 1fr;background:#050505;top:0}
#clientePage .category-quickbar button{border:1px solid #343435;border-radius:10px;background:#202023;min-height:42px;font-size:clamp(12px,3.35vw,16px);padding:6px 2px}
#clientePage .category-quickbar button[aria-pressed=true]{background:#ffd300;color:black}
#productsGrid{gap:8px;scroll-margin-top:60px}
#productsGrid button.card{background:linear-gradient(130deg,#242426,#101012);text-align:left;padding:0;border-radius:13px;display:flex;flex-direction:column;min-height:0}
#productsGrid .shot{display:block;width:100%;aspect-ratio:1.52;background:#111 center/cover no-repeat;position:relative;overflow:hidden}
#productsGrid .shot img{display:block;width:100%;height:100%;object-fit:cover;padding:0}
#productsGrid .shot.art:after{content:"";position:absolute;inset:0;background:var(--simone-art) var(--pos) / 218% auto no-repeat}
#productsGrid .body{width:100%;padding:6px 7px 8px;display:grid;grid-template-columns:1fr auto;gap:3px;align-items:center;margin:auto 0}
#productsGrid h3{font-size:clamp(13px,3.5vw,18px);text-transform:none;grid-column:1/-1;overflow-wrap:anywhere}
#productsGrid .price{color:white;margin:0;font-size:clamp(14px,3.9vw,20px)}
.choose{padding:5px 9px;border-radius:8px;font-size:13px;font-weight:800}
#mobileCartBar{bottom:calc(10px + env(safe-area-inset-bottom));padding:14px 15px;width:min(660px,96%);font:900 clamp(16px,4.6vw,21px) Arial;border:0;border-radius:16px;box-shadow:0 3px 22px #000b}
#mobileCartCount{background:black;color:white;border-radius:30px;padding:4px 8px;font-size:14px}
#mobileCartBar svg{vertical-align:middle;width:22px;margin-right:-4px}
#customize{scroll-margin-top:60px}
@media(min-width:901px){#mobileCartBar{display:none!important}}

#clientePage .main-col>.panel:first-child>h2{display:none} #clientePage .main-col>.panel:first-child{overflow:visible} .store-head{border-radius:12px} #productsGrid .shot.art img{visibility:hidden} #productsGrid .shot.art{background:#111} #productsGrid button.card:focus-visible{outline:3px solid gold}
`;
 document.head.append(style);
 get('clientePage').style.setProperty('--simone-art','url(data:image/webp;base64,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)');
 get('clientePage').querySelector('.intro').insertAdjacentHTML('beforebegin',`<header class="store-head">
<div class="brand" role="img" aria-label="Simone Papas Fritas"></div>
<button type="button" onclick="openMisSimones()"><b>☆</b> Mis Simones</button>
</header>
<button id="track" hidden class="store-row" aria-expanded="false" aria-controls="trackDetail" onclick="toggleTracking()"><i aria-hidden="true">♨</i><span><span id="orderLabel"></span><span id="progress"><b></b></span></span><strong>Seguir pedido ›</strong></button>
<div hidden id="trackDetail" aria-live="polite"></div>
<button hidden id="promo" type="button"><b>Promo<br>destacada</b><span>Pollo crujiente + papas</span><strong></strong></button>
<button hidden class="store-row" id="repeat" type="button" onclick="repeatLast()"><i>⟳</i><span>Repetir último pedido</span>›</button>
`);
 document.querySelectorAll('.category-quickbar button').forEach(b=>b.textContent=b.textContent.replace(/^\S+\s+/,''));
 get('mobileCartBar').innerHTML='<span><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16l2 15H2zM8 10V5a4 4 0 0 1 8 0v5"/></svg><b id="mobileCartCount">0</b></span><b>Ver carrito</b><span><span id="mobileCartTotal">$0</span> ›</span>';
}
mountStore();
async function watchCredentials(){
 if(!window.crypto?.subtle)return {};
 const toHex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
 const key=toHex(crypto.getRandomValues(new Uint8Array(24)));
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
 return {key,hash:toHex(new Uint8Array(digest))};
}
const artPositions = new Map([['Simone Mini','4% 50.1%'],['Simone Clásico','96% 50.1%'],['Simone Full','4% 77.5%'],['Box Papas','96% 77.5%']]);
function displayStore(products){
  const promo = get('promo');
  const i = products.findIndex(p=>/^pollo crujiente\s*\+\s*papas$/i.test(p.name.trim()) && activeCategories().some(c=>Number(c.id)===Number(p.categoryId||1)));
  promo.hidden = i < 0;
  if(i>=0){
    promo.querySelector('strong').textContent=money(products[i].price);
    promo.onclick=()=>{selectedCategoryName=categoryName(products[i].categoryId||1);selectProduct(i)};
  }
  get('repeat').hidden=!lastBasket().length;
}
function lastBasket(){
  try{
    const data=JSON.parse(localStorage.getItem('simone.last.v1'));
    if(Array.isArray(data)&&data.length) return data;
  }catch{}
  return [];
}
function rememberPurchase(items,id,key){
  try{
    const saved=items.filter(x=>!x.loyaltyReward && x.unitPrice>0).map(({productId,quantity,toppings,sauces,mode,product})=>({productId,quantity,toppings,sauces,mode,product}));
    localStorage.setItem('simone.last.v1',JSON.stringify(saved));
  }catch{}
  if(key && id){
    try{sessionStorage.setItem('simone.watch',JSON.stringify({key,id,time:Date.now()}));}catch{}
    refreshTracking();
  }
}
async function repeatLast(){
  if(orderSubmitting||get('repeat').disabled)return;
  get('repeat').disabled=true;
  try{
    await refreshMenuAutomatically(true);
    const items=lastBasket().map(x=>{
      const p=activeProducts().find(o=>o.id===x.productId && o.name===x.product && o.mode===x.mode);
      if(!p || !activeCategories().some(c=>Number(c.id)===Number(p.categoryId||1)) || !Number.isSafeInteger(x.quantity)||x.quantity<1||
         !x.toppings.every(n=>activeToppings().some(t=>t.name===n))||!x.sauces.every(n=>activeSauces().some(t=>t.name===n))) throw Error();
      return {productId:p.id,product:p.name,image:p.image||'',detail:p.detail||'',quantity:x.quantity,unitPrice:p.price,total:p.price*x.quantity,mode:p.mode,toppings:x.toppings,sauces:x.sauces};
    });
    if(!items.length||orderSubmitting)return;
    const summary=items.map(x=>x.quantity+' × '+x.product+' · '+money(x.total)).join('\n');
    if(!confirm(summary+'\n\n¿Agregar al carrito por '+money(items.reduce((v,x)=>v+x.total,0))+'? Se conservan los productos que ya elegiste.'))return;
    cart.push(...items);resetOrderRequestId();render();openCart();
  }catch{alert('No pudimos recuperar esa selección. Revisá el menú y las opciones disponibles.');}
  finally{get('repeat').disabled=false;}
}
function toggleTracking(){
  get('trackDetail').hidden=!get('trackDetail').hidden;
  get('track').setAttribute('aria-expanded',String(!get('trackDetail').hidden));
  refreshTracking();
}
async function refreshTracking(){
  if(document.hidden)return;
  let raw;
  try{
    raw=sessionStorage.getItem('simone.watch');
    const w=JSON.parse(raw);
    if(!w||Date.now()-w.time>12*3600000){
      get('track').hidden=get('trackDetail').hidden=true;return;
    }
    const r=await fetch('/api/simone-status',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:w.id,key:w.key}),signal:AbortSignal.timeout(8000)});
    if(!r.ok)throw Error();
    const {status}=await r.json();
    if(raw!==sessionStorage.getItem('simone.watch'))return;
    const step=new Map([['Pendiente de pago',10],['Pendiente',22],['Preparando',55],['Listo',85],['Entregado',100]]).get(status)||0;
    get('track').hidden=false;
    get('orderLabel').textContent=status==='Preparando'?'En preparación':status;
    get('progress').firstElementChild.style.width=step+'%';
    get('trackDetail').textContent='Pedido #'+w.id+' · '+status+' · Actualizado a las '+new Date().toLocaleTimeString('es-AR');
  }catch{
    if(raw){get('track').hidden=false;get('orderLabel').textContent='Sin actualización';get('trackDetail').textContent='Tocá Seguir pedido para reintentar.';get('progress').firstElementChild.style.width='0%';}
  }
}
setInterval(refreshTracking,20000);
document.addEventListener('visibilitychange',refreshTracking);
refreshTracking();

loadMenu().then(async () => {
  lastMenuSnapshot = JSON.stringify(menu);
  await detectTableFromUrl();
  render();
  checkAdminRoute();
});

/* ==========================================
   ACTUALIZACION AUTOMATICA DEL MENU
   - Consulta cambios cada 60 segundos
   - No recarga la pagina
   - Conserva carrito y seleccion del cliente
========================================== */

let lastMenuSnapshot = "";

async function refreshMenuAutomatically(force=false) {
  try {
    const freshMenu = await api("/api/menu");
    const freshSnapshot = JSON.stringify(freshMenu);

    if (!lastMenuSnapshot) {
      lastMenuSnapshot = JSON.stringify(menu);
    }

    if (freshSnapshot !== lastMenuSnapshot) {
      const currentId = currentProduct() ? currentProduct().id : null;

      menu = freshMenu;
      lastMenuSnapshot = freshSnapshot;

      const products = activeProducts();
      const sameIndex = products.findIndex(p => p.id === currentId);

      if (sameIndex >= 0) {
        selectedProductIndex = sameIndex;
      } else {
        selectedProductIndex = null;
        productChosenByUser = false;
      }

      render();
    }
  } catch (e) {
    if(force)throw e;
    // Si momentaneamente no hay conexion, conserva la pantalla actual.
  }
}

setInterval(refreshMenuAutomatically, 60000);



/* Armado de combo comida + bebida */
function comboCategoryProducts(test) {
  const category = activeCategories().find(c => test.test(String(c.name || "")));
  if (!category) return [];
  return activeProducts().filter(p => Number(p.categoryId || 1) === Number(category.id));
}

function fillComboOptions(select, products, placeholder) {
  if (!select) return;
  const previous = select.value;
  select.replaceChildren(new Option(placeholder, ""));
  products.forEach(p => select.add(new Option(p.name + " · " + money(p.price), String(p.id))));
  if (products.some(p => String(p.id) === previous)) select.value = previous;
}

function renderComboBuilder() {
  const card = get("comboBuilder");
  if (!card) return;
  const meals = comboCategoryProducts(/papas|comidas|comida|platos?/i);
  const drinks = comboCategoryProducts(/bebidas?/i);
  if (!meals.length || !drinks.length) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  fillComboOptions(get("comboMeal"), meals, "Elegí una comida");
  fillComboOptions(get("comboDrink"), drinks, "Elegí una bebida");
  updateComboBuilder();
}

function updateComboBuilder() {
  const mealId = get("comboMeal")?.value || "";
  const drinkId = get("comboDrink")?.value || "";
  const meal = comboCategoryProducts(/papas|comidas|comida|platos?/i).find(p => String(p.id) === mealId);
  const drink = comboCategoryProducts(/bebidas?/i).find(p => String(p.id) === drinkId);
  const summary = get("comboSummary");
  const price = get("comboPrice");
  const button = get("comboAddButton");
  if (!meal || !drink) {
    if (summary) summary.textContent = "Elegí una comida y una bebida";
    if (price) price.textContent = money(0);
    if (button) button.disabled = true;
    return;
  }
  if (summary) summary.textContent = meal.name + " + " + drink.name;
  if (price) price.textContent = money(Number(meal.price || 0) + Number(drink.price || 0));
  if (button) button.disabled = false;
}

function addComboToCart() {
  const mealId = get("comboMeal")?.value || "";
  const drinkId = get("comboDrink")?.value || "";
  const meal = comboCategoryProducts(/papas|comidas|comida|platos?/i).find(p => String(p.id) === mealId);
  const drink = comboCategoryProducts(/bebidas?/i).find(p => String(p.id) === drinkId);
  if (!meal || !drink) return;
  [meal, drink].forEach(p => cart.push({
    productId: p.id,
    product: p.name,
    image: p.image || "",
    detail: p.detail || "",
    quantity: 1,
    unitPrice: p.price,
    total: p.price,
    mode: p.mode,
    toppings: [],
    sauces: []
  }));
  get("comboMeal").value = "";
  get("comboDrink").value = "";
  resetOrderRequestId();
  render();
  showCartToast("✅ Combo agregado al carrito");
}

const simoneRenderBeforeCombo = render;
render = function() {
  simoneRenderBeforeCombo();
  renderComboBuilder();
};
