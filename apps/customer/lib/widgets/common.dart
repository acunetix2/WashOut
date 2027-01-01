import 'package:flutter/material.dart';
import '../config.dart';
import '../data/api.dart';
import '../data/app_state.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'brand.dart';
import 'buttons.dart';
import 'motion.dart';

/// Phosphor icons, bundled as fonts: outline by default, solid when active.
abstract final class I {
  static const key = IconData(0xe2d6, fontFamily: 'PhosphorFill'), wheel = IconData(0xe9ac, fontFamily: 'PhosphorFill'), towel = IconData(0xede6, fontFamily: 'PhosphorFill'), mobile = IconData(0xe1e0, fontFamily: 'PhosphorFill'), cash = IconData(0xe588, fontFamily: 'PhosphorFill'), camera = IconData(0xe10e, fontFamily: 'PhosphorFill');
  static const home = IconData(0xe2c2, fontFamily: 'PhosphorRegular'), homeOn = IconData(0xe2c2, fontFamily: 'PhosphorFill');
  static const calendar = IconData(0xe10a, fontFamily: 'PhosphorRegular'), calendarOn = IconData(0xe10a, fontFamily: 'PhosphorFill');
  static const user = IconData(0xe4c2, fontFamily: 'PhosphorRegular'), userOn = IconData(0xe4c2, fontFamily: 'PhosphorFill');
  static const car = IconData(0xe112, fontFamily: 'PhosphorFill'), seat = IconData(0xeb8e, fontFamily: 'PhosphorFill'), garage = IconData(0xecd6, fontFamily: 'PhosphorFill');
  static const drop = IconData(0xe210, fontFamily: 'PhosphorFill'), spray = IconData(0xe7e4, fontFamily: 'PhosphorFill');
  static const pin = IconData(0xe316, fontFamily: 'PhosphorFill'), clock = IconData(0xe19a, fontFamily: 'PhosphorRegular'), bell = IconData(0xe0ce, fontFamily: 'PhosphorRegular');
  static const search = IconData(0xe30c, fontFamily: 'PhosphorRegular'), filter = IconData(0xe434, fontFamily: 'PhosphorRegular');
  static const down = IconData(0xe136, fontFamily: 'PhosphorRegular'), right = IconData(0xe13a, fontFamily: 'PhosphorRegular');
  static const back = IconData(0xe058, fontFamily: 'PhosphorRegular'), forward = IconData(0xe06c, fontFamily: 'PhosphorRegular');
  static const check = IconData(0xe182, fontFamily: 'PhosphorBold'), checkCircle = IconData(0xe184, fontFamily: 'PhosphorFill');
  static const phone = IconData(0xe3b8, fontFamily: 'PhosphorFill'), ticket = IconData(0xe490, fontFamily: 'PhosphorFill'), more = IconData(0xe208, fontFamily: 'PhosphorBold');
  static const help = IconData(0xe584, fontFamily: 'PhosphorRegular'), doc = IconData(0xe23a, fontFamily: 'PhosphorFill'), logout = IconData(0xe42a, fontFamily: 'PhosphorRegular');
  static const offline = IconData(0xe4f2, fontFamily: 'PhosphorRegular'), warning = IconData(0xe4e2, fontFamily: 'PhosphorRegular'), close = IconData(0xe4f6, fontFamily: 'PhosphorRegular');
  static const list = IconData(0xe2f2, fontFamily: 'PhosphorRegular'), map = IconData(0xe31a, fontFamily: 'PhosphorRegular'), locate = IconData(0xe1d6, fontFamily: 'PhosphorRegular');
  static const plus = IconData(0xe3d4, fontFamily: 'PhosphorBold'), cancelled = IconData(0xe4f8, fontFamily: 'PhosphorFill'), verified = IconData(0xe606, fontFamily: 'PhosphorFill');
  static const fingerprint = IconData(0xe23e, fontFamily: 'PhosphorRegular'), mail = IconData(0xe218, fontFamily: 'PhosphorRegular'), lock = IconData(0xe2fa, fontFamily: 'PhosphorRegular');
  static const eye = IconData(0xe220, fontFamily: 'PhosphorRegular'), eyeOff = IconData(0xe224, fontFamily: 'PhosphorRegular'), card = IconData(0xe1d2, fontFamily: 'PhosphorFill');
  static const wallet = IconData(0xe68a, fontFamily: 'PhosphorRegular'), walletOn = IconData(0xe68a, fontFamily: 'PhosphorFill'), receipt = IconData(0xe3ec, fontFamily: 'PhosphorFill');
  static const star = IconData(0xe46a, fontFamily: 'PhosphorRegular'), starOn = IconData(0xe46a, fontFamily: 'PhosphorFill'), heart = IconData(0xe2a8, fontFamily: 'PhosphorRegular'), heartOn = IconData(0xe2a8, fontFamily: 'PhosphorFill');
  static const gift = IconData(0xe276, fontFamily: 'PhosphorFill'), share = IconData(0xe408, fontFamily: 'PhosphorRegular'), refund = IconData(0xe038, fontFamily: 'PhosphorBold');
  static const directions = IconData(0xe39c, fontFamily: 'PhosphorRegular'), trash = IconData(0xe4a6, fontFamily: 'PhosphorRegular'), devices = IconData(0xeba4, fontFamily: 'PhosphorRegular'), photo = IconData(0xe2ca, fontFamily: 'PhosphorRegular');
}

