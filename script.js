// =====================================================
// (0) FORCE START AT TOP (prevents loading mid-page)
// =====================================================
(function () {
  try {
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  } catch (e) {}

  function hardResetToTop() {
    try {
      if (location.hash) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    } catch (e) {}

    try {
      window.scrollTo(0, 0);
    } catch (e) {}

    if (document.body) {
      document.body.classList.remove("is-light");
      document.body.classList.remove("is-scrolled");
    }

    const curtain = document.getElementById("theoryCurtain");
    if (curtain) curtain.style.transform = "translateY(100%)";
  }

  document.addEventListener("DOMContentLoaded", hardResetToTop);
  window.addEventListener("load", () => setTimeout(hardResetToTop, 0));
})();

// =====================================================
// GLOBALS / HELPERS
// =====================================================
function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function easeSoft(t) {
  t = clamp01(t);
  return 0.5 - 0.5 * Math.cos(Math.PI * t);
}
function remap01(v, a, b) {
  return clamp01((v - a) / (b - a));
}

function getPinnedProgress(sectionEl) {
  if (!sectionEl) return -1;
  const rect = sectionEl.getBoundingClientRect();
  const vh = window.innerHeight;
  const total = rect.height - vh;
  if (total <= 0) return -1;
  const scrolled = Math.min(Math.max(-rect.top, 0), total);
  return scrolled / total;
}

function applyRevealAbsCentered(el, amount) {
  if (!el) return;
  const t = easeSoft(amount);
  const y = (1 - t) * 18;
  const blur = (1 - t) * 1.6;
  el.style.opacity = String(t);
  el.style.transform = `translate(-50%, -50%) translateY(${y}px)`;
  el.style.filter = `blur(${blur}px)`;
}
function applyRevealCentered(el, amount) {
  if (!el) return;
  const t = easeSoft(amount);
  const y = (1 - t) * 18;
  const blur = (1 - t) * 1.6;
  el.style.opacity = String(t);
  el.style.transform = `translateY(${y}px)`;
  el.style.filter = `blur(${blur}px)`;
}
function applyRevealFlowCentered(el, amount) {
  if (!el) return;
  const t = easeSoft(amount);
  const y = (1 - t) * 18;
  const blur = (1 - t) * 1.6;
  el.style.opacity = String(t);
  el.style.transform = `translateY(calc(${y}px + var(--quote-raise)))`;
  el.style.filter = `blur(${blur}px)`;
}

// =====================================================
// DOM REFS
// =====================================================
let loaderEl, loaderTextEl;
let micGateEl, micEnableBtnEl, micSkipBtnEl;

let silenceSectionEl,
  chaosSectionEl,
  waterSectionEl,
  vibeSectionEl,
  theorySectionEl,
  timelineSectionEl;

let theoryCurtainEl;

let silenceQ1El, silenceQ2El, waterQuoteEl;
let vibeIntroEl, vibeCaptionEl;

let timelineEl, stageEl, ellipseSvg, ellipseEl, tItems = [];

// =====================================================
// SCROLL ANCHORS
// =====================================================
let DISSOLVE_RANGE_PX = 1;
let SILENCE_START_PX = 0;
let CHAOS_START_PX = 0;
let WATER_START_PX = 0;
let VIBE_START_PX = 0;
let THEORY_START_PX = 0;

// =====================================================
// p5 STATE
// =====================================================
let img = null;
let bustDots = [];
let dissolveProgress = 0;

let imgCenterX = 0;
let imgCenterY = 0;
let maxDistFromCenter = 1;

let cellSize = 4;

// bust placement
const IMAGE_AREA_SCALE = 1.04;
const TARGET_CENTER_X = 0.72;
const TARGET_CENTER_Y = 0.54;

// water
let waterDots = [];
let ripples = [];
let trailParticles = [];
let gridStep = 5;
let wasInWater = false;

// chaos pixels (generated field)
let chaosPts = [];
let chaosGrid = 10;

// cymatics
let cymDots = [];
let cymBuilt = false;

let modeA = { n: 2, m: 3, k: 1.0 };
let modeB = { n: 3, m: 5, k: 1.1 };
let modeBlend = 0;
let modeHold = 0;
let smoothMic = 0;

// mic
let mic = null;
let micEnabled = false;
let micDenied = false;
let fft = null;

let isReady = false;

// theme / curtain
let enteredLight = false;

// =====================================================
// LOADER
// =====================================================
function hideLoader() {
  if (!loaderEl) return;
  loaderEl.classList.add("is-hidden");
  loaderEl.setAttribute("aria-busy", "false");
}
function showLoaderError(msg) {
  if (loaderTextEl) loaderTextEl.textContent = msg;
}

// =====================================================
// MIC
// =====================================================
async function enableMic() {
  if (micEnabled || micDenied) return;

  try {
    await userStartAudio();
    if (!mic) mic = new p5.AudioIn();
    mic.start(
      () => {
        micEnabled = true;
        if (!fft) fft = new p5.FFT(0.82, 1024); // slightly more responsive than 0.86
        fft.setInput(mic);
      },
      () => {
        micDenied = true;
      }
    );
  } catch (e) {
    micDenied = true;
  }
}

