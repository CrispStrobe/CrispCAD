# SPDX-License-Identifier: BSD-3-Clause
# Copyright (c) 2026 CrispCAD contributors
#
# Writes the FreeCAD test files of tests/fixtures/freecad/ (P26, FreeCAD import) and, next to
# each, a JSON with what FreeCAD itself says about every object: name, label, type, placement,
# volume, area and bounding box of its shape, and for the fillet/chamfer file the edges used.
# These files are original CrispCAD test data (BSD-3-Clause), made by running FreeCAD; no FreeCAD
# source code was read or copied.
#
# The same script made each set, run by FreeCAD's release AppImages on Linux (Ubuntu 24.04, under
# xvfb-run so that the GUI writes GuiDocument.xml with the colours):
#   v26.3/    FreeCAD 26.3.0  (FreeCAD_26.3-Linux-x86_64.AppImage, git bdfd04f95)
#   v1.0.2/   FreeCAD 1.0.2   (FreeCAD_1.0.2-conda-Linux-x86_64-py311.AppImage)
#   v0.21.2/  FreeCAD 0.21.2  (FreeCAD-0.21.2-Linux-x86_64.AppImage)
# Geometry (volume and box of every solid) is the same in all three; the file layouts differ (shape
# entries <Object>.Shape.brp since 1.0, PartShape<n>.brp before; colours as ShapeAppearance material
# lists since 1.0, ShapeColor/DiffuseColor before; Pad/Pocket SideType since 26, Midplane and Type
# 'TwoLengths' before; AttachmentSupport since 1.0, Support before).
# Rerun (with the GUI, so that GuiDocument.xml with the colours is written; headless runs make the
# files without colours):
#   P26_OUT=/path/to/out xvfb-run -a squashfs-root/AppRun freecad make-fixtures.py
#   P26_OUT=/path/to/out squashfs-root/AppRun freecadcmd make-fixtures.py      # no colours
import json
import math
import os
import sys
import traceback

import FreeCAD as App
import Part
import Sketcher

GUI = App.GuiUp
if GUI:
    import FreeCADGui as Gui

OUT = os.environ.get('P26_OUT', os.getcwd())
V = App.Vector
LOG = []


def log(*a):
    LOG.append(' '.join(str(x) for x in a))
    print(*a, flush=True)


def colour(obj, rgb, faces=None):
    """Sets the object's colour (view provider: GUI only)."""
    if not GUI or obj.ViewObject is None:
        return
    obj.ViewObject.ShapeColor = rgb
    if faces is not None:
        try:
            obj.ViewObject.DiffuseColor = faces
        except Exception as e:  # newer FreeCAD keeps per-face colours as ShapeAppearance
            log('DiffuseColor failed', obj.Name, e)


def side(feature, kind):
    """FreeCAD 26 has SideType ('One side', 'Two sides', 'Symmetric'); 1.0 has Midplane and Type 'TwoLengths'."""
    if 'SideType' in feature.PropertiesList:
        feature.SideType = kind
    elif kind == 'Symmetric':
        feature.Midplane = True
    else:
        feature.Type = 'TwoLengths'


def origin_feature(body, role):
    return [f for f in body.Origin.OriginFeatures if f.Role == role][0]


def sketch(body, name, plane='XY_Plane', offset=None, support=None):
    sk = body.newObject('Sketcher::SketchObject', name)
    target = support if support else [(origin_feature(body, plane), '')]
    if 'AttachmentSupport' in sk.PropertiesList:
        sk.AttachmentSupport = target
    else:  # FreeCAD before 1.0
        sk.Support = target
    sk.MapMode = 'FlatFace'
    if offset is not None:
        sk.AttachmentOffset = offset
    return sk


def closed_lines(sk, pts):
    """A closed polygon of lines with coincident corners."""
    n = len(pts)
    first = sk.GeometryCount
    for i in range(n):
        a, b = pts[i], pts[(i + 1) % n]
        sk.addGeometry(Part.LineSegment(V(a[0], a[1], 0), V(b[0], b[1], 0)), False)
    for i in range(n):
        sk.addConstraint(Sketcher.Constraint('Coincident', first + i, 2, first + (i + 1) % n, 1))
    return first


