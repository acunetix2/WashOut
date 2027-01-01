import 'dart:async';
import 'package:flutter/material.dart';
import 'package:share_plus/share_plus.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../data/wallet.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/brand.dart';
import '../widgets/buttons.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';
import '../widgets/wallet_card.dart';
import 'bookings.dart';
import 'card.dart';
import 'provider_detail.dart';
import 'shell.dart';

/// Pages of the paying flow share this name, so they all close together once the customer confirms.
const _payFlow = 'pay';
void openPay(BuildContext context, Booking b) => Navigator.push(context, screenRoute(PaymentScreen(b), name: _payFlow));

Wallet _walletOf(BuildContext c) => AppScope.read(c).wallet!;
String? _phoneOf(BuildContext c) => _walletOf(c).mpesaPhone ?? AppScope.read(c).me?.phone;

(String, IconData, Color, Color) _look(PayState s) => switch (s) {
      PayState.waiting => ('Waiting', I.clock, C.warningText, C.warningSoft),
      PayState.paid => ('Paid', I.checkCircle, C.successText, C.successSoft),
      PayState.failed => ('Not paid', I.cancelled, C.danger, C.dangerSoft),
      PayState.atWash => ('Pay on arrival', I.cash, C.secondary, C.soft),
      PayState.refunding => ('Refund on its way', I.refund, C.progress, C.progressSoft),
      PayState.refunded => ('Refunded', I.refund, C.successText, C.successSoft),
    };
Widget _pill(PayState s) {
  final (t, i, f, b) = _look(s);
  return Pill(t, i, f, b);
}

class _Mark extends StatelessWidget {
  const _Mark(this.method, {this.width = 64});
  final PayWith method;
  final double width;
  @override
  Widget build(BuildContext context) => SizedBox(width: width, height: 28, child: Align(alignment: Alignment.centerLeft, child: switch (method) {
        PayWith.mpesa => Image.asset('assets/brand/mpesa.png', width: width, excludeFromSemantics: true),
        PayWith.card => const Icon(I.card, size: 28, color: C.heading),
        PayWith.cash => const Icon(I.cash, size: 28, color: C.heading),
      }));
}

/// Shown on every payment screen until real payments are on.
class PracticeNote extends StatelessWidget {
  const PracticeNote({super.key});
  @override
  Widget build(BuildContext context) => _walletOf(context).practice ? const Notice('Practice. No money is taken.') : const SizedBox();
}

