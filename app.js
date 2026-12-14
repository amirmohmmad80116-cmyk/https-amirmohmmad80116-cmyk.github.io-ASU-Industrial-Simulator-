import { AIR_COMPOSITION, COMPONENTS, MOLECULAR_WEIGHT_KG_PER_KMOL, calculateSimulation, normalizedAirFractions } from "./core.mjs";

const equipment = [
  { id: "INT-101", tag: "AIR INTAKE", name: "ورودی هوای محیط", short: "ورودی هوا", kind: "intake", pressure: () => `${number(state.inputs.suctionPressureBarA)} bar(a)`, temperature: () => `${number(state.inputs.inletTemperatureC)} °C`, description: "خوراک هوای خشک با ترکیب استاندارد تعریف‌شده وارد مدل می‌شود." },
  { id: "FL-101", tag: "AIR FILTER", name: "فیلتر ورودی", short: "فیلتر هوا", kind: "filter", pressure: () => `${number(state.inputs.suctionPressureBarA)} bar(a)`, temperature: () => `${number(state.inputs.inletTemperatureC)} °C`, description: "حذف ذرات نمایش داده می‌شود؛ افت فشار و حذف رطوبت/CO₂ مدل نشده‌اند." },
  { id: "K-101", tag: "MAIN COMPRESSOR", name: "کمپرسور اصلی هوا", short: "کمپرسور", kind: "compressor", pressure: () => `${number(state.inputs.dischargePressureBarA)} bar(a)`, temperature: () => `${number(state.result.compressor.outletTemperatureC)} °C`, description: "توان و دمای خروجی از رابطه گاز ایده‌آل تک‌مرحله‌ای برآورد می‌شوند." },
  { id: "AC-101", tag: "AFTERCOOLER", name: "افترکولر", short: "افترکولر", kind: "cooler", pressure: () => `${number(state.inputs.dischargePressureBarA)} bar(a)`, temperature: () => `${number(state.inputs.aftercoolerTemperatureC)} °C`, description: "بار محسوس محاسبه می‌شود؛ افت فشار و تغییر خواص لحاظ نشده‌اند." },
  { id: "MS-101", tag: "MOLECULAR SIEVE", name: "واحد غربال مولکولی", short: "غربال مولکولی", kind: "sieve", pressure: () => `${number(state.inputs.dischargePressureBarA)} bar(a)`, temperature: () => `${number(state.inputs.aftercoolerTemperatureC)} °C`, description: "خشک‌سازی و حذف CO₂ واقعی محاسبه نمی‌شود؛ دبی اجزا ثابت می‌ماند." },
  { id: "E-101", tag: "MAIN EXCHANGER", name: "مبدل حرارتی کرایوژنیک اصلی", short: "مبدل اصلی", kind: "exchanger", pressure: () => `${number(state.inputs.dischargePressureBarA)} bar(a)`, temperature: () => "−170 °C · تنظیم نمونه", description: "نمایش دمای سرد صرفاً یک نقطه تنظیم است، نه پیش‌بینی موازنه حرارتی." },
  { id: "T-101", tag: "EXPANSION TURBINE", name: "توربین انبساط", short: "توربین انبساط", kind: "turbine", pressure: () => "1.3 bar(a) · نمونه", temperature: () => "−175 °C · تنظیم نمونه", description: "انبساط، بازده، کار تولیدی و دمای خروجی توربین محاسبه نمی‌شوند." },
  { id: "C-101", tag: "HP COLUMN", name: "ستون تقطیر فشار بالا", short: "ستون فشار بالا", kind: "column", pressure: () => "5.2 bar(a) · نمونه", temperature: () => "−178 °C · تنظیم نمونه", description: "تعادل بخار-مایع، سینی‌ها، خلوص و بار ستون پشتیبانی نمی‌شوند." },
  { id: "C-102", tag: "LP COLUMN", name: "ستون تقطیر فشار پایین", short: "ستون فشار پایین", kind: "column", pressure: () => "1.3 bar(a) · نمونه", temperature: () => "−190 °C · تنظیم نمونه", description: "شرایط کرایوژنیک فقط برای نمایش هستند و توسط موتور محاسبه نشده‌اند." },
  { id: "E-102", tag: "CONDENSER / REBOILER", name: "کندانسور-ریبویلر", short: "کندانسور/ریبویلر", kind: "reboiler", pressure: () => "اختلاف فشار: نامحاسبه‌شده", temperature: () => "−185 °C · تنظیم نمونه", description: "انتقال حرارت، تعادل فازی و duty کندانسور-ریبویلر پشتیبانی نمی‌شود." }
];

