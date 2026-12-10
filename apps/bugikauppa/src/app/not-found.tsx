import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1>Sivua ei löytynyt</h1>
      <p>
        <Link href="/">Etusivulle</Link>
      </p>
    </>
  );
}
