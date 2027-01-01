"""Production deployment controls and failure modes."""

import pytest

from server import config


def test_integer_limits(monkeypatch):
    name = "TWINSPACE_TEST_LIMIT"
    monkeypatch.delenv(name, raising=False)
    assert config.integer(name, 40) == 40
    monkeypatch.setenv(name, " 9 ")
    assert config.integer(name, 1, maximum=9) == 9
    for bad in ("", "-1", "one", "1.5", "0", "10", "１", "9" * 5000):
        monkeypatch.setenv(name, bad)
        with pytest.raises(ValueError, match=name):
            config.integer(name, 1, maximum=9)
