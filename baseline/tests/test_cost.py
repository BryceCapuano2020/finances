import pytest

from baseline.cost import BudgetExceeded, ensure_within, estimate_usd


def test_estimate_scales_with_tickers_and_analysts():
    one = estimate_usd(1, 1, price_in=5.0, price_out=25.0, tokens_in=1_000_000, tokens_out=100_000)
    assert one == pytest.approx(7.5)
    assert estimate_usd(4, 3, 5.0, 25.0, 1_000_000, 100_000) == pytest.approx(7.5 * 12)


def test_default_run_estimate_is_positive():
    assert estimate_usd(8, 3, 5.0, 25.0) > 0


def test_within_budget_passes():
    ensure_within(1.99, 2.00)
    ensure_within(2.00, 2.00)


def test_over_budget_aborts():
    with pytest.raises(BudgetExceeded, match=r"2\.01"):
        ensure_within(2.01, 2.00)
