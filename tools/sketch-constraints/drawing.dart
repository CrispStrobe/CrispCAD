// SPDX-License-Identifier: BSD-3-Clause
// The rules of a drawn sketch (packages/core/src/sketch-drawing.ts), solved by dart_csp's geometric sessions. Points have
// two coordinates, an arc its bulge and a circle its radius; every rule is a block of residuals in millimetres. The
// compiled structure is kept while only places and values change, so that a drag solves again without building it.
import 'dart:convert';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:dart_csp/geometry.dart';

part 'space.dart';

typedef _Values = List<List<Dual>>;
typedef _P = List<Dual>;

Dual _hypot(Dual x, Dual y) => Dual.norm([x, y]);
_P _minus(_P a, _P b) => [for (var i = 0; i < a.length; i++) a[i] - b[i]];
Dual _cross(_P a, _P b) => a[0] * b[1] - a[1] * b[0];
Dual _dot(_P a, _P b) => a[0] * b[0] + a[1] * b[1];
_P _unit(_P a) => Dual.normalized(a);

/// A curve and where its numbers are among the parameters.
class _Curve {
  _Curve(Map<String, dynamic> json)
      : id = json['id'] as String,
        kind = json['kind'] as String,
        a = 'p${json['kind'] == 'circle' ? json['center'] : json['from']}',
        b = json['kind'] == 'circle' ? null : 'p${json['to']}',
        own = json['kind'] == 'line'
            ? null
            : ((json['bulge'] ?? json['radius']) as num).toDouble();
  final String id, kind, a;
  final String? b;
  final double? own;
  String get key => 'c$id';
  List<String> get parameters => [a, if (b != null) b!, if (own != null) key];
}

class _Drawing {
  _Drawing(Map<String, dynamic> request)
      : points = {
          for (final e in (request['points'] as Map<String, dynamic>).entries)
            'p${e.key}': [
              for (final v in e.value as List) (v as num).toDouble()
            ]
        },
        curves = {
          for (final c in request['curves'] as List)
            c['id'] as String: _Curve(c as Map<String, dynamic>)
        },
        rules = [
          for (final r in request['rules'] as List) r as Map<String, dynamic>
        ];
  final Map<String, List<double>> points;
  final Map<String, _Curve> curves;
  final List<Map<String, dynamic>> rules;

  double get size {
    final low = List.filled(3, double.infinity),
        high = List.filled(3, -double.infinity);
    var most = 1.0;
    for (final p in points.values) {
      for (var i = 0; i < p.length; i++) {
        low[i] = math.min(low[i], p[i]);
        high[i] = math.max(high[i], p[i]);
        most = math.max(most, high[i] - low[i]);
      }
    }
    for (final c in curves.values) {
      if (c.kind == 'circle') most = math.max(most, c.own!);
    }
    return most;
  }

  // ---- Measured on the sketch as it is: which of two sides a rule means. ----
  List<double> _centre(_Curve c) {
    final a = points[c.a]!;
    if (c.kind == 'circle') return [...a, c.own!];
    final b = points[c.b]!, k = c.own!, off = (1 / k - k) / 4;
    final dx = b[0] - a[0], dy = b[1] - a[1];
    return [
      (a[0] + b[0]) / 2 - dy * off,
      (a[1] + b[1]) / 2 + dx * off,
      math.sqrt(dx * dx + dy * dy) * (k.abs() + 1 / k.abs()) / 4
    ];
  }

  double _side(List<double> p, _Curve line) {
    final a = points[line.a]!, b = points[line.b]!;
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0
        ? -1
        : 1;
  }

  List<GeometryResidualBlock> blocks(double size) {
    const tight = 1e-8;
    final angular = tight / size;
    return [
      for (final r in rules) _block(r, tight, angular),
    ];
  }

