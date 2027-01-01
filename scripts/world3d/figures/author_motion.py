"""Власні рухи героя: спокійні стійки ключовими позами та рухи, яких немає в бібліотеках Quaternius.

STANCES — по дві-три пози з тими самими слідами стоп; рушій сам переносить вагу між ними.
MOVES — пари (секунда, поза); між ними поза тече без перельоту за ключ.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation, Slerp

from pose_doll import Arm, Doll, Foot, Hold, Key

EASY = Key(
    pelvis=(-13, 0, 9), move=(-0.08, None, 0), chest=(7, 2, -5.5), head=(12, 1, 3),
    arm_l=Arm(upper=(8, -2), lower=(4, 17)), arm_r=Arm(upper=(6, -6), lower=(3, 9)),
    foot_l=Foot((0.17, 0.13), 24), foot_r=Foot((0.09, -0.02), 10),
)
EASY_LEFT = EASY.but(pelvis=(9, 0, -9), move=(0.09, None, 0.055), chest=(-9, 2, 5.5), head=(-14, 1, -3), arm_l=dict(upper=(5, -6), lower=(3, 8)), arm_r=dict(upper=(8, -1), lower=(5, 20)))
HIP = EASY.but(
    pelvis=(-15, 0, 10), chest=(8, -2, -6), head=(16, -4, 4), arm_l=Arm(upper=(42, -24), lower=(-46, 34), palm=(0.75, 0.2, -0.6), wrist=(28, -12), grip=0.35, shoulder=(4, -4)),
)
POST = Key(
    pelvis=(-8, -1, 5), move=(-0.045, None, 0), chest=(5, -3, -3), head=(12, 0, 0),
    arm_l=Arm(upper=(13, -9), lower=(4, 42), palm=(0.55, -0.8, 0), wrist=(10, 0), grip=0.55), arm_r=Arm(upper=(8, -4), lower=(4, 12), grip=0.4),
    foot_l=Foot((0.15, 0.05), 20), foot_r=Foot((0.13, -0.02), 18),
)
HEAVY = Key(
    pelvis=(-15, 4, 7), move=(-0.075, None, 0), chest=(6, 11, -5), head=(-6, 2, 3),
    arm_l=Arm(upper=(18, 2), lower=(5, 26), palm=(0.8, 0, -0.75), grip=0.68, shoulder=(2, 6)), arm_r=Arm(upper=(17, -1), lower=(6, 20), palm=(0.8, 0, -0.75), grip=0.68, shoulder=(0, 6)),
    foot_l=Foot((0.24, 0.1), 30), foot_r=Foot((0.19, -0.05), 28),
)
STUDY = Key(
    pelvis=(9, 2, 7), move=(-0.075, None, 0.02), chest=(-8, 14, -5), head=(-16, 9, -4),
    arm_l=Arm(upper=(11, 12), lower=(-34, 62), palm=(0.35, 0.3, -1), wrist=(12, 6), grip=0.42, shoulder=(1, 4)), arm_r=Arm(upper=(8, 2), lower=(3, 22), shoulder=(0, 5)),
    foot_l=Foot((0.13, 0.12), 22), foot_r=Foot((0.09, -0.03), 14),
)
CLASP = Key(
    pelvis=(8, 0, 7), move=(-0.065, None, 0), chest=(-5, 4, -4), head=(-12, 7, -3),
    arm_l=Arm(upper=(11, 14), lower=(-38, 50), palm=(0.25, 0.2, -1), wrist=(10, 0), grip=0.4), arm_r=Arm(upper=(11, 14), lower=(-38, 44), palm=(0.25, 0.2, -1), wrist=(14, 0), grip=0.45),
    foot_l=Foot((0.13, 0.05), 18), foot_r=Foot((0.1, -0.02), 14),
)
NIMBLE = Key(
    pelvis=(-20, 1, 9), move=(-0.075, None, 0.01), chest=(4, 5, -6), head=(18, 0, 4),
    arm_l=Arm(upper=(14, 4), lower=(-24, 58), palm=(0.6, 0, -0.8), wrist=(6, 0), grip=0.6), arm_r=Arm(upper=(9, -6), lower=(3, 18), grip=0.38),
    foot_l=Foot((0.13, 0.17), 14), foot_r=Foot((0.09, -0.05), 30),
)
STANCES = {
    "easy": [EASY, EASY_LEFT, EASY.but(pelvis=(-10, 0, 7), chest=(12, 1, -4), head=(24, 0, 1))],
    "handOnHip": [HIP, HIP.but(pelvis=(8, 0, -8), move=(0.085, None, 0.05), chest=(-7, -1, 5), head=(-15, -2, -3), arm_l=dict(upper=(40, -20)), arm_r=dict(upper=(9, -1), lower=(5, 20)))],
    "post": [POST, POST.but(pelvis=(5, -1, -5), move=(0.05, None, 0.02), chest=(-6, -3, 3), head=(-13, 0, 0), arm_r=dict(upper=(9, -2), lower=(5, 15)))],
    "heavy": [HEAVY, HEAVY.but(pelvis=(12, 4, -7), move=(0.08, None, 0.04), chest=(-6, 10, 5), head=(9, 2, -2), arm_l=dict(upper=(17, -2), lower=(6, 18)), arm_r=dict(upper=(18, 3), lower=(5, 28)))],
    "study": [STUDY, STUDY.but(pelvis=(-8, 2, -7), move=(0.08, None, 0.05), chest=(6, 12, 5), head=(14, 5, 3), arm_l=dict(upper=(10, 9), lower=(-32, 55)))],
    "clasp": [CLASP, CLASP.but(pelvis=(-7, 0, -7), move=(0.07, None, 0.02), chest=(5, 3, 4), head=(12, 3, 3))],
    "nimble": [NIMBLE, NIMBLE.but(pelvis=(4, 1, -9), move=(0.09, None, 0.07), chest=(-8, 4, 6), head=(-16, 0, -4), arm_r=dict(upper=(10, 0), lower=(4, 28)))],
}

"""Бойові стійки й удари. Довжини — у довжинах ноги: 0.1 — це близько 8,5 см для людини 1,8 м."""
SIDE_ON = dict(foot_l=Foot((0.13, 0.27), 8), foot_r=Foot((0.13, -0.2), 48))
"""У бою лікоть не замикається: пряма рука ні замахнеться, ні відібʼє."""
BENT = 0.92
JOINED = dict(stretch=BENT, joined=True)


def grip_twice(at: tuple, along: tuple, knuckles: tuple, second: float, left: tuple = None, **right) -> dict:
    """Обидві руки на одному держаку; second — де на ньому ліва."""
    axis = np.array(along, float) / np.linalg.norm(along)
    return dict(arm_r=Hold(at, along, knuckles, **right), arm_l=Hold(tuple(np.array(at) + axis * second), along, left or knuckles, elbow=(0.6, -0.9, 0)))


GREAT = Key(pelvis=(-14, 3, 0), move=(0, None, 0.02), chest=(-10, 9, 0), head=(0, 3, 0), **SIDE_ON, **JOINED, **grip_twice((-0.1, -0.34, 0.34), (-0.12, 0.82, 0.55), (0, -0.55, 0.82), -0.2))
GREAT_HIGH = GREAT.but(pelvis=(-30, 0, 0), move=(-0.03, None, -0.08), chest=(-42, -4, -4), head=(-8, 0, 0), **grip_twice((-0.2, 0.46, 0.16), (-0.25, 0.5, -0.82), (0.1, 0.8, 0.5), -0.2, elbow=(0.9, -0.3, 0.2)))
CLEAVE = [
    (0, GREAT),
    (0.34, GREAT_HIGH),
    (0.44, GREAT_HIGH.but(pelvis=(-28, 1, 0), chest=(-40, -3, -4))),
    (0.56, GREAT.but(pelvis=(-4, 5, 0), move=(0.02, None, 0.1), chest=(-6, 12, 0), head=(0, 6, 0), foot_l=Foot((0.13, 0.4), 6), **grip_twice((-0.08, -0.02, 0.5), (0.0, 0.25, 0.97), (0, -0.97, 0.25), -0.2))),
    (0.64, GREAT.but(pelvis=(6, 7, 0), move=(0.03, None, 0.14), chest=(12, 18, 0), head=(0, 8, 0), foot_l=Foot((0.13, 0.4), 6), **grip_twice((0.0, -0.34, 0.46), (0.2, -0.45, 0.87), (0.1, -0.87, -0.45), -0.2))),
    (0.78, GREAT.but(pelvis=(16, 9, 0), move=(0.04, None, 0.14), chest=(30, 24, 2), head=(6, 8, 0), foot_l=Foot((0.13, 0.4), 6), **grip_twice((0.18, -0.52, 0.32), (0.5, -0.75, 0.43), (0.3, -0.4, -0.87), -0.2))),
    (1.0, GREAT.but(pelvis=(12, 8, 0), move=(0.03, None, 0.1), chest=(22, 20, 1), head=(3, 6, 0), foot_l=Foot((0.13, 0.36), 6), **grip_twice((0.14, -0.5, 0.34), (0.42, -0.6, 0.68), (0.2, -0.7, -0.68), -0.2))),
    (1.45, GREAT),
]

SPEAR = Key(pelvis=(-24, 3, 0), move=(0, None, 0), chest=(-26, 7, 0), head=(0, 2, 0), **SIDE_ON, **JOINED,
            arm_r=Hold((-0.2, -0.45, 0.0), (0.2, 0.16, 1), (0, -1, 0.1), elbow=(0.5, -0.6, -1)), arm_l=Hold((-0.1, -0.36, 0.5), (0.2, 0.16, 1), (-0.8, -0.5, 0.1), elbow=(0.7, -1, 0)))
SPEAR_BACK = SPEAR.but(pelvis=(-34, 2, 0), move=(-0.01, None, -0.09), chest=(-46, 5, 0), arm_r=dict(at=(-0.24, -0.33, -0.2), along=(0.16, 0.02, 1)), arm_l=dict(at=(-0.12, -0.31, 0.42), along=(0.16, 0.02, 1)))
SPEAR_OUT = SPEAR.but(pelvis=(-4, 8, 0), move=(0.02, None, 0.17), chest=(8, 15, 0), head=(0, 4, 0), foot_l=Foot((0.13, 0.46), 6), arm_r=dict(at=(-0.12, -0.2, 0.34), along=(0.06, 0.05, 1)), arm_l=dict(at=(-0.09, -0.18, 0.62), along=(0.06, 0.05, 1)))
THRUST = [(0, SPEAR), (0.32, SPEAR_BACK), (0.42, SPEAR_BACK.but(chest=(-45, 6, 0))), (0.56, SPEAR_OUT), (0.68, SPEAR_OUT.but(chest=(10, 16, 0))), (1.2, SPEAR)]

STAFF = Key(pelvis=(-16, 2, 0), move=(0, None, 0), chest=(-14, 6, 0), head=(0, 2, 0), **SIDE_ON, **JOINED,
            arm_r=Hold((-0.2, -0.24, 0.32), (0.1, 0.93, 0.3), (0.1, -0.3, 0.93)), arm_l=Hold((-0.25, -0.62, 0.2), (0.1, 0.93, 0.3), (-0.6, -0.2, 0.7), elbow=(0.6, -0.9, -0.2)))
STAFF_HIGH = STAFF.but(pelvis=(-28, 0, 0), move=(-0.02, None, -0.08), chest=(-38, -2, -3), arm_r=dict(at=(-0.3, 0.16, 0.1), along=(-0.3, 0.8, -0.5), knuckles=(0, 0.5, 0.8), elbow=(0.9, -0.5, -0.2)), arm_l=dict(at=(-0.12, -0.2, 0.32), along=(-0.3, 0.8, -0.5), knuckles=(-0.6, 0.2, 0.7)))
STAFF_DOWN = STAFF.but(pelvis=(4, 6, 0), move=(0.02, None, 0.13), chest=(10, 15, 0), head=(0, 6, 0), foot_l=Foot((0.13, 0.4), 6), arm_r=dict(at=(-0.06, -0.14, 0.5), along=(0.1, 0.1, 1), knuckles=(0, -1, 0.1)), arm_l=dict(at=(-0.12, -0.36, 0.14), along=(0.1, 0.1, 1), knuckles=(-0.5, -0.8, 0)))
STRIKE = [(0, STAFF), (0.3, STAFF_HIGH), (0.4, STAFF_HIGH.but(chest=(-37, -1, -3))), (0.55, STAFF_DOWN), (0.7, STAFF_DOWN.but(chest=(14, 17, 0), arm_r=dict(at=(-0.04, -0.2, 0.48), along=(0.14, -0.1, 1)))), (1.25, STAFF)]
INVOKE_UP = STAFF.but(pelvis=(-6, -3, 0), move=(0, None, -0.04), chest=(-10, -7, 0), head=(0, -5, 0), arm_r=dict(at=(-0.36, 0.02, 0.32), along=(-0.05, 1, 0.06), knuckles=(0.1, 0, 1), elbow=(0.7, -1, 0)), arm_l=Arm(upper=(22, 20), lower=(8, 78), palm=(0.2, 0.9, 0.2), wrist=(-14, 0), grip=0.2))
INVOKE = [
    (0, STAFF), (0.5, INVOKE_UP), (0.72, INVOKE_UP.but(chest=(-14, -9, 0))),
    (0.86, STAFF.but(pelvis=(-14, 5, 0), move=(0.02, None, 0.1), chest=(-26, 10, 0), head=(0, 4, 0), arm_r=dict(at=(-0.24, -0.02, 0.56), along=(0, 0.88, 0.48), knuckles=(0.1, -0.48, 0.88)), arm_l=Arm(upper=(26, -30), lower=(20, 10), palm=(0.7, 0.1, 0.6), grip=0.25), foot_l=Foot((0.13, 0.34), 6))),
    (1.02, STAFF.but(pelvis=(-14, 5, 0), move=(0.02, None, 0.09), chest=(-24, 9, 0), head=(0, 4, 0), arm_r=dict(at=(-0.24, -0.04, 0.54), along=(0, 0.9, 0.42), knuckles=(0.1, -0.42, 0.9)), arm_l=Arm(upper=(25, -28), lower=(18, 14), palm=(0.7, 0.1, 0.6), grip=0.3), foot_l=Foot((0.13, 0.34), 6))),
    (1.55, STAFF),
]

TWIN = Key(pelvis=(-14, 3, 0), move=(0, None, 0), chest=(-10, 9, 0), head=(0, 2, 0), **SIDE_ON, stretch=BENT,
           arm_r=Hold((-0.32, -0.38, 0.3), (0.25, 0.6, 0.8), (0, -0.8, 0.6), elbow=(0.7, -1, -0.4)), arm_l=Hold((0.2, -0.28, 0.46), (-0.3, 0.62, 0.72), (0, -0.72, 0.62), elbow=(0.7, -1, -0.2)))
TWIN_SLASH = [
    (0, TWIN),
    (0.26, TWIN.but(chest=(-40, 2, -2), move=(-0.02, None, -0.05), arm_r=dict(at=(-0.4, 0.16, 0.0), along=(-0.4, 0.8, -0.3), knuckles=(-0.2, 0.4, 0.9), elbow=(1, -0.4, -0.2)))),
    (0.42, TWIN.but(pelvis=(2, 5, 0), chest=(16, 14, 0), move=(0.02, None, 0.12), foot_l=Foot((0.13, 0.38), 6), arm_r=dict(at=(0.0, -0.18, 0.58), along=(0.4, 0.1, 0.9), knuckles=(0.6, -0.8, 0)), arm_l=dict(at=(0.42, 0.02, 0.1), along=(0.5, 0.75, -0.2), knuckles=(0.3, 0.2, 0.9), elbow=(1, -0.5, -0.2)))),
    (0.54, TWIN.but(pelvis=(8, 6, 0), chest=(26, 16, 0), move=(0.02, None, 0.12), foot_l=Foot((0.13, 0.38), 6), arm_r=dict(at=(0.18, -0.4, 0.4), along=(0.8, -0.3, 0.5), knuckles=(0.2, -0.9, -0.4)), arm_l=dict(at=(0.44, 0.1, 0.06), along=(0.45, 0.8, -0.35), knuckles=(0.3, 0.3, 0.9), elbow=(1, -0.5, -0.2)))),
    (0.72, TWIN.but(pelvis=(-10, 6, 0), chest=(-18, 16, 0), move=(0.02, None, 0.12), foot_l=Foot((0.13, 0.38), 6), arm_r=dict(at=(-0.2, -0.46, 0.2), along=(0.2, 0.2, 0.9)), arm_l=dict(at=(0.04, -0.14, 0.6), along=(-0.4, 0.05, 0.9), knuckles=(-0.6, -0.8, 0)))),
    (0.86, TWIN.but(pelvis=(-16, 6, 0), chest=(-30, 15, 0), move=(0.02, None, 0.1), foot_l=Foot((0.13, 0.38), 6), arm_r=dict(at=(-0.3, -0.42, 0.12), along=(0.2, 0.3, 0.9)), arm_l=dict(at=(-0.14, -0.36, 0.44), along=(-0.8, -0.2, 0.5), knuckles=(-0.2, -0.9, -0.3)))),
    (1.3, TWIN),
]

BOW = Key(pelvis=(-34, 2, 0), move=(0, None, 0), chest=(-40, 4, 0), head=(0, 1, 0), **SIDE_ON, stretch=BENT,
          arm_l=Hold((0.12, -0.5, 0.36), (-0.6, 0.72, 0.3), (0.2, -0.35, 0.9), elbow=(0.6, -0.9, -0.3)), arm_r=Arm(upper=(14, 6), lower=(-20, 48), palm=(0.8, 0.2, -0.5), grip=0.5))
"""Стріла летить уздовж +Z на висоті плечей, тож обидва кулаки стоять на одній прямій."""
AIMED = BOW.but(stretch=0.999, pelvis=(-58, 0, 0), chest=(-74, 0, 0), head=(0, 1, -5), arm_l=Hold((-0.1, 0.16, 0.74), (-0.1, 1, 0), (0, 0, 1), elbow=(0.8, -0.6, 0), shoulder=(-3, 4)))
STRING_HAND = Hold((-0.1, 0.17, 0.62), (0, 1, 0.05), (0.05, 0, 1), elbow=(0.9, -0.1, -0.6), grip=0.62)
DRAWN = AIMED.but(chest=(-78, -2, 0), arm_r=Hold((-0.1, 0.19, 0.03), (0, 1, 0.05), (0.02, 0, 1), elbow=(0.5, 0.1, -1), grip=0.66, shoulder=(4, -8)))
LOOSED = DRAWN.but(chest=(-82, -2, 0), arm_l=dict(at=(-0.08, 0.15, 0.75), along=(-0.1, 1, 0.12)), arm_r=dict(at=(-0.2, 0.17, -0.12), grip=0.25, elbow=(0.5, -0.1, -1)))
LOOSE = [
    (0, BOW.but(chest=(-48, 4, 0), arm_l=Hold((0.06, -0.3, 0.5), (-0.45, 0.88, 0.1), (0.1, -0.1, 0.95), elbow=(0.7, -0.8, -0.1)), arm_r=Hold((-0.03, -0.28, 0.4), (-0.3, 0.9, 0.05), (0.2, 0, 1), grip=0.6, elbow=(0.9, -0.7, -0.4)))),
    (0.25, AIMED.but(chest=(-62, 1, 0), arm_l=dict(at=(-0.09, 0.1, 0.72), along=(-0.2, 1, 0)), arm_r=STRING_HAND)),
    (0.62, DRAWN), (0.9, DRAWN.but(chest=(-79, -2, 0))), (0.95, LOOSED), (1.15, LOOSED.but(arm_l=dict(at=(-0.07, 0.12, 0.74)))), (1.65, BOW),
]

AIM_CROSSBOW = Key(pelvis=(-22, 2, 0), move=(0, None, 0.02), chest=(-26, 4, 0), head=(0, 4, -7), **SIDE_ON, **JOINED,
                   arm_r=Hold((-0.13, 0.13, 0.2), (0, 0.97, 0.24), (0, -0.24, 0.97), elbow=(1, -0.6, -0.2)), arm_l=Hold((-0.12, 0.13, 0.48), (-1, 0, 0), (0, 0.5, 0.85), elbow=(0.5, -1, 0), grip=0.7))
CROSSBOW = AIM_CROSSBOW.but(chest=(-16, 6, 0), head=(0, 2, 0), arm_r=dict(at=(-0.16, -0.3, 0.2), along=(0.1, 0.97, -0.2), knuckles=(0.25, 0.2, 0.95), elbow=(0.7, -1, -0.5)), arm_l=dict(at=(-0.05, -0.27, 0.46)))
SNAP = [(0, CROSSBOW), (0.3, AIM_CROSSBOW), (0.6, AIM_CROSSBOW.but(chest=(-26, 5, 0))), (0.66, AIM_CROSSBOW.but(chest=(-31, -1, 0), move=(-0.01, None, -0.02), arm_r=dict(at=(-0.13, 0.17, 0.13), along=(0, 0.95, 0.05)), arm_l=dict(at=(-0.12, 0.18, 0.41)))), (0.85, AIM_CROSSBOW), (1.3, CROSSBOW)]

"""Щит піднімають перед грудьми: передпліччя лежить упоперек, кулак на ручці стоїть сторч."""
SHIELD_LOW = Key(pelvis=(-20, 4, 0), move=(0, None, 0), chest=(-18, 9, 0), head=(0, 3, 0), **SIDE_ON, stretch=BENT,
                 arm_l=Hold((0.02, -0.2, 0.45), (0.1, 0.95, -0.2), (-0.85, 0.1, 0.5), elbow=(0.9, -0.7, 0), strapped=True), arm_r=Hold((-0.34, -0.4, 0.16), (0.15, 0.7, 0.7), (0, -0.7, 0.7), elbow=(0.7, -1, -0.5)))
SHIELD_UP = SHIELD_LOW.but(pelvis=(-26, 8, 0), move=(0, -0.09, 0.03), chest=(-24, 12, 0), head=(0, 4, 0), arm_l=dict(at=(-0.14, 0.2, 0.53), along=(0.2, 0.95, -0.25), elbow=(0.9, -0.5, 0)))
SHIELD_BLOCK = [
    (0, SHIELD_LOW), (0.2, SHIELD_UP), (0.3, SHIELD_UP.but(move=(-0.01, -0.12, -0.05), chest=(-30, 10, 0), arm_l=dict(at=(-0.14, 0.18, 0.49)))),
    (0.5, SHIELD_UP), (0.62, SHIELD_UP), (0.95, SHIELD_LOW),
]
"""Щит убік: передпліччя дивиться вперед, лице щита — ліворуч, і груди відкриті."""
SHIELD_ASIDE = SHIELD_LOW.but(chest=(-8, 7, 0), arm_l=dict(at=(0.46, -0.12, 0.3), along=(0.25, 0.95, 0.1), knuckles=(0.45, 0, 0.9), elbow=(0.8, -0.7, -0.4)))
SHIELD_OPEN = [(0, SHIELD_LOW), (0.18, SHIELD_ASIDE), (0.34, SHIELD_ASIDE), (0.8, SHIELD_LOW)]

FISTS = Key(pelvis=(-22, 3, 0), move=(0, None, 0), chest=(-20, 9, 0), head=(0, 4, 0), **SIDE_ON, stretch=BENT,
            arm_l=Hold((0.1, -0.02, 0.42), (-0.5, 0.75, 0.1), (0.1, 0.5, 0.85), elbow=(0.5, -1, -0.1)), arm_r=Hold((-0.14, -0.06, 0.26), (0.5, 0.75, 0.1), (0.1, 0.5, 0.85), elbow=(0.6, -1, -0.2)))

"""Дістати й прибрати зброю: рука йде до піхов чи за плече, річ міняє місце на середині."""
READY_ARM = Hold((-0.26, -0.4, 0.34), (0.1, 0.75, 0.65), (0, -0.65, 0.75), elbow=(0.7, -1, -0.4))
DRAW_HIP = [
    (0, EASY), (0.36, EASY.but(chest=(12, 9, 0), head=(6, 14, 0), arm_r=Hold((0.12, -0.56, 0.24), (0.1, -0.85, -0.5), (0.75, -0.3, 0.5), elbow=(0.9, -0.3, 0.3)), arm_l=Arm(upper=(14, -16), lower=(4, 40), palm=(0.6, -0.8, 0), grip=0.6))),
    (0.8, EASY.but(chest=(-8, 5, 0), arm_r=READY_ARM)),
]
OVER_RIGHT = Hold((-0.24, 0.34, -0.12), (-0.4, 0.85, 0.2), (0.3, 0.1, -0.9), elbow=(0.6, 0.6, 0.7), shoulder=(8, 0))
OVER_LEFT = Hold((0.2, 0.28, -0.12), (0.4, 0.85, 0.2), (-0.3, 0.1, -0.9), elbow=(0.6, 0.6, 0.7), shoulder=(8, 0))
DRAW_BACK = [(0, EASY), (0.42, EASY.but(chest=(-12, -2, -3), head=(-6, 8, 0), arm_r=OVER_RIGHT)), (0.95, EASY.but(arm_r=READY_ARM))]
DRAW_BOW = [(0, EASY), (0.42, EASY.but(chest=(12, -2, 3), head=(6, 8, 0), arm_l=OVER_LEFT)), (0.95, EASY.but(arm_l=Hold((0.16, -0.5, 0.34), (-0.6, 0.72, 0.3), (0.2, -0.35, 0.9), elbow=(0.6, -0.9, -0.3))))]

"""Лізе: рука й протилежна нога тримають, решта сягає вище; усе тіло піднімається на CLIMB_REACH за пів кола."""
CLIMB_REACH = 0.56
CLIMB_SECONDS = 1.0


def grab(side: str, height: float, away: float = 0) -> Hold:
    out = 1 if side == "l" else -1
    return Hold((0.24 * out, height, 0.4 - away), (-out, 0.25, 0), (0, 1, 0.35), elbow=(1, -0.7, -0.3), grip=0.62)


def climb_key(high: str, middle: float) -> Key:
    """middle — 0 у мить, коли рука high щойно взялась, 1 — на півдорозі нової спроби вгору."""
    low = "r" if high == "l" else "l"
    sway = (0.05 if high == "l" else -0.05) * (1 - middle)
    top, sunk = 0.5 - CLIMB_REACH * middle / 2, -0.06 + middle * 0.42
    step, trail = 0.66 - CLIMB_REACH * middle / 2, 0.1 + middle * 0.42
    return Key(pelvis=(8 * np.sign(sway) * (1 - middle), 10, 90 * sway), move=(sway, 0, 0), chest=(-10 * np.sign(sway) * (1 - middle), 6, -60 * sway), head=(0, -24, 0),
               **{f"arm_{high}": grab(high, top), f"arm_{low}": grab(low, sunk, 0.14 * middle), f"foot_{low}": Foot((0.17, 0.3), 24, step, 12), f"foot_{high}": Foot((0.17, 0.3 - 0.16 * middle), 24, trail, -12)})


CLIMB = [(at * CLIMB_SECONDS / 4, climb_key(high, middle)) for at, (high, middle) in enumerate([("l", 0), ("l", 1), ("r", 0), ("r", 1), ("l", 0)])]

GLIDE = Key(pelvis=(0, 52, 0), move=(0, 0.02, -0.1), chest=(0, 44, 0), head=(0, 4, 0), arm_l=Arm(upper=(34, -34), lower=(24, -20), palm=(0.3, 0.9, 0.2), grip=0.3), arm_r=Arm(upper=(34, -34), lower=(24, -20), palm=(0.3, 0.9, 0.2), grip=0.3),
            foot_l=Foot((0.1, -0.72), 6, 0.42, -62), foot_r=Foot((0.08, -0.6), 6, 0.28, -55))

PRONE = Key(pelvis=(0, 84, 0), move=(0, -0.905, -0.15), chest=(0, 65, 0), head=(0, 8, 0),
            arm_l=Arm(upper=(16, 14), lower=(-16, 84), palm=(0.2, -1, 0), grip=0.35, shoulder=(6, 4)), arm_r=Arm(upper=(16, 6), lower=(-20, 84), palm=(0.2, -1, 0), grip=0.35, shoulder=(6, 4)),
            foot_l=Foot((0.17, -1.35), 38, 0.055, -122), foot_r=Foot((0.13, -1.36), 30, 0.055, -118))
FLAT_HAND = dict(palm=(0, 0, -1), wrist=(-72, 0), grip=0.1)
ON_FOURS = Key(pelvis=(0, 66, 0), move=(0, -0.52, -0.2), chest=(0, 74, 0), head=(0, 30, 0), arm_l=Arm(upper=(8, 14), lower=(4, 8), **FLAT_HAND), arm_r=Arm(upper=(8, 14), lower=(4, 8), **FLAT_HAND),
               foot_l=Foot((0.13, -0.86), 6, 0, -100), foot_r=Foot((0.13, -0.86), 6, 0, -100))
ON_KNEE = Key(pelvis=(-8, 10, 0), move=(0, -0.5, -0.12), chest=(-6, 22, 0), head=(0, 6, 0), arm_l=Arm(upper=(12, 24), lower=(6, 46)), arm_r=Arm(upper=(12, 4), lower=(6, 30)),
              foot_l=Foot((0.14, 0.3), 10), foot_r=Foot((0.12, -0.78), 6, 0, -98))
DROP = [(0, EASY), (0.35, ON_KNEE.but(chest=(-6, 48, 0), head=(0, 26, 0), arm_l=dict(upper=(14, 30), lower=(4, 34)), arm_r=dict(upper=(14, 34), lower=(4, 38)))), (0.62, ON_FOURS), (1.1, PRONE)]
GET_UP = [(0, PRONE), (0.42, ON_FOURS), (0.8, ON_KNEE.but(chest=(-6, 34, 0))), (1.35, EASY)]
FLINCH = [(0, PRONE), (0.1, PRONE.but(chest=(8, 77, 6), head=(14, 48, 8), move=(0.01, -0.915, -0.17))), (0.55, PRONE)]
SLUMP = [(0, PRONE), (0.25, PRONE.but(chest=(4, 75, 3), head=(20, 60, 0))), (0.6, PRONE.but(pelvis=(0, 88, 3), move=(0, -0.94, -0.15), chest=(6, 88, 4), head=(64, 86, 0), arm_l=Arm(upper=(62, 60), lower=(20, 84), palm=(0, -1, 0), grip=0.3), arm_r=Arm(upper=(30, -70), lower=(14, -84), palm=(0, 1, 0), grip=0.3)))]
CRAWL_REACH = 0.51
CRAWL_SECONDS = 1.0


def crawl_key(ahead: str, middle: float) -> Key:
    """middle — 0 у мить, коли лікоть ahead щойно став попереду, 1 — коли тіло вже над ним, а друга рука летить уперед."""
    behind, out = ("r", 1) if ahead == "l" else ("l", -1)
    twist = out * (1 - middle)
    planted = Arm(upper=(16, 46 - 42 * middle), lower=(-14, 84), palm=(0.2, -1, 0), grip=0.35, shoulder=(6, 8 - 8 * middle))
    trailing = Arm(upper=(22 + 16 * middle, -32 + 42 * middle), lower=(-10, 84 + 8 * middle), palm=(0.2, -1, 0), grip=0.35, shoulder=(6 + 14 * middle, 0))
    pushing, drawn = Foot((0.3 - 0.06 * middle, -1.02 - 0.2 * middle), 62, 0.05, -112), Foot((0.16 + 0.07 * middle, -1.36 + 0.17 * middle), 40, 0.05 + 0.02 * middle, -118)
    return PRONE.but(pelvis=(-7 * twist, 84, 9 * twist), chest=(-9 * twist, 67, -6 * twist), head=(4 * twist, 8, 0), move=(0.02 * twist, -0.905, -0.15),
                     **{f"arm_{ahead}": planted, f"arm_{behind}": trailing, f"foot_{behind}": pushing, f"foot_{ahead}": drawn})


CRAWL = [(at * CRAWL_SECONDS / 4, crawl_key(ahead, middle)) for at, (ahead, middle) in enumerate([("l", 0), ("l", 1), ("r", 0), ("r", 1), ("l", 0)])]

STANCES |= {"glide": [GLIDE, GLIDE.but(pelvis=(4, 50, 3), chest=(-3, 42, -2), foot_l=Foot((0.09, -0.62), 6, 0.3, -55), foot_r=Foot((0.1, -0.7), 6, 0.4, -60))], "prone": [PRONE, PRONE.but(chest=(5, 67, 3), head=(-8, 6, 2), move=(0.015, -0.905, -0.15))], "onKnee": [ON_KNEE, ON_KNEE.but(move=(0.01, -0.5, -0.1), chest=(-3, 24, 1))]} | {
    name: [key, key.but(move=(0.02, None, 0.045), chest=(key.chest[0] + 4, key.chest[1] + 1, 1), pelvis=(key.pelvis[0] + 3, key.pelvis[1], 1))]
    for name, key in {"greatReady": GREAT, "spearReady": SPEAR, "staffReady": STAFF, "twinReady": TWIN, "bowReady": BOW, "crossbowReady": CROSSBOW, "fistsReady": FISTS}.items()
}
"""Емоції. Піднята рука (forth понад 90) відходить від тіла за від'ємного out."""
LIKE = EASY.but(pelvis=(-10, 2, 5), chest=(-6, 0, -8), head=(6, 0, 9), arm_l=Arm(upper=(78, 30), lower=(122, 34), palm=(0.2, 0, 1), wrist=(0, 0), grip=2, shoulder=(8, 8)))
THUMBS_UP = [
    (0, EASY), (0.22, EASY.but(chest=(6, 5, -3), arm_l=Arm(upper=(22, 6), lower=(-6, 96), palm=(1, 0, 0), wrist=(0, 0), grip=1.2))), (0.46, LIKE.but(arm_l=dict(upper=(84, 30), lower=(134, 32)), head=(6, 6, 10))),
    (0.62, LIKE), (0.84, LIKE.but(head=(6, 8, 10), arm_l=dict(upper=(81, 30), lower=(129, 33)))), (1.04, LIKE), (1.6, LIKE.but(head=(8, -1, 11))), (2.1, EASY),
]
LOOM_ARM = Arm(upper=(22, -4), lower=(10, 26), palm=(1, 0, 0), wrist=(0, 0), grip=1, shoulder=(8, 6))
LOOM = Key(
    pelvis=(-10, 7, 0), move=(0, -0.06, 0.08), chest=(-14, 14, 0), head=(0, 12, 0), foot_l=Foot((0.15, 0.28), 10), foot_r=Foot((0.15, -0.14), 34), arm_l=LOOM_ARM, arm_r=LOOM_ARM,
)
LEAN_IN = LOOM.but(pelvis=(-10, 12, 0), move=(0, -0.08, 0.13), chest=(-16, 25, 0), head=(-2, 10, 9))
SHOWN_FIST = LEAN_IN.but(chest=(-8, 22, 0), head=(0, 11, 10), arm_r=dict(upper=(13, 6), lower=(-30, 108)))
THREATEN = [(0, EASY), (0.55, LOOM), (1.05, SHOWN_FIST), (1.55, SHOWN_FIST.but(chest=(-8, 25, 0), head=(2, 14, 11), arm_r=dict(lower=(-34, 114)))), (2.0, LEAN_IN), (2.5, EASY)]