def rect(sk, x0, y0, x1, y1):
    return closed_lines(sk, [(x0, y0), (x1, y0), (x1, y1), (x0, y1)])


def circle(sk, cx, cy, r):
    return sk.addGeometry(Part.Circle(V(cx, cy, 0), V(0, 0, 1), r), False)


def vec(v):
    return [round(v.x, 9), round(v.y, 9), round(v.z, 9)]


def placement(p):
    q = p.Rotation.Q
    return {'base': vec(p.Base), 'rotation_quaternion_xyzw': [round(c, 12) for c in q],
            'axis': vec(p.Rotation.Axis), 'angle_deg': round(math.degrees(p.Rotation.Angle), 9)}


def describe_shape(s):
    d = {'null': s.isNull()}
    if s.isNull():
        return d
    bb = s.BoundBox
    d.update({
        'type': s.ShapeType,
        'valid': s.isValid(),
        'solids': len(s.Solids), 'shells': len(s.Shells), 'faces': len(s.Faces),
        'edges': len(s.Edges), 'vertices': len(s.Vertexes),
        'volume': s.Volume if s.Solids else 0.0,
        'area': s.Area,
        'bbox': {'min': [bb.XMin, bb.YMin, bb.ZMin], 'max': [bb.XMax, bb.YMax, bb.ZMax]},
        'shape_placement': placement(s.Placement),
    })
    return d


def record(doc, extra=None):
    objs = []
    for o in doc.Objects:
        e = {'name': o.Name, 'label': o.Label, 'type': o.TypeId}
        if hasattr(o, 'Placement'):
            e['placement'] = placement(o.Placement)
        try:
            e['global_placement'] = placement(o.getGlobalPlacement())
        except Exception:
            pass
        parent = o.getParentGeoFeatureGroup() if hasattr(o, 'getParentGeoFeatureGroup') else None
        if parent is not None:
            e['parent'] = parent.Name
        if hasattr(o, 'Shape') and not o.TypeId.startswith('App::Origin') and o.TypeId not in ('App::Line', 'App::Plane'):
            e['shape'] = describe_shape(o.Shape)
            # The shape where FreeCAD shows it: the object's own shape placed by its containers.
            try:
                g = o.Shape.copy()
                # A feature's shape is in its Body's frame placed by the Body; containers above add theirs.
                above = parent.getParentGeoFeatureGroup() if parent is not None and o.TypeId.startswith('PartDesign::') and o.TypeId != 'PartDesign::Body' else parent
                if above is not None:
                    g.transformShape(above.getGlobalPlacement().toMatrix())
                if not g.isNull():
                    bb = g.BoundBox
                    e['shape']['world_bbox'] = {'min': [bb.XMin, bb.YMin, bb.ZMin], 'max': [bb.XMax, bb.YMax, bb.ZMax]}
            except Exception as ex:
                e['shape']['world_bbox_error'] = str(ex)
        for prop in ('Length', 'Length2', 'Type', 'Type2', 'SideType', 'StartType', 'Reversed', 'Midplane', 'Radius', 'Size', 'Angle', 'Occurrences', 'Visibility'):
            if prop in o.PropertiesList:
                val = getattr(o, prop)
                e.setdefault('props', {})[prop] = val.Value if hasattr(val, 'Value') else (val if isinstance(val, (bool, int, float, str)) else str(val))
        if o.ExpressionEngine:
            e['expressions'] = [[p, x] for p, x in o.ExpressionEngine]
        if o.TypeId == 'Spreadsheet::Sheet':
            cells = {}
            for addr in o.getUsedCells():
                cells[addr] = {'content': o.getContents(addr), 'alias': o.getAlias(addr), 'value': (lambda v: v.Value if hasattr(v, 'Value') else v)(o.get(addr))}
            e['cells'] = cells
        for link in ('BaseFeature', 'Tip', 'Profile', 'Base', 'Tool'):
            if link in o.PropertiesList:
                val = getattr(o, link)
                if isinstance(val, tuple) and len(val) == 2 and hasattr(val[0], 'Name'):
                    val = [val[0].Name, list(val[1])]
                elif val is not None and hasattr(val, 'Name'):
                    val = val.Name
                elif val is not None:
                    continue  # not a link (e.g. a Revolution's Base point)
                e.setdefault('links', {})[link] = val
        if 'Group' in o.PropertiesList:
            e['group'] = [g.Name for g in o.Group]
        vo = getattr(o, 'ViewObject', None) if GUI else None
        if vo is not None:
            if 'ShapeAppearance' in vo.PropertiesList:
                e['shape_color'] = [round(c, 6) for c in list(vo.ShapeAppearance[0].DiffuseColor)[:3]]
                if len(vo.ShapeAppearance) > 1:
                    e['face_colors'] = [[round(c, 6) for c in list(m.DiffuseColor)[:3]] for m in vo.ShapeAppearance]
            elif 'ShapeColor' in vo.PropertiesList:
                e['shape_color'] = [round(c, 6) for c in list(vo.ShapeColor)[:3]]
                if 'DiffuseColor' in vo.PropertiesList and len(vo.DiffuseColor) > 1:
                    e['face_colors'] = [[round(c, 6) for c in list(x)[:3]] for x in vo.DiffuseColor]
            e['visible'] = bool(vo.Visibility)
        if hasattr(o, 'State') and o.State and o.State != ['Touched']:
            e['state'] = list(o.State)
        objs.append(e)
    out = {'freecad': App.Version()[:4], 'gui': GUI, 'objects': objs}
    if extra:
        out.update(extra)
    return out


