import { Fragment, useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Plus, Sparkles, Trash2 } from "lucide-react";
import { useCreateSale, useGetSaleFormOptions, useSaleGasRate } from "../../../queries/sales/sales.queries";
import { useToast } from "../../../utils/GlobalToast";
import SearchableCustomerSelect from "../../../components/SearchableCustomerSelect";
import SearchableItemSelect from "../../../components/SearchableItemSelect";
import SaleRateHint from "../../../components/SaleRateHint";
import { applyFilledCylinderPrices, salePriceTip, suggestedCylinderPrices } from "../../../utils/cylinderPrice";
// import { useGetAccounts } from "../../../queries/accounts/accounts.queries";

function AddSales() {
  const navigate = useNavigate();
  const toast = useToast();
  
  // Error states
  const [customerIdError, setCustomerIdError] = useState("");
  const [lineItemsError, setLineItemsError] = useState("");
  const [paymentRowErrors, setPaymentRowErrors] = useState({});
  const paymentSeq = useRef(1);

  const blankPayment = () => {
    paymentSeq.current += 1;
    return {
      id: paymentSeq.current,
      paymentMethod: "cash",
      accountId: "",
      amount: "",
      referenceNumber: "",
    };
  };

  const [lineItems, setLineItems] = useState([
    { id: 1, product: "", cylinderType: "", quantity: "", unitPrice: "", discount: "", total: "" }
  ]);
  const [customerId, setCustomerId] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(
    new Date().toLocaleDateString("en-CA")
  );
  const [paymentTermDays, setPaymentTermDays] = useState(0);
  const [remarks, setRemarks] = useState("");
  const [payments, setPayments] = useState([
    { id: 1, paymentMethod: "cash", accountId: "", amount: "", referenceNumber: "" },
  ]);

  // const [saveAsDraft, setSaveAsDraft] = useState(false);

  // const { data: accountsData } = useGetAccounts({ search: "", page: 1, limit: 100 });
  // const accounts = accountsData?.data?.items || [];

  const { data: formOptionsResponse, isLoading: optionsLoading } = useGetSaleFormOptions();
  const formOptions = formOptionsResponse?.data || {};
  const customers = formOptions.customers || [];
  const inventoryItems = formOptions.inventoryItems || [];
  const accounts = formOptions.accounts || [];
  const gasRate = useSaleGasRate(formOptions.gasRate);
  const paymentTerms = formOptions.paymentTerms || [];
  const saleTypesOptions = formOptions.paymentMethods || []

  const selectedCustomer = customers.find(
    (customer) => customer._id === customerId
  ) || null;

  const formatCurrency = (value) =>
    `Rs. ${Number(value || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const accountOptionLabel = (account) => {
    const name = account.label || [account.accountCode, account.accountName].filter(Boolean).join(" – ");
    const balance = Number(account.currentBalanceAmount || 0).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${name} (Rs. ${balance})`;
  };

  const createSaleMutation = useCreateSale();

  const invoiceDateRef = useRef(null);
  const customerTriggerRef = useRef(null);
  const paymentTermsRef = useRef(null);
  const paymentMethodRef = useRef(null);
  const amountPaidRef = useRef(null);
  const remarksRef = useRef(null);

  const handleKeyDown = (e, nextRef) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (nextRef && nextRef.current) {
        nextRef.current.focus();
      }
    }
  };


  useEffect(() => {
    if (accounts.length === 0) return;

    const cashAccount = accounts.find((account) => {
      const code = String(account.accountCode || "").toUpperCase();
      const name = String(account.accountName || "").toLowerCase();
      const label = String(account.label || "").toLowerCase();
      return (
        code === "CASH" ||
        name.includes("cash on hand") ||
        label.includes("cash on hand")
      );
    });

    if (!cashAccount?._id) return;

    setPayments((prev) => {
      if (prev.some((row) => row.accountId)) return prev;
      return prev.map((row, index) => (
        index === 0 ? { ...row, accountId: cashAccount._id } : row
      ));
    });
  }, [accounts]);


  const calculateRow = (item) => {
    const qty = Number(item.quantity) || 0;
    const unitPrice = Number(item.unitPrice) || 0;
    const discount = Number(item.discount) || 0;

    const subtotal = qty * unitPrice;
    const total = subtotal - discount;

    return {
      subtotal,
      discount,
      total,
    };
  };

  const updateLineItem = (id, field, value) => {
    setLineItems((prev) => {
      const next = prev.map((item) => {
        if (item.id !== id) return item;

        const updatedItem = { ...item, [field]: value };
        const computed = calculateRow(updatedItem);

        return {
          ...updatedItem,
          total: computed.total,
          rowSubtotal: computed.subtotal,
        };
      });
      if (field !== "unitPrice") return next;
      return applyFilledCylinderPrices(next, inventoryItems, id, calculateRow);
    });
  };

  const addLineItem = () => {
    setLineItems((prev) => [
      ...prev,
      { id: prev.length + 1, product: "", cylinderType: "", quantity: "", unitPrice: "", discount: "", total: "" }
    ]);
  };

  const removeLineItem = (id) => {
    setLineItems((prev) => prev.filter((item) => item.id !== id));
  };

  const totals = lineItems.reduce(
    (acc, item) => {
      const row = calculateRow(item);
      acc.subtotal += row.subtotal;
      acc.discount += row.discount;
      acc.grandTotal += row.total;
      return acc;
    },
    { subtotal: 0, discount: 0, grandTotal: 0 }
  );

  const roundMoney = (value) =>
    Math.round((Number(value) + Number.EPSILON) * 100) / 100;
  const amountPaid = roundMoney(
    payments.reduce((sum, row) => sum + (Number(row.amount) || 0), 0)
  );
  const outstanding = roundMoney(totals.grandTotal - amountPaid);
  const invoiceCredit = outstanding < 0 ? roundMoney(-outstanding) : 0;
  const amountStillDue = outstanding > 0 ? outstanding : 0;

  // Negative customer outstanding = available credit to apply against this sale
  const customerOutstandingBalance = Number(selectedCustomer?.outstanding) || 0;
  const customerCreditAvailable =
    customerOutstandingBalance < 0 ? Math.abs(customerOutstandingBalance) : 0;
  const expectedReceivedAmount = Math.max(
    0,
    roundMoney(totals.grandTotal - customerCreditAvailable)
  );

  const getPaymentStatus = () => {
    if (invoiceCredit > 0) {
      return "Refund Due";
    }

    if (amountStillDue === 0 && Number(amountPaid) > 0) {
      return "Paid";
    }

    if (Number(amountPaid) > 0) {
      return "Partially Paid";
    }

    return "Unpaid";
  };

  const paymentStatus = getPaymentStatus();

  const validateForm = () => {
    let hasError = false;

    if (!customerId) {
      setCustomerIdError("Customer is required");
      hasError = true;
    } else {
      setCustomerIdError("");
    }

    const validLineItems = lineItems.filter(item => item.product && item.quantity);
    if (validLineItems.length === 0) {
      setLineItemsError("At least one line item with product and quantity is required");
      hasError = true;
    } else {
      setLineItemsError("");
    }

    const rowErrors = {};
    payments.forEach((row) => {
      const amount = Number(row.amount) || 0;
      if (amount <= 0) return;
      const messages = [];
      if (!row.paymentMethod) messages.push("Select a payment method");
      if (!row.accountId) messages.push("Select a payment account");
      if (messages.length) rowErrors[row.id] = messages.join(". ");
    });
    setPaymentRowErrors(rowErrors);
    if (Object.keys(rowErrors).length > 0) hasError = true;

    return !hasError;
  };

  const updatePayment = (id, field, value) => {
    setPayments((prev) => prev.map((row) => (
      row.id === id ? { ...row, [field]: value } : row
    )));
    setPaymentRowErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const addPaymentRow = () => {
    setPayments((prev) => [...prev, blankPayment()]);
  };

  const removePaymentRow = (id) => {
    setPayments((prev) => (prev.length === 1 ? prev : prev.filter((row) => row.id !== id)));
    setPaymentRowErrors((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const fillRemaining = () => {
    const grand = roundMoney(totals.grandTotal);
    setPayments((prev) => {
      if (!prev.length) return prev;
      const others = prev.slice(0, -1).reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
      const nextAmount = roundMoney(Math.max(0, grand - others));
      return prev.map((row, index) => (
        index === prev.length - 1 ? { ...row, amount: nextAmount > 0 ? String(nextAmount) : "" } : row
      ));
    });
  };

  const activePayments = () => payments
    .map((row) => ({
      accountId: row.accountId,
      paymentMethod: (row.paymentMethod || "cash").toLowerCase(),
      amount: roundMoney(Number(row.amount) || 0),
      referenceNumber: row.referenceNumber || "",
    }))
    .filter((row) => row.amount > 0);

  const handleSubmit = async (isDraft = false) => {
    if (!validateForm()) {
      return;
    }

    const saleData = {
      customerId,
      invoiceDate: invoiceDate || new Date().toISOString().split('T')[0],
      paymentTermDays,
      lineItems: lineItems
        .filter(item => item.product && item.quantity)
        .map(item => ({
          inventoryItemId: item.product,
          quantity: Number(item.quantity),
          unitPriceAmount: Number(item.unitPrice),
          discountAmount: Number(item.discount) || 0,
        })),
      tradeDiscountAmount: 0,
      amountPaid,
      payments: activePayments(),
      remarks,
      saveAsDraft: isDraft,
    };

    try {
      await createSaleMutation.mutateAsync(saleData);
      toast.success(isDraft ? "Sale saved as draft successfully!" : "Sale created successfully!");
      navigate("/sales");
    } catch (error) {
      const firstError = error?.response?.data?.errors?.[0];
      const mainMessage = error?.response?.data?.message;
      const errorMessage = firstError
        ? `${firstError.path}: ${firstError.message}`
        : mainMessage || "Failed to create sale. Please try again.";
      toast.error(errorMessage);
    }
  };

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      {/* Header & Breadcrumbs */}
      <div className="mb-6">
        <p className="text-xs mb-2">
          <span
            onClick={() => navigate("/dashboard")}
            className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
          >
            Dashboard
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span
            onClick={() => navigate("/sales")}
            className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
          >
            Sales
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span className="font-semibold">Create Sales Invoice</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-BLUE-dark">
          Create Sales Invoice
        </h1>
        <p className="text-sm text-tertiary">
          Generate a new sales invoice and allocate inventory
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (lg:col-span-2) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Invoice General Information */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-[16px] font-bold text-BLUE-dark">
                Invoice General Information
              </h2>
            </div>
            <div className="p-5 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Invoice Number
                  </label>
                  <input
                    type="text"
                    disabled
                    value={
                      formOptions.nextInvoiceNumber
                        ? `${formOptions.nextInvoiceNumber} (Auto-generated)`
                        : "Loading..."
                    }
                    className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Invoice Date <span className="text-rose-500 dark:text-rose-400">*</span>
                  </label>
                  <input
                    ref={invoiceDateRef}
                    type="date"
                    autoFocus
                    value={invoiceDate}
                    onChange={(e) => setInvoiceDate(e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, customerTriggerRef)}
                    className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

                <div>
                  <label className='block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5'>
                    Customer <span className='text-rose-500 dark:text-rose-400'>*</span>
                  </label>
                  <SearchableCustomerSelect
                    triggerRef={customerTriggerRef}
                    customers={customers}
                    value={customerId}
                    disabled={optionsLoading}
                    error={Boolean(customerIdError)}
                    onChange={(customer) => {
                      setCustomerId(customer?._id || "")
                      setCustomerIdError("")
                      if (customer?.paymentTermDays != null) {
                        setPaymentTermDays(Number(customer.paymentTermDays))
                      }
                    }}
                  />
                  {customerIdError && (
                    <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">{customerIdError}</p>
                  )}
                  {selectedCustomer && (
                    <div className="mt-2 grid grid-cols-2 gap-2 rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2">
                      <div>
                        <p className="text-xs text-slate-500 dark:text-gray-400">Credit Limit</p>
                        <p className="text-sm font-semibold text-slate-900 dark:text-gray-100">
                          {formatCurrency(selectedCustomer.creditLimitAmount)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500 dark:text-gray-400">Outstanding</p>
                        <p
                          className={`text-sm font-semibold ${
                            Number(selectedCustomer.outstanding) < 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : Number(selectedCustomer.outstanding) > 0
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-slate-900 dark:text-gray-100"
                          }`}
                        >
                          {formatCurrency(selectedCustomer.outstanding)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>


                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                    Payment Terms (Days) <span className="text-rose-500 dark:text-rose-400">*</span>
                  </label>
                  <div className="relative">
                    <select
                      ref={paymentTermsRef}
                      value={paymentTermDays}
                      onChange={(e) => setPaymentTermDays(Number(e.target.value))}
                      onKeyDown={(e) => handleKeyDown(e, paymentMethodRef)}
                      disabled={optionsLoading}
                      className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                    >
                      <option value="">Select payment terms</option>
                      {paymentTerms.map((term) => (
                        <option key={term.value} value={term.value}>
                          {term.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500 pointer-events-none" />
                  </div>
                </div>

              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-medium text-slate-700 dark:text-gray-300">
                    Payments
                  </label>
                  <button
                    type="button"
                    onClick={addPaymentRow}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#1E40AF] px-3 py-1.5 text-sm font-medium text-accent-blue transition hover:bg-slate-50 dark:hover:bg-gray-800"
                  >
                    <Plus className="h-4 w-4" /> Add payment
                  </button>
                </div>

                {payments.map((row, index) => (
                  <div
                    key={row.id}
                    className={`rounded-lg border p-3 ${
                      paymentRowErrors[row.id]
                        ? "border-rose-300 dark:border-rose-800"
                        : "border-slate-200 dark:border-gray-700"
                    }`}
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                          Payment Method
                        </label>
                        <div className="relative">
                          <select
                            ref={index === 0 ? paymentMethodRef : undefined}
                            value={row.paymentMethod}
                            onChange={(e) => updatePayment(row.id, "paymentMethod", e.target.value)}
                            onKeyDown={(e) => index === 0 && handleKeyDown(e, amountPaidRef)}
                            disabled={optionsLoading}
                            className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                          >
                            <option value="">Select payment method</option>
                            {saleTypesOptions.map((method) => (
                              <option key={method.value} value={method.value}>
                                {method.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                          Amount
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={row.amount}
                          onChange={(e) => updatePayment(row.id, "amount", e.target.value)}
                          placeholder="0"
                          className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951]"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                          Payment Account
                        </label>
                        <div className="relative">
                          <select
                            value={row.accountId}
                            onChange={(e) => updatePayment(row.id, "accountId", e.target.value)}
                            disabled={optionsLoading}
                            className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2 text-sm text-slate-700 dark:text-gray-300 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                          >
                            <option value="">Select Account</option>
                            {accounts.map((account) => (
                              <option key={account._id} value={account._id}>
                                {accountOptionLabel(account)}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-gray-400">
                          Reference Number
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={row.referenceNumber}
                            onChange={(e) => updatePayment(row.id, "referenceNumber", e.target.value)}
                            placeholder="Enter reference number"
                            className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951]"
                          />
                          {payments.length > 1 && (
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
                      </div>
                    </div>
                    {paymentRowErrors[row.id] && (
                      <p className="mt-2 text-xs text-rose-500 dark:text-rose-400">{paymentRowErrors[row.id]}</p>
                    )}
                  </div>
                ))}
              </div>

            </div>
          </div>

          {/* Card 2: Line Items & Inventory Allocation */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4 flex justify-between items-center">
              <h2 className="text-[16px] font-bold text-BLUE-dark">
                Line Items & Inventory Allocation
              </h2>
              {lineItemsError && (
                <p className="text-xs text-rose-500 dark:text-rose-400">{lineItemsError}</p>
              )}
              <button
                onClick={addLineItem}
                className="flex items-center gap-2 px-3 py-1.5 border border-[#1E40AF] text-accent-blue rounded-lg text-sm font-medium transition"
              >
                <Plus className="w-4 h-4" /> Add Item
              </button>
            </div>
            <div className="p-5 overflow-x-auto">
              <table className="w-full min-w-180 border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-gray-700">
                    <th className="px-2 py-2 text-left text-xs font-semibold text-slate-600 dark:text-gray-400">Item Name</th>
                    <th className="px-2 py-2 text-left text-xs font-semibold text-slate-600 dark:text-gray-400">Qty</th>
                    <th className="px-2 py-2 text-left text-xs font-semibold text-slate-600 dark:text-gray-400">Unit Price (Rs.)</th>
                    <th className="px-2 py-2 text-left text-xs font-semibold text-slate-600 dark:text-gray-400">Discount (Rs.)</th>
                    <th className="px-2 py-2 text-left text-xs font-semibold text-slate-600 dark:text-gray-400">Total (Rs.)</th>
                    <th className="px-2 py-2"></th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item) => {
                    const row = calculateRow(item);
                    const product = inventoryItems.find(
                      (entry) => String(entry._id || entry.id) === String(item.product)
                    );
                    const suggestion = suggestedCylinderPrices(product, gasRate);
                    const tip = suggestion
                      ? salePriceTip({
                          unitPrice: item.unitPrice,
                          discount: item.discount,
                          quantity: item.quantity,
                          exact: suggestion.exact,
                          profitable: suggestion.profitable,
                        })
                      : null;

                    return (
                      <Fragment key={item.id}>
                      <tr className={suggestion ? "" : "border-b border-slate-100 dark:border-gray-800"}>
                        <td className="px-2 py-2">
                          <SearchableItemSelect
                            items={inventoryItems}
                            value={item.product}
                            disabled={optionsLoading}
                            placeholder={optionsLoading ? "Loading items..." : "Select"}
                            onChange={(selectedItem) => {
                              const amount = Number(selectedItem?.unitPriceAmount);
                              const unitPrice = amount > 0 ? amount : "";
                              const product = selectedItem
                                ? String(selectedItem._id || selectedItem.id)
                                : "";
                              setLineItems((prev) => {
                                const next = prev.map((lineItem) => {
                                  if (lineItem.id !== item.id) return lineItem;
                                  const updatedItem = { ...lineItem, product, unitPrice };
                                  const computed = calculateRow(updatedItem);
                                  return {
                                    ...updatedItem,
                                    total: computed.total,
                                    rowSubtotal: computed.subtotal,
                                  };
                                });
                                return applyFilledCylinderPrices(
                                  next,
                                  inventoryItems,
                                  item.id,
                                  calculateRow,
                                  "product"
                                );
                              });
                            }}
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            value={item.quantity}
                            onChange={(e) => updateLineItem(item.id, "quantity", e.target.value)}
                            placeholder="0"
                            className="w-24 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            value={item.unitPrice === 0 || item.unitPrice === "0" ? "" : item.unitPrice}
                            onChange={(e) => updateLineItem(item.id, "unitPrice", e.target.value)}
                            placeholder="0"
                            className="w-24 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="number"
                            value={item.discount}
                            onChange={(e) => updateLineItem(item.id, "discount", e.target.value)}
                            placeholder="0"
                            className="w-24 rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 py-1.5 text-sm text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951]"
                          />
                        </td>
                        <td className="px-2 py-2">
                          <input
                            type="text"
                            value={row.total ? row.total.toFixed(2) : "0.00"}
                            disabled
                            className="w-28 rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-2 py-1.5 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                          />
                        </td>
                        <td className="px-2 py-2">
                          {lineItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeLineItem(item.id)}
                              className="text-rose-500 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 transition"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                      {suggestion ? (
                        <tr className="border-b border-slate-100 dark:border-gray-800 bg-slate-50/80 dark:bg-gray-800/80">
                          <td colSpan={6} className="px-2 py-2">
                            <SaleRateHint
                              suggestion={suggestion}
                              tip={tip}
                              unitPrice={item.unitPrice}
                              onPick={(price) => updateLineItem(item.id, "unitPrice", String(price))}
                            />
                          </td>
                        </tr>
                      ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column (lg:col-span-1) */}
        <div className="lg:col-span-1 space-y-6">
          {/* Card 3: Invoice Financial Summary */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-[16px] font-bold text-BLUE-dark">
                Invoice Financial Summary
              </h2>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-600 dark:text-gray-400">Subtotal</span>
                <span className="text-sm font-medium text-slate-900 dark:text-gray-100">
                  Rs. {totals.subtotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-600 dark:text-gray-400">Trade Discount</span>
                <span className="text-sm font-medium text-slate-900 dark:text-gray-100">
                  Rs. {totals.discount.toFixed(2)}
                </span>
              </div>
              <div className="border-t border-slate-200 dark:border-gray-700 pt-4 flex justify-between items-center">
                <span className="text-sm font-bold text-BLUE-dark">
                  Grand Total
                </span>
                <span className="text-lg font-extrabold text-accent-blue">
                  Rs. {totals.grandTotal.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="text-sm text-slate-600 dark:text-gray-400">Amount Paid</span>
                <div className="relative w-40 shrink-0">
                  <button
                    type="button"
                    title="Fill the remaining amount on the last payment"
                    aria-label="Fill the remaining amount on the last payment"
                    disabled={totals.grandTotal <= 0}
                    onClick={fillRemaining}
                    className="absolute left-1 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-accent-blue transition hover:bg-blue-50 dark:hover:bg-blue-950 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-transparent"
                  >
                    <Sparkles size={15} strokeWidth={1.75} />
                  </button>
                  <input
                    ref={amountPaidRef}
                    type="number"
                    min="0"
                    value={amountPaid === 0 || amountPaid === "0" ? "" : amountPaid}
                    onKeyDown={(e) => handleKeyDown(e, remarksRef)}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const typed = raw === "" ? 0 : Number(raw);
                      const nextTotal = Number.isFinite(typed) ? Math.max(0, typed) : 0;
                      setPayments((prev) => {
                        if (!prev.length) return prev;
                        const others = prev
                          .slice(0, -1)
                          .reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
                        const lastAmount = roundMoney(Math.max(0, nextTotal - others));
                        return prev.map((row, index) => (
                          index === prev.length - 1
                            ? { ...row, amount: raw === "" ? "" : String(lastAmount) }
                            : row
                        ));
                      });
                    }}
                    placeholder="0"
                    className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-1.5 pl-8 pr-3 text-sm text-slate-900 dark:text-gray-100 outline-none placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951] text-right"
                  />
                </div>
              </div>
              {selectedCustomer && totals.grandTotal > 0 && invoiceCredit <= 0 && (
                <div className="rounded-md border border-blue-100 dark:border-blue-900 bg-blue-50 dark:bg-blue-950 px-3 py-2">
                  <p className="text-xs text-slate-500 dark:text-gray-400">Expected Received Amount</p>
                  <p className="text-sm font-semibold text-accent-blue">
                    {formatCurrency(expectedReceivedAmount)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">
                    You can receive more than this. Extra cash is saved as customer credit on this invoice.
                  </p>
                </div>
              )}
              {invoiceCredit > 0 && (
                <div className="rounded-md border border-emerald-100 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950 px-3 py-2">
                  <p className="text-xs text-slate-500 dark:text-gray-400">Customer Credit</p>
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                    {formatCurrency(invoiceCredit)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">
                    This extra stays on this invoice. Refund it from Payments, or it applies on the next sale.
                  </p>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-600 dark:text-gray-400">Remaining Amount</span>
                <span className="text-sm font-medium text-orange">
                  Rs. {amountStillDue.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-600 dark:text-gray-400">Payment Status</span>
                <span
                  className={`text-sm font-medium px-3 py-1 rounded-full ${paymentStatus === "Paid"
                    ? "bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300"
                    : paymentStatus === "Refund Due"
                      ? "bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300"
                      : paymentStatus === "Partially Paid"
                        ? "bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300"
                        : "bg-rose-100 dark:bg-rose-900 text-rose-700 dark:text-rose-300"
                    }`}
                >
                  {paymentStatus}
                </span>
              </div>
            </div>
          </div>

          {/* Card 4: Terms & Internal Remarks */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-[16px] font-bold text-BLUE-dark">
                Terms & Internal Remarks
              </h2>
            </div>
            <div className="p-5 space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Internal Remarks
                </label>
                <textarea
                  ref={remarksRef}
                  rows="3"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmit(false);
                    }
                  }}
                  placeholder="Add internal notes for reference..."
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100 resize-none"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="mt-6 flex justify-end gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <button
          onClick={() => navigate("/sales")}
          className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <button
          onClick={() => handleSubmit(true)}
          disabled={createSaleMutation.isPending}
          className="rounded-lg border border-[#1E40AF] bg-white dark:bg-gray-900 px-5 py-2 text-sm font-medium text-accent-blue transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:opacity-50"
        >
          {createSaleMutation.isPending ? "Saving..." : "Save as Draft"}
        </button>
        <button
          onClick={() => handleSubmit(false)}
          disabled={createSaleMutation.isPending}
          className="rounded-lg bg-gradient-bg-blue  px-6 py-2 text-sm font-medium text-white transition hover:bg-[#007545] disabled:opacity-50"
        >
          {createSaleMutation.isPending ? "Creating..." : "Create Invoice"}
        </button>
      </div>
    </main>
  );
}

export default AddSales;
