"""Pruebas del registro de métricas."""
import pytest

from backend.app.metricas import ENCABEZADOS, consultar_metricas, registrar_metrica


def test_registra_con_encabezados_y_filtra(metricas_temporales):
    registrar_metrica("prueba_a", 1.5, "DATOS_SINTETICOS", "nota")
    registrar_metrica("prueba_b", 2)
    contenido = metricas_temporales.read_text(encoding="utf-8").splitlines()
    assert contenido[0] == ",".join(ENCABEZADOS)
    filas = consultar_metricas(metrica="prueba_a")
    assert len(filas) == 1 and filas[0]["valor"] == "1.5"
    assert "T" in filas[0]["fecha_iso8601"]  # ISO 8601


def test_rechaza_encabezados_invalidos(metricas_temporales):
    metricas_temporales.write_text("a,b,c\n", encoding="utf-8")
    with pytest.raises(ValueError):
        registrar_metrica("x", 1)
