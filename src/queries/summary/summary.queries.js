import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { getBusinessSummary, getSummaryTransactions } from "../../api/summary.api";

export const useBusinessSummary = (params, options = {}) => {
  return useQuery({
    queryKey: queryKeys.summary.report(params),
    queryFn: () => getBusinessSummary(params),
    enabled: options.enabled ?? true,
    placeholderData: keepPreviousData,
  });
};

export const useSummaryTransactions = (params, options = {}) => {
  return useQuery({
    queryKey: queryKeys.summary.transactions(params),
    queryFn: () => getSummaryTransactions(params),
    enabled: options.enabled ?? true,
    placeholderData: keepPreviousData,
  });
};
