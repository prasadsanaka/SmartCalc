import { evaluateExpression, formatResult } from "./math-engine.js";
import {
  UNIT_CATALOG,
  applyBitwiseOp,
  calculateLoanSummary,
  convertUnit,
  formatBases,
  parseProgrammerValue,
} from "./modes.js";
import { GraphPlotter } from "./graph.js";

const STORAGE_KEYS = {
  history: "hybridcalc.history.v1",
  theme: "hybridcalc.theme.v1",
  angle: "hybridcalc.angle.v1",
  memory: "hybridcalc.memory.v1",
};

const state = {
  mode: "standard",
  angleMode: localStorage.getItem(STORAGE_KEYS.angle) || "DEG",
  secondFn: false,
  lastAnswer: 0,
  memory: Number(localStorage.getItem(STORAGE_KEYS.memory) || 0),
  history: loadHistory(),
  justEvaluated: false,
  deferredInstallPrompt: null,
};

function loadHistory() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.history);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory() {
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(state.history.slice(0, 60)));
}

// DOM refs
const expressionInput = document.getElementById("expressionInput");
const livePreview = document.getElementById("livePreview");
const angleToggleBtn = document.getElementById("angleToggleBtn");
const memoryIndicator = document.getElementById("memoryIndicator");
const memoryValueLabel = document.getElementById("memoryValueLabel");
const scientificPad = document.getElementById("scientificPad");
const secondFnBtn = document.getElementById("secondFnBtn");
const historyList = document.getElementById("historyList");
const historyPanel = document.getElementById("historyPanel");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeIcon = document.getElementById("themeIcon");
const installBtn = document.getElementById("installBtn");
const iosInstallDialog = document.getElementById("iosInstallDialog");
const iosInstallCloseBtn = document.getElementById("iosInstallCloseBtn");

// --- Theme & PWA ---
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  localStorage.setItem(STORAGE_KEYS.theme, theme);
}

applyTheme(localStorage.getItem(STORAGE_KEYS.theme) || "dark");

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {
      // Service worker registration is optional in non-HTTPS/non-localhost environments
    });
  });
}

const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

if (isIos && !isStandalone) {
  installBtn.classList.remove("hidden");
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  state.deferredInstallPrompt = e;
  installBtn.classList.remove("hidden");
});

installBtn.addEventListener("click", async () => {
  if (state.deferredInstallPrompt) {
    state.deferredInstallPrompt.prompt();
    await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    installBtn.classList.add("hidden");
  } else if (typeof iosInstallDialog.showModal === "function") {
    iosInstallDialog.showModal();
  }
});

iosInstallCloseBtn.addEventListener("click", () => iosInstallDialog.close());

window.addEventListener("appinstalled", () => {
  installBtn.classList.add("hidden");
});

// --- Mode Switching ---
const modeTabs = document.querySelectorAll(".mode-tab");
const calcView = document.getElementById("calcView");
const graphingView = document.getElementById("graphingView");
const programmerView = document.getElementById("programmerView");
const converterView = document.getElementById("converterView");

let plotter = null;

function setMode(mode) {
  state.mode = mode;
  modeTabs.forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  [calcView, graphingView, programmerView, converterView].forEach((v) =>
    v.classList.remove("active")
  );

  if (mode === "standard" || mode === "scientific") {
    calcView.classList.add("active");
    scientificPad.classList.toggle("hidden", mode !== "scientific");
    expressionInput.focus();
  } else if (mode === "graphing") {
    graphingView.classList.add("active");
    plotGraphCurves();
  } else if (mode === "programmer") {
    programmerView.classList.add("active");
    updateProgrammerView();
  } else if (mode === "converter") {
    converterView.classList.add("active");
    updateUnitConversion();
    updateEMI();
  }
}

modeTabs.forEach((tab) => {
  tab.addEventListener("click", () => setMode(tab.dataset.mode));
});

// --- Calculator Logic ---
function updateMemoryUI() {
  if (state.memory !== 0) {
    memoryIndicator.classList.remove("hidden");
    memoryValueLabel.textContent = formatResult(state.memory);
  } else {
    memoryIndicator.classList.add("hidden");
  }
  localStorage.setItem(STORAGE_KEYS.memory, String(state.memory));
}

