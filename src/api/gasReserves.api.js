import api from "./axios";

export const getGasReserves = async (params) => {
  const response = await api.get("/gas-reserves", { params });
  return response.data;
};

export const getGasReserveQuote = async (params) => {
  const response = await api.get("/gas-reserves/form-options", { params });
  return response.data;
};

export const getGasReserveById = async (id) => {
  const response = await api.get(`/gas-reserves/${id}`);
  return response.data;
};

export const createGasReserve = async (data) => {
  const response = await api.post("/gas-reserves", data);
  return response.data;
};

export const updateGasReserve = async (id, data) => {
  const response = await api.patch(`/gas-reserves/${id}`, data);
  return response.data;
};
