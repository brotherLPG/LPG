import api from '../api/axios';
import db from './db';
import { emitSync } from './status';
import {
  applyServerResult,
  isLocalId,
  markAuthRequired,
  markSyncMeta,
} from './repository';

let running = false;

function messageFrom(error) {
  return error?.response?.data?.message || error?.message || 'Sync failed';
}

async function resolveId(value) {
  if (!value || !isLocalId(value)) return value || null;
  const customer = await db.customers.get(value);
  if (customer?.serverId) return customer.serverId;
  const supplier = await db.suppliers.get(value);
  if (supplier?.serverId) return supplier.serverId;
  const account = await db.accounts.get(value);
  if (account?.serverId) return account.serverId;
  const sale = await db.sales.get(value);
  if (sale?.serverId) return sale.serverId;
  const payment = await db.payments.get(value);
  if (payment?.serverId) return payment.serverId;
  const receipt = await db.lpgReceipts.get(value);
  if (receipt?.serverId) return receipt.serverId;
  const employee = await db.employees.get(value);
  if (employee?.serverId) return employee.serverId;
  const asset = await db.assets.get(value);
  if (asset?.serverId) return asset.serverId;
  return null;
}

async function readyPayload(operation) {
  const payload = { ...(operation.payload || {}) };
  if (payload.customerId) {
    const resolved = await resolveId(payload.customerId);
    if (!resolved) return null;
    payload.customerId = resolved;
  }
  if (payload.supplierId) {
    const resolved = await resolveId(payload.supplierId);
    if (!resolved) return null;
    payload.supplierId = resolved;
  }
  if (payload.saleId) {
    const resolved = await resolveId(payload.saleId);
    if (!resolved) return null;
    payload.saleId = resolved;
  }
  if (payload.accountId) {
    const resolved = await resolveId(payload.accountId);
    if (!resolved) return null;
    payload.accountId = resolved;
  }
  if (payload.parentAccountId) {
    const resolved = await resolveId(payload.parentAccountId);
    if (!resolved) return null;
    payload.parentAccountId = resolved;
  }
  if (isLocalId(payload.operatorEmployeeId)) {
    const resolved = await resolveId(payload.operatorEmployeeId);
    if (!resolved) return null;
    payload.operatorEmployeeId = resolved;
  }
  if (isLocalId(payload.receivedByEmployeeId)) {
    const resolved = await resolveId(payload.receivedByEmployeeId);
    if (!resolved) return null;
    payload.receivedByEmployeeId = resolved;
  }
  if (isLocalId(payload.paidFromAccountId)) {
    const resolved = await resolveId(payload.paidFromAccountId);
    if (!resolved) return null;
    payload.paidFromAccountId = resolved;
  }
  if (isLocalId(payload.assignedEmployeeId)) {
    const resolved = await resolveId(payload.assignedEmployeeId);
    if (!resolved) return null;
    payload.assignedEmployeeId = resolved;
  }
  if (isLocalId(payload.performedByEmployeeId)) {
    const resolved = await resolveId(payload.performedByEmployeeId);
    if (!resolved) return null;
    payload.performedByEmployeeId = resolved;
  }
  if (isLocalId(payload.assetId)) {
    const resolved = await resolveId(payload.assetId);
    if (!resolved) return null;
    payload.assetId = resolved;
  }
  if (Array.isArray(payload.allocations)) {
    payload.allocations = [];
    for (const line of operation.payload.allocations) {
      const next = { ...line };
      if (next.saleId) {
        const resolved = await resolveId(next.saleId);
        if (!resolved) return null;
        next.saleId = resolved;
      }
      if (next.lpgReceiptId && isLocalId(next.lpgReceiptId)) {
        const resolved = await resolveId(next.lpgReceiptId);
        if (!resolved) return null;
        next.lpgReceiptId = resolved;
      }
      payload.allocations.push(next);
    }
  }
  if (Array.isArray(payload.payments)) {
    payload.payments = [];
    for (const line of operation.payload.payments) {
      const next = { ...line };
      if (next.accountId) {
        const resolved = await resolveId(next.accountId);
        if (!resolved) return null;
        next.accountId = resolved;
      }
      payload.payments.push(next);
    }
  }
  if (Array.isArray(payload.lineItems)) {
    payload.lineItems = payload.lineItems.map((line) => ({
      inventoryItemId: line.inventoryItemId,
      itemDescription: line.itemDescription,
      quantity: line.quantity,
      unitPriceAmount: line.unitPriceAmount,
      discountAmount: line.discountAmount,
    }));
  }
  delete payload.invoiceNumber;
  delete payload.saleNumber;
  delete payload.paymentNumber;
  delete payload.customerCode;
  delete payload.supplierCode;
  delete payload.accountCode;
  delete payload.employeeCode;
  delete payload.assetCode;
  delete payload.expenseNumber;
  delete payload.maintenanceNumber;
  delete payload.maintenanceAssetId;
  delete payload.currentBalanceAmount;
  delete payload.batchNumber;
  delete payload.receiptNumber;
  return payload;
}

