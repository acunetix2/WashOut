import 'package:flutter/material.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/brand.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';

/// Release 2 screens (PRD 17.2): payment and vehicle check-in. Nothing here charges money or records a check-in.
/// Only reachable in builds made with --dart-define=PREVIEW_RELEASE_2=true.
const previewRelease2 = bool.fromEnvironment('PREVIEW_RELEASE_2');

class PreviewScreen extends StatelessWidget {
  const PreviewScreen({super.key});
  @override
  Widget build(BuildContext context) => WashPage(title: 'Release 2 preview', subtitle: 'Designs only. Not live yet.', children: [
        Loader<List<Booking>>(
          load: () async => [for (final b in (await AppScope.read(context).api.get('/v1/bookings') as Json)['items'] as List) Booking(b as Json)],
          builder: (context, items) => items.isEmpty ? const StatePanel(icon: I.calendar, title: 'Make a booking first', message: 'These screens use your latest booking.')
              : Column(children: [
                  for (final (t, w) in [('Payment', PaymentScreen(items.first)), ('Vehicle check-in', CheckInScreen(items.first))])
                    Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(onTap: () => Navigator.push(context, screenRoute(w)),
                        child: Row(children: [Expanded(child: Text(t, style: T.strong)), const Icon(I.right, size: 20)]))),
                ]),
        ),
      ]);
}

class _PreviewNote extends StatelessWidget {
  const _PreviewNote(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: Space.md), padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: C.warningSoft, borderRadius: BorderRadius.circular(Radii.field)),
        child: Row(children: [const Icon(I.warning, size: 20, color: C.warningText), const SizedBox(width: Space.sm), Expanded(child: Text(text, style: T.label.copyWith(color: C.warningText)))]),
      );
}

enum PayWith {
  mpesa('M-Pesa', 'Approve on your phone'),
  card('Card', 'Visa or Mastercard'),
  cash('At the car wash', 'Pay when you arrive');

  const PayWith(this.label, this.note);
  final String label, note;
  Widget mark({double width = 64}) => SizedBox(width: width, height: 28, child: Align(alignment: Alignment.centerLeft, child: switch (this) {
        mpesa => Image.asset('assets/brand/mpesa.png', width: width, excludeFromSemantics: true),
        card => const Icon(I.card, size: 28, color: C.heading),
        cash => const Icon(I.cash, size: 28, color: C.heading),
      }));
}

class _PaySummary extends StatelessWidget {
  const _PaySummary(this.b);
  final Booking b;
  @override
  Widget build(BuildContext context) => AppCard(child: Column(children: [
        Row(children: [ProviderPhoto(b.photoUrl, width: 104, height: 68), const SizedBox(width: Space.md),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(b.providerName, style: T.strong), const SizedBox(height: 4), PlaceLine(area: b.area)]))]),
        const Divider(height: Space.lg, color: C.border),
        Row(children: [Expanded(child: Text(b.serviceNames, style: T.body)), Text(kes(b.totalKes), style: T.title)]),
      ]));
}

class PaymentScreen extends StatefulWidget {
  const PaymentScreen(this.booking, {super.key});
  final Booking booking;
  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen> {
  PayWith _with = PayWith.mpesa;
  @override
  Widget build(BuildContext context) => WashPage(
        title: 'Payment', subtitle: 'Choose how to pay',
        footer: WashButton('Continue', onPressed: () => Navigator.push(context, screenRoute(PaymentOverviewScreen(widget.booking, _with)))),
        children: [
          const _PreviewNote('Preview. No money is taken.'),
          _PaySummary(widget.booking),
          const SizedBox(height: Space.md),
          const SectionTitle('Payment method'),
          // PRD 9.1 lists M-Pesa and paying at the car wash. Card was added at the owner's request.
          for (final m in PayWith.values)
            Padding(padding: const EdgeInsets.only(bottom: 12), child: EnterUp(index: m.index, child: Semantics(selected: _with == m, inMutuallyExclusiveGroup: true, child: AppCard(
              selected: _with == m, onTap: () => setState(() => _with = m),
              child: Row(children: [
                m.mark(), const SizedBox(width: Space.md),
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(m.label, style: T.strong), Text(m.note, style: T.small)])),
                Container(width: 24, height: 24, padding: const EdgeInsets.all(4), decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: _with == m ? C.primary : C.fieldBorder, width: 2)),
                    child: AnimatedScale(scale: _with == m ? 1 : 0, duration: motion(context, Motion.press), curve: Curves.easeOut, child: const DecoratedBox(decoration: BoxDecoration(color: C.primary, shape: BoxShape.circle), child: SizedBox.expand()))),
              ]),
            )))),
        ],
      );
}

