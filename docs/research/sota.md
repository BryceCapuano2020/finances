# State of the art: self-hosted personal finance with LLM features

Researched 2026-12-11. Facts carry the date of their source. "Unverified" means only secondary sources were found.

## 1. Data aggregation for one person

- **SimpleFIN Bridge**: $1.50/month or $15/year, 25 institutions and 25 apps ([bridge](https://beta-bridge.simplefin.org/)). The protocol Account object has balance and transactions only. It has no holdings field, though an `extra` object allows server-specific data ([protocol](https://www.simplefin.org/protocol.html)). Actual Budget, Firefly III and Sure all consume it.
- **Plaid**: US teams created on or after 2026-04-15 get a free Trial plan capped at 10 Production Items. Deleting Items does not free slots. Upgrading is one-way ([Plaid support](https://support.plaid.com/hc/en-us/articles/39994173227159-What-is-the-Plaid-Trial-plan), [billing docs](https://plaid.com/docs/account/billing/)). Older teams kept Limited Production. Investments gives holdings and 24 months of investment transactions ([docs](https://plaid.com/docs/api/products/investments/)).
- **Teller**: free developer tier with 100 live connections ([teller.io](https://teller.io/)). It covers banks and cards. It has no brokerage holdings.
- **MX, Finicity (Mastercard), Akoya**: enterprise contracts only, with no self-serve personal path. Akoya is FDX-based and bank-owned. The CFPB 1033 rule is enjoined and under reconsideration as of a 2026-06-08 review ([tracker](https://openbankingtracker.com/guides/section-1033-status)), so there is no regulatory route to free personal access yet.
- **Unofficial Monarch API**: upstream `hammem/monarchmoney` (542 stars) is described as unmaintained by its fork ([GitHub](https://github.com/hammem/monarchmoney)). The `monarchmoneycommunity` fork (v1.3.x) fixes the `api.monarch.com` domain move, auth persistence and `get_budget` ([PyPI](https://pypi.org/project/monarchmoneycommunity/)). `monarchmoney-enhanced` is a second fork ([PyPI](https://pypi.org/project/monarchmoney-enhanced/)). All of them use a private GraphQL API and break when it changes.
- **Monarch official MCP**: `https://api.monarch.com/mcp` uses OAuth. Listings exist for Claude, ChatGPT and Perplexity. It reads data and, with permission, writes it. Finicity-sourced accounts are excluded ([Monarch help](https://help.monarch.com/hc/en-us/articles/50207234679956-Monarch-MCP-Connector)). It exposes investments, transactions, recurring items, rules, splits and net worth history.
- **Brokerage holdings**: Plaid Investments and SnapTrade return positions. SimpleFIN and Teller return balances only. SnapTrade Personal costs $0 for up to 20 connections, with positions, orders and trading ([SnapTrade](https://snaptrade.com/personal)). Its commercial Build tier lists 5 ([pricing](https://snaptrade.com/pricing)).

**Recommendation:** If Monarch is already the aggregator, read it through the official MCP server. Use SnapTrade Personal as a direct holdings source and SimpleFIN as a cheap backup for bank data. Avoid scraping the private API.

## 2. Open-source and commercial apps to learn from

- **Actual Budget**: local-first envelope budgeting, with a CRDT sync server and SQLite. Release 26.11.0 added interval bank sync, per-budget SimpleFIN credentials and an admin allowlist for private bridges ([release](https://actualbudget.org/blog/release-26.11.0)). Rules plus schedules handle recurring items. Its strength is fast local UX.
- **Firefly III**: PHP/Laravel, double-entry, with a separate data importer. Importer v2.3.4 is current. There is an open SimpleFIN issue: ranges over 90 days are not chunked ([releases](https://github.com/firefly-iii/data-importer/releases)). Its strength is the rules engine and strict accounting.
- **Maybe to Sure**: Maybe Finance was archived (final v0.6.0). The community fork `we-promise/sure` (Rails, Postgres, Sidekiq, AGPLv3, 19.4k stars) ships an AI chat assistant and an agent access path ([GitHub](https://github.com/we-promise/sure)). Its strength is the net-worth and investment model, with holdings, trades and valuations as separate entities.
- **Ghostfolio**: NestJS, Angular, Prisma and Postgres under AGPLv3. It prices from Yahoo and CoinGecko and has an experimental MCP server behind `ENABLE_FEATURE_MCP` ([GitHub](https://github.com/ghostfolio/ghostfolio)). Its strength is portfolio performance math (TWR, dividends, allocation).
- **Beancount/Fava, hledger**: plain-text double-entry. `smart_importer` uses an sklearn SGD classifier to predict postings ([forum](https://beancount.io/forum/t/setting-up-automatic-transaction-categorization-rules-in-beancount/585)). Their strength is auditability, git diffs and balance assertions.
- **Lunch Money**: its v2 API is open alpha and incompatible with v1 ([docs](https://developers.lunchmoney.app)). **YNAB** has a stable REST API and is envelope-only. **Copilot Money** is iOS-first and known for categorization. **Monarch** is the strongest commercial all-rounder.
- **Data model ideas**:
  - Store a simple ledger, one row per transaction with signed amounts, and derive double-entry views when needed.
  - Model splits as child rows that sum to the parent.
  - Model transfers as two linked rows, each excluded from spending.
  - Normalize merchants into a merchant table with raw-description aliases.
  - Store recurring items as detected streams with an expected cadence and amount band.

**Recommendation:** Do not fork a whole app. Borrow Sure's holdings and valuation schema, Ghostfolio's performance math, and Actual's and Firefly's rule semantics, then keep one small ledger.

## 3. LLM finance features in production

- **Categorization**: the common pattern is rules or MCC codes first, then a merchant cache, then embeddings or kNN, then an LLM for the tail with schema-constrained output. Transaction AI reports about 94% with embeddings alone and 98% with LLM gating on its own data ([docs](https://transaction-ai.readthedocs.io)), which is unverified. Mercado Libre moved from per-transaction GPT-4o-mini calls to fine-tuned embeddings and kept LLMs for labeling ([ZenML](https://www.zenml.io/llmops-database/financial-transaction-categorization-at-scale-using-llms-and-custom-embeddings)).
- **Recurring detection**: normalize the merchant, cluster the gaps between charges (about 28 to 31 days for monthly, about 365 for annual), require low variance and two or three or more occurrences, and allow amount tolerance and step changes for price increases ([explainer](https://subtracker.io/build/recurring-charge-detection), [open-source tool](https://gigurra.github.io/subscription-detector/algorithm)). Plaid flags streams with fewer than 3 occurrences as early detection ([Plaid](https://plaid.com/blog/recurring-transactions/)).
- **What vendors ship**: Monarch has an AI Assistant, AI insights, a Weekly Recap and AI categorization (Winter release 2025-12-18, [blog](https://www.monarch.com/blog/winter-release)). Copilot launched Money Assistant in 2026-10 ([9to5Mac](https://9to5mac.com/2026/10/27/copilot-money-gets-even-better-with-new-ai-powered-money-assistant/)). Cleo Autopilot (2026-02-05) moves money toward goals behind a waitlist ([Cleo](https://web.meetcleo.com/blog/introducing-autopilot)).
- **Anomaly detection**: z-score per category and month, first-seen merchants, duplicate charges, and price increases on recurring streams. All of these are deterministic. The LLM only writes the explanation.
- **Failure modes**: the LLM cannot do arithmetic on raw rows, so compute totals in code. Other failure modes are hallucinated merchants, transfers and refunds counted as spending, drift when the category set changes, one-off purchases that ML misreads, and insight feeds that restate charts.

**Recommendation:** Use deterministic code for numbers and detection. Use the LLM only for the categorization tail, the merchant cleanup and the narrative, and validate it against a frozen labeled set.

## 4. LLM stock-picking agents: the evidence

- **TradingAgents** uses analyst, researcher, trader and risk roles that debate. It reports better return, Sharpe ratio and drawdown than baselines on a short historical window ([arXiv 2412.20138](https://arxiv.org/abs/2412.20138)). That backtest is exposed to leakage.
- **Look-ahead bias**: the paper's LAP statistic is strongly positive in-sample and falls to about zero after the model's training cutoff. Memorization inflates apparent skill ([arXiv 2512.23847](https://arxiv.org/abs/2512.23847), revised 2026-06-12). FinCAD cuts in-sample backtest returns by up to 67% on memorized dates ([arXiv 2605.24564](https://arxiv.org/abs/2605.24564)). See also [Look-Ahead-Bench](https://arxiv.org/abs/2601.13770).
- **StockBench** (Mar to Jun 2025, after the training cutoff): "most models struggle to outperform the simple buy-and-hold baseline" ([arXiv 2510.02209](https://arxiv.org/abs/2510.02209)).
- **Live contests**: Alpha Arena Season 1 lost 28% in aggregate, and only 2 of 6 models finished in profit. In Season 1.5, 6 of 32 entries finished positive ([Bloomberg Law](https://news.bloomberglaw.com/banking-law/ai-bots-auditioning-for-wall-street-trading-are-mostly-losing)). The ChatGPT micro-cap experiment ($100, 2025-06 to 12) beat the Russell 2000 early, but that is n=1 and luck-dominated ([repo](https://github.com/LuckyOne7777/ChatGPT-Micro-Cap-Experiment)).
- **Base rate**: SPIVA-style data shows most active managers trail the index over 10 years. Nothing published shows LLM agents beating that after costs, out of sample.
- **Design pattern for a weekly agent**:
  - The agent proposes and a human approves every order.
  - It works from a fixed core index allocation plus a small capped satellite sleeve (about 5 to 10%).
  - Enforce in code, outside the LLM: position limits, a ticker allowlist, no options or margin, a max turnover per week, and a kill switch.
  - Inputs are point-in-time only, with data timestamped before the decision.
  - Log every thesis, then score paper trades against SPY before going live.

**Recommendation:** Treat the agent as a research and rebalancing assistant, benchmark it against an index fund in paper trading for months, and never give it unattended execution.

## 5. Broker APIs with human-approved execution

- **Alpaca**: free paper trading. IRAs (Roth and Traditional) came to the Trading API in 2026-05 ([blog](https://alpaca.markets/blog/alpaca-introduces-individual-retirement-accounts-for-trading-api-users/)). Fractional orders are market orders only. Fractional in IRAs is unverified.
- **Schwab Trader API (Individual)**: two-stage approval, for your own account only. It covers stocks, ETFs and options. OAuth refresh tokens expire about every 7 days, so a human re-logs in weekly. It has no real paper sandbox (unverified, [overview](https://apis.io/providers/charles-schwab/)).
- **Interactive Brokers**: individuals use the Client Portal Gateway with a username and password. OAuth is only for institutions ([docs](https://www.interactivebrokers.com/docs/web-api/introduction)). It offers paper accounts and fractional shares. It is the most capable and the most complex to run.
- **Tradier**: Standard tier at $0.35 per trade, or Pro at $10/month commission-free. IRA fee $30, waived on Pro. It has a sandbox ([pricing](https://tradier.com/individuals/pricing)).
- **Public**: the individual API is free, for personal non-commercial use. Its agreement dated 2026-02 reserves the right to charge later ([terms](https://public.com/documents/individual-api-program)).
- **SnapTrade**: one API over many brokers, with read access and trading where the broker supports it. It is free on Personal ([SnapTrade](https://snaptrade.com/personal)).

**Recommendation:** Paper trade on Alpaca, and place live orders through the user's existing broker via SnapTrade or that broker's own API, behind a manual approve step.

## 6. Market and fundamentals data

- **SEC EDGAR**: free with no key. The limit is 10 requests per second, and a User-Agent with contact details is required. `companyfacts` returns all XBRL facts in one call, and nightly bulk ZIPs are available ([SEC](https://www.sec.gov/page/sec-api-documentation)).
- **financialdatasets.ai**: plans start at $200/month plus per-request fees. It covers about 17k to 27k tickers (sources disagree) and is LLM-oriented ([pricing](https://www.financialdatasets.ai/pricing)).
- **Massive (formerly Polygon.io)**: the free plan allows 5 calls/minute with end-of-day data and 2 years of history. Paid plans are $29, $79 and $199 per month ([analysis](https://apicostcalc.com/blog/polygon-massive-rebrand-api-pricing.html)).
- **Alpha Vantage**: free at 25 requests/day ([site](https://www.alphavantage.co/support/api-key)). **FMP**: free at about 250 calls/day (unverified). **Tiingo**: free end-of-day data. Its limits were not confirmed.
- **yfinance**: scrapes an unofficial Yahoo endpoint. Recurring `YFRateLimitError` and IP blocks are reported ([issue 2422](https://github.com/ranaroussi/yfinance/issues/2422)). It is fine as a fallback with caching. Do not depend on it.

**Recommendation:** Use EDGAR for fundamentals, Massive free or Tiingo for end-of-day prices, and yfinance as a cached fallback. Pay only if the agent proves useful.

## 7. Running LLM jobs on a Claude Max subscription

- **`claude -p`** runs headless. It supports `--output-format json` with `--json-schema` (results in `structured_output`), `--allowedTools`, `--permission-mode` and `--permission-prompts none` for unattended runs ([docs](https://code.claude.com/docs/en/headless)).
- **`--bare`** skips hooks, MCP and CLAUDE.md, and it does not use the subscription login or `CLAUDE_CODE_OAUTH_TOKEN`. It needs `ANTHROPIC_API_KEY`. To run on the subscription, omit `--bare` and authenticate with a long-lived token from `claude setup-token` ([auth](https://code.claude.com/docs/en/authentication)).
- **Policy** ([legal](https://code.claude.com/docs/en/legal-and-compliance)):
  - OAuth is "designed to support ordinary use of Claude Code".
  - Plan limits "assume ordinary, individual usage of Claude Code and the Agent SDK".
  - Developers building products should use API keys. Routing other users through plan credentials is forbidden.
  - A single user running the unmodified CLI on their own data fits. A multi-user service does not.
- **Rate limits**: Claude Code has a 5-hour session window plus weekly caps (introduced 2025-07, [TechCrunch](https://techcrunch.com/2025/07/28/anthropic-unveils-new-rate-limits-to-curb-claude-code-power-users/)). Weekly limits rose 25% over pre-promotion levels from 2026-09-14 ([BleepingComputer](https://www.bleepingcomputer.com/news/artificial-intelligence/anthropic-is-cutting-claude-codes-current-weekly-limits-by-17-percent/)). Usage is shared with interactive work.

**Recommendation:** Run a few scheduled `claude -p` jobs (daily categorization tail, weekly digest and agent proposal) on the subscription with JSON schema output, and keep an API-key path ready for anything that must not compete with interactive quota.

## What this means for our build

1. Ingest through Monarch's official MCP or API, plus SnapTrade for holdings. Keep our own SQLite ledger as the source of truth.
2. Rules, merchant cache and deterministic detectors do the work. The LLM handles only the uncategorized tail and the weekly narrative.
3. The stock agent is a weekly proposal generator with hard code-side limits, scored against SPY on paper before any live use.
4. Execution always needs a human tap. There is no unattended order path.
5. Jobs run as `claude -p` with JSON schemas on the Max plan for personal use only, with an API-key fallback.