const serviceKinds = {
  'exterior': 'Exterior wash', 'interior': 'Interior clean', 'full': 'Full wash', 'detailing': 'Detailing',
  'waxing': 'Waxing', 'polishing': 'Polishing', 'upholstery': 'Upholstery', 'carpet': 'Carpet cleaning', 'mats': 'Mat washing', 'engine': 'Engine wash', 'other': 'Other',
};
/// What a car wash has on site besides washing.
const amenityNames = {'shop': 'Mini mart', 'cafe': 'Café', 'waiting': 'Waiting area', 'wifi': 'Wi-Fi', 'toilets': 'Toilets', 'parts': 'Car accessories', 'tyres': 'Tyre service'};
IconData kindIcon(String kind) => switch (kind) {
      'exterior' => I.car, 'interior' || 'upholstery' => I.seat, 'full' => I.garage, 'other' => I.drop, _ => I.spray,
    };

class AppCard extends StatelessWidget {
  const AppCard({super.key, required this.child, this.padding = const EdgeInsets.all(Space.md), this.onTap, this.selected = false, this.label});
  final Widget child;
  final EdgeInsets padding;
  final VoidCallback? onTap;
  final bool selected;
  final String? label;
  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(Radii.card),
          boxShadow: const [BoxShadow(color: Color(0x0F02214D), blurRadius: 16, offset: Offset(0, 4))],
        ),
        child: Material(
          color: C.card,
          clipBehavior: Clip.antiAlias,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(Radii.card),
            side: BorderSide(color: selected ? C.primary : C.border, width: selected ? 2 : 1),
          ),
          child: onTap == null ? Padding(padding: padding, child: child)
              : InkWell(onTap: onTap, child: Semantics(button: true, label: label, child: Padding(padding: padding, child: child))),
        ),
      );
}

String photoLink(String url) => url.startsWith('http') ? url : '$apiUrl$url';

