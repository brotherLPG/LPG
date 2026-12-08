import db from './db';
import { emitSync } from './status';
import {
  applyDashboardActivity,
  buildLowStockAlerts,
  scaleOperationsOverview,
} from './dashboardMath';
import {
  assembleCustomerHistory,
  directionLabelFor,
  filterCustomerSales,
  mergeRecords,
  paymentMethodLabel,
  presentCustomerPayment,
  presentCustomerSale,
  salePaymentStatusLabel,
} from './customerHistory';
import {
  assembleSupplierHistory,
  filterSupplierPurchases,
  presentSupplierPurchase,
} from './supplierHistory';
import {
  applyFillingSummary,
  applyReceiptSummary,
  fillingChange,
  presentDashboardBatch,
  presentDashboardReceipt,
  receiptChange,
} from './tankActivity';
import {
  assembleAccountBook,
  filterAccountTransactions,
  presentAccountExpense,
  presentAccountPayment,
} from './accountActivity';

export function isLocalId(value) {
  return String(value || '').startsWith('local_');
}

export function newLocalId() {
  return `local_${crypto.randomUUID()}`;
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function requestPath(config) {
  const raw = String(config?.url || '').split('?')[0];
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function requestMethod(config) {
  return String(config?.method || 'get').toLowerCase();
}

function bodyOf(config) {
  if (!config?.data) return {};
  if (typeof config.data === 'string') {
    try {
      return JSON.parse(config.data);
    } catch {
      return {};
    }
  }
  return config.data;
}

function paramsOf(config) {
  return config?.params || {};
}

function cacheKey(config) {
  const params = paramsOf(config);
  const ordered = Object.keys(params).sort().reduce((result, key) => {
    if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
      result[key] = params[key];
    }
    return result;
  }, {});
  return `${requestMethod(config)} ${requestPath(config)} ${JSON.stringify(ordered)}`;
}

function envelope(message, data) {
  return { success: true, message, data };
}

function offlineReject(message) {
  const error = new Error(message);
  error.isAxiosError = true;
  error.response = {
    status: 400,
    data: { success: false, message },
  };
  return error;
}

function paginate(items, params) {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    pagination: {
      total: items.length,
      page,
      limit,
      totalPages: Math.ceil(items.length / limit) || 1,
    },
  };
}

// Online history endpoints already return one page. Keep that page and its totals.
// Unsynced rows are shown with page 1; they are not used to rebuild the page list.
function withServerHistoryPage(serverData, extras = []) {
  const items = Array.isArray(serverData?.items) ? serverData.items : [];
  const pagination = serverData?.pagination || {};
  const page = Math.max(1, Number(pagination.page) || 1);
  const limit = Math.max(1, Number(pagination.limit) || 10);
  const serverTotal = Number(pagination.total);
  const covered = new Set(items.map((item) => String(item?._id || '')));
  const fresh = extras.filter((item) => {
    const id = String(item?._id || '');
    return item?.provisional && id && !covered.has(id);
  });
  const total = (Number.isFinite(serverTotal) ? serverTotal : items.length) + fresh.length;
  const serverPages = Math.max(
    1,
    Number(pagination.totalPages) || Math.ceil((Number.isFinite(serverTotal) ? serverTotal : items.length) / limit) || 1,
  );
  return {
    ...serverData,
    items: page === 1 && fresh.length ? [...fresh, ...items] : items,
    pagination: {
      ...pagination,
      total,
      page,
      limit,
      totalPages: serverPages,
    },
  };
}

function isOfflineSaleRecord(record) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.invoiceNumber || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

function sortSaleRecords(records) {
  return [...records].sort((left, right) => {
    const leftOffline = isOfflineSaleRecord(left);
    const rightOffline = isOfflineSaleRecord(right);
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    return new Date(right.createdAt || right.invoiceDate || 0).getTime()
      - new Date(left.createdAt || left.invoiceDate || 0).getTime();
  });
}

function salesListSummary(records) {
  const totals = {
    totalSalesAmount: 0,
    totalSalesCount: 0,
    todaySalesAmount: 0,
    todaySalesCount: 0,
    cashSalesAmount: 0,
    cashSalesCount: 0,
    creditSalesAmount: 0,
    creditSalesCount: 0,
    pendingCreditAmount: 0,
  };
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  for (const sale of records) {
    if (sale.saleStatus === 'cancelled' || sale.saleStatus === 'draft') continue;
    const amount = Number(sale.totalAmount) || 0;
    const credit = sale.saleType === 'credit' || sale.type === 'credit';
    totals.totalSalesAmount += amount;
    totals.totalSalesCount += 1;
    if (credit) {
      totals.creditSalesAmount += amount;
      totals.creditSalesCount += 1;
    } else {
      totals.cashSalesAmount += amount;
      totals.cashSalesCount += 1;
    }
    totals.pendingCreditAmount += Number(sale.outstandingAmount) || 0;
    const when = new Date(sale.invoiceDate || sale.createdAt || 0);
    if (when >= start) {
      totals.todaySalesAmount += amount;
      totals.todaySalesCount += 1;
    }
  }
  for (const key of Object.keys(totals)) {
    if (key.endsWith('Amount')) totals[key] = roundMoney(totals[key]);
  }
  return totals;
}

function includesText(value, query) {
  return String(value || '').toLowerCase().includes(String(query || '').trim().toLowerCase());
}

function partyId(value) {
  if (value && typeof value === 'object') return String(value._id || value.id || '');
  return String(value || '');
}

function sameParty(left, right) {
  const leftId = partyId(left);
  const rightId = partyId(right);
  return leftId !== '' && leftId === rightId;
}

async function rememberSnapshot(config, payload) {
  if (requestMethod(config) !== 'get' || !payload) return;
  await db.snapshots.put({
    key: cacheKey(config),
    path: requestPath(config),
    envelope: payload,
    savedAt: new Date().toISOString(),
  });
  await absorbServerEnvelope(requestPath(config), payload);
}

async function absorbServerEnvelope(path, payload) {
  if (/^\/filling-batches\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.fillingBatches, payload.data);
  }
  if (/^\/lpg-receipts\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.lpgReceipts, payload.data);
  }
  if (/^\/employees\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.employees, payload.data);
  }
  if (/^\/cylinder-types\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.cylinderTypes, payload.data);
  }
  if (/^\/assets\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.assets, payload.data);
  }
  if (/^\/expenses\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.expenses, payload.data);
  }
  if (/^\/maintenance-records\/[^/]+$/.test(path) && !path.endsWith('/form-options') && payload?.data?._id) {
    await upsertServerRow(db.maintenanceRecords, payload.data);
  }
  const items = payload?.data?.items;
  if (!Array.isArray(items)) return;
  if (path === '/customers') {
    for (const item of items) await upsertServerRow(db.customers, item);
  }
  if (path === '/sales') {
    for (const item of items) await upsertServerRow(db.sales, item);
  }
  if (path === '/suppliers') {
    for (const item of items) await upsertServerRow(db.suppliers, item);
  }
  if (path === '/accounts') {
    for (const item of items) await upsertServerRow(db.accounts, item);
  }
  if (path === '/filling-batches') {
    for (const item of items) await upsertServerRow(db.fillingBatches, item);
  }
  if (path === '/lpg-receipts') {
    for (const item of items) await upsertServerRow(db.lpgReceipts, item);
  }
  if (path === '/employees') {
    for (const item of items) await upsertServerRow(db.employees, item);
  }
  if (path === '/cylinder-types') {
    for (const item of items) await upsertServerRow(db.cylinderTypes, item);
  }
  if (path === '/assets') {
    for (const item of items) await upsertServerRow(db.assets, item);
  }
  if (path === '/expenses') {
    for (const item of items) await upsertServerRow(db.expenses, item);
  }
  if (path === '/maintenance-records') {
    for (const item of items) await upsertServerRow(db.maintenanceRecords, item);
  }
  if (path === '/payments') {
    for (const item of items) {
      await upsertServerRow(db.payments, item);
      await retireSaleReceipt(item);
    }
  }
}

function paymentSaleIds(payment) {
  return [payment?.saleId, ...(payment?.allocations || []).map((line) => line.saleId)]
    .filter(Boolean)
    .map(String);
}

async function retireSaleReceipt(payment) {
  const saleIds = new Set(paymentSaleIds(payment));
  if (!saleIds.size) return;
  const rows = await db.payments
    .filter((row) => row.origin === 'sale-receipt' && saleIds.has(String(row.saleServerId || '')))
    .toArray();
  if (rows.length) await db.payments.bulkDelete(rows.map((row) => row.localId));
}

async function upsertServerRow(table, item) {
  const serverId = item?._id;
  if (!serverId || isLocalId(serverId)) return;
  const existing = await table.where('serverId').equals(String(serverId)).first()
    || await table.get(String(serverId));
  if (existing && existing.syncStatus !== 'synced') return;
  await table.put({
    localId: existing?.localId || String(serverId),
    serverId: String(serverId),
    syncStatus: 'synced',
    customerLocalId: item.customerId ? String(item.customerId) : existing?.customerLocalId || '',
    origin: existing?.origin || 'server',
    record: { ...item, _id: String(serverId) },
    updatedAt: item.updatedAt || item.createdAt || new Date().toISOString(),
  });
}

function rowRecord(row) {
  return row?.record || {};
}

async function allCustomers() {
  return db.customers.toArray();
}

async function allSuppliers() {
  return db.suppliers.toArray();
}

async function allAccounts() {
  return db.accounts.toArray();
}

function saleQuantity(record) {
  if (record?.itemQuantity != null) return Number(record.itemQuantity) || 0;
  if (record?.items != null && !Array.isArray(record.items)) return Number(record.items) || 0;
  return (record?.lineItems || []).reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
}

async function customerToken(record) {
  const id = partyId(record?.customerId);
  if (isLocalId(id)) {
    const customer = await db.customers.get(id);
    if (customer?.serverId) return `id:${customer.serverId}`;
    return `local:${id}`;
  }
  return id ? `id:${id}` : '';
}

function samePublishedSale(localRecord, localToken, serverRecord, serverToken) {
  if (dateKey(localRecord.invoiceDate) !== dateKey(serverRecord.invoiceDate)) return false;
  if (roundMoney(localRecord.totalAmount) !== roundMoney(serverRecord.totalAmount)) return false;
  if (roundMoney(localRecord.paidAmount) !== roundMoney(serverRecord.paidAmount)) return false;
  if (saleQuantity(localRecord) !== saleQuantity(serverRecord)) return false;
  if (localToken && serverToken && localToken === serverToken) return true;
  const localName = String(localRecord.customerName || '').trim().toLowerCase();
  const serverName = String(serverRecord.customerName || '').trim().toLowerCase();
  return localName !== '' && localName === serverName;
}

async function settlePublishedSale(local, serverRow) {
  const serverRecord = rowRecord(serverRow);
  if (!serverRecord?._id || isLocalId(serverRecord._id)) return;
  const queue = await db.queue.toArray();
  const saleOps = queue.filter((item) => item.entity === 'sale' && item.localId === local.localId);
  if (saleOps.some((item) => item.action === 'update' && item.status !== 'synced')) return;
  await applyServerResult(local.localId, 'sale', serverRecord);
  if (serverRow.localId !== local.localId) await db.sales.delete(serverRow.localId);
  const receipts = await db.payments.filter((row) => row.origin === 'sale-receipt' && row.saleLocalId === local.localId).toArray();
  if (receipts.length) await db.payments.bulkDelete(receipts.map((row) => row.localId));
  const now = new Date().toISOString();
  for (const item of saleOps) {
    if (item.action === 'create' && item.status !== 'synced') {
      await db.queue.put({ ...item, status: 'synced', lastError: '', updatedAt: now });
    }
  }
}

async function reconcilePublishedSales() {
  const rows = await db.sales.toArray();
  const pending = rows.filter((row) => !row.serverId && row.syncStatus !== 'synced');
  const published = rows.filter((row) => row.serverId && row.syncStatus === 'synced');
  if (!pending.length || !published.length) return;
  const used = new Set();
  for (const local of pending) {
    const localRecord = rowRecord(local);
    const localToken = await customerToken(localRecord);
    const matches = [];
    for (const server of published) {
      if (used.has(server.localId)) continue;
      const serverRecord = rowRecord(server);
      const serverToken = await customerToken(serverRecord);
      if (samePublishedSale(localRecord, localToken, serverRecord, serverToken)) matches.push(server);
    }
    if (matches.length !== 1) continue;
    used.add(matches[0].localId);
    await settlePublishedSale(local, matches[0]);
  }
}

async function allSales() {
  await reconcilePublishedSales();
  return db.sales.toArray();
}

async function allPayments() {
  return db.payments.toArray();
}

async function allFillingBatches() {
  return db.fillingBatches.toArray();
}

async function allLpgReceipts() {
  return db.lpgReceipts.toArray();
}

async function allGasLeaks() {
  return db.gasLeaks.toArray();
}

async function allGasReserves() {
  return db.gasReserves.toArray();
}

async function allEmployees() {
  return db.employees.toArray();
}

async function allCylinderTypes() {
  return db.cylinderTypes.toArray();
}

async function allAssets() {
  return db.assets.toArray();
}

async function allExpenses() {
  return db.expenses.toArray();
}

async function allMaintenanceRecords() {
  return db.maintenanceRecords.toArray();
}

async function findAsset(id) {
  const rows = await allAssets();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findExpense(id) {
  const rows = await allExpenses();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findMaintenance(id) {
  const rows = await allMaintenanceRecords();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findEmployee(id) {
  const rows = await allEmployees();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findCylinderType(id) {
  const rows = await allCylinderTypes();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function cachedCylinderTypeItems() {
  const snaps = await db.snapshots.toArray();
  const items = [];
  const seen = new Set();
  for (const snap of snaps) {
    if (snap.path !== '/cylinder-types') continue;
    for (const item of snap.envelope?.data?.items || []) {
      if (!item?._id || seen.has(String(item._id))) continue;
      seen.add(String(item._id));
      items.push(item);
    }
  }
  return items;
}

async function cachedEmployeeItems() {
  const snaps = await db.snapshots.toArray();
  const items = [];
  const seen = new Set();
  for (const snap of snaps) {
    if (snap.path !== '/employees') continue;
    for (const item of snap.envelope?.data?.items || []) {
      if (!item?._id || seen.has(String(item._id))) continue;
      seen.add(String(item._id));
      items.push(item);
    }
  }
  return items;
}

function customerMatches(row, id) {
  return sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id);
}

async function findCustomer(id) {
  const rows = await allCustomers();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findSupplier(id) {
  const rows = await allSuppliers();
  return rows.find((row) => customerMatches(row, id)) || null;
}

async function findAccount(id) {
  const rows = await allAccounts();
  return rows.find((row) => customerMatches(row, id)) || null;
}

const ACCOUNT_TYPES = new Set(['cash', 'bank', 'receivable', 'payable', 'income', 'expense', 'equity']);
const ACCOUNT_TYPE_LABELS = {
  cash: 'Cash',
  bank: 'Bank',
  receivable: 'Receivable',
  payable: 'Payable',
  income: 'Income',
  expense: 'Expense',
  equity: 'Equity',
};
const ACCOUNT_CATEGORIES = new Set(['operating', 'banking', 'fleet', 'payroll', 'payable', 'receivable', 'other']);
const ACCOUNT_CATEGORY_LABELS = {
  operating: 'Operating',
  banking: 'Banking',
  fleet: 'Fleet / Vehicle',
  payroll: 'Payroll',
  payable: 'Payables',
  receivable: 'Receivables',
  other: 'Other',
};

function accountStatusOf(record) {
  if (record.isActive === false) return { status: 'inactive', statusLabel: 'Inactive' };
  if (record.needsReview) return { status: 'review', statusLabel: 'Review' };
  return { status: 'active', statusLabel: 'Active' };
}

function assertAccountPayload(payload, partial) {
  if (!partial || payload.accountName != null) {
    if (String(payload.accountName || '').trim().length < 2) {
      throw offlineReject('Account name must be at least 2 characters.');
    }
  }
  if (!partial || payload.accountType != null) {
    if (!ACCOUNT_TYPES.has(payload.accountType)) {
      throw offlineReject('Select an account type.');
    }
  }
  if (payload.accountCategory && !ACCOUNT_CATEGORIES.has(payload.accountCategory)) {
    throw offlineReject('Select an account category.');
  }
}

const SUPPLIER_TERMS = new Set([0, 7, 15, 30, 45, 60, 90]);

function assertSupplierPayload(payload) {
  if (String(payload.supplierName || '').trim().length < 2) {
    throw offlineReject('Supplier name must be at least 2 characters.');
  }
  if (String(payload.contactPersonName || '').trim().length < 2) {
    throw offlineReject('Contact person must be at least 2 characters.');
  }
  if (String(payload.phoneNumber || '').trim().length < 7) {
    throw offlineReject('Phone number must be at least 7 characters.');
  }
  if (String(payload.businessAddress || '').trim().length < 5) {
    throw offlineReject('Business address must be at least 5 characters.');
  }
  if (!SUPPLIER_TERMS.has(Number(payload.paymentTermDays))) {
    throw offlineReject('Invalid payment terms.');
  }
}

async function findFilling(id) {
  const rows = await allFillingBatches();
  return rows.find((row) => sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id)) || null;
}

async function findGasLeak(id) {
  const rows = await allGasLeaks();
  return rows.find((row) => sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id)) || null;
}

async function findGasReserve(id) {
  const rows = await allGasReserves();
  return rows.find((row) => sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id)) || null;
}

async function findReceipt(id) {
  const rows = await allLpgReceipts();
  return rows.find((row) => sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id)) || null;
}

async function findSale(id) {
  const rows = await allSales();
  return rows.find((row) => sameParty(row.localId, id) || sameParty(row.serverId, id) || sameParty(rowRecord(row)._id, id)) || null;
}

function digits(value) {
  return String(value || '').replace(/\D/g, '');
}

async function assertCustomerUnique(payload, ignoreLocalId) {
  const name = String(payload.customerName || '').trim().toLowerCase();
  const phone = digits(payload.phoneNumber);
  const rows = await allCustomers();
  const duplicate = rows.find((row) => {
    if (ignoreLocalId && row.localId === ignoreLocalId) return false;
    const record = rowRecord(row);
    const sameName = name && String(record.customerName || '').trim().toLowerCase() === name;
    const samePhone = phone && digits(record.phoneNumber) === phone;
    return samePhone || (sameName && !phone && !digits(record.phoneNumber));
  });
  if (duplicate) {
    throw offlineReject('A customer with the same phone or name is already on this computer.');
  }
}

async function assertSupplierUnique(payload, ignoreLocalId) {
  const name = String(payload.supplierName || '').trim().toLowerCase();
  const phone = digits(payload.phoneNumber);
  const rows = await allSuppliers();
  const duplicate = rows.find((row) => {
    if (ignoreLocalId && row.localId === ignoreLocalId) return false;
    const record = rowRecord(row);
    const sameName = name && String(record.supplierName || '').trim().toLowerCase() === name;
    const samePhone = phone && digits(record.phoneNumber) === phone;
    return samePhone || (sameName && !phone && !digits(record.phoneNumber));
  });
  if (duplicate) {
    throw offlineReject('A supplier with the same phone or name is already on this computer.');
  }
}

async function catalogMaps() {
  const snapshots = await db.snapshots.toArray();
  const items = new Map();
  const accounts = new Map();
  const customers = new Map();
  for (const snap of snapshots) {
    const data = snap.envelope?.data;
    const itemLists = [data?.items, data?.inventoryItems];
    for (const list of itemLists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (item?._id && (item.itemName || item.currentQuantity != null)) {
          items.set(String(item._id), item);
        }
      }
    }
    const accountLists = [data?.accounts, data?.items];
    for (const list of accountLists) {
      if (!Array.isArray(list)) continue;
      for (const account of list) {
        if (account?._id && account.accountName) accounts.set(String(account._id), account);
      }
    }
    if (Array.isArray(data?.customers)) {
      for (const customer of data.customers) {
        if (customer?._id) customers.set(String(customer._id), customer);
      }
    }
  }
  for (const row of await allAccounts()) {
    const record = rowRecord(row);
    if (record._id) accounts.set(String(record._id), record);
    if (row.serverId) accounts.set(String(row.serverId), record);
  }
  return { items, accounts, customers };
}

async function pendingSaleQty(itemId, ignoreLocalId) {
  const sales = await allSales();
  let qty = 0;
  for (const sale of sales) {
    if (ignoreLocalId && sale.localId === ignoreLocalId) continue;
    if (sale.syncStatus === 'synced') continue;
    if (rowRecord(sale).saleStatus === 'cancelled' || rowRecord(sale).saleStatus === 'draft') continue;
    for (const line of rowRecord(sale).lineItems || []) {
      if (String(line.inventoryItemId) === String(itemId)) qty += Number(line.quantity) || 0;
    }
  }
  return qty;
}

async function stockOnHand(itemId, maps, ignoreLocalId) {
  const known = maps.items.get(String(itemId));
  if (!known || known.currentQuantity == null) return null;
  return roundMoney((Number(known.currentQuantity) || 0) - await pendingSaleQty(itemId, ignoreLocalId));
}

function saleTotals(lines, tradeDiscountAmount = 0, amountPaid = 0) {
  const subtotalAmount = roundMoney(lines.reduce((sum, line) => {
    return sum + (Number(line.quantity) * Number(line.unitPriceAmount) - (Number(line.discountAmount) || 0));
  }, 0));
  const discountAmount = roundMoney(tradeDiscountAmount);
  const totalAmount = roundMoney(Math.max(0, subtotalAmount - discountAmount));
  const paidAmount = roundMoney(amountPaid);
  const outstandingAmount = roundMoney(totalAmount - paidAmount);
  let paymentStatus = 'unpaid';
  if (outstandingAmount < 0) paymentStatus = 'refund-due';
  else if (outstandingAmount === 0) paymentStatus = 'paid';
  else if (paidAmount > 0) paymentStatus = 'partial';
  return {
    subtotalAmount,
    discountAmount,
    tradeDiscountAmount: discountAmount,
    taxAmount: 0,
    totalAmount,
    paidAmount,
    outstandingAmount,
    paymentStatus,
    saleType: outstandingAmount > 0 ? 'credit' : 'cash',
  };
}

function ownsCustomer(row, customerId) {
  const record = rowRecord(row);
  return sameParty(row?.customerLocalId, customerId) || sameParty(record.customerId, customerId);
}

function snapshotCustomerOutstanding(snaps, customerId) {
  let savedAt = '';
  let value = null;
  for (const snap of snaps || []) {
    if (snap.path !== '/sales/form-options' || !Array.isArray(snap.envelope?.data?.customers)) continue;
    const match = snap.envelope.data.customers.find((item) => sameParty(item?._id, customerId) && item.outstanding != null);
    if (!match) continue;
    const at = String(snap.savedAt || '');
    if (value == null || at >= savedAt) {
      savedAt = at;
      value = Number(match.outstanding) || 0;
    }
  }
  return value;
}

async function outstandingFromSnapshot(customerId, fallback, bag) {
  let outstanding = Number(fallback) || 0;
  const sales = bag?.sales || await withPendingSalePayments(await allSales());
  const freshSaleIds = new Set();
  for (const row of sales) {
    if (row.syncStatus === 'synced' || !ownsCustomer(row, customerId)) continue;
    const record = rowRecord(row);
    if (record.saleStatus === 'cancelled' || record.saleStatus === 'draft') continue;
    freshSaleIds.add(String(record._id || row.localId || ''));
    outstanding += Number(record.outstandingAmount) || 0;
  }
  const payments = bag?.payments || await allPayments();
  for (const row of payments) {
    if (row.syncStatus === 'synced' || row.origin === 'sale-receipt' || !ownsCustomer(row, customerId)) continue;
    if (!keepPaymentRow(row, payments)) continue;
    const record = rowRecord(row);
    if (record.paymentStatus === 'pending' || record.paymentType === 'pay') continue;
    const appliedToFresh = (record.allocations || [])
      .filter((line) => freshSaleIds.has(String(line.saleId || '')))
      .reduce((sum, line) => sum + (Number(line.amountApplied) || 0), 0);
    const loose = roundMoney((Number(record.paymentAmount) || 0) - appliedToFresh);
    if (loose <= 0) continue;
    outstanding += record.paymentType === 'refund' ? loose : -loose;
  }
  return roundMoney(outstanding);
}

async function customerOutstandingForSale(customerId, fallback, options = {}) {
  const base = fallback != null ? Number(fallback) || 0 : snapshotCustomerOutstanding(options.bag?.snaps, customerId);
  if (!options.preferLive) {
    const { ids, customer } = await customerAliasIds(customerId);
    const collected = await collectCustomerHistory(ids, options.bag);
    const localCustomer = customer ? rowRecord(customer) : null;
    const cached = collected.cachedLedger;
    if (localCustomer || cached || collected.sales.length || collected.payments.length) {
      const view = assembleCustomerHistory({
        customer: localCustomer,
        cachedCustomer: cached?.customer || null,
        cachedSummary: cached?.summary || null,
        sales: collected.sales,
        payments: collected.payments,
        returns: collected.returns,
        historyComplete: collected.historyComplete,
      });
      const trusted = Boolean(cached?.summary) || (Number(collected.salesTotal) > 0 && collected.historyComplete);
      if (trusted && view?.ledger?.summary) return roundMoney(view.ledger.summary.outstandingBalance);
    }
  }
  return outstandingFromSnapshot(customerId, base || 0, options.bag);
}

async function knownCustomerOutstanding(customerId, maps) {
  const known = maps.customers.get(String(customerId));
  return customerOutstandingForSale(customerId, known?.outstanding);
}

async function withSaleCustomerBalances(data, options = {}) {
  if (!Array.isArray(data?.customers) || !data.customers.length) return data;
  const bag = options.bag || {
    snaps: await db.snapshots.toArray(),
    sales: await withPendingSalePayments(await allSales()),
    payments: await allPayments(),
  };
  const customers = [];
  for (const customer of data.customers) {
    customers.push({
      ...customer,
      outstanding: await customerOutstandingForSale(customer._id, customer.outstanding, { ...options, bag }),
    });
  }
  return { ...data, customers };
}

async function buildSaleRecord(payload, localId) {
  const maps = await catalogMaps();
  const customer = await findCustomer(payload.customerId);
  const customerRecord = rowRecord(customer);
  const lines = (payload.lineItems || []).map((line) => {
    const item = maps.items.get(String(line.inventoryItemId));
    const quantity = Number(line.quantity);
    const unitPriceAmount = Number(line.unitPriceAmount) || 0;
    const discountAmount = Number(line.discountAmount) || 0;
    const lineTotalAmount = roundMoney(quantity * unitPriceAmount - discountAmount);
    return {
      _id: newLocalId(),
      inventoryItemId: line.inventoryItemId,
      itemCode: item?.itemCode || '',
      itemName: item?.itemName || line.itemDescription || '',
      itemDescription: line.itemDescription || item?.itemName || '',
      quantity,
      unitPriceAmount,
      discountAmount,
      taxAmount: 0,
      lineTotalAmount,
    };
  });
  const requested = new Map();
  for (const line of payload.lineItems || []) {
    const key = String(line.inventoryItemId);
    requested.set(key, (requested.get(key) || 0) + (Number(line.quantity) || 0));
  }
  for (const [itemId, quantity] of requested) {
    const available = await stockOnHand(itemId, maps, localId);
    if (available == null) {
      throw offlineReject('Open Inventory or a sale form once while online so stock can be checked offline.');
    }
    if (quantity > available + 0.0001) {
      throw offlineReject('Not enough stock for one or more sale items.');
    }
  }
  const totals = saleTotals(lines, payload.tradeDiscountAmount, payload.amountPaid);
  if (!payload.saveAsDraft && totals.outstandingAmount > 0) {
    const limit = Number(customerRecord.creditLimitAmount) || Number(maps.customers.get(String(payload.customerId))?.creditLimitAmount) || 0;
    if (limit > 0) {
      const current = await knownCustomerOutstanding(payload.customerId, maps);
      if (current + totals.outstandingAmount > limit) {
        throw offlineReject('Customer credit limit exceeded.');
      }
    }
  }
  const invoiceNumber = `OFF-${localId.slice(-6).toUpperCase()}`;
  const now = new Date().toISOString();
  return {
    _id: localId,
    saleNumber: invoiceNumber,
    invoiceNumber,
    customerId: payload.customerId,
    customerName: customerRecord.customerName || maps.customers.get(String(payload.customerId))?.customerName || '',
    customerCode: customerRecord.customerCode || maps.customers.get(String(payload.customerId))?.customerCode || '',
    invoiceDate: payload.invoiceDate || now,
    saleType: totals.saleType,
    type: totals.saleType,
    saleTypeLabel: totals.saleType === 'credit' ? 'Credit' : 'Cash',
    paymentTermDays: payload.paymentTermDays || 0,
    lineItems: lines,
    itemCount: lines.length,
    itemQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    items: lines.reduce((sum, line) => sum + line.quantity, 0),
    ...totals,
    amount: totals.totalAmount,
    returnedAmount: 0,
    refundDueAmount: roundMoney(Math.max(0, -totals.outstandingAmount)),
    paymentStatusLabel: salePaymentStatusLabel(totals.paymentStatus),
    paymentMethod: payload.paymentMethod || '',
    referenceNumber: payload.referenceNumber || '',
    saleStatus: payload.saveAsDraft ? 'draft' : 'confirmed',
    saleStatusLabel: payload.saveAsDraft ? 'Draft' : 'Confirmed',
    remarks: payload.remarks || '',
    syncStatus: 'pending',
    provisional: true,
    createdAt: now,
    updatedAt: now,
  };
}

async function buildCustomerRecord(payload, localId) {
  const now = new Date().toISOString();
  return {
    _id: localId,
    customerCode: `OFF-${localId.slice(-6).toUpperCase()}`,
    customerName: payload.customerName,
    contactPersonName: payload.contactPersonName || '',
    phoneNumber: payload.phoneNumber || '',
    emailAddress: payload.emailAddress || '',
    billingAddress: payload.billingAddress || '',
    taxRegistrationNumber: payload.taxRegistrationNumber || '',
    creditLimitAmount: Number(payload.creditLimitAmount) || 0,
    paymentTermDays: Number(payload.paymentTermDays) || 0,
    openingBalanceAmount: Number(payload.openingBalanceAmount) || 0,
    isActive: payload.isActive !== false,
    syncStatus: 'pending',
    provisional: true,
    createdAt: now,
    updatedAt: now,
  };
}

async function buildSupplierRecord(payload, localId, existing) {
  const now = new Date().toISOString();
  const previous = existing ? rowRecord(existing) : {};
  return {
    _id: previous._id || localId,
    supplierCode: previous.supplierCode || `OFF-${localId.slice(-6).toUpperCase()}`,
    supplierName: payload.supplierName,
    contactPersonName: payload.contactPersonName || '',
    phoneNumber: payload.phoneNumber || '',
    emailAddress: payload.emailAddress || '',
    isActive: payload.isActive !== false,
    paymentTermDays: Number(payload.paymentTermDays) || 0,
    creditLimitAmount: Number(payload.creditLimitAmount) || 0,
    openingBalanceAmount: Number(payload.openingBalanceAmount) || 0,
    businessAddress: payload.businessAddress || '',
    city: payload.city || '',
    stateProvince: payload.stateProvince || '',
    taxRegistrationNumber: payload.taxRegistrationNumber || '',
    bankName: payload.bankName || '',
    bankAccountTitle: payload.bankAccountTitle || '',
    bankAccountNumber: payload.bankAccountNumber || '',
    iban: String(payload.iban || '').replace(/\s/g, '').toUpperCase(),
    syncStatus: 'pending',
    provisional: true,
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

async function buildPaymentRecord(payload, localId) {
  const customer = payload.customerId ? await findCustomer(payload.customerId) : null;
  const supplier = payload.supplierId ? await findSupplier(payload.supplierId) : null;
  const maps = await catalogMaps();
  const account = maps.accounts.get(String(payload.accountId));
  const sales = await allSales();
  const payments = await allPayments();
  const allocations = [];
  for (const line of payload.allocations || []) {
    const sale = line.saleId ? sales.find((row) => sameParty(row.localId, line.saleId) || sameParty(row.serverId, line.saleId)) : null;
    const already = payments.reduce((sum, payment) => {
      if (payment.syncStatus === 'synced') return sum;
      return sum + (payment.record?.allocations || []).reduce((inner, allocation) => {
        if (sameParty(allocation.saleId, line.saleId)) return inner + (Number(allocation.amountApplied) || 0);
        return inner;
      }, 0);
    }, 0);
    const outstanding = sale ? roundMoney((Number(rowRecord(sale).outstandingAmount) || 0) - already) : null;
    if (outstanding != null && Number(line.amountApplied) - outstanding > 0.009) {
      throw offlineReject('Payment is larger than the invoice outstanding on this computer.');
    }
    allocations.push({
      saleId: line.saleId || null,
      lpgReceiptId: line.lpgReceiptId || null,
      invoiceNumber: rowRecord(sale).invoiceNumber || '',
      amountApplied: roundMoney(line.amountApplied),
      outstandingAmount: outstanding,
    });
  }
  if (payload.paymentType === 'pay') {
    const balance = Number(account?.currentBalanceAmount);
    if (!account || Number.isNaN(balance)) {
      throw offlineReject('Open Accounting once while online so the cash balance can be checked.');
    }
    const reserved = payments.reduce((sum, payment) => {
      if (payment.syncStatus === 'synced') return sum;
      if (rowRecord(payment).paymentType !== 'pay') return sum;
      if (String(rowRecord(payment).accountId) !== String(payload.accountId)) return sum;
      return sum + (Number(rowRecord(payment).paymentAmount) || 0);
    }, 0);
    if (Number(payload.paymentAmount) > roundMoney(balance - reserved)) {
      throw offlineReject('Account does not have enough balance.');
    }
  }
  const now = new Date().toISOString();
  const paymentType = payload.paymentType || 'receive';
  const number = `OFF-${localId.slice(-6).toUpperCase()}`;
  return {
    _id: localId,
    paymentNumber: number,
    paymentDate: payload.paymentDate || now,
    paymentType,
    paymentTypeLabel: paymentType === 'pay' ? 'Supplier Payment' : paymentType === 'refund' ? 'Customer Refund' : 'Customer Receipt',
    direction: paymentType === 'receive' ? 'receive' : 'pay',
    customerId: payload.customerId || null,
    supplierId: payload.supplierId || null,
    partyName: rowRecord(customer).customerName || rowRecord(supplier).supplierName || '',
    partyCode: rowRecord(customer).customerCode || rowRecord(supplier).supplierCode || '',
    accountId: payload.accountId,
    accountName: account ? `${account.accountCode || ''} – ${account.accountName}` : '',
    paymentAmount: roundMoney(payload.paymentAmount),
    paymentMethod: payload.paymentMethod || 'cash',
    paymentMethodLabel: paymentMethodLabel(payload.paymentMethod || 'cash'),
    directionLabel: directionLabelFor(paymentType),
    paymentStatus: 'recorded',
    paymentStatusLabel: 'Recorded',
    referenceNumber: payload.referenceNumber || '',
    remarks: payload.remarks || '',
    allocations,
    syncStatus: 'pending',
    provisional: true,
    createdAt: now,
    updatedAt: now,
  };
}

async function enqueue({ entity, action, localId, payload, dependsOn = [] }) {
  const operationId = crypto.randomUUID();
  const now = new Date().toISOString();
  await db.queue.put({
    operationId,
    entity,
    action,
    localId,
    payload,
    dependsOn,
    status: 'pending',
    attempts: 0,
    lastError: '',
    createdAt: now,
    updatedAt: now,
  });
  emitSync();
  return operationId;
}

async function pendingCreate(entity, localId) {
  const rows = await db.queue.where('status').anyOf('pending', 'failed', 'syncing').toArray();
  return rows.find((row) => row.entity === entity && row.action === 'create' && row.localId === localId) || null;
}

export async function queueCustomerCreate(payload) {
  await assertCustomerUnique(payload);
  const localId = newLocalId();
  const record = await buildCustomerRecord(payload, localId);
  const serverPayload = { ...payload };
  delete serverPayload.customerCode;
  await db.customers.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    customerLocalId: localId,
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'customer', action: 'create', localId, payload: serverPayload });
  return envelope('Customer saved on this computer', record);
}

