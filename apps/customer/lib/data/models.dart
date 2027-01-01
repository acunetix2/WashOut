typedef Json = Map<String, dynamic>;
List<R> _list<R>(Object? v, R Function(Json) f) => [for (final x in (v as List? ?? [])) f(x as Json)];

class Me {
  Me(Json j) : phone = j['phone'], email = j['email'], fullName = j['fullName'], suggestedName = j['suggestedName'], photoUrl = j['photoUrl'], hasPassword = j['hasPassword'] ?? false;
  final String? phone, email, fullName, suggestedName, photoUrl;
  final bool hasPassword;
}

class Category {
  Category(Json j) : id = j['id'], name = j['name'];
  final String id, name;
}

class Vehicle {
  Vehicle(Json j)
      : id = j['id'], registration = j['registration'], make = j['make'], model = j['model'], notes = j['notes'],
        categoryId = j['categoryId'], categoryName = j['categoryName'], isPrimary = j['isPrimary'];
  final String id, registration, make, model, categoryId, categoryName;
  final String? notes;
  final bool isPrimary;
  String get name => '$make $model';
}

class Service {
  Service(Json j)
      : id = j['id'], kind = j['kind'], name = j['name'], inclusions = j['inclusions'], durationMinutes = j['durationMinutes'],
        prices = {for (final p in j['prices'] as List) p['categoryId'] as String: p['priceKes'] as int};
  final String id, kind, name, inclusions;
  final int durationMinutes;
  final Map<String, int> prices;
  int get fromPrice => prices.values.reduce((a, b) => a < b ? a : b);
}

class Review {
  Review(Json j) : id = j['id'] ?? '', name = j['name'] ?? '', stars = j['stars'], comment = j['comment'], reply = j['reply'], at = j['createdAt'] == null ? null : DateTime.parse(j['createdAt']);
  final String id, name;
  final int stars;
  final String? comment, reply;
  final DateTime? at;
}

/// A customer's loyalty card at one car wash business.
class StampCard {
  StampCard(Json j) : name = j['name'], providerId = j['providerId'], every = j['every'], maxKes = j['maxKes'], stamps = j['stamps'], freeWashes = j['freeWashes'];
  final String name;
  final String? providerId;
  final int every, maxKes, stamps, freeWashes;
}

class Provider {
  Provider(Json j)
      : id = j['id'], name = j['name'], area = j['area'], address = j['address'], phone = j['phone'], description = j['description'],
        photoUrl = j['photoUrl'], lat = (j['lat'] as num).toDouble(), lng = (j['lng'] as num).toDouble(),
        distanceKm = (j['distanceKm'] as num?)?.toDouble(), openNow = j['openNow'],
        opens = j['todayHours']?['opens'], closes = j['todayHours']?['closes'],
        verifiedAt = j['verifiedAt'] == null ? null : DateTime.parse(j['verifiedAt']), fromPriceKes = j['fromPriceKes'],
        kinds = [...?(j['kinds'] as List?)?.cast<String>()], bookingWindowDays = j['bookingWindowDays'],
        manualConfirmation = j['confirmationMode'] == 'manual', cancelCutoff = j['cancelCutoffMinutes'],
        rating = (j['rating'] as num?)?.toDouble(), reviewCount = j['reviewCount'] ?? 0, loyaltyEvery = j['loyaltyEvery'], loyaltyMaxKes = j['loyaltyMaxKes'],
        amenities = [...?(j['amenities'] as List?)?.cast<String>()], rescheduleCutoff = j['rescheduleCutoffMinutes'], photoUrls = (j['photoUrls'] as List?)?.cast<String>() ?? [?j['photoUrl'] as String?], services = _list(j['services'], Service.new);
  final String id, name, area, address, phone;
  final String? description, photoUrl, opens, closes;
  final double lat, lng;
  final double? distanceKm, rating;
  final int reviewCount;
  final int? loyaltyEvery, loyaltyMaxKes;
  final bool openNow, manualConfirmation;
  final DateTime? verifiedAt;
  final int? fromPriceKes, cancelCutoff, rescheduleCutoff;
  final int bookingWindowDays;
  /// The cover comes first.
  final List<String> kinds, photoUrls, amenities;
  final List<Service> services;
}

class Slot {
  Slot(Json j) : startsAt = DateTime.parse(j['startsAt']), available = j['available'];
  final DateTime startsAt;
  final bool available;
}

class BookedService {
  BookedService(Json j) : serviceId = j['serviceId'], name = j['name'], kind = j['kind'], priceKes = j['priceKes'];
  final String? serviceId;
  final String name, kind;
  final int priceKes;
}

class BookingEvent {
  BookingEvent(Json j) : type = j['type'], status = j['status'], at = DateTime.parse(j['at']);
  final String type, status;
  final DateTime at;
}

class Booking {
  Booking(Json j)
      : id = j['id'], reference = j['reference'], status = j['status'], startsAt = DateTime.parse(j['startsAt']),
        endsAt = DateTime.parse(j['endsAt']), totalKes = j['totalKes'], registration = j['registration'],
        vehicleLabel = j['vehicleLabel'], cancelReason = j['cancelReason'], providerId = j['providerId'],
        providerName = j['providerName'], providerPhone = j['providerPhone'], area = j['area'], address = j['address'],
        lat = (j['lat'] as num).toDouble(), lng = (j['lng'] as num).toDouble(), photoUrl = j['photoUrl'],
        canCancel = j['canCancel'], canReschedule = j['canReschedule'], payInApp = j['payInApp'] ?? true, rewardKes = j['rewardKes'] ?? 0, review = j['review'] == null ? null : Review(j['review'] as Json),
        services = _list(j['services'], BookedService.new), events = _list(j['events'], BookingEvent.new);
  final String id, reference, status, registration, vehicleLabel, providerId, providerName, providerPhone, area, address;
  final String? cancelReason, photoUrl;
  final DateTime startsAt, endsAt;
  /// What is left to pay, after any free wash.
  final int totalKes, rewardKes;
  final Review? review;
  final double lat, lng;

  /// Whether this car wash can be paid in the app.
  final bool canCancel, canReschedule, payInApp;
  final List<BookedService> services;
  final List<BookingEvent> events;
  String get serviceNames => services.map((s) => s.name).join(', ');
  bool get isUpcoming => status == 'pending_confirmation' || status == 'confirmed';
  bool get isDone => status == 'collected';
  bool get isCancelled => status == 'cancelled';
  bool get isInProgress => !isUpcoming && !isDone && !isCancelled;
}

class AppNotification {
  AppNotification(Json j)
      : id = j['id'], kind = j['kind'] ?? 'booking', bookingId = j['bookingId'], title = j['title'], body = j['body'], unread = j['readAt'] == null, at = DateTime.parse(j['createdAt']);
  /// booking, wash or payment.
  final String id, kind;
  final String? bookingId;
  final String title, body;
  final bool unread;
  final DateTime at;
}
