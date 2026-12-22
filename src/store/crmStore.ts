import { useCallback, useEffect, useState } from 'react';
import { GOOGLE_SHEET_URL, SHEETS_WEBAPP_URL } from '../config';
import {
  SEED_APPOINTMENTS,
  SEED_CHAT_LOGS,
  SEED_CUSTOMERS,
  SEED_PAYMENTS,
  SEED_SERVICES,
  normalizeStatus,
  slugifyServiceName,
} from '../data/seed';
import { ADVANCE_AMOUNT_PKR, generateTxnId, getServiceTotalPkr } from '../lib/jazzcash';
import type {
  Appointment,
  AppointmentStatus,
  ChatLanguageMode,
  ChatLog,
  ContactInquiry,
  Customer,
  PaymentMethod,
  PaymentRecord,
  ServiceItem,
  SheetSettings,
  SheetSyncResult,
  TranscriptMessage,
} from '../types';

const STORAGE_KEYS = {
  services: 'noordesk_services_v1',
  customers: 'noordesk_customers_v1',
  appointments: 'noordesk_appointments_v1',
  chatLogs: 'noordesk_call_logs_v1',
  payments: 'noordesk_payments_v1',
  inquiries: 'noordesk_inquiries_v1',
  sheetSettings: 'noordesk_sheet_settings_v1',
};

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/**
 * Ensures any previously stored services get slugs & benefits, and ensures
 * all 8 core salon/clinic service slugs are always present.
 */
function readNormalizedServices(): ServiceItem[] {
  const stored = readJson<ServiceItem[]>(STORAGE_KEYS.services, SEED_SERVICES);
  const withSlugs = stored.map((srv) => ({
    ...srv,
    slug: srv.slug || slugifyServiceName(srv.name),
  }));
  const existingSlugs = new Set(withSlugs.map((s) => s.slug));
  const missingCore = SEED_SERVICES.filter((seed) => !existingSlugs.has(seed.slug));
  return [...withSlugs, ...missingCore];
}

function normalizeSource(raw: string): Appointment['source'] {
  if (raw === 'Manual CRM' || raw === 'Google Sheets') return raw;
  return 'AI Chat';
}

function readNormalizedAppointments(): Appointment[] {
  const list = readJson<Appointment[]>(STORAGE_KEYS.appointments, SEED_APPOINTMENTS);
  return list.map((apt) => ({
    ...apt,
    status: normalizeStatus(apt.status),
    source: normalizeSource(apt.source),
  }));
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function getEffectiveSheetSettings(): SheetSettings {
  const saved = readJson<Partial<SheetSettings>>(STORAGE_KEYS.sheetSettings, {});
  return {
    webAppUrl: (saved.webAppUrl || SHEETS_WEBAPP_URL || '').trim(),
    sheetUrl: (saved.sheetUrl || GOOGLE_SHEET_URL || '').trim(),
  };
}

export function generateBookingId(): string {
  const randomDigits = Math.floor(5000 + Math.random() * 4999);
  return `ND-${randomDigits}`;
}

export function normalizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

/**
 * Matches Pakistani and international phone numbers regardless of spaces,
 * dashes, +92, 92, or leading 0 prefixes (e.g. "+92 300 1234567" == "03001234567").
 */
export function phonesMatch(a: string, b: string): boolean {
  const canonical = (raw: string): string => {
    let digits = (raw || '').replace(/\D/g, '');
    if (digits.startsWith('0092')) digits = digits.slice(4);
    else if (digits.startsWith('92') && digits.length >= 11) digits = digits.slice(2);
    if (digits.startsWith('0')) digits = digits.slice(1);
    return digits;
  };
  const ca = canonical(a);
  const cb = canonical(b);
  if (!ca || !cb || ca.length < 7 || cb.length < 7) return false;
  return ca === cb || ca.endsWith(cb) || cb.endsWith(ca);
}

async function postToSheets(
  payload: Record<string, unknown>,
  overrideUrl?: string
): Promise<SheetSyncResult> {
  const url = (overrideUrl ?? getEffectiveSheetSettings().webAppUrl).trim();

  if (!url) {
    return {
      status: 'not_configured',
      message: 'Google Sheets Web App URL is not configured yet.',
    };
  }

  try {
    const parsedUrl = new URL(url);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      return {
        status: 'failed',
        message: 'Invalid Google Sheets Web App URL.',
      };
    }
  } catch {
    return {
      status: 'failed',
      message: 'Invalid Google Sheets Web App URL format.',
    };
  }

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);
    const response = await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (response.type === 'opaque' || response.ok) {
      return {
        status: 'synced',
        httpStatus: response.status || undefined,
        message: 'Saved to CRM + Google Sheets',
      };
    }

    return {
      status: 'failed',
      httpStatus: response.status,
      message: `Google Sheets returned HTTP ${response.status}. Booking is safely saved in CRM.`,
    };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'failed',
      message: isAbort
        ? 'Google Sheets request timed out. Booking is safely saved in CRM.'
        : 'Could not reach Google Sheets (network error). Booking is safely saved in CRM.',
    };
  }
}

