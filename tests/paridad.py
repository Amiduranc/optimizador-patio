"""Apoyo para las pruebas de paridad Python ↔ JavaScript (referencia: tests/datos/paridad_js.json)."""
from __future__ import annotations

import json
import math
from functools import lru_cache
from pathlib import Path

RUTA_REFERENCIA = Path(__file__).parent / "datos" / "paridad_js.json"


@lru_cache(maxsize=1)
def referencia() -> dict:
    return json.loads(RUTA_REFERENCIA.read_text(encoding="utf-8"))


def diferencias(a, b, ruta: str = "", tol: float = 1e-9, limite: int = 8) -> list[str]:
    """Lista las diferencias entre dos estructuras JSON (números con tolerancia; tuplas = listas)."""
    out: list[str] = []

    def rec(x, y, r):
        if len(out) >= limite:
            return
        if isinstance(x, bool) or isinstance(y, bool) or x is None or y is None:
            if x is not y:
                out.append(f"{r}: {x!r} != {y!r}")
        elif isinstance(x, (int, float)) and isinstance(y, (int, float)):
            if not math.isclose(x, y, rel_tol=tol, abs_tol=tol):
                out.append(f"{r}: {x!r} != {y!r}")
        elif isinstance(x, dict) and isinstance(y, dict):
            for k in sorted(set(x) | set(y)):
                if k not in x or k not in y:
                    out.append(f"{r}.{k}: falta en {'python' if k not in x else 'referencia'}")
                else:
                    rec(x[k], y[k], f"{r}.{k}")
        elif isinstance(x, (list, tuple)) and isinstance(y, (list, tuple)):
            if len(x) != len(y):
                out.append(f"{r}: largo {len(x)} != {len(y)}")
            for i, (p, q) in enumerate(zip(x, y)):
                rec(p, q, f"{r}[{i}]")
        elif x != y:
            out.append(f"{r}: {x!r} != {y!r}")

    rec(a, b, ruta)
    return out
