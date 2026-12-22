/**
 * JazzCash Hosted Checkout integration module.
 * Structured to match the real JazzCash HTTP POST / MPIN / Return URL contract.
 * Replace placeholder credentials with server-side secrets before live production use.
 */

export const JAZZCASH_MERCHANT_ID = 'MC_REPLACE_ME';
export const JAZZCASH_PASSWORD = 'PASSWORD_REPLACE_ME';
export const JAZZCASH_INTEGRITY_SALT = 'SALT_REPLACE_ME';
export const JAZZCASH_SANDBOX_URL =
  'https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/';

export const ADVANCE_AMOUNT_PKR = 500;
export const TEST_MPIN = '1234';

/**
 * Converts service prices to PKR for payment calculations.
 * Existing seed prices (e.g. 45, 85, 55) are scaled to realistic local clinic/salon PKR rates,
 * while any service already priced in PKR (>= 300) is used directly.
 */
export function getServiceTotalPkr(price: number): number {
  if (!Number.isFinite(price) || price <= 0) return ADVANCE_AMOUNT_PKR;
  return price >= 300 ? Math.round(price) : Math.round(price * 100);
}

export function formatPkr(amount: number): string {
  return `Rs ${Math.round(amount).toLocaleString('en-PK')}`;
}

export function generateTxnId(): string {
  const digits = Math.floor(1000 + Math.random() * 8999);
  return `JC-${digits}`;
}

export interface JazzCashBankOption {
  code: 'MEEZAN' | 'HBL' | 'UBL' | 'MCB';
  name: string;
  accountTitle: string;
  accountNumber: string;
  iban: string;
  branch: string;
}

export const BANK_ACCOUNTS: JazzCashBankOption[] = [
  {
    code: 'MEEZAN',
    name: 'Meezan Bank',
    accountTitle: 'Noor Clinic & Studio (Pvt)',
    accountNumber: '0214-0105928341',
    iban: 'PK36MEZN0002140105928341',
    branch: 'Gulberg III, Lahore',
  },
  {
    code: 'HBL',
    name: 'HBL (Habib Bank)',
    accountTitle: 'Noor Clinic & Studio (Pvt)',
    accountNumber: '1690-7901482011',
    iban: 'PK54HABB0016907901482011',
    branch: 'Main Boulevard, Lahore',
  },
  {
    code: 'UBL',
    name: 'UBL (United Bank)',
    accountTitle: 'Noor Clinic & Studio (Pvt)',
    accountNumber: '2481-009481203',
    iban: 'PK72UNIL0109000248100948',
    branch: 'Liberty Market, Lahore',
  },
  {
    code: 'MCB',
    name: 'MCB Bank',
    accountTitle: 'Noor Clinic & Studio (Pvt)',
    accountNumber: '0883-1004521902',
    iban: 'PK19MUCB0883100452190201',
    branch: 'MM Alam Road, Lahore',
  },
];

export interface JazzCashPayload {
  pp_Version: string;
  pp_TxnType: string;
  pp_Language: string;
  pp_MerchantID: string;
  pp_SubMerchantID: string;
  pp_Password: string;
  pp_BankID: string;
  pp_ProductID: string;
  pp_TxnRefNo: string;
  pp_Amount: string;
  pp_TxnCurrency: string;
  pp_TxnDateTime: string;
  pp_BillReference: string;
  pp_Description: string;
  pp_TxnExpiryDateTime: string;
  pp_ReturnURL: string;
  pp_SecureHash: string;
  ppmpf_1: string;
}

function formatJazzCashTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

/**
 * Deterministic stub matching JazzCash's IntegritySalt + sorted non-empty pp_* signing format.
 * In live production, compute real HMAC-SHA256 on your backend server using JAZZCASH_INTEGRITY_SALT.
 */
export function computeJazzCashSecureHash(
  fields: Record<string, string>,
  integritySalt: string = JAZZCASH_INTEGRITY_SALT
): string {
  const sortedKeys = Object.keys(fields)
    .filter((k) => k.startsWith('pp_') && k !== 'pp_SecureHash' && fields[k] !== '')
    .sort();
  const hashString = [integritySalt, ...sortedKeys.map((k) => fields[k])].join('&');

  let h1 = 0x811c9dc5;
  for (let i = 0; i < hashString.length; i++) {
    h1 ^= hashString.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `DEMO_${(h1 >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

export function buildJazzCashPayload(params: {
  bookingId: string;
  amountPkr: number;
  customerPhone: string;
  serviceName: string;
  txnType?: 'MWALLET' | 'MPAY' | 'OTC' | 'MIGS';
  returnUrl?: string;
}): JazzCashPayload {
  const now = new Date();
  const expiry = new Date(now.getTime() + 60 * 60 * 1000);
  const txnRefNo = `T${formatJazzCashTimestamp(now)}${Math.floor(10 + Math.random() * 89)}`;
  const returnUrl =
    params.returnUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/pay/${encodeURIComponent(params.bookingId)}`
      : `/pay/${params.bookingId}`);

  // JazzCash expects amount in paisas (e.g. Rs 500 -> "50000")
  const amountPaisas = String(Math.round(params.amountPkr * 100));

  const base: Omit<JazzCashPayload, 'pp_SecureHash'> = {
    pp_Version: '1.1',
    pp_TxnType: params.txnType ?? 'MWALLET',
    pp_Language: 'EN',
    pp_MerchantID: JAZZCASH_MERCHANT_ID,
    pp_SubMerchantID: '',
    pp_Password: JAZZCASH_PASSWORD,
    pp_BankID: '',
    pp_ProductID: '',
    pp_TxnRefNo: txnRefNo,
    pp_Amount: amountPaisas,
    pp_TxnCurrency: 'PKR',
    pp_TxnDateTime: formatJazzCashTimestamp(now),
    pp_BillReference: params.bookingId,
    pp_Description: `Advance booking deposit - ${params.serviceName}`,
    pp_TxnExpiryDateTime: formatJazzCashTimestamp(expiry),
    pp_ReturnURL: returnUrl,
    ppmpf_1: params.customerPhone,
  };

  return {
    ...base,
    pp_SecureHash: computeJazzCashSecureHash(base as Record<string, string>),
  };
}

export interface JazzCashReturnResult {
  success: boolean;
  responseCode: string;
  responseMessage: string;
  txnId: string;
  txnRefNo: string;
}

/**
 * Handles JazzCash return callback / gateway response codes.
 * Response code '000' indicates an approved transaction.
 */
export function handleJazzCashReturn(response: {
  pp_ResponseCode: string;
  pp_ResponseMessage?: string;
  pp_TxnRefNo?: string;
  txnId?: string;
}): JazzCashReturnResult {
  const success = response.pp_ResponseCode === '000';
  return {
    success,
    responseCode: response.pp_ResponseCode,
    responseMessage:
      response.pp_ResponseMessage ||
      (success
        ? 'Transaction approved successfully.'
        : 'Transaction declined. Please check details and try again.'),
    txnId: response.txnId || generateTxnId(),
    txnRefNo: response.pp_TxnRefNo || '',
  };
}
