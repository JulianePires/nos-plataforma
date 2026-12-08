"use client";

// Descartável (NOS-19): prova do envio ao Sentry (envs rotacionadas). Esta branch não vai para a main.
export default function SentryProof() {
  return (
    <main>
      <h1>Sentry proof</h1>
      <button
        type="button"
        onClick={() => {
          throw new Error("NOS-19 client proof");
        }}
      >
        Throw client error
      </button>
    </main>
  );
}
