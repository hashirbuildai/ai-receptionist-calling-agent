export type RoutePath =
  | '/'
  | '/demo'
  | '/services'
  | `/services/${string}`
  | '/check-booking'
  | '/contact'
  | '/admin'
  | `/pay/${string}`;

export type AppointmentStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled'
  | 'No-Show';

export type PaymentMethod =
  | 'JazzCash Mobile Account'
  | 'Debit/Credit Card'
  | 'Bank Transfer'
  | 'Easypaisa';

export type PaymentStatus = 'Paid' | 'Pending' | 'Failed';

export type SheetSyncStatus = 'synced' | 'not_configured' | 'failed' | 'local_only';

export type CallLanguageMode = 'bilingual' | 'english' | 'roman_urdu';

export type WorkflowNodeKey =
  | 'call_received'
  | 'ai_understanding'
  | 'slot_check'
  | 'booking'
  | 'crm'
  | 'google_sheets'
  | 'reminder';

export interface ServiceItem {
  id: string;
  slug: string;
  name: string;
  category: 'Clinic' | 'Salon';
  description: string;
  benefits?: string[];
  durationMins: number;
  price: number;
  currency: string;
  availableSlots: string[];
  active: boolean;
  imageUrl?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email?: string;
  totalVisits: number;
  lastVisit: string;
  notes?: string;
  createdAt: string;
}

export interface Appointment {
  id: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  phone: string;
  serviceId: string;
  serviceName: string;
  date: string; // YYYY-MM-DD
  time: string; // e.g. "02:30 PM"
  durationMins: number;
  price: number;
  status: AppointmentStatus;
  source: 'Live Call Demo' | 'Live Chat' | 'Manual CRM' | 'Phone AI' | 'Google Sheets';
  languageMode?: CallLanguageMode;
  sheetSyncStatus: SheetSyncStatus;
  sheetSyncMessage?: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  customerName: string;
  phone: string;
  serviceName: string;
  serviceTotalPkr: number;
  amountPaidPkr: number;
  pendingAmountPkr: number;
  method: PaymentMethod | 'Unpaid';
  txnId: string;
  status: PaymentStatus;
  accountMasked?: string;
  sheetSyncStatus: SheetSyncStatus;
  createdAt: string;
}

export interface TranscriptMessage {
  id: string;
  sender: 'ai' | 'customer' | 'system';
  text: string;
  timestamp: string;
}

export interface CallLog {
  id: string;
  bookingId?: string;
  callerName: string;
  callerPhone: string;
  serviceRequested?: string;
  durationSeconds: number;
  outcome: 'Booked' | 'Pending Payment' | 'Cancelled' | 'Ended Early' | 'Inquiry';
  reminderNote?: string;
  languageMode: CallLanguageMode;
  sheetSyncStatus: SheetSyncStatus;
  transcript: TranscriptMessage[];
  createdAt: string;
}

export interface ContactInquiry {
  id: string;
  name: string;
  phone: string;
  email: string;
  businessName: string;
  message: string;
  createdAt: string;
}

export interface SheetSettings {
  webAppUrl: string;
  sheetUrl: string;
}

export interface SheetSyncResult {
  status: SheetSyncStatus;
  message: string;
  httpStatus?: number;
}
