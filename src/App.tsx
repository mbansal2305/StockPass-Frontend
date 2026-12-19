import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { LoginScreen } from './components/auth/LoginScreen';
import { DashboardScreen } from './components/dashboard/DashboardScreen';
import { OrderListScreen } from './components/orders/OrderListScreen';
import { OrderDetailScreen } from './components/orders/OrderDetailScreen';
import { OrderFormScreen } from './components/orders/OrderFormScreen';
import { TransportListScreen } from './components/transport/TransportListScreen';
import { TransportPaymentsScreen } from './components/transport/TransportPaymentsScreen';
import { TransportDetailScreen } from './components/transport/TransportDetailScreen';
import { TransportFormScreen } from './components/transport/TransportFormScreen';
import { BulkTransportScreen } from './components/transport/BulkTransportScreen';
import { BulkTransportListScreen } from './components/transport/BulkTransportListScreen';
import { BulkTransportDetailScreen } from './components/transport/BulkTransportDetailScreen';
import { WagonAssignmentScreen } from './components/transport/WagonAssignmentScreen';
import { MasterDataScreen } from './components/master/MasterDataScreen';
import { PersonalMasterScreen } from './components/personal/PersonalMasterScreen';
import { PersonalRentScreen } from './components/personal/PersonalRentScreen';
import { PersonalElectricityScreen } from './components/personal/PersonalElectricityScreen';
import { EmployeeScreen } from './components/employees/EmployeeScreen';
import { ExpenseBillScreen } from './components/expenses/ExpenseBillScreen';
import { BillHisaabScreen } from './components/bill-hisaab/BillHisaabScreen';

const MainRouter: React.FC = () => {
  const { currentUser, currentPage } = useApp();

  if (!currentUser) {
    return <LoginScreen />;
  }

  return (
    <AppShell>
      {currentPage === 'dashboard' && <DashboardScreen />}
      {currentPage === 'orders' && <OrderListScreen />}
      {currentPage === 'order-detail' && <OrderDetailScreen />}
      {currentPage === 'order-form' && <OrderFormScreen />}
      {currentPage === 'transport' && <TransportListScreen />}
      {currentPage === 'transport-payments' && <TransportPaymentsScreen />}
      {currentPage === 'transport-detail' && <TransportDetailScreen />}
      {currentPage === 'transport-form' && <TransportFormScreen />}
      {currentPage === 'bulk-transport-list' && <BulkTransportListScreen />}
      {currentPage === 'bulk-transport' && <BulkTransportScreen />}
      {currentPage === 'bulk-transport-detail' && <BulkTransportDetailScreen />}
      {currentPage === 'wagon-assignment' && <WagonAssignmentScreen />}
      {currentPage === 'master-data' && <MasterDataScreen />}
      {currentPage === 'personal' && <PersonalMasterScreen />}
      {currentPage === 'personal-rent' && <PersonalRentScreen />}
      {currentPage === 'personal-electricity' && <PersonalElectricityScreen />}
      {currentPage === 'expenses' && <ExpenseBillScreen />}
      {currentPage === 'bill-hisaab' && <BillHisaabScreen />}
      {currentPage === 'employees' && <EmployeeScreen />}
    </AppShell>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainRouter />
    </AppProvider>
  );
}
