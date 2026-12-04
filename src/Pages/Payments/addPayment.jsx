import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Plus, Sparkles, Trash2 } from "lucide-react";
import { useGetPaymentFormOptions, useCreatePayment } from "../../queries/payments/payments.queries";
import { useToast } from "../../utils/GlobalToast";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";

const DEFAULT_DIRECTION_OPTIONS = [
  { value: "receive", label: "Customer Receipt (Inward)" },
  { value: "refund", label: "Customer Refund (Outward)" },
  { value: "pay", label: "Supplier Payment (Outward)" },
];

const formatInvoiceDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const parseAmount = (value) =>
  Number(String(value || "").replace(/,/g, "").trim()) || 0;

const formatAccountOptionLabel = (account) => {
  const base =
    account.label ||
    [account.accountCode, account.accountName].filter(Boolean).join(" – ");
  const balance = Number(account.currentBalanceAmount || 0);
  return `${base} ( ${balance.toLocaleString()})`;
};

const partyLabel = (party) =>
  party.label ||
  `${party.customerCode || party.supplierCode || ""} - ${
    party.customerName || party.supplierName || ""
  }`.trim();

const partySearchText = (party) =>
  [
    party.customerName,
    party.customerCode,
    party.supplierName,
    party.supplierCode,
    party.label,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

const getRefundDueAmount = (invoice) => {
  if (invoice?.refundDueAmount != null) {
    return parseAmount(invoice.refundDueAmount);
  }
  const outstanding = parseAmount(invoice?.outstandingAmount);
  return outstanding < 0 ? Math.abs(outstanding) : 0;
};

const getAllocatableAmount = (invoice, isRefund) =>
  isRefund
    ? getRefundDueAmount(invoice)
    : parseAmount(invoice?.outstandingAmount);

const roundMoney = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const formatApplyAmount = (value) => {
  const rounded = roundMoney(value);
  if (!Number.isFinite(rounded) || rounded <= 0) return "";
  return String(rounded);
};

const buildAutomaticAllocation = (invoiceList, amountValue, refund) => {
  let remaining = roundMoney(parseAmount(amountValue));
  const selected = [];
  const amounts = {};

  if (remaining <= 0) return { selected, amounts };

  for (const invoice of invoiceList) {
    if (remaining <= 0) break;
    const maxAmount = roundMoney(getAllocatableAmount(invoice, refund));
    if (maxAmount <= 0) continue;

    const apply = Math.min(remaining, maxAmount);
    selected.push(invoice._id);
    amounts[invoice._id] = formatApplyAmount(apply);
    remaining = roundMoney(remaining - apply);
  }

  return { selected, amounts };
};

function AddPayment() {
  const navigate = useNavigate();
  const toast = useToast();
  
  // Refs for required fields
  const customerIdRef = useRef(null);
  const paymentSeq = useRef(1);
  
  // Error states
  const [customerIdError, setCustomerIdError] = useState("");
  const [paymentRowErrors, setPaymentRowErrors] = useState({});
  
  const [paymentDirection, setPaymentDirection] = useState("receive");
  const [allocationMode, setAllocationMode] = useState("automatic");
  const [selectedInvoices, setSelectedInvoices] = useState([]);
  const [allocationAmounts, setAllocationAmounts] = useState({});
  const [paymentRows, setPaymentRows] = useState([
    { id: 1, paymentMethod: "cash", accountId: "", amount: "" },
  ]);
  const [formData, setFormData] = useState({
    paymentDate:  new Date().toLocaleDateString("en-CA"),
    customerId: "",
  });
  const defaultsApplied = useRef(false);
  const { data: formOptions, isLoading: optionsLoading } = useGetPaymentFormOptions();

  useEffect(() => {
    if (defaultsApplied.current || !formOptions?.data) return;
    const methods = formOptions.data.paymentMethods || [];
    const accounts = formOptions.data.accounts || [];
    const cashMethod = methods.find(
      (method) => String(method.value || "").toLowerCase() === "cash"
    );
    const cashAccount = accounts.find((account) =>
      /cash on hand/i.test(
        `${account.accountName || ""} ${account.label || ""}`
      )
    );
    if (!cashMethod && !cashAccount) return;
    defaultsApplied.current = true;
    setPaymentRows((previous) => previous.map((row, index) => (
      index === 0
        ? {
            ...row,
            paymentMethod: row.paymentMethod || cashMethod?.value || "cash",
            accountId: row.accountId || cashAccount?._id || "",
          }
        : row
    )));
  }, [formOptions]);

  const paymentTotal = roundMoney(
    paymentRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  );
  const paymentAmount = paymentTotal > 0 ? String(paymentTotal) : "";

  const isRefund = paymentDirection === "refund";
  const isCustomerReceipt = paymentDirection === "receive";
  const isCustomerParty = isCustomerReceipt || isRefund;
  const partyParams = formData.customerId
    ? isCustomerParty
      ? {
          customerId: formData.customerId,
          ...(isRefund ? { paymentType: "refund" } : {}),
        }
      : { supplierId: formData.customerId }
    : undefined;

  const {
    data: partyFormOptions,
    isFetching: isPartyOptionsLoading,
  } = useGetPaymentFormOptions(partyParams, {
    enabled: Boolean(partyParams),
  });

  const createMutation = useCreatePayment();
  const outstandingInvoices = Array.isArray(
    partyFormOptions?.data?.outstandingInvoices
  )
    ? partyFormOptions.data.outstandingInvoices
    : [];
  const refundDueInvoices = Array.isArray(
    partyFormOptions?.data?.refundDueInvoices
  )
    ? partyFormOptions.data.refundDueInvoices
    : [];
  const partyOptions = useMemo(
    () =>
      (isCustomerParty
        ? formOptions?.data?.customers
        : formOptions?.data?.suppliers) || [],
    [formOptions?.data?.customers, formOptions?.data?.suppliers, isCustomerParty]
  );

  const accountOptions = useMemo(
    () => formOptions?.data?.accounts || [],
    [formOptions?.data?.accounts]
  );

  const invoices = isRefund
    ? (outstandingInvoices.length ? outstandingInvoices : refundDueInvoices)
    : outstandingInvoices;

  const automaticAllocation = useMemo(
    () => buildAutomaticAllocation(invoices, paymentAmount, isRefund),
    [invoices, paymentAmount, isRefund]
  );
  const isAutomatic = allocationMode === "automatic";
  const activeSelectedInvoices = isAutomatic
    ? automaticAllocation.selected
    : selectedInvoices;
  const activeAllocationAmounts = isAutomatic
    ? automaticAllocation.amounts
    : allocationAmounts;
  const ledgerBalanceLabel =
    partyFormOptions?.data?.ledgerBalanceLabel ||
    (formData.customerId ? "Loading..." : " 0");

  const directionOptions = useMemo(() => {
    const fromApi = formOptions?.data?.directions || [];
    const byValue = new Map(
      [...DEFAULT_DIRECTION_OPTIONS, ...fromApi].map((item) => [item.value, item])
    );
    return DEFAULT_DIRECTION_OPTIONS.map(
      (item) => byValue.get(item.value) || item
    );
  }, [formOptions?.data?.directions]);

  const handleInputChange = (field, value) => {
    setFormData((previous) => ({ ...previous, [field]: value }));
  };

  const handleDirectionChange = (value) => {
    setPaymentDirection(value);
    handleInputChange("customerId", "");
    setAllocationMode("automatic");
    setSelectedInvoices([]);
    setAllocationAmounts({});
    setPaymentRows((previous) => previous.map((row) => ({ ...row, amount: "" })));
    setPaymentRowErrors({});
  };

  const handleAllocationModeChange = (mode) => {
    if (mode === allocationMode) return;
    if (mode === "manual") {
      setSelectedInvoices(automaticAllocation.selected);
      setAllocationAmounts(automaticAllocation.amounts);
    }
    setAllocationMode(mode);
  };

  const handlePartyChange = (value) => {
    handleInputChange("customerId", value);
    setSelectedInvoices([]);
    setAllocationAmounts({});
  };

  const getInvoiceId = (invoice) => invoice._id;

  const getInvoiceLabel = (invoice) =>
    invoice.invoiceNumber || invoice.saleNumber || invoice._id;

  const handleInvoiceToggle = (invoice) => {
    const invoiceId = getInvoiceId(invoice);
    const isSelected = selectedInvoices.includes(invoiceId);

    if (isSelected) {
      setSelectedInvoices((prev) => prev.filter((id) => id !== invoiceId));
      setAllocationAmounts((prev) => {
        const next = { ...prev };
        delete next[invoiceId];
        return next;
      });
      return;
    }

    setSelectedInvoices((prev) => [...prev, invoiceId]);
    setAllocationAmounts((prev) => ({
      ...prev,
      [invoiceId]: String(getAllocatableAmount(invoice, isRefund)),
    }));
  };

  const handleSelectAll = () => {
    if (selectedInvoices.length === invoices.length) {
      setSelectedInvoices([]);
      setAllocationAmounts({});
      return;
    }

    setSelectedInvoices(invoices.map((invoice) => getInvoiceId(invoice)));
    setAllocationAmounts(
      Object.fromEntries(
        invoices.map((invoice) => [
          getInvoiceId(invoice),
          String(getAllocatableAmount(invoice, isRefund)),
        ])
      )
    );
  };

  const handleAllocationAmountChange = (invoiceId, value) => {
    setAllocationAmounts((prev) => ({
      ...prev,
      [invoiceId]: value,
    }));
  };

  const buildAllocations = () =>
    activeSelectedInvoices
      .map((invoiceId) => {
        const invoice = invoices.find((item) => item._id === invoiceId);
        if (!invoice) return null;

        const maxAmount = getAllocatableAmount(invoice, isRefund);
        const typedAmount = parseAmount(activeAllocationAmounts[invoiceId]);
        const amountApplied = Math.min(typedAmount || maxAmount, maxAmount);

        if (amountApplied <= 0) return null;

        if (isCustomerParty) {
          return {
            saleId: invoice.saleId || invoice._id,
            amountApplied,
          };
        }

        return {
          lpgReceiptId: invoice.lpgReceiptId || invoice._id,
          amountApplied,
        };
      })
      .filter(Boolean);

  const validateForm = () => {
    let hasError = false;

    if (!formData.customerId) {
      setCustomerIdError(isCustomerParty ? "Customer is required" : "Supplier is required");
      customerIdRef.current?.focus();
      hasError = true;
    } else {
      setCustomerIdError("");
    }

    const rowErrors = {};
    let hasAmount = false;
    paymentRows.forEach((row) => {
      const amount = Number(row.amount) || 0;
      if (amount <= 0) return;
      hasAmount = true;
      const messages = [];
      if (!row.paymentMethod) messages.push("Select a payment method");
      if (!row.accountId) messages.push("Select a payment account");
      if (messages.length) rowErrors[row.id] = messages.join(". ");
    });
    if (!hasAmount) {
      const targetId = paymentRows[paymentRows.length - 1]?.id;
      if (targetId) rowErrors[targetId] = rowErrors[targetId] || "Enter a payment amount";
    }
    setPaymentRowErrors(rowErrors);
    if (Object.keys(rowErrors).length > 0) hasError = true;

    return !hasError;
  };

  const updatePaymentRow = (id, field, value) => {
    setPaymentRows((previous) => previous.map((row) => (
      row.id === id ? { ...row, [field]: value } : row
    )));
    setPaymentRowErrors((previous) => {
      if (!previous[id]) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const addPaymentRow = () => {
    paymentSeq.current += 1;
    setPaymentRows((previous) => [
      ...previous,
      { id: paymentSeq.current, paymentMethod: "cash", accountId: "", amount: "" },
    ]);
  };

  const removePaymentRow = (id) => {
    setPaymentRows((previous) => (previous.length === 1 ? previous : previous.filter((row) => row.id !== id)));
    setPaymentRowErrors((previous) => {
      if (!previous[id]) return previous;
      const next = { ...previous };
      delete next[id];
      return next;
    });
  };

  const activePaymentLines = () => paymentRows
    .map((row) => ({
      accountId: row.accountId,
      paymentMethod: (row.paymentMethod || "cash").toLowerCase(),
      amount: roundMoney(Number(row.amount) || 0),
    }))
    .filter((row) => row.amount > 0);

  const clearError = (setErrorFn) => {
    setErrorFn("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    
    if (!validateForm()) {
      return;
    }

    try {
      const allocations = buildAllocations();
      const allocatedTotal = allocations.reduce(
        (sum, allocation) => sum + allocation.amountApplied,
        0
      );

      if (isRefund && !allocations.length) {
        toast.error("Select at least one sale with refund due.");
        return;
      }

      const lines = activePaymentLines();
      const payload = {
        paymentType: paymentDirection,
        paymentDate: formData.paymentDate || null,
        paymentAmount: roundMoney(lines.reduce((sum, line) => sum + line.amount, 0)) || allocatedTotal,
        payments: lines,
        paymentMethod: lines[0]?.paymentMethod || "cash",
        accountId: lines[0]?.accountId,
        referenceNumber: "",
        allocations,
      };

      if (isCustomerParty) {
        payload.customerId = formData.customerId;
      } else {
        payload.supplierId = formData.customerId;
      }

      await createMutation.mutateAsync(payload);
      toast.success(
        isRefund
          ? "Refund recorded successfully!"
          : "Payment recorded successfully!"
      );
      navigate("/payments");
    } catch (error) {
      const firstError = error?.response?.data?.errors?.[0];
      const mainMessage = error?.response?.data?.message;
      const errorMessage = firstError
        ? `${firstError.path}: ${firstError.message}`
        : mainMessage || "Failed to record payment. Please try again.";
      toast.error(errorMessage);
    }
  };

  const totalAllocatableAmount = roundMoney(
    invoices.reduce(
      (total, invoice) => total + getAllocatableAmount(invoice, isRefund),
      0
    )
  );
  const appliedAmountsTotal = activeSelectedInvoices.reduce(
    (total, invoiceId) => total + parseAmount(activeAllocationAmounts[invoiceId]),
    0
  );
  const unallocatedAmount = roundMoney(
    Math.max(0, parseAmount(paymentAmount) - appliedAmountsTotal)
  );
  const allocationRemark = activeSelectedInvoices
    .map((invoiceId) => {
      const invoice = invoices.find((item) => item._id === invoiceId);
      const amount = parseAmount(activeAllocationAmounts[invoiceId]);
      if (!invoice || amount <= 0) return null;
      const label = invoice.invoiceNumber || invoice.saleNumber || invoiceId;
      return `${label}:  ${amount.toLocaleString()}`;
    })
    .filter(Boolean)
    .join(" · ");
  const appliedAmountsLabel = allocationRemark
    ? unallocatedAmount > 0
      ? `${allocationRemark} · Unallocated  ${unallocatedAmount.toLocaleString()}`
      : allocationRemark
    : "";

  const invoiceEmptyMessage = !formData.customerId
    ? isCustomerParty
      ? isRefund
        ? "Select a customer to load sales with refund due."
        : "Select a customer to load outstanding invoices."
      : "Select a supplier to load outstanding invoices."
    : isPartyOptionsLoading
      ? isRefund
        ? "Loading refund-due sales..."
        : "Loading outstanding invoices..."
      : isRefund
        ? "No sales with refund due found."
        : "No outstanding invoices found.";

  return (
    <main className="min-h-full bg-slate-50 dark:bg-gray-800 p-4 sm:p-6 lg:p-8">
      <form onSubmit={handleSubmit}>
        {/* Header & Breadcrumbs */}
        <div className="mb-6">
          <p className="text-xs">
            <span
              onClick={() => navigate("/dashboard")}
              className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
            >
              Dashboard
            </span>{" "}
            <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
            <span
              onClick={() => navigate("/payments")}
              className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
            >
              Payments
            </span>{" "}
            <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
            <span className="font-semibold text-slate-600 dark:text-gray-400">
              Add Payment
            </span>
          </p>
          <h1 className=" text-2xl font-bold tracking-tight text-BLUE-dark mt-2">
            Record Payment Voucher
          </h1>
          <p className="text-sm text-tertiary">
            Book customer receipts, pay refunds on credit sales, or clear
            supplier ledger invoices
          </p>
        </div>

        <div className="space-y-6">
          <div className="gap-6">
            {/* Card 1: Voucher & Party Configuration */}
            <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
              <div className="border-b border-slate-200 dark:border-gray-700 p-4">
                <h2 className="border-b border-slate-100 dark:border-gray-800 text-[16px] font-bold text-BLUE-dark">
                  Voucher & Party Configuration
                </h2>
              </div>
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      Payment Voucher No
                    </label>
                    <input
                      type="text"
                      disabled
                      value={
                        formOptions?.data?.nextPaymentNumber || "Loading..."
                      }
                      className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      Payment Date
                    </label>
                    <input
                      type="date"
                      autoFocus
                      value={formData.paymentDate}
                      onChange={(event) =>
                        handleInputChange("paymentDate", event.target.value)
                      }
                      className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                    Payment Direction
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full bg-[#F9FAFB] dark:bg-gray-900 rounded-md py-3 px-3">
                    {directionOptions.map((direction) => (
                      <button
                        key={direction.value}
                        type="button"
                        onClick={() => handleDirectionChange(direction.value)}
                        className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                          paymentDirection === direction.value
                            ? "bg-white dark:bg-gray-900 text-accent-blue border border-[#1E40AF] rounded"
                            : "bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 text-slate-700 dark:text-gray-300 hover:bg-slate-50 dark:hover:bg-gray-800"
                        }`}
                      >
                        {direction.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      {isCustomerParty ? "Select Customer" : "Select Supplier"}{" "}
                      <span className="text-rose-500 dark:text-rose-400">
                        *
                      </span>
                    </label>
                    <SearchableCustomerSelect
                      customers={partyOptions}
                      value={formData.customerId}
                      onChange={(party) => {
                        handlePartyChange(party?._id || "");
                        clearError(setCustomerIdError);
                      }}
                      disabled={optionsLoading}
                      error={Boolean(customerIdError)}
                      placeholder={
                        isCustomerParty ? "Select customer" : "Select supplier"
                      }
                      getLabel={partyLabel}
                      getSearchText={partySearchText}
                      emptyText={
                        isCustomerParty
                          ? "No customer found"
                          : "No supplier found"
                      }
                    />
                    {customerIdError && (
                      <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                        {customerIdError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      Remaining Amount
                    </label>
                    <input
                      type="text"
                      disabled
                      value={ledgerBalanceLabel}
                      className="w-full rounded-md border font-bold border-slate-200 dark:border-gray-700 bg-[#FEF2F2] dark:bg-red-950 px-3 py-2 text-sm text-error outline-none cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>
            </div>
            {/* Card 3: Financial Execution Details */}
            <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden mt-3">
              <div className="border-b border-slate-200 dark:border-gray-700 p-4">
                <h2 className="border-b border-slate-100 dark:border-gray-800 text-[16px] font-bold text-BLUE-dark">
                  Financial Execution Details
                </h2>
              </div>
              <div className="p-5 space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-4">
                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      {isRefund
                        ? "Refund Amount Paid "
                        : isCustomerReceipt
                          ? "Payment Amount Received "
                          : "Payment Amount Paid "}{" "}
                      <span className="text-rose-500 dark:text-rose-400">
                        *
                      </span>
                    </label>
                    <div className="relative">
                      <button
                        type="button"
                        title="Fill remaining amount"
                        aria-label="Fill remaining amount"
                        disabled={totalAllocatableAmount <= 0}
                        onClick={() => {
                          setPaymentAmount(String(totalAllocatableAmount));
                          clearError(setPaymentAmountError);
                        }}
                        className="absolute left-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-accent-blue transition hover:bg-blue-50 dark:hover:bg-blue-950 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                      >
                        <Sparkles size={15} strokeWidth={1.75} />
                      </button>
                      <input
                        ref={paymentAmountRef}
                        type="text"
                        value={paymentAmount}
                        onChange={(e) => {
                          setPaymentAmount(e.target.value);
                          clearError(setPaymentAmountError);
                        }}
                        placeholder="50,000"
                        className={`w-full rounded-md border bg-white dark:bg-gray-900 py-2 pl-10 pr-3 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                          paymentAmountError
                            ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                            : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                        }`}
                      />
                    </div>
                    {paymentAmountError && (
                      <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                        {paymentAmountError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      Payment Method{" "}
                      <span className="text-rose-500 dark:text-rose-400">
                        *
                      </span>
                    </label>
                    <SearchableCustomerSelect
                      customers={paymentMethodOptions}
                      value={formData.paymentMethod}
                      onChange={(method) => {
                        handleInputChange("paymentMethod", method?._id || "");
                        clearError(setPaymentMethodError);
                      }}
                      disabled={optionsLoading}
                      error={Boolean(paymentMethodError)}
                      placeholder="Select payment method"
                      getLabel={(method) => method.label}
                      getSearchText={(method) =>
                        String(method.label || "").toLowerCase()
                      }
                      emptyText="No payment method found"
                    />
                    {paymentMethodError && (
                      <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                        {paymentMethodError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      {isRefund
                        ? "Pay From Cash / Bank Account"
                        : "Target Plant Account"}{" "}
                      <span className="text-rose-500 dark:text-rose-400">
                        *
                      </span>
                    </label>
                    <SearchableCustomerSelect
                      customers={accountOptions}
                      value={formData.accountId}
                      onChange={(account) => {
                        handleInputChange("accountId", account?._id || "");
                        clearError(setAccountIdError);
                      }}
                      disabled={optionsLoading}
                      error={Boolean(accountIdError)}
                      placeholder="Select account"
                      getLabel={(account) => formatAccountOptionLabel(account)}
                      getSearchText={(account) =>
                        [
                          account.accountName,
                          account.accountCode,
                          account.label,
                          account.currentBalanceAmount,
                        ]
                          .filter((v) => v != null && v !== "")
                          .join(" ")
                          .toLowerCase()
                      }
                      emptyText="No account found"
                    />
                    {accountIdError && (
                      <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                        {accountIdError}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-BLUE-dark mb-1.5">
                      Transaction / Cheque Reference No
                    </label>
                    <input
                      type="text"
                      value={formData.referenceNumber}
                      onChange={(event) =>
                        handleInputChange("referenceNumber", event.target.value)
                      }
                      placeholder="e.g. TRF-88421"
                      className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                    />
                  </div>
                </div>
                {paymentRows.map((row, index) => (
                  <div
                    key={row.id}
                    className={`rounded-lg border p-3 ${
                      paymentRowErrors[row.id]
                        ? "border-rose-300 dark:border-rose-800"
                        : "border-slate-200 dark:border-gray-700"
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                        <div className="sm:w-44 sm:shrink-0">
                          <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                            Method
                          </label>
                          <div className="relative">
                            <select
                              value={row.paymentMethod}
                              onChange={(event) => updatePaymentRow(row.id, "paymentMethod", event.target.value)}
                              className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-2 pl-3 pr-10 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                            >
                              <option value="">Select method</option>
                              {(formOptions?.data?.paymentMethods || []).map((method) => (
                                <option key={method.value} value={method.value}>
                                  {method.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                          </div>
                        </div>
                        <div className="sm:w-48 sm:shrink-0">
                          <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                            Amount
                          </label>
                          <div className="relative">
                            {index === paymentRows.length - 1 && (
                              <button
                                type="button"
                                title="Fill the remaining amount on the last payment"
                                aria-label="Fill the remaining amount on the last payment"
                                disabled={totalAllocatableAmount <= 0}
                                onClick={() => {
                                  const others = paymentRows
                                    .slice(0, -1)
                                    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
                                  const nextAmount = roundMoney(Math.max(0, totalAllocatableAmount - others));
                                  updatePaymentRow(row.id, "amount", nextAmount > 0 ? String(nextAmount) : "");
                                }}
                                className="absolute left-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-accent-blue transition hover:bg-blue-50 dark:hover:bg-blue-950 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                              >
                                <Sparkles size={15} strokeWidth={1.75} />
                              </button>
                            )}
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.amount}
                              onChange={(event) => {
                                const raw = event.target.value;
                                if (raw === "" || /^\d*\.?\d{0,2}$/.test(raw)) {
                                  updatePaymentRow(row.id, "amount", raw);
                                }
                              }}
                              placeholder="0"
                              className={`w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-2 pr-3 text-sm tabular-nums text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951] ${
                                index === paymentRows.length - 1 ? "pl-9" : "px-3"
                              }`}
                            />
                          </div>
                        </div>
                        {paymentRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removePaymentRow(row.id)}
                            aria-label="Remove payment"
                            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-slate-200 dark:border-gray-700 text-rose-500 transition hover:bg-rose-50 dark:hover:bg-rose-950"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                          Account
                        </label>
                        <SearchableCustomerSelect
                          customers={accountOptions}
                          value={row.accountId}
                          onChange={(account) => updatePaymentRow(row.id, "accountId", account?._id || "")}
                          disabled={optionsLoading}
                          placeholder="Select account"
                          emptyText="No account found"
                          getLabel={formatAccountOptionLabel}
                          getSearchText={(account) =>
                            [
                              account.accountName,
                              account.accountCode,
                              account.label,
                              account.currentBalanceAmount,
                            ]
                              .filter((value) => value != null && value !== "")
                              .join(" ")
                              .toLowerCase()
                          }
                          wrapLabel
                        />
                      </div>
                    </div>
                    {paymentRowErrors[row.id] && (
                      <p className="mt-2 text-xs text-rose-500 dark:text-rose-400">{paymentRowErrors[row.id]}</p>
                    )}
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-md bg-slate-50 dark:bg-gray-800 px-3 py-2">
                  <span className="text-sm text-slate-600 dark:text-gray-400">
                    {isRefund ? "Total refund" : isCustomerReceipt ? "Total received" : "Total paid"}
                  </span>
                  <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-gray-100">
                    Rs. {paymentTotal.toFixed(2)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-gray-400">
                  Each amount is posted to its own account. The total is applied to the invoices below.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-[16px] font-bold text-BLUE-dark">
                    {isRefund
                      ? "Refund Due Allocation"
                      : "Invoice Auto-Allocation"}
                  </h2>
                  <p className="mt-1 text-sm text-tertiary">
                    {isAutomatic
                      ? isRefund
                        ? "The refund amount is applied to sales in order, starting with the first."
                        : "The payment amount is applied to invoices in order, starting with the first."
                      : isRefund
                        ? "Select sales and enter the amount to refund on each."
                        : "Select invoices and enter the amount to apply to each."}
                  </p>
                </div>
                <div className="inline-flex shrink-0 rounded-lg bg-[#F9FAFB] dark:bg-gray-900 p-1">
                  {[
                    { value: "automatic", label: "Automatic" },
                    { value: "manual", label: "Manual" },
                  ].map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => handleAllocationModeChange(mode.value)}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
                        allocationMode === mode.value
                          ? "bg-white dark:bg-gray-900 text-accent-blue border border-[#1E40AF]"
                          : "border border-transparent text-slate-600 dark:text-gray-400 hover:text-slate-800 dark:hover:text-gray-100"
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              {invoices.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-500 dark:text-gray-400">
                  {invoiceEmptyMessage}
                </p>
              ) : (
                <table className="w-full min-w-180 text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800">
                      <th className="px-4 py-3 text-left">
                        <input
                          type="checkbox"
                          checked={
                            invoices.length > 0 &&
                            activeSelectedInvoices.length === invoices.length
                          }
                          onChange={handleSelectAll}
                          disabled={isAutomatic}
                          className="h-4 w-4 rounded border-slate-300 dark:border-gray-600 text-[#008951] dark:text-emerald-400 focus:ring-[#008951] disabled:cursor-default"
                        />
                      </th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700 dark:text-gray-300">
                        Invoice #
                      </th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700 dark:text-gray-300">
                        Sale #
                      </th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700 dark:text-gray-300">
                        Date
                      </th>
                      <th className="px-4 py-3 text-right font-semibold text-slate-700 dark:text-gray-300">
                        Total 
                      </th>
                      <th className="px-4 py-3 text-right font-semibold text-slate-700 dark:text-gray-300">
                        {isRefund ? "Refund Due " : "Outstanding "}
                      </th>
                      <th className="px-4 py-3 text-right font-semibold text-slate-700 dark:text-gray-300">
                        {isRefund
                          ? "Amount to refund "
                          : "Amount to apply "}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((invoice) => {
                      const invoiceId = getInvoiceId(invoice);
                      const isSelected =
                        activeSelectedInvoices.includes(invoiceId);

                      return (
                        <tr
                          key={invoiceId}
                          className={`border-b border-slate-100 dark:border-gray-800 last:border-0 ${
                            isSelected
                              ? "bg-emerald-50/70"
                              : "hover:bg-slate-50 dark:hover:bg-gray-800"
                          }`}
                        >
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleInvoiceToggle(invoice)}
                              disabled={isAutomatic}
                              className="h-4 w-4 rounded border-slate-300 dark:border-gray-600 text-[#008951] dark:text-emerald-400 focus:ring-[#008951] disabled:cursor-default"
                            />
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#1a56db] dark:text-blue-600">
                            {invoice.invoiceNumber || getInvoiceLabel(invoice)}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-500">
                            {invoice.saleNumber || "—"}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-500">
                            {formatInvoiceDate(invoice.invoiceDate) || "—"}
                          </td>
                          <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-100">
                            {Number(invoice.totalAmount || 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-slate-800 dark:text-gray-100">
                            {getAllocatableAmount(
                              invoice,
                              isRefund,
                            ).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {isSelected ? (
                              <input
                                type="text"
                                readOnly={isAutomatic}
                                value={activeAllocationAmounts[invoiceId] ?? ""}
                                onChange={(event) =>
                                  handleAllocationAmountChange(
                                    invoiceId,
                                    event.target.value,
                                  )
                                }
                                className={`w-32 rounded-md border px-3 py-1.5 text-right text-sm text-slate-900 dark:text-gray-100 outline-none ${
                                  isAutomatic
                                    ? "cursor-default border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950"
                                    : "border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                                }`}
                              />
                            ) : (
                              <span className="text-slate-400 dark:text-gray-500">
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            <div className="border-t border-slate-100 dark:border-gray-800 p-4">
              <label className="block text-sm font-normal text-tertiary mb-1.5">
                Allocation Remarks
              </label>
              <p className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-600 dark:text-gray-400">
                {appliedAmountsLabel || "—"}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-6 flex justify-end gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <button
            type="button"
            onClick={() => navigate("/payments")}
            className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-6 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="rounded-lg bg-gradient-bg-blue px-6 py-2 text-sm font-semibold text-white transition hover:bg-[#0f326e] disabled:opacity-60"
          >
            {createMutation.isPending
              ? "Recording..."
              : isRefund
                ? "Record Refund Payment"
                : "Record Voucher Payment"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default AddPayment;
