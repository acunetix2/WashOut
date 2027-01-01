import 'dart:async';
import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/photos.dart';
import '../widgets/stars.dart';
import 'home.dart';
import 'review.dart';
import 'reviews.dart';
import 'vehicles.dart';

class ProviderScreen extends StatefulWidget {
  const ProviderScreen({super.key, required this.id, this.preview, this.again});
  final String id;
  /// A past booking to repeat: its vehicle and services start chosen.
  final Booking? again;
  final Provider? preview;
  @override
  State<ProviderScreen> createState() => _ProviderScreenState();
}

class _ProviderScreenState extends State<ProviderScreen> {
  late final AppState _app = AppScope.read(context);
  final _slots = GlobalKey<SlotPickerState>();
  Provider? _p;
  List<Vehicle> _vehicles = [];
  String? _vehicleId;
  final _chosen = <String>{};
  DateTime? _time;
  Object? _error;
  bool _started = false, _saved = false;
  late Booking? _again = widget.again;
  StampCard? _card;
  List<Review> _reviews = [];
  List<int>? _counts;
  double? _average;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!_started) { _started = true; _load(); }
  }

  Future<void> _load() async {
    setState(() => _error = null);
    try {
      final (p, v) = await (
        _app.api.get('/v1/providers/${widget.id}', auth: false, query: {if (_app.position case final at?) ...{'lat': '${at.lat}', 'lng': '${at.lng}'}}),
        _app.api.get('/v1/vehicles'),
      ).wait;
      if (!mounted) return;
      setState(() {
        _p = Provider(p as Json);
        _vehicles = [for (final x in (v as Json)['items'] as List) Vehicle(x as Json)];
        if (!_vehicles.any((x) => x.id == _vehicleId)) _vehicleId = _vehicles.firstOrNull?.id;
        _chosen.retainWhere((id) => _p!.services.any((s) => s.id == id));
        if (_again case final b?) {
          _again = null;
          _vehicleId = _vehicles.where((v) => v.registration == b.registration).firstOrNull?.id ?? _vehicleId;
          // Services the car wash has stopped offering, or no longer does for this vehicle, are left out.
          _chosen.addAll([for (final s in _p!.services) if (b.services.any((x) => x.serviceId == s.id) && _price(s) != null) s.id]);
        }
      });
      _slots.currentState?.reload();
      _extras();
    } on ParallelWaitError catch (e) {
      final errors = e.errors as (Object?, Object?);
      if (mounted) setState(() => _error = _root(errors.$1 ?? errors.$2));
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// Reviews, stamps and the heart. The page works without them, so a failure here stays quiet.
  Future<void> _extras() async {
    Future<Json?> ask(String path, {bool auth = true}) async { try { return await _app.api.get(path, auth: auth) as Json; } on ApiException { return null; } }
    final p = _p!;
    final (fav, card, reviews) = await (
      ask('/v1/favourites'),
      p.loyaltyEvery == null ? Future<Json?>.value() : ask('/v1/providers/${p.id}/loyalty'),
      p.reviewCount == 0 ? Future<Json?>.value() : ask('/v1/providers/${p.id}/reviews', auth: false),
    ).wait;
    if (!mounted) return;
    setState(() {
      if (fav != null) _saved = (fav['items'] as List).any((x) => (x as Json)['id'] == p.id);
      _card = card?['card'] == null ? null : StampCard(card!['card'] as Json);
      _reviews = [for (final x in (reviews?['items'] as List? ?? const []).take(3)) Review(x as Json)];
      _counts = (reviews?['counts'] as List?)?.cast<int>();
      _average = (reviews?['average'] as num?)?.toDouble();
    });
  }

  Future<void> _save() async {
    final on = !_saved;
    setState(() => _saved = on);
    try {
      on ? await _app.api.put('/v1/favourites/${widget.id}', {}) : await _app.api.delete('/v1/favourites/${widget.id}');
      if (mounted) toast(context, on ? 'Added to favourites.' : 'Removed from favourites.');
    } on ApiException catch (e) { if (mounted) { setState(() => _saved = !on); toast(context, e.message); } }
  }

  static Object _root(Object? e) => switch (e) { AsyncError(:final error) => error, null => 'error', _ => e };
  Vehicle? get _vehicle => _vehicles.where((v) => v.id == _vehicleId).firstOrNull;
  int? _price(Service s) => _vehicle == null ? null : s.prices[_vehicle!.categoryId];
  List<Service> get _picked => _p!.services.where((s) => _chosen.contains(s.id)).toList();

  Future<void> _addVehicle() async {
    final v = await Navigator.push(context, screenRoute<Vehicle>(const VehicleFormScreen()));
    if (v == null || !mounted) return;
    setState(() { _vehicles = [..._vehicles.where((x) => x.id != v.id), v]; _pickVehicle(v.id); });
  }

  void _pickVehicle(String id) {
    _vehicleId = id;
    _chosen.removeWhere((s) => _price(_p!.services.firstWhere((x) => x.id == s)) == null);
    _time = null;
  }

  Future<void> _review() async {
    final result = await Navigator.push(context, screenRoute<ReviewResult>(ReviewScreen(provider: _p!, vehicle: _vehicle!, services: _picked, startsAt: _time!, card: _card)));
    if (!mounted || result == null) return;
    setState(() => _time = null);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final p = _p, look = p ?? widget.preview;
    final ready = p != null && _vehicle != null && _chosen.isNotEmpty && _time != null;
    final total = p == null ? 0 : _picked.fold(0, (n, s) => n + (_price(s) ?? 0));
    return Scaffold(
      body: SafeArea(bottom: false, child: ListView(padding: EdgeInsets.only(bottom: p == null ? pageEnd(context) : Space.xl), children: [
        Padding(padding: const EdgeInsets.symmetric(horizontal: Space.md), child: WashHeader(trailing: RoundIcon(_saved ? I.heartOn : I.heart, label: _saved ? 'Remove from favourites' : 'Add to favourites', onTap: _save))),
        PhotoGallery(look?.photoUrls ?? const [], heroTag: 'photo-${widget.id}'),
        Padding(padding: const EdgeInsets.all(Space.md), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (look != null) _Title(look, onReviews: () => Navigator.push(context, screenRoute(ReviewsScreen(look)))),
          if (_error != null && p == null) StatePanel.error(_error!, _load)
          else if (p == null) const Padding(padding: EdgeInsets.only(top: Space.lg), child: SkeletonList(height: 72, count: 4))
          else ...[
            if (p.description != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(p.description!, style: T.body)),
            if (p.amenities.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
              for (final a in p.amenities) Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6), decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(Radii.pill)), child: Text(amenityNames[a] ?? a, style: T.label))])),
            if (_card case final c?) Padding(padding: const EdgeInsets.only(top: Space.md), child: LoyaltyCardView(c)),
            const Divider(height: Space.xl, color: C.border),
            const SectionTitle('Your vehicle'),
            _vehicles.isEmpty
                ? AppCard(onTap: _addVehicle, child: Row(children: [const Icon(I.car, size: 28, color: C.heading), const SizedBox(width: Space.md),
                    Expanded(child: Text('Add a vehicle to see prices and book', style: T.strong)), const Icon(I.plus, size: 20, color: C.heading)]))
                : AppCard(label: 'Change vehicle', onTap: _chooseVehicle, child: Row(children: [const Icon(I.car, size: 28, color: C.heading), const SizedBox(width: Space.md),
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_vehicle!.name, style: T.strong), Text('${_vehicle!.registration} • ${_vehicle!.categoryName}', style: T.small)])),
                    const Icon(I.down, size: 20, color: C.heading)])),
            const SizedBox(height: Space.md),
            const SectionTitle('Services'),
            for (final s in p.services) Padding(padding: const EdgeInsets.only(bottom: 12), child: _ServiceTile(s, price: _price(s), showFrom: _vehicle == null, selected: _chosen.contains(s.id),
                onTap: _vehicle == null ? _addVehicle : _price(s) == null ? null : () => setState(() { _chosen.contains(s.id) ? _chosen.remove(s.id) : _chosen.add(s.id); _time = null; }))),
            const SizedBox(height: Space.sm),
            if (_chosen.isEmpty) ...[const SectionTitle('Available times'), Text('Choose a service to see free times.', style: T.body)]
            else SlotPicker(key: _slots, windowDays: p.bookingWindowDays, value: _time, reloadKey: _chosen.join(), onChanged: (t) => setState(() => _time = t),
                load: (day) => _app.api.get('/v1/providers/${p.id}/slots', auth: false, query: {'date': isoDate(day), 'serviceIds': _chosen.join(',')})),
            const Divider(height: Space.xl, color: C.border),
            if (_reviews.isNotEmpty) ...[
              SectionTitle('Reviews', trailing: TextButton(onPressed: () => Navigator.push(context, screenRoute(ReviewsScreen(p))), child: Text('See all ${p.reviewCount}', style: T.label.copyWith(fontWeight: FontWeight.w700)))),
              if (_average case final average?) Padding(padding: const EdgeInsets.only(bottom: 12), child: RatingSummary(average: average, total: _counts!.reduce((a, b) => a + b), counts: _counts!, onTap: () => Navigator.push(context, screenRoute(ReviewsScreen(p))))),
              for (final r in _reviews) ReviewTile(r), const SizedBox(height: Space.sm),
            ] else if (p.reviewCount == 0) ...[
              const SectionTitle('Reviews'),
              AppCard(child: Row(children: [const StarBar(0), const SizedBox(width: Space.md), Expanded(child: Text('No reviews yet. Yours could be the first.', style: T.body))])), const SizedBox(height: Space.md),
            ],
            BookingTerms(p),
          ],
        ])),
      ])),
      bottomNavigationBar: p == null ? null : BottomBar(
        Column(mainAxisSize: MainAxisSize.min, children: [
          if (_chosen.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: Space.sm), child: Row(children: [
            Expanded(child: Text(minutes(_picked.fold(0, (n, s) => n + s.durationMinutes)), style: T.small)), Text(kes(total), style: T.title),
          ])),
          WashButton('Book wash', icon: I.calendar, onPressed: ready ? _review : null),
        ]),
      ),
    );
  }

  Future<void> _chooseVehicle() async {
    final id = await chooseFrom(context, 'Choose vehicle', {for (final v in _vehicles) v.id: '${v.name} • ${v.registration}', 'new': 'Add another vehicle'}, _vehicleId);
    if (id == 'new') return _addVehicle();
    if (id != null) setState(() => _pickVehicle(id));
  }
}

