import 'package:flutter/material.dart';
import '../data/app_state.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';

/// Turns on Release 2 (PRD 17.2): the wallet with practice payments, and the check-in design below. Nothing charges money or records a check-in.
/// Only in builds made with --dart-define=PREVIEW_RELEASE_2=true.
const previewRelease2 = bool.fromEnvironment('PREVIEW_RELEASE_2');

class PreviewScreen extends StatelessWidget {
  const PreviewScreen({super.key});
  @override
  Widget build(BuildContext context) => WashPage(title: 'Release 2 preview', subtitle: 'Designs only. Not live yet.', children: [
        Loader<List<Booking>>(
          load: () async => [for (final b in (await AppScope.read(context).api.get('/v1/bookings') as Json)['items'] as List) Booking(b as Json)],
          builder: (context, items) => items.isEmpty ? const StatePanel(icon: I.calendar, title: 'Make a booking first', message: 'These screens use your latest booking.')
              : Column(children: [
                  for (final (t, w) in [('Vehicle check-in', CheckInScreen(items.first))])
                    Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(onTap: () => Navigator.push(context, screenRoute(w)),
                        child: Row(children: [Expanded(child: Text(t, style: T.strong)), const Icon(I.right, size: 20)]))),
                ]),
        ),
      ]);
}

class CheckInScreen extends StatelessWidget {
  const CheckInScreen(this.booking, {super.key});
  final Booking booking;
  @override
  Widget build(BuildContext context) {
    final b = booking;
    return WashPage(
      title: 'Vehicle check-in', subtitle: 'What the car wash records when it receives your vehicle',
      children: [
        const Notice('Preview. Check-in records are not live yet.'),
        AppCard(child: Row(children: [
          Container(width: 72, height: 64, decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(Radii.field)), child: const Icon(I.car, size: 38, color: C.heading)), const SizedBox(width: Space.md),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(b.vehicleLabel, style: T.strong), Text(b.registration, style: T.body), const SizedBox(height: 4), PlaceLine(area: b.providerName)])),
        ])),
        const SizedBox(height: Space.md),
        const SectionTitle('Vehicle photos'),
        Row(children: [for (final (i, side) in ['Front', 'Side', 'Rear'].indexed) ...[
          if (i > 0) const SizedBox(width: 12),
          Expanded(child: EnterUp(index: i, child: Container(height: 96, decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(Radii.field)),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [const Icon(I.camera, size: 26, color: C.secondary), const SizedBox(height: 4), Text(side, style: T.caption)])))),
        ]]),
        const SizedBox(height: Space.md),
        const SectionTitle('Condition report'),
        const AppCard(child: Column(children: [
          DetailRow(I.car, 'Exterior', 'Not recorded'), DetailRow(I.seat, 'Interior', 'Not recorded'), DetailRow(I.warning, 'Visible damage', 'Not recorded'), DetailRow(I.key, 'Keys', 'Not recorded'),
        ])),
        const SizedBox(height: Space.md),
        Text('Photos show visible condition only.', style: T.small),
      ],
    );
  }
}
