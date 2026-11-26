import type { Menu } from "../types/menu";

export async function getMenu(): Promise<Menu> {
  const response = await fetch("/api/menu");

  if (!response.ok) {
    throw new Error("Failed to fetch menu");
  }

  return response.json() as Promise<Menu>;
}
