import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/stars.dart';
import 'providers.dart';
import 'shell.dart';

/// Every review of one car wash, a page at a time.
class ReviewsScreen extends StatefulWidget {
  const ReviewsScreen(this.provider, {super.key});
  final Provider provider;
  @override
  State<ReviewsScreen> createState() => _ReviewsScreenState();
}

class _ReviewsScreenState extends State<ReviewsScreen> {
  final _items = <Review>[];
  int _page = 0, _total = 0;
  List<int> _counts = const [0, 0, 0, 0, 0];
  double? _average;
  bool _busy = false;
  Object? _error;
  @override
  void initState() { super.initState(); WidgetsBinding.instance.addPostFrameCallback((_) => _more()); }

  Future<void> _more() async {
    if (_busy) return;
    setState(() { _busy = true; _error = null; });
    try {
      final j = await AppScope.read(context).api.get('/v1/providers/${widget.provider.id}/reviews', auth: false, query: {'page': '${_page + 1}'}) as Json;
      if (!mounted) return;
      setState(() {
        _page++; _total = j['total']; _average = (j['average'] as num?)?.toDouble(); _counts = (j['counts'] as List).cast<int>();
        // A review added meanwhile pushes others onto the next page, so skip any already here.
        for (final x in j['items'] as List) { final r = Review(x as Json); if (!_items.any((o) => o.id == r.id)) _items.add(r); }
      });
    } on ApiException catch (e) { if (mounted) setState(() => _error = e); }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) => WashPage(title: 'Reviews', subtitle: widget.provider.name, children: [
        if (_page == 0) _error == null ? const SkeletonList() : StatePanel.error(_error!, _more)
        else if (_total == 0) const StatePanel(icon: I.starOn, title: 'No reviews yet', message: 'Customers can review a wash after they collect their vehicle.')
        else ...[
          RatingSummary(average: _average!, total: _total, counts: _counts),
          const SizedBox(height: Space.md),
          for (final r in _items) ReviewTile(r),
          if (_error != null) InlineError(messageOf(_error!)),
          if (_items.length < _total) WashButton('Show more', look: ButtonLook.outline, loading: _busy, onPressed: _more),
        ],
      ]);
}

/// Asks for stars a moment after a wash is finished, over whatever is open. Once for each wash, and only while it is fresh.
Future<void> askToRate(BuildContext context, Iterable<Booking> bookings) async {
  final app = AppScope.read(context), now = DateTime.now();
  final done = [for (final b in bookings) if (b.isDone && b.review == null && now.difference(b.endsAt).inDays < 7) b]..sort((a, b) => b.startsAt.compareTo(a.startsAt));
  if (done.isEmpty || await app.api.store.readAsked() == done.first.id) return;
  // Something else is open, such as a payment. It is asked the next time instead.
  if (!context.mounted || ModalRoute.of(context)?.isCurrent != true || app.stage != AuthStage.signedIn) return;
  await app.api.store.writeAsked(done.first.id);
  if (!context.mounted || ModalRoute.of(context)?.isCurrent != true) return;
  await showModalBottomSheet<void>(context: context, isScrollControlled: true, constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .9),
      builder: (c) => Padding(padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(c).bottom), child: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.md), child: RateForm(done.first, popup: true)))));
}

/// A full page for the stars, opened from a booking.
class RateScreen extends StatelessWidget {
  const RateScreen(this.booking, {super.key});
  final Booking booking;
  @override
  Widget build(BuildContext context) => WashPage(title: 'How was your wash?', subtitle: '${booking.providerName} • ${booking.serviceNames}', children: [const SizedBox(height: Space.md), RateForm(booking)]);
}

/// Stars and a few words about a finished wash.
class RateForm extends StatefulWidget {
  const RateForm(this.booking, {super.key, this.popup = false});
  final Booking booking;

  /// In the popup the words come after the first star, so it starts small.
  final bool popup;
  @override
  State<RateForm> createState() => _RateFormState();
}

