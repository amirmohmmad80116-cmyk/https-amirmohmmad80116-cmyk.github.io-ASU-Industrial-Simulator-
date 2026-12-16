const $ = id => document.getElementById(id);

const STYLES = [
  { name: "نولان", sky: ["#091827", "#2e4b63", "#a4b5c1"], ground: "#0a151e", accent: "#9bc2dd", motion: "in" },
  { name: "تارانتینو", sky: ["#3a0d0a", "#a64a27", "#efb45a"], ground: "#28100b", accent: "#ffcf70", motion: "pan" },
  { name: "میازاکی", sky: ["#5a9ed8", "#b0dff0", "#fff3c8"], ground: "#3f8548", accent: "#fff1a8", motion: "float" },
  { name: "ویلنوو", sky: ["#735126", "#bd8950", "#e8c894"], ground: "#4c3823", accent: "#efd19d", motion: "out" },
  { name: "وس اندرسون", sky: ["#efbfc2", "#f8dcaf", "#bfdfd8"], ground: "#d49a61", accent: "#c95360", motion: "pan" },
  { name: "هیچکاک", sky: ["#09090b", "#34343c", "#888892"], ground: "#060607", accent: "#dcdae2", motion: "in" },
  { name: "کوبریک", sky: ["#180909", "#661818", "#c33a2a"], ground: "#0d0606", accent: "#ead1c8", motion: "out" },
  { name: "کیارستمی", sky: ["#cbb47f", "#e7d7a8", "#f6edd2"], ground: "#84683e", accent: "#483519", motion: "float" }
];

const KEYWORDS = {
  sea: /دریا|موج|ساحل|اقیانوس|قایق|کشتی/,
  mountain: /کوه|قله|صخره|دره/,
  forest: /جنگل|درخت|برگ/,
  city: /شهر|خیابان|ساختمان|برج|کوچه/,
  desert: /صحرا|کویر|شن|بیابان/,
  night: /شب|ماه|ستاره|تاریک|ظلمت/,
  rain: /باران|طوفان|رعد/,
  snow: /برف|زمستان|یخ/,
  fire: /آتش|شعله|جنگ|خون/,
  person: /مرد|زن|پسر|دختر|مسافر|انسان|کودک|پیر|قهرمان/
};

const OBJECTS = [
  { key: "dragon", words: /اژدها|دیو|dragon/i },
  { key: "castle", words: /قلعه|کاخ|دژ|castle/i },
  { key: "car", words: /ماشین|خودرو|اتومبیل|کامیون|اتوبوس|motorcycle|car|truck|bus/i },
  { key: "animal", words: /سگ|گربه|اسب|شیر|گرگ|روباه|خرگوش|فیل|خرس|گوزن|ببر|پلنگ|گاو|گوسفند|dog|cat|horse|lion|wolf|fox|rabbit|elephant|bear|deer|tiger/i },
  { key: "bird", words: /پرنده|عقاب|کبوتر|کلاغ|طوطی|جغد|سیمرغ|bird|eagle|owl/i },
  { key: "house", words: /خانه|کلبه|ویلا|آپارتمان|ساختمان|house|cabin/i },
  { key: "boat", words: /قایق|کشتی|ناو|لنج|boat|ship/i },
  { key: "plane", words: /هواپیما|جت|هلیکوپتر|plane|helicopter/i },
  { key: "robot", words: /ربات|آدم‌آهنی|ماشین‌آهنی|robot/i },
  { key: "flower", words: /گل|لاله|رز|نیلوفر|flower|rose|tulip/i },
  { key: "tree", words: /درخت|نخل|سرو|tree|palm/i }
];

const SAMPLE = "مسافری تنها در دل کویر، هنگام سپیده‌دم به راه افتاد. خورشید از پشت تپه‌های شنی بالا می‌آمد و سایه‌اش بر زمین کشیده می‌شد. شب‌ها زیر آسمان پر از ستاره می‌خوابید و به ماه خیره می‌ماند. روزی از دوردست، شهری در میان مه پیدا شد. باران بر خیابان‌های خالی می‌بارید و او دیگر تنها نبود.";
const canvas = $("preview-canvas");
const context = canvas.getContext("2d");

let selectedStyle = 0;
let scenes = [];
let currentScene = 0;
let elapsedBeforePause = 0;
let startedAt = 0;
let raf = 0;
let playing = false;
let paused = false;
let exporting = false;
let recorder = null;
let recordedChunks = [];
let toastTimer = 0;
let dictation = null;
const aiImages = new Map();
let generatingImage = false;

function sceneImageKey(scene) {
  return `${$("aspect-select").value}:${scene.style}:${scene.text}`;
}

function hash(text) {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return value >>> 0;
}

