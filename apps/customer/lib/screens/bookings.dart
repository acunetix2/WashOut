import 'dart:async';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import '../widgets/stars.dart';
import 'notifications.dart';
import 'provider_detail.dart';
import 'reviews.dart';
import 'shell.dart';
import 'vehicles.dart';
import 'wallet.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({super.key});
  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen> {
  final _loader = GlobalKey<LoaderState<List<Booking>>>();
  late final AppState _app = AppScope.read(context);
  int _tab = 0;
  static const _tabs = ['Upcoming', 'In progress', 'Completed', 'Cancelled'];
  bool _in(Booking b) => switch (_tab) { 0 => b.isUpcoming, 1 => b.isInProgress, 2 => b.isDone, _ => b.isCancelled };

  @override
  Widget build(BuildContext context) => WashPage(
        back: false, title: 'My bookings', subtitle: 'See and manage your car washes',
        trailing: BellButton(onTap: () => Navigator.push(context, screenRoute(const NotificationsScreen()))),
        onRefresh: () async => _loader.currentState?.reload(),
        children: [
          ChoiceChips(_tabs, value: _tab, onChanged: (i) => setState(() => _tab = i)),
          const SizedBox(height: Space.md),
          Loader<List<Booking>>(
            key: _loader, refreshOn: _app.changes, skeleton: const SkeletonList(height: 200, count: 2),
            load: () async => [for (final b in (await _app.api.get('/v1/bookings') as Json)['items'] as List) Booking(b as Json)],
            builder: (context, all) {
              final items = all.where(_in).toList();
              if (_tab == 0) items.sort((a, b) => a.startsAt.compareTo(b.startsAt));
              if (items.isEmpty) {
                return _tab == 0
                    ? StatePanel(photo: 'wash_foam.jpg', title: 'No upcoming bookings', message: 'Find a car wash and pick a time.', action: 'Find a car wash', onAction: () => Shell.openHome(context))
                    : StatePanel(icon: I.calendar, title: 'Nothing here yet', message: 'No ${_tabs[_tab].toLowerCase()} bookings.');
              }
              return Column(children: [for (final (i, b) in items.indexed) EnterUp(key: ValueKey(b.id), index: i, child: Padding(padding: const EdgeInsets.only(bottom: Space.md), child: _BookingCard(b)))]);
            },
          ),
        ],
      );
}

/// Opens the car wash with this booking's vehicle and services already chosen.
void bookAgain(BuildContext context, Booking b) => Navigator.push(context, screenRoute(ProviderScreen(id: b.providerId, again: b)));

