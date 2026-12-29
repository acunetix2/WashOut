import 'package:intl/intl.dart';

/// Kenya is UTC+3 all year, so times are right even if the phone is set to another zone.
DateTime nairobi(DateTime d) => d.toUtc().add(const Duration(hours: 3));
String kes(int amount) => 'KES ${NumberFormat('#,##0').format(amount)}';
String timeOf(DateTime d) => DateFormat('h:mm a').format(nairobi(d));
String dateOf(DateTime d) => DateFormat('EEE, d MMM yyyy').format(nairobi(d));
String shortDate(DateTime d) => DateFormat('d MMM yyyy').format(nairobi(d));
String isoDate(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
String minutes(int m) => m < 60 ? '$m min' : m % 60 == 0 ? '${m ~/ 60} hr' : '${m ~/ 60} hr ${m % 60} min';

/// "07:00" to "7 AM", "07:30" to "7:30 AM".
String clock(String hhmm) {
  final p = hhmm.split(':').map(int.parse).toList();
  final h = p[0] % 12 == 0 ? 12 : p[0] % 12;
  return '$h${p[1] == 0 ? '' : ':${p[1].toString().padLeft(2, '0')}'} ${p[0] < 12 ? 'AM' : 'PM'}';
}

String dayLabel(DateTime day, DateTime today) => switch (day.difference(today).inDays) {
      0 => 'Today, ${DateFormat('d MMM').format(day)}',
      1 => 'Tomorrow, ${DateFormat('d MMM').format(day)}',
      _ => DateFormat('EEE, d MMM').format(day),
    };

/// Midnight UTC standing for today's date in Nairobi.
DateTime nairobiToday() {
  final n = nairobi(DateTime.now());
  return DateTime.utc(n.year, n.month, n.day);
}

String? normalizePhone(String v) {
  final m = RegExp(r'^(?:\+?254|0)?([17]\d{8})$').firstMatch(v.replaceAll(RegExp(r'[\s()-]'), ''));
  return m == null ? null : '+254${m[1]}';
}

String? normalizeEmail(String v) {
  final e = v.trim().toLowerCase();
  return RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]{2,}$').hasMatch(e) ? e : null;
}
String prettyPhone(String p) =>
    p.length == 13 ? '${p.substring(0, 4)} ${p.substring(4, 7)} ${p.substring(7, 10)} ${p.substring(10)}' : p;
