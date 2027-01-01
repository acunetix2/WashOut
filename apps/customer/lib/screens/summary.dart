import 'dart:math';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import 'bookings.dart';

typedef Vehicle = ({String registration, String label, int washes, int spent, Booking last});

/// What finished washes add up to. Amounts are the booked prices, wherever they were paid.
class WashSummary {
  WashSummary(List<Booking> all, {required DateTime today}) {
    final done = [for (final b in all) if (b.isDone) b]..sort((a, b) => b.startsAt.compareTo(a.startsAt));
    washes = done.length;
    int sum(Iterable<Booking> x) => x.fold(0, (n, b) => n + b.totalKes);
    bool inMonth(Booking b, DateTime m) { final d = nairobi(b.startsAt); return d.year == m.year && d.month == m.month; }
    months = [for (var i = 5; i >= 0; i--) DateTime.utc(today.year, today.month - i)].map((m) => (month: m, spent: sum(done.where((b) => inMonth(b, m))), washes: done.where((b) => inMonth(b, m)).length)).toList();
    spentThisYear = sum(done.where((b) => nairobi(b.startsAt).year == today.year));
    saved = done.fold(0, (n, b) => n + b.rewardKes);
    final plates = {for (final b in done) b.registration};
    vehicles = [for (final p in plates) () { final own = done.where((b) => b.registration == p); return (registration: p, label: own.first.vehicleLabel, washes: own.length, spent: sum(own), last: own.first); }()];
    final counts = <String, int>{};
    for (final b in done) { counts[b.providerName] = (counts[b.providerName] ?? 0) + 1; }
    favourite = counts.isEmpty ? null : counts.entries.reduce((a, b) => b.value > a.value ? b : a).key;
  }
  late final int washes, spentThisYear, saved;
  late final List<({DateTime month, int spent, int washes})> months;
  late final List<Vehicle> vehicles;
  late final String? favourite;
}

String daysAgo(DateTime at, DateTime today) {
  final d = nairobi(at), n = today.difference(DateTime.utc(d.year, d.month, d.day)).inDays;
  return n <= 0 ? 'today' : n == 1 ? 'yesterday' : n < 60 ? '$n days ago' : '${n ~/ 30} months ago';
}

/// The line above the bookings: this month at a glance.
class SummaryCard extends StatelessWidget {
  const SummaryCard(this.all, {super.key});
  final List<Booking> all;
  @override
  Widget build(BuildContext context) {
    final s = WashSummary(all, today: nairobiToday()), now = s.months.last;
    if (s.washes == 0) return const SizedBox();
    return Padding(padding: const EdgeInsets.only(bottom: Space.md), child: AppCard(
      onTap: () => Navigator.push(context, screenRoute(const SummaryScreen())),
      child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('This month', style: T.small), Text(kes(now.spent), style: T.title),
          Text('${now.washes} ${now.washes == 1 ? 'wash' : 'washes'} · last one ${daysAgo(s.vehicles.first.last.startsAt, nairobiToday())}', style: T.small),
        ])),
        const Icon(I.right, size: 20, color: C.heading),
      ]),
    ));
  }
}

class SummaryScreen extends StatelessWidget {
  const SummaryScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.read(context);
    return WashPage(title: 'Your summary', subtitle: 'Finished washes, at the prices you booked', children: [
      Loader<List<Booking>>(
        load: () async => [for (final b in (await app.api.get('/v1/bookings') as Json)['items'] as List) Booking(b as Json)],
        refreshOn: app.changes, builder: (context, all) => _Summary(all),
      ),
    ]);
  }
}

class _Summary extends StatelessWidget {
  const _Summary(this.all);
  final List<Booking> all;
  @override
  Widget build(BuildContext context) {
    final today = nairobiToday(), s = WashSummary(all, today: today);
    if (s.washes == 0) return const StatePanel(icon: I.car, title: 'No finished washes yet', message: 'After your first wash, your spending and vehicles show here.');
    final most = s.months.map((m) => m.spent).reduce(max);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      AppCard(child: Column(children: [
        DetailRow(I.cash, 'Spent in ${today.year}', kes(s.spentThisYear)), DetailRow(I.car, 'Washes', '${s.washes}'),
        if (s.saved > 0) DetailRow(I.gift, 'Saved with free washes', kes(s.saved)), if (s.favourite != null) DetailRow(I.pin, 'Most visited', s.favourite!),
      ])),
      const SizedBox(height: Space.md), const SectionTitle('Last 6 months'),
      AppCard(child: Column(children: [
        for (final m in s.months) Semantics(label: '${DateFormat('MMMM').format(m.month)}: ${kes(m.spent)}, ${m.washes} washes', excludeSemantics: true, child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(children: [
          SizedBox(width: MediaQuery.textScalerOf(context).scale(36), child: Text(DateFormat('MMM').format(m.month), style: T.label)), const SizedBox(width: Space.sm),
          Expanded(child: Align(alignment: Alignment.centerLeft, child: FractionallySizedBox(widthFactor: most == 0 ? 0.01 : max(.01, m.spent / most), child: Container(height: 12, decoration: BoxDecoration(color: m.month.month == today.month ? C.primary : C.navy, borderRadius: BorderRadius.circular(4)))))),
          const SizedBox(width: Space.sm), SizedBox(width: MediaQuery.textScalerOf(context).scale(80), child: Text(kes(m.spent), style: T.label, textAlign: TextAlign.end)),
        ]))),
      ])),
      const SizedBox(height: Space.md), const SectionTitle('Your vehicles'),
      for (final v in s.vehicles) Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(
        onTap: () => bookAgain(context, v.last),
        child: Row(children: [
          const Icon(I.car, size: 26, color: C.heading), const SizedBox(width: Space.md),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${v.label}, ${v.registration}', style: T.strong), Text('Last washed ${daysAgo(v.last.startsAt, today)}', style: T.small), Text('${v.washes} ${v.washes == 1 ? 'wash' : 'washes'}, ${kes(v.spent)}', style: T.small)])),
          Text('Book again', style: T.label),
        ]),
      )),
    ]);
  }
}