  GeometryResidualBlock _block(
      Map<String, dynamic> r, double tight, double angular) {
    final kind = r['kind'] as String, id = 'r${r['id']}';
    _Curve curve(String key) => curves[r[key] as String]!;
    String point(String key) => 'p${r[key]}';
    GeometryResidualBlock make(
        List<String> parameters, int count, List<Dual> Function(_Values) f,
        {double? tolerance}) {
      final unique = parameters.toSet().toList();
      final at = [for (final p in parameters) unique.indexOf(p)];
      return GeometryResidualBlock.autoDiff(
          id: id,
          parameterIds: unique,
          residualCount: count,
          tolerance: tolerance ?? tight,
          evaluate: (v) => f([for (final i in at) v[i]]));
    }

    // [center, radius] of a curve whose numbers start at `i`.
    (_P, Dual) round(_Curve c, _Values v, int i) {
      if (c.kind == 'circle') return (v[i], v[i + 1][0]);
      final a = v[i], b = v[i + 1], k = v[i + 2][0], d = _minus(b, a);
      final off = (k.pow(-1) - k) * 0.25, sign = c.own! < 0 ? -1.0 : 1.0;
      return (
        [
          (a[0] + b[0]) * 0.5 - d[1] * off,
          (a[1] + b[1]) * 0.5 + d[0] * off,
        ],
        _hypot(d[0], d[1]) * (k + k.pow(-1)) * (0.25 * sign)
      );
    }

    Dual off(_P p, _P a, _P b) => _cross(_unit(_minus(b, a)), _minus(p, a));
    final value = 'v${r['id']}';
    switch (kind) {
      case 'horizontal':
      case 'vertical':
        final i = kind == 'horizontal' ? 1 : 0;
        return make([point('a'), point('b')], 1, (v) => [v[1][i] - v[0][i]]);
      case 'parallel':
      case 'perpendicular':
        return make([...curve('a').parameters, ...curve('b').parameters], 1,
            (v) {
          final p = _unit(_minus(v[1], v[0])), q = _unit(_minus(v[3], v[2]));
          return [kind == 'parallel' ? _cross(p, q) : _dot(p, q)];
        }, tolerance: angular);
      case 'collinear':
        return make([...curve('a').parameters, ...curve('b').parameters], 2,
            (v) => [off(v[2], v[0], v[1]), off(v[3], v[0], v[1])]);
      case 'equal':
        final a = curve('a'), b = curve('b'), n = a.parameters.length;
        return make([...a.parameters, ...b.parameters], 1, (v) {
          if (a.kind == 'line') {
            final p = _minus(v[1], v[0]), q = _minus(v[3], v[2]);
            return [_hypot(p[0], p[1]) - _hypot(q[0], q[1])];
          }
          return [round(a, v, 0).$2 - round(b, v, n).$2];
        });
      case 'concentric':
        final a = curve('a'), b = curve('b'), n = a.parameters.length;
        return make([...a.parameters, ...b.parameters], 2,
            (v) => _minus(round(a, v, 0).$1, round(b, v, n).$1));
      case 'tangent':
        var a = curve('a'), b = curve('b');
        if (b.kind == 'line') (a, b) = (b, a);
        final n = a.parameters.length;
        // Curves that share an end: their directions there agree. (The distance
        // from the middle to the line would not change to first order.)
        final ends = [a.a, if (a.b != null) a.b!];
        final shared = a.kind == 'circle' || b.kind == 'circle'
            ? null
            : ends.where((p) => p == b.a || p == b.b).firstOrNull;
        if (shared != null) {
          final at = ends.indexOf(shared);
          return make([...a.parameters, ...b.parameters], 1, (v) {
            final p = v[at], out = _unit(_minus(p, round(b, v, n).$1));
            if (a.kind == 'line') return [_dot(_unit(_minus(v[1], v[0])), out)];
            return [_cross(_unit(_minus(p, round(a, v, 0).$1)), out)];
          }, tolerance: angular);
        }
        if (a.kind == 'line') {
          final side = _side(_centre(b), a);
          return make([...a.parameters, ...b.parameters], 1, (v) {
            final (c, radius) = round(b, v, n);
            return [off(c, v[0], v[1]) * side - radius];
          });
        }
        final p = _centre(a), q = _centre(b);
        final d =
            math.sqrt(math.pow(p[0] - q[0], 2) + math.pow(p[1] - q[1], 2));
        final apart =
            (d - p[2] - q[2]).abs() <= (d - (p[2] - q[2]).abs()).abs();
        final bigger = p[2] >= q[2] ? 1.0 : -1.0;
        return make([...a.parameters, ...b.parameters], 1, (v) {
          final (c, s) = round(a, v, 0);
          final (e, t) = round(b, v, n);
          final far = _minus(c, e);
          return [_hypot(far[0], far[1]) - (apart ? s + t : (s - t) * bigger)];
        });
      case 'on':
        final c = curve('curve');
        return make([point('point'), ...c.parameters], 1, (v) {
          if (c.kind == 'line') return [off(v[0], v[1], v[2])];
          final (m, radius) = round(c, v, 1);
          final d = _minus(v[0], m);
          return [_hypot(d[0], d[1]) - radius];
        });
      case 'midpoint':
        final c = curve('curve');
        return make([point('point'), ...c.parameters], 2, (v) {
          final a = v[1], b = v[2], d = _minus(b, a);
          final m = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
          if (c.kind == 'line') return _minus(v[0], m);
          final k = v[3][0];
          return [
            v[0][0] - m[0] - d[1] * k * 0.5,
            v[0][1] - m[1] + d[0] * k * 0.5
          ];
        });
      case 'symmetric':
        return make(
            [point('a'), point('b'), ...curve('about').parameters],
            2,
            (v) => [
                  off(v[0], v[2], v[3]) + off(v[1], v[2], v[3]),
                  _dot(_unit(_minus(v[3], v[2])), _minus(v[1], v[0]))
                ]);
      case 'fix':
        final at = [for (final v in r['at'] as List) (v as num).toDouble()];
        return make(
            [point('point')], 2, (v) => [v[0][0] - at[0], v[0][1] - at[1]]);
      case 'distance':
        return make([point('a'), point('b'), value], 1, (v) {
          final d = _minus(v[1], v[0]);
          return [_hypot(d[0], d[1]) - v[2][0]];
        });
      case 'distance-x':
      case 'distance-y':
        final i = kind == 'distance-x' ? 0 : 1;
        final side = points[point('b')]![i] < points[point('a')]![i] ? -1 : 1;
        return make([point('a'), point('b'), value], 1,
            (v) => [(v[1][i] - v[0][i]) * side - v[2][0]]);
      case 'line-distance':
        final c = curve('curve'), side = _side(points[point('point')]!, c);
        return make([point('point'), ...c.parameters, value], 1,
            (v) => [off(v[0], v[1], v[2]) * side - v[3][0]]);
      case 'radius':
      case 'diameter':
        final c = curve('curve'), n = c.parameters.length;
        final part = kind == 'diameter' ? 0.5 : 1.0;
        return make([...c.parameters, value], 1,
            (v) => [round(c, v, 0).$2 - v[n][0] * part]);
      case 'angle':
        final a = curve('a'), b = curve('b');
        List<double> way(_Curve c) => [
              points[c.b]![0] - points[c.a]![0],
              points[c.b]![1] - points[c.a]![1]
            ];
        final p = way(a), q = way(b);
        final side = p[0] * q[1] - p[1] * q[0] < 0 ? -1.0 : 1.0;
        return make([...a.parameters, ...b.parameters, value], 1, (v) {
          final p = _unit(_minus(v[1], v[0])), q = _unit(_minus(v[3], v[2]));
          var d = (_cross(p, q) * side).atan2(_dot(p, q)) -
              v[4][0] * (math.pi / 180);
          while (d.value > math.pi) {
            d = d - 2 * math.pi;
          }
          while (d.value < -math.pi) {
            d = d + 2 * math.pi;
          }
          return [d];
        }, tolerance: angular);
    }
    throw FormatException('Unknown rule $kind');
  }

