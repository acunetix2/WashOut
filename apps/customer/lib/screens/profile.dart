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
import '../widgets/motion.dart';
import 'contact.dart';
import 'delete_account.dart';
import 'info.dart';
import 'notifications.dart';
import 'password.dart';
import 'preview.dart';
import 'reviews.dart';
import 'summary.dart';
import 'vehicles.dart';

class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context), me = app.me;
    void open(Widget w) => Navigator.push(context, screenRoute(w));
    if (me == null) return const SizedBox();
    return WashPage(back: false, children: [
      const SizedBox(height: Space.sm),
      Row(children: [
        const ProfilePicture(), const SizedBox(width: Space.md),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Semantics(header: true, child: Text(me.fullName ?? '', style: T.title)), Text(prettyPhone(me.phone ?? ''), style: T.body), const SizedBox(height: 6),
          const Pill('Phone verified', I.checkCircle, C.successText, C.successSoft),
        ])),
      ]),
      const SizedBox(height: Space.lg),
      _Group([
        _Item(I.userOn, 'Account details', 'Name, phone, email and fingerprint', () => open(const AccountScreen())),
        _Item(I.car, 'My vehicles', 'Manage your saved vehicles', () => open(const VehiclesScreen())),
        _Item(I.cash, 'Your summary', 'Spending, washes and vehicles', () => open(const SummaryScreen())),
        _Item(I.heart, 'Favourites', 'Car washes you saved', () => open(const FavouritesScreen())),
        _Item(I.bell, 'Notifications', 'See your booking updates', () => open(const NotificationsScreen())),
      ]),
      const SizedBox(height: Space.md),
      _Group([
        _Item(I.lock, 'Password', me.email == null ? 'Add your email first' : me.hasPassword ? 'Change your password' : 'Sign in with your email too', () => open(me.email == null ? const ChangeContactScreen(email: true) : const PasswordScreen())),
        _Item(I.devices, 'Sign out other devices', 'Stay signed in only on this phone', () => _signOutOthers(context)),
      ]),
      const SizedBox(height: Space.md),
      _Group([
        _Item(I.help, 'Help and support', 'Get help or contact us', () => open(const HelpScreen())),
        _Item(I.doc, 'Privacy', 'What we store and why', () => open(const PrivacyScreen())),
        if (previewRelease2) _Item(I.mobile, 'Release 2 preview', 'Vehicle check-in design', () => open(const PreviewScreen())),
      ]),
      const SizedBox(height: Space.lg),
      WashButton('Log out', look: ButtonLook.danger, icon: I.logout, onPressed: () async {
        if (await confirm(context, 'Log out of WashOut?', 'You need a code or your password to sign in again.', 'Log out')) await app.signOut();
      }),
      const SizedBox(height: Space.lg),
      _Group([_Item(I.trash, 'Delete account', 'Close your account for good', () => open(const DeleteAccountScreen()))]),
    ]);
  }

  static Future<void> _signOutOthers(BuildContext context) async {
    final app = AppScope.read(context);
    if (!await confirm(context, 'Sign out other devices?', 'Every other phone or computer signed in to your account will need to sign in again.', 'Sign them out', keep: 'Cancel')) return;
    String said;
    try {
      final n = (await app.api.post('/v1/me/sign-out-others') as Json)['ended'] as int;
      said = n == 0 ? 'No other devices were signed in.' : n == 1 ? '1 device was signed out.' : '$n devices were signed out.';
    } on ApiException catch (e) { said = e.message; }
    if (context.mounted) toast(context, said);
  }
}

/// The customer's picture. Tapping it adds, changes or removes it.
class ProfilePicture extends StatefulWidget {
  const ProfilePicture({super.key});
  @override
  State<ProfilePicture> createState() => _ProfilePictureState();
}

class _ProfilePictureState extends State<ProfilePicture> {
  bool _busy = false;
  Future<void> _change() async {
    final app = AppScope.read(context);
    final act = await chooseFrom(context, 'Your picture', {'choose': 'Choose a photo', 'take': 'Take a photo', if (app.me?.photoUrl != null) 'remove': 'Remove picture'}, null);
    if (act == null || !mounted) return;
    setState(() => _busy = true);
    String? said;
    try {
      if (act == 'remove') {
        await app.setMe(Me(await app.api.delete('/v1/me/photo') as Json));
      } else if (await app.pickPicture(camera: act == 'take') case final png?) {
        await app.setMe(Me(await app.api.putPicture('/v1/me/photo', png) as Json));
        said = 'Picture saved.';
      }
    } on ApiException catch (e) { said = e.message; }
    // The phone refused the camera, or the file is not a picture it can open.
    on Exception { said = act == 'take' ? "WashOut couldn't use the camera. Check its permission in your phone settings." : "That photo couldn't be opened. Try another one."; }
    if (!mounted) return;
    setState(() => _busy = false);
    if (said != null) toast(context, said);
  }

  @override
  Widget build(BuildContext context) {
    final url = AppScope.of(context).me?.photoUrl;
    const none = Icon(I.userOn, size: 48, color: C.navy);
    return Semantics(button: true, label: _busy ? 'Your picture, saving' : url == null ? 'Add a picture' : 'Change your picture', excludeSemantics: true, onTap: _busy ? null : _change, child: GestureDetector(
      onTap: _busy ? null : _change,
      child: SizedBox.square(dimension: 84, child: Stack(children: [
        ClipOval(child: ColoredBox(color: const Color(0xFFC7DBFC), child: SizedBox.square(dimension: 80, child: _busy ? const Center(child: WashLoader(size: 36, label: null))
            : url == null ? none : Image.network(photoLink(url), fit: BoxFit.cover, cacheWidth: (80 * MediaQuery.devicePixelRatioOf(context)).round(), errorBuilder: (_, _, _) => none)))),
        Positioned(right: 0, bottom: 0, child: Container(width: 30, height: 30, decoration: BoxDecoration(color: C.navy, shape: BoxShape.circle, border: Border.all(color: C.background, width: 2)), child: const Icon(I.camera, size: 15, color: Colors.white))),
      ])),
    ));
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