export async function postBookingToSheets(
  appointment: Appointment,
  overrideUrl?: string
): Promise<SheetSyncResult> {
  return postToSheets(
    {
      type: 'appointment',
      data: {
        bookingId: appointment.bookingId,
        customerName: appointment.customerName,
        phone: appointment.phone,
        service: appointment.serviceName,
        date: appointment.date,
        time: appointment.time,
        status: appointment.status,
        source: appointment.source,
        createdAt: appointment.createdAt,
      },
    },
    overrideUrl
  );
}

export async function postStatusToSheets(
  bookingId: string,
  status: AppointmentStatus,
  overrideUrl?: string
): Promise<SheetSyncResult> {
  return postToSheets(
    {
      type: 'status',
      data: {
        bookingId,
        status,
      },
    },
    overrideUrl
  );
}

export async function postPaymentToSheets(
  payment: PaymentRecord,
  overrideUrl?: string
): Promise<SheetSyncResult> {
  return postToSheets(
    {
      type: 'payment',
      data: {
        bookingId: payment.bookingId,
        name: payment.customerName,
        phone: payment.phone,
        amount: payment.amountPaidPkr,
        method: payment.method,
        txnId: payment.txnId,
        status: payment.status,
        createdAt: payment.createdAt,
      },
    },
    overrideUrl
  );
}

function readSheetField(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return String(row[key]).trim();
    }
  }
  // Case-insensitive fallback
  const lowerMap = new Map<string, unknown>();
  Object.entries(row).forEach(([k, v]) => lowerMap.set(k.toLowerCase().replace(/\s+/g, ''), v));
  for (const key of keys) {
    const val = lowerMap.get(key.toLowerCase().replace(/\s+/g, ''));
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return '';
}

export async function fetchBookingFromSheets(
  bookingId: string,
  phone: string,
  services: ServiceItem[]
): Promise<{ appointment: Appointment | null; error?: string }> {
  const url = getEffectiveSheetSettings().webAppUrl;
  if (!url) {
    return { appointment: null, error: 'Google Sheets lookup URL is not set.' };
  }

  const targetId = bookingId.trim().toUpperCase();

  try {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (!res.ok) {
      return { appointment: null, error: `Could not query Google Sheets (HTTP ${res.status}).` };
    }

    const json = (await res.json()) as Record<string, unknown>;
    const rawList = Array.isArray(json.appointments)
      ? json.appointments
      : Array.isArray(json.data)
        ? json.data
        : Array.isArray(json)
          ? json
          : [];

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const rowBookingId = readSheetField(row, [
        'bookingId',
        'BookingID',
        'Booking ID',
        'booking_id',
        'id',
      ]).toUpperCase();
      const rowPhone = readSheetField(row, ['phone', 'Phone', 'customerPhone', 'mobile']);

      if (rowBookingId === targetId && phonesMatch(rowPhone, phone)) {
        const serviceName =
          readSheetField(row, ['service', 'Service', 'serviceName', 'Service Name']) ||
          'Salon Appointment';
        const matchedService = services.find(
          (s) => s.name.toLowerCase() === serviceName.toLowerCase()
        );
        const statusRaw =
          readSheetField(row, ['status', 'Status']) || 'Confirmed';
        const customerName =
          readSheetField(row, ['customerName', 'Customer Name', 'name', 'Name', 'customer']) ||
          'Valued Guest';
        const date = readSheetField(row, ['date', 'Date']) || new Date().toISOString().slice(0, 10);
        const time = readSheetField(row, ['time', 'Time']) || 'TBD';
        const rawPrice = Number(readSheetField(row, ['price', 'Price', 'amount', 'Amount']));

        const appointment: Appointment = {
          id: `sheet-${rowBookingId}`,
          bookingId: rowBookingId,
          customerId: `sheet-cust-${rowBookingId}`,
          customerName,
          phone: rowPhone,
          serviceId: matchedService?.id || 'srv-external',
          serviceName,
          date,
          time,
          durationMins: matchedService?.durationMins || 45,
          price: Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : matchedService?.price || 55,
          status: normalizeStatus(statusRaw),
          source: 'Google Sheets',
          sheetSyncStatus: 'synced',
          sheetSyncMessage: 'Loaded live from Google Sheets',
          createdAt:
            readSheetField(row, ['createdAt', 'Created At', 'timestamp']) ||
            new Date().toISOString(),
        };

        return { appointment };
      }
    }

    return { appointment: null };
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    return {
      appointment: null,
      error: isAbort
        ? 'Google Sheets lookup timed out. Please try again.'
        : 'Could not reach Google Sheets right now.',
    };
  }
}