function updateAngleUI() {
  angleToggleBtn.textContent = state.angleMode;
  localStorage.setItem(STORAGE_KEYS.angle, state.angleMode);
}

angleToggleBtn.addEventListener("click", () => {
  state.angleMode = state.angleMode === "DEG" ? "RAD" : "DEG";
  updateAngleUI();
  updateLivePreview();
});

function updateLivePreview() {
  const expr = expressionInput.value.trim();
  livePreview.classList.remove("error");
  if (!expr) {
    livePreview.textContent = "";
    return;
  }
  try {
    const value = evaluateExpression(expr, {
      angleMode: state.angleMode,
      vars: { ans: state.lastAnswer },
    });
    livePreview.textContent = `= ${formatResult(value)}`;
  } catch {
    livePreview.textContent = "";
  }
}

function evaluateCurrent() {
  const expr = expressionInput.value.trim();
  if (!expr) return;

  try {
    const value = evaluateExpression(expr, {
      angleMode: state.angleMode,
      vars: { ans: state.lastAnswer },
    });
    const formatted = formatResult(value);
    state.lastAnswer = value;
    state.history.unshift({ expr, result: formatted, ts: Date.now() });
    if (state.history.length > 60) state.history.pop();
    saveHistory();
    renderHistory();

    expressionInput.value = formatted;
    livePreview.classList.remove("error");
    livePreview.textContent = `${expr} =`;
    state.justEvaluated = true;
  } catch (err) {
    livePreview.classList.add("error");
    livePreview.textContent = err.message || "Invalid expression";
  }
}

function insertAtCursor(text) {
  const start = expressionInput.selectionStart ?? expressionInput.value.length;
  const end = expressionInput.selectionEnd ?? expressionInput.value.length;

  // If user just hit '=' and starts typing a digit/function, start fresh; if operator, continue from result
  if (state.justEvaluated) {
    state.justEvaluated = false;
    if (!/^[+\-*/^!%)]/.test(text)) {
      expressionInput.value = text;
      expressionInput.setSelectionRange(text.length, text.length);
      updateLivePreview();
      return;
    }
  }

  const current = expressionInput.value;
  expressionInput.value = current.slice(0, start) + text + current.slice(end);
  const nextPos = start + text.length;
  expressionInput.setSelectionRange(nextPos, nextPos);
  updateLivePreview();
}

function toggleSecondFunctions() {
  state.secondFn = !state.secondFn;
  secondFnBtn.classList.toggle("active-toggle", state.secondFn);
  document.querySelectorAll(".key.trig").forEach((btn) => {
    const fnName = state.secondFn ? btn.dataset.alt : btn.dataset.fn;
    btn.textContent = state.secondFn ? `${btn.dataset.fn}⁻¹` : btn.dataset.fn;
    btn.dataset.activeFn = fnName;
  });
}

document.querySelectorAll(".key").forEach((btn) => {
  btn.addEventListener("click", () => {
    const { insert, action, fn } = btn.dataset;

    if (fn) {
      const activeFn = btn.dataset.activeFn || fn;
      insertAtCursor(`${activeFn}(`);
      expressionInput.focus();
      return;
    }

    if (insert !== undefined) {
      insertAtCursor(insert);
      expressionInput.focus();
      return;
    }

    if (action === "second") {
      toggleSecondFunctions();
    } else if (action === "clear") {
      expressionInput.value = "";
      livePreview.textContent = "";
      livePreview.classList.remove("error");
      state.justEvaluated = false;
    } else if (action === "backspace") {
      const start = expressionInput.selectionStart ?? expressionInput.value.length;
      const end = expressionInput.selectionEnd ?? expressionInput.value.length;
      if (start !== end) {
        expressionInput.value =
          expressionInput.value.slice(0, start) + expressionInput.value.slice(end);
        expressionInput.setSelectionRange(start, start);
      } else if (start > 0) {
        expressionInput.value =
          expressionInput.value.slice(0, start - 1) + expressionInput.value.slice(start);
        expressionInput.setSelectionRange(start - 1, start - 1);
      }
      state.justEvaluated = false;
      updateLivePreview();
    } else if (action === "negate") {
      const val = expressionInput.value.trim();
      if (!val) {
        insertAtCursor("-");
      } else if (val.startsWith("-(") && val.endsWith(")")) {
        expressionInput.value = val.slice(2, -1);
      } else if (val.startsWith("-") && !/[+\-*/^]/.test(val.slice(1))) {
        expressionInput.value = val.slice(1);
      } else {
        expressionInput.value = `-(${val})`;
      }
      updateLivePreview();
    } else if (action === "ans") {
      insertAtCursor("ans");
    } else if (action === "equals") {
      evaluateCurrent();
    }
    expressionInput.focus();
  });
});