  /// All numbers by parameter, as the request gives them.
  Map<String, List<double>> get numbers => {
        ...points,
        for (final c in curves.values)
          if (c.own != null) c.key: [c.own!],
        for (final r in rules)
          if (r['value'] != null)
            'v${r['id']}': [(r['value'] as num).toDouble()]
      };

  GeometryModel model([Iterable<String> held = const []]) {
    final span = size;
    return GeometryModel(parameters: [
      for (final e in points.entries)
        GeometryParameterBlock(id: e.key, values: e.value),
      for (final c in curves.values)
        if (c.kind == 'circle')
          GeometryParameterBlock(
              id: c.key, values: [c.own!], lowerBounds: [1e-3])
        else if (c.kind == 'arc')
          // An arc keeps the side it bends to.
          GeometryParameterBlock(
              id: c.key,
              values: [c.own!],
              lowerBounds: [c.own! > 0 ? 1e-7 : -1e4],
              upperBounds: [c.own! > 0 ? 1e4 : -1e-7],
              scales: [1 / span]),
      for (final r in rules)
        if (r['value'] != null)
          GeometryParameterBlock(
              id: 'v${r['id']}',
              values: [(r['value'] as num).toDouble()],
              fixed: true),
      for (final id in held)
        GeometryParameterBlock(id: 't$id', values: points[id]!, fixed: true),
    ], constraints: [
      ...blocks(span),
      for (final id in held)
        GeometryResidualBlock.autoDiff(
            id: 'h$id',
            parameterIds: [id, 't$id'],
            residualCount: points[id]!.length,
            tolerance: 1e-8,
            evaluate: (v) => _minus(v[0], v[1])),
    ]);
  }
}

