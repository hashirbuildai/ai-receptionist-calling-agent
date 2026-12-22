/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Layout } from './components/Layout';
import { useRouter } from './lib/router';
import { AdminPage } from './pages/AdminPage';
import { ContactPage } from './pages/ContactPage';
import { DemoCallPage } from './pages/DemoCallPage';
import { HomePage } from './pages/HomePage';
import { PaymentPage } from './pages/PaymentPage';
import { ServicesPage } from './pages/ServicesPage';
import { useCrmStore } from './store/crmStore';

export default function App() {
  const { path, payBookingId, navigate } = useRouter();
  const store = useCrmStore();

  // Separate hosted JazzCash checkout page (NO NoorDesk nav)
  if (payBookingId) {
    return (
      <PaymentPage bookingId={payBookingId} store={store} onNavigate={navigate} />
    );
  }

  // Admin CRM uses its own dedicated dashboard chrome (no admin link in public nav)
  if (path === '/admin') {
    return <AdminPage store={store} onNavigate={navigate} />;
  }

  return (
    <Layout currentPath={path} onNavigate={navigate}>
      {path === '/' && <HomePage onNavigate={navigate} />}
      {path === '/demo' && <DemoCallPage store={store} onNavigate={navigate} />}
      {path === '/services' && (
        <ServicesPage services={store.services} onNavigate={navigate} />
      )}
      {path === '/contact' && (
        <ContactPage onSubmitInquiry={store.addInquiry} onNavigate={navigate} />
      )}
    </Layout>
  );
}
