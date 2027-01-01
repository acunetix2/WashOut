import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'auth.dart';

/// Sets the first password or changes it. It works together with the email.
class PasswordScreen extends StatefulWidget {
  const PasswordScreen({super.key});
  @override
  State<PasswordScreen> createState() => _PasswordScreenState();
}

class _PasswordScreenState extends State<PasswordScreen> {
  final _now = TextEditingController(), _next = TextEditingController();
  late final AppState _app = AppScope.read(context);
  late final bool _has = _app.me!.hasPassword;
  bool _busy = false;
  String? _nowError, _nextError, _error;
  @override
  void dispose() { _now.dispose(); _next.dispose(); super.dispose(); }

  Future<void> _save() async {
    setState(() { _error = null; _nowError = _has && _now.text.isEmpty ? 'Enter your current password.' : null; _nextError = _next.text.length < 8 ? shortPassword : null; });
    if (_nowError != null || _nextError != null) return;
    setState(() => _busy = true);
    try {
      final me = Me(await _app.api.put('/v1/me/password', {'password': _next.text, if (_has) 'current': _now.text}) as Json);
      if (!mounted) return;
      toast(context, 'Password saved.');
      Navigator.pop(context);
      _app.setMe(me);
    } on ApiException catch (e) {
      if (mounted) setState(() { _busy = false; e.code == 'WRONG_PASSWORD' && _has ? _nowError = e.message : _error = e.message; });
    }
  }

  @override
  Widget build(BuildContext context) => WashPage(
        title: _has ? 'Change password' : 'Set a password', subtitle: 'Use it with ${_app.me?.email ?? 'your email'}',
        footer: WashButton('Save password', loading: _busy, onPressed: _save),
        children: [
          InlineError(_error),
          if (_has) ...[
            LabeledField('Current password', _now, error: _nowError, secret: true, autofill: AutofillHints.password), const SizedBox(height: Space.md),
          ],
          LabeledField('New password', _next, error: _nextError, hint: '8 or more characters', secret: true, autofill: AutofillHints.newPassword),
          const SizedBox(height: Space.md),
          Text("This signs you out on your other devices.${_has ? " Forgot your current password? Log out, then choose Can't sign in." : ''}", style: T.small),
        ],
      );
}