/// The Wallet tab: what is due, ways to pay, rewards and recent payments.
class WalletScreen extends StatefulWidget {
  const WalletScreen({super.key});
  @override
  State<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends State<WalletScreen> {
  final _loader = GlobalKey<LoaderState<List<Booking>>>();
  late final AppState _app = AppScope.read(context);
  late final Wallet _wallet = _app.wallet!;

  Future<List<Booking>> _load() async {
    final (bookings, _) = await (_app.api.get('/v1/bookings'), _wallet.refresh()).wait.onError<ParallelWaitError>((e, _) => throw (e.errors as (AsyncError?, AsyncError?)).$1?.error ?? (e.errors as (AsyncError?, AsyncError?)).$2!.error);
    final all = [for (final b in (bookings as Json)['items'] as List) Booking(b as Json)];
    _wallet.sync(all);
    return all;
  }

  @override
  Widget build(BuildContext context) {
    void open(Widget w) => Navigator.push(context, screenRoute(w));
    return WashPage(
      back: false, title: 'Wallet', subtitle: 'Pay for washes and see your receipts',
      onRefresh: () async => _loader.currentState?.reload(),
      children: [
        const PracticeNote(),
        Loader<List<Booking>>(
          key: _loader, load: _load, refreshOn: _app.changes, skeleton: const SkeletonList(count: 2),
          builder: (context, all) => ListenableBuilder(listenable: _wallet, builder: (context, _) {
            final due = all.where(_wallet.isDue).toList()..sort((a, b) => a.startsAt.compareTo(b.startsAt));
            final recent = _wallet.payments.take(3).toList();
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (!_wallet.open) const Notice('Paying in the app is off right now. Pay at the car wash.'),
              _DueCard(due),
              const SizedBox(height: Space.md),
              if (due.length > 1) ...[
                const SectionTitle('To pay'),
                for (final (i, b) in due.indexed) Padding(padding: const EdgeInsets.only(bottom: 12), child: EnterUp(key: ValueKey(b.id), index: i, child: _DueRow(b))),
                const SizedBox(height: Space.xs),
              ],
              AppCard(padding: EdgeInsets.zero, child: Column(children: [
                _Link(I.card, 'Ways to pay', '${_wallet.preferred.label} is your first choice', () => open(const PayMethodsScreen())),
                const Divider(height: 1, indent: Space.md, endIndent: Space.md, color: C.border),
                _Link(I.gift, 'Rewards', 'Loyalty cards and free washes', () => open(const RewardsScreen())),
              ])),
              const SizedBox(height: Space.md),
              SectionTitle('Recent activity', trailing: recent.isEmpty ? null : WashButton('See all', compact: true, look: ButtonLook.quiet, onPressed: () => open(const ActivityScreen()))),
              const SizedBox(height: Space.xs),
              if (recent.isEmpty) AppCard(child: Row(children: [const Icon(I.receipt, size: 26, color: C.secondary), const SizedBox(width: Space.md), Expanded(child: Text('Your payments and receipts will show here.', style: T.body))]))
              else for (final p in recent) Padding(padding: const EdgeInsets.only(bottom: 12), child: _ActivityRow(p)),
            ]);
          }),
        ),
      ],
    );
  }
}

class _DueCard extends StatelessWidget {
  const _DueCard(this.due);
  final List<Booking> due;
  @override
  Widget build(BuildContext context) {
    final one = due.length == 1 ? due.first : null;
    final app = AppScope.of(context), phone = _phoneOf(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 420), child: WalletCard(
          amount: kes(due.fold(0, (n, b) => n + b.totalKes)), name: app.me?.fullName ?? '', phone: phone == null ? null : _masked(phone)))),
      const SizedBox(height: Space.lg),
      Text(due.isEmpty ? (_walletOf(context).open ? "You're all paid up" : 'Nothing to pay here') : one != null ? '${one.providerName}, ${shortDate(one.startsAt)}' : 'For ${due.length} bookings', style: T.strong, textAlign: TextAlign.center),
      const SizedBox(height: 12),
      due.isEmpty ? WashButton('Find a car wash', look: ButtonLook.outline, onPressed: () => Shell.openHome(context))
          : WashButton(one != null ? 'Pay now' : 'Pay the next one', onPressed: () => openPay(context, due.first)),
    ]);
  }

  /// Like 0712 ••• 678, because a wallet is often opened with people around.
  static String _masked(String phone) => '0${phone.substring(4, 7)} ••• ${phone.substring(phone.length - 3)}';
}

class _DueRow extends StatelessWidget {
  const _DueRow(this.b);
  final Booking b;
  @override
  Widget build(BuildContext context) => AppCard(child: Row(children: [
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(b.providerName, style: T.strong), Text('${dateOf(b.startsAt)}, ${timeOf(b.startsAt)}', style: T.small), const SizedBox(height: 4), Text(kes(b.totalKes), style: T.strong),
        ])),
        const SizedBox(width: Space.sm),
        WashButton('Pay', compact: true, onPressed: () => openPay(context, b)),
      ]));
}

class _Link extends StatelessWidget {
  const _Link(this.icon, this.title, this.note, this.onTap);
  final IconData icon;
  final String title, note;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 4), leading: Icon(icon, size: 26, color: C.heading),
        title: Text(title, style: T.strong), subtitle: Text(note, style: T.small), trailing: const Icon(I.right, size: 20, color: C.heading), onTap: onTap);
}