// more sensitive + slightly more "alive"
function getMicAmp() {
  if (!micEnabled || !mic) return 0;

  const lvl = mic.getLevel();

  // ↑ sensitivity
  const boosted = lvl * 175;

  // ↓ less aggressive compression so small sounds still move it
  const compressed = 1 - Math.exp(-boosted * 1.05);

  // tiny noise floor lift so it breathes even in quiet rooms
  const floor = 0.02;

  return clamp01(Math.max(0, compressed - floor) / (1 - floor));
}

function getSpectralEnergy() {
  if (!micEnabled || !fft) return { centroid: 0.25, bass: 0, mid: 0, treble: 0 };

  const spectrum = fft.analyze();
  const centroid = clamp01(fft.getCentroid() / 8000);

  const n = spectrum.length;
  const band = (a, b) => {
    const ia = Math.floor(a * n);
    const ib = Math.floor(b * n);
    let sum = 0;
    for (let i = ia; i < ib; i++) sum += spectrum[i];
    return clamp01((sum / Math.max(1, ib - ia)) / 255);
  };

  return {
    centroid,
    bass: band(0.0, 0.1),
    mid: band(0.1, 0.35),
    treble: band(0.35, 0.9),
  };
}

function closeMicGate() {
  if (micGateEl) micGateEl.classList.add("is-hidden");
  document.body.classList.remove("no-scroll");

  try {
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  } catch (e) {}

  try {
    window.scrollTo(0, 0);
  } catch (e) {}
}

// =====================================================
// ANCHORS / SCROLL STATE
// =====================================================
function computeStoryAnchors() {
  silenceSectionEl = document.getElementById("silenceSection");
  chaosSectionEl = document.getElementById("chaosSection");
  waterSectionEl = document.getElementById("waterSection");
  vibeSectionEl = document.getElementById("vibeSection");
  theorySectionEl = document.getElementById("theorySection");
  timelineSectionEl = document.getElementById("timelineSection");

  SILENCE_START_PX = silenceSectionEl
    ? silenceSectionEl.offsetTop
    : Math.round(window.innerHeight * 2.2);

  CHAOS_START_PX = chaosSectionEl
    ? chaosSectionEl.offsetTop
    : SILENCE_START_PX + Math.round(window.innerHeight * 1.2);

  WATER_START_PX = waterSectionEl
    ? waterSectionEl.offsetTop
    : CHAOS_START_PX + Math.round(window.innerHeight * 1.2);

  VIBE_START_PX = vibeSectionEl
    ? vibeSectionEl.offsetTop
    : WATER_START_PX + Math.round(window.innerHeight * 1.2);

  THEORY_START_PX = theorySectionEl
    ? theorySectionEl.offsetTop
    : VIBE_START_PX + Math.round(window.innerHeight * 4.0);

  DISSOLVE_RANGE_PX = Math.max(1, SILENCE_START_PX);
}

// =====================================================
// UI: SILENCE TEXT TIMING
// =====================================================
function updateSilencePinned() {
  if (!silenceSectionEl) return;
  const p = getPinnedProgress(silenceSectionEl);
  if (p < 0) return;

  // Quote 1
  const q1In = remap01(p, 0.08, 0.22);
  const q1HoldStart = 0.22;
  const q1HoldEnd = 0.44;
  const q1Out = remap01(p, 0.44, 0.58);

  let q1 = 0;
  if (p < q1HoldStart) q1 = q1In;
  else if (p < q1HoldEnd) q1 = 1;
  else if (p < 0.58) q1 = 1 - q1Out;

  // Quote 2
  const q2In = remap01(p, 0.60, 0.74);
  const q2HoldEnd = 0.97;
  const q2Out = remap01(p, 0.97, 0.999);

  let q2 = 0;
  if (p < 0.74) q2 = q2In;
  else if (p < q2HoldEnd) q2 = 1;
  else if (p < 0.999) q2 = 1 - q2Out;

  applyRevealAbsCentered(silenceQ1El, q1);
  applyRevealAbsCentered(silenceQ2El, q2);
}

// =====================================================
// CHAOS SECTION BOOST
// =====================================================
function getChaosStrength() {
  if (!chaosSectionEl) return 0;
  const p = getPinnedProgress(chaosSectionEl);
  if (p < 0) return 0;

  const inS = easeSoft(remap01(p, 0.02, 0.25));
  const peak = easeSoft(remap01(p, 0.25, 0.70));
  const outS = 1 - easeSoft(remap01(p, 0.72, 0.98));
  return clamp01(Math.min(1, inS + 0.25 * peak) * Math.min(1, outS));
}

// =====================================================
// WATER
// =====================================================
function getWaterEffectStrength() {
  if (!waterSectionEl) return 0;
  const p = getPinnedProgress(waterSectionEl);
  if (p < 0) return 0;

  const inS = easeSoft(remap01(p, 0.10, 0.22));
  const outS = 1 - easeSoft(remap01(p, 0.78, 0.94));
  return clamp01(Math.min(1, inS) * Math.min(1, outS));
}

function updateWaterPinnedText() {
  if (!waterSectionEl || !waterQuoteEl) return;
  const p = getPinnedProgress(waterSectionEl);
  if (p < 0) return;

  const wIn = remap01(p, 0.12, 0.30);
  const wHoldStart = 0.30;
  const wHoldEnd = 0.74;
  const wOut = remap01(p, 0.74, 0.92);

  let w = 0;
  if (p < wHoldStart) w = wIn;
  else if (p < wHoldEnd) w = 1;
  else if (p < 0.92) w = 1 - wOut;

  applyRevealFlowCentered(waterQuoteEl, w);
}