function random(seed) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let temp = Math.imul(value ^ value >>> 15, 1 | value);
    temp ^= temp + Math.imul(temp ^ temp >>> 7, 61 | temp);
    return ((temp ^ temp >>> 14) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  return [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
}

function rgba(hex, alpha) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function mix(a, b, amount) {
  const ca = hexToRgb(a), cb = hexToRgb(b);
  const channel = value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return "#" + ca.map((value, index) => channel(value + (cb[index] - value) * amount)).join("");
}

function splitStory(text) {
  const parts = text.split(/(?<=[.!؟?…])\s+|\n+/).map(part => part.trim()).filter(Boolean);
  const scenesFromText = [];
  for (const part of parts) {
    if (scenesFromText.length && scenesFromText.at(-1).split(/\s+/).length < 4) {
      scenesFromText[scenesFromText.length - 1] += " " + part;
    } else scenesFromText.push(part);
  }
  const result = [];
  for (const part of scenesFromText) {
    const words = part.split(/\s+/);
    if (words.length > 24) {
      for (let index = 0; index < words.length; index += 18) result.push(words.slice(index, index + 18).join(" "));
    } else result.push(part);
  }
  return result.slice(0, 30);
}

function buildScenes() {
  const speed = Number($("speed-select").value);
  scenes = splitStory($("story-input").value.trim()).map((text, index) => {
    const tags = {};
    for (const [key, expression] of Object.entries(KEYWORDS)) tags[key] = expression.test(text);
    for (const { key, words } of OBJECTS) tags[key] = words.test(text);
    const words = text.split(/\s+/).length;
    const scene = { text, tags, seed: hash(text) + index * 1013, duration: Math.max(3.6, words * 0.46 / speed), style: selectedStyle };
    scene.image = aiImages.get(sceneImageKey(scene));
    return scene;
  });
  updateStoryCount();
  renderTimeline();
  if (scenes.length) previewScene(Math.min(currentScene, scenes.length - 1));
  else clearPreview();
  updateProgress(0);
}

function updateStoryCount() {
  const words = $("story-input").value.trim() ? $("story-input").value.trim().split(/\s+/).length : 0;
  $("story-count").textContent = `${words} کلمه · ${scenes.length} صحنه`;
  $("scene-summary").textContent = `${scenes.length} صحنه`;
  $("time-total").textContent = formatTime(totalDuration());
}

function totalDuration() {
  return scenes.reduce((total, scene) => total + scene.duration, 0);
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

function setCanvasSize() {
  const aspect = $("aspect-select").value;
  if (aspect === "9:16") {
    canvas.width = 720; canvas.height = 1280;
  } else if (aspect === "1:1") {
    canvas.width = 1080; canvas.height = 1080;
  } else {
    canvas.width = 1280; canvas.height = 720;
  }
  if (scenes.length) previewScene(currentScene);
  else clearPreview();
}

function clearPreview() {
  context.fillStyle = "#08080c";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#777584";
  context.font = `600 ${Math.round(canvas.height * .035)}px Vazirmatn, Tahoma, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("داستان خود را بنویسید", canvas.width / 2, canvas.height / 2);
  $("scene-label").textContent = "صحنه ۱";
}

function drawScene(target, width, height, scene, progress, time) {
  const style = STYLES[scene.style];
  const randomValue = random(scene.seed);
  const tags = scene.tags;
  const hasAiImage = scene.image?.complete && scene.image.naturalWidth;
  const horizon = height * (tags.sea ? .58 : .62 - randomValue() * .06);

  if (hasAiImage) {
    const imageRatio = scene.image.naturalWidth / scene.image.naturalHeight;
    const canvasRatio = width / height;
    const sourceWidth = imageRatio > canvasRatio ? scene.image.naturalHeight * canvasRatio : scene.image.naturalWidth;
    const sourceHeight = imageRatio > canvasRatio ? scene.image.naturalHeight : scene.image.naturalWidth / canvasRatio;
    target.drawImage(
      scene.image,
      (scene.image.naturalWidth - sourceWidth) / 2,
      (scene.image.naturalHeight - sourceHeight) / 2,
      sourceWidth,
      sourceHeight,
      0,
      0,
      width,
      height
    );
    target.fillStyle = "rgba(0,0,0,.12)";
    target.fillRect(0, 0, width, height);
  } else {
    let [skyTop, skyMid, skyLow] = style.sky;

    if (tags.night) {
      skyTop = mix(skyTop, "#02030a", .85);
      skyMid = mix(skyMid, "#0a1030", .7);
      skyLow = mix(skyLow, "#29365a", .55);
    }
    if (tags.rain || tags.snow) {
      skyTop = mix(skyTop, "#4d5967", .5);
      skyMid = mix(skyMid, "#6b7887", .5);
    }
    if (tags.fire) {
      skyMid = mix(skyMid, "#c84410", .45);
      skyLow = mix(skyLow, "#f1a22e", .35);
    }

    let gradient = target.createLinearGradient(0, 0, 0, horizon);
    gradient.addColorStop(0, skyTop);
    gradient.addColorStop(.65, skyMid);
    gradient.addColorStop(1, skyLow);
    target.fillStyle = gradient;
    target.fillRect(0, 0, width, height);

    const sunX = width * (.18 + randomValue() * .64);
    const sunY = horizon * (.28 + randomValue() * .28);
    const sunRadius = height * (.06 + randomValue() * .025);

    if (tags.night) {
      for (let index = 0; index < Math.floor(width / 12); index++) {
        const twinkle = .35 + .45 * Math.abs(Math.sin(time * 2 + index));
        target.fillStyle = `rgba(255,248,220,${twinkle})`;
        target.fillRect(randomValue() * width, randomValue() * horizon * .9, 2, 2);
      }
      target.fillStyle = "#f3efdc";
      target.beginPath(); target.arc(sunX, sunY, sunRadius * .85, 0, Math.PI * 2); target.fill();
      target.fillStyle = skyTop;
      target.beginPath(); target.arc(sunX + sunRadius * .32, sunY - sunRadius * .12, sunRadius * .75, 0, Math.PI * 2); target.fill();
    } else if (!tags.rain && !tags.snow) {
      const glow = target.createRadialGradient(sunX, sunY, sunRadius * .2, sunX, sunY, sunRadius * 4);
      glow.addColorStop(0, rgba(style.accent, .95));
      glow.addColorStop(1, rgba(style.accent, 0));
      target.fillStyle = glow;
      target.fillRect(0, 0, width, horizon);
    }

    const mountainCount = tags.mountain ? 4 : 2;
    for (let layer = 0; layer < mountainCount; layer++) {
      const amplitude = height * (tags.mountain ? .28 : .11) * (1 - layer * .12);
      const phase = randomValue() * 7;
      target.fillStyle = mix(mix(skyLow, style.ground, .35 + layer * .12), "#000", layer * .035);
      target.beginPath();
      target.moveTo(0, horizon + 2);
      for (let x = 0; x <= width; x += width / 55) {
        const y = horizon - amplitude * (.45 + .45 * Math.abs(Math.sin(x / width * (3 + layer) * Math.PI + phase)) + .15 * randomValue());
        target.lineTo(x, y);
      }
      target.lineTo(width, horizon + 2);
      target.closePath();
      target.fill();
    }

    if (tags.sea) {
      const seaGradient = target.createLinearGradient(0, horizon, 0, height);
      seaGradient.addColorStop(0, mix(skyLow, style.ground, .38));
      seaGradient.addColorStop(1, mix(style.ground, "#000", .4));
      target.fillStyle = seaGradient;
      target.fillRect(0, horizon, width, height - horizon);
      for (let line = 0; line < 18; line++) {
        const y = horizon + Math.pow(line / 18, 1.55) * (height - horizon);
        target.strokeStyle = rgba(style.accent, .18);
        target.lineWidth = 1 + line * .12;
        target.beginPath();
        for (let x = 0; x <= width; x += 20) {
          target.lineTo(x, y + Math.sin(x * .018 + time * 1.5 + line) * (2 + line * .6));
        }
        target.stroke();
      }
    } else {
      target.fillStyle = mix(style.ground, "#000", .18);
      target.fillRect(0, horizon, width, height - horizon);

      if (tags.desert) {
        for (let dune = 0; dune < 3; dune++) {
          target.fillStyle = mix(style.ground, "#d1a05d", .35 + dune * .18);
          target.beginPath();
          target.moveTo(0, height);
          const phase = randomValue() * 7;
          for (let x = 0; x <= width; x += 18) {
            target.lineTo(x, horizon + height * (.05 + dune * .08) + Math.sin(x / width * (2 + dune) * Math.PI + phase) * height * .045);
          }
          target.lineTo(width, height);
          target.fill();
        }
      } else if (tags.city) {
        for (let index = 0, x = 0; x < width; index++, x += width * (.045 + randomValue() * .055)) {
          const buildingWidth = width * (.035 + randomValue() * .055);
          const buildingHeight = height * (.12 + randomValue() * .28);
          target.fillStyle = mix(style.ground, "#000", .36 + index % 3 * .12);
          target.fillRect(x, horizon - buildingHeight + height * .05, buildingWidth, buildingHeight + height * .1);
          for (let y = horizon - buildingHeight + height * .1; y < horizon + height * .08; y += height * .035) {
            for (let q = x + 5; q < x + buildingWidth - 5; q += 10) {
              if (randomValue() < (tags.night ? .45 : .12)) {
                target.fillStyle = rgba(style.accent, .72);
                target.fillRect(q, y, 5, 7);
              }
            }
          }
        }
      } else if (tags.forest) {
        for (let index = 0; index < 34; index++) {
          const x = randomValue() * width;
          const y = horizon + randomValue() * (height - horizon) * .9;
          const size = height * (.055 + (y - horizon) / (height - horizon) * .14);
          target.fillStyle = mix(style.ground, "#0b411f", .45 + index % 4 * .1);
          target.beginPath();
          target.moveTo(x, y - size * 1.8);
          target.lineTo(x - size, y);
          target.lineTo(x + size, y);
          target.fill();
          target.fillRect(x - size * .12, y, size * .24, size * .9);
        }
      }
    }

    const fog = target.createLinearGradient(0, horizon - height * .16, 0, horizon + height * .16);
    fog.addColorStop(0, rgba(skyLow, 0));
    fog.addColorStop(.5, rgba(skyLow, tags.rain ? .32 : .18));
    fog.addColorStop(1, rgba(skyLow, 0));
    target.fillStyle = fog;
    target.fillRect(0, horizon - height * .16, width, height * .32);
  }

  drawObjects(target, width, height, horizon, scene, progress);

  if (tags.rain) {
    target.strokeStyle = "rgba(205,225,255,.38)";
    target.lineWidth = 1.2;
    target.beginPath();
    for (let index = 0; index < 170; index++) {
      const x = (index * 97.3 + time * 80) % width;
      const y = (index * 53.7 + time * 720) % height;
      target.moveTo(x, y); target.lineTo(x - 8, y + 24);
    }
    target.stroke();
  } else if (tags.snow) {
    target.fillStyle = "rgba(255,255,255,.82)";
    for (let index = 0; index < 120; index++) {
      const x = (index * 71.1 + Math.sin(time + index) * 18) % width;
      const y = (index * 43.7 + time * 48) % height;
      target.beginPath(); target.arc(x, y, 1.2 + index % 3, 0, Math.PI * 2); target.fill();
    }
  } else if (tags.fire) {
    for (let index = 0; index < 70; index++) {
      const x = (index * 83.3 + Math.sin(time * 2 + index) * 15) % width;
      const y = height - (index * 41 + time * 70) % (height * .8);
      target.fillStyle = `rgba(255,${120 + index % 100},35,.7)`;
      target.fillRect(x, y, 3, 3);
    }
  }

  const vignette = target.createRadialGradient(width / 2, height / 2, height * .32, width / 2, height / 2, height * .94);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,.58)");
  target.fillStyle = vignette;
  target.fillRect(0, 0, width, height);
}

function drawObjects(target, width, height, horizon, scene, progress) {
  const found = OBJECTS.filter(({ key }) => scene.tags[key]);
  if (scene.tags.person) found.unshift({ key: "person" });
  if (!found.length) return;

  const colors = {
    dark: "#17131b", light: "#e9c99a", red: "#bd4f3c",
    green: "#4b8a57", blue: "#5085a8", gold: "#e9b64d"
  };
  const scale = Math.min(width, height) / 720;
  const groundY = Math.min(height * .86, horizon + height * .35);
  const spacing = Math.min(width * .23, height * .3);
  const items = found.slice(0, 5);
  items.forEach(({ key }, index) => {
    const x = width / 2 + (index - (items.length - 1) / 2) * spacing;
    const y = groundY + Math.sin(progress * Math.PI) * height * .012;
    target.save();
    target.translate(x, y);
    target.scale(scale, scale);
    target.lineJoin = "round";
    target.lineCap = "round";
    target.fillStyle = colors.dark;
    target.strokeStyle = colors.dark;
    target.lineWidth = 7;

    if (key === "person") {
      target.fillStyle = colors.light;
      target.beginPath(); target.arc(0, -112, 22, 0, Math.PI * 2); target.fill();
      target.fillStyle = colors.blue;
      target.beginPath(); target.moveTo(-25, -84); target.lineTo(25, -84); target.lineTo(34, -12); target.lineTo(-34, -12); target.closePath(); target.fill();
      target.strokeStyle = colors.dark; target.lineWidth = 12;
      target.beginPath(); target.moveTo(-15, -12); target.lineTo(-20, 0); target.moveTo(15, -12); target.lineTo(20, 0);
      target.moveTo(-20, -74); target.lineTo(-40, -36); target.moveTo(20, -74); target.lineTo(40, -40); target.stroke();
    } else if (key === "dragon") {
      target.fillStyle = colors.green;
      target.beginPath(); target.ellipse(0, -62, 70, 38, -.12, 0, Math.PI * 2); target.fill();
      target.beginPath(); target.moveTo(-28, -78); target.lineTo(-115, -150); target.lineTo(-92, -56); target.lineTo(-48, -35); target.fill();
      target.beginPath(); target.moveTo(45, -72); target.lineTo(105, -112); target.lineTo(92, -70); target.lineTo(130, -40); target.lineTo(58, -45); target.fill();
      target.beginPath(); target.ellipse(68, -102, 39, 27, -.2, 0, Math.PI * 2); target.fill();
      target.fillStyle = colors.gold; target.beginPath(); target.arc(82, -108, 5, 0, Math.PI * 2); target.fill();
      target.fillStyle = colors.red; target.beginPath(); target.moveTo(87, -87); target.lineTo(132, -76); target.lineTo(88, -77); target.fill();
      target.strokeStyle = colors.green; target.lineWidth = 12;
      target.beginPath(); target.moveTo(-32, -40); target.lineTo(-42, -4); target.moveTo(35, -40); target.lineTo(42, -4); target.stroke();
      target.fillStyle = colors.gold;
      for (let spike = -28; spike <= 28; spike += 24) { target.beginPath(); target.moveTo(spike, -92); target.lineTo(spike + 11, -116); target.lineTo(spike + 18, -87); target.fill(); }
    } else if (key === "castle") {
      target.fillStyle = "#9c7560";
      target.fillRect(-105, -135, 210, 135); target.fillRect(-145, -175, 55, 175); target.fillRect(90, -175, 55, 175);
      target.fillStyle = colors.red;
      for (const towerX of [-145, 90]) {
        target.beginPath(); target.moveTo(towerX - 8, -175); target.lineTo(towerX + 27, -225); target.lineTo(towerX + 62, -175); target.fill();
      }
      target.fillStyle = "#30202a";
      target.beginPath(); target.moveTo(-28, 0); target.lineTo(-28, -75); target.quadraticCurveTo(0, -120, 28, -75); target.lineTo(28, 0); target.fill();
      target.fillStyle = colors.gold;
      for (const wx of [-72, 72]) { target.fillRect(wx - 8, -110, 16, 24); }
    } else if (key === "car") {
      target.fillStyle = colors.red;
      target.beginPath(); target.moveTo(-115, -22); target.lineTo(-90, -70); target.lineTo(-38, -88); target.lineTo(50, -82); target.lineTo(92, -28); target.lineTo(112, -15); target.lineTo(108, 0); target.lineTo(-108, 0); target.closePath(); target.fill();
      target.fillStyle = colors.blue;
      target.beginPath(); target.moveTo(-64, -66); target.lineTo(-32, -78); target.lineTo(8, -76); target.lineTo(32, -30); target.lineTo(-76, -30); target.fill();
      target.fillStyle = "#17131b";
      for (const wx of [-67, 68]) { target.beginPath(); target.arc(wx, 0, 22, 0, Math.PI * 2); target.fill(); target.fillStyle = "#d7d0c4"; target.beginPath(); target.arc(wx, 0, 9, 0, Math.PI * 2); target.fill(); target.fillStyle = "#17131b"; }
    } else if (key === "animal") {
      target.fillStyle = colors.gold;
      target.beginPath(); target.ellipse(0, -49, 67, 39, 0, 0, Math.PI * 2); target.fill();
      target.beginPath(); target.arc(62, -75, 30, 0, Math.PI * 2); target.fill();
      target.beginPath(); target.moveTo(45, -98); target.lineTo(42, -126); target.lineTo(63, -104); target.fill();
      target.beginPath(); target.moveTo(68, -98); target.lineTo(88, -123); target.lineTo(84, -92); target.fill();
      target.strokeStyle = colors.gold; target.lineWidth = 12;
      target.beginPath(); target.moveTo(-38, -25); target.lineTo(-42, 0); target.moveTo(35, -25); target.lineTo(40, 0); target.moveTo(-62, -61); target.quadraticCurveTo(-98, -92, -100, -61); target.stroke();
      target.fillStyle = colors.dark; target.beginPath(); target.arc(73, -80, 3, 0, Math.PI * 2); target.fill();
    } else if (key === "bird") {
      target.fillStyle = colors.blue;
      target.beginPath(); target.ellipse(0, -65, 50, 29, -.15, 0, Math.PI * 2); target.fill();
      target.beginPath(); target.ellipse(-4, -71, 22, 11, -.65, 0, Math.PI * 2); target.fill();
      target.beginPath(); target.arc(39, -83, 18, 0, Math.PI * 2); target.fill();
      target.fillStyle = colors.gold; target.beginPath(); target.moveTo(54, -82); target.lineTo(78, -74); target.lineTo(54, -68); target.fill();
      target.strokeStyle = colors.dark; target.lineWidth = 5; target.beginPath(); target.moveTo(-10, -38); target.lineTo(-8, -4); target.moveTo(12, -38); target.lineTo(14, -4); target.stroke();
    } else if (key === "house") {
      target.fillStyle = "#d8bc91"; target.fillRect(-90, -105, 180, 105);
      target.fillStyle = colors.red; target.beginPath(); target.moveTo(-112, -100); target.lineTo(0, -188); target.lineTo(112, -100); target.closePath(); target.fill();
      target.fillStyle = "#49343a"; target.fillRect(-22, -58, 44, 58);
      target.fillStyle = colors.gold; target.fillRect(-70, -74, 34, 30); target.fillRect(36, -74, 34, 30);
    } else if (key === "boat") {
      target.fillStyle = "#76513e"; target.beginPath(); target.moveTo(-112, -36); target.lineTo(110, -36); target.lineTo(70, 0); target.lineTo(-75, 0); target.closePath(); target.fill();
      target.fillStyle = "#f3dfb2"; target.beginPath(); target.moveTo(-8, -145); target.lineTo(-8, -44); target.lineTo(-83, -44); target.closePath(); target.fill();
      target.fillStyle = colors.red; target.beginPath(); target.moveTo(3, -126); target.lineTo(3, -44); target.lineTo(77, -44); target.closePath(); target.fill();
      target.strokeStyle = colors.dark; target.lineWidth = 7; target.beginPath(); target.moveTo(-10, -150); target.lineTo(-10, -35); target.stroke();
    } else if (key === "plane") {
      target.fillStyle = "#e8e4d8";
      target.beginPath(); target.moveTo(-120, -53); target.lineTo(-30, -55); target.lineTo(35, -113); target.lineTo(61, -108); target.lineTo(25, -51); target.lineTo(108, -39); target.lineTo(118, -24); target.lineTo(20, -26); target.lineTo(-28, 4); target.lineTo(-45, 0); target.lineTo(-31, -27); target.lineTo(-110, -34); target.closePath(); target.fill();
      target.fillStyle = colors.red; target.beginPath(); target.moveTo(-108, -34); target.lineTo(-130, -67); target.lineTo(-119, -69); target.lineTo(-77, -40); target.fill();
    } else if (key === "robot") {
      target.fillStyle = colors.blue; target.fillRect(-47, -111, 94, 88); target.fillRect(-58, -17, 116, 72);
      target.fillStyle = "#d9d4c7"; target.fillRect(-28, -85, 15, 15); target.fillRect(13, -85, 15, 15);
      target.strokeStyle = colors.dark; target.lineWidth = 7; target.beginPath(); target.moveTo(-30, 55); target.lineTo(-35, 83); target.moveTo(30, 55); target.lineTo(35, 83); target.moveTo(-58, 0); target.lineTo(-82, 30); target.moveTo(58, 0); target.lineTo(82, 30); target.stroke();
      target.beginPath(); target.moveTo(0, -111); target.lineTo(0, -132); target.stroke(); target.fillStyle = colors.red; target.beginPath(); target.arc(0, -138, 7, 0, Math.PI * 2); target.fill();
    } else if (key === "flower") {
      target.strokeStyle = colors.green; target.lineWidth = 10; target.beginPath(); target.moveTo(0, 0); target.lineTo(0, -92); target.stroke();
      target.fillStyle = colors.green; target.beginPath(); target.ellipse(-20, -45, 23, 10, -.45, 0, Math.PI * 2); target.fill();
      target.fillStyle = colors.red;
      for (let petal = 0; petal < 6; petal++) { const angle = petal * Math.PI / 3; target.beginPath(); target.ellipse(Math.cos(angle) * 25, -111 + Math.sin(angle) * 25, 16, 22, angle, 0, Math.PI * 2); target.fill(); }
      target.fillStyle = colors.gold; target.beginPath(); target.arc(0, -111, 15, 0, Math.PI * 2); target.fill();
    } else if (key === "tree") {
      target.fillStyle = "#6b4934"; target.fillRect(-17, -100, 34, 100);
      target.fillStyle = colors.green;
      for (const [cx, cy, radius] of [[0, -130, 58], [-39, -102, 43], [39, -103, 42]]) { target.beginPath(); target.arc(cx, cy, radius, 0, Math.PI * 2); target.fill(); }
    }
    target.restore();
  });
}

function drawCaption(target, width, height, scene, progress, index) {
  const fontSize = Math.max(22, Math.round(height * (width / height > 1 ? .038 : .03)));
  target.font = `700 ${fontSize}px Vazirmatn, Tahoma, sans-serif`;
  target.direction = "rtl";
  target.textAlign = "center";
  target.textBaseline = "middle";

  const words = scene.text.split(/\s+/);
  const shown = Math.max(1, Math.ceil(words.length * Math.min(1, progress / .75)));
  const lines = [];
  let line = [];
  for (const word of words) {
    const testLine = [...line, word].join(" ");
    if (target.measureText(testLine).width > width * .82 && line.length) {
      lines.push(line); line = [word];
    } else line.push(word);
  }
  if (line.length) lines.push(line);

  const lineHeight = fontSize * 1.55;
  const visibleCount = Math.min(words.length, shown);
  let used = 0;
  const visibleLines = [];
  for (const wordsInLine of lines) {
    const remaining = visibleCount - used;
    if (remaining <= 0) break;
    visibleLines.push(wordsInLine.slice(0, remaining).join(" "));
    used += wordsInLine.length;
  }

  const boxHeight = visibleLines.length * lineHeight + fontSize * .72;
  const boxY = height - height * .075 - boxHeight;
  target.fillStyle = "rgba(0,0,0,.58)";
  target.fillRect(width * .06, boxY, width * .88, boxHeight);
  target.fillStyle = "#ffffff";
  target.shadowColor = "#000";
  target.shadowBlur = 7;
  visibleLines.forEach((text, lineIndex) => {
    target.fillText(text, width / 2, boxY + fontSize * .36 + lineHeight * (lineIndex + .5));
  });
  target.shadowBlur = 0;

  target.font = `600 ${Math.round(fontSize * .55)}px Vazirmatn, Tahoma, sans-serif`;
  target.fillStyle = "rgba(255,255,255,.82)";
  target.fillText(`صحنه ${index + 1} از ${scenes.length} · ${STYLES[scene.style].name}`, width / 2, height * .08);
}

function frame(target, width, height, scene, progress, time, index) {
  const style = STYLES[scene.style];
  let scale = 1.08;
  let shiftX = 0;
  if (style.motion === "in") scale = 1 + progress * .12;
  if (style.motion === "out") scale = 1.14 - progress * .12;
  if (style.motion === "pan") shiftX = (progress - .5) * width * .07;
  if (style.motion === "float") shiftX = Math.sin(progress * Math.PI) * width * .025;

  target.save();
  target.translate(width / 2 + shiftX, height / 2);
  target.scale(scale, scale);
  target.translate(-width / 2, -height / 2);
  drawScene(target, width, height, scene, progress, time);
  target.restore();

  target.fillStyle = "rgba(0,0,0,.72)";
  const bar = height * .055;
  target.fillRect(0, 0, width, bar);
  target.fillRect(0, height - bar, width, bar);
  drawCaption(target, width, height, scene, progress, index);
}

function previewScene(index) {
  if (!scenes.length) return;
  currentScene = Math.max(0, Math.min(index, scenes.length - 1));
  frame(context, canvas.width, canvas.height, scenes[currentScene], .45, 1.2, currentScene);
  $("scene-label").textContent = `صحنه ${currentScene + 1}`;
  document.querySelectorAll(".scene-card").forEach((card, cardIndex) => card.classList.toggle("active", cardIndex === currentScene));
}

function renderTimeline(activeIndex = 0) {
  const timeline = $("timeline");
  timeline.innerHTML = "";
  scenes.forEach((scene, index) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "scene-card";
    const thumbnail = document.createElement("canvas");
    thumbnail.width = 300;
    thumbnail.height = 112;
    frame(thumbnail.getContext("2d"), thumbnail.width, thumbnail.height, scene, .35, 1.2, index);
    const caption = document.createElement("span");
    caption.textContent = scene.text;
    card.append(thumbnail, caption);
    card.addEventListener("click", () => {
      stop(false);
      previewScene(index);
      elapsedBeforePause = scenes.slice(0, index).reduce((sum, item) => sum + item.duration, 0);
      updateProgress(elapsedBeforePause / totalDuration() * 100);
    });
    timeline.append(card);
  });
  if (scenes.length) previewScene(activeIndex);
}

function currentSceneInfo(elapsed) {
  let accumulated = 0;
  for (let index = 0; index < scenes.length; index++) {
    if (elapsed < accumulated + scenes[index].duration) {
      return { index, sceneProgress: (elapsed - accumulated) / scenes[index].duration, accumulated };
    }
    accumulated += scenes[index].duration;
  }
  return { index: scenes.length - 1, sceneProgress: 1, accumulated: accumulated - (scenes.at(-1)?.duration || 0) };
}

function updateProgress(percent) {
  const safe = Math.max(0, Math.min(100, percent));
  $("progress").value = String(safe);
  const elapsed = totalDuration() * safe / 100;
  $("time-current").textContent = formatTime(elapsed);
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3800);
}

async function generateSceneImage() {
  if (generatingImage) return;
  if (!scenes.length) {
    showToast("ابتدا متن داستان را بنویسید.");
    return;
  }

  const index = Math.max(0, currentScene);
  const scene = scenes[index];
  const key = sceneImageKey(scene);
  const button = $("ai-button");
  const previousStatus = $("status-pill").textContent;
  generatingImage = true;
  button.disabled = true;
  button.textContent = "در حال تولید…";
  $("status-pill").textContent = "تولید تصویر AI";

  try {
    const response = await fetch("/api/generate-image", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt: `${STYLES[scene.style].name} visual style. ${scene.text}`,
        aspect: $("aspect-select").value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || `خطای سرور (${response.status})`);
    if (typeof result.image !== "string" || !result.image.startsWith("data:image/")) {
      throw new Error("پاسخ سرور تصویر معتبر نداشت.");
    }

    const image = new Image();
    image.src = result.image;
    await image.decode();
    aiImages.set(key, image);
    const matchingIndex = scenes.findIndex(item => sceneImageKey(item) === key);
    if (matchingIndex >= 0) {
      scenes[matchingIndex].image = image;
      renderTimeline(matchingIndex);
    }
    showToast("تصویر AI روی Canvas قرار گرفت.");
  } catch (error) {
    showToast(`تولید تصویر انجام نشد: ${error.message}`);
  } finally {
    generatingImage = false;
    button.disabled = false;
    button.textContent = "پس‌زمینهٔ AI";
    if (!playing) $("status-pill").textContent = previousStatus === "تولید تصویر AI" ? "آماده" : previousStatus;
  }
}

function say(text) {
  if (!$("narration-toggle").checked || exporting || !("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "fa-IR";
  utterance.rate = Number($("speed-select").value);
  const voice = speechSynthesis.getVoices().find(candidate => candidate.lang?.toLowerCase().startsWith("fa"));
  if (voice) utterance.voice = voice;
  speechSynthesis.speak(utterance);
}

function startRecording() {
  if (!window.MediaRecorder || !canvas.captureStream) {
    showToast("مرورگر این دستگاه از خروجی ویدیویی پشتیبانی نمی‌کند.");
    exporting = false;
    return false;
  }
  const mimeType = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
    .find(type => MediaRecorder.isTypeSupported(type));
  recordedChunks = [];
  recorder = new MediaRecorder(canvas.captureStream(30), { mimeType, videoBitsPerSecond: 6_000_000 });
  recorder.addEventListener("dataavailable", event => {
    if (event.data.size) recordedChunks.push(event.data);
  });
  recorder.addEventListener("stop", () => {
    if (!recordedChunks.length) return;
    const blob = new Blob(recordedChunks, { type: mimeType || "video/webm" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "داستان-من.webm";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    showToast("ویدیو آمادهٔ دانلود است.");
  });
  recorder.start(250);
  return true;
}

function playbackLoop(now) {
  if (!playing) return;
  const elapsed = paused ? elapsedBeforePause : elapsedBeforePause + (now - startedAt) / 1000;
  if (elapsed >= totalDuration()) {
    finishPlayback();
    return;
  }

  const { index, sceneProgress, accumulated } = currentSceneInfo(elapsed);
  if (index !== currentScene) {
    currentScene = index;
    say(scenes[index].text);
  }
  const scene = scenes[index];
  frame(context, canvas.width, canvas.height, scene, sceneProgress, elapsed - accumulated, index);
  $("scene-label").textContent = `صحنه ${index + 1}`;
  document.querySelectorAll(".scene-card").forEach((card, cardIndex) => card.classList.toggle("active", cardIndex === index));
  updateProgress(elapsed / totalDuration() * 100);
  raf = requestAnimationFrame(playbackLoop);
}

function play({ record = false } = {}) {
  buildScenes();
  if (!scenes.length) {
    showToast("ابتدا داستان را بنویسید.");
    return;
  }
  stop(false);
  if (record) {
    if (!startRecording()) return;
    exporting = true;
  }
  playing = true;
  paused = false;
  elapsedBeforePause = 0;
  startedAt = performance.now();
  currentScene = -1;
  $("stage-overlay").classList.add("hidden");
  $("pause-button").disabled = false;
  $("status-pill").textContent = record ? "در حال ضبط" : "در حال پخش";
  $("status-pill").classList.toggle("recording", record);
  say(scenes[0].text);
  raf = requestAnimationFrame(playbackLoop);
}

function pausePlayback() {
  if (!playing || paused) return;
  elapsedBeforePause += (performance.now() - startedAt) / 1000;
  paused = true;
  cancelAnimationFrame(raf);
  if ("speechSynthesis" in window) speechSynthesis.pause();
  $("pause-button").textContent = "▶ ادامه";
  $("status-pill").textContent = "متوقف موقت";
  $("stage-overlay").classList.remove("hidden");
}

function resumePlayback() {
  if (!playing || !paused) return;
  paused = false;
  startedAt = performance.now();
  if ("speechSynthesis" in window) speechSynthesis.resume();
  $("pause-button").textContent = "Ⅱ توقف موقت";
  $("status-pill").textContent = exporting ? "در حال ضبط" : "در حال پخش";
  $("stage-overlay").classList.add("hidden");
  raf = requestAnimationFrame(playbackLoop);
}

function stop(showFinal = true) {
  playing = false;
  paused = false;
  cancelAnimationFrame(raf);
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  $("pause-button").disabled = true;
  $("pause-button").textContent = "Ⅱ توقف موقت";
  $("status-pill").textContent = exporting ? "در حال ضبط" : "آماده";
  $("status-pill").classList.toggle("recording", exporting);
  if (recorder?.state === "recording") recorder.stop();
  if (!exporting) {
    $("stage-overlay").classList.remove("hidden");
  }
  if (showFinal && scenes.length) previewScene(Math.min(currentScene, scenes.length - 1));
}

function finishPlayback() {
  playing = false;
  cancelAnimationFrame(raf);
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  elapsedBeforePause = totalDuration();
  updateProgress(100);
  if (exporting) {
    exporting = false;
    if (recorder?.state === "recording") recorder.stop();
  }
  $("pause-button").disabled = true;
  $("stage-overlay").classList.remove("hidden");
  $("status-pill").textContent = "آماده";
  $("status-pill").classList.remove("recording");
  previewScene(scenes.length - 1);
}

function createStyleButtons() {
  STYLES.forEach((style, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = style.name;
    button.classList.toggle("active", index === 0);
    button.addEventListener("click", () => {
      selectedStyle = index;
      document.querySelectorAll("#style-grid button").forEach((item, itemIndex) => item.classList.toggle("active", itemIndex === index));
      buildScenes();
    });
    $("style-grid").append(button);
  });
}

function toggleDictation() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    showToast("دیکتهٔ صوتی در Chrome یا Edge و با مجوز میکروفن کار می‌کند.");
    return;
  }
  if (dictation) {
    dictation.stop();
    return;
  }
  dictation = new Recognition();
  dictation.lang = "fa-IR";
  dictation.continuous = true;
  dictation.interimResults = false;
  dictation.onresult = event => {
    let text = "";
    for (let index = event.resultIndex; index < event.results.length; index++) {
      if (event.results[index].isFinal) text += event.results[index][0].transcript.trim() + " ";
    }
    if (text) {
      const input = $("story-input");
      input.value = (input.value.trim() ? input.value.trim() + " " : "") + text.trim() + " ";
      buildScenes();
    }
  };
  dictation.onerror = event => showToast(`خطای دیکته: ${event.error}`);
  dictation.onend = () => {
    dictation = null;
    $("dictation-button").classList.remove("listening");
    $("dictation-button").innerHTML = "<span aria-hidden=\"true\">●</span> دیکتهٔ صوتی";
  };
  dictation.start();
  $("dictation-button").classList.add("listening");
  $("dictation-button").innerHTML = "<span aria-hidden=\"true\">■</span> توقف دیکته";
}

$("story-input").addEventListener("input", () => {
  clearTimeout(buildScenes.timer);
  buildScenes.timer = setTimeout(buildScenes, 350);
});
$("sample-button").addEventListener("click", () => { $("story-input").value = SAMPLE; buildScenes(); });
$("clear-button").addEventListener("click", () => {
  stop(false); $("story-input").value = ""; scenes = []; currentScene = 0;
  $("timeline").innerHTML = ""; updateStoryCount(); clearPreview();
});
$("dictation-button").addEventListener("click", toggleDictation);
$("aspect-select").addEventListener("change", setCanvasSize);
$("speed-select").addEventListener("change", buildScenes);
$("play-button").addEventListener("click", () => play());
$("stage-play").addEventListener("click", () => play());
$("pause-button").addEventListener("click", () => paused ? resumePlayback() : pausePlayback());
$("export-button").addEventListener("click", () => play({ record: true }));
$("ai-button").addEventListener("click", generateSceneImage);
$("progress").addEventListener("input", event => {
  if (!scenes.length) return;
  const percent = Number(event.target.value);
  const elapsed = totalDuration() * percent / 100;
  stop(false);
  elapsedBeforePause = elapsed;
  const info = currentSceneInfo(elapsed);
  currentScene = info.index;
  frame(context, canvas.width, canvas.height, scenes[info.index], info.sceneProgress, elapsed - info.accumulated, info.index);
  $("scene-label").textContent = `صحنه ${info.index + 1}`;
  $("time-current").textContent = formatTime(elapsed);
});

createStyleButtons();
$("story-input").value = SAMPLE;
setCanvasSize();
buildScenes();
