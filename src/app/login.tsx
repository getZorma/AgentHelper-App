/** Anmelden (abgemeldet bzw. nach abgelaufener Sitzung). Formular und Logik: src/features/account/LoginForm. */
import { LoginForm } from '@/features/account/LoginForm';

export default function LoginScreen() {
  return <LoginForm mode="signIn" />;
}