class _Title extends StatelessWidget {
  const _Title(this.p, {required this.onReviews});
  final Provider p;
  final VoidCallback onReviews;
  @override
  Widget build(BuildContext context) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Semantics(header: true, child: Text(p.name, style: T.title)), const SizedBox(height: 6),
          PlaceLine(area: p.address, km: p.distanceKm),
          if (p.rating != null) InkWell(onTap: onReviews, child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 40), child: Align(alignment: Alignment.centerLeft, widthFactor: 1, child: RatingLine(p, stars: true)))),
          if (p.verifiedAt != null) Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [
            const Icon(I.verified, size: 16, color: C.successText), const SizedBox(width: 6),
            Expanded(child: Text('Business details checked ${shortDate(p.verifiedAt!)}', style: T.caption)),
          ])),
        ])),
        const SizedBox(width: 12),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          OpenPill(p.openNow), const SizedBox(height: 4),
          Text(p.opens == null ? 'Closed today' : '${clock(p.opens!)} – ${clock(p.closes!)}', style: T.caption),
        ]),
      ]);
}

class _ServiceTile extends StatelessWidget {
  const _ServiceTile(this.s, {required this.price, required this.showFrom, required this.selected, required this.onTap});
  final Service s;
  final int? price;
  final bool showFrom, selected;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Semantics(
        selected: selected,
        child: AppCard(
          padding: const EdgeInsets.all(12), selected: selected, onTap: onTap,
          child: Row(children: [
            CircleAvatar(radius: 24, backgroundColor: C.soft, child: Icon(kindIcon(s.kind), color: C.heading, size: 24)), const SizedBox(width: 12),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(s.name, style: T.strong), const SizedBox(height: 2), Text(s.inclusions, style: T.small)])),
            const SizedBox(width: Space.sm),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(showFrom ? 'from ${kes(s.fromPrice)}' : price == null ? 'Not for this\nvehicle' : kes(price!), textAlign: TextAlign.end, style: price == null ? T.small : T.strong.copyWith(fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              Row(mainAxisSize: MainAxisSize.min, children: [const Icon(I.clock, size: 14, color: C.secondary), const SizedBox(width: 4), Text(minutes(s.durationMinutes), style: T.caption)]),
            ]),
            const SizedBox(width: Space.sm),
            AnimatedContainer(duration: motion(context, Motion.press), width: 24, height: 24,
                decoration: BoxDecoration(color: selected ? C.navy : C.card, borderRadius: BorderRadius.circular(6), border: Border.all(color: selected ? C.navy : C.fieldBorder, width: 1.5)),
                child: selected ? const Icon(I.check, size: 15, color: Colors.white) : null),
          ]),
        ),
      );
}

