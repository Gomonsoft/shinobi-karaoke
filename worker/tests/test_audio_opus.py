"""Opus a 160 kbps y `comprimir-audio` (ADR 0032)."""

import json

import audio_prueba as ap
import numpy as np
import pytest
from test_cli import ejecutar

from shinobi_worker import audio_opus
from shinobi_worker.errores import ErrorWorker


def _senal(segundos: float) -> np.ndarray:
    """Golpes y tonos que cambian: una alineación equivocada se nota."""
    rng = np.random.default_rng(7)
    n = int(segundos * ap.FS)
    t = np.arange(n) / ap.FS
    envolvente = np.repeat(rng.uniform(0.05, 1, n // 4410 + 1), 4410)[:n]
    mono = 0.4 * envolvente * np.sin(2 * np.pi * (200 + 150 * np.sin(2 * np.pi * 0.3 * t)) * t)
    return np.stack([mono, mono * 0.7], axis=1).astype(np.float32)


def test_no_desplaza_ni_una_muestra_y_dura_lo_mismo(tmp_path):
    flac = ap.flac(tmp_path / "a.flac", _senal(12.345))
    opus = tmp_path / "a.opus"
    audio_opus.comprimir(flac, opus)
    a, b = audio_opus._leer(flac)[0], audio_opus._leer(opus)[0]
    assert abs(len(a) - len(b)) <= 1
    tramo = a[200_000:248_000]
    desfases = range(-300, 301)
    mejor = max(desfases, key=lambda d: float(np.dot(tramo, b[200_000 + d : 248_000 + d])))
    assert mejor == 0
    assert opus.stat().st_size < 12.345 * 160_000 / 8 * 1.3


def test_silencio(tmp_path):
    flac = ap.flac(tmp_path / "s.flac", np.zeros((ap.FS * 3, 2), dtype=np.float32))
    audio_opus.comprimir(flac, tmp_path / "s.opus")
    assert (tmp_path / "s.opus").is_file()


@pytest.mark.parametrize("alterar", [lambda d: d[:, :-5000], lambda d: np.roll(d, 4000, axis=1)])
def test_una_copia_que_no_coincide_se_rechaza_y_se_borra(tmp_path, monkeypatch, alterar):
    flac = ap.flac(tmp_path / "a.flac", _senal(5))
    original = audio_opus._codificar
    monkeypatch.setattr(audio_opus, "_codificar", lambda d, s: original(alterar(d), s))
    with pytest.raises(ErrorWorker):
        audio_opus.comprimir(flac, tmp_path / "a.opus")
    assert not (tmp_path / "a.opus").exists()
    assert flac.is_file()


def _comando(*pares):
    archivos = [{"entrada": str(e), "salida": str(s)} for e, s in pares]
    return ejecutar("comprimir-audio", "--args", json.dumps({"archivos": archivos}))


def test_comando_todo_o_nada(tmp_path):
    a = ap.flac(tmp_path / "a.flac", ap.tono(3))
    malo = ap.texto_como_mp3(tmp_path / "b.flac")
    p, msgs = _comando((a, tmp_path / "a.opus.tmp"))
    assert p.returncode == 0, p.stderr
    assert msgs[-1]["datos"] == {"bytes": (tmp_path / "a.opus.tmp").stat().st_size}
    p, msgs = _comando((a, tmp_path / "c.tmp"), (malo, tmp_path / "d.tmp"))
    assert p.returncode == 1
    assert msgs[-1]["codigo"] == "FORMATO_NO_SOPORTADO"
    assert not (tmp_path / "c.tmp").exists() and not (tmp_path / "d.tmp").exists()
    assert a.is_file() and malo.is_file()


def test_picos_desde_opus(tmp_path):
    flac = ap.flac(tmp_path / "voz.flac", ap.tono(3))
    audio_opus.comprimir(flac, tmp_path / "voz.opus")
    p, msgs = ejecutar(
        "generar-picos",
        "--args",
        json.dumps({"entrada": str(tmp_path / "voz.opus"), "salida": str(tmp_path / "p.bin")}),
    )
    assert p.returncode == 0, p.stderr
    assert msgs[-1]["datos"]["bloques_base"] == 300
