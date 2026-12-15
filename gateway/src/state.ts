import { RateLimitAlgorithm, VALID_ALGORITHMS } from "./types";

let activeAlgorithm: RateLimitAlgorithm = "TOKEN_BUCKET";

export function getActiveAlgorithm(): RateLimitAlgorithm {
  return activeAlgorithm;
}

export function setActiveAlgorithm(algorithm: RateLimitAlgorithm): void {
  activeAlgorithm = algorithm;
}

export function isValidAlgorithm(value: unknown): value is RateLimitAlgorithm {
  return (
    typeof value === "string" &&
    (VALID_ALGORITHMS as readonly string[]).includes(value)
  );
}

