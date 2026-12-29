"""Відкрита бочка з рідиною. Окремий пакет: сцена без неї нічого не довантажує."""
from parts import POOL, draw_pool
from storage import barrel

LEVEL = 0.86


def open_barrel(kit):
    def draw_liquid(kit, neck, high):
        kit.wood("timber", 0.5)
        kit.lathe([(neck - 0.028, high - 0.045), (neck - 0.014, LEVEL)], 26)
        kit.dye = POOL[-1][1]
        draw_pool(kit, neck - 0.014, LEVEL, 26, dyed=True)

    barrel(kit, draw_liquid)


MODELS = {"openBarrel": open_barrel}
