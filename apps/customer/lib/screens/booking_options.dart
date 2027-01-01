import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import 'bookings.dart';
import 'info.dart';
import 'vehicles.dart';

Future<void> openOutside(BuildContext context, Uri u) async {
  if (!await launchUrl(u, mode: LaunchMode.externalApplication).catchError((_) => false) && context.mounted) toast(context, "Couldn't open that on this phone.");
}

/// Asks first. Returns the cancelled booking, or null when nothing changed.
Future<Booking?> cancelBooking(BuildContext context, Booking b) async {
  final app = AppScope.read(context);
  if (!await confirm(context, 'Cancel this booking?', 'Your time at ${b.providerName} will be released.', 'Cancel booking')) return null;
  try {
    final done = Booking(await app.api.post('/v1/bookings/${b.id}/cancel') as Json);
    app.wallet?.sync([done]);
    app.touched();
    return done;
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message);
    return null;
  }
}

String _stamp(DateTime d) => '${d.toUtc().toIso8601String().replaceAll(RegExp(r'[-:]'), '').split('.').first}Z';
/// Opens the phone's calendar with the booking filled in. Nothing is saved until the customer says so there.
Uri calendarLink(Booking b) => Uri.https('calendar.google.com', '/calendar/render', {
      'action': 'TEMPLATE', 'text': 'Car wash at ${b.providerName}', 'dates': '${_stamp(b.startsAt)}/${_stamp(b.endsAt)}', 'location': '${b.address}, ${b.area}', 'details': '${b.serviceNames} for ${b.registration}. Booking ${b.reference}.',
    });
Uri mapLink(Booking b) => Uri.https('www.google.com', '/maps/search/', {'api': '1', 'query': '${b.lat},${b.lng}'});
String shareText(Booking b) => 'Car wash at ${b.providerName}, ${b.area}\n${dateOf(b.startsAt)}, ${timeOf(b.startsAt)}\n${b.vehicleLabel}, ${b.registration}\n${mapLink(b)}';

/// Everything a customer can do with one booking. What the car wash does not allow is explained instead of hidden.
class BookingOptions extends StatelessWidget {
  const BookingOptions(this.b, {super.key, this.before, this.onCancelled});
  final Booking b;

  /// Runs before an option opens, to close the sheet it is in.
  final VoidCallback? before;
  final void Function(Booking)? onCancelled;

  @override
  Widget build(BuildContext context) {
    // The sheet is gone by the time a page opens, so the page opens from the screen below it.
    final nav = Navigator.of(context), below = nav.context;
    void go(void Function() f) { before?.call(); f(); }
    void open(Widget w) => go(() => nav.push(screenRoute(w)));
    final late = 'Too late to change in the app, or ${b.providerName} does not allow it. Call them instead.';
    final rows = <Widget>[
      if (b.isUpcoming) ...[
        _Option(I.clock, 'Change the time', b.canReschedule ? 'Pick another free time' : late, b.canReschedule ? () => open(RescheduleScreen(b)) : null),
        _Option(I.calendar, 'Add to calendar', 'So your phone reminds you', () => go(() => openOutside(below, calendarLink(b)))),
      ],
      if (b.isDone || b.isCancelled) _Option(I.calendar, 'Book again', 'Same vehicle and services', () => go(() => bookAgain(below, b))),
      _Option(I.share, 'Share', 'Send the time and place to someone', () => go(() => SharePlus.instance.share(ShareParams(text: shareText(b), subject: 'Car wash at ${b.providerName}')))),
      _Option(I.phone, 'Call the car wash', prettyPhone(b.providerPhone), () => go(() => openOutside(below, Uri(scheme: 'tel', path: b.providerPhone)))),
      if (!b.isCancelled) _Option(I.directions, 'Directions', '${b.address}, ${b.area}', () => go(() => openOutside(below, Uri.parse('geo:${b.lat},${b.lng}?q=${b.lat},${b.lng}(${Uri.encodeComponent(b.providerName)})')))),
      _Option(I.help, 'Get help', 'Questions, or a problem with this wash', () => open(const HelpScreen())),
      if (b.isUpcoming) _Option(I.close, 'Cancel booking', b.canCancel ? 'Your time is released' : late, b.canCancel ? () => go(() async { final done = await cancelBooking(below, b); if (done != null) onCancelled?.call(done); }) : null, danger: true),
    ];
    return Column(children: [for (final (i, r) in rows.indexed) ...[if (i > 0) const Divider(height: 1, indent: 56, color: C.border), r]]);
  }
}

class _Option extends StatelessWidget {
  const _Option(this.icon, this.label, this.note, this.onTap, {this.danger = false});
  final IconData icon;
  final String label, note;
  final VoidCallback? onTap;
  final bool danger;
  @override
  Widget build(BuildContext context) {
    final ink = onTap == null ? C.secondary : danger ? C.danger : C.heading;
    return Semantics(button: true, enabled: onTap != null, child: InkWell(onTap: onTap, child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 12),
      child: Row(children: [
        Icon(icon, size: 24, color: ink), const SizedBox(width: Space.md),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: T.strong.copyWith(color: ink)), Text(note, style: T.small)])),
        if (onTap != null) const Padding(padding: EdgeInsets.only(left: Space.sm), child: Icon(I.right, size: 18, color: C.secondary)),
      ]),
    )));
  }
}

Future<void> showBookingOptions(BuildContext context, Booking b) => showModalBottomSheet<void>(
      context: context, isScrollControlled: true, constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .85),
      builder: (c) => SafeArea(child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(bottom: Space.md), children: [
        Padding(padding: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, Space.sm), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(b.providerName, style: T.title), Text('${shortDate(b.startsAt)}, ${timeOf(b.startsAt)} · ${b.registration}', style: T.small),
        ])),
        BookingOptions(b, before: () => Navigator.pop(c)),
      ])),
    );
