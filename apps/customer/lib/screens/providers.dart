import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../config.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import '../widgets/stars.dart';
import 'home.dart';
import 'notifications.dart';
import 'provider_detail.dart';

class ProvidersScreen extends StatefulWidget {
  const ProvidersScreen({super.key, this.service, this.focusSearch = false});
  final String? service;
  final bool focusSearch;
  @override
  State<ProvidersScreen> createState() => _ProvidersScreenState();
}

class _ProvidersScreenState extends State<ProvidersScreen> {
  final _search = TextEditingController(), _loader = GlobalKey<LoaderState<List<Provider>>>();
  late Set<String> _services = {?widget.service};
  Set<String> _amenities = {};
  double? _minRating;
  int? _maxPrice, _maxKm;
  bool _today = false, _open = false, _map = false;
  String _sort = 'nearest';
  Timer? _wait;
  @override
  void dispose() { _wait?.cancel(); _search.dispose(); super.dispose(); }

  void _apply(VoidCallback f) { setState(f); _loader.currentState?.reload(); }
  void _clear() => _apply(() { _search.clear(); _services = {}; _amenities = {}; _minRating = null; _maxPrice = _maxKm = null; _today = _open = false; });
  int get _count => _services.length + _amenities.length + [_minRating != null, _maxPrice != null, _maxKm != null, _today, _open].where((x) => x).length;

  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    Widget chip(String text, {IconData? icon, bool on = false, bool menu = false, required VoidCallback onTap}) => Semantics(
          button: true, selected: on, child: Material(
            color: on ? C.navy : C.card, shape: StadiumBorder(side: BorderSide(color: on ? C.navy : C.fieldBorder)), clipBehavior: Clip.antiAlias,
            child: InkWell(onTap: onTap, child: ConstrainedBox(constraints: const BoxConstraints(minHeight: Sizes.touch), child: Padding(padding: const EdgeInsets.symmetric(horizontal: Space.md),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (icon != null) ...[Icon(icon, size: 18, color: on ? Colors.white : C.heading), const SizedBox(width: Space.sm)],
                  Text(text, style: T.label.copyWith(color: on ? Colors.white : C.heading)),
                  if (menu) ...[const SizedBox(width: 6), Icon(I.down, size: 16, color: on ? Colors.white : C.heading)],
                ])))),
          ));
    return WashPage(
      trailing: BellButton(onTap: () => Navigator.push(context, screenRoute(const NotificationsScreen()))),
      onRefresh: () async => _loader.currentState?.reload(),
      children: [
        const SizedBox(height: Space.sm),
        Semantics(label: 'Search car washes, areas or services', child: TextField(
          controller: _search, autofocus: widget.focusSearch, textInputAction: TextInputAction.search, style: T.strong.copyWith(fontWeight: FontWeight.w500),
          onChanged: (_) { _wait?.cancel(); _wait = Timer(const Duration(milliseconds: 350), () => _loader.currentState?.reload()); },
          decoration: InputDecoration(
            hintText: 'Search by name, area or service', hintStyle: T.body, filled: true, fillColor: C.card, prefixIcon: const Icon(I.search, color: C.heading),
            contentPadding: const EdgeInsets.symmetric(vertical: 14),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: const BorderSide(color: C.fieldBorder)),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(28), borderSide: const BorderSide(color: C.navy, width: 2)),
          ),
        )),
        const SizedBox(height: Space.md),
        SingleChildScrollView(scrollDirection: Axis.horizontal, clipBehavior: Clip.none, child: Row(children: [
          chip(_count == 0 ? 'Filters' : 'Filters ($_count)', icon: I.filter, on: _count > 0, onTap: _filters), const SizedBox(width: Space.sm),
          chip(app.position != null ? 'Near me' : app.area ?? 'All areas', menu: true, onTap: () => choosePlace(context)), const SizedBox(width: Space.sm),
          chip({'nearest': app.position == null ? 'Sort' : 'Nearest', 'rating': 'Best rated', 'price': 'Lowest price', 'name': 'Name'}[_sort]!, menu: true, onTap: () async {
            final v = await chooseFrom(context, 'Sort by', {if (app.position != null) 'nearest': 'Nearest', 'rating': 'Best rated', 'price': 'Lowest price', 'name': 'Name'}, _sort);
            if (v != null) _apply(() => _sort = v);
          }),
        ])),
        const SizedBox(height: Space.md),
        if (mapTileUrl.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: Space.md), child: Row(children: [
          Expanded(child: chip('List', icon: I.list, on: !_map, onTap: () => setState(() => _map = false))), const SizedBox(width: Space.sm),
          Expanded(child: chip('Map', icon: I.map, on: _map, onTap: () => setState(() => _map = true))),
        ])),
        Loader<List<Provider>>(
          key: _loader, refreshOn: app.changes, skeleton: const SkeletonList(height: 156),
          load: () => loadProviders(app, {
            if (_search.text.trim().isNotEmpty) 'q': _search.text.trim(), if (_services.isNotEmpty) 'services': _services.join(','), if (_amenities.isNotEmpty) 'amenities': _amenities.join(','),
            if (_minRating != null) 'minRating': '$_minRating', if (_open) 'openNow': 'true', if (_maxPrice != null) 'maxPrice': '$_maxPrice',
            if (_maxKm != null && app.position != null) 'maxKm': '$_maxKm', if (_today) 'availableToday': 'true', 'sort': _sort,
          }),
          builder: (context, items) => items.isEmpty
              ? StatePanel(icon: I.search, title: 'No car washes found', message: 'Try a different search or fewer filters.', action: 'Clear filters', onAction: _clear)
              : _map ? _ProviderMap(items)
              : Column(children: [
                  for (final (i, p) in items.indexed) EnterUp(key: ValueKey(p.id), index: i, child: Padding(padding: const EdgeInsets.only(bottom: Space.md), child: ProviderCard(p))),
                  Text(items.length == 1 ? '1 car wash' : '${items.length} car washes', style: T.small),
                ]),
        ),
      ],
    );
  }

  Future<void> _filters() async {
    final services = {..._services}, amenities = {..._amenities}; var rating = _minRating; var open = _open; var price = _maxPrice, km = _maxKm; var today = _today;
    final located = AppScope.read(context).position != null;
    final ok = await showModalBottomSheet<bool>(context: context, isScrollControlled: true, builder: (c) => StatefulBuilder(builder: (c, set) {
      Widget group<V>(String title, Map<V, String> options, bool Function(V) picked, void Function(V, bool) onPick) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: T.strong), const SizedBox(height: Space.sm),
            Wrap(spacing: Space.sm, children: [for (final MapEntry(:key, value: text) in options.entries)
              ChoiceChip(label: Text(text), selected: picked(key), onSelected: (on) => set(() => onPick(key, on)), selectedColor: C.navy, checkmarkColor: Colors.white,
                  materialTapTargetSize: MaterialTapTargetSize.padded, backgroundColor: C.card, side: const BorderSide(color: C.fieldBorder), shape: const StadiumBorder(),
                  labelStyle: T.label.copyWith(color: picked(key) ? Colors.white : C.heading))]),
            const SizedBox(height: Space.md),
          ]);
      return SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.md), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Filters', style: T.title), const SizedBox(height: Space.md),
        group('Services (has all you choose)', serviceKinds, services.contains, (v, on) => on ? services.add(v) : services.remove(v)),
        group('Rating', {4.5: '4.5 and up', 4.0: '4 and up', 3.0: '3 and up'}, (v) => v == rating, (v, on) => rating = on ? v : null),
        group('At the car wash', amenityNames, amenities.contains, (v, on) => on ? amenities.add(v) : amenities.remove(v)),
        group('Highest price', {for (final n in [300, 500, 1000, 2000]) n: kes(n)}, (v) => v == price, (v, on) => price = on ? v : null),
        if (located) group('Distance', {for (final n in [2, 5, 10]) n: 'Within $n km'}, (v) => v == km, (v, on) => km = on ? v : null),
        SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('Open now', style: T.strong), value: open, activeTrackColor: C.successText, onChanged: (v) => set(() => open = v)),
        SwitchListTile(contentPadding: EdgeInsets.zero, title: Text('Has a free time today', style: T.strong), value: today, activeTrackColor: C.successText, onChanged: (v) => set(() => today = v)),
        const SizedBox(height: Space.md),
        WashButton('Show results', onPressed: () => Navigator.pop(c, true)),
      ])));
    }));
    if (ok == true) _apply(() { _services = services; _amenities = amenities; _minRating = rating; _open = open; _maxPrice = price; _maxKm = km; _today = today; });
  }
}