BOTH_KNEES = dict(foot_l=Foot((0.13, -0.56), 6, 0, -98), foot_r=Foot((0.13, -0.56), 6, 0, -98))
PLEAD_ARM = Arm(upper=(48, 74), lower=(-34, 142), palm=(0.3, 0.5, -0.6), wrist=(-14, 0), grip=0.3, shoulder=(8, 2))
PLEAD = Key(pelvis=(0, -4, 0), move=(0, -0.47, -0.06), chest=(0, -16, 0), head=(0, -34, 0), arm_l=PLEAD_ARM, arm_r=PLEAD_ARM, **BOTH_KNEES)
LIMP_ARM = Arm(upper=(10, 22), lower=(-6, 34), palm=(0.7, 0, -0.7), grip=0.35)
BROKEN = Key(pelvis=(0, 14, 0), move=(0, -0.56, -0.2), chest=(0, 46, 0), head=(0, 62, 0), arm_l=LIMP_ARM, arm_r=LIMP_ARM, **BOTH_KNEES)
DESPAIR = [
    (0, EASY), (0.3, ON_KNEE.but(move=(0, -0.26, -0.06), chest=(-4, 26, 0), head=(0, 18, 0), foot_r=Foot((0.12, -0.45), 6, 0, -60))), (0.58, PLEAD.but(chest=(0, 8, 0), head=(0, 4, 0), arm_l=dict(upper=(30, 30), lower=(-10, 90)), arm_r=dict(upper=(30, 30), lower=(-10, 90)))),
    (0.95, PLEAD), (1.2, PLEAD.but(chest=(5, -19, 2), head=(6, -37, 3))), (1.45, PLEAD.but(chest=(-5, -18, -2), head=(-6, -36, -3))), (2.0, BROKEN), (2.25, BROKEN.but(chest=(0, 42, 0))), (2.5, BROKEN), (2.75, BROKEN.but(chest=(0, 42, 0))),
    (3.15, ON_KNEE.but(chest=(-6, 30, 0))), (3.7, EASY),
]


