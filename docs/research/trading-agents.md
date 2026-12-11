# Open-source LLM trading agents for a 6-month Alpaca paper baseline

Checked 2026-12-11 against GitHub, arXiv and live leaderboards.

## Bottom line

- No open-source LLM stock picker has a public forward record that beats SPY after costs.
- The cleanest evidence points the other way. On rta-bench-1, every LLM trader scored after its training cutoff trails SPY in 2026. A November 2026 study of 91 runs ([arXiv 2611.19530](https://arxiv.org/abs/2611.19530)) finds no significant alpha. Market and style exposure explain a median 78% of returns.
- The baseline tests whether an LLM adds anything over SPY.

## Comparison

| Project | Stars | Last push | License | LLMs (Claude?) | Alpaca or paper | Cadence | Evidence |
|---|---|---|---|---|---|---|---|
| [virattt/ai-hedge-fund](https://github.com/virattt/ai-hedge-fund) | 65.1k | 2026-12-08 | MIT | Anthropic, OpenAI, Google, DeepSeek, xAI, Kimi (yes) | Own paper ledger. No Alpaca. | daily, weekly or monthly | None published |
| [jackson-cmd/risk-aware-trading-agents](https://github.com/jackson-cmd/risk-aware-trading-agents) | 550 | 2026-12-04 | MIT | Claude, GPT, Gemini, Ollama, or a CLI plan (yes) | Alpaca built in and tested on paper | daily (leaderboard every 5th close) | Look-ahead-checked backtest and LLM leaderboard |
| [TauricResearch/TradingAgents](https://github.com/TauricResearch/TradingAgents) | 126.1k | 2026-12-08 | Apache-2.0 | 12+ providers incl. Anthropic (yes) | None. Outputs a rating. | per run, one ticker | 3-month backtest, disputed |
| [LuckyOne7777/LLM-Trading-Lab](https://github.com/LuckyOne7777/LLM-Trading-Lab) + [LIBB](https://github.com/LuckyOne7777/LLM-Investor-Behavior-Benchmark) | 7.6k / 29 | 2026-06-24 / 2026-05-27 | none / MIT | ChatGPT. LIBB ships OpenAI, DeepSeek. | Manual entry, no broker | daily plus weekly deep research | 6-month forward test, negative |
| [ChenYXxxx/stockbench](https://github.com/ChenYXxxx/stockbench) | 188 | 2025-10-28 | Apache-2.0 | OpenAI-compatible profiles | Backtest only | daily | Post-cutoff backtest |
| [AI4Finance FinRobot](https://github.com/AI4Finance-Foundation/FinRobot) | 8.6k | 2026-12-08 | Apache-2.0 | OpenAI, DeepSeek | No | on demand | None |
| [AI4Finance FinGPT](https://github.com/AI4Finance-Foundation/FinGPT) | 21.8k | 2026-12-10 | MIT | Fine-tuned Llama 2, Qwen, ChatGLM | No | n/a | Sentiment F1 only |
| [HKUDS/AI-Trader](https://github.com/HKUDS/AI-Trader) | 23.6k | 2026-06-11 | none set | Any agent via a skill file | Hosted $100K paper | agent-driven | Platform leaderboard |
| Alpha Arena (nof1) | closed | n/a | closed | Frontier models | Real money, not public | intraday | Live, 2 weeks |

## Projects

### ai-hedge-fund (v2.7)
- Pipeline of persona and systematic alpha models (Graham, Buffett, Munger, Lynch, post-earnings drift), then portfolio construction, risk limits, costs and a hash-chained ledger.
- Data from the paid Financial Datasets API. A YAML mandate sets `rebalance: weekly`, `benchmark: SPY`, position caps and drawdown halts.
- Broker is a three-method protocol (`positions`, `cash`, `place_order`). An Alpaca adapter is about 100 lines.
- No backtest or forward results are published.
- Look-ahead risk is low by design (point-in-time data, next-bar fills). LLM memory still leaks into backtests before the model's cutoff.

### risk-aware-trading-agents (rta)
- Rule-based regime, technical, fundamental and news agents. An optional LLM bull, bear and judge can shift conviction by at most 0.15 or veto a buy, and cannot create trades.
- Data comes from yfinance, VIX, FRED-style macro calendars, SEC 8-K and RSS. Licensed headlines are not shipped.
- Backtest from 2026-01-02 to 2026-11-11 returned +15.9% (Sharpe 1.70, max drawdown -5.3%). SPY returned +12.1% (Sharpe 0.77, max drawdown -8.9%). From 2018 to 2026 it made 10.4% a year against SPY's 14.1%.
- The [rta-bench-1 leaderboard](https://jackson-cmd.github.io/risk-aware-trading-agents/leaderboard.html) runs pure LLM traders on 56 large caps, deciding every fifth close. In 2026, scored after each model's cutoff, Claude Haiku 4.5 returned +7.2%, Sonnet 4.6 +6.2% and Gemini 3.5 Flash +6.5%. SPY returned +12.1%.
- Look-ahead risk: news is replayed by publication minute and each run gets a leak check. The 64-stock universe was picked in 2026, so survivorship bias is possible.

### TradingAgents
- v0.7.x (Python branch, last commit 2026-11-04) is a LangGraph graph of analysts, a bull and bear debate, a trader, a risk team and a portfolio manager. It returns a five-tier rating for one ticker on one date.
- Data comes from yfinance, Alpha Vantage, SEC EDGAR as filed, and FRED.
- `main` became a TypeScript research CLI in v1.0 (2026-11-24). Its README says it "does not place trades."
- The [paper](https://arxiv.org/abs/2412.20138) reports a backtest on AAPL, GOOGL and AMZN from Jan to Mar 2024. It claims +26.6% on AAPL with Sharpe 8.21. An [independent recheck](https://dev.to/trow126/the-most-starred-llm-trading-paper-claims-buy-and-hold-lost-523-it-actually-gained-912-1jj6) found the buy-and-hold baseline had the wrong sign in one version of the paper.
- Look-ahead risk is high for any result before v0.4 to v0.7.1. Those releases fixed leaks in Alpha Vantage, FRED, social sentiment, memory and filings dates (see also issue #203).

### ChatGPT Micro-Cap Experiment and successors
- ChatGPT got daily prompts plus weekly Deep Research and picked US micro-caps under $300M. A human entered the trades.
- Forward test from 2025-06-27 to 2025-12-26 took $100 to $84.48 (-15.5%), with a -50.3% max drawdown. It trailed both the S&P 500 and the Russell 2000, per the author's [evaluation](https://github.com/LuckyOne7777/LLM-Trading-Lab/tree/main/Experiments/chatgpt_micro-cap/evaluation).
- Successor LIBB is a portfolio and metrics library. An announced IPO experiment has no data yet.
- Look-ahead risk is low because it was forward-only. Sample size is one run.

### StockBench
- An LLM decides increase, decrease or hold daily for the top 20 DJIA names. Data comes from Polygon and Finnhub.
- Backtest ran 2025-03-03 to 2025-06-30, after the models' cutoffs. The best models returned about +2%. Equal-weight buy-and-hold returned +0.4%. Claude 4 Sonnet returned +2.2%.
- A benchmark, not a maintained agent. No Alpaca.

### FinRobot and FinGPT
- FinRobot V2 writes equity research reports (DCF, comps, bull and bear debate) from FMP, Finnhub, yfinance and EDGAR. It has no trading loop and no track record.
- FinGPT is fine-tuned sentiment and forecaster models, a possible signal input.

### Alpha Arena and AI-Trader
- Alpha Arena Season 1.5 traded US stocks for 2 weeks in late 2025. Grok 4.20 led at +12.1%. Prompts and code are closed. Clones such as [nof0](https://github.com/wquguru/nof0) are unfinished and crypto-focused.
- AI-Trader is now a hosted copy-trading platform, not a self-run baseline.

## Workers port vs Python as-is

| Project | Run as-is in Python | Port to Workers (TypeScript) |
|---|---|---|
| ai-hedge-fund | Weekly cron on any host, plus an Alpaca broker adapter | Large. Pipeline, risk and cost model are thousands of lines. Data API is plain REST, which helps. |
| rta | Works today with `riskaware agents schedule` and Alpaca keys | Large. pandas indicators and the regime engine need a rewrite. |
| TradingAgents 0.7.x | Per-ticker loop plus your own sizing and Alpaca orders | Large. LangGraph.js exists, but a run takes minutes and about 15 LLM calls per ticker, so it needs Workflows or Durable Objects. No first-party yfinance. |
| LIBB / micro-cap | Small scripts | Small. Cron Trigger, Claude with web search, Alpaca REST and D1 fit in a few hundred lines. |
| StockBench | Backtest only | Small agent loop, but you rebuild the data layer. |

## Recommendation

1. **ai-hedge-fund, weekly mandate, Claude, SPY benchmark.** Best fit for a weekly portfolio agent. Active, MIT, point-in-time by design, with costs and drawdown halts built in. It has no published record, so your 6 months becomes the record. Run it in Python with an Alpaca adapter.
2. **risk-aware-trading-agents as the control.** It has the strongest look-ahead-checked evidence and the only tested Alpaca paper path. Its edge comes from rules, and its own leaderboard shows pure LLM traders trailing SPY. Run it beside option 1 in a second paper account to see whether the LLM adds anything.
3. **TradingAgents 0.7.x.** Best known, but it rates one ticker per run, its backtest is disputed, and `main` no longer trades.
4. **LIBB-style minimal loop.** Only if staying on Workers matters most. Cheapest port. Its forward evidence is negative.

Track all of them against SPY buy-and-hold. Report alpha and beta, not raw return.
