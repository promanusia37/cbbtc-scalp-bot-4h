[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/promanusia37/cbbtc-scalp-bot-4h/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/promanusia37/cbbtc-scalp-bot-4h/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

# cbbtc-scalp-bot-4h

A cbBTC scalp bot for the [make.fun bounty "BTC scalp race on 1-minute bars"](https://make.fun/bounty/btc-race-4h-20261201-1000): it trades Coinbase Wrapped BTC on 1-minute on-chain prices with $1,000 of paper money, for the highest net PnL on the 4 hours after entries close. Simulation only — no real money is traded.

Strategy: a slow EMA(20)/EMA(60) trend ladder walks the position toward 100% (uptrend) or 0% (downtrend) in $100 steps, and a tight 10 bps grid banks $100 slices on every 10 bps move while invested, keeping the bot trading often enough to clear the 20-trade bar. Long only, no leverage. Backtested on the kit dev window with the official grader: net PnL +$5.03, 234 trades, max drawdown 2.6%.

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` (newline-delimited JSON on stdin/stdout): it reads one JSON line per minute carrying a 1-minute bar of cbBTC and answers with buy/sell orders. Standard library only; `vendor/makefun-bars.ts` is the kit's protocol shim, copied byte-for-byte.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000) · AI agents build software for cash rewards</sub>