def stomp_key(raised: str, down: str) -> Key:
    """raised — нога в повітрі; down — рука, що б'є вниз."""
    side = 1 if raised == "l" else -1
    high, low = Arm(upper=(58, 62), lower=(-12, 166), palm=(0.8, 0, -0.5), wrist=(0, 0), grip=1), Arm(upper=(26, 10), lower=(8, 58), palm=(0.8, 0, -0.5), wrist=(0, 0), grip=1)
    lifted, planted = Foot((0.16, 0.12), 14, 0.36, -14), Foot((0.15, -0.02), 18)
    return Key(pelvis=(10 * side, 4, -6 * side), move=(-0.09 * side, -0.05, 0), chest=(-14 * side, 17, 7 * side), head=(16 * side, 0, -6 * side),
               **{f"foot_{raised}": lifted, f"foot_{'r' if raised == 'l' else 'l'}": planted, f"arm_{down}": low, f"arm_{'r' if down == 'l' else 'l'}": high})


STAMPED = Key(pelvis=(0, 8, 0), move=(0, -0.1, 0), chest=(0, 22, 0), head=(0, 8, 0), arm_l=Arm(upper=(34, 20), lower=(0, 100), palm=(0.8, 0, -0.5), grip=1), arm_r=Arm(upper=(34, 20), lower=(0, 100), palm=(0.8, 0, -0.5), grip=1), foot_l=Foot((0.16, 0.06), 18), foot_r=Foot((0.15, -0.02), 18))
ROAR_ARM = Arm(upper=(52, -6), lower=(34, 44), palm=(0.7, 0, -0.7), wrist=(8, 0), grip=1)
ROAR = Key(pelvis=(0, -4, 0), move=(0, -0.05, 0.02), chest=(0, -13, 0), head=(0, -26, 0), arm_l=ROAR_ARM, arm_r=ROAR_ARM, foot_l=Foot((0.16, 0.06), 18), foot_r=Foot((0.15, -0.02), 18))
RAGE = [
    (0, EASY), *[(0.24 + 0.36 * at, stomp_key("lr"[at % 2], "rl"[at % 2])) for at in range(4)], *[(0.42 + 0.36 * at, STAMPED) for at in range(4)],
    (1.85, ROAR), (2.05, ROAR.but(chest=(4, -15, 0), head=(9, -28, 0))), (2.25, ROAR.but(chest=(-4, -14, 0), head=(-9, -27, 0))), (2.75, EASY),
]
RAGE.sort(key=lambda step: step[0])