class _ActivityRow extends StatelessWidget {
  const _ActivityRow(this.p);
  final Payment p;
  @override
  Widget build(BuildContext context) => AppCard(
        onTap: () => Navigator.push(context, screenRoute(p.hasReceipt ? ReceiptScreen(p.id) : PaymentStatusScreen(p.id))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Text(p.booking.providerName, style: T.strong)), const SizedBox(width: Space.sm), Text(kes(p.amountKes), style: T.strong),
          ]),
          const SizedBox(height: 2),
          Text('${p.booking.serviceNames} • ${shortDate(p.at)}, ${timeOf(p.at)}', style: T.small),
          const SizedBox(height: Space.sm),
          _pill(p.state),
        ]),
      );
}

/// On a booking: a Pay button while it is due, then how the payment stands. Takes no space when there is nothing to say.
class BookingPayment extends StatelessWidget {
  const BookingPayment(this.b, {super.key});
  final Booking b;
  @override
  Widget build(BuildContext context) {
    final wallet = AppScope.read(context).wallet;
    if (wallet == null) return const SizedBox();
    return ListenableBuilder(listenable: wallet, builder: (context, _) {
      final p = wallet.latestFor(b.id), can = wallet.canPay(b);
      Widget space(Widget w) => Padding(padding: const EdgeInsets.only(bottom: Space.md), child: w);
      if (b.status == 'pending_confirmation' && wallet.open && p == null) return space(Text('You can pay once the car wash confirms.', style: T.small, textAlign: TextAlign.center));
      if (p == null && !can || p?.state == PayState.atWash && b.isDone) return const SizedBox();
      return space(AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Icon(I.walletOn, size: 24, color: C.heading), const SizedBox(width: 12),
          Expanded(child: Text('Payment', style: T.strong)), const SizedBox(width: Space.sm),
          Flexible(child: p == null ? const Pill('Not paid yet', I.clock, C.warningText, C.warningSoft) : _pill(p.state)),
        ]),
        const SizedBox(height: Space.md),
        if (can) WashButton(switch (p?.state) { PayState.failed => 'Try again', PayState.atWash => 'Pay in the app instead', _ => 'Pay ${kes(b.totalKes)}' }, onPressed: () => openPay(context, b))
        else if (p!.hasReceipt) WashButton('View receipt', look: ButtonLook.outline, compact: true, onPressed: () => Navigator.push(context, screenRoute(ReceiptScreen(p.id))))
        else WashButton('View payment', look: ButtonLook.outline, compact: true, onPressed: () => Navigator.push(context, screenRoute(PaymentStatusScreen(p.id)))),
      ])));
    });
  }
}

class _MethodCard extends StatelessWidget {
  const _MethodCard(this.m, {required this.selected, required this.onTap, this.note});
  final PayWith m;
  final bool selected;
  final VoidCallback onTap;
  final String? note;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 12), child: EnterUp(index: m.index, child: Semantics(selected: selected, inMutuallyExclusiveGroup: true, child: AppCard(
        selected: selected, onTap: onTap,
        child: Row(children: [
          _Mark(m), const SizedBox(width: Space.md),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(m.label, style: T.strong), Text(note ?? m.note, style: T.small)])),
          Container(width: 24, height: 24, padding: const EdgeInsets.all(4), decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: selected ? C.primary : C.fieldBorder, width: 2)),
              child: AnimatedScale(scale: selected ? 1 : 0, duration: motion(context, Motion.press), curve: Curves.easeOut, child: const DecoratedBox(decoration: BoxDecoration(color: C.primary, shape: BoxShape.circle), child: SizedBox.expand()))),
        ]),
      ))));
}

class _PaySummary extends StatelessWidget {
  const _PaySummary(this.b);
  final Booking b;
  @override
  Widget build(BuildContext context) => AppCard(child: Column(children: [
        Row(children: [ProviderPhoto(b.photoUrl, width: 104, height: 68), const SizedBox(width: Space.md),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(b.providerName, style: T.strong), const SizedBox(height: 4), PlaceLine(area: b.area)]))]),
        const Divider(height: Space.lg, color: C.border),
        Row(children: [Expanded(child: Text(b.serviceNames, style: T.body)), const SizedBox(width: Space.sm), Text(kes(b.totalKes), style: T.title)]),
      ]));
}

