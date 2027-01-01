import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'auth.dart';

/// Says what will happen, then asks for a fresh code, so someone who only finds the phone open cannot do it.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});
  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _start() async {
    final app = AppScope.read(context), nav = Navigator.of(context), messenger = ScaffoldMessenger.of(context);
    setState(() { _busy = true; _error = null; });
    Future<int> send() async => (await app.api.post('/v1/me/delete/request') as Json)['resendAfterSeconds'] as int;
    try {
      final wait = await send();
      if (!mounted) return;
      nav.push(screenRoute(CodeScreen(title: 'Delete your account', target: prettyPhone(app.me?.phone ?? ''), wait: wait, send: send, action: 'Delete account', verify: (code) async {
        await app.api.post('/v1/me/delete', {'code': code});
        await app.signOut();
        messenger..hideCurrentSnackBar()..showSnackBar(const SnackBar(content: Text('Your account was deleted.')));
      })));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    Widget part(String title, List<String> lines) => Padding(padding: const EdgeInsets.only(bottom: Space.md), child: AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: T.strong), const SizedBox(height: Space.sm),
          for (final t in lines) Padding(padding: const EdgeInsets.only(bottom: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Padding(padding: const EdgeInsets.only(top: 8, right: 10), child: Container(width: 5, height: 5, decoration: const BoxDecoration(color: C.secondary, shape: BoxShape.circle))), Expanded(child: Text(t, style: T.body)),
          ])),
        ])));
    return WashPage(
      title: 'Delete account', subtitle: 'This cannot be undone',
      footer: Column(mainAxisSize: MainAxisSize.min, children: [
        InlineError(_error),
        WashButton('Send me a code', look: ButtonLook.danger, loading: _busy, onPressed: _start),
      ]),
      children: [
        part('What is removed', const ['Your name, phone number, email and picture', 'Your saved vehicles and notifications', 'Your receipts in the app']),
        part('What car washes keep', const ['Past bookings and payments, with the vehicle registration but not your name or number']),
        const Notice('If you own a car wash on WashOut, it closes too. Customers can no longer find it and your team loses access.'),
        Text('Finish or cancel your open bookings first. We then send a code to your phone to make sure it is you.', style: T.body),
      ],
    );
  }
}
