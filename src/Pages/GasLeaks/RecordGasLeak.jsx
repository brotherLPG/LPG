import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useToast } from "../../utils/GlobalToast";
import { useCreateGasLeak, useGasLeakById, useGasLeakQuote, useUpdateGasLeak } from "../../queries/gasLeaks/gasLeaks.queries";
import { useStorageTankDashboard } from "../../queries/storageTanks/storageTanks.queries";

const todayInput = () => new Date().toISOString().slice(0, 10);

const formatRs = (value) => Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const toDateInput = (value) => {
  if (!value) return todayInput();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return todayInput();
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

function RecordGasLeak({ mode = "create" }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const isUpdate = mode === "update";
  const { data: tankData } = useStorageTankDashboard();
  const { data: existing, isLoading } = useGasLeakById(isUpdate ? id : null);
  const createMutation = useCreateGasLeak();
  const updateMutation = useUpdateGasLeak();

  const [leakDate, setLeakDate] = useState(todayInput());
  const [quantity, setQuantity] = useState("");
  const [remarks, setRemarks] = useState("");
  const [quantityError, setQuantityError] = useState("");
  const [dateError, setDateError] = useState("");

  useEffect(() => {
    if (!existing?.data) return;
    setLeakDate(toDateInput(existing.data.leakedAt));
    setQuantity(existing.data.leakQuantityKg != null ? String(existing.data.leakQuantityKg) : "");
    setRemarks(existing.data.remarks || "");
  }, [existing]);

  const tankKg = Number(tankData?.data?.currentQuantityKg) || 0;
  const previousKg = isUpdate ? Number(existing?.data?.leakQuantityKg) || 0 : 0;
  const availableKg = tankKg + previousKg;
  const leakKg = Number(quantity) || 0;
  const quoteParams = {
    leakedAt: leakDate ? new Date(`${leakDate}T12:00:00`).toISOString() : "",
    leakQuantityKg: leakKg,
    ignoreId: isUpdate ? id : undefined,
  };
  const { data: quoteData } = useGasLeakQuote(quoteParams);
  const quotedRate = Number(quoteData?.data?.costPerKg);
  const costPerKg = Number.isFinite(quotedRate) && quoteData?.data
    ? quotedRate
    : (Number(tankData?.data?.averageCostPerKg) || 0);
  const lossAmount = Math.round((leakKg * costPerKg + Number.EPSILON) * 100) / 100;

  const handleSave = async (event) => {
    event.preventDefault();
    let hasError = false;
    if (!leakDate || leakDate > todayInput()) {
      setDateError("Use the day the gas leaked. A future date is not allowed.");
      hasError = true;
    } else {
      setDateError("");
    }
    if (!(leakKg > 0)) {
      setQuantityError("Leak quantity must be greater than 0");
      hasError = true;
    } else if (leakKg > availableKg + 0.001) {
      setQuantityError("Leak quantity is greater than the gas still in the tank");
      hasError = true;
    } else {
      setQuantityError("");
    }
    if (hasError) return;

    const payload = {
      leakQuantityKg: leakKg,
      leakedAt: new Date(`${leakDate}T12:00:00`).toISOString(),
      remarks: remarks.trim(),
    };

    try {
      if (isUpdate) {
        await updateMutation.mutateAsync({ id, data: payload });
        toast.success("Gas leak updated. The tank now uses this quantity.");
      } else {
        await createMutation.mutateAsync(payload);
        toast.success("Gas leak recorded. The tank has been reduced.");
      }
      navigate("/gas-leaks");
    } catch (err) {
      const message = err?.response?.data?.message || "Failed to save the gas leak.";
      toast.error(message);
    }
  };

  if (isUpdate && isLoading) {
    return <main className="min-h-full bg-slate-50 p-8 text-sm text-slate-500 dark:bg-gray-950 dark:text-gray-400">Loading gas leak...</main>;
  }

  return (
    <main className="min-h-full bg-[#F8FAFC] p-4 dark:bg-gray-950 sm:p-6 lg:p-8">
      <div className="mb-6">
        <p className="mb-2 text-xs">
          <button type="button" onClick={() => navigate("/dashboard")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Dashboard</button>
          <span className="px-1 text-slate-400">/</span>
          <button type="button" onClick={() => navigate("/gas-leaks")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Gas Leaks</button>
          <span className="px-1 text-slate-400">/</span>
          <span className="font-semibold text-slate-600 dark:text-gray-400">{isUpdate ? "Edit leak" : "Record leak"}</span>
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">
          {isUpdate ? "Edit gas leak" : "Record gas leak"}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
          Use this when you are told the tank leaked, even two or three days later. The date is the day the gas leaked. The supplier bill does not change.
        </p>
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900 lg:col-span-2">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">
                Leak date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                max={todayInput()}
                value={leakDate}
                onChange={(event) => {
                  setLeakDate(event.target.value);
                  setDateError("");
                }}
                className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 dark:bg-gray-900 dark:text-gray-100 ${
                  dateError ? "border-rose-400 focus:border-rose-500" : "border-slate-200 focus:border-[#008951] dark:border-gray-700"
                }`}
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-gray-400">You can pick a day that has already passed.</p>
              {dateError ? <p className="mt-1.5 text-xs text-rose-500">{dateError}</p> : null}
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">
                Leaked gas (KG) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={quantity}
                onChange={(event) => {
                  setQuantity(event.target.value);
                  setQuantityError("");
                }}
                placeholder="Kilograms lost from the tank"
                className={`w-full rounded-md border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 dark:bg-gray-900 dark:text-gray-100 ${
                  quantityError ? "border-rose-400 focus:border-rose-500" : "border-slate-200 focus:border-[#008951] dark:border-gray-700"
                }`}
              />
              {quantityError ? <p className="mt-1.5 text-xs text-rose-500">{quantityError}</p> : null}
            </div>
            <div className="md:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-gray-300">Note</label>
              <textarea
                rows="3"
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
                placeholder="Who informed you, and where the tank leaked"
                className="w-full resize-none rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#008951] focus:ring-2 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-2xl border-2 border-rose-200 bg-white p-5 shadow-sm dark:border-rose-900 dark:bg-gray-900">
            <h2 className="mb-4 text-base font-bold text-rose-700 dark:text-rose-300">Tank after this leak</h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Gas in tank now</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{tankKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">This leak</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">{leakKg.toLocaleString()} KG</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Price per kg</span>
                <span className="font-bold text-slate-900 dark:text-gray-100">Rs {formatRs(costPerKg)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-gray-400">Loss</span>
                <span className="font-bold text-rose-700 dark:text-rose-300">Rs {formatRs(lossAmount)}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-gray-400">
                Same purchase price used for profit. Saving this leak reduces profit by the loss.
              </p>
              <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-gray-700">
                <span className="font-semibold text-slate-700 dark:text-gray-300">Tank after save</span>
                <span className="text-xl font-extrabold text-rose-700 dark:text-rose-300">
                  {Math.max(0, availableKg - leakKg).toLocaleString()} KG
                </span>
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending || updateMutation.isPending}
            className="w-full rounded-xl bg-rose-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-rose-700 disabled:opacity-60"
          >
            {createMutation.isPending || updateMutation.isPending ? "Saving..." : isUpdate ? "Update gas leak" : "Save gas leak"}
          </button>
          <button type="button" onClick={() => navigate("/gas-leaks")} className="w-full text-sm font-medium text-slate-500 hover:text-slate-700 dark:text-gray-400">
            Cancel
          </button>
        </div>
      </form>
    </main>
  );
}

export default RecordGasLeak;
