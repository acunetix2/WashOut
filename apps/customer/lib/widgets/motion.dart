import 'dart:math';
import 'package:flutter/material.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';

/// Plays once when first shown. Keeps its place in scrolling lists, so it does not replay.
/// With reduced motion on, everything appears at once.
abstract class _OnceState<W extends StatefulWidget> extends State<W> with SingleTickerProviderStateMixin, AutomaticKeepAliveClientMixin {
  late final AnimationController c = AnimationController(vsync: this, duration: length);
  Duration get length;
  @override
  bool get wantKeepAlive => true;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (reduceMotion(context)) { c.value = 1; } else if (c.isDismissed) { c.forward(); }
  }

  @override
  void dispose() { c.dispose(); super.dispose(); }
}

/// Reveals text word by word while it rises into place. It stays one piece of text for screen readers.
class RevealText extends StatefulWidget {
  const RevealText(this.text, {super.key, required this.style, this.accent, this.accentColor = C.primary, this.align, this.delayMs = 0});
  final String text;
  /// Optional ending shown in another colour.
  final String? accent;
  final Color accentColor;
  final TextStyle style;
  final TextAlign? align;
  final int delayMs;
  @override
  State<RevealText> createState() => _RevealTextState();
}

class _RevealTextState extends _OnceState<RevealText> {
  static const _word = 260, _gap = 45;
  int get _count => '${widget.text}${widget.accent ?? ''}'.trim().split(' ').length;
  int get _total => widget.delayMs + _word + _gap * min(_count - 1, 7);
  @override
  Duration get length => Duration(milliseconds: _total);

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return AnimatedBuilder(animation: c, builder: (context, _) {
      final ms = c.value * _total;
      var i = 0;
      double shown(int n) => Curves.easeOut.transform(((ms - widget.delayMs - min(n, 7) * _gap) / _word).clamp(0, 1));
      List<TextSpan> words(String s, Color color) => [
            for (final m in RegExp(r'\S+\s*').allMatches(s)) TextSpan(text: m[0], style: TextStyle(color: color.withValues(alpha: color.a * shown(i++)))),
          ];
      final base = widget.style.color ?? C.heading;
      return Transform.translate(
        offset: Offset(0, 14 * (1 - shown(0))),
        child: Text.rich(TextSpan(children: [...words(widget.text, base), if (widget.accent != null) ...words(widget.accent!, widget.accentColor)]), style: widget.style, textAlign: widget.align),
      );
    });
  }
}

/// Lifts a card into place. Give list items their index for a short stagger.
class EnterUp extends StatefulWidget {
  const EnterUp({super.key, required this.child, this.index = 0, this.delayMs = 0});
  final Widget child;
  final int index, delayMs;
  @override
  State<EnterUp> createState() => _EnterUpState();
}

class _EnterUpState extends _OnceState<EnterUp> {
  int get _wait => widget.delayMs + min(widget.index, 5) * 50;
  @override
  Duration get length => Duration(milliseconds: _wait + 260);
  late final _t = CurvedAnimation(parent: c, curve: Interval(_wait / (_wait + 260), 1, curve: Curves.easeOutCubic));
  @override
  void dispose() { _t.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    super.build(context);
    return FadeTransition(opacity: _t, child: AnimatedBuilder(animation: _t, child: widget.child, builder: (_, child) => Transform.translate(offset: Offset(0, 18 * (1 - _t.value)), child: child)));
  }
}

Path _drop(Rect r) => Path()
  ..moveTo(r.center.dx, r.top)
  ..cubicTo(r.center.dx + r.width * .12, r.top + r.height * .3, r.right, r.top + r.height * .45, r.right, r.bottom - r.width / 2)
  ..arcToPoint(Offset(r.left, r.bottom - r.width / 2), radius: Radius.circular(r.width / 2))
  ..cubicTo(r.left, r.top + r.height * .45, r.center.dx - r.width * .12, r.top + r.height * .3, r.center.dx, r.top)
  ..close();

/// The WashOut loader: a water drop that fills and sways while the logo's orange arc sweeps round it.
class WashLoader extends StatefulWidget {
  const WashLoader({super.key, this.size = 56, this.water = C.navy, this.arc = C.primary, this.label = 'Loading'});
  final double size;
  final Color water, arc;
  final String? label;
  @override
  State<WashLoader> createState() => _WashLoaderState();
}

