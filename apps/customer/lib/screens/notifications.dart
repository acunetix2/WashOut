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
import 'bookings.dart';
import 'vehicles.dart';

/// Updates grouped by day, with filters. Opening the page marks nothing as read: opening an update does.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late final AppState _app = AppScope.read(context);
  final _loader = GlobalKey<LoaderState<List<AppNotification>>>();

  /// Changed here first, so the page answers at once. Put back if the server says no.
  final _read = <String>{}, _cleared = <String>{};
  int _filter = 0;

  bool _isNew(AppNotification n) => n.unread && !_read.contains(n.id);
  static const _filters = ['All', 'Unread', 'Bookings', 'Wash updates', 'Payments'];
  bool _in(int filter, AppNotification n) => switch (filter) { 0 => true, 1 => _isNew(n), 2 => n.kind == 'booking', 3 => n.kind == 'wash', _ => n.kind == 'payment' };

  Future<void> _send(String what, Set<String> into, Iterable<AppNotification> items) async {
    final ids = [for (final n in items) n.id];
    if (ids.isEmpty) return;
    setState(() => into.addAll(ids));
    try {
      await _app.api.post('/v1/notifications/$what', {'ids': ids});
      _app.touched();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => into.removeAll(ids));
      toast(context, e.message);
    }
  }

  Future<void> _markRead(Iterable<AppNotification> items) => _send('read', _read, items.where(_isNew));
  Future<void> _clear(Iterable<AppNotification> items) => _send('clear', _cleared, items);

  Future<void> _clearAll(List<AppNotification> items) async {
    final n = items.length;
    if (await confirm(context, n == 1 ? 'Clear this notification?' : 'Clear $n notifications?', 'Your bookings and receipts are not affected.', n == 1 ? 'Clear it' : 'Clear all $n', keep: 'Go back') && mounted) await _clear(items);
  }

  void _open(AppNotification n) {
    unawaited(_markRead([n]));
    if (n.bookingId case final id?) Navigator.push(context, screenRoute(BookingScreen(id: id)));
  }

  Future<void> _more(AppNotification n) async {
    final act = await chooseFrom(context, n.title, {if (_isNew(n)) 'read': 'Mark as read', 'clear': 'Clear'}, null);
    if (!mounted) return;
    if (act == 'read') await _markRead([n]);
    if (act == 'clear') await _clear([n]);
  }

  static String _day(DateTime at) {
    final d = nairobi(at), age = nairobiToday().difference(DateTime.utc(d.year, d.month, d.day)).inDays;
    return age <= 0 ? 'Today' : age == 1 ? 'Yesterday' : age < 7 ? 'This week' : 'Earlier';
  }

  @override
  Widget build(BuildContext context) => WashPage(
        title: 'Notifications', onRefresh: () async => _loader.currentState?.reload(),
        children: [
          Loader<List<AppNotification>>(
            key: _loader, refreshOn: _app.changes, skeleton: const SkeletonList(height: 80, count: 4),
            load: () async => [for (final n in (await _app.api.get('/v1/notifications') as Json)['items'] as List) AppNotification(n as Json)],
            builder: (context, loaded) {
              final all = loaded.where((n) => !_cleared.contains(n.id)).toList(), shown = all.where((n) => _in(_filter, n)).toList(), unread = shown.where(_isNew).length;
              if (all.isEmpty) return const StatePanel(icon: I.bell, title: 'No notifications', message: 'Updates about your bookings, washes and payments will show here.');
              return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                ChoiceChips(_filters, value: _filter, onChanged: (i) => setState(() => _filter = i), badgeLabel: 'unread',
                    badges: [for (var i = 0; i < _filters.length; i++) all.where((n) => _isNew(n) && _in(i, n)).length]),
                const SizedBox(height: Space.md),
                if (shown.isEmpty) StatePanel(icon: I.bell, title: _filter == 1 ? "You're up to date" : 'Nothing here', message: _filter == 1 ? 'You have read everything.' : 'There are no updates of this kind.')
                else ...[
                  Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
                    WashButton('Mark all as read', compact: true, look: ButtonLook.quiet, onPressed: unread == 0 ? null : () => _markRead(shown)),
                    WashButton('Clear all', compact: true, look: ButtonLook.quiet, onPressed: () => _clearAll(shown)),
                  ]),
                  // Newest first, so each day's updates are already together.
                  for (final (i, n) in shown.indexed) ...[
                    if (i == 0 || _day(shown[i - 1].at) != _day(n.at)) SectionTitle(_day(n.at)),
                    Padding(key: ValueKey(n.id), padding: const EdgeInsets.only(bottom: 12), child: Dismissible(
                      key: ValueKey('swipe-${n.id}'), onDismissed: (_) => _clear([n]),
                      background: const _ClearHint(Alignment.centerLeft), secondaryBackground: const _ClearHint(Alignment.centerRight),
                      child: _Row(n, isNew: _isNew(n), onTap: () => _open(n), onMore: () => _more(n)),
                    )),
                  ],
                ],
              ]);
            },
          ),
        ],
      );
}

class _ClearHint extends StatelessWidget {
  const _ClearHint(this.side);
  final Alignment side;
  @override
  Widget build(BuildContext context) => Container(alignment: side, padding: const EdgeInsets.symmetric(horizontal: Space.lg),
      decoration: BoxDecoration(color: C.dangerSoft, borderRadius: BorderRadius.circular(Radii.card)), child: Text('Clear', style: T.strong.copyWith(color: C.danger)));
}

class _Row extends StatelessWidget {
  const _Row(this.n, {required this.isNew, required this.onTap, required this.onMore});
  final AppNotification n;
  final bool isNew;
  final VoidCallback onTap, onMore;
  @override
  Widget build(BuildContext context) => AppCard(
        onTap: onTap, padding: const EdgeInsets.fromLTRB(Space.md, 12, 4, 12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(width: 40, height: 40, decoration: BoxDecoration(color: isNew ? C.primarySoft : C.soft, shape: BoxShape.circle),
              child: Icon(switch (n.kind) { 'payment' => I.receipt, 'wash' => I.drop, _ => I.calendarOn }, size: 22, color: C.heading)),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Flexible(child: Text(n.title, style: isNew ? T.strong.copyWith(fontWeight: FontWeight.w700) : T.strong.copyWith(fontWeight: FontWeight.w500))),
              if (isNew) Semantics(label: 'Unread', child: Container(margin: const EdgeInsets.only(left: Space.sm), width: 8, height: 8, decoration: const BoxDecoration(color: C.primary, shape: BoxShape.circle))),
            ]),
            const SizedBox(height: 2), Text(n.body, style: T.small), const SizedBox(height: 6),
            Text(_NotificationsScreenState._day(n.at) == 'Today' ? timeOf(n.at) : '${shortDate(n.at)}, ${timeOf(n.at)}', style: T.caption),
          ])),
          RoundIcon(I.more, label: 'Options for ${n.title}', onTap: onMore),
        ]),
      );
}
