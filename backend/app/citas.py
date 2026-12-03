"""Registro y validación de citas de camiones y de movimientos internos (DERCAS P.09–P.11).

Una cita es un diccionario con, al menos: ``tipo`` (INGRESO, RETIRO, TRASLADO_MR, PTI), ``clase``
(EXTERNA = camión de un transportista; INTERNA = movimiento propio del depósito) y ``ventana`` (hora de inicio
del slot). Misma lógica que frontend/js/motores/citas.js; la paridad se verifica en tests/test_citas.py.
"""
from __future__ import annotations

from backend.app.iso6346 import es_valido, normalizar
from backend.app.utiles import a_fijo

REEFER = ["45R1", "22R1", "42R1"]
ESTADO_TXT = {"BL": "Bloqueado / hold", "DM": "Dañado", "RP": "En reparación"}
SIN_CUPO = "No hay disponibilidad en el horario seleccionado. Elija otro slot."


def _legible(cid: str) -> str:
    return f"{cid[:4]} {cid[4:10]} {cid[10]}" if len(cid) == 11 else cid


def contexto(ventanas: list[str], cupo_por_ventana: int, citas: list[dict], contenedores: list[dict]) -> dict:
    """Arma el contexto de validación: ventanas, cupo, citas activas y gemelo indexado por contenedor."""
    return {"ventanas": ventanas, "cupo_por_ventana": cupo_por_ventana, "citas": citas,
            "gemelo": {c["contenedor"]: c for c in contenedores}}


def validar(cita: dict, ctx: dict) -> tuple[bool, list[str]]:
    """Devuelve (es_valida, errores). Los errores están redactados para mostrarse al usuario."""
    errs: list[str] = []
    tipo = cita.get("tipo")
    externa = (cita.get("clase") or "EXTERNA") == "EXTERNA"
    falt = [k for k in ("tipo", "ventana") if not cita.get(k)]
    if externa:
        falt += [k for k in ("transportista", "placa") if not cita.get(k)]
    if tipo in ("INGRESO", "PTI", "TRASLADO_MR") and not cita.get("contenedor"):
        falt.append("contenedor")
    if falt:
        errs.append(f"Faltan datos obligatorios: {', '.join(falt)}.")
    cid = normalizar(cita.get("contenedor") or "")
    if cid and not es_valido(cid):
        errs.append(f"El número de contenedor {cid} no cumple formato o dígito verificador.")
    v = cita.get("ventana")
    if v and v not in ctx["ventanas"]:
        errs.append(SIN_CUPO)
    elif v and sum(1 for c in ctx["citas"] if c.get("ventana") == v) >= ctx["cupo_por_ventana"]:
        errs.append(SIN_CUPO)
    if externa and cita.get("placa"):
        ref = cita.get("contenedor") or cita.get("booking")
        if any(c.get("placa") == cita["placa"] and c.get("ventana") == v
               and (c.get("contenedor") or c.get("booking")) == ref for c in ctx["citas"]):
            errs.append(f"Ya existe una cita activa para {cita['placa']}/{ref} en la ventana seleccionada.")
    if tipo == "RETIRO" and not cid and not (cita.get("booking") and cita.get("naviera")):
        errs.append("Para Pick-up es obligatorio adjuntar release/booking y línea naviera.")
    if tipo == "PTI" and cita.get("tipo_iso") not in REEFER:
        errs.append(f"El contenedor {_legible(cid)} no está habilitado para esta operación "
                    "(estado: no es reefer; PTI solo aplica a reefer).")
    g = ctx["gemelo"].get(cid) if cid else None
    if tipo in ("RETIRO", "TRASLADO_MR", "PTI") and cid:
        if not g:
            errs.append(f"El contenedor {_legible(cid)} no se encuentra en el gemelo del patio.")
        elif tipo == "RETIRO" and g.get("condicion") in ESTADO_TXT:
            errs.append(f"El contenedor {_legible(cid)} no está habilitado para esta operación "
                        f"(estado: {ESTADO_TXT[g['condicion']]}).")
    if tipo == "INGRESO" and g:
        errs.append(f"El contenedor {_legible(cid)} ya figura dentro del patio ({g.get('posicion')}).")
    return (not errs, errs)


def conflictos(por_id: dict[str, dict], plan: list[dict], meta: float = 40) -> list[dict]:
    """Conflictos del plan frente a las citas: no atendidas, fuera de ventana, TTT sobre la meta y urgentes postergadas."""
    out: list[dict] = []
    vistos: list[str] = []
    for p in plan:
        c = por_id[p["cita"]]
        if p["estado"] != "PLANIFICADA":
            out.append({"cita": c["id"], "tipo": "NO_ATENDIDA",
                        "detalle": "El motor no encuentra contenedor o ubicación para esta cita."})
            continue
        if p.get("fuera_ventana"):
            out.append({"cita": c["id"], "tipo": "FUERA_DE_VENTANA",
                        "detalle": f"Terminaría después de su ventana {c['ventana']}–{c['ventana_fin']}."})
        if p.get("ttt") is not None and p["ttt"] > meta:
            out.append({"cita": c["id"], "tipo": "TTT_SOBRE_META",
                        "detalle": f"El camión estaría {a_fijo(p['ttt'], 0)} min en el depósito (meta {meta:g})."})
        if c.get("prioridad") == "Urgente" and any(
                por_id[x].get("ventana") == c.get("ventana") and por_id[x].get("prioridad") != "Urgente"
                and por_id[x]["hora_llegada"] > c["hora_llegada"] for x in vistos):
            out.append({"cita": c["id"], "tipo": "URGENTE_POSTERGADA",
                        "detalle": "Cita urgente atendida después de citas normales que llegaron más tarde en su misma ventana."})
        vistos.append(c["id"])
    return out