// =====================================================
// VIBE INTRO + CAPTION
// =====================================================
function updateVibePinned() {
  if (!vibeSectionEl) return;
  const p = getPinnedProgress(vibeSectionEl);
  if (p < 0) return;

  // Intro reveal + hold
  const inT = remap01(p, 0.05, 0.12);
  const holdEnd = 0.30;
  const outT = remap01(p, 0.30, 0.36);

  let introA = 0;
  if (p < 0.12) introA = inT;
  else if (p < holdEnd) introA = 1;
  else if (p < 0.36) introA = 1 - outT;

  applyRevealCentered(vibeIntroEl, introA);

  // Caption
  const capIn = remap01(p, 0.38, 0.48);
  const capHoldEnd = 0.78;
  const capOut = remap01(p, 0.78, 0.92);

  let capA = 0;
  if (p < 0.48) capA = capIn;
  else if (p < capHoldEnd) capA = 1;
  else if (p < 0.92) capA = 1 - capOut;

  if (vibeCaptionEl) {
    const t = easeSoft(capA);
    const blur = (1 - t) * 1.2;
    vibeCaptionEl.style.opacity = String(t);
    vibeCaptionEl.style.filter = `blur(${blur}px)`;
    vibeCaptionEl.style.transform = `translateX(-50%) translateY(${(1 - t) * 10}px)`;
  }
}

// =====================================================
// CURTAIN + THEME
// =====================================================
function updateCurtainAndTheme() {
  if (!vibeSectionEl || !theoryCurtainEl) return;

  const p = getPinnedProgress(vibeSectionEl);
  if (p < 0) return;

  const curtainStart = 0.90;
  const curtainEnd = 0.975;

  const t = easeSoft(remap01(p, curtainStart, curtainEnd));
  const y = 100 - 100 * t;
  theoryCurtainEl.style.transform = `translateY(${y}%)`;

  if (!enteredLight && t > 0.02) {
    enteredLight = true;
    document.body.classList.add("is-light");
  }

  if (enteredLight && t < 0.01) {
    enteredLight = false;
    document.body.classList.remove("is-light");
  }
}

// =====================================================
// UI STATES
// =====================================================
function updateUIStates() {
  const y = window.scrollY || 0;

  if (y > 10) document.body.classList.add("is-scrolled");
  else document.body.classList.remove("is-scrolled");

  dissolveProgress = clamp01(y / DISSOLVE_RANGE_PX);

  updateSilencePinned();
  updateWaterPinnedText();
  updateVibePinned();
  updateCurtainAndTheme();
  updateTimelineByPinnedScroll();
}

function setupScroll() {
  computeStoryAnchors();
  updateUIStates();

  window.addEventListener("scroll", updateUIStates, { passive: true });
  window.addEventListener("resize", () => {
    computeStoryAnchors();
    updateUIStates();
    if (img) buildBustDots();
    buildChaosField();
    buildWaterDotsField();
    buildCymaticsDots();
    computeTimelineAnchors();
  });
}

// =====================================================
// IMAGE LOAD
// =====================================================
function loadBustImage() {
  loadImage(
    "images/busta_helen.png",
    (loadedImg) => {
      img = loadedImg;
      buildBustDots();
      buildChaosField();
      buildWaterDotsField();
      buildCymaticsDots();
      cymBuilt = true;
      isReady = true;
      requestAnimationFrame(() => hideLoader());
    },
    () => {
      showLoaderError("FAILED TO LOAD IMAGE");
      console.error("Image failed to load: images/busta_helen.png");

      // FIX: nikdy neblokovat web loaderem, i když se image nepodaří načíst
      isReady = true;
      requestAnimationFrame(() => hideLoader());
    }
  );
}

// =====================================================
// TIMELINE
// =====================================================
function setupTimeline() {
  timelineEl = document.getElementById("timeline");
  if (!timelineEl) return;

  stageEl = timelineEl.querySelector(".timeline__stage");
  ellipseSvg = timelineEl.querySelector(".timeline__ellipse");
  ellipseEl = timelineEl.querySelector(".timeline__ellipse ellipse");
  tItems = Array.from(timelineEl.querySelectorAll(".timeline__item"));

  const xPercents = [0.14, 0.36, 0.62, 0.88];
  const lineLens = [210, 310, 360, 250];

  tItems.forEach((it, i) => {
    it.style.setProperty("--x", `${xPercents[i] * 100}%`);
    it.style.setProperty("--lineLen", `${lineLens[i]}px`);
    it.style.setProperty("--lineProg", "0");
    it.style.setProperty("--labelOpacity", "0");
  });

  if (ellipseEl) ellipseEl.style.strokeDashoffset = "3000";
  computeTimelineAnchors();
}

