import { DarkTheme, DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { BootScreen } from '../screens/BootScreen';
import { ContextSelectionScreen } from '../screens/ContextSelectionScreen';
import { AgendaScreen } from '../screens/AgendaScreen';
import { AppointmentChargeScreen } from '../screens/AppointmentChargeScreen';
import { AppointmentDetailScreen } from '../screens/AppointmentDetailScreen';
import { HomeTodayScreen } from '../screens/HomeTodayScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { QuickSaleScreen } from '../screens/QuickSaleScreen';
import { useAuth } from '../auth/AuthProvider';
import { colors } from '../theme/tokens';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

const navigationTheme = {
  ...DefaultTheme,
  dark: false,
  colors: {
    ...DarkTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.ink,
    border: colors.border,
    primary: colors.accent,
    notification: colors.accent,
  },
};

export function RootNavigator() {
  const { contextSelectionRequired, session, status } = useAuth();

  if (status === 'booting') {
    return <BootScreen />;
  }

  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        {!session ? (
          <Stack.Screen component={LoginScreen} name="Login" />
        ) : contextSelectionRequired ? (
          <Stack.Screen component={ContextSelectionScreen} name="ContextSelection" />
        ) : (
          <>
            <Stack.Screen component={HomeTodayScreen} name="HomeToday" />
            <Stack.Screen component={AgendaScreen} name="Agenda" />
            <Stack.Screen component={AppointmentDetailScreen} name="AppointmentDetail" />
            <Stack.Screen component={AppointmentChargeScreen} name="AppointmentCharge" />
            <Stack.Screen component={QuickSaleScreen} name="QuickSale" />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}