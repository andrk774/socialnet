#!/usr/bin/env python3
"""Generate the token allowlist and a review queue; --check detects stale files."""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from gen_openapi import api_token_access

spec = json.loads((ROOT / "api/openapi.json").read_text(encoding="utf-8"))
routes, bot_scopes, denied = api_token_access()

def unspecified(node, seen=frozenset()):
    if isinstance(node, list):
        return any(unspecified(value, seen) for value in node)
    if not isinstance(node, dict):
        return False
    if "$ref" in node:
        ref = node["$ref"]
        if ref in seen:
            return False
        value = spec
        for key in ref[2:].split("/"):
            value = value[key]
        return unspecified(value, seen | {ref})
    if node.get("type") == "object" and not node.get("properties") and not isinstance(node.get("additionalProperties"), dict):
        return True
    return any(unspecified(value, seen) for value in node.values())

gaps = []
for path, operations in spec["paths"].items():
    for method, operation in operations.items():
        if method not in {"get", "post", "patch", "put", "delete"}:
            continue
        route = method.upper() + " " + path
        sections = [name for name in ("requestBody", "responses") if unspecified(operation.get(name, {}))]
        if sections:
            gaps.append({"operation": route, "sections": sections, "api_token_scope": routes.get(route)})

lines = ["# Операции сторонних API-токенов", "", "Сгенерировано из `internal/httpapi/scopes.go`: `python scripts/audit_api_contracts.py`.", "",
         f"Разрешённых шаблонов: **{len(routes)}**. Scope не отменяет проверок владельца, приватности и дополнительных ограничений бота.", "",
         "| Операция | Scope | Бот сообщества |", "| --- | --- | --- |"]
for route, scope in sorted(routes.items()):
    method, path = route.split(" ", 1)
    operation = spec["paths"][path][method.lower()]
    assert operation["x-api-token"]["scope"] == scope, route
    allowed = scope in bot_scopes and route not in denied
    assert operation["x-api-token"]["bot_allowed"] == allowed, route
    lines.append(f"| `{route}` | `{scope}` | {'Да' if allowed else 'Нет'} |")

outputs = {
    ROOT / "docs/reference/api-token-routes.md": "\n".join(lines) + "\n",
    ROOT / "docs/reference/api-contract-gaps.json": json.dumps({
        "criterion": "object without properties or typed additionalProperties; requires manual review, not automatically a defect",
        "operations": gaps,
        "scoped_operations": sum(item["api_token_scope"] is not None for item in gaps),
    }, ensure_ascii=False, indent=2) + "\n",
}
check = argparse.ArgumentParser()
check.add_argument("--check", action="store_true")
args = check.parse_args()
for path, text in outputs.items():
    if args.check:
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            raise SystemExit("Stale generated file: " + str(path.relative_to(ROOT)))
    else:
        path.write_text(text, encoding="utf-8")
print(f"{len(routes)} token routes; {len(gaps)} operations need object-schema review; "
      f"{sum(item['api_token_scope'] is not None for item in gaps)} of them accept API tokens")