class ProviderPhoto extends StatelessWidget {
  const ProviderPhoto(this.url, {super.key, this.width, this.height, this.radius = 12, this.heroTag});
  final String? url;
  final double? width, height;
  final double radius;
  final String? heroTag;
  @override
  Widget build(BuildContext context) {
    const empty = ColoredBox(color: C.soft, child: Center(child: Icon(I.garage, color: C.secondary, size: 32)));
    Widget w = ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: SizedBox(
        width: width, height: height,
        child: url == null ? empty : Image.network(photoLink(url!), fit: BoxFit.cover, excludeFromSemantics: true,
            cacheWidth: ((width != null && width!.isFinite ? width! : MediaQuery.sizeOf(context).width) * MediaQuery.devicePixelRatioOf(context)).round(),
            errorBuilder: (_, _, _) => empty,
            loadingBuilder: (_, c, p) => p == null ? c : const ColoredBox(color: C.soft)),
      ),
    );
    if (heroTag != null && !reduceMotion(context)) w = Hero(tag: heroTag!, child: w);
    return w;
  }
}

class PlaceLine extends StatelessWidget {
  const PlaceLine({super.key, required this.area, this.km});
  final String area;
  final double? km;
  @override
  Widget build(BuildContext context) => Row(children: [
        const Icon(I.pin, size: 16, color: C.heading),
        const SizedBox(width: 6),
        Expanded(child: Text(km == null ? area : '$km km • $area', style: T.small)),
      ]);
}

/// Status is always an icon and words, never colour alone.
(String, IconData, Color, Color) statusLook(String s) => switch (s) {
      'pending_confirmation' => ('Waiting to confirm', I.clock, C.warningText, C.warningSoft),
      'confirmed' => ('Confirmed', I.checkCircle, C.successText, C.successSoft),
      'vehicle_received' => ('Vehicle received', I.car, C.progress, C.progressSoft),
      'waiting' => ('Waiting', I.clock, C.progress, C.progressSoft),
      'washing' => ('Washing', I.drop, C.progress, C.progressSoft),
      'quality_inspection' => ('Quality check', I.search, C.progress, C.progressSoft),
      'completed' => ('Wash completed', I.towel, C.progress, C.progressSoft),
      'ready_for_collection' => ('Ready for collection', I.key, C.successText, C.successSoft),
      'collected' => ('Collected', I.wheel, C.secondary, C.soft),
      _ => ('Cancelled', I.cancelled, C.danger, C.dangerSoft),
    };

class Pill extends StatelessWidget {
  const Pill(this.text, this.icon, this.fg, this.bg, {super.key});
  factory Pill.status(String s) {
    final (t, i, f, b) = statusLook(s);
    return Pill(t, i, f, b);
  }
  final String text;
  final IconData icon;
  final Color fg, bg;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(Radii.pill)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 16, color: fg), const SizedBox(width: 6),
          Flexible(child: Text(text, style: T.caption.copyWith(color: fg, fontWeight: FontWeight.w600))),
        ]),
      );
}

class DetailRow extends StatelessWidget {
  const DetailRow(this.icon, this.label, this.value, {super.key});
  final IconData icon;
  final String label, value;
  @override
  Widget build(BuildContext context) => MergeSemantics(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: Space.sm),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(icon, size: 22, color: C.heading), const SizedBox(width: Space.md),
            Text(label, style: T.body), const SizedBox(width: Space.md),
            Expanded(child: Text(value, textAlign: TextAlign.end, style: T.strong.copyWith(fontWeight: FontWeight.w500))),
          ]),
        ),
      );
}

