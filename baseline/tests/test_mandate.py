from pathlib import Path

from hedge_fund.fund import load_spec

MANDATE = Path(__file__).parent.parent / "mandate.yaml"


def test_mandate_is_a_valid_unlevered_long_only_spec():
    spec = load_spec(MANDATE)
    assert spec.benchmark == "SPY"
    assert spec.rebalance == "weekly"
    assert spec.risk.max_position_pct <= 0.20
    assert spec.risk.max_gross_exposure <= 1.0
    assert all(s.blend.mode == "long_only" for s in spec.strategies)
