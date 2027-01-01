import 'format.dart';

/// How a day is celebrated on the home screen. Good Friday is marked with words only.
enum Party { fireworks, flag, leaves, stars, moon, petals, paper }

/// A day Kenya celebrates. Worked out on the phone, so it needs no internet and nobody has to switch it on.
class Holiday {
  const Holiday(this.name, this.greeting, this.party, {this.moon = false});
  final String name, greeting;

  final Party? party;

  /// Follows the moon, so the real day can be one earlier or later.
  final bool moon;
}

const _fixed = {
  (1, 1): Holiday("New Year's Day", 'Happy New Year', Party.fireworks),
  (5, 1): Holiday('Labour Day', 'Happy Labour Day', Party.paper),
  (6, 1): Holiday('Madaraka Day', 'Happy Madaraka Day', Party.flag),
  (10, 10): Holiday('Mazingira Day', 'Happy Mazingira Day', Party.leaves),
  (10, 20): Holiday('Mashujaa Day', 'Happy Mashujaa Day', Party.flag),
  (12, 12): Holiday('Jamhuri Day', 'Happy Jamhuri Day', Party.flag),
  (12, 25): Holiday('Christmas Day', 'Merry Christmas', Party.stars),
  (12, 26): Holiday('Boxing Day', 'Happy Boxing Day', Party.stars),
};
const _idd = Holiday('Idd-ul-Fitr', 'Idd Mubarak', Party.moon, moon: true), _iddAzha = Holiday('Idd-ul-Azha', 'Idd Mubarak', Party.moon, moon: true);

/// Easter Sunday in the Gregorian calendar (the Meeus method).
DateTime easter(int year) {
  final a = year % 19, b = year ~/ 100, c = year % 100, d = b ~/ 4, e = b % 4, f = (b + 8) ~/ 25, g = (b - f + 1) ~/ 3, h = (19 * a + b - d - g + 15) % 30;
  final i = c ~/ 4, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) ~/ 451, n = h + l - 7 * m + 114;
  return DateTime.utc(year, n ~/ 31, n % 31 + 1);
}

/// Month and day in the calculated Islamic calendar.
(int, int) islamic(DateTime day) {
  // Days since the calendar began, in its repeating cycle of 30 years (10,631 days).
  var n = day.difference(DateTime.utc(622, 7, 19)).inDays % 10631, year = 1;
  bool leap(int y) => (11 * y + 14) % 30 < 11;
  while (n >= (leap(year) ? 355 : 354)) { n -= leap(year) ? 355 : 354; year++; }
  var month = 1;
  int length(int m) => m.isOdd || (m == 12 && leap(year)) ? 30 : 29;
  while (n >= length(month)) { n -= length(month); month++; }
  return (month, n + 1);
}

Holiday? holidayOn(DateTime day) {
  final d = DateTime.utc(day.year, day.month, day.day), fixed = _fixed[(d.month, d.day)];
  if (fixed != null) return fixed;
  switch (d.difference(easter(d.year)).inDays) {
    case -2: return const Holiday('Good Friday', 'Have a peaceful Good Friday', null);
    case 0: return const Holiday('Easter Sunday', 'Happy Easter', Party.petals);
    case 1: return const Holiday('Easter Monday', 'Happy Easter', Party.petals);
  }
  return switch (islamic(d)) { (10, 1) || (10, 2) => _idd, (12, 10) || (12, 11) => _iddAzha, _ => null };
}

/// Today's holiday, or the next one within three days so people can book before the rush.
({Holiday holiday, int days, DateTime day})? holidayNear(DateTime today) {
  for (var i = 0; i <= 3; i++) {
    final day = today.add(Duration(days: i)), h = holidayOn(day);
    if (h != null) return (holiday: h, days: i, day: day);
  }
  return null;
}

/// Tests set this to look at another day.
DateTime Function() holidayClock = nairobiToday;