function computeTimelineAnchors() {
  if (!stageEl || !ellipseSvg || tItems.length === 0) return;

  const stageRect = stageEl.getBoundingClientRect();
  const ellipseRect = ellipseSvg.getBoundingClientRect();

  const vbW = 1000,
    vbH = 360;
  const cx = 500,
    cy = 180,
    rx = 460,
    ry = 150;

  const scaleY = ellipseRect.height / vbH;
  const ellipseTopInStage = ellipseRect.top - stageRect.top;

  tItems.forEach((it) => {
    const xPercent = parseFloat(getComputedStyle(it).getPropertyValue("--x")) / 100;
    const xStage = xPercent * stageRect.width;

    const xInEllipsePx = xStage - (ellipseRect.left - stageRect.left);
    const xSvg = (xInEllipsePx / ellipseRect.width) * vbW;

    const dx = (xSvg - cx) / rx;
    const inside = 1 - dx * dx;

    let ySvg;
    if (inside <= 0) ySvg = cy;
    else ySvg = cy + ry * Math.sqrt(inside);

    const yEllipsePx = ySvg * scaleY;
    const yStage = ellipseTopInStage + yEllipsePx;

    const anchorBottom = stageRect.height - yStage;
    it.style.setProperty("--anchorBottom", `${anchorBottom}px`);
  });
}

function updateTimelineByPinnedScroll() {
  if (!timelineSectionEl || !timelineEl || !ellipseEl || tItems.length === 0) return;

  const p = getPinnedProgress(timelineSectionEl);
  if (p < 0) return;

  timelineEl.classList.add("is-on");

  const eP = clamp01(p / 0.22);
  ellipseEl.style.strokeDashoffset = String(3000 * (1 - eP));

  const itemBlock = 0.17;
  const start0 = 0.26;

  tItems.forEach((it, idx) => {
    const start = start0 + idx * itemBlock;
    const t = clamp01((p - start) / itemBlock);

    const linePhase = 0.65;
    const lineProg = clamp01(t / linePhase);
    const textProg = clamp01((t - linePhase) / (1 - linePhase));

    it.style.setProperty("--lineProg", String(lineProg));
    it.style.setProperty("--labelOpacity", String(textProg));
  });
}

// =====================================================
// PERIODS (accordion)
// =====================================================
function setupPeriods() {
  const items = Array.from(document.querySelectorAll(".js-period"));
  if (items.length === 0) return;

  const toggle = (el) => {
    const isOpen = el.classList.contains("is-open");
    items.forEach((i) => i.classList.remove("is-open"));
    if (!isOpen) el.classList.add("is-open");
  };

  items.forEach((el) => {
    const bar = el.querySelector(".period__bar");
    if (bar) {
      bar.style.cursor = "pointer";
      bar.addEventListener("click", () => toggle(el));
    }
  });
}

// =====================================================
// p5 SETUP
// =====================================================
function setup() {
  document.body.classList.remove("is-light");
  document.body.classList.remove("is-scrolled");
  enteredLight = false;

  loaderEl = document.getElementById("loader");
  loaderTextEl = document.getElementById("loaderText");

  micGateEl = document.getElementById("micGate");
  micEnableBtnEl = document.getElementById("micEnableBtn");
  micSkipBtnEl = document.getElementById("micSkipBtn");

  theoryCurtainEl = document.getElementById("theoryCurtain");
  if (theoryCurtainEl) theoryCurtainEl.style.transform = "translateY(100%)";

  silenceQ1El = document.getElementById("silenceQuote1");
  silenceQ2El = document.getElementById("silenceQuote2");
  waterQuoteEl = document.getElementById("waterQuote");

  vibeIntroEl = document.getElementById("vibeIntro");
  vibeCaptionEl = document.getElementById("vibeCaption");

  if (vibeCaptionEl) {
    vibeCaptionEl.textContent = "SOUNDS BECAME SIGNALS - VIBRATIONS I COULD READ WITH MY SKIN.";
  }

  if (micEnableBtnEl) {
    micEnableBtnEl.addEventListener("click", async () => {
      await enableMic();
      closeMicGate();
    });
  }
  if (micSkipBtnEl) {
    micSkipBtnEl.addEventListener("click", () => closeMicGate());
  }

  // =====================================================
  // FIX: Auto-skip intro overlays (loader + mic gate)
  // (equivalent to "CONTINUE WITHOUT" + hide loader)
  // =====================================================
  closeMicGate();
  hideLoader();

  createCanvas(windowWidth, windowHeight).parent("sketchWrap");
  pixelDensity(1);
  noStroke();

  setupTimeline();
  setupPeriods();
  setupScroll();
  loadBustImage();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  computeStoryAnchors();
  if (img) buildBustDots();
  buildChaosField();
  buildWaterDotsField();
  buildCymaticsDots();
  computeTimelineAnchors();
}

