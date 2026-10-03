"""Worst-case token and spend estimate for POST /api/plants.

    python -m plants.estimate_cost --in-price 1.00 --out-price 5.00      # USD per million tokens

Prices are NOT built in: copy them from your provider's pricing page. Input tokens are estimated
from characters (chars / 3.5), which is a rough, slightly pessimistic rule of thumb. Replace the
estimate with measured numbers once real traffic exists:

    SELECT avg(tokens_in), avg(tokens_out), sum(tokens_in), sum(tokens_out)
    FROM plant_requests WHERE tokens_in IS NOT NULL AND created_at > now() - interval '1 day';
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from plants.catalog import load_catalog  # noqa: E402
from plants.config import load_settings  # noqa: E402
from plants.prompt import SYSTEM_PROMPT, build_user_message  # noqa: E402
from plants.schemas import OUTPUT_SCHEMA, PlantRequest  # noqa: E402

CHARS_PER_TOKEN = 3.5


def worst_case_input_tokens() -> int:
    cat = load_catalog()
    worst = 0
    for space in ("bed", "plot", "pots"):
        req = PlantRequest(space=space, nearServiceLines=False, underPowerLines=False, description="x" * 500)
        chars = len(SYSTEM_PROMPT) + len(build_user_message(req, cat.filter(space, False, False), load_settings().compact_candidates)) + len(json.dumps(OUTPUT_SCHEMA))
        worst = max(worst, chars)
    return round(worst / CHARS_PER_TOKEN)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-price", type=float, required=True, help="USD per 1M input tokens")
    ap.add_argument("--out-price", type=float, required=True, help="USD per 1M output tokens")
    a = ap.parse_args()
    s = load_settings()
    tin, tout = worst_case_input_tokens(), s.max_tokens
    per_call = (tin * a.in_price + tout * a.out_price) / 1e6
    # The daily cap counts requests, and a request may make 2 model calls (one retry).
    daily = s.daily_cap * 2 * per_call
    print(f"worst-case tokens per model call : {tin} in + {tout} out")
    print(f"worst-case per request (2 calls) : {2 * tin} in + {2 * tout} out")
    print(f"typical request (1 call, ~150 out): {tin} in + 150 out")
    print(f"worst-case spend per request     : ${2 * per_call:.4f}")
    print(f"worst-case spend per day         : ${daily:.2f} (cap {s.daily_cap} requests x 2 calls)")


if __name__ == "__main__":
    main()
