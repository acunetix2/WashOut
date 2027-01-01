import 'dart:math';
import 'package:flutter/material.dart';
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
import 'provider_detail.dart';
import 'shell.dart';
import 'wallet.dart';

enum ReviewResult { chooseAgain }

String _uuid() {
  final r = Random.secure(), b = List.generate(16, (_) => r.nextInt(256));
  b[6] = b[6] & 0x0f | 0x40;
  b[8] = b[8] & 0x3f | 0x80;
  final h = b.map((x) => x.toRadixString(16).padLeft(2, '0')).join();
  return '${h.substring(0, 8)}-${h.substring(8, 12)}-${h.substring(12, 16)}-${h.substring(16, 20)}-${h.substring(20)}';
}

class ReviewScreen extends StatefulWidget {
  const ReviewScreen({super.key, required this.provider, required this.vehicle, required this.services, required this.startsAt, this.card});
  final StampCard? card;
  final Provider provider;
  final Vehicle vehicle;
  final List<Service> services;
  final DateTime startsAt;
  @override
  State<ReviewScreen> createState() => _ReviewScreenState();
}

class _ReviewScreenState extends State<ReviewScreen> {
  /// The same key is sent on every retry, so a dropped connection can't book twice.
  final _key = _uuid();
  late final int _full = widget.services.fold(0, (n, s) => n + s.prices[widget.vehicle.categoryId]!);
  late final int _off = (widget.card?.freeWashes ?? 0) > 0 ? min(_full, widget.card!.maxKes) : 0;
  late bool _free = _off > 0;
  int get _total => _free ? _full - _off : _full;
  bool _busy = false, _mustGoBack = false;
  String? _error;

  Future<void> _book() async {
    final app = AppScope.read(context), nav = Navigator.of(context);
    setState(() { _busy = true; _error = null; });
    try {
      final b = Booking(await app.api.post('/v1/bookings', {
        'providerId': widget.provider.id, 'vehicleId': widget.vehicle.id, 'serviceIds': [for (final s in widget.services) s.id],
        'startsAt': widget.startsAt.toUtc().toIso8601String(), 'expectedTotalKes': _total, 'requestKey': _key, if (_free) 'useReward': true,
      }) as Json);
      app.touched();
      nav.pushAndRemoveUntil(screenRoute(BookedScreen(b)), (r) => r.isFirst);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false; _error = e.message;
          if (e.code == 'NO_REWARD') _free = false;
          _mustGoBack = const {'SLOT_UNAVAILABLE', 'OUTSIDE_HOURS', 'PRICE_CHANGED', 'SERVICE_UNAVAILABLE', 'NOT_FOUND'}.contains(e.code);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.provider, v = widget.vehicle;
    return PopScope(
      canPop: !_busy,
      child: WashPage(
        title: 'Review booking', subtitle: 'Check the details before you book',
        footer: Column(mainAxisSize: MainAxisSize.min, children: [
          InlineError(_error),
          _mustGoBack ? WashButton('Update booking', onPressed: () => Navigator.pop(context, ReviewResult.chooseAgain)) : SwipeButton('Swipe to book wash', action: 'Book wash', icon: I.forward, loading: _busy, onConfirm: _book),
        ]),
        children: [
          AppCard(child: Column(children: [
            Row(children: [ProviderPhoto(p.photoUrl, width: 112, height: 72), const SizedBox(width: Space.md),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(p.name, style: T.strong.copyWith(fontWeight: FontWeight.w700)), const SizedBox(height: 4), PlaceLine(area: p.area, km: p.distanceKm)]))]),
            const Divider(height: Space.lg, color: C.border),
            for (final s in widget.services) Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [
              Icon(kindIcon(s.kind), size: 24, color: C.heading), const SizedBox(width: Space.md),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(s.name, style: T.strong), Text(s.inclusions, style: T.small)])),
              const SizedBox(width: Space.sm), Text(kes(s.prices[v.categoryId]!), style: T.strong),
            ])),
            const Divider(height: Space.lg, color: C.border),
            if (_off > 0) SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('Use your free wash', style: T.strong), subtitle: Text('Takes off ${kes(_off)}', style: T.small), value: _free, activeTrackColor: C.successText, onChanged: _busy ? null : (v) => setState(() => _free = v)),
            MergeSemantics(child: Row(children: [Expanded(child: Text('Total', style: T.strong)), Text(kes(_total), style: T.title)])),
          ])),
          const SizedBox(height: Space.md),
          const SectionTitle('Booking details'),
          AppCard(child: Column(children: [
            DetailRow(I.calendar, 'Date', dateOf(widget.startsAt)), DetailRow(I.clock, 'Time', timeOf(widget.startsAt)),
            DetailRow(I.car, 'Vehicle', '${v.name}\n${v.registration}'),
          ])),
          const SizedBox(height: Space.md),
          BookingTerms(p),
          Text(_total == 0 ? 'Nothing to pay. This wash is free.' : AppScope.read(context).wallet?.open != true ? 'No payment is taken in the app.' : 'You can pay after the car wash confirms.', style: T.small),
        ],
      ),
    );
  }
}

class BookedScreen extends StatelessWidget {
  const BookedScreen(this.booking, {super.key});
  final Booking booking;
  @override
  Widget build(BuildContext context) {
    final b = booking, waiting = b.status == 'pending_confirmation';
    final home = WashButton('Back to home', look: ButtonLook.outline, compact: true, onPressed: () => Shell.openHome(context));
    final view = WashButton('View bookings', compact: true, onPressed: () => Shell.openBookings(context));
    final big = MediaQuery.textScalerOf(context).scale(1) > 1.4;
    return Scaffold(
      body: Stack(children: [
        const Positioned(left: 0, right: 0, bottom: 0, height: 96, child: EnterUp(delayMs: 200, child: Swoosh(SwooshKind.footer))),
        SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, 96), children: [
          const WashHeader(back: false), const SizedBox(height: Space.md),
          Center(child: ResultMark(waiting: waiting)),
          const SizedBox(height: Space.md),
          Semantics(liveRegion: true, header: true, child: RevealText(waiting ? 'Booking requested' : 'Booking confirmed', style: T.display, align: TextAlign.center, delayMs: 250)),
          const SizedBox(height: Space.sm),
          RevealText(waiting ? "${b.providerName} will confirm it. We'll let you know." : 'See you at ${b.providerName}.', style: T.body, align: TextAlign.center, delayMs: 350),
          const SizedBox(height: Space.lg),
          EnterUp(delayMs: 350, child: AppCard(child: Column(children: [
            DetailRow(I.ticket, 'Booking ID', b.reference), DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', timeOf(b.startsAt)),
            DetailRow(I.car, 'Service', b.serviceNames), DetailRow(I.pin, 'Location', b.address),
          ]))),
          const SizedBox(height: Space.md),
          BookingPayment(b),
          const SizedBox(height: Space.sm),
          EnterUp(delayMs: 420, child: big ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [view, const SizedBox(height: 12), home])
              : Row(children: [Expanded(child: home), const SizedBox(width: 12), Expanded(child: view)])),
        ])),
      ]),
    );
  }
}
