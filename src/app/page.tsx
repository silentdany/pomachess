// Page provisoire : la connexion Lichess arrive à l'étape 2.
export default function Home() {
  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        textAlign: "center",
      }}
    >
      <div>
        <h1 style={{ color: "var(--green)", fontSize: 32 }}>Échecs en classe</h1>
        <p style={{ color: "var(--text-2)", marginTop: 8 }}>Bientôt prêt.</p>
      </div>
    </main>
  );
}
