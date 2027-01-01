import 'dart:math';
import 'package:flutter/material.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'brand.dart';

/// A bank-style card showing what is still to pay. WashOut holds no money, so it never shows a balance.
/// The face is drawn at one size and scaled to fit, so the page around it carries the text that grows with the phone's settings.
class WalletCard extends StatefulWidget {
  const WalletCard({super.key, required this.amount, required this.name, this.phone});
  final String amount, name;

  /// Already masked.
  final String? phone;
  static const size = Size(340, 214);
  @override
  State<WalletCard> createState() => _WalletCardState();
}

class _WalletCardState extends State<WalletCard> with SingleTickerProviderStateMixin {
  /// Light passes over the card once when it is first shown.
  late final _shine = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));
  Offset _lean = Offset.zero;
  bool _touching = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (reduceMotion(context)) { _shine.value = 1; } else if (_shine.isDismissed) { _shine.forward(); }
  }

  @override
  void dispose() { _shine.dispose(); super.dispose(); }

  void _touch(PointerEvent e) {
    if (reduceMotion(context)) return;
    final s = context.size!;
    setState(() { _touching = true; _lean = Offset((e.localPosition.dx / s.width * 2 - 1).clamp(-1, 1), (e.localPosition.dy / s.height * 2 - 1).clamp(-1, 1)); });
  }

  void _release(PointerEvent _) { if (_touching) setState(() { _touching = false; _lean = Offset.zero; }); }

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'To pay, ${widget.amount}', excludeSemantics: true,
        child: Listener(
          onPointerDown: _touch, onPointerMove: _touch, onPointerUp: _release, onPointerCancel: _release,
          child: TweenAnimationBuilder<Offset>(
            tween: Tween(end: _lean), duration: Duration(milliseconds: _touching ? 120 : 450), curve: Curves.easeOutCubic,
            builder: (context, lean, child) => Transform(
              alignment: Alignment.center,
              transform: Matrix4.identity()..setEntry(3, 2, .0012)..rotateX(-lean.dy * .10)..rotateY(lean.dx * .13),
              child: AspectRatio(aspectRatio: WalletCard.size.aspectRatio, child: FittedBox(child: SizedBox.fromSize(size: WalletCard.size, child: DecoratedBox(
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), boxShadow: [
                  BoxShadow(color: const Color(0x4D021229), blurRadius: 24, offset: Offset(-lean.dx * 6, 14 - lean.dy * 4)), const BoxShadow(color: Color(0x33021229), blurRadius: 4, offset: Offset(0, 2)),
                ]),
                child: ClipRRect(borderRadius: BorderRadius.circular(18), child: Stack(fit: StackFit.expand, children: [
                  const RepaintBoundary(child: CustomPaint(painter: _FacePainter())),
                  child!,
                  AnimatedBuilder(animation: _shine, builder: (_, _) => CustomPaint(painter: _ShinePainter(_shine.value, lean))),
                ])),
              )))),
            ),
            child: MediaQuery.withNoTextScaling(child: _Face(widget)),
          ),
        ),
      );
}

class _Face extends StatelessWidget {
  const _Face(this.w);
  final WalletCard w;
  // Raised lettering: a dark line under each letter and a light one above it.
  static const _raised = [Shadow(color: Color(0x99000814), offset: Offset(0, 1.2), blurRadius: 1), Shadow(color: Color(0x40FFFFFF), offset: Offset(0, -.6))];
  @override
  Widget build(BuildContext context) {
    final small = T.caption.copyWith(color: const Color(0xFFB9C5DD), fontSize: 11);
    final print = T.strong.copyWith(color: const Color(0xFFEEF2FA), fontSize: 14, letterSpacing: .6, shadows: _raised);
    return Padding(
      padding: const EdgeInsets.fromLTRB(22, 18, 22, 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Row(children: [WashLogo(light: true, size: 19), Spacer(), SizedBox(width: 22, height: 24, child: CustomPaint(painter: _WavesPainter()))]),
        const SizedBox(height: 14),
        const SizedBox(width: 42, height: 32, child: CustomPaint(painter: _ChipPainter())),
        const Spacer(),
        Text('To pay', style: small),
        SizedBox(width: 230, child: FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(w.amount,
            style: T.display.copyWith(color: Colors.white, fontSize: 30, letterSpacing: .3, shadows: _raised, fontFeatures: const [FontFeature.tabularFigures()])))),
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: Text(w.name, style: print, maxLines: 1, overflow: TextOverflow.ellipsis)),
          if (w.phone != null) Padding(padding: const EdgeInsets.only(left: 12), child: Text(w.phone!, style: print)),
        ]),
      ]),
    );
  }
}