/// Empty, error and offline messages share one layout.
class StatePanel extends StatelessWidget {
  const StatePanel({super.key, required this.title, required this.message, this.icon, this.photo, this.action, this.onAction});
  factory StatePanel.error(Object e, VoidCallback retry) {
    final off = e is ApiException && e.offline;
    return StatePanel(
      icon: off ? I.offline : I.warning,
      title: off ? "You're offline" : "Couldn't load this",
      message: off ? 'Check your connection and try again.' : e is ApiException ? e.message : 'Something went wrong. Please try again.',
      action: 'Try again', onAction: retry,
    );
  }
  final String title, message;
  final IconData? icon;
  final String? photo, action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: Space.lg),
        child: Column(children: [
          if (photo != null)
            ClipRRect(borderRadius: BorderRadius.circular(Radii.card),
                child: AspectRatio(aspectRatio: 16 / 9, child: Image.asset('assets/images/$photo', fit: BoxFit.cover, excludeFromSemantics: true)))
          else if (icon != null)
            CircleAvatar(radius: 36, backgroundColor: C.soft, child: Icon(icon, size: 32, color: C.heading)),
          const SizedBox(height: Space.lg),
          Semantics(liveRegion: true, child: Text(title, style: T.title, textAlign: TextAlign.center)),
          const SizedBox(height: Space.sm),
          Text(message, style: T.body, textAlign: TextAlign.center),
          if (action != null) ...[const SizedBox(height: Space.lg), WashButton(action!, onPressed: onAction)],
        ]),
      );
}

class SkeletonBox extends StatelessWidget {
  const SkeletonBox({super.key, this.width, this.height = 16, this.radius = 8});
  final double? width;
  final double height, radius;
  @override
  Widget build(BuildContext context) =>
      Container(width: width, height: height, decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(radius)));
}

/// Fades its boxes gently while loading. Still when reduced motion is on.
class SkeletonList extends StatefulWidget {
  const SkeletonList({super.key, this.count = 3, this.height = 132});
  final int count;
  final double height;
  @override
  State<SkeletonList> createState() => _SkeletonListState();
}

class _SkeletonListState extends State<SkeletonList> with SingleTickerProviderStateMixin {
  late final _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900), lowerBound: .5, value: 1);
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    reduceMotion(context) ? _c.stop() : _c.repeat(reverse: true);
  }

  @override
  void dispose() { _c.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'Loading',
        child: FadeTransition(
          opacity: _c,
          child: Column(children: [
            for (var i = 0; i < widget.count; i++)
              Padding(padding: const EdgeInsets.only(bottom: Space.md), child: SkeletonBox(height: widget.height, width: double.infinity, radius: Radii.card)),
          ]),
        ),
      );
}

/// Loads data and shows the loading, error, offline and loaded states.
class Loader<D> extends StatefulWidget {
  const Loader({super.key, required this.load, required this.builder, this.skeleton = const SkeletonList(), this.refreshOn});
  final Future<D> Function() load;
  final Widget Function(BuildContext, D) builder;
  final Widget skeleton;
  final Listenable? refreshOn;
  @override
  State<Loader<D>> createState() => LoaderState<D>();
}

class LoaderState<D> extends State<Loader<D>> {
  D? _data;
  Object? _error;
  int _run = 0;
  @override
  void initState() {
    super.initState();
    widget.refreshOn?.addListener(reload);
    reload();
  }

  @override
  void dispose() { widget.refreshOn?.removeListener(reload); super.dispose(); }

  Future<void> reload() async {
    final run = ++_run;
    if (_error != null) setState(() => _error = null);
    try {
      final d = await widget.load();
      if (mounted && run == _run) setState(() { _data = d; _error = null; });
    } on Exception catch (e) {
      if (mounted && run == _run) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final d = _data;
    final Widget child;
    if (d != null) {
      child = Column(key: const ValueKey('data'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (_error != null) _StaleBanner(onRetry: reload),
        widget.builder(context, d),
      ]);
    } else if (_error != null) {
      child = KeyedSubtree(key: const ValueKey('error'), child: StatePanel.error(_error!, reload));
    } else {
      child = KeyedSubtree(key: const ValueKey('loading'), child: widget.skeleton);
    }
    return AnimatedSwitcher(
      duration: motion(context, Motion.state),
      layoutBuilder: (c, p) => Stack(alignment: Alignment.topCenter, children: [...p, ?c]),
      child: child,
    );
  }
}

class _StaleBanner extends StatelessWidget {
  const _StaleBanner({required this.onRetry});
  final VoidCallback onRetry;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: Space.md),
        child: Material(
          color: C.warningSoft, borderRadius: BorderRadius.circular(Radii.field),
          child: InkWell(onTap: onRetry, child: Padding(padding: const EdgeInsets.all(Space.md),
              child: Text("Couldn't refresh. This may be out of date. Tap to try again.", style: T.label.copyWith(color: C.warningText)))),
        ),
      );
}

