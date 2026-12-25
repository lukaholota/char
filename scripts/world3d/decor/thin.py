"""Спрощення ліній для грубіших рівнів деталізації: лишаються точки, без яких форма помітно зміниться."""
from mathutils import Vector


def distance_to_line(point, start, end):
    way = end - start
    share = 0 if way.length_squared < 1e-12 else max(0, min(1, (point - start).dot(way) / way.length_squared))
    return (point - start - way * share).length


def thin_list(spots, limit):
    """Дуглас — Пекер: лишає точки, без яких форма помітно зміниться."""
    if limit <= 0 or len(spots) < 3:
        return list(range(len(spots)))
    far, at = max((distance_to_line(spots[i], spots[0], spots[-1]), i) for i in range(1, len(spots) - 1))
    if far <= limit:
        return [0, len(spots) - 1]
    return thin_list(spots[: at + 1], limit)[:-1] + [at + i for i in thin_list(spots[at:], limit)]


def thin_profile(profile, limit):
    kept = thin_list([Vector((*point, 0)) for point in profile], min(limit, max(radius for radius, _ in profile) * 0.08))
    if len(kept) == 2 and len(profile) == 4:
        kept = [1, 2]  # обруч: лишається зовнішня смуга, а не втоплені краї
    return [profile[i] for i in kept]


def thin_path(path, radii, limit, is_loop):
    if is_loop:
        step = 1 if limit <= 0 else 2 if limit < 0.01 and len(path) >= 12 else max(1, len(path) // 6) if limit >= 0.01 else 1
        return path[::step], radii[::step]
    kept = thin_list(path, limit)
    if limit and len(kept) < 3 and len(path) > 2 and max(radii) > min(radii) * 1.3:
        kept = sorted({0, len(path) // 2, len(path) - 1})
    return [path[i] for i in kept], [radii[i] for i in kept]


def thin_outline(outline, limit):
    if limit <= 0:
        return outline
    half = len(outline) // 2
    spots = [Vector((*point, 0)) for point in outline]
    kept = thin_list(spots[: half + 1], limit)[:-1] + [half + i for i in thin_list(spots[half:] + spots[:1], limit)[:-1]]
    return [outline[i] for i in kept]
