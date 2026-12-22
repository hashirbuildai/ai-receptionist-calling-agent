/**
 * Central configuration for NoorDesk AI Receptionist.
 * Replace SHEETS_WEBAPP_URL and GOOGLE_SHEET_URL with your live Google Sheets
 * Apps Script deployment URL and spreadsheet link when ready.
 */

export const SHEETS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbwtMdvKRiV9TCz8YjuUpG4mrVK32LW090S3ETA5WYQ6qCiNa64yYcTUB8mIQaBjtLsO/exec';
export const GOOGLE_SHEET_URL =
  'https://docs.google.com/spreadsheets/d/1oPjpFBDkQAFh484mPUoNNyEp1X0La6pE4W2LsURWvJ0/edit';

export const ADMIN_PASSWORD = 'admin123';

export const BUSINESS_INFO = {
  name: 'NoorDesk',
  clinicExampleName: 'Noor Clinic & Studio',
  phoneDisplay: '+92 300 482 1900',
  whatsappNumber: '923004821900',
  email: 'hello@noordesk.example',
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
    var data = JSON.parse(e.postData.contents);
    sheet.appendRow([
      data.bookingId || "",
      data.createdAt || new Date().toISOString(),
      data.customerName || "",
      data.phone || "",
      data.serviceName || "",
      data.date || "",
      data.time || "",
      data.price || 0,
      data.status || "confirmed",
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
