import 'package:flutter/material.dart';
import '../data/format.dart';
import '../data/models.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'common.dart';

class Stars extends StatelessWidget {
  const Stars(this.n, {super.key, this.size = 16});
  final int n;
  final double size;
  @override
  Widget build(BuildContext context) => Semantics(label: '$n out of 5 stars', excludeSemantics: true, child: Row(mainAxisSize: MainAxisSize.min, children: [
        for (var i = 1; i <= 5; i++) Icon(i <= n ? I.starOn : I.star, size: size, color: i <= n ? C.primary : C.secondary),
      ]));
}

/// Stars filled to the exact average, so 4.5 shows four and a half.
class StarBar extends StatelessWidget {
  const StarBar(this.value, {super.key, this.size = 18});
  final double value;
  final double size;
  @override
  Widget build(BuildContext context) {
    Widget row(IconData icon, Color color) => Row(mainAxisSize: MainAxisSize.min, children: [for (var i = 0; i < 5; i++) Icon(icon, size: size, color: color)]);
    return Semantics(label: '${value.toStringAsFixed(1)} out of 5 stars', excludeSemantics: true, child: Stack(children: [
      row(I.starOn, C.border), ClipRect(child: Align(alignment: Alignment.centerLeft, widthFactor: value / 5, child: row(I.starOn, C.primary))),
    ]));
  }
}

/// The average, and how many gave each number of stars.
class RatingSummary extends StatelessWidget {
  const RatingSummary({super.key, required this.average, required this.total, required this.counts, this.onTap});
  final double average;
  final int total;
  final List<int> counts;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => AppCard(onTap: onTap, child: Row(children: [
        Column(children: [Text(average.toStringAsFixed(1), style: T.display.copyWith(fontSize: 38)), StarBar(average, size: 17), const SizedBox(height: 4), Text(total == 1 ? '1 review' : '$total reviews', style: T.caption)]),
        const SizedBox(width: Space.lg),
        Expanded(child: Column(children: [for (var s = 5; s >= 1; s--) Semantics(label: '$s stars: ${counts[s - 1]}', excludeSemantics: true, child: Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Row(children: [
          SizedBox(width: 14, child: Text('$s', style: T.caption)),
          Expanded(child: ClipRRect(borderRadius: BorderRadius.circular(4), child: TweenAnimationBuilder(tween: Tween(begin: reduceMotion(context) ? counts[s - 1] / total : 0.0, end: counts[s - 1] / total), duration: motion(context, const Duration(milliseconds: 700)), curve: Curves.easeOutCubic,
              builder: (_, v, _) => LinearProgressIndicator(value: v, minHeight: 8, color: C.primary, backgroundColor: C.soft)))),
          SizedBox(width: 32, child: Text('${counts[s - 1]}', textAlign: TextAlign.end, style: T.caption)),
        ])))])),
      ]));
}

/// "4.6 (12)" on car wash cards. Nothing is drawn until someone has written a review.
class RatingLine extends StatelessWidget {
  const RatingLine(this.p, {super.key, this.stars = false});
  final Provider p;

  /// All five stars, on the car wash's own page.
  final bool stars;
  @override
  Widget build(BuildContext context) => p.rating == null ? const SizedBox() : Semantics(
        label: 'Rated ${p.rating} out of 5 from ${p.reviewCount} ${p.reviewCount == 1 ? 'review' : 'reviews'}', excludeSemantics: true,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (!stars) ...[const Icon(I.starOn, size: 15, color: C.primary), const SizedBox(width: 4)],
          Text(p.rating!.toStringAsFixed(1), style: T.label.copyWith(fontWeight: FontWeight.w700)), const SizedBox(width: 3),
          if (stars) ...[StarBar(p.rating!), const SizedBox(width: 4)],
          Text(stars ? '(${p.reviewCount} ${p.reviewCount == 1 ? 'review' : 'reviews'})' : '(${p.reviewCount})', style: T.caption),
        ]));
}

class ReviewTile extends StatelessWidget {
  const ReviewTile(this.r, {super.key});
  final Review r;
  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 12), child: AppCard(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [Expanded(child: Text(r.name, style: T.strong)), if (r.at != null) Text(shortDate(r.at!), style: T.caption)]),
        const SizedBox(height: 4), Align(alignment: Alignment.centerLeft, child: Stars(r.stars)),
        if (r.comment != null) Padding(padding: const EdgeInsets.only(top: Space.sm), child: Text(r.comment!, style: T.body)),
        if (r.reply != null) ReviewReply(r.reply!),
      ])));
}

class ReviewReply extends StatelessWidget {
  const ReviewReply(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(top: 12), padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: C.soft, borderRadius: BorderRadius.circular(Radii.field)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('The car wash replied', style: T.label), const SizedBox(height: 2), Text(text, style: T.body)]));
}

/// A loyalty card: one mark for each finished wash, then the free one.
class StampRow extends StatelessWidget {
  const StampRow(this.card, {super.key});
  final StampCard card;
  @override
  Widget build(BuildContext context) => Semantics(
        label: card.freeWashes > 0 ? 'Card full' : '${card.stamps} of ${card.every} washes', excludeSemantics: true,
        child: Wrap(spacing: 6, runSpacing: 6, children: [
          for (var i = 0; i < card.every; i++) _mark(i < card.stamps || card.freeWashes > 0, I.check),
          _mark(card.freeWashes > 0, I.gift, gift: true),
        ]));
  Widget _mark(bool on, IconData icon, {bool gift = false}) => Container(width: 32, height: 32, alignment: Alignment.center,
      decoration: BoxDecoration(shape: BoxShape.circle, color: on ? (gift ? C.primary : C.navy) : C.card, border: on ? null : Border.all(color: C.fieldBorder, width: 1.5)),
      child: on || gift ? Icon(icon, size: 16, color: on ? (gift ? C.onPrimary : Colors.white) : C.secondary) : null);
}