/// Step 1: how to pay.
class PaymentScreen extends StatefulWidget {
  const PaymentScreen(this.booking, {super.key});
  final Booking booking;
  @override
  State<PaymentScreen> createState() => _PaymentScreenState();
}

class _PaymentScreenState extends State<PaymentScreen> {
  late PayWith _with = _walletOf(context).preferred;
  @override
  Widget build(BuildContext context) {
    final wallet = _walletOf(context);
    return ListenableBuilder(listenable: wallet, builder: (context, _) {
      final phone = _phoneOf(context), needsPhone = _with == PayWith.mpesa && phone == null;
      return WashPage(
        title: 'Payment', subtitle: 'Choose how to pay',
        footer: WashButton('Continue', onPressed: needsPhone ? null : () => Navigator.push(context, screenRoute(PaymentOverviewScreen(widget.booking, _with), name: _payFlow))),
        children: [
          const PracticeNote(),
          _PaySummary(widget.booking),
          const SizedBox(height: Space.md),
          const SectionTitle('Payment method'),
          for (final m in PayWith.values) _MethodCard(m, selected: _with == m, onTap: () => setState(() => _with = m)),
          if (_with == PayWith.mpesa) _MpesaNumber(phone),
          // Paystack's test mode refuses every other number.
          if (_with == PayWith.mpesa && wallet.practice && wallet is ApiWallet) const Padding(padding: EdgeInsets.only(top: 12), child: Notice('To practise with M-Pesa, change the number to 0710 000 000.')),
        ],
      );
    });
  }
}

class _MpesaNumber extends StatelessWidget {
  const _MpesaNumber(this.phone);
  final String? phone;
  @override
  Widget build(BuildContext context) => AppCard(child: Row(children: [
        Expanded(child: MergeSemantics(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('M-Pesa number', style: T.small), Text(phone == null ? 'Not set' : prettyPhone(phone!), style: T.strong)]))),
        const SizedBox(width: Space.sm),
        WashButton(phone == null ? 'Add' : 'Change', compact: true, look: ButtonLook.quiet, onPressed: () => Navigator.push(context, screenRoute(const MpesaNumberScreen(), name: _payFlow))),
      ]));
}

/// Changes the number asked for the M-Pesa PIN. The sign-in number stays the same.
class MpesaNumberScreen extends StatefulWidget {
  const MpesaNumberScreen({super.key});
  @override
  State<MpesaNumberScreen> createState() => _MpesaNumberScreenState();
}

class _MpesaNumberScreenState extends State<MpesaNumberScreen> {
  late final _number = TextEditingController(text: switch (_phoneOf(context)) { final p? => '0${p.substring(4)}', _ => '' });
  String? _error;
  @override
  void dispose() { _number.dispose(); super.dispose(); }
  void _save() {
    final p = normalizePhone(_number.text);
    if (p == null) return setState(() => _error = 'Enter a Kenyan mobile number, like 0712 345 678.');
    _walletOf(context).mpesaPhone = p;
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => WashPage(
        title: 'M-Pesa number', subtitle: 'This phone gets the PIN request',
        footer: WashButton('Save number', onPressed: _save),
        children: [
          LabeledField('Mobile number', _number, error: _error, keyboard: TextInputType.phone, caps: TextCapitalization.none, onChanged: (_) { if (_error != null) setState(() => _error = null); }),
          const SizedBox(height: Space.md),
          Text('Your sign-in number does not change.', style: T.small),
        ],
      );
}

/// Shows the card form, then asks at once how the payment ended.
Future<void> _openCard(NavigatorState nav, Wallet wallet, Payment p) async {
  await nav.push(screenRoute<void>(CardScreen(p.checkoutUrl!)));
  await wallet.follow(p.id);
}

/// Step 2: check, then swipe to pay.
class PaymentOverviewScreen extends StatefulWidget {
  const PaymentOverviewScreen(this.booking, this.method, {super.key});
  final Booking booking;
  final PayWith method;
  @override
  State<PaymentOverviewScreen> createState() => _PaymentOverviewScreenState();
}

class _PaymentOverviewScreenState extends State<PaymentOverviewScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _go() async {
    final wallet = _walletOf(context), b = widget.booking;
    setState(() { _busy = true; _error = null; });
    Payment? p;
    String? error;
    try {
      p = await wallet.pay(b, widget.method, phone: _phoneOf(context));
    } on ApiException catch (e) {
      error = e.message;
      // The answer got lost, but the PIN request may have gone out. Look before letting the customer try again.
      if (e.offline) {
        try { await wallet.refresh(); } on ApiException { /* Still offline. */ }
        final last = wallet.latestFor(b.id);
        if (last?.state == PayState.waiting || last?.state == PayState.paid) p = last;
      }
    }
    if (!mounted) return;
    if (p == null) return setState(() { _busy = false; _error = error; });
    final nav = Navigator.of(context);
    unawaited(nav.pushAndRemoveUntil(screenRoute(PaymentStatusScreen(p.id)), (r) => r.isFirst || r.settings.name != _payFlow));
    if (p.state == PayState.waiting && p.checkoutUrl != null) unawaited(_openCard(nav, wallet, p));
  }

