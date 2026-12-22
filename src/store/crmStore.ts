import { useCallback, useEffect, useState } from 'react';
import { GOOGLE_SHEET_URL, SHEETS_WEBAPP_URL } from '../config';
import {
  SEED_APPOINTMENTS,
  SEED_CALL_LOGS,
  SEED_CUSTOMERS,
  SEED_PAYMENTS,
  SEED_SERVICES,
  normalizeStatus,
} from '../data/seed';
import { ADVANCE_AMOUNT_PKR, generateTxnId, getServiceTotalPkr } from '../lib/jazzcash';
import type {
  Appointment,
  AppointmentStatus,
  CallLanguageMode,
  CallLog,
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
  callLogs: 'noordesk_call_logs_v1',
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

function readNormalizedAppointments(): Appointment[] {
  const list = readJson<Appointment[]>(STORAGE_KEYS.appointments, SEED_APPOINTMENTS);
  return list.map((apt) => ({
    ...apt,
    status: normalizeStatus(apt.status),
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

export interface CreateBookingInput {
  customerName: string;
  phone: string;
  service: ServiceItem;
  date: string;
  time: string;
  languageMode: CallLanguageMode;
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
  const [services, setServices] = useState<ServiceItem[]>(() =>
    readJson<ServiceItem[]>(STORAGE_KEYS.services, SEED_SERVICES)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    readJson<Customer[]>(STORAGE_KEYS.customers, SEED_CUSTOMERS)
  );
  const [appointments, setAppointments] = useState<Appointment[]>(() =>
    readNormalizedAppointments()
  );
  const [payments, setPayments] = useState<PaymentRecord[]>(() =>
    readJson<PaymentRecord[]>(STORAGE_KEYS.payments, SEED_PAYMENTS)
  );
  const [callLogs, setCallLogs] = useState<CallLog[]>(() =>
    readJson<CallLog[]>(STORAGE_KEYS.callLogs, SEED_CALL_LOGS)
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
        setServices(readJson(STORAGE_KEYS.services, SEED_SERVICES));
      } else if (event.key === STORAGE_KEYS.customers) {
        setCustomers(readJson(STORAGE_KEYS.customers, SEED_CUSTOMERS));
      } else if (event.key === STORAGE_KEYS.appointments) {
        setAppointments(readNormalizedAppointments());
      } else if (event.key === STORAGE_KEYS.payments) {
        setPayments(readJson(STORAGE_KEYS.payments, SEED_PAYMENTS));
      } else if (event.key === STORAGE_KEYS.callLogs) {
        setCallLogs(readJson(STORAGE_KEYS.callLogs, SEED_CALL_LOGS));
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

  const persistCallLogs = useCallback((next: CallLog[]) => {
    setCallLogs(next);
    writeJson(STORAGE_KEYS.callLogs, next);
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

  const createBookingFromCall = useCallback(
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
          notes: `Added via ${input.source ?? 'Live Call Demo'}`,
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
        source: input.source ?? 'Live Call Demo',
        languageMode: input.languageMode,
        sheetSyncStatus: 'not_configured',
        createdAt: nowIso,
      };

      const currentAppointments = readNormalizedAppointments();
      const currentPayments = readJson<PaymentRecord[]>(
        STORAGE_KEYS.payments,
        SEED_PAYMENTS
      );
      const currentLogs = readJson<CallLog[]>(STORAGE_KEYS.callLogs, SEED_CALL_LOGS);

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

      const callLog: CallLog = {
        id: `call-${Date.now()}`,
        bookingId,
        callerName: finalAppointment.customerName,
        callerPhone: finalAppointment.phone,
        serviceRequested: finalAppointment.serviceName,
        durationSeconds: input.durationSeconds,
        outcome: status === 'Pending Payment' ? 'Pending Payment' : 'Booked',
        reminderNote:
          status === 'Pending Payment'
            ? `Advance Rs ${ADVANCE_AMOUNT_PKR} pending. Send JazzCash link /pay/${bookingId} if unpaid.`
            : undefined,
        languageMode: input.languageMode,
        sheetSyncStatus: syncResult.status,
        transcript: input.transcript,
        createdAt: nowIso,
      };

      persistCustomers(updatedCustomers);
      persistAppointments([finalAppointment, ...currentAppointments]);
      persistPayments([pendingPayment, ...currentPayments]);
      persistCallLogs([callLog, ...currentLogs]);

      return { appointment: finalAppointment, syncResult };
    },
    [
      persistAppointments,
      persistCallLogs,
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

      const currentLogs = readJson<CallLog[]>(STORAGE_KEYS.callLogs, SEED_CALL_LOGS);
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
        persistCallLogs(updatedLogs);
      }

      return result;
    },
    [persistCallLogs, sheetSettings.webAppUrl]
  );

  const cancelBookingByCustomer = useCallback(
    async (bookingId: string, note = 'Cancelled by caller during demo call.'): Promise<SheetSyncResult> => {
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

      const currentLogs = readJson<CallLog[]>(STORAGE_KEYS.callLogs, SEED_CALL_LOGS);
      persistCallLogs(
        currentLogs.map((log) =>
          log.bookingId === bookingId
            ? { ...log, outcome: 'Cancelled', reminderNote: note }
            : log
        )
      );

      return result;
    },
    [persistAppointments, persistCallLogs, persistPayments, sheetSettings.webAppUrl]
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
        (p) => !(p.bookingId.toUpperCase() === apt.bookingId.toUpperCase() && p.status === 'Pending')
      );
      persistPayments([finalPayment, ...withoutOldPending]);
      persistAppointments(
        currentAppointments.map((item) => (item.id === apt.id ? finalAppointment : item))
      );

      const currentLogs = readJson<CallLog[]>(STORAGE_KEYS.callLogs, SEED_CALL_LOGS);
      persistCallLogs(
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
    [persistAppointments, persistCallLogs, persistPayments, sheetSettings.webAppUrl]
  );

  const recordEndedCall = useCallback(
    (entry: Omit<CallLog, 'id' | 'createdAt'>) => {
      const currentLogs = readJson<CallLog[]>(
        STORAGE_KEYS.callLogs,
        SEED_CALL_LOGS
      );
      const newLog: CallLog = {
        ...entry,
        id: `call-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      persistCallLogs([newLog, ...currentLogs]);
    },
    [persistCallLogs]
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
      const current = readJson<ServiceItem[]>(STORAGE_KEYS.services, SEED_SERVICES);
      const exists = current.some((s) => s.id === service.id);
      const next = exists
        ? current.map((s) => (s.id === service.id ? service : s))
        : [service, ...current];
      persistServices(next);
    },
    [persistServices]
  );

  const deleteService = useCallback(
    (serviceId: string) => {
      const current = readJson<ServiceItem[]>(STORAGE_KEYS.services, SEED_SERVICES);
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
    persistCallLogs(SEED_CALL_LOGS);
    persistInquiries([]);
  }, [
    persistAppointments,
    persistCallLogs,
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
    callLogs,
    inquiries,
    sheetSettings,
    updateSheetSettings,
    getAvailableSlots,
    findAppointmentByBookingId,
    createBookingFromCall,
    markPendingPaymentFollowUp,
    cancelBookingByCustomer,
    completePayment,
    recordEndedCall,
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
