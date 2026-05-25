你这个需求，其实非常适合先做一个：

# “零侵入 DOM parsing MVP”

即：

```text id="aq5sgj"
不 hook api
不注入 fetch
不碰 auth
只读取当前页面文字
```

这样：

* 风险最低
* 最容易调试
* codex 最容易一次写对

下面这个方案，已经足够让 codex 直接开工。

---

# 一、目标

在 Wealthsimple Activity 页面：

```text id="ljlxf5"
https://my.wealthsimple.com/app/activity
```

实现：

```text id="n4vj89"
1. 自动加载所有历史交易
2. 解析 buy/sell
3. 按 symbol 聚合
4. 计算：
   sellTotal - buyTotal
5. 页面显示结果
```

---

# 二、页面结构分析（核心）

当前页面里：

每条交易是一个 button：

```html id="tud1te"
<button>
  BABX

  Limit buy

  Non-registered

  $504.20 USD
</button>
```

关键特点：

* transaction 是 button
* innerText 包含完整信息
* 不需要依赖 className
* React 页面，class 很可能 hash 化

所以：

# 一定要基于 innerText

不要基于 DOM 层级。

---

# 三、推荐的数据结构

告诉 codex：

```ts id="6pv2xn"
type Trade = {
  symbol: string
  side: 'buy' | 'sell'
  amount: number
}
```

---

# 四、第一步：自动 Load More

因为页面是分页。

必须先加载完整历史。

---

## 推荐实现

```ts id="xk6wne"
async function loadAllActivities() {
  while (true) {
    const buttons =
      [...document.querySelectorAll('button')]

    const loadMoreButton =
      buttons.find(button =>
        button.innerText
          ?.trim()
          .includes('Load more')
      )

    if (!loadMoreButton) {
      break
    }

    console.log('Loading more...')

    loadMoreButton.click()

    await new Promise(resolve =>
      setTimeout(resolve, 1500)
    )
  }

  console.log('All activities loaded')
}
```

---

# 五、第二步：解析 transaction

这是核心。

---

## 推荐解析逻辑

```ts id="6uxmx7"
function parseTradeButton(
  button: HTMLButtonElement
): Trade | null {

  const lines =
    button.innerText
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean)

  if (lines.length < 3) {
    return null
  }

  const actionLine =
    lines.find(line =>
      line.toLowerCase().includes('buy') ||
      line.toLowerCase().includes('sell')
    )

  if (!actionLine) {
    return null
  }

  const amountLine =
    lines.find(line =>
      line.includes('$')
    )

  if (!amountLine) {
    return null
  }

  const symbol = lines[0]

  const side =
    actionLine.toLowerCase().includes('buy')
      ? 'buy'
      : 'sell'

  const amount =
    parseFloat(
      amountLine.replace(/[^\d.-]/g, '')
    )

  if (
    !symbol ||
    Number.isNaN(amount)
  ) {
    return null
  }

  return {
    symbol,
    side,
    amount,
  }
}
```

---

# 六、为什么这样最稳

不要：

```ts id="je1hh7"
button.children[2]
```

因为：

* React 改版必炸
* className 会变
* layout 会变

但：

```text id="rgw49n"
Limit buy
$504.20 USD
```

这种业务文本：

* 很稳定
* 不容易改

---

# 七、第三步：扫描所有 button

```ts id="4e79fx"
function collectTrades(): Trade[] {
  const buttons =
    document.querySelectorAll('button')

  const trades: Trade[] = []

  for (const button of buttons) {
    const trade =
      parseTradeButton(
        button as HTMLButtonElement
      )

    if (trade) {
      trades.push(trade)
    }
  }

  return trades
}
```

---

# 八、第四步：聚合利润

```ts id="g9p0po"
type Summary = {
  buyTotal: number
  sellTotal: number
}
```

---

## 聚合逻辑

```ts id="xyhnvz"
function summarizeTrades(
  trades: Trade[]
) {
  const map =
    new Map<string, Summary>()

  for (const trade of trades) {

    let summary =
      map.get(trade.symbol)

    if (!summary) {
      summary = {
        buyTotal: 0,
        sellTotal: 0,
      }

      map.set(
        trade.symbol,
        summary
      )
    }

    if (trade.side === 'buy') {
      summary.buyTotal += trade.amount
    } else {
      summary.sellTotal += trade.amount
    }
  }

  return map
}
```

---

# 九、第五步：计算 profit

```ts id="vzwnrw"
const profit =
  summary.sellTotal
  -
  summary.buyTotal
```

---

# 十、最终输出

```ts id="srl1i6"
for (const [symbol, summary] of summaries) {

  const profit =
    summary.sellTotal
    -
    summary.buyTotal

  console.log({
    symbol,
    buy: summary.buyTotal,
    sell: summary.sellTotal,
    profit,
  })
}
```

---

# 十一、推荐 UI（非常重要）

不要：

* alert
* console only

而是：

# 创建 floating overlay

例如：

```text id="z6a7lf"
┌─────────────────────┐
│ Symbol  Profit      │
│ BABX    +$1240      │
│ TSLA    -$300       │
└─────────────────────┘
```

---

# 十二、overlay 推荐实现

```ts id="v0i7qm"
const overlay =
  document.createElement('div')

overlay.style.position = 'fixed'
overlay.style.top = '20px'
overlay.style.right = '20px'
overlay.style.zIndex = '999999'
overlay.style.background = 'black'
overlay.style.color = 'white'
overlay.style.padding = '16px'
overlay.style.borderRadius = '12px'

document.body.appendChild(overlay)
```

---

# 十三、你一定要提醒 codex 的坑

## 1. 不要依赖 className

因为 Wealthsimple 很可能：

* CSS modules
* emotion
* styled-components

---

## 2. 不要依赖 button 顺序

必须：

* 基于文本识别

---

## 3. 必须先 Load More

否则利润不完整。

---

## 4. 金额一定要：

```ts id="r9dh7w"
.replace(/[^\d.-]/g, '')
```

否则：

```text id="tm0c9g"
$1,278.00 USD
```

会解析失败。

---

# 十四、建议 codex 的执行顺序

告诉 codex：

```text id="04xlgh"
Step 1:
Implement transaction parsing only.

Step 2:
Add auto Load More.

Step 3:
Add summary aggregation.

Step 4:
Add floating overlay UI.

Step 5:
Optimize parsing robustness.
```

---

# 十五、最关键的一句话（你现在真正需要的）

告诉 codex：

```text id="s4iwt1"
This extension should parse transaction information from button innerText instead of relying on fragile DOM structures or CSS class names.
```

这是整个方案最核心的设计原则。
