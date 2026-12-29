import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../theme/tokens.dart';
import 'motion.dart';

class WashLogo extends StatelessWidget {
  const WashLogo({super.key, this.light = false, this.stacked = false, this.size = 24, this.reveal = false});
  final bool light, stacked, reveal;
  final double size;
  @override
  Widget build(BuildContext context) {
    final mark = SvgPicture.asset('assets/brand/mark_${light ? 'light' : 'dark'}.svg', height: stacked ? size * 1.3 : size * 1.25);
    final word = Text.rich(
      TextSpan(children: [
        TextSpan(text: 'Wash', style: TextStyle(color: light ? Colors.white : C.heading)),
        const TextSpan(text: 'Out', style: TextStyle(color: C.primary)),
      ]),
      textScaler: TextScaler.noScaling,
      style: TextStyle(fontFamily: 'Figtree', fontSize: size, fontWeight: FontWeight.w800, height: 1.1, letterSpacing: -0.4),
    );
    return Semantics(
      label: 'WashOut',
      excludeSemantics: true,
      child: stacked
          ? Column(mainAxisSize: MainAxisSize.min, children: [
              reveal ? EnterUp(child: mark) : mark, SizedBox(height: size * .08),
              reveal ? EnterUp(delayMs: 90, child: word) : word, SizedBox(height: size * .16),
              MediaQuery.withNoTextScaling(child: Builder(builder: (_) {
                final style = TextStyle(fontFamily: 'Figtree', fontSize: size * .33, letterSpacing: 2, color: light ? Colors.white : C.secondary);
                const line = 'Drive Clean. Feel Great.';
                return reveal ? RevealText(line, style: style, delayMs: 180) : Text(line, style: style);
              })),
            ])
          : Row(mainAxisSize: MainAxisSize.min, children: [mark, const SizedBox(width: 6), word]),
    );
  }
}

enum SwooshKind { authCorners, footer }

/// The orange and navy curves from the screen designs.
class Swoosh extends StatelessWidget {
  const Swoosh(this.kind, {super.key});
  final SwooshKind kind;
  @override
  Widget build(BuildContext context) => IgnorePointer(child: CustomPaint(painter: _SwooshPainter(kind), size: Size.infinite));
}

class _SwooshPainter extends CustomPainter {
  _SwooshPainter(this.kind);
  final SwooshKind kind;
  @override
  void paint(Canvas canvas, Size s) {
    final orange = Paint()..color = C.primary..isAntiAlias = true;
    if (kind == SwooshKind.authCorners) {
      canvas.drawPath(Path()..lineTo(64, 0)..quadraticBezierTo(24, 10, 0, 40)..close(), orange);
      canvas.drawPath(
          Path()
            ..moveTo(s.width - 112, s.height)
            ..quadraticBezierTo(s.width - 60, s.height - 48, s.width, s.height - 60)
            ..lineTo(s.width, s.height - 36)
            ..quadraticBezierTo(s.width - 60, s.height - 34, s.width - 112, s.height)
            ..close(),
          orange);
      return;
    }
    Path wave(double lift) => Path()
      ..moveTo(0, s.height)
      ..cubicTo(s.width * .35, s.height * .35, s.width * .6, s.height * .75, s.width, s.height * lift)
      ..lineTo(s.width, s.height)
      ..close();
    canvas.drawPath(wave(0), orange);
    canvas.drawPath(wave(.28), Paint()..color = C.navy);
  }

  @override
  bool shouldRepaint(_SwooshPainter old) => old.kind != kind;
}
