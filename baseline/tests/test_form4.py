from synthetic import FORM4

from baseline.data.form4 import parse_form4


def test_parses_a_sale():
    (trade,) = parse_form4("EXMP", FORM4, "2026-03-05")
    assert trade.ticker == "EXMP"
    assert trade.name == "Doe Jane"
    assert trade.title == "CFO"
    assert trade.is_board_director is True
    assert trade.filing_date == "2026-03-05"
    assert trade.transaction_date == "2026-03-03"
    assert trade.transaction_type == "S"
    assert trade.transaction_shares == -1000
    assert trade.transaction_price_per_share == 50.5
    assert trade.transaction_value == -50500
    assert trade.shares_owned_after_transaction == 9000


def test_bad_xml_yields_nothing():
    assert parse_form4("EXMP", "<oops", "2026-03-05") == []
