import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { useToast } from "../../utils/GlobalToast";
import { useCreateSupplier } from "../../queries/suppliers/suppliers.queries";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";

const PAYMENT_TERM_OPTIONS = [
  { _id: "15", label: "Net 15 Days" },
  { _id: "30", label: "Net 30 Days" },
  { _id: "45", label: "Net 45 Days" },
  { _id: "60", label: "Net 60 Days" },
  { _id: "COD", label: "Cash On Delivery" },
];

const PK_IBAN_LENGTH = 24;

const formatIban = (value) => {
  const compact = value
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, PK_IBAN_LENGTH);

  return compact.replace(/(.{4})/g, "$1 ").trim();
};

const compactIban = (value) => value.replace(/\s/g, "");

const isValidPkIban = (value) => {
  const compact = compactIban(value);
  if (!compact) return true;
  return /^PK\d{2}[A-Z]{4}\d{16}$/.test(compact);
};

function AddSupplier() {
  const navigate = useNavigate();
  const [isActive, setIsActive] = useState(true);
  const toast = useToast();

  // Refs for required fields
  const supplierNameRef = useRef(null);
  const contactPersonNameRef = useRef(null);
  const phoneNumberRef = useRef(null);
  const emailAddressRef = useRef(null);
  const paymentTermDaysRef = useRef(null);
  const businessAddressRef = useRef(null);

  const [supplierName, setSupplierName] = useState("");
  const [contactPersonName, setContactPersonName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [emailAddress, setEmailAddress] = useState("");
  const [businessAddress, setBusinessAddress] = useState("");
  const [city, setCity] = useState("");
  const [stateProvince, setStateProvince] = useState("");
  const [taxRegistrationNumber, setTaxRegistrationNumber] = useState("");
  const [paymentTermDays, setPaymentTermDays] = useState("30");
  const [creditLimitAmount, setCreditLimitAmount] = useState("");
  const [openingBalanceAmount, setOpeningBalanceAmount] = useState(0);
  const [bankName, setBankName] = useState("");
    const [bankAccountTitle, setBankAccountTitle] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [iban, setIban] = useState("");
  const [ibanError, setIbanError] = useState("");

  // Error states for required fields
  const [supplierNameError, setSupplierNameError] = useState("");
  const [contactPersonNameError, setContactPersonNameError] = useState("");
  const [phoneNumberError, setPhoneNumberError] = useState("");
  const [businessAddressError, setBusinessAddressError] = useState("");
  const [paymentTermDaysError, setPaymentTermDaysError] = useState("");

  const createMutation = useCreateSupplier();

  const handleIbanChange = (value) => {
    const formatted = formatIban(value);
    setIban(formatted);
    if (ibanError && isValidPkIban(formatted)) {
      setIbanError("");
    }
  };

  const validateIban = () => {
    if (!compactIban(iban)) {
      setIbanError("");
      return true;
    }
    if (!isValidPkIban(iban)) {
      setIbanError("Enter a valid Pakistan IBAN, e.g. PK36 HABB 0000 1234 5678 9012");
      return false;
    }
    setIbanError("");
    return true;
  };

  const validateRequiredFields = () => {
    let hasError = false;

    if (supplierName.trim().length < 2) {
      setSupplierNameError("Supplier name must be at least 2 characters");
      supplierNameRef.current?.focus();
      hasError = true;
    } else {
      setSupplierNameError("");
    }

    if (contactPersonName.trim().length < 2) {
      setContactPersonNameError("Contact person must be at least 2 characters");
      if (!hasError) contactPersonNameRef.current?.focus();
      hasError = true;
    } else {
      setContactPersonNameError("");
    }

    if (phoneNumber.trim().length < 7) {
      setPhoneNumberError("Phone number must be at least 7 characters");
      if (!hasError) phoneNumberRef.current?.focus();
      hasError = true;
    } else {
      setPhoneNumberError("");
    }

    if (businessAddress.trim().length < 5) {
      setBusinessAddressError("Business address must be at least 5 characters");
      if (!hasError) businessAddressRef.current?.focus();
      hasError = true;
    } else {
      setBusinessAddressError("");
    }

    return !hasError;
  };

  const handleKeyDown = (e, nextRef) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (nextRef && nextRef.current) {
        nextRef.current.focus();
      }
    }
  };

  const clearError = (setErrorFn) => {
    setErrorFn("");
  };


    const handleSubmit = async (e) => {
      e.preventDefault();

      if (!validateRequiredFields()) {
        return;
      }

      if (!validateIban()) {
        toast.error("Please enter a valid IBAN.");
        return;
      }

      try {
      
         const payload = {
           supplierName,
           contactPersonName,
           phoneNumber,
           emailAddress,
           isActive,
           paymentTermDays:
             paymentTermDays === "COD" ? 0 : parseInt(paymentTermDays, 10),
           creditLimitAmount: Number(creditLimitAmount) || 0,
           openingBalanceAmount: Number(openingBalanceAmount) || 0,
           businessAddress,
           city,
           stateProvince,
           taxRegistrationNumber,
           bankName,
           bankAccountTitle,
           bankAccountNumber,
           iban: compactIban(iban),
         };

        await createMutation.mutateAsync(payload);
        toast.success("supplier created successfully!");
        navigate("/suppliers");
      } catch (error) {
        const firstError = error?.response?.data?.errors?.[0];
        toast.error(
          firstError
            ? `${firstError.path}: ${firstError.message}`
            : error?.response?.data?.message || "Failed to create supplier. Please try again.",
        );
      }
    };

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      {/* Header & Breadcrumbs */}
      <div className="mb-6">
        <p className="text-xs mb-2">
          <span
            onClick={() => navigate("/dashboard")}
            className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
          >
            Dashboard
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span
            onClick={() => navigate("/suppliers")}
            className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
          >
            Suppliers
          </span>{" "}
          <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
          <span className="font-semibold text-slate-600 dark:text-gray-400">
            Add Supplier
          </span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          Add Supplier
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
          Register a new LPG supplier and set up purchase account
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (lg:col-span-2) */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Supplier Information */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Supplier Information
              </h2>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Supplier Code
                </label>
                <input
                  type="text"
                  disabled
                  value="SUP-008"
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50 dark:bg-gray-800 px-3 py-2 text-sm text-slate-500 dark:text-gray-400 outline-none cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Supplier / Company Name{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={supplierNameRef}
                  type="text"
                  placeholder="e.g. Attock Gas Ltd."
                  value={supplierName}
                  onChange={(e) => {
                    setSupplierName(e.target.value);
                    clearError(setSupplierNameError);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, contactPersonNameRef)}
                  className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                    supplierNameError
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                  }`}
                  required
                  autoFocus
                />
                {supplierNameError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                    {supplierNameError}
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Contact Person{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={contactPersonNameRef}
                  type="text"
                  placeholder="Full name of contact representative"
                  value={contactPersonName}
                  onChange={(e) => {
                    setContactPersonName(e.target.value);
                    clearError(setContactPersonNameError);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, phoneNumberRef)}
                  className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                    contactPersonNameError
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                  }`}
                />
                {contactPersonNameError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                    {contactPersonNameError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Phone Number{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <input
                  ref={phoneNumberRef}
                  type="text"
                  placeholder="e.g. +92 300 1234567"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value);
                    clearError(setPhoneNumberError);
                  }}
                  onKeyDown={(e) => handleKeyDown(e, emailAddressRef)}
                  className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:ring-2 ${
                    phoneNumberError
                      ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                      : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                  }`}
                />
                {phoneNumberError && (
                  <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                    {phoneNumberError}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Email Address
                </label>
                <input
                  ref={emailAddressRef}
                  type="email"
                  placeholder="e.g. supplier@domain.com"
                  value={emailAddress}
                  onChange={(e) => setEmailAddress(e.target.value)}
                  onKeyDown={(e) => handleKeyDown(e, businessAddressRef)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-2">
                  Status Toggle
                </label>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsActive(!isActive)}
                    className={`relative inline-flex h-6 w-11 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${isActive ? "bg-[#10b981]" : "bg-slate-200 dark:bg-gray-700"}`}
                    role="switch"
                    aria-checked={isActive}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white dark:bg-gray-900 shadow ring-0 transition duration-200 ease-in-out ${isActive ? "translate-x-5" : "translate-x-0"}`}
                    />
                  </button>
                  <span
                    className={`text-sm font-semibold ${isActive ? "text-[#008951] dark:text-emerald-400" : "text-[error]"}`}
                  >
                    {isActive ? "Active Supplier" : "Inactive Supplier"}
                    {/* Active Supplier */}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column (lg:col-span-1) */}
        <div className="lg:col-span-1">
          {/* Card 2: Payment & Credit Terms */}
          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden h-full">
            <div className="border-b border-slate-200 dark:border-gray-700 p-4">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
                Payment & Credit Terms
              </h2>
            </div>
            <div className="p-5 space-y-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Payment Terms{" "}
                  <span className="text-rose-500 dark:text-rose-400">*</span>
                </label>
                <SearchableCustomerSelect
                  customers={PAYMENT_TERM_OPTIONS}
                  value={paymentTermDays}
                  onChange={(term) => setPaymentTermDays(term?._id || "")}
                  placeholder="Select payment terms"
                  getLabel={(term) => term.label}
                  getSearchText={(term) => term.label.toLowerCase()}
                  emptyText="No payment term found"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Credit Limit 
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1,500,000"
                  value={creditLimitAmount}
                  onChange={(e) => setCreditLimitAmount(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Opening Balance 
                </label>
                <input
                  type="text"
                  value={openingBalanceAmount}
                  onChange={(e) => setOpeningBalanceAmount(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 3: Address & Tax Details */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 dark:border-gray-700 p-4">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
              Address & Tax Details
            </h2>
          </div>
          <div className="p-5 space-y-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                Business Address
              </label>
              <textarea
                ref={businessAddressRef}
                rows="2"
                placeholder="Plot, Street, Area, Sector, Industrial Area..."
                value={businessAddress}
                onChange={(e) => {
                  setBusinessAddress(e.target.value);
                  if (businessAddressError) setBusinessAddressError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100 resize-none"
              />
              {businessAddressError && (
                <p className="mt-1.5 text-xs text-rose-500">{businessAddressError}</p>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  City
                </label>
                <input
                  type="text"
                  placeholder="e.g. Islamabad"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  State/Province
                </label>
                <input
                  type="text"
                  placeholder="e.g. Punjab"
                  value={stateProvince}
                  onChange={(e) => setStateProvince(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                  Tax Registration Number (NTN/STRN)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 1234567-8"
                  value={taxRegistrationNumber}
                  onChange={(e) => setTaxRegistrationNumber(e.target.value)}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Card 4: Bank Details */}
        <div className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 dark:border-gray-700 p-4">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-gray-100">
              Bank Details
            </h2>
          </div>
          <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                Bank Name
              </label>
              <input
                type="text"
                placeholder="e.g. Habib Bank Limited"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                Account Title
              </label>
              <input
                type="text"
                placeholder="e.g. Attock Gas Accounts"
                value={bankAccountTitle}
                onChange={(e) => setBankAccountTitle(e.target.value)}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                Account Number
              </label>
              <input
                type="text"
                placeholder="e.g. 12345678901234"
                value={bankAccountNumber}
                onChange={(e) => setBankAccountNumber(e.target.value)}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-slate-900 dark:text-gray-100 outline-none focus:border-[#008951] focus:ring-2 focus:ring-emerald-100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-gray-300 mb-1.5">
                IBAN
              </label>
              <input
                type="text"
                inputMode="text"
                autoComplete="off"
                spellCheck={false}
                maxLength={29}
                placeholder="e.g. PK36 HABB 0000 1234 5678 9012"
                value={iban}
                onChange={(e) => handleIbanChange(e.target.value)}
                onBlur={validateIban}
                className={`w-full rounded-md border bg-white dark:bg-gray-900 px-3 py-2 text-sm font-mono tracking-wider text-slate-900 dark:text-gray-100 uppercase outline-none focus:ring-2 ${
                  ibanError
                    ? "border-rose-400 focus:border-rose-500 focus:ring-rose-100"
                    : "border-slate-200 dark:border-gray-700 focus:border-[#008951] focus:ring-emerald-100"
                }`}
              />
              {ibanError ? (
                <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400">
                  {ibanError}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-slate-400 dark:text-gray-500">
                  Pakistan IBAN: PK + 22 characters (24 total)
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="mt-6 flex justify-end gap-3 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <button
          onClick={() => navigate("/suppliers")}
          className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-2 text-sm font-medium text-slate-700 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800"
        >
          Cancel
        </button>
        <button
          // onClick={() => {
          //   const payload = {
          //     supplierName,
          //     contactPersonName,
          //     phoneNumber,
          //     emailAddress,
          //     businessAddress,
          //     taxRegistrationNumber,
          //     paymentTermDays: paymentTermDays === 'COD' ? 0 : parseInt(paymentTermDays, 10),
          //     openingBalanceAmount: Number(openingBalanceAmount) || 0,
          //     isActive,
          //   };

          //   createMutation.mutate(payload, {
          //     onSuccess: () => {
          //       toast.success('Supplier created successfully');
          //       navigate('/suppliers');
          //     },
          //     onError: () => {
          //       toast.error('Failed to create supplier. Please try again.');
          //     }
          //   });
          // }}
          onClick={handleSubmit}
          disabled={createMutation.isPending}
          className="rounded-lg bg-[#008951] px-6 py-2 text-sm font-medium text-white transition hover:bg-[#007545] disabled:opacity-60"
        >
          {createMutation.isPending ? "Saving..." : "Save Supplier"}
        </button>
      </div>
    </main>
  );
}

export default AddSupplier;