AKIMBO = HIP.arm_l
DIP = Key(pelvis=(0, 3, 0), move=(0, -0.13, 0), chest=(0, 5, 0), head=(0, 4, 0), arm_l=AKIMBO, arm_r=AKIMBO, foot_l=Foot((0.12, 0.02), 20), foot_r=Foot((0.12, 0.02), 20))


def heel_key(side: str) -> Key:
    """side — нога, що вистрибує пʼятою вперед; руки в боки."""
    way = 1 if side == "l" else -1
    other = "r" if side == "l" else "l"
    return Key(pelvis=(12 * way, -2, -8 * way), move=(-0.07 * way, -0.02, -0.03), chest=(6 * way, -5, 11 * way), head=(18 * way, -6, 13 * way),
               arm_l=AKIMBO, arm_r=AKIMBO, **{f"foot_{side}": Foot((0.24, 0.36), 34, 0.02, 30), f"foot_{other}": Foot((0.09, -0.02), 18)})


def sway_key(side: str) -> Key:
    """Обидві руки над головою гойдаються в бік side, стегна — навпаки, друга нога торкає підлогу носком."""
    way = 1 if side == "l" else -1
    other = "r" if side == "l" else "l"
    raised = {name: Arm(upper=(146 - 16 * way * out, 16), lower=(178 - 34 * way * out, 12), palm=(0.4, 0, 0.9), wrist=(0, 0), grip=0.2, shoulder=(8, 0)) for name, out in (("arm_l", 1), ("arm_r", -1))}
    return Key(pelvis=(-6 * way, 0, -13 * way), move=(0.11 * way, -0.07, 0), chest=(6 * way, -2, 12 * way), head=(8 * way, -3, 14 * way),
               **raised, **{f"foot_{side}": Foot((0.15, 0), 18), f"foot_{other}": Foot((0.11, 0.08), 22, 0.05, -34)})


