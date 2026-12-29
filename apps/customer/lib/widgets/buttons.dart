import 'package:flutter/material.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'motion.dart';

enum ButtonLook { primary, outline, outlineLight, quiet, danger }

class WashButton extends StatefulWidget {
  const WashButton(this.label, {super.key, required this.onPressed, this.icon, this.look = ButtonLook.primary,
      this.loading = false, this.compact = false, this.onDark = false, this.leading});
  /// A full-colour mark, used instead of [icon].
  final Widget? leading;
  final String label;
  final VoidCallback? onPressed;
  final IconData? icon;
  final ButtonLook look;
  final bool loading, compact, onDark;
  @override
  State<WashButton> createState() => _WashButtonState();
}

class _WashButtonState extends State<WashButton> {
  bool _down = false;
  @override
  Widget build(BuildContext context) {
    final enabled = widget.onPressed != null && !widget.loading;
    final off = widget.onPressed == null && !widget.loading;
    final (bg, fg, border) = switch (widget.look) {
      ButtonLook.primary => (off ? (widget.onDark ? const Color(0x33FFFFFF) : C.disabled) : _down ? C.primaryPressed : C.primary, off ? (widget.onDark ? const Color(0xFFC3CBDD) : C.onDisabled) : C.onPrimary, null),
      ButtonLook.outline => (_down ? C.soft : C.card, off ? C.onDisabled : C.heading, off ? C.disabled : C.navy),
      ButtonLook.outlineLight => (_down ? Colors.white24 : Colors.transparent, Colors.white, Colors.white),
      ButtonLook.quiet => (_down ? C.disabled : C.soft, C.heading, null),
      ButtonLook.danger => (_down ? C.dangerSoft : C.disabled, C.danger, null),
    };
    return Semantics(
      button: true,
      enabled: enabled,
      label: widget.loading ? '${widget.label}, loading' : widget.label,
      excludeSemantics: true,
      onTap: enabled ? widget.onPressed : null,
      child: FocusableActionDetector(
        enabled: enabled,
        actions: {ActivateIntent: CallbackAction<ActivateIntent>(onInvoke: (_) => widget.onPressed?.call())},
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTapDown: enabled ? (_) => setState(() => _down = true) : null,
          onTapUp: (_) => setState(() => _down = false),
          onTapCancel: () => setState(() => _down = false),
          onTap: enabled ? widget.onPressed : null,
          child: AnimatedScale(
            scale: _down && !reduceMotion(context) ? .97 : 1,
            duration: Motion.press,
            curve: Curves.easeOut,
            child: Container(
              constraints: BoxConstraints(minHeight: widget.compact ? Sizes.touch : Sizes.button, minWidth: Sizes.touch),
              padding: EdgeInsets.symmetric(horizontal: widget.compact ? 12 : Space.lg, vertical: Space.sm),
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(Radii.pill),
                border: border == null ? null : Border.all(color: border, width: 1.2),
              ),
              child: Row(mainAxisAlignment: MainAxisAlignment.center, mainAxisSize: widget.compact ? MainAxisSize.min : MainAxisSize.max, children: [
                if (widget.loading)
                  Padding(padding: const EdgeInsets.only(right: Space.sm),
                      child: WashLoader(size: 26, water: fg, arc: widget.look == ButtonLook.primary ? Colors.white : C.primary, label: null))
                else if (widget.leading != null)
                  Padding(padding: const EdgeInsets.only(right: 12), child: widget.leading)
                else if (widget.icon != null)
                  Padding(padding: const EdgeInsets.only(right: Space.sm), child: Icon(widget.icon, size: 20, color: fg)),
                Flexible(child: Text(widget.label, textAlign: TextAlign.center,
                    style: (widget.compact ? T.label : T.strong).copyWith(color: fg, fontWeight: FontWeight.w600))),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class RoundIcon extends StatelessWidget {
  const RoundIcon(this.icon, {super.key, required this.label, required this.onTap, this.dark = false, this.filled = true, this.dot = false});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool dark, filled, dot;
  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        onTap: onTap,
        child: Material(
          color: !filled ? Colors.transparent : dark ? const Color(0x66021229) : C.soft,
          shape: CircleBorder(side: dark && filled ? const BorderSide(color: Colors.white24) : BorderSide.none),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: SizedBox.square(
              dimension: Sizes.touch,
              child: Stack(alignment: Alignment.center, children: [
                Icon(icon, size: 24, color: dark ? Colors.white : C.heading),
                if (dot)
                  Positioned(top: 10, right: 10,
                      child: Container(width: 10, height: 10, decoration: const BoxDecoration(color: C.primary, shape: BoxShape.circle))),
              ]),
            ),
          ),
        ),
      );
}
