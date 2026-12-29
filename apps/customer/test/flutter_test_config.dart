import 'dart:async';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

/// Uses the app's real fonts, so layout tests measure real text.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  TestWidgetsFlutterBinding.ensureInitialized();
  for (final (family, file) in [('Figtree', 'Figtree'), ('PhosphorRegular', 'Phosphor-Regular'), ('PhosphorFill', 'Phosphor-Fill'), ('PhosphorBold', 'Phosphor-Bold')]) {
    final bytes = File('assets/fonts/$file.ttf').readAsBytesSync();
    await (FontLoader(family)..addFont(Future.value(ByteData.sublistView(bytes)))).load();
  }
  await testMain();
}
