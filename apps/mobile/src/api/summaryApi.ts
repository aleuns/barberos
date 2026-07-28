import { mobileApi } from './mobileApi';

export type SummaryData = {
  activity: {
    attendedToday: number;
    pending: number;
    today: number;
  };
  sales: {
    averageTicket: number;
    pendingCollections: number;
    today: number;
  };
  cash: {
    balance: number;
    expenses: number;
    income: number;
  };
  stock: {
    low: number;
    out: number;
  };
};

type DashboardResponse = {
  cajaDelDia: number;
  egresosDia: number;
  ingresosDia: number;
  productosSinStock: number;
  productosStockBajo: unknown[];
  ticketPromedio: number;
  turnosAtendidosHoy: number;
  turnosHoy: number;
  turnosPendientes: number;
  ventasHoy: number;
  ventasPendientesCobro: number;
};

export async function fetchSummary(): Promise<SummaryData> {
  const response = await mobileApi.httpClient.get<DashboardResponse>('/dashboard');

  return {
    activity: {
      attendedToday: response.turnosAtendidosHoy,
      pending: response.turnosPendientes,
      today: response.turnosHoy,
    },
    sales: {
      averageTicket: response.ticketPromedio,
      pendingCollections: response.ventasPendientesCobro,
      today: response.ventasHoy,
    },
    cash: {
      balance: response.cajaDelDia,
      expenses: response.egresosDia,
      income: response.ingresosDia,
    },
    stock: {
      low: response.productosStockBajo.length,
      out: response.productosSinStock,
    },
  };
}