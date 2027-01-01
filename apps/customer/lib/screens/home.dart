import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';
import 'package:intl/intl.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/holidays.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/brand.dart';
import '../widgets/buttons.dart';
import '../widgets/celebration.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import '../widgets/stars.dart';
import 'notifications.dart';
import 'provider_detail.dart';
import 'providers.dart';

Future<List<Provider>> loadProviders(AppState app, [Map<String, String> query = const {}]) async {
  final r = await app.api.get('/v1/providers', query: {...app.placeQuery, ...query}, auth: false) as Json;
  return [for (final p in r['items'] as List) Provider(p as Json)];
}

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});
  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _loader = GlobalKey<LoaderState<List<Provider>>>();
  void _open(Widget w) => Navigator.push(context, screenRoute(w));

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return AnnotatedRegion(
      value: const SystemUiOverlayStyle(statusBarColor: Colors.transparent, statusBarIconBrightness: Brightness.light),
      child: RefreshIndicator(
        color: C.navy,
        onRefresh: () async => _loader.currentState?.reload(),
        child: ListView(padding: EdgeInsets.only(bottom: pageEnd(context)), physics: const AlwaysScrollableScrollPhysics(), children: [
          _Hero(onBell: () => _open(const NotificationsScreen()), onSearch: () => _open(const ProvidersScreen(focusSearch: true)),
              place: app.position != null ? 'Near me' : app.area ?? 'All areas', onPlace: () => choosePlace(context)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.md),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                for (final (i, k) in const ['exterior', 'interior', 'full'].indexed) ...[
                  if (i > 0) const SizedBox(width: 12),
                  Expanded(child: EnterUp(index: i, child: _KindTile(k, onTap: () => _open(ProvidersScreen(service: k))))),
                ],
              ])),
              const SizedBox(height: Space.md),
              SectionTitle(app.position != null ? 'Nearby car washes' : 'Car washes', trailing: TextButton.icon(
                  onPressed: () => _open(const ProvidersScreen()), iconAlignment: IconAlignment.end, icon: const Icon(I.forward, size: 18, color: C.primary),
                  label: Text('View all', style: T.label.copyWith(fontWeight: FontWeight.w700)))),
              Loader<List<Provider>>(
                key: _loader, refreshOn: app.changes, load: () => loadProviders(app),
                skeleton: const SkeletonList(height: 96),
                builder: (context, items) => items.isEmpty
                    ? StatePanel(photo: 'wash_foam.jpg', title: 'No car washes here yet', message: 'Try another area.', action: 'Change area', onAction: () => choosePlace(context))
                    : Column(children: [for (final (i, p) in items.take(5).indexed) EnterUp(key: ValueKey(p.id), index: i, child: Padding(padding: const EdgeInsets.only(bottom: 12), child: _HomeCard(p)))]),
              ),
            ]),
          ),
        ]),
      ),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero({required this.onBell, required this.onSearch, required this.place, required this.onPlace});
  final VoidCallback onBell, onSearch, onPlace;
  final String place;
  @override
  Widget build(BuildContext context) {
    final near = holidayNear(holidayClock()), now = near?.days == 0 ? near!.holiday : null;
    final line = now != null ? 'Opening hours may differ today.'
        : near != null ? '${near.holiday.name} is ${near.holiday.moon ? 'expected ' : ''}${near.days == 1 ? 'tomorrow' : 'on ${DateFormat('EEEE').format(near.day)}'}. Book early.' : 'Cleaner car. Happier you.';
    return Stack(children: [
        Positioned.fill(bottom: 60, child: Stack(fit: StackFit.expand, children: [
          const ColoredBox(color: C.navy),
          Align(alignment: Alignment.centerRight, child: FractionallySizedBox(widthFactor: .62, heightFactor: 1,
              child: Image.asset('assets/images/home_hero.jpg', fit: BoxFit.cover, alignment: Alignment.centerRight, excludeFromSemantics: true))),
          const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: [C.navy, C.navy, Color(0xB302214D), Color(0x0002214D)], stops: [0, .38, .58, .85]))),
          const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
              colors: [Color(0x6602214D), Color(0x0002214D), Color(0x00F9FAFE), C.background], stops: [0, .3, .8, 1]))),
        ])),
        SafeArea(bottom: false, child: Padding(padding: const EdgeInsets.symmetric(horizontal: Space.md), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const SizedBox(height: Space.sm),
          Row(children: [const WashLogo(light: true, size: 22), const Spacer(), BellButton(dark: true, onTap: onBell)]),
          const SizedBox(height: Space.lg),
          FractionallySizedBox(widthFactor: .72, child: Semantics(header: true, child: now != null ? RevealText(now.greeting, style: T.display.copyWith(color: Colors.white, fontSize: 28)) : RevealText('Find the perfect car wash ', accent: 'near you', style: T.display.copyWith(color: Colors.white, fontSize: 23)))),
          const SizedBox(height: Space.sm),
          FractionallySizedBox(widthFactor: .72, child: Text(line, style: T.body.copyWith(color: const Color(0xFFD3DAEA)))),
          const SizedBox(height: 12),
          Container(width: 44, height: 3, decoration: BoxDecoration(color: C.primary, borderRadius: BorderRadius.circular(2))),
          const SizedBox(height: Space.lg),
          Material(
            color: C.card, borderRadius: BorderRadius.circular(28), elevation: 3, shadowColor: const Color(0x4002214D), clipBehavior: Clip.antiAlias,
            child: IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(child: Semantics(button: true, child: InkWell(onTap: onSearch, child: Padding(padding: const EdgeInsets.fromLTRB(Space.md, 16, Space.sm, 16),
                  child: Row(children: [const Icon(I.search, color: C.heading), const SizedBox(width: 12), Expanded(child: Text('Search car washes', style: T.body, overflow: TextOverflow.ellipsis))]))))),
              const VerticalDivider(width: 1, indent: 12, endIndent: 12, color: C.border),
              Semantics(button: true, label: 'Area, $place', excludeSemantics: true, onTap: onPlace, child: InkWell(onTap: onPlace, child: Padding(padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(children: [const Icon(I.pin, size: 20, color: C.heading), const SizedBox(width: 6),
                    ConstrainedBox(constraints: const BoxConstraints(maxWidth: 96), child: Text(place, style: T.label.copyWith(fontWeight: FontWeight.w600), overflow: TextOverflow.ellipsis)),
                    const SizedBox(width: 4), const Icon(I.down, size: 16, color: C.heading)])))),
            ])),
          ),
          const SizedBox(height: Space.md),
        ]))),
        if (now?.party case final party?) Positioned.fill(child: Celebration(party)),
      ]);
  }
}

