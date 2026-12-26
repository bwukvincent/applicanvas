"""Finds the data folder. Every command takes it as its first argument, without one it uses the invented jobs."""
import sys
from pathlib import Path

SAMPLE_DATA = Path(__file__).resolve().parents[2] / "sample_data"    # next to src/, not part of the program


def data_folder():
    return Path(sys.argv[1]) if len(sys.argv) > 1 else SAMPLE_DATA
