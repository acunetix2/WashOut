import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'auth.dart';

Future<void> _savePhone(AppState app, String phone, String code) async {
  final r = await app.api.put('/v1/me/phone', {'phone': phone, 'code': code}) as Json;
  // The number already had bookings, so the server joined both into that account.
  if (r['tokens'] case final Json t) await app.api.setTokens(t);
  await app.setMe(Me(r));
}

/// After an email sign-up. Car washes need a number they can call.
class AddPhoneScreen extends StatefulWidget {
  const AddPhoneScreen({super.key});
  @override
  State<AddPhoneScreen> createState() => _AddPhoneScreenState();
}

class _AddPhoneScreenState extends State<AddPhoneScreen> {
  final _phone = TextEditingController();
  bool _busy = false;
  String? _error;
  @override
  void dispose() { _phone.dispose(); super.dispose(); }

  Future<void> _submit() async {
    final phone = normalizePhone(_phone.text);
    setState(() { _error = phone == null ? badPhone : null; _busy = phone != null; });
    if (phone == null) return;
    final nav = Navigator.of(context), app = AppScope.read(context);
    Future<int> send() => askCode(context, '/v1/auth/otp/request', {'phone': phone});
    try {
      final wait = await send();
      nav.push(screenRoute(CodeScreen(title: 'Verify your number', target: prettyPhone(phone), wait: wait, send: send, verify: (code) => _savePhone(app, phone, code))));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true, onBack: AppScope.read(context).signOut,
        title: 'Add your phone number', subtitle: const Text('Car washes use it to reach you about a booking.'),
        children: [
          phoneField(_phone, onSubmit: _submit),
          InlineError(_error),
          WashButton('Send code', loading: _busy, onPressed: _submit),
        ],
      );
}

/// Adds or changes the phone number or email from Account details.
class ChangeContactScreen extends StatefulWidget {
  const ChangeContactScreen({super.key, required this.email});
  final bool email;
  @override
  State<ChangeContactScreen> createState() => _ChangeContactScreenState();
}

class _ChangeContactScreenState extends State<ChangeContactScreen> {
  final _value = TextEditingController();
  bool _busy = false;
  String? _error;
  @override
  void dispose() { _value.dispose(); super.dispose(); }

  Future<void> _submit() async {
    final email = widget.email, value = email ? normalizeEmail(_value.text) : normalizePhone(_value.text);
    setState(() { _error = value != null ? null : email ? badEmail : badPhone; _busy = value != null; });
    if (value == null) return;
    final nav = Navigator.of(context), app = AppScope.read(context);
    Future<int> send() => email ? askCode(context, '/v1/me/email/request', {'email': value}, auth: true) : askCode(context, '/v1/auth/otp/request', {'phone': value});
    try {
      final wait = await send();
      nav.push(screenRoute(CodeScreen(title: email ? 'Check your email' : 'Verify your number', target: email ? value : prettyPhone(value), wait: wait, send: send, verify: (code) async {
        if (email) {
          await app.setMe(Me(await app.api.put('/v1/me/email', {'email': value, 'code': code}) as Json));
        } else {
          await _savePhone(app, value, code);
        }
        if (nav.mounted) nav..pop()..pop();
      })));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => WashPage(
        title: widget.email ? 'Your email' : 'Change phone number',
        subtitle: widget.email ? 'Use it to get back in if you lose your phone number.' : 'You will sign in with the new number.',
        footer: WashButton('Send code', loading: _busy, onPressed: _submit),
        children: [
          LabeledField(widget.email ? 'Email address' : 'New phone number', _value, error: _error, caps: TextCapitalization.none, hint: widget.email ? null : '0712 345 678',
              keyboard: widget.email ? TextInputType.emailAddress : TextInputType.phone, autofill: widget.email ? AutofillHints.email : AutofillHints.telephoneNumber),
        ],
      );
}
