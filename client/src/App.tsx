import {
  BrowserRouter,
  Link,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { logout } from './api/auth.api';
import { message } from './api/axios';
import { useSession } from './store/authStore';
import Ledger from './pages/Ledger';
import HomePage from './pages/HomePage';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import NotFound from './pages/NotFound';
import Unauthorized from './pages/Unauthorized';

const client = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15000 } },
});
function Layout() {
  const session = useSession(),
    cache = useQueryClient(),
    navigate = useNavigate();
  const signOut = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      cache.removeQueries({ queryKey: ['properties'] });
      cache.setQueryData(['session'], null);
      navigate('/');
    },
  });
  return (
    <>
      <header>
        <div className="bar">
          <Link className="brand" to="/">
            <Building2 aria-hidden="true" />
            Rentora
          </Link>
          <nav aria-label="Main">
            <Link to="/">Properties</Link>
            <Link to="/ledger">Ledger</Link>
            {session.data ? (
              <button
                className="quiet"
                onClick={() => signOut.mutate()}
                disabled={signOut.isPending}
              >
                Sign out
              </button>
            ) : (
              <Link className="button dark" to="/login">
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </header>
      {signOut.isError && <p role="alert">{message(signOut.error)}</p>}
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/ledger" element={<Ledger />} />
          <Route path="/properties/:propertyId" element={<HomePage />} />
          <Route
            path="/properties/:propertyId/units/:unitId"
            element={<HomePage />}
          />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}
export default function App() {
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Layout />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
