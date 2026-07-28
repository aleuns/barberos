import type { NavigatorScreenParams } from '@react-navigation/native';

export type AgendaStackParamList = {
  Agenda: undefined;
  AppointmentDetail: { appointmentId: string };
  AppointmentFlow: {
    mode: 'create' | 'reschedule';
    appointmentId?: string;
  };
};

export type MainTabParamList = {
  HomeToday: undefined;
  AgendaFlow: NavigatorScreenParams<AgendaStackParamList> | undefined;
  ClientsFlow: NavigatorScreenParams<ClientsStackParamList> | undefined;
  Summary: undefined;
};

export type ClientsStackParamList = {
  Clients: undefined;
  CustomerDetail: { customerId: string };
};

export type RootStackParamList = {
  Login: undefined;
  Register: undefined;
  IncompleteSetup: undefined;
  AccessBlocked: undefined;
  SuggestedServices: undefined;
  MainTabs: undefined;
  AppointmentCharge: { appointmentId: string };
  QuickSale: undefined;
};
