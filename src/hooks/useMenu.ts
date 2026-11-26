import { useCallback, useEffect, useState } from "react";
import { getMenu } from "../service/menu.service";
import type { Menu } from "../types/menu";

type MenuState =
  | { status: "loading"; menu: null; error: null }
  | { status: "success"; menu: Menu; error: null }
  | { status: "error"; menu: null; error: string };

/** Loads the menu from `/api/menu` via the menu service. */
export function useMenu() {
  const [state, setState] = useState<MenuState>({
    status: "loading",
    menu: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    getMenu()
      .then((menu) => {
        if (!cancelled) setState({ status: "success", menu, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            menu: null,
            error: err instanceof Error ? err.message : "Failed to fetch menu",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: "loading", menu: null, error: null });
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
