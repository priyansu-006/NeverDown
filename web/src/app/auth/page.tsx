import AuthEntryClient from "./AuthEntryClient";

export default async function AuthPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return <AuthEntryClient next={next} />;
}
