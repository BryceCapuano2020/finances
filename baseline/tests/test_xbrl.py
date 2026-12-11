import pytest
from synthetic import company_facts

from baseline.data.xbrl import quarterly_metrics

FACTS = company_facts()
PRICE = 87.6


def price_on(_day):
    return PRICE


def rows(as_of="2026-12-11", facts=FACTS):
    return quarterly_metrics("EXMP", facts, as_of, price_on)


def test_builds_ttm_rows_newest_first():
    out = rows()
    assert len(out) == 9
    assert [r.report_period for r in out][:2] == ["2025-12-31", "2025-09-30"]
    assert all(r.period == "ttm" for r in out)


def test_ttm_ratios_for_the_latest_quarter():
    r = rows()[0]
    assert r.net_margin == pytest.approx(438 / 4380)
    assert r.gross_margin == pytest.approx(1676 / 4380)
    assert r.operating_margin == pytest.approx((600 + 38) / 4380)
    assert r.return_on_equity == pytest.approx(438 / 5000)
    assert r.debt_to_equity == pytest.approx(0.2)
    assert r.current_ratio == pytest.approx(2.0)
    assert r.earnings_per_share == pytest.approx(4.38)
    assert r.book_value_per_share == pytest.approx(50.0)
    assert r.free_cash_flow_per_share == pytest.approx((838 - 200) / 100)
    assert r.revenue_growth == pytest.approx(4380 / 4220 - 1)


def test_market_cap_and_pe_use_the_price_at_filing():
    r = rows()[0]
    assert r.market_cap == pytest.approx(PRICE * 100)
    assert r.price_to_earnings_ratio == pytest.approx(PRICE / 4.38)


def test_filing_date_is_the_date_the_data_became_public():
    assert rows()[0].filing_date == "2026-03-01"


def test_point_in_time_hides_unfiled_quarters():
    out = rows(as_of="2026-02-15")
    assert out[0].report_period == "2025-09-30"


def test_point_in_time_uses_the_value_known_at_the_time():
    facts = company_facts()
    gaap = facts["facts"]["us-gaap"]["NetIncomeLoss"]["units"]["USD"]
    q = next(e for e in gaap if e["fp"] == "FY" and e["end"] == "2025-12-31")
    gaap.append({**q, "val": q["val"] + 1000, "filed": "2026-06-01"})
    assert rows("2026-05-01", facts)[0].net_margin == pytest.approx(438 / 4380)
    later = quarterly_metrics("EXMP", facts, "2026-12-11", price_on)
    assert later[0].net_margin == pytest.approx(1438 / 4380)


def test_missing_tags_leave_fields_empty_not_wrong():
    facts = company_facts()
    for tag in ("GrossProfit", "AssetsCurrent", "LiabilitiesCurrent"):
        del facts["facts"]["us-gaap"][tag]
    r = rows(facts=facts)[0]
    assert r.gross_margin is None
    assert r.current_ratio is None
    assert r.net_margin is not None


def test_gross_profit_falls_back_to_revenue_less_cost():
    facts = company_facts()
    gaap = facts["facts"]["us-gaap"]
    cost = {"units": {"USD": []}}
    for e in gaap["GrossProfit"]["units"]["USD"]:
        rev = next(
            x
            for x in gaap["RevenueFromContractWithCustomerExcludingAssessedTax"]["units"]["USD"]
            if x["start"] == e["start"] and x["end"] == e["end"]
        )
        cost["units"]["USD"].append({**e, "val": rev["val"] - e["val"]})
    del gaap["GrossProfit"]
    gaap["CostOfRevenue"] = cost
    assert rows(facts=facts)[0].gross_margin == pytest.approx(1676 / 4380)


def test_no_facts_gives_no_rows():
    assert quarterly_metrics("EXMP", {"facts": {"us-gaap": {}}}, "2026-12-11", price_on) == []


def test_unpriced_dates_leave_market_fields_empty():
    r = quarterly_metrics("EXMP", FACTS, "2026-12-11", lambda _d: None)[0]
    assert r.market_cap is None
    assert r.price_to_earnings_ratio is None
    assert r.net_margin is not None
