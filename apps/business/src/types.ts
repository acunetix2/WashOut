export interface Me { id: string; phone: string | null; email: string | null; fullName: string | null; suggestedName: string | null; admin: boolean; adminCan: AdminAbility[]; hasPassword: boolean }
export type Role = 'owner' | 'manager' | 'front_desk' | 'supervisor' | 'wash_bay';
export type Ability = 'setup' | 'submit' | 'money' | 'team' | 'reports' | 'desk' | 'assign' | 'work';
export type BusinessStatus = 'draft' | 'submitted' | 'info_requested' | 'approved' | 'rejected' | 'suspended' | 'closed';
export type Step = 'location' | 'hours' | 'bays' | 'photo' | 'services';
export interface Hours { weekday: number; opens: string; closes: string }
export interface Bay { id: string; name: string; active: boolean }
export interface Location {
  id: string; name: string; area: string; address: string; lat: number; lng: number; active: boolean; amenities: string[]; photoUrl: string | null; photos: { id: string; url: string }[];
  confirmationMode: 'instant' | 'manual'; slotIntervalMinutes: number; bookingWindowDays: number; cancelCutoffMinutes: number | null; rescheduleCutoffMinutes: number | null;
  hours: Hours[]; bays: Bay[];
}
export interface Price { locationId: string; categoryId: string; priceKes: number }
export interface Service { id: string; kind: string; name: string; inclusions: string; durationMinutes: number; active: boolean; prices: Price[] }
export interface Business {
  id: string; name: string; contactName: string; phone: string; email: string | null; description: string | null; registrationNumber: string | null;
  status: BusinessStatus; reviewNote: string | null; lastReviewedAt: string | null; role: Role; can: Ability[]; missing: Step[]; locations: Location[]; services: Service[]; loyalty: { every: number; maxKes: number } | null;
}
export type Decision = 'approved' | 'info_requested' | 'rejected' | 'suspended';
export interface AdminList { items: { id: string; name: string; contactName: string; phone: string; area: string | null; submittedAt: string | null; createdAt: string }[]; counts: Partial<Record<BusinessStatus, number>> }
export interface AdminBusiness extends Omit<Business, 'role' | 'can'> { submittedAt: string | null; createdAt: string; owner: { name: string | null; phone: string | null } | null; history: { action: string; reason: string | null; at: string; by: string | null }[]; totals: { bookings: number; finished: number; cancelled: number; team: number } }
export interface Mine { businesses: { id: string; name: string; status: BusinessStatus; role: Role }[]; invites: { id: string; role: Role; name: string }[] }
export type Status = 'pending_confirmation' | 'confirmed' | 'vehicle_received' | 'waiting' | 'washing' | 'quality_inspection' | 'completed' | 'ready_for_collection' | 'collected' | 'cancelled';
export interface Booking {
  id: string; reference: string; source: 'app' | 'walk_in'; status: Status; startsAt: string; endsAt: string; totalKes: number; rewardKes: number; registration: string; vehicleLabel: string;
  categoryName: string; vehicleNotes: string | null; cancelReason: string | null; locationId: string; locationName: string; businessId: string; bayId: string; bayName: string;
  assignedStaffId: string | null; assignedTo: string | null; customerName: string | null; customerPhone: string | null;
  services: { serviceId: string; name: string; priceKes: number; durationMinutes: number }[];
  events: { type: string; status: Status; at: string; by: string }[]; next: Status[];
}
export interface Staff { id: string; role: Role; userId: string; name: string; phone?: string }
export interface Team { staff: Staff[]; invites: { id: string; phone: string; role: Role; createdAt: string }[]; smsSent?: boolean }
export interface Category { id: string; name: string }
export interface Report {
  from: string; to: string; appBookings: number; walkIns: number; completed: number; cancelled: number; onSite: number; valueKes: number;
  averageWashMinutes: number | null; customers: number; returning: number;
  days: { date: string; completed: number; valueKes: number }[]; services: { name: string; count: number; valueKes: number }[];
  /** Vehicles booked to start in each hour of the week. Sunday is 0. */
  hours: { weekday: number; hour: number; count: number }[];
}

export interface Position { lat: number; lng: number }
export interface Place extends Position { title: string; line: string; area: string; address: string }
export type PlanName = 'growth' | 'pro';
/** One plan as this business would buy it today. Moving up to Pro costs less when days of Growth are left. */
export interface PlanOffer { plan: PlanName; priceKes: number; percent: number; payKes: number; startsAt: string | null; open: boolean }
export type PayoutKind = 'mpesa' | 'till' | 'bank';
export interface PlanPayment { id: string; reference: string; plan: PlanName; amountKes: number; method: 'mpesa' | 'card'; phone: string | null; status: 'waiting' | 'paid' | 'failed'; checkoutUrl: string | null; createdAt: string; paidAt: string | null; startsAt: string | null; endsAt: string | null }
export interface Money {
  connected: boolean; open: boolean; test: boolean; payout: { kind: PayoutKind; bankCode: string; bankName: string; accountNumber: string; updatedAt: string } | null;
  /** Without a monthly plan. */
  commissionPercent: number; plan: { plan: PlanName; percent: number; endsAt: string; next: PlanName | null } | null; planEndsAt: string | null; offers: PlanOffer[]; plans: PlanPayment[];
}
export interface BusinessPayments {
  items: { id: string; reference: string; bookingId: string; bookingReference: string; registration: string; method: 'mpesa' | 'card'; status: 'paid' | 'refunding' | 'refunded'; amountKes: number; commissionCents: number; feeCents: number; yoursCents: number; direct: boolean; paidAt: string }[];
  month: { yoursCents: number; paidKes: number; commissionCents: number; feeCents: number }; total: number; page: number; pageSize: number;
}

