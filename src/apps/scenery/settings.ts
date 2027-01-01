import { Store } from "@/core/store";

export const scenerySettings = new Store<{ kind: string; row: boolean; turn: number }>({
  kind: "tree",
  row: false,
  turn: 0,
});