class _WashLoaderState extends State<WashLoader> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1500), value: .3);
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    reduceMotion(context) ? _c.stop() : _c.repeat();
  }

  @override
  void dispose() { _c.dispose(); super.dispose(); }
  @override
  Widget build(BuildContext context) => Semantics(
        label: widget.label,
        child: RepaintBoundary(child: CustomPaint(size: Size.square(widget.size), painter: _LoaderPainter(_c, widget.water, widget.arc))),
      );
}

class _LoaderPainter extends CustomPainter {
  _LoaderPainter(this.t, this.water, this.arc) : super(repaint: t);
  final Animation<double> t;
  final Color water, arc;
  @override
  void paint(Canvas canvas, Size size) {
    final s = size.width, v = t.value, turn = v * 2 * pi;
    final ring = Rect.fromLTWH(0, 0, s, s).deflate(s * .06);
    final line = Paint()..style = PaintingStyle.stroke..strokeWidth = s * .08..strokeCap = StrokeCap.round;
    canvas.drawArc(ring, 0, 2 * pi, false, line..color = water.withValues(alpha: .12));
    // The sweep stretches and shortens, like the arc in the logo.
    canvas.drawArc(ring, turn - pi / 2, pi * (.55 + .25 * sin(turn)), false, line..color = arc);
    final box = Rect.fromCenter(center: Offset(s / 2, s * .49), width: s * .36, height: s * .52), shape = _drop(box);
    canvas.drawPath(shape, Paint()..color = water.withValues(alpha: .18));
    canvas.save();
    canvas.clipPath(shape);
    final level = box.bottom - box.height * (.5 + .22 * sin(turn - pi / 2)), wave = Path()..moveTo(box.left, box.bottom);
    for (var i = 0; i <= 12; i++) {
      final x = box.left + box.width * i / 12;
      wave.lineTo(x, level + sin(i / 12 * 2 * pi + turn * 2) * s * .025);
    }
    canvas.drawPath(wave..lineTo(box.right, box.bottom)..close(), Paint()..color = water);
    canvas.restore();
  }

  @override
  bool shouldRepaint(_LoaderPainter old) => old.water != water || old.arc != arc;
}

/// Booking result: the disc lands, the tick draws itself, then a short burst.
class ResultMark extends StatefulWidget {
  const ResultMark({super.key, required this.waiting});
  final bool waiting;
  @override
  State<ResultMark> createState() => _ResultMarkState();
}

class _ResultMarkState extends _OnceState<ResultMark> {
  @override
  Duration get length => const Duration(milliseconds: 750);
  @override
  Widget build(BuildContext context) {
    super.build(context);
    return ExcludeSemantics(child: RepaintBoundary(child: CustomPaint(size: const Size(280, 144), painter: _ResultPainter(c, widget.waiting))));
  }
}

class _ResultPainter extends CustomPainter {
  _ResultPainter(this.t, this.waiting) : super(repaint: t);
  final Animation<double> t;
  final bool waiting;
  double _part(double a, double b) => Curves.easeOutCubic.transform(((t.value - a) / (b - a)).clamp(0, 1));
  @override
  void paint(Canvas canvas, Size size) {
    final o = size.center(Offset.zero), disc = _part(0, .4), draw = _part(.3, .7), burst = _part(.6, 1), color = waiting ? C.warningText : C.success;
    canvas.drawCircle(o, 64 * _part(.1, .5), Paint()..color = color.withValues(alpha: .1));
    canvas.drawCircle(o, 54 * _part(.05, .45), Paint()..color = color.withValues(alpha: .14));
    canvas.drawCircle(o, 43 * (.7 + .3 * disc), Paint()..color = color.withValues(alpha: disc));
    final pen = Paint()..color = Colors.white..style = PaintingStyle.stroke..strokeWidth = 7..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
    final mark = waiting
        ? (Path()..moveTo(o.dx, o.dy - 20)..lineTo(o.dx, o.dy + 2)..lineTo(o.dx + 15, o.dy + 10))
        : (Path()..moveTo(o.dx - 19, o.dy + 1)..lineTo(o.dx - 6, o.dy + 14)..lineTo(o.dx + 20, o.dy - 13));
    if (draw > 0) for (final m in mark.computeMetrics()) { canvas.drawPath(m.extractPath(0, m.length * draw), pen); }
    if (waiting || burst == 0) return;
    for (final side in [-1, 1]) {
      for (final (i, deg) in [-32.0, -12.0, 8.0, 28.0].indexed) {
        final a = deg * pi / 180, dir = Offset(cos(a) * side, sin(a)), from = 78 + 10 * burst, len = i.isEven ? 11.0 : 19.0;
        canvas.drawLine(o + dir * from, o + dir * (from + len * burst), Paint()..color = (i.isEven ? C.navy : C.primary).withValues(alpha: burst)..strokeWidth = 5..strokeCap = StrokeCap.round);
      }
    }
  }