const state = {
  view: "dashboard",
  selected: null,
  inputs: null,
  result: null,
  history: readHistory(),
  threeReady: false,
  threeAttempted: false,
  toastTimer: null
};

const $ = selector => document.querySelector(selector);
const number = (value, digits = 1) => new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
const form = $("#controls-form");

function getInputs() {
  const data = new FormData(form);
  return {
    feedFlowKmolH: Number(data.get("feedFlow")),
    suctionPressureBarA: Number(data.get("suctionPressure")),
    dischargePressureBarA: Number(data.get("dischargePressure")),
    inletTemperatureC: Number(data.get("ambientTemperature")),
    aftercoolerTemperatureC: Number(data.get("aftercoolerTemperature")),
    efficiency: Number(data.get("efficiency")) / 100,
    recovery: {
      N2: Number(data.get("n2Recovery")) / 100,
      O2: Number(data.get("o2Recovery")) / 100,
      Ar: Number(data.get("arRecovery")) / 100
    }
  };
}

function runSimulation({ save = false } = {}) {
  $("#form-error").hidden = true;
  form.querySelectorAll("input").forEach(input => input.setCustomValidity(""));
  state.inputs = null;
  state.result = null;
  clearResults();
  const inputs = getInputs();
  if (!form.reportValidity()) {
    showError("ورودی‌ها را بررسی کنید؛ محاسبه و خروجی JSON تا اصلاح آن‌ها در دسترس نیست.");
    $("#run-state").textContent = "ورودی نامعتبر";
    return false;
  }
  if (inputs.dischargePressureBarA <= inputs.suctionPressureBarA) {
    $("#discharge-pressure").setCustomValidity("فشار دهش باید از فشار مکش بیشتر باشد.");
    $("#discharge-pressure").reportValidity();
    showError("فشار مطلق خروجی کمپرسور باید از فشار مطلق مکش بیشتر باشد.");
    $("#run-state").textContent = "ورودی نامعتبر";
    return false;
  }
  try {
    const result = calculateSimulation(inputs);
    state.inputs = inputs;
    state.result = result;
    renderResults();
    renderEquipment();
    if (state.selected) renderDetail(state.selected);
    $("#run-state").textContent = "محاسبه شد";
    if (save) {
      const entry = {
        timestamp: new Date().toISOString(),
        inputs: structuredClone(inputs),
        results: { compressorPowerKW: result.compressor.powerKW, productFlowKmolH: result.balance.productFlowKmolH, closurePercent: result.balance.closurePercent }
      };
      state.history.unshift(entry);
      state.history = state.history.slice(0, 20);
      saveHistory();
      renderHistory();
      showToast("محاسبه انجام شد و به تاریخچه افزوده شد.");
    }
    return true;
  } catch (error) {
    showError(error.message);
    $("#run-state").textContent = "خطای ورودی";
    return false;
  }
}

function showError(message) {
  const target = $("#form-error");
  target.textContent = message;
  target.hidden = false;
}

function clearResults() {
  $("#metric-feed").innerHTML = "— <small>kmol/h</small>";
  $("#metric-power").innerHTML = "— <small>kW</small>";
  $("#metric-products").innerHTML = "— <small>kmol/h</small>";
  $("#metric-balance").innerHTML = "— <small>%</small>";
  $("#balance-status").textContent = "در انتظار ورودی معتبر";
  $("#cooler-duty").textContent = "—";
  $("#stream-grid").innerHTML = `<p class="empty-detail">پس از ورود شرایط معتبر، جریان‌ها محاسبه می‌شوند.</p>`;
  if (state.selected) $("#detail-content").innerHTML = `<p class="empty-detail">برای نمایش مقادیر تجهیز، ورودی‌های معتبر وارد کنید.</p>`;
}

