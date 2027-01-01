import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/brand.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import 'info.dart';
import 'recovery.dart';

const _lightBars = SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.light, statusBarBrightness: Brightness.dark);

class SplashScreen extends StatelessWidget {
  const SplashScreen({super.key, this.offline = false, required this.onRetry});
  final bool offline;
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => AnnotatedRegion(
        value: _lightBars,
        child: Scaffold(
          backgroundColor: C.navyDeep,
          body: Stack(fit: StackFit.expand, children: [
            Image.asset('assets/images/splash.jpg', fit: BoxFit.cover, excludeFromSemantics: true),
            const Align(alignment: Alignment(0, -.5), child: WashLogo(light: true, stacked: true, size: 48, reveal: true)),
            if (offline)
              Align(alignment: Alignment.bottomCenter, child: SafeArea(minimum: const EdgeInsets.all(Space.md),
                  child: AppCard(child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text("You're offline", style: T.title), const SizedBox(height: 4),
                    Text('Check your connection and try again.', style: T.body, textAlign: TextAlign.center), const SizedBox(height: Space.md),
                    WashButton('Try again', onPressed: onRetry),
                  ]))))
            else
              const Align(alignment: Alignment(0, .8), child: WashLoader(size: 64, water: Colors.white)),
          ]),
        ),
      );
}

/// Photo, logo and orange corners behind every sign-in step.
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, required this.subtitle, required this.children, this.back = false, this.onBack});
  final String title;
  final Widget subtitle;
  final List<Widget> children;
  final bool back;
  final VoidCallback? onBack;
  @override
  Widget build(BuildContext context) {
    final typing = MediaQuery.viewInsetsOf(context).bottom > 0;
    return AnnotatedRegion(
      value: _lightBars,
      child: Scaffold(
        backgroundColor: C.navyDeep,
        body: LayoutBuilder(builder: (context, box) => Stack(children: [
          Positioned(top: 0, left: 0, right: 0, height: MediaQuery.sizeOf(context).height * .6,
              child: Image.asset('assets/images/auth.jpg', fit: BoxFit.cover, alignment: Alignment.topCenter, excludeFromSemantics: true)),
          Positioned.fill(child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
              colors: [C.navyDeep.withValues(alpha: .1), C.navyDeep.withValues(alpha: .1), C.navyDeep.withValues(alpha: .86), C.navyDeep], stops: const [0, .3, .5, .6])))),
          SafeArea(
            child: SingleChildScrollView(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: box.maxHeight - MediaQuery.paddingOf(context).vertical),
                child: IntrinsicHeight(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Container(height: 64, padding: const EdgeInsets.symmetric(horizontal: Space.lg), child: Align(alignment: Alignment.centerLeft,
                      child: back ? RoundIcon(I.back, label: 'Back', dark: true, onTap: onBack ?? () => Navigator.maybePop(context)) : null)),
                  if (!typing) const Center(child: WashLogo(light: true, stacked: true, size: 42)),
                  const Spacer(),
                  // The photo fades out behind the form, however tall the form is, so the title is always easy to read.
                  Container(
                    padding: const EdgeInsets.fromLTRB(Space.lg, 56, Space.lg, 0),
                    decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
                        colors: [C.navyDeep.withValues(alpha: 0), C.navyDeep.withValues(alpha: .88), C.navyDeep], stops: const [0, .16, .4])),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      Semantics(header: true, child: RevealText(title, style: T.display.copyWith(color: Colors.white))),
                      const SizedBox(height: Space.sm),
                      DefaultTextStyle(style: T.body.copyWith(color: const Color(0xFFD3DAEA)), child: subtitle),
                      const SizedBox(height: Space.lg),
                      ...children,
                    ]),
                  ),
                  const SizedBox(height: 64),
                ])),
              ),
            ),
          ),
          const Positioned.fill(child: IgnorePointer(child: Swoosh(SwooshKind.authCorners))),
        ])),
      ),
    );
  }
}

class GlassField extends StatefulWidget {
  const GlassField({super.key, required this.label, required this.icon, required this.controller, this.keyboard, this.autofill, this.onSubmit, this.formatters, this.caps = TextCapitalization.none, this.secret = false});
  final String label;
  final IconData icon;
  final TextEditingController controller;
  final TextInputType? keyboard;
  final String? autofill;
  final VoidCallback? onSubmit;
  final List<TextInputFormatter>? formatters;
  final TextCapitalization caps;
  final bool secret;
  @override
  State<GlassField> createState() => _GlassFieldState();
}

