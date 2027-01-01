import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CycleDetectedError,
  sanitizeGraph,
  topologicalSort,
} from "../validate-graph";
import { evaluateEdgeCondition } from "../conditions";
import { parseReceiptText } from "../../tools/receipt-parser";
import { formatRecordsCsv } from "../../tools/productivity";
import type { WorkflowGraph } from "../schema";

describe("DAG validation & topologicalSort", () => {
  it("sorts branching fan-out DAGs cleanly", () => {
    const graph: WorkflowGraph = {
      nodes: [
        { id: "t", type: "trigger", position: { x: 0, y: 0 }, data: { label: "Start", config: {}, usePersonalVault: false } },
        { id: "a", type: "ai_agent", position: { x: 1, y: 0 }, data: { label: "Branch A", config: {}, usePersonalVault: true } },
        { id: "b", type: "app_action", position: { x: 1, y: 1 }, data: { label: "Branch B", config: {}, usePersonalVault: false } },
        { id: "c", type: "app_action", position: { x: 2, y: 0 }, data: { label: "Join", config: {}, usePersonalVault: false } },
      ],
      edges: [
        { id: "e1", source: "t", target: "a" },
        { id: "e2", source: "t", target: "b" },
        { id: "e3", source: "a", target: "c" },
        { id: "e4", source: "b", target: "c" },
      ],
    };
    const ordered = topologicalSort(graph).map((n) => n.id);
    assert.equal(ordered[0], "t");
    assert.equal(ordered[ordered.length - 1], "c");
  });

  it("throws CycleDetectedError on cycles", () => {
    const cyclic: WorkflowGraph = {
      nodes: [
        { id: "a", type: "trigger", position: { x: 0, y: 0 }, data: { label: "A", config: {}, usePersonalVault: false } },
        { id: "b", type: "app_action", position: { x: 1, y: 0 }, data: { label: "B", config: {}, usePersonalVault: false } },
      ],
      edges: [
        { id: "e1", source: "a", target: "b" },
        { id: "e2", source: "b", target: "a" },
      ],
    };
    assert.throws(() => topologicalSort(cyclic), CycleDetectedError);
  });

  it("drops self-loops and dangling edges in sanitizeGraph", () => {
    const dirty: WorkflowGraph = {
      nodes: [
        { id: "a", type: "trigger", position: { x: 0, y: 0 }, data: { label: "A", config: {}, usePersonalVault: false } },
      ],
      edges: [
        { id: "e1", source: "a", target: "a" },
        { id: "e2", source: "a", target: "missing" },
      ],
    };
    assert.equal(sanitizeGraph(dirty).edges.length, 0);
  });
});

describe("Conditional edge evaluation", () => {
  it("evaluates gt, lt, equals, contains, is_true, exists", () => {
    const out = { amount: 6000, currency: "INR", isSpam: true, note: "Urgent invoice" };
    assert.equal(evaluateEdgeCondition({ field: "amount", operator: "gt", value: "5000" }, out), true);
    assert.equal(evaluateEdgeCondition({ field: "amount", operator: "lt", value: "5000" }, out), false);
    assert.equal(evaluateEdgeCondition({ field: "currency", operator: "equals", value: "inr" }, out), true);
    assert.equal(evaluateEdgeCondition({ field: "note", operator: "contains", value: "invoice" }, out), true);
    assert.equal(evaluateEdgeCondition({ field: "isSpam", operator: "is_true" }, out), true);
    assert.equal(evaluateEdgeCondition({ field: "missing", operator: "exists" }, out), false);
  });
});

describe("Receipt OCR parser (Android parity)", () => {
  it("strips misread leading 7 for INR symbol and ignores bank/UPI digits", () => {
    const parsed = parseReceiptText(
      "To SARWA 7500 OCT'26 Subscription Pay again Completed State Bank of India 3749 UPI transaction ID 628329642613",
    );
    assert.equal(parsed.merchantName, "SARWA");
    assert.equal(parsed.amount, 500);
    assert.equal(parsed.currency, "INR");
  });

  it("parses English word amounts like 'Six thousand only'", () => {
    const parsed = parseReceiptText("Received the sum of Rupees Six thousand only towards subscription");
    assert.equal(parsed.amount, 6000);
  });
});

describe("CSV formatter", () => {
  it("quotes commas and escapes double quotes safely", () => {
    const csv = formatRecordsCsv([
      {
        receiptDate: "2026-12-31",
        merchantName: 'ACME, "Inc"',
        amount: "500.00",
        currency: "INR",
        category: "Business",
        billingCycle: "Monthly",
        isRecurring: true,
        nextRenewalDate: "2027-01-31",
        confidence: "0.90",
        sourceType: "ocr_text",
      },
    ]);
    assert.match(csv, /"ACME, ""Inc"""/);
  });
});
