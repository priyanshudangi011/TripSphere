"""Benchmark: quotes/sec for the pure engine. Prints measured numbers.

Usage: .venv/bin/python bench.py [--iterations 20000]
Writes bench_results.json next to this file with the actual measured run.
"""
from __future__ import annotations

import argparse
import json
import platform
import statistics
import time
from datetime import date
from decimal import Decimal
from pathlib import Path

from pricing.engine import QuoteRequest, quote

SAMPLE = QuoteRequest(
    base_rate=Decimal("4500.00"), check_in=date(2026, 12, 24),
    check_out=date(2026, 12, 28), guests=3, rooms=1,
    occupancy_rate=Decimal("0.82"), extra_beds=1, promo_code="TRIP10")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--iterations", type=int, default=20000)
    parser.add_argument("--rounds", type=int, default=5)
    args = parser.parse_args()

    quote(SAMPLE)  # warm-up
    per_round_qps: list[float] = []
    for _ in range(args.rounds):
        start = time.perf_counter()
        for _ in range(args.iterations):
            quote(SAMPLE)
        elapsed = time.perf_counter() - start
        per_round_qps.append(args.iterations / elapsed)

    result = {
        "benchmark": "pricing.quote (4-night, promo, occupancy, extra bed)",
        "iterationsPerRound": args.iterations,
        "rounds": args.rounds,
        "quotesPerSecondPerRound": [round(q, 1) for q in per_round_qps],
        "quotesPerSecondMedian": round(statistics.median(per_round_qps), 1),
        "quotesPerSecondBest": round(max(per_round_qps), 1),
        "python": platform.python_version(),
        "platform": platform.platform(),
    }
    print(json.dumps(result, indent=2))
    Path(__file__).with_name("bench_results.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
