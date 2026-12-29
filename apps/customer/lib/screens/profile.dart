import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../data/unlock.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import 'contact.dart';
import 'info.dart';
import 'notifications.dart';
import 'preview.dart';
import 'vehicles.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context), me = app.me;
    void open(Widget w) => Navigator.push(context, screenRoute(w));
    if (me == null) return const SizedBox();
    return WashPage(back: false, bottomSpace: 120, children: [
      const SizedBox(height: Space.sm),
      Row(children: [
        const CircleAvatar(radius: 40, backgroundColor: Color(0xFFC7DBFC), child: Icon(I.userOn, size: 48, color: C.navy)), const SizedBox(width: Space.md),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Semantics(header: true, child: Text(me.fullName ?? '', style: T.title)), Text(prettyPhone(me.phone ?? ''), style: T.body), const SizedBox(height: 6),
          const Pill('Phone verified', I.checkCircle, C.successText, C.successSoft),
        ])),
      ]),
      const SizedBox(height: Space.lg),
      _Group([
        _Item(I.userOn, 'Account details', 'Name, phone, email and fingerprint', () => open(const AccountScreen())),
        _Item(I.car, 'My vehicles', 'Manage your saved vehicles', () => open(const VehiclesScreen())),
        _Item(I.bell, 'Notifications', 'See your booking updates', () => open(const NotificationsScreen())),
      ]),
      const SizedBox(height: Space.md),
      _Group([
        _Item(I.help, 'Help and support', 'Get help or contact us', () => open(const HelpScreen())),
        _Item(I.doc, 'Privacy', 'What we store and why', () => open(const PrivacyScreen())),
        if (previewRelease2) _Item(I.mobile, 'Release 2 preview', 'Payment and check-in designs', () => open(const PreviewScreen())),
      ]),
      const SizedBox(height: Space.lg),
      WashButton('Log out', look: ButtonLook.danger, icon: I.logout, onPressed: () async {
        if (await confirm(context, 'Log out of WashOut?', 'You need a code or your password to sign in again.', 'Log out')) await app.signOut();
      }),
    ]);
  }
}

class _Group extends StatelessWidget {
  const _Group(this.items);
  final List<Widget> items;
  @override
  Widget build(BuildContext context) => AppCard(padding: EdgeInsets.zero, child: Column(children: [
        for (final (i, w) in items.indexed) ...[if (i > 0) const Divider(height: 1, indent: Space.md, endIndent: Space.md, color: C.border), w],
      ]));
}

class _Item extends StatelessWidget {
  const _Item(this.icon, this.title, this.subtitle, this.onTap, {this.action});
  final String? action;
  final IconData icon;
  final String title, subtitle;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 4), leading: Icon(icon, size: 26, color: C.heading), title: Text(title, style: T.strong),
        subtitle: Text(subtitle, style: T.small), trailing: onTap == null ? null : action != null ? Text(action!, style: T.label.copyWith(fontWeight: FontWeight.w700, decoration: TextDecoration.underline)) : const Icon(I.right, size: 20, color: C.heading), onTap: onTap);
}

class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  late final AppState _app = AppScope.read(context);
  late final _name = TextEditingController(text: _app.me?.fullName);
  bool _busy = false;
  String? _error;
  late final Future<bool> _canUnlock = _app.phoneUnlock.available();
  Future<void> _setUnlock(bool on) async {
    final r = await _app.setUnlock(on);
    if (mounted && r == UnlockResult.unavailable) toast(context, 'Fingerprint is not working on this phone.');
  }

  @override
  void dispose() { _name.dispose(); super.dispose(); }
  Future<void> _save() async {
    if (_name.text.trim().length < 2) return setState(() => _error = 'Enter your name.');
    setState(() { _busy = true; _error = null; });
    try {
      final me = Me(await _app.api.put('/v1/me', {'fullName': _name.text.trim()}) as Json);
      if (!mounted) return;
      toast(context, 'Name saved.');
      Navigator.pop(context);
      _app.setMe(me);
    } on ApiException catch (e) {
      if (mounted) setState(() { _busy = false; _error = e.message; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context), me = app.me;
    void open(Widget w) => Navigator.push(context, screenRoute(w));
    return WashPage(
      title: 'Account details', footer: WashButton('Save name', loading: _busy, onPressed: _save),
      children: [
        LabeledField('Full name', _name, error: _error, maxLength: 80, autofill: AutofillHints.name), const SizedBox(height: Space.lg),
        const SectionTitle('How you sign in'),
        _Group([
          _Item(I.phone, 'Phone', prettyPhone(me?.phone ?? ''), () => open(const ChangeContactScreen(email: false)), action: 'Change'),
          _Item(I.mail, 'Email', me?.email ?? 'Add one so you can recover your account', () => open(const ChangeContactScreen(email: true)), action: me?.email == null ? 'Add' : 'Change'),
          FutureBuilder(future: _canUnlock, builder: (context, can) => can.data != true && !app.unlockOn ? const _Item(I.fingerprint, 'Fingerprint', 'Not set up on this phone', null)
              : SwitchListTile(contentPadding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 4), secondary: const Icon(I.fingerprint, size: 26, color: C.heading),
                  title: Text('Fingerprint', style: T.strong), subtitle: Text('Open WashOut without a code', style: T.small),
                  activeThumbColor: Colors.white, activeTrackColor: C.navy, value: app.unlockOn, onChanged: _setUnlock)),
        ]),
      ],
    );
  }
}
