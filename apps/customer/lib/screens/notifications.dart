import 'package:flutter/material.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import 'bookings.dart';

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.read(context);
    return WashPage(title: 'Notifications', children: [
      Loader<List<AppNotification>>(
        skeleton: const SkeletonList(height: 80, count: 4),
        load: () async {
          final r = await app.api.get('/v1/notifications') as Json;
          if ((r['unread'] as int) > 0) {
            app.api.post('/v1/notifications/read').then((_) => app.touched(), onError: (Object e) { if (e is! ApiException) throw e; });
          }
          return [for (final n in r['items'] as List) AppNotification(n as Json)];
        },
        builder: (context, items) => items.isEmpty
            ? const StatePanel(icon: I.bell, title: 'No notifications yet', message: 'Booking updates will show here.')
            : Column(children: [for (final (i, n) in items.indexed) Padding(padding: const EdgeInsets.only(bottom: 12), child: EnterUp(index: i, child: AppCard(
                onTap: n.bookingId == null ? null : () => Navigator.push(context, screenRoute(BookingScreen(id: n.bookingId!))),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(n.title, style: T.strong), const SizedBox(height: 2), Text(n.body, style: T.small), const SizedBox(height: 6), Text('${shortDate(n.at)}, ${timeOf(n.at)}', style: T.caption),
                  ])),
                  if (n.unread) Semantics(label: 'New', child: Container(margin: const EdgeInsets.only(top: 6, left: 8), width: 10, height: 10, decoration: const BoxDecoration(color: C.primary, shape: BoxShape.circle))),
                ]),
              )))]),
      ),
    ]);
  }
}
