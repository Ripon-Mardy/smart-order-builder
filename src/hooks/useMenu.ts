import { useCallback, useEffect, useState } from "react";
import { getCatalog } from "../service/menu.service";
import type { Menu } from "../types/menu";
import type { Promotions } from "../types/promotions";

type MenuState =
  | { status: "loading"; menu: null; promotions: null; error: null }
  | { status: "success"; menu: Menu; promotions: Promotions; error: null }
  | { status: "error"; menu: null; promotions: null; error: string };

const LOADING: MenuState = { status: "loading", menu: null, promotions: null, error: null };

/** Loads the menu and promotions from GET /api/menu, with a retry. */
export function useMenu() {
  const [state, setState] = useState<MenuState>(LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    getCatalog()
      .then(({ menu, promotions }) => {
        if (!cancelled) setState({ status: "success", menu, promotions, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const error = err instanceof Error ? err.message : "Failed to fetch menu";
        setState({ status: "error", menu: null, promotions: null, error });
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  /** Load again after a failure. */
  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, retry };
}