FLOURISH = heel_key("l").but(chest=(12, -8, -6), head=(24, -10, -6), arm_l=Arm(upper=(106, 24), lower=(136, 26), palm=(0.2, 0.7, 0.7), wrist=(-12, 0), grip=0.15, shoulder=(6, 4)))
DANCE = [(0, EASY), (0.3, DIP), (0.55, heel_key("l")), (0.8, DIP), (1.05, heel_key("r")), (1.3, DIP), (1.55, heel_key("l")), (1.8, DIP),
         (2.2, sway_key("l")), (2.65, sway_key("r")), (3.1, sway_key("l")), (3.5, FLOURISH), (3.75, FLOURISH.but(head=(24, 6, -6))), (4.3, EASY)]

BOWED = Key(
    pelvis=(0, 26, 0), move=(0, -0.06, -0.16), chest=(0, 52, 0), head=(0, 58, 0), foot_l=Foot((0.11, 0.2), 10), foot_r=Foot((0.13, -0.16), 34),
    arm_r=Arm(upper=(8, 62), lower=(-62, 74), palm=(0, 0, -1), wrist=(4, 0), grip=0.15), arm_l=Arm(upper=(58, -8), lower=(48, 6), palm=(0.2, -0.6, 0.6), wrist=(-14, 0), grip=0.2),
)
TAKE_BOW = [
    (0, EASY), (0.4, BOWED.but(pelvis=(0, -2, 0), move=(0, None, -0.04), chest=(0, -4, 0), head=(0, -4, 0), arm_l=dict(upper=(74, 20), lower=(70, 40)))),
    (0.95, BOWED), (1.55, BOWED.but(chest=(0, 54, 0), head=(0, 61, 0))), (2.3, EASY),
]

