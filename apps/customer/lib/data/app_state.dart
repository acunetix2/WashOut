import 'package:flutter/widgets.dart';
import 'api.dart';
import 'google.dart';
import 'models.dart';
import 'picture.dart';
import 'unlock.dart';
import 'wallet.dart';

enum AuthStage { starting, offline, signedOut, locked, needsName, needsPhone, offerUnlock, signedIn }

/// Session, chosen area and "something changed" signals shared by the screens.
class AppState extends ChangeNotifier {
  AppState(this.api, {PhoneUnlock? unlock, GoogleAccounts? google, this.wallet, this.pickPicture = devicePicture}) : phoneUnlock = unlock ?? DevicePhoneUnlock(), google = google ?? DeviceGoogleAccounts() {
    api.onSignedOut = () => _set(AuthStage.signedOut);
  }
  final Api api;
  final PhoneUnlock phoneUnlock;
  final GoogleAccounts google;
  final PickPicture pickPicture;

  final Wallet? wallet;
  AuthStage stage = AuthStage.starting;
  Me? me;
  String? area;
  ({double lat, double lng})? position;

  /// Bumped after a booking, vehicle or notification changes, so open lists reload.
  final changes = ValueNotifier(0);
  void touched() => changes.value++;

  void _set(AuthStage s) {
    stage = s;
    if (s == AuthStage.signedOut) { me = null; wallet?.clear(); }
    if (s == AuthStage.signedIn) wallet?.refresh().catchError((_) {}, test: (e) => e is ApiException);
    notifyListeners();
  }

  bool unlockOn = false;

  Future<void> start() async {
    _set(AuthStage.starting);
    if (!await api.hasSession()) return _set(AuthStage.signedOut);
    unlockOn = await api.store.readUnlock() == 'on';
    if (unlockOn) return _set(AuthStage.locked);
    await _open();
  }

  Future<void> _open() async {
    try {
      await setMe(Me(await api.get('/v1/me') as Json));
    } on ApiException catch (e) {
      if (e.status != 401) _set(AuthStage.offline);
    }
  }

  /// From the lock screen. The account is only loaded after the phone says yes.
  Future<UnlockResult> unlock() async {
    final r = await phoneUnlock.check('Unlock WashOut');
    if (r == UnlockResult.ok) {
      _set(AuthStage.starting);
      await _open();
    }
    return r;
  }

  void lock() {
    if (unlockOn && stage == AuthStage.signedIn) _set(AuthStage.locked);
  }

  /// Turning it on or off both need the fingerprint, so nobody else holding the phone can change it.
  Future<UnlockResult> setUnlock(bool on) async {
    final r = await phoneUnlock.check(on ? 'Turn on fingerprint sign-in' : 'Turn off fingerprint sign-in');
    if (r == UnlockResult.ok) {
      await api.store.writeUnlock(on ? 'on' : 'off');
      unlockOn = on;
      notifyListeners();
    }
    return r;
  }

  Future<void> skipUnlock() async {
    await api.store.writeUnlock('off');
    finishOffer();
  }

  void finishOffer() => _set(AuthStage.signedIn);

  /// Every way of signing in ends here.
  Future<void> signedInWith(Json r) async {
    await api.setTokens(r);
    unlockOn = await api.store.readUnlock() == 'on';
    await setMe(Me(r['user'] as Json));
  }

  Future<void> setMe(Me value) async {
    me = value;
    if (value.fullName == null) return _set(AuthStage.needsName);
    if (value.phone == null) return _set(AuthStage.needsPhone);
    if (stage == AuthStage.signedIn) return notifyListeners();
    final ask = await api.store.readUnlock() == null && await phoneUnlock.available();
    _set(ask ? AuthStage.offerUnlock : AuthStage.signedIn);
  }

  Future<void> signOut() async {
    await api.signOut();
    try { await google.forget(); } on Exception { /* Only affects which Google account is offered next. */ }
    // A declined offer is remembered; a fingerprint is set up again by whoever signs in next.
    if (await api.store.readUnlock() == 'on') await api.store.writeUnlock(null);
    unlockOn = false;
    area = null;
    position = null;
    _set(AuthStage.signedOut);
  }

  void setPlace({String? area, ({double lat, double lng})? position}) {
    this.area = area;
    this.position = position;
    notifyListeners();
    touched();
  }

  Map<String, String> get placeQuery => {
        'area': ?area,
        if (position case final p?) ...{'lat': '${p.lat}', 'lng': '${p.lng}'},
      };
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<AppScope>()!.notifier!;
  static AppState read(BuildContext c) => c.getInheritedWidgetOfExactType<AppScope>()!.notifier!;
}