  @override
  Widget build(BuildContext context) {
    final b = widget.booking, method = widget.method, cash = method == PayWith.cash, mpesa = method == PayWith.mpesa, phone = _phoneOf(context);
    return WashPage(
      title: 'Payment overview', subtitle: 'Check before you confirm',
      footer: Column(mainAxisSize: MainAxisSize.min, children: [
        InlineError(_error),
        SwipeButton(cash ? 'Swipe to confirm' : 'Swipe to pay ${kes(b.totalKes)}', action: cash ? 'Confirm' : 'Pay ${kes(b.totalKes)}', icon: I.forward, loading: _busy, busy: 'One moment…', onConfirm: _go),
      ]),
      children: [
        const PracticeNote(),
        _PaySummary(b),
        const SizedBox(height: 12),
        AppCard(child: Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('Payment method', style: T.small), Text(method.label, style: T.strong), if (mpesa && phone != null) Text(prettyPhone(phone), style: T.small)])),
          _Mark(method, width: mpesa ? 88 : 28),
        ])),
        if (method == PayWith.card) Padding(padding: const EdgeInsets.only(top: Space.sm), child: Text('You enter your card next, on a secure form from Paystack. WashOut does not see the number.', style: T.small)),
        const SizedBox(height: Space.md),
        const SectionTitle('Booking details'),
        AppCard(child: Column(children: [
          DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', timeOf(b.startsAt)), DetailRow(I.pin, 'Location', b.address),
        ])),
      ],
    );
  }
}

/// Step 3: follows one payment from waiting to paid or not paid. Leaving does not stop the payment.
class PaymentStatusScreen extends StatefulWidget {
  const PaymentStatusScreen(this.id, {super.key});
  final String id;
  @override
  State<PaymentStatusScreen> createState() => _PaymentStatusScreenState();
}

class _PaymentStatusScreenState extends State<PaymentStatusScreen> {
  late final Timer _ask;
  @override
  void initState() {
    super.initState();
    final wallet = _walletOf(context);
    _ask = Timer.periodic(const Duration(seconds: 4), (_) { if (wallet.byId(widget.id)?.state == PayState.waiting) wallet.follow(widget.id); });
  }

  @override
  void dispose() { _ask.cancel(); super.dispose(); }

  @override
  Widget build(BuildContext context) {
    final wallet = _walletOf(context);
    return ListenableBuilder(listenable: wallet, builder: (context, _) {
      final p = wallet.byId(widget.id);
      if (p == null) return const WashPage(children: [StatePanel(icon: I.receipt, title: 'Payment not found', message: 'It may have been removed.')]);
      return AnimatedSwitcher(duration: motion(context, Motion.screen), child: KeyedSubtree(key: ValueKey(p.state), child: switch (p.state) {
        PayState.waiting => _Waiting(p), PayState.failed => _Failed(p), _ => _Done(p),
      }));
    });
  }
}

