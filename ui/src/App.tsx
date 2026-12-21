import { IconSprites } from './components/Icons';
import { AuthPage } from './pages/AuthPage';
import { NavPage } from './pages/NavPage';
import { AuthProvider, useAuth } from './store/AuthContext';
import { NavProvider } from './store/NavContext';

function Root() {
  const { token, restoring } = useAuth();
  return (
    <>
      <IconSprites />
      {restoring ? (
        <div className="restoring">正在恢复登录状态…</div>
      ) : token ? (
        <NavProvider>
          <NavPage />
        </NavProvider>
      ) : (
        <AuthPage />
      )}
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}