export async function queueCustomerUpdate(id, payload) {
  const existing = await findCustomer(id);
  if (!existing) throw offlineReject('Customer is not on this computer yet.');
  await assertCustomerUnique({ ...rowRecord(existing), ...payload }, existing.localId);
  const record = { ...rowRecord(existing), ...payload, _id: rowRecord(existing)._id, updatedAt: new Date().toISOString(), provisional: true };
  await db.customers.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  const createOp = await pendingCreate('customer', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({ entity: 'customer', action: 'update', localId: existing.localId, payload });
  }
  emitSync();
  return envelope('Customer updated on this computer', record);
}

export async function queueSupplierCreate(payload) {
  assertSupplierPayload(payload);
  await assertSupplierUnique(payload);
  const localId = newLocalId();
  const record = await buildSupplierRecord(payload, localId);
  const serverPayload = { ...payload };
  delete serverPayload.supplierCode;
  await db.suppliers.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'supplier', action: 'create', localId, payload: serverPayload });
  return envelope('Supplier saved on this computer', record);
}

export async function queueSupplierUpdate(id, payload) {
  const existing = await findSupplier(id);
  if (!existing) throw offlineReject('Supplier is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertSupplierPayload(merged);
  await assertSupplierUnique(merged, existing.localId);
  const record = await buildSupplierRecord(merged, existing.localId, existing);
  await db.suppliers.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  const createOp = await pendingCreate('supplier', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    delete createOp.payload.supplierCode;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    const serverPayload = { ...payload };
    delete serverPayload.supplierCode;
    await enqueue({ entity: 'supplier', action: 'update', localId: existing.localId, payload: serverPayload });
  }
  emitSync();
  return envelope('Supplier updated on this computer', record);
}

const EMPLOYEE_DEPARTMENTS = [
  { value: 'filling', label: 'Filling' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'operations', label: 'Operations' },
  { value: 'sales', label: 'Sales' },
  { value: 'accounts', label: 'Accounts' },
  { value: 'stores', label: 'Stores' },
  { value: 'transport', label: 'Transport' },
  { value: 'security', label: 'Security' },
  { value: 'admin', label: 'Administration' },
];
const EMPLOYEE_GENDERS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
];
const EMPLOYEE_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'terminated', label: 'Terminated' },
];

function optionLabel(options, value) {
  return options.find((item) => item.value === value)?.label || '';
}

function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  let local = digits;
  if (local.startsWith('92') && local.length === 12) local = `0${local.slice(2)}`;
  if (local.length === 11 && local.startsWith('03')) return `${local.slice(0, 4)}-${local.slice(4)}`;
  return String(value || '').trim();
}

function normalizeCnic(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 13) return String(value || '').trim();
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

function assertEmployeePayload(payload) {
  if (String(payload.fullName || '').trim().length < 2) {
    throw offlineReject('Full name must contain at least 2 characters.');
  }
  const phone = normalizePhone(payload.phoneNumber);
  if (!/^03\d{2}-\d{7}$/.test(phone)) {
    throw offlineReject('Phone must be a Pakistani mobile number (e.g. 0321-5678901).');
  }
  payload.phoneNumber = phone;
  if (String(payload.cnicNumber || '').trim()) {
    const cnic = normalizeCnic(payload.cnicNumber);
    if (!/^\d{5}-\d{7}-\d$/.test(cnic)) {
      throw offlineReject('CNIC must be 13 digits (e.g. 35201-1234567-9).');
    }
    payload.cnicNumber = cnic;
  } else {
    payload.cnicNumber = '';
  }
  if (String(payload.emailAddress || '').trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(payload.emailAddress).trim())) {
    throw offlineReject('Invalid email.');
  }
  if (String(payload.emergencyContactPhone || '').trim()) {
    const emergency = normalizePhone(payload.emergencyContactPhone);
    if (!/^03\d{2}-\d{7}$/.test(emergency)) {
      throw offlineReject('Emergency phone must be a Pakistani mobile number (e.g. 0321-5678901).');
    }
    payload.emergencyContactPhone = emergency;
  }
}

async function assertEmployeeUnique(payload, ignoreLocalId) {
  const cnic = String(payload.cnicNumber || '').trim();
  if (!cnic) return;
  const self = ignoreLocalId ? await findEmployee(ignoreLocalId) : null;
  const ignoreIds = new Set([String(self?.serverId || ''), String(rowRecord(self)._id || '')]);
  for (const row of await allEmployees()) {
    if (ignoreLocalId && row.localId === ignoreLocalId) continue;
    const record = rowRecord(row);
    if (String(record.cnicNumber || '') === cnic) {
      throw offlineReject(`CNIC already exists on ${record.employeeCode || 'another employee'}.`);
    }
  }
  for (const item of await cachedEmployeeItems()) {
    if (ignoreIds.has(String(item._id))) continue;
    if (String(item.cnicNumber || '') === cnic) {
      throw offlineReject(`CNIC already exists on ${item.employeeCode || 'another employee'}.`);
    }
  }
}

function buildEmployeeRecord(payload, localId, existing) {
  const previous = existing ? rowRecord(existing) : {};
  const now = new Date().toISOString();
  const gender = payload.gender ?? previous.gender ?? '';
  const department = payload.departmentName ?? previous.departmentName ?? '';
  const status = payload.employmentStatus || previous.employmentStatus || 'active';
  return {
    _id: previous._id || localId,
    employeeCode: previous.employeeCode || payload.employeeCode || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    fullName: String(payload.fullName ?? previous.fullName ?? '').trim(),
    fatherHusbandName: payload.fatherHusbandName ?? previous.fatherHusbandName ?? '',
    cnicNumber: payload.cnicNumber ?? previous.cnicNumber ?? '',
    dateOfBirth: payload.dateOfBirth ?? previous.dateOfBirth ?? null,
    gender,
    genderLabel: optionLabel(EMPLOYEE_GENDERS, gender),
    departmentName: department,
    departmentLabel: optionLabel(EMPLOYEE_DEPARTMENTS, department),
    jobTitle: payload.jobTitle ?? previous.jobTitle ?? '',
    phoneNumber: payload.phoneNumber ?? previous.phoneNumber ?? '',
    emailAddress: String(payload.emailAddress ?? previous.emailAddress ?? '').trim().toLowerCase(),
    joiningDate: payload.joiningDate ?? previous.joiningDate ?? null,
    monthlySalaryAmount: roundMoney(payload.monthlySalaryAmount ?? previous.monthlySalaryAmount ?? 0),
    emergencyContactName: payload.emergencyContactName ?? previous.emergencyContactName ?? '',
    emergencyContactPhone: payload.emergencyContactPhone ?? previous.emergencyContactPhone ?? '',
    homeAddress: payload.homeAddress ?? previous.homeAddress ?? '',
    employmentStatus: status,
    employmentStatusLabel: optionLabel(EMPLOYEE_STATUSES, status),
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

function employeeCodeNumber(code) {
  const match = String(code || '').trim().match(/^EMP-(\d+)$/i);
  return match ? Number(match[1]) : 0;
}

function formatEmployeeCode(seq) {
  return `EMP-${String(seq).padStart(3, '0')}`;
}

async function peekNextEmployeeCode() {
  const used = new Set();
  let max = 0;
  const consider = (code) => {
    const seq = employeeCodeNumber(code);
    if (!seq) return;
    used.add(formatEmployeeCode(seq));
    if (seq > max) max = seq;
  };
  for (const row of await allEmployees()) consider(rowRecord(row).employeeCode);
  for (const item of await cachedEmployeeItems()) consider(item.employeeCode);
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (!data) continue;
    for (const employee of data.employees || []) consider(employee.employeeCode);
    if (snap.path !== '/employees/form-options') continue;
    const seq = employeeCodeNumber(data.nextEmployeeCode);
    const peeked = seq ? formatEmployeeCode(seq) : '';
    if (seq && !used.has(peeked) && seq - 1 > max) max = seq - 1;
  }
  let next = max + 1;
  let code = formatEmployeeCode(next);
  while (used.has(code)) {
    next += 1;
    code = formatEmployeeCode(next);
  }
  return code;
}

function employeeFormOptionsData() {
  return {
    nextEmployeeCode: '',
    departments: EMPLOYEE_DEPARTMENTS,
    genders: EMPLOYEE_GENDERS,
    statuses: EMPLOYEE_STATUSES,
  };
}

async function employeeFormOptions() {
  return {
    ...employeeFormOptionsData(),
    nextEmployeeCode: await peekNextEmployeeCode(),
  };
}

export async function queueEmployeeCreate(payload) {
  assertEmployeePayload(payload);
  await assertEmployeeUnique(payload);
  const localId = newLocalId();
  const record = buildEmployeeRecord({ ...payload, employeeCode: await peekNextEmployeeCode() }, localId);
  const serverPayload = { ...payload };
  delete serverPayload.employeeCode;
  await db.employees.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'employee', action: 'create', localId, payload: serverPayload });
  return envelope('Employee saved on this computer', record);
}

