import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import '../config.dart';
import '../theme/theme.dart';
import '../theme/tokens.dart';
import '../widgets/common.dart';
import '../widgets/motion.dart';

/// Where Paystack sends the customer when the card page is finished or closed.
bool cardPageDone(Uri u) => u.toString().startsWith('$apiUrl/v1/payments/done') || (u.host == 'standard.paystack.co' && u.path.startsWith('/close'));

/// Typing the card inside the app. The form belongs to Paystack, so card numbers never reach WashOut.
class CardScreen extends StatefulWidget {
  const CardScreen(this.url, {super.key});
  final String url;
  @override
  State<CardScreen> createState() => _CardScreenState();
}

class _CardScreenState extends State<CardScreen> {
  bool _loading = true, _failed = false, _closed = false;
  late final WebViewController _web = WebViewController()
    ..setJavaScriptMode(JavaScriptMode.unrestricted)
    ..setBackgroundColor(C.background)
    ..setNavigationDelegate(NavigationDelegate(
      // The customer's bank may show its own page to approve the card, so any secure page is allowed.
      onNavigationRequest: (r) {
        final u = Uri.tryParse(r.url);
        if (u == null) return NavigationDecision.prevent;
        if (cardPageDone(u)) { _close(); return NavigationDecision.prevent; }
        return u.scheme == 'https' || r.url == 'about:blank' ? NavigationDecision.navigate : NavigationDecision.prevent;
      },
      onPageFinished: (_) { if (mounted) setState(() => _loading = false); },
      onWebResourceError: (e) { if (mounted && (e.isForMainFrame ?? false)) setState(() { _loading = false; _failed = true; }); },
    ));

  @override
  void initState() { super.initState(); _load(); }
  void _load() => _web.loadRequest(Uri.parse(widget.url));
  void _close() {
    if (_closed || !mounted) return;
    _closed = true;
    Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Padding(padding: EdgeInsets.symmetric(horizontal: Space.md), child: WashHeader()),
          Padding(padding: const EdgeInsets.fromLTRB(Space.md, 0, Space.md, Space.sm), child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
            const Icon(I.lock, size: 16, color: C.secondary), const SizedBox(width: 6),
            Flexible(child: Text('Secure card payment by Paystack', style: T.small)),
          ])),
          Expanded(child: _failed
              ? SingleChildScrollView(padding: const EdgeInsets.all(Space.md), child: StatePanel(icon: I.offline, title: "Couldn't load the card page", message: 'Check your connection and try again. Nothing was charged.',
                  action: 'Try again', onAction: () { setState(() { _failed = false; _loading = true; }); _load(); }))
              : Stack(children: [WebViewWidget(controller: _web), if (_loading) const ColoredBox(color: C.background, child: Center(child: WashLoader(size: 72)))])),
        ])),
      );
}
