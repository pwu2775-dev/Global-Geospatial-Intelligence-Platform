import { useCallback, useEffect, useRef } from "react";
import { TrailingRequest } from "../utils/trailingRequest";

/** Stable trigger that reruns once with the latest callback after an in-flight request. */
export function useTrailingRequest(task: () => Promise<unknown>): () => Promise<void> {
  const taskRef = useRef(task);
  taskRef.current = task;
  const controllerRef = useRef<TrailingRequest | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new TrailingRequest(() => taskRef.current());
  }

  useEffect(() => () => controllerRef.current?.dispose(), []);
  return useCallback(() => controllerRef.current!.trigger(), []);
}
