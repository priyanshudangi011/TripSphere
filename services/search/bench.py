"""Benchmark the deterministic ranker on a full synthetic catalog."""
import json
import statistics
import time

from search.dataset import PROPERTIES
from search.ranking import rank


def main() -> None:
    candidates = list(PROPERTIES)
    iterations = 3000
    result = rank(candidates, requested_amenities=("pool",), limit=10)
    assert len(result) == 10
    assert all(left.score >= right.score for left, right in zip(result, result[1:]))
    rates = []
    for _ in range(5):
        started = time.perf_counter()
        for _ in range(iterations):
            rank(candidates, requested_amenities=("pool",), limit=10)
        rates.append(iterations / (time.perf_counter() - started))
    print(json.dumps({
        "candidates": len(candidates),
        "queriesPerRun": iterations,
        "runs": len(rates),
        "medianQueriesPerSecond": round(statistics.median(rates), 1),
        "topResult": result[0].to_dict(),
    }, indent=2))


if __name__ == "__main__":
    main()
