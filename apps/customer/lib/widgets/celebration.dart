import 'dart:math';
import 'package:flutter/material.dart';
import '../data/holidays.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';

const _white = Color(0xFFFFFFFF), _gold = Color(0xFFFFD27A);
const _colours = {
  Party.fireworks: [C.primary, _gold, Color(0xFF8FC1FF), _white, Color(0xFFFF6F91)], Party.flag: [Color(0xFF111111), Color(0xFFD0021B), Color(0xFF1E8A3C), _white],
  Party.leaves: [Color(0xFF2F9E57), Color(0xFF7CC36A), Color(0xFF1C6B3C), Color(0xFFC5DD7A)], Party.stars: [_gold, Color(0xFFFFB347), Color(0xFFFFF3D1)], Party.moon: [Color(0xFFFFF3D1), _gold],
  Party.petals: [Color(0xFFFFD9E5), _white, Color(0xFFFFE08A), Color(0xFFD7C4FF)], Party.paper: [C.primary, _white, Color(0xFFFFC37A), Color(0xFF8FB8F2)],
};

/// Plays once over the top of the home screen on a holiday. It never blocks a tap, and nothing moves for people who asked for less motion.
class Celebration extends StatefulWidget {
  const Celebration(this.party, {super.key});
  final Party party;
  @override
  State<Celebration> createState() => _CelebrationState();
}

class _CelebrationState extends State<Celebration> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 6500));
  bool _started = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started || reduceMotion(context)) return;
    _started = true;
    _c.forward();
  }

  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => IgnorePointer(child: ExcludeSemantics(child: RepaintBoundary(child: CustomPaint(painter: _Painter(_c, widget.party), size: Size.infinite))));
}

typedef _Piece = ({double x, double y, double start, double speed, double sway, double size, int colour});

class _Painter extends CustomPainter {
  _Painter(this.t, this.party) : super(repaint: t);
  final Animation<double> t;
  final Party party;
  static final List<_Piece> _pieces = () {
    final r = Random(7);
    return [for (var i = 0; i < 70; i++) (x: r.nextDouble(), y: r.nextDouble(), start: r.nextDouble() * .45, speed: .8 + r.nextDouble() * .5, sway: r.nextDouble() * 2 * pi, size: 6 + r.nextDouble() * 6, colour: r.nextInt(60))];
  }();

  @override
  void paint(Canvas canvas, Size size) {
    if (t.value == 0 || t.value == 1) return;
    canvas.clipRect(Offset.zero & size);
    switch (party) { case Party.fireworks: _fireworks(canvas, size); case Party.moon: _moon(canvas, size); default: _fall(canvas, size); }
  }

  Color _colour(int i) { final c = _colours[party]!; return c[i % c.length]; }

  void _fireworks(Canvas canvas, Size size) {
    const bursts = [(.24, .34, .02), (.76, .26, .14), (.5, .5, .27), (.86, .55, .4), (.14, .6, .52), (.62, .22, .64)];
    for (final (b, (x, y, start)) in bursts.indexed) {
      final at = (t.value - start) / .34;
      if (at <= 0 || at >= 1) continue;
      final out = Curves.easeOutCubic.transform(at), centre = Offset(x * size.width, y * size.height + 26 * at * at);
      final paint = Paint()..color = _colour(b).withValues(alpha: 1 - at * at)..strokeWidth = 2.6..strokeCap = StrokeCap.round;
      for (var i = 0; i < 20; i++) {
        final far = (i.isEven ? 84 : 54) * out, way = Offset.fromDirection(i * 2 * pi / 20);
        canvas.drawLine(centre + way * far, centre + way * (far - 12 * (1 - at)), paint);
      }
    }
  }

  void _moon(Canvas canvas, Size size) {
    final shown = (t.value / .18).clamp(0.0, 1.0) * ((1 - t.value) / .15).clamp(0.0, 1.0), up = Curves.easeOutCubic.transform((t.value / .3).clamp(0.0, 1.0));
    final centre = Offset(size.width * .7, 84 + 50 * (1 - up));
    const radius = 30.0;
    final crescent = Path.combine(PathOperation.difference, Path()..addOval(Rect.fromCircle(center: centre, radius: radius)), Path()..addOval(Rect.fromCircle(center: centre + const Offset(-13, -6), radius: radius * .88)));
    canvas.drawPath(crescent, Paint()..color = const Color(0xFFFFE9B0).withValues(alpha: shown));
    for (final p in _pieces.take(36)) {
      final glow = (sin(t.value * 16 + p.sway) + 1) / 2;
      canvas.drawPath(_star(Offset(p.x * size.width, p.y * size.height * .6), p.size * (.35 + .35 * glow), 4, .3), Paint()..color = _colour(p.colour).withValues(alpha: shown * (.25 + .75 * glow)));
    }
  }

  void _fall(Canvas canvas, Size size) {
    final paint = Paint();
    for (final p in _pieces) {
      final at = (t.value - p.start) / (1 - p.start) * p.speed * 1.25;
      if (at <= 0 || at >= 1) continue;
      canvas.save();
      canvas.translate(p.x * size.width + sin(at * 7 + p.sway) * 16, at * (size.height + 20) - 10);
      canvas.rotate(at * 8 + p.sway);
      // Seen from the side as it turns, so it looks thin for a moment.
      canvas.scale(1, .3 + .7 * cos(at * 11 + p.sway).abs());
      paint.color = _colour(p.colour).withValues(alpha: ((1 - at) / .3).clamp(0.0, 1.0));
      final s = p.size;
      switch (party) {
        case Party.stars: canvas.drawPath(_star(Offset.zero, s * .8, 5, .42), paint);
        case Party.leaves: canvas.drawPath(Path()..moveTo(-s, 0)..quadraticBezierTo(0, -s * .9, s, 0)..quadraticBezierTo(0, s * .9, -s, 0), paint);
        case Party.petals: canvas.drawOval(Rect.fromCenter(center: Offset.zero, width: s * 1.3, height: s * .85), paint);
        default: canvas.drawRect(Rect.fromCenter(center: Offset.zero, width: s, height: s * .65), paint);
      }
      canvas.restore();
    }
  }

  static Path _star(Offset c, double r, int points, double inner) {
    final path = Path();
    for (var i = 0; i < points * 2; i++) { final o = c + Offset.fromDirection(i * pi / points - pi / 2, i.isEven ? r : r * inner); i == 0 ? path.moveTo(o.dx, o.dy) : path.lineTo(o.dx, o.dy); }
    return path..close();
  }

  @override
  bool shouldRepaint(_Painter old) => old.party != party;
}
