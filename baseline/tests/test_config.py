import pytest

from baseline.alpaca import PAPER_URL
from baseline.run import FREE_TICKERS, Settings, load_settings


def env(**over):
    return {"ALPACA_API_KEY_ID": "k", "ALPACA_API_SECRET_KEY": "s", **over}


def test_defaults(tmp_path):
    cfg = load_settings(env())
    assert cfg.max_run_usd == 2.0
    assert "SPY" not in cfg.universe
    assert cfg.model


def test_env_overrides(tmp_path):
    cfg = load_settings(
        env(
            MAX_RUN_USD="0.5",
            BASELINE_UNIVERSE="aapl, nvda",
            BASELINE_MODEL="m",
            STATE_PATH=str(tmp_path / "s.json"),
        )
    )
    assert isinstance(cfg, Settings)
    assert cfg.max_run_usd == 0.5
    assert cfg.universe == ["AAPL", "NVDA"]
    assert cfg.model == "m"
    assert cfg.state_path == tmp_path / "s.json"


def test_non_paper_base_url_is_refused():
    from baseline.run import build_broker

    with pytest.raises(ValueError, match="paper"):
        build_broker(env(ALPACA_BASE_URL="https://api.alpaca.markets"))
    assert build_broker(env(ALPACA_BASE_URL=PAPER_URL)) is not None


def test_default_universe_is_the_free_list():
    assert set(load_settings(env()).universe) == FREE_TICKERS


def test_universe_overrides_are_limited_to_the_free_list():
    with pytest.raises(ValueError, match="IBM"):
        load_settings(env(BASELINE_UNIVERSE="AAPL,IBM"))