export async function queueEmployeeUpdate(id, payload) {
  const existing = await findEmployee(id);
  if (!existing) throw offlineReject('Employee is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertEmployeePayload(merged);
  await assertEmployeeUnique(merged, existing.localId);
  const record = buildEmployeeRecord(merged, existing.localId, existing);
  await db.employees.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  const serverPayload = { ...payload };
  delete serverPayload.employeeCode;
  const createOp = await pendingCreate('employee', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.employeeCode;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({ entity: 'employee', action: 'update', localId: existing.localId, payload: serverPayload });
  }
  emitSync();
  return envelope('Employee updated on this computer', record);
}

const CYLINDER_CATEGORIES = [
  { value: 'domestic', label: 'Domestic' },
  { value: 'commercial', label: 'Commercial' },
  { value: 'industrial', label: 'Industrial' },
  { value: 'automotive', label: 'Automotive' },
  { value: 'camping', label: 'Camping / Picnic' },
];
const CYLINDER_COLOR_CODES = [
  { value: 'red', label: 'Red' },
  { value: 'orange', label: 'Orange' },
  { value: 'blue', label: 'Blue' },
  { value: 'grey', label: 'Grey' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'green', label: 'Green' },
  { value: 'brown', label: 'Brown' },
  { value: 'silver', label: 'Silver' },
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
];
const CYLINDER_VALVE_TYPES = [
  { value: 'pol', label: 'POL' },
  { value: 'compact', label: 'Compact' },
  { value: 'clip-on', label: 'Clip-on' },
  { value: 'acme', label: 'ACME' },
  { value: 'opd', label: 'OPD' },
  { value: 'camping', label: 'Camping Screw' },
];
const CYLINDER_MATERIALS = [
  { value: 'steel', label: 'Steel' },
  { value: 'aluminium', label: 'Aluminium' },
  { value: 'composite', label: 'Composite' },
];
const CYLINDER_ACTIVE_STATUSES = [
  { value: true, label: 'Active' },
  { value: false, label: 'Inactive' },
];

function cylinderTypeFormOptionsData() {
  return {
    nextTypeCode: '',
    categories: CYLINDER_CATEGORIES,
    colorCodes: CYLINDER_COLOR_CODES,
    valveTypes: CYLINDER_VALVE_TYPES,
    materials: CYLINDER_MATERIALS,
    statuses: CYLINDER_ACTIVE_STATUSES,
  };
}

function assertCylinderTypePayload(payload) {
  const name = String(payload.typeName || '').trim();
  if (name.length < 2 || name.length > 120) {
    throw offlineReject('Type name must contain at least 2 characters.');
  }
  if (!CYLINDER_CATEGORIES.some((item) => item.value === payload.cylinderCategory)) {
    throw offlineReject('Category is required.');
  }
  if (!(Number(payload.capacityKg) > 0)) throw offlineReject('Capacity must be greater than 0.');
  if (!(Number(payload.tareWeightKg) > 0)) throw offlineReject('Tare weight must be greater than 0.');
  if (!(Number(payload.sellingPricePerCylinder) > 0)) throw offlineReject('Selling price must be greater than 0.');
  for (const [field, options, label] of [
    ['colorCode', CYLINDER_COLOR_CODES, 'Color'],
    ['valveType', CYLINDER_VALVE_TYPES, 'Valve type'],
    ['material', CYLINDER_MATERIALS, 'Material'],
  ]) {
    const value = String(payload[field] || '').trim();
    if (value && !options.some((item) => item.value === value)) {
      throw offlineReject(`${label} is not a valid choice.`);
    }
  }
}

function buildCylinderTypeRecord(payload, localId, existing) {
  const previous = existing ? rowRecord(existing) : {};
  const now = new Date().toISOString();
  const category = payload.cylinderCategory ?? previous.cylinderCategory ?? '';
  return {
    _id: previous._id || localId,
    typeCode: previous.typeCode || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    typeName: String(payload.typeName ?? previous.typeName ?? '').trim(),
    cylinderCategory: category,
    cylinderCategoryLabel: optionLabel(CYLINDER_CATEGORIES, category),
    capacityKg: Number(payload.capacityKg ?? previous.capacityKg) || 0,
    tareWeightKg: Number(payload.tareWeightKg ?? previous.tareWeightKg) || 0,
    colorCode: payload.colorCode ?? previous.colorCode ?? '',
    isActive: payload.isActive ?? previous.isActive ?? true,
    sellingPricePerCylinder: roundMoney(payload.sellingPricePerCylinder ?? previous.sellingPricePerCylinder ?? 0),
    purchasePriceAmount: roundMoney(payload.purchasePriceAmount ?? previous.purchasePriceAmount ?? 0),
    refillPriceAmount: roundMoney(payload.refillPriceAmount ?? previous.refillPriceAmount ?? 0),
    securityDepositAmount: roundMoney(payload.securityDepositAmount ?? previous.securityDepositAmount ?? 0),
    description: payload.description ?? previous.description ?? '',
    valveType: payload.valveType ?? previous.valveType ?? '',
    material: payload.material ?? previous.material ?? '',
    safetyCertificationNumber: payload.safetyCertificationNumber ?? previous.safetyCertificationNumber ?? '',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

function cylinderTypeServerPayload(payload) {
  const next = { ...payload };
  delete next.typeCode;
  for (const field of ['colorCode', 'valveType', 'material', 'description', 'safetyCertificationNumber']) {
    if (String(next[field] || '').trim() === '') delete next[field];
  }
  return next;
}

export async function queueCylinderTypeCreate(payload) {
  assertCylinderTypePayload(payload);
  const localId = newLocalId();
  const record = buildCylinderTypeRecord(payload, localId);
  await db.cylinderTypes.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'cylinderType', action: 'create', localId, payload: cylinderTypeServerPayload(payload) });
  return envelope('Cylinder type saved on this computer', record);
}

export async function queueCylinderTypeUpdate(id, payload) {
  const existing = await findCylinderType(id);
  if (!existing) throw offlineReject('Cylinder type is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertCylinderTypePayload(merged);
  const record = buildCylinderTypeRecord(merged, existing.localId, existing);
  await db.cylinderTypes.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  const serverPayload = cylinderTypeServerPayload(payload);
  const createOp = await pendingCreate('cylinderType', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.typeCode;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({ entity: 'cylinderType', action: 'update', localId: existing.localId, payload: serverPayload });
  }
  emitSync();
  return envelope('Cylinder type updated on this computer', record);
}

async function employeeCreateDependency(employeeId) {
  if (!isLocalId(employeeId)) return null;
  const employee = await findEmployee(employeeId);
  if (!employee) throw offlineReject('Select an employee saved on this computer.');
  const createOp = await pendingCreate('employee', employee.localId);
  return createOp?.operationId || null;
}

async function withEmployeeDependency(dependsOn, employeeId) {
  const next = [...(dependsOn || [])];
  const operationId = await employeeCreateDependency(employeeId);
  if (operationId && !next.includes(operationId)) next.push(operationId);
  return next;
}

const ASSET_CATEGORIES = ['plant', 'vehicle', 'filling-machine', 'compressor', 'tank', 'building', 'furniture', 'other'];
const ASSET_STATUSES = ['in-use', 'idle', 'under-maintenance', 'disposed'];
const DEPRECIATION_METHODS = ['straight-line', 'reducing-balance', 'none'];
const MAINTENANCE_TYPES = ['preventive', 'corrective', 'inspection', 'emergency'];
const PAYMENT_METHOD_OPTIONS = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank Transfer' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'online', label: 'Online' },
];
const EXPENSE_STATUSES = [
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
];

function titleLabel(value) {
  return String(value || '').split('-').filter(Boolean).map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
}

function optionList(values) {
  return values.map((value) => ({ value, label: titleLabel(value) }));
}

function postedMoney(record, kind) {
  if (!record) return { accountId: null, amount: 0 };
  if (kind === 'expense') {
    if ((record.expenseStatus || 'paid') === 'pending') return { accountId: null, amount: 0 };
    return { accountId: partyId(record.paidFromAccountId), amount: Number(record.expenseAmount) || 0 };
  }
  if (kind === 'asset') {
    return { accountId: partyId(record.accountId), amount: Number(record.purchaseCostAmount) || 0 };
  }
  return { accountId: partyId(record.accountId), amount: Number(record.maintenanceCostAmount) || 0 };
}

async function pendingMoneyFor(accountId) {
  let outflow = 0;
  const apply = (row, kind) => {
    const current = postedMoney(rowRecord(row), kind);
    const baseline = row.syncStatus === 'synced' ? current : postedMoney(row.moneyBaseline, kind);
    const currentHit = sameParty(current.accountId, accountId) ? current.amount : 0;
    const baseHit = sameParty(baseline.accountId, accountId) ? baseline.amount : 0;
    outflow += currentHit - baseHit;
  };
  for (const row of await allExpenses()) apply(row, 'expense');
  for (const row of await allAssets()) apply(row, 'asset');
  for (const row of await allMaintenanceRecords()) apply(row, 'maintenance');
  for (const row of await allPayments()) {
    if (row.syncStatus === 'synced' || (row.serverId && !row.moneyBaseline)) continue;
    const payment = rowRecord(row);
    if (payment.paymentStatus === 'pending' || !sameParty(payment.accountId, accountId)) continue;
    const amount = Number(payment.paymentAmount) || 0;
    outflow += payment.paymentType === 'receive' ? -amount : amount;
  }
  return roundMoney(outflow);
}

async function pendingEditOutflow(accountId) {
  let outflow = 0;
  const apply = (row, kind) => {
    if (!row.serverId || row.syncStatus === 'synced') return;
    const current = postedMoney(rowRecord(row), kind);
    const baseline = postedMoney(row.moneyBaseline, kind);
    const currentHit = sameParty(current.accountId, accountId) ? current.amount : 0;
    const baseHit = sameParty(baseline.accountId, accountId) ? baseline.amount : 0;
    outflow += currentHit - baseHit;
  };
  for (const row of await allExpenses()) apply(row, 'expense');
  for (const row of await allAssets()) apply(row, 'asset');
  for (const row of await allMaintenanceRecords()) apply(row, 'maintenance');
  return roundMoney(outflow);
}

async function totalPendingAccountOutflow() {
  const ids = new Set();
  const collect = (row, kind) => {
    const current = postedMoney(rowRecord(row), kind);
    const baseline = row.syncStatus === 'synced' ? current : postedMoney(row.moneyBaseline, kind);
    if (current.accountId) ids.add(String(current.accountId));
    if (baseline.accountId) ids.add(String(baseline.accountId));
  };
  for (const row of await allExpenses()) collect(row, 'expense');
  for (const row of await allAssets()) collect(row, 'asset');
  for (const row of await allMaintenanceRecords()) collect(row, 'maintenance');
  let total = 0;
  for (const id of ids) total += await pendingMoneyFor(id);
  return roundMoney(total);
}

function outwardAccountTransaction(record, kind) {
  if (kind === 'expense') {
    const amount = roundMoney(record.expenseAmount);
    return {
      _id: record._id,
      source: 'expense',
      sourceId: record._id,
      transactionNumber: record.expenseNumber,
      transactionDate: record.paymentDate || record.expenseDate,
      direction: 'outward',
      directionLabel: 'Expense (Outward)',
      paymentType: 'expense',
      paymentTypeLabel: 'Expense',
      partyName: record.vendorPayeeName || record.categoryName || '',
      partyCode: record.categoryCode || '',
      amount,
      inwardAmount: 0,
      outwardAmount: amount,
      paymentMethod: record.paymentMethod,
      paymentMethodLabel: record.paymentMethodLabel || record.paymentMethod || '',
      referenceNumber: record.referenceNumber || '',
      remarks: record.expenseDescription || '',
      status: record.expenseStatus,
      statusLabel: record.expenseStatusLabel || 'Paid',
      provisional: true,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
  if (kind === 'asset') {
    const amount = roundMoney(record.purchaseCostAmount);
    return {
      _id: record._id,
      source: 'asset',
      sourceId: record._id,
      transactionNumber: record.assetCode,
      transactionDate: record.purchaseDate || record.createdAt,
      direction: 'outward',
      directionLabel: 'Asset Purchase (Outward)',
      paymentType: 'asset',
      paymentTypeLabel: 'Asset Purchase',
      partyName: record.assetName || '',
      partyCode: record.assetCode || '',
      amount,
      inwardAmount: 0,
      outwardAmount: amount,
      paymentMethod: record.paymentMethod,
      paymentMethodLabel: record.paymentMethod || '',
      referenceNumber: record.serialNumber || '',
      remarks: record.locationName || '',
      status: 'posted',
      statusLabel: 'Posted',
      provisional: true,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
  const amount = roundMoney(record.maintenanceCostAmount);
  return {
    _id: record._id,
    source: 'maintenance',
    sourceId: record._id,
    transactionNumber: record.maintenanceNumber,
    transactionDate: record.maintenanceDate || record.createdAt,
    direction: 'outward',
    directionLabel: 'Maintenance (Outward)',
    paymentType: 'maintenance',
    paymentTypeLabel: 'Maintenance',
    partyName: record.assetId?.assetName || '',
    partyCode: record.assetId?.assetCode || '',
    amount,
    inwardAmount: 0,
    outwardAmount: amount,
    paymentMethod: record.paymentMethod,
    paymentMethodLabel: record.paymentMethod || '',
    referenceNumber: '',
    remarks: record.workPerformed || record.problemDescription || '',
    status: 'posted',
    statusLabel: 'Posted',
    provisional: true,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

async function unsyncedAccountPostings(accountId) {
  const rows = [];
  const take = (row, kind) => {
    if (row.serverId || row.syncStatus === 'synced') return;
    const record = rowRecord(row);
    const posted = postedMoney(record, kind);
    if (!posted.amount || !sameParty(posted.accountId, accountId)) return;
    rows.push(outwardAccountTransaction(record, kind));
  };
  for (const row of await allExpenses()) take(row, 'expense');
  for (const row of await allAssets()) take(row, 'asset');
  for (const row of await allMaintenanceRecords()) take(row, 'maintenance');
  return rows.sort((left, right) => new Date(right.transactionDate || right.createdAt || 0) - new Date(left.transactionDate || left.createdAt || 0));
}

async function withPendingAccountLedger(data, accountId) {
  if (!data?.summary) return data;
  const cut = await pendingMoneyFor(accountId);
  const fresh = await unsyncedAccountPostings(accountId);
  const freshAmount = roundMoney(fresh.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const summary = {
    ...data.summary,
    currentBalanceAmount: roundMoney((Number(data.summary.currentBalanceAmount) || 0) - cut),
    totalOutward: roundMoney((Number(data.summary.totalOutward) || 0) + freshAmount),
    netMovement: roundMoney((Number(data.summary.netMovement) || 0) - freshAmount),
    outwardCount: (Number(data.summary.outwardCount) || 0) + fresh.length,
    transactionCount: (Number(data.summary.transactionCount) || 0) + fresh.length,
  };
  const latest = fresh[0];
  const latestAt = latest ? new Date(latest.transactionDate || latest.createdAt || 0).getTime() : 0;
  const currentAt = summary.lastTransactionDate ? new Date(summary.lastTransactionDate).getTime() : 0;
  if (latest && latestAt >= currentAt) {
    summary.lastTransactionAmount = latest.amount;
    summary.lastTransactionDate = latest.transactionDate;
    summary.lastTransactionNumber = latest.transactionNumber;
    summary.lastTransactionDirection = 'outward';
    summary.lastTransactionDirectionLabel = latest.directionLabel;
  }
  const account = data.account ? {
    ...data.account,
    currentBalanceAmount: roundMoney((Number(data.account.currentBalanceAmount) || 0) - cut),
  } : data.account;
  return { ...data, account, summary };
}

async function withPendingAccountTransactions(data, accountId, params) {
  const fresh = await unsyncedAccountPostings(accountId);
  if (!fresh.length || !data) return data;
  const page = Number(params.page || 1);
  const total = (Number(data.pagination?.total) || (data.items || []).length) + fresh.length;
  if (page !== 1) {
    return { ...data, pagination: { ...data.pagination, total } };
  }
  const covered = new Set(fresh.map((item) => String(item._id)));
  return {
    ...data,
    items: [...fresh, ...(data.items || []).filter((item) => !covered.has(String(item._id)))],
    pagination: { ...data.pagination, total },
  };
}

async function adjustAccountMoney(items) {
  if (!Array.isArray(items)) return items;
  const known = new Map();
  const next = [];
  for (const item of items) {
    if (!item?._id || item.currentBalanceAmount == null) {
      next.push(item);
      continue;
    }
    const key = String(item._id);
    if (!known.has(key)) known.set(key, await pendingMoneyFor(item._id));
    const pending = known.get(key);
    next.push(pending ? { ...item, currentBalanceAmount: roundMoney((Number(item.currentBalanceAmount) || 0) - pending) } : item);
  }
  return next;
}

async function lookupAccountBalance(accountId) {
  const local = await findAccount(accountId);
  if (local && rowRecord(local).currentBalanceAmount != null) {
    return Number(rowRecord(local).currentBalanceAmount) || 0;
  }
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    const lists = [data?.items, data?.accounts, data?.parentAccounts].filter(Array.isArray);
    if (data?.accountCode && sameParty(data._id, accountId) && data.currentBalanceAmount != null) {
      return Number(data.currentBalanceAmount) || 0;
    }
    for (const list of lists) {
      const match = list.find((item) => sameParty(item?._id, accountId) && item.currentBalanceAmount != null);
      if (match) return Number(match.currentBalanceAmount) || 0;
    }
  }
  return null;
}

async function assertAccountFunds(accountId, amount) {
  if (!accountId || !(Number(amount) > 0)) return;
  const balance = await lookupAccountBalance(accountId);
  if (balance == null) return;
  const pending = await pendingMoneyFor(accountId);
  if (balance - pending + 0.001 < Number(amount)) {
    throw offlineReject('Account does not have enough balance.');
  }
}

async function accountDependency(dependsOn, accountId) {
  const next = [...(dependsOn || [])];
  if (!isLocalId(accountId)) return next;
  const account = await findAccount(accountId);
  if (!account) throw offlineReject('Select an account saved on this computer.');
  const createOp = await pendingCreate('account', account.localId);
  if (createOp && !next.includes(createOp.operationId)) next.push(createOp.operationId);
  return next;
}

function moneyBaselineFrom(record, kind) {
  const posted = postedMoney(record, kind);
  if (kind === 'expense') {
    return {
      expenseStatus: posted.accountId ? 'paid' : 'pending',
      paidFromAccountId: posted.accountId,
      expenseAmount: posted.amount,
    };
  }
  if (kind === 'asset') {
    return { accountId: posted.accountId, purchaseCostAmount: posted.amount };
  }
  return { accountId: posted.accountId, maintenanceCostAmount: posted.amount };
}

async function storedOperationDetail(path) {
  const leakMatch = String(path || '').match(/^\/gas-leaks\/([^/]+)$/);
  if (leakMatch && leakMatch[1] !== 'record') {
    const row = await findGasLeak(leakMatch[1]);
    if (row) return envelope('Gas leak fetched', rowRecord(row));
  }
  const reserveMatch = String(path || '').match(/^\/gas-reserves\/([^/]+)$/);
  if (reserveMatch && reserveMatch[1] !== 'record') {
    const row = await findGasReserve(reserveMatch[1]);
    if (row) return envelope('Gas reserve fetched', rowRecord(row));
  }
  const match = String(path || '').match(/^\/(filling-batches|lpg-receipts)\/([^/]+)$/);
  if (!match || match[2] === 'form-options') return null;
  const items = await cachedListItems(`/${match[1]}`);
  const found = items.find((item) => sameParty(item._id, match[2]) || sameParty(item.batchNumber, match[2]) || sameParty(item.receiptNumber, match[2]));
  if (!found) return null;
  if (match[1] === 'filling-batches') {
    const snaps = await db.snapshots.toArray();
    const tank = snaps.find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data || {};
    const types = [...((await fillingCatalog()).cylinderTypes || []), ...(await cachedCylinderTypeItems())];
    const presented = presentDashboardBatch(found, types);
    return envelope('Filling batch fetched', {
      ...found,
      sourceTankName: found.sourceTankName || found.tank?.tankName || tank.tankName || '',
      cylinderTypeName: found.cylinderTypeName || presented.typeName,
      operatorName: found.operatorName || found.operator?.fullName || '',
      cylinderCount: Number(found.cylinderCount) || presented.cylinderCount,
      batchStatusLabel: found.batchStatusLabel || (found.batchStatus === 'pending' ? 'Pending' : 'Completed'),
    });
  }
  return envelope('LPG receipt fetched', {
    ...found,
    supplierName: found.supplierName || found.supplierId?.supplierName || await lookupSupplierName(found.supplierId),
  });
}

async function cachedListItems(path) {
  const snaps = await db.snapshots.toArray();
  const items = [];
  const seen = new Set();
  for (const snap of snaps) {
    if (snap.path !== path) continue;
    for (const item of snap.envelope?.data?.items || []) {
      if (!item?._id || seen.has(String(item._id))) continue;
      seen.add(String(item._id));
      items.push(item);
    }
  }
  return items;
}

function unionWithCache(localRows, cachedItems) {
  const covered = new Set();
  for (const row of localRows) {
    if (row.serverId) covered.add(String(row.serverId));
    const recordId = rowRecord(row)._id;
    if (recordId) covered.add(String(recordId));
  }
  const extras = cachedItems
    .filter((item) => item?._id && !covered.has(String(item._id)))
    .map((item) => ({ record: item, syncStatus: 'synced' }));
  return [...localRows, ...extras];
}

function sortOfflineFirst(records, numberField) {
  return [...records].sort((left, right) => {
    const leftOffline = isProvisionalRecord(left, numberField);
    const rightOffline = isProvisionalRecord(right, numberField);
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    return new Date(right.updatedAt || right.createdAt || 0).getTime()
      - new Date(left.updatedAt || left.createdAt || 0).getTime();
  });
}

function isProvisionalRecord(record, numberField) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.[numberField] || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

async function accountChoices() {
  const local = (await allAccounts()).map((row) => accountOption(rowRecord(row)));
  const cached = await cachedListItems('/accounts');
  const seen = new Set(local.map((item) => String(item._id)));
  return [...local, ...cached.filter((item) => item?._id && !seen.has(String(item._id))).map((item) => accountOption(item))];
}

async function employeeChoices() {
  const local = (await allEmployees()).map((row) => {
    const record = rowRecord(row);
    return {
      _id: record._id,
      employeeCode: record.employeeCode,
      fullName: record.fullName,
      jobTitle: record.jobTitle || '',
      label: `${record.employeeCode} – ${record.fullName}`,
    };
  });
  const seen = new Set(local.map((item) => String(item._id)));
  const cached = await cachedListItems('/employees');
  return [
    ...local,
    ...cached.filter((item) => item?._id && !seen.has(String(item._id))).map((item) => ({
      _id: item._id,
      employeeCode: item.employeeCode,
      fullName: item.fullName,
      jobTitle: item.jobTitle || '',
      label: `${item.employeeCode} – ${item.fullName}`,
    })),
  ];
}

async function expenseCategoryChoices() {
  const snaps = await db.snapshots.toArray();
  const items = [];
  const seen = new Set();
  for (const snap of snaps) {
    const lists = snap.path === '/expenses/form-options'
      ? snap.envelope?.data?.categories
      : snap.path === '/expenses'
        ? snap.envelope?.data?.meta?.categories
        : snap.path === '/expense-categories'
          ? snap.envelope?.data?.items
          : null;
    for (const item of lists || []) {
      const id = item?._id;
      if (!id || seen.has(String(id))) continue;
      seen.add(String(id));
      items.push({
        _id: id,
        categoryCode: item.categoryCode || '',
        categoryName: item.categoryName || item.label || '',
        label: item.categoryName || item.label || '',
      });
    }
    if (snap.path === '/expenses') {
      for (const item of snap.envelope?.data?.items || []) {
        const id = typeof item?.expenseCategoryId === 'object' ? item.expenseCategoryId?._id : item?.expenseCategoryId;
        if (!id || seen.has(String(id)) || !item?.categoryName) continue;
        seen.add(String(id));
        items.push({
          _id: id,
          categoryCode: item.categoryCode || '',
          categoryName: item.categoryName,
          label: item.categoryName,
        });
      }
    }
  }
  return items;
}

function assetCodeNumber(code) {
  const match = String(code || '').trim().match(/^AST-(\d+)$/i);
  return match ? Number(match[1]) : 0;
}

function formatAssetCode(seq) {
  return `AST-${String(seq).padStart(3, '0')}`;
}

async function peekNextAssetCode() {
  const used = new Set();
  let max = 0;
  const consider = (code) => {
    const seq = assetCodeNumber(code);
    if (!seq) return;
    used.add(formatAssetCode(seq));
    if (seq > max) max = seq;
  };
  for (const row of await allAssets()) consider(rowRecord(row).assetCode);
  for (const item of await cachedListItems('/assets')) consider(item.assetCode);
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    if (snap.path !== '/assets/form-options') continue;
    const seq = assetCodeNumber(snap.envelope?.data?.nextAssetCode);
    const peeked = seq ? formatAssetCode(seq) : '';
    if (seq && !used.has(peeked) && seq - 1 > max) max = seq - 1;
  }
  let next = max + 1;
  let code = formatAssetCode(next);
  while (used.has(code)) {
    next += 1;
    code = formatAssetCode(next);
  }
  return code;
}

async function assetFormOptionsData() {
  return {
    nextAssetCode: await peekNextAssetCode(),
    assetCategories: optionList(ASSET_CATEGORIES),
    assetStatuses: optionList(ASSET_STATUSES),
    depreciationMethods: optionList(DEPRECIATION_METHODS),
    paymentMethods: PAYMENT_METHOD_OPTIONS,
    employees: await employeeChoices(),
    accounts: await adjustAccountMoney(await accountChoices()),
  };
}

function expenseNumberValue(code) {
  const match = String(code || '').trim().match(/^EXP-(\d+)$/i);
  return match ? Number(match[1]) : 0;
}

function formatExpenseNumber(seq) {
  return `EXP-${String(seq).padStart(4, '0')}`;
}

async function peekNextExpenseNumber() {
  const used = new Set();
  let max = 0;
  const consider = (code) => {
    const seq = expenseNumberValue(code);
    if (!seq) return;
    used.add(formatExpenseNumber(seq));
    if (seq > max) max = seq;
  };
  for (const row of await allExpenses()) consider(rowRecord(row).expenseNumber);
  for (const item of await cachedListItems('/expenses')) consider(item.expenseNumber);
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    if (snap.path !== '/expenses/form-options') continue;
    const seq = expenseNumberValue(snap.envelope?.data?.nextExpenseNumber);
    const peeked = seq ? formatExpenseNumber(seq) : '';
    if (seq && !used.has(peeked) && seq - 1 > max) max = seq - 1;
  }
  let next = max + 1;
  let code = formatExpenseNumber(next);
  while (used.has(code)) {
    next += 1;
    code = formatExpenseNumber(next);
  }
  return code;
}

async function expenseAccountLabel(accountId) {
  if (!accountId) return '';
  const local = await findAccount(accountId);
  if (local) {
    const account = rowRecord(local);
    return account.label || [account.accountCode, account.accountName].filter(Boolean).join(' – ');
  }
  const match = (await accountChoices()).find((item) => sameParty(item._id, accountId));
  return match?.label || match?.accountName || '';
}

async function expenseFormOptionsData() {
  return {
    nextExpenseNumber: await peekNextExpenseNumber(),
    statuses: EXPENSE_STATUSES,
    paymentMethods: PAYMENT_METHOD_OPTIONS,
    categories: await expenseCategoryChoices(),
    accounts: await adjustAccountMoney(await accountChoices()),
  };
}

async function maintenanceFormOptionsData() {
  const assets = (await unionWithCache(await allAssets(), await cachedListItems('/assets')))
    .map(rowRecord)
    .filter((asset) => asset.assetStatus !== 'disposed')
    .map((asset) => ({
      _id: asset._id,
      assetCode: asset.assetCode,
      assetName: asset.assetName,
      assetCategory: asset.assetCategory,
      assetStatus: asset.assetStatus,
      locationName: asset.locationName || '',
      serialNumber: asset.serialNumber || null,
      label: `${asset.assetCode} – ${asset.assetName}`,
    }));
  return {
    nextMaintenanceNumber: 'Assigned when synced',
    maintenanceTypes: optionList(MAINTENANCE_TYPES),
    paymentMethods: PAYMENT_METHOD_OPTIONS,
    assets,
    employees: await employeeChoices(),
    accounts: await adjustAccountMoney(await accountChoices()),
  };
}

function assertAssetPayload(payload) {
  if (String(payload.assetName || '').trim().length < 2) throw offlineReject('Asset name must contain at least 2 characters.');
  if (!ASSET_CATEGORIES.includes(payload.assetCategory)) throw offlineReject('Select an asset category.');
  if (!DEPRECIATION_METHODS.includes(payload.depreciationMethod || 'none') && payload.depreciationMethod) {
    throw offlineReject('Select a depreciation method.');
  }
  if (!(Number(payload.purchaseCostAmount) >= 0)) throw offlineReject('Enter a purchase cost.');
  const book = payload.currentBookValueAmount == null || payload.currentBookValueAmount === ''
    ? Number(payload.purchaseCostAmount) || 0
    : Number(payload.currentBookValueAmount) || 0;
  if (book > (Number(payload.purchaseCostAmount) || 0) + 0.001) {
    throw offlineReject('Book value cannot exceed the purchase cost.');
  }
  if (!payload.accountId) throw offlineReject('Select an account.');
}

async function assertAssetSerial(payload, ignoreLocalId) {
  const serial = String(payload.serialNumber || '').trim();
  if (!serial) return;
  const self = ignoreLocalId ? await findAsset(ignoreLocalId) : null;
  const ignore = new Set([String(self?.serverId || ''), String(rowRecord(self)._id || '')]);
  for (const row of await allAssets()) {
    if (ignoreLocalId && row.localId === ignoreLocalId) continue;
    if (String(rowRecord(row).serialNumber || '') === serial) {
      throw offlineReject(`Serial number already exists on ${rowRecord(row).assetCode || 'another asset'}.`);
    }
  }
  for (const item of await cachedListItems('/assets')) {
    if (ignore.has(String(item._id))) continue;
    if (String(item.serialNumber || '') === serial) {
      throw offlineReject(`Serial number already exists on ${item.assetCode || 'another asset'}.`);
    }
  }
}

function buildAssetRecord(payload, localId, existing) {
  const previous = existing ? rowRecord(existing) : {};
  const now = new Date().toISOString();
  const purchase = roundMoney(payload.purchaseCostAmount ?? previous.purchaseCostAmount ?? 0);
  const book = payload.currentBookValueAmount == null || payload.currentBookValueAmount === ''
    ? purchase
    : roundMoney(payload.currentBookValueAmount);
  const employeeId = partyId(payload.assignedEmployeeId ?? previous.assignedEmployeeId);
  const accountId = partyId(payload.accountId ?? previous.accountId);
  return {
    _id: previous._id || localId,
    assetCode: previous.assetCode || payload.assetCode || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    assetName: String(payload.assetName ?? previous.assetName ?? '').trim(),
    assetCategory: payload.assetCategory ?? previous.assetCategory,
    manufacturerName: payload.manufacturerName ?? previous.manufacturerName ?? '',
    modelNumber: payload.modelNumber ?? previous.modelNumber ?? '',
    serialNumber: String(payload.serialNumber ?? previous.serialNumber ?? '').trim() || null,
    purchaseDate: payload.purchaseDate ?? previous.purchaseDate ?? null,
    purchaseCostAmount: purchase,
    paymentMethod: payload.paymentMethod || previous.paymentMethod || 'cash',
    accountId,
    locationName: payload.locationName ?? previous.locationName ?? '',
    assignedEmployeeId: employeeId,
    depreciationMethod: payload.depreciationMethod || previous.depreciationMethod || 'none',
    currentBookValueAmount: book,
    assetStatus: payload.assetStatus || previous.assetStatus || 'in-use',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueAssetCreate(payload) {
  assertAssetPayload(payload);
  await assertAssetSerial(payload);
  await assertAccountFunds(payload.accountId, payload.purchaseCostAmount);
  const localId = newLocalId();
  const record = buildAssetRecord({ ...payload, assetCode: await peekNextAssetCode() }, localId);
  const employee = payload.assignedEmployeeId ? await findEmployee(payload.assignedEmployeeId) : null;
  if (employee) record.assignedEmployeeName = rowRecord(employee).fullName;
  const account = payload.accountId ? await findAccount(payload.accountId) : null;
  if (account) record.accountName = rowRecord(account).accountName;
  const serverPayload = { ...payload };
  delete serverPayload.assetCode;
  if (!serverPayload.serialNumber) serverPayload.serialNumber = null;
  await db.assets.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  let dependsOn = await accountDependency([], payload.accountId);
  dependsOn = await withEmployeeDependency(dependsOn, payload.assignedEmployeeId);
  await enqueue({ entity: 'asset', action: 'create', localId, payload: serverPayload, dependsOn });
  return envelope('Asset saved on this computer', record);
}

export async function queueAssetUpdate(id, payload) {
  const existing = await findAsset(id);
  if (!existing) throw offlineReject('Asset is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertAssetPayload(merged);
  await assertAssetSerial(merged, existing.localId);
  const baseline = existing.moneyBaseline || (existing.syncStatus === 'synced' ? moneyBaselineFrom(rowRecord(existing), 'asset') : null);
  const extra = roundMoney((Number(merged.purchaseCostAmount) || 0) - (Number(baseline?.purchaseCostAmount) || 0));
  if (sameParty(merged.accountId, baseline?.accountId) && extra > 0) {
    await assertAccountFunds(merged.accountId, extra);
  } else if (!sameParty(merged.accountId, baseline?.accountId)) {
    await assertAccountFunds(merged.accountId, merged.purchaseCostAmount);
  }
  const record = buildAssetRecord(merged, existing.localId, existing);
  const employee = merged.assignedEmployeeId ? await findEmployee(merged.assignedEmployeeId) : null;
  if (employee) record.assignedEmployeeName = rowRecord(employee).fullName;
  const account = merged.accountId ? await findAccount(merged.accountId) : null;
  if (account) record.accountName = rowRecord(account).accountName;
  await db.assets.put({
    ...existing,
    moneyBaseline: baseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const serverPayload = { ...payload };
  delete serverPayload.assetCode;
  const createOp = await pendingCreate('asset', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.assetCode;
    createOp.dependsOn = await withEmployeeDependency(await accountDependency(createOp.dependsOn, merged.accountId), merged.assignedEmployeeId);
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({
      entity: 'asset',
      action: 'update',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency(await accountDependency([], merged.accountId), merged.assignedEmployeeId),
    });
  }
  emitSync();
  return envelope('Asset updated on this computer', record);
}

function expenseStatusOf(payload, previous = {}) {
  if (payload.expenseStatus) return payload.expenseStatus;
  if (payload.isApproved === false) return 'pending';
  if (payload.isApproved === true) return 'paid';
  return previous.expenseStatus || 'pending';
}

function assertExpensePayload(payload) {
  if (!payload.expenseCategoryId) throw offlineReject('Select a category.');
  if (!payload.expenseDate) throw offlineReject('Select an expense date.');
  if (!(Number(payload.expenseAmount) > 0)) throw offlineReject('Enter an amount greater than 0.');
  if (String(payload.expenseDescription || '').trim().length < 2) throw offlineReject('Enter an expense description.');
  const status = expenseStatusOf(payload);
  if (status !== 'pending' && !payload.paidFromAccountId && !payload.accountId) {
    throw offlineReject('Select the account this expense was paid from.');
  }
}

function buildExpenseRecord(payload, localId, existing, category) {
  const previous = existing ? rowRecord(existing) : {};
  const now = new Date().toISOString();
  const status = expenseStatusOf(payload, previous);
  const accountId = partyId(payload.paidFromAccountId ?? payload.accountId ?? previous.paidFromAccountId);
  return {
    _id: previous._id || localId,
    expenseNumber: previous.expenseNumber || payload.expenseNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    expenseCategoryId: payload.expenseCategoryId || previous.expenseCategoryId,
    categoryName: category?.categoryName || previous.categoryName || '',
    categoryCode: category?.categoryCode || previous.categoryCode || '',
    expenseDate: payload.expenseDate || previous.expenseDate,
    expenseDescription: String(payload.expenseDescription ?? previous.expenseDescription ?? '').trim(),
    vendorPayeeName: payload.vendorPayeeName ?? previous.vendorPayeeName ?? '',
    expenseAmount: roundMoney(payload.expenseAmount ?? previous.expenseAmount ?? 0),
    paymentMethod: payload.paymentMethod || previous.paymentMethod || 'cash',
    paymentMethodLabel: PAYMENT_METHOD_OPTIONS.find((item) => item.value === (payload.paymentMethod || previous.paymentMethod))?.label || '',
    paidFromAccountId: accountId,
    paidFromAccountName: previous.paidFromAccountName || '',
    referenceNumber: payload.referenceNumber ?? previous.referenceNumber ?? '',
    paymentDate: payload.paymentDate ?? previous.paymentDate ?? (status === 'paid' ? (payload.expenseDate || previous.expenseDate) : null),
    expenseStatus: status,
    expenseStatusLabel: EXPENSE_STATUSES.find((item) => item.value === status)?.label || titleLabel(status),
    isApproved: status === 'paid',
    remarks: payload.remarks ?? previous.remarks ?? '',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueExpenseCreate(payload) {
  assertExpensePayload(payload);
  const status = expenseStatusOf(payload);
  const accountId = payload.paidFromAccountId || payload.accountId;
  if (status !== 'pending') await assertAccountFunds(accountId, payload.expenseAmount);
  const categories = await expenseCategoryChoices();
  const category = categories.find((item) => sameParty(item._id, payload.expenseCategoryId));
  const localId = newLocalId();
  const record = buildExpenseRecord({ ...payload, expenseNumber: await peekNextExpenseNumber() }, localId, null, category);
  record.paidFromAccountName = await expenseAccountLabel(accountId);
  const serverPayload = { ...payload, expenseStatus: status };
  delete serverPayload.expenseNumber;
  await db.expenses.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({
    entity: 'expense',
    action: 'create',
    localId,
    payload: serverPayload,
    dependsOn: await accountDependency([], accountId),
  });
  return envelope('Expense saved on this computer', record);
}

export async function queueExpenseUpdate(id, payload) {
  const existing = await findExpense(id);
  if (!existing) throw offlineReject('Expense is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertExpensePayload(merged);
  const status = expenseStatusOf(merged, rowRecord(existing));
  const accountId = merged.paidFromAccountId || merged.accountId;
  const baseline = existing.moneyBaseline || (existing.syncStatus === 'synced' ? moneyBaselineFrom(rowRecord(existing), 'expense') : null);
  const nextAmount = status === 'pending' ? 0 : Number(merged.expenseAmount) || 0;
  const baseAmount = Number(baseline?.expenseAmount) || 0;
  if (sameParty(accountId, baseline?.paidFromAccountId) && nextAmount > baseAmount) {
    await assertAccountFunds(accountId, nextAmount - baseAmount);
  } else if (!sameParty(accountId, baseline?.paidFromAccountId) && nextAmount > 0) {
    await assertAccountFunds(accountId, nextAmount);
  }
  const categories = await expenseCategoryChoices();
  const category = categories.find((item) => sameParty(item._id, merged.expenseCategoryId));
  const record = buildExpenseRecord(merged, existing.localId, existing, category);
  record.paidFromAccountName = await expenseAccountLabel(accountId) || record.paidFromAccountName;
  await db.expenses.put({
    ...existing,
    moneyBaseline: baseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const serverPayload = { ...payload, expenseStatus: status };
  delete serverPayload.expenseNumber;
  const createOp = await pendingCreate('expense', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.expenseNumber;
    createOp.dependsOn = await accountDependency(createOp.dependsOn, accountId);
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({
      entity: 'expense',
      action: 'update',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await accountDependency([], accountId),
    });
  }
  emitSync();
  return envelope('Expense updated on this computer', record);
}

function assertMaintenancePayload(payload) {
  if (!payload.assetId) throw offlineReject('Select an asset.');
  if (!MAINTENANCE_TYPES.includes(payload.maintenanceType)) throw offlineReject('Select a maintenance type.');
  if (!payload.maintenanceDate) throw offlineReject('Select a maintenance date.');
  if (!payload.performedByEmployeeId) throw offlineReject('Select the employee who did the work.');
  if (!(Number(payload.maintenanceCostAmount) >= 0)) throw offlineReject('Enter a maintenance cost.');
  if (Number(payload.maintenanceCostAmount) > 0 && !payload.accountId) throw offlineReject('Select an account.');
  if (payload.nextMaintenanceDate && payload.maintenanceDate && new Date(payload.nextMaintenanceDate) < new Date(payload.maintenanceDate)) {
    throw offlineReject('The next maintenance date cannot be before the maintenance date.');
  }
}

function buildMaintenanceRecord(payload, localId, existing, asset, employee) {
  const previous = existing ? rowRecord(existing) : {};
  const now = new Date().toISOString();
  const assetRecord = asset ? rowRecord(asset) : (typeof previous.assetId === 'object' ? previous.assetId : null);
  return {
    _id: previous._id || localId,
    maintenanceNumber: previous.maintenanceNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    assetId: assetRecord ? {
      _id: assetRecord._id,
      assetCode: assetRecord.assetCode,
      assetName: assetRecord.assetName,
      assetCategory: assetRecord.assetCategory,
      assetStatus: assetRecord.assetStatus,
    } : (payload.assetId || previous.assetId),
    maintenanceType: payload.maintenanceType || previous.maintenanceType,
    maintenanceDate: payload.maintenanceDate || previous.maintenanceDate || now,
    problemDescription: payload.problemDescription ?? previous.problemDescription ?? '',
    workPerformed: payload.workPerformed ?? previous.workPerformed ?? '',
    maintenanceCostAmount: roundMoney(payload.maintenanceCostAmount ?? previous.maintenanceCostAmount ?? 0),
    paymentMethod: payload.paymentMethod || previous.paymentMethod || 'cash',
    accountId: partyId(payload.accountId ?? previous.accountId),
    nextMaintenanceDate: payload.nextMaintenanceDate ?? previous.nextMaintenanceDate ?? null,
    performedByEmployeeId: employee ? {
      _id: rowRecord(employee)._id,
      employeeCode: rowRecord(employee).employeeCode,
      fullName: rowRecord(employee).fullName,
    } : (payload.performedByEmployeeId || previous.performedByEmployeeId),
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueMaintenanceCreate(payload) {
  assertMaintenancePayload(payload);
  const asset = await findAsset(payload.assetId);
  if (!asset && isLocalId(payload.assetId)) throw offlineReject('Select an asset saved on this computer.');
  const assetRecord = asset ? rowRecord(asset) : null;
  if (assetRecord?.assetStatus === 'disposed') throw offlineReject('Asset is disposed.');
  if (Number(payload.maintenanceCostAmount) > 0) await assertAccountFunds(payload.accountId, payload.maintenanceCostAmount);
  const employee = await findEmployee(payload.performedByEmployeeId);
  const localId = newLocalId();
  const record = buildMaintenanceRecord(payload, localId, null, asset, employee);
  const serverPayload = { ...payload };
  delete serverPayload.maintenanceNumber;
  delete serverPayload.maintenanceAssetId;
  await db.maintenanceRecords.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  if (asset && ['corrective', 'emergency'].includes(payload.maintenanceType) && rowRecord(asset).assetStatus === 'in-use') {
    const nextAsset = { ...rowRecord(asset), assetStatus: 'under-maintenance' };
    await db.assets.put({ ...asset, record: nextAsset, updatedAt: new Date().toISOString() });
    const createOp = await pendingCreate('asset', asset.localId);
    if (createOp) {
      createOp.payload = { ...createOp.payload, assetStatus: 'under-maintenance' };
      await db.queue.put(createOp);
    }
  }
  let dependsOn = await accountDependency([], payload.accountId);
  dependsOn = await withEmployeeDependency(dependsOn, payload.performedByEmployeeId);
  if (isLocalId(payload.assetId)) {
    const createOp = await pendingCreate('asset', asset?.localId || payload.assetId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  await enqueue({ entity: 'maintenance', action: 'create', localId, payload: serverPayload, dependsOn });
  return envelope('Maintenance record saved on this computer', record);
}

export async function queueMaintenanceUpdate(id, payload) {
  const existing = await findMaintenance(id);
  if (!existing) throw offlineReject('This maintenance record is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload, assetId: partyId(payload.assetId || rowRecord(existing).assetId), performedByEmployeeId: partyId(payload.performedByEmployeeId || rowRecord(existing).performedByEmployeeId), accountId: partyId(payload.accountId || rowRecord(existing).accountId) };
  assertMaintenancePayload(merged);
  const baseline = existing.moneyBaseline || (existing.syncStatus === 'synced' ? moneyBaselineFrom(rowRecord(existing), 'maintenance') : null);
  const nextAmount = Number(merged.maintenanceCostAmount) || 0;
  const baseAmount = Number(baseline?.maintenanceCostAmount) || 0;
  if (sameParty(merged.accountId, baseline?.accountId) && nextAmount > baseAmount) {
    await assertAccountFunds(merged.accountId, nextAmount - baseAmount);
  } else if (!sameParty(merged.accountId, baseline?.accountId) && nextAmount > 0) {
    await assertAccountFunds(merged.accountId, nextAmount);
  }
  const asset = await findAsset(merged.assetId);
  const employee = await findEmployee(merged.performedByEmployeeId);
  const record = buildMaintenanceRecord(merged, existing.localId, existing, asset, employee);
  await db.maintenanceRecords.put({
    ...existing,
    moneyBaseline: baseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const serverPayload = { ...payload };
  delete serverPayload.maintenanceNumber;
  delete serverPayload.maintenanceAssetId;
  const createOp = await pendingCreate('maintenance', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.maintenanceNumber;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({
      entity: 'maintenance',
      action: 'update',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency(await accountDependency([], merged.accountId), merged.performedByEmployeeId),
    });
  }
  emitSync();
  return envelope('Maintenance record updated on this computer', record);
}

function accountOption(record) {
  return {
    _id: record._id,
    accountCode: record.accountCode,
    accountName: record.accountName,
    accountType: record.accountType,
    isPrimary: Boolean(record.isPrimary),
    currentBalanceAmount: Number(record.currentBalanceAmount) || 0,
    label: `${record.accountCode} – ${record.accountName}`,
  };
}

async function buildAccountRecord(payload, localId, existing) {
  const now = new Date().toISOString();
  const previous = existing ? rowRecord(existing) : {};
  const opening = payload.openingBalanceAmount != null
    ? Number(payload.openingBalanceAmount) || 0
    : Number(previous.openingBalanceAmount) || 0;
  const current = existing && payload.openingBalanceAmount == null
    ? Number(previous.currentBalanceAmount) || 0
    : opening;
  const accountType = payload.accountType || previous.accountType;
  const accountCategory = payload.accountCategory || previous.accountCategory || 'operating';
  const bankName = payload.bankName ?? previous.bankName ?? '';
  const branchName = payload.branchName ?? previous.branchName ?? '';
  const branchDisplay = bankName && branchName ? `${bankName} – ${branchName}` : bankName || branchName || '';
  const parent = payload.parentAccountId
    ? await findAccount(payload.parentAccountId)
    : null;
  const parentRecord = parent ? rowRecord(parent) : {};
  const isActive = payload.isActive != null ? payload.isActive !== false : previous.isActive !== false;
  const needsReview = payload.needsReview != null ? Boolean(payload.needsReview) : Boolean(previous.needsReview);
  const record = {
    _id: previous._id || localId,
    accountCode: previous.accountCode || `OFF-${localId.slice(-6).toUpperCase()}`,
    accountName: payload.accountName ?? previous.accountName,
    accountType,
    accountTypeLabel: ACCOUNT_TYPE_LABELS[accountType] || accountType || '',
    accountCategory,
    accountCategoryLabel: ACCOUNT_CATEGORY_LABELS[accountCategory] || accountCategory,
    parentAccountId: payload.parentAccountId ?? previous.parentAccountId ?? null,
    parentAccountName: parentRecord.accountName || previous.parentAccountName || '',
    parentAccountCode: parentRecord.accountCode || previous.parentAccountCode || '',
    description: payload.description ?? previous.description ?? '',
    bankName,
    branchName,
    branchDisplay,
    accountNumber: payload.accountNumber ?? previous.accountNumber ?? '',
    ibanOrSwift: String(payload.ibanOrSwift ?? previous.ibanOrSwift ?? '').trim().toUpperCase(),
    openingBalanceAmount: roundMoney(opening),
    currentBalanceAmount: roundMoney(current),
    openedAt: payload.openedAt ?? previous.openedAt ?? null,
    allowManualEntries: payload.allowManualEntries != null
      ? payload.allowManualEntries !== false
      : previous.allowManualEntries !== false,
    isPrimary: payload.isPrimary != null ? Boolean(payload.isPrimary) : Boolean(previous.isPrimary),
    needsReview,
    isActive,
    ...accountStatusOf({ isActive, needsReview }),
    syncStatus: 'pending',
    provisional: true,
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
  return record;
}

async function clearOtherPrimaryAccounts(localId) {
  const rows = await allAccounts();
  for (const row of rows) {
    if (row.localId === localId) continue;
    const record = rowRecord(row);
    if (!record.isPrimary) continue;
    await db.accounts.put({
      ...row,
      record: { ...record, isPrimary: false },
      updatedAt: new Date().toISOString(),
    });
  }
}

export async function queueAccountCreate(payload) {
  assertAccountPayload(payload);
  if (payload.parentAccountId && isLocalId(payload.parentAccountId)) {
    const parent = await findAccount(payload.parentAccountId);
    if (!parent) throw offlineReject('Select a parent account saved on this computer.');
  }
  const localId = newLocalId();
  const record = await buildAccountRecord(payload, localId);
  if (record.isPrimary) await clearOtherPrimaryAccounts(localId);
  const serverPayload = { ...payload };
  delete serverPayload.accountCode;
  delete serverPayload.currentBalanceAmount;
  await db.accounts.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  const dependsOn = [];
  if (isLocalId(payload.parentAccountId)) {
    const createOp = await pendingCreate('account', payload.parentAccountId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  await enqueue({ entity: 'account', action: 'create', localId, payload: serverPayload, dependsOn });
  return envelope('Account saved on this computer', record);
}

export async function queueAccountUpdate(id, payload) {
  const existing = await findAccount(id);
  if (!existing) throw offlineReject('Account is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertAccountPayload(merged);
  const record = await buildAccountRecord(merged, existing.localId, existing);
  if (record.isPrimary) await clearOtherPrimaryAccounts(existing.localId);
  await db.accounts.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  const createOp = await pendingCreate('account', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    delete createOp.payload.accountCode;
    delete createOp.payload.currentBalanceAmount;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    const serverPayload = { ...payload };
    delete serverPayload.accountCode;
    delete serverPayload.currentBalanceAmount;
    await enqueue({ entity: 'account', action: 'update', localId: existing.localId, payload: serverPayload });
  }
  emitSync();
  return envelope('Account updated on this computer', record);
}

export async function queueFillingCreate(payload) {
  assertFillingPayload(payload);
  const localId = newLocalId();
  const record = await buildFillingRecord(payload, localId);
  await assertFillingTank(record, localId);
  const serverPayload = { ...payload };
  delete serverPayload.batchNumber;
  await db.fillingBatches.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({
    entity: 'fillingBatch',
    action: 'create',
    localId,
    payload: serverPayload,
    dependsOn: await withEmployeeDependency([], payload.operatorEmployeeId),
  });
  emitSync();
  return envelope('Filling batch saved on this computer', record);
}

export async function queueFillingUpdate(id, payload) {
  const existing = await findFilling(id);
  if (!existing) throw offlineReject('This filling batch is not on this computer yet.');
  assertFillingPayload({ ...rowRecord(existing), ...payload, lines: payload.lines || rowRecord(existing).lines });
  const record = await buildFillingRecord(payload, existing.localId, rowRecord(existing));
  await assertFillingTank(record, existing.localId);
  const stockBaseline = existing.syncStatus === 'synced' && !existing.stockBaseline
    ? rowRecord(existing)
    : existing.stockBaseline || null;
  await db.fillingBatches.put({
    ...existing,
    stockBaseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const createOp = await pendingCreate('fillingBatch', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    delete createOp.payload.batchNumber;
    createOp.dependsOn = await withEmployeeDependency(createOp.dependsOn, payload.operatorEmployeeId);
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    const serverPayload = { ...payload };
    delete serverPayload.batchNumber;
    await enqueue({
      entity: 'fillingBatch',
      action: 'update',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency([], payload.operatorEmployeeId),
    });
  } else {
    const serverPayload = { ...payload };
    delete serverPayload.batchNumber;
    await enqueue({
      entity: 'fillingBatch',
      action: 'create',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency([], payload.operatorEmployeeId),
    });
  }
  emitSync();
  return envelope('Filling batch updated on this computer', record);
}

function receiptGasKg(record) {
  if (!record || record.receiptStatus === 'pending') return 0;
  if (record.netQuantityKg != null && record.netQuantityKg !== '') return Number(record.netQuantityKg) || 0;
  const billed = Number(record.receivedQuantityKg) || 0;
  const leak = Number(record.leakQuantityKg) || 0;
  return roundMoney(Math.max(0, billed - leak));
}

async function pendingReceiptKg() {
  let kg = 0;
  for (const row of await allLpgReceipts()) {
    const current = receiptGasKg(rowRecord(row));
    const baseline = row.syncStatus === 'synced' ? current : receiptGasKg(row.stockBaseline);
    kg += current - baseline;
  }
  return roundMoney(kg);
}

async function pendingLeakKg(ignoreLocalId) {
  let kg = 0;
  for (const row of await allGasLeaks()) {
    if (ignoreLocalId && row.localId === ignoreLocalId) continue;
    const current = Number(rowRecord(row).leakQuantityKg) || 0;
    const baseline = row.syncStatus === 'synced'
      ? current
      : Number(row.stockBaseline?.leakQuantityKg) || 0;
    kg += current - baseline;
  }
  return roundMoney(kg);
}

async function pendingReserveKg(ignoreLocalId) {
  let kg = 0;
  for (const row of await allGasReserves()) {
    if (ignoreLocalId && row.localId === ignoreLocalId) continue;
    const current = Number(rowRecord(row).reserveQuantityKg) || 0;
    const baseline = row.syncStatus === 'synced'
      ? current
      : Number(row.stockBaseline?.reserveQuantityKg) || 0;
    kg += current - baseline;
  }
  return roundMoney(kg);
}

async function pendingTankDrawKg() {
  const { kg } = await pendingFillEffect();
  return roundMoney(kg - await pendingReceiptKg() + await pendingLeakKg() - await pendingReserveKg());
}

async function tankSnapshot() {
  const snaps = await db.snapshots.toArray();
  for (const path of ['/filling-batches/form-options', '/lpg-receipts/form-options']) {
    const tank = snaps.find((snap) => snap.path === path)?.envelope?.data?.tank;
    if (tank?.capacityKg != null) return tank;
  }
  const dashboard = snaps.find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data;
  if (dashboard?.capacityKg != null) return dashboard;
  return null;
}

async function employeeNameFor(employeeId) {
  if (!employeeId) return '';
  const saved = await findEmployee(employeeId);
  if (saved && rowRecord(saved).fullName) return rowRecord(saved).fullName;
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    if (snap.path !== '/employees') continue;
    const match = (snap.envelope?.data?.items || []).find((item) => sameParty(item._id, employeeId));
    if (match?.fullName) return match.fullName;
  }
  return '';
}

function assertReceiptPayload(payload) {
  if (!payload.supplierId) throw offlineReject('Supplier is required.');
  if (!(Number(payload.receivedQuantityKg) > 0)) throw offlineReject('Received quantity must be greater than 0.');
  const leak = payload.leakQuantityKg === '' || payload.leakQuantityKg == null ? 0 : Number(payload.leakQuantityKg);
  if (!Number.isFinite(leak) || leak < 0) throw offlineReject('Leak quantity cannot be negative.');
  if (leak >= Number(payload.receivedQuantityKg)) {
    throw offlineReject('Leak quantity must be less than the supplier quantity.');
  }
  if (String(payload.truckRegistrationNumber || '').trim().length < 3) {
    throw offlineReject('Truck registration must contain at least 3 characters.');
  }
  if (String(payload.supplierInvoiceNumber || '').trim().length < 2) {
    throw offlineReject('Supplier invoice must contain at least 2 characters.');
  }
  if (!payload.receivedByEmployeeId) throw offlineReject('Select the employee who received this shipment.');
}

async function assertReceiptTank(record, ignoreLocalId) {
  if (record.receiptStatus === 'pending') return;
  const current = await plantTankQuantity();
  const tank = await tankSnapshot();
  const capacity = tank?.capacityKg;
  if (current == null || capacity == null) return;
  const reservedFill = (await allFillingBatches()).reduce((sum, row) => {
    if (row.syncStatus === 'synced') return sum;
    const saved = rowRecord(row);
    if (saved.batchStatus === 'pending') return sum;
    return sum + (Number(saved.actualLpgUsedKg) || 0);
  }, 0);
  const reservedReceipt = (await allLpgReceipts()).reduce((sum, row) => {
    if (row.localId === ignoreLocalId || row.syncStatus === 'synced') return sum;
    return sum + receiptGasKg(rowRecord(row));
  }, 0);
  const next = current - reservedFill + reservedReceipt - await pendingLeakKg() + await pendingReserveKg() + receiptGasKg(record);
  if (next > Number(capacity) + 0.001) {
    throw offlineReject('The storage tank does not have room for this delivery.');
  }
}

async function buildReceiptRecord(payload, localId, previous = {}) {
  const supplier = await findSupplier(payload.supplierId || previous.supplierId);
  const supplierRecord = supplier ? rowRecord(supplier) : {};
  const qty = Number(payload.receivedQuantityKg ?? previous.receivedQuantityKg) || 0;
  const leak = payload.leakQuantityKg != null && payload.leakQuantityKg !== ''
    ? Number(payload.leakQuantityKg) || 0
    : Number(previous.leakQuantityKg) || 0;
  const net = roundMoney(Math.max(0, qty - leak));
  const rate = Number(payload.purchaseRatePerKg ?? previous.purchaseRatePerKg) || 0;
  const total = roundMoney(qty * rate);
  const status = payload.saveAsDraft ? 'pending' : (payload.receiptStatus || previous.receiptStatus || 'confirmed');
  const paid = Number(payload.amountPaid ?? previous.paidAmount) || 0;
  const now = new Date().toISOString();
  const employeeId = payload.receivedByEmployeeId || previous.receivedByEmployeeId || null;
  const employeeName = previous.receivedByEmployeeName || await employeeNameFor(employeeId);
  const supplierName = supplierRecord.supplierName || previous.supplierName || await lookupSupplierName(payload.supplierId || previous.supplierId);
  const tank = await tankSnapshot();
  const tankId = payload.storageTankId || previous.storageTankId || tank?._id || null;
  const tankMatches = !tankId || !tank?._id || sameParty(tank._id, tankId) || sameParty(tank.storageTankId, tankId);
  const label = status === 'pending' ? 'Pending' : 'Confirmed';
  return {
    _id: previous._id || localId,
    receiptNumber: previous.receiptNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    supplierId: payload.supplierId || previous.supplierId,
    supplierName,
    supplierCode: supplierRecord.supplierCode || previous.supplierCode || '',
    receivedAt: payload.receivedAt || previous.receivedAt || now,
    truckRegistrationNumber: payload.truckRegistrationNumber ?? previous.truckRegistrationNumber ?? '',
    receivedQuantityKg: qty,
    leakQuantityKg: roundMoney(Math.max(0, leak)),
    netQuantityKg: net,
    purchaseRatePerKg: rate,
    totalPurchaseAmount: total,
    paidAmount: roundMoney(paid),
    outstandingAmount: roundMoney(Math.max(0, total - paid)),
    paymentStatus: paid <= 0 ? 'unpaid' : (paid + 0.001 >= total ? 'paid' : 'partial'),
    receiptStatus: status,
    receiptStatusLabel: label,
    status: label,
    supplierInvoiceNumber: payload.supplierInvoiceNumber ?? previous.supplierInvoiceNumber ?? '',
    receivedByEmployeeId: employeeId,
    receivedByEmployeeName: employeeName,
    storageTankId: tankId,
    tankCode: previous.tankCode || (tankMatches ? tank?.tankCode : '') || '',
    tankName: previous.tankName || (tankMatches ? tank?.tankName : '') || '',
    remarks: payload.remarks ?? previous.remarks ?? '',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueReceiptCreate(payload) {
  assertReceiptPayload(payload);
  const localId = newLocalId();
  const record = await buildReceiptRecord(payload, localId);
  await assertReceiptTank(record, localId);
  const serverPayload = { ...payload };
  delete serverPayload.receiptNumber;
  const dependsOn = await withEmployeeDependency([], payload.receivedByEmployeeId);
  if (isLocalId(payload.supplierId)) {
    const supplier = await findSupplier(payload.supplierId);
    if (!supplier) throw offlineReject('Select a supplier saved on this computer.');
    const createOp = await pendingCreate('supplier', payload.supplierId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  await db.lpgReceipts.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'lpgReceipt', action: 'create', localId, payload: serverPayload, dependsOn });
  return envelope('LPG receipt saved on this computer', record);
}

export async function queueReceiptUpdate(id, payload) {
  const existing = await findReceipt(id);
  if (!existing) throw offlineReject('This LPG receipt is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertReceiptPayload(merged);
  const record = await buildReceiptRecord(payload, existing.localId, rowRecord(existing));
  await assertReceiptTank(record, existing.localId);
  const stockBaseline = existing.syncStatus === 'synced' && !existing.stockBaseline
    ? rowRecord(existing)
    : existing.stockBaseline || null;
  await db.lpgReceipts.put({
    ...existing,
    stockBaseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const serverPayload = { ...payload };
  delete serverPayload.receiptNumber;
  const createOp = await pendingCreate('lpgReceipt', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...serverPayload };
    delete createOp.payload.receiptNumber;
    createOp.dependsOn = await withEmployeeDependency(createOp.dependsOn, payload.receivedByEmployeeId);
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({
      entity: 'lpgReceipt',
      action: 'update',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency([], payload.receivedByEmployeeId),
    });
  } else {
    await enqueue({
      entity: 'lpgReceipt',
      action: 'create',
      localId: existing.localId,
      payload: serverPayload,
      dependsOn: await withEmployeeDependency([], payload.receivedByEmployeeId),
    });
  }
  emitSync();
  return envelope('LPG receipt updated on this computer', record);
}

function assertGasLeakPayload(payload) {
  const kg = Number(payload.leakQuantityKg);
  if (!(kg > 0)) throw offlineReject('Leak quantity must be greater than 0.');
  const date = new Date(payload.leakedAt || Date.now());
  if (Number.isNaN(date.getTime())) throw offlineReject('Leak date is not valid.');
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  if (date > end) throw offlineReject('Leak date cannot be in the future.');
}

async function assertGasLeakTank(kg, ignoreLocalId) {
  const current = await plantTankQuantity();
  if (current == null) return;
  const reserved = (await allFillingBatches()).reduce((sum, row) => {
    if (row.syncStatus === 'synced') return sum;
    const saved = rowRecord(row);
    if (saved.batchStatus === 'pending') return sum;
    return sum + (Number(saved.actualLpgUsedKg) || 0);
  }, 0);
  const available = roundMoney(current - reserved + await pendingReceiptKg() - await pendingLeakKg(ignoreLocalId) + await pendingReserveKg());
  if (kg > available + 0.001) throw offlineReject('Leak quantity is greater than the gas still in the tank.');
}

async function buildGasLeakRecord(payload, localId, previous = {}) {
  const tank = await tankSnapshot();
  const now = new Date().toISOString();
  return {
    _id: previous._id || localId,
    leakNumber: previous.leakNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    leakQuantityKg: roundMoney(Number(payload.leakQuantityKg ?? previous.leakQuantityKg) || 0),
    leakedAt: payload.leakedAt || previous.leakedAt || now,
    remarks: payload.remarks ?? previous.remarks ?? '',
    storageTankId: payload.storageTankId || previous.storageTankId || tank?._id || null,
    tankName: previous.tankName || tank?.tankName || '',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueGasLeakCreate(payload) {
  assertGasLeakPayload(payload);
  const localId = newLocalId();
  const record = await buildGasLeakRecord(payload, localId);
  await assertGasLeakTank(record.leakQuantityKg, localId);
  await db.gasLeaks.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'gasLeak', action: 'create', localId, payload });
  emitSync();
  return envelope('Gas leak saved on this computer', record);
}

export async function queueGasLeakUpdate(id, payload) {
  const existing = await findGasLeak(id);
  if (!existing) throw offlineReject('This gas leak is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertGasLeakPayload(merged);
  const record = await buildGasLeakRecord(payload, existing.localId, rowRecord(existing));
  await assertGasLeakTank(record.leakQuantityKg, existing.localId);
  const stockBaseline = existing.syncStatus === 'synced' && !existing.stockBaseline
    ? rowRecord(existing)
    : existing.stockBaseline || null;
  await db.gasLeaks.put({
    ...existing,
    stockBaseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const createOp = await pendingCreate('gasLeak', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({ entity: 'gasLeak', action: 'update', localId: existing.localId, payload });
  } else {
    await enqueue({ entity: 'gasLeak', action: 'create', localId: existing.localId, payload });
  }
  emitSync();
  return envelope('Gas leak updated on this computer', record);
}

function assertGasReservePayload(payload) {
  const kg = Number(payload.reserveQuantityKg);
  if (!(kg > 0)) throw offlineReject('Reserve quantity must be greater than 0.');
  const date = new Date(payload.reservedAt || Date.now());
  if (Number.isNaN(date.getTime())) throw offlineReject('Reserve date is not valid.');
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  if (date > end) throw offlineReject('Reserve date cannot be in the future.');
}

async function assertGasReserveTank(kg, ignoreLocalId) {
  const current = await plantTankQuantity();
  const tank = await tankSnapshot();
  const capacity = tank?.capacityKg;
  if (current == null || capacity == null) return;
  const reserved = (await allFillingBatches()).reduce((sum, row) => {
    if (row.syncStatus === 'synced') return sum;
    const saved = rowRecord(row);
    if (saved.batchStatus === 'pending') return sum;
    return sum + (Number(saved.actualLpgUsedKg) || 0);
  }, 0);
  const next = roundMoney(current - reserved + await pendingReceiptKg() - await pendingLeakKg() + await pendingReserveKg(ignoreLocalId) + kg);
  if (next > Number(capacity) + 0.001) throw offlineReject('The storage tank does not have room for this reserve gas.');
}

async function buildGasReserveRecord(payload, localId, previous = {}) {
  const tank = await tankSnapshot();
  const now = new Date().toISOString();
  return {
    _id: previous._id || localId,
    reserveNumber: previous.reserveNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    reserveQuantityKg: roundMoney(Number(payload.reserveQuantityKg ?? previous.reserveQuantityKg) || 0),
    reservedAt: payload.reservedAt || previous.reservedAt || now,
    remarks: payload.remarks ?? previous.remarks ?? '',
    costPerKg: Number(previous.costPerKg) || 0,
    valueAmount: Number(previous.valueAmount) || 0,
    storageTankId: payload.storageTankId || previous.storageTankId || tank?._id || null,
    tankName: previous.tankName || tank?.tankName || '',
    provisional: true,
    syncStatus: 'pending',
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

export async function queueGasReserveCreate(payload) {
  assertGasReservePayload(payload);
  const localId = newLocalId();
  const record = await buildGasReserveRecord(payload, localId);
  await assertGasReserveTank(record.reserveQuantityKg, localId);
  await db.gasReserves.put({
    localId,
    serverId: '',
    syncStatus: 'pending',
    origin: 'local',
    record,
    updatedAt: record.updatedAt,
  });
  await enqueue({ entity: 'gasReserve', action: 'create', localId, payload });
  emitSync();
  return envelope('Reserve gas saved on this computer', record);
}

export async function queueGasReserveUpdate(id, payload) {
  const existing = await findGasReserve(id);
  if (!existing) throw offlineReject('This reserve gas is not on this computer yet.');
  const merged = { ...rowRecord(existing), ...payload };
  assertGasReservePayload(merged);
  const record = await buildGasReserveRecord(payload, existing.localId, rowRecord(existing));
  await assertGasReserveTank(record.reserveQuantityKg, existing.localId);
  const stockBaseline = existing.syncStatus === 'synced' && !existing.stockBaseline
    ? rowRecord(existing)
    : existing.stockBaseline || null;
  await db.gasReserves.put({
    ...existing,
    stockBaseline,
    syncStatus: 'pending',
    record,
    updatedAt: record.updatedAt,
  });
  const createOp = await pendingCreate('gasReserve', existing.localId);
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
  } else if (existing.serverId) {
    await enqueue({ entity: 'gasReserve', action: 'update', localId: existing.localId, payload });
  } else {
    await enqueue({ entity: 'gasReserve', action: 'create', localId: existing.localId, payload });
  }
  emitSync();
  return envelope('Reserve gas updated on this computer', record);
}

async function receiptsForStoredSale(saleRow) {
  const ids = new Set(saleIdentityKeys(saleRow).map(String));
  const payments = await allPayments();
  const lines = [];
  for (const row of payments) {
    const payment = rowRecord(row);
    if (payment.paymentType === 'refund' || payment.paymentType === 'pay') continue;
    const allocated = (payment.allocations || []).some((line) => ids.has(String(partyId(line.saleId) || '')));
    const linked = (row.origin === 'sale-receipt' && (row.saleLocalId === saleRow.localId || ids.has(String(row.saleServerId || ''))))
      || ids.has(String(partyId(payment.saleId) || ''))
      || allocated;
    if (!linked) continue;
    const method = payment.paymentMethod || '';
    lines.push({
      _id: payment._id || row.localId,
      paymentNumber: payment.paymentNumber || '',
      accountId: payment.accountId || null,
      accountName: payment.accountName || '',
      paymentMethod: method,
      paymentMethodLabel: payment.paymentMethodLabel || paymentMethodLabel(method),
      amount: roundMoney(payment.paymentAmount),
      referenceNumber: payment.referenceNumber || '',
    });
  }
  return lines;
}

function collectSaleReceiptLines(payload) {
  const lines = Array.isArray(payload?.payments) ? payload.payments : null;
  if (lines) {
    return lines
      .map((line) => ({
        accountId: line?.accountId || '',
        paymentMethod: line?.paymentMethod || 'cash',
        amount: roundMoney(line?.amount ?? line?.paymentAmount ?? 0),
        referenceNumber: line?.referenceNumber || '',
      }))
      .filter((line) => line.amount > 0);
  }
  if (Number(payload?.amountPaid) > 0) {
    return [{
      accountId: payload.accountId || '',
      paymentMethod: payload.paymentMethod || 'cash',
      amount: roundMoney(payload.amountPaid),
      referenceNumber: payload.referenceNumber || '',
    }];
  }
  return [];
}

export async function queueSaleCreate(payload) {
  const receiptLines = collectSaleReceiptLines(payload);
  if (Array.isArray(payload.payments)) {
    payload.amountPaid = roundMoney(receiptLines.reduce((sum, line) => sum + line.amount, 0));
    payload.payments = receiptLines;
    if (receiptLines.length) {
      const methods = [...new Set(receiptLines.map((line) => line.paymentMethod).filter(Boolean))];
      payload.accountId = receiptLines[0].accountId;
      payload.paymentMethod = methods.length === 1 ? methods[0] : receiptLines[0].paymentMethod;
      payload.referenceNumber = receiptLines.length === 1
        ? receiptLines[0].referenceNumber
        : (receiptLines.find((line) => line.referenceNumber)?.referenceNumber || '');
    }
  }
  const customer = await findCustomer(payload.customerId);
  if (!customer && isLocalId(payload.customerId)) {
    throw offlineReject('Select a customer saved on this computer.');
  }
  const localId = newLocalId();
  const record = await buildSaleRecord(payload, localId);
  const serverPayload = { ...payload };
  delete serverPayload.invoiceNumber;
  delete serverPayload.saleNumber;
  await db.sales.put({
    localId,
    serverId: '',
    syncStatus: record.saleStatus === 'draft' ? 'pending' : 'pending',
    customerLocalId: String(payload.customerId),
    origin: 'local',
    record,
    payload: serverPayload,
    updatedAt: record.updatedAt,
  });
  const dependsOn = [];
  if (isLocalId(payload.customerId)) {
    const createOp = await pendingCreate('customer', payload.customerId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  const seenAccounts = new Set();
  for (const line of receiptLines) {
    if (!isLocalId(line.accountId) || seenAccounts.has(String(line.accountId))) continue;
    seenAccounts.add(String(line.accountId));
    const account = await findAccount(line.accountId);
    if (!account) throw offlineReject('Select an account saved on this computer.');
    const createOp = await pendingCreate('account', line.accountId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  await enqueue({ entity: 'sale', action: 'create', localId, payload: serverPayload, dependsOn });
  const postedReceipts = payload.saveAsDraft ? [] : receiptLines;
  if (postedReceipts.length) {
    const now = new Date().toISOString();
    const maps = await catalogMaps();
    const receiptViews = [];
    for (const line of postedReceipts) {
      const paymentId = newLocalId();
      const account = maps.accounts.get(String(line.accountId || ''));
      const accountName = account ? `${account.accountCode || ''} – ${account.accountName}` : '';
      const method = line.paymentMethod || 'cash';
      receiptViews.push({
        _id: paymentId,
        paymentNumber: `OFF-${paymentId.slice(-6).toUpperCase()}`,
        accountId: line.accountId,
        accountName,
        paymentMethod: method,
        paymentMethodLabel: paymentMethodLabel(method),
        amount: line.amount,
        referenceNumber: line.referenceNumber || '',
      });
      const payment = {
        _id: paymentId,
        paymentNumber: `OFF-${paymentId.slice(-6).toUpperCase()}`,
        receiptNumber: `OFF-${paymentId.slice(-6).toUpperCase()}`,
        paymentDate: payload.invoiceDate || now,
        paymentType: 'receive',
        paymentTypeLabel: 'Customer Receipt',
        direction: 'receive',
        directionLabel: directionLabelFor('receive'),
        customerId: payload.customerId,
        partyName: record.customerName,
        partyCode: record.customerCode,
        accountId: line.accountId,
        accountName,
        paymentAmount: line.amount,
        paymentMethod: method,
        paymentMethodLabel: paymentMethodLabel(method),
        paymentStatus: 'recorded',
        paymentStatusLabel: 'Recorded',
        referenceNumber: line.referenceNumber || '',
        remarks: 'Received with invoice',
        allocations: [{
          saleId: localId,
          amountApplied: line.amount,
          invoiceNumber: record.invoiceNumber,
        }],
        appliedToInvoice: record.invoiceNumber,
        appliedToInvoices: [record.invoiceNumber],
        provisional: true,
        createdAt: now,
        updatedAt: now,
      };
      await db.payments.put({
        localId: paymentId,
        serverId: '',
        syncStatus: 'pending',
        customerLocalId: String(payload.customerId),
        origin: 'sale-receipt',
        saleLocalId: localId,
        record: payment,
        updatedAt: now,
      });
    }
    const methods = [...new Set(receiptViews.map((line) => line.paymentMethod).filter(Boolean))];
    record.receipts = receiptViews;
    record.accountId = receiptViews[0].accountId;
    record.accountName = receiptViews.length === 1
      ? receiptViews[0].accountName
      : receiptViews.map((line) => line.accountName).filter(Boolean).join(', ');
    record.paymentMethod = methods.length === 1 ? methods[0] : receiptViews[0].paymentMethod;
    record.paymentMethodLabel = methods.length > 1 ? 'Split' : paymentMethodLabel(record.paymentMethod);
    record.referenceNumber = receiptViews.length === 1
      ? receiptViews[0].referenceNumber
      : (record.referenceNumber || '');
    await db.sales.put({
      localId,
      serverId: '',
      syncStatus: 'pending',
      customerLocalId: String(payload.customerId),
      origin: 'local',
      record,
      payload: serverPayload,
      updatedAt: record.updatedAt,
    });
  }
  return envelope('Sale saved on this computer', record);
}

export async function queueSaleUpdate(id, payload) {
  const existing = await findSale(id);
  if (!existing) throw offlineReject('Sale is not on this computer yet.');
  const createOp = await pendingCreate('sale', existing.localId);
  if (createOp) {
    const nextPayload = { ...createOp.payload, ...payload };
    const record = await buildSaleRecord(nextPayload, existing.localId);
    await db.sales.put({ ...existing, record, payload: nextPayload, syncStatus: 'pending', updatedAt: record.updatedAt });
    createOp.payload = nextPayload;
    createOp.status = 'pending';
    createOp.updatedAt = new Date().toISOString();
    await db.queue.put(createOp);
    emitSync();
    return envelope('Sale updated on this computer', record);
  }
  if (!existing.serverId) throw offlineReject('This sale is still waiting to sync.');
  const record = { ...rowRecord(existing), ...payload, provisional: true, updatedAt: new Date().toISOString() };
  await db.sales.put({ ...existing, syncStatus: 'pending', record, updatedAt: record.updatedAt });
  await enqueue({ entity: 'sale', action: 'update', localId: existing.localId, payload });
  return envelope('Sale updated on this computer', record);
}

function splitAllocationsAcrossLines(allocations, lines) {
  const pool = (allocations || []).map((line) => ({
    ...line,
    amountApplied: roundMoney(line.amountApplied),
  }));
  return lines.map((line) => {
    let budget = line.amount;
    const slice = [];
    while (budget > 0.009 && pool.length) {
      const next = pool[0];
      const take = roundMoney(Math.min(budget, Number(next.amountApplied) || 0));
      if (take <= 0) {
        pool.shift();
        continue;
      }
      slice.push({ ...next, amountApplied: take });
      next.amountApplied = roundMoney(next.amountApplied - take);
      budget = roundMoney(budget - take);
      if (next.amountApplied <= 0.009) pool.shift();
    }
    return slice;
  });
}

export async function queuePaymentCreate(payload) {
  const sourceLines = Array.isArray(payload.payments) && payload.payments.length
    ? payload.payments
      .map((line) => ({
        accountId: line.accountId,
        paymentMethod: line.paymentMethod || 'cash',
        amount: roundMoney(line.amount ?? line.paymentAmount ?? 0),
        referenceNumber: line.referenceNumber || '',
      }))
      .filter((line) => line.amount > 0)
    : [{
      accountId: payload.accountId,
      paymentMethod: payload.paymentMethod || 'cash',
      amount: roundMoney(payload.paymentAmount),
      referenceNumber: payload.referenceNumber || '',
    }];
  if (Array.isArray(payload.payments)) {
    payload.payments = sourceLines;
    payload.paymentAmount = roundMoney(sourceLines.reduce((sum, line) => sum + line.amount, 0));
    if (sourceLines[0]) {
      payload.accountId = sourceLines[0].accountId;
      payload.paymentMethod = sourceLines[0].paymentMethod;
    }
  }
  const allocationSlices = splitAllocationsAcrossLines(payload.allocations, sourceLines);
  for (const line of payload.allocations || []) {
    if (line.saleId && isLocalId(line.saleId)) {
      const sale = await findSale(line.saleId);
      if (!sale) throw offlineReject('That invoice is not on this computer.');
    }
  }
  const dependsOn = [];
  if (isLocalId(payload.customerId)) {
    const createOp = await pendingCreate('customer', payload.customerId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  if (isLocalId(payload.supplierId)) {
    const supplier = await findSupplier(payload.supplierId);
    if (!supplier) throw offlineReject('Select a supplier saved on this computer.');
    const createOp = await pendingCreate('supplier', payload.supplierId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  const seenAccounts = new Set();
  for (const line of sourceLines) {
    if (!isLocalId(line.accountId) || seenAccounts.has(String(line.accountId))) continue;
    seenAccounts.add(String(line.accountId));
    const account = await findAccount(line.accountId);
    if (!account) throw offlineReject('Select an account saved on this computer.');
    const createOp = await pendingCreate('account', line.accountId);
    if (createOp) dependsOn.push(createOp.operationId);
  }
  for (const line of payload.allocations || []) {
    if (isLocalId(line.saleId)) {
      const createOp = await pendingCreate('sale', line.saleId);
      if (createOp) dependsOn.push(createOp.operationId);
    }
    if (isLocalId(line.lpgReceiptId)) {
      const receipt = await findReceipt(line.lpgReceiptId);
      if (!receipt) throw offlineReject('That LPG receipt is not on this computer.');
      const createOp = await pendingCreate('lpgReceipt', line.lpgReceiptId);
      if (createOp) dependsOn.push(createOp.operationId);
    }
  }
  let primaryId = '';
  let primaryRecord = null;
  for (let index = 0; index < sourceLines.length; index += 1) {
    const line = sourceLines[index];
    const lineId = newLocalId();
    const lineRecord = await buildPaymentRecord({
      ...payload,
      accountId: line.accountId,
      paymentMethod: line.paymentMethod,
      paymentAmount: line.amount,
      referenceNumber: line.referenceNumber || '',
      allocations: allocationSlices[index],
    }, lineId);
    if (!primaryId) {
      primaryId = lineId;
      primaryRecord = lineRecord;
    }
    await db.payments.put({
      localId: lineId,
      serverId: '',
      syncStatus: 'pending',
      customerLocalId: String(payload.customerId || ''),
      origin: index === 0 ? 'local' : 'payment-split',
      splitGroupId: primaryId,
      record: lineRecord,
      updatedAt: lineRecord.updatedAt,
    });
  }
  await enqueue({ entity: 'payment', action: 'create', localId: primaryId, payload, dependsOn });
  return envelope('Payment saved on this computer', primaryRecord);
}

function filterCustomers(rows, params) {
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.isActive === true || params.isActive === 'true') {
      if (record.isActive === false) return false;
    }
    if (params.isActive === false || params.isActive === 'false') {
      if (record.isActive !== false) return false;
    }
    if (!params.search) return true;
    return [record.customerName, record.customerCode, record.phoneNumber, record.emailAddress]
      .some((value) => includesText(value, params.search));
  });
}

function filterSuppliers(rows, params) {
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.isActive === true || params.isActive === 'true') {
      if (record.isActive === false) return false;
    }
    if (params.isActive === false || params.isActive === 'false') {
      if (record.isActive !== false) return false;
    }
    if (!params.search) return true;
    return [
      record.supplierName,
      record.supplierCode,
      record.contactPersonName,
      record.phoneNumber,
      record.emailAddress,
      record.city,
      record.taxRegistrationNumber,
      record.bankName,
    ].some((value) => includesText(value, params.search));
  });
}

function filterAccounts(rows, params) {
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.accountType && params.accountType !== 'all' && record.accountType !== params.accountType) return false;
    if (params.status === 'inactive' && record.isActive !== false) return false;
    if (params.status === 'review' && !record.needsReview) return false;
    if (params.status === 'active' && (record.isActive === false || record.needsReview)) return false;
    if (!params.search) return true;
    return [record.accountCode, record.accountName, record.bankName, record.branchName, record.accountNumber]
      .some((value) => includesText(value, params.search));
  });
}

function accountListSummary(items) {
  return {
    totalAccounts: items.length,
    activeAccounts: items.filter((account) => account.isActive !== false && !account.needsReview).length,
    totalOpeningBalance: roundMoney(items.reduce((sum, account) => sum + (Number(account.openingBalanceAmount) || 0), 0)),
    totalCurrentBalance: roundMoney(items.reduce((sum, account) => sum + (Number(account.currentBalanceAmount) || 0), 0)),
    needsReviewCount: items.filter((account) => account.needsReview).length,
  };
}

function accountFormOptionsData(parentRecords) {
  return {
    nextAccountCode: '',
    accountTypes: Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => ({ value, label })),
    accountCategories: Object.entries(ACCOUNT_CATEGORY_LABELS).map(([value, label]) => ({ value, label })),
    statuses: [
      { value: 'active', label: 'Active' },
      { value: 'review', label: 'Review' },
      { value: 'inactive', label: 'Inactive' },
    ],
    activeStatuses: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
    ],
    parentAccounts: parentRecords.filter((account) => account.isActive !== false).map(accountOption),
  };
}

function fillingLineTotals(line) {
  const count = Number(line.cylinderCount) || 0;
  const weight = Number(line.targetFillWeightKg) || 0;
  const expected = roundMoney(count * weight);
  const hasResidual = line.residualRecoveredKg != null && line.residualRecoveredKg !== '';
  const hasActual = line.actualLpgUsedKg != null && line.actualLpgUsedKg !== '';
  const hasReserve = line.reserveGasKg != null && line.reserveGasKg !== '';
  let residual = hasResidual ? Number(line.residualRecoveredKg) : null;
  let actual = hasActual ? Number(line.actualLpgUsedKg) : null;
  let reserve = hasReserve ? Number(line.reserveGasKg) : null;
  if (actual == null && residual == null && reserve == null) {
    actual = expected;
    residual = 0;
    reserve = 0;
  } else if (actual == null) {
    residual = residual == null ? 0 : residual;
    reserve = reserve == null ? 0 : reserve;
    actual = roundMoney(expected - residual + reserve);
  } else if (residual == null && reserve == null) {
    if (actual > expected) {
      residual = 0;
      reserve = roundMoney(actual - expected);
    } else {
      residual = roundMoney(Math.max(0, expected - actual));
      reserve = 0;
    }
  } else {
    residual = residual == null ? 0 : residual;
    reserve = reserve == null ? roundMoney(Math.max(0, actual + residual - expected)) : reserve;
  }
  if (residual < -0.001) throw offlineReject('Residual recovered cannot be negative.');
  if (reserve < -0.001) throw offlineReject('Reserve gas cannot be negative.');
  if (residual > expected + 0.001) throw offlineReject('Residual recovered cannot exceed expected fill.');
  if (!(actual > 0)) throw offlineReject('Actual LPG used must be greater than 0.');
  const accounted = roundMoney(residual + actual);
  const required = roundMoney(expected + reserve);
  if (Math.abs(accounted - required) > 0.01) {
    throw offlineReject('Residual plus tank usage must equal expected fill plus reserve.');
  }
  return {
    cylinderCount: count,
    targetFillWeightKg: weight,
    expectedFillKg: expected,
    residualRecoveredKg: roundMoney(residual),
    reserveGasKg: roundMoney(reserve),
    actualLpgUsedKg: roundMoney(actual),
  };
}

function calendarDay(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const local = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const utc = date.toISOString().slice(0, 10);
  return { local, utc };
}

function matchesFillingDay(value, day) {
  if (!day) return true;
  const wanted = String(day).slice(0, 10);
  const parts = calendarDay(value);
  return parts.local === wanted || parts.utc === wanted;
}

function filterFillingBatches(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.batchStatus && params.batchStatus !== 'all' && record.batchStatus !== params.batchStatus) return false;
    if (params.storageTankId && !sameParty(record.storageTankId, params.storageTankId) && !sameParty(record.tank?._id, params.storageTankId)) return false;
    const day = params.date || (params.startDate && params.startDate === params.endDate ? params.startDate : '');
    if (day && !matchesFillingDay(record.fillingDate, day)) return false;
    if (params.startDate && params.startDate !== params.endDate) {
      const start = new Date(params.startDate);
      if (!Number.isNaN(start.getTime()) && new Date(record.fillingDate) < start) return false;
    }
    if (params.endDate && params.startDate !== params.endDate) {
      const end = new Date(params.endDate);
      end.setDate(end.getDate() + 1);
      if (!Number.isNaN(end.getTime()) && new Date(record.fillingDate) >= end) return false;
    }
    if (!search) return true;
    return [record.batchNumber, record.sourceTankName, record.tank?.tankName, record.tank?.tankCode, record.cylinderTypeName, record.operatorName, record.remarks]
      .some((value) => includesText(value, search));
  });
}

function sortFillingRecords(records) {
  return [...records].sort((left, right) => {
    const leftOffline = left?.provisional === true || left?.syncStatus === 'pending' || left?.syncStatus === 'failed' || String(left?.batchNumber || '').startsWith('OFF-') || String(left?._id || '').startsWith('local_');
    const rightOffline = right?.provisional === true || right?.syncStatus === 'pending' || right?.syncStatus === 'failed' || String(right?.batchNumber || '').startsWith('OFF-') || String(right?._id || '').startsWith('local_');
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    return new Date(right.fillingDate || right.createdAt || 0).getTime() - new Date(left.fillingDate || left.createdAt || 0).getTime();
  });
}

function cachedFillingSummary(snaps) {
  const matches = snaps.filter((snap) => {
    if (snap.path !== '/filling-batches' || !snap.envelope?.data?.summary) return false;
    const key = String(snap.key || '');
    return !/"search"/.test(key) && !/"batchStatus"/.test(key) && !/"date"/.test(key) && !/"startDate"/.test(key);
  });
  matches.sort((left, right) => (right.envelope.data.pagination?.total || 0) - (left.envelope.data.pagination?.total || 0));
  return matches[0]?.envelope?.data?.summary || null;
}

function fillingListSummary(records) {
  const completed = records.filter((batch) => batch.batchStatus !== 'pending');
  return {
    totalBatches: records.length,
    totalQuantityKg: roundMoney(completed.reduce((sum, batch) => sum + (Number(batch.actualLpgUsedKg) || 0), 0)),
    totalResidualRecoveredKg: roundMoney(completed.reduce((sum, batch) => sum + (Number(batch.residualRecoveredKg) || 0), 0)),
    totalReserveGasKg: roundMoney(completed.reduce((sum, batch) => sum + (Number(batch.reserveGasKg) || 0), 0)),
    completed: completed.length,
    pending: records.filter((batch) => batch.batchStatus === 'pending').length,
  };
}

const FILLING_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
];

const RECEIPT_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
];

function filterAssets(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.assetCategory && record.assetCategory !== params.assetCategory) return false;
    if (params.assetStatus && record.assetStatus !== params.assetStatus) return false;
    if (params.assignedEmployeeId && !sameParty(partyId(record.assignedEmployeeId), params.assignedEmployeeId)) return false;
    if (!search) return true;
    return [record.assetCode, record.assetName, record.serialNumber, record.locationName, record.manufacturerName]
      .join(' ').toLowerCase().includes(search);
  });
}

function assetListSummary(records) {
  const purchase = roundMoney(records.reduce((sum, asset) => sum + (Number(asset.purchaseCostAmount) || 0), 0));
  const book = roundMoney(records.reduce((sum, asset) => sum + (Number(asset.currentBookValueAmount) || 0), 0));
  return { totalAssetValue: purchase, totalDepreciation: roundMoney(purchase - book), netBookValue: book };
}

function expenseDateInRange(value, params) {
  const startRaw = params.startDate || params.fromDate || params.dateFrom;
  const endRaw = params.endDate || params.toDate || params.dateTo;
  const current = new Date(value || 0);
  if (startRaw) {
    const start = new Date(startRaw);
    if (!Number.isNaN(start.getTime()) && current < start) return false;
  }
  if (endRaw) {
    const end = new Date(endRaw);
    if (!Number.isNaN(end.getTime())) {
      if (end.getHours() === 0 && end.getMinutes() === 0 && end.getSeconds() === 0 && end.getMilliseconds() === 0) {
        end.setHours(23, 59, 59, 999);
      }
      if (current > end) return false;
    }
  }
  return true;
}

function filterExpenses(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  const status = params.expenseStatus || params.status || '';
  const method = params.paymentMethod || '';
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.expenseCategoryId && !sameParty(record.expenseCategoryId, params.expenseCategoryId)) return false;
    if (status && record.expenseStatus !== status) return false;
    if (method && record.paymentMethod !== method) return false;
    if (!expenseDateInRange(record.expenseDate, params)) return false;
    if (!search) return true;
    return [record.expenseNumber, record.expenseDescription, record.vendorPayeeName, record.referenceNumber, record.remarks, record.categoryName]
      .join(' ').toLowerCase().includes(search);
  });
}

function expenseListSummary(records) {
  const cards = new Map();
  let totalAmount = 0;
  let paidAmount = 0;
  let paidCount = 0;
  let pendingAmount = 0;
  let pendingCount = 0;
  for (const item of records) {
    const amount = Number(item.expenseAmount) || 0;
    totalAmount += amount;
    if (item.expenseStatus === 'pending') {
      pendingAmount += amount;
      pendingCount += 1;
    } else if (item.expenseStatus === 'paid') {
      paidAmount += amount;
      paidCount += 1;
    }
    const key = String(item.expenseCategoryId || item.categoryName || 'other');
    const card = cards.get(key) || { expenseCategoryId: item.expenseCategoryId, categoryName: item.categoryName || 'Other', categoryCode: item.categoryCode || '', amount: 0, count: 0 };
    card.amount = roundMoney(card.amount + amount);
    card.count += 1;
    cards.set(key, card);
  }
  const roundedTotal = roundMoney(totalAmount);
  return {
    totalAmount: roundedTotal,
    totalCount: records.length,
    paidAmount: roundMoney(paidAmount),
    paidCount,
    pendingAmount: roundMoney(pendingAmount),
    pendingCount,
    thisMonthTotalAmount: roundedTotal,
    thisMonthCount: records.length,
    categoryCards: [...cards.values()].sort((left, right) => right.amount - left.amount),
  };
}

function buildExpenseMonthTrend(records) {
  const now = new Date();
  const specs = [
    { key: 'third', monthsAgo: 2 },
    { key: 'previous', monthsAgo: 1 },
    { key: 'current', monthsAgo: 0 },
  ];
  const windows = specs.map((spec) => {
    const start = new Date(now.getFullYear(), now.getMonth() - spec.monthsAgo, 1);
    start.setHours(0, 0, 0, 0);
    const daysInMonth = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    return {
      ...spec,
      start,
      limit: spec.monthsAgo === 0 ? now.getDate() : daysInMonth,
      label: start.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }),
    };
  });
  const rangeStart = windows[0].start.getTime();
  const rangeEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const buckets = new Map();
  for (const item of records) {
    const date = new Date(item.expenseDate || 0);
    const time = date.getTime();
    if (Number.isNaN(time) || time < rangeStart || time >= rangeEnd) continue;
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    buckets.set(key, (buckets.get(key) || 0) + (Number(item.expenseAmount) || 0));
  }
  return {
    series: windows.map((window) => {
      const points = [];
      for (let day = 1; day <= window.limit; day += 1) {
        const key = `${window.start.getFullYear()}-${window.start.getMonth()}-${day}`;
        points.push({ day, amount: roundMoney(buckets.get(key) || 0) });
      }
      return {
        key: window.key,
        label: window.label,
        total: roundMoney(points.reduce((sum, point) => sum + point.amount, 0)),
        points,
      };
    }),
  };
}

function filterMaintenance(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  return rows.filter((row) => {
    const record = rowRecord(row);
    const asset = typeof record.assetId === 'object' ? record.assetId : {};
    if (params.maintenanceType && record.maintenanceType !== params.maintenanceType) return false;
    if (params.assetId && !sameParty(partyId(record.assetId), params.assetId)) return false;
    if (!search) return true;
    return [record.maintenanceNumber, record.problemDescription, record.workPerformed, asset.assetName, asset.assetCode]
      .join(' ').toLowerCase().includes(search);
  });
}

function activeFlag(value) {
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  return null;
}

function filterCylinderTypes(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  const active = activeFlag(params.isActive);
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (active != null && Boolean(record.isActive) !== active) return false;
    if (!search) return true;
    return [
      record.typeCode,
      record.typeName,
      record.cylinderCategory,
      record.colorCode,
      record.safetyCertificationNumber,
    ].join(' ').toLowerCase().includes(search);
  });
}

function isOfflineCylinderType(record) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.typeCode || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

function sortCylinderTypeRecords(records) {
  return [...records].sort((left, right) => {
    const leftOffline = isOfflineCylinderType(left);
    const rightOffline = isOfflineCylinderType(right);
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    const capacity = (Number(left.capacityKg) || 0) - (Number(right.capacityKg) || 0);
    if (capacity) return capacity;
    return String(left.typeName || '').localeCompare(String(right.typeName || ''));
  });
}

function cylinderTypeOption(record) {
  return {
    _id: record._id,
    typeCode: record.typeCode,
    typeName: record.typeName,
    capacityKg: Number(record.capacityKg) || 0,
    tareWeightKg: Number(record.tareWeightKg) || 0,
    cylinderCategory: record.cylinderCategory || '',
    sellingPricePerCylinder: roundMoney(record.sellingPricePerCylinder || 0),
    purchasePriceAmount: roundMoney(record.purchasePriceAmount || 0),
    refillPriceAmount: roundMoney(record.refillPriceAmount || 0),
    isActive: record.isActive !== false,
    label: `${record.typeCode} – ${record.typeName}`,
  };
}

async function knownCylinderTypes() {
  const byId = new Map();
  const remember = (item) => {
    if (!item) return;
    const id = String(item._id || '');
    if (!id) return;
    byId.set(id, { ...(byId.get(id) || {}), ...item, _id: id });
  };
  for (const item of await cachedCylinderTypeItems()) remember(item);
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const list = snap.envelope?.data?.cylinderTypes;
    if (Array.isArray(list)) for (const item of list) remember(item);
  }
  for (const row of await allCylinderTypes()) {
    const record = rowRecord(row);
    remember({ ...record, _id: record._id || row.localId });
  }
  return [...byId.values()];
}

function applyKnownCylinderType(item, types) {
  if (!item) return item;
  const typeId = cylinderTypeKey(item.cylinderTypeId);
  const type = types.find((entry) => sameParty(entry._id, typeId));
  if (!type) return item;
  const next = {
    ...item,
    cylinderTypeName: type.typeName || item.cylinderTypeName || '',
    capacityKg: type.capacityKg ?? item.capacityKg,
  };
  const amount = Number(type.capacityKg);
  if (Number.isFinite(amount) && (item.itemCategory === 'filled-cylinder' || item.itemCategory === 'empty-cylinder')) {
    const cap = Number.isInteger(amount) ? String(amount) : String(Math.round(amount * 10) / 10);
    next.title = `${item.itemCategory === 'filled-cylinder' ? 'Filled' : 'Empty'} ${cap}KG Cylinders`;
  }
  return next;
}

async function withPendingCylinderTypes(data) {
  if (!data) return data;
  const known = await knownCylinderTypes();
  let next = data;
  if (Array.isArray(data.cylinderTypes)) {
    const pending = (await allCylinderTypes())
      .filter((row) => row.syncStatus !== 'synced' && rowRecord(row).isActive !== false)
      .map((row) => cylinderTypeOption({ ...rowRecord(row), _id: rowRecord(row)._id || row.localId }));
    const byId = new Map(pending.map((type) => [String(type._id), type]));
    next = {
      ...next,
      cylinderTypes: [...pending, ...data.cylinderTypes.filter((type) => !byId.has(String(type._id)))],
    };
  }
  if (Array.isArray(next.items)) next = { ...next, items: next.items.map((item) => applyKnownCylinderType(item, known)) };
  if (Array.isArray(next.summary?.cylinderCards)) {
    next = {
      ...next,
      summary: {
        ...next.summary,
        cylinderCards: next.summary.cylinderCards.map((card) => applyKnownCylinderType(card, known)),
      },
    };
  }
  if (next.cylinderTypeId) next = applyKnownCylinderType(next, known);
  return next;
}

function filterEmployees(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  const department = params.departmentName || params.department || '';
  const status = params.employmentStatus || params.status || '';
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (department && record.departmentName !== department) return false;
    if (status && status !== 'all' && record.employmentStatus !== status) return false;
    if (!search) return true;
    return [
      record.employeeCode,
      record.fullName,
      record.fatherHusbandName,
      record.phoneNumber,
      record.emailAddress,
      record.jobTitle,
      record.cnicNumber,
    ].join(' ').toLowerCase().includes(search);
  });
}

function isOfflineEmployee(record) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.employeeCode || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

function sortEmployeeRecords(records) {
  return [...records].sort((left, right) => {
    const leftOffline = isOfflineEmployee(left);
    const rightOffline = isOfflineEmployee(right);
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    return new Date(right.updatedAt || right.createdAt || 0).getTime()
      - new Date(left.updatedAt || left.createdAt || 0).getTime();
  });
}

async function knownEmployees() {
  const byId = new Map();
  const remember = (item) => {
    if (!item) return;
    const id = String(item._id || '');
    if (!id) return;
    byId.set(id, { ...(byId.get(id) || {}), ...item, _id: id });
  };
  for (const item of await cachedEmployeeItems()) remember(item);
  for (const row of await allEmployees()) {
    const record = rowRecord(row);
    remember({ ...record, _id: record._id || row.localId });
  }
  return [...byId.values()];
}

function employeeById(employees, id) {
  const key = partyId(id);
  if (!key) return null;
  return employees.find((item) => sameParty(item._id, key)) || null;
}

async function withStaffNames(record, employees) {
  if (!record) return record;
  const next = { ...record };
  const useName = (person, current) => {
    if (!person?.fullName) return current || '';
    if (!current || person.syncStatus === 'pending' || person.provisional === true) return person.fullName;
    return current;
  };
  const operator = employeeById(employees, record.operatorEmployeeId);
  if (operator) {
    next.operatorName = useName(operator, record.operatorName);
    if (next.operator && typeof next.operator === 'object' && next.operatorName) {
      next.operator = { ...next.operator, fullName: next.operatorName, jobTitle: operator.jobTitle || next.operator.jobTitle || '' };
    }
  }
  const receiver = employeeById(employees, record.receivedByEmployeeId);
  if (receiver) next.receivedByEmployeeName = useName(receiver, record.receivedByEmployeeName);
  const assigned = employeeById(employees, record.assignedEmployeeId);
  if (assigned) next.assignedEmployeeName = useName(assigned, record.assignedEmployeeName);
  const performer = employeeById(employees, record.performedByEmployeeId);
  if (performer) {
    next.performedByName = useName(performer, record.performedByName);
    if (next.performedByEmployeeId && typeof next.performedByEmployeeId === 'object') {
      next.performedByEmployeeId = {
        ...next.performedByEmployeeId,
        fullName: next.performedByName || next.performedByEmployeeId.fullName,
        employeeCode: performer.employeeCode || next.performedByEmployeeId.employeeCode,
      };
    }
  }
  const liveAccount = async (accountId, current) => {
    if (!accountId) return current || '';
    const saved = await findAccount(accountId);
    const pending = saved && saved.syncStatus !== 'synced';
    if (current && !pending) return current;
    return await expenseAccountLabel(accountId) || current || '';
  };
  const paidFrom = partyId(record.paidFromAccountId);
  if (paidFrom) next.paidFromAccountName = await liveAccount(paidFrom, record.paidFromAccountName);
  const funded = partyId(record.accountId);
  if (funded && (record.purchaseCostAmount != null || record.maintenanceCostAmount != null || record.accountName != null)) {
    next.accountName = await liveAccount(funded, record.accountName);
  }
  return next;
}

async function withPendingEmployees(data) {
  if (!data || !Array.isArray(data.employees)) return data;
  const pending = (await allEmployees())
    .filter((row) => row.syncStatus !== 'synced' && rowRecord(row).employmentStatus !== 'terminated')
    .map((row) => {
      const record = rowRecord(row);
      return {
        _id: record._id,
        employeeCode: record.employeeCode,
        fullName: record.fullName,
        jobTitle: record.jobTitle || '',
        employmentStatus: record.employmentStatus,
        displayName: record.jobTitle ? `${record.fullName} (${record.jobTitle})` : record.fullName,
      };
    });
  const byId = new Map(pending.map((employee) => [String(employee._id), employee]));
  const rest = data.employees.filter((employee) => !byId.has(String(employee._id)));
  return { ...data, employees: [...pending, ...rest] };
}

function filterReceipts(rows, params) {
  const search = String(params.search || '').trim().toLowerCase();
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.supplierId && !sameParty(record.supplierId, params.supplierId)) return false;
    if (params.receiptStatus === 'pending' && record.receiptStatus !== 'pending') return false;
    if (params.receiptStatus === 'confirmed' && record.receiptStatus === 'pending') return false;
    if (params.paymentStatus && record.paymentStatus !== params.paymentStatus) return false;
    const day = params.date || (params.startDate && params.startDate === params.endDate ? params.startDate : '');
    if (day && !matchesFillingDay(record.receivedAt, day)) return false;
    if (!search) return true;
    return [record.receiptNumber, record.supplierName, record.supplierCode, record.truckRegistrationNumber, record.supplierInvoiceNumber, record.remarks]
      .join(' ')
      .toLowerCase()
      .includes(search);
  });
}

function isOfflineReceipt(record) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.receiptNumber || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

function sortReceiptRecords(records) {
  return [...records].sort((left, right) => {
    const offline = Number(isOfflineReceipt(right)) - Number(isOfflineReceipt(left));
    if (offline) return offline;
    return new Date(right.receivedAt || 0) - new Date(left.receivedAt || 0);
  });
}

function cachedReceiptList(snaps) {
  const matches = snaps.filter((snap) => {
    if (snap.path !== '/lpg-receipts' || !snap.envelope?.data?.summary) return false;
    const key = String(snap.key || '');
    return !/"search"/.test(key) && !/"receiptStatus"/.test(key) && !/"supplierId"/.test(key) && !/"paymentStatus"/.test(key) && !/"date"/.test(key) && !/"startDate"/.test(key);
  });
  matches.sort((left, right) => (right.envelope.data.pagination?.total || 0) - (left.envelope.data.pagination?.total || 0));
  return matches[0]?.envelope?.data || null;
}

function receiptListSummary(records, params) {
  const hasDate = Boolean(params.date || params.startDate || params.endDate);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const monthRows = hasDate
    ? records
    : records.filter((receipt) => {
      const date = new Date(receipt.receivedAt || 0);
      return date >= monthStart && date < monthEnd;
    });
  return {
    thisMonthReceipts: monthRows.length,
    thisMonthQuantityKg: roundMoney(monthRows.reduce((sum, receipt) => sum + (Number(receipt.receivedQuantityKg) || 0), 0)),
    thisMonthPurchaseCost: roundMoney(monthRows.reduce((sum, receipt) => sum + (Number(receipt.totalPurchaseAmount) || 0), 0)),
    pendingReceipts: records.filter((receipt) => receipt.receiptStatus === 'pending').length,
    outstandingPurchaseAmount: roundMoney(records.reduce((sum, receipt) => (
      receipt.receiptStatus === 'pending' ? sum : sum + (Number(receipt.outstandingAmount) || 0)
    ), 0)),
  };
}

function cylinderTypeKey(value) {
  return String(value?._id || value?.id || value || '');
}

function fillLineCounts(record) {
  const counts = new Map();
  if (!record || record.batchStatus === 'pending') return counts;
  for (const line of record.lines || []) {
    const typeId = cylinderTypeKey(line.cylinderTypeId);
    const count = Number(line.cylinderCount) || 0;
    if (!typeId || count <= 0) continue;
    counts.set(typeId, (counts.get(typeId) || 0) + count);
  }
  return counts;
}

function fillUsedKg(record) {
  if (!record || record.batchStatus === 'pending') return 0;
  if (record.actualLpgUsedKg != null) return Number(record.actualLpgUsedKg) || 0;
  return (record.lines || []).reduce((sum, line) => sum + (Number(line.actualLpgUsedKg) || 0), 0);
}

async function pendingFillEffect() {
  const filled = new Map();
  const empty = new Map();
  let kg = 0;
  for (const row of await allFillingBatches()) {
    const currentCounts = fillLineCounts(rowRecord(row));
    const baselineCounts = row.syncStatus === 'synced' ? currentCounts : fillLineCounts(row.stockBaseline);
    const apply = (typeId, delta) => {
      if (!delta) return;
      filled.set(typeId, (filled.get(typeId) || 0) + delta);
    };
    for (const [typeId, count] of currentCounts) apply(typeId, count - (baselineCounts.get(typeId) || 0));
    for (const [typeId, count] of baselineCounts) {
      if (!currentCounts.has(typeId)) apply(typeId, -count);
    }
    const currentKg = fillUsedKg(rowRecord(row));
    const baselineKg = row.syncStatus === 'synced' ? currentKg : fillUsedKg(row.stockBaseline);
    kg += currentKg - baselineKg;
  }
  return { filled, empty, kg: roundMoney(kg) };
}

function stockLabels(quantity, minimumStockLevel) {
  const qty = Number(quantity) || 0;
  const min = Number(minimumStockLevel) || 0;
  if (qty <= 0) return { stockStatus: 'out-of-stock', stockStatusLabel: 'Out of Stock' };
  if (min > 0 && qty <= min) return { stockStatus: 'low-stock', stockStatusLabel: 'Low Stock' };
  return { stockStatus: 'in-stock', stockStatusLabel: 'In Stock' };
}

function applyFillToItem(item, effect) {
  if (!item) return item;
  const typeId = cylinderTypeKey(item.cylinderTypeId);
  let delta = 0;
  if (item.itemCategory === 'filled-cylinder') delta = effect.filled.get(typeId) || 0;
  if (!delta) return item;
  const currentQuantity = roundMoney(Math.max(0, (Number(item.currentQuantity) || 0) + delta));
  return {
    ...item,
    currentQuantity,
    ...(item.stockStatusLabel || item.minimumStockLevel != null ? stockLabels(currentQuantity, item.minimumStockLevel) : {}),
  };
}

function applyTankKg(tank, reservedKg) {
  if (!tank || !reservedKg) return tank;
  const current = roundMoney(Math.max(0, (Number(tank.currentQuantityKg) || 0) - reservedKg));
  const capacity = Number(tank.capacityKg) || 0;
  const minimum = Number(tank.minimumSafeQuantityKg) || 0;
  const maximum = Number(tank.maximumSafeQuantityKg) || 0;
  let stockStatus = 'ok';
  let stockAlert = 'Stock status normal';
  if (minimum > 0 && current <= minimum) {
    stockStatus = 'below-minimum';
    stockAlert = `Tank is at or below the minimum safe threshold of ${minimum.toLocaleString('en-US')} KG.`;
  } else if (minimum > 0 && current <= minimum * 2.5) {
    stockStatus = 'approaching';
    stockAlert = `Tank approaching minimum safe threshold level of ${minimum.toLocaleString('en-US')} KG.`;
  } else if (maximum > 0 && current >= maximum) {
    stockStatus = 'above-maximum';
    stockAlert = `Tank is at or above the maximum safe capacity of ${maximum.toLocaleString('en-US')} KG.`;
  }
  const next = {
    ...tank,
    currentQuantityKg: current,
    fillPercent: capacity > 0 ? Math.round((current / capacity) * 1000) / 10 : tank.fillPercent,
    stockStatus,
    stockAlert,
  };
  if (tank.availableCapacityKg != null) next.availableCapacityKg = roundMoney(capacity - current);
  if (tank.tankCode && tank.tankName) {
    next.displayName = `${tank.tankCode} — ${tank.tankName} (${current.toLocaleString('en-US')} / ${capacity.toLocaleString('en-US')} KG)`;
  }
  return next;
}

function localDashboardBatch(record, types) {
  return { ...presentDashboardBatch(record, types), provisional: true };
}

function mergeRecent(existing, incoming, dateKey) {
  const byId = new Map();
  for (const item of incoming) {
    if (item?._id) byId.set(String(item._id), item);
  }
  for (const item of existing || []) {
    if (item?._id && !byId.has(String(item._id))) byId.set(String(item._id), item);
  }
  return [...byId.values()]
    .sort((left, right) => new Date(right[dateKey] || 0) - new Date(left[dateKey] || 0))
    .slice(0, 5);
}

function snapshotWasAdjustedLocally(data) {
  const batches = data?.recentFillingBatches || [];
  const receipts = data?.recentReceipts || [];
  return [...batches, ...receipts].some((row) => (
    row?.provisional
    || String(row?.batchNumber || row?.receiptNumber || '').startsWith('OFF-')
  ));
}

async function restoreServerTankKg(base) {
  if (!base || base.currentQuantityKg == null || !snapshotWasAdjustedLocally(base)) return base;
  const snaps = await db.snapshots.toArray();
  let best = Number(base.currentQuantityKg) || 0;
  for (const path of ['/filling-batches/form-options', '/lpg-receipts/form-options']) {
    const tank = snaps.find((snap) => snap.path === path)?.envelope?.data?.tank;
    if (tank?.currentQuantityKg == null) continue;
    if (base.tankCode && tank.tankCode && String(base.tankCode) !== String(tank.tankCode)) continue;
    best = Math.max(best, Number(tank.currentQuantityKg) || 0);
  }
  if (best <= Number(base.currentQuantityKg) + 0.001) return base;
  return { ...base, currentQuantityKg: roundMoney(best) };
}

async function lookupSupplierName(supplierId) {
  if (!supplierId) return '';
  const saved = await findSupplier(supplierId);
  if (saved && rowRecord(saved).supplierName) return rowRecord(saved).supplierName;
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const items = snap.path === '/suppliers'
      ? snap.envelope?.data?.items
      : snap.path === '/lpg-receipts/form-options'
        ? snap.envelope?.data?.suppliers
        : null;
    const match = (items || []).find((item) => sameParty(item._id, supplierId));
    if (match?.supplierName) return match.supplierName;
  }
  return '';
}

async function withTankActivity(data) {
  if (!data) return data;
  let next = { ...data };
  if (next.currentQuantityKg != null && next.capacityKg != null && !next.tank) {
    const net = await pendingTankDrawKg();
    if (net) next = applyTankKg(next, net);
  }
  const types = [
    ...((await fillingCatalog()).cylinderTypes || []),
    ...(await cachedCylinderTypeItems()),
  ];
  const receipts = [];
  for (const row of await allLpgReceipts()) {
    if (row.syncStatus === 'synced') continue;
    const record = rowRecord(row);
    receipts.push(presentDashboardReceipt({
      ...record,
      supplierName: record.supplierName || await lookupSupplierName(record.supplierId),
      provisional: true,
    }));
  }
  const batches = [];
  for (const row of await allFillingBatches()) {
    if (row.syncStatus === 'synced') continue;
    batches.push(localDashboardBatch(rowRecord(row), types));
  }
  let namedReceipts = [];
  for (const receipt of next.recentReceipts || []) {
    namedReceipts.push(receipt.supplierName
      ? receipt
      : presentDashboardReceipt({ ...receipt, supplierName: await lookupSupplierName(receipt.supplierId) }));
  }
  if (!namedReceipts.length) {
    const cachedReceipts = (await cachedListItems('/lpg-receipts'))
      .sort((left, right) => new Date(right.receivedAt || 0) - new Date(left.receivedAt || 0))
      .slice(0, 5);
    for (const item of cachedReceipts) {
      namedReceipts.push(presentDashboardReceipt({
        ...item,
        supplierName: item.supplierName || item.supplier?.supplierName || await lookupSupplierName(item.supplierId),
      }));
    }
  }
  next.recentReceipts = mergeRecent(namedReceipts, receipts, 'receivedAt');
  let knownBatches = next.recentFillingBatches || [];
  if (!knownBatches.length) {
    knownBatches = (await cachedListItems('/filling-batches'))
      .sort((left, right) => new Date(right.fillingDate || 0) - new Date(left.fillingDate || 0))
      .slice(0, 5)
      .map((item) => presentDashboardBatch(item, types));
  }
  next.recentFillingBatches = mergeRecent(
    knownBatches.map((batch) => (batch.typeName ? batch : { ...batch, ...presentDashboardBatch(batch, types), provisional: false })),
    batches,
    'fillingDate',
  );
  return next;
}

async function withTankReservation(data) {
  if (!data?.tank || data.tank.currentQuantityKg == null) return data;
  const net = await pendingTankDrawKg();
  if (!net) return data;
  return { ...data, tank: applyTankKg(data.tank, net) };
}

async function fillingCatalog() {
  const snaps = await db.snapshots.toArray();
  const form = snaps.find((snap) => snap.path === '/filling-batches/form-options')?.envelope?.data || {};
  const types = await knownCylinderTypes();
  return { ...form, cylinderTypes: types.length ? types : (form.cylinderTypes || []) };
}

async function buildFillingRecord(payload, localId, previous = {}) {
  const catalog = await fillingCatalog();
  const dashboard = (await db.snapshots.toArray()).find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data || {};
  const tank = {
    ...(dashboard._id ? dashboard : {}),
    ...(catalog.tank || {}),
    tankName: catalog.tank?.tankName || dashboard.tankName || '',
    tankCode: catalog.tank?.tankCode || dashboard.tankCode || '',
  };
  const lines = (payload.lines || previous.lines || []).map((line) => {
    const type = (catalog.cylinderTypes || []).find((item) => sameParty(item._id, line.cylinderTypeId)) || {};
    const totals = fillingLineTotals(line);
    return {
      ...totals,
      cylinderTypeId: line.cylinderTypeId,
      cylinderTypeName: type.typeName || line.cylinderTypeName || '',
      cylinderType: type._id ? { _id: type._id, typeCode: type.typeCode, typeName: type.typeName, capacityKg: type.capacityKg } : line.cylinderType || null,
    };
  });
  const operatorId = payload.operatorEmployeeId || previous.operatorEmployeeId;
  const savedOperator = operatorId ? await findEmployee(operatorId) : null;
  const listedOperator = operatorId
    ? (await cachedEmployeeItems()).find((item) => sameParty(item._id, operatorId))
    : null;
  const operator = (catalog.employees || []).find((item) => sameParty(item._id, operatorId))
    || (savedOperator ? rowRecord(savedOperator) : null)
    || listedOperator
    || {};
  const status = payload.batchStatus || previous.batchStatus || 'completed';
  const now = new Date().toISOString();
  const cylinderTypeName = lines.length > 1
    ? lines.filter((line) => line.cylinderTypeName).map((line) => `${line.cylinderTypeName} × ${line.cylinderCount}`).join(', ')
    : (lines[0]?.cylinderTypeName || previous.cylinderTypeName || '');
  return {
    _id: previous._id || localId,
    batchNumber: previous.batchNumber || `OFF-${String(localId).slice(-6).toUpperCase()}`,
    fillingDate: payload.fillingDate || previous.fillingDate || now,
    storageTankId: payload.storageTankId || previous.storageTankId || tank._id || null,
    sourceTankName: tank.tankName || previous.sourceTankName || '',
    tank: tank._id ? {
      _id: tank._id,
      tankCode: tank.tankCode,
      tankName: tank.tankName,
      currentQuantityKg: tank.currentQuantityKg,
      capacityKg: tank.capacityKg,
      displayName: tank.displayName,
    } : previous.tank || null,
    lines,
    cylinderCount: lines.reduce((sum, line) => sum + line.cylinderCount, 0),
    targetFillWeightKg: lines[0]?.targetFillWeightKg || 0,
    expectedFillKg: roundMoney(lines.reduce((sum, line) => sum + line.expectedFillKg, 0)),
    residualRecoveredKg: roundMoney(lines.reduce((sum, line) => sum + line.residualRecoveredKg, 0)),
    reserveGasKg: roundMoney(lines.reduce((sum, line) => sum + (line.reserveGasKg || 0), 0)),
    actualLpgUsedKg: roundMoney(lines.reduce((sum, line) => sum + line.actualLpgUsedKg, 0)),
    cylinderTypeId: lines[0]?.cylinderTypeId || previous.cylinderTypeId || null,
    cylinderTypeName,
    operatorEmployeeId: payload.operatorEmployeeId || previous.operatorEmployeeId || null,
    operatorName: operator.displayName || operator.fullName || listedOperator?.fullName || previous.operatorName || '',
    operator: operator._id ? {
      _id: operator._id,
      employeeCode: operator.employeeCode,
      fullName: operator.fullName,
      jobTitle: operator.jobTitle || '',
    } : previous.operator || null,
    remarks: payload.remarks ?? previous.remarks ?? '',
    batchStatus: status,
    batchStatusLabel: status === 'pending' ? 'Pending' : 'Completed',
    syncStatus: 'pending',
    provisional: true,
    createdAt: previous.createdAt || now,
    updatedAt: now,
  };
}

function assertFillingPayload(payload) {
  if (!payload.fillingDate) throw offlineReject('Choose a filling date.');
  if (!payload.operatorEmployeeId) throw offlineReject('Choose the operator.');
  if (!Array.isArray(payload.lines) || !payload.lines.length) throw offlineReject('Add at least one cylinder type.');
  payload.lines.forEach((line, index) => {
    if (!line.cylinderTypeId) throw offlineReject(`Cylinder type ${index + 1} is required.`);
    if (!(Number(line.cylinderCount) >= 1)) throw offlineReject('Cylinder count must be at least 1.');
    if (!(Number(line.targetFillWeightKg) > 0)) throw offlineReject('Target fill weight must be greater than 0.');
  });
}

async function plantTankQuantity() {
  const snaps = await db.snapshots.toArray();
  const dashboard = snaps.find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data;
  if (dashboard?.currentQuantityKg != null) return Number(dashboard.currentQuantityKg) || 0;
  const formTank = snaps.find((snap) => snap.path === '/filling-batches/form-options')?.envelope?.data?.tank
    || snaps.find((snap) => snap.path === '/lpg-receipts/form-options')?.envelope?.data?.tank;
  if (formTank?.currentQuantityKg == null) return null;
  return Number(formTank.currentQuantityKg) || 0;
}

async function assertFillingTank(record, ignoreLocalId) {
  if (record.batchStatus === 'pending') return;
  const current = await plantTankQuantity();
  if (current == null) return;
  const reserved = (await allFillingBatches()).reduce((sum, row) => {
    if (row.localId === ignoreLocalId || row.syncStatus === 'synced') return sum;
    const saved = rowRecord(row);
    if (saved.batchStatus === 'pending') return sum;
    return sum + (Number(saved.actualLpgUsedKg) || 0);
  }, 0);
  const available = roundMoney(current - reserved + await pendingReceiptKg() - await pendingLeakKg() + await pendingReserveKg());
  if ((Number(record.actualLpgUsedKg) || 0) > available + 0.001) {
    throw offlineReject('The storage tank does not have enough gas for this batch.');
  }
}

async function cachedInventoryItems() {
  const snaps = await db.snapshots.toArray();
  const items = [];
  const seen = new Set();
  for (const snap of snaps) {
    if (snap.path !== '/inventory-items') continue;
    for (const item of snap.envelope?.data?.items || []) {
      if (!item?._id || seen.has(String(item._id))) continue;
      seen.add(String(item._id));
      items.push(item);
    }
  }
  return items;
}

function filterSales(rows, params) {
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.customerId && !sameParty(record.customerId, params.customerId) && !sameParty(row.customerLocalId, params.customerId)) {
      return false;
    }
    if (params.saleStatus && params.saleStatus !== 'all' && record.saleStatus !== params.saleStatus) return false;
    if (params.saleType && params.saleType !== 'all' && record.saleType !== params.saleType) return false;
    if (!params.search) return true;
    return [record.invoiceNumber, record.saleNumber, record.customerName, record.remarks]
      .some((value) => includesText(value, params.search));
  });
}

const SALE_PAYMENT_LABELS = {
  unpaid: 'Unpaid',
  partial: 'Partial',
  paid: 'Paid',
  'refund-due': 'Refund Due',
};

function saleIdentityKeys(row, record = rowRecord(row)) {
  return [row?.localId, row?.serverId, record?._id].filter(Boolean).map(String);
}

async function pendingSalePaymentEffects() {
  const payments = await allPayments();
  const sales = await db.sales.toArray();
  const aliases = new Map();
  for (const row of sales) {
    const keys = saleIdentityKeys(row);
    const root = keys[0];
    if (!root) continue;
    for (const key of keys) aliases.set(key, root);
  }
  const totals = new Map();
  for (const row of payments) {
    if (row.syncStatus === 'synced' || row.origin === 'sale-receipt') continue;
    if (!keepPaymentRow(row, payments)) continue;
    const payment = rowRecord(row);
    const kind = payment.paymentType === 'refund' ? 'refund' : payment.paymentType === 'pay' ? '' : 'paid';
    if (!kind) continue;
    const lines = Array.isArray(payment.allocations) && payment.allocations.length
      ? payment.allocations
      : (payment.saleId ? [{ saleId: payment.saleId, amountApplied: payment.paymentAmount }] : []);
    for (const line of lines) {
      const saleId = partyId(line.saleId);
      if (!saleId) continue;
      const key = aliases.get(saleId) || saleId;
      const current = totals.get(key) || { paid: 0, refund: 0, customers: [] };
      current[kind] = roundMoney(current[kind] + (Number(line.amountApplied) || 0));
      const saleRow = sales.find((item) => saleIdentityKeys(item).includes(saleId) || saleIdentityKeys(item).includes(key));
      const owner = partyId(payment.customerId) || partyId(rowRecord(saleRow)?.customerId) || saleRow?.customerLocalId || '';
      if (owner && !current.customers.includes(String(owner))) current.customers.push(String(owner));
      totals.set(key, current);
      aliases.set(saleId, key);
    }
  }
  return { aliases, totals };
}

function effectForSale(row, effects) {
  if (!effects?.totals?.size) return null;
  const seen = new Set();
  let paid = 0;
  let refund = 0;
  for (const id of saleIdentityKeys(row)) {
    const key = effects.aliases.get(id) || id;
    if (seen.has(key)) continue;
    seen.add(key);
    const effect = effects.totals.get(key);
    if (!effect) continue;
    paid += effect.paid;
    refund += effect.refund;
  }
  if (!paid && !refund) return null;
  return { paid: roundMoney(paid), refund: roundMoney(refund) };
}

function applyPaymentToSale(sale, effect) {
  if (!sale || !effect) return sale;
  const paidAmount = roundMoney((Number(sale.paidAmount) || 0) + effect.paid - effect.refund);
  const outstandingAmount = roundMoney((Number(sale.totalAmount) || 0) - (Number(sale.returnedAmount) || 0) - paidAmount);
  let paymentStatus = 'unpaid';
  if (outstandingAmount < -0.009) paymentStatus = 'refund-due';
  else if (outstandingAmount <= 0.009) paymentStatus = 'paid';
  else if (paidAmount > 0.009) paymentStatus = 'partial';
  return {
    ...sale,
    paidAmount,
    outstandingAmount,
    paymentStatus,
    paymentStatusLabel: SALE_PAYMENT_LABELS[paymentStatus],
  };
}

function saleCreditRelief(effects, { ignoreIds = [], customerId = '' } = {}) {
  if (!effects?.totals?.size) return 0;
  const ignore = new Set();
  for (const id of ignoreIds) {
    if (!id) continue;
    const text = String(id);
    ignore.add(effects.aliases?.get(text) || text);
    ignore.add(text);
  }
  let relief = 0;
  for (const [key, effect] of effects.totals) {
    if (ignore.has(key)) continue;
    if (customerId && !(effect.customers || []).some((id) => sameParty(id, customerId))) continue;
    relief += effect.paid - effect.refund;
  }
  return roundMoney(relief);
}

async function withPendingSalePayments(rows) {
  const effects = await pendingSalePaymentEffects();
  if (!effects.totals.size) return rows;
  return rows.map((row) => {
    const effect = effectForSale(row, effects);
    if (!effect) return row;
    return { ...row, record: applyPaymentToSale(rowRecord(row), effect) };
  });
}

function keepPaymentRow(row, rows) {
  if (row.origin !== 'sale-receipt') return true;
  if (!row.saleServerId) return true;
  return !rows.some((other) => other.localId !== row.localId
    && other.origin !== 'sale-receipt'
    && paymentSaleIds(rowRecord(other)).includes(String(row.saleServerId)));
}

function isOfflinePaymentRecord(record) {
  return record?.provisional === true
    || record?.syncStatus === 'pending'
    || record?.syncStatus === 'failed'
    || String(record?.paymentNumber || '').startsWith('OFF-')
    || String(record?._id || '').startsWith('local_');
}

function sortPaymentRecords(records) {
  return [...records].sort((left, right) => {
    const leftOffline = isOfflinePaymentRecord(left);
    const rightOffline = isOfflinePaymentRecord(right);
    if (leftOffline !== rightOffline) return leftOffline ? -1 : 1;
    return new Date(right.createdAt || right.paymentDate || 0).getTime()
      - new Date(left.createdAt || left.paymentDate || 0).getTime();
  });
}

function paymentListRecord(row) {
  const record = rowRecord(row);
  if (row.syncStatus === 'synced' && row.origin !== 'sale-receipt') return record;
  if (row.syncStatus === 'synced') return record;
  return { ...record, provisional: true, syncStatus: row.syncStatus || record.syncStatus || 'pending' };
}

function filterPayments(rows, params) {
  const type = params.paymentType || (params.direction && params.direction !== 'all' ? params.direction : '');
  const status = params.paymentStatus || params.status || '';
  return rows.filter((row) => {
    const record = rowRecord(row);
    if (params.customerId && !sameParty(record.customerId, params.customerId) && !sameParty(row.customerLocalId, params.customerId)) {
      return false;
    }
    if (params.supplierId && !sameParty(record.supplierId, params.supplierId)) return false;
    if (type && record.paymentType !== type && record.direction !== type) return false;
    if (status && status !== 'all' && record.paymentStatus !== status) return false;
    if (!params.search) return true;
    return [record.paymentNumber, record.partyName, record.referenceNumber]
      .some((value) => includesText(value, params.search));
  });
}

async function customerAliasIds(id) {
  const ids = new Set([String(id || '')].filter(Boolean));
  const customer = await findCustomer(id);
  if (customer) {
    ids.add(String(customer.localId));
    if (customer.serverId) ids.add(String(customer.serverId));
    const recordId = rowRecord(customer)._id;
    if (recordId) ids.add(String(recordId));
  }
  return { ids, customer };
}

function customerOwnsRecord(record, row, ids) {
  return ids.has(partyId(record?.customerId)) || ids.has(String(row?.customerLocalId || ''));
}

function rememberHistoryRow(map, record, preferMoney) {
  const key = String(record?._id || record?.invoiceNumber || record?.receiptNumber || record?.paymentNumber || '');
  if (!key) return;
  const current = map.get(key);
  if (!current) {
    map.set(key, record);
    return;
  }
  const primary = preferMoney ? record : current;
  const secondary = preferMoney ? current : record;
  const merged = mergeRecords(primary, secondary);
  if (preferMoney) {
    merged.paidAmount = record.paidAmount ?? merged.paidAmount;
    merged.outstandingAmount = record.outstandingAmount ?? merged.outstandingAmount;
    merged.paymentStatus = record.paymentStatus || merged.paymentStatus;
    merged.totalAmount = record.totalAmount ?? merged.totalAmount;
    merged.returnedAmount = record.returnedAmount ?? merged.returnedAmount;
    merged.discountAmount = record.discountAmount ?? merged.discountAmount;
    merged.provisional = record.provisional || current.provisional;
  }
  map.set(key, merged);
}

async function collectCustomerHistory(ids, bag) {
  const sales = new Map();
  const payments = new Map();
  const returns = new Map();
  let salesTotal = 0;
  let cachedLedger = null;
  const snaps = bag?.snaps || await db.snapshots.toArray();
  for (const snap of snaps) {
    const path = String(snap.path || '');
    const data = snap.envelope?.data;
    if (!data) continue;
    const customerPath = path.match(/^\/customers\/([^/]+)\/(sales-history|payment-history|ledger)$/);
    if (customerPath && ids.has(customerPath[1])) {
      if (customerPath[2] === 'ledger' && data.summary) {
        if (!cachedLedger || String(snap.savedAt || '') > String(cachedLedger.savedAt || '')) {
          cachedLedger = { ...data, savedAt: snap.savedAt };
        }
      }
      if (customerPath[2] === 'sales-history') {
        salesTotal = Math.max(salesTotal, Number(data.pagination?.total) || 0);
        for (const item of data.items || []) rememberHistoryRow(sales, item, false);
      }
      if (customerPath[2] === 'payment-history') {
        for (const item of data.items || []) rememberHistoryRow(payments, item, false);
      }
    }
    if (path === '/sales') {
      for (const item of data.items || []) {
        if (customerOwnsRecord(item, null, ids)) rememberHistoryRow(sales, item, false);
      }
    }
    if (path === '/payments') {
      for (const item of data.items || []) {
        if (!customerOwnsRecord(item, null, ids)) continue;
        if (item.paymentType === 'pay') continue;
        rememberHistoryRow(payments, item, false);
      }
    }
    if (path === '/sales-returns') {
      for (const item of data.items || []) {
        if (!customerOwnsRecord(item, null, ids)) continue;
        rememberHistoryRow(returns, item, false);
      }
    }
    if (/^\/sales\/[^/]+$/.test(path) && data.invoiceNumber && customerOwnsRecord(data, null, ids)) {
      rememberHistoryRow(sales, data, false);
    }
    if (/^\/payments\/[^/]+$/.test(path) && data.paymentNumber && customerOwnsRecord(data, null, ids) && data.paymentType !== 'pay') {
      rememberHistoryRow(payments, data, false);
    }
  }
  const localSales = bag?.sales || await withPendingSalePayments(await allSales());
  for (const row of localSales) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!customerOwnsRecord(record, row, ids)) continue;
    const cached = sales.get(String(record._id));
    const preferMoney = row.syncStatus !== 'synced'
      || !cached
      || roundMoney(record.paidAmount) !== roundMoney(cached.paidAmount);
    rememberHistoryRow(sales, {
      ...record,
      provisional: row.syncStatus !== 'synced' || record.provisional === true,
    }, preferMoney);
  }
  const localPayments = bag?.payments || await allPayments();
  for (const row of localPayments) {
    if (!keepPaymentRow(row, localPayments)) continue;
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!customerOwnsRecord(record, row, ids) || record.paymentType === 'pay') continue;
    rememberHistoryRow(payments, {
      ...record,
      provisional: row.syncStatus !== 'synced' || record.provisional === true,
    }, row.syncStatus !== 'synced');
  }
  const serverSales = [...sales.values()].filter((sale) => !sale.provisional).length;
  return {
    sales: [...sales.values()],
    payments: [...payments.values()],
    returns: [...returns.values()],
    cachedLedger,
    salesTotal,
    historyComplete: !salesTotal || serverSales >= salesTotal,
  };
}

async function buildCustomerDetail(id, extras = {}) {
  const { ids, customer } = await customerAliasIds(id);
  for (const item of [...(extras.sales || []), ...(extras.payments || [])]) {
    const owner = partyId(item?.customerId);
    if (owner) ids.add(owner);
  }
  const collected = await collectCustomerHistory(ids);
  const sales = new Map(collected.sales.map((item) => [String(item._id || item.invoiceNumber), item]));
  const payments = new Map(collected.payments.map((item) => [String(item._id || item.paymentNumber), item]));
  for (const item of extras.sales || []) rememberHistoryRow(sales, item, false);
  for (const item of extras.payments || []) {
    if (item?.paymentType === 'pay') continue;
    rememberHistoryRow(payments, item, false);
  }
  const localCustomer = customer ? rowRecord(customer) : null;
  const cached = extras.ledger || collected.cachedLedger;
  if (!localCustomer && !cached && !sales.size && !payments.size) return null;
  return assembleCustomerHistory({
    customer: localCustomer,
    cachedCustomer: cached?.customer || null,
    cachedSummary: cached?.summary || null,
    sales: [...sales.values()],
    payments: [...payments.values()],
    returns: collected.returns,
    historyComplete: collected.historyComplete,
  });
}

function supplierOwnsRecord(record, ids) {
  return ids.has(partyId(record?.supplierId));
}

function knownTank(snaps) {
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (data?.tankCode && data?.tankName) return data;
    if (data?.tank?.tankCode) return data.tank;
  }
  return null;
}

async function supplierAliasIds(id) {
  const ids = new Set([String(id || '')].filter(Boolean));
  const supplier = await findSupplier(id);
  if (supplier) {
    ids.add(String(supplier.localId));
    if (supplier.serverId) ids.add(String(supplier.serverId));
    const recordId = rowRecord(supplier)._id;
    if (recordId) ids.add(String(recordId));
  }
  return { ids, supplier };
}

async function collectSupplierHistory(ids) {
  const purchases = new Map();
  const payments = new Map();
  let purchaseTotal = 0;
  let cachedLedger = null;
  const snaps = await db.snapshots.toArray();
  const tank = knownTank(snaps);
  for (const snap of snaps) {
    const path = String(snap.path || '');
    const data = snap.envelope?.data;
    if (!data) continue;
    const supplierPath = path.match(/^\/suppliers\/([^/]+)\/(purchase-history|payment-history|ledger)$/);
    if (supplierPath && ids.has(supplierPath[1])) {
      if (supplierPath[2] === 'ledger' && data.summary) {
        if (!cachedLedger || String(snap.savedAt || '') > String(cachedLedger.savedAt || '')) {
          cachedLedger = { ...data, savedAt: snap.savedAt };
        }
      }
      if (supplierPath[2] === 'purchase-history') {
        purchaseTotal = Math.max(purchaseTotal, Number(data.pagination?.total) || 0);
        for (const item of data.items || []) rememberHistoryRow(purchases, item, false);
      }
      if (supplierPath[2] === 'payment-history') {
        for (const item of data.items || []) rememberHistoryRow(payments, item, false);
      }
    }
    if (path === '/lpg-receipts') {
      for (const item of data.items || []) {
        if (supplierOwnsRecord(item, ids)) rememberHistoryRow(purchases, item, false);
      }
    }
    if (path === '/payments') {
      for (const item of data.items || []) {
        if (!supplierOwnsRecord(item, ids) || (item.paymentType && item.paymentType !== 'pay')) continue;
        rememberHistoryRow(payments, item, false);
      }
    }
    if (/^\/lpg-receipts\/[^/]+$/.test(path) && data.receiptNumber && supplierOwnsRecord(data, ids)) {
      rememberHistoryRow(purchases, data, false);
    }
    if (/^\/payments\/[^/]+$/.test(path) && data.paymentNumber && supplierOwnsRecord(data, ids) && data.paymentType === 'pay') {
      rememberHistoryRow(payments, data, false);
    }
  }
  for (const row of await allLpgReceipts()) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!supplierOwnsRecord(record, ids)) continue;
    const cached = purchases.get(String(record._id));
    const preferMoney = row.syncStatus !== 'synced'
      || !cached
      || roundMoney(record.totalPurchaseAmount) !== roundMoney(cached.totalPurchaseAmount)
      || roundMoney(record.paidAmount) !== roundMoney(cached.paidAmount);
    rememberHistoryRow(purchases, {
      ...record,
      provisional: row.syncStatus !== 'synced' || record.provisional === true,
    }, preferMoney);
  }
  const localPayments = await allPayments();
  for (const row of localPayments) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!supplierOwnsRecord(record, ids) || record.paymentType !== 'pay') continue;
    rememberHistoryRow(payments, {
      ...record,
      provisional: row.syncStatus !== 'synced' || record.provisional === true,
    }, row.syncStatus !== 'synced');
  }
  const savedPurchases = [...purchases.values()].filter((purchase) => !purchase.provisional).length;
  return {
    purchases: [...purchases.values()],
    payments: [...payments.values()],
    tank,
    cachedLedger,
    historyComplete: !purchaseTotal || savedPurchases >= purchaseTotal,
  };
}