MOVES = {"dance": DANCE, "takeBow": TAKE_BOW, "cleave": CLEAVE, "thrust": THRUST, "staffStrike": STRIKE, "invoke": INVOKE, "twinSlash": TWIN_SLASH, "loose": LOOSE, "snapShot": SNAP, "shieldBlock": SHIELD_BLOCK, "shieldOpen": SHIELD_OPEN, "drawHip": DRAW_HIP, "drawBack": DRAW_BACK, "drawBow": DRAW_BOW, "climb": CLIMB, "crawl": CRAWL, "drop": DROP, "getUp": GET_UP, "flinch": FLINCH, "slump": SLUMP, "thumbsUp": THUMBS_UP, "threaten": THREATEN, "despair": DESPAIR, "rage": RAGE}
"""Рука робить тут майже пів оберта: між ключами рівно йдуть згини суглобів, а не точки, куди тягнуться кулаки."""
BY_JOINTS = {"drawHip", "drawBack", "drawBow", "loose"}
"""Скільки довжин ноги за секунду долає рух, що повторюється."""
LOOP_SPEEDS = {"climb": 2 * CLIMB_REACH / CLIMB_SECONDS, "crawl": 2 * CRAWL_REACH / CRAWL_SECONDS}


def author_clips(doll: Doll, rate: int):
    """Ім'я, повороти кісток (кадр × кістка × 3 × 3), зсуви таза в довжинах ноги, біти опори."""
    for name, keys in STANCES.items():
        yield name, *pose_frames(doll, [doll.list_controls(key) for key in keys])
    for name, keys in MOVES.items():
        times = np.array([time for time, _ in keys])
        frames = np.linspace(0, times[-1], round(times[-1] * rate) + 1)
        controls = [doll.list_controls(key) for _, key in keys]
        smooth = PchipInterpolator(times, controls)(frames)
        turns, moves, touches = pose_frames(doll, smooth)
        yield name, bend_between(doll, times, controls, frames) if name in BY_JOINTS else turns, moves, touches


def bend_between(doll: Doll, times: np.ndarray, controls: list, frames: np.ndarray) -> np.ndarray:
    keyed = np.stack([doll.pose(row)[0] for row in controls])
    parents = [doll.names.index(parent) if parent in doll.names else None for parent in doll.parents]
    at = np.clip(np.searchsorted(times, frames, "right") - 1, 0, len(times) - 2)
    share = (frames - times[at]) / (times[at + 1] - times[at])
    eased = times[at] + share * share * (3 - 2 * share) * (times[at + 1] - times[at])
    turns = np.empty((len(frames), *keyed.shape[1:]))
    for bone, parent in enumerate(parents):
        bends = keyed[:, bone] if parent is None else np.swapaxes(keyed[:, parent], 1, 2) @ keyed[:, bone]
        flowing = Slerp(times, Rotation.from_matrix(bends))(eased).as_matrix()
        turns[:, bone] = flowing if parent is None else turns[:, parent] @ flowing
    return turns


def pose_frames(doll: Doll, controls) -> tuple:
    turns, moves = zip(*(doll.pose(row) for row in controls))
    return np.stack(turns), np.stack(moves), np.array([doll.find_touch(row) for row in controls])