class _Waiting extends StatelessWidget {
  const _Waiting(this.p);
  final Payment p;
  @override
  Widget build(BuildContext context) {
    final mpesa = p.method == PayWith.mpesa, wallet = _walletOf(context);
    return WashPage(children: [
      const SizedBox(height: Space.xxl),
      const Center(child: WashLoader(size: 104)), const SizedBox(height: Space.xl),
      Semantics(liveRegion: true, header: true, child: RevealText(mpesa ? 'Check your phone' : p.checkoutUrl != null ? 'Finish your card payment' : 'Processing payment', style: T.display, align: TextAlign.center)), const SizedBox(height: Space.sm),
      Text(mpesa ? 'Enter your M-Pesa PIN${p.phone == null ? '' : ' on ${prettyPhone(p.phone!)}'} to pay ${kes(p.amountKes)}.' : p.checkoutUrl != null ? 'Enter your card to pay ${kes(p.amountKes)}.' : 'Please wait while we confirm your payment.', style: T.body, textAlign: TextAlign.center),
      if (mpesa) const Padding(padding: EdgeInsets.only(top: Space.lg), child: Center(child: _Mark(PayWith.mpesa, width: 120))),
      const SizedBox(height: Space.lg),
      Text('You can leave this page. Your wallet will show the result.', style: T.small, textAlign: TextAlign.center),
      const SizedBox(height: Space.xl),
      if (p.checkoutUrl != null) ...[
        WashButton('Enter card', onPressed: () => _openCard(Navigator.of(context), wallet, p)), const SizedBox(height: 12),
        WashButton('Pay another way', look: ButtonLook.outline, onPressed: () => Navigator.pushReplacement(context, screenRoute(PaymentScreen(p.booking), name: _payFlow))), const SizedBox(height: Space.md),
      ],
      if (wallet is! PracticeWallet) const PracticeNote()
      else ...[
        const Notice('Practice. No PIN request is sent, and this will show as paid in a few seconds.'),
        WashButton('See a failed payment instead', compact: true, look: ButtonLook.outline, onPressed: () => wallet.finish(p.id, paid: false)),
      ],
    ]);
  }
}

class _Failed extends StatelessWidget {
  const _Failed(this.p);
  final Payment p;
  @override
  Widget build(BuildContext context) {
    final can = _walletOf(context).latestFor(p.booking.id)?.id == p.id;
    return WashPage(
      footer: can ? WashButton('Try again', onPressed: () => Navigator.pushReplacement(context, screenRoute(PaymentScreen(p.booking), name: _payFlow))) : null,
      children: [
        const PracticeNote(),
        const StatePanel(icon: I.warning, title: "Payment didn't go through", message: 'Your booking is still saved. Try again or choose another way to pay.'),
        AppCard(child: Column(children: [
          DetailRow(I.ticket, 'Booking ID', p.booking.reference), DetailRow(I.cash, 'Amount', kes(p.amountKes)), DetailRow(I.card, 'Method', p.method.label),
          DetailRow(I.clock, 'Tried', '${shortDate(p.at)}, ${timeOf(p.at)}'),
        ])),
      ],
    );
  }
}