class _GlassFieldState extends State<GlassField> {
  late bool _hidden = widget.secret;
  @override
  Widget build(BuildContext context) {
    OutlineInputBorder b(Color c, double w) => OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: BorderSide(color: c, width: w));
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.md),
      child: TextField(
        controller: widget.controller, keyboardType: widget.keyboard, inputFormatters: widget.formatters, textCapitalization: widget.caps,
        obscureText: _hidden, enableSuggestions: !widget.secret, autocorrect: false,
        textInputAction: widget.onSubmit == null ? TextInputAction.next : TextInputAction.done,
        autofillHints: widget.autofill == null ? null : [widget.autofill!], onSubmitted: (_) => widget.onSubmit?.call(),
        style: T.strong.copyWith(color: Colors.white, fontWeight: FontWeight.w500),
        decoration: InputDecoration(
          labelText: widget.label, labelStyle: T.body.copyWith(color: const Color(0xFFC3CBDD)), floatingLabelStyle: T.label.copyWith(color: Colors.white),
          floatingLabelBehavior: FloatingLabelBehavior.never, filled: true, fillColor: const Color(0xCC202739),
          prefixIcon: Padding(padding: const EdgeInsets.only(left: 20, right: 12), child: Icon(widget.icon, color: Colors.white, size: 22)),
          suffixIcon: !widget.secret ? null : Padding(padding: const EdgeInsets.only(right: 8), child: IconButton(
              tooltip: _hidden ? 'Show password' : 'Hide password', constraints: const BoxConstraints.tightFor(width: Sizes.touch, height: Sizes.touch),
              onPressed: () => setState(() => _hidden = !_hidden), icon: Icon(_hidden ? I.eyeOff : I.eye, color: Colors.white, size: 22))),
          contentPadding: const EdgeInsets.symmetric(vertical: 18),
          enabledBorder: b(const Color(0xFF8A93A8), 1), focusedBorder: b(C.primary, 2),
        ),
      ),
    );
  }
}

GlassField phoneField(TextEditingController c, {VoidCallback? onSubmit}) => GlassField(label: 'Phone number', icon: I.phone, controller: c, keyboard: TextInputType.phone,
    autofill: AutofillHints.telephoneNumber, formatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9+ ]')), LengthLimitingTextInputFormatter(16)], onSubmit: onSubmit);
GlassField emailField(TextEditingController c, {VoidCallback? onSubmit}) =>
    GlassField(label: 'Email address', icon: I.mail, controller: c, keyboard: TextInputType.emailAddress, autofill: AutofillHints.email, onSubmit: onSubmit);

const badPhone = 'Enter a Kenyan mobile number, like 0712 345 678.', badEmail = 'Enter a valid email address.', shortPassword = 'Use at least 8 characters for the password.';

/// A quiet text action on the dark sign-in screens. Always at least 48dp tall.
class AuthLink extends StatelessWidget {
  const AuthLink(this.text, {super.key, required this.onTap, this.lead});
  final String text;
  final String? lead;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => TextButton(
        style: TextButton.styleFrom(minimumSize: const Size(Sizes.touch, Sizes.touch), padding: const EdgeInsets.symmetric(horizontal: Space.sm)), onPressed: onTap,
        child: Text.rich(TextSpan(text: lead == null ? null : '$lead ', children: [TextSpan(text: text, style: const TextStyle(color: C.primary, fontWeight: FontWeight.w600))]),
            textAlign: TextAlign.center, style: T.label.copyWith(color: const Color(0xFFD3DAEA))));
}

/// Sends the request that delivers a code and returns how long to wait before another.
typedef SendCode = Future<int> Function();
Future<int> askCode(BuildContext context, String path, Json body, {bool auth = false}) async =>
    (await AppScope.read(context).api.post(path, body, auth) as Json)['resendAfterSeconds'] as int;

/// One field takes a phone number or an email, so there is nothing to choose first. A password is asked only for email.
/// Order of importance: the form and its button, then Google, then switching to the other screen.
class SignInScreen extends StatefulWidget {
  const SignInScreen({super.key, this.create = false, this.start = ''});
  final bool create;
  final String start;
  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  final _name = TextEditingController(), _password = TextEditingController();
  late final _contact = TextEditingController(text: widget.start);
  bool _busy = false, _googleBusy = false, _accepted = false;
  String? _error;
  late bool _byEmail = widget.start.contains('@');

  @override
  void initState() {
    super.initState();
    _contact.addListener(() {
      final email = _contact.text.contains('@');
      if (email != _byEmail) setState(() { _byEmail = email; _error = null; });
    });
  }

