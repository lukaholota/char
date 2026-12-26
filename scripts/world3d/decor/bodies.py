"""Тіла предметів: бруси з фаскою, точені, ковані й ткані форми та криві, якими їх ведуть."""
import math

import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

from thin import thin_outline, thin_path, thin_profile

UP = Vector((0, 1, 0))


class Bodies:
    """Основа для Kit: кожне тіло креслить сітку й віддає її в emit."""

    def box(self, center, size, bevel=None, cuts=None, rough=0.0015, taper=(1, 1), bow=0.0, turn=(0, 0, 0), grain=None):
        """taper — звуження верхнього (за довгою віссю) кінця; bow — прогин; rough — нерівність тесання."""
        long = max(range(3), key=lambda axis: size[axis]) if grain is None else grain
        bevel = min(0.012, min(size) * 0.22) if bevel is None else bevel
        cuts = round(size[long] / 0.42) if cuts is None else cuts
        shift = Vector((self.between(0, 40), self.between(0, 40), self.between(0, 40)))
        grain_shift = (self.between(0, 1.6), self.between(0, 1.6))
        if not self.is_kept:
            return
        mesh = bmesh.new()
        bmesh.ops.create_cube(mesh, size=1.0)
        bmesh.ops.scale(mesh, vec=size, verts=mesh.verts)
        cuts = self.pick(cuts, min(cuts, 1) if bow else 0, 0)
        if cuts:
            along = [edge for edge in mesh.edges if abs((edge.verts[0].co - edge.verts[1].co)[long]) > 1e-6]
            bmesh.ops.subdivide_edges(mesh, edges=along, cuts=cuts)
        worn = bevel_sharp(mesh, bevel if self.level < 2 else 0)
        others = [axis for axis in range(3) if axis != long]
        for vertex in mesh.verts:
            share = vertex.co[long] / size[long] + 0.5
            for axis, narrow in zip(others, taper):
                vertex.co[axis] *= 1 + (narrow - 1) * share
            vertex.co[others[0]] += bow * (1 - (share * 2 - 1) ** 2)
            if rough and self.level == 0:
                vertex.co += noise.noise_vector(vertex.co * 7 + shift) * rough
        self.emit(mesh, worn, map_box(long, grain_shift), Matrix.Translation(center) @ Euler(turn, "YXZ").to_matrix().to_4x4())

    def beam(self, start, end, width, height=None, **options):
        start, end = Vector(start), Vector(end)
        way = end - start
        if abs(way.normalized().y) > 0.999:
            return self.box((start + end) / 2, (width, way.length, height or width), **options)
        with self.at():
            across = UP.cross(way).normalized()
            upward = way.normalized().cross(across)
            frame = Matrix((across, upward, way.normalized())).transposed().to_4x4()
            self.place = self.place @ Matrix.Translation((start + end) / 2) @ frame
            self.box((0, 0, 0), (width, height or width, way.length), grain=2, **options)

    def lathe(self, profile, sides=16, wobble=0.0, squash=1.0, arc=1.0, prism=False, smooth=42):
        """Точене тіло: профіль [радіус, висота] знизу вгору, назовні праворуч; prism — грані видимі, тож їх число стале."""
        sides = sides if prism else max(5, round(sides * self.pick(1, 0.6, 0.4)))
        shift, grain_shift = self.between(0, 40), (self.between(0, 1.6), self.between(0, 1.6))
        if not self.is_kept:
            return
        profile = thin_profile(profile, self.pick(0, 0.0035, 0.012))
        widest = max(radius for radius, _ in profile)
        mesh, rings, heights = bmesh.new(), [], [0.0]
        for index, (radius, y) in enumerate(profile):
            if index:
                heights.append(heights[-1] + math.dist(profile[index - 1], profile[index]))
            if radius < 1e-5:
                rings.append([mesh.verts.new((0, y, 0))])
                continue
            count = sides if arc >= 1 else sides + 1
            spots = [(side / sides) * math.tau * arc for side in range(count)]
            reach = [radius * (1 + wobble * noise.noise((math.sin(angle) * 1.7 + shift, y * 9, math.cos(angle) * 1.7))) for angle in spots]
            rings.append([mesh.verts.new((math.sin(angle) * r, y, math.cos(angle) * r * squash)) for angle, r in zip(spots, reach)])
        around = [(side / sides) * math.tau * widest * arc for side in range(sides + 1)]
        uvs = {}
        for index in range(1, len(rings)):
            below, above = rings[index - 1], rings[index]
            is_flat = abs(profile[index][1] - profile[index - 1][1]) < 0.3 * abs(profile[index][0] - profile[index - 1][0])
            for side in range(sides):
                corners = [(below, side, index - 1), (below, side + 1, index - 1), (above, side + 1, index), (above, side, index)]
                spots, marks = [], []
                for ring, at, row in corners:
                    vertex = ring[at % len(ring)]
                    if vertex not in spots:
                        spots.append(vertex)
                        marks.append((vertex.co.x + grain_shift[0], vertex.co.z + grain_shift[1]) if is_flat else (heights[row] + grain_shift[0], around[side if len(ring) == 1 else at] + grain_shift[1]))
                if len(spots) > 2:
                    uvs[mesh.faces.new(spots)] = marks
        self.emit(mesh, set(), lambda face: uvs[face], Matrix.Identity(4), smooth=smooth)

    def tube(self, path, radii, sides=8, caps=True, is_loop=False, flat=1.0):
        """Труба змінного перерізу вздовж ламаної; flat < 1 сплющує її вздовж власної нормалі."""
        path = [Vector(point) for point in path]
        radii = [radii] * len(path) if isinstance(radii, (int, float)) else list(radii)
        grain_shift = (self.between(0, 1.6), self.between(0, 1.6))
        if not self.is_kept:
            return
        sides = max(4, round(sides * self.pick(1, 0.65, 0.5)))
        path, radii = thin_path(path, radii, self.pick(0, 0.004, 0.015), is_loop)
        count, mesh, rings, across = len(path), bmesh.new(), [], None
        for index, point in enumerate(path):
            before = path[index - 1] if index or is_loop else point
            after = path[(index + 1) % count] if index < count - 1 or is_loop else point
            way = (after - before).normalized()
            across = way.orthogonal().normalized() if across is None else (across - way * across.dot(way)).normalized()
            upward = way.cross(across)
            rings.append([mesh.verts.new(point + (across * math.cos(turn) + upward * math.sin(turn) * flat) * radii[index]) for turn in (side / sides * math.tau for side in range(sides))])
        uvs, along, girth = {}, 0.0, math.tau * max(radii)
        for index in range(1, count + (1 if is_loop else 0)):
            below, above = rings[index - 1], rings[index % count]
            step = (path[index % count] - path[index - 1]).length
            for side in range(sides):
                after = (side + 1) % sides
                face = mesh.faces.new((below[side], below[after], above[after], above[side]))
                left, right = side / sides * girth + grain_shift[1], (side + 1) / sides * girth + grain_shift[1]
                low, high = along + grain_shift[0], along + step + grain_shift[0]
                uvs[face] = [(low, left), (low, right), (high, right), (high, left)]
            along += step
        if caps and not is_loop:
            for ring in (rings[0][::-1], rings[-1]):
                face = mesh.faces.new(ring)
                uvs[face] = [(math.cos(i / sides * math.tau) * radii[0], math.sin(i / sides * math.tau) * radii[0]) for i in range(sides)]
        self.emit(mesh, set(), lambda face: uvs[face], Matrix.Identity(4), smooth=50)

    def plate(self, outline, thick, bevel=None, grain=0, rough=0.0):
        """Вирізана з дошки чи листа форма: контур у площині XY проти годинникової, товщина вздовж Z."""
        bevel = min(0.006, thick * 0.3) if bevel is None else bevel
        shift = Vector((self.between(0, 40), 0, 0))
        grain_shift = (self.between(0, 1.6), self.between(0, 1.6))
        if not self.is_kept:
            return
        outline = thin_outline(outline, self.pick(0, 0.003, 0.012))
        mesh = bmesh.new()
        face = mesh.faces.new([mesh.verts.new((x, y, -thick / 2)) for x, y in outline])
        face.normal_update()
        if face.normal.z > 0:
            face.normal_flip()
        grown = bmesh.ops.extrude_face_region(mesh, geom=[face])["geom"]
        bmesh.ops.translate(mesh, vec=(0, 0, thick), verts=[item for item in grown if isinstance(item, bmesh.types.BMVert)])
        bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
        worn = bevel_sharp(mesh, bevel if self.level < 2 else 0, 65)
        if rough and self.level == 0:
            for vertex in mesh.verts:
                vertex.co += noise.noise_vector(vertex.co * 7 + shift) * rough
        self.emit(mesh, worn, map_box(grain, grain_shift), Matrix.Identity(4), smooth=38)

    def strap(self, path, across, width, thick=0.004, lift=0.0):
        """Кована смуга на поверхні: лице й бічні ребра, зворот схований."""
        path, across = [Vector(point) for point in path], Vector(across).normalized()
        grain_shift = (self.between(0, 1), self.between(0, 1))
        if not self.is_kept:
            return
        path = thin_path(path, [0] * len(path), self.pick(0, 0.004, 0.012), False)[0]
        mesh, rows, along = bmesh.new(), [], [0.0]
        for index, point in enumerate(path):
            way = (path[min(len(path) - 1, index + 1)] - path[max(0, index - 1)]).normalized()
            out = across.cross(way).normalized()
            if index:
                along.append(along[-1] + (point - path[index - 1]).length)
            edge = min(0.003, thick * 0.6)
            rows.append([mesh.verts.new(point + across * side * width / 2 + out * (lift + high)) for side, high in ((-1, -0.002), (-1 + edge * 2 / width, thick), (1 - edge * 2 / width, thick), (1, -0.002))])
        spans, uvs, worn = [0, thick, thick + width, thick * 2 + width], {}, set()
        for index in range(1, len(rows)):
            for side in range(3):
                face = mesh.faces.new((rows[index - 1][side], rows[index - 1][side + 1], rows[index][side + 1], rows[index][side]))
                uvs[face] = [(along[row] + grain_shift[0], spans[column] + grain_shift[1]) for row, column in ((index - 1, side), (index - 1, side + 1), (index, side + 1), (index, side))]
                if side != 1:
                    worn.add(face)
        for row, corners in ((0, rows[0][::-1]), (-1, rows[-1])):
            face = mesh.faces.new(corners)
            uvs[face] = [(along[row] + grain_shift[0], spot + grain_shift[1]) for spot in (spans[::-1] if row == 0 else spans)]
        self.emit(mesh, worn, lambda face: uvs[face], Matrix.Identity(4), smooth=30)

    def stud(self, spot, out, radius=0.01, high=None):
        """Кована шапка цвяха."""
        if not self.is_kept or self.level > 1:
            return
        frame = UP.rotation_difference(Vector(out)).to_matrix().to_4x4()
        with self.at():
            self.place = self.place @ Matrix.Translation(spot) @ frame
            high = high or radius * 0.55
            self.lathe([(radius, -0.002), (radius * 0.72, high * 0.7), (0, high)], self.pick(7, 8))

    def sheet(self, columns, rows, spot, uv=None, edge=0.0):
        """Полотно за сіткою точок spot(частка вшир, частка вздовж); edge — видима товщина краю."""
        grain_shift = (self.between(0, 1), self.between(0, 1))
        if not self.is_kept:
            return
        columns, rows = [max(min(2, count), round(count * self.pick(1, 0.6, 0.35))) for count in (columns, rows)]
        mesh = bmesh.new()
        grid = [[mesh.verts.new(spot(column / columns, row / rows)) for column in range(columns + 1)] for row in range(rows + 1)]
        middle = rows // 2
        wide = [0.0] + list(np.cumsum([(grid[middle][i + 1].co - grid[middle][i].co).length for i in range(columns)]))
        long = [0.0] + list(np.cumsum([(grid[i + 1][columns // 2].co - grid[i][columns // 2].co).length for i in range(rows)]))
        uvs = {}
        for row in range(rows):
            for column in range(columns):
                corners = ((row, column), (row + 1, column), (row + 1, column + 1), (row, column + 1))
                face = mesh.faces.new([grid[r][c] for r, c in corners])
                uvs[face] = [(long[r] + grain_shift[0], wide[c] + grain_shift[1]) if uv is None else uv(c / columns, r / rows) for r, c in corners]
        if edge:
            mesh.normal_update()
            rim = [edge_ for edge_ in mesh.edges if edge_.is_boundary]
            inward = {vertex: -vertex.normal * edge for edge_ in rim for vertex in edge_.verts}
            low = {vertex: mesh.verts.new(vertex.co + way) for vertex, way in inward.items()}
            for edge_ in rim:
                loop = edge_.link_loops[0]
                first, second = loop.vert, loop.link_loop_next.vert
                face = mesh.faces.new((second, first, low[first], low[second]))
                uvs[face] = [(0, 0), ((first.co - second.co).length, 0), ((first.co - second.co).length, edge), (0, edge)]
        self.emit(mesh, set(), lambda face: uvs[face], Matrix.Identity(4), smooth=60)

    def blob(self, center, size, detail=2, power=2.0, rough=0.0, frequency=3.0, carve=None):
        """Округле тіло: хліб, подушка, полумʼя. power > 2 — ближче до бруска; carve(точка) → на скільки метрів її підняти."""
        shift = Vector((self.between(0, 40), self.between(0, 40), self.between(0, 40)))
        if not self.is_kept:
            return
        mesh = bmesh.new()
        columns, rows = [(6, 3), (9, 5), (14, 8), (22, 12), (46, 26)][max(0, detail - self.level)]
        bmesh.ops.create_uvsphere(mesh, u_segments=columns, v_segments=rows, radius=1.0)
        for vertex in mesh.verts:
            way = Vector((vertex.co.x, vertex.co.z, -vertex.co.y))
            spread = sum(abs(part) ** power for part in way) ** (1 / power)
            spot = way / spread * (1 + rough * noise.noise(way * frequency + shift))
            vertex.co = [part * full / 2 for part, full in zip(spot, size)]
            vertex.co.y += carve(vertex.co) if carve and not self.level else 0
        self.emit(mesh, set(), map_box(0, (shift.x % 1, shift.y % 1)), Matrix.Translation(center), smooth=80)


def bevel_sharp(mesh, width, angle=30):
    if width <= 0:
        return set()
    sharp = [edge for edge in mesh.edges if edge.is_manifold and edge.calc_face_angle(0) > math.radians(angle)]
    return set(bmesh.ops.bevel(mesh, geom=sharp, offset=width, offset_type="OFFSET", segments=1, profile=0.5, affect="EDGES", clamp_overlap=True)["faces"])


def map_box(grain, shift):
    """Волокна йдуть уздовж U, як у MeshWriter.box."""
    def map_face(face):
        out = max(range(3), key=lambda axis: abs(face.normal[axis]))
        first, second = [axis for axis in range(3) if axis != out]
        if second == grain:
            first, second = second, first
        return [(corner.co[first] + shift[0], corner.co[second] + shift[1]) for corner in face.verts]
    return map_face


def ring(radius, y=0.0, count=16, x=0.0, z=0.0):
    return [(x + math.sin(i / count * math.tau) * radius, y, z + math.cos(i / count * math.tau) * radius) for i in range(count)]


def arc(center, radius, start, end, count, plane="xy"):
    spots = []
    for i in range(count + 1):
        turn = start + (end - start) * i / count
        a, b = math.cos(turn) * radius, math.sin(turn) * radius
        spots.append({"xy": (center[0] + a, center[1] + b, center[2]), "zy": (center[0], center[1] + b, center[2] + a), "xz": (center[0] + a, center[1], center[2] + b)}[plane])
    return spots


def curve(points, count):
    """Плавна крива через задані точки (Кетмелл — Ром)."""
    spots = [Vector(point) for point in points]
    padded = [spots[0] * 2 - spots[1], *spots, spots[-1] * 2 - spots[-2]]
    found = []
    for i in range(count + 1):
        at = min(len(spots) - 1 - 1e-9, i / count * (len(spots) - 1))
        n, t = int(at), at - int(at)
        a, b, c, d = padded[n : n + 4]
        found.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return found