function requestFor(operation, serverId) {
  if (operation.entity === 'customer' && operation.action === 'create') {
    return { method: 'post', url: '/customers' };
  }
  if (operation.entity === 'customer' && operation.action === 'update') {
    return { method: 'patch', url: `/customers/${serverId}` };
  }
  if (operation.entity === 'supplier' && operation.action === 'create') {
    return { method: 'post', url: '/suppliers' };
  }
  if (operation.entity === 'supplier' && operation.action === 'update') {
    return { method: 'patch', url: `/suppliers/${serverId}` };
  }
  if (operation.entity === 'account' && operation.action === 'create') {
    return { method: 'post', url: '/accounts' };
  }
  if (operation.entity === 'account' && operation.action === 'update') {
    return { method: 'patch', url: `/accounts/${serverId}` };
  }
  if (operation.entity === 'employee' && operation.action === 'create') {
    return { method: 'post', url: '/employees' };
  }
  if (operation.entity === 'employee' && operation.action === 'update') {
    return { method: 'patch', url: `/employees/${serverId}` };
  }
  if (operation.entity === 'cylinderType' && operation.action === 'create') {
    return { method: 'post', url: '/cylinder-types' };
  }
  if (operation.entity === 'cylinderType' && operation.action === 'update') {
    return { method: 'patch', url: `/cylinder-types/${serverId}` };
  }
  if (operation.entity === 'asset' && operation.action === 'create') {
    return { method: 'post', url: '/assets' };
  }
  if (operation.entity === 'asset' && operation.action === 'update') {
    return { method: 'patch', url: `/assets/${serverId}` };
  }
  if (operation.entity === 'expense' && operation.action === 'create') {
    return { method: 'post', url: '/expenses' };
  }
  if (operation.entity === 'expense' && operation.action === 'update') {
    return { method: 'patch', url: `/expenses/${serverId}` };
  }
  if (operation.entity === 'maintenance' && operation.action === 'create') {
    return { method: 'post', url: '/maintenance-records' };
  }
  if (operation.entity === 'maintenance' && operation.action === 'update') {
    return { method: 'patch', url: `/maintenance-records/${serverId}` };
  }
  if (operation.entity === 'sale' && operation.action === 'create') {
    return { method: 'post', url: '/sales' };
  }
  if (operation.entity === 'sale' && operation.action === 'update') {
    return { method: 'patch', url: `/sales/${serverId}` };
  }
  if (operation.entity === 'payment' && operation.action === 'create') {
    return { method: 'post', url: '/payments' };
  }
  if (operation.entity === 'fillingBatch' && operation.action === 'create') {
    return { method: 'post', url: '/filling-batches' };
  }
  if (operation.entity === 'fillingBatch' && operation.action === 'update') {
    return { method: 'patch', url: `/filling-batches/${serverId}` };
  }
  if (operation.entity === 'gasReserve' && operation.action === 'create') {
    return { method: 'post', url: '/gas-reserves' };
  }
  if (operation.entity === 'gasReserve' && operation.action === 'update') {
    return { method: 'patch', url: `/gas-reserves/${serverId}` };
  }
  if (operation.entity === 'gasLeak' && operation.action === 'create') {
    return { method: 'post', url: '/gas-leaks' };
  }
  if (operation.entity === 'gasLeak' && operation.action === 'update') {
    return { method: 'patch', url: `/gas-leaks/${serverId}` };
  }
  if (operation.entity === 'lpgReceipt' && operation.action === 'create') {
    return { method: 'post', url: '/lpg-receipts' };
  }
  if (operation.entity === 'lpgReceipt' && operation.action === 'update') {
    return { method: 'patch', url: `/lpg-receipts/${serverId}` };
  }
  return null;
}

