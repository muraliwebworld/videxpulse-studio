export type VidexPulseEvents = {
  "workflow/run.requested": {
    data: {
      runId: string;
      workflowId: string;
      userId: string;
      triggerPayload: Record<string, unknown>;
    };
  };
  "workflow/approval.submitted": {
    data: {
      runId: string;
      nodeId: string;
      userId: string;
      decision: "approved" | "rejected";
      beforeText: string;
      afterText: string;
    };
  };
};