async function buildSupplierDetail(id, extras = {}) {
  const { ids, supplier } = await supplierAliasIds(id);
  for (const item of [...(extras.purchases || []), ...(extras.payments || [])]) {
    const owner = partyId(item?.supplierId);
    if (owner) ids.add(owner);
  }
  const collected = await collectSupplierHistory(ids);
  const purchases = new Map(collected.purchases.map((item) => [String(item._id || item.receiptNumber), item]));
  const payments = new Map(collected.payments.map((item) => [String(item._id || item.paymentNumber), item]));
  for (const item of extras.purchases || []) rememberHistoryRow(purchases, item, false);
  for (const item of extras.payments || []) {
    if (item?.paymentType && item.paymentType !== 'pay') continue;
    rememberHistoryRow(payments, item, false);
  }
  const localSupplier = supplier ? rowRecord(supplier) : null;
  const cached = extras.ledger || collected.cachedLedger;
  if (!localSupplier && !cached && !purchases.size && !payments.size) return null;
  return assembleSupplierHistory({
    supplier: localSupplier,
    cachedSupplier: cached?.supplier || null,
    cachedSummary: cached?.summary || null,
    purchases: [...purchases.values()],
    payments: [...payments.values()],
    tank: collected.tank,
    historyComplete: collected.historyComplete,
  });
}

