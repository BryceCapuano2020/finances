# Changelog

## 0.1.0 (2026-12-11)


### Features

* **api:** D1 ledger store and read API ([#4](https://github.com/BryceCapuano2020/finances/issues/4)) ([96d0d42](https://github.com/BryceCapuano2020/finances/commit/96d0d42acfaa41496aa6fb0a80f1616fe110a33b))
* **api:** edit budgets, categories, goals and rules ([#29](https://github.com/BryceCapuano2020/finances/issues/29)) ([c3bb740](https://github.com/BryceCapuano2020/finances/commit/c3bb740196b182e62ef2985e61bbc3fecea4a54c))
* **api:** Monarch MCP OAuth and sync ([#6](https://github.com/BryceCapuano2020/finances/issues/6)) ([e4998e1](https://github.com/BryceCapuano2020/finances/commit/e4998e167ce4ba472f71c26bed600d293da78740))
* **api:** net worth history store and route ([#17](https://github.com/BryceCapuano2020/finances/issues/17)) ([c4aeb19](https://github.com/BryceCapuano2020/finances/commit/c4aeb19f06386ad918229bd743bc19200cc8f0b5))
* **api:** Plaid Link update mode for reconnect ([#32](https://github.com/BryceCapuano2020/finances/issues/32)) ([44fe9ea](https://github.com/BryceCapuano2020/finances/commit/44fe9eaa859697f64ef5f8d86f235537b4de4972))
* **api:** Plaid source with Link, webhook and sync ([#31](https://github.com/BryceCapuano2020/finances/issues/31)) ([8095abe](https://github.com/BryceCapuano2020/finances/commit/8095abee686fc2174cbdc465b969d07cf1a77a44))
* **api:** sandbox-only test item route ([#34](https://github.com/BryceCapuano2020/finances/issues/34)) ([61561f3](https://github.com/BryceCapuano2020/finances/commit/61561f3f864f20a5cc88547a6325c9076bb3b2b1))
* **api:** SnapTrade holdings source ([#5](https://github.com/BryceCapuano2020/finances/issues/5)) ([f19c298](https://github.com/BryceCapuano2020/finances/commit/f19c298fcb3c569278063f8df751cb7208ae588d))
* **api:** sync Monarch net worth history ([#18](https://github.com/BryceCapuano2020/finances/issues/18)) ([f8f31f6](https://github.com/BryceCapuano2020/finances/commit/f8f31f694fa104903af11b4d4a5c8b60abc046a8))
* **api:** turn on the Cloudflare Access JWT check in production ([#16](https://github.com/BryceCapuano2020/finances/issues/16)) ([f473c45](https://github.com/BryceCapuano2020/finances/commit/f473c45abe74057bc4a838bfa3d44734e09755e7))
* **baseline:** ai-hedge-fund on Alpaca paper, weekly ([#8](https://github.com/BryceCapuano2020/finances/issues/8)) ([254208c](https://github.com/BryceCapuano2020/finances/commit/254208c6e67fe12daa44c8ede1944c774809c6a2))
* **baseline:** free data adapter (EDGAR + Alpaca) ([#15](https://github.com/BryceCapuano2020/finances/issues/15)) ([367604c](https://github.com/BryceCapuano2020/finances/commit/367604c8d3ab0aa1bcf1343165ecadec0e1bea53))
* **core:** budget drift, cash and hygiene detectors ([#7](https://github.com/BryceCapuano2020/finances/issues/7)) ([4f619b0](https://github.com/BryceCapuano2020/finances/commit/4f619b09a1fdbff7105c7e6f61188d3725e9f421))
* **core:** rule matching, Plaid category mapping and budget rollover ([#28](https://github.com/BryceCapuano2020/finances/issues/28)) ([095f741](https://github.com/BryceCapuano2020/finances/commit/095f74186e9d0b441f31b364be3d6a883833a015))
* Plaid contract, public webhook route and a categorize step in sync ([#27](https://github.com/BryceCapuano2020/finances/issues/27)) ([ea1db42](https://github.com/BryceCapuano2020/finances/commit/ea1db426ec63b7f3e476114816c941e3850326f8))
* production deploy behind a fail-closed Access guard ([#14](https://github.com/BryceCapuano2020/finances/issues/14)) ([87092b2](https://github.com/BryceCapuano2020/finances/commit/87092b245257a9ac57884faa28c05604ead4996e))
* shared domain contract, D1 schema and API wiring ([#2](https://github.com/BryceCapuano2020/finances/issues/2)) ([01bc046](https://github.com/BryceCapuano2020/finances/commit/01bc046146ac451f652ee5f70c365a403653ea71))
* shared LLM spend ledger with a $25 monthly cap ([#10](https://github.com/BryceCapuano2020/finances/issues/10)) ([226653b](https://github.com/BryceCapuano2020/finances/commit/226653b07885208bcfcbc7896dedd374061a36b9))
* **web:** app shell and v1 screens ([#9](https://github.com/BryceCapuano2020/finances/issues/9)) ([f1cfdc5](https://github.com/BryceCapuano2020/finances/commit/f1cfdc5e1e909d22e23f8035cad0a8920f03ec13))
* **web:** chart real net worth history ([#19](https://github.com/BryceCapuano2020/finances/issues/19)) ([950842c](https://github.com/BryceCapuano2020/finances/commit/950842cef46652a0acd5682c5144200086598500))
* **web:** Plaid Link and editors for budgets, categories, goals and rules ([#30](https://github.com/BryceCapuano2020/finances/issues/30)) ([fc71730](https://github.com/BryceCapuano2020/finances/commit/fc717308b3d14a9c11d80db4b318ffbbb79764c9))
* **web:** reconnect Plaid items in update mode ([#33](https://github.com/BryceCapuano2020/finances/issues/33)) ([37d91f2](https://github.com/BryceCapuano2020/finances/commit/37d91f2fcf3a702e1078debe53afa726ff9a2d34))


### Bug Fixes

* **api:** include Plaid in sync status ([#35](https://github.com/BryceCapuano2020/finances/issues/35)) ([86d2647](https://github.com/BryceCapuano2020/finances/commit/86d2647a708c8e47677f8720edf18f57e1309099))
* **api:** readable Monarch OAuth errors and metadata-driven registration ([#20](https://github.com/BryceCapuano2020/finances/issues/20)) ([7d880c2](https://github.com/BryceCapuano2020/finances/commit/7d880c25839d705a73dd63d2efb163de54b812fe))
* **api:** route Plaid webhooks to the Worker before static assets ([#36](https://github.com/BryceCapuano2020/finances/issues/36)) ([41e8c34](https://github.com/BryceCapuano2020/finances/commit/41e8c3470d2b52ca4f4c6b3f7753041b62eab531))
* **core:** idle cash buffer counts card spending ([#37](https://github.com/BryceCapuano2020/finances/issues/37)) ([2d20838](https://github.com/BryceCapuano2020/finances/commit/2d20838fb573b7570d1162d9c4f1a1c1916fbecb))
* **web:** correct net worth, cash flow and savings rate math ([#38](https://github.com/BryceCapuano2020/finances/issues/38)) ([25a2992](https://github.com/BryceCapuano2020/finances/commit/25a29924cab5d66322d744e2474996c2eb36bb4c))