def save(doc, name, extra=None):
    doc.recompute()
    bad = [o.Name for o in doc.Objects if 'Invalid' in (o.State or []) or 'Error' in (o.State or [])]
    if bad:
        log(name, 'INVALID objects', bad)
    path = os.path.join(OUT, name + '.FCStd')
    doc.saveAs(path)
    data = record(doc, extra)
    data['invalid_objects'] = bad
    with open(os.path.join(OUT, name + '.json'), 'w') as f:
        json.dump(data, f, indent=1, sort_keys=False, default=str)
    log('saved', path, os.path.getsize(path))
    App.closeDocument(doc.Name)


def edges_of(shape, pred):
    found = []
    for i, e in enumerate(shape.Edges):
        if pred([v.Point for v in e.Vertexes], e):
            found.append('Edge%d' % (i + 1))
    return found


def edge_info(shape, names):
    out = {}
    for n in names:
        e = shape.getElement(n)
        out[n] = {'curve': e.Curve.TypeId, 'vertices': [vec(v.Point) for v in e.Vertexes],
                  'mid': vec(e.valueAt((e.FirstParameter + e.LastParameter) / 2)), 'length': e.Length}
    return out


def near(a, b):
    return abs(a - b) < 1e-7


# a. Part primitives with names and colours ------------------------------------------------------
def part_primitives():
    doc = App.newDocument('part_primitives')
    box = doc.addObject('Part::Box', 'Box')
    box.Label = 'Red block'
    box.Length, box.Width, box.Height = 20, 10, 5
    cyl = doc.addObject('Part::Cylinder', 'Cylinder')
    cyl.Label = 'Green pin'
    cyl.Radius, cyl.Height = 3, 12
    cyl.Placement = App.Placement(V(30, 0, 0), App.Rotation())
    sph = doc.addObject('Part::Sphere', 'Sphere')
    sph.Label = 'Blue ball'
    sph.Radius = 4
    sph.Placement = App.Placement(V(50, 0, 0), App.Rotation())
    turned = doc.addObject('Part::Box', 'Box001')
    turned.Label = 'Turned block'
    turned.Length, turned.Width, turned.Height = 10, 6, 4
    turned.Placement = App.Placement(V(70, 0, 0), App.Rotation(V(0, 0, 1), 30))
    base = doc.addObject('Part::Box', 'Box002')
    base.Length, base.Width, base.Height = 20, 20, 10
    base.Placement = App.Placement(V(0, 30, 0), App.Rotation())
    tool = doc.addObject('Part::Cylinder', 'Cylinder001')
    tool.Radius, tool.Height = 4, 10
    tool.Placement = App.Placement(V(10, 40, 0), App.Rotation())
    cut = doc.addObject('Part::Cut', 'Cut')
    cut.Label = 'Plate with hole'
    cut.Base, cut.Tool = base, tool
    doc.recompute()
    colour(box, (1.0, 0.0, 0.0))
    colour(cyl, (0.0, 0.8, 0.0))
    colour(sph, (0.0, 0.2, 1.0))
    colour(turned, (1.0, 0.6, 0.0))
    colour(cut, (0.5, 0.5, 0.5))
    if GUI:
        # One face of the plate yellow (per-face colours).
        n = len(cut.Shape.Faces)
        colour(cut, (0.5, 0.5, 0.5), [(0.5, 0.5, 0.5, 0.0)] * (n - 1) + [(1.0, 1.0, 0.0, 0.0)])
        base.ViewObject.Visibility = False
        tool.ViewObject.Visibility = False
    save(doc, 'part-primitives')


