import { LoginView } from "./login-view";

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return <LoginView searchParams={searchParams} isLogin />;
}
