// SPDX-License-Identifier: BSD-3-Clause
// The rules of a curve through space (packages/core/src/space-rules.ts): points with three coordinates, no curves of their
// own. Lines are named by the two points they join.
part of 'drawing.dart';

Dual _dot3(_P a, _P b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
_P _cross3(_P a, _P b) => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];

class _Space extends _Drawing {
  _Space(Map<String, dynamic> request) : super({...request, 'curves': []});

  static const _axes = ['x', 'y', 'z'];

  @override
  GeometryResidualBlock _block(
      Map<String, dynamic> r, double tight, double angular) {
    final kind = r['kind'] as String;
    String point(String key) => 'p${r[key]}';
    GeometryResidualBlock make(
        List<String> parameters, int count, List<Dual> Function(_Values) f,
        {double? tolerance}) {
      // Two lines may share a point.
      final unique = parameters.toSet().toList();
      final at = [for (final p in parameters) unique.indexOf(p)];
      return GeometryResidualBlock.autoDiff(
          id: 'r${r['id']}',
          parameterIds: unique,
          residualCount: count,
          tolerance: tolerance ?? tight,
          evaluate: (v) => f([for (final i in at) v[i]]));
    }

    final value = 'v${r['id']}';
    switch (kind) {
      case 'along':
        final axis = _axes.indexOf(r['axis'] as String);
        final others = [
          for (var i = 0; i < 3; i++)
            if (i != axis) i
        ];
        return make([point('a'), point('b')], 2,
            (v) => [for (final i in others) v[1][i] - v[0][i]]);
      case 'distance':
        return make([point('a'), point('b'), value], 1,
            (v) => [Dual.norm(_minus(v[1], v[0])) - v[2][0]]);
      case 'distance-x':
      case 'distance-y':
      case 'distance-z':
        final i = _axes.indexOf(kind.substring(9));
        final side = points[point('b')]![i] < points[point('a')]![i] ? -1 : 1;
        return make([point('a'), point('b'), value], 1,
            (v) => [(v[1][i] - v[0][i]) * side - v[2][0]]);
      case 'angle':
        return make([point('a'), point('b'), point('c'), value], 1, (v) {
          final p = _unit(_minus(v[0], v[1])), q = _unit(_minus(v[2], v[1]));
          return [
            Dual.norm(_cross3(p, q)).atan2(_dot3(p, q)) -
                v[3][0] * (math.pi / 180)
          ];
        }, tolerance: angular);
      case 'equal':
        return make(
            [point('a'), point('b'), point('c'), point('d')],
            1,
            (v) => [
                  Dual.norm(_minus(v[1], v[0])) - Dual.norm(_minus(v[3], v[2]))
                ]);
      case 'parallel':
        return make(
            [point('a'), point('b'), point('c'), point('d')],
            3,
            (v) => _cross3(
                _unit(_minus(v[1], v[0])), _unit(_minus(v[3], v[2]))),
            tolerance: angular);
      case 'perpendicular':
        return make(
            [point('a'), point('b'), point('c'), point('d')],
            1,
            (v) => [
                  _dot3(_unit(_minus(v[1], v[0])), _unit(_minus(v[3], v[2])))
                ],
            tolerance: angular);
      case 'fix':
        final at = [for (final v in r['at'] as List) (v as num).toDouble()];
        return make([point('point')], 3,
            (v) => [for (var i = 0; i < 3; i++) v[0][i] - at[i]]);
      case 'hold':
        // One coordinate that a formula gives.
        final i = _axes.indexOf(r['axis'] as String);
        final at = (r['to'] as num).toDouble();
        return make([point('point')], 1, (v) => [v[0][i] - at]);
    }
    throw FormatException('Unknown rule $kind');
  }

  /// The points a little aside, each in a direction of its own. Lines that lie exactly along each other, or exactly across,
  /// give no direction in which an angle grows.
  Map<String, List<double>> aside(Map<String, List<double>> from, int turn) {
    final step = size * 0.02;
    var n = turn * 7;
    return {
      for (final e in from.entries)
        e.key: e.key.startsWith('p')
            ? [for (final v in e.value) v + step * math.sin(++n * 2.399963)]
            : e.value
    };
  }
}
