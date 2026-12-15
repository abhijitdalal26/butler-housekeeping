import json

import pytest

from . import ai


@pytest.mark.parametrize("provider", ["openai", "compatible"])
def test_provider(provider, monkeypatch):
    monkeypatch.setenv("AI_PROVIDER", provider)
    monkeypatch.setenv("AI_API_KEY", "fake")
    monkeypatch.setenv("AI_BASE_URL", "https://example.invalid/v1")
    monkeypatch.setenv("AI_MODEL", "test-model")
    output = json.dumps(
        {"tasks": ["Extra towels"], "notes": ["skip cleaning today"], "review": False}
    )

    def post(url, headers, json, timeout):
        assert headers["Authorization"] == "Bearer fake"
        assert json["model"] == "test-model"
        if provider == "openai":
            assert url.endswith("/v1/responses")
            data = {"output": [{"content": [{"type": "output_text", "text": output}]}]}
        else:
            assert url.endswith("/v1/chat/completions")
            data = {"choices": [{"message": {"content": output}}]}
        return ai.httpx.Response(200, json=data, request=ai.httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", post)
    result, _ = ai.interpret("Extra towels and skip cleaning today")
    assert result.notes == ["skip cleaning today"] and result.tasks == ["Extra towels"]


@pytest.mark.parametrize(
    "answer", ["extra towels", "new pillows", "skip cleaning today"]
)
def test_partial_or_invented_output_requires_review(monkeypatch, answer):
    monkeypatch.setattr(
        ai, "extract", lambda msg: {"tasks": [answer], "notes": [], "review": False}
    )
    assert ai.interpret("Extra towels and skip cleaning today")[0] is None
