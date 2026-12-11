import pytest

from baseline.alpaca import PAPER_URL
from baseline.run import Settings, load_settings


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


def test_default_universe_is_the_eight_large_caps():
    assert load_settings(env()).universe == [
        "AAPL",
        "MSFT",
        "NVDA",
        "GOOGL",
        "AMZN",
        "META",
        "JPM",
        "XOM",
    ]


def test_universe_override_is_unrestricted():
    assert load_settings(env(BASELINE_UNIVERSE="ibm, ko")).universe == ["IBM", "KO"]


def test_data_needs_a_descriptive_user_agent_with_contact():
    from baseline.data import build_data

    with pytest.raises(KeyError):
        build_data(env())
    with pytest.raises(ValueError, match="contact"):
        build_data(env(SEC_USER_AGENT="just-a-name"))
    assert build_data(env(SEC_USER_AGENT="Example Research research@example.invalid")) is not None
