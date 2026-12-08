import api from "./axios";

export const getGasLeaks = async (params) => {
  const response = await api.get("/gas-leaks", { params });
  return response.data;
};

export const getGasLeakQuote = async (params) => {
  const response = await api.get("/gas-leaks/form-options", { params });
  return response.data;
};

export const getGasLeakById = async (id) => {
  const response = await api.get(`/gas-leaks/${id}`);
  return response.data;
};

export const createGasLeak = async (data) => {
  const response = await api.post("/gas-leaks", data);
  return response.data;
};

export const updateGasLeak = async (id, data) => {
  const response = await api.patch(`/gas-leaks/${id}`, data);
  return response.data;
};
