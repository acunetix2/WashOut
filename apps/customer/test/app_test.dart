import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:washout/data/api.dart';
import 'package:washout/data/app_state.dart';
import 'package:washout/data/format.dart';
import 'package:washout/data/google.dart';
import 'package:washout/data/holidays.dart';
import 'package:washout/data/models.dart';
import 'package:washout/data/picture.dart';
import 'package:washout/data/unlock.dart';
import 'package:washout/data/wallet.dart';
import 'package:washout/main.dart';
import 'package:washout/screens/reviews.dart';
import 'package:washout/screens/providers.dart';
import 'package:washout/screens/auth.dart';
import 'package:washout/screens/booking_options.dart';
import 'package:washout/screens/bookings.dart';
import 'package:washout/screens/card.dart';
import 'package:washout/screens/contact.dart';
import 'package:washout/screens/delete_account.dart';
import 'package:washout/screens/notifications.dart';
import 'package:washout/screens/password.dart';
import 'package:washout/screens/profile.dart';
import 'package:washout/screens/provider_detail.dart';
import 'package:washout/screens/recovery.dart';
import 'package:washout/screens/shell.dart';
import 'package:washout/screens/summary.dart';
import 'package:washout/screens/unlock.dart';
import 'package:washout/screens/wallet.dart';
import 'package:washout/theme/theme.dart';
import 'package:washout/widgets/buttons.dart';
import 'package:washout/widgets/celebration.dart';
import 'package:washout/widgets/common.dart';
import 'package:washout/widgets/motion.dart';
import 'package:washout/widgets/photos.dart';
import 'package:washout/widgets/wallet_card.dart';

class MemoryStore implements TokenStore {
  MemoryStore([this.token]);
  String? token;
  @override
  Future<String?> read() async => token;
  @override
  Future<void> write(String? t) async => token = t;
  String? choice;
  @override
  Future<String?> readUnlock() async => choice;
  @override
  Future<void> writeUnlock(String? c) async => choice = c;
  String? asked;
  @override
  Future<String?> readAsked() async => asked;
  @override
  Future<void> writeAsked(String id) async => asked = id;
}

class FakeUnlock implements PhoneUnlock {
  FakeUnlock({this.has = false, this.result = UnlockResult.ok});
  bool has;
  UnlockResult result;
  @override
  Future<bool> available() async => has;
  @override
  Future<UnlockResult> check(String reason) async => result;
}

class FakeGoogle implements GoogleAccounts {
  FakeGoogle(this.token);
  String? token;
  @override
  bool get ready => true;
  @override
  Future<String?> idToken() async => token;
  @override
  Future<void> forget() async {}
}

Json booking(String status, {List<String> path = const [], bool change = false}) => {
      'id': 'b1', 'reference': 'WO-123456', 'status': status, 'startsAt': '2027-01-04T05:00:00.000Z', 'endsAt': '2027-01-04T05:30:00.000Z', 'totalKes': 350,
      'registration': 'KDL 123A', 'vehicleLabel': 'Toyota Corolla', 'cancelReason': null, 'providerId': 'p1', 'providerName': 'Test Wash', 'providerPhone': '+254700000009',
      'area': 'Kilimani', 'address': 'Road', 'lat': -1.2, 'lng': 36.7, 'photoUrl': null, 'canCancel': change, 'canReschedule': change,
      'services': [{'name': 'Exterior wash', 'kind': 'exterior', 'priceKes': 350}],
      'events': [for (final s in path) {'type': 'status', 'status': s, 'at': '2027-01-04T05:00:00.000Z'}],
    };
final provider = {
  'id': 'p1', 'name': 'Test Wash', 'area': 'Kilimani', 'address': 'Road', 'phone': '+254700000009', 'description': 'About', 'photoUrl': '/media/x.jpg', 'lat': -1.2, 'lng': 36.7,
  'distanceKm': null, 'openNow': true, 'todayHours': {'opens': '08:00', 'closes': '20:00'}, 'verifiedAt': null, 'fromPriceKes': 350, 'kinds': ['exterior'], 'bookingWindowDays': 14,
  'confirmationMode': 'instant', 'cancelCutoffMinutes': 60, 'rescheduleCutoffMinutes': null,
  'services': [{'id': 's1', 'kind': 'exterior', 'name': 'Exterior wash', 'inclusions': 'Foam', 'durationMinutes': 30, 'prices': [{'categoryId': 'c1', 'priceKes': 350}]}],
};
final vehicle = {'id': 'v1', 'registration': 'KDL 123A', 'make': 'Toyota', 'model': 'Corolla', 'notes': null, 'categoryId': 'c1', 'categoryName': 'Saloon', 'isPrimary': true};

typedef Handler = Object? Function(http.Request);
http.Response reply(Object? body, [int status = 200]) => http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'});

AppState stateWith(Map<String, Handler> routes, {String? token = 'refresh', MemoryStore? store, FakeUnlock? unlock, FakeGoogle? google, Wallet? wallet, PickPicture? pick}) => AppState(wallet: wallet, pickPicture: pick ?? ({required camera}) async => null, unlock: unlock ?? FakeUnlock(), google: google, Api(
      base: 'http://test', store: store ?? MemoryStore(token),
      client: MockClient((r) async {
        final h = routes['${r.method} ${r.url.path}'];
        if (h != null) { final v = h(r); return v is http.Response ? v : reply(v); }
        if (r.url.path == '/v1/auth/refresh') return reply({'accessToken': 'a', 'refreshToken': 'r'});
        if (r.url.path == '/v1/me') return reply({'phone': '+254712345678', 'fullName': 'Asha'});
        if (r.url.path == '/v1/notifications') return reply({'items': [], 'unread': 0});
        return reply({'items': []});
      }),
    ));
Widget host(AppState s, Widget w, {double scale = 1}) => AppScope(state: s, child: MaterialApp(theme: buildTheme(), home: w,
    builder: (c, child) => MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale), disableAnimations: true), child: child!)));
void phone(WidgetTester t, [Size size = const Size(360, 760)]) {
  t.view.physicalSize = size * 2; t.view.devicePixelRatio = 2;
  addTearDown(t.view.reset);
}