  @override
  void dispose() { for (final c in [_name, _contact, _password]) { c.dispose(); } super.dispose(); }

  String? _problem() {
    final create = widget.create, contact = _contact.text.trim();
    if (create && _name.text.trim().length < 2) return 'Enter your name.';
    if (contact.isEmpty || (!_byEmail && contact.contains(RegExp('[A-Za-z]')))) return 'Enter your phone number or email.';
    if (!_byEmail && normalizePhone(contact) == null) return badPhone;
    if (_byEmail && normalizeEmail(contact) == null) return badEmail;
    if (_byEmail && create && _password.text.length < 8) return shortPassword;
    if (_byEmail && _password.text.isEmpty) return 'Enter your password.';
    if (create && !_accepted) return 'Accept the privacy notice to continue.';
    return null;
  }

  Future<void> _submit() async {
    if (_busy || _googleBusy) return;
    final problem = _problem();
    setState(() { _error = problem; _busy = problem == null; });
    if (problem != null) return;
    final create = widget.create, name = _name.text.trim(), password = _password.text;
    final nav = Navigator.of(context), app = AppScope.read(context);
    try {
      if (_byEmail) {
        final email = normalizeEmail(_contact.text)!;
        if (!create) return await app.signedInWith(await app.api.post('/v1/auth/email/sign-in', {'email': email, 'password': password}, false) as Json);
        Future<int> send() => askCode(context, '/v1/auth/email/sign-up', {'email': email});
        final wait = await send();
        nav.push(screenRoute(CodeScreen(title: 'Check your email', target: email, wait: wait, send: send, verify: (code) async => app.signedInWith(await app.api.post(
            '/v1/auth/email/sign-up/verify', {'email': email, 'code': code, 'fullName': name, 'password': password, 'acceptPrivacy': true}, false) as Json))));
      } else {
        final phone = normalizePhone(_contact.text)!;
        Future<int> send() => askCode(context, '/v1/auth/otp/request', {'phone': phone});
        final wait = await send();
        nav.push(screenRoute(CodeScreen(title: 'Verify your number', target: prettyPhone(phone), wait: wait, send: send, verify: (code) async {
          final r = await app.api.post('/v1/auth/otp/verify', {'phone': phone, 'code': code}, false) as Json;
          await app.api.setTokens(r);
          if (create && (r['user'] as Json)['fullName'] == null) {
            try {
              r['user'] = await app.api.put('/v1/me', {'fullName': name, 'acceptPrivacy': true});
              return await app.setMe(Me(r['user'] as Json));
            } on ApiException {
              // Signed in already; the next screen asks for the name again.
            }
          }
          await app.signedInWith(r);
        })));
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  /// New Google customers confirm their name and the privacy notice on the next screen.
  Future<void> _google() async {
    if (_busy || _googleBusy) return;
    final app = AppScope.read(context);
    setState(() { _googleBusy = true; _error = null; });
    try {
      final token = await app.google.idToken();
      if (token != null) await app.signedInWith(await app.api.post('/v1/auth/google', {'idToken': token}, false) as Json);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _googleBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final create = widget.create, google = AppScope.read(context).google.ready;
    void open(Widget w) => Navigator.push(context, screenRoute(w));
    void openCreate() => open(SignInScreen(create: true, start: _contact.text));
    return AuthScaffold(
      back: create,
      title: create ? 'Create account' : 'Welcome back',
      subtitle: Text(create ? 'Join WashOut for easier car care.' : 'Sign in to continue'),
      children: [
        if (create) GlassField(label: 'Full name', icon: I.userOn, controller: _name, caps: TextCapitalization.words, autofill: AutofillHints.name),
        GlassField(label: 'Phone number or email', icon: _byEmail ? I.mail : I.phone, controller: _contact, keyboard: TextInputType.emailAddress,
            autofill: AutofillHints.username, onSubmit: _byEmail ? null : _submit),
        if (_byEmail) EnterUp(child: GlassField(label: create ? 'Password (8 or more characters)' : 'Password', icon: I.lock, controller: _password, secret: true,
            autofill: create ? AutofillHints.newPassword : AutofillHints.password, onSubmit: _submit)),
        if (create) PrivacyCheck(value: _accepted, onChanged: (v) => setState(() => _accepted = v))
        else Transform.translate(offset: const Offset(0, -Space.sm), child: Align(alignment: Alignment.centerRight, child: _byEmail
            ? AuthLink('Forgot password?', onTap: () => open(RecoveryEmailScreen(password: true, email: _contact.text)))
            : AuthLink("Can't sign in?", onTap: () => open(const RecoveryScreen())))),
        InlineError(_error),
        WashButton(create ? 'Create account' : 'Sign in', onPressed: _submit, loading: _busy),
        if (google) ...[
          Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Row(children: [
            const Expanded(child: Divider(color: Colors.white30)),
            Padding(padding: const EdgeInsets.symmetric(horizontal: Space.md), child: Text('OR', style: T.label.copyWith(color: const Color(0xFFD3DAEA)))),
            const Expanded(child: Divider(color: Colors.white30)),
          ])),
          WashButton('Continue with Google', look: ButtonLook.outlineLight, loading: _googleBusy, onPressed: _google,
              leading: SvgPicture.asset('assets/brand/google.svg', width: 22, height: 22, excludeFromSemantics: true)),
        ],
        Padding(padding: const EdgeInsets.only(top: Space.sm), child: Center(child: create
            ? AuthLink('Sign in', lead: 'Already have an account?', onTap: () => Navigator.maybePop(context))
            : AuthLink('Create account', lead: 'New to WashOut?', onTap: openCreate))),
      ],
    );
  }
}

class PrivacyCheck extends StatelessWidget {
  const PrivacyCheck({super.key, required this.value, required this.onChanged});
  final bool value;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: Space.md),
        child: Row(children: [
          SizedBox.square(dimension: Sizes.touch, child: Checkbox(value: value, onChanged: (v) => onChanged(v!), semanticLabel: 'I accept the privacy notice',
              activeColor: C.primary, checkColor: C.onPrimary, side: const BorderSide(color: Colors.white, width: 1.6))),
          Expanded(child: Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('I accept the ', style: T.label.copyWith(color: Colors.white)),
            InkWell(onTap: () => Navigator.push(context, screenRoute(const PrivacyScreen())),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 14),
                    child: Text('privacy notice', style: T.label.copyWith(color: C.primary, decoration: TextDecoration.underline, decorationColor: C.primary)))),
          ])),
        ]),
      );
}

