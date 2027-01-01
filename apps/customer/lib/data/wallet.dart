import 'dart:async';
import 'package:flutter/foundation.dart';
import 'api.dart';
import 'format.dart';
import 'models.dart';

enum PayWith {
  mpesa('M-Pesa', 'Approve on your phone'),
  card('Card', 'Visa or Mastercard'),
  cash('At the car wash', 'Pay when you arrive');

  const PayWith(this.label, this.note);
  final String label, note;
}

/// [atWash] means the customer chose to pay on arrival, so WashOut has not taken anything.
enum PayState { waiting, paid, failed, atWash, refunding, refunded }

class Payment {
  const Payment({required this.id, required this.reference, required this.booking, required this.amountKes, required this.method, required this.state, required this.at, this.phone, this.checkoutUrl, this.paidAt, this.refundStartedAt, this.refundedAt});
  factory Payment.fromJson(Json j) {
    DateTime? when(String k) => j[k] == null ? null : DateTime.parse(j[k] as String);
    return Payment(
      id: j['id'], reference: j['reference'], booking: Booking(j['booking'] as Json), amountKes: j['amountKes'], method: PayWith.values.byName(j['method'] as String),
      state: j['status'] == 'at_wash' ? PayState.atWash : PayState.values.byName(j['status'] as String), at: when('createdAt')!, phone: j['phone'], checkoutUrl: j['checkoutUrl'],
      paidAt: when('paidAt'), refundStartedAt: when('refundStartedAt'), refundedAt: when('refundedAt'),
    );
  }
  final String id;

  /// What the customer sees on the receipt.
  final String reference;
  final Booking booking;
  final int amountKes;
  final PayWith method;
  final PayState state;
  final DateTime at;
  final String? phone;

  /// Paystack's page for typing the card, while the payment is waiting.
  final String? checkoutUrl;
  final DateTime? paidAt, refundStartedAt, refundedAt;
  bool get isRefund => state == PayState.refunding || state == PayState.refunded;
  bool get hasReceipt => paidAt != null;

  Payment to(PayState s, DateTime now) => Payment(
        id: id, reference: reference, booking: booking, amountKes: amountKes, method: method, state: s, at: at, phone: phone,
        paidAt: s == PayState.paid ? now : paidAt, refundStartedAt: s == PayState.refunding ? now : refundStartedAt, refundedAt: s == PayState.refunded ? now : refundedAt,
      );
}

/// What the screens need from payments: [ApiWallet] in the real app, [PracticeWallet] for trying the screens.
abstract class Wallet extends ChangeNotifier {
  /// Whether customers can pay in the app now. The WashOut team decides this in Controls.
  bool get open;

  /// True when nothing here moves real money. Every screen says so.
  bool get practice;

  /// Newest first.
  List<Payment> get payments;
  bool get visible => open || payments.isNotEmpty;

  PayWith _preferred = PayWith.mpesa;
  PayWith get preferred => _preferred;
  set preferred(PayWith m) { _preferred = m; notifyListeners(); }
  String? _phone;
  String? get mpesaPhone => _phone;
  set mpesaPhone(String? p) { _phone = p; notifyListeners(); }

  /// Starts a payment, or returns the one already waiting or paid. Throws [ApiException] when it could not start.
  Future<Payment> pay(Booking b, PayWith method, {String? phone});

  /// Loads everything again. Throws [ApiException].
  Future<void> refresh();

  /// Asks how one waiting payment stands. Problems are ignored, because it is asked again soon.
  Future<void> follow(String id);

  /// Tells the wallet what the bookings look like now, so a cancelled one shows its refund.
  void sync(Iterable<Booking> bookings);

  /// Forgets everything when the customer signs out.
  @mustCallSuper
  void clear() {
    _preferred = PayWith.mpesa;
    _phone = null;
    notifyListeners();
  }

  Payment? byId(String id) => payments.where((p) => p.id == id).firstOrNull;
  Payment? latestFor(String bookingId) => payments.where((p) => p.booking.id == bookingId).firstOrNull;

  /// A booking can be paid once the car wash has confirmed it, until the vehicle is collected.
  bool canPay(Booking b) {
    if (!open || !b.payInApp || b.status == 'pending_confirmation' || b.isCancelled || b.isDone) return false;
    final s = latestFor(b.id)?.state;
    return s == null || s == PayState.failed || s == PayState.atWash;
  }

  /// Still to pay in the app. Leaves out bookings the customer will pay for on arrival.
  bool isDue(Booking b) => canPay(b) && latestFor(b.id)?.state != PayState.atWash;
}

/// The customer's payments on the WashOut server, which is the only one that talks to Paystack.
class ApiWallet extends Wallet {
  ApiWallet(this._api);
  final Api _api;
  List<Payment> _payments = const [];
  bool _open = false, _test = false;
  int _session = 0;

  @override
  bool get open => _open;
  @override
  bool get practice => _test;
  @override
  List<Payment> get payments => _payments;

  @override
  Future<void> refresh() async {
    final session = _session, j = await _api.get('/v1/wallet') as Json;
    // Signed out while this was loading: the answer belongs to someone else now.
    if (session != _session) return;
    _open = j['open'] as bool;
    _test = j['test'] as bool;
    _payments = [for (final p in j['items'] as List) Payment.fromJson(p as Json)];
    notifyListeners();
  }