function renderResults() {
  const { balance, compressor, coolerDutyKW } = state.result;
  $("#metric-feed").innerHTML = `${number(balance.feedFlowKmolH)} <small>kmol/h</small>`;
  $("#metric-power").innerHTML = `${number(compressor.powerKW)} <small>kW</small>`;
  $("#metric-products").innerHTML = `${number(balance.productFlowKmolH)} <small>kmol/h</small>`;
  $("#metric-balance").innerHTML = `${number(balance.closurePercent, 4)} <small>%</small>`;
  $("#balance-status").textContent = Math.abs(balance.massResidualKgH) < 1e-7 ? "تراز مولی و جرمی بسته" : "هشدار: تراز جرمی باز";
  $("#cooler-duty").textContent = number(coolerDutyKW);
  const cards = COMPONENTS.map(component => {
    const flow = balance.products[component.key];
    const mass = flow * MOLECULAR_WEIGHT_KG_PER_KMOL[component.key];
    return `<article class="stream-card"><div class="stream-name"><i class="stream-dot" style="background:${component.color}"></i>${component.label} (${component.key})</div><strong>${number(flow)}</strong><small>تفکیک ایده‌آل · خلوص تضمین نمی‌شود</small><div class="stream-mass">${number(mass)} kg/h</div></article>`;
  });
  const tailComposition = balance.tailFlowKmolH > 0
    ? `N₂ ${number(balance.tailGas.N2 / balance.tailFlowKmolH * 100, 1)}% · O₂ ${number(balance.tailGas.O2 / balance.tailFlowKmolH * 100, 1)}% · Ar ${number(balance.tailGas.Ar / balance.tailFlowKmolH * 100, 1)}%`
    : "جریان باقیمانده صفر";
  cards.push(`<article class="stream-card"><div class="stream-name"><i class="stream-dot" style="background:#75899a"></i>گاز باقیمانده</div><strong>${number(balance.tailFlowKmolH)}</strong><small>${tailComposition}</small><div class="stream-mass">${number(balance.tailMassKgH)} kg/h</div></article>`);
  $("#stream-grid").innerHTML = cards.join("");
}

function renderEquipment() {
  $("#equipment-list").innerHTML = equipment.map(item => `<button class="equipment-chip${state.selected === item.id ? " selected" : ""}" type="button" data-equipment="${item.id}"><strong>${item.id}</strong>${item.short}</button>`).join("");
}

function renderDetail(id) {
  const item = equipment.find(candidate => candidate.id === id);
  if (!item) return;
  state.selected = id;
  $("#detail-title").textContent = item.name;
  $("#detail-subtitle").textContent = item.tag;
  $("#detail-content").innerHTML = `<div class="detail-data"><div><span>فشار</span><strong>${item.pressure()}</strong></div><div><span>دما</span><strong>${item.temperature()}</strong></div>${item.kind === "compressor" ? `<div><span>توان تخمینی</span><strong>${number(state.result.compressor.powerKW)} kW</strong></div>` : ""}${item.kind === "cooler" ? `<div><span>بار محسوس</span><strong>${number(state.result.coolerDutyKW)} kW</strong></div>` : ""}${item.kind === "intake" ? `<div><span>خوراک</span><strong>${number(state.inputs.feedFlowKmolH)} kmol/h</strong></div>` : ""}</div><p class="empty-detail">${item.description}</p>`;
  renderEquipment();
  document.querySelectorAll(".equipment-node").forEach(node => node.classList.toggle("selected", node.dataset.equipment === id));
}

function equipmentNode(item, x, y, icon, width = 78, height = 66) {
  const left = x - width / 2, top = y - height / 2;
  return `<g class="equipment-node" data-equipment="${item.id}" role="button" tabindex="0" aria-label="${item.name}">
    <rect class="equip-body" x="${left}" y="${top}" width="${width}" height="${height}" rx="9"/>
    <g class="equip-icon">${icon(x, y)}</g>
    <text class="equip-label" x="${x}" y="${top + height + 14}">${item.short}</text>
    <text class="equip-id" x="${x}" y="${top + height + 25}">${item.id}</text>
  </g>`;
}