// =====================================================
// BUST DOTS (BUILD)
// =====================================================
function buildBustDots() {
  if (!img) return;

  bustDots = [];
  const temp = img.get();

  const maxSize = 650;
  if (temp.width > temp.height && temp.width > maxSize) temp.resize(maxSize, 0);
  else if (temp.height >= temp.width && temp.height > maxSize) temp.resize(0, maxSize);

  temp.loadPixels();

  const maxW = width * 0.92;
  const maxH = height * 0.92;

  let scaleFactor = Math.min(maxW / temp.width, maxH / temp.height);
  scaleFactor *= IMAGE_AREA_SCALE;

  const dispW = temp.width * scaleFactor;
  const dispH = temp.height * scaleFactor;

  const targetCx = width * TARGET_CENTER_X;
  const targetCy = height * TARGET_CENTER_Y;

  const offsetX = targetCx - dispW / 2;
  const offsetY = targetCy - dispH / 2;

  imgCenterX = offsetX + dispW / 2;
  imgCenterY = offsetY + dispH / 2;
  maxDistFromCenter = 0;

  const initialSpread = Math.min(width, height) * 0.34;
  const dissolveSpread = Math.max(width, height) * 0.95;

  for (let y = 0; y < temp.height; y += cellSize) {
    for (let x = 0; x < temp.width; x += cellSize) {
      const idx = 4 * (y * temp.width + x);
      const r = temp.pixels[idx];
      const g = temp.pixels[idx + 1];
      const b = temp.pixels[idx + 2];
      const a = temp.pixels[idx + 3];
      if (a < 10) continue;

      const bright = (r + g + b) / 3;
      const strength = 1 - bright / 255.0;
      if (strength < 0.02) continue;

      const bx = offsetX + x * scaleFactor;
      const by = offsetY + y * scaleFactor;
      const size = map(strength, 0, 1, 1.2, cellSize * 1.15);

      const a1 = random(TWO_PI);
      const ix = bx + cos(a1) * initialSpread;
      const iy = by + sin(a1) * initialSpread;

      const a2 = random(TWO_PI);
      const dx = bx + cos(a2) * dissolveSpread * (0.8 + random(0.5));
      const dy = by + sin(a2) * dissolveSpread * (0.8 + random(0.5));

      const distToCenter = dist(bx, by, imgCenterX, imgCenterY);
      if (distToCenter > maxDistFromCenter) maxDistFromCenter = distToCenter;

      bustDots.push({
        bx,
        by,
        ix,
        iy,
        dx,
        dy,
        cx: ix,
        cy: iy,
        size,
        state: "scattered",
        jitterSeed: random(1000),
        distToCenter,
      });
    }
  }
}

// =====================================================
// BUST DOTS (DRAW)
// =====================================================
function drawBust() {
  if (!img || bustDots.length === 0) return;

  const dotCol = 245;
  const hovering = mouseX >= 0 && mouseX <= width && mouseY >= 0 && mouseY <= height;
  const allowHoverAssemble = dissolveProgress === 0;
  const radius = Math.min(width, height) * 0.3;

  rectMode(CENTER);

  for (let d of bustDots) {
    let targetX = d.ix;
    let targetY = d.iy;

    if (d.state === "scattered") {
      const amp = 2.2;
      const tt = frameCount * 0.03 + d.jitterSeed;
      targetX = d.ix + sin(tt) * amp;
      targetY = d.iy + cos(tt * 1.2) * amp;
    }

    if (allowHoverAssemble && hovering) {
      const distToMouse = dist(mouseX, mouseY, d.bx, d.by);
      if (distToMouse < radius) {
        const f = 1 - distToMouse / radius;
        targetX = lerp(d.ix, d.bx, f);
        targetY = lerp(d.iy, d.by, f);
        if (f > 0.8) d.state = "assembled";
        else if (d.state !== "assembled") d.state = "assembling";
      }
    }

    if (d.state === "assembled" && dissolveProgress === 0) {
      const amp = 1.5;
      const tt = frameCount * 0.05 + d.jitterSeed;
      targetX = d.bx + sin(tt) * amp;
      targetY = d.by + cos(tt * 1.3) * amp;
    }

    let alpha = 255;

    // dissolve
    if (dissolveProgress > 0) {
      const edgeFactor = d.distToCenter / maxDistFromCenter;
      const start = (1 - edgeFactor) * 0.55;
      const local = (dissolveProgress - start) / (1 - start);
      const tLocal = constrain(local, 0, 1);

      targetX = lerp(d.bx, d.dx, tLocal);
      targetY = lerp(d.by, d.dy, tLocal);

      alpha = 255 * (1 - tLocal);
      const sizeScale = 0.12 + 0.88 * (1 - tLocal);
      const finalSize = d.size * sizeScale;

      d.cx = lerp(d.cx, targetX, 0.03);
      d.cy = lerp(d.cy, targetY, 0.03);

      if (alpha > 0.8) {
        fill(dotCol, alpha);
        rect(d.cx, d.cy, finalSize, finalSize);
      }
      continue;
    }

    const speed = d.state === "assembled" || d.state === "assembling" ? 0.28 : 0.03;
    d.cx = lerp(d.cx, targetX, speed);
    d.cy = lerp(d.cy, targetY, speed);

    fill(dotCol, alpha);
    rect(d.cx, d.cy, d.size, d.size);
  }
}

// =====================================================
// CHAOS FIELD (PIXEL OVERLAY) — BUILD + DRAW (FULL SCREEN + MORE VISIBLE)
// =====================================================
function buildChaosField() {
  chaosPts = [];
  chaosGrid = Math.max(8, Math.min(14, Math.floor(Math.min(width, height) / 90)));

  for (let y = 0; y < height; y += chaosGrid) {
    for (let x = 0; x < width; x += chaosGrid) {
      chaosPts.push({
        x,
        y,
        seed: random(1000),
      });
    }
  }
}

