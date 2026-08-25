"""Minimal user-image protocol example for the platform."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) != 3 or sys.argv[1] != "--request-file":
        raise SystemExit("expected --request-file /request/request.json")
    request = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    if request.get("action") == "validate":
        print(json.dumps({"ok": True, "output": {"valid": True}}))
        return
    print(json.dumps({
        "ok": True,
        "output": {"safe": True, "violations": []},
        "logs": "container safety demo completed",
    }))


if __name__ == "__main__":
    main()
