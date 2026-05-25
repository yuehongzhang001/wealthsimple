const analyzeButton = document.getElementById("analyzeButton");
const copyButton = document.getElementById("copyButton");
const filterButton = document.getElementById("filterButton");
const includeQuantityToggle = document.getElementById("includeQuantityToggle");
const symbolInput = document.getElementById("symbolInput");
const statusText = document.getElementById("statusText");
const results = document.getElementById("results");
const resultTemplate = document.getElementById("resultTemplate");
const summaryCard = document.getElementById("summaryCard");
const symbolCount = document.getElementById("symbolCount");
const tradeCount = document.getElementById("tradeCount");
const logSection = document.getElementById("logSection");
const logOutput = document.getElementById("logOutput");
const logMeta = document.getElementById("logMeta");
const POPUP_STATE_KEY = "wealthsimplePopupState";

let latestPayload = null;

function readStoredState() {
  try {
    const raw = window.localStorage.getItem(POPUP_STATE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (_error) {
    return {};
  }
}

function savePopupState(partialState) {
  const nextState = {
    ...readStoredState(),
    ...partialState
  };

  window.localStorage.setItem(POPUP_STATE_KEY, JSON.stringify(nextState));
}

function loadPopupState() {
  return readStoredState();
}

function formatMoney(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "N/A";
  }

  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2
  }).format(value);
}

function setStatus(message) {
  statusText.textContent = message;
  savePopupState({ statusText: message });
}

function clearResults(resetStoredPayload = true) {
  latestPayload = null;
  results.innerHTML = "";
  logOutput.value = "";
  logMeta.textContent = "";
  results.classList.add("hidden");
  summaryCard.classList.add("hidden");
  logSection.classList.add("hidden");
  copyButton.classList.add("hidden");

  if (resetStoredPayload) {
    savePopupState({
      latestPayload: null
    });
  }
}

function applyHoldingData(activityPayload, holdingsPayload) {
  const holdingsBySymbol = new Map(
    (holdingsPayload?.holdings || []).map((holding) => [holding.symbol, holding])
  );

  const mergedSymbols = activityPayload.symbols.map((item) => {
    const holding = holdingsBySymbol.get(item.symbol) || null;
    const currentHoldingValue = holding?.totalValue ?? 0;
    const currentHoldingQuantity = holding?.quantity ?? null;

    return {
      ...item,
      currentHoldingValue,
      currentHoldingQuantity,
      holdingReturn: holding?.returnAmount ?? null,
      holdingReturnPercent: holding?.returnPercent ?? null,
      historicalProfit: item.netCashFlow + currentHoldingValue
    };
  });

  return {
    ...activityPayload,
    symbols: mergedSymbols,
    holdings: holdingsPayload?.holdings || [],
    holdingsLogs: holdingsPayload?.logs || []
  };
}

function buildCopyPayload(payload) {
  const summaryLines = payload.symbols.map((item) =>
    [
      item.symbol,
      `交易数=${item.tradeCount}`,
      `历史利润=${item.historicalProfit ?? "N/A"}`,
      `当前持仓=${item.currentHoldingValue ?? "N/A"}`,
      `当前持仓股数=${item.currentHoldingQuantity ?? "N/A"}`,
      `累计买入额=${item.buyAmount}`,
      `累计卖出额=${item.sellAmount}`,
      `净现金流=${item.netCashFlow}`,
      `买入股数=${item.buyQuantity ?? ""}`,
      `卖出股数=${item.sellQuantity ?? ""}`,
      `净股数=${item.netQuantity ?? "N/A"}`,
      `数量覆盖率=${item.quantityCoverage ?? "N/A"}`
    ].join("\t")
  );

  return [
    `页面: ${payload.pageUrl}`,
    `生成时间: ${payload.generatedAt}`,
    `交易数: ${payload.parsedTradeCount}`,
    `股票数: ${payload.symbols.length}`,
    "",
    "[汇总]",
    ...summaryLines,
    "",
    "[Activity 日志]",
    ...(payload.logs || []),
    "",
    "[Holdings 日志]",
    ...(payload.holdingsLogs || []),
    "",
    "[持仓]",
    JSON.stringify(payload.holdings || [], null, 2),
    "",
    "[原始交易]",
    JSON.stringify(payload.trades || [], null, 2)
  ].join("\n");
}

function renderResults(payload) {
  clearResults(false);
  latestPayload = payload;

  symbolCount.textContent = String(payload.symbols.length);
  tradeCount.textContent = String(payload.parsedTradeCount);
  summaryCard.classList.remove("hidden");

  for (const item of payload.symbols) {
    const node = resultTemplate.content.firstElementChild.cloneNode(true);
    node.querySelector(".symbol").textContent = item.symbol;
    node.querySelector(".trade-count").textContent = `${item.tradeCount} 笔交易`;

    const historicalProfitNode = node.querySelector(".historical-profit");
    historicalProfitNode.textContent = formatMoney(item.historicalProfit);
    historicalProfitNode.classList.add(item.historicalProfit >= 0 ? "positive" : "negative");

    const holdingValueNode = node.querySelector(".holding-value");
    holdingValueNode.textContent = formatMoney(item.currentHoldingValue);
    holdingValueNode.classList.add(item.currentHoldingValue >= 0 ? "positive" : "negative");

    node.querySelector(".buy-amount").textContent = formatMoney(item.buyAmount);
    node.querySelector(".sell-amount").textContent = formatMoney(item.sellAmount);
    node.querySelector(".note").textContent =
      item.netQuantity === null
        ? `历史利润按 当前持仓 + 累计卖出额 - 累计买入额 估算。当前持仓股数 ${item.currentHoldingQuantity ?? "N/A"}，数量覆盖率 ${item.quantityCoverage}。`
        : `历史利润按 当前持仓 + 累计卖出额 - 累计买入额 估算。当前持仓股数 ${item.currentHoldingQuantity ?? "N/A"}，活动净股数 ${item.netQuantity}。`;

    results.appendChild(node);
  }

  logOutput.value = buildCopyPayload(payload);
  logMeta.textContent =
    `${(payload.logs || []).length} 条 Activity 日志，${(payload.holdingsLogs || []).length} 条 Holdings 日志`;

  results.classList.remove("hidden");
  logSection.classList.remove("hidden");
  copyButton.classList.remove("hidden");
  savePopupState({ latestPayload: payload });
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] ?? null;
}

