/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Layout } from './components/Layout';
import { useRouter } from './lib/router';
import { AdminPage } from './pages/AdminPage';
import { CheckBookingPage } from './pages/CheckBookingPage';
import { ContactPage } from './pages/ContactPage';
import { DemoChatPage } from './pages/DemoChatPage';
import { HomePage } from './pages/HomePage';
import { PaymentPage } from './pages/PaymentPage';
import { ServiceDetailPage } from './pages/ServiceDetailPage';
import { ServicesPage } from './pages/ServicesPage';
import { useCrmStore } from './store/crmStore';

export default function App() {
  const { path, payBookingId, serviceSlug, preselectedServiceSlug, navigate } = useRouter();
  const store = useCrmStore();

  // Separate hosted JazzCash checkout page (NO Noor Salon nav)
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
      {path === '/' && <HomePage services={store.services} onNavigate={navigate} />}
      {path === '/demo' && (
        <DemoChatPage
          store={store}
          preselectedServiceSlug={preselectedServiceSlug}
          onNavigate={navigate}
        />
      )}
      {path === '/services' && (
        <ServicesPage services={store.services} onNavigate={navigate} />
      )}
      {serviceSlug && (
        <ServiceDetailPage
          slug={serviceSlug}
          services={store.services}
          onNavigate={navigate}
        />
      )}
      {path === '/check-booking' && (
        <CheckBookingPage store={store} onNavigate={navigate} />
      )}
      {path === '/contact' && (
        <ContactPage onSubmitInquiry={store.addInquiry} onNavigate={navigate} />
      )}
    </Layout>
  );
}