async function customerLedger(id) {
  const customer = await findCustomer(id);
  if (!customer) return null;
  const record = rowRecord(customer);
  const sales = (await allSales()).filter((row) => {
    const sale = rowRecord(row);
    return (sameParty(row.customerLocalId, customer.localId) || sameParty(sale.customerId, id) || sameParty(sale.customerId, customer.serverId))
      && sale.saleStatus !== 'cancelled'
      && sale.saleStatus !== 'draft';
  });
  const paymentRows = await allPayments();
  const payments = paymentRows.filter((row) => {
    if (!keepPaymentRow(row, paymentRows)) return false;
    const payment = rowRecord(row);
    return sameParty(row.customerLocalId, customer.localId)
      || sameParty(payment.customerId, id)
      || sameParty(payment.customerId, customer.serverId);
  });
  const purchases = roundMoney(sales.reduce((sum, row) => sum + (Number(rowRecord(row).totalAmount) || 0), 0));
  const covered = new Set();
  let received = 0;
  let refunded = 0;
  for (const row of payments) {
    const payment = rowRecord(row);
    if (payment.paymentType === 'receive') received += Number(payment.paymentAmount) || 0;
    if (payment.paymentType === 'refund') refunded += Number(payment.paymentAmount) || 0;
    if (payment.saleId) covered.add(String(payment.saleId));
    for (const line of payment.allocations || []) {
      if (line.saleId) covered.add(String(line.saleId));
    }
  }
  for (const row of sales) {
    const sale = rowRecord(row);
    const known = covered.has(row.localId) || covered.has(String(row.serverId || '')) || covered.has(String(sale._id));
    if (!known && Number(sale.paidAmount) > 0) received += Number(sale.paidAmount) || 0;
  }
  const outstandingBalance = roundMoney(purchases - received + refunded);
  const lastPayment = payments
    .map(rowRecord)
    .filter((payment) => payment.paymentType === 'receive')
    .sort((left, right) => new Date(right.paymentDate) - new Date(left.paymentDate))[0];
  return envelope('Customer ledger fetched', {
    customer: {
      ...record,
      accountStatus: record.isActive === false ? 'Inactive Account' : 'Active Account',
    },
    summary: {
      totalPurchases: purchases,
      salesCount: sales.length,
      outstandingBalance,
      customerCreditAmount: roundMoney(Math.max(0, -outstandingBalance)),
      lastPaymentAmount: lastPayment ? roundMoney(lastPayment.paymentAmount) : 0,
      lastPaymentDate: lastPayment?.paymentDate || null,
      lastPaymentNumber: lastPayment?.paymentNumber || null,
      lastPaymentMethod: lastPayment?.paymentMethod || null,
      creditLimitAmount: roundMoney(record.creditLimitAmount),
      provisional: sales.some((row) => row.syncStatus !== 'synced') || payments.some((row) => row.syncStatus !== 'synced'),
    },
  });
}

