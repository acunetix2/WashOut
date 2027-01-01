import 'package:flutter/material.dart';
import '../data/app_state.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import 'bookings.dart';
import 'home.dart';
import 'profile.dart';
import 'wallet.dart';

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
  Widget build(BuildContext context) {
    final wallet = AppScope.read(context).wallet;
    return ListenableBuilder(listenable: Listenable.merge([wallet]), builder: (context, _) => _tabs(context, wallet?.visible ?? false));
  }

  /// The number stays with its tab, so the wallet appearing does not move anyone to another one.
  Widget _tabs(BuildContext context, bool wallet) {
    final tabs = [
      (0, 'Home', I.home, I.homeOn), (1, 'Bookings', I.calendar, I.calendarOn),
      if (wallet) (3, 'Wallet', I.wallet, I.walletOn),
      (2, 'Profile', I.user, I.userOn),
    ];
    if (!wallet && Shell._tab.value == 3) WidgetsBinding.instance.addPostFrameCallback((_) => Shell._tab.value = 0);
    return ValueListenableBuilder(
        valueListenable: Shell._tab,
        builder: (context, tab, _) => PopScope(
          canPop: tab == 0,
          onPopInvokedWithResult: (did, _) { if (!did) Shell._tab.value = 0; },
          child: Scaffold(
            extendBody: true,
            body: IndexedStack(index: tab == 3 && !wallet ? 0 : tab, children: [const HomeScreen(), const BookingsScreen(), const ProfileScreen(), if (wallet) const WalletScreen()]),
            bottomNavigationBar: Container(
              // The page fades out behind the tabs, and there is always a gap above the phone's own bar.
              decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x00F9FAFE), C.background], stops: [0, .6])),
              padding: EdgeInsets.fromLTRB(Space.md, 0, Space.md, MediaQuery.paddingOf(context).bottom + Space.md),
              child: DecoratedBox(
                decoration: BoxDecoration(color: C.card, borderRadius: BorderRadius.circular(32),
                    boxShadow: const [BoxShadow(color: Color(0x2202214D), blurRadius: 24, offset: Offset(0, 6))]),
                child: Padding(padding: const EdgeInsets.symmetric(horizontal: Space.sm, vertical: 6), child: Row(children: [
                  for (final (i, label, off, on) in tabs)
                    Expanded(child: _Tab(label: label, icon: tab == i ? on : off, active: tab == i, onTap: () => Shell._tab.value = i)),
                ])),
              ),
            ),
          ),
        ),
      );
  }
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
              FittedBox(fit: BoxFit.scaleDown, child: Text(label, textScaler: MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.4), maxLines: 1,
                  style: T.caption.copyWith(color: active ? C.heading : C.secondary, fontWeight: active ? FontWeight.w700 : FontWeight.w500))),
              const SizedBox(height: 3),
              AnimatedScale(scale: active ? 1 : 0, duration: motion(context, Motion.state), curve: Curves.easeOut,
                  child: Container(width: 32, height: 3, decoration: BoxDecoration(color: C.primary, borderRadius: BorderRadius.circular(2)))),
            ]),
          ),
        ),
      );
}
