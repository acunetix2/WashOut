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

/// Starts from the problem the customer has, not from the method.
class RecoveryScreen extends StatelessWidget {
  const RecoveryScreen({super.key});
  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true, title: 'Recover your account', subtitle: const Text("What's the problem?"),
        children: [
          for (final (password, icon, title, note) in [
            (false, I.mobile, 'I lost my phone number', 'Sign in with your email, then change your number'),
            (true, I.lock, 'I forgot my password', 'Get a code by email and set a new one'),
          ]) Padding(padding: const EdgeInsets.only(bottom: 12), child: Material(
            color: const Color(0xCC202739), clipBehavior: Clip.antiAlias,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.card), side: const BorderSide(color: Color(0xFF8A93A8))),
            child: InkWell(onTap: () => Navigator.push(context, screenRoute(RecoveryEmailScreen(password: password))), child: Padding(padding: const EdgeInsets.all(Space.md), child: Row(children: [
              Icon(icon, size: 28, color: Colors.white), const SizedBox(width: Space.md),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: T.strong.copyWith(color: Colors.white)), const SizedBox(height: 2), Text(note, style: T.small.copyWith(color: const Color(0xFFD3DAEA)))])),
              const Icon(I.right, size: 20, color: Colors.white),
            ]))),
          )),
          const SizedBox(height: Space.sm),
          Text('Both need an email saved on your account. If you never added one, you can only sign in with your phone number.', style: T.small.copyWith(color: const Color(0xFFD3DAEA))),
        ],
      );
}

class RecoveryEmailScreen extends StatefulWidget {
  const RecoveryEmailScreen({super.key, required this.password, this.email = ''});
  final bool password;
  final String email;
  @override
  State<RecoveryEmailScreen> createState() => _RecoveryEmailScreenState();
}

class _RecoveryEmailScreenState extends State<RecoveryEmailScreen> {
  late final _email = TextEditingController(text: widget.email);
  bool _busy = false;
  String? _error;
  @override
  void dispose() { _email.dispose(); super.dispose(); }

  Future<void> _submit() async {
    final email = normalizeEmail(_email.text);
    setState(() { _error = email == null ? badEmail : null; _busy = email != null; });
    if (email == null) return;
    final nav = Navigator.of(context), app = AppScope.read(context);
    Future<int> send() => askCode(context, '/v1/auth/recovery/request', {'email': email, 'purpose': widget.password ? 'password' : 'sign-in'});
    try {
      final wait = await send();
      nav.push(screenRoute(widget.password
          ? NewPasswordScreen(email: email, wait: wait, send: send)
          : CodeScreen(title: 'Check your email', target: email, wait: wait, send: send, verify: (code) async =>
              app.signedInWith(await app.api.post('/v1/auth/recovery/sign-in', {'email': email, 'code': code}, false) as Json))));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true,
        title: widget.password ? 'Forgot your password?' : 'Sign in with email',
        subtitle: Text(widget.password ? "Enter your account email. We'll send a code to set a new password."
            : "Enter your account email. After signing in, change your number in Account details."),
        children: [
          emailField(_email, onSubmit: _submit),
          InlineError(_error),
          WashButton('Send code', loading: _busy, onPressed: _submit),
        ],
      );
}

class NewPasswordScreen extends StatefulWidget {
  const NewPasswordScreen({super.key, required this.email, required this.wait, required this.send});
  final String email;
  final int wait;
  final SendCode send;
  @override
  State<NewPasswordScreen> createState() => _NewPasswordScreenState();
}

class _NewPasswordScreenState extends State<NewPasswordScreen> {
  final _code = TextEditingController(), _password = TextEditingController(), _focus = FocusNode();
  bool _busy = false;
  String? _error;
  @override
  void dispose() { _code.dispose(); _password.dispose(); _focus.dispose(); super.dispose(); }

  Future<void> _save() async {
    final problem = _code.text.length != 6 ? 'Enter the 6-digit code.' : _password.text.length < 8 ? shortPassword : null;
    setState(() { _error = problem; _busy = problem == null; });
    if (problem != null) return;
    final app = AppScope.read(context);
    try {
      await app.signedInWith(await app.api.post('/v1/auth/recovery/password', {'email': widget.email, 'code': _code.text, 'password': _password.text}, false) as Json);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() { _error = e.message; _busy = false; if (e.code == 'WRONG_CODE') _code.clear(); });
    }
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true, title: 'Set a new password',
        subtitle: Text.rich(TextSpan(text: 'Enter the 6-digit code sent to\n', children: [
          TextSpan(text: widget.email, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600))])),
        children: [
          CodeBoxes(controller: _code, focus: _focus, onFull: () => FocusScope.of(context).nextFocus()),
          ResendLine(wait: widget.wait, send: widget.send, onError: (e) => setState(() => _error = e)),
          GlassField(label: 'New password (8 or more characters)', icon: I.lock, controller: _password, secret: true, autofill: AutofillHints.newPassword, onSubmit: _save),
          InlineError(_error),
          WashButton('Save password', loading: _busy, onPressed: _save),
          const SizedBox(height: Space.sm),
          Text('This signs you out on your other phones.', textAlign: TextAlign.center, style: T.small.copyWith(color: const Color(0xFFD3DAEA))),
        ],
      );
}
