// Descartável (NOS-19): prova do envio ao Sentry. Esta branch não vai para a main.
export default async function SentryServerProof({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await searchParams;
  console.error("NOS-19 server log before the throw");
  throw new Error("NOS-19 server proof");
}