class InlineError extends StatelessWidget {
  const InlineError(this.message, {super.key, this.light = false});
  final String? message;
  final bool light;
  @override
  Widget build(BuildContext context) => AnimatedSwitcher(
        duration: motion(context, Motion.state), switchInCurve: Curves.easeOut,
        child: message == null ? const SizedBox(width: double.infinity) : Semantics(
          key: ValueKey(message), liveRegion: true,
          child: Container(
            width: double.infinity, margin: const EdgeInsets.only(bottom: Space.md), padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: C.dangerSoft, borderRadius: BorderRadius.circular(Radii.field)),
            child: Row(children: [const Icon(I.warning, size: 20, color: C.danger), const SizedBox(width: Space.sm),
              Expanded(child: Text(message!, style: T.label.copyWith(color: C.danger)))]),
          ),
        ),
      );
}

/// A short warning that stays on the page.
class Notice extends StatelessWidget {
  const Notice(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: Space.md), padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: C.warningSoft, borderRadius: BorderRadius.circular(Radii.field)),
        child: Row(children: [const Icon(I.warning, size: 20, color: C.warningText), const SizedBox(width: Space.sm), Expanded(child: Text(text, style: T.label.copyWith(color: C.warningText)))]),
      );
}

/// Round-ended choices in a row that scrolls sideways.
class ChoiceChips extends StatelessWidget {
  const ChoiceChips(this.options, {super.key, required this.value, required this.onChanged, this.badges, this.badgeLabel = 'new'});
  final List<String> options;

  /// A count for each option. Zero shows nothing.
  final List<int>? badges;
  final String badgeLabel;
  final int value;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) => SingleChildScrollView(scrollDirection: Axis.horizontal, clipBehavior: Clip.none, child: Row(children: [
        for (final (i, t) in options.indexed) Padding(padding: const EdgeInsets.only(right: Space.sm), child: Semantics(button: true, selected: value == i, child: Material(
          color: value == i ? C.navy : C.card, shape: StadiumBorder(side: BorderSide(color: value == i ? C.navy : C.fieldBorder)), clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: () => onChanged(i), child: Container(constraints: const BoxConstraints(minHeight: Sizes.touch), padding: const EdgeInsets.symmetric(horizontal: Space.md), alignment: Alignment.center,
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Text(t, style: T.label.copyWith(color: value == i ? Colors.white : C.heading)),
                if ((badges?[i] ?? 0) > 0) Semantics(label: '${badges![i]} $badgeLabel', excludeSemantics: true, child: Container(
                  margin: const EdgeInsets.only(left: Space.sm), padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2), constraints: const BoxConstraints(minWidth: 22),
                  decoration: BoxDecoration(color: C.primary, borderRadius: BorderRadius.circular(Radii.pill)),
                  child: Text(badges![i] > 99 ? '99+' : '${badges![i]}', textAlign: TextAlign.center, style: T.caption.copyWith(color: C.onPrimary, fontWeight: FontWeight.w700)))),
              ]))),
        ))),
      ]));
}

class WashHeader extends StatelessWidget {
  const WashHeader({super.key, this.back = true, this.trailing});
  final bool back;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: Space.sm),
        child: Row(children: [
          SizedBox(width: Sizes.touch, child: back ? RoundIcon(I.back, label: 'Back', onTap: () => Navigator.maybePop(context)) : null),
          const Expanded(child: Center(child: FittedBox(fit: BoxFit.scaleDown, child: WashLogo()))),
          SizedBox(width: Sizes.touch, child: trailing),
        ]),
      );
}