class _Done extends StatelessWidget {
  const _Done(this.p);
  final Payment p;
  @override
  Widget build(BuildContext context) {
    final b = p.booking, cash = p.method == PayWith.cash;
    return Scaffold(body: Stack(children: [
      const Positioned(left: 0, right: 0, bottom: 0, height: 96, child: EnterUp(delayMs: 200, child: Swoosh(SwooshKind.footer))),
      SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, 96), children: [
        const WashHeader(back: false), const SizedBox(height: Space.md),
        Center(child: ResultMark(waiting: cash)), const SizedBox(height: Space.md),
        Semantics(liveRegion: true, header: true, child: RevealText(cash ? 'Pay when you arrive' : 'Payment received', style: T.display, align: TextAlign.center, delayMs: 250)),
        const SizedBox(height: Space.sm),
        Text(kes(p.amountKes), style: T.title, textAlign: TextAlign.center), const SizedBox(height: Space.lg),
        EnterUp(delayMs: 350, child: AppCard(child: Column(children: [
          DetailRow(I.ticket, 'Booking ID', b.reference), if (!cash) DetailRow(I.cash, 'Paid with', p.method.label), DetailRow(I.car, 'Service', b.serviceNames),
          DetailRow(I.calendar, 'Date', dateOf(b.startsAt)), DetailRow(I.clock, 'Time', timeOf(b.startsAt)),
        ]))),
        const SizedBox(height: Space.md),
        const PracticeNote(),
        WashButton('Done', onPressed: () => Navigator.maybePop(context)),
        if (p.hasReceipt) ...[const SizedBox(height: 12), WashButton('View receipt', look: ButtonLook.outline, onPressed: () => Navigator.pushReplacement(context, screenRoute(ReceiptScreen(p.id))))],
      ])),
    ]));
  }
}

class ReceiptScreen extends StatelessWidget {
  const ReceiptScreen(this.id, {super.key});
  final String id;
  @override
  Widget build(BuildContext context) {
    final wallet = _walletOf(context);
    return ListenableBuilder(listenable: wallet, builder: (context, _) {
      final p = wallet.byId(id);
      if (p == null || !p.hasReceipt) return const WashPage(children: [StatePanel(icon: I.receipt, title: 'Receipt not found', message: 'It may have been removed.')]);
      final b = p.booking;
      return WashPage(
        title: 'Receipt', subtitle: p.reference,
        footer: WashButton('Share receipt', icon: I.share, onPressed: () async {
          try {
            await SharePlus.instance.share(ShareParams(text: receiptText(p, practice: wallet.practice), subject: 'WashOut receipt ${p.reference}'));
          } on Exception {
            if (context.mounted) toast(context, "Couldn't open sharing on this phone.");
          }
        }),
        children: [
          const PracticeNote(),
          AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(kes(p.amountKes), style: T.display, textAlign: TextAlign.center), const SizedBox(height: Space.sm),
            Center(child: _pill(p.state)),
            const Divider(height: Space.xl, color: C.border),
            for (final s in b.services) DetailRow(kindIcon(s.kind), s.name, kes(s.priceKes)),
            const Divider(color: C.border),
            MergeSemantics(child: Row(children: [Expanded(child: Text('Total', style: T.strong)), Text(kes(p.amountKes), style: T.title)])),
          ])),
          if (p.isRefund) ...[const SizedBox(height: Space.md), const SectionTitle('Refund'), _RefundSteps(p)],
          const SizedBox(height: Space.md),
          const SectionTitle('Details'),
          AppCard(child: Column(children: [
            DetailRow(I.garage, 'Car wash', b.providerName),
            DetailRow(I.card, 'Paid with', [p.method.label, if (p.phone != null) prettyPhone(p.phone!)].join('\n')),
            DetailRow(I.clock, 'Paid on', '${shortDate(p.paidAt!)}, ${timeOf(p.paidAt!)}'),
            DetailRow(I.car, 'Vehicle', '${b.vehicleLabel}\n${b.registration}'),
            DetailRow(I.ticket, 'Booking ID', b.reference),
          ])),
          const SizedBox(height: Space.md),
          WashButton('View booking', look: ButtonLook.outline, onPressed: () => Navigator.push(context, screenRoute(BookingScreen(id: b.id)))),
        ],
      );
    });
  }
}

class _RefundSteps extends StatelessWidget {
  const _RefundSteps(this.p);
  final Payment p;
  @override
  Widget build(BuildContext context) {
    Widget step(String t, DateTime? at) => MergeSemantics(child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(at == null ? I.clock : I.checkCircle, size: 22, color: at == null ? C.secondary : C.successText), const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t, style: at == null ? T.body : T.strong), Text(at == null ? 'Not yet' : '${shortDate(at)}, ${timeOf(at)}', style: T.small)])),
        ])));
    return AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      step('Booking cancelled, refund started', p.refundStartedAt), step('${kes(p.amountKes)} sent back', p.refundedAt),
      const SizedBox(height: Space.sm), Text('Refunds go back the way you paid: ${p.method.label}.', style: T.small),
    ]));
  }
}