async function supplierLedger(id) {
  const supplier = await findSupplier(id);
  if (!supplier) return null;
  const record = rowRecord(supplier);
  const payments = (await allPayments()).filter((row) => {
    const payment = rowRecord(row);
    return payment.paymentType === 'pay'
      && (sameParty(payment.supplierId, id) || sameParty(payment.supplierId, supplier.localId) || sameParty(payment.supplierId, supplier.serverId));
  });
  const paid = roundMoney(payments.reduce((sum, row) => sum + (Number(rowRecord(row).paymentAmount) || 0), 0));
  const lastPayment = payments
    .map(rowRecord)
    .sort((left, right) => new Date(right.paymentDate) - new Date(left.paymentDate))[0];
  return envelope('Supplier ledger fetched', {
    supplier: {
      ...record,
      accountStatus: record.isActive === false ? 'Inactive Account' : 'Active Account',
    },
    summary: {
      totalPurchases: 0,
      purchaseCount: 0,
      totalQuantityKg: 0,
      outstandingBalance: roundMoney(0 - paid),
      lastPaymentAmount: lastPayment ? roundMoney(lastPayment.paymentAmount) : 0,
      lastPaymentDate: lastPayment?.paymentDate || null,
      lastPaymentNumber: lastPayment?.paymentNumber || null,
      lastPaymentMethod: lastPayment?.paymentMethod || null,
      lastPaymentMethodLabel: lastPayment?.paymentMethodLabel || lastPayment?.paymentMethod || null,
      creditLimitAmount: roundMoney(record.creditLimitAmount),
      provisional: supplier.syncStatus !== 'synced' || payments.some((row) => row.syncStatus !== 'synced'),
    },
  });
}

function accountOwns(record, ids, field) {
  return ids.has(partyId(record?.[field]));
}

async function accountAliasIds(id) {
  const ids = new Set([String(id || '')].filter(Boolean));
  const account = await findAccount(id);
  if (account) {
    ids.add(String(account.localId));
    if (account.serverId) ids.add(String(account.serverId));
    const recordId = rowRecord(account)._id;
    if (recordId) ids.add(String(recordId));
  }
  return { ids, account };
}

function rememberAccountTransaction(map, item, prefer) {
  if (!item) return;
  const key = String(item._id || item.transactionNumber || '');
  if (!key) return;
  const existing = map.get(key);
  if (!existing || prefer) map.set(key, { ...existing, ...item, provisional: prefer ? item.provisional === true : existing?.provisional });
}

async function collectAccountBook(ids) {
  const transactions = new Map();
  let transactionTotal = 0;
  let cachedLedger = null;
  const snaps = await db.snapshots.toArray();
  const paymentItems = [];
  const expenseItems = [];
  for (const snap of snaps) {
    const path = String(snap.path || '');
    const data = snap.envelope?.data;
    if (!data) continue;
    const accountPath = path.match(/^\/accounts\/([^/]+)\/(ledger|transactions)$/);
    if (accountPath && ids.has(accountPath[1])) {
      if (accountPath[2] === 'ledger' && data.summary) cachedLedger = data;
      if (accountPath[2] === 'transactions') {
        transactionTotal = Math.max(transactionTotal, Number(data.pagination?.total) || 0);
        for (const item of data.items || []) rememberAccountTransaction(transactions, item, false);
      }
    }
    if (path === '/payments') paymentItems.push(...(data.items || []));
    if (path === '/expenses') expenseItems.push(...(data.items || []));
  }
  for (const item of paymentItems) {
    if (!accountOwns(item, ids, 'accountId') || transactions.has(String(item._id))) continue;
    rememberAccountTransaction(transactions, presentAccountPayment(item), false);
  }
  for (const item of expenseItems) {
    if (!accountOwns(item, ids, 'paidFromAccountId') || transactions.has(String(item._id))) continue;
    rememberAccountTransaction(transactions, presentAccountExpense(item), false);
  }
  const takeLocal = (row, item) => {
    if (!item) return;
    const fresh = !row.serverId;
    rememberAccountTransaction(transactions, {
      ...item,
      provisional: row.syncStatus !== 'synced' || item.provisional === true,
      fresh: fresh && row.syncStatus !== 'synced',
    }, row.syncStatus !== 'synced');
  };
  for (const row of await allPayments()) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!accountOwns(record, ids, 'accountId')) continue;
    takeLocal(row, presentAccountPayment(record));
  }
  for (const row of await allExpenses()) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!accountOwns(record, ids, 'paidFromAccountId')) continue;
    takeLocal(row, presentAccountExpense(record));
  }
  for (const row of await allAssets()) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!accountOwns(record, ids, 'accountId')) continue;
    takeLocal(row, {
      ...presentAccountExpense({
        ...record,
        expenseAmount: record.purchaseCostAmount,
        expenseNumber: record.assetCode,
        expenseDate: record.purchaseDate,
        vendorPayeeName: record.assetName,
        categoryCode: record.assetCode,
        expenseStatus: 'posted',
        expenseStatusLabel: 'Posted',
      }),
      source: 'asset',
      directionLabel: 'Asset Purchase (Outward)',
    });
  }
  for (const row of await allMaintenanceRecords()) {
    const record = { ...rowRecord(row), _id: rowRecord(row)._id || row.localId };
    if (!accountOwns(record, ids, 'accountId')) continue;
    const asset = record.assetId && typeof record.assetId === 'object' ? record.assetId : {};
    takeLocal(row, {
      ...presentAccountExpense({
        ...record,
        expenseAmount: record.maintenanceCostAmount,
        expenseNumber: record.maintenanceNumber,
        expenseDate: record.maintenanceDate,
        vendorPayeeName: asset.assetName || record.assetName || '',
        categoryCode: asset.assetCode || '',
        expenseStatus: 'posted',
        expenseStatusLabel: 'Posted',
      }),
      source: 'maintenance',
      directionLabel: 'Maintenance (Outward)',
    });
  }
  const saved = [...transactions.values()].filter((item) => !item.provisional).length;
  return {
    transactions: [...transactions.values()],
    cachedLedger,
    historyComplete: transactionTotal > 0 && saved >= transactionTotal,
  };
}

async function buildAccountDetail(id, extras = {}) {
  const { ids, account } = await accountAliasIds(id);
  const collected = await collectAccountBook(ids);
  const transactions = new Map(collected.transactions.map((item) => [String(item._id || item.transactionNumber), item]));
  for (const item of extras.transactions || []) {
    const existing = transactions.get(String(item._id || item.transactionNumber || ''));
    if (existing?.provisional) continue;
    rememberAccountTransaction(transactions, item, true);
  }
  const localAccount = account ? rowRecord(account) : null;
  const cached = extras.ledger || collected.cachedLedger;
  if (!localAccount && !cached && !transactions.size) return null;
  const view = assembleAccountBook({
    account: localAccount || {},
    cachedAccount: cached?.account || null,
    cachedSummary: cached?.summary || null,
    transactions: [...transactions.values()],
    historyComplete: collected.historyComplete,
  });
  if (cached?.summary && !collected.historyComplete) {
    const cut = await pendingMoneyFor(id);
    const editOut = await pendingEditOutflow(id);
    const current = roundMoney((Number(cached.summary.currentBalanceAmount) || 0) - cut);
    const totalOutward = roundMoney((Number(view.summary.totalOutward) || 0) + editOut);
    const totalInward = Number(view.summary.totalInward) || 0;
    view.summary = {
      ...view.summary,
      currentBalanceAmount: current,
      totalOutward,
      netMovement: roundMoney(totalInward - totalOutward),
    };
    view.account = { ...view.account, currentBalanceAmount: current };
  }
  return view;
}

async function accountLedger(id) {
  const account = await findAccount(id);
  if (!account) return null;
  const record = rowRecord(account);
  return envelope('Account ledger fetched', await withPendingAccountLedger({
    account: record,
    summary: {
      openingBalanceAmount: roundMoney(record.openingBalanceAmount),
      currentBalanceAmount: roundMoney(record.currentBalanceAmount),
      totalInward: 0,
      totalOutward: 0,
      netMovement: 0,
      inwardCount: 0,
      outwardCount: 0,
      transactionCount: 0,
      lastTransactionAmount: 0,
      lastTransactionDate: null,
      lastTransactionNumber: null,
      lastTransactionDirection: null,
      lastTransactionDirectionLabel: null,
      provisional: account.syncStatus !== 'synced',
    },
  }, id));
}

async function inventoryTypeById() {
  const map = new Map();
  const remember = (item) => {
    const id = String(item?._id || item?.itemId || '');
    const typeId = cylinderTypeKey(item?.cylinderTypeId);
    if (!id || !typeId) return;
    const prev = map.get(id) || {};
    map.set(id, {
      cylinderTypeId: typeId,
      itemCategory: item.itemCategory || prev.itemCategory || '',
    });
  };
  for (const item of await cachedInventoryItems()) remember(item);
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (!data) continue;
    for (const list of [data.items, data.inventoryItems, data.summary?.cylinderCards]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) remember(item);
    }
  }
  return map;
}

async function adjustStock(items) {
  if (!Array.isArray(items)) return items;
  const effect = await pendingFillEffect();
  const types = await inventoryTypeById();
  const copy = [];
  for (const item of items) {
    if (!item?._id || item.currentQuantity == null) {
      copy.push(item);
      continue;
    }
    const reserved = await pendingSaleQty(item._id);
    const known = types.get(String(item._id));
    const afterSales = {
      ...item,
      cylinderTypeId: cylinderTypeKey(item.cylinderTypeId) || known?.cylinderTypeId || '',
      itemCategory: item.itemCategory || known?.itemCategory || '',
      currentQuantity: roundMoney(Math.max(0, (Number(item.currentQuantity) || 0) - reserved)),
    };
    copy.push(applyFillToItem(afterSales, effect));
  }
  return copy;
}

async function adjustCylinderCards(cards) {
  if (!Array.isArray(cards)) return cards;
  const effect = await pendingFillEffect();
  const known = await cachedInventoryItems();
  return cards.map((card) => {
    const match = known.find((item) => String(item._id) === String(card.itemId || card._id));
    return applyFillToItem({
      ...card,
      cylinderTypeId: cylinderTypeKey(card.cylinderTypeId) || cylinderTypeKey(match?.cylinderTypeId),
      itemCategory: card.itemCategory || match?.itemCategory,
      minimumStockLevel: card.minimumStockLevel ?? match?.minimumStockLevel,
    }, effect);
  });
}

function shiftFilledStock(item, beforeCounts, afterCounts) {
  const typeId = cylinderTypeKey(item?.cylinderTypeId);
  if (!typeId) return item;
  const delta = (afterCounts.get(typeId) || 0) - (beforeCounts.get(typeId) || 0);
  if (!delta) return item;
  const sign = item.itemCategory === 'filled-cylinder' ? 1 : 0;
  if (!sign) return item;
  const currentQuantity = roundMoney(Math.max(0, (Number(item.currentQuantity) || 0) + sign * delta));
  return {
    ...item,
    currentQuantity,
    ...(item.stockStatusLabel || item.minimumStockLevel != null ? stockLabels(currentQuantity, item.minimumStockLevel) : {}),
  };
}

async function patchTankKg(deltaSubtract) {
  if (!deltaSubtract) return;
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (!data) continue;
    if ((snap.path === '/filling-batches/form-options' || snap.path === '/lpg-receipts/form-options') && data.tank) {
      await db.snapshots.put({
        ...snap,
        envelope: { ...snap.envelope, data: { ...data, tank: applyTankKg(data.tank, deltaSubtract) } },
      });
    }
    if (snap.path === '/storage-tanks/dashboard' && data.currentQuantityKg != null) {
      await db.snapshots.put({
        ...snap,
        envelope: { ...snap.envelope, data: applyTankKg(data, deltaSubtract) },
      });
    }
  }
}

async function patchInventoryForFill(before, after) {
  const beforeCounts = fillLineCounts(before);
  const afterCounts = fillLineCounts(after);
  const kgDelta = roundMoney(fillUsedKg(after) - fillUsedKg(before));
  const snaps = await db.snapshots.toArray();
  const typeByItem = new Map();
  for (const snap of snaps) {
    const lists = [snap.envelope?.data?.items, snap.envelope?.data?.inventoryItems, snap.envelope?.data?.summary?.cylinderCards];
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        const id = String(item?._id || item?.itemId || '');
        const typeId = cylinderTypeKey(item?.cylinderTypeId);
        if (id && typeId) typeByItem.set(id, typeId);
      }
    }
  }
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (!data) continue;
    if (snap.path === '/sales/form-options' && Array.isArray(data.inventoryItems)) {
      await db.snapshots.put({
        ...snap,
        envelope: {
          ...snap.envelope,
          data: {
            ...data,
            inventoryItems: data.inventoryItems.map((item) => shiftFilledStock({
              ...item,
              cylinderTypeId: cylinderTypeKey(item.cylinderTypeId) || typeByItem.get(String(item._id)) || '',
            }, beforeCounts, afterCounts)),
          },
        },
      });
    }
    if (snap.path === '/inventory-items') {
      const next = { ...data };
      if (Array.isArray(data.items)) next.items = data.items.map((item) => shiftFilledStock(item, beforeCounts, afterCounts));
      if (Array.isArray(data.summary?.cylinderCards)) {
        const types = new Map((next.items || data.items || []).map((item) => [String(item._id), cylinderTypeKey(item.cylinderTypeId)]));
        next.summary = {
          ...data.summary,
          cylinderCards: data.summary.cylinderCards.map((card) => shiftFilledStock({
            ...card,
            cylinderTypeId: cylinderTypeKey(card.cylinderTypeId) || types.get(String(card.itemId || card._id)) || '',
          }, beforeCounts, afterCounts)),
        };
      }
      await db.snapshots.put({ ...snap, envelope: { ...snap.envelope, data: next } });
    }
    if (kgDelta && snap.path === '/filling-batches/form-options' && data.tank) {
      await db.snapshots.put({
        ...snap,
        envelope: { ...snap.envelope, data: { ...data, tank: applyTankKg(data.tank, kgDelta) } },
      });
    }
    if (kgDelta && snap.path === '/storage-tanks/dashboard' && data.currentQuantityKg != null) {
      await db.snapshots.put({
        ...snap,
        envelope: { ...snap.envelope, data: applyTankKg(data, kgDelta) },
      });
    }
  }
}

async function withPendingParties(data) {
  if (!data) return data;
  const next = { ...data };
  if (Array.isArray(data.customers)) {
    const pending = (await allCustomers()).filter((row) => row.syncStatus !== 'synced');
    const extras = pending.map((row) => {
      const record = rowRecord(row);
      return {
        ...record,
        label: `${record.customerCode} – ${record.customerName}`,
      };
    });
    const byId = new Map(extras.map((customer) => [String(customer._id), customer]));
    const rest = data.customers.filter((customer) => !byId.has(String(customer._id)));
    next.customers = [...extras, ...rest];
  }
  if (Array.isArray(data.suppliers)) {
    const pending = (await allSuppliers()).filter((row) => row.syncStatus !== 'synced');
    const extras = pending.map((row) => {
      const record = rowRecord(row);
      return {
        _id: record._id,
        supplierCode: record.supplierCode,
        supplierName: record.supplierName,
        label: `${record.supplierCode} – ${record.supplierName}`,
      };
    });
    const byId = new Map(extras.map((supplier) => [String(supplier._id), supplier]));
    const rest = data.suppliers.filter((supplier) => !byId.has(String(supplier._id)));
    next.suppliers = [...extras, ...rest];
  }
  const pendingAccounts = (await allAccounts())
    .filter((row) => row.syncStatus !== 'synced' && rowRecord(row).isActive !== false)
    .map((row) => accountOption(rowRecord(row)));
  if (pendingAccounts.length && Array.isArray(data.accounts)) {
    const seen = new Set(data.accounts.map((account) => String(account._id)));
    next.accounts = [...pendingAccounts.filter((account) => !seen.has(String(account._id))), ...data.accounts];
  }
  if (Array.isArray(next.accounts)) next.accounts = await adjustAccountMoney(next.accounts);
  if (Array.isArray(next.parentAccounts)) next.parentAccounts = await adjustAccountMoney(next.parentAccounts);
  if (pendingAccounts.length && Array.isArray(data.parentAccounts)) {
    const seen = new Set(data.parentAccounts.map((account) => String(account._id)));
    next.parentAccounts = [...pendingAccounts.filter((account) => !seen.has(String(account._id))), ...data.parentAccounts];
  }
  if (Array.isArray(data.inventoryItems)) {
    next.inventoryItems = await adjustStock(data.inventoryItems);
  }
  if (Array.isArray(data.items) && data.items.some((item) => item?.currentQuantity != null && item?.itemName)) {
    next.items = await adjustStock(data.items);
  }
  if (Array.isArray(data.summary?.cylinderCards)) {
    next.summary = {
      ...data.summary,
      cylinderCards: await adjustCylinderCards(data.summary.cylinderCards),
    };
  }
  if (data.tankCode && data.currentQuantityKg != null && data.capacityKg != null && !data.tank) {
    const net = await pendingTankDrawKg();
    if (net) Object.assign(next, applyTankKg(data, net));
  }
  if (data.accountCode && data.currentBalanceAmount != null && !Array.isArray(data.items)) {
    const [adjusted] = await adjustAccountMoney([next]);
    Object.assign(next, adjusted);
  }
  if (data.itemCode && data.itemCategory && data.currentQuantity != null && !Array.isArray(data.items)) {
    const [adjusted] = await adjustStock([data]);
    Object.assign(next, adjusted);
  }
  return next;
}

