"""Run the current report-validation tests and save JUnit XML under test/results."""

from pathlib import Path
import subprocess
import sys


TEST_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = TEST_DIR.parent
TEST_FILE = TEST_DIR / "test_report_validation.py"
RESULTS_DIR = TEST_DIR / "results"


def main() -> int:
    if not TEST_FILE.is_file():
        print(f"Test file not found: {TEST_FILE}", file=sys.stderr)
        return 2

    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    report = RESULTS_DIR / "pytest-security-results.xml"
    report.unlink(missing_ok=True)  # Prevent a failed rerun leaving stale evidence.
    command = [
        sys.executable,
        "-B",
        "-m",
        "pytest",
        "-p",
        "no:cacheprovider",
        TEST_FILE.relative_to(PROJECT_ROOT).as_posix(),
        "-v",
        "--tb=short",
        f"--junitxml={report.relative_to(PROJECT_ROOT).as_posix()}",
    ]
    print("Running:", " ".join(command), flush=True)
    result = subprocess.run(command, cwd=PROJECT_ROOT, check=False)
    print(f"pytest exit code: {result.returncode}", flush=True)
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