class ProviderCard extends StatelessWidget {
  const ProviderCard(this.p, {super.key});
  final Provider p;
  @override
  Widget build(BuildContext context) {
    void open() => Navigator.push(context, screenRoute(ProviderScreen(id: p.id, preview: p)));
    final big = MediaQuery.textScalerOf(context).scale(1) > 1.25;
    final price = Column(crossAxisAlignment: big ? CrossAxisAlignment.start : CrossAxisAlignment.end, children: [
      Text('from', style: T.caption), Text(kes(p.fromPriceKes!), style: T.strong.copyWith(fontWeight: FontWeight.w700)),
    ]);
    final button = WashButton('Book wash', compact: true, onPressed: open);
    return AppCard(
      padding: const EdgeInsets.all(12), onTap: open,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ProviderPhoto(p.photoUrl, width: 104, height: 80, heroTag: 'photo-${p.id}'), const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(p.name, style: T.strong.copyWith(fontWeight: FontWeight.w700)), const SizedBox(height: 4),
            PlaceLine(area: p.area, km: p.distanceKm), const SizedBox(height: 6),
            Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              if (p.rating != null) RatingLine(p), OpenPill(p.openNow), if (p.opens != null) Text('${clock(p.opens!)} – ${clock(p.closes!)}', style: T.caption),
            ]),
          ])),
        ]),
        const Divider(height: Space.lg, color: C.border),
        if (big) ...[price, const SizedBox(height: Space.sm), button]
        else Row(children: [
          Expanded(child: Text(p.kinds.map((k) => serviceKinds[k] ?? k).join(' • '), style: T.caption)), const SizedBox(width: Space.sm),
          price, const SizedBox(width: 12), button,
        ]),
      ]),
    );
  }
}

class _ProviderMap extends StatelessWidget {
  const _ProviderMap(this.items);
  final List<Provider> items;
  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(Radii.card),
        child: SizedBox(height: MediaQuery.sizeOf(context).height * .55, child: FlutterMap(
          options: MapOptions(initialCameraFit: CameraFit.coordinates(coordinates: [for (final p in items) LatLng(p.lat, p.lng)], maxZoom: 14, padding: const EdgeInsets.all(56))),
          children: [
            TileLayer(urlTemplate: mapTileUrl),
            MarkerLayer(markers: [for (final p in items) Marker(point: LatLng(p.lat, p.lng), width: Sizes.touch, height: Sizes.touch,
                child: RoundIcon(I.pin, label: p.name, onTap: () => Navigator.push(context, screenRoute(ProviderScreen(id: p.id, preview: p)))))]),
          ],
        )),
      );
}