  @override
  bool shouldRepaint(_ResultPainter old) => old.waiting != waiting;
}

/// Drag the thumb to the end to confirm. Screen readers and keyboards get a normal button.
class SwipeButton extends StatefulWidget {
  const SwipeButton(this.label, {super.key, required this.action, required this.onConfirm, required this.icon, this.loading = false, this.busy = 'Booking…'});
  /// [label] is shown on the track; [action] is what assistive technology announces.
  final String label, action;

  /// Shown while [loading].
  final String busy;
  final VoidCallback onConfirm;
  final IconData icon;
  final bool loading;
  @override
  State<SwipeButton> createState() => _SwipeButtonState();
}

class _SwipeButtonState extends State<SwipeButton> with SingleTickerProviderStateMixin {
  static const _height = 64.0, _thumb = 88.0, _pad = 4.0;
  late final _c = AnimationController(vsync: this, duration: Motion.state);
  @override
  void dispose() { _c.dispose(); super.dispose(); }

  @override
  void didUpdateWidget(SwipeButton oldWidget) {
    super.didUpdateWidget(oldWidget);
    // The request failed, so the thumb returns to the start for another try.
    if (oldWidget.loading && !widget.loading) _to(0);
  }

  void _to(double v) => reduceMotion(context) ? _c.value = v : _c.animateTo(v, curve: Curves.easeOut);
  void _confirm() {
    if (widget.loading) return;
    _to(1);
    widget.onConfirm();
  }

  @override
  Widget build(BuildContext context) => Semantics(
        button: true, enabled: !widget.loading, label: widget.loading ? '${widget.action}, loading' : widget.action, excludeSemantics: true, onTap: widget.loading ? null : _confirm,
        child: FocusableActionDetector(
          enabled: !widget.loading,
          actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => _confirm())},
          child: LayoutBuilder(builder: (context, box) {
            final travel = box.maxWidth - _thumb - _pad * 2;
            return GestureDetector(
              onHorizontalDragUpdate: widget.loading ? null : (d) => _c.value += d.delta.dx / travel,
              onHorizontalDragEnd: widget.loading ? null : (d) => _c.value > .8 ? _confirm() : _to(0),
              onHorizontalDragCancel: widget.loading ? null : () => _to(0),
              child: Container(
                height: _height, clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(color: C.primarySoft, borderRadius: BorderRadius.circular(_height / 2)),
                child: AnimatedBuilder(animation: _c, builder: (context, _) => Stack(children: [
                  Positioned.fill(left: _thumb + 12, right: 16, child: Opacity(opacity: (1 - _c.value * 1.8).clamp(0, 1),
                      child: Center(child: Text(widget.label, textAlign: TextAlign.center, maxLines: 1, overflow: TextOverflow.ellipsis,
                          textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.5), style: T.strong)))),
                  if (widget.loading) Center(child: Text(widget.busy, style: T.strong)),
                  Positioned(left: _pad, top: _pad, bottom: _pad, width: _thumb, child: Transform.translate(offset: Offset(travel * _c.value, 0),
                      child: DecoratedBox(decoration: BoxDecoration(color: C.primary, borderRadius: BorderRadius.circular(_height / 2)),
                          child: Center(child: widget.loading ? const WashLoader(size: 34, water: C.onPrimary, arc: Colors.white, label: null) : Icon(widget.icon, size: 26, color: C.onPrimary))))),
                ])),
              ),
            );
          }),
        ),
      );
}