function drawPid() {
  const byId = Object.fromEntries(equipment.map(item => [item.id, item]));
  const pump = (x, y) => `<circle cx="${x}" cy="${y-2}" r="12"/><path d="M${x-4} ${y+6}l13-8-13-8z"/><path d="M${x-20} ${y+17}h40"/>`;
  const filter = (x, y) => `<path d="M${x-13} ${y-15}h26l-5 12v15l-8 7V-3z"/><path d="M${x-8} ${y-7}h16M${x-6} ${y-1}h12"/>`;
  const vessel = (x, y) => `<path d="M${x-11} ${y-18}q-6 0-6 8v22q0 8 6 8h22q6 0 6-8v-22q0-8-6-8z"/><path d="M${x-12} ${y-8}h24M${x-12} ${y+8}h24"/>`;
  const cooler = (x, y) => `<rect x="${x-17}" y="${y-15}" width="34" height="30" rx="3"/><path d="M${x-11} ${y-10}l22 20m-22 0l22-20M${x-23} ${y}h6m34 0h6"/>`;
  const column = (x, y) => `<path d="M${x-13} ${y-22}q0-5 5-5h16q5 0 5 5v44q0 5-5 5h-16q-5 0-5-5z"/><path d="M${x-12} ${y-11}h24M${x-12} ${y-2}h24M${x-12} ${y+7}h24M${x-12} ${y+16}h24"/>`;
  const turbine = (x, y) => `<circle cx="${x}" cy="${y}" r="14"/><path d="M${x-8} ${y-9}l18 9-18 9zM${x-22} ${y+20}h44"/>`;
  const reboiler = (x, y) => `<circle cx="${x}" cy="${y}" r="18"/><path d="M${x-10} ${y}c5-14 15 14 20 0M${x-24} ${y}h6m36 0h6"/>`;
  const icons = {
    intake: (x,y)=>`<path d="M${x-18} ${y-13}h14m-14 8h10m-10 8h10m-10 8h14"/><path d="M${x+4} ${y-14}v28m5-24v20m5-16v12"/>`,
    filter, compressor: pump, cooler, sieve: vessel, exchanger: cooler, turbine,
    column, reboiler
  };
  const n = (id, x, y, icon, w, h) => equipmentNode(byId[id], x, y, icon, w, h);
  $("#pid-svg").innerHTML = `
    <defs><marker id="arrow" markerWidth="7" markerHeight="7" refX="5" refY="3.5" orient="auto"><path class="pid-arrow" d="M0 0L7 3.5L0 7z"/></marker></defs>
    <path class="pid-pipe feed" d="M18 127H76M120 127H160M204 127H258M302 127H366M410 127H474M518 127H582M626 127H690M734 127H774V194H790" marker-end="url(#arrow)"/>
    <path class="pid-pipe" d="M774 127H815V194H832" marker-end="url(#arrow)"/>
    <path class="pid-pipe" d="M868 194H904M868 194V331H904" marker-end="url(#arrow)"/>
    <path class="pid-pipe" d="M948 194H975V260M948 331H975V290" marker-end="url(#arrow)"/>
    <path class="pid-pipe" d="M1011 260H1042V194H1058M1011 290H1042V331H1058" marker-end="url(#arrow)"/>
    <path class="pid-pipe n2" d="M948 194H1086V105H1102" marker-end="url(#arrow)"/>
    <path class="pid-pipe o2" d="M948 331H1086V385H1102" marker-end="url(#arrow)"/>
    <path class="pid-pipe ar" d="M1011 275H1090V278H1102" marker-end="url(#arrow)"/>
    <path class="pid-pipe waste" d="M1058 235H1071V300H1084" marker-end="url(#arrow)"/>
    <text class="pid-label" x="30" y="106">هوای محیط</text>
    <text class="pid-stream-label" fill="#6ebeff" x="1102" y="92">N₂ محصول</text>
    <text class="pid-stream-label" fill="#5edbc1" x="1102" y="412">O₂ محصول</text>
    <text class="pid-stream-label" fill="#c8a9ff" x="1102" y="268">Ar محصول</text>
    <text class="pid-label" x="1078" y="319">گاز باقیمانده</text>
    ${n("INT-101",98,127,icons.intake,44,58)}
    ${n("FL-101",182,127,icons.filter)}
    ${n("K-101",280,127,icons.compressor)}
    ${n("AC-101",388,127,icons.cooler)}
    ${n("MS-101",496,127,icons.sieve)}
    ${n("E-101",604,127,icons.exchanger)}
    ${n("T-101",846,194,icons.turbine,42,60)}
    ${n("C-101",926,194,icons.column,44,70)}
    ${n("C-102",926,331,icons.column,44,70)}
    ${n("E-102",993,275,icons.reboiler,40,52)}
    <text class="pid-tag" x="50" y="444">ترکیب خوراک خشک: N₂ 78.084% · O₂ 20.946% · Ar 0.934% (سایر اجزا حذف‌شده)</text>`;
  $("#pid-svg").querySelectorAll(".equipment-node").forEach(node => {
    node.classList.toggle("selected", node.dataset.equipment === state.selected);
    node.addEventListener("click", () => renderDetail(node.dataset.equipment));
    node.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); renderDetail(node.dataset.equipment); }
    });
  });
}