class LoyaltyCardView extends StatelessWidget {
  const LoyaltyCardView(this.c, {super.key, this.title, this.onTap});
  final StampCard c;
  final String? title;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => AppCard(onTap: onTap, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(title ?? 'Loyalty card', style: T.strong), const SizedBox(height: 12), StampRow(c), const SizedBox(height: 12),
        Text(c.freeWashes > 0 ? (c.freeWashes == 1 ? 'You have a free wash, worth up to ${kes(c.maxKes)}. Use it when you book.' : 'You have ${c.freeWashes} free washes, each worth up to ${kes(c.maxKes)}.')
            : '${c.every - c.stamps} more ${c.every - c.stamps == 1 ? 'wash' : 'washes'} for a free one, worth up to ${kes(c.maxKes)}.', style: T.small),
      ]));
}

String cutoffText(String what, int? m) => m == null ? 'To $what, call the car wash.' : m == 0 ? 'You can $what until your start time.' : 'You can $what up to ${minutes(m)} before.';

class BookingTerms extends StatelessWidget {
  const BookingTerms(this.p, {super.key});
  final Provider p;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const SectionTitle('Booking terms'),
        for (final t in [
          p.manualConfirmation ? 'The car wash confirms each booking.' : 'Your booking is confirmed straight away.',
          cutoffText('cancel', p.cancelCutoff), cutoffText('reschedule', p.rescheduleCutoff),
        ]) Padding(padding: const EdgeInsets.only(bottom: Space.sm), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Padding(padding: EdgeInsets.only(top: 3), child: Icon(I.check, size: 16, color: C.heading)), const SizedBox(width: Space.sm), Expanded(child: Text(t, style: T.body)),
        ])),
      ]);
}