expressionInput.addEventListener("input", () => {
  state.justEvaluated = false;
  updateLivePreview();
});

expressionInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    evaluateCurrent();
  } else if (e.key === "Escape") {
    e.preventDefault();
    expressionInput.value = "";
    livePreview.textContent = "";
    livePreview.classList.remove("error");
  }
});

// Memory buttons
document.querySelectorAll(".mem-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const op = btn.dataset.mem;
    const getCurrentNumber = () => {
      const expr = expressionInput.value.trim();
      if (!expr) return state.lastAnswer;
      return evaluateExpression(expr, {
        angleMode: state.angleMode,
        vars: { ans: state.lastAnswer },
      });
    };

    try {
      if (op === "MC") {
        state.memory = 0;
      } else if (op === "MR") {
        insertAtCursor(formatResult(state.memory));
      } else if (op === "MS") {
        state.memory = getCurrentNumber();
      } else if (op === "M+") {
        state.memory += getCurrentNumber();
      } else if (op === "M-") {
        state.memory -= getCurrentNumber();
      }
      updateMemoryUI();
    } catch (err) {
      livePreview.classList.add("error");
      livePreview.textContent = err.message;
    }
  });
});

// Copy Result
const copyResultBtn = document.getElementById("copyResultBtn");
copyResultBtn.addEventListener("click", async () => {
  const previewText = livePreview.textContent.replace(/^=\s*/, "");
  const toCopy = expressionInput.value.trim() || previewText;
  if (!toCopy) return;
  try {
    await navigator.clipboard.writeText(toCopy);
    copyResultBtn.textContent = "Copied!";
    setTimeout(() => {
      copyResultBtn.textContent = "Copy";
    }, 1200);
  } catch {
    copyResultBtn.textContent = "Unavailable";
  }
});

// --- History Tape ---
function renderHistory() {
  historyList.innerHTML = "";
  if (state.history.length === 0) {
    const empty = document.createElement("li");
    empty.className = "history-empty";
    empty.textContent = "No calculations yet.";
    historyList.appendChild(empty);
    return;
  }

  for (const item of state.history) {
    const li = document.createElement("li");
    li.className = "history-item";
    li.title = "Click to load expression";

    const exprDiv = document.createElement("div");
    exprDiv.className = "history-expr";
    exprDiv.textContent = item.expr;

    const resDiv = document.createElement("div");
    resDiv.className = "history-res";
    resDiv.textContent = `= ${item.result}`;

    li.appendChild(exprDiv);
    li.appendChild(resDiv);
    li.addEventListener("click", () => {
      if (state.mode !== "standard" && state.mode !== "scientific") {
        setMode("scientific");
      }
      expressionInput.value = item.expr;
      state.justEvaluated = false;
      updateLivePreview();
      historyPanel.classList.remove("open");
    });

    historyList.appendChild(li);
  }
}

document.getElementById("clearHistoryBtn").addEventListener("click", () => {
  state.history = [];
  saveHistory();
  renderHistory();
});

document.getElementById("historyToggleBtn").addEventListener("click", () => {
  historyPanel.classList.toggle("open");
});

// --- Graphing Mode ---
const graphFn1 = document.getElementById("graphFn1");
const graphFn2 = document.getElementById("graphFn2");

function ensurePlotter() {
  if (!plotter) {
    const canvas = document.getElementById("graphCanvas");
    const coords = document.getElementById("graphCoords");
    plotter = new GraphPlotter(canvas, coords);
  }
}

function plotGraphCurves() {
  ensurePlotter();
  plotter.setCurves([
    { expr: graphFn1.value, color: "#38bdf8" },
    { expr: graphFn2.value, color: "#f472b6" },
  ]);
}

