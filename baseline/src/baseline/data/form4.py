import xml.etree.ElementTree as ET

from hedge_fund.data.models import InsiderTrade


def _text(node, path):
    found = node.find(path)
    return found.text.strip() if found is not None and found.text else None


def _number(node, path):
    value = _text(node, path)
    return float(value) if value else None


def parse_form4(ticker: str, xml: str, filing_date: str) -> list[InsiderTrade]:
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return []
    owner = root.find("reportingOwner")
    if owner is None:
        return []
    name = _text(owner, "reportingOwnerId/rptOwnerName") or ""
    director = _text(owner, "reportingOwnerRelationship/isDirector") in ("1", "true")
    title = _text(owner, "reportingOwnerRelationship/officerTitle")
    trades = []
    for tx in root.iterfind("nonDerivativeTable/nonDerivativeTransaction"):
        shares = _number(tx, "transactionAmounts/transactionShares/value")
        price = _number(tx, "transactionAmounts/transactionPricePerShare/value")
        if (
            shares is not None
            and _text(tx, "transactionAmounts/transactionAcquiredDisposedCode/value") == "D"
        ):
            shares = -shares
        trades.append(
            InsiderTrade(
                ticker=ticker,
                name=name,
                filing_date=filing_date,
                is_board_director=director,
                title=title,
                transaction_date=_text(tx, "transactionDate/value"),
                transaction_type=_text(tx, "transactionCoding/transactionCode"),
                transaction_shares=shares,
                transaction_price_per_share=price,
                transaction_value=shares * price
                if shares is not None and price is not None
                else None,
                shares_owned_after_transaction=_number(
                    tx, "postTransactionAmounts/sharesOwnedFollowingTransaction/value"
                ),
                security_title=_text(tx, "securityTitle/value"),
            )
        )
    return trades
