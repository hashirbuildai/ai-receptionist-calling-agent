/**
 * Central configuration for Noor Salon & Studio (powered by NoorDesk AI).
 * Do not remove or overwrite SHEETS_WEBAPP_URL or GOOGLE_SHEET_URL.
 */

export const SHEETS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbwtMdvKRiV9TCz8YjuUpG4mrVK32LW090S3ETA5WYQ6qCiNa64yYcTUB8mIQaBjtLsO/exec';
export const GOOGLE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1oPjpFBDkQAFh484mPUoNNyEp1X0La6pE4W2LsURWvJ0/edit';

export const ADMIN_PASSWORD = 'admin123';

export type VoiceProvider = 'browser' | 'elevenlabs' | 'openai';
export const VOICE_PROVIDER: VoiceProvider = 'elevenlabs';
export const VOICE_API_KEY = 'sk_48a1d2c9ddf2ab0ef2fb6c6d0ef6b3b8c7f7a0aeb0eef9035';
export const ELEVENLABS_MODEL = 'eleven_flash_v2_5';
export const ELEVENLABS_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL';
export const ELEVENLABS_VOICE_NAME = 'Sarah';

export const BUSINESS_INFO = {
  name: 'Noor Salon & Studio',
  poweredBy: 'NoorDesk AI',
  clinicExampleName: 'Noor Salon & Studio',
  phoneDisplay: '+92 300 482 1900',
  whatsappNumber: '923004821900',
  email: 'hello@noorsalon.example',
  address: '42 Main Boulevard, Gulberg III, Lahore',
  hours: 'Mon – Sun, 9:00 AM – 9:00 PM',
  aiHours: 'AI Receptionist answers 24/7',
};

export const MEDIA_ASSETS = {
  heroReception: '/src/assets/images/hero_clinic_reception_1797914062168.jpg',
  facialSuite: '/src/assets/images/service_facial_suite_1797914062450.jpg',
  salonStudio: '/src/assets/images/service_salon_studio_1797914062420.jpg',
  clinicConsult: '/src/assets/images/service_clinic_consult_1797914062969.jpg',
} as const;

export const APPS_SCRIPT_TEMPLATE = `function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Bookings")
      || SpreadsheetApp.getActiveSpreadsheet().insertSheet("Bookings");
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        "Booking ID", "Created At", "Customer Name", "Phone",
        "Service", "Date", "Time", "Price", "Status", "Language", "Source"
      ]);
    }
    var payload = JSON.parse(e.postData.contents);
    var data = payload.data || payload;
    sheet.appendRow([
      data.bookingId || "",
      data.createdAt || new Date().toISOString(),
      data.customerName || data.name || "",
      data.phone || "",
      data.service || data.serviceName || "",
      data.date || "",
      data.time || "",
      data.amount || data.price || 0,
      data.status || "Pending Payment",
      data.language || "English + Roman Urdu",
      data.source || "Live Call Demo"
    ]);
    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, bookingId: data.bookingId }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
