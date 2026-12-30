export interface Me { id: string; phone: string | null; email: string | null; fullName: string | null; suggestedName: string | null; admin: boolean; hasPassword: boolean }
export type Role = 'owner' | 'manager' | 'front_desk' | 'supervisor' | 'wash_bay';
export type Ability = 'setup' | 'submit' | 'team' | 'reports' | 'desk' | 'assign' | 'work';
export type BusinessStatus = 'draft' | 'submitted' | 'info_requested' | 'approved' | 'rejected' | 'suspended' | 'closed';
export type Step = 'location' | 'hours' | 'bays' | 'photo' | 'services';
export interface Hours { weekday: number; opens: string; closes: string }
export interface Bay { id: string; name: string; active: boolean }
export interface Location {
  id: string; name: string; area: string; address: string; lat: number; lng: number; active: boolean; photoUrl: string | null;
  confirmationMode: 'instant' | 'manual'; slotIntervalMinutes: number; bookingWindowDays: number; cancelCutoffMinutes: number | null; rescheduleCutoffMinutes: number | null;
  hours: Hours[]; bays: Bay[];
}
export interface Price { locationId: string; categoryId: string; priceKes: number }
export interface Service { id: string; kind: string; name: string; inclusions: string; durationMinutes: number; active: boolean; prices: Price[] }
export interface Business {
  id: string; name: string; contactName: string; phone: string; email: string | null; description: string | null; registrationNumber: string | null;
  status: BusinessStatus; reviewNote: string | null; lastReviewedAt: string | null; role: Role; can: Ability[]; missing: Step[]; locations: Location[]; services: Service[];
}
export type Decision = 'approved' | 'info_requested' | 'rejected' | 'suspended';
export interface AdminList { items: { id: string; name: string; contactName: string; phone: string; area: string | null; submittedAt: string | null; createdAt: string }[]; counts: Partial<Record<BusinessStatus, number>> }
export interface AdminBusiness extends Omit<Business, 'role' | 'can'> { submittedAt: string | null; createdAt: string; owner: { name: string | null; phone: string | null } | null; history: { action: string; reason: string | null; at: string; by: string | null }[] }
export interface Mine { businesses: { id: string; name: string; status: BusinessStatus; role: Role }[]; invites: { id: string; role: Role; name: string }[] }
export type Status = 'pending_confirmation' | 'confirmed' | 'vehicle_received' | 'waiting' | 'washing' | 'quality_inspection' | 'completed' | 'ready_for_collection' | 'collected' | 'cancelled';
export interface Booking {
  id: string; reference: string; source: 'app' | 'walk_in'; status: Status; startsAt: string; endsAt: string; totalKes: number; registration: string; vehicleLabel: string;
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
}
