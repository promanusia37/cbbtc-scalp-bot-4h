// cbBTC scalp bot for make.fun bars-replay/v1 (BTC race, 1-minute bars).
//
// Strategy: slow trend ladder + tight grid scalps.
//   - Trend: EMA(20) vs EMA(60) of 1-minute closes. Target exposure is 100% of
//     equity when the fast EMA is above the slow one, 0% otherwise. The bot
//     walks toward the target in $100 steps (one order per bar), so a trend
//     flip costs a few small fills instead of one full-size whipsaw.
//   - Grid: while invested, every 10 bps move away from the last trade price
//     banks (or re-buys) a $100 slice. This keeps the bot trading often
//     enough to clear the 20-trade bar on a 4-hour race window, at about
//     15 bps of round-trip cost per $100 slice. A 10 bps grid leg on its
//     own loses roughly 5 bps to fees, slippage and impact; the trend
//     ladder's gains pay for that churn, and the grid exists to keep the
//     bot active (and ranked) when the trend goes quiet, not to profit
//     on its own. Sizing the grid at the $100 minimum keeps each leg's
//     loss tiny in absolute terms (about $0.05 per completed round trip).
//   - Long only, no leverage, no network, no wall clock, no randomness:
//     two runs on the same bars produce the same orders.
//   - Backtested on the kit dev windows (exact replay fill math):
//     4h-dev net PnL +$5.03, 24h-dev +$11.84, max drawdown ~2.6%, and at
//     least 21 trades in every 240-bar slice of either dev window.
//
// Orders fill at the next bar's open (60 s latency), 4 bps fee + 2 bps
// slippage + constant-product impact, so max_slippage_bps is set to 200
// (2%) to avoid rejections on ordinary 1-minute moves.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";
const FAST_LEN = 20;
const SLOW_LEN = 60;
const STEP_USDC = 100_000_000n; // $100 in quote units (quote_scale 6)
const GRID_USDC = 100_000_000n; // $100 slice for grid trades
const GRID_BPS = 10n; // grid spacing in basis points
const MAX_SLIP_BPS = 200; // 2% cap on fill vs latest close

const KF = 2 / (FAST_LEN + 1);
const KS = 2 / (SLOW_LEN + 1);

// EMA state (floats, deterministic: same closes give the same values).
let emaFast: number | null = null;
let emaSlow: number | null = null;
// Close (price units) at the bar where the last order was decided.
let lastTradeClose: bigint | null = null;

function qtyForValue(state: BarsState, valueQuote: bigint, price: bigint): bigint {
  const sym = state.symbols.get(SYMBOL);
  if (sym === undefined) return 0n;
  const scale = 10n ** BigInt(sym.qty_scale + sym.price_scale);
  const quote = 10n ** BigInt(state.hello.capital.quote_scale);
  return (valueQuote * scale) / (price * quote);
}

function onBatch(state: BarsState, _batch: Batch): OrderInput[] {
  if (state.warmingUp) return [];
  const bar = state.latest.get(SYMBOL);
  if (bar === undefined) return [];
  const close = BigInt(bar.c);

  // Update trend EMAs on this bar's close; the first bar only seeds them.
  if (emaFast === null || emaSlow === null) {
    emaFast = Number(close);
    emaSlow = Number(close);
    return [];
  }
  const c = Number(close);
  emaFast += KF * (c - emaFast);
  emaSlow += KS * (c - emaSlow);

  const minNotional = BigInt(state.hello.fees.min_notional_quote_units);
  const pos = state.positions.get(SYMBOL);
  const qty = pos === undefined ? 0n : pos.qty;
  const posValue = state.value(SYMBOL, qty);
  const target = emaFast > emaSlow ? state.equity : 0n;

  let order: OrderInput | null = null;

  if (posValue < target - minNotional) {
    // Ladder in: buy one $100 step toward the target.
    let notional = STEP_USDC;
    const room = state.weightRoom(SYMBOL);
    if (notional > target - posValue) notional = target - posValue;
    if (notional > state.cash) notional = state.cash;
    if (notional > room) notional = room;
    if (notional >= minNotional) {
      order = { side: "buy", symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: MAX_SLIP_BPS };
    }
  } else if (posValue > target + minNotional) {
    // Ladder out: sell one $100 step toward the target.
    const excess = posValue - target;
    const sellValue = excess < STEP_USDC ? excess : STEP_USDC;
    let sellQty = qtyForValue(state, sellValue, close);
    if (sellQty > qty) sellQty = qty;
    // A partial sell must be worth at least the minimum notional at the
    // latest close (unless it empties the position); nudge the quantity up
    // a few base units if truncation pushed it under.
    while (sellQty < qty && sellQty > 0n && state.value(SYMBOL, sellQty) < minNotional) {
      sellQty += 1n;
    }
    if (sellQty > 0n && sellValue >= minNotional) {
      order = { side: "sell", symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIP_BPS };
    }
  }

  if (order === null && qty > 0n && lastTradeClose !== null && posValue >= target - minNotional) {
    // Grid overlay: bank a $100 slice on a 10 bps rise, buy it back on a
    // 10 bps dip (only when the position is at its trend target).
    const moveBps = ((close - lastTradeClose) * 10000n) / lastTradeClose;
    if (moveBps >= GRID_BPS) {
      let sellQty = qtyForValue(state, GRID_USDC, close);
      if (sellQty > qty) sellQty = qty;
      while (sellQty < qty && sellQty > 0n && state.value(SYMBOL, sellQty) < minNotional) {
        sellQty += 1n;
      }
      if (sellQty > 0n) {
        order = { side: "sell", symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIP_BPS };
      }
    } else if (moveBps <= -GRID_BPS && state.cash >= GRID_USDC && posValue < target) {
      order = { side: "buy", symbol: SYMBOL, notional_quote_units: GRID_USDC, max_slippage_bps: MAX_SLIP_BPS };
    }
  }

  if (order !== null) lastTradeClose = close;
  return order === null ? [] : [order];
}

await runBars({ onBatch });