/// Six boxes over one real field, so paste, autofill and screen readers work.
class CodeBoxes extends StatefulWidget {
  const CodeBoxes({super.key, required this.controller, required this.focus, required this.onFull});
  final TextEditingController controller;
  final FocusNode focus;
  final VoidCallback onFull;
  @override
  State<CodeBoxes> createState() => _CodeBoxesState();
}

class _CodeBoxesState extends State<CodeBoxes> {
  void _changed() => setState(() {});
  @override
  void initState() { super.initState(); widget.controller.addListener(_changed); widget.focus.addListener(_changed); }
  @override
  void dispose() { widget.controller.removeListener(_changed); widget.focus.removeListener(_changed); super.dispose(); }
  @override
  Widget build(BuildContext context) {
    final code = widget.controller.text;
    return SizedBox(height: 56, child: Stack(children: [
      ExcludeSemantics(child: Row(children: [
        for (var i = 0; i < 6; i++) ...[
          if (i > 0) const SizedBox(width: Space.sm),
          Expanded(child: AnimatedContainer(
            duration: motion(context, Motion.press), alignment: Alignment.center,
            decoration: BoxDecoration(color: const Color(0xCC202739), borderRadius: BorderRadius.circular(Radii.field),
                border: widget.focus.hasFocus && i == code.length.clamp(0, 5) ? Border.all(color: C.primary, width: 2) : Border.all(color: const Color(0xFF8A93A8))),
            child: Text(i < code.length ? code[i] : '', textScaler: TextScaler.noScaling, style: T.title.copyWith(color: Colors.white)),
          )),
        ],
      ])),
      Positioned.fill(child: Semantics(label: '6-digit code', child: TextField(
        controller: widget.controller, focusNode: widget.focus, autofocus: true, keyboardType: TextInputType.number, showCursor: false,
        enableInteractiveSelection: false, autofillHints: const [AutofillHints.oneTimeCode],
        inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
        style: const TextStyle(color: Colors.transparent, fontSize: 1), decoration: const InputDecoration(border: InputBorder.none),
        onChanged: (v) { if (v.length == 6) widget.onFull(); },
      ))),
    ]));
  }
}

class ResendLine extends StatefulWidget {
  const ResendLine({super.key, required this.wait, required this.send, required this.onError});
  final int wait;
  final SendCode send;
  final ValueChanged<String?> onError;
  @override
  State<ResendLine> createState() => _ResendLineState();
}