export interface CreateBookingInput {
  customerName: string;
  phone: string;
  service: ServiceItem;
  date: string;
  time: string;
  languageMode: ChatLanguageMode;
  durationSeconds: number;
  transcript: TranscriptMessage[];
  source?: Appointment['source'];
  initialStatus?: AppointmentStatus;
}

export interface CompletePaymentInput {
  bookingId: string;
  method: PaymentMethod;
  accountMasked: string;
  amountPkr?: number;
  txnId?: string;
}

export function useCrmStore() {
  const [services, setServices] = useState<ServiceItem[]>(() => readNormalizedServices());
  const [customers, setCustomers] = useState<Customer[]>(() =>
    readJson<Customer[]>(STORAGE_KEYS.customers, SEED_CUSTOMERS)
  );
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    readNormalizedAppointments()
  );
  const [payments, setPayments] = useState<PaymentRecord[]>(() =>
    readJson<PaymentRecord[]>(STORAGE_KEYS.payments, SEED_PAYMENTS)
  );
  const [chatLogs, setChatLogs] = useState<ChatLog[]>(() =>
    readJson<ChatLog[]>(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS)
  );
  const [inquiries, setInquiries] = useState<ContactInquiry[]>(() =>
    readJson<ContactInquiry[]>(STORAGE_KEYS.inquiries, [])
  );
  const [sheetSettings, setSheetSettings] = useState<SheetSettings>(() =>
    getEffectiveSheetSettings()
  );

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.services) {
        setServices(readNormalizedServices());
      } else if (event.key === STORAGE_KEYS.customers) {
        setCustomers(readJson(STORAGE_KEYS.customers, SEED_CUSTOMERS));
      } else if (event.key === STORAGE_KEYS.appointments) {
        setAppointments(readNormalizedAppointments());
      } else if (event.key === STORAGE_KEYS.payments) {
        setPayments(readJson(STORAGE_KEYS.payments, SEED_PAYMENTS));
      } else if (event.key === STORAGE_KEYS.chatLogs) {
        setChatLogs(readJson(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS));
      } else if (event.key === STORAGE_KEYS.inquiries) {
        setInquiries(readJson(STORAGE_KEYS.inquiries, []));
      } else if (event.key === STORAGE_KEYS.sheetSettings) {
        setSheetSettings(getEffectiveSheetSettings());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const persistServices = useCallback((next: ServiceItem[]) => {
    setServices(next);
    writeJson(STORAGE_KEYS.services, next);
  }, []);

  const persistCustomers = useCallback((next: Customer[]) => {
    setCustomers(next);
    writeJson(STORAGE_KEYS.customers, next);
  }, []);

  const persistAppointments = useCallback((next: Appointment[]) => {
    setAppointments(next);
    writeJson(STORAGE_KEYS.appointments, next);
  }, []);

  const persistPayments = useCallback((next: PaymentRecord[]) => {
    setPayments(next);
    writeJson(STORAGE_KEYS.payments, next);
  }, []);

  const persistChatLogs = useCallback((next: ChatLog[]) => {
    setChatLogs(next);
    writeJson(STORAGE_KEYS.chatLogs, next);
  }, []);

  const persistInquiries = useCallback((next: ContactInquiry[]) => {
    setInquiries(next);
    writeJson(STORAGE_KEYS.inquiries, next);
  }, []);

  const updateSheetSettings = useCallback((next: SheetSettings) => {
    const cleaned = {
      webAppUrl: next.webAppUrl.trim(),
      sheetUrl: next.sheetUrl.trim(),
    };
    setSheetSettings(cleaned);
    writeJson(STORAGE_KEYS.sheetSettings, cleaned);
  }, []);

  const getAvailableSlots = useCallback(
    (serviceId: string, date: string): string[] => {
      const targetService = services.find((s) => s.id === serviceId);
      const baseSlots = targetService?.availableSlots ?? [
        '10:00 AM',
        '11:30 AM',
        '02:00 PM',
        '04:00 PM',
        '05:30 PM',
      ];
      const taken = new Set(
        appointments
          .filter(
            (apt) =>
              apt.date === date &&
              apt.status !== 'Cancelled' &&
              apt.serviceId === serviceId
          )
          .map((apt) => apt.time)
      );
      const open = baseSlots.filter((slot) => !taken.has(slot));
      return open.length > 0 ? open : baseSlots.slice(0, 3);
    },
    [appointments, services]
  );

  const findAppointmentByBookingId = useCallback(
    (bookingId: string): Appointment | undefined => {
      const target = bookingId.trim().toUpperCase();
      return appointments.find((apt) => apt.bookingId.toUpperCase() === target);
    },
    [appointments]
  );

  const upsertExternalAppointment = useCallback(
    (apt: Appointment) => {
      const current = readNormalizedAppointments();
      const idx = current.findIndex(
        (item) => item.bookingId.toUpperCase() === apt.bookingId.toUpperCase()
      );
      const next =
        idx >= 0 ? current.map((item, i) => (i === idx ? apt : item)) : [apt, ...current];
      persistAppointments(next);
    },
    [persistAppointments]
  );

  const lookupBooking = useCallback(
    async (
      bookingId: string,
      phone: string
    ): Promise<{
      appointment: Appointment | null;
      source: 'local' | 'sheets' | null;
      error?: string;
    }> => {
      const targetId = bookingId.trim().toUpperCase();
      const localList = readNormalizedAppointments();
      const localMatch = localList.find(
        (apt) =>
          apt.bookingId.toUpperCase() === targetId && phonesMatch(apt.phone, phone)
      );

      if (localMatch) {
        return { appointment: localMatch, source: 'local' };
      }

      const sheetRes = await fetchBookingFromSheets(targetId, phone, services);
      if (sheetRes.appointment) {
        return { appointment: sheetRes.appointment, source: 'sheets' };
      }

      return { appointment: null, source: null, error: sheetRes.error };
    },
    [services]
  );

  const createBookingFromChat = useCallback(
    async (
      input: CreateBookingInput
    ): Promise<{ appointment: Appointment; syncResult: SheetSyncResult }> => {
      const nowIso = new Date().toISOString();
      const bookingId = generateBookingId();
      const normalized = normalizePhone(input.phone);
      const status: AppointmentStatus = input.initialStatus ?? 'Pending Payment';

      const currentCustomers = readJson<Customer[]>(
        STORAGE_KEYS.customers,
        SEED_CUSTOMERS
      );
      const existingCustomer = currentCustomers.find(
        (c) => normalizePhone(c.phone) === normalized && normalized.length >= 6
      );

      let customerId: string;
      let updatedCustomers: Customer[];

      if (existingCustomer) {
        customerId = existingCustomer.id;
        updatedCustomers = currentCustomers.map((c) =>
          c.id === existingCustomer.id
            ? {
                ...c,
                name: input.customerName.trim() || c.name,
                totalVisits: c.totalVisits + 1,
                lastVisit: input.date,
              }
            : c
        );
      } else {
        customerId = `cust-${Date.now()}`;
        const newCustomer: Customer = {
          id: customerId,
          name: input.customerName.trim(),
          phone: input.phone.trim(),
          totalVisits: 1,
          lastVisit: input.date,
          notes: `Added via ${input.source ?? 'AI Chat'}`,
          createdAt: nowIso,
        };
        updatedCustomers = [newCustomer, ...currentCustomers];
      }

      const draftAppointment: Appointment = {
        id: `apt-${Date.now()}`,
        bookingId,
        customerId,
        customerName: input.customerName.trim(),
        phone: input.phone.trim(),
        serviceId: input.service.id,
        serviceName: input.service.name,
        date: input.date,
        time: input.time,
        durationMins: input.service.durationMins,
        price: input.service.price,
        status,
        source: input.source ?? 'AI Chat',
        languageMode: input.languageMode,
        sheetSyncStatus: 'not_configured',
        createdAt: nowIso,
      };

      const currentAppointments = readNormalizedAppointments();
      const currentPayments = readJson<PaymentRecord[]>(
        STORAGE_KEYS.payments,
        SEED_PAYMENTS
      );
      const currentLogs = readJson<ChatLog[]>(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS);

      const syncResult = await postBookingToSheets(
        draftAppointment,
        sheetSettings.webAppUrl
      );

      const finalAppointment: Appointment = {
        ...draftAppointment,
        sheetSyncStatus: syncResult.status,
        sheetSyncMessage: syncResult.message,
      };

      const totalPkr = getServiceTotalPkr(input.service.price);
      const pendingPayment: PaymentRecord = {
        id: `pay-${Date.now()}`,
        bookingId,
        customerName: finalAppointment.customerName,
        phone: finalAppointment.phone,
        serviceName: finalAppointment.serviceName,
        serviceTotalPkr: totalPkr,
        amountPaidPkr: 0,
        pendingAmountPkr: ADVANCE_AMOUNT_PKR,
        method: 'Unpaid',
        txnId: 'PENDING',
        status: 'Pending',
        sheetSyncStatus: syncResult.status,
        createdAt: nowIso,
      };

      const chatLog: ChatLog = {
        id: `chat-${Date.now()}`,
        bookingId,
        callerName: finalAppointment.customerName,
        callerPhone: finalAppointment.phone,
        serviceRequested: finalAppointment.serviceName,
        durationSeconds: input.durationSeconds,
        outcome: status === 'Pending Payment' ? 'Pending Payment' : 'Booked',
        reminderNote:
          status === 'Pending Payment'
            ? `Advance Rs ${ADVANCE_AMOUNT_PKR} pending. Follow up with payment link /pay/${bookingId}.`
            : undefined,
        languageMode: input.languageMode,
        sheetSyncStatus: syncResult.status,
        transcript: input.transcript,
        createdAt: nowIso,
      };

      persistCustomers(updatedCustomers);
      persistAppointments([finalAppointment, ...currentAppointments]);
      persistPayments([pendingPayment, ...currentPayments]);
      persistChatLogs([chatLog, ...currentLogs]);

      return { appointment: finalAppointment, syncResult };
    },
    [
      persistAppointments,
      persistChatLogs,
      persistCustomers,
      persistPayments,
      sheetSettings.webAppUrl,
    ]
  );

  const markPendingPaymentFollowUp = useCallback(
    async (params: {
      bookingId: string;
      note: string;
      transcript?: TranscriptMessage[];
      durationSeconds?: number;
    }): Promise<SheetSyncResult> => {
      const result = await postStatusToSheets(
        params.bookingId,
        'Pending Payment',
        sheetSettings.webAppUrl
      );

      const currentLogs = readJson<ChatLog[]>(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS);
      const existingIdx = currentLogs.findIndex((l) => l.bookingId === params.bookingId);
      if (existingIdx >= 0) {
        const updatedLogs = currentLogs.map((log, i) =>
          i === existingIdx
            ? {
                ...log,
                outcome: 'Pending Payment' as const,
                reminderNote: params.note,
                durationSeconds: params.durationSeconds ?? log.durationSeconds,
                transcript: params.transcript ?? log.transcript,
                sheetSyncStatus: result.status,
              }
            : log
        );
        persistChatLogs(updatedLogs);
      }

      return result;
    },
    [persistChatLogs, sheetSettings.webAppUrl]
  );

  const cancelBookingByCustomer = useCallback(
    async (
      bookingId: string,
      note = 'Cancelled by customer.'
    ): Promise<SheetSyncResult> => {
      const currentAppointments = readNormalizedAppointments();
      const result = await postStatusToSheets(
        bookingId,
        'Cancelled',
        sheetSettings.webAppUrl
      );
      persistAppointments(
        currentAppointments.map((apt) =>
          apt.bookingId === bookingId
            ? {
                ...apt,
                status: 'Cancelled',
                sheetSyncStatus: result.status,
                sheetSyncMessage: result.message,
              }
            : apt
        )
      );

      const currentPayments = readJson<PaymentRecord[]>(STORAGE_KEYS.payments, SEED_PAYMENTS);
      persistPayments(
        currentPayments.map((p) =>
          p.bookingId === bookingId && p.status === 'Pending'
            ? { ...p, status: 'Failed', pendingAmountPkr: 0 }
            : p
        )
      );

      const currentLogs = readJson<ChatLog[]>(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS);
      persistChatLogs(
        currentLogs.map((log) =>
          log.bookingId === bookingId
            ? { ...log, outcome: 'Cancelled', reminderNote: note }
            : log
        )
      );

      return result;
    },
    [persistAppointments, persistChatLogs, persistPayments, sheetSettings.webAppUrl]
  );

  const completePayment = useCallback(
    async (
      input: CompletePaymentInput
    ): Promise<{ payment: PaymentRecord; appointment: Appointment; syncResult: SheetSyncResult } | null> => {
      const currentAppointments = readNormalizedAppointments();
      const apt = currentAppointments.find(
        (item) => item.bookingId.toUpperCase() === input.bookingId.toUpperCase()
      );
      if (!apt) return null;

      const amountPaidPkr = input.amountPkr ?? ADVANCE_AMOUNT_PKR;
      const serviceTotalPkr = getServiceTotalPkr(apt.price);
      const pendingAmountPkr = Math.max(0, serviceTotalPkr - amountPaidPkr);
      const txnId = input.txnId || generateTxnId();
      const nowIso = new Date().toISOString();

      const draftPayment: PaymentRecord = {
        id: `pay-${Date.now()}`,
        bookingId: apt.bookingId,
        customerName: apt.customerName,
        phone: apt.phone,
        serviceName: apt.serviceName,
        serviceTotalPkr,
        amountPaidPkr,
        pendingAmountPkr,
        method: input.method,
        txnId,
        status: 'Paid',
        accountMasked: input.accountMasked,
        sheetSyncStatus: 'not_configured',
        createdAt: nowIso,
      };

      const [paymentSync, statusSync] = await Promise.all([
        postPaymentToSheets(draftPayment, sheetSettings.webAppUrl),
        postStatusToSheets(apt.bookingId, 'Confirmed', sheetSettings.webAppUrl),
      ]);

      const syncResult = paymentSync.status === 'synced' ? paymentSync : statusSync;

      const finalPayment: PaymentRecord = {
        ...draftPayment,
        sheetSyncStatus: syncResult.status,
      };

      const finalAppointment: Appointment = {
        ...apt,
        status: 'Confirmed',
        sheetSyncStatus: syncResult.status,
        sheetSyncMessage: syncResult.message,
      };

      const currentPayments = readJson<PaymentRecord[]>(STORAGE_KEYS.payments, SEED_PAYMENTS);
      const withoutOldPending = currentPayments.filter(
        (p) =>
          !(
            p.bookingId.toUpperCase() === apt.bookingId.toUpperCase() &&
            p.status === 'Pending'
          )
      );
      persistPayments([finalPayment, ...withoutOldPending]);
      persistAppointments(
        currentAppointments.map((item) => (item.id === apt.id ? finalAppointment : item))
      );

      const currentLogs = readJson<ChatLog[]>(STORAGE_KEYS.chatLogs, SEED_CHAT_LOGS);
      persistChatLogs(
        currentLogs.map((log) =>
          log.bookingId?.toUpperCase() === apt.bookingId.toUpperCase()
            ? {
                ...log,
                outcome: 'Booked',
                reminderNote: `Paid Rs ${amountPaidPkr} via ${input.method} (${txnId}). Confirmed.`,
                sheetSyncStatus: syncResult.status,
              }
            : log
        )
      );

      return { payment: finalPayment, appointment: finalAppointment, syncResult };
    },
    [persistAppointments, persistChatLogs, persistPayments, sheetSettings.webAppUrl]
  );

  const recordEndedChat = useCallback(
    (entry: Omit<ChatLog, 'id' | 'createdAt'>) => {
      const currentLogs = readJson<ChatLog[]>(
        STORAGE_KEYS.chatLogs,
        SEED_CHAT_LOGS
      );
      const newLog: ChatLog = {
        ...entry,
        id: `chat-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      persistChatLogs([newLog, ...currentLogs]);
    },
    [persistChatLogs]
  );

  const updateAppointmentStatus = useCallback(
    (appointmentId: string, status: AppointmentStatus) => {
      const current = readNormalizedAppointments();
      const target = current.find((apt) => apt.id === appointmentId);
      const next = current.map((apt) =>
        apt.id === appointmentId ? { ...apt, status } : apt
      );
      persistAppointments(next);

      if (target) {
        void postStatusToSheets(target.bookingId, status, sheetSettings.webAppUrl).then(
          (result) => {
            const latest = readNormalizedAppointments();
            persistAppointments(
              latest.map((apt) =>
                apt.id === appointmentId
                  ? {
                      ...apt,
                      sheetSyncStatus: result.status,
                      sheetSyncMessage: result.message,
                    }
                  : apt
              )
            );
          }
        );
      }
    },
    [persistAppointments, sheetSettings.webAppUrl]
  );

  const retrySyncAppointment = useCallback(
    async (appointmentId: string): Promise<SheetSyncResult> => {
      const current = readNormalizedAppointments();
      const target = current.find((apt) => apt.id === appointmentId);
      if (!target) {
        return { status: 'failed', message: 'Booking not found.' };
      }
      const result = await postBookingToSheets(target, sheetSettings.webAppUrl);
      const next = current.map((apt) =>
        apt.id === appointmentId
          ? {
              ...apt,
              sheetSyncStatus: result.status,
              sheetSyncMessage: result.message,
            }
          : apt
      );
      persistAppointments(next);
      return result;
    },
    [persistAppointments, sheetSettings.webAppUrl]
  );

  const deleteAppointment = useCallback(
    (appointmentId: string) => {
      const current = readNormalizedAppointments();
      persistAppointments(current.filter((apt) => apt.id !== appointmentId));
    },
    [persistAppointments]
  );

  const saveService = useCallback(
    (service: ServiceItem) => {
      const normalizedService: ServiceItem = {
        ...service,
        slug: service.slug || slugifyServiceName(service.name),
      };
      const current = readNormalizedServices();
      const exists = current.some((s) => s.id === normalizedService.id);
      const next = exists
        ? current.map((s) => (s.id === normalizedService.id ? normalizedService : s))
        : [normalizedService, ...current];
      persistServices(next);
    },
    [persistServices]
  );

  const deleteService = useCallback(
    (serviceId: string) => {
      const current = readNormalizedServices();
      persistServices(current.filter((s) => s.id !== serviceId));
    },
    [persistServices]
  );

  const addInquiry = useCallback(
    (input: Omit<ContactInquiry, 'id' | 'createdAt'>) => {
      const current = readJson<ContactInquiry[]>(STORAGE_KEYS.inquiries, []);
      const entry: ContactInquiry = {
        ...input,
        id: `inq-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      persistInquiries([entry, ...current]);
      return entry;
    },
    [persistInquiries]
  );

  const resetDemoData = useCallback(() => {
    persistServices(SEED_SERVICES);
    persistCustomers(SEED_CUSTOMERS);
    persistAppointments(SEED_APPOINTMENTS);
    persistPayments(SEED_PAYMENTS);
    persistChatLogs(SEED_CHAT_LOGS);
    persistInquiries([]);
  }, [
    persistAppointments,
    persistChatLogs,
    persistCustomers,
    persistInquiries,
    persistPayments,
    persistServices,
  ]);

  return {
    services,
    customers,
    appointments,
    payments,
    chatLogs,
    inquiries,
    sheetSettings,
    updateSheetSettings,
    getAvailableSlots,
    findAppointmentByBookingId,
    upsertExternalAppointment,
    lookupBooking,
    createBookingFromChat,
    markPendingPaymentFollowUp,
    cancelBookingByCustomer,
    completePayment,
    recordEndedChat,
    updateAppointmentStatus,
    retrySyncAppointment,
    deleteAppointment,
    saveService,
    deleteService,
    addInquiry,
    resetDemoData,
  };
}

export type CrmStore = ReturnType<typeof useCrmStore>;
