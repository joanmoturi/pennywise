import { createContext, useContext } from "react";
import type { State } from "./domain";
import type { Repository } from "./storage";
import type { ReactNode } from "react";

export interface Field {
  key: string;
  label: string;
  type?:
    | "text"
    | "money"
    | "rate"
    | "number"
    | "date"
    | "checkbox"
    | "textarea"
    | "select";
  options?: { value: string; label: string }[];
  /** Typing suggestions for a text field; any other value is still allowed. */
  suggestions?: string[];
  required?: boolean;
  maxLength?: number;
  help?: string;
  advanced?: boolean;
}
export interface DialogSpec {
  title: string;
  description?: string;
  fields: Field[];
  values: Record<string, unknown>;
  submit: (values: Record<string, unknown>) => Promise<void>;
  submitLabel?: string;
  context?: (values: Record<string, unknown>) => string;
  draftPanel?: (
    values: Record<string, unknown>,
    populate: (values: Record<string, unknown>) => void,
  ) => ReactNode;
}
export interface AppContext {
  state: State;
  repo: Repository;
  mutate: (action: string, change: (s: State) => void) => Promise<void>;
  dialog: (spec: DialogSpec) => void;
  confirm: (
    title: string,
    description: string,
    action: () => Promise<void>,
  ) => void;
  notify: (message: string) => void;
  navigate: (section: string) => void;
  canApplySync?: boolean;
  hasOpenSyncForm?: boolean;
}
export const Context = createContext<AppContext | null>(null);
export function useApp(): AppContext {
  const app = useContext(Context);
  if (!app) throw new Error("Application context missing");
  return app;
}