async function outstandingForCustomer(customerId) {
  const sales = (await withPendingSalePayments(await allSales())).filter((row) => {
    const sale = rowRecord(row);
    return (sameParty(row.customerLocalId, customerId) || sameParty(sale.customerId, customerId))
      && sale.saleStatus !== 'cancelled'
      && sale.saleStatus !== 'draft'
      && Number(sale.outstandingAmount) > 0;
  });
  return sales.map((row) => {
    const sale = rowRecord(row);
    return {
      _id: sale._id,
      invoiceNumber: sale.invoiceNumber,
      saleNumber: sale.saleNumber || sale.invoiceNumber,
      invoiceDate: sale.invoiceDate,
      totalAmount: sale.totalAmount,
      outstandingAmount: sale.outstandingAmount,
      paidAmount: sale.paidAmount,
      label: `${sale.invoiceNumber} – Outstanding Rs ${Number(sale.outstandingAmount).toFixed(2)}`,
    };
  });
}

function customerOwnsPayment(row, customerId) {
  const payment = rowRecord(row);
  return sameParty(row.customerLocalId, customerId) || sameParty(payment.customerId, customerId);
}

async function customerPaymentDelta(customerId, looseOnly) {
  const payments = await allPayments();
  let delta = 0;
  for (const row of payments) {
    if (row.syncStatus === 'synced' || row.origin === 'sale-receipt') continue;
    if (!keepPaymentRow(row, payments) || !customerOwnsPayment(row, customerId)) continue;
    const payment = rowRecord(row);
    const allocated = (payment.allocations || []).reduce((sum, line) => sum + (Number(line.amountApplied) || 0), 0);
    const amount = looseOnly
      ? roundMoney((Number(payment.paymentAmount) || 0) - allocated)
      : (Number(payment.paymentAmount) || 0);
    if (amount <= 0) continue;
    if (payment.paymentType === 'refund') delta += amount;
    else if (payment.paymentType !== 'pay') delta -= amount;
  }
  return roundMoney(delta);
}

async function withCustomerPaymentOptions(data, customerId) {
  if (!data || !customerId) return data;
  const hasLocalSales = (await allSales()).some((row) => {
    const sale = rowRecord(row);
    return sameParty(row.customerLocalId, customerId) || sameParty(sale.customerId, customerId);
  });
  if (!hasLocalSales) {
    const delta = await customerPaymentDelta(customerId, false);
    if (!delta) return data;
    const balance = roundMoney((Number(data.ledgerBalance) || 0) + delta);
    return {
      ...data,
      ledgerBalance: balance,
      ledgerBalanceLabel: `${formatRs(balance)} Outstanding`,
    };
  }
  const invoices = await outstandingForCustomer(customerId);
  return {
    ...data,
    outstandingInvoices: invoices.length ? invoices : data.outstandingInvoices,
  };
}

async function paymentCustomerBalance(customerId) {
  const { ids, customer } = await customerAliasIds(customerId);
  const collected = await collectCustomerHistory(ids);
  const localCustomer = customer ? rowRecord(customer) : null;
  const cached = collected.cachedLedger;
  if (!localCustomer && !cached && !collected.sales.length && !collected.payments.length) return null;
  const view = assembleCustomerHistory({
    customer: localCustomer,
    cachedCustomer: cached?.customer || null,
    cachedSummary: cached?.summary || null,
    sales: collected.sales,
    payments: collected.payments,
    returns: collected.returns,
    historyComplete: collected.historyComplete,
  });
  const trusted = Boolean(cached?.summary) || (Number(collected.salesTotal) > 0 && collected.historyComplete);
  if (!trusted || view?.ledger?.summary?.outstandingBalance == null) return null;
  const provisional = Boolean(view.ledger.summary.provisional)
    || collected.sales.some((sale) => sale.provisional)
    || collected.payments.some((payment) => payment.provisional);
  return { summary: view.ledger.summary, provisional };
}

function formatRs(value) {
  return `Rs. ${roundMoney(value).toLocaleString('en-US')}`;
}

function paymentInvoiceFromSale(sale) {
  const outstanding = roundMoney(sale.outstandingAmount);
  return {
    _id: sale._id,
    invoiceNumber: sale.invoiceNumber,
    saleNumber: sale.saleNumber || sale.invoiceNumber,
    invoiceDate: sale.invoiceDate,
    totalAmount: roundMoney(sale.totalAmount),
    outstandingAmount: outstanding,
    paidAmount: roundMoney(sale.paidAmount),
    refundDueAmount: roundMoney(Math.max(0, -outstanding)),
    label: `${sale.invoiceNumber} – Outstanding ${formatRs(outstanding)}`,
  };
}

function saleBalance(sale) {
  if (sale.totalAmount != null || sale.amount != null) {
    return roundMoney((Number(sale.totalAmount ?? sale.amount) || 0) - (Number(sale.returnedAmount) || 0) - (Number(sale.paidAmount) || 0));
  }
  return roundMoney(sale.outstandingAmount);
}

function netCustomerInvoices(sales) {
  const active = (sales || []).filter((sale) => sale.saleStatus !== 'cancelled' && sale.saleStatus !== 'draft');
  const byDate = (left, right) => new Date(left.invoiceDate || 0) - new Date(right.invoiceDate || 0);
  const open = active.filter((sale) => saleBalance(sale) > 0.009).sort(byDate);
  const creditSales = active.filter((sale) => saleBalance(sale) < -0.009).sort(byDate);
  let credit = roundMoney(creditSales.reduce((sum, sale) => sum + Math.max(0, -saleBalance(sale)), 0));
  const invoices = [];
  for (const sale of open) {
    let due = saleBalance(sale);
    if (credit > 0) {
      const used = Math.min(credit, due);
      due = roundMoney(due - used);
      credit = roundMoney(credit - used);
    }
    if (due > 0.009) invoices.push(paymentInvoiceFromSale({ ...sale, outstandingAmount: due }));
  }
  const refunds = [];
  for (const sale of creditSales) {
    if (credit <= 0.009) break;
    const available = roundMoney(Math.max(0, -saleBalance(sale)));
    const due = roundMoney(Math.min(available, credit));
    credit = roundMoney(credit - due);
    if (due > 0.009) refunds.push(paymentInvoiceFromSale({ ...sale, outstandingAmount: roundMoney(-due) }));
  }
  return { invoices, refunds };
}

function alignInvoicesToBalance(net, balance) {
  if (balance == null || Number.isNaN(Number(balance))) return net;
  const target = roundMoney(balance);
  const invoices = (net.invoices || []).map((invoice) => ({ ...invoice }));
  const refunds = (net.refunds || []).map((invoice) => ({ ...invoice }));
  const dueOf = (invoice) => roundMoney(invoice.outstandingAmount);
  const creditOf = (invoice) => roundMoney(invoice.refundDueAmount || Math.max(0, -dueOf(invoice)));
  let listed = roundMoney(
    invoices.reduce((sum, invoice) => sum + Math.max(0, dueOf(invoice)), 0)
    - refunds.reduce((sum, invoice) => sum + creditOf(invoice), 0)
  );
  let gap = roundMoney(listed - target);
  if (gap > 0.009) {
    for (const invoice of invoices) {
      if (gap <= 0.009) break;
      const due = Math.max(0, dueOf(invoice));
      const used = Math.min(due, gap);
      invoice.outstandingAmount = roundMoney(due - used);
      invoice.refundDueAmount = 0;
      gap = roundMoney(gap - used);
    }
  } else if (gap < -0.009) {
    let extra = roundMoney(-gap);
    for (const invoice of refunds) {
      if (extra <= 0.009) break;
      const credit = creditOf(invoice);
      const used = Math.min(credit, extra);
      const nextCredit = roundMoney(credit - used);
      invoice.refundDueAmount = nextCredit;
      invoice.outstandingAmount = roundMoney(-nextCredit);
      extra = roundMoney(extra - used);
    }
    if (extra > 0.009 && invoices.length) {
      const last = invoices[invoices.length - 1];
      last.outstandingAmount = roundMoney(Math.max(0, dueOf(last)) + extra);
    }
  }
  return {
    invoices: invoices.filter((invoice) => dueOf(invoice) > 0.009),
    refunds: refunds.filter((invoice) => creditOf(invoice) > 0.009),
  };
}

async function paymentFormBase() {
  const snaps = await db.snapshots.toArray();
  const matches = snaps.filter((snap) => snap.path === '/payments/form-options' && snap.envelope?.data);
  matches.sort((left, right) => {
    const leftParty = /"customerId"|"supplierId"/.test(String(left.key || ''));
    const rightParty = /"customerId"|"supplierId"/.test(String(right.key || ''));
    if (leftParty !== rightParty) return leftParty ? 1 : -1;
    return String(right.savedAt || '').localeCompare(String(left.savedAt || ''));
  });
  const data = matches[0]?.envelope?.data || {
    customers: [],
    suppliers: [],
    accounts: [],
    paymentMethods: PAYMENT_METHOD_OPTIONS,
    directions: [],
  };
  const next = { ...data };
  delete next.customerId;
  delete next.supplierId;
  delete next.ledgerBalance;
  delete next.ledgerBalanceLabel;
  delete next.customerCreditAmount;
  delete next.outstandingInvoices;
  delete next.refundDueInvoices;
  return next;
}

async function withPaymentParty(data, params = {}, options = {}) {
  const next = { ...(data || {}) };
  if (params.customerId) {
    Object.assign(next, await withCustomerPaymentOptions(next, params.customerId));
    const found = await paymentCustomerBalance(params.customerId);
    const useLedger = found && (!options.preferLive || found.provisional || !next.ledgerBalanceLabel);
    if (useLedger) {
      const balance = roundMoney(found.summary.outstandingBalance);
      next.ledgerBalance = balance;
      next.ledgerBalanceLabel = `${formatRs(balance)} Outstanding`;
      next.customerCreditAmount = found.summary.customerCreditAmount ?? roundMoney(Math.max(0, -balance));
    } else if (!next.ledgerBalanceLabel) {
      const view = await buildCustomerDetail(params.customerId);
      const sales = (view?.sales || []).filter((sale) => sale.saleStatus !== 'cancelled' && sale.saleStatus !== 'draft');
      const balance = roundMoney(sales.reduce((sum, sale) => sum + (Number(sale.outstandingAmount) || 0), 0));
      next.ledgerBalance = balance;
      next.ledgerBalanceLabel = `${formatRs(balance)} Outstanding`;
      next.customerCreditAmount = roundMoney(Math.max(0, -balance));
      if (!next.outstandingInvoices?.length) {
        next.outstandingInvoices = sales.filter((sale) => Number(sale.outstandingAmount) > 0).map(paymentInvoiceFromSale);
      }
      if (!next.refundDueInvoices?.length) {
        next.refundDueInvoices = sales.filter((sale) => Number(sale.outstandingAmount) < 0).map(paymentInvoiceFromSale);
      }
    }
    const history = await buildCustomerDetail(params.customerId);
    if (history?.sales?.length) {
      const net = alignInvoicesToBalance(
        netCustomerInvoices(history.sales),
        history.ledger?.summary?.outstandingBalance
      );
      next.refundDueInvoices = net.refunds;
      next.outstandingInvoices = params.paymentType === 'refund' ? net.refunds : net.invoices;
    } else if (params.paymentType === 'refund' && next.refundDueInvoices?.length) {
      next.outstandingInvoices = next.refundDueInvoices;
    }
  }
  if (params.supplierId && !next.ledgerBalanceLabel) {
    const view = await buildSupplierDetail(params.supplierId);
    const balance = roundMoney(view?.ledger?.summary?.outstandingBalance || 0);
    next.ledgerBalance = balance;
    next.ledgerBalanceLabel = `${formatRs(balance)} Outstanding`;
  }
  const parties = await withPendingParties({
    customers: next.customers || [],
    suppliers: next.suppliers || [],
  });
  next.customers = parties.customers;
  next.suppliers = parties.suppliers;
  return next;
}