async function operationBlocked(operation, byId) {
  for (const dependency of operation.dependsOn || []) {
    const parent = byId.get(dependency);
    if (parent && parent.status !== 'synced') return true;
  }
  return false;
}

async function sendOperation(operation) {
  const row = operation.entity === 'customer'
    ? await db.customers.get(operation.localId)
    : operation.entity === 'supplier'
      ? await db.suppliers.get(operation.localId)
      : operation.entity === 'account'
        ? await db.accounts.get(operation.localId)
        : operation.entity === 'employee'
          ? await db.employees.get(operation.localId)
          : operation.entity === 'cylinderType'
            ? await db.cylinderTypes.get(operation.localId)
          : operation.entity === 'asset'
            ? await db.assets.get(operation.localId)
            : operation.entity === 'expense'
              ? await db.expenses.get(operation.localId)
              : operation.entity === 'maintenance'
                ? await db.maintenanceRecords.get(operation.localId)
        : operation.entity === 'sale'
        ? await db.sales.get(operation.localId)
        : operation.entity === 'fillingBatch'
          ? await db.fillingBatches.get(operation.localId)
          : operation.entity === 'lpgReceipt'
            ? await db.lpgReceipts.get(operation.localId)
          : operation.entity === 'gasReserve'
            ? await db.gasReserves.get(operation.localId)
          : operation.entity === 'gasLeak'
            ? await db.gasLeaks.get(operation.localId)
          : await db.payments.get(operation.localId);
  const target = requestFor(operation, row?.serverId);
  if (!target || (operation.action === 'update' && !row?.serverId)) {
    throw new Error('This offline change is missing its server record.');
  }
  const payload = await readyPayload(operation);
  if (!payload) return 'blocked';
  const response = await api.request({
    ...target,
    data: payload,
    headers: { 'Idempotency-Key': operation.operationId },
    skipOffline: true,
  });
  await applyServerResult(operation.localId, operation.entity, response.data?.data);
  await db.queue.put({
    ...operation,
    status: 'synced',
    lastError: '',
    updatedAt: new Date().toISOString(),
  });
  return 'synced';
}

export async function syncNow() {
  if (running || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  if (!localStorage.getItem('token')) {
    await markAuthRequired(true);
    return;
  }
  running = true;
  await markSyncMeta({ syncing: true });
  try {
    const queue = (await db.queue.toArray())
      .filter((item) => item.status === 'pending')
      .sort((left, right) => new Date(left.createdAt) - new Date(right.createdAt));
    const byId = new Map((await db.queue.toArray()).map((item) => [item.operationId, item]));
    for (const operation of queue) {
      if (await operationBlocked(operation, byId)) continue;
      await db.queue.put({ ...operation, status: 'syncing', updatedAt: new Date().toISOString() });
      try {
        const outcome = await sendOperation(operation);
        if (outcome === 'blocked') {
          await db.queue.put({ ...operation, status: 'pending', updatedAt: new Date().toISOString() });
          continue;
        }
        byId.set(operation.operationId, { ...operation, status: 'synced' });
        await markAuthRequired(false);
      } catch (error) {
        const status = error?.response?.status;
        if (!error?.response) {
          await db.queue.put({ ...operation, status: 'pending', updatedAt: new Date().toISOString() });
          break;
        }
        if (status === 401) {
          await db.queue.put({ ...operation, status: 'pending', updatedAt: new Date().toISOString() });
          await markAuthRequired(true);
          break;
        }
        await db.queue.put({
          ...operation,
          status: 'failed',
          attempts: (operation.attempts || 0) + 1,
          lastError: messageFrom(error),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    await markSyncMeta({ syncing: false, lastSyncAt: new Date().toISOString() });
  } finally {
    running = false;
    await markSyncMeta({ syncing: false });
    emitSync();
  }
}

let started = false;

export function startSyncLoop() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('online', () => {
    syncNow();
  });
  window.setInterval(() => {
    if (navigator.onLine) syncNow();
  }, 20000);
  if (navigator.onLine) syncNow();
}
