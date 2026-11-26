// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { setupServer } from "msw/node";
import Break from "./Break";
import { CartProvider } from "../../features/cart/CartContext";
import { createHandlers } from "../../mocks/handlers";
import { availableOf, makeTestDb } from "../../mocks/testing/testDb";
import { menu } from "../../mocks/data/menu";
import { promotions } from "../../mocks/data/promotions";
import type { CartLine } from "../../types/cart";

// The first reservation fails on purpose; the retry goes through.
let reservationsTried = 0;
const { db } = makeTestDb({ failReservation: () => ++reservationsTried === 1 });
const server = setupServer(
  ...createHandlers(db, { menu, promotions }, { latencyMs: () => 0, shouldFail: () => false }),
);

beforeAll(() => server.listen());
afterAll(() => server.close());

const renderBuilder = () =>
  render(
    <MemoryRouter>
      <CartProvider>
        <Break />
      </CartProvider>
    </MemoryRouter>,
  );

describe("builder → Add to Cart", () => {
  it("TC-14 forced reserve failure → no stock held, config kept, Retry succeeds", async () => {
    const user = userEvent.setup();
    renderBuilder();

    // Toast + Fried ×2 + Tofu
    await user.click(await screen.findByRole("radio", { name: /Toast/ }));
    await user.click(screen.getByRole("button", { name: "Increase Fried" }));
    await user.click(screen.getByRole("button", { name: "Increase Fried" }));
    await user.click(screen.getByRole("button", { name: "Increase Tofu" }));

    const add = await screen.findByRole("button", { name: /Add to cart · 360\.00 BDT/ }, { timeout: 2000 });
    await user.click(add);

    // Failure: message + Retry, nothing reserved, configuration untouched.
    expect(await screen.findByText("Reservation failed. Please retry.")).toBeTruthy();
    expect(availableOf(db, "egg")).toBe(10);
    expect((db.getCart().body.lines as CartLine[]).length).toBe(0);
    const fried = screen.getByRole("group", { name: "Fried" });
    expect(within(fried).getByLabelText("Fried quantity").textContent).toBe("2");

    // Retry with the same configuration succeeds: one line, 2 eggs held.
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("Added to cart");
    expect((db.getCart().body.lines as CartLine[]).length).toBe(1);
    expect(availableOf(db, "egg")).toBe(8);
    expect(within(fried).getByLabelText("Fried quantity").textContent).toBe("2");
  });
});
