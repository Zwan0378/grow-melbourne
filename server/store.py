"""Storage boundary. Swap in a database by implementing these five methods.

存储边界。实现这五个方法即可换成真正的数据库。
"""
import json
import threading
from pathlib import Path
from typing import Protocol


class ReportStore(Protocol):
    def add_report(self, report: dict) -> str:
        ...

    def all_reports(self) -> list[dict]:
        ...

    def add_support(self, spot_id: str, client: str) -> bool:
        ...

    def remove_support(self, spot_id: str, client: str) -> bool:
        ...

    def supports(self) -> dict[str, int]:
        ...


class JsonReportStore:
    def __init__(self, path: Path, seed: Path | None = None):
        self.path = path
        self.lock = threading.Lock()
        if not path.exists():
            reports = json.loads(seed.read_text(encoding="utf-8"))["reports"] if seed else []
            self._write({"reports": reports, "supports": {}, "counter": len(reports)})

    def _read(self) -> dict:
        return json.loads(self.path.read_text(encoding="utf-8"))

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(data, indent=1), encoding="utf-8")

    def add_report(self, report: dict) -> str:
        with self.lock:
            data = self._read()
            data["counter"] += 1
            reference = f"GM-{data['counter']:04d}"
            data["reports"].append({**report, "reference": reference})
            self._write(data)
            return reference

    def all_reports(self) -> list[dict]:
        return self._read()["reports"]

    def add_support(self, spot_id: str, client: str) -> bool:
        with self.lock:
            data = self._read()
            seen = data.setdefault("supporters", {}).setdefault(spot_id, [])
            if client in seen:
                return False
            seen.append(client)
            data["supports"][spot_id] = data["supports"].get(spot_id, 0) + 1
            self._write(data)
            return True

    def remove_support(self, spot_id: str, client: str) -> bool:
        with self.lock:
            data = self._read()
            seen = data.setdefault("supporters", {}).setdefault(spot_id, [])
            if client not in seen:
                return False
            seen.remove(client)
            data["supports"][spot_id] = max(0, data["supports"].get(spot_id, 0) - 1)
            self._write(data)
            return True

    def supports(self) -> dict[str, int]:
        return self._read()["supports"]
