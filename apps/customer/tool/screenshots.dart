// Walks the real app against the local API and saves a picture of each screen.
// Run with the API up: flutter test tool/screenshots.dart --dart-define=API_LOG=<api log file>
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/io_client.dart';
import 'package:washout/config.dart';
import 'package:washout/data/api.dart';
import 'package:washout/data/app_state.dart';
import 'package:washout/data/google.dart';
import 'package:washout/data/unlock.dart';
import 'package:washout/main.dart';
import 'package:washout/screens/preview.dart';
import 'package:washout/widgets/buttons.dart';
import 'package:washout/widgets/common.dart';

const log = String.fromEnvironment('API_LOG');
/// Optional comma-separated names, to save only some screens.
const only = String.fromEnvironment('ONLY');
const out = String.fromEnvironment('OUT', defaultValue: '../../screenshots');

class _Store implements TokenStore {
  String? t;
  final ready = Completer<void>();
  @override
  Future<String?> read() async { await ready.future; return t; }
  @override
  Future<void> write(String? v) async => t = v;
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

/// Shows the Google button. Signing in with it needs a real Google account.
class _Google implements GoogleAccounts {
  @override
  bool get ready => true;
  @override
  Future<String?> idToken() async => null;
  @override
  Future<void> forget() async {}
}

/// Stands in for the phone's fingerprint reader, which tests do not have.
class _Finger implements PhoneUnlock {
  UnlockResult result = UnlockResult.ok;
  @override
  Future<bool> available() async => true;
  @override
  Future<UnlockResult> check(String reason) async => result;
}

String emailCode(String email) => RegExp('email to ${RegExp.escape(email)}\\][^\\n]* code is (\\d{6})').allMatches(File(log).readAsStringSync()).last[1]!;
String codeFor(String phone) => RegExp('sms to ${RegExp.escape(phone)}\\] Your WashOut code is (\\d{6})').allMatches(File(log).readAsStringSync()).last[1]!;

void main() {
  testWidgets('screens', timeout: const Timeout(Duration(minutes: 8)), (t) async {
    HttpOverrides.global = null;
    debugDisableShadows = false;
    t.view.devicePixelRatio = 2;
    t.view.physicalSize = const Size(824, 1830);
    t.view.padding = const FakeViewPadding(top: 64, bottom: 32);
    t.view.viewPadding = const FakeViewPadding(top: 64, bottom: 32);
    await t.runAsync(() async {
      for (final (f, a) in [('Figtree', 'Figtree'), ('PhosphorRegular', 'Phosphor-Regular'), ('PhosphorFill', 'Phosphor-Fill'), ('PhosphorBold', 'Phosphor-Bold')]) {
        await (FontLoader(f)..addFont(Future.value(ByteData.sublistView(File('assets/fonts/$a.ttf').readAsBytesSync())))).load();
      }
      await Directory(out).create(recursive: true);
    });
    final client = IOClient(HttpClient()), staffClient = http.Client();
    final phone = '+2547000${(DateTime.now().millisecondsSinceEpoch ~/ 1000 % 100000).toString().padLeft(5, '0')}';
    final key = GlobalKey();
    final store = _Store(), finger = _Finger();
    final email = 'asha${DateTime.now().millisecondsSinceEpoch}@example.com';
    final state = AppState(Api(client: client, store: store), unlock: finger, google: _Google());

    Future<void> settle([int n = 8]) async {
      for (var i = 0; i < n; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
        await t.pump(const Duration(milliseconds: 120));
      }
    }
    Future<void> shot(String name) async {
      if (only.isNotEmpty && !only.split(',').contains(name)) return;
      await settle(4);
      final b = key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
      await t.runAsync(() async {
        final png = await (await b.toImage(pixelRatio: 2)).toByteData(format: ui.ImageByteFormat.png);
        await File('$out/$name.png').writeAsBytes(png!.buffer.asUint8List());
      });
      debugPrint('saved $name');
    }
    /// Waits for the server instead of guessing how long it takes.
    Future<void> until(String text) async {
      for (var i = 0; i < 40 && find.text(text).evaluate().isEmpty; i++) { await settle(2); }
      await settle(6);
    }
    Finder last(String s) => find.text(s).last;
    Future<void> tap(Finder f) async { await t.ensureVisible(f); await settle(2); await t.tap(f); await settle(); }
    Future<void> scroll(double dy) async { await t.drag(find.byType(ListView).last, Offset(0, dy)); await settle(4); }
    Future<void> back() async { await t.tap(find.byWidgetPredicate((w) => w is RoundIcon && w.label == 'Back').last); await settle(); }

    // The car wash side, through the same API and roles the dashboard will use.
    Future<Map<String, dynamic>> call(String path, Object body, [String? token]) async => (await t.runAsync(() async {
          final r = await staffClient.post(Uri.parse('$apiUrl$path'), headers: {'content-type': 'application/json', if (token != null) 'authorization': 'Bearer $token'}, body: jsonEncode(body));
          if (r.statusCode >= 400) throw StateError('$path ${r.statusCode} ${r.body}');
          return jsonDecode(r.body) as Map<String, dynamic>;
        }))!;

    Future<void> finish() async {
      client.close();
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 16));
      debugDisableShadows = true;
      t.view.reset();
    }

    await t.pumpWidget(RepaintBoundary(key: key, child: WashOutApp(state: state)));
    await t.pump();
    await settle(8);
    await shot('01-splash');
    store.ready.complete();
    await settle(6);
    await shot('02-sign-in');
    await t.enterText(find.byType(TextField).first, email);
    await settle(4);
    await shot('02b-sign-in-email');
    await t.enterText(find.byType(TextField).first, '');
    await settle(4);
    await tap(find.textContaining("Can't sign in?", findRichText: true));
    await shot('28-recover-account');
    await tap(last('I forgot my password'));
    await shot('29-forgot-password');
    await back(); await back();
    await tap(find.textContaining('New to WashOut?', findRichText: true));
    await t.enterText(find.byType(TextField).at(0), 'Asha Wanjiru');
    await t.enterText(find.byType(TextField).at(1), phone.replaceFirst('+254', '0'));
    await tap(find.byType(Checkbox));
    FocusManager.instance.primaryFocus?.unfocus();
    await shot('03-create-account');
    await t.enterText(find.byType(TextField).at(1), email);
    await settle(4);
    await t.enterText(find.byType(TextField).at(2), 'clean car 42');
    FocusManager.instance.primaryFocus?.unfocus();
    await shot('03b-create-account-email');
    await tap(last('Create account'));
    await shot('04b-check-email');
    await t.enterText(find.byType(TextField).last, emailCode(email));
    await until('Send code');
    await shot('30-add-phone');
    await t.enterText(find.byType(TextField).last, phone.replaceFirst('+254', '0'));
    await tap(last('Send code'));
    await shot('04-verify-code');
    await t.enterText(find.byType(TextField).last, codeFor(phone));
    await until('Turn on fingerprint');
    await shot('31-offer-fingerprint');
    await tap(last('Turn on fingerprint'));
    await settle(8);
    finger.result = UnlockResult.cancelled;
    state.lock();
    await settle(10);
    await shot('32-fingerprint-sign-in');
    finger.result = UnlockResult.ok;
    await tap(last('Use fingerprint'));
    await until('AutoSpa Kilimani');
    await shot('05-home');
    await tap(last('All areas'));
    await shot('21-choose-area');
    await t.tapAt(const Offset(200, 60)); await settle();
    await tap(last('Profile'));
    await shot('17-profile');
    await tap(last('Account details'));
    await shot('22-account-details');
    await tap(last('Email'));
    await shot('33-change-email');
    await back();
    await back();
    await tap(last('My vehicles'));
    await shot('06-vehicles-empty');
    await tap(last('Add vehicle'));
    for (final (i, v) in ['Toyota', 'Corolla', 'KDL 123A'].indexed) { await t.enterText(find.byType(TextField).at(i), v); }
    await tap(last('Choose'));
    await tap(last('Saloon'));
    await shot('07-add-vehicle');
    await tap(last('Add vehicle'));
    await settle(30);
    await shot('08-my-vehicles');
    await back();
    await tap(last('Home'));
    await tap(last('View all'));
    await shot('09-car-washes');
    await tap(last('Filters'));
    await shot('23-filters');
    await t.tapAt(const Offset(200, 60)); await settle();
    await tap(last('AutoSpa Kilimani'));
    await shot('10-car-wash-profile');
    await tap(last('Exterior wash'));
    await scroll(-420);
    final slot = find.byWidgetPredicate((w) => w is Text && RegExp(r'^\d+:\d\d [AP]M$').hasMatch(w.data ?? '') && w.style?.decoration != TextDecoration.lineThrough);
    await tap(slot.at(8));
    await shot('11-choose-service-and-time');
    await tap(last('Book wash'));
    await shot('12-review-booking');
    final thumb = find.byIcon(I.forward).last;
    final g = await t.startGesture(t.getCenter(thumb));
    await g.moveBy(const Offset(30, 0)); await g.moveBy(const Offset(110, 0)); await t.pump();
    await shot('12b-swiping');
    await g.moveBy(const Offset(300, 0)); await g.up();
    await settle(20);
    await shot('13-booking-confirmed');
    final reference = (find.textContaining('WO-').evaluate().last.widget as Text).data;
    await tap(last('View bookings'));
    await shot('14-my-bookings');
    await tap(last('Reschedule'));
    await shot('15-reschedule');
    await back();
    await tap(last('View details'));
    await scroll(-600);
    await tap(last('Cancel booking'));
    await shot('24-cancel-booking');
    await tap(last('Keep it'));
    await scroll(900);
    await back();
    const owner = '+254700000001';
    await call('/v1/auth/otp/request', {'phone': owner});
    final staff = (await call('/v1/auth/otp/verify', {'phone': owner, 'code': codeFor(owner)}))['accessToken'] as String;
    final id = (await t.runAsync(() async {
      final r = await staffClient.get(Uri.parse('$apiUrl/v1/business/bookings'), headers: {'authorization': 'Bearer $staff'});
      return ((jsonDecode(r.body) as Map)['items'] as List).firstWhere((b) => b['reference'] == reference)['id'] as String;
    }))!;
    for (final s in ['vehicle_received', 'washing']) { await call('/v1/business/bookings/$id/status', {'status': s}, staff); }
    state.touched();
    await settle(20);
    await tap(last('In progress'));
    await tap(last('View status'));
    await settle(10);
    await shot('16-booking-status');
    await back();
    await tap(last('Profile'));
    await tap(last('Notifications'));
    await shot('18-notifications');
    await back();
    await tap(last('Help and support'));
    await shot('19-help');
    await back();
    await tap(last('Privacy'));
    await shot('20-privacy');
    await back();
    if (!previewRelease2) return finish();
    await tap(last('Release 2 preview'));
    await tap(last('Payment'));
    await shot('25-preview-payment');
    await tap(last('Continue'));
    await shot('25b-preview-payment-overview');
    Future<void> pay() async { await t.drag(find.byIcon(I.forward).last, const Offset(400, 0)); await settle(12); }
    await pay();
    await shot('26-preview-processing');
    await tap(last('Show failed'));
    await shot('26c-preview-payment-failed');
    await tap(last('Try again'));
    await pay();
    await tap(last('Show paid'));
    await settle(8);
    await shot('26b-preview-payment-received');
    await tap(last('Done'));
    await tap(last('Release 2 preview'));
    await tap(last('Vehicle check-in'));
    await shot('27-preview-check-in');
    await finish();
  });
}
