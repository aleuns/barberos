import { canAccessPermission, userRoleSchema } from '@barberos/shared';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { AgendaScreen } from '../screens/AgendaScreen';
import { AppointmentChargeScreen } from '../screens/AppointmentChargeScreen';
import { AppointmentDetailScreen } from '../screens/AppointmentDetailScreen';
import { AppointmentFlowScreen } from '../screens/AppointmentFlowScreen';
import { BootScreen } from '../screens/BootScreen';
import { ClientsScreen } from '../screens/ClientsScreen';
import { CustomerDetailScreen } from '../screens/CustomerDetailScreen';
import { HomeTodayScreen } from '../screens/HomeTodayScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { RegisterScreen } from '../screens/RegisterScreen';
import { IncompleteSetupScreen } from '../screens/IncompleteSetupScreen';
import { AccessBlockedScreen } from '../screens/AccessBlockedScreen';
import { SuggestedServicesScreen } from '../screens/SuggestedServicesScreen';
import { QuickSaleScreen } from '../screens/QuickSaleScreen';
import { SummaryScreen } from '../screens/SummaryScreen';
import { getMobileTerminology } from '../lib/mobileTerminology';
import { useBFTheme } from '../theme/BFThemeProvider';
import { BFIcon } from '../ui/BFIcon';
import type { AgendaStackParamList, ClientsStackParamList, MainTabParamList, RootStackParamList } from './types';
import { resolveSessionGate } from '../auth/sessionGate';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const AgendaStack = createNativeStackNavigator<AgendaStackParamList>();
const ClientsStack = createNativeStackNavigator<ClientsStackParamList>();
const Tabs = createBottomTabNavigator<MainTabParamList>();

function AgendaNavigator() {
  const { theme } = useBFTheme();

  return (
    <AgendaStack.Navigator
      screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerShown: false,
      }}
    >
      <AgendaStack.Screen component={AgendaScreen} name="Agenda" />
      <AgendaStack.Screen component={AppointmentDetailScreen} name="AppointmentDetail" />
      <AgendaStack.Screen component={AppointmentFlowScreen} name="AppointmentFlow" />
    </AgendaStack.Navigator>
  );
}

function ClientsNavigator() {
  const { theme } = useBFTheme();

  return (
    <ClientsStack.Navigator
      screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerShown: false,
      }}
    >
      <ClientsStack.Screen component={ClientsScreen} name="Clients" />
      <ClientsStack.Screen component={CustomerDetailScreen} name="CustomerDetail" />
    </ClientsStack.Navigator>
  );
}

function MainTabs() {
  const { session } = useAuth();
  const { theme } = useBFTheme();
  const insets = useSafeAreaInsets();
  const activeMembership = session?.barberias.find((item) => item.id === session.activeBarberiaId);
  const parsedRole = userRoleSchema.safeParse(activeMembership?.rol);
  const canOpenAgenda = canAccessPermission(parsedRole.success ? parsedRole.data : null, 'appointments');
  const canOpenCustomers = canAccessPermission(parsedRole.success ? parsedRole.data : null, 'customers');
  const canOpenSummary = canAccessPermission(parsedRole.success ? parsedRole.data : null, 'dashboard');
  const terminology = getMobileTerminology(session?.account?.productProfile);

  return (
    <Tabs.Navigator
      initialRouteName="HomeToday"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '700',
          paddingBottom: 3,
        },
        tabBarStyle: {
          backgroundColor: theme.colors.surfaceStrong,
          borderTopColor: theme.colors.border,
          height: 68 + insets.bottom,
          paddingBottom: insets.bottom,
          paddingTop: 7,
        },
      }}
    >
      <Tabs.Screen
        component={HomeTodayScreen}
        name="HomeToday"
        options={{
          tabBarLabel: 'Inicio',
          tabBarIcon: ({ color, size }) => <BFIcon color={color} name="home" size={size} />,
        }}
      />
      {canOpenAgenda ? (
        <Tabs.Screen
          component={AgendaNavigator}
          name="AgendaFlow"
          options={{
            tabBarLabel: terminology.agendaLabel,
            tabBarIcon: ({ color, size }) => <BFIcon color={color} name="calendar" size={size} />,
          }}
        />
      ) : null}
      {canOpenCustomers ? (
        <Tabs.Screen
          component={ClientsNavigator}
          name="ClientsFlow"
          options={{
            tabBarLabel: terminology.customerPlural,
            tabBarIcon: ({ color, size }) => <BFIcon color={color} name="user" size={size} />,
          }}
        />
      ) : null}
      {canOpenSummary ? (
        <Tabs.Screen
          component={SummaryScreen}
          name="Summary"
          options={{
            tabBarLabel: 'Resumen',
            tabBarIcon: ({ color, size }) => <BFIcon color={color} name="chart" size={size} />,
          }}
        />
      ) : null}
    </Tabs.Navigator>
  );
}

export function RootNavigator() {
  const { initialSetupInProgress, session, status, suggestedServicesPreset } = useAuth();
  const { theme } = useBFTheme();
  const navigationTheme = useMemo(() => ({
    ...DefaultTheme,
    dark: false,
    colors: {
      ...DefaultTheme.colors,
      background: theme.colors.background,
      card: theme.colors.surfaceStrong,
      text: theme.colors.text,
      border: theme.colors.border,
      primary: theme.colors.primary,
      notification: theme.colors.danger,
    },
  }), [theme]);

  if (status === 'booting') {
    return <BootScreen />;
  }

  if (initialSetupInProgress) {
    return <BootScreen />;
  }

  const sessionGate = session ? resolveSessionGate(session) : null;

  return (
    <NavigationContainer theme={navigationTheme}>
      <RootStack.Navigator
        screenOptions={{
          contentStyle: { backgroundColor: theme.colors.background },
          headerShown: false,
        }}
      >
        {!session ? (
          <>
            <RootStack.Screen component={LoginScreen} name="Login" />
            <RootStack.Screen component={RegisterScreen} name="Register" />
          </>
        ) : sessionGate === 'access-blocked' ? (
          <RootStack.Screen component={AccessBlockedScreen} name="AccessBlocked" />
        ) : sessionGate === 'incomplete-setup' ? (
          <RootStack.Screen component={IncompleteSetupScreen} name="IncompleteSetup" />
        ) : suggestedServicesPreset ? (
          <RootStack.Screen component={SuggestedServicesScreen} name="SuggestedServices" />
        ) : (
          <>
            <RootStack.Screen component={MainTabs} name="MainTabs" />
            <RootStack.Screen component={AppointmentChargeScreen} name="AppointmentCharge" />
            <RootStack.Screen component={QuickSaleScreen} name="QuickSale" />
          </>
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}
