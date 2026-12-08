export const queryKeys = {
  // =========================
  // Authentication
  // =========================
  auth: {
    currentUser: () => ['auth', 'current-user']
  },

  // =========================
  // Notifications
  // =========================
  notifications: {
    all: ['notifications'],

    lists: () => ['notifications', 'list'],

    list: (page, limit) => [
      'notifications',
      'list',
      {
        page,
        limit
      }
    ],

    detail: id => ['notifications', 'detail', id]
  },

  // =========================
  // Customers
  // =========================
  customers: {
    all: ['customers'],

    lists: () => ['customers', 'list'],

    list: (params) => ['customers', 'list', params],

    detail: id => ['customers', 'detail', id],

    ledger: id => ['customers', 'ledger', id],

    salesHistory: (id, params) => ['customers', 'sales-history', id, params],

    paymentHistory: (id, params) => ['customers', 'payment-history', id, params]
  },

  // =========================
  // Employees
  // =========================
  employees: {
    all: ['employees'],

    lists: () => ['employees', 'list'],

    list: (params) => ['employees', 'list', params],

    detail: id => ['employees', 'detail', id]
  },

  // =========================
  // Suppliers
  // =========================
  suppliers: {
    all: ['suppliers'],

    lists: () => ['suppliers', 'list'],

    list: (params) => ['suppliers', 'list', params],

    detail: id => ['suppliers', 'detail', id],

    ledger: id => ['suppliers', 'ledger', id],

    purchaseHistory: (id, params) => ['suppliers', 'purchase-history', id, params],

    paymentHistory: (id, params) => ['suppliers', 'payment-history', id, params]
  },

  // =========================
  // Users
  // =========================
  users: {
    all: ['users'],

    lists: () => ['users', 'list'],

    list: (params) => ['users', 'list', params],

    detail: id => ['users', 'detail', id]
  },

  // =========================
  // Audit Logs
  // =========================
  auditLogs: {
    all: ['audit-logs'],

    lists: () => ['audit-logs', 'list'],

    list: (params) => ['audit-logs', 'list', params],
  },

  // =========================
  // Server Logs
  // =========================
  serverLogs: {
    all: ['server-logs'],

    lists: () => ['server-logs', 'list'],

    list: (params) => ['server-logs', 'list', params],
  },

  // =========================
  // Roles
  // =========================
  roles: {
    all: ['roles'],

    lists: () => ['roles', 'list'],

    list: (params) => ['roles', 'list', params],

    detail: id => ['roles', 'detail', id],
  },

  // =========================
  // Permissions
  // =========================
  permissions: {
    all: ['permissions'],

    list: () => ['permissions', 'list'],
  },

  // =========================
  // Cylinder Types
  // =========================
  cylinderTypes: {
    all: ['cylinder-types'],

    lists: () => ['cylinder-types', 'list'],

    list: (params) => ['cylinder-types', 'list', params],

    detail: id => ['cylinder-types', 'detail', id],

    formOptions: () => ['cylinder-types', 'form-options']
  },

  // =========================
  // LPG Receipts
  // =========================
  gasLeaks: {
    all: ['gas-leaks'],
    list: (params) => ['gas-leaks', 'list', params],
    detail: (id) => ['gas-leaks', 'detail', id],
  },

  gasReserves: {
    all: ['gas-reserves'],
    list: (params) => ['gas-reserves', 'list', params],
    detail: (id) => ['gas-reserves', 'detail', id],
  },

  lpgReceipts: {
    all: ['lpg-receipts'],

    lists: () => ['lpg-receipts', 'list'],

    list: (params) => ['lpg-receipts', 'list', params],

    detail: id => ['lpg-receipts', 'detail', id]
  },

  // =========================
  // Filling Batches
  // =========================
  fillingBatches: {
    all: ['filling-batches'],

    formOptions: () => ['filling-batches', 'form-options'],

    lists: () => ['filling-batches', 'list'],

    list: (params) => ['filling-batches', 'list', params],

    detail: id => ['filling-batches', 'detail', id],
  },

  // =========================
  // Accounts
  // =========================
  accounts: {
    all: ['accounts'],

    lists: () => ['accounts', 'list'],

    list: (params) => ['accounts', 'list', params],

    detail: id => ['accounts', 'detail', id],

    formOptions: () => ['accounts', 'form-options'],

    transactions: (id, params) => ['accounts', 'transactions', id, params],

    ledger: id => ['accounts', 'ledger', id]
  },

  // =========================
  // Inventory
  // =========================
  inventory: {
    all: ['inventory'],

    lists: () => ['inventory', 'list'],

    list: (params) => ['inventory', 'list', params],

    detail: id => ['inventory', 'detail', id],

    formOptions: () => ['inventory', 'form-options']
  },

  // =========================
  // Storage Tanks
  // =========================
  storageTanks: {
    all: ['storage-tanks'],

    dashboard: () => ['storage-tanks', 'dashboard'],
  },

  // =========================
  // Dashboard
  // =========================
  dashboard: {
    all: ['dashboard'],

    operations: (params) => ['dashboard', 'operations', params],

    inventoryAlerts: (params) => ['dashboard', 'inventory-alerts', params],
  },

  summary: {
    report: (params) => ['reports', 'summary', params],
    transactions: (params) => ['reports', 'summary', 'transactions', params],
  },

  // =========================
  // Sales
  // =========================
  sales: {
    all: ['sales'],

    lists: () => ['sales', 'list'],

    list: (params) => ['sales', 'list', params],

    detail: id => ['sales', 'detail', id],

    formOptions: () => ['sales', 'form-options']
  },

  // =========================
  // Return Sales
  // =========================
  returnSales: {
    all: ['return-sales'],

    lists: () => ['return-sales', 'list'],

    list: (params) => ['return-sales', 'list', params],

    detail: id => ['return-sales', 'detail', id],

    formOptions: () => ['return-sales', 'form-options']
  },

  // =========================
  // Payments
  // =========================
  payments: {
    all: ['payments'],

    lists: () => ['payments', 'list'],

    list: (params) => ['payments', 'list', params],

    detail: id => ['payments', 'detail', id],

    formOptions: (params) => ['payments', 'form-options', params]
  },

  // =========================
  // Assets
  // =========================
  assets: {
    all: ['assets'],

    lists: () => ['assets', 'list'],

    list: (params) => ['assets', 'list', params],

    detail: id => ['assets', 'detail', id],

    formOptions: () => ['assets', 'form-options'],
  },

  // =========================
  // Maintenance Records
  // =========================
  maintenanceRecords: {
    all: ['maintenance-records'],

    lists: () => ['maintenance-records', 'list'],

    list: (params) => ['maintenance-records', 'list', params],

    detail: id => ['maintenance-records', 'detail', id],

    formOptions: () => ['maintenance-records', 'form-options'],
  },

  // =========================
  // Expenses
  // =========================
  expenses: {
    all: ['expenses'],

    lists: () => ['expenses', 'list'],

    list: (params) => ['expenses', 'list', params],

    detail: id => ['expenses', 'detail', id],

    formOptions: () => ['expenses', 'form-options'],
  },
}
