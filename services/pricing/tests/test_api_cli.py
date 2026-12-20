import json
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient

from pricing.app import app
from pricing.cli import main as cli_main

client = TestClient(app)
SAMPLE = {"baseRate": "4500.00", "checkIn": "2026-12-24",
          "checkOut": "2026-12-28", "guests": 3, "rooms": 1,
          "occupancyRate": "0.82", "extraBeds": 1, "promoCode": "TRIP10"}


def test_health_and_ready():
    for path in ("/health", "/ready"):
        r = client.get(path)
        assert r.status_code == 200
        body = r.json()
        assert body["success"] is True
        assert body["data"]["rulesVersion"] == "v1"
        assert r.headers["x-request-id"] == body["meta"]["requestId"]


def test_quote_endpoint_matches_sample():
    r = client.post("/quote", json=SAMPLE,
                    headers={"x-request-id": "req-test-1"})
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["total"] == "36609.30"
    assert data["promoDiscount"] == "3000.00"  # cap
    assert data["nightCount"] == 4
    assert r.json()["meta"]["requestId"] == "req-test-1"


def test_quote_accepts_json_number_money_via_str():
    r = client.post("/quote", json={**SAMPLE, "baseRate": 4500.0,
                                    "occupancyRate": 0.82})
    assert r.status_code == 200
    assert r.json()["data"]["total"] == "36609.30"


def test_cancellation_endpoint():
    r = client.post("/cancellation-quote", json={
        "checkIn": "2026-04-20", "cancelOn": "2026-04-15",
        "amountPaid": "11700.00", "roomTotal": "10000.00"})
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["tier"] == "25_percent" and data["refund"] == "8775.00"


def test_malformed_input_422_envelope():
    for payload in ({}, {"baseRate": "abc"}, {**SAMPLE, "guests": 0},
                    {**SAMPLE, "checkIn": "24-12-2026"},
                    {**SAMPLE, "unexpected": 1}):
        r = client.post("/quote", json=payload)
        assert r.status_code == 422, payload
        body = r.json()
        assert body["success"] is False
        assert body["error"]["code"] == "VALIDATION_ERROR"


def test_domain_error_400_envelope():
    r = client.post("/quote", json={**SAMPLE, "promoCode": "BOGUS"})
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "PRICING_ERROR"
    r = client.post("/quote", json={**SAMPLE, "checkOut": "2026-12-24"})
    assert r.status_code == 400


def test_cli_file_and_stdin(tmp_path, capsys, monkeypatch):
    p = tmp_path / "in.json"
    p.write_text(json.dumps(SAMPLE))
    assert cli_main(["quote", "--input", str(p)]) == 0
    assert json.loads(capsys.readouterr().out)["total"] == "36609.30"

    import io
    monkeypatch.setattr(sys, "stdin", io.StringIO(json.dumps(SAMPLE)))
    assert cli_main(["quote"]) == 0
    assert json.loads(capsys.readouterr().out)["total"] == "36609.30"


def test_cli_malformed_returns_2(tmp_path, capsys):
    p = tmp_path / "bad.json"
    p.write_text("{not json")
    assert cli_main(["quote", "--input", str(p)]) == 2
    assert "PRICING_ERROR" in capsys.readouterr().err


def test_sample_output_file_matches_engine():
    root = Path(__file__).resolve().parents[1]
    expected = json.loads((root / "sample_output.json").read_text())
    proc = subprocess.run(
        [sys.executable, "-m", "pricing.cli", "quote", "--input",
         str(root / "sample_input.json")],
        capture_output=True, text=True, cwd=root, check=True)
    assert json.loads(proc.stdout) == expected