/// Room under the last thing on a page, clear of the phone's own bar and of the tabs.
double pageEnd(BuildContext context) => MediaQuery.paddingOf(context).bottom + Space.xl;

/// A fixed action at the bottom, held clear of the phone's own bar.
class BottomBar extends StatelessWidget {
  const BottomBar(this.child, {super.key});
  final Widget child;
  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: const BoxDecoration(color: C.card, border: Border(top: BorderSide(color: C.border))),
        child: Padding(padding: EdgeInsets.fromLTRB(Space.md, 12, Space.md, MediaQuery.paddingOf(context).bottom + Space.md), child: child),
      );
}

/// Standard light page: header, title, scrolling body and an optional fixed action.
class WashPage extends StatelessWidget {
  const WashPage({super.key, this.title, this.subtitle, required this.children, this.back = true, this.trailing, this.footer, this.onRefresh});
  final String? title, subtitle;
  final List<Widget> children;
  final bool back;
  final Widget? trailing, footer;
  final Future<void> Function()? onRefresh;
  @override
  Widget build(BuildContext context) {
    Widget list = ListView(
      padding: EdgeInsets.fromLTRB(Space.md, 0, Space.md, footer == null ? pageEnd(context) : Space.xl),
      physics: onRefresh == null ? null : const AlwaysScrollableScrollPhysics(),
      children: [
        WashHeader(back: back, trailing: trailing),
        if (title != null) ...[
          const SizedBox(height: Space.sm),
          Semantics(header: true, child: RevealText(title!, style: T.display)),
          if (subtitle != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(subtitle!, style: T.body)),
          const SizedBox(height: Space.lg),
        ],
        ...children,
      ],
    );
    if (onRefresh != null) list = RefreshIndicator(color: C.navy, onRefresh: onRefresh!, child: list);
    return Scaffold(
      body: SafeArea(bottom: false, child: list),
      bottomNavigationBar: footer == null ? null : BottomBar(footer!),
    );
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.text, {super.key, this.trailing});
  final String text;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => ConstrainedBox(
        constraints: const BoxConstraints(minHeight: Sizes.touch),
        child: Row(children: [Expanded(child: Semantics(header: true, child: Text(text, style: T.title))), ?trailing]),
      );
}

InputDecoration _box({String? error, Widget? suffix, String? hint}) {
  OutlineInputBorder b(Color c, [double w = 1]) => OutlineInputBorder(borderRadius: BorderRadius.circular(Radii.field), borderSide: BorderSide(color: c, width: w));
  return InputDecoration(
    filled: true, fillColor: C.card, hintText: hint, hintStyle: T.body, errorText: error, errorMaxLines: 3, suffixIcon: suffix,
    errorStyle: T.caption.copyWith(color: C.danger),
    contentPadding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: 14),
    border: b(C.fieldBorder), enabledBorder: b(C.fieldBorder), focusedBorder: b(C.navy, 2), errorBorder: b(C.danger), focusedErrorBorder: b(C.danger, 2),
  );
}

class LabeledField extends StatefulWidget {
  const LabeledField(this.label, this.controller, {super.key, this.error, this.hint, this.caps = TextCapitalization.words, this.onChanged, this.maxLength, this.keyboard, this.autofill, this.secret = false});
  final bool secret;
  final TextInputType? keyboard;
  final String? autofill;
  final String label;
  final TextEditingController controller;
  final String? error, hint;
  final TextCapitalization caps;
  final ValueChanged<String>? onChanged;
  final int? maxLength;
  @override
  State<LabeledField> createState() => _LabeledFieldState();
}

