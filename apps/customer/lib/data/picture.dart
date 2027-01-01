import 'dart:ui' as ui;
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

/// Lets the customer choose or take a picture. Null when they change their mind.
typedef PickPicture = Future<Uint8List?> Function({required bool camera});

Future<Uint8List?> devicePicture({required bool camera}) async {
  // Full details would ask for more access to the photo library than a profile picture needs.
  final f = await ImagePicker().pickImage(source: camera ? ImageSource.camera : ImageSource.gallery, preferredCameraDevice: CameraDevice.front, requestFullMetadata: false);
  return f == null ? null : squarePicture(await f.readAsBytes());
}

/// The middle of the picture as a small square PNG. Drawing it again leaves out hidden details such as where it was taken.
Future<Uint8List> squarePicture(Uint8List bytes, {int side = 512}) async {
  final codec = await ui.instantiateImageCodecWithSize(await ui.ImmutableBuffer.fromUint8List(bytes), getTargetSize: (w, h) {
    final k = side / (w < h ? w : h);
    return k >= 1 ? const ui.TargetImageSize() : ui.TargetImageSize(width: (w * k).round(), height: (h * k).round());
  });
  final image = (await codec.getNextFrame()).image, edge = (image.width < image.height ? image.width : image.height).toDouble();
  final recorder = ui.PictureRecorder(), all = ui.Rect.fromLTWH(0, 0, side.toDouble(), side.toDouble());
  // A see-through picture gets a white background.
  ui.Canvas(recorder)
    ..drawRect(all, ui.Paint()..color = const ui.Color(0xFFFFFFFF))
    ..drawImageRect(image, ui.Rect.fromLTWH((image.width - edge) / 2, (image.height - edge) / 2, edge, edge), all, ui.Paint()..filterQuality = ui.FilterQuality.high);
  final out = await recorder.endRecording().toImage(side, side), png = await out.toByteData(format: ui.ImageByteFormat.png);
  image.dispose(); out.dispose(); codec.dispose();
  return png!.buffer.asUint8List();
}