void main() {
  setUp(() => holidayClock = () => DateTime.utc(2027, 2, 2));
  test('formats use KES, Kenyan phones and Nairobi time', () {
    expect(kes(1500), 'KES 1,500');
    expect(normalizePhone('0712 345 678'), '+254712345678');
    expect(normalizePhone('0812345678'), null);
    expect(prettyPhone('+254712345678'), '+254 712 345 678');
    expect(timeOf(DateTime.parse('2027-01-04T21:30:00Z')), '12:30 AM');
    expect(shortDate(DateTime.parse('2027-01-04T21:30:00Z')), '5 Jan 2027');
  });
  test('calls made together share one token refresh', () async {
    var refreshes = 0;
    final s = stateWith({'POST /v1/auth/refresh': (_) { refreshes++; return {'accessToken': 'a$refreshes', 'refreshToken': 'r$refreshes'}; }});
    await Future.wait([s.api.get('/v1/vehicles'), s.api.get('/v1/bookings'), s.api.get('/v1/me')]);
    expect(refreshes, 1);
  });
  test('a dropped connection is retried once for reads, never for writes', () async {
    var reads = 0, writes = 0;
    final s = stateWith({
      'GET /v1/vehicles': (_) => ++reads == 1 ? throw http.ClientException('closed') : {'items': []},
      'POST /v1/vehicles': (_) { writes++; throw http.ClientException('closed'); },
    });
    expect(await s.api.get('/v1/vehicles'), {'items': []});
    await expectLater(s.api.post('/v1/vehicles', {}), throwsA(isA<ApiException>()));
    expect((reads, writes), (2, 1));
  });
  testWidgets('sign in checks the phone number before asking the server', (t) async {
    phone(t);
    var asked = 0;
    final s = stateWith({'POST /v1/auth/otp/request': (_) { asked++; return {'resendAfterSeconds': 60}; }}, token: null);
    await t.pumpWidget(WashOutApp(state: s)); await t.pump(); await t.pump(const Duration(milliseconds: 400));
    await t.enterText(find.byType(TextField), '12345'); await t.tap(find.text('Sign in')); await t.pump();
    expect(find.textContaining('Enter a Kenyan mobile number'), findsOneWidget);
    expect(asked, 0);
    await t.enterText(find.byType(TextField), '0712345678'); await t.tap(find.text('Sign in')); await t.pump(); await t.pump(const Duration(milliseconds: 400));
    expect(asked, 1);
    expect(find.textContaining('+254 712 345 678', findRichText: true), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('starting offline offers a retry and does not sign out', (t) async {
    phone(t);
    final s = stateWith({'POST /v1/auth/refresh': (_) => throw const SocketException('x')});
    await t.pumpWidget(WashOutApp(state: s)); await t.pump(); await t.pump(const Duration(milliseconds: 400));
    expect(find.text("You're offline"), findsOneWidget);
    expect(await s.api.hasSession(), true);
  });
  testWidgets('home shows empty, then error and offline states', (t) async {
    phone(t);
    Object mode = {'items': []};
    final s = stateWith({'GET /v1/providers': (_) => mode is Exception ? throw mode : mode});
    await t.pumpWidget(WashOutApp(state: s)); await t.pumpAndSettle();
    expect(find.text('No car washes here yet'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    mode = reply({'error': {'code': 'SERVER_ERROR', 'message': 'Something went wrong.'}}, 500);
    await t.pumpWidget(WashOutApp(state: stateWith({'GET /v1/providers': (_) => mode}))); await t.pumpAndSettle();
    expect(find.text("Couldn't load this"), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await t.pumpWidget(WashOutApp(state: stateWith({'GET /v1/providers': (_) => throw const SocketException('x')}))); await t.pumpAndSettle();
    expect(find.text("You're offline"), findsOneWidget);
  });
  testWidgets('Book wash unlocks only with a service and time, and a lost slot sends the customer back', (t) async {
    phone(t);
    final keys = <String>[];
    var attempts = 0;
    final s = stateWith({
      'GET /v1/providers/p1': (_) => provider, 'GET /v1/vehicles': (_) => {'items': [vehicle]},
      'GET /v1/providers/p1/slots': (_) => {'slots': [{'startsAt': '2027-01-04T05:00:00.000Z', 'available': true}, {'startsAt': '2027-01-04T05:30:00.000Z', 'available': false}]},
      'POST /v1/bookings': (r) {
        keys.add((jsonDecode(r.body) as Json)['requestKey'] as String);
        if (++attempts == 1) throw const SocketException('dropped');
        return reply({'error': {'code': 'SLOT_UNAVAILABLE', 'message': 'That time was just taken. Please choose another.'}}, 409);
      },
    });
    await t.pumpWidget(host(s, const ProviderScreen(id: 'p1'))); await t.pumpAndSettle();
    WashButton button() => t.widget(find.widgetWithText(WashButton, 'Book wash'));
    expect(button().onPressed, null);
    await t.ensureVisible(find.text('Exterior wash')); await t.pumpAndSettle();
    await t.tap(find.text('Exterior wash')); await t.pumpAndSettle();
    expect(button().onPressed, null);
    await t.scrollUntilVisible(find.text('8:00 AM'), 100, scrollable: find.byType(Scrollable).first); await t.pumpAndSettle();
    await t.tap(find.text('8:30 AM'), warnIfMissed: false); await t.pumpAndSettle();
    expect(button().onPressed, null, reason: 'full times cannot be chosen');
    await t.tap(find.text('8:00 AM')); await t.pumpAndSettle();
    await t.tap(find.text('Book wash')); await t.pumpAndSettle();
    expect(find.text('Review booking'), findsOneWidget);
    Future<void> swipe(double dx) async { await t.drag(find.byIcon(I.forward), Offset(dx, 0)); await t.pumpAndSettle(); }
    await swipe(80);
    expect(attempts, 0, reason: 'a short swipe must not book');
    await swipe(400);
    expect(find.textContaining("You're offline"), findsOneWidget);
    await swipe(400);
    expect(keys.toSet().length, 1, reason: 'a retry must reuse its key');
    expect(find.text('Update booking'), findsOneWidget);
  });
  testWidgets('swipe button works as a normal button for screen readers', (t) async {
    phone(t);
    final h = t.ensureSemantics();
    var n = 0;
    await t.pumpWidget(host(stateWith({}), Scaffold(body: SwipeButton('Swipe to book wash', action: 'Book wash', icon: I.forward, onConfirm: () => n++))));
    t.semantics.tap(find.semantics.byLabel('Book wash')); await t.pumpAndSettle();
    expect(n, 1);
    h.dispose();
  });
  testWidgets('reduced motion shows text at once and stops the loader', (t) async {
    phone(t);
    await t.pumpWidget(host(stateWith({}), Scaffold(body: Column(children: [RevealText('Hello there', style: buildTheme().textTheme.bodyLarge!), const WashLoader()]))));
    expect(t.hasRunningAnimations, false);
    expect(find.text('Hello there'), findsOneWidget);
  });
  testWidgets('timeline shows optional steps only when they happened', (t) async {
    phone(t);
    Future<void> show(Json b) => t.pumpWidget(host(stateWith({}), Scaffold(body: SingleChildScrollView(child: StatusTimeline(Booking(b))))));
    await show(booking('washing', path: ['confirmed', 'vehicle_received', 'washing']));
    expect(find.text('Now'), findsOneWidget);
    expect(find.text('Quality check'), findsNothing);
    expect(find.text('Collected'), findsOneWidget);
    await show(booking('cancelled', path: ['confirmed', 'cancelled'])); await t.pumpAndSettle();
    expect(find.text('Cancelled'), findsOneWidget);
    expect(find.text('Washing'), findsNothing);
  });
  testWidgets('screens fit a small phone with double-size text', (t) async {
    phone(t, const Size(320, 640));
    final s = stateWith({'GET /v1/providers': (_) => {'items': [provider]}, 'GET /v1/providers/p1': (_) => provider, 'GET /v1/vehicles': (_) => {'items': [vehicle]},
      'GET /v1/bookings': (_) => {'items': [booking('confirmed', path: ['confirmed'], change: true)]}, 'GET /v1/bookings/b1': (_) => booking('confirmed', path: ['confirmed'], change: true)});
    t.platformDispatcher.textScaleFactorTestValue = 2; addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
    await t.pumpWidget(WashOutApp(state: s)); await t.pumpAndSettle();
    expect(t.takeException(), null);
    for (final w in [const ProviderScreen(id: 'p1'), const BookingsScreen(), const BookingScreen(id: 'b1')]) {
      await t.pumpWidget(host(s, w, scale: 2)); await t.pumpAndSettle();
      expect(t.takeException(), null, reason: '$w');
    }
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('buttons are at least 48dp and labelled', (t) async {
    phone(t);
    final h = t.ensureSemantics();
    await t.pumpWidget(WashOutApp(state: stateWith({'GET /v1/providers': (_) => {'items': [provider]}}))); await t.pumpAndSettle();
    await expectLater(t, meetsGuideline(androidTapTargetGuideline));
    await expectLater(t, meetsGuideline(labeledTapTargetGuideline));
    h.dispose();
  });
  testWidgets('email sign-up sends nothing until the form is right, then asks for a phone', (t) async {
    phone(t);
    final sent = <Json>[];
    final s = stateWith({
      'POST /v1/auth/email/sign-up': (_) => {'resendAfterSeconds': 60},
      'POST /v1/auth/email/sign-up/verify': (r) { sent.add(jsonDecode(r.body) as Json); return {'accessToken': 'a', 'refreshToken': 'r', 'user': {'phone': null, 'email': 'asha@example.com', 'fullName': 'Asha'}}; },
    }, token: null);
    Future<void> wait() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 200)); } }
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pump(); await t.tap(f); await wait(); }
    await t.pumpWidget(WashOutApp(state: s)); await wait();
    await tap(find.textContaining('New to WashOut?', findRichText: true));
    expect(find.byType(TextField), findsNWidgets(2), reason: 'no password for a phone number');
    await t.enterText(find.byType(TextField).at(0), 'Asha'); await t.enterText(find.byType(TextField).at(1), 'asha@example.com'); await wait(); await t.enterText(find.byType(TextField).at(2), 'short');
    await tap(find.byType(Checkbox)); await tap(find.text('Create account').last);
    expect(find.textContaining('at least 8 characters'), findsOneWidget);
    await t.enterText(find.byType(TextField).at(2), 'clean car 42'); await tap(find.text('Create account').last);
    await t.enterText(find.byType(TextField).last, '123456'); await wait();
    expect(sent.single['code'], '123456');
    expect(find.text('Add your phone number'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('Google: closing the picker does nothing; a new customer confirms name and privacy, then adds a phone', (t) async {
    phone(t);
    final google = FakeGoogle(null), sent = <Json>[];
    Json user(String? name) => {'phone': null, 'email': 'asha@example.com', 'fullName': name, 'suggestedName': 'Asha Wanjiru'};
    final s = stateWith({
      'POST /v1/auth/google': (r) { sent.add(jsonDecode(r.body) as Json); return {'accessToken': 'a', 'refreshToken': 'r', 'user': user(null)}; },
      'PUT /v1/me': (r) { sent.add(jsonDecode(r.body) as Json); return user('Asha Wanjiru'); },
    }, token: null, google: google);
    Future<void> wait() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 200)); } }
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pump(); await t.tap(f); await wait(); }
    await t.pumpWidget(WashOutApp(state: s)); await wait();
    await tap(find.text('Continue with Google'));
    expect((s.stage, sent.length), (AuthStage.signedOut, 0));
    google.token = 'from-google';
    await tap(find.text('Continue with Google'));
    expect(find.text('Asha Wanjiru'), findsOneWidget);
    await tap(find.text('Save name'));
    expect(find.textContaining('Accept the privacy notice'), findsOneWidget);
    await tap(find.byType(Checkbox)); await tap(find.text('Save name'));
    expect(sent, [{'idToken': 'from-google'}, {'fullName': 'Asha Wanjiru', 'acceptPrivacy': true}]);
    expect(find.text('Add your phone number'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('forgot password signs in with the new password', (t) async {
    phone(t);
    Json? sent;
    final s = stateWith({
      'POST /v1/auth/recovery/request': (_) => {'resendAfterSeconds': 60},
      'POST /v1/auth/recovery/password': (r) { sent = jsonDecode(r.body) as Json; return {'accessToken': 'a', 'refreshToken': 'r', 'user': {'phone': '+254712345678', 'email': 'asha@example.com', 'fullName': 'Asha'}}; },
    }, token: null);
    Future<void> wait() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 200)); } }
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pump(); await t.tap(f); await wait(); }
    await t.pumpWidget(WashOutApp(state: s)); await wait();
    await tap(find.textContaining("Can't sign in?", findRichText: true)); expect(find.text('Recover your account'), findsOneWidget);
    await tap(find.text('I forgot my password'));
    await t.enterText(find.byType(TextField).last, 'asha@example.com'); await tap(find.text('Send code'));
    await t.enterText(find.byType(TextField).at(0), '123456'); await wait();
    await t.enterText(find.byType(TextField).last, 'a new password 7'); await tap(find.text('Save password'));
    expect(sent, {'email': 'asha@example.com', 'code': '123456', 'password': 'a new password 7'});
    expect(s.stage, AuthStage.signedIn);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('fingerprint: nothing loads until the phone agrees, and another way out exists', (t) async {
    phone(t);
    var loads = 0;
    final unlock = FakeUnlock(has: true, result: UnlockResult.cancelled), store = MemoryStore('refresh')..choice = 'on';
    final s = stateWith({'GET /v1/me': (_) { loads++; return {'phone': '+254712345678', 'fullName': 'Asha'}; }}, store: store, unlock: unlock);
    await t.pumpWidget(WashOutApp(state: s)); await t.pumpAndSettle();
    expect((s.stage, loads), (AuthStage.locked, 0));
    unlock.result = UnlockResult.unavailable;
    await t.tap(find.text('Use fingerprint')); await t.pumpAndSettle();
    expect(find.textContaining('not working on this phone'), findsOneWidget);
    unlock.result = UnlockResult.ok;
    await t.tap(find.text('Use fingerprint')); await t.pumpAndSettle();
    expect((s.stage, loads), (AuthStage.signedIn, 1));
    s.lock(); unlock.result = UnlockResult.cancelled; await t.pumpAndSettle();
    await t.tap(find.textContaining('Sign in another way', findRichText: true)); await t.pumpAndSettle();
    expect((s.stage, store.token, store.choice), (AuthStage.signedOut, null, null));
  });
  test('fingerprint is offered once, and only when the phone has one', () async {
    final store = MemoryStore('refresh'), none = stateWith({}, unlock: FakeUnlock());
    await none.start();
    expect(none.stage, AuthStage.signedIn);
    final s = stateWith({}, store: store, unlock: FakeUnlock(has: true));
    await s.start();
    expect(s.stage, AuthStage.offerUnlock);
    await s.skipUnlock();
    final again = stateWith({}, store: store, unlock: FakeUnlock(has: true));
    await again.start();
    expect(again.stage, AuthStage.signedIn);
  });
  testWidgets('sign-in screens fit a small phone with large text', (t) async {
    phone(t, const Size(320, 640));
    final s = stateWith({}, token: null, google: FakeGoogle(null));
    for (final w in [const SignInScreen(), const SignInScreen(start: 'a@b.co'), const SignInScreen(create: true, start: 'a@b.co'), const RecoveryScreen(), const RecoveryEmailScreen(password: true),
        const LockScreen(), const OfferUnlockScreen(), const AddPhoneScreen(), const ChangeContactScreen(email: true), const AccountScreen()]) {
      await t.pumpWidget(host(s, w, scale: 1.6)); await t.pump(const Duration(milliseconds: 500));
      expect(t.takeException(), null, reason: '$w');
      await t.pumpWidget(const SizedBox());
    }
  });
  test('wallet: one booking is never paid twice, and cancelling a paid one refunds it', () async {
    final w = PracticeWallet(), b = Booking(booking('confirmed'));
    addTearDown(w.dispose);
    expect(w.isDue(Booking(booking('pending_confirmation'))), false);
    final first = await w.pay(b, PayWith.mpesa);
    expect((await w.pay(b, PayWith.card)).id, first.id, reason: 'one is already waiting');
    w.finish(first.id, paid: false);
    expect(w.isDue(b), true);
    final cash = await w.pay(b, PayWith.cash);
    expect((cash.state, w.isDue(b), w.canPay(b)), (PayState.atWash, false, true));
    final second = await w.pay(b, PayWith.mpesa);
    expect(w.payments.length, 2, reason: 'paying in the app replaces paying on arrival');
    // Cancelled while the payment is still waiting: it is refunded as soon as it goes through.
    w.sync([Booking(booking('cancelled'))]);
    expect(w.byId(second.id)!.state, PayState.waiting);
    w.finish(second.id, paid: true);
    expect(w.byId(second.id)!.state, PayState.refunding);
    expect(receiptText(w.byId(second.id)!, practice: true), startsWith('PRACTICE RECEIPT. No money was paid.'));
    w.clear();
    expect(w.payments, isEmpty);
  });
  testWidgets('no wallet in normal builds', (t) async {
    phone(t);
    await t.pumpWidget(WashOutApp(state: stateWith({}))); await t.pumpAndSettle();
    expect(find.text('Wallet'), findsNothing);
    await t.pumpWidget(host(stateWith({'GET /v1/bookings/b1': (_) => booking('confirmed')}), const BookingScreen(id: 'b1'))); await t.pumpAndSettle();
    expect(find.text('Total'), findsOneWidget);
    expect(find.textContaining('Pay '), findsNothing);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('wallet: fail, try again, pay, then see the receipt and the refund', (t) async {
    phone(t);
    var status = 'confirmed';
    final w = PracticeWallet(), s = stateWith({'GET /v1/bookings': (_) => {'items': [booking(status)]}}, wallet: w);
    addTearDown(w.dispose);
    Future<void> wait() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 100)); } }
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pump(); await t.tap(f); await wait(); }
    Future<void> payNow() async { await tap(find.text('Continue')); await t.drag(find.byIcon(I.forward), const Offset(400, 0)); await wait(); }
    await t.pumpWidget(host(s, const Shell())); await s.start(); await wait();
    await tap(find.text('Wallet'));
    expect(find.text('KES 350'), findsOneWidget);
    await tap(find.text('Pay now')); expect(find.text('+254 712 345 678'), findsOneWidget);
    await payNow();
    expect(find.text('Check your phone'), findsOneWidget);
    await tap(find.text('See a failed payment instead'));
    expect(find.text("Payment didn't go through"), findsOneWidget);
    await tap(find.text('Try again')); await payNow();
    await t.pump(const Duration(seconds: 7)); await wait();
    expect(find.text('Payment received'), findsOneWidget);
    await tap(find.text('Done'));
    expect(find.text("You're all paid up"), findsOneWidget, reason: 'every paying page closed together');
    status = 'cancelled'; s.touched(); await wait();
    await tap(find.text('Refund on its way'));
    expect(find.text('Receipt'), findsOneWidget);
    await t.pump(const Duration(seconds: 21)); await wait();
    expect(find.text('Refunded'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('wallet screens fit a small phone with double-size text', (t) async {
    phone(t, const Size(320, 640));
    final w = PracticeWallet(), b = Booking(booking('confirmed'));
    addTearDown(w.dispose);
    final s = stateWith({'GET /v1/bookings': (_) => {'items': [booking('confirmed'), {...booking('confirmed'), 'id': 'b2'}]}, 'GET /v1/bookings/b2': (_) => {...booking('confirmed'), 'id': 'b2'}}, wallet: w);
    final failed = await w.pay(b, PayWith.mpesa, phone: '+254712345678'); w.finish(failed.id, paid: false);
    final paid = await w.pay(b, PayWith.card); w.finish(paid.id, paid: true); w.sync([Booking(booking('cancelled'))]);
    final waiting = await w.pay(Booking({...booking('confirmed'), 'id': 'b3'}), PayWith.mpesa, phone: '+254712345678');
    for (final x in [const Shell(), const WalletScreen(), PaymentScreen(b), PaymentOverviewScreen(b, PayWith.card), PaymentOverviewScreen(b, PayWith.mpesa), const MpesaNumberScreen(),
        PaymentStatusScreen(failed.id), PaymentStatusScreen(paid.id), PaymentStatusScreen(waiting.id), ReceiptScreen(paid.id), const ActivityScreen(), const PayMethodsScreen(), const RewardsScreen(), const BookingScreen(id: 'b2')]) {
      await t.pumpWidget(host(s, x, scale: 2)); await t.pump(const Duration(milliseconds: 500));
      expect(t.takeException(), null, reason: '$x');
      await t.pumpWidget(const SizedBox());
    }
    w.clear();
  });
  Json payment(String status, {String method = 'mpesa', String? page}) => {
        'id': 'pay1', 'reference': 'WP-1', 'booking': booking('confirmed'), 'amountKes': 350, 'method': method, 'status': status, 'test': false, 'phone': null, 'checkoutUrl': page,
        'createdAt': '2027-01-03T05:00:00.000Z', 'paidAt': status == 'paid' ? '2027-01-03T05:01:00.000Z' : null, 'refundStartedAt': null, 'refundedAt': null,
      };
  Api walletApi(Map<String, Handler> routes) => stateWith(routes).api;
  testWidgets('real wallet: the tab is always there, says when payments are off, then pays through the server', (t) async {
    phone(t);
    var open = false, status = 'waiting';
    final asked = <Json>[], items = <Json>[];
    final routes = <String, Handler>{
      'GET /v1/bookings': (_) => {'items': [booking('confirmed')]},
      'GET /v1/wallet': (_) => {'open': open, 'test': false, 'items': items},
      'POST /v1/bookings/b1/pay': (r) { asked.add(jsonDecode(r.body) as Json); return payment('waiting'); },
      'GET /v1/payments/pay1': (_) => payment(status),
    };
    final w = ApiWallet(walletApi(routes)), s = stateWith(routes, wallet: w);
    Future<void> wait() async { for (var i = 0; i < 6; i++) { await t.pump(const Duration(milliseconds: 100)); } }
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pump(); await t.tap(f); await wait(); }
    await t.pumpWidget(host(s, const Shell())); await s.start(); await wait();
    await tap(find.text('Wallet'));
    expect(find.textContaining('off right now'), findsOneWidget); expect(find.text('Pay now'), findsNothing);
    open = true; await w.refresh(); await wait();
    expect(find.textContaining('off right now'), findsNothing); expect(find.textContaining('Practice'), findsNothing);
    await tap(find.text('Pay now')); await tap(find.text('Continue'));
    await t.drag(find.byIcon(I.forward), const Offset(400, 0)); await wait();
    expect(asked, [{'method': 'mpesa', 'phone': '+254712345678', 'expectedKes': 350}]);
    expect(find.text('Check your phone'), findsOneWidget);
    status = 'paid'; await t.pump(const Duration(seconds: 4)); await wait();
    expect(find.text('Payment received'), findsOneWidget);
    await s.signOut(); await wait();
    expect((w.payments.length, w.open), (0, false), reason: 'the next person sees nothing');
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('real wallet: a refusal is shown, and a lost answer does not start a second payment', (t) async {
    phone(t);
    Object? answer = reply({'error': {'code': 'PRICE_CHANGED', 'message': 'The price is now KES 400.'}}, 409);
    var tries = 0;
    final items = <Json>[];
    final w = ApiWallet(walletApi({
      'GET /v1/wallet': (_) => {'open': true, 'test': true, 'items': items},
      'POST /v1/bookings/b1/pay': (_) { tries++; if (answer == null) { items.add(payment('waiting')); throw const SocketException('lost'); } return answer; },
      'GET /v1/payments/pay1': (_) => payment('waiting'),
    }));
    await w.refresh();
    Future<void> swipe() async { await t.drag(find.byIcon(I.forward), const Offset(400, 0)); for (var i = 0; i < 8; i++) { await t.pump(const Duration(milliseconds: 100)); } }
    await t.pumpWidget(host(stateWith({}, wallet: w), PaymentOverviewScreen(Booking(booking('confirmed')), PayWith.mpesa))); await t.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('Practice'), findsOneWidget, reason: 'test mode says so');
    await swipe(); expect(find.text('The price is now KES 400.'), findsOneWidget);
    answer = null; await swipe();
    expect((tries, find.text('Check your phone').evaluate().length), (2, 1));
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('card page can be opened again or swapped, and fits large text', (t) async {
    phone(t, const Size(320, 640));
    final w = ApiWallet(walletApi({'GET /v1/wallet': (_) => {'open': true, 'test': false, 'items': [payment('waiting', method: 'card', page: 'https://checkout.paystack.com/x')]}}));
    await w.refresh();
    await t.pumpWidget(host(stateWith({}, wallet: w), const PaymentStatusScreen('pay1'), scale: 2)); await t.pump(const Duration(milliseconds: 500));
    expect(find.text('Finish your card payment'), findsOneWidget);
    expect(t.takeException(), null);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('notifications: grouped by day, filtered, marked as read and cleared', (t) async {
    phone(t);
    var fail = false;
    final now = DateTime.now().toUtc(), sent = <String>[];
    Json note(String id, String kind, String title, Duration ago, {bool read = false}) => {'id': id, 'kind': kind, 'bookingId': null, 'title': title, 'body': 'About $title', 'readAt': read ? now.toIso8601String() : null, 'createdAt': now.subtract(ago).toIso8601String()};
    var items = [note('n1', 'payment', 'Payment received', Duration.zero), note('n2', 'wash', 'Wash started', const Duration(days: 1)), note('n3', 'booking', 'Booking confirmed', const Duration(days: 1)), note('n4', 'booking', 'Booking moved', const Duration(days: 40), read: true)];
    Object? act(http.Request r) {
      if (fail) return reply({'error': {'code': 'X', 'message': 'Not saved'}}, 500);
      final what = r.url.path.split('/').last, ids = (jsonDecode(r.body) as Json)['ids'] as List;
      sent.add('$what ${ids.join(',')}');
      items = what == 'clear' ? [for (final n in items) if (!ids.contains(n['id'])) n] : [for (final n in items) ids.contains(n['id']) ? {...n, 'readAt': 'now'} : n];
      return null;
    }
    final s = stateWith({'GET /v1/notifications': (_) => {'items': items, 'unread': 1}, 'POST /v1/notifications/read': act, 'POST /v1/notifications/clear': act});
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pumpAndSettle(); await t.tap(f); await t.pumpAndSettle(); }
    await t.pumpWidget(host(s, const NotificationsScreen())); await t.pumpAndSettle();
    expect(sent, isEmpty, reason: 'looking at the page marks nothing');
    for (final x in ['Today', 'Yesterday', 'Earlier']) { expect(find.text(x), findsOneWidget); }
    expect(find.text('3'), findsNWidgets(2), reason: 'unread counts on All and Unread');
    await tap(find.text('Payments')); expect(find.text('Wash started'), findsNothing);
    await tap(find.text('Payment received')); expect(sent.last, 'read n1');
    await tap(find.text('Bookings'));
    fail = true; await tap(find.text('Mark all as read')); expect(find.text('Not saved'), findsOneWidget); fail = false;
    await t.pump(const Duration(seconds: 6)); await t.pumpAndSettle();
    await tap(find.text('Mark all as read')); expect(sent.last, 'read n3', reason: 'only what is shown and unread');
    await tap(find.text('Clear all')); expect(find.text('Clear 2 notifications?'), findsOneWidget);
    await tap(find.text('Clear all 2')); expect(sent.last, 'clear n3,n4'); expect(find.text('Nothing here'), findsOneWidget);
    await tap(find.text('All')); await t.drag(find.text('Wash started'), const Offset(-600, 0)); await t.pumpAndSettle();
    expect(sent.last, 'clear n2');
    await tap(find.byIcon(I.more)); await tap(find.text('Clear')); expect(sent.last, 'clear n1'); expect(find.text('No notifications'), findsOneWidget);
    items = [note('n9', 'wash', 'Ready for collection', Duration.zero)];
    phone(t, const Size(320, 640)); await t.pumpWidget(const SizedBox()); await t.pumpWidget(host(s, const NotificationsScreen(), scale: 2)); await t.pumpAndSettle();
    expect(t.takeException(), null);
  });
  final me = {'phone': '+254712345678', 'email': 'asha@example.com', 'fullName': 'Asha', 'hasPassword': true, 'photoUrl': null};
  testWidgets('profile picture: added, a refusal is shown, then removed', (t) async {
    phone(t);
    final sent = <String>[], png = Uint8List.fromList([137, 80, 78, 71]);
    var fail = true;
    final s = stateWith({
      'GET /v1/me': (_) => me,
      'PUT /v1/me/photo': (r) {
        sent.add('${r.headers['content-type']} ${r.bodyBytes.length}');
        return fail ? reply({'error': {'code': 'RATE', 'message': 'Try again later.'}}, 429) : {...me, 'photoUrl': 'https://media.test/people/a.png'};
      },
      'DELETE /v1/me/photo': (_) { sent.add('removed'); return me; },
    }, pick: ({required camera}) async => camera ? null : png);
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pumpAndSettle(); await t.tap(f); await t.pumpAndSettle(); }
    await t.pumpWidget(host(s, const Scaffold(body: ProfileScreen()))); await s.start(); await t.pumpAndSettle();
    await tap(find.byType(ProfilePicture)); expect(find.text('Remove picture'), findsNothing);
    await tap(find.text('Take a photo')); expect(sent, isEmpty, reason: 'changing your mind sends nothing');
    await tap(find.byType(ProfilePicture)); await tap(find.text('Choose a photo'));
    expect(sent, ['image/png 4']); expect(find.text('Try again later.'), findsOneWidget); expect(s.me!.photoUrl, null);
    fail = false;
    await tap(find.byType(ProfilePicture)); await tap(find.text('Choose a photo')); expect(s.me!.photoUrl, isNotNull);
    await tap(find.byType(ProfilePicture)); await tap(find.text('Remove picture')); expect((sent.last, s.me!.photoUrl), ('removed', null));
  });
  test('a chosen picture becomes a small square without its hidden details', () async {
    final r = ui.PictureRecorder(); ui.Canvas(r).drawRect(const Rect.fromLTWH(0, 0, 900, 600), Paint()..color = const Color(0xFF3366CC));
    final wide = (await (await r.endRecording().toImage(900, 600)).toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
    final out = await squarePicture(wide), back = (await (await ui.instantiateImageCodec(out)).getNextFrame()).image;
    expect((back.width, back.height), (512, 512)); expect(out.sublist(1, 4), 'PNG'.codeUnits);
    await expectLater(squarePicture(Uint8List.fromList([1, 2, 3])), throwsA(isA<Exception>()));
  });
  testWidgets('password: the current one is needed, and a wrong one is shown by its box', (t) async {
    phone(t);
    final sent = <Json>[];
    final s = stateWith({'GET /v1/me': (_) => me, 'PUT /v1/me/password': (r) {
      sent.add(jsonDecode(r.body) as Json);
      return sent.length == 1 ? reply({'error': {'code': 'WRONG_PASSWORD', 'message': 'Your current password is wrong.'}}, 400) : me;
    }});
    await s.start();
    await t.pumpWidget(host(s, Builder(builder: (c) => TextButton(onPressed: () => Navigator.push(c, screenRoute<void>(const PasswordScreen())), child: const Text('go'))))); await t.tap(find.text('go')); await t.pumpAndSettle();
    await t.tap(find.text('Save password')); await t.pumpAndSettle(); expect(sent, isEmpty); expect(find.text('Enter your current password.'), findsOneWidget);
    await t.enterText(find.byType(TextField).first, 'old one'); await t.enterText(find.byType(TextField).last, 'a better one');
    await t.tap(find.text('Save password')); await t.pumpAndSettle(); expect(find.text('Your current password is wrong.'), findsOneWidget);
    await t.tap(find.text('Save password')); await t.pumpAndSettle(); expect(sent.last, {'password': 'a better one', 'current': 'old one'}); expect(find.byType(PasswordScreen), findsNothing);
  });
  testWidgets('delete account: open bookings stop it; six digits alone do nothing; the button deletes and signs out', (t) async {
    phone(t);
    var busy = true; final codes = <Object?>[];
    final s = stateWith({'GET /v1/me': (_) => me,
      'POST /v1/me/delete/request': (_) => busy ? reply({'error': {'code': 'BOOKINGS_OPEN', 'message': 'You have 1 open booking.'}}, 409) : {'resendAfterSeconds': 60},
      'POST /v1/me/delete': (r) { codes.add((jsonDecode(r.body) as Json)['code']); return http.Response('', 204); }});
    Future<void> wait() async { for (var i = 0; i < 8; i++) { await t.pump(const Duration(milliseconds: 100)); } }
    await t.pumpWidget(WashOutApp(state: s)); await wait(); await wait();
    await t.tap(find.text('Profile')); await wait();
    await t.scrollUntilVisible(find.text('Delete account'), 200, scrollable: find.descendant(of: find.byType(ProfileScreen), matching: find.byType(Scrollable)).first);
    await t.ensureVisible(find.text('Delete account')); await wait(); await t.drag(find.byType(ProfileScreen), const Offset(0, -400)); await wait();
    await t.tap(find.text('Delete account')); await wait();
    await t.tap(find.text('Send me a code')); await wait(); expect(find.text('You have 1 open booking.'), findsOneWidget);
    busy = false; await t.tap(find.text('Send me a code')); await wait();
    await t.enterText(find.byType(TextField), '123456'); await wait(); expect(codes, isEmpty);
    await t.tap(find.text('Delete account')); await wait(); await wait();
    expect((codes.single, s.stage), ('123456', AuthStage.signedOut)); expect(find.byType(SignInScreen), findsOneWidget);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('signing out other devices asks first and says how many', (t) async {
    phone(t);
    var asked = 0;
    final s = stateWith({'GET /v1/me': (_) => me, 'POST /v1/me/sign-out-others': (_) { asked++; return {'ended': 2}; }});
    await t.pumpWidget(host(s, const Scaffold(body: ProfileScreen()))); await s.start(); await t.pumpAndSettle();
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await t.pumpAndSettle(); await t.tap(f); await t.pumpAndSettle(); }
    await tap(find.text('Sign out other devices')); await tap(find.text('Cancel')); expect(asked, 0);
    await tap(find.text('Sign out other devices')); await tap(find.text('Sign them out')); expect(find.text('2 devices were signed out.'), findsOneWidget);
  });
  testWidgets('car wash photos: swipe, open full screen, and come back to the same one', (t) async {
    phone(t);
    await t.pumpWidget(host(stateWith({}), const Scaffold(body: PhotoGallery(['/a.jpg', '/b.jpg', '/c.jpg'])))); await t.pumpAndSettle();
    expect(find.text('1 / 3'), findsOneWidget);
    await t.drag(find.byType(PageView), const Offset(-300, 0)); await t.pumpAndSettle(); expect(find.text('2 / 3'), findsOneWidget);
    await t.tap(find.byType(PageView)); await t.pumpAndSettle(); expect(find.byType(PhotoViewer), findsOneWidget); expect(find.text('2 / 3'), findsOneWidget);
    await t.drag(find.byType(PageView), const Offset(-300, 0)); await t.pumpAndSettle();
    await t.tap(find.byIcon(I.close)); await t.pumpAndSettle();
    expect(find.byType(PhotoViewer), findsNothing); expect(find.text('3 / 3'), findsOneWidget);
    await t.pumpWidget(host(stateWith({}), const Scaffold(body: PhotoGallery([])))); await t.pumpAndSettle(); expect(t.takeException(), null);
  });
  testWidgets('wallet card says what is due, and a car wash that cannot be paid in the app is left out', (t) async {
    phone(t);
    final w = PracticeWallet(); addTearDown(w.dispose);
    final s = stateWith({'GET /v1/me': (_) => me, 'GET /v1/bookings': (_) => {'items': [booking('confirmed'), {...booking('confirmed'), 'id': 'b2', 'payInApp': false}]}}, wallet: w);
    await s.start(); await t.pumpWidget(host(s, const WalletScreen())); await t.pumpAndSettle();
    expect(t.widget<WalletCard>(find.byType(WalletCard)).amount, 'KES 350'); expect(find.text('0712 ••• 678'), findsOneWidget); expect(find.text('Pay now'), findsOneWidget);
  });
  testWidgets('the last thing on a page and the tabs stay clear of the phone’s own bar', (t) async {
    phone(t); t.view.padding = const FakeViewPadding(bottom: 96); t.view.viewPadding = const FakeViewPadding(bottom: 96);
    final s = stateWith({'GET /v1/me': (_) => me});
    await s.start(); await t.pumpWidget(host(s, const Shell())); await t.pumpAndSettle();
    final tabs = t.getRect(find.text('Home').last); expect(tabs.bottom, lessThan(760 - 48 - 16));
    await t.tap(find.text('Profile')); await t.pumpAndSettle();
    await t.drag(find.byType(ProfileScreen), const Offset(0, -2000)); await t.pumpAndSettle();
    expect(t.getRect(find.text('Close your account for good')).bottom, lessThan(tabs.top - 24));
  });
  testWidgets('new screens fit a small phone with double-size text', (t) async {
    phone(t, const Size(320, 640));
    final s = stateWith({'GET /v1/me': (_) => me}); await s.start();
    for (final x in [const Scaffold(body: ProfileScreen()), const PasswordScreen(), const DeleteAccountScreen(), const PhotoViewer(['/a.jpg', '/b.jpg'])]) {
      await t.pumpWidget(host(s, x, scale: 2)); await t.pumpAndSettle(); expect(t.takeException(), null, reason: '$x'); await t.pumpWidget(const SizedBox());
    }
  });
  testWidgets('book again starts with the same vehicle and services; the heart saves; a free wash lowers the price', (t) async {
    phone(t, const Size(360, 1600));
    final sent = <Json>[]; final saved = <String>[];
    final card = {'name': 'Test Wash', 'providerId': 'p1', 'every': 5, 'maxKes': 300, 'stamps': 0, 'freeWashes': 1};
    final s = stateWith({
      'GET /v1/me': (_) => me, 'GET /v1/vehicles': (_) => {'items': [{...vehicle, 'id': 'v0', 'registration': 'KAA 001A'}, vehicle]},
      'GET /v1/providers/p1': (_) => {...provider, 'rating': 4.5, 'reviewCount': 2, 'loyaltyEvery': 5, 'loyaltyMaxKes': 300, 'amenities': ['shop']},
      'GET /v1/providers/p1/reviews': (_) => {'items': [{'id': 'r1', 'name': 'Brian K.', 'stars': 5, 'comment': 'Spotless', 'reply': 'Karibu', 'createdAt': '2027-01-01T05:00:00.000Z'}], 'total': 2, 'average': 4.5, 'counts': [0, 0, 0, 1, 1]},
      'GET /v1/providers/p1/loyalty': (_) => {'card': card}, 'GET /v1/providers/p1/slots': (_) => {'slots': [{'startsAt': '2027-01-04T05:00:00.000Z', 'available': true}]},
      'PUT /v1/favourites/p1': (_) { saved.add('on'); return http.Response('', 204); }, 'DELETE /v1/favourites/p1': (_) => reply({'error': {'code': 'X', 'message': 'Try later.'}}, 500),
      'POST /v1/bookings': (r) { sent.add(jsonDecode(r.body) as Json); return {...booking('confirmed'), 'totalKes': 50, 'rewardKes': 300}; },
    });
    await s.start();
    final past = Booking({...booking('collected'), 'services': [{'serviceId': 's1', 'name': 'Exterior wash', 'kind': 'exterior', 'priceKes': 350}, {'serviceId': 'gone', 'name': 'Old', 'kind': 'other', 'priceKes': 1}]});
    await t.pumpWidget(host(s, ProviderScreen(id: 'p1', again: past))); await t.pumpAndSettle();
    expect(find.text('KDL 123A • Saloon'), findsOneWidget); expect(find.text('Mini mart'), findsOneWidget); expect(find.text('Spotless'), findsOneWidget); expect(find.textContaining('You have a free wash'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Add to favourites')); await t.pumpAndSettle(); expect(saved, ['on']); expect(find.bySemanticsLabel('Remove from favourites'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('Remove from favourites')); await t.pumpAndSettle(); expect(find.bySemanticsLabel('Remove from favourites'), findsOneWidget, reason: 'it was not removed, so the heart stays');
    await t.tap(find.text(timeOf(DateTime.parse('2027-01-04T05:00:00.000Z')))); await t.pumpAndSettle(); await t.tap(find.text('Book wash')); await t.pumpAndSettle();
    expect(find.text('KES 50'), findsOneWidget); await t.tap(find.byType(Switch)); await t.pumpAndSettle(); expect(find.text('KES 50'), findsNothing); await t.tap(find.byType(Switch)); await t.pumpAndSettle();
    await t.drag(find.byType(SwipeButton), const Offset(400, 0)); await t.pumpAndSettle();
    expect((sent.single['useReward'], sent.single['expectedTotalKes'], sent.single['vehicleId'], sent.single['serviceIds'].toString()), (true, 50, 'v1', '[s1]'));
  });
  testWidgets('a finished wash can be rated once the stars are chosen, and not after the car wash replies', (t) async {
    phone(t, const Size(360, 1100));
    Json? sent; var b = {...booking('collected', path: ['collected']), 'review': null};
    final s = stateWith({'GET /v1/me': (_) => me, 'GET /v1/bookings/b1': (_) => b, 'PUT /v1/bookings/b1/review': (r) { sent = jsonDecode(r.body) as Json; b = {...b, 'review': {...sent!, 'reply': null}}; return sent; }});
    await s.start(); await t.pumpWidget(host(s, BookingScreen(id: 'b1', preview: Booking(b)))); await t.pump(const Duration(seconds: 1)); await t.pumpAndSettle();
    await t.tap(find.text('How was your wash?')); await t.pumpAndSettle();
    await t.tap(find.text('Save review')); await t.pumpAndSettle(); expect(sent, null);
    await t.tap(find.bySemanticsLabel('4 stars')); await t.pumpAndSettle(); expect(find.text('Good'), findsOneWidget);
    await t.enterText(find.byType(TextField), 'Quick'); await t.tap(find.text('Save review')); await t.pumpAndSettle(); expect(sent, {'stars': 4, 'comment': 'Quick'});
    expect(find.text('Your review'), findsOneWidget); expect(find.text('Change'), findsOneWidget); expect(find.text('Book again'), findsOneWidget);
    b = {...b, 'review': {'stars': 4, 'comment': 'Quick', 'reply': 'Asante'}}; s.touched(); await t.pumpAndSettle(); expect(find.text('Asante'), findsOneWidget); expect(find.text('Change'), findsNothing);
    await t.pumpWidget(const SizedBox());
  });
  testWidgets('filters ask for every chosen service and what is on site', (t) async {
    phone(t, const Size(360, 1700));
    Map<String, String> asked = {};
    final s = stateWith({'GET /v1/me': (_) => me, 'GET /v1/providers': (r) { asked = r.url.queryParameters; return {'items': []}; }}); await s.start();
    await t.pumpWidget(host(s, const ProvidersScreen())); await t.pumpAndSettle();
    await t.tap(find.text('Filters')); await t.pumpAndSettle();
    for (final x in ['Carpet cleaning', 'Mat washing', '4 and up', 'Mini mart', 'Open now']) { await t.tap(find.text(x)); await t.pumpAndSettle(); }
    await t.tap(find.text('Show results')); await t.pumpAndSettle();
    expect((asked['services'], asked['minRating'], asked['amenities'], asked['openNow']), ('carpet,mats', '4.0', 'shop', 'true')); expect(find.text('Filters (5)'), findsOneWidget);
    await t.tap(find.text('Clear filters')); await t.pumpAndSettle(); expect(asked.containsKey('services'), false); expect(find.text('Filters'), findsOneWidget);
  });
  testWidgets('review, favourites and rewards screens fit a small phone with double-size text', (t) async {
    phone(t, const Size(320, 640));
    final rated = {...provider, 'rating': 4.5, 'reviewCount': 1200, 'amenities': ['shop', 'parts']};
    final s = stateWith({'GET /v1/me': (_) => me, 'GET /v1/favourites': (_) => {'items': [rated]},
      'GET /v1/loyalty': (_) => {'items': [{'name': 'Test Wash', 'providerId': 'p1', 'every': 10, 'maxKes': 300, 'stamps': 3, 'freeWashes': 0}]},
      'GET /v1/providers/p1/reviews': (_) => {'items': [{'id': 'r1', 'name': 'Brian K.', 'stars': 5, 'comment': 'Spotless', 'reply': 'Karibu', 'createdAt': '2027-01-01T05:00:00.000Z'}], 'total': 1200, 'average': 4.5, 'counts': [0, 0, 100, 500, 600]}});
    await s.start();
    for (final x in [const FavouritesScreen(), const RewardsScreen(), ReviewsScreen(Provider(rated)), RateScreen(Booking(booking('collected')))]) {
      await t.pumpWidget(host(s, x, scale: 2)); await t.pumpAndSettle(); expect(t.takeException(), null, reason: '$x'); await t.pumpWidget(const SizedBox());
    }
  });
  test('holidays fall on the right days', () {
    String? on(int y, int m, int d) => holidayOn(DateTime.utc(y, m, d))?.name;
    expect([on(2027, 12, 12), on(2027, 6, 1), on(2027, 2, 2)], ['Jamhuri Day', 'Madaraka Day', null]);
    expect([easter(2027), easter(2028), easter(2029)], [DateTime.utc(2027, 3, 28), DateTime.utc(2028, 4, 16), DateTime.utc(2029, 4, 1)]);
    expect([on(2027, 3, 26), on(2027, 3, 29)], ['Good Friday', 'Easter Monday']);
    for (final (y, m, d) in [(2027, 3, 10), (2028, 2, 27), (2029, 2, 15)]) { expect(on(y, m, d), 'Idd-ul-Fitr'); expect(holidayOn(DateTime.utc(y, m, d - 1)), null); }
    for (final (y, m, d) in [(2027, 5, 17), (2028, 5, 5), (2029, 4, 24)]) { expect(on(y, m, d), 'Idd-ul-Azha'); }
    expect(holidayNear(DateTime.utc(2027, 12, 9))?.days, 3); expect(holidayNear(DateTime.utc(2027, 12, 8)), null);
  });
  testWidgets('home celebrates a holiday, says when one is near, and is normal otherwise', (t) async {
    phone(t);
    for (final (day, text, falls) in [(DateTime.utc(2027, 12, 12), 'Happy Jamhuri Day', true), (DateTime.utc(2027, 12, 10), 'Jamhuri Day is on Sunday. Book early.', false), (DateTime.utc(2027, 2, 2), 'Cleaner car. Happier you.', false)]) {
      holidayClock = () => day;
      final s = stateWith({}); await t.pumpWidget(host(s, const Shell())); await s.start(); await t.pumpAndSettle();
      expect(find.textContaining(text, findRichText: true), findsWidgets, reason: text); expect(find.byType(Celebration), falls ? findsOneWidget : findsNothing);
      await t.pumpWidget(const SizedBox());
    }
    for (final party in Party.values) {
      await t.pumpWidget(MaterialApp(home: Celebration(party)));
      for (var i = 0; i < 70; i++) { await t.pump(const Duration(milliseconds: 100)); }
      expect(t.takeException(), null, reason: '$party'); expect(t.hasRunningAnimations, false, reason: 'plays once'); await t.pumpWidget(const SizedBox());
    }
  });
  testWidgets('booking options: cancel from the card, and a car wash that does not allow it is explained', (t) async {
    phone(t);
    var status = 'confirmed', change = false, cancels = 0;
    final s = stateWith({'GET /v1/bookings': (_) => {'items': [booking(status, change: change)]}, 'POST /v1/bookings/b1/cancel': (_) { cancels++; status = 'cancelled'; return booking(status); }});
    await t.pumpWidget(host(s, const BookingsScreen())); await t.pumpAndSettle();
    await t.tap(find.byTooltip('Options')); await t.pumpAndSettle();
    expect(find.textContaining('Call them instead'), findsNWidgets(2));
    await t.tap(find.text('Cancel booking')); await t.pumpAndSettle(); expect(find.text('Cancel this booking?'), findsNothing);
    await t.tapAt(const Offset(10, 10)); await t.pumpAndSettle();
    change = true; s.touched(); await t.pumpAndSettle();
    await t.tap(find.byTooltip('Options')); await t.pumpAndSettle(); await t.tap(find.text('Cancel booking')); await t.pumpAndSettle();
    expect((find.text('Cancel this booking?').evaluate().length, cancels), (1, 0), reason: 'asks first');
    await t.tap(find.text('Cancel booking')); await t.pumpAndSettle();
    expect(cancels, 1); expect(find.text('No upcoming bookings'), findsOneWidget);
  });
  testWidgets('a finished wash asks for stars once, and saves them', (t) async {
    phone(t);
    final now = DateTime.now().toUtc().subtract(const Duration(hours: 1)).toIso8601String(), sent = <Json>[], store = MemoryStore('refresh');
    Json done() => {...booking('collected'), 'startsAt': now, 'endsAt': now, if (sent.isNotEmpty) 'review': {'stars': 5, 'comment': null, 'reply': null}};
    AppState make() => stateWith({'GET /v1/me': (_) => me, 'GET /v1/bookings': (_) => {'items': [done()]}, 'PUT /v1/bookings/b1/review': (r) { sent.add(jsonDecode(r.body) as Json); return {}; }}, store: store);
    var s = make();
    await t.pumpWidget(host(s, const Shell())); await s.start(); s.touched(); await t.pumpAndSettle();
    expect(find.text('How was your wash?'), findsOneWidget); expect(find.text('Save review'), findsNothing, reason: 'starts small');
    await t.tap(find.text('Not now')); await t.pumpAndSettle(); s.touched(); await t.pumpAndSettle();
    expect(find.text('How was your wash?'), findsNothing, reason: 'asked once');
    await t.pumpWidget(const SizedBox()); store.asked = null; s = make();
    await t.pumpWidget(host(s, const Shell())); await s.start(); s.touched(); await t.pumpAndSettle();
    await t.tap(find.bySemanticsLabel('5 stars').last); await t.pumpAndSettle(); await t.tap(find.text('Save review')); await t.pumpAndSettle();
    expect(sent, [{'stars': 5, 'comment': ''}]); expect(find.text('How was your wash?'), findsNothing);
    await t.pumpWidget(const SizedBox());
  });
  test('calendar link and shared text say where and when', () {
    final b = Booking(booking('confirmed')), q = calendarLink(b).queryParameters;
    expect((q['dates'], q['text'], q['location']), ('20270104T050000Z/20270104T053000Z', 'Car wash at Test Wash', 'Road, Kilimani'));
    expect(shareText(b), contains('Mon, 4 Jan 2027, 8:00 AM'));
  });
  test('summary counts finished washes only, by Nairobi month', () {
    Booking at(String when, {String status = 'collected', String plate = 'KDL 123A', int reward = 0}) => Booking({...booking(status), 'startsAt': when, 'endsAt': when, 'registration': plate, 'rewardKes': reward});
    final s = WashSummary([at('2027-01-04T05:00:00Z'), at('2026-12-31T21:30:00Z', plate: 'KAA 1A'), at('2026-12-31T20:30:00Z', reward: 300), at('2027-01-05T05:00:00Z', status: 'cancelled')], today: DateTime.utc(2027, 1, 6));
    expect((s.washes, s.spentThisYear, s.saved, s.favourite), (3, 700, 300, 'Test Wash'));
    expect([for (final m in s.months) m.spent], [0, 0, 0, 0, 350, 700]); expect(s.months.first.month, DateTime.utc(2026, 8));
    expect([for (final v in s.vehicles) (v.registration, v.washes)], [('KDL 123A', 2), ('KAA 1A', 1)]);
    expect([daysAgo(s.vehicles.first.last.startsAt, DateTime.utc(2027, 1, 6)), daysAgo(s.vehicles.first.last.startsAt, DateTime.utc(2027, 1, 5))], ['2 days ago', 'yesterday']);
  });
  testWidgets('summary and options fit a small phone with double-size text', (t) async {
    phone(t, const Size(320, 640));
    final s = stateWith({'GET /v1/bookings': (_) => {'items': [booking('collected')]}, 'GET /v1/bookings/b1': (_) => booking('confirmed')});
    for (final x in [const SummaryScreen(), const BookingScreen(id: 'b1'), Scaffold(body: SingleChildScrollView(child: SummaryCard([Booking(booking('collected'))])))]) {
      await t.pumpWidget(host(s, x, scale: 2)); await t.pumpAndSettle(); expect(t.takeException(), null, reason: '$x'); await t.pumpWidget(const SizedBox());
    }
  });
  test('the card screen closes only on the pages that mean it is finished', () {
    for (final (url, done) in [('https://api.aventorgo.xyz/v1/payments/done?reference=WP-1', true), ('https://standard.paystack.co/close', true),
        ('https://checkout.paystack.com/x', false), ('https://bank.example/approve?next=https://api.aventorgo.xyz/v1/payments/done', false)]) {
      expect(cardPageDone(Uri.parse(url)), done, reason: url);
    }
  });
}