class _ResendLineState extends State<ResendLine> {
  late DateTime _at = DateTime.now().add(Duration(seconds: widget.wait));
  late final Timer _tick;
  @override
  void initState() { super.initState(); _tick = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {})); }
  @override
  void dispose() { _tick.cancel(); super.dispose(); }
  Future<void> _resend() async {
    widget.onError(null);
    try {
      final wait = await widget.send();
      if (!mounted) return;
      setState(() => _at = DateTime.now().add(Duration(seconds: wait)));
      toast(context, 'New code sent.');
    } on ApiException catch (e) {
      if (mounted) widget.onError(e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final left = _at.difference(DateTime.now()).inSeconds + 1;
    return ConstrainedBox(constraints: const BoxConstraints(minHeight: 56), child: Center(child: left > 0
        ? Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            const Icon(I.clock, color: Colors.white, size: 20), const SizedBox(width: Space.sm),
            Flexible(child: Text.rich(TextSpan(text: 'Resend code in ', children: [TextSpan(text: '0:${left.clamp(0, 59).toString().padLeft(2, '0')}',
                style: const TextStyle(color: C.primary, fontWeight: FontWeight.w700))]), style: T.label.copyWith(color: Colors.white))),
          ])
        : TextButton(onPressed: _resend, child: Text('Resend code', style: T.strong.copyWith(color: C.primary)))));
  }
}

/// One code screen for phone and email, used by sign-in, recovery and account changes.
class CodeScreen extends StatefulWidget {
  const CodeScreen({super.key, required this.title, required this.target, required this.wait, required this.send, required this.verify, this.action});

  /// Wording for a step that cannot be undone. It then waits for the button instead of going ahead at the sixth digit.
  final String? action;
  final String title, target;
  final int wait;
  final SendCode send;
  final Future<void> Function(String code) verify;
  @override
  State<CodeScreen> createState() => _CodeScreenState();
}

class _CodeScreenState extends State<CodeScreen> {
  final _code = TextEditingController(), _focus = FocusNode();
  bool _busy = false;
  String? _error;
  @override
  void initState() { super.initState(); _code.addListener(() => setState(() {})); }
  @override
  void dispose() { _code.dispose(); _focus.dispose(); super.dispose(); }

  Future<void> _verify() async {
    if (_busy || _code.text.length != 6) return;
    setState(() { _busy = true; _error = null; });
    try {
      await widget.verify(_code.text);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() { _error = e.message; _busy = false; if (!e.offline) _code.clear(); });
      _focus.requestFocus();
    }
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true,
        title: widget.title,
        subtitle: Text.rich(TextSpan(text: 'Enter the 6-digit code sent to\n', children: [
          TextSpan(text: widget.target, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
        ])),
        children: [
          CodeBoxes(controller: _code, focus: _focus, onFull: widget.action == null ? _verify : _focus.unfocus),
          ResendLine(wait: widget.wait, send: widget.send, onError: (e) => setState(() => _error = e)),
          InlineError(_error),
          WashButton(widget.action ?? 'Verify code', onDark: true, loading: _busy, onPressed: _code.text.length == 6 ? _verify : null),
        ],
      );
}

class YourNameScreen extends StatefulWidget {
  const YourNameScreen({super.key});
  @override
  State<YourNameScreen> createState() => _YourNameScreenState();
}

class _YourNameScreenState extends State<YourNameScreen> {
  late final _name = TextEditingController(text: AppScope.read(context).me?.suggestedName);
  bool _busy = false, _accepted = false;
  String? _error;
  @override
  void dispose() { _name.dispose(); super.dispose(); }

  Future<void> _save() async {
    final app = AppScope.read(context);
    final problem = _name.text.trim().length < 2 ? 'Enter your name.' : !_accepted ? 'Accept the privacy notice to continue.' : null;
    setState(() { _error = problem; _busy = problem == null; });
    if (problem != null) return;
    try {
      await app.setMe(Me(await app.api.put('/v1/me', {'fullName': _name.text.trim(), 'acceptPrivacy': true}) as Json));
    } on ApiException catch (e) {
      if (mounted) setState(() { _error = e.message; _busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        back: true, onBack: AppScope.read(context).signOut,
        title: "What's your name?",
        subtitle: const Text('The car wash sees this on your booking.'),
        children: [
          GlassField(label: 'Full name', icon: I.userOn, controller: _name, caps: TextCapitalization.words, autofill: AutofillHints.name, onSubmit: _save),
          PrivacyCheck(value: _accepted, onChanged: (v) => setState(() => _accepted = v)),
          InlineError(_error),
          WashButton('Save name', onPressed: _save, loading: _busy),
        ],
      );
}