class _BookingCard extends StatelessWidget {
  const _BookingCard(this.b);
  final Booking b;
  @override
  Widget build(BuildContext context) {
    void open() => Navigator.push(context, screenRoute(BookingScreen(id: b.id, preview: b)));
    Widget cell(IconData i, String a, String? c) => Expanded(child: Padding(padding: const EdgeInsets.symmetric(horizontal: 4), child: Column(children: [
          Icon(i, size: 20, color: C.heading), const SizedBox(height: 4), Text(a, textAlign: TextAlign.center, style: T.label), if (c != null) Text(c, textAlign: TextAlign.center, style: T.caption),
        ])));
    return AppCard(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ProviderPhoto(b.photoUrl, width: 104, height: 76), const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(b.providerName, style: T.strong.copyWith(fontWeight: FontWeight.w700)), const SizedBox(height: 4), PlaceLine(area: b.area), const SizedBox(height: 6), Pill.status(b.status),
          ])),
        ]),
        const Divider(height: Space.lg, color: C.border),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          cell(I.car, b.vehicleLabel, b.registration), cell(kindIcon(b.services.first.kind), b.serviceNames, kes(b.totalKes)), cell(I.calendar, shortDate(b.startsAt), timeOf(b.startsAt)),
        ]),
        const SizedBox(height: Space.md),
        Row(children: [
          Expanded(child: WashButton(b.isInProgress ? 'View status' : 'View details', compact: true, look: ButtonLook.outline, onPressed: open)),
          if (b.isDone || b.isCancelled) ...[const SizedBox(width: 12), Expanded(child: WashButton('Book again', compact: true, onPressed: () => bookAgain(context, b)))],
          if (b.canReschedule) ...[const SizedBox(width: 12), Expanded(child: WashButton('Reschedule', compact: true, onPressed: () => Navigator.push(context, screenRoute(RescheduleScreen(b)))))],
        ]),
      ]),
    );
  }
}

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, required this.id, this.preview});
  final String id;
  final Booking? preview;
  @override
  State<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends State<BookingScreen> with WidgetsBindingObserver {
  late final AppState _app = AppScope.read(context);
  late Booking? _b = widget.preview;
  Object? _error;
  bool _cancelling = false;
  Timer? _poll;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Status changes come from the car wash, so check again while this screen is open.
    _poll = Timer.periodic(const Duration(seconds: 15), (_) { if (_b != null && !_b!.isDone && !_b!.isCancelled) _load(); });
    WidgetsBinding.instance.addPostFrameCallback((_) { _app.changes.addListener(_load); _load(); });
  }

  @override
  void dispose() { _poll?.cancel(); _app.changes.removeListener(_load); WidgetsBinding.instance.removeObserver(this); super.dispose(); }
  @override
  void didChangeAppLifecycleState(AppLifecycleState s) { if (s == AppLifecycleState.resumed) _load(); }

  Future<void> _load() async {
    try {
      final b = Booking(await _app.api.get('/v1/bookings/${widget.id}') as Json);
      if (!mounted) return;
      final moved = _b != null && _b!.status != b.status;
      setState(() { _b = b; _error = null; });
      _app.wallet?.sync([b]);
      if (moved) _app.touched();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _cancel() async {
    if (!await confirm(context, 'Cancel this booking?', 'Your time at ${_b!.providerName} will be released.', 'Cancel booking') || !mounted) return;
    setState(() => _cancelling = true);
    try {
      final b = Booking(await _app.api.post('/v1/bookings/${widget.id}/cancel') as Json);
      if (mounted) setState(() => _b = b);
      _app.wallet?.sync([b]);
      _app.touched();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message);
    } finally {
      if (mounted) setState(() => _cancelling = false);
    }
  }

  Future<void> _launch(Uri u) async {
    if (!await launchUrl(u, mode: LaunchMode.externalApplication).catchError((_) => false) && mounted) toast(context, "Couldn't open that on this phone.");
  }

  @override
  Widget build(BuildContext context) {
    final b = _b;
    return WashPage(
      title: b == null ? 'Booking' : b.providerName, subtitle: b?.reference, onRefresh: _load,
      footer: b?.canReschedule == true ? WashButton('Reschedule', onPressed: () => Navigator.push(context, screenRoute(RescheduleScreen(b!))))
          : b != null && (b.isDone || b.isCancelled) ? WashButton('Book again', icon: I.calendar, onPressed: () => bookAgain(context, b)) : null,
      children: [
        if (b == null) _error == null ? const SkeletonList() : StatePanel.error(_error!, _load)
        else ...[
          if (_error != null) InlineError(messageOf(_error!)),
          BookingPayment(b),
          if (b.isDone) _YourReview(b),
          AppCard(child: StatusTimeline(b)),
          const SizedBox(height: Space.md),
          const SectionTitle('Details'),
          AppCard(child: Column(children: [
            DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', '${timeOf(b.startsAt)} – ${timeOf(b.endsAt)}'),
            DetailRow(I.car, 'Vehicle', '${b.vehicleLabel}\n${b.registration}'), DetailRow(I.pin, 'Address', b.address),
            const Divider(color: C.border),
            for (final s in b.services) DetailRow(kindIcon(s.kind), s.name, kes(s.priceKes)),
            if (b.rewardKes > 0) DetailRow(I.gift, 'Free wash', '-${kes(b.rewardKes)}'),
            const Divider(color: C.border),
            MergeSemantics(child: Row(children: [Expanded(child: Text('Total', style: T.strong)), Text(kes(b.totalKes), style: T.title)])),
          ])),
          const SizedBox(height: Space.md),
          Row(children: [
            Expanded(child: WashButton('Call', compact: true, icon: I.phone, look: ButtonLook.outline, onPressed: () => _launch(Uri(scheme: 'tel', path: b.providerPhone)))), const SizedBox(width: 12),
            Expanded(child: WashButton('Directions', compact: true, icon: I.directions, look: ButtonLook.outline, onPressed: () => _launch(Uri.parse('geo:${b.lat},${b.lng}?q=${b.lat},${b.lng}(${Uri.encodeComponent(b.providerName)})')))),
          ]),
          if (b.canCancel) ...[const SizedBox(height: 12), WashButton('Cancel booking', look: ButtonLook.danger, loading: _cancelling, onPressed: _cancel)]
          else if (b.isUpcoming) Padding(padding: const EdgeInsets.only(top: Space.md), child: Text('To change this booking, call the car wash.', style: T.small, textAlign: TextAlign.center)),
        ],
      ],
    );
  }
}