/// Compiled sessions by structure: the sketch on its own, and with the dragged points held.
final _sessions = <String, GeometrySolveSession>{};

GeometrySolveSession _sessionFor(
    String? key, _Drawing drawing, Iterable<String> held) {
  final name = key == null ? null : '$key ${held.join(' ')}';
  final known = name == null ? null : _sessions[name];
  if (known != null) return known;
  final session = drawing.model(held).compile().createSession();
  if (name != null) {
    if (_sessions.length > 3) _sessions.clear();
    _sessions[name] = session;
  }
  return session;
}

String solveDrawing(String data) {
  try {
    final request = jsonDecode(data) as Map<String, dynamic>;
    final drawing =
        request['space'] == true ? _Space(request) : _Drawing(request);
    final targets = (request['targets'] as Map<String, dynamic>? ?? const {})
        .map((id, at) => MapEntry(
            'p$id', [for (final v in at as List) (v as num).toDouble()]));
    var numbers = drawing.numbers;
    final key = request['key'] as String?;
    final limit = Duration(milliseconds: request['limit'] as int? ?? 4000);
    GeometrySolveResult run(Iterable<String> held, {bool wish = false}) {
      final session = _sessionFor(key, drawing, held);
      for (final e in numbers.entries) {
        session.setParameterValues(e.key, targets[e.key] ?? e.value);
      }
      for (final id in held) {
        session.setParameterValues('t$id', targets[id]!);
      }
      return session.solve(
          timeLimit: limit,
          options: GeometrySolveOptions(
              rankParameterLimit: 1, maxIterations: held.isEmpty ? 100 : 30),
          preferences: [
            if (wish)
              for (final e in targets.entries)
                GeometryParameterTarget(parameterId: e.key, values: e.value)
          ]);
    }

    // A dragged point goes where it is dragged; where the rules forbid that, as near as they allow.
    var result = run(targets.keys);
    if (!result.isSuccess && targets.isNotEmpty) {
      result = run(const [], wish: true);
      if (!result.isSuccess) result = run(const []);
    }
    if (drawing is _Space && targets.isEmpty) {
      final given = numbers;
      for (var turn = 1; !result.isSuccess && turn < 4; turn++) {
        numbers = drawing.aside(given, turn);
        final again = run(const []);
        if (again.isSuccess) result = again;
      }
    }
    if (!result.isSuccess) {
      final failing = <MapEntry<String, double>>[];
      result.constraintResiduals.forEach((id, residual) {
        final worst =
            residual.fold<double>(0, (m, value) => math.max(m, value.abs()));
        if (worst > 1e-6) failing.add(MapEntry(id.substring(1), worst));
      });
      failing.sort((a, b) => b.value.compareTo(a.value));
      return jsonEncode({
        'status': 'unsolved',
        'cause': result.status.name,
        'rules': [for (final e in failing.take(4)) e.key],
      });
    }
    final values = result.values;
    return jsonEncode({
      'status': 'solved',
      'points': {
        for (final id in drawing.points.keys) id.substring(1): values[id]
      },
      'curves': {
        for (final c in drawing.curves.values)
          if (c.own != null) c.id: values[c.key]![0]
      },
      if (request['freedom'] == true)
        ..._freedom(drawing, drawing.model().constraints, values),
    });
  } catch (error) {
    _sessions.clear();
    return jsonEncode({'status': 'unsolved', 'cause': '$error', 'rules': []});
  }
}