function drawChaosPixels(strength) {
  if (chaosPts.length === 0 || strength <= 0.001) return;

  rectMode(CORNER);
  noStroke();

  const baseDark = 18 - 6 * strength; // 18..12
  const tt = frameCount * (0.018 + 0.06 * strength);

  for (let i = 0; i < chaosPts.length; i++) {
    const p = chaosPts[i];

    const density = 0.18 + 0.62 * strength;

    const n = noise(p.seed * 0.05, tt);
    const pulse =
      (0.45 + 0.55 * Math.sin(p.seed * 0.8 + frameCount * 0.06)) * 0.6 + n * 0.4;

    const prob = density * (0.40 + 0.60 * pulse);
    if (random() > prob) continue;

    const a = 40 + 190 * strength * (0.55 + 0.45 * pulse);

    fill(baseDark, a);
    rect(p.x, p.y, chaosGrid, chaosGrid);
  }
}

function getGlobalChaosOverlayStrength() {
  if (document.body.classList.contains("is-light")) return 0;

  const y = window.scrollY || 0;

  const base = 0.55;
  const boost = getChaosStrength() * 0.55;

  const fadeOutStart = THEORY_START_PX - window.innerHeight * 0.75;
  const fadeOutEnd = THEORY_START_PX - window.innerHeight * 0.10;
  const fade = 1 - easeSoft(remap01(y, fadeOutStart, fadeOutEnd));

  return clamp01((base + boost) * fade);
}

// =====================================================
// WATER FIELD (BUILD + INPUT + DRAW)
// =====================================================
function buildWaterDotsField() {
  waterDots = [];
  const centerX = width / 2;
  const centerY = height / 2;
  const waterRadius = Math.min(width, height) * 1.5;

  for (let y = 0; y < height; y += gridStep) {
    for (let x = 0; x < width; x += gridStep) {
      const d = dist(x, y, centerX, centerY);
      if (d > waterRadius) continue;
      waterDots.push({
        bx: x,
        by: y,
        cx: x,
        cy: y,
        size: random(gridStep * 0.4, gridStep * 0.9),
      });
    }
  }
}

function isWaterPhaseActive() {
  const y = window.scrollY || 0;
  return y >= WATER_START_PX && y < VIBE_START_PX;
}

function mouseMoved() {
  if (!isWaterPhaseActive()) return;
  const strength = getWaterEffectStrength();
  if (strength < 0.12) return;

  const now = millis();
  ripples.push({ x: mouseX, y: mouseY, born: now });
  if (ripples.length > 20) ripples.shift();

  const speed = dist(mouseX, mouseY, pmouseX, pmouseY);
  const count = Math.floor(map(speed, 0, 40, 1, 6, true));

  let dirX = mouseX - pmouseX;
  let dirY = mouseY - pmouseY;
  const len = Math.sqrt(dirX * dirX + dirY * dirY) || 1;
  dirX /= len;
  dirY /= len;

  for (let i = 0; i < count; i++) {
    const baseV = random(1.0, 3.0);
    trailParticles.push({
      x: mouseX + random(-6, 6),
      y: mouseY + random(-6, 6),
      vx: dirX * baseV + random(-0.3, 0.3),
      vy: dirY * baseV + random(-0.3, 0.3),
      life: 0,
      maxLife: random(30, 70),
      size: random(2, 4),
    });
  }

  if (trailParticles.length > 250) {
    trailParticles.splice(0, trailParticles.length - 250);
  }
}

function drawRippleDots(strength) {
  if (waterDots.length === 0 || ripples.length === 0) return;

  const now = millis();
  const maxRippleAge = 1500;
  ripples = ripples.filter((r) => now - r.born < maxRippleAge);

  rectMode(CENTER);

  for (let d of waterDots) {
    let ox = 0,
      oy = 0,
      s = 0;

    for (let r of ripples) {
      const age = now - r.born;
      const ageNorm = age / maxRippleAge;

      const distToCenter = dist(d.bx, d.by, r.x, r.y);
      const maxRadius = Math.min(width, height) * 0.45;
      if (distToCenter > maxRadius) continue;

      const radial = 1 - distToCenter / maxRadius;
      const envelope = 1 - ageNorm;

      const phase = distToCenter * 0.045 - age * 0.025;
      const wave = sin(phase) * radial * envelope;

      let dx = d.bx - r.x;
      let dy = d.by - r.y;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      dx /= len;
      dy /= len;

      const amp = 22;
      ox += dx * wave * amp;
      oy += dy * wave * amp;

      s = Math.max(s, Math.abs(wave) * envelope);
    }

    const minT = 0.15;
    if (s < minT) continue;

    d.cx = lerp(d.cx, d.bx + ox, 0.3);
    d.cy = lerp(d.cy, d.by + oy, 0.3);

    const alphaBase = map(s, minT, 1, 80, 255, true);
    const alpha = alphaBase * strength;
    if (alpha < 2) continue;

    const sizeScale = map(s, minT, 1, 0.6, 1.4, true);
    const finalSize = d.size * sizeScale;

    fill(255, alpha);
    rect(d.cx, d.cy, finalSize, finalSize);
  }
}

