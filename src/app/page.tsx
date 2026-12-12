import { LoginView } from "./login/login-view";

export default function HomePage({ searchParams }: PageProps<"/">) {
  return <LoginView searchParams={searchParams} />;
}
