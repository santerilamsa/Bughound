import type { Metadata } from "next";
import Link from "next/link";
import { OrderSummary } from "@/components/OrderSummary.tsx";
import { orderStore } from "@/lib/order-store.ts";

type Props = { searchParams: Promise<{ tilaus?: string | string[] }> };

async function findOrder({ searchParams }: Props) {
  const { tilaus } = await searchParams;
  const id = Array.isArray(tilaus) ? tilaus[0] : tilaus;
  return id ? orderStore.get(id) : undefined;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await findOrder(props)) ? "Tilaus vastaanotettu" : "Tilausta ei löytynyt" };
}

export default async function OrderDonePage(props: Props) {
  const order = await findOrder(props);

  if (!order) {
    return (
      <>
        <h1>Tilausta ei löytynyt</h1>
        <p>
          Tarkista tilausnumero. <Link href="/">Etusivulle</Link>
        </p>
      </>
    );
  }

  const c = order.customer;
  return (
    <>
      <h1>Kiitos tilauksestasi!</h1>
      <p>
        Tilausnumero: <strong>{order.id}</strong>
      </p>
      <p>Lähetämme tilausvahvistuksen osoitteeseen {c.email}.</p>
      <div className="checkout">
        <section aria-labelledby="toimitusosoite">
          <h2 id="toimitusosoite">Toimitusosoite</h2>
          {/* One element per line: <br> would run the lines together for screen readers and agents. */}
          <address>
            <div>{c.name}</div>
            <div>{c.address}</div>
            <div>
              {c.postalCode} {c.city}
            </div>
            {c.phone && <div>{c.phone}</div>}
          </address>
        </section>
        <section className="summary" aria-labelledby="tilattu">
          <h2 id="tilattu">Tilatut tuotteet</h2>
          <OrderSummary totals={order.totals} discountCode={order.discountCode} />
        </section>
      </div>
      <p>
        <Link href="/tuotteet">Jatka ostoksia</Link>
      </p>
    </>
  );
}