class _YourReview extends StatelessWidget {
  const _YourReview(this.b);
  final Booking b;
  @override
  Widget build(BuildContext context) {
    final r = b.review;
    void open() => Navigator.push(context, screenRoute(RateScreen(b)));
    if (r == null) {
      // The server closes reviews 30 days after the wash.
      if (DateTime.now().difference(b.events.lastOrNull?.at ?? b.endsAt).inDays >= 30) return const SizedBox();
      return Padding(padding: const EdgeInsets.only(bottom: Space.md), child: AppCard(onTap: open, child: Row(children: [const Icon(I.starOn, size: 28, color: C.primary), const SizedBox(width: Space.md),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('How was your wash?', style: T.strong), Text('Leave a review for other drivers', style: T.small)])), const Icon(I.right, size: 20, color: C.heading)])));
    }
    return Padding(padding: const EdgeInsets.only(bottom: Space.md), child: AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [Expanded(child: Text('Your review', style: T.strong)), if (r.reply == null) TextButton(onPressed: open, child: Text('Change', style: T.label))]),
      Align(alignment: Alignment.centerLeft, child: Stars(r.stars)), if (r.comment != null) Padding(padding: const EdgeInsets.only(top: Space.sm), child: Text(r.comment!, style: T.body)), if (r.reply != null) ReviewReply(r.reply!),
    ])));
  }
}

/// The steps of a wash. Finished steps show a tick and time; the current one is named "Now".
class StatusTimeline extends StatelessWidget {
  const StatusTimeline(this.b, {super.key});
  final Booking b;
  static const _order = ['pending_confirmation', 'confirmed', 'vehicle_received', 'waiting', 'washing', 'quality_inspection', 'completed', 'ready_for_collection', 'collected'];
  static const _optional = {'pending_confirmation', 'waiting', 'quality_inspection'};
  @override
  Widget build(BuildContext context) {
    final times = {for (final e in b.events) e.status: e.at};
    final now = _order.indexOf(b.status);
    final steps = b.isCancelled ? [..._order.where(times.containsKey), 'cancelled'] : [for (final s in _order) if (!_optional.contains(s) || times.containsKey(s)) s];
    return Column(children: [
      for (final (i, s) in steps.indexed)
        _Step(s, at: b.isCancelled || _order.indexOf(s) <= now ? times[s] : null, done: b.isCancelled || _order.indexOf(s) < now || b.isDone, current: s == b.status && !b.isDone, last: i == steps.length - 1),
    ]);
  }
}

