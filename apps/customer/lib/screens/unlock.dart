import 'package:flutter/material.dart';
import '../data/app_state.dart';
import '../data/unlock.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'auth.dart';

const _noUnlock = 'Fingerprint is not working on this phone. Check it in your phone settings.';

/// The fingerprint is the one big target; everything else is quieter.
class FingerprintMark extends StatelessWidget {
  const FingerprintMark({super.key, this.onTap});
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final mark = Container(width: 112, height: 112, decoration: BoxDecoration(shape: BoxShape.circle, color: C.primary.withValues(alpha: .16), border: Border.all(color: C.primary, width: 2)),
        child: const Icon(I.fingerprint, size: 64, color: C.primary));
    if (onTap == null) return ExcludeSemantics(child: mark);
    return Semantics(button: true, label: 'Use fingerprint', excludeSemantics: true, onTap: onTap, child: GestureDetector(onTap: onTap, child: mark));
  }
}

class LockScreen extends StatefulWidget {
  const LockScreen({super.key});
  @override
  State<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends State<LockScreen> {
  bool _busy = false;
  String? _error;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _unlock());
  }

  Future<void> _unlock() async {
    if (_busy || !mounted) return;
    setState(() { _busy = true; _error = null; });
    final r = await AppScope.read(context).unlock();
    if (mounted) setState(() { _busy = false; _error = r == UnlockResult.unavailable ? _noUnlock : null; });
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        title: 'Welcome back', subtitle: const Text('Use your fingerprint to open WashOut'),
        children: [
          Center(child: FingerprintMark(onTap: _unlock)),
          const SizedBox(height: Space.lg),
          InlineError(_error),
          WashButton('Use fingerprint', icon: I.fingerprint, onPressed: _unlock),
          const SizedBox(height: Space.sm),
          Center(child: AuthLink('Sign in another way', onTap: AppScope.read(context).signOut)),
        ],
      );
}

/// Asked once after signing in, and only on phones with a fingerprint or face set up.
class OfferUnlockScreen extends StatefulWidget {
  const OfferUnlockScreen({super.key});
  @override
  State<OfferUnlockScreen> createState() => _OfferUnlockScreenState();
}

class _OfferUnlockScreenState extends State<OfferUnlockScreen> {
  bool _busy = false;
  String? _error;
  Future<void> _turnOn() async {
    final app = AppScope.read(context);
    setState(() { _busy = true; _error = null; });
    final r = await app.setUnlock(true);
    if (r == UnlockResult.ok) return app.finishOffer();
    if (mounted) setState(() { _busy = false; _error = r == UnlockResult.unavailable ? _noUnlock : null; });
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        title: 'Sign in faster', subtitle: const Text('Open WashOut with your fingerprint. No codes to wait for.'),
        children: [
          const Center(child: FingerprintMark()),
          const SizedBox(height: Space.lg),
          InlineError(_error),
          WashButton('Turn on fingerprint', loading: _busy, onPressed: _turnOn),
          const SizedBox(height: Space.sm),
          Center(child: AuthLink('Not now', onTap: AppScope.read(context).skipUnlock)),
        ],
      );
}