export interface Review {
  id: string; stars: number; comment: string | null; reply: string | null; repliedAt: string | null; createdAt: string; name: string; reference: string;
  locationName?: string; businessId?: string; businessName?: string; hiddenAt?: string | null;
}
/** counts[0] is how many gave 1 star. */
export interface Reviews { items: Review[]; total: number; page: number; pageSize: number; counts: number[]; average: number | null }

// WashOut admin
export type PlatformRole = 'admin' | 'finance' | 'support';
export type AdminAbility = 'overview' | 'finance' | 'businesses' | 'review' | 'customers' | 'suspend' | 'bookings' | 'cancel' | 'reviews' | 'controls' | 'status' | 'team' | 'audit';
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface AdminNote { id: string; body: string; at: string; by: string | null }
export interface AdminOverview {
  waiting: number; waitingSince: string | null; approved: number; customers: number; newCustomers: number; bookings: number; cancelled: number; walkIns: number; onSite: number;
  unconfirmed: number; missed: number; errors: number; days: { date: string; bookings: number }[];
}
export interface AdminLive {
  feed: { id: string; at: string; what: 'booked' | 'moved' | 'vehicle_received' | 'collected' | 'cancelled'; bookingId: string; registration: string; startsAt: string; totalKes: number; source: 'app' | 'walk_in'; businessName: string }[];
  watch: { id: string; name: string; area: string | null; reasons: string[] }[];
}
export interface AdminMoney { incomeCents: number; commissionCents: number; paidKes: number; payments: number; refundedKes: number; refunds: number; planKes: number; planFeeCents: number; plansSold: number; newCustomers: number; appBookings: number; washedKes: number }
export interface AdminFinance {
  from: string; to: string; payments: 'off' | 'test' | 'live'; now: AdminMoney; before: AdminMoney; days: { date: string; commissionCents: number; planCents: number }[];
  top: { id: string; name: string; payments: number; paidKes: number; commissionCents: number }[]; plans: { id: string; name: string; plan: PlanName; endsAt: string }[];
  refunds: { reference: string; amountKes: number; status: 'refunding' | 'refunded'; startedAt: string | null; problem: string | null; bookingId: string; registration: string; businessName: string }[];
}
interface AdminCount { bookings: number; finished: number; cancelled: number; missed: number; washedKes: number }
export interface AdminPerformance { now: AdminCount; before: AdminCount; days: { date: string; bookings: number }[]; hours: { weekday: number; hour: number; count: number }[]; rating: number | null; reviews: number; payoutReady: boolean; plan: PlanName | null; planEndsAt: string | null; money: { paidKes: number; commissionCents: number } | null }
export interface AdminFound { businesses: { id: string; name: string; status: BusinessStatus; area: string | null }[]; bookings: { id: string; reference: string; registration: string; status: Status; startsAt: string; businessName: string }[]; customers: { id: string; name: string | null; phone: string | null }[] }
export interface AdminCustomerRow { id: string; name: string | null; phone: string | null; email: string | null; status: 'active' | 'suspended'; createdAt: string; bookings: number }
export interface AdminCustomer extends Omit<AdminCustomerRow, 'bookings'> {
  platformRole: PlatformRole | null; vehicles: { id: string; registration: string; make: string; model: string; categoryName: string; removed: boolean }[]; recent: AdminBookingRow[];
  totals: { bookings: number; finished: number; cancelled: number; upcoming: number }; businesses: { id: string; name: string; role: Role }[]; history: { action: string; reason: string | null; at: string; by: string | null }[];
}
export interface AdminBookingRow {
  id: string; reference: string; source: 'app' | 'walk_in'; status: Status; startsAt: string; endsAt: string; createdAt: string; totalKes: number; registration: string; vehicleLabel: string; cancelReason: string | null;
  businessId: string; businessName: string; businessPhone: string | null; locationName: string; area: string; bayName: string; customerId: string | null; customerName: string | null; customerPhone: string | null;
}
export interface AdminBooking extends AdminBookingRow { canCancel: boolean; services: { name: string; priceKes: number; durationMinutes: number }[]; events: { type: string; status: Status; at: string; role: string | null; by: string | null; reason: string | null }[] }
export interface Settings { bookingsOpen: boolean; registrationsOpen: boolean; paymentsOpen: boolean; commissionPercent: number; growthPlanKes: number | null; growthPercent: number; proPlanKes: number | null; maintenance: boolean; maintenanceMessage: string; maxOpenBookings: number | null; supportPhone: string | null }
export interface AdminControls { settings: Settings; defaultSupportPhone: string | null; payments: 'off' | 'test' | 'live'; vehicleTypes: { id: string; name: string; active: boolean; vehicles: number }[] }
export interface AdminStatus {
  checkedAt: string; startedAt: string; range: 'day' | 'quarter'; databaseMb: number; history: { service: string; at: string; ok: number; failed: number; ms: number | null }[]; errors: { id: string; service: string; message: string; at: string }[];
  services: { id: string; state: 'ok' | 'problem' | 'unknown' | 'off'; detail: string | null; lastOkAt: string | null; lastErrorAt: string | null; lastError: string | null; errors: number }[];
}
export interface AdminMember { id: string; name: string | null; phone: string | null; role: PlatformRole }
export interface AdminAudit { id: string; action: string; targetType: string; targetId: string | null; target: string | null; reason: string | null; details: unknown; at: string; by: string | null; system: boolean }
