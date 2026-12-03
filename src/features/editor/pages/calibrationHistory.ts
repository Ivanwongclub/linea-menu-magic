export interface EditingHistory<T> {
  past: T[];
  current: T;
  future: T[];
  transaction?: symbol;
}

export type HistoryAction<T> =
  | { type: "edit"; update: (value: T) => T; transaction?: symbol }
  | { type: "undo" | "redo" };

const HISTORY_LIMIT = 100;

export function editingHistory<T>(current: T): EditingHistory<T> {
  return { past: [], current, future: [] };
}

export function reduceHistory<T>(history: EditingHistory<T>, action: HistoryAction<T>): EditingHistory<T> {
  if (action.type === "edit") {
    const current = action.update(history.current);
    if (current === history.current) return history;
    const merge = action.transaction !== undefined && history.transaction === action.transaction;
    return {
      current,
      past: merge ? history.past : [...history.past, history.current].slice(-HISTORY_LIMIT),
      future: [],
      transaction: action.transaction,
    };
  }
  if (action.type === "undo") {
    if (!history.past.length) return history;
    return {
      current: history.past[history.past.length - 1],
      past: history.past.slice(0, -1),
      future: [history.current, ...history.future],
    };
  }
  if (!history.future.length) return history;
  return {
    current: history.future[0],
    past: [...history.past, history.current].slice(-HISTORY_LIMIT),
    future: history.future.slice(1),
  };
}