function setView(view) {
  state.view = view;
  document.querySelectorAll("[data-view]").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  $("#history-panel").classList.toggle("hidden", view !== "history");
  $(".workspace").classList.toggle("hidden", view === "history");
  $("#view-title").textContent = view === "plant" ? "نمای سه‌بعدی واحد" : view === "pid" ? "نقشه P&ID" : "نقشه فرایند";
  $("#view-subtitle").textContent = view === "plant" ? "مدل شماتیک سه‌بعدی؛ هندسه و شرایط صرفاً نمایشی‌اند." : "برای مشاهده پارامترها، یک تجهیز را انتخاب کنید.";
  $("#pid-wrap").classList.toggle("hidden", view === "plant");
  $("#three-wrap").classList.toggle("hidden", view !== "plant");
  if (view === "plant") loadThree();
  if (view === "history") renderHistory();
}

async function loadThree() {
  if (state.threeReady || state.threeAttempted) return;
  state.threeAttempted = true;
  const mount = $("#plant-canvas");
  mount.innerHTML = `<div class="loading-three">در حال بارگذاری مدل سه‌بعدی…</div>`;
  try {
    const THREE = await import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1822");
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(13, 12, 19);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    mount.replaceChildren(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xbde2ff, 0x18202a, 2.2));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.1);
    keyLight.position.set(-7, 14, 8);
    keyLight.castShadow = true;
    scene.add(keyLight);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 23), new THREE.MeshStandardMaterial({ color: "#101f29", roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.07;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(34, 34, "#355164", "#223845");
    grid.position.y = -0.04;
    scene.add(grid);
    const steel = new THREE.MeshStandardMaterial({ color: "#4c7588", metalness: 0.63, roughness: 0.35 });
    const lightSteel = new THREE.MeshStandardMaterial({ color: "#6593a5", metalness: 0.48, roughness: 0.38 });
    const cold = new THREE.MeshStandardMaterial({ color: "#47a8c5", metalness: 0.46, roughness: 0.38 });
    const warm = new THREE.MeshStandardMaterial({ color: "#9b7952", metalness: 0.38, roughness: 0.48 });
    const pipeBlue = new THREE.MeshStandardMaterial({ color: "#48a9ec", metalness: 0.35, roughness: 0.42 });
    const pipeGreen = new THREE.MeshStandardMaterial({ color: "#4bc8a7", metalness: 0.35, roughness: 0.42 });
    const pipeViolet = new THREE.MeshStandardMaterial({ color: "#aa85e0", metalness: 0.35, roughness: 0.42 });
    const group = new THREE.Group();
    scene.add(group);
    const addCylinder = (x, z, height, radius, material, segments = 20) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), material);
      mesh.position.set(x, height / 2, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    const addBox = (x, y, z, sx, sy, sz, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
      return mesh;
    };
    const addPipe = (points, material, radius = 0.075) => {
      const curve = new THREE.CatmullRomCurve3(points.map(([x,y,z]) => new THREE.Vector3(x,y,z)));
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 8, false), material);
      mesh.castShadow = true;
      group.add(mesh);
    };
    const addLabel = (text, x, z) => {
      const canvas = document.createElement("canvas");
      canvas.width = 256; canvas.height = 64;
      const context = canvas.getContext("2d");
      context.fillStyle = "#d6e8f1"; context.font = "bold 28px Arial"; context.textAlign = "center";
      context.fillText(text, 128, 42);
      const texture = new THREE.CanvasTexture(canvas);
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
      sprite.position.set(x, 0.25, z + 1.4);
      sprite.scale.set(2.5, 0.62, 1);
      group.add(sprite);
    };
    // Intake duct, filter and main compressor
    addBox(-9, 0.45, -2, 1.3, 0.9, 1, warm);
    addCylinder(-6.3, -2, 1.7, 0.6, steel);
    addBox(-3.8, 0.68, -2, 1.6, 1.35, 1.35, lightSteel);
    addCylinder(-2.95, 0.68, 0.11, 0.46, cold, 24).rotation.z = Math.PI / 2;
    addPipe([[-8.3,0.6,-2],[-7.2,0.6,-2],[-6.3,0.6,-2],[-5.4,0.6,-2],[-4.7,0.7,-2],[-3,0.7,-2]], pipeBlue);
    // Aftercooler and molecular sieve beds
    addBox(-0.9, 0.9, -2, 1.5, 1.8, 1.35, cold);
    addCylinder(1.7,-2,3.8,0.55,steel);
    addCylinder(3.2,-2,3.8,0.55,lightSteel);
    // Main exchanger block and turbine
    addBox(5.5,1.2,-2,2.1,2.4,2.2,cold);
    for (let i=0;i<5;i++) addPipe([[4.7,0.4+i*0.35,-3.15],[6.3,0.4+i*0.35,-3.15]],pipeBlue,0.035);
    addCylinder(8.7,-2,1.1,0.78,warm);
    addCylinder(8.7,-2,1.35,0.13,lightSteel,16);
    // High- and low-pressure columns, with condenser-reboiler between them
    addCylinder(11.7,-4,7.2,0.9,lightSteel);
    addCylinder(11.7,1.9,8.5,1.05,cold);
    for (let y=1.2;y<7;y+=0.72) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.91,0.035,6,24),steel);
      band.position.set(11.7,y,-4); band.rotation.x=Math.PI/2; group.add(band);
    }
    for (let y=1.2;y<8.5;y+=0.82) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(1.06,0.035,6,24),steel);
      band.position.set(11.7,y,1.9); band.rotation.x=Math.PI/2; group.add(band);
    }
    addBox(11.4,2.8,-1,1.2,1.1,1.2,warm);
    // Interconnecting and product piping
    addPipe([[3.8,0.9,-2],[4.4,0.9,-2],[5.5,0.9,-2],[7,0.9,-2],[8.7,1,-2],[9.6,2,-2],[10.5,2,-2],[11.7,2,-2]],pipeBlue);
    addPipe([[8.7,0.8,-2],[8.7,0.7,0],[10,0.7,1.9],[11.7,0.7,1.9]],pipeBlue);
    addPipe([[11.7,7.2,-4],[14.5,7.2,-4],[14.5,7.2,-6]],pipeBlue);
    addPipe([[11.7,8.5,1.9],[15.2,8.5,1.9],[15.2,8.5,3.6]],pipeGreen);
    addPipe([[11.7,4.5,-4],[13.2,4.5,-4],[13.2,4.5,-0.5],[15.7,4.5,-0.5]],pipeViolet);
    addLabel("AIR + FILTER",-7.2,-2);
    addLabel("COMPRESSOR",-3.8,-2);
    addLabel("AFTERCOOLER",-0.9,-2);
    addLabel("MOLECULAR SIEVE",2.5,-2);
    addLabel("MAIN EXCHANGER",5.5,-2);
    addLabel("EXPANDER",8.7,-2);
    addLabel("HP COLUMN",11.7,-4);
    addLabel("LP COLUMN",11.7,1.9);
    let rotationY = -0.25, rotationX = -0.1, zoom = 1, drag = null;
    const pointers = new Map();
    let pinchStartDistance = 0, pinchStartZoom = zoom;
    const render = () => {
      group.rotation.y = rotationY;
      group.rotation.x = rotationX;
      const distance = 22 / zoom;
      camera.position.set(distance * 0.57, distance * 0.48, distance * 0.78);
      camera.lookAt(3.3, 2.2, -1.2);
      renderer.render(scene, camera);
    };
    const resize = () => {
      if (!mount.clientWidth || !mount.clientHeight) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
      render();
    };
    renderer.domElement.addEventListener("pointerdown", event => {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      renderer.domElement.setPointerCapture(event.pointerId);
      if (pointers.size === 2) {
        const [first, second] = [...pointers.values()];
        pinchStartDistance = Math.hypot(first.x - second.x, first.y - second.y);
        pinchStartZoom = zoom;
        drag = null;
      } else {
        drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
      }
    });
    renderer.domElement.addEventListener("pointermove", event => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [first, second] = [...pointers.values()];
        const distance = Math.hypot(first.x - second.x, first.y - second.y);
        if (pinchStartDistance > 0) zoom = Math.max(0.65, Math.min(1.7, pinchStartZoom * distance / pinchStartDistance));
        render();
        return;
      }
      if (!drag) return;
      rotationY += (event.clientX - drag.x) * 0.008;
      rotationX = Math.max(-0.45, Math.min(0.45, rotationX + (event.clientY - drag.y) * 0.005));
      drag.x = event.clientX; drag.y = event.clientY; render();
    });
    const releasePointer = event => {
      pointers.delete(event.pointerId);
      if (pointers.size < 2) pinchStartDistance = 0;
      drag = pointers.size === 1 ? { ...[...pointers.values()][0], id: [...pointers.keys()][0] } : null;
    };
    renderer.domElement.addEventListener("pointerup", releasePointer);
    renderer.domElement.addEventListener("pointercancel", releasePointer);
    renderer.domElement.addEventListener("wheel", event => { event.preventDefault(); zoom = Math.max(0.65, Math.min(1.7, zoom * (event.deltaY > 0 ? 0.92 : 1.08))); render(); }, { passive: false });
    window.addEventListener("resize", resize);
    resize();
    state.threeReady = true;
  } catch (error) {
    mount.innerHTML = `<div class="three-error">بارگذاری Three.js ممکن نشد. برای نمای سه‌بعدی اتصال اینترنت لازم است.<br><small>${error.message}</small></div>`;
    console.error("Three.js scene could not be loaded:", error);
    state.threeAttempted = false;
  }
}

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem("asu-simulator-history") || "[]");
    return Array.isArray(saved) ? saved.slice(0, 20) : [];
  } catch (error) {
    console.error("Could not read simulation history:", error);
    return [];
  }
}

