from baseline.data.fetch import Fetcher


class Reply:
    def __init__(self, payload):
        self.payload = payload
        self.text = str(payload)

    def raise_for_status(self):
        pass

    def json(self):
        return self.payload


class Session:
    def __init__(self):
        self.headers = {}
        self.calls = []

    def get(self, url, **kwargs):
        self.calls.append((url, kwargs))
        return Reply({"n": len(self.calls)})


def fetcher(session, ticks, **kw):
    queue = list(ticks)

    def clock():
        return queue.pop(0) if len(queue) > 1 else queue[0]

    sleeps = []
    f = Fetcher(
        session,
        user_agent="Test Agent test@example.invalid",
        clock=clock,
        sleep=sleeps.append,
        **kw,
    )
    return f, sleeps


def test_sends_the_user_agent():
    session = Session()
    f, _ = fetcher(session, [0.0])
    f.json("https://data.sec.gov/x")
    assert session.headers["User-Agent"] == "Test Agent test@example.invalid"


def test_caches_identical_requests_within_a_run():
    session = Session()
    f, _ = fetcher(session, [0.0, 1.0])
    assert f.json("https://data.sec.gov/x", {"a": 1}) == f.json("https://data.sec.gov/x", {"a": 1})
    assert len(session.calls) == 1


def test_different_params_are_different_requests():
    session = Session()
    f, _ = fetcher(session, [0.0, 1.0])
    f.json("https://data.sec.gov/x", {"a": 1})
    f.json("https://data.sec.gov/x", {"a": 2})
    assert len(session.calls) == 2


def test_stays_under_ten_requests_a_second():
    session = Session()
    f, sleeps = fetcher(session, [0.0, 0.0, 0.0])
    for i in range(3):
        f.json(f"https://data.sec.gov/{i}")
    assert len(sleeps) == 2
    assert all(s >= 0.1 for s in sleeps)


def test_does_not_sleep_when_requests_are_spread_out():
    session = Session()
    f, sleeps = fetcher(session, [0.0, 5.0])
    f.json("https://data.sec.gov/a")
    f.json("https://data.sec.gov/b")
    assert sleeps == []


def test_text_is_cached_too():
    session = Session()
    f, _ = fetcher(session, [0.0, 1.0])
    f.text("https://www.sec.gov/a.xml")
    f.text("https://www.sec.gov/a.xml")
    assert len(session.calls) == 1