# b. PartDesign pad and pocket, driven by a spreadsheet ------------------------------------------
def pd_pad_pocket():
    doc = App.newDocument('pd_pad_pocket')
    sheet = doc.addObject('Spreadsheet::Sheet', 'Spreadsheet')
    sheet.Label = 'Params'
    for row, (alias, value, unit) in enumerate([('length', 40, 'mm'), ('height', 10, 'mm'), ('depth', 5, 'mm')], start=1):
        sheet.set('A%d' % row, alias)
        sheet.set('B%d' % row, '=%d %s' % (value, unit))
        sheet.setAlias('B%d' % row, alias)
    sheet.set('A4', 'note')
    sheet.set('B4', 'plain text cell')
    doc.recompute()
    body = doc.addObject('PartDesign::Body', 'Body')
    body.Label = 'Bracket'
    sk = sketch(body, 'Sketch')
    sk.Label = 'Base outline'
    # 40 x 30 with the corner at (40, 30) rounded by an arc of radius 5.
    l0 = sk.addGeometry(Part.LineSegment(V(0, 0, 0), V(40, 0, 0)), False)
    l1 = sk.addGeometry(Part.LineSegment(V(40, 0, 0), V(40, 25, 0)), False)
    a = sk.addGeometry(Part.ArcOfCircle(Part.Circle(V(35, 25, 0), V(0, 0, 1), 5), 0, math.pi / 2), False)
    l2 = sk.addGeometry(Part.LineSegment(V(35, 30, 0), V(0, 30, 0)), False)
    l3 = sk.addGeometry(Part.LineSegment(V(0, 30, 0), V(0, 0, 0)), False)
    sk.addConstraint(Sketcher.Constraint('Coincident', l0, 2, l1, 1))
    sk.addConstraint(Sketcher.Constraint('Coincident', l2, 2, l3, 1))
    sk.addConstraint(Sketcher.Constraint('Coincident', l3, 2, l0, 1))
    sk.addConstraint(Sketcher.Constraint('Horizontal', l0))
    sk.addConstraint(Sketcher.Constraint('Vertical', l1))
    sk.addConstraint(Sketcher.Constraint('Horizontal', l2))
    sk.addConstraint(Sketcher.Constraint('Vertical', l3))
    sk.addConstraint(Sketcher.Constraint('Tangent', l1, 2, a, 1))
    sk.addConstraint(Sketcher.Constraint('Tangent', a, 2, l2, 1))
    sk.addConstraint(Sketcher.Constraint('Coincident', l0, 1, -1, 1))
    c_len = sk.addConstraint(Sketcher.Constraint('DistanceX', l0, 1, l0, 2, 40))
    sk.setExpression('Constraints[%d]' % c_len, 'Spreadsheet.length')
    sk.addConstraint(Sketcher.Constraint('DistanceY', l3, 2, l3, 1, 30))
    sk.addConstraint(Sketcher.Constraint('Radius', a, 5))
    doc.recompute()
    pad = body.newObject('PartDesign::Pad', 'Pad')
    pad.Profile = sk
    pad.Length = 10
    pad.setExpression('Length', 'Spreadsheet.height')
    sk.Visibility = False
    doc.recompute()
    # The second sketch lies on the pad's top face.
    top = [i for i, f in enumerate(pad.Shape.Faces) if near(f.CenterOfMass.z, 10) and f.Surface.TypeId == 'Part::GeomPlane' and near(f.normalAt(0, 0).z, 1)]
    sk2 = sketch(body, 'Sketch001', support=[(pad, 'Face%d' % (top[0] + 1))])
    sk2.Label = 'Holes'
    doc.recompute()
    log('sketch2 placement', sk2.Placement)
    # Coordinates in the sketch's own frame on the face.
    inv = sk2.Placement.inverse()
    def loc(x, y):
        p = inv.multVec(V(x, y, 10))
        return p.x, p.y
    cx, cy = loc(12, 15)
    circle(sk2, cx, cy, 4)
    pts = [loc(24, 8), loc(32, 8), loc(32, 18), loc(24, 18)]
    closed_lines(sk2, pts)
    pocket = body.newObject('PartDesign::Pocket', 'Pocket')
    pocket.Profile = sk2
    pocket.Length = 5
    pocket.setExpression('Length', 'Spreadsheet.depth')
    sk2.Visibility = False
    doc.recompute()
    if GUI:
        body.ViewObject.ShapeColor = (0.2, 0.6, 0.9)
    save(doc, 'pd-pad-pocket', {'top_face': 'Face%d' % (top[0] + 1)})