function saveHistory() {
  try {
    localStorage.setItem("asu-simulator-history", JSON.stringify(state.history));
  } catch (error) {
    console.error("Could not persist simulation history:", error);
    showToast("ذخیره‌سازی محلی ممکن نشد؛ JSON همچنان قابل دریافت است.");
  }
}

function renderHistory() {
  const container = $("#history-list");
  if (!state.history.length) {
    container.innerHTML = `<p class="empty-detail">هنوز محاسبه‌ای ثبت نشده است. پس از اجرای محاسبه، نتیجه در این فهرست قرار می‌گیرد.</p>`;
    return;
  }
  container.innerHTML = `<div class="history-row"><strong>زمان</strong><strong>خوراک (kmol/h)</strong><strong>توان (kW)</strong><span>محصول (kmol/h)</span></div>${state.history.map(entry => `<div class="history-row"><span>${new Date(entry.timestamp).toLocaleString("fa-IR")}</span><span>${number(entry.inputs.feedFlowKmolH)}</span><span>${number(entry.results.compressorPowerKW)}</span><span>${number(entry.results.productFlowKmolH)}</span></div>`).join("")}`;
}

function exportJson() {
  if (!state.result) { showToast("ابتدا محاسبه را اجرا کنید."); return; }
  const data = {
    exportedAt: new Date().toISOString(),
    application: "ASU Plant Simulator Pro (educational simplified model)",
    input: state.inputs,
    result: state.result,
    compositionBasisMolPercent: AIR_COMPOSITION,
    normalizedFractions: normalizedAirFractions(),
    equipment: equipment.map(item => ({ id: item.id, name: item.name, pressure: item.pressure(), temperature: item.temperature() })),
    history: state.history,
    limitations: "Not rigorous cryogenic thermodynamics; not DWSIM-integrated; not for design or operation."
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `asu-simulation-${new Date().toISOString().replaceAll(":", "-")}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  showToast("فایل JSON دانلود شد.");
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

form.addEventListener("input", () => runSimulation());
$("#run-button").addEventListener("click", () => runSimulation({ save: true }));
$("#export-button").addEventListener("click", exportJson);
$("#clear-history").addEventListener("click", () => {
  state.history = [];
  saveHistory();
  renderHistory();
  showToast("تاریخچه پاک شد.");
});
document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
document.addEventListener("click", event => {
  const button = event.target.closest("[data-equipment]");
  if (button) renderDetail(button.dataset.equipment);
});

drawPid();
renderEquipment();
runSimulation();
renderHistory();