function drawTrailParticles(strength) {
  rectMode(CENTER);

  for (let i = trailParticles.length - 1; i >= 0; i--) {
    const p = trailParticles[i];
    p.life++;
    const lifeNorm = p.life / p.maxLife;
    if (lifeNorm >= 1) {
      trailParticles.splice(i, 1);
      continue;
    }

    p.x += p.vx;
    p.y += p.vy;

    const jiggle = (1 - lifeNorm) * 0.7;
    p.x += random(-jiggle, jiggle);
    p.y += random(-jiggle, jiggle);

    const alpha = 255 * (1 - lifeNorm) * strength;
    if (alpha < 2) {
      if (strength < 0.2) trailParticles.splice(i, 1);
      continue;
    }

    const bright = 210 + 45 * (1 - lifeNorm);
    fill(bright, bright, bright, alpha);
    rect(p.x, p.y, p.size, p.size);
  }
}

// =====================================================
// CYMATICS (MODE + DRAW) — MORE VISIBLE + MORE REACTIVE + MORE WHITE DOTS
// =====================================================
function buildCymaticsDots() {
  cymDots = [];

  const plateR = Math.min(width, height) * 0.38;
  const cx = width * 0.52;
  const cy = height * 0.52;

  // ↑ a bit more dots overall
  const count = Math.floor(Math.min(19000, Math.max(11000, (width * height) / 44)));

  const scatter = Math.max(width, height) * 1.08;

  for (let i = 0; i < count; i++) {
    const ang = random(TWO_PI);
    const rad = plateR * Math.sqrt(random());
    const bx = cx + Math.cos(ang) * rad + random(-4, 4);
    const by = cy + Math.sin(ang) * rad + random(-4, 4);

    const a2 = random(TWO_PI);
    const dx = bx + Math.cos(a2) * scatter * (0.55 + random(0.55));
    const dy = by + Math.sin(a2) * scatter * (0.55 + random(0.55));

    cymDots.push({
      bx,
      by,
      cx: bx,
      cy: by,
      dx,
      dy,
      size: random(1.0, 3.2), // ↑ slightly bigger range
      seed: random(10000),
    });
  }
}

function cymFieldPx(x, y, n, m, k, phase) {
  const cx = width * 0.52;
  const cy = height * 0.52;

  const dx = x - cx;
  const dy = y - cy;

  const r = Math.sqrt(dx * dx + dy * dy) / (Math.min(width, height) * 0.36);
  const a = Math.atan2(dy, dx);

  const v1 = Math.sin(n * a + phase) * 0.95;
  const v2 = Math.cos(m * a - phase * 0.6) * 0.8;
  const v3 = Math.sin((n + m) * a * 0.5 + phase * 0.22) * 0.38;

  const vr1 = Math.cos(k * 7.1 * r + phase * 0.4);
  const vr2 = Math.cos(k * 3.6 * r - phase * 0.18) * 0.48;

  return (v1 + v2 + v3) * vr1 + vr2;
}

function pickModeFromSpectrum(spec, amp) {
  const c = spec.centroid;

  const base =
    c < 0.18 ? 2 : c < 0.32 ? 3 : c < 0.48 ? 4 : c < 0.62 ? 5 : c < 0.78 ? 6 : 7;

  // ↑ more jumpy when louder
  const loudBoost = amp > 0.55 ? 3 : amp > 0.28 ? 2 : amp > 0.12 ? 1 : 0;

  const n = base + (spec.bass > 0.18 ? 1 : 0) + loudBoost;
  const m = base + 1 + (spec.treble > 0.14 ? 2 : 0) + loudBoost;

  // ↑ stronger k modulation from amp so it "vibrates" more
  const k = 0.92 + spec.bass * 1.05 + amp * 1.10;

  return {
    n: Math.max(2, Math.min(11, n)),
    m: Math.max(3, Math.min(14, m)),
    k: Math.max(0.9, Math.min(2.9, k)),
  };
}

function updateCymaticsMode() {
  const amp = getMicAmp();

  // ↑ faster tracking, less lag
  smoothMic = lerp(smoothMic, amp, 0.45);

  const spec = micEnabled
    ? getSpectralEnergy()
    : { centroid: 0.26, bass: 0.12, mid: 0.1, treble: 0.08 };

  const holdMin = 6;
  const holdMax = 52;
  const hold = Math.floor(lerp(holdMax, holdMin, smoothMic));

  if (modeHold <= 0) {
    modeA = { ...modeB };
    modeB = pickModeFromSpectrum(spec, smoothMic);
    modeBlend = 0;
    modeHold = hold;
  } else {
    modeHold--;
    modeBlend = clamp01(modeBlend + 0.034 + smoothMic * 0.11);
  }

  if (modeBlend >= 1) modeBlend = 1;
}