# c. Fillet and chamfer on named edges -----------------------------------------------------------
def pd_fillet_chamfer():
    doc = App.newDocument('pd_fillet_chamfer')
    body = doc.addObject('PartDesign::Body', 'Body')
    body.Label = 'Rounded block'
    sk = sketch(body, 'Sketch')
    rect(sk, 0, 0, 30, 20)
    pad = body.newObject('PartDesign::Pad', 'Pad')
    pad.Profile = sk
    pad.Length = 15
    sk.Visibility = False
    doc.recompute()
    s = pad.Shape
    vertical = lambda x, y: (lambda p, e: len(p) == 2 and all(near(q.x, x) and near(q.y, y) for q in p))
    fillet_edges = edges_of(s, vertical(0, 0)) + edges_of(s, vertical(30, 0))
    fillet = body.newObject('PartDesign::Fillet', 'Fillet')
    fillet.Base = (pad, fillet_edges)
    fillet.Radius = 2
    doc.recompute()
    s2 = fillet.Shape
    top_back = edges_of(s2, lambda p, e: len(p) == 2 and all(near(q.y, 20) and near(q.z, 15) for q in p))
    chamfer = body.newObject('PartDesign::Chamfer', 'Chamfer')
    chamfer.Base = (fillet, top_back)
    chamfer.Size = 1
    doc.recompute()
    if GUI:
        body.ViewObject.ShapeColor = (0.8, 0.3, 0.3)
    save(doc, 'pd-fillet-chamfer', {
        'fillet_base': 'Pad', 'fillet_edges': edge_info(s, fillet_edges),
        'chamfer_base': 'Fillet', 'chamfer_edges': edge_info(s2, top_back),
    })


