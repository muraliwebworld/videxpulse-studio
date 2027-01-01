import type { EdgeCondition } from "./schema";

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".").filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[part];
    } else {
      return undefined;
    }
  }
  return cur;
}

/**
 * Pure, safe condition evaluator for conditional workflow edges (never uses eval).
 */
export function evaluateEdgeCondition(
  condition: EdgeCondition | undefined,
  sourceOutput: Record<string, unknown> | undefined,
): boolean {
  if (!condition) return true;
  if (!sourceOutput) return false;

  const actual = getNestedValue(sourceOutput, condition.field);
  const expected = condition.value ?? "";

  switch (condition.operator) {
    case "exists":
      return actual !== undefined && actual !== null && actual !== "";
    case "is_true":
      return actual === true || String(actual).toLowerCase() === "true";
    case "is_false":
      return actual === false || String(actual).toLowerCase() === "false";
    case "equals":
      return String(actual ?? "").toLowerCase() === expected.toLowerCase();
    case "not_equals":
      return String(actual ?? "").toLowerCase() !== expected.toLowerCase();
    case "contains":
      return String(actual ?? "").toLowerCase().includes(expected.toLowerCase());
    case "gt": {
      const a = Number(actual);
      const b = Number(expected);
      return Number.isFinite(a) && Number.isFinite(b) && a > b;
    }
    case "lt": {
      const a = Number(actual);
      const b = Number(expected);
      return Number.isFinite(a) && Number.isFinite(b) && a < b;
    }
    default:
      return false;
  }
}
