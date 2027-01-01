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

/// "4.6 (12)" on car wash cards. Nothing is drawn until someone has written a review.
class RatingLine extends StatelessWidget {
  const RatingLine(this.p, {super.key});
  final Provider p;
  @override
  Widget build(BuildContext context) => p.rating == null ? const SizedBox() : Semantics(
        label: 'Rated ${p.rating} out of 5 from ${p.reviewCount} ${p.reviewCount == 1 ? 'review' : 'reviews'}', excludeSemantics: true,
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          const Icon(I.starOn, size: 15, color: C.primary), const SizedBox(width: 4),
          Text(p.rating!.toStringAsFixed(1), style: T.label.copyWith(fontWeight: FontWeight.w700)), const SizedBox(width: 3), Text('(${p.reviewCount})', style: T.caption),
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