class _FacePainter extends CustomPainter {
  const _FacePainter();
  @override
  void paint(Canvas canvas, Size s) {
    final all = Offset.zero & s;
    canvas.drawRect(all, Paint()..shader = const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF0B3A7E), C.navy, C.navyDeep], stops: [0, .45, 1]).createShader(all));
    canvas.drawRect(all, Paint()..shader = const RadialGradient(center: Alignment(-.7, -1.1), radius: 1.1, colors: [Color(0x55608FD8), Color(0x00608FD8)]).createShader(all));
    // Fine printed lines, like the security pattern on a bank card.
    final line = Paint()..style = PaintingStyle.stroke..strokeWidth = .6..color = const Color(0x16FFFFFF);
    for (var i = 0; i < 22; i++) {
      final p = Path();
      for (var x = 0.0; x <= s.width; x += 6) {
        final y = s.height * .28 + i * 7 + sin(x / 46 + i * .16) * (10 + i * .7);
        x == 0 ? p.moveTo(x, y) : p.lineTo(x, y);
      }
      canvas.drawPath(p, line);
    }
    // The logo's arc, running off the corner.
    final arc = Path()
      ..moveTo(s.width * .62, s.height)..cubicTo(s.width * .74, s.height * .66, s.width * .88, s.height * .50, s.width, s.height * .46)
      ..lineTo(s.width, s.height * .56)..cubicTo(s.width * .90, s.height * .60, s.width * .79, s.height * .74, s.width * .70, s.height)..close();
    canvas.drawPath(arc, Paint()..shader = const LinearGradient(begin: Alignment.bottomLeft, end: Alignment.topRight, colors: [Color(0x00FF8500), Color(0xCCFF8500)]).createShader(arc.getBounds()));
    canvas.drawRRect(RRect.fromRectAndRadius(all.deflate(.6), const Radius.circular(17.4)), Paint()..style = PaintingStyle.stroke..strokeWidth = 1.2
      ..shader = const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0x66FFFFFF), Color(0x0DFFFFFF), Color(0x26FFFFFF)]).createShader(all));
  }

  @override
  bool shouldRepaint(_FacePainter old) => false;
}

class _ShinePainter extends CustomPainter {
  _ShinePainter(this.t, this.lean);
  final double t;
  final Offset lean;
  @override
  void paint(Canvas canvas, Size s) {
    final all = Offset.zero & s;
    // The passing light starts and ends outside the card; leaning the card moves a softer one.
    void band(double at, double strength) => canvas.drawRect(all, Paint()..shader = LinearGradient(begin: Alignment(at * 2 - 1.5, -1), end: Alignment(at * 2 - .5, 1),
        colors: [const Color(0x00FFFFFF), Color.fromRGBO(255, 255, 255, strength), const Color(0x00FFFFFF)], stops: const [.3, .5, .7]).createShader(all));
    if (t > 0 && t < 1) band(-.6 + 2.2 * Curves.easeInOut.transform(t), .20);
    band(.36 + lean.dx * .4, .06 + lean.distance * .07);
  }

  @override
  bool shouldRepaint(_ShinePainter old) => old.t != t || old.lean != lean;
}

class _ChipPainter extends CustomPainter {
  const _ChipPainter();
  @override
  void paint(Canvas canvas, Size s) {
    final r = RRect.fromRectAndRadius(Offset.zero & s, const Radius.circular(6));
    canvas.drawRRect(r.shift(const Offset(0, 1)), Paint()..color = const Color(0x66000814));
    canvas.drawRRect(r, Paint()..shader = const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFFF7E3A8), Color(0xFFD5AC55), Color(0xFFF3D88F), Color(0xFFB98A38)], stops: [0, .4, .65, 1]).createShader(Offset.zero & s));
    final cut = Paint()..style = PaintingStyle.stroke..strokeWidth = 1..color = const Color(0x996B4A12);
    final mid = Rect.fromCenter(center: s.center(Offset.zero), width: s.width * .34, height: s.height * .5);
    canvas.drawRRect(RRect.fromRectAndRadius(mid, const Radius.circular(4)), cut);
    for (final y in [s.height * .34, s.height * .66]) {
      canvas..drawLine(Offset(0, y), Offset(mid.left, y), cut)..drawLine(Offset(mid.right, y), Offset(s.width, y), cut);
    }
    canvas..drawLine(Offset(s.width / 2, 0), Offset(s.width / 2, mid.top), cut)..drawLine(Offset(s.width / 2, mid.bottom), Offset(s.width / 2, s.height), cut);
    canvas.drawRRect(r.deflate(.4), Paint()..style = PaintingStyle.stroke..strokeWidth = .8..color = const Color(0x80FFF6DC));
  }

  @override
  bool shouldRepaint(_ChipPainter old) => false;
}

class _WavesPainter extends CustomPainter {
  const _WavesPainter();
  @override
  void paint(Canvas canvas, Size s) {
    final p = Paint()..style = PaintingStyle.stroke..strokeWidth = 2..strokeCap = StrokeCap.round..color = const Color(0xE6FFFFFF);
    for (var i = 0; i < 4; i++) {
      canvas.drawArc(Rect.fromCircle(center: Offset(-4, s.height / 2), radius: 7.0 + i * 5.2), -.62, 1.24, false, p);
    }
  }

  @override
  bool shouldRepaint(_WavesPainter old) => false;
}
