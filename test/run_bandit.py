"""Scan first-party backend code and save the results under test/results."""

from pathlib import Path
import subprocess
import sys


TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
BACKEND_DIR = PROJECT_ROOT / "backend"
RESULTS_DIR = TEST_DIR / "results"


def main() -> int:
    if not BACKEND_DIR.is_dir():
        print(f"Backend directory not found: {BACKEND_DIR}", file=sys.stderr)
        return 2

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)

    # Resolve paths from this script, so the command works from any directory.
    scan_target = BACKEND_DIR.relative_to(PROJECT_ROOT).as_posix()
    excluded = [
        BACKEND_DIR / name
        for name in ("tests", "test", ".pytest_cache", ".venv", "venv", "__pycache__")
    ]
    exclude_arg = ",".join(
        path.relative_to(PROJECT_ROOT).as_posix() for path in excluded
    )
    statuses = []

    for output_format in ("json", "txt"):
        output = RESULTS_DIR / f"bandit-current.{output_format}"
        output.unlink(missing_ok=True)  # Prevent a failed rerun leaving stale evidence.
        output_arg = output.relative_to(PROJECT_ROOT).as_posix()
        command = [
            sys.executable,
            "-m",
            "bandit",
            "-r",
            scan_target,
            "-x",
            exclude_arg,
            "-f",
            output_format,
            "-o",
            output_arg,
        ]
        print("Running:", " ".join(command), flush=True)
        result = subprocess.run(command, cwd=PROJECT_ROOT, check=False)
        if not output.is_file():
            print(f"Bandit did not create {output}", file=sys.stderr)
            return 2
        print(f"Saved {output} (exit code {result.returncode})", flush=True)
        statuses.append(result.returncode)
        if result.returncode not in (0, 1):
            return result.returncode

    if any(status == 1 for status in statuses):
        print("Bandit reported findings. Review them before committing the results.")
        return 1
    print("Bandit completed without reported findings.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
