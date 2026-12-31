import 'package:flutter/material.dart';
import 'tokens.dart';

abstract final class T {
  static const _f = TextStyle(fontFamily: 'Figtree', color: C.heading, height: 1.3);
  static final display = _f.copyWith(fontSize: FontSizes.display, fontWeight: FontWeight.w700, height: 1.15);
  static final title = _f.copyWith(fontSize: FontSizes.title, fontWeight: FontWeight.w700);
  static final strong = _f.copyWith(fontSize: FontSizes.body, fontWeight: FontWeight.w600);
  static final body = _f.copyWith(fontSize: FontSizes.body, color: C.secondary);
  static final label = _f.copyWith(fontSize: FontSizes.label, fontWeight: FontWeight.w500);
  static final small = _f.copyWith(fontSize: FontSizes.label, color: C.secondary);
  static final caption = _f.copyWith(fontSize: FontSizes.caption, color: C.secondary);
}

bool reduceMotion(BuildContext c) => MediaQuery.disableAnimationsOf(c);
Duration motion(BuildContext c, Duration d) => reduceMotion(c) ? Duration.zero : d;

/// A short slide and fade. With reduced motion on, screens change instantly.
Route<R> screenRoute<R>(Widget screen, {String? name}) => PageRouteBuilder<R>(
      settings: RouteSettings(name: name),
      transitionDuration: Motion.screen,
      reverseTransitionDuration: Motion.state,
      pageBuilder: (_, _, _) => screen,
      transitionsBuilder: (context, a, _, child) {
        if (reduceMotion(context)) return child;
        final t = CurvedAnimation(parent: a, curve: Curves.easeOutCubic, reverseCurve: Curves.easeInCubic);
        return FadeTransition(
          opacity: t,
          child: SlideTransition(position: Tween(begin: const Offset(0.06, 0), end: Offset.zero).animate(t), child: child),
        );
      },
    );

ThemeData buildTheme() => ThemeData(
      useMaterial3: true,
      fontFamily: 'Figtree',
      scaffoldBackgroundColor: C.background,
      splashFactory: InkSparkle.splashFactory,
      colorScheme: ColorScheme.fromSeed(seedColor: C.navy).copyWith(
        primary: C.navy, onPrimary: Colors.white, secondary: C.primary, onSecondary: C.onPrimary,
        surface: C.card, onSurface: C.heading, error: C.danger,
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: C.card, surfaceTintColor: Colors.transparent, showDragHandle: true,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: C.navy, behavior: SnackBarBehavior.floating, contentTextStyle: T.label.copyWith(color: Colors.white),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.field)),
      ),
      textSelectionTheme: const TextSelectionThemeData(cursorColor: C.primary, selectionHandleColor: C.primary),
    );