function drawCymaticsDots() {
  if (!vibeSectionEl || !cymBuilt || cymDots.length === 0) return;

  const p = getPinnedProgress(vibeSectionEl);
  if (p < 0) return;

  const on = easeSoft(remap01(p, 0.36, 0.46));
  if (on <= 0.001) return;

  const dissolveStart = 0.935;
  const dissolveEnd = 0.995;
  const dP = easeSoft(remap01(p, dissolveStart, dissolveEnd));

  const curtainFade = easeSoft(remap01(p, 0.90, 0.975));
  const globalAlpha = (1 - curtainFade) * (1 - dP) * on;
  if (globalAlpha <= 0.001) return;

  updateCymaticsMode();

  const n = Math.round(lerp(modeA.n, modeB.n, modeBlend));
  const m = Math.round(lerp(modeA.m, modeB.m, modeBlend));
  const k = lerp(modeA.k, modeB.k, modeBlend);

  // ↑ stronger phase speed when mic is active
  const phase = frameCount * (0.011 + smoothMic * 0.22);

  const plateR = Math.min(width, height) * 0.38;
  const cx = width * 0.52;
  const cy = height * 0.52;

  // ↑ more motion / vibration
  const stepBase = 0.65 + smoothMic * 10.5;
  const jitter = 0.45 + smoothMic * 5.4;
  const sharp = 1.35 + smoothMic * 10.5;
  const keepProb = 0.11 + smoothMic * 0.22;

  // ↑ more overall shake
  const sh = smoothMic * 16.0;
  const sx = (noise(frameCount * 0.06) - 0.5) * sh;
  const sy = (noise(999 + frameCount * 0.06) - 0.5) * sh;

  rectMode(CENTER);
  noStroke();

  // extra white speckles (subtle but adds "more white dots")
  const sparkleN = Math.floor(8 + smoothMic * 46);
  for (let i = 0; i < sparkleN; i++) {
    const ang = random(TWO_PI);
    const rad = plateR * Math.sqrt(random());
    const x = cx + Math.cos(ang) * rad + sx * 0.25;
    const y = cy + Math.sin(ang) * rad + sy * 0.25;
    const a = (18 + 110 * smoothMic) * globalAlpha;
    if (a > 2) {
      fill(255, a);
      rect(x, y, 1.6 + random(1.6), 1.6 + random(1.6));
    }
  }

  for (let i = 0; i < cymDots.length; i++) {
    const d = cymDots[i];

    if (dP < 0.985) {
      const ang = noise(d.seed * 0.001, frameCount * 0.01) * TWO_PI * 2.0;
      const ax = Math.cos(ang) * (stepBase + random(-0.45, 0.45));
      const ay = Math.sin(ang) * (stepBase + random(-0.45, 0.45));

      const x0 = d.cx;
      const y0 = d.cy;

      const v0 = Math.abs(cymFieldPx(x0, y0, n, m, k, phase));
      const x1 = x0 + ax;
      const y1 = y0 + ay;
      const v1 = Math.abs(cymFieldPx(x1, y1, n, m, k, phase));

      if (v1 < v0 || random() < keepProb) {
        d.cx = lerp(d.cx, x1, 0.90);
        d.cy = lerp(d.cy, y1, 0.90);
      } else {
        d.cx = lerp(d.cx, x0 + ax * 0.22, 0.40);
        d.cy = lerp(d.cy, y0 + ay * 0.22, 0.40);
      }

      d.cx += (noise(d.seed * 0.01, frameCount * 0.085) - 0.5) * jitter;
      d.cy += (noise(d.seed * 0.01 + 50, frameCount * 0.085) - 0.5) * jitter;

      const ddx = d.cx - cx;
      const ddy = d.cy - cy;
      const rr = Math.sqrt(ddx * ddx + ddy * ddy);
      if (rr > plateR) {
        const s = plateR / Math.max(1, rr);
        d.cx = cx + ddx * s;
        d.cy = cy + ddy * s;
      }
    }

    const drawX = lerp(d.cx, d.dx, dP) + sx;
    const drawY = lerp(d.cy, d.dy, dP) + sy;

    const f = Math.abs(cymFieldPx(d.cx, d.cy, n, m, k, phase));
    const closeness = Math.exp(-f * sharp);

    // ↓ a bit easier to pass so more dots show up
    if (closeness < 0.055) continue;

    // ↑ brighter / more visible
    const a = (26 + 255 * Math.pow(closeness, 2.0)) * globalAlpha * (0.90 + smoothMic * 0.55);
    if (a < 2) continue;

    fill(255, a);
    rect(drawX, drawY, d.size, d.size);
  }
}

// =====================================================
// DRAW ROUTING
// =====================================================
function draw() {
  background(21, 21, 21);
  if (!isReady) return;

  const y = window.scrollY || 0;

  // reset water trails when leaving water
  const inWater = y >= WATER_START_PX && y < VIBE_START_PX;
  if (wasInWater && !inWater) {
    ripples = [];
    trailParticles = [];
  }
  wasInWater = inWater;

  // 1) global pixel overlay on dark sections (ambient)
  const chaosOverlay = getGlobalChaosOverlayStrength();
  if (chaosOverlay > 0.01) {
    drawChaosPixels(chaosOverlay);
  }

  // 2) bust phase
  if (y < SILENCE_START_PX) {
    drawBust();
    return;
  }

  // 3) silence + chaos phase are UI-only
  if (y < WATER_START_PX) return;

  // 4) water
  if (y < VIBE_START_PX) {
    const strength = getWaterEffectStrength();
    if (strength > 0.01) {
      drawRippleDots(strength);
      drawTrailParticles(strength);

      if (strength < 0.25) {
        ripples = ripples.slice(-8);
        trailParticles = trailParticles.slice(-120);
      }
    }
    return;
  }

  // 5) vibe (cymatics)
  if (y < THEORY_START_PX) {
    drawCymaticsDots();
    return;
  }

  // 6) white sections: do not draw
  return;
}