  void _put(Payment p) {
    _payments = [p, for (final x in _payments) if (x.id != p.id) x]..sort((a, b) => b.at.compareTo(a.at));
    notifyListeners();
  }

  @override
  Future<Payment> pay(Booking b, PayWith method, {String? phone}) async {
    final session = _session;
    final p = Payment.fromJson(await _api.post('/v1/bookings/${b.id}/pay', {'method': method.name, 'phone': ?(method == PayWith.mpesa ? phone : null), 'expectedKes': b.totalKes}) as Json);
    if (session == _session) {
      // The server drops an earlier "pay on arrival" when the customer pays in the app.
      _payments = [for (final x in _payments) if (x.booking.id != b.id || x.state != PayState.atWash) x];
      _put(p);
    }
    return p;
  }

  @override
  Future<void> follow(String id) async {
    final session = _session;
    try {
      final p = Payment.fromJson(await _api.get('/v1/payments/$id') as Json);
      if (session == _session && byId(id)?.state != p.state) _put(p);
    } on ApiException { /* Asked again in a few seconds. */ }
  }

  @override
  void sync(Iterable<Booking> bookings) {
    final stale = bookings.any((b) => b.isCancelled && _payments.any((p) => p.booking.id == b.id && (p.state == PayState.paid || p.state == PayState.atWash)));
    if (stale) refresh().catchError((_) {}, test: (e) => e is ApiException);
  }

  @override
  void clear() {
    _session++;
    _payments = const [];
    _open = false;
    super.clear();
  }
}

/// Payments kept in the phone's memory for trying the screens. No money moves and nothing is sent anywhere.
class PracticeWallet extends Wallet {
  PracticeWallet({this.payTakes = const Duration(seconds: 6), this.refundTakes = const Duration(seconds: 20)});
  final Duration payTakes, refundTakes;
  final _payments = <Payment>[];
  final _timers = <String, Timer>{};
  final _cancelled = <String>{};
  int _count = 0;

  @override
  bool get open => true;
  @override
  Future<void> refresh() async {}
  @override
  Future<void> follow(String id) async {}

  @override
  bool get practice => true;
  @override
  List<Payment> get payments => List.unmodifiable(_payments);
  @override
  Future<Payment> pay(Booking b, PayWith method, {String? phone}) async {
    final last = latestFor(b.id);
    // Paying twice for one booking must not be possible, however the customer got here.
    if (last != null && !canPay(b)) return last;
    if (last?.state == PayState.atWash) _payments.remove(last);
    final id = 'PRACTICE-${(++_count).toString().padLeft(4, '0')}';
    final p = Payment(id: id, reference: id, booking: b, amountKes: b.totalKes, method: method,
        state: method == PayWith.cash ? PayState.atWash : PayState.waiting, at: DateTime.now(), phone: method == PayWith.mpesa ? phone : null);
    _payments.insert(0, p);
    if (p.state == PayState.waiting) _later(p.id, payTakes, () => finish(p.id, paid: true));
    notifyListeners();
    return p;
  }

  /// Practice only: ends a waiting payment now, so both results can be seen.
  void finish(String id, {required bool paid}) {
    if (byId(id)?.state != PayState.waiting) return;
    _move(id, paid ? PayState.paid : PayState.failed);
    _refundCancelled();
    notifyListeners();
  }

  @override
  void sync(Iterable<Booking> bookings) {
    _cancelled.addAll([for (final b in bookings) if (b.isCancelled) b.id]);
    if (_refundCancelled()) notifyListeners();
  }

  bool _refundCancelled() {
    final before = _payments.length;
    _payments.removeWhere((p) => p.state == PayState.atWash && _cancelled.contains(p.booking.id));
    final due = [for (final p in _payments) if (p.state == PayState.paid && _cancelled.contains(p.booking.id)) p.id];
    for (final id in due) {
      _move(id, PayState.refunding);
      _later(id, refundTakes, () { _move(id, PayState.refunded); notifyListeners(); });
    }
    return due.isNotEmpty || before != _payments.length;
  }

  void _move(String id, PayState s) {
    _timers.remove(id)?.cancel();
    final i = _payments.indexWhere((p) => p.id == id);
    _payments[i] = _payments[i].to(s, DateTime.now());
  }

  void _later(String id, Duration d, VoidCallback f) => _timers[id] = Timer(d, f);

  @override
  void clear() {
    for (final t in _timers.values) { t.cancel(); }
    _timers.clear();
    _payments.clear();
    _cancelled.clear();
    super.clear();
  }

  @override
  void dispose() {
    for (final t in _timers.values) { t.cancel(); }
    super.dispose();
  }
}

/// The receipt as plain text, for sending to someone.
String receiptText(Payment p, {required bool practice}) => [
      if (practice) 'PRACTICE RECEIPT. No money was paid.',
      'WashOut receipt ${p.reference}',
      '${p.booking.providerName}, ${p.booking.area}',
      for (final s in p.booking.services) '${s.name}: ${kes(s.priceKes)}',
      'Total: ${kes(p.amountKes)}',
      'Paid with ${p.method.label} on ${dateOf(p.paidAt!)}, ${timeOf(p.paidAt!)}',
      if (p.refundedAt case final t?) 'Refunded on ${dateOf(t)}, ${timeOf(t)}' else if (p.isRefund) 'Refund on its way',
      'Booking ${p.booking.reference}, ${p.booking.registration}',
    ].join('\n');
