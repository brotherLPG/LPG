import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "../queryKeys";
import { createGasLeak, getGasLeakById, getGasLeakQuote, getGasLeaks, updateGasLeak } from "../../api/gasLeaks.api";

export const useGasLeaks = (params) => {
  return useQuery({
    queryKey: queryKeys.gasLeaks.list(params),
    queryFn: () => getGasLeaks(params),
  });
};

export const useGasLeakQuote = (params) => {
  return useQuery({
    queryKey: [...queryKeys.gasLeaks.all, "quote", params],
    queryFn: () => getGasLeakQuote(params),
    enabled: Boolean(params?.leakedAt),
  });
};

export const useGasLeakById = (id) => {
  return useQuery({
    queryKey: queryKeys.gasLeaks.detail(id),
    queryFn: () => getGasLeakById(id),
    enabled: !!id,
  });
};

export const useCreateGasLeak = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createGasLeak,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.gasLeaks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.storageTanks.all });
      queryClient.invalidateQueries({ queryKey: ["reports", "summary"] });
    },
  });
};

export const useUpdateGasLeak = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }) => updateGasLeak(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.gasLeaks.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.storageTanks.all });
      queryClient.invalidateQueries({ queryKey: ["reports", "summary"] });
    },
  });
};