/// Day menu plus a row of start times. Used for booking and rescheduling.
class SlotPicker extends StatefulWidget {
  const SlotPicker({super.key, required this.load, required this.value, required this.onChanged, required this.windowDays, this.reloadKey = ''});
  final Future<dynamic> Function(DateTime day) load;
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;
  final int windowDays;
  final String reloadKey;
  @override
  State<SlotPicker> createState() => SlotPickerState();
}

class SlotPickerState extends State<SlotPicker> {
  late DateTime _day = nairobiToday();
  List<Slot>? _slots;
  Object? _error;
  int _run = 0;
  @override
  void initState() { super.initState(); reload(); }
  @override
  void didUpdateWidget(SlotPicker oldWidget) { super.didUpdateWidget(oldWidget); if (oldWidget.reloadKey != widget.reloadKey) reload(); }

  Future<void> reload() async {
    final run = ++_run;
    setState(() { _slots = null; _error = null; });
    try {
      final r = await widget.load(_day) as Json;
      if (mounted && run == _run) setState(() => _slots = [for (final s in r['slots'] as List) Slot(s as Json)]);
    } on ApiException catch (e) {
      if (mounted && run == _run) setState(() => _error = e);
    }
  }

  Future<void> _pickDay() async {
    final today = nairobiToday();
    final d = await chooseFrom(context, 'Choose a day', {for (var i = 0; i <= widget.windowDays; i++) today.add(Duration(days: i)): dayLabel(today.add(Duration(days: i)), today)}, _day);
    if (d == null || d == _day) return;
    _day = d;
    widget.onChanged(null);
    reload();
  }

  @override
  Widget build(BuildContext context) {
    final slots = _slots;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionTitle('Available times', trailing: TextButton.icon(onPressed: _pickDay, iconAlignment: IconAlignment.end, icon: const Icon(I.down, size: 16, color: C.heading),
          label: Text(dayLabel(_day, nairobiToday()), style: T.label))),
      if (_error != null) Row(children: [Expanded(child: Text(messageOf(_error!), style: T.body)), TextButton(onPressed: reload, child: Text('Try again', style: T.strong))])
      else if (slots == null) Row(children: [for (var i = 0; i < 4; i++) const Expanded(child: Padding(padding: EdgeInsets.only(right: 8), child: SkeletonBox(height: Sizes.touch, radius: 12)))])
      else if (!slots.any((s) => s.available)) Text(slots.isEmpty ? 'No times on this day. Choose another day.' : 'Fully booked on this day. Choose another day.', style: T.body)
      else SingleChildScrollView(scrollDirection: Axis.horizontal, clipBehavior: Clip.none, child: Row(children: [
        for (final s in slots) Padding(padding: const EdgeInsets.only(right: Space.sm), child: _SlotButton(s, selected: s.startsAt == widget.value, onTap: () => widget.onChanged(s.startsAt))),
      ])),
    ]);
  }
}

class _SlotButton extends StatelessWidget {
  const _SlotButton(this.s, {required this.selected, required this.onTap});
  final Slot s;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final tap = s.available ? onTap : null;
    return Semantics(
      button: true, selected: selected, enabled: s.available, label: '${timeOf(s.startsAt)}${s.available ? '' : ', full'}', excludeSemantics: true, onTap: tap,
      child: Material(
        color: selected ? C.primary : s.available ? C.card : C.disabled, clipBehavior: Clip.antiAlias,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.field), side: BorderSide(color: selected ? C.primary : s.available ? C.fieldBorder : C.disabled)),
        child: InkWell(onTap: tap, child: Container(constraints: const BoxConstraints(minHeight: Sizes.touch, minWidth: 88), padding: const EdgeInsets.symmetric(horizontal: 12), alignment: Alignment.center,
            child: Text(timeOf(s.startsAt), style: T.label.copyWith(color: s.available ? C.heading : C.onDisabled, fontWeight: selected ? FontWeight.w700 : null, decoration: s.available ? null : TextDecoration.lineThrough)))),
      ),
    );
  }
}
