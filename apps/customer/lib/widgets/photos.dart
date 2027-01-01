import 'package:flutter/material.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import 'buttons.dart';
import 'common.dart';

/// A car wash's photos, swiped sideways. Tapping one opens it full screen.
class PhotoGallery extends StatefulWidget {
  const PhotoGallery(this.urls, {super.key, this.height = 208, this.heroTag});
  final List<String> urls;
  final double height;
  final String? heroTag;
  @override
  State<PhotoGallery> createState() => _PhotoGalleryState();
}

class _PhotoGalleryState extends State<PhotoGallery> {
  final _pages = PageController();
  int _at = 0;
  @override
  void dispose() { _pages.dispose(); super.dispose(); }

  Future<void> _open(int i) async {
    final last = await Navigator.push(context, screenRoute<int>(PhotoViewer(widget.urls, start: i)));
    if (mounted && last != null && _pages.hasClients) _pages.jumpToPage(last);
  }

  @override
  Widget build(BuildContext context) {
    final n = widget.urls.length;
    if (n == 0) return ProviderPhoto(null, height: widget.height, width: double.infinity, radius: 0, heroTag: widget.heroTag);
    return SizedBox(height: widget.height, child: Stack(children: [
      PageView.builder(
        controller: _pages, itemCount: n, onPageChanged: (i) => setState(() => _at = i),
        itemBuilder: (_, i) => Semantics(button: true, image: true, label: n == 1 ? 'Photo, open' : 'Photo ${i + 1} of $n, open', excludeSemantics: true, onTap: () => _open(i),
            child: GestureDetector(onTap: () => _open(i), child: ProviderPhoto(widget.urls[i], height: widget.height, width: double.infinity, radius: 0, heroTag: i == 0 ? widget.heroTag : null))),
      ),
      if (n > 1) Positioned(right: 12, bottom: 12, child: PhotoCount(_at, n)),
    ]));
  }
}

class PhotoCount extends StatelessWidget {
  const PhotoCount(this.at, this.of, {super.key});
  final int at, of;
  @override
  Widget build(BuildContext context) => IgnorePointer(child: ExcludeSemantics(child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5), decoration: BoxDecoration(color: const Color(0xB3021229), borderRadius: BorderRadius.circular(Radii.pill)),
        child: Text('${at + 1} / $of', style: T.caption.copyWith(color: Colors.white, fontWeight: FontWeight.w600)))));
}

/// Full screen: swipe between photos, pinch to look closer. Returns the photo last shown.
class PhotoViewer extends StatefulWidget {
  const PhotoViewer(this.urls, {super.key, this.start = 0});
  final List<String> urls;
  final int start;
  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final _pages = PageController(initialPage: widget.start);
  final _zoom = TransformationController();
  late int _at = widget.start;
  bool _close = false;
  @override
  void initState() {
    super.initState();
    // While a photo is enlarged, dragging moves the photo and not the page.
    _zoom.addListener(() { final close = _zoom.value.getMaxScaleOnAxis() > 1.01; if (close != _close) setState(() => _close = close); });
  }

  @override
  void dispose() { _pages.dispose(); _zoom.dispose(); super.dispose(); }

  @override
  Widget build(BuildContext context) => PopScope<int>(
        canPop: false, onPopInvokedWithResult: (did, _) { if (!did) Navigator.pop(context, _at); },
        child: Scaffold(backgroundColor: Colors.black, body: Stack(children: [
          PageView.builder(
            controller: _pages, itemCount: widget.urls.length, physics: _close ? const NeverScrollableScrollPhysics() : null,
            onPageChanged: (i) { _zoom.value = Matrix4.identity(); setState(() => _at = i); },
            itemBuilder: (_, i) => Semantics(image: true, label: 'Photo ${i + 1} of ${widget.urls.length}', child: InteractiveViewer(
              transformationController: i == _at ? _zoom : null, maxScale: 4,
              child: SizedBox.expand(child: Image.network(photoLink(widget.urls[i]), fit: BoxFit.contain, excludeFromSemantics: true,
                  errorBuilder: (_, _, _) => Center(child: Text("Couldn't load this photo.", style: T.body.copyWith(color: Colors.white))))),
            )),
          ),
          SafeArea(minimum: const EdgeInsets.all(Space.md), child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            RoundIcon(I.close, label: 'Close', dark: true, onTap: () => Navigator.pop(context, _at)), const Spacer(),
            if (widget.urls.length > 1) PhotoCount(_at, widget.urls.length),
          ])),
        ])),
      );
}
