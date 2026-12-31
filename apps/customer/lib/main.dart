import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'data/api.dart';
import 'data/app_state.dart';
import 'data/wallet.dart';
import 'screens/auth.dart';
import 'screens/contact.dart';
import 'screens/preview.dart';
import 'screens/shell.dart';
import 'screens/unlock.dart';
import 'theme/theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final api = Api();
  runApp(WashOutApp(state: AppState(api, wallet: previewRelease2 ? PracticeWallet() : ApiWallet(api))));
}

class WashOutApp extends StatefulWidget {
  const WashOutApp({super.key, required this.state});
  final AppState state;
  @override
  State<WashOutApp> createState() => _WashOutAppState();
}

class _WashOutAppState extends State<WashOutApp> {
  final _nav = GlobalKey<NavigatorState>();
  AuthStage? _last;
  late final AppLifecycleListener _life;
  DateTime? _leftAt;
  @override
  void initState() {
    super.initState();
    widget.state.addListener(_onState);
    widget.state.start();
    // With fingerprint sign-in on, coming back after a while asks again.
    _life = AppLifecycleListener(
      onPause: () => _leftAt = DateTime.now(),
      onResume: () {
        if (_leftAt case final t? when DateTime.now().difference(t) >= const Duration(minutes: 5)) widget.state.lock();
        _leftAt = null;
      },
    );
  }

  void _onState() {
    // Signing in or out clears whatever was open on top.
    if (_last != widget.state.stage) _nav.currentState?.popUntil((r) => r.isFirst);
    _last = widget.state.stage;
  }

  @override
  void dispose() { _life.dispose(); widget.state.removeListener(_onState); super.dispose(); }

  @override
  Widget build(BuildContext context) => AppScope(
        state: widget.state,
        child: MaterialApp(
          title: 'WashOut', debugShowCheckedModeBanner: false, theme: buildTheme(), navigatorKey: _nav,
          home: Builder(builder: (context) {
            final app = AppScope.of(context);
            return AnimatedSwitcher(
              duration: motion(context, const Duration(milliseconds: 300)),
              child: switch (app.stage) {
                AuthStage.starting || AuthStage.offline => SplashScreen(offline: app.stage == AuthStage.offline, onRetry: app.start),
                AuthStage.signedOut => const SignInScreen(),
                AuthStage.locked => const LockScreen(),
                AuthStage.needsPhone => const AddPhoneScreen(),
                AuthStage.offerUnlock => const OfferUnlockScreen(),
                AuthStage.needsName => const YourNameScreen(),
                AuthStage.signedIn => const Shell(),
              },
            );
          }),
        ),
      );
}