document.getElementById("plotBtn").addEventListener("click", plotGraphCurves);
document.getElementById("zoomInBtn").addEventListener("click", () => {
  ensurePlotter();
  plotter.zoom(1.3);
});
document.getElementById("zoomOutBtn").addEventListener("click", () => {
  ensurePlotter();
  plotter.zoom(0.77);
});
document.getElementById("resetGraphBtn").addEventListener("click", () => {
  ensurePlotter();
  plotter.reset();
});
[graphFn1, graphFn2].forEach((input) => {
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") plotGraphCurves();
  });
});

// --- Programmer Mode ---
const progInput = document.getElementById("progInput");
const progBaseSelect = document.getElementById("progBaseSelect");
const progWordSelect = document.getElementById("progWordSelect");
const progError = document.getElementById("progError");
const hexOut = document.getElementById("hexOut");
const decOut = document.getElementById("decOut");
const octOut = document.getElementById("octOut");
const binOut = document.getElementById("binOut");
const bitwiseOperandB = document.getElementById("bitwiseOperandB");

function updateProgrammerView() {
  const base = Number(progBaseSelect.value);
  const wordBits = Number(progWordSelect.value);

  document.querySelectorAll(".base-card").forEach((card) => {
    card.classList.toggle("active", Number(card.dataset.selectBase) === base);
  });

  try {
    const unsignedVal = parseProgrammerValue(progInput.value, base, wordBits);
    const formatted = formatBases(unsignedVal, wordBits);
    hexOut.textContent = formatted.hex;
    decOut.textContent = formatted.dec;
    octOut.textContent = formatted.oct;
    binOut.textContent = formatted.bin;
    progError.classList.add("hidden");
    return unsignedVal;
  } catch (err) {
    progError.textContent = err.message;
    progError.classList.remove("hidden");
    return null;
  }
}

progInput.addEventListener("input", updateProgrammerView);
progBaseSelect.addEventListener("change", updateProgrammerView);
progWordSelect.addEventListener("change", updateProgrammerView);

document.querySelectorAll(".base-card").forEach((card) => {
  card.addEventListener("click", () => {
    const targetBase = Number(card.dataset.selectBase);
    const currentBase = Number(progBaseSelect.value);
    const wordBits = Number(progWordSelect.value);
    try {
      const unsignedVal = parseProgrammerValue(progInput.value, currentBase, wordBits);
      const formatted = formatBases(unsignedVal, wordBits);
      progBaseSelect.value = String(targetBase);
      if (targetBase === 16) progInput.value = formatted.hex;
      else if (targetBase === 10) progInput.value = formatted.dec;
      else if (targetBase === 8) progInput.value = formatted.oct;
      else progInput.value = unsignedVal.toString(2);
      updateProgrammerView();
    } catch {
      progBaseSelect.value = String(targetBase);
      updateProgrammerView();
    }
  });
});

document.querySelectorAll("[data-bitop]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const op = btn.dataset.bitop;
    const base = Number(progBaseSelect.value);
    const wordBits = Number(progWordSelect.value);
    const aVal = updateProgrammerView();
    if (aVal === null) return;

    try {
      const needsB = op === "AND" || op === "OR" || op === "XOR";
      const bVal = needsB ? parseProgrammerValue(bitwiseOperandB.value, base, wordBits) : 0;
      const resultUnsigned = applyBitwiseOp(aVal, op, bVal, wordBits);
      const formatted = formatBases(resultUnsigned, wordBits);

      if (base === 16) progInput.value = formatted.hex;
      else if (base === 10) progInput.value = formatted.dec;
      else if (base === 8) progInput.value = formatted.oct;
      else progInput.value = resultUnsigned.toString(2);

      updateProgrammerView();
    } catch (err) {
      progError.textContent = err.message;
      progError.classList.remove("hidden");
    }
  });
});

// --- Converter & EMI ---
const subtabs = document.querySelectorAll(".subtab");
const unitsSubView = document.getElementById("unitsSubView");
const emiSubView = document.getElementById("emiSubView");
const unitCategory = document.getElementById("unitCategory");
const unitFromSelect = document.getElementById("unitFromSelect");
const unitToSelect = document.getElementById("unitToSelect");
const unitFromInput = document.getElementById("unitFromInput");
const unitToOutput = document.getElementById("unitToOutput");