class _KindTile extends StatelessWidget {
  const _KindTile(this.kind, {required this.onTap});
  final String kind;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Semantics(button: true, child: Material(
        color: C.soft, borderRadius: BorderRadius.circular(Radii.card), clipBehavior: Clip.antiAlias,
        child: InkWell(onTap: onTap, child: Padding(padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6), child: Column(children: [
          Icon(kindIcon(kind), size: 30, color: C.heading), const SizedBox(height: Space.sm),
          Text(serviceKinds[kind]!, textAlign: TextAlign.center, style: T.label),
        ]))),
      ));
}

class OpenPill extends StatelessWidget {
  const OpenPill(this.open, {super.key});
  final bool open;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: open ? C.successSoft : C.soft, borderRadius: BorderRadius.circular(Radii.pill)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Container(width: 7, height: 7, decoration: BoxDecoration(shape: BoxShape.circle, color: open ? C.successText : null, border: open ? null : Border.all(color: C.secondary))),
          const SizedBox(width: 5),
          Text(open ? 'Open' : 'Closed', style: T.caption.copyWith(color: open ? C.successText : C.secondary, fontWeight: FontWeight.w600)),
        ]),
      );
}

class _HomeCard extends StatelessWidget {
  const _HomeCard(this.p);
  final Provider p;
  @override
  Widget build(BuildContext context) => AppCard(
        padding: const EdgeInsets.all(6),
        onTap: () => Navigator.push(context, screenRoute(ProviderScreen(id: p.id, preview: p))),
        child: Row(children: [
          Stack(children: [
            ProviderPhoto(p.photoUrl, width: 124, height: 84, heroTag: 'photo-${p.id}'),
            Positioned(top: 6, left: 6, child: OpenPill(p.openNow)),
          ]),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p.name, style: T.strong.copyWith(fontWeight: FontWeight.w700)), const SizedBox(height: 4),
            PlaceLine(area: p.area, km: p.distanceKm), const SizedBox(height: 4),
            Wrap(spacing: 10, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [if (p.rating != null) RatingLine(p), PriceFrom(p.fromPriceKes!)]),
          ])),
          const Padding(padding: EdgeInsets.all(Space.sm), child: CircleAvatar(radius: 16, backgroundColor: C.soft, child: Icon(I.forward, size: 18, color: C.heading))),
        ]),
      );
}

