import json

import pytest

from . import ai


@pytest.mark.parametrize(
    "statuses", [[200], [429, 200], [401, 403, 200], [429] * 3, [400]]
)
def test_groq_failover(monkeypatch, statuses):
    monkeypatch.setenv("AI_API_KEY", "a")
    monkeypatch.setenv("AI_API_KEY_BACKUP_1", "b")
    monkeypatch.setenv("AI_API_KEY_BACKUP_2", "c")
    attempts = []

    def post(url, headers, json, timeout):
        status = statuses[len(attempts)]
        attempts.append(headers["Authorization"])
        return ai.httpx.Response(status, json={}, request=ai.httpx.Request("POST", url))

    monkeypatch.setattr(ai.httpx, "post", post)
    base = "https://api.groq.com/openai/v1"
    if statuses[-1] == 200:
        assert ai._post(base, "/chat/completions", {}) == {}
    else:
        with pytest.raises(ai.httpx.HTTPStatusError):
            ai._post(base, "/chat/completions", {})
    assert attempts == ["Bearer a", "Bearer b", "Bearer c"][: len(statuses)]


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


@pytest.mark.parametrize(
    ("message", "tasks", "notes"),
    [
        ("Do not clean today", ["Do not clean today"], []),
        ("No towels please", ["towels"], []),
        (
            "Extra towels and skip cleaning today",
            ["Extra towels and skip cleaning today"],
            [],
        ),
        ("12 towels", ["2 towels"], []),
        ("two towels", ["two towels", "two towels"], []),
        ("Send towels to room 309", ["Send towels to room 309"], []),
        ("towels or blankets", ["towels", "blankets"], []),
        ("Extra towels", [], ["Extra towels"]),
        ("Skip cleaning and bring water", [], ["Skip cleaning and bring water"]),
    ],
)
def test_unsafe_extractions_need_review(monkeypatch, message, tasks, notes):
    monkeypatch.setattr(
        ai, "extract", lambda _: {"tasks": tasks, "notes": notes, "review": False}
    )
    assert ai.interpret(message)[0] is None


def test_two_distinct_supplies(monkeypatch):
    monkeypatch.setattr(
        ai,
        "extract",
        lambda _: {
            "tasks": ["Two pillows and a blanket"],
            "notes": [],
            "review": False,
        },
    )
    result, _ = ai.interpret("Two pillows and a blanket, please.")
    assert result.tasks == ["Two pillows", "a blanket"]


def test_polite_framing_and_do_not_disturb(monkeypatch):
    payload = {
        "tasks": ["3 towels", "1 bathrobe"],
        "notes": ["Do not disturb until noon"],
        "review": False,
    }
    monkeypatch.setattr(ai, "extract", lambda _: payload)
    for start in ["I'd like", "I’d like", "I would like"]:
        result, _ = ai.interpret(
            start + " 3 towels and 1 bathrobe. Do not disturb until noon."
        )
        assert (
            result is not None
            and result.tasks == payload["tasks"]
            and result.notes == payload["notes"]
        )


@pytest.mark.parametrize(
    "message, tasks",
    [
        ("Could I have the same as last time?", ["the same as last time"]),
        ("The usual, please.", ["The usual"]),
        ("Please bring towels and pillows at 5", ["towels", "pillows at 5"]),
        ("At noon bring towels and water", ["At noon bring towels", "water"]),
        ("Towels at 5", ["Towels at 5"]),
        ("Towels and soap tomorrow", ["Towels", "soap tomorrow"]),
        ("Towels and water at 5 PM", ["Towels", "water at 5 PM"]),
    ],
)
def test_ambiguous_quotes_require_review(monkeypatch, message, tasks):
    monkeypatch.setattr(
        ai, "extract", lambda _: dict(tasks=tasks, notes=[], review=False)
    )
    assert ai.interpret(message)[0] is None


def test_reference_rules_and_clear_timed_job(monkeypatch):
    assert ai.route("The usual, please.")[1]
    assert ai.route("The usual refund, please.")[2]
    message = "Bring towels and pillows at 17:00"
    monkeypatch.setattr(
        ai, "extract", lambda _: dict(tasks=[message], notes=[], review=False)
    )
    assert ai.interpret(message)[0].tasks == [message]


def test_independent_timed_requests(monkeypatch):
    tasks = ["clean my room at 5 PM", "bring two extra water bottles"]
    monkeypatch.setattr(
        ai, "extract", lambda _: dict(tasks=tasks, notes=[], review=False)
    )
    result, _ = ai.interpret(
        "Please clean my room at 5 PM and bring two extra water bottles."
    )
    assert result.tasks == tasks


def test_clarify_single_hour():
    assert ai.clarified_message("Clean at 5", "5 AM would be great") == "Clean at 5 AM"
    assert ai.clarified_message("Clean at five", "5 in the morning") == "Clean at 5 AM"
    assert ai.clarified_message("Clean at 5", "I meant 6 p.m.") == "Clean at 6 PM"
    assert ai.clarified_message("Clean at 5", "5 AM or PM") == "5 AM or PM"
    assert ai.clarified_message("Towels at 5", "5 PM") == "Towels at 5 PM"
    assert ai.clarified_message("Towels at 5", "am") == "Towels at 5 AM"
    assert ai.clarified_message("Towels at 5", "6 PM") == "Towels at 6 PM"
    assert (
        ai.clarified_message("Towels at 5, no cleaning", "5 PM please")
        == "Towels at 5 PM, no cleaning"
    )
    assert ai.clarified_message("Towels at 5 or at 6", "PM") == "PM"


def test_question_selection(monkeypatch):
    monkeypatch.setattr(
        ai,
        "extract",
        lambda _: {"tasks": [], "notes": [], "review": True, "clarification": "choice"},
    )
    assert ai.interpret("Towels or pillows", ask_guest=True) == (
        None,
        ai.QUESTIONS["choice"],
    )
    assert ai.interpret("Towels or pillows")[1] not in ai.QUESTIONS.values()
