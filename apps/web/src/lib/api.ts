import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
});

export function setApiToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function setApiBarberiaId(barberiaId: string | null) {
  if (barberiaId) {
    api.defaults.headers.common['x-barberia-id'] = barberiaId;
  } else {
    delete api.defaults.headers.common['x-barberia-id'];
  }
}