/// How free the sketch still is: elimination over the derivatives of all rules, in the order they were added, so that a rule
/// that says nothing new is named, and each number that cannot move any more is known.
Map<String, dynamic> _freedom(_Drawing drawing,
    List<GeometryResidualBlock> rules, Map<String, List<double>> values) {
  final offsets = <String, int>{};
  var n = 0;
  final scale = <double>[];
  for (final id in drawing.points.keys) {
    final width = drawing.points[id]!.length;
    offsets[id] = n;
    n += width;
    scale.addAll(List.filled(width, 1));
  }
  final span = drawing.size;
  for (final c in drawing.curves.values) {
    if (c.own == null) continue;
    offsets[c.key] = n++;
    scale.add(c.kind == 'arc' ? 1 / span : 1);
  }
  final reduced = <(int, Float64List)>[], spare = <String>{};
  for (final rule in rules) {
    final inputs = [
      for (final id in rule.parameterIds) Float64List.fromList(values[id]!)
    ];
    final residuals = Float64List(rule.residualCount);
    final jacobians = [
      for (final v in inputs) Float64List(rule.residualCount * v.length)
    ];
    rule.evaluate(inputs, residuals, jacobians);
    var fresh = false;
    for (var r = 0; r < rule.residualCount; r++) {
      final row = Float64List(n);
      for (var p = 0; p < inputs.length; p++) {
        final at = offsets[rule.parameterIds[p]], w = inputs[p].length;
        if (at == null) continue;
        for (var j = 0; j < w; j++) {
          row[at + j] += jacobians[p][r * w + j] * scale[at + j];
        }
      }
      final size = row.fold<double>(0, (m, v) => math.max(m, v.abs()));
      for (final (pivot, known) in reduced) {
        final by = row[pivot];
        if (by != 0) {
          for (var i = 0; i < n; i++) {
            row[i] -= by * known[i];
          }
        }
      }
      var pivot = 0;
      for (var i = 1; i < n; i++) {
        if (row[i].abs() > row[pivot].abs()) pivot = i;
      }
      if (size == 0 || row[pivot].abs() <= 1e-7 * size) continue;
      fresh = true;
      final by = row[pivot];
      for (var i = 0; i < n; i++) {
        row[i] /= by;
      }
      for (final (_, known) in reduced) {
        final back = known[pivot];
        if (back != 0) {
          for (var i = 0; i < n; i++) {
            known[i] -= back * row[i];
          }
        }
      }
      reduced.add((pivot, row));
    }
    if (!fresh) spare.add(rule.id.substring(1));
  }
  final settled = <int>{
    for (final (pivot, row) in reduced)
      if (Iterable<int>.generate(n)
          .every((i) => i == pivot || row[i].abs() < 1e-6))
        pivot
  };
  bool whole(String id, int width) => Iterable<int>.generate(width)
      .every((i) => settled.contains(offsets[id]! + i));
  final points = [
    for (final id in drawing.points.keys)
      if (whole(id, drawing.points[id]!.length)) id
  ];
  return {
    'degrees': n - reduced.length,
    'spare': spare.toList(),
    'settledPoints': [for (final id in points) id.substring(1)],
    'settledCurves': [
      for (final c in drawing.curves.values)
        if (points.contains(c.a) &&
            (c.b == null || points.contains(c.b)) &&
            (c.own == null || whole(c.key, 1)))
          c.id
    ],
  };
}