class _LabeledFieldState extends State<LabeledField> {
  late bool _hidden = widget.secret;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ExcludeSemantics(child: Text(widget.label, style: T.label)), const SizedBox(height: 6),
        Semantics(label: widget.label, child: TextField(controller: widget.controller, style: T.strong.copyWith(fontWeight: FontWeight.w500), textCapitalization: widget.secret ? TextCapitalization.none : widget.caps, keyboardType: widget.keyboard,
            obscureText: _hidden, enableSuggestions: !widget.secret, autocorrect: !widget.secret,
            autofillHints: widget.autofill == null ? null : [widget.autofill!], onChanged: widget.onChanged, maxLength: widget.maxLength, buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
            textInputAction: TextInputAction.next, decoration: _box(error: widget.error, hint: widget.hint, suffix: !widget.secret ? null : IconButton(
                tooltip: _hidden ? 'Show password' : 'Hide password', onPressed: () => setState(() => _hidden = !_hidden), icon: Icon(_hidden ? I.eyeOff : I.eye, size: 22, color: C.heading))))),
      ]);
}

class SelectField<V> extends StatelessWidget {
  const SelectField(this.label, {super.key, required this.value, required this.options, required this.onChanged, this.error, this.hint = 'Choose'});
  final String label, hint;
  final V? value;
  final Map<V, String> options;
  final ValueChanged<V> onChanged;
  final String? error;
  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ExcludeSemantics(child: Text(label, style: T.label)), const SizedBox(height: 6),
        Semantics(
          button: true, label: '$label, ${options[value] ?? hint}', excludeSemantics: true,
          child: InkWell(
            borderRadius: BorderRadius.circular(Radii.field),
            onTap: () async {
              FocusScope.of(context).unfocus();
              final v = await chooseFrom(context, label, options, value);
              if (v != null) onChanged(v);
            },
            child: InputDecorator(decoration: _box(error: error, suffix: const Icon(I.down, size: 20, color: C.heading)),
                child: Text(options[value] ?? hint, style: value == null ? T.body : T.strong.copyWith(fontWeight: FontWeight.w500))),
          ),
        ),
      ]);
}

Future<V?> chooseFrom<V>(BuildContext context, String title, Map<V, String> options, V? value) => showModalBottomSheet<V>(
      context: context, isScrollControlled: true,
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .7),
      builder: (c) => SafeArea(
        child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(bottom: Space.md), children: [
          Padding(padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.sm), child: Text(title, style: T.title)),
          for (final MapEntry(:key, value: text) in options.entries)
            ListTile(contentPadding: const EdgeInsets.symmetric(horizontal: Space.lg), selected: key == value,
                title: Text(text, style: T.strong), trailing: key == value ? const Icon(I.checkCircle, color: C.successText) : null,
                onTap: () => Navigator.pop(c, key)),
        ]),
      ),
    );

void toast(BuildContext c, String text) => ScaffoldMessenger.of(c)..hideCurrentSnackBar()..showSnackBar(SnackBar(content: Text(text)));

String messageOf(Object e) => e is ApiException ? e.message : 'Something went wrong. Please try again.';

/// The bell in the header, with a dot when something is unread.
class BellButton extends StatefulWidget {
  const BellButton({super.key, this.dark = false, required this.onTap});
  final bool dark;
  final VoidCallback onTap;
  @override
  State<BellButton> createState() => _BellButtonState();
}

class _BellButtonState extends State<BellButton> {
  bool _unread = false;
  late final AppState _app = AppScope.read(context);
  bool _listening = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_listening) return;
    _listening = true;
    _app.changes.addListener(_check);
    _check();
  }

  @override
  void dispose() { _app.changes.removeListener(_check); super.dispose(); }

  Future<void> _check() async {
    try {
      final r = await _app.api.get('/v1/notifications') as Json;
      if (mounted) setState(() => _unread = (r['unread'] as int) > 0);
    } on ApiException {
      // The notifications screen shows its own error.
    }
  }

  @override
  Widget build(BuildContext context) =>
      RoundIcon(I.bell, label: _unread ? 'Notifications, unread' : 'Notifications', onTap: widget.onTap, dark: widget.dark, filled: widget.dark, dot: _unread);
}
