import Link from "next/link";

export default function ProductNotFound() {
  return (
    <>
      <h1>Tuotetta ei löytynyt</h1>
      <p>
        <Link href="/tuotteet">Selaa tuotteita</Link>
      </p>
    </>
  );
}