subtabs.forEach((btn) => {
  btn.addEventListener("click", () => {
    const sub = btn.dataset.submode;
    subtabs.forEach((t) => t.classList.toggle("active", t === btn));
    unitsSubView.classList.toggle("active", sub === "units");
    emiSubView.classList.toggle("active", sub === "emi");
  });
});

function populateUnitDropdowns() {
  const cat = UNIT_CATALOG[unitCategory.value];
  const entries = Object.entries(cat.units);
  unitFromSelect.innerHTML = "";
  unitToSelect.innerHTML = "";
  for (const [key, meta] of entries) {
    unitFromSelect.add(new Option(meta.label, key));
    unitToSelect.add(new Option(meta.label, key));
  }
  if (entries.length > 1) {
    unitToSelect.selectedIndex = 1;
  }
  updateUnitConversion();
}

function updateUnitConversion() {
  const res = convertUnit(
    unitCategory.value,
    unitFromInput.value,
    unitFromSelect.value,
    unitToSelect.value
  );
  unitToOutput.value = Number.isFinite(res) ? formatResult(res) : "";
}

unitCategory.addEventListener("change", populateUnitDropdowns);
unitFromSelect.addEventListener("change", updateUnitConversion);
unitToSelect.addEventListener("change", updateUnitConversion);
unitFromInput.addEventListener("input", updateUnitConversion);

document.getElementById("swapUnitsBtn").addEventListener("click", () => {
  const tmp = unitFromSelect.value;
  unitFromSelect.value = unitToSelect.value;
  unitToSelect.value = tmp;
  updateUnitConversion();
});

const emiPrincipal = document.getElementById("emiPrincipal");
const emiRate = document.getElementById("emiRate");
const emiTenure = document.getElementById("emiTenure");
const loanTenureUnit = document.getElementById("loanTenureUnit");
const compoundFrequency = document.getElementById("compoundFrequency");
const loanOptionButtons = document.querySelectorAll(".loan-option");
const emiPrimaryLabel = document.getElementById("emiPrimaryLabel");
const emiPrimaryCard = document.getElementById("emiPrimaryCard");
const simpleInterestCard = document.getElementById("simpleInterestCard");
const compoundInterestCard = document.getElementById("compoundInterestCard");
const emiMonthlyOut = document.getElementById("emiMonthlyOut");
const simpleInterestOut = document.getElementById("simpleInterestOut");
const compoundInterestOut = document.getElementById("compoundInterestOut");
const emiInterestOut = document.getElementById("emiInterestOut");
const emiTotalOut = document.getElementById("emiTotalOut");

let activeLoanType = "emi";

function formatMoney(n) {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function updateEMI() {
  const summary = calculateLoanSummary({
    loanType: activeLoanType,
    principal: emiPrincipal.value,
    annualRatePercent: emiRate.value,
    tenureValue: emiTenure.value,
    tenureUnit: loanTenureUnit.value,
    compoundsPerYear: Number(compoundFrequency.value),
  });

  emiPrimaryLabel.textContent = activeLoanType === "emi" ? "Monthly EMI" : "Monthly Payment";
  emiMonthlyOut.textContent = formatMoney(summary.monthlyPayment);
  simpleInterestOut.textContent = formatMoney(summary.simpleInterest);
  compoundInterestOut.textContent = formatMoney(summary.compoundInterest);
  emiInterestOut.textContent = formatMoney(summary.totalInterest);
  emiTotalOut.textContent = formatMoney(summary.totalPayment);

  emiPrimaryCard.classList.toggle("highlight", activeLoanType === "emi");
  simpleInterestCard.classList.toggle("highlight", activeLoanType === "simple");
  compoundInterestCard.classList.toggle("highlight", activeLoanType === "compound");
}

loanOptionButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    activeLoanType = btn.dataset.loanType;
    loanOptionButtons.forEach((b) => b.classList.toggle("active", b === btn));
    updateEMI();
  });
});

[emiPrincipal, emiRate, emiTenure].forEach((el) => el.addEventListener("input", updateEMI));
[loanTenureUnit, compoundFrequency].forEach((el) => el.addEventListener("change", updateEMI));

// Initialize UI
updateAngleUI();
updateMemoryUI();
renderHistory();
populateUnitDropdowns();
updateEMI();
