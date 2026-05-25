# Wealthsimple Profit Parser

一个零构建的 Chrome Manifest V3 插件，用来在 Wealthsimple 里自动汇总：

- 自动点击 `Load more` 加载全部历史交易
- 解析每条股票 `buy` / `sell`
- 读取当前持仓
- 计算历史利润估算

## 安装

1. 打开 Chrome 的 `chrome://extensions`
2. 开启右上角的 `Developer mode`
3. 点击 `Load unpacked`
4. 选择当前目录：`/Users/zhangyuehong/dev/wealthsimple`

## 使用

1. 打开 [Wealthsimple Activity](https://my.wealthsimple.com/app/activity)
2. 点击插件图标
3. 点击 `开始解析`
4. 插件会自动读取 `Activity` 和 `Holdings`，并在弹窗里显示每只股票的：
   - 当前持仓
   - 历史利润
   - 累计买入额
   - 累计卖出额

## 说明

- 当前实现基于页面 `button.innerText` 解析，不依赖 hash className。
- `历史利润` 当前按 `当前持仓 + 累计卖出额 - 累计买入额` 估算。
- 如果打开 `解析 share 数量（较慢）`，插件会逐条展开交易详情，尝试读取每笔 `shares` 数量用于辅助校验。
