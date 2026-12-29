#!/usr/bin/env python3
"""Generate Spaktok's original 3D face-filter GLB assets.

Owner directive (2026-12-29): add real 3D filters. The public camera only
admits tracked cosmetics/deformation (photographic-filter-policy), so new
wearables ship as authored GLBs behind the same fail-closed contract as
the existing crystal (authored-glb, head-6dof, face-depth occlusion).
Procedural runtime previews remain rejected by RealityEffectRuntime;
these files are the authored assets themselves — original geometry,
built here from primitives with PBR materials, no external models.

Coordinate convention (matches the crystal + crown assets):
  face-width normalized units, Y down (screen space), origin at the
  asset's local anchor point (the point that must touch the anchor).
  The mount scales by live head width and rotates with head pose, so
  authored sizes are expressed relative to head width = 1.

Run:  python3 scripts/generate-face3d-assets.py
Re-running rewrites the same files deterministically (sorted output).
"""
import json, math, struct, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / 'public' / 'face-assets'

# ---------------------------------------------------------------- mesh kit
class Mesh:
    def __init__(self, name):
        self.name = name
        self.positions = []   # flat xyz
        self.normals = []
        self.indices = []

    def _n(self, a, b, c):
        ux, uy, uz = b[0]-a[0], b[1]-a[1], b[2]-a[2]
        vx, vy, vz = c[0]-a[0], c[1]-a[1], c[2]-a[2]
        nx, ny, nz = uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx
        l = math.sqrt(nx*nx+ny*ny+nz*nz) or 1.0
        return (nx/l, ny/l, nz/l)

    def tri(self, a, b, c):
        base = len(self.positions)//3
        n = self._n(a, b, c)
        for p in (a, b, c):
            self.positions.extend(p); self.normals.extend(n)
        self.indices.extend([base, base+1, base+2])

    def quad(self, a, b, c, d):
        self.tri(a, b, c); self.tri(a, c, d)

    def box(self, cx, cy, cz, sx, sy, sz):
        x0, x1 = cx-sx/2, cx+sx/2
        y0, y1 = cy-sy/2, cy+sy/2
        z0, z1 = cz-sz/2, cz+sz/2
        self.quad((x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1))   # front
        self.quad((x1,y0,z0),(x0,y0,z0),(x0,y1,z0),(x1,y1,z0))   # back
        self.quad((x1,y0,z1),(x1,y0,z0),(x1,y1,z0),(x1,y1,z1))   # right
        self.quad((x0,y0,z0),(x0,y0,z1),(x0,y1,z1),(x0,y1,z0))   # left
        self.quad((x0,y0,z0),(x1,y0,z0),(x1,y0,z1),(x0,y0,z1))   # top (y0 = up, Y down)
        self.quad((x0,y1,z1),(x1,y1,z1),(x1,y1,z0),(x0,y1,z0))   # bottom

    def sphere(self, cx, cy, cz, r, seg=18, rings=12, squash_y=1.0):
        def pt(i, j):
            th = math.pi * j / rings
            ph = 2 * math.pi * i / seg
            return (cx + r*math.sin(th)*math.cos(ph),
                    cy + r*math.cos(th)*squash_y,
                    cz + r*math.sin(th)*math.sin(ph))
        for j in range(rings):
            for i in range(seg):
                self.quad(pt(i, j), pt(i+1, j), pt(i+1, j+1), pt(i, j+1))

    def cone(self, cx, cy, cz, r, h, seg=18, point_up=True):
        # Y-down space: "up" on screen is -Y. Apex at cy-h/2 when point_up.
        apex_y = cy - h/2 if point_up else cy + h/2
        base_y = cy + h/2 if point_up else cy - h/2
        apex = (cx, apex_y, cz)
        ring = [(cx + r*math.cos(2*math.pi*i/seg), base_y,
                 cz + r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
        for i in range(seg):
            self.tri(apex, ring[(i+1) % seg], ring[i])
        # base cap
        for i in range(1, seg-1):
            self.tri(ring[0], ring[i+1], ring[i])

    def torus(self, cx, cy, cz, R, r, seg=36, tube=14, arc=math.tau):
        def pt(i, j):
            a = arc * i / seg
            b = 2 * math.pi * j / tube
            rr = R + r*math.cos(b)
            return (cx + rr*math.cos(a), cy + r*math.sin(b),
                    cz + rr*math.sin(a))
        for i in range(seg):
            for j in range(tube):
                self.quad(pt(i, j), pt(i+1, j), pt(i+1, j+1), pt(i, j+1))

    def cylinder(self, cx, cy, cz, r, h, seg=18, axis='y'):
        if axis == 'y':
            top, bot = cy-h/2, cy+h/2
            rt = [(cx + r*math.cos(2*math.pi*i/seg), top, cz + r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
            rb = [(cx + r*math.cos(2*math.pi*i/seg), bot, cz + r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
        else:  # axis x (temple-to-temple)
            lft, rgt = cx-h/2, cx+h/2
            rt = [(lft, cy + r*math.cos(2*math.pi*i/seg), cz + r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
            rb = [(rgt, cy + r*math.cos(2*math.pi*i/seg), cz + r*math.sin(2*math.pi*i/seg)) for i in range(seg)]
        for i in range(seg):
            self.quad(rt[i], rb[i], rb[(i+1) % seg], rt[(i+1) % seg])
        for i in range(1, seg-1):
            self.tri(rt[0], rt[i+1], rt[i])
            self.tri(rb[0], rb[i], rb[i+1])

    def octahedron(self, cx, cy, cz, rx, ry, rz):
        top = (cx, cy-ry, cz); bot = (cx, cy+ry, cz)
        ring = [(cx+rx, cy, cz), (cx, cy, cz+rz), (cx-rx, cy, cz), (cx, cy, cz-rz)]
        for i in range(4):
            self.tri(top, ring[i], ring[(i+1) % 4])
            self.tri(bot, ring[(i+1) % 4], ring[i])

# ------------------------------------------------------------------- assets
def build_butterfly():
    """Symmetric butterfly resting on the forehead anchor (localAnchor 0,0,0).
    Two raised wings + body; wing span ~0.86 head-widths, sits above anchor."""
    parts = []
    mat = {'name': 'Spaktok Butterfly Wing',
           'pbrMetallicRoughness': {'baseColorFactor': [0.62, 0.42, 1.0, 1.0],
                                    'metallicFactor': 0.35, 'roughnessFactor': 0.32},
           'emissiveFactor': [0.10, 0.05, 0.22], 'doubleSided': True}
    for side, sgn in (('Left', -1), ('Right', 1)):
        m = Mesh(f'Wing{side}')
        # upper wing: flattened, tilted shell
        m.sphere(sgn*0.20, -0.10, 0.0, 0.16, seg=16, rings=10, squash_y=0.55)
        # lower wing
        m.sphere(sgn*0.15, 0.06, 0.0, 0.11, seg=14, rings=9, squash_y=0.5)
        parts.append((m, mat))
    body = Mesh('Body')
    body.sphere(0, -0.02, 0.01, 0.045, seg=12, rings=9, squash_y=1.7)
    body_mat = {'name': 'Spaktok Butterfly Body',
                'pbrMetallicRoughness': {'baseColorFactor': [0.16, 0.10, 0.30, 1.0],
                                         'metallicFactor': 0.6, 'roughnessFactor': 0.4},
                'doubleSided': True}
    parts.append((body, body_mat))
    return 'SpaktokButterflyHead', parts

def build_heart_gem():
    """Faceted heart gem on the forehead anchor, tip down toward the anchor."""
    m = Mesh('HeartGem')
    # heart outline extruded with a bevelled front (two spheres + cone tip)
    m.sphere(-0.075, -0.10, 0.0, 0.085, seg=14, rings=10, squash_y=0.9)
    m.sphere( 0.075, -0.10, 0.0, 0.085, seg=14, rings=10, squash_y=0.9)
    m.cone(0, 0.03, 0.0, 0.115, 0.24, seg=14, point_up=False)  # tip down (+Y)
    m.octahedron(0, -0.085, 0.055, 0.05, 0.07, 0.03)           # front facet sparkle
    mat = {'name': 'Spaktok Ruby Heart',
           'pbrMetallicRoughness': {'baseColorFactor': [0.95, 0.16, 0.34, 1.0],
                                    'metallicFactor': 0.25, 'roughnessFactor': 0.12},
           'emissiveFactor': [0.16, 0.02, 0.05], 'doubleSided': True}
    return 'SpaktokHeartGemHead', [(m, mat)]

def build_star_crown():
    """Open circlet band with five points, resting on forehead anchor."""
    parts = []
    band = Mesh('CircletBand')
    band.torus(0, -0.06, 0.0, 0.30, 0.028, seg=40, tube=10)
    band_mat = {'name': 'Spaktok Star Gold',
                'pbrMetallicRoughness': {'baseColorFactor': [0.92, 0.66, 0.23, 1.0],
                                         'metallicFactor': 0.92, 'roughnessFactor': 0.22},
                'doubleSided': True}
    parts.append((band, band_mat))
    spikes = Mesh('CircletPoints')
    for k in range(5):
        a = math.pi * (k / 4.0)          # spread across the front arc
        x = 0.30 * math.cos(math.pi - a) * -1  # mirror-safe symmetric spread
        x = (k - 2) * 0.15
        spikes.cone(x, -0.16, 0.028, 0.035, 0.14, seg=10, point_up=True)
    parts.append((spikes, band_mat))
    gem = Mesh('CircletGem')
    gem.octahedron(0, -0.06, 0.045, 0.055, 0.075, 0.04)
    gem_mat = {'name': 'Spaktok Azure Gem',
               'pbrMetallicRoughness': {'baseColorFactor': [0.20, 0.55, 1.0, 1.0],
                                        'metallicFactor': 0.3, 'roughnessFactor': 0.1},
               'emissiveFactor': [0.03, 0.10, 0.20], 'doubleSided': True}
    parts.append((gem, gem_mat))
    return 'SpaktokStarCircletHead', parts

def build_visor():
    """Futuristic visor at eyes_center: curved lens band + temple arms.
    Local anchor (0,0,0) = eyes center; lens sits slightly forward (+Z)."""
    parts = []
    lens = Mesh('VisorLens')
    # curved band made of faceted segments following a shallow arc
    for k in range(9):
        a = math.radians(-52 + k * 13)
        x = 0.34 * math.sin(a)
        z = 0.10 + 0.34 * (1 - math.cos(a)) * -1 + 0.06
        seg = Mesh('seg')
        seg.box(x, 0.0, 0.16 - 0.20*(1-math.cos(a)), 0.085, 0.13, 0.03)
        lens.positions.extend(seg.positions); lens.normals.extend(seg.normals)
        base = len(lens.indices)//3
        lens.indices.extend(i + base for i in seg.indices)
    lens_mat = {'name': 'Spaktok Visor Cyan',
                'pbrMetallicRoughness': {'baseColorFactor': [0.25, 0.75, 1.0, 1.0],
                                         'metallicFactor': 0.55, 'roughnessFactor': 0.08},
                'emissiveFactor': [0.04, 0.16, 0.22], 'doubleSided': True}
    parts.append((lens, lens_mat))
    frame = Mesh('VisorFrame')
    frame.box(0, 0.085, 0.13, 0.62, 0.025, 0.035)   # brow bar
    frame.box(-0.33, 0.0, 0.02, 0.03, 0.05, 0.22)   # temple arm L (toward -Z = away)
    frame.box( 0.33, 0.0, 0.02, 0.03, 0.05, 0.22)   # temple arm R
    frame_mat = {'name': 'Spaktok Visor Frame',
                 'pbrMetallicRoughness': {'baseColorFactor': [0.10, 0.12, 0.18, 1.0],
                                          'metallicFactor': 0.85, 'roughnessFactor': 0.3},
                 'doubleSided': True}
    parts.append((frame, frame_mat))
    return 'SpaktokVisorHead', parts

# -------------------------------------------------------------------- writer
def write_glb(filename, root_name, parts):
    """parts: list of (Mesh, material-dict). One scene, one node per part."""
    accessors, buffer_views, meshes, materials, nodes = [], [], [], [], []
    bin_chunks = []
    offset = 0
    def add_view(data: bytes):
        nonlocal offset
        pad = (-len(data)) % 4
        chunk = data + b'\x00'*pad
        buffer_views.append({'buffer': 0, 'byteOffset': offset, 'byteLength': len(data)})
        bin_chunks.append(chunk); offset += len(chunk)
        return len(buffer_views)-1
    def add_accessor(view, comp_type, count, type_, minv=None, maxv=None):
        acc = {'bufferView': view, 'componentType': comp_type, 'count': count, 'type': type_}
        if minv is not None: acc['min'] = minv
        if maxv is not None: acc['max'] = maxv
        accessors.append(acc); return len(accessors)-1
    mat_index = {}
    for mesh, mat in parts:
        key = mat['name']
        if key not in mat_index:
            materials.append(mat); mat_index[key] = len(materials)-1
        pos = [round(v, 6) for v in mesh.positions]
        nor = [round(v, 6) for v in mesh.normals]
        xs, ys, zs = pos[0::3], pos[1::3], pos[2::3]
        pv = add_view(struct.pack('<%df' % len(pos), *pos))
        pa = add_accessor(pv, 5126, len(pos)//3, 'VEC3',
                          [min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)])
        nv = add_view(struct.pack('<%df' % len(nor), *nor))
        na = add_accessor(nv, 5126, len(nor)//3, 'VEC3')
        iv = add_view(struct.pack('<%dI' % len(mesh.indices), *mesh.indices))
        ia = add_accessor(iv, 5125, len(mesh.indices), 'SCALAR')
        meshes.append({'name': mesh.name, 'primitives': [
            {'attributes': {'POSITION': pa, 'NORMAL': na}, 'indices': ia,
             'material': mat_index[key]}]})
        nodes.append({'name': mesh.name, 'mesh': len(meshes)-1})
    gltf = {
        'asset': {'version': '2.0', 'generator': 'Spaktok original asset generator (scripts/generate-face3d-assets.py)'},
        'scene': 0, 'scenes': [{'name': root_name, 'nodes': list(range(len(nodes)))}],
        'nodes': nodes, 'meshes': meshes, 'materials': materials,
        'accessors': accessors, 'bufferViews': buffer_views,
        'buffers': [{'byteLength': offset}],
    }
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((-len(js)) % 4)
    bin_data = b''.join(bin_chunks)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    blob = struct.pack('<III', 0x46546C67, 2, total)
    blob += struct.pack('<II', len(js), 0x4E4F534A) + js
    blob += struct.pack('<II', len(bin_data), 0x004E4942) + bin_data
    path = OUT / filename
    path.write_bytes(blob)
    tris = sum(len(m.indices)//3 for m, _ in parts)
    verts = sum(len(m.positions)//3 for m, _ in parts)
    print(f'{filename}: {len(blob)} bytes, {len(parts)} meshes, {verts} verts, {tris} tris')
    return path

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    write_glb('spaktok-butterfly.glb', *build_butterfly())
    write_glb('spaktok-heart-gem.glb', *build_heart_gem())
    write_glb('spaktok-star-circlet.glb', *build_star_crown())
    write_glb('spaktok-visor.glb', *build_visor())

if __name__ == '__main__':
    main()
