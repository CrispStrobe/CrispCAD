// SPDX-License-Identifier: BSD-3-Clause
import 'dart:convert';
import 'dart:math' as math;
import 'dart:js_interop';
import 'package:dart_csp/geometry.dart';
import 'drawing.dart';

@JS('solveBrickwrightOutline')
external set solveCallback(JSFunction callback);

@JS('solveBrickwrightDrawing')
external set drawingCallback(JSFunction callback);

String solve(String data) {
  try {
    final request = jsonDecode(data) as Map<String, dynamic>;
    final seeds = request['points'] as List;
    final constraints = request['constraints'] as List;
    final target = request['target'] as Map<String, dynamic>?;
    if (seeds.length < 3 || constraints.isEmpty) {
      throw const FormatException();
    }
    // Each cause has its own status, so the editor can say why (P18).
    if (seeds.length > 32 || constraints.length > 48) {
      return jsonEncode({
        'status': 'too-large',
        'points': seeds.length,
        'constraints': constraints.length,
      });
    }
    for (var i = 0; i < constraints.length; i++) {
      final c = constraints[i];
      if (c['kind'] == 'length' && (c['length'] as num) < .01) {
        return jsonEncode({'status': 'below-minimum', 'relation': i});
      }
      if (c['kind'] == 'angle') {
        final deg = (c['angle'] as num).toDouble();
        if (deg < .01 || deg > 179.99) {
          return jsonEncode({'status': 'below-minimum', 'relation': i});
        }
      }
    }
    final builder = GeometryBuilder();
    final origin = builder.point3('origin', Vec3.zero, fixed: true);
    final plane = GeometryPlane(origin, Vec3.unitZ);
    final points = [
      for (var i = 0; i < seeds.length; i++)
        builder.point3(
          'p$i',
          Vec3((seeds[i][0] as num).toDouble(), (seeds[i][1] as num).toDouble(),
              0),
          fixed: i == 0,
        ),
    ];
    for (var i = 1; i < points.length; i++) {
      builder.pointOnPlane('xy$i', points[i], plane);
    }
    GeometryLine segment(int index) =>
        GeometryLine(points[index], points[(index + 1) % points.length]);

    for (var i = 0; i < constraints.length; i++) {
      final c = constraints[i];
      final id = 'constraint$i';
      final kind = c['kind'] as String;
      switch (kind) {
        case 'horizontal':
          final edge = segment(c['edge'] as int);
          builder.pointOnPlane(
              id, edge.end, GeometryPlane(edge.start, Vec3.unitY));
        case 'vertical':
          final edge = segment(c['edge'] as int);
          builder.pointOnPlane(
              id, edge.end, GeometryPlane(edge.start, Vec3.unitX));
        case 'length':
          final edge = segment(c['edge'] as int);
          final length = (c['length'] as num).toDouble();
          builder.distance(id, edge.start, edge.end,
              builder.dimension('length$i', length, lower: .01));
        case 'parallel':
          builder.parallel(
              id, segment(c['edge'] as int), segment(c['other'] as int));
        case 'perpendicular':
          builder.perpendicular(
              id, segment(c['edge'] as int), segment(c['other'] as int));
        case 'equal':
          builder.equalLengths(
              id, segment(c['edge'] as int), segment(c['other'] as int));
        case 'angle':
          final deg = (c['angle'] as num).toDouble();
          final rad = deg * math.pi / 180.0;
          builder.angle(
            id,
            segment(c['edge'] as int),
            segment(c['other'] as int),
            builder.dimension('angle$i', rad,
                lower: 1e-6, upper: math.pi - 1e-6),
          );
        case 'midpoint':
          final pt = points[c['point'] as int];
          final edge = segment(c['edge'] as int);
          final params = [pt.id, edge.start.id, edge.end.id];
          final unique = params.toSet().toList();
          final aliases = [for (final p in params) unique.indexOf(p)];
          builder.addResidual(GeometryResidualBlock.autoDiff(
            id: id,
            parameterIds: unique,
            residualCount: 2,
            tolerance: 1e-7,
            evaluate: (values) {
              final p = values[aliases[0]],
                  a = values[aliases[1]],
                  b = values[aliases[2]];
              return [
                p[0] - (a[0] + b[0]) * 0.5,
                p[1] - (a[1] + b[1]) * 0.5,
              ];
            },
          ));
        case 'symmetric':
          final p1 = points[c['point'] as int];
          final p2 = points[c['otherPoint'] as int];
          final axis = segment(c['axis'] as int);
          final params = [p1.id, p2.id, axis.start.id, axis.end.id];
          final unique = params.toSet().toList();
          final aliases = [for (final p in params) unique.indexOf(p)];
          builder.addResidual(GeometryResidualBlock.autoDiff(
            id: id,
            parameterIds: unique,
            residualCount: 2,
            tolerance: 1e-7,
            evaluate: (values) {
              final q1 = values[aliases[0]], q2 = values[aliases[1]];
              final a = values[aliases[2]], b = values[aliases[3]];
              final dx = b[0] - a[0], dy = b[1] - a[1];
              final len = (dx * dx + dy * dy).sqrt();
              final mx = (q1[0] + q2[0]) * 0.5, my = (q1[1] + q2[1]) * 0.5;
              // Midpoint lies on axis, and (q2 - q1) is perpendicular to axis.
              final onAxis = ((mx - a[0]) * dy - (my - a[1]) * dx) / len;
              final perp = ((q2[0] - q1[0]) * dx + (q2[1] - q1[1]) * dy) / len;
              return [onAxis, perp];
            },
          ));
        case 'concentric':
          final e1 = segment(c['edge'] as int);
          final e2 = segment(c['other'] as int);
          final b1 = (c['bulge'] as num).toDouble();
          final b2 = (c['otherBulge'] as num).toDouble();
          if (b1.abs() < 1e-10 || b2.abs() < 1e-10)
            throw const FormatException();
          final k1 = (1.0 / b1 - b1) * 0.25;
          final k2 = (1.0 / b2 - b2) * 0.25;
          final params = [e1.start.id, e1.end.id, e2.start.id, e2.end.id];
          final unique = params.toSet().toList();
          final aliases = [for (final p in params) unique.indexOf(p)];
          builder.addResidual(GeometryResidualBlock.autoDiff(
            id: id,
            parameterIds: unique,
            residualCount: 2,
            tolerance: 1e-7,
            evaluate: (values) {
              final a1 = values[aliases[0]], a2 = values[aliases[1]];
              final c1 = values[aliases[2]], c2 = values[aliases[3]];
              final cx1 = (a1[0] + a2[0]) * 0.5 - (a2[1] - a1[1]) * k1;
              final cy1 = (a1[1] + a2[1]) * 0.5 + (a2[0] - a1[0]) * k1;
              final cx2 = (c1[0] + c2[0]) * 0.5 - (c2[1] - c1[1]) * k2;
              final cy2 = (c1[1] + c2[1]) * 0.5 + (c2[0] - c1[0]) * k2;
              return [cx1 - cx2, cy1 - cy2];
            },
          ));
        default:
          throw const FormatException();
      }
    }
    final preferences = <GeometryParameterTarget>[];
    if (target != null) {
      final index = target['index'] as int;
      final position = target['point'] as List;
      if (index < 1 || index >= points.length || position.length != 2) {
        throw const FormatException();
      }
      preferences.add(GeometryParameterTarget(
        parameterId: points[index].id,
        values: [
          (position[0] as num).toDouble(),
          (position[1] as num).toDouble(),
          0,
        ],
      ));
    }
    final result = builder.compile().createSession().solve(
          preferences: preferences,
        );
    if (!result.isSuccess) {
      // The relations left furthest from holding, largest first: those that do not hold together.
      final failing = <MapEntry<int, double>>[];
      result.constraintResiduals.forEach((id, residual) {
        if (!id.startsWith('constraint')) return;
        final index = int.tryParse(id.substring('constraint'.length));
        if (index == null) return;
        final worst =
            residual.fold<double>(0, (m, value) => math.max(m, value.abs()));
        if (worst > 1e-6) failing.add(MapEntry(index, worst));
      });
      failing.sort((a, b) => b.value.compareTo(a.value));
      return jsonEncode({
        'status': 'unsolved',
        'cause': result.status.name,
        'relations': [for (final entry in failing.take(4)) entry.key],
      });
    }
    return jsonEncode({
      'status': 'solved',
      'degrees': result.localDegreesOfFreedom,
      'points': [
        for (final point in points) result.values[point.id]!.take(2).toList()
      ],
    });
  } catch (_) {
    return jsonEncode({'status': 'unsolved'});
  }
}

void main() {
  solveCallback = ((JSString data) => solve(data.toDart).toJS).toJS;
  drawingCallback = ((JSString data) => solveDrawing(data.toDart).toJS).toJS;
}
