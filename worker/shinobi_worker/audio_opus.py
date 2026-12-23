"""Audio en Opus a 160 kbps y comando `comprimir-audio` (ADR 0032).

`comprimir` es la única vía que puede preceder al borrado de un FLAC: codifica, vuelve a decodificar
lo escrito y lo compara con el original (duración y contenido alineado).
"""

from __future__ import annotations

import errno
from fractions import Fraction
from pathlib import Path
from typing import Any

import av
import av.error
import numpy as np
import soundfile as sf

from . import protocolo
from .errores import ArgumentosNoValidos, ErrorWorker

BIT_RATE = 160_000
FRECUENCIA = 48000
CANALES = 2
_BLOQUE = 960
#: Diferencia máxima de duración entre el original y el Opus.
_TOLERANCIA_S = 0.02
#: Por debajo de este nivel (RMS) la pista es silencio y la correlación no dice nada.
_SILENCIO = 1e-3
_CORRELACION_MINIMA = 0.9


def _leer(ruta: Path) -> np.ndarray:
    """Pista de audio a 48 kHz, estéreo, float32 (2, n)."""
    trozos: list[np.ndarray] = []
    with ruta.open("rb") as f, av.open(f) as contenedor:
        pista = contenedor.streams.audio[0]
        convertir = av.AudioResampler(format="fltp", layout="stereo", rate=FRECUENCIA)
        for trama in contenedor.decode(pista):
            trozos += [t.to_ndarray() for t in convertir.resample(trama)]
        trozos += [t.to_ndarray() for t in convertir.resample(None)]
    if not trozos:
        raise ErrorWorker("FORMATO_NO_SOPORTADO", "La pista no contiene muestras")
    return np.concatenate(trozos, axis=1).astype(np.float32, copy=False)


def _codificar(datos: np.ndarray, destino: Path) -> None:
    with av.open(str(destino), "w", format="ogg") as salida:
        pista = salida.add_stream("libopus", rate=FRECUENCIA, layout="stereo")
        pista.bit_rate = BIT_RATE
        for inicio in range(0, datos.shape[1], _BLOQUE):
            trama = av.AudioFrame.from_ndarray(
                np.ascontiguousarray(datos[:, inicio : inicio + _BLOQUE]), "fltp", "stereo"
            )
            trama.sample_rate = FRECUENCIA
            trama.pts = inicio
            trama.time_base = Fraction(1, FRECUENCIA)
            salida.mux(pista.encode(trama))
        salida.mux(pista.encode(None))


def _comprobar(original: np.ndarray, copia: np.ndarray) -> None:
    n = min(original.shape[1], copia.shape[1])
    if abs(original.shape[1] - copia.shape[1]) > _TOLERANCIA_S * FRECUENCIA:
        raise ErrorWorker("ERROR_INTERNO", "El audio comprimido no dura lo mismo")
    a, b = original[:, :n].ravel(), copia[:, :n].ravel()
    energia_a, energia_b = float(np.dot(a, a)), float(np.dot(b, b))
    if energia_a / a.size < _SILENCIO**2:
        return
    correlacion = float(np.dot(a, b)) / max(1e-12, (energia_a * energia_b) ** 0.5)
    if correlacion < _CORRELACION_MINIMA:
        raise ErrorWorker("ERROR_INTERNO", "El audio comprimido no coincide con el original")


def comprimir(entrada: Path, salida: Path) -> None:
    """Escribe `salida` (Ogg Opus) desde `entrada` y la verifica; si falla, no deja `salida`."""
    try:
        original = _leer(entrada)
        _codificar(original, salida)
        _comprobar(original, _leer(salida))
    except BaseException as e:
        salida.unlink(missing_ok=True)
        if isinstance(e, OSError) and e.errno == errno.ENOSPC:
            raise ErrorWorker("SIN_ESPACIO", "No queda espacio en disco para el audio") from e
        if isinstance(e, (av.error.FFmpegError, IndexError)):
            raise ErrorWorker("FORMATO_NO_SOPORTADO", "No se pudo comprimir el audio") from e
        raise


def a_flac(entrada: Path, salida: Path, fs: int = 44100) -> None:
    """Decodifica a FLAC PCM 16 estéreo, lo que pide el separador."""
    try:
        with (
            entrada.open("rb") as f,
            av.open(f) as contenedor,
            sf.SoundFile(
                str(salida), "w", samplerate=fs, channels=CANALES, subtype="PCM_16", format="FLAC"
            ) as destino,
        ):
            convertir = av.AudioResampler(format="fltp", layout="stereo", rate=fs)
            for trama in contenedor.decode(contenedor.streams.audio[0]):
                for t in convertir.resample(trama):
                    destino.write(np.ascontiguousarray(t.to_ndarray().T))
            for t in convertir.resample(None):
                destino.write(np.ascontiguousarray(t.to_ndarray().T))
    except (av.error.FFmpegError, IndexError) as e:
        raise ErrorWorker("FORMATO_NO_SOPORTADO", "La entrada no es un audio legible") from e


def comprimir_audio(args: dict[str, Any]) -> None:
    """`{archivos: [{entrada, salida}]}`: todo o nada; las entradas no se tocan."""
    archivos = args.get("archivos")
    if not isinstance(archivos, list) or not archivos:
        raise ArgumentosNoValidos("'archivos' debe ser una lista no vacia")
    pares: list[tuple[Path, Path]] = []
    for a in archivos:
        if not isinstance(a, dict) or not all(
            isinstance(a.get(k), str) and a[k] for k in ("entrada", "salida")
        ):
            raise ArgumentosNoValidos("Cada archivo necesita 'entrada' y 'salida'")
        pares.append((Path(a["entrada"]), Path(a["salida"])))
        if not pares[-1][0].is_file():
            raise ArgumentosNoValidos("El archivo de entrada no existe")
    try:
        for i, (entrada, salida) in enumerate(pares):
            protocolo.progreso("comprimiendo", i / len(pares))
            comprimir(entrada, salida)
    except BaseException:
        for _, salida in pares:
            salida.unlink(missing_ok=True)
        raise
    protocolo.resultado({"bytes": sum(s.stat().st_size for _, s in pares)})