async function waitForTabComplete(tabId) {
  const existing = await chrome.tabs.get(tabId);
  if (existing.status === "complete") {
    return;
  }

  await new Promise((resolve) => {
    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };

    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function analyzeActivityTab() {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    throw new Error("找不到当前标签页。");
  }

  if (!tab.url.startsWith("https://my.wealthsimple.com/app/activity")) {
    throw new Error("请先打开 Wealthsimple 的 Activity 页面。");
  }

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: "WS_ANALYZE_ACTIVITY",
    options: {
      includeQuantity: includeQuantityToggle.checked
    }
  });

  if (!response?.ok) {
    throw new Error(response?.error || "Activity 解析失败。");
  }

  return response.result;
}

async function applyActivityFilters() {
  const symbol = symbolInput.value.trim().toUpperCase();
  if (!symbol) {
    throw new Error("请先输入股票代码。");
  }

  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    throw new Error("找不到当前标签页。");
  }

  if (!tab.url.startsWith("https://my.wealthsimple.com/app/activity")) {
    throw new Error("请先打开 Wealthsimple 的 Activity 页面。");
  }

  const response = await chrome.tabs.sendMessage(tab.id, {
    type: "WS_APPLY_ACTIVITY_FILTERS",
    options: {
      symbol
    }
  });

  if (!response?.ok) {
    throw new Error(response?.error || "筛选失败。");
  }

  return response.result;
}

async function analyzeHoldingsTab() {
  const holdingsTab = await chrome.tabs.create({
    url: "https://my.wealthsimple.com/app/holdings-dashboard",
    active: false
  });

  try {
    await waitForTabComplete(holdingsTab.id);
    const response = await chrome.tabs.sendMessage(holdingsTab.id, {
      type: "WS_ANALYZE_HOLDINGS"
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Holdings 解析失败。");
    }

    return response.result;
  } finally {
    if (holdingsTab.id) {
      await chrome.tabs.remove(holdingsTab.id).catch(() => {});
    }
  }
}

analyzeButton.addEventListener("click", async () => {
  analyzeButton.disabled = true;
  copyButton.disabled = true;
  includeQuantityToggle.disabled = true;
  clearResults();
  setStatus(
    includeQuantityToggle.checked
      ? "正在读取 Activity 和 Holdings，并逐条展开解析 share 数量，请稍等..."
      : "正在读取 Activity 和 Holdings，并生成金额汇总日志，请稍等..."
  );

  try {
    const activityResult = await analyzeActivityTab();
    const holdingsResult = await analyzeHoldingsTab();
    const mergedResult = applyHoldingData(activityResult, holdingsResult);
    renderResults(mergedResult);
    setStatus(`解析完成，已汇总 ${mergedResult.symbols.length} 只股票。你可以直接复制日志发给我。`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error));
  } finally {
    analyzeButton.disabled = false;
    copyButton.disabled = false;
    includeQuantityToggle.disabled = false;
  }
});

copyButton.addEventListener("click", async () => {
  if (!latestPayload) {
    return;
  }

  const text = buildCopyPayload(latestPayload);
  await navigator.clipboard.writeText(text);
  setStatus("结果和日志已复制到剪贴板。");
});

filterButton.addEventListener("click", async () => {
  filterButton.disabled = true;
  analyzeButton.disabled = true;
  includeQuantityToggle.disabled = true;

  try {
    setStatus("正在自动设置股票和 Completed 筛选，请稍等...");
    const result = await applyActivityFilters();
    setStatus(`筛选已完成：${result.symbol} + Completed。`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : String(error));
  } finally {
    filterButton.disabled = false;
    analyzeButton.disabled = false;
    includeQuantityToggle.disabled = false;
  }
});

symbolInput.addEventListener("input", () => {
  savePopupState({
    symbolInput: symbolInput.value
  });
});

includeQuantityToggle.addEventListener("change", () => {
  savePopupState({
    includeQuantity: includeQuantityToggle.checked
  });
});

function restorePopupState() {
  const state = loadPopupState();
  if (!state) {
    return;
  }

  if (typeof state.symbolInput === "string") {
    symbolInput.value = state.symbolInput;
  }

  if (typeof state.includeQuantity === "boolean") {
    includeQuantityToggle.checked = state.includeQuantity;
  }

  if (typeof state.statusText === "string" && state.statusText) {
    statusText.textContent = state.statusText;
  }

  if (state.latestPayload) {
    renderResults(state.latestPayload);
  }
}

restorePopupState();