function dateKey(value) {
  const text = String(value || '');
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

async function withDashboardActivity(data) {
  if (!data) return data;
  const sales = await allSales();
  const payments = await allPayments();
  const pendingSales = sales
    .filter((row) => row.syncStatus !== 'synced')
    .map((row) => ({
      serverId: row.serverId,
      hideIds: [rowRecord(row)._id, row.localId, row.serverId].filter(Boolean),
      record: { ...rowRecord(row), _id: rowRecord(row)._id || row.localId },
    }));
  pendingSales.sort((left, right) => String(right.record.createdAt || right.record.invoiceDate || '')
    .localeCompare(String(left.record.createdAt || left.record.invoiceDate || '')));
  const pendingPayments = payments
    .filter((row) => row.syncStatus !== 'synced' && keepPaymentRow(row, payments))
    .map((row) => ({
      serverId: row.serverId,
      hideIds: [rowRecord(row)._id, row.localId, row.serverId].filter(Boolean),
      record: { ...rowRecord(row), _id: rowRecord(row)._id || row.localId },
    }));
  pendingPayments.sort((left, right) => String(right.record.createdAt || right.record.paymentDate || '')
    .localeCompare(String(left.record.createdAt || left.record.paymentDate || '')));
  return applyDashboardActivity(data, pendingSales, pendingPayments);
}

function rememberInventoryItem(map, item) {
  const id = String(item?._id || item?.itemId || '');
  if (!id || item.currentQuantity == null) return;
  if (!item.itemName && !item.itemCode) return;
  if (item.accountName && !item.itemCode && !item.itemCategory) return;
  const prev = map.get(id) || {};
  const minimumStockLevel = item.minimumStockLevel != null ? item.minimumStockLevel : prev.minimumStockLevel;
  map.set(id, {
    ...prev,
    ...item,
    _id: id,
    itemName: item.itemName || prev.itemName || '',
    itemCode: item.itemCode || prev.itemCode || '',
    itemCategory: item.itemCategory || prev.itemCategory || '',
    unitOfMeasure: item.unitOfMeasure || prev.unitOfMeasure || '',
    cylinderTypeId: cylinderTypeKey(item.cylinderTypeId) || prev.cylinderTypeId || '',
    currentQuantity: item.currentQuantity,
    minimumStockLevel,
    isActive: item.isActive !== false && prev.isActive !== false,
  });
}

async function inventoryCatalog(alertItems = []) {
  const map = new Map();
  const snaps = await db.snapshots.toArray();
  for (const snap of snaps) {
    const data = snap.envelope?.data;
    if (!data) continue;
    for (const list of [data.items, data.inventoryItems, data.summary?.cylinderCards]) {
      if (!Array.isArray(list)) continue;
      for (const item of list) rememberInventoryItem(map, item);
    }
    if (data.itemCode && data.currentQuantity != null && !Array.isArray(data.items)) {
      rememberInventoryItem(map, data);
    }
    if (Array.isArray(data.lowStockAlerts?.items)) {
      for (const item of data.lowStockAlerts.items) rememberInventoryItem(map, item);
    }
  }
  for (const item of alertItems || []) rememberInventoryItem(map, item);
  return [...map.values()];
}

async function withInventoryAlerts(data, limit = 10) {
  if (!data) return data;
  const sales = await allSales();
  const hasPendingSale = sales.some((row) => {
    if (row.syncStatus === 'synced') return false;
    const record = rowRecord(row);
    return record.saleStatus !== 'draft' && record.saleStatus !== 'cancelled';
  });
  const fills = await pendingFillEffect();
  const hasPendingFill = fills.kg !== 0 || fills.filled.size > 0;
  if (!hasPendingSale && !hasPendingFill) return data;
  const catalog = await inventoryCatalog(data.items);
  if (!catalog.length) return data;
  const adjusted = await adjustStock(catalog);
  const built = buildLowStockAlerts(adjusted, limit);
  return {
    ...data,
    ...built,
    title: data.title || built.title,
    viewInventoryPath: data.viewInventoryPath || built.viewInventoryPath,
  };
}

function operationsSnapshots(snaps) {
  return snaps
    .filter((snap) => snap.path === '/dashboard/operations' && snap.envelope?.data?.kpis)
    .map((snap) => snap.envelope.data);
}

function operationsForDays(snaps, days) {
  const all = operationsSnapshots(snaps);
  if (!all.length) return null;
  const requested = Number(days) || 90;
  const exact = all.find((item) => Number(item.kpis?.periodDays) === requested
    || Number(item.salesPaymentTrend?.periodDays) === requested);
  if (exact) return exact;
  const longer = all
    .filter((item) => (item.salesPaymentTrend?.series?.length || 0) >= requested)
    .sort((left, right) => left.salesPaymentTrend.series.length - right.salesPaymentTrend.series.length)[0];
  if (longer) return scaleOperationsOverview(longer, requested);
  return all.sort((left, right) => (
    (right.salesPaymentTrend?.series?.length || 0) - (left.salesPaymentTrend?.series?.length || 0)
  ))[0];
}

export async function serveGet(config) {
  const path = requestPath(config);
  const params = paramsOf(config);
  const idMatch = path.match(/^\/(customers|suppliers|accounts|employees|cylinder-types|sales|payments|filling-batches|lpg-receipts|assets|expenses|maintenance-records)\/([^/]+)$/);
  if (idMatch && idMatch[2] !== 'form-options') {
    const table = idMatch[1] === 'customers' ? await findCustomer(idMatch[2])
      : idMatch[1] === 'suppliers' ? await findSupplier(idMatch[2])
        : idMatch[1] === 'accounts' ? await findAccount(idMatch[2])
          : idMatch[1] === 'employees' ? await findEmployee(idMatch[2])
            : idMatch[1] === 'cylinder-types' ? await findCylinderType(idMatch[2])
          : idMatch[1] === 'assets' ? await findAsset(idMatch[2])
            : idMatch[1] === 'expenses' ? await findExpense(idMatch[2])
              : idMatch[1] === 'maintenance-records' ? await findMaintenance(idMatch[2])
          : idMatch[1] === 'sales' ? await findSale(idMatch[2])
            : idMatch[1] === 'filling-batches' ? await findFilling(idMatch[2])
              : idMatch[1] === 'lpg-receipts' ? await findReceipt(idMatch[2])
            : (await allPayments()).find((row) => sameParty(row.localId, idMatch[2]) || sameParty(row.serverId, idMatch[2]));
    if (table) {
      const record = await withStaffNames(rowRecord(table), await knownEmployees());
      if (idMatch[1] === 'employees') {
        return envelope('Employee fetched', { ...record, form: employeeFormOptionsData() });
      }
      if (idMatch[1] === 'cylinder-types') {
        return envelope('Cylinder type fetched', { ...record, form: cylinderTypeFormOptionsData() });
      }
      if (idMatch[1] === 'assets') {
        return envelope('Asset fetched', { ...record, form: await assetFormOptionsData() });
      }
      if (idMatch[1] === 'expenses') {
        return envelope('Expense fetched', { ...record, form: await expenseFormOptionsData() });
      }
      if (idMatch[1] === 'maintenance-records') {
        return envelope('Maintenance record fetched', { ...record, form: await maintenanceFormOptionsData() });
      }
      if (idMatch[1] === 'sales') {
        const receipts = record.receipts?.length ? record.receipts : await receiptsForStoredSale(table);
        return envelope('Saved on this computer', { ...record, receipts });
      }
      return envelope('Saved on this computer', record);
    }
  }
  if (/^\/customers\/[^/]+\/ledger$/.test(path)) {
    const view = await buildCustomerDetail(path.split('/')[2]);
    if (view) return envelope('Customer ledger fetched', view.ledger);
    const ledger = await customerLedger(path.split('/')[2]);
    if (ledger) return ledger;
  }
  if (/^\/customers\/[^/]+\/sales-history$/.test(path)) {
    const view = await buildCustomerDetail(path.split('/')[2]);
    if (view) {
      return envelope('Customer sales history fetched', paginate(filterCustomerSales(view.sales, params), params));
    }
  }
  if (/^\/customers\/[^/]+\/payment-history$/.test(path)) {
    const view = await buildCustomerDetail(path.split('/')[2]);
    if (view) return envelope('Customer payment history fetched', paginate(view.payments, params));
  }
  if (/^\/suppliers\/[^/]+\/ledger$/.test(path)) {
    const view = await buildSupplierDetail(path.split('/')[2]);
    if (view) return envelope('Supplier ledger fetched', view.ledger);
    const ledger = await supplierLedger(path.split('/')[2]);
    if (ledger) return ledger;
  }
  if (/^\/suppliers\/[^/]+\/purchase-history$/.test(path)) {
    const view = await buildSupplierDetail(path.split('/')[2]);
    if (view) {
      return envelope('Supplier purchase history fetched', paginate(filterSupplierPurchases(view.purchases, params), params));
    }
  }
  if (/^\/suppliers\/[^/]+\/payment-history$/.test(path)) {
    const view = await buildSupplierDetail(path.split('/')[2]);
    if (view) return envelope('Supplier payment history fetched', paginate(view.payments, params));
  }
  if (/^\/accounts\/[^/]+\/ledger$/.test(path)) {
    const view = await buildAccountDetail(path.split('/')[2]);
    if (view) return envelope('Account ledger fetched', { account: view.account, summary: view.summary });
  }
  if (/^\/accounts\/[^/]+\/transactions$/.test(path)) {
    const view = await buildAccountDetail(path.split('/')[2]);
    if (view) {
      return envelope('Account transactions fetched', paginate(filterAccountTransactions(view.transactions, params), params));
    }
  }
  if (path === '/customers' && (await allCustomers()).length) {
    const rows = filterCustomers(await allCustomers(), params);
    return envelope('Customers fetched', paginate(rows.map(rowRecord), params));
  }
  if (path === '/suppliers') {
    const localRows = filterSuppliers(await allSuppliers(), params);
    const listed = await db.snapshots.get(cacheKey(config));
    const snapItems = Array.isArray(listed?.envelope?.data?.items) ? listed.envelope.data.items : [];
    if (localRows.length || snapItems.length) {
      const covered = new Set();
      for (const row of await allSuppliers()) {
        if (row.serverId) covered.add(String(row.serverId));
        const recordId = rowRecord(row)._id;
        if (recordId) covered.add(String(recordId));
      }
      const extras = filterSuppliers(
        snapItems
          .filter((item) => item?._id && !covered.has(String(item._id)))
          .map((item) => ({ record: item })),
        params,
      ).map(rowRecord);
      const items = [...localRows.map(rowRecord), ...extras];
      if (items.length) return envelope('Suppliers fetched', paginate(items, params));
    }
  }
  if (path === '/accounts') {
    const localRows = filterAccounts(await allAccounts(), params);
    const listed = await db.snapshots.get(cacheKey(config));
    const snapItems = Array.isArray(listed?.envelope?.data?.items) ? listed.envelope.data.items : [];
    if (localRows.length || snapItems.length) {
      const covered = new Set();
      for (const row of await allAccounts()) {
        if (row.serverId) covered.add(String(row.serverId));
        const recordId = rowRecord(row)._id;
        if (recordId) covered.add(String(recordId));
      }
      const extras = filterAccounts(
        snapItems
          .filter((item) => item?._id && !covered.has(String(item._id)))
          .map((item) => ({ record: item })),
        params,
      ).map(rowRecord);
      const rawItems = [...localRows.map(rowRecord), ...extras];
      const items = await adjustAccountMoney(rawItems);
      if (items.length) {
        return envelope('Accounts fetched', {
          ...paginate(items, params),
          summary: accountListSummary(items),
        });
      }
    }
  }
  if (path === '/sales' && (await allSales()).length) {
    const rows = filterSales(await withPendingSalePayments(await allSales()), params);
    const records = sortSaleRecords(rows.map(rowRecord));
    return envelope('Sales fetched', {
      ...paginate(records, params),
      summary: salesListSummary(records),
    });
  }
  if (path === '/storage-tanks/dashboard') {
    const listed = await db.snapshots.get(cacheKey(config));
    const snaps = await db.snapshots.toArray();
    const cached = listed?.envelope?.data
      || snaps.find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data
      || null;
    const base = await restoreServerTankKg(cached || await tankSnapshot());
    if (!base) return null;
    const data = await withTankActivity(base);
    return listed?.envelope ? { ...listed.envelope, data } : envelope('Storage tank fetched', data);
  }
  if (path === '/dashboard/operations') {
    const listed = await db.snapshots.get(cacheKey(config));
    const snaps = await db.snapshots.toArray();
    const cached = listed?.envelope?.data || operationsForDays(snaps, params.days);
    if (!cached) return null;
    const data = await withDashboardActivity(cached);
    return listed?.envelope ? { ...listed.envelope, data } : envelope('Operations overview fetched', data);
  }
  if (path === '/dashboard/inventory-alerts') {
    const listed = await db.snapshots.get(cacheKey(config));
    const snaps = await db.snapshots.toArray();
    const cached = listed?.envelope?.data
      || snaps.find((snap) => snap.path === '/dashboard/inventory-alerts')?.envelope?.data
      || null;
    if (!cached) return null;
    const data = await withInventoryAlerts(cached, params.limit || params.alertLimit || 10);
    return listed?.envelope ? { ...listed.envelope, data } : envelope('Inventory alerts fetched', data);
  }
  if (path === '/gas-leaks') {
    const localRows = await allGasLeaks();
    const covered = new Set();
    const records = [];
    for (const row of localRows) {
      const record = rowRecord(row);
      if (record._id) covered.add(String(record._id));
      if (row.serverId) covered.add(String(row.serverId));
      records.push(record);
    }
    const snaps = await db.snapshots.toArray();
    for (const snap of snaps) {
      if (snap.path !== '/gas-leaks') continue;
      for (const item of snap.envelope?.data?.items || []) {
        if (!item?._id || covered.has(String(item._id))) continue;
        covered.add(String(item._id));
        records.push(item);
      }
    }
    const search = String(params.search || '').trim().toLowerCase();
    const filtered = records
      .filter((record) => !search || [record.leakNumber, record.remarks].some((value) => includesText(value, search)))
      .sort((left, right) => new Date(right.leakedAt || 0) - new Date(left.leakedAt || 0));
    return envelope('Gas leaks fetched', paginate(filtered, params));
  }
  if (path === '/gas-reserves') {
    const localRows = await allGasReserves();
    const covered = new Set();
    const records = [];
    for (const row of localRows) {
      const record = rowRecord(row);
      if (record._id) covered.add(String(record._id));
      if (row.serverId) covered.add(String(row.serverId));
      records.push(record);
    }
    const snaps = await db.snapshots.toArray();
    for (const snap of snaps) {
      if (snap.path !== '/gas-reserves') continue;
      for (const item of snap.envelope?.data?.items || []) {
        if (!item?._id || covered.has(String(item._id))) continue;
        covered.add(String(item._id));
        records.push(item);
      }
    }
    const search = String(params.search || '').trim().toLowerCase();
    const filtered = records
      .filter((record) => !search || [record.reserveNumber, record.remarks].some((value) => includesText(value, search)))
      .sort((left, right) => new Date(right.reservedAt || 0) - new Date(left.reservedAt || 0));
    return envelope('Gas reserves fetched', paginate(filtered, params));
  }
  if (path === '/lpg-receipts') {
    const localRows = await allLpgReceipts();
    const snaps = await db.snapshots.toArray();
    const cached = [];
    const covered = new Set();
    for (const row of localRows) {
      if (row.serverId) covered.add(String(row.serverId));
      const recordId = rowRecord(row)._id;
      if (recordId) covered.add(String(recordId));
    }
    for (const snap of snaps) {
      if (snap.path !== '/lpg-receipts') continue;
      for (const item of snap.envelope?.data?.items || []) {
        if (!item?._id || covered.has(String(item._id))) continue;
        covered.add(String(item._id));
        cached.push({ record: item, syncStatus: 'synced' });
      }
    }
    const listed = sortReceiptRecords(filterReceipts([...localRows, ...cached], params).map(rowRecord));
    const people = await knownEmployees();
    const records = [];
    for (const record of listed) {
      records.push(await withStaffNames({
        ...record,
        supplierName: record.supplierName || record.supplier?.supplierName || await lookupSupplierName(record.supplierId),
        receiptStatusLabel: record.receiptStatusLabel || (record.receiptStatus === 'pending' ? 'Pending' : 'Confirmed'),
      }, people));
    }
    const filtered = Boolean(params.search || params.receiptStatus || params.supplierId || params.paymentStatus || params.date || params.startDate || params.endDate);
    const cachedList = filtered ? null : cachedReceiptList(snaps);
    const savedCount = records.filter((record) => !isOfflineReceipt(record)).length;
    const complete = !cachedList || savedCount >= (cachedList.pagination?.total || 0);
    const changes = localRows.filter((row) => row.syncStatus !== 'synced').map((row) => receiptChange(row));
    const summary = !filtered && cachedList?.summary && !complete
      ? applyReceiptSummary(cachedList.summary, changes)
      : receiptListSummary(records, params);
    return envelope('LPG receipts fetched', {
      ...paginate(records, params),
      summary,
      meta: { statuses: RECEIPT_STATUSES },
    });
  }
  if (path === '/filling-batches') {
    const localRows = await allFillingBatches();
    const snaps = await db.snapshots.toArray();
    const cached = [];
    const covered = new Set();
    for (const row of localRows) {
      if (row.serverId) covered.add(String(row.serverId));
      const recordId = rowRecord(row)._id;
      if (recordId) covered.add(String(recordId));
    }
    for (const snap of snaps) {
      if (snap.path !== '/filling-batches') continue;
      for (const item of snap.envelope?.data?.items || []) {
        if (!item?._id || covered.has(String(item._id))) continue;
        covered.add(String(item._id));
        cached.push({ record: item, syncStatus: 'synced' });
      }
    }
    const tank = snaps.find((snap) => snap.path === '/storage-tanks/dashboard')?.envelope?.data || {};
    const types = [...((await fillingCatalog()).cylinderTypes || []), ...(await cachedCylinderTypeItems())];
    const people = await knownEmployees();
    const listedFills = sortFillingRecords(filterFillingBatches([...localRows, ...cached], params).map((row) => {
      const record = rowRecord(row);
      const presented = presentDashboardBatch(record, types);
      return {
        ...record,
        sourceTankName: record.sourceTankName || record.tank?.tankName || tank.tankName || '',
        cylinderTypeName: record.cylinderTypeName || presented.typeName,
        operatorName: record.operatorName || record.operator?.fullName || record.operator?.displayName || '',
        cylinderCount: Number(record.cylinderCount) || presented.cylinderCount,
        batchStatusLabel: record.batchStatusLabel || (record.batchStatus === 'pending' ? 'Pending' : 'Completed'),
      };
    }));
    const records = [];
    for (const record of listedFills) records.push(await withStaffNames(record, people));
    const filtered = Boolean(params.search || params.batchStatus || params.date || params.startDate || params.endDate);
    const cachedSummary = filtered ? null : cachedFillingSummary(snaps);
    const changes = localRows
      .filter((row) => row.syncStatus !== 'synced')
      .map(fillingChange);
    return envelope('Filling batches fetched', {
      ...paginate(records, params),
      summary: cachedSummary ? applyFillingSummary(cachedSummary, changes) : fillingListSummary(records),
      meta: { statuses: FILLING_STATUSES },
    });
  }
  if (path === '/employees') {
    const localRows = await allEmployees();
    const cached = (await cachedEmployeeItems())
      .filter((item) => !localRows.some((row) => sameParty(row.serverId, item._id) || sameParty(rowRecord(row)._id, item._id)))
      .map((item) => ({ record: item, syncStatus: 'synced' }));
    const records = sortEmployeeRecords(filterEmployees([...localRows, ...cached], params).map(rowRecord));
    return envelope('Employees fetched', {
      ...paginate(records, params),
      meta: { departments: EMPLOYEE_DEPARTMENTS, statuses: EMPLOYEE_STATUSES },
    });
  }
  if (path === '/cylinder-types') {
    const localRows = await allCylinderTypes();
    const cached = (await cachedCylinderTypeItems())
      .filter((item) => !localRows.some((row) => sameParty(row.serverId, item._id) || sameParty(rowRecord(row)._id, item._id)))
      .map((item) => ({ record: item, syncStatus: 'synced' }));
    const records = sortCylinderTypeRecords(filterCylinderTypes([...localRows, ...cached], params).map(rowRecord));
    return envelope('Cylinder types fetched', {
      ...paginate(records, params),
      meta: cylinderTypeFormOptionsData(),
    });
  }
  if (path === '/assets') {
    const people = await knownEmployees();
    const listedAssets = sortOfflineFirst(
      filterAssets(unionWithCache(await allAssets(), await cachedListItems('/assets')), params).map(rowRecord),
      'assetCode',
    );
    const records = [];
    for (const record of listedAssets) records.push(await withStaffNames(record, people));
    return envelope('Assets fetched', {
      ...paginate(records, params),
      summary: assetListSummary(records),
      meta: {
        assetCategories: optionList(ASSET_CATEGORIES),
        assetStatuses: optionList(ASSET_STATUSES),
      },
    });
  }
  if (path === '/expenses') {
    const people = await knownEmployees();
    const source = unionWithCache(await allExpenses(), await cachedListItems('/expenses'));
    const listedExpenses = sortOfflineFirst(
      filterExpenses(source, params).map(rowRecord),
      'expenseNumber',
    );
    const trendRecords = filterExpenses(source, {
      expenseCategoryId: params.expenseCategoryId,
      paymentMethod: params.paymentMethod,
      expenseStatus: params.expenseStatus,
      status: params.status,
    }).map(rowRecord);
    const records = [];
    for (const record of listedExpenses) records.push(await withStaffNames(record, people));
    return envelope('Expenses fetched', {
      ...paginate(records, params),
      summary: expenseListSummary(listedExpenses),
      trend: buildExpenseMonthTrend(trendRecords),
      meta: {
        statuses: EXPENSE_STATUSES,
        paymentMethods: PAYMENT_METHOD_OPTIONS,
        categories: await expenseCategoryChoices(),
      },
    });
  }
  if (path === '/maintenance-records') {
    const people = await knownEmployees();
    const listedMaintenance = sortOfflineFirst(
      filterMaintenance(unionWithCache(await allMaintenanceRecords(), await cachedListItems('/maintenance-records')), params).map(rowRecord),
      'maintenanceNumber',
    );
    const records = [];
    for (const record of listedMaintenance) records.push(await withStaffNames(record, people));
    return envelope('Maintenance records fetched', {
      ...paginate(records, params),
      meta: { maintenanceTypes: MAINTENANCE_TYPES },
    });
  }
  if (path === '/payments') {
    const localRows = await allPayments();
    const cached = await cachedListItems('/payments');
    const covered = new Set();
    for (const row of localRows) {
      if (row.serverId) covered.add(String(row.serverId));
      const recordId = rowRecord(row)._id;
      if (recordId) covered.add(String(recordId));
    }
    const extras = cached
      .filter((item) => item?._id && !covered.has(String(item._id)))
      .map((item) => ({ record: item, syncStatus: 'synced', origin: 'server', localId: String(item._id), serverId: String(item._id) }));
    const source = [...localRows, ...extras];
    if (source.length) {
      const rows = filterPayments(source, params).filter((row) => keepPaymentRow(row, source));
      return envelope('Payments fetched', paginate(sortPaymentRecords(rows.map(paymentListRecord)), params));
    }
  }

  const snap = await db.snapshots.get(cacheKey(config));
  if (!snap?.envelope) {
    const storedDetail = await storedOperationDetail(path);
    if (storedDetail) return storedDetail;
    if (/^\/suppliers\/[^/]+\/ledger$/.test(path)) {
      const ledger = await supplierLedger(path.split('/')[2]);
      if (ledger) return ledger;
    }
    if (/^\/accounts\/[^/]+\/ledger$/.test(path)) {
      const ledger = await accountLedger(path.split('/')[2]);
      if (ledger) return ledger;
    }
    if (/^\/accounts\/[^/]+\/transactions$/.test(path)) {
      const accountId = path.split('/')[2];
      const account = await findAccount(accountId);
      if (account && account.syncStatus !== 'synced') {
        const data = await withPendingAccountTransactions({
          account: rowRecord(account),
          items: [],
          pagination: { total: 0, page: Number(params.page) || 1, limit: Number(params.limit) || 20 },
        }, accountId, params);
        return envelope('Account transactions fetched', data);
      }
    }
    if (path === '/accounts/form-options') {
      const parents = (await allAccounts()).map(rowRecord);
      return envelope('Account form options fetched', accountFormOptionsData(parents));
    }
    if (path === '/employees/form-options') {
      return envelope('Employee form options fetched', await employeeFormOptions());
    }
    if (path === '/cylinder-types/form-options') {
      return envelope('Cylinder type form options fetched', cylinderTypeFormOptionsData());
    }
    if (path === '/assets/form-options') {
      return envelope('Asset form options fetched', await assetFormOptionsData());
    }
    if (path === '/expenses/form-options') {
      return envelope('Expense form options fetched', await expenseFormOptionsData());
    }
    if (path === '/maintenance-records/form-options') {
      return envelope('Maintenance form options fetched', await maintenanceFormOptionsData());
    }
    if (path === '/payments/form-options') {
      const data = await withPaymentParty(await withPendingParties(await paymentFormBase()), params);
      return envelope('Payment form options fetched', data);
    }
    return null;
  }
  const data = await withPendingParties(snap.envelope.data);
  if (path === '/payments/form-options' && (params.customerId || params.supplierId)) {
    Object.assign(data, await withPaymentParty(data, params));
  }
  if (path === '/filling-batches/form-options' || path === '/lpg-receipts/form-options') {
    const adjusted = await withTankReservation(data);
    const withEmployees = await withPendingEmployees(adjusted);
    const withTypes = await withPendingCylinderTypes(withEmployees);
    Object.assign(data, withTypes);
  }
  if (path === '/assets/form-options' || path === '/expenses/form-options' || path === '/maintenance-records/form-options') {
    const fresh = path === '/assets/form-options'
      ? await assetFormOptionsData()
      : path === '/expenses/form-options'
        ? await expenseFormOptionsData()
        : await maintenanceFormOptionsData();
    data.employees = fresh.employees;
    data.accounts = fresh.accounts;
    if (path === '/assets/form-options') data.nextAssetCode = fresh.nextAssetCode;
    if (path === '/expenses/form-options') data.nextExpenseNumber = fresh.nextExpenseNumber;
    if (fresh.categories?.length) data.categories = fresh.categories;
    if (fresh.assets) data.assets = fresh.assets;
    data.assetCategories = data.assetCategories || fresh.assetCategories;
    data.assetStatuses = data.assetStatuses || fresh.assetStatuses;
    data.depreciationMethods = data.depreciationMethods || fresh.depreciationMethods;
    data.paymentMethods = data.paymentMethods || fresh.paymentMethods;
    data.statuses = data.statuses || fresh.statuses;
    data.maintenanceTypes = data.maintenanceTypes || fresh.maintenanceTypes;
  }
  if (path === '/employees/form-options') {
    data.nextEmployeeCode = await peekNextEmployeeCode();
    data.departments = data.departments?.length ? data.departments : EMPLOYEE_DEPARTMENTS;
    data.genders = data.genders?.length ? data.genders : EMPLOYEE_GENDERS;
    data.statuses = data.statuses?.length ? data.statuses : EMPLOYEE_STATUSES;
  }
  if (path === '/sales/form-options') {
    const pending = (await allCustomers()).filter((row) => row.syncStatus !== 'synced');
    const extras = pending.map((row) => {
      const record = rowRecord(row);
      return { ...record, label: `${record.customerCode} – ${record.customerName}` };
    });
    const seen = new Set((data.customers || []).map((customer) => String(customer._id)));
    data.customers = [...extras.filter((customer) => !seen.has(String(customer._id))), ...(data.customers || [])];
    data.customers = (await withSaleCustomerBalances(data)).customers;
  }
  if (/^\/accounts\/[^/]+\/ledger$/.test(path)) {
    return { ...snap.envelope, data: await withPendingAccountLedger(data, path.split('/')[2]) };
  }
  if (/^\/accounts\/[^/]+\/transactions$/.test(path)) {
    return { ...snap.envelope, data: await withPendingAccountTransactions(data, path.split('/')[2], params) };
  }
  return { ...snap.envelope, data: await withPendingCylinderTypes(data) };
}

export async function serveWrite(config) {
  const path = requestPath(config);
  const method = requestMethod(config);
  const payload = bodyOf(config);
  if (method === 'post' && path === '/customers') return queueCustomerCreate(payload);
  if (method === 'patch' && /^\/customers\/[^/]+$/.test(path)) {
    return queueCustomerUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/suppliers') return queueSupplierCreate(payload);
  if (method === 'patch' && /^\/suppliers\/[^/]+$/.test(path)) {
    return queueSupplierUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/cylinder-types') return queueCylinderTypeCreate(payload);
  if (method === 'patch' && /^\/cylinder-types\/[^/]+$/.test(path)) {
    return queueCylinderTypeUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/employees') return queueEmployeeCreate(payload);
  if (method === 'patch' && /^\/employees\/[^/]+$/.test(path)) {
    return queueEmployeeUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/assets') return queueAssetCreate(payload);
  if (method === 'patch' && /^\/assets\/[^/]+$/.test(path)) {
    return queueAssetUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/expenses') return queueExpenseCreate(payload);
  if (method === 'patch' && /^\/expenses\/[^/]+$/.test(path)) {
    return queueExpenseUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/maintenance-records') return queueMaintenanceCreate(payload);
  if (method === 'patch' && /^\/maintenance-records\/[^/]+$/.test(path)) {
    return queueMaintenanceUpdate(path.split('/')[2], payload);
  }
  if (method === 'delete' && /^\/employees\/[^/]+$/.test(path)) {
    const existing = await findEmployee(path.split('/')[2]);
    if (!existing || existing.serverId) {
      throw offlineReject('This action needs an internet connection. Nothing was saved.');
    }
    const queue = await db.queue.toArray();
    const related = queue.filter((item) => item.localId === existing.localId || (item.dependsOn || []).includes(existing.localId));
    if (related.length) await db.queue.bulkDelete(related.map((item) => item.operationId));
    await db.employees.delete(existing.localId);
    emitSync();
    return envelope('Employee removed from this computer', { _id: existing.localId });
  }
  if (method === 'post' && path === '/accounts') return queueAccountCreate(payload);
  if (method === 'patch' && /^\/accounts\/[^/]+$/.test(path)) {
    return queueAccountUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/gas-reserves') return queueGasReserveCreate(payload);
  if (method === 'patch' && /^\/gas-reserves\/[^/]+$/.test(path)) {
    return queueGasReserveUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/gas-leaks') return queueGasLeakCreate(payload);
  if (method === 'patch' && /^\/gas-leaks\/[^/]+$/.test(path)) {
    return queueGasLeakUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/lpg-receipts') return queueReceiptCreate(payload);
  if (method === 'patch' && /^\/lpg-receipts\/[^/]+$/.test(path)) {
    return queueReceiptUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/filling-batches') return queueFillingCreate(payload);
  if (method === 'patch' && /^\/filling-batches\/[^/]+$/.test(path)) {
    return queueFillingUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/sales') return queueSaleCreate(payload);
  if (method === 'patch' && /^\/sales\/[^/]+$/.test(path)) {
    return queueSaleUpdate(path.split('/')[2], payload);
  }
  if (method === 'post' && path === '/payments') return queuePaymentCreate(payload);
  if (method === 'delete' && /^\/(assets|expenses)\/[^/]+$/.test(path)) {
    const id = path.split('/')[2];
    const existing = path.startsWith('/assets/') ? await findAsset(id) : await findExpense(id);
    if (!existing || existing.serverId) {
      throw offlineReject('This action needs an internet connection. Nothing was saved.');
    }
    const table = path.startsWith('/assets/') ? db.assets : db.expenses;
    const queue = await db.queue.toArray();
    const related = queue.filter((item) => item.localId === existing.localId || (item.dependsOn || []).includes(existing.localId));
    if (related.length) await db.queue.bulkDelete(related.map((item) => item.operationId));
    await table.delete(existing.localId);
    emitSync();
    return envelope('Removed from this computer', { _id: existing.localId });
  }
  throw offlineReject('This action needs an internet connection. Nothing was saved.');
}

export async function rememberOnlineResponse(config, payload) {
  try {
    await rememberSnapshot(config, payload);
  } catch {
    // A cache miss must not fail a successful online request.
  }
}

export async function mergePendingIntoResponse(config, payload) {
  if (requestMethod(config) !== 'get' || !payload?.data) return payload;
  const path = requestPath(config);
  if (path === '/storage-tanks/dashboard') {
    return { ...payload, data: await withTankActivity(payload.data) };
  }
  if (path === '/dashboard/operations') {
    return { ...payload, data: await withDashboardActivity(payload.data) };
  }
  if (path === '/dashboard/inventory-alerts') {
    return {
      ...payload,
      data: await withInventoryAlerts(payload.data, paramsOf(config).limit || paramsOf(config).alertLimit || 10),
    };
  }
  if (/^\/customers\/[^/]+\/ledger$/.test(path)) {
    const view = await buildCustomerDetail(path.split('/')[2], { ledger: payload.data });
    if (view) return { ...payload, data: view.ledger };
  }
  if (/^\/customers\/[^/]+\/sales-history$/.test(path)) {
    const params = paramsOf(config);
    const serverItems = payload.data?.items || [];
    const view = await buildCustomerDetail(path.split('/')[2]);
    const payments = view?.payments || [];
    const items = serverItems.map((sale) => presentCustomerSale(sale, payments));
    const provisional = view
      ? filterCustomerSales((view.sales || []).filter((sale) => sale.provisional), params)
      : [];
    return { ...payload, data: withServerHistoryPage({ ...payload.data, items }, provisional) };
  }
  if (/^\/customers\/[^/]+\/payment-history$/.test(path)) {
    const serverItems = payload.data?.items || [];
    const view = await buildCustomerDetail(path.split('/')[2]);
    const items = serverItems.map((payment) => presentCustomerPayment(payment, payment.balanceAfter));
    const provisional = (view?.payments || []).filter((payment) => payment.provisional);
    return { ...payload, data: withServerHistoryPage({ ...payload.data, items }, provisional) };
  }
  if (/^\/suppliers\/[^/]+\/ledger$/.test(path)) {
    const view = await buildSupplierDetail(path.split('/')[2], { ledger: payload.data });
    if (view) return { ...payload, data: view.ledger };
  }
  if (/^\/suppliers\/[^/]+\/purchase-history$/.test(path)) {
    const params = paramsOf(config);
    const serverItems = payload.data?.items || [];
    const view = await buildSupplierDetail(path.split('/')[2]);
    const items = serverItems.map((purchase) => presentSupplierPurchase(purchase, null));
    const provisional = view
      ? filterSupplierPurchases((view.purchases || []).filter((purchase) => purchase.provisional), params)
      : [];
    return { ...payload, data: withServerHistoryPage({ ...payload.data, items }, provisional) };
  }
  if (/^\/suppliers\/[^/]+\/payment-history$/.test(path)) {
    const serverItems = payload.data?.items || [];
    const view = await buildSupplierDetail(path.split('/')[2]);
    const items = serverItems.map((payment) => presentCustomerPayment(payment, payment.balanceAfter));
    const provisional = (view?.payments || []).filter((payment) => payment.provisional);
    return { ...payload, data: withServerHistoryPage({ ...payload.data, items }, provisional) };
  }
  if (path === '/assets/form-options' || path === '/expenses/form-options' || path === '/maintenance-records/form-options') {
    const fresh = path === '/assets/form-options'
      ? await assetFormOptionsData()
      : path === '/expenses/form-options'
        ? await expenseFormOptionsData()
        : await maintenanceFormOptionsData();
    return {
      ...payload,
      data: {
        ...fresh,
        ...payload.data,
        employees: fresh.employees,
        accounts: fresh.accounts,
        ...(path === '/assets/form-options' ? { nextAssetCode: fresh.nextAssetCode } : {}),
        ...(path === '/expenses/form-options' ? { nextExpenseNumber: fresh.nextExpenseNumber } : {}),
        ...(fresh.categories?.length ? { categories: fresh.categories } : {}),
        ...(fresh.assets ? { assets: fresh.assets } : {}),
      },
    };
  }
  if (/^\/employees\/[^/]+$/.test(path)) {
    const local = await findEmployee(path.split('/')[2]);
    if (local && local.syncStatus !== 'synced') {
      return {
        ...payload,
        data: { ...rowRecord(local), form: payload.data.form || employeeFormOptionsData() },
      };
    }
  }
  if (/^\/cylinder-types\/[^/]+$/.test(path) && !path.endsWith('/form-options')) {
    const local = await findCylinderType(path.split('/')[2]);
    if (local && local.syncStatus !== 'synced') {
      return {
        ...payload,
        data: { ...rowRecord(local), form: payload.data?.form || cylinderTypeFormOptionsData() },
      };
    }
  }
  const params = paramsOf(config);
  if (!['/customers', '/suppliers', '/accounts', '/employees', '/cylinder-types', '/assets', '/expenses', '/maintenance-records', '/sales', '/payments', '/filling-batches', '/lpg-receipts'].includes(path) || !Array.isArray(payload.data.items)) {
    const data = await withPendingParties(payload.data);
    if (path === '/payments/form-options' && (params.customerId || params.supplierId)) {
      return { ...payload, data: await withPaymentParty(data, params, { preferLive: true }) };
    }
    if (path === '/filling-batches/form-options' || path === '/lpg-receipts/form-options') {
      const adjusted = await withTankReservation(data);
      return { ...payload, data: await withPendingCylinderTypes(await withPendingEmployees(adjusted)) };
    }
    if (path === '/employees/form-options') data.nextEmployeeCode = await peekNextEmployeeCode();
    if (path === '/sales/form-options') {
      data.customers = (await withSaleCustomerBalances(data, { preferLive: true })).customers;
    }
    if (/^\/accounts\/[^/]+\/ledger$/.test(path)) {
      const view = await buildAccountDetail(path.split('/')[2], { ledger: data });
      if (view) return { ...payload, data: { account: view.account, summary: view.summary } };
    }
    if (/^\/accounts\/[^/]+\/transactions$/.test(path)) {
      const view = await buildAccountDetail(path.split('/')[2], { transactions: data?.items || [] });
      if (view) return { ...payload, data: paginate(filterAccountTransactions(view.transactions, params), params) };
    }
    return { ...payload, data: await withPendingCylinderTypes(data) };
  }
  const table = path === '/customers' ? filterCustomers(await allCustomers(), params)
    : path === '/suppliers' ? filterSuppliers(await allSuppliers(), params)
      : path === '/accounts' ? filterAccounts(await allAccounts(), params)
        : path === '/employees' ? filterEmployees(await allEmployees(), params)
          : path === '/cylinder-types' ? filterCylinderTypes(await allCylinderTypes(), params)
        : path === '/assets' ? filterAssets(await allAssets(), params)
          : path === '/expenses' ? filterExpenses(await allExpenses(), params)
            : path === '/maintenance-records' ? filterMaintenance(await allMaintenanceRecords(), params)
        : path === '/sales' ? filterSales(await allSales(), params)
          : path === '/filling-batches' ? filterFillingBatches(await allFillingBatches(), params)
            : path === '/lpg-receipts' ? filterReceipts(await allLpgReceipts(), params)
            : filterPayments(await allPayments(), params);
  const saleEffects = path === '/sales' ? await pendingSalePaymentEffects() : null;
  if (saleEffects?.totals?.size && Array.isArray(payload.data?.items)) {
    payload = {
      ...payload,
      data: {
        ...payload.data,
        items: payload.data.items.map((item) => applyPaymentToSale(item, effectForSale({ localId: item._id, serverId: item._id, record: item }, saleEffects))),
      },
    };
  }
  const pending = table
    .filter((row) => row.syncStatus !== 'synced' && (row.origin !== 'sale-receipt' || (path === '/payments' && keepPaymentRow(row, table))))
    .map((row) => {
      if (path === '/payments') return paymentListRecord(row);
      if (path === '/sales') return applyPaymentToSale(rowRecord(row), effectForSale(row, saleEffects));
      return rowRecord(row);
    });
  if (!pending.length || Number(params.page || 1) !== 1) {
    if (path === '/sales' && saleEffects?.totals?.size && Number(params.page || 1) === 1 && payload.data?.summary) {
      const relief = saleCreditRelief(saleEffects, { customerId: params.customerId });
      payload = {
        ...payload,
        data: {
          ...payload.data,
          summary: {
            ...payload.data.summary,
            pendingCreditAmount: roundMoney((Number(payload.data.summary.pendingCreditAmount) || 0) - relief),
          },
        },
      };
    }
    return payload;
  }
  const seen = new Set(payload.data.items.map((item) => String(item._id)));
  const extras = pending.filter((item) => !seen.has(String(item._id)));
  const replaced = payload.data.items.map((item) => (
    pending.find((row) => String(row._id) === String(item._id)) || item
  ));
  const summary = payload.data.summary;
  const freshReceipts = path === '/lpg-receipts'
    ? extras.filter((receipt) => String(receipt._id || '').startsWith('local_') || String(receipt.receiptNumber || '').startsWith('OFF-'))
    : [];
  const receiptMonthStart = new Date();
  receiptMonthStart.setDate(1);
  receiptMonthStart.setHours(0, 0, 0, 0);
  const monthReceipts = params.date || params.startDate || params.endDate
    ? freshReceipts
    : freshReceipts.filter((receipt) => new Date(receipt.receivedAt || 0) >= receiptMonthStart);
  const freshFills = path === '/filling-batches'
    ? extras.filter((batch) => String(batch._id || '').startsWith('local_') || String(batch.batchNumber || '').startsWith('OFF-'))
    : [];
  const completedFills = freshFills.filter((batch) => batch.batchStatus !== 'pending');
  const freshSales = path === '/sales'
    ? extras.filter((sale) => String(sale._id || '').startsWith('local_') || String(sale.invoiceNumber || '').startsWith('OFF-'))
    : [];
  const countedSales = freshSales.filter((sale) => sale.saleStatus !== 'cancelled' && sale.saleStatus !== 'draft');
  const saleAmount = (sale) => Number(sale.totalAmount) || 0;
  const isCreditSale = (sale) => sale.saleType === 'credit' || sale.type === 'credit';
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todaySales = countedSales.filter((sale) => new Date(sale.invoiceDate || sale.createdAt || 0) >= todayStart);
  const existingSaleRelief = saleCreditRelief(saleEffects, {
    ignoreIds: countedSales.map((sale) => sale._id),
    customerId: params.customerId,
  });
  const nextSummary = path === '/lpg-receipts' && summary ? {
    ...summary,
    thisMonthReceipts: (summary.thisMonthReceipts || 0) + monthReceipts.length,
    thisMonthQuantityKg: roundMoney((summary.thisMonthQuantityKg || 0) + monthReceipts.reduce((sum, receipt) => sum + (Number(receipt.receivedQuantityKg) || 0), 0)),
    thisMonthPurchaseCost: roundMoney((summary.thisMonthPurchaseCost || 0) + monthReceipts.reduce((sum, receipt) => sum + (Number(receipt.totalPurchaseAmount) || 0), 0)),
    pendingReceipts: (summary.pendingReceipts || 0) + freshReceipts.filter((receipt) => receipt.receiptStatus === 'pending').length,
  } : path === '/filling-batches' && summary ? {
    ...summary,
    totalBatches: (summary.totalBatches || 0) + freshFills.length,
    totalQuantityKg: roundMoney((summary.totalQuantityKg || 0) + completedFills.reduce((sum, batch) => sum + (Number(batch.actualLpgUsedKg) || 0), 0)),
    totalResidualRecoveredKg: roundMoney((summary.totalResidualRecoveredKg || 0) + completedFills.reduce((sum, batch) => sum + (Number(batch.residualRecoveredKg) || 0), 0)),
    totalReserveGasKg: roundMoney((summary.totalReserveGasKg || 0) + completedFills.reduce((sum, batch) => sum + (Number(batch.reserveGasKg) || 0), 0)),
    completed: (summary.completed || 0) + completedFills.length,
    pending: (summary.pending || 0) + freshFills.filter((batch) => batch.batchStatus === 'pending').length,
  } : path === '/sales' && summary ? {
    ...summary,
    totalSalesAmount: roundMoney((summary.totalSalesAmount || 0) + countedSales.reduce((sum, sale) => sum + saleAmount(sale), 0)),
    totalSalesCount: (summary.totalSalesCount || 0) + countedSales.length,
    todaySalesAmount: roundMoney((summary.todaySalesAmount || 0) + todaySales.reduce((sum, sale) => sum + saleAmount(sale), 0)),
    todaySalesCount: (summary.todaySalesCount || 0) + todaySales.length,
    cashSalesAmount: roundMoney((summary.cashSalesAmount || 0) + countedSales.filter((sale) => !isCreditSale(sale)).reduce((sum, sale) => sum + saleAmount(sale), 0)),
    cashSalesCount: (summary.cashSalesCount || 0) + countedSales.filter((sale) => !isCreditSale(sale)).length,
    creditSalesAmount: roundMoney((summary.creditSalesAmount || 0) + countedSales.filter(isCreditSale).reduce((sum, sale) => sum + saleAmount(sale), 0)),
    creditSalesCount: (summary.creditSalesCount || 0) + countedSales.filter(isCreditSale).length,
    pendingCreditAmount: roundMoney((summary.pendingCreditAmount || 0) - existingSaleRelief + countedSales.reduce((sum, sale) => sum + (Number(sale.outstandingAmount) || 0), 0)),
  } : path === '/accounts' && summary ? {
    ...summary,
    totalAccounts: (summary.totalAccounts || 0) + extras.length,
    activeAccounts: (summary.activeAccounts || 0) + extras.filter((account) => account.isActive !== false && !account.needsReview).length,
    totalOpeningBalance: roundMoney((summary.totalOpeningBalance || 0) + extras.reduce((sum, account) => sum + (Number(account.openingBalanceAmount) || 0), 0)),
    totalCurrentBalance: roundMoney((summary.totalCurrentBalance || 0) + extras.reduce((sum, account) => sum + (Number(account.currentBalanceAmount) || 0), 0)),
    needsReviewCount: (summary.needsReviewCount || 0) + extras.filter((account) => account.needsReview).length,
  } : summary;
  let listedItems = [...extras, ...replaced];
  let listedSummary = nextSummary;
  if (path === '/accounts') {
    listedItems = await adjustAccountMoney(listedItems);
    if (listedSummary) {
      listedSummary = {
        ...listedSummary,
        totalCurrentBalance: roundMoney((Number(listedSummary.totalCurrentBalance) || 0) - await totalPendingAccountOutflow()),
      };
    }
  }
  return {
    ...payload,
    data: {
      ...payload.data,
      items: listedItems,
      ...(listedSummary ? { summary: listedSummary } : {}),
      pagination: {
        ...payload.data.pagination,
        total: (payload.data.pagination?.total || payload.data.items.length) + (path === '/sales' ? freshSales.length : path === '/filling-batches' ? freshFills.length : path === '/lpg-receipts' ? freshReceipts.length : extras.length),
      },
    },
  };
}

async function patchAccountBalance(accountId, delta) {
  if (!accountId || !delta) return;
  for (const row of await db.accounts.toArray()) {
    if (!sameParty(row.serverId, accountId) && !sameParty(rowRecord(row)._id, accountId)) continue;
    const record = rowRecord(row);
    await db.accounts.put({
      ...row,
      record: {
        ...record,
        currentBalanceAmount: roundMoney((Number(record.currentBalanceAmount) || 0) + delta),
      },
    });
  }
  for (const snap of await db.snapshots.toArray()) {
    const data = snap.envelope?.data;
    if (!data) continue;
    let changed = false;
    const applyList = (list) => list.map((item) => {
      if (!sameParty(item?._id, accountId) || item.currentBalanceAmount == null) return item;
      changed = true;
      return { ...item, currentBalanceAmount: roundMoney((Number(item.currentBalanceAmount) || 0) + delta) };
    });
    const next = { ...data };
    if (Array.isArray(data.items)) next.items = applyList(data.items);
    if (Array.isArray(data.accounts)) next.accounts = applyList(data.accounts);
    if (data.accountCode && sameParty(data._id, accountId) && data.currentBalanceAmount != null) {
      next.currentBalanceAmount = roundMoney((Number(data.currentBalanceAmount) || 0) + delta);
      changed = true;
    }
    if (changed) await db.snapshots.put({ ...snap, envelope: { ...snap.envelope, data: next } });
  }
}

export async function applyServerResult(localId, entity, serverRecord) {
  const table = entity === 'customer' ? db.customers
    : entity === 'supplier' ? db.suppliers
      : entity === 'account' ? db.accounts
        : entity === 'employee' ? db.employees
          : entity === 'cylinderType' ? db.cylinderTypes
        : entity === 'asset' ? db.assets
          : entity === 'expense' ? db.expenses
            : entity === 'maintenance' ? db.maintenanceRecords
        : entity === 'sale' ? db.sales
          : entity === 'fillingBatch' ? db.fillingBatches
            : entity === 'lpgReceipt' ? db.lpgReceipts
            : entity === 'gasLeak' ? db.gasLeaks
            : entity === 'gasReserve' ? db.gasReserves
            : db.payments;
  const existing = await table.get(localId);
  if (!existing || !serverRecord?._id) return;
  const fillBefore = entity === 'fillingBatch'
    ? (existing.stockBaseline || (existing.syncStatus === 'synced' ? rowRecord(existing) : null))
    : null;
  const receiptBeforeKg = entity === 'lpgReceipt'
    ? receiptGasKg(existing.stockBaseline || (existing.syncStatus === 'synced' ? rowRecord(existing) : null))
    : 0;
  const leakBeforeKg = entity === 'gasLeak'
    ? Number((existing.stockBaseline || (existing.syncStatus === 'synced' ? rowRecord(existing) : null))?.leakQuantityKg) || 0
    : 0;
  const reserveBeforeKg = entity === 'gasReserve'
    ? Number((existing.stockBaseline || (existing.syncStatus === 'synced' ? rowRecord(existing) : null))?.reserveQuantityKg) || 0
    : 0;
  const saved = {
    ...existing,
    serverId: String(serverRecord._id),
    syncStatus: 'synced',
    record: { ...serverRecord, syncStatus: 'synced', provisional: false },
    updatedAt: new Date().toISOString(),
  };
  delete saved.stockBaseline;
  delete saved.moneyBaseline;
  await table.put(saved);
  if (entity === 'fillingBatch') await patchInventoryForFill(fillBefore, serverRecord);
  if (entity === 'lpgReceipt') await patchTankKg(receiptBeforeKg - receiptGasKg(serverRecord));
  if (entity === 'gasLeak') await patchTankKg((Number(serverRecord.leakQuantityKg) || 0) - leakBeforeKg);
  if (entity === 'gasReserve') await patchTankKg(reserveBeforeKg - (Number(serverRecord.reserveQuantityKg) || 0));
  if (entity === 'asset' || entity === 'expense' || entity === 'maintenance') {
    const before = existing.moneyBaseline || null;
    const previous = postedMoney(before, entity);
    const nextPosted = postedMoney(serverRecord, entity);
    if (previous.accountId && previous.amount) await patchAccountBalance(previous.accountId, previous.amount);
    if (nextPosted.accountId && nextPosted.amount) await patchAccountBalance(nextPosted.accountId, -nextPosted.amount);
  }
  if (entity === 'payment') {
    const payments = await allPayments();
    for (const payment of payments) {
      if (payment.origin === 'payment-split' && payment.splitGroupId === localId && payment.syncStatus !== 'synced') {
        await db.payments.put({
          ...payment,
          syncStatus: 'synced',
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }
  if (entity === 'sale') {
    const payments = await allPayments();
    for (const payment of payments) {
      if (payment.origin === 'sale-receipt' && payment.saleLocalId === localId) {
        await db.payments.put({
          ...payment,
          saleServerId: String(serverRecord._id),
          syncStatus: 'synced',
          updatedAt: new Date().toISOString(),
        });
      }
    }
  }
}

export async function getSyncSummary() {
  const queue = await db.queue.toArray();
  const pending = queue.filter((item) => item.status === 'pending' || item.status === 'syncing').length;
  const failed = queue.filter((item) => item.status === 'failed');
  const synced = queue.filter((item) => item.status === 'synced').length;
  const meta = await db.meta.get('sync');
  const auth = await db.meta.get('auth');
  return {
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    pending,
    failed,
    synced,
    lastSyncAt: meta?.lastSyncAt || null,
    authRequired: Boolean(auth?.required),
    syncing: Boolean(meta?.syncing),
  };
}

export async function retryOperation(operationId) {
  const row = await db.queue.get(operationId);
  if (!row) return;
  await db.queue.put({
    ...row,
    status: 'pending',
    lastError: '',
    updatedAt: new Date().toISOString(),
  });
  emitSync();
}

export async function discardPendingSale(localId) {
  const sale = await db.sales.get(localId);
  if (!sale || sale.serverId) return false;
  const queue = await db.queue.toArray();
  const related = queue.filter((item) => (
    item.localId === localId
    || item.saleLocalId === localId
    || (item.dependsOn || []).includes(localId)
  ));
  if (related.length) await db.queue.bulkDelete(related.map((item) => item.operationId));
  const payments = await db.payments.filter((payment) => payment.saleLocalId === localId).toArray();
  if (payments.length) await db.payments.bulkDelete(payments.map((payment) => payment.localId));
  await db.sales.delete(localId);
  emitSync();
  return true;
}

export async function discardFailedOperation(operationId) {
  const row = await db.queue.get(operationId);
  if (!row || row.status !== 'failed') return;
  const table = row.entity === 'customer' ? db.customers
    : row.entity === 'supplier' ? db.suppliers
      : row.entity === 'account' ? db.accounts
        : row.entity === 'employee' ? db.employees
          : row.entity === 'cylinderType' ? db.cylinderTypes
        : row.entity === 'asset' ? db.assets
          : row.entity === 'expense' ? db.expenses
            : row.entity === 'maintenance' ? db.maintenanceRecords
        : row.entity === 'sale' ? db.sales
          : row.entity === 'fillingBatch' ? db.fillingBatches
            : row.entity === 'lpgReceipt' ? db.lpgReceipts
            : row.entity === 'gasLeak' ? db.gasLeaks
            : row.entity === 'gasReserve' ? db.gasReserves
            : db.payments;
  const record = await table.get(row.localId);
  if (row.action === 'create' && record && !record.serverId) {
    await table.delete(row.localId);
    if (row.entity === 'sale') {
      const payments = await db.payments.filter((payment) => payment.saleLocalId === row.localId).toArray();
      await db.payments.bulkDelete(payments.map((payment) => payment.localId));
    }
  } else if (record?.serverId) {
    await table.put({ ...record, syncStatus: 'synced' });
  }
  await db.queue.delete(operationId);
  emitSync();
}

export async function exportOfflineBackup() {
  const payload = {
    exportedAt: new Date().toISOString(),
    customers: await db.customers.toArray(),
    suppliers: await db.suppliers.toArray(),
    accounts: await db.accounts.toArray(),
    employees: await db.employees.toArray(),
    cylinderTypes: await db.cylinderTypes.toArray(),
    assets: await db.assets.toArray(),
    expenses: await db.expenses.toArray(),
    maintenanceRecords: await db.maintenanceRecords.toArray(),
    sales: await db.sales.toArray(),
    payments: await db.payments.toArray(),
    fillingBatches: await db.fillingBatches.toArray(),
    lpgReceipts: await db.lpgReceipts.toArray(),
    gasLeaks: await db.gasLeaks.toArray(),
    gasReserves: await db.gasReserves.toArray(),
    queue: await db.queue.toArray(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `brother-lpg-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export async function markAuthRequired(required) {
  await db.meta.put({ key: 'auth', required: Boolean(required) });
  emitSync();
}

export async function markSyncMeta(patch) {
  const current = (await db.meta.get('sync')) || { key: 'sync' };
  await db.meta.put({ ...current, key: 'sync', ...patch });
  emitSync();
}

export function canQueueWrite(config) {
  const path = requestPath(config);
  const method = requestMethod(config);
  if (method === 'post' && ['/customers', '/suppliers', '/accounts', '/employees', '/cylinder-types', '/assets', '/expenses', '/maintenance-records', '/sales', '/payments', '/filling-batches', '/lpg-receipts'].includes(path)) return true;
  if (method === 'patch' && /^\/(customers|suppliers|accounts|employees|cylinder-types|assets|expenses|maintenance-records|sales|filling-batches|lpg-receipts)\/[^/]+$/.test(path)) return true;
  if (method === 'delete' && /^\/employees\/[^/]+$/.test(path)) return true;
  return false;
}

export function isRead(config) {
  return requestMethod(config) === 'get';
}
