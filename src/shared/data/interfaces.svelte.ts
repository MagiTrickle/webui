import { type Interfaces } from "../types";
import { fetcher } from "../utils/fetcher";

export type InterfaceOption = Interfaces["interfaces"][number];

export const interfaces = $state({
  list: [] as InterfaceOption[],
});

let pending: Promise<void> | null = null;
let fetchId = 0;

export function fetchInterfaces() {
  const id = ++fetchId;
  const request = (async () => {
    try {
      const data = await fetcher.get<Interfaces>("/system/interfaces");
      if (id === fetchId) interfaces.list = data.interfaces;
    } catch (error) {
      console.error("Failed to fetch interfaces:", error);
      if (id === fetchId) interfaces.list = [];
    } finally {
      if (id === fetchId) pending = null;
    }
  })();
  pending = request;
  return request;
}

export async function waitForInterfaces() {
  if (pending) await pending;
}
