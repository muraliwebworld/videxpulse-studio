import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getWorkflow } from "@/app/actions/workflows";
import { STARTER_WORKFLOW_GRAPH } from "@/lib/workflow/templates";
import { WorkflowCanvas } from "@/components/studio/workflow-canvas";

export default async function StudioPage({
  params,
}: {
  params: { id: string };
}) {
  if (params.id === "demo") {
    return (
      <WorkflowCanvas
        workflowId="demo"
        initialName="Client Email Digest (Starter)"
        initialGraph={STARTER_WORKFLOW_GRAPH}
        isDemo={true}
      />
    );
  }

  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const workflow = await getWorkflow(params.id);
  if (!workflow) {
    notFound();
  }

  return (
    <WorkflowCanvas
      workflowId={workflow.id}
      initialName={workflow.name}
      initialGraph={workflow.graphJson}
      isDemo={false}
    />
  );
}
