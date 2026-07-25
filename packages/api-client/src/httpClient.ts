import axios, { AxiosInstance, type AxiosRequestConfig } from 'axios';

export type BarberosHttpClient = {
  axios: AxiosInstance;
  get: <T>(url: string, config?: AxiosRequestConfig) => Promise<T>;
  post: <T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) => Promise<T>;
  put: <T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) => Promise<T>;
  patch: <T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) => Promise<T>;
  setAuthToken: (token: string | null) => void;
};

export function createHttpClient(input: { baseURL: string }) : BarberosHttpClient {
  const axiosInstance = axios.create({
    baseURL: input.baseURL,
    timeout: 15000,
  });

  return {
    axios: axiosInstance,
    async get<T>(url: string, config?: AxiosRequestConfig) {
      const response = await axiosInstance.get<T>(url, config);
      return response.data;
    },
    async post<T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) {
      const response = await axiosInstance.post<T>(url, body, config);
      return response.data;
    },
    async put<T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) {
      const response = await axiosInstance.put<T>(url, body, config);
      return response.data;
    },
    async patch<T, TBody = unknown>(url: string, body?: TBody, config?: AxiosRequestConfig<TBody>) {
      const response = await axiosInstance.patch<T>(url, body, config);
      return response.data;
    },
    setAuthToken(token: string | null) {
      if (token) {
        axiosInstance.defaults.headers.common.Authorization = `Bearer ${token}`;
        return;
      }

      delete axiosInstance.defaults.headers.common.Authorization;
    },
  };
}
