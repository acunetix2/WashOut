import 'package:flutter/material.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import 'bookings.dart';
import 'home.dart';
import 'profile.dart';

class Shell extends StatefulWidget {
  const Shell({super.key});
  static void openBookings(BuildContext context) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    _tab.value = 1;
  }

  static void openHome(BuildContext context) {
    Navigator.of(context).popUntil((r) => r.isFirst);
    _tab.value = 0;
  }

  static final _tab = ValueNotifier(0);
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  @override
  void initState() { super.initState(); Shell._tab.value = 0; }

  @override
  Widget build(BuildContext context) => ValueListenableBuilder(
        valueListenable: Shell._tab,
        builder: (context, tab, _) => PopScope(
          canPop: tab == 0,
          onPopInvokedWithResult: (did, _) { if (!did) Shell._tab.value = 0; },
          child: Scaffold(
            extendBody: true,
            body: IndexedStack(index: tab, children: const [HomeScreen(), BookingsScreen(), ProfileScreen()]),
            bottomNavigationBar: SafeArea(
              minimum: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, Space.md),
              child: DecoratedBox(
                decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(32),
                    boxShadow: const [BoxShadow(color: Color(0x2202214D), blurRadius: 24, offset: Offset(0, 6))]),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 6), child: Row(children: [
                  for (final (i, label, off, on) in [(0, 'Home', I.home, I.homeOn), (1, 'Bookings', I.calendar, I.calendarOn), (2, 'Profile', I.user, I.userOn)])
                    Expanded(child: _Tab(label: label, icon: tab == i ? on : off, active: tab == i, onTap: () => Shell._tab.value = i)),
                ])),
              ),
            ),
          ),
        ),
      );
}

class _Tab extends StatelessWidget {
  const _Tab({required this.label, required this.icon, required this.active, required this.onTap});
  final String label;
  final IconData icon;
  final bool active;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        button: true, selected: active, label: label, excludeSemantics: true, onTap: onTap,
        child: InkResponse(
          onTap: onTap, radius: 40,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: Sizes.touch),
            child: Column(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
              Icon(icon, size: 24, color: active ? C.primary : C.secondary), const SizedBox(height: 2),
              Text(label, textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.4), maxLines: 1,
                  style: T.caption.copyWith(color: active ? C.heading : C.secondary, fontWeight: active ? FontWeight.w700 : FontWeight.w500)),
              const SizedBox(height: 3),
              AnimatedScale(scale: active ? 1 : 0, duration: motion(context, Motion.state), curve: Curves.easeOut,
                  child: Container(width: 32, height: 3, decoration: BoxDecoration(color: C.primary, borderRadius: BorderRadius.circular(2)))),
            ]),
          ),
        ),
      );
}
