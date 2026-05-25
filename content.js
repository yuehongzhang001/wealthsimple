(function () {
  const MONEY_REGEX = /\$[\d,]+(?:\.\d+)?/g;
  const SHARE_COUNT_REGEX = /([\d,]+(?:\.\d+)?)\s+shares\b/i;
  const SHARE_PRICE_REGEX = /([\d,]+(?:\.\d+)?)\s+shares?\s+x\s+\$([\d,]+(?:\.\d+)?)\s+USD/i;

  function createLogger() {
    const logs = [];

    return {
      logs,
      push(message) {
        logs.push(`${new Date().toISOString()} ${message}`);
      }
    };
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function parseNumber(raw) {
    if (!raw) {
      return null;
    }

    const value = Number(raw.replace(/[^\d.-]/g, ""));
    return Number.isFinite(value) ? value : null;
  }

  function parseMoney(lines) {
    for (const line of lines) {
      const matches = line.match(MONEY_REGEX);
      if (!matches || matches.length === 0) {
        continue;
      }

      const amount = parseNumber(matches[matches.length - 1]);
      if (amount !== null) {
        return amount;
      }
    }

    return null;
  }

  function parseAction(lines) {
    for (const line of lines) {
      const normalized = line.toLowerCase();
      if (normalized.includes("buy")) {
        return "buy";
      }

      if (normalized.includes("sell")) {
        return "sell";
      }
    }

    return null;
  }

  function isLikelyTicker(value) {
    return /^[A-Z][A-Z0-9.\-]{0,9}$/.test(value);
  }

  function getNormalizedText(element) {
    return (element?.innerText || element?.textContent || "").trim().replace(/\s+/g, " ");
  }

  function findButtonByText(text, exact) {
    const normalizedTarget = text.trim().toLowerCase();
    const buttons = Array.from(document.querySelectorAll("button"));

    return (
      buttons.find((button) => {
        const value = getNormalizedText(button).toLowerCase();
        return exact ? value === normalizedTarget : value.includes(normalizedTarget);
      }) || null
    );
  }

  function isExpanded(button) {
    return button?.getAttribute("aria-expanded") === "true";
  }

  async function openFilterSection(text) {
    const button = findButtonByText(text, true) || findButtonByText(text, false);
    if (!button) {
      throw new Error(`找不到筛选器：${text}`);
    }

    if (!isExpanded(button)) {
      button.click();
      await sleep(150);
    }

    return button;
  }

  function getCheckboxLabel(checkbox) {
    const ariaLabel = checkbox.getAttribute("aria-label");
    if (ariaLabel) {
      return ariaLabel.trim();
    }

    const parentText = getNormalizedText(checkbox.parentElement);
    if (parentText) {
      return parentText;
    }

    return "";
  }

  function isChecked(checkbox) {
    if (checkbox.matches("input[type='checkbox']")) {
      return checkbox.checked;
    }

    return checkbox.getAttribute("aria-checked") === "true";
  }

  function findCheckboxByLabel(label) {
    const normalizedTarget = label.trim().toLowerCase();
    const checkboxes = Array.from(document.querySelectorAll("input[type='checkbox'], [role='checkbox']"));

    return (
      checkboxes.find((checkbox) => getCheckboxLabel(checkbox).toLowerCase() === normalizedTarget) || null
    );
  }

  async function setCheckboxValue(label, desiredChecked) {
    const checkbox = findCheckboxByLabel(label);
    if (!checkbox) {
      throw new Error(`找不到选项：${label}`);
    }

    if (isChecked(checkbox) !== desiredChecked) {
      checkbox.click();
      await sleep(120);
    }
  }

  async function clearFiltersIfNeeded() {
    const clearButton = findButtonByText("Clear", true);
    if (clearButton) {
      clearButton.click();
      await sleep(250);
    }
  }

  async function applyActivityFilters(options) {
    const symbol = String(options?.symbol || "").trim().toUpperCase();
    if (!symbol) {
      throw new Error("股票代码为空。");
    }

    await clearFiltersIfNeeded();
    await openFilterSection("Holdings");
    await setCheckboxValue(symbol, true);
    await openFilterSection("Status");
    await setCheckboxValue("Completed", true);

    return {
      symbol,
      status: "Completed"
    };
  }

  function parseTradeButton(button, logger, index) {
    const lines = button.innerText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      return null;
    }

    const symbol = lines[0];
    const side = parseAction(lines);
    const amount = parseMoney(lines);

    if (!isLikelyTicker(symbol)) {
      return null;
    }

    if (!side || amount === null) {
      logger.push(
        `[skip] index=${index} symbol=${symbol} side=${String(side)} amount=${String(amount)} raw=${JSON.stringify(lines)}`
      );
      return null;
    }

    const trade = {
      index,
      button,
      symbol,
      side,
      amount,
      quantity: null,
      price: null,
      rawLines: lines,
      detailLines: []
    };

    logger.push(`[trade] index=${index} symbol=${symbol} side=${side} amount=${amount}`);
    return trade;
  }

  function getTradeButtons(logger) {
    return Array.from(document.querySelectorAll("button"))
      .map((node, index) => parseTradeButton(node, logger, index))
      .filter(Boolean);
  }

  function getLoadMoreButton() {
    const buttons = Array.from(document.querySelectorAll("button"));
    return buttons.find((button) =>
      button.innerText.trim().toLowerCase().includes("load more")
    );
  }

  async function loadAllActivities(logger) {
    let stableRounds = 0;
    let previousCount = -1;
    let clickCount = 0;

    while (stableRounds < 2) {
      const loadMoreButton = getLoadMoreButton();
      if (!loadMoreButton) {
        logger.push(`[load-more] finished clicks=${clickCount}`);
        break;
      }

      clickCount += 1;
      logger.push(`[load-more] click=${clickCount}`);
      loadMoreButton.click();
      await sleep(1500);

      const currentCount = getTradeButtons(logger).length;
      logger.push(`[load-more] after-click parsed-count=${currentCount}`);
      if (currentCount === previousCount) {
        stableRounds += 1;
      } else {
        stableRounds = 0;
        previousCount = currentCount;
      }
    }
  }

  function getTradeRegion(button) {
    const candidate = button.nextElementSibling;
    if (candidate && candidate.getAttribute("role") === "region") {
      return candidate;
    }

    return null;
  }

  function parseQuantityFromLines(lines) {
    for (const line of lines) {
      const sharePriceMatch = line.match(SHARE_PRICE_REGEX);
      if (sharePriceMatch) {
        return {
          quantity: parseNumber(sharePriceMatch[1]),
          price: parseNumber(sharePriceMatch[2])
        };
      }
    }

    for (const line of lines) {
      const shareCountMatch = line.match(SHARE_COUNT_REGEX);
      if (shareCountMatch) {
        return {
          quantity: parseNumber(shareCountMatch[1]),
          price: null
        };
      }
    }

    return {
      quantity: null,
      price: null
    };
  }

  async function enrichTradeDetails(trade, logger) {
    trade.button.click();
    await sleep(120);

    const region = getTradeRegion(trade.button);
    if (!region) {
      logger.push(`[detail-miss] index=${trade.index} symbol=${trade.symbol} reason=no-region`);
      return trade;
    }

    const detailLines = region.innerText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const parsed = parseQuantityFromLines(detailLines);
    trade.quantity = parsed.quantity;
    trade.price = parsed.price;
    trade.detailLines = detailLines;

    logger.push(
      `[detail] index=${trade.index} symbol=${trade.symbol} quantity=${String(trade.quantity)} price=${String(trade.price)}`
    );

    return trade;
  }

  function aggregateTrades(trades, logger) {
    const bySymbol = {};

    for (const trade of trades) {
      if (!bySymbol[trade.symbol]) {
        bySymbol[trade.symbol] = {
          symbol: trade.symbol,
          buyAmount: 0,
          sellAmount: 0,
          buyQuantity: 0,
          sellQuantity: 0,
          quantityCoverage: 0,
          tradeCount: 0,
          trades: []
        };
      }

      const bucket = bySymbol[trade.symbol];
      bucket.tradeCount += 1;
      bucket.trades.push(trade);

      if (trade.side === "buy") {
        bucket.buyAmount += trade.amount;
        if (trade.quantity !== null) {
          bucket.buyQuantity += trade.quantity;
          bucket.quantityCoverage += 1;
        }
      } else {
        bucket.sellAmount += trade.amount;
        if (trade.quantity !== null) {
          bucket.sellQuantity += trade.quantity;
          bucket.quantityCoverage += 1;
        }
      }
    }

    return Object.values(bySymbol)
      .map((item) => {
        const summary = {
          symbol: item.symbol,
          tradeCount: item.tradeCount,
          netProfit: item.sellAmount - item.buyAmount,
          netCashFlow: item.sellAmount - item.buyAmount,
          buyAmount: item.buyAmount,
          sellAmount: item.sellAmount,
          buyQuantity: item.buyQuantity,
          sellQuantity: item.sellQuantity,
          netQuantity:
            item.quantityCoverage === item.tradeCount
              ? item.buyQuantity - item.sellQuantity
              : null,
          quantityCoverage: `${item.quantityCoverage}/${item.tradeCount}`
        };

        logger.push(`[summary] ${JSON.stringify(summary)}`);
        return summary;
      })
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }

  async function analyzeActivity(options) {
    const includeQuantity = Boolean(options?.includeQuantity);
    const logger = createLogger();
    logger.push(`[start] url=${location.href} includeQuantity=${includeQuantity}`);
    await loadAllActivities(logger);
    const trades = getTradeButtons(logger);

    if (includeQuantity) {
      for (const trade of trades) {
        await enrichTradeDetails(trade, logger);
      }
    } else {
      logger.push("[quantity] skipped because includeQuantity=false");
    }

    logger.push(`[parsed] trades=${trades.length}`);
    const symbols = aggregateTrades(trades, logger);

    return {
      pageUrl: location.href,
      parsedTradeCount: trades.length,
      symbols,
      trades: trades.map((trade) => ({
        index: trade.index,
        symbol: trade.symbol,
        side: trade.side,
        amount: trade.amount,
        quantity: trade.quantity,
        price: trade.price,
        rawLines: trade.rawLines,
        detailLines: trade.detailLines
      })),
      logs: logger.logs,
      generatedAt: new Date().toISOString()
    };
  }

  function parsePercent(raw) {
    if (!raw) {
      return null;
    }

    const value = Number(raw.replace(/[^\d+-.]/g, ""));
    return Number.isFinite(value) ? value : null;
  }

  function parseHoldingsRow(row, logger) {
    const link = row.querySelector('a[href*="/app/security-details/"]');
    if (!link) {
      return null;
    }

    const symbolNode = link.querySelector("p");
    const symbol = symbolNode ? symbolNode.textContent.trim() : link.textContent.trim().split(/\s+/)[0];
    if (!isLikelyTicker(symbol)) {
      return null;
    }

    const cells = Array.from(row.querySelectorAll('td, [role="cell"]'))
      .map((cell) => cell.innerText.trim())
      .filter(Boolean);

    if (cells.length < 5) {
      logger.push(`[holding-skip] symbol=${symbol} cells=${JSON.stringify(cells)}`);
      return null;
    }

    const totalValue = parseNumber(cells[1] || "");
    const quantityMatch = (cells[2] || "").match(SHARE_COUNT_REGEX);
    const quantity = quantityMatch ? parseNumber(quantityMatch[1]) : null;
    const returnAmount = parseNumber(cells[3] || "");
    const returnPercent = parsePercent(cells[4] || "");
    const price = parseNumber(cells[7] || "");

    const holding = {
      symbol,
      totalValue,
      quantity,
      returnAmount,
      returnPercent,
      price,
      rawCells: cells
    };

    logger.push(`[holding] ${JSON.stringify(holding)}`);
    return holding;
  }

  async function waitForHoldingsRows(logger) {
    const startedAt = Date.now();

    while (Date.now() - startedAt < 15000) {
      const rows = Array.from(document.querySelectorAll("table tr, table [role='row']"));
      const candidateRows = rows.filter((row) => row.querySelector('a[href*="/app/security-details/"]'));
      if (candidateRows.length > 0) {
        logger.push(`[holdings-wait] rows-ready count=${candidateRows.length}`);
        return candidateRows;
      }

      await sleep(250);
    }

    logger.push("[holdings-wait] timeout");
    return [];
  }

  async function analyzeHoldings() {
    const logger = createLogger();
    logger.push(`[holdings-start] url=${location.href}`);

    const rows = await waitForHoldingsRows(logger);
    const holdings = rows
      .map((row) => parseHoldingsRow(row, logger))
      .filter(Boolean);

    logger.push(`[holdings-parsed] count=${holdings.length}`);

    return {
      pageUrl: location.href,
      holdings,
      logs: logger.logs,
      generatedAt: new Date().toISOString()
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "WS_APPLY_ACTIVITY_FILTERS") {
      applyActivityFilters(message.options)
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error)
          })
        );

      return true;
    }

    if (message?.type === "WS_ANALYZE_HOLDINGS") {
      analyzeHoldings()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((error) =>
          sendResponse({
            ok: false,
            error: error instanceof Error ? error.message : String(error)
          })
        );

      return true;
    }

    if (message?.type !== "WS_ANALYZE_ACTIVITY") {
      return false;
    }

    analyzeActivity(message.options)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : String(error)
        })
      );

    return true;
  });
})();