class _RateFormState extends State<RateForm> {
  late int _stars = widget.booking.review?.stars ?? 0;
  late final _text = TextEditingController(text: widget.booking.review?.comment);
  bool _busy = false;
  String? _error;
  static const _words = ['Tap a star', 'Bad', 'Not good', 'Okay', 'Good', 'Excellent'];
  @override
  void dispose() { _text.dispose(); super.dispose(); }

  Future<void> _send() async {
    final app = AppScope.read(context), nav = Navigator.of(context);
    setState(() { _busy = true; _error = null; });
    try {
      await app.api.put('/v1/bookings/${widget.booking.id}/review', {'stars': _stars, 'comment': _text.text.trim()});
      if (mounted) toast(context, 'Thank you. Your review is saved.');
      app.touched();
      if (mounted) nav.pop();
    } on ApiException catch (e) { if (mounted) setState(() { _busy = false; _error = e.message; }); }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.popup) ...[
          Semantics(header: true, child: Text('How was your wash?', style: T.title, textAlign: TextAlign.center)), const SizedBox(height: 4),
          Text('${widget.booking.providerName}, ${widget.booking.serviceNames}', style: T.body, textAlign: TextAlign.center), const SizedBox(height: Space.sm),
        ],
        FittedBox(fit: BoxFit.scaleDown, child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          for (var i = 1; i <= 5; i++) Semantics(button: true, selected: i == _stars, label: i == 1 ? '1 star' : '$i stars', excludeSemantics: true, onTap: () => setState(() => _stars = i),
              child: InkResponse(onTap: () => setState(() => _stars = i), child: SizedBox(width: 56, height: 56, child: AnimatedScale(scale: i <= _stars ? 1 : .88, duration: motion(context, Motion.press),
                  child: Icon(i <= _stars ? I.starOn : I.star, size: 42, color: i <= _stars ? C.primary : C.secondary))))),
        ])),
        const SizedBox(height: Space.sm),
        Semantics(liveRegion: true, child: Text(_words[_stars], textAlign: TextAlign.center, style: T.strong)),
        const SizedBox(height: Space.lg),
        if (!widget.popup || _stars > 0) ...[
          Text('Tell others about it (optional)', style: T.label), const SizedBox(height: Space.sm),
          TextField(controller: _text, minLines: widget.popup ? 2 : 4, maxLines: 8, maxLength: 500, textCapitalization: TextCapitalization.sentences, style: T.strong.copyWith(fontWeight: FontWeight.w500),
              decoration: InputDecoration(hintText: 'What went well, or what could be better?', hintStyle: T.body, filled: true, fillColor: C.card,
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.field), borderSide: const BorderSide(color: C.fieldBorder)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.field), borderSide: const BorderSide(color: C.navy, width: 2)))),
          Text('Anyone can read this, with your first name and one initial. Leave out phone numbers and number plates.', style: T.small), const SizedBox(height: Space.md),
          InlineError(_error), WashButton('Save review', loading: _busy, onPressed: _stars == 0 ? null : _send),
        ],
        if (widget.popup) Padding(padding: const EdgeInsets.only(top: Space.sm), child: WashButton('Not now', look: ButtonLook.quiet, onPressed: () => Navigator.pop(context))),
      ]);
}

class FavouritesScreen extends StatelessWidget {
  const FavouritesScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return WashPage(title: 'Favourites', subtitle: 'Car washes you saved', children: [
      Loader<List<Provider>>(
        refreshOn: app.changes, skeleton: const SkeletonList(height: 156),
        load: () async => [for (final p in (await app.api.get('/v1/favourites', query: {if (app.position case final at?) ...{'lat': '${at.lat}', 'lng': '${at.lng}'}}) as Json)['items'] as List) Provider(p as Json)],
        builder: (context, items) => items.isEmpty
            ? StatePanel(icon: I.heartOn, title: 'No favourites yet', message: 'Tap the heart on a car wash to keep it here.', action: 'Find a car wash', onAction: () => Shell.openHome(context))
            : Column(children: [for (final p in items) Padding(padding: const EdgeInsets.only(bottom: Space.md), child: ProviderCard(p))]),
      ),
    ]);
  }
}
