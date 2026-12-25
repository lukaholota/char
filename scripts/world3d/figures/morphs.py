"""Перелік морфів, які бачить редактор. Кожен повзунок має два боки: -1 і +1."""
from pathlib import Path

import numpy as np

from makehuman import read_target

SEXES = ("female", "male")
MUSCLES = ("minmuscle", "averagemuscle", "maxmuscle")
WEIGHTS = ("minweight", "averageweight", "maxweight")
KINS = ("african", "asian", "caucasian")

SIDES = ("l", "r")


def on_sides(folder: str, name: str) -> list:
    return [f"{folder}/{side}-{name}" for side in SIDES]


def pair(folder: str, name: str, low: str = "decr", high: str = "incr") -> tuple:
    return [f"{folder}/{name}-{low}"], [f"{folder}/{name}-{high}"]


def pair_sides(folder: str, name: str, low: str = "decr", high: str = "incr") -> tuple:
    return on_sides(folder, f"{name}-{low}"), on_sides(folder, f"{name}-{high}")


def join(*pairs: tuple) -> tuple:
    return [name for low, _ in pairs for name in low], [name for _, high in pairs for name in high]


BODY_TRAITS = {
    "shoulders": pair("torso", "measure-shoulder-dist"),
    "chest": pair("torso", "torso-scale-horiz"),
    "vshape": pair("torso", "torso-vshape"),
    "chestDepth": pair("torso", "torso-scale-depth"),
    "waist": pair("torso", "measure-waist-circ"),
    "hips": pair("torso", "measure-hips-circ"),
    "belly": pair("stomach", "stomach-pregnant"),
    "bust": pair("torso", "measure-bust-circ"),
    "arms": join(pair_sides("arms", "upperarm-muscle"), pair_sides("arms", "lowerarm-muscle"), pair_sides("arms", "upperarm-shoulder-muscle")),
    "armLength": join(pair("arms", "measure-upperarm-length"), pair("arms", "measure-lowerarm-length")),
    "thighs": pair_sides("legs", "upperleg-muscle"),
    "calves": pair_sides("legs", "lowerleg-muscle"),
    "legLength": join(pair("legs", "measure-upperleg-height"), pair("legs", "measure-lowerleg-height")),
    "hands": pair_sides("hands", "hand-scale"),
    "fingers": pair_sides("hands", "hand-fingers-diameter"),
    "feet": pair_sides("feet", "foot-scale"),
    "neckWidth": join(pair("neck", "neck-scale-horiz"), pair("neck", "neck-scale-depth")),
    "neckLength": pair("neck", "measure-neck-height"),
}


def list_macros() -> dict:
    """Загальна будова тіла: стать × мʼязи × вага, вік, походження, зріст, пропорції."""
    macros = {}
    for sex in SEXES:
        for muscle in MUSCLES:
            for weight in WEIGHTS:
                macros[f"{sex}/{muscle}/{weight}"] = f"macrodetails/universal-{sex}-young-{muscle}-{weight}"
        macros[f"{sex}/old"] = f"macrodetails/universal-{sex}-old-averagemuscle-averageweight"
        for kin in KINS:
            macros[f"{sex}/{kin}"] = f"macrodetails/{kin}-{sex}-young"
        macros[f"{sex}/kinOld"] = f"macrodetails/caucasian-{sex}-old"
        for build in ("maxmuscle", "averagemuscle"):
            for height in ("minheight", "maxheight"):
                macros[f"{sex}/{build}/{height}"] = f"macrodetails/height/{sex}-young-{build}-averageweight-{height}"
        for shape in ("idealproportions", "uncommonproportions"):
            macros[f"{sex}/{shape}"] = f"macrodetails/proportions/{sex}-young-averagemuscle-averageweight-{shape}"
    return macros


def read_macro(targets: Path, path: str, count: int) -> np.ndarray:
    return read_target(targets / f"{path}.target.gz", count)


def read_side(targets: Path, names: list, count: int) -> np.ndarray:
    return sum((read_target(targets / f"{name}.target.gz", count) for name in names), np.zeros((count, 3)))