class ActivityScreen extends StatefulWidget {
  const ActivityScreen({super.key});
  @override
  State<ActivityScreen> createState() => _ActivityScreenState();
}

class _ActivityScreenState extends State<ActivityScreen> {
  final _search = TextEditingController();
  int _filter = 0;
  static const _filters = ['All', 'Paid', 'Not paid', 'Refunds'];
  @override
  void dispose() { _search.dispose(); super.dispose(); }

  bool _shows(Payment p) {
    final inFilter = switch (_filter) { 0 => true, 1 => p.state == PayState.paid, 2 => !p.hasReceipt, _ => p.isRefund };
    final q = _search.text.trim().toLowerCase();
    return inFilter && [p.booking.providerName, p.booking.reference, p.booking.registration, p.booking.serviceNames, p.reference].any((t) => t.toLowerCase().contains(q));
  }

  @override
  Widget build(BuildContext context) {
    final wallet = _walletOf(context);
    return ListenableBuilder(listenable: wallet, builder: (context, _) {
      final items = wallet.payments.where(_shows).toList();
      return WashPage(title: 'Activity', subtitle: 'Payments, receipts and refunds', children: [
        const PracticeNote(),
        LabeledField('Search', _search, hint: 'Car wash, booking ID or vehicle', caps: TextCapitalization.none, onChanged: (_) => setState(() {})),
        const SizedBox(height: Space.md),
        ChoiceChips(_filters, value: _filter, onChanged: (i) => setState(() => _filter = i)),
        const SizedBox(height: Space.md),
        if (items.isEmpty) wallet.payments.isEmpty ? const StatePanel(icon: I.receipt, title: 'No payments yet', message: 'Pay for a booking and it will show here.')
            : const StatePanel(icon: I.search, title: 'Nothing found', message: 'Try another search or filter.')
        else for (final p in items) Padding(padding: const EdgeInsets.only(bottom: 12), child: _ActivityRow(p)),
      ]);
    });
  }
}

class PayMethodsScreen extends StatelessWidget {
  const PayMethodsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final wallet = _walletOf(context);
    return ListenableBuilder(listenable: wallet, builder: (context, _) => WashPage(title: 'Ways to pay', subtitle: 'Choose what we offer you first', children: [
          const PracticeNote(),
          for (final m in PayWith.values) _MethodCard(m, selected: wallet.preferred == m, onTap: () => wallet.preferred = m, note: m == PayWith.card ? 'You enter the card when you pay' : null),
          const SizedBox(height: Space.xs),
          _MpesaNumber(_phoneOf(context)),
          const SizedBox(height: Space.md),
          Text('WashOut never asks for your M-Pesa PIN and does not see your card number.', style: T.small),
        ]));
  }
}

class RewardsScreen extends StatelessWidget {
  const RewardsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final app = AppScope.of(context);
    return WashPage(title: 'Rewards', subtitle: 'Your loyalty cards', children: [
      Loader<List<StampCard>>(
        refreshOn: app.changes, skeleton: const SkeletonList(height: 120, count: 2),
        load: () async => [for (final c in (await app.api.get('/v1/loyalty') as Json)['items'] as List) StampCard(c as Json)],
        builder: (context, cards) => cards.isEmpty ? const StatePanel(icon: I.gift, title: 'No rewards yet', message: 'Some car washes give a free wash after a few visits. Your stamps show here after your first one.')
            : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final c in cards) Padding(padding: const EdgeInsets.only(bottom: 12), child: LoyaltyCardView(c, title: c.name, onTap: c.providerId == null ? null : () => Navigator.push(context, screenRoute(ProviderScreen(id: c.providerId!)))))]),
      ),
    ]);
  }
}
