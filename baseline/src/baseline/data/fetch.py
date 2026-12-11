import json
import time

MIN_INTERVAL = 0.11


class Fetcher:
    def __init__(self, session, user_agent, clock=time.monotonic, sleep=time.sleep):
        self.session = session
        self.session.headers["User-Agent"] = user_agent
        self.clock = clock
        self.sleep = sleep
        self.cache: dict[tuple, object] = {}
        self.last = None

    def _get(self, url, params):
        key = (url, json.dumps(params, sort_keys=True))
        if key not in self.cache:
            if self.last is not None:
                wait = MIN_INTERVAL - (self.clock() - self.last)
                if wait > 0:
                    self.sleep(wait)
            self.last = self.clock()
            response = self.session.get(url, params=params, timeout=30)
            response.raise_for_status()
            self.cache[key] = response
        return self.cache[key]

    def json(self, url, params=None):
        return self._get(url, params).json()

    def text(self, url, params=None):
        return self._get(url, params).text
