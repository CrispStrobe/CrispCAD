// SPDX-License-Identifier: BSD-3-Clause
import 'dart:convert';
import 'dart:math' as math;
import 'dart:js_interop';
import 'package:dart_csp/geometry.dart';

@JS('solveBrickwrightOutline')
external set solveCallback(JSFunction callback);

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
      final edge = segment(c['edge'] as int);
      switch (c['kind']) {
        case 'horizontal':
          builder.pointOnPlane(
              id, edge.end, GeometryPlane(edge.start, Vec3.unitY));
        case 'vertical':
          builder.pointOnPlane(
              id, edge.end, GeometryPlane(edge.start, Vec3.unitX));
        case 'length':
          final length = (c['length'] as num).toDouble();
          builder.distance(id, edge.start, edge.end,
              builder.dimension('length$i', length, lower: .01));
        case 'parallel':
          builder.parallel(id, edge, segment(c['other'] as int));
        case 'perpendicular':
          builder.perpendicular(id, edge, segment(c['other'] as int));
        case 'equal':
          builder.equalLengths(id, edge, segment(c['other'] as int));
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
}
