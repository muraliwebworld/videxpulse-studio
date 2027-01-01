import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getWorkflow } from "@/app/actions/workflows";
import { STARTER_WORKFLOW_GRAPH } from "@/lib/workflow/templates";
import { WorkflowCanvas } from "@/components/studio/workflow-canvas";

export default async function StudioPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  if (id === "demo") {
    return (
      <WorkflowCanvas
        workflowId="demo"
        initialName="Client Email Digest (Starter)"
        initialDescription="Summarizes unread client emails using your Personal Twin tone, pauses for your approval, and sends the approved reply."
        initialGraph={STARTER_WORKFLOW_GRAPH}
        isDemo={true}
      />
    );
  }

  const session = await getSession();
  if (!session?.user) {
    redirect("/sign-in");
  }

  const workflow = await getWorkflow(id);
  if (!workflow) {
    notFound();
  }

  return (
    <WorkflowCanvas
      workflowId={workflow.id}
      initialName={workflow.name}
      initialDescription={workflow.description}
      initialGraph={workflow.graphJson}
      isDemo={false}
    />
  );
}