class _Step extends StatelessWidget {
  const _Step(this.status, {required this.at, required this.done, required this.current, required this.last});
  final String status;
  final DateTime? at;
  final bool done, current, last;
  @override
  Widget build(BuildContext context) {
    final (label, icon, _, _) = statusLook(status);
    final bad = status == 'cancelled', d = motion(context, Motion.screen);
    final reached = done || current;
    return MergeSemantics(child: Semantics(
      value: bad ? null : current ? 'now' : done ? 'done' : 'not yet',
      child: IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Column(children: [
          AnimatedContainer(duration: d, curve: Curves.easeOut, width: 32, height: 32,
              decoration: BoxDecoration(shape: BoxShape.circle, color: bad ? C.danger : current ? C.primary : done ? C.successText : C.card, border: reached ? null : Border.all(color: C.fieldBorder, width: 1.5)),
              child: status == 'washing' && current ? const Center(child: WashLoader(size: 28, water: C.onPrimary, arc: Colors.white, label: null)) : AnimatedSwitcher(duration: d, child: Icon(bad ? I.close : done ? I.check : icon, key: ValueKey((done, current)), size: 16, color: current && !bad ? C.onPrimary : reached ? Colors.white : C.secondary))),
          if (!last) Expanded(child: Container(width: 2, constraints: const BoxConstraints(minHeight: 20), color: C.border, alignment: Alignment.topCenter,
              child: TweenAnimationBuilder(tween: Tween(begin: 0.0, end: done ? 1.0 : 0.0), duration: d, curve: Curves.easeOut,
                  builder: (_, v, _) => Transform.scale(scaleY: v, alignment: Alignment.topCenter, child: const SizedBox.expand(child: ColoredBox(color: C.successText)))))),
        ]),
        const SizedBox(width: Space.md),
        Expanded(child: Padding(padding: EdgeInsets.only(top: 5, bottom: last ? 0 : Space.md), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(label, style: reached ? T.strong : T.body)),
          if (current && !bad) const Pill('Now', I.clock, C.heading, C.primarySoft)
          else if (at != null) Text(timeOf(at!), style: T.small),
        ]))),
      ])),
    ));
  }
}

class RescheduleScreen extends StatefulWidget {
  const RescheduleScreen(this.booking, {super.key});
  final Booking booking;
  @override
  State<RescheduleScreen> createState() => _RescheduleScreenState();
}

class _RescheduleScreenState extends State<RescheduleScreen> {
  final _slots = GlobalKey<SlotPickerState>();
  late final AppState _app = AppScope.read(context);
  DateTime? _time;
  bool _busy = false;
  String? _error;
  Future<void> _move() async {
    final nav = Navigator.of(context);
    setState(() { _busy = true; _error = null; });
    try {
      final b = Booking(await _app.api.post('/v1/bookings/${widget.booking.id}/reschedule', {'startsAt': _time!.toUtc().toIso8601String()}) as Json);
      if (mounted) toast(context, b.status == 'confirmed' ? 'Moved to ${dateOf(b.startsAt)}, ${timeOf(b.startsAt)}.' : 'New time sent to the car wash.');
      _app.touched();
      nav.pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() { _busy = false; _error = e.message; });
      if (!e.offline) { setState(() => _time = null); _slots.currentState?.reload(); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking;
    return WashPage(
      title: 'Reschedule', subtitle: '${b.providerName} • ${b.serviceNames}',
      footer: Column(mainAxisSize: MainAxisSize.min, children: [InlineError(_error), WashButton('Move booking', loading: _busy, onPressed: _time == null ? null : _move)]),
      children: [
        AppCard(child: Column(children: [DetailRow(I.calendar, 'Current', '${dateOf(b.startsAt)}\n${timeOf(b.startsAt)}'), if (_time != null) DetailRow(I.forward, 'New', '${dateOf(_time!)}\n${timeOf(_time!)}')])),
        const SizedBox(height: Space.md),
        Loader<Provider>(
          load: () async => Provider(await _app.api.get('/v1/providers/${b.providerId}', auth: false) as Json), skeleton: const SkeletonList(count: 1, height: 100),
          builder: (_, p) => SlotPicker(key: _slots, windowDays: p.bookingWindowDays, value: _time, onChanged: (t) => setState(() => _time = t),
              load: (d) => _app.api.get('/v1/bookings/${b.id}/slots', query: {'date': isoDate(d)})),
        ),
        const SizedBox(height: Space.md),
        Text('The price stays ${kes(b.totalKes)}.', style: T.small),
      ],
    );
  }
}