/// Lets the customer pick an area or share the phone's location.
Future<void> choosePlace(BuildContext context) => showModalBottomSheet<void>(
      context: context, isScrollControlled: true, builder: (_) => _PlaceSheet(AppScope.read(context)));

class _PlaceSheet extends StatefulWidget {
  const _PlaceSheet(this.app);
  final AppState app;
  @override
  State<_PlaceSheet> createState() => _PlaceSheetState();
}

class _PlaceSheetState extends State<_PlaceSheet> {
  bool _busy = false;
  String? _error;
  Future<void> _locate() async {
    setState(() { _busy = true; _error = null; });
    final nav = Navigator.of(context);
    try {
      if (!await Geolocator.isLocationServiceEnabled()) throw 'Turn on location on your phone, or choose an area.';
      var ok = await Geolocator.checkPermission();
      if (ok == LocationPermission.denied) ok = await Geolocator.requestPermission();
      if (ok == LocationPermission.denied || ok == LocationPermission.deniedForever) throw 'Location is off for WashOut. Choose an area instead.';
      final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 12)));
      widget.app.setPlace(position: (lat: p.latitude, lng: p.longitude));
      nav.pop();
    } catch (e) {
      if (mounted) setState(() { _busy = false; _error = e is String ? e : "Couldn't find your location. Choose an area instead."; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final app = widget.app;
    void pick(String? a) { app.setPlace(area: a); Navigator.pop(context); }
    return SafeArea(child: ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .7),
      child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.lg), children: [
        Text('Choose an area', style: T.title), const SizedBox(height: Space.md),
        InlineError(_error),
        WashButton('Use my location', look: ButtonLook.outline, icon: I.locate, loading: _busy, onPressed: _locate), const SizedBox(height: Space.sm),
        Loader<List<String>>(
          load: () async => ((await app.api.get('/v1/areas', auth: false) as Json)['items'] as List).cast<String>(),
          skeleton: const SkeletonList(height: 40),
          builder: (_, areas) => Column(children: [
            for (final a in <String?>[null, ...areas])
              ListTile(contentPadding: EdgeInsets.zero, title: Text(a ?? 'All areas', style: T.strong), onTap: () => pick(a),
                  selected: app.position == null && app.area == a, trailing: app.position == null && app.area == a ? const Icon(I.checkCircle, color: C.successText) : null),
          ]),
        ),
      ]),
    ));
  }
}

class PriceFrom extends StatelessWidget {
  const PriceFrom(this.price, {super.key});
  final int price;
  @override
  Widget build(BuildContext context) => Text.rich(TextSpan(text: 'from ', children: [TextSpan(text: kes(price), style: T.label.copyWith(fontWeight: FontWeight.w700))]), style: T.small);
}