class PaymentOverviewScreen extends StatelessWidget {
  const PaymentOverviewScreen(this.booking, this.method, {super.key});
  final Booking booking;
  final PayWith method;
  @override
  Widget build(BuildContext context) {
    final b = booking, cash = method == PayWith.cash;
    void go() => Navigator.push(context, screenRoute(cash ? PaymentResultScreen(b, method, paid: true) : ProcessingScreen(b, method)));
    return WashPage(
      title: 'Payment overview', subtitle: 'Check before you confirm',
      footer: SwipeButton(cash ? 'Swipe to confirm' : 'Swipe to pay ${kes(b.totalKes)}', action: cash ? 'Confirm' : 'Pay ${kes(b.totalKes)}', icon: I.forward, onConfirm: go),
      children: [
        const _PreviewNote('Preview. No money is taken.'),
        _PaySummary(b),
        const SizedBox(height: 12),
        AppCard(child: Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Payment method', style: T.small), Text(method.label, style: T.strong)])),
          SizedBox(width: method == PayWith.mpesa ? 88 : 28, child: method.mark(width: method == PayWith.mpesa ? 88 : 28)),
        ])),
        if (method == PayWith.card) Padding(padding: const EdgeInsets.only(top: Space.sm), child: Text("You enter the card on the payment company's page. WashOut does not see the number.", style: T.small)),
        const SizedBox(height: Space.md),
        const SectionTitle('Booking details'),
        AppCard(child: Column(children: [
          DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', timeOf(b.startsAt)), DetailRow(I.pin, 'Location', b.address),
        ])),
      ],
    );
  }
}

class ProcessingScreen extends StatelessWidget {
  const ProcessingScreen(this.booking, this.method, {super.key});
  final Booking booking;
  final PayWith method;
  @override
  Widget build(BuildContext context) {
    void end(bool paid) => Navigator.pushReplacement(context, screenRoute(PaymentResultScreen(booking, method, paid: paid)));
    final mpesa = method == PayWith.mpesa;
    return WashPage(
      footer: Row(children: [
        Expanded(child: WashButton('Show failed', compact: true, look: ButtonLook.outline, onPressed: () => end(false))), const SizedBox(width: 12),
        Expanded(child: WashButton('Show paid', compact: true, onPressed: () => end(true))),
      ]),
      children: [
        const SizedBox(height: 72),
        const Center(child: WashLoader(size: 104)), const SizedBox(height: Space.xl),
        RevealText(mpesa ? 'Check your phone' : 'Processing payment', style: T.display, align: TextAlign.center), const SizedBox(height: Space.sm),
        Text(mpesa ? 'Enter your M-Pesa PIN to pay ${kes(booking.totalKes)}.' : 'Please wait while we confirm your payment.', style: T.body, textAlign: TextAlign.center),
        if (mpesa) ...[const SizedBox(height: Space.lg), Center(child: method.mark(width: 120))],
        const SizedBox(height: Space.xl),
        const _PreviewNote('Preview. No payment was started. Use the buttons to see each result.'),
      ],
    );
  }
}

class PaymentResultScreen extends StatelessWidget {
  const PaymentResultScreen(this.booking, this.method, {super.key, required this.paid});
  final Booking booking;
  final PayWith method;
  final bool paid;
  @override
  Widget build(BuildContext context) {
    final b = booking, nav = Navigator.of(context), cash = method == PayWith.cash;
    void done() => nav.popUntil((r) => r.isFirst);
    const note = _PreviewNote('Preview. No money was taken.');
    if (!paid) {
      return WashPage(footer: WashButton('Try again', onPressed: nav.maybePop), children: [
        const SizedBox(height: Space.xl),
        const StatePanel(icon: I.warning, title: "Payment didn't go through", message: 'Your booking is still saved. Try again or choose another way to pay.'), note,
      ]);
    }
    return Scaffold(body: Stack(children: [
      const Positioned(left: 0, right: 0, bottom: 0, height: 96, child: EnterUp(delayMs: 200, child: Swoosh(SwooshKind.footer))),
      SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, 96), children: [
        const WashHeader(back: false), const SizedBox(height: Space.md),
        Center(child: ResultMark(waiting: cash)), const SizedBox(height: Space.md),
        Semantics(liveRegion: true, header: true, child: RevealText(cash ? 'Pay when you arrive' : 'Payment received', style: T.display, align: TextAlign.center, delayMs: 250)),
        const SizedBox(height: Space.sm),
        Text(kes(b.totalKes), style: T.title, textAlign: TextAlign.center), const SizedBox(height: Space.lg),
        EnterUp(delayMs: 350, child: AppCard(child: Column(children: [
          DetailRow(I.ticket, 'Booking ID', b.reference), DetailRow(I.cash, cash ? 'Pay with' : 'Paid with', method.label), DetailRow(I.car, 'Service', b.serviceNames),
          DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', timeOf(b.startsAt)),
        ]))),
        const SizedBox(height: Space.md), note,
        WashButton('Done', onPressed: done),
      ])),
    ]));
  }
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
        const _PreviewNote('Preview. Check-in records are not live yet.'),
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