# d. Features the import does not replay, beside simple ones --------------------------------------
def pd_mixed():
    doc = App.newDocument('pd_mixed')
    body = doc.addObject('PartDesign::Body', 'Body')
    body.Label = 'Mixed part'
    z_axis = origin_feature(body, 'Z_Axis')
    sk = sketch(body, 'Sketch')
    rect(sk, -20, -20, 20, 20)
    pad = body.newObject('PartDesign::Pad', 'Pad')
    pad.Label = 'Midplane plate'
    pad.Profile = sk
    pad.Length = 10
    side(pad, 'Symmetric')
    sk.Visibility = False
    doc.recompute()
    sk2 = sketch(body, 'Sketch001')
    circle(sk2, 10, 10, 4)
    pad2 = body.newObject('PartDesign::Pad', 'Pad001')
    pad2.Label = 'Two-length boss'
    pad2.Profile = sk2
    side(pad2, 'Two sides')
    pad2.Length = 8
    pad2.Length2 = 3
    sk2.Visibility = False
    doc.recompute()
    sk3 = sketch(body, 'Sketch002', offset=App.Placement(V(0, 0, -5), App.Rotation()))
    circle(sk3, -10, -10, 3)
    pocket = body.newObject('PartDesign::Pocket', 'Pocket')
    pocket.Label = 'Reversed pocket'
    pocket.Profile = sk3
    pocket.Length = 4
    pocket.Reversed = True
    sk3.Visibility = False
    doc.recompute()
    sk4 = sketch(body, 'Sketch003', plane='XZ_Plane')
    rect(sk4, 0, 5, 3, 9)
    rev = body.newObject('PartDesign::Revolution', 'Revolution')
    rev.Label = 'Turned knob'
    rev.Profile = sk4
    rev.ReferenceAxis = (z_axis, [''])
    rev.Angle = 360
    sk4.Visibility = False
    doc.recompute()
    pat = body.newObject('PartDesign::PolarPattern', 'PolarPattern')
    pat.Label = 'Pocket pattern'
    pat.Originals = [pocket]
    pat.Axis = (z_axis, [''])
    pat.Occurrences = 4
    doc.recompute()
    if body.Tip != pat:  # keep the pattern in the body's chain, so that the hole builds on it
        body.Tip = pat
        doc.recompute()
    try:
        sk5 = sketch(body, 'Sketch004', offset=App.Placement(V(0, 0, 5), App.Rotation()))
        circle(sk5, 14, -14, 1.5)
        doc.recompute()
        hole = body.newObject('PartDesign::Hole', 'Hole')
        hole.Label = 'M3 hole'
        hole.Profile = sk5
        doc.recompute()
        hole.Diameter = 3
        hole.Depth = 6
        hole.DepthType = 'Dimension'
        sk5.Visibility = False
        doc.recompute()
    except Exception:
        log('hole failed', traceback.format_exc())
    if GUI:
        body.ViewObject.ShapeColor = (0.3, 0.7, 0.3)
    save(doc, 'pd-mixed')


# e./f. Two bodies in a moved App::Part, one body moved itself ----------------------------------------
def multi_body():
    doc = App.newDocument('multi_body')
    part = doc.addObject('App::Part', 'Part')
    part.Label = 'Assembly'
    part.Placement = App.Placement(V(100, 0, 0), App.Rotation(V(0, 0, 1), 30))
    a = doc.addObject('PartDesign::Body', 'Body')
    a.Label = 'Base plate'
    part.addObject(a)
    sk = sketch(a, 'Sketch')
    rect(sk, 0, 0, 50, 30)
    pa = a.newObject('PartDesign::Pad', 'Pad')
    pa.Profile = sk
    pa.Length = 4
    sk.Visibility = False
    b = doc.addObject('PartDesign::Body', 'Body001')
    b.Label = 'Post'
    part.addObject(b)
    b.Placement = App.Placement(V(10, 10, 4), App.Rotation(V(1, 0, 0), 90))
    sk2 = sketch(b, 'Sketch001')
    circle(sk2, 0, 0, 3)
    pb = b.newObject('PartDesign::Pad', 'Pad001')
    pb.Profile = sk2
    pb.Length = 20
    sk2.Visibility = False
    # A body alone at top level, moved by its own placement.
    c = doc.addObject('PartDesign::Body', 'Body002')
    c.Label = 'Loose washer'
    c.Placement = App.Placement(V(-40, 0, 0), App.Rotation(V(0, 1, 0), 45))
    sk3 = sketch(c, 'Sketch002')
    circle(sk3, 0, 0, 6)
    circle(sk3, 0, 0, 3)
    pc = c.newObject('PartDesign::Pad', 'Pad002')
    pc.Profile = sk3
    pc.Length = 1.5
    sk3.Visibility = False
    doc.recompute()
    if GUI:
        a.ViewObject.ShapeColor = (0.9, 0.9, 0.2)
        b.ViewObject.ShapeColor = (0.6, 0.2, 0.8)
        c.ViewObject.ShapeColor = (0.1, 0.1, 0.1)
    save(doc, 'multi-body')


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in (part_primitives, pd_pad_pocket, pd_fillet_chamfer, pd_mixed, multi_body):
        try:
            f()
        except Exception:
            log('FAILED', f.__name__, traceback.format_exc())
    with open(os.path.join(OUT, 'make-fixtures.log'), 'w') as fh:
        fh.write('\n'.join(LOG) + '\n')


main()
if GUI:
    os._exit(0)
