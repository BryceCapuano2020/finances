from baseline.guardrails import Order, plan_orders, target_cents

EQUITY = 10_000_000


def test_caps_each_position_at_twenty_percent():
    targets = target_cents({"AAA": 0.9, "BBB": 0.1}, EQUITY)
    assert targets["AAA"] == 2_000_000
    assert targets["BBB"] == 1_000_000


def test_drops_shorts_and_zero_weights():
    assert target_cents({"AAA": -0.3, "BBB": 0.0, "CCC": 0.1}, EQUITY) == {"CCC": 1_000_000}


def test_total_exposure_never_exceeds_equity():
    weights = {s: 0.2 for s in "ABCDEFG"}
    targets = target_cents(weights, EQUITY)
    assert sum(targets.values()) <= EQUITY
    assert max(targets.values()) <= 2_000_000


def test_orders_move_holdings_to_target():
    orders = plan_orders(
        {"AAA": 1_000_000, "BBB": 500_000}, {"AAA": 600_000, "BBB": 800_000}, EQUITY
    )
    assert sorted(orders, key=lambda o: o.symbol) == [
        Order("AAA", "buy", 400_000),
        Order("BBB", "sell", 300_000),
    ]


def test_sells_what_is_no_longer_targeted():
    assert plan_orders({}, {"ZZZ": 700_000}, EQUITY) == [Order("ZZZ", "sell", 700_000)]


def test_covers_a_short_held_by_mistake():
    assert plan_orders({}, {"ZZZ": -300_000}, EQUITY) == [Order("ZZZ", "buy", 300_000)]


def test_sells_are_submitted_before_buys():
    orders = plan_orders({"AAA": 1_000_000}, {"BBB": 1_000_000}, EQUITY)
    assert [o.side for o in orders] == ["sell", "buy"]


def test_turnover_is_scaled_to_half_of_equity():
    targets = {s: 2_000_000 for s in ("A", "B", "C", "D", "E")}
    orders = plan_orders(targets, {}, EQUITY)
    assert sum(o.notional_cents for o in orders) <= EQUITY // 2
    assert all(o.notional_cents == 1_000_000 for o in orders)


def test_turnover_counts_both_sides():
    targets = {"AAA": 2_000_000, "BBB": 2_000_000, "CCC": 2_000_000}
    held = {"XXX": 2_000_000, "YYY": 2_000_000, "ZZZ": 2_000_000}
    orders = plan_orders(targets, held, EQUITY)
    assert sum(o.notional_cents for o in orders) <= EQUITY // 2


def test_buys_never_exceed_cash_plus_sells():
    held = {"AAA": 3_000_000}
    targets = target_cents({"AAA": 0.2, "BBB": 0.2, "CCC": 0.2, "DDD": 0.2, "EEE": 0.2}, EQUITY)
    orders = plan_orders(targets, held, EQUITY)
    cash = EQUITY - sum(held.values())
    buys = sum(o.notional_cents for o in orders if o.side == "buy")
    sells = sum(o.notional_cents for o in orders if o.side == "sell")
    assert buys <= cash + sells


def test_ignores_dust():
    assert plan_orders({"AAA": 500_050}, {"AAA": 500_000}, EQUITY) == []


def test_no_orders_when_already_at_target():
    assert plan_orders({"AAA": 1_000_000}, {"AAA": 1_000_000}, EQUITY) == []
