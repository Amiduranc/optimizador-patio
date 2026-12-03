"""Configuración común de pruebas: las métricas de prueba no tocan evidencias/metricas.csv."""
import pytest


@pytest.fixture(autouse=True)
def metricas_temporales(tmp_path, monkeypatch):
    """Redirige el CSV de métricas a un archivo temporal en cada prueba."""
    ruta = tmp_path / "metricas_prueba.csv"
    monkeypatch.setenv("METRICAS_CSV", str(ruta))
    return ruta


@pytest.fixture(scope="session")
def semilla():
    """Semilla DATOS_SINTETICOS del sistema (no modificar)."""
    from backend.app import sistema
    return sistema.semilla()


@pytest.fixture(scope="session")
def turno():
    """Turno completo calculado una sola vez por sesión de pruebas: plan, percepción, trazabilidad y KPI."""
    from backend.app import sistema
    return sistema.calcular_turno()
