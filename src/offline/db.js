import Dexie from 'dexie';

const db = new Dexie('brother-lpg');

db.version(1).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(2).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(3).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(4).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(5).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(6).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  employees: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(7).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  employees: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  assets: 'localId, serverId, syncStatus, updatedAt',
  expenses: 'localId, serverId, syncStatus, updatedAt',
  maintenanceRecords: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(8).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  employees: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  assets: 'localId, serverId, syncStatus, updatedAt',
  expenses: 'localId, serverId, syncStatus, updatedAt',
  maintenanceRecords: 'localId, serverId, syncStatus, updatedAt',
  cylinderTypes: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(9).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  employees: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  gasLeaks: 'localId, serverId, syncStatus, updatedAt',
  assets: 'localId, serverId, syncStatus, updatedAt',
  expenses: 'localId, serverId, syncStatus, updatedAt',
  maintenanceRecords: 'localId, serverId, syncStatus, updatedAt',
  cylinderTypes: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

db.version(10).stores({
  customers: 'localId, serverId, syncStatus, updatedAt',
  suppliers: 'localId, serverId, syncStatus, updatedAt',
  accounts: 'localId, serverId, syncStatus, updatedAt',
  employees: 'localId, serverId, syncStatus, updatedAt',
  sales: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  payments: 'localId, serverId, syncStatus, customerLocalId, updatedAt',
  fillingBatches: 'localId, serverId, syncStatus, updatedAt',
  lpgReceipts: 'localId, serverId, syncStatus, updatedAt',
  gasLeaks: 'localId, serverId, syncStatus, updatedAt',
  gasReserves: 'localId, serverId, syncStatus, updatedAt',
  assets: 'localId, serverId, syncStatus, updatedAt',
  expenses: 'localId, serverId, syncStatus, updatedAt',
  maintenanceRecords: 'localId, serverId, syncStatus, updatedAt',
  cylinderTypes: 'localId, serverId, syncStatus, updatedAt',
  queue: 'operationId, status, entity, createdAt',
  snapshots: 'key',
  auth: 'email',
  meta: 'key',
});

export default db;
