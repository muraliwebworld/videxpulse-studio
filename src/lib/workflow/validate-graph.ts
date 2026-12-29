import type { WorkflowGraph, WorkflowNode } from "./schema";

export class CycleDetectedError extends Error {
  constructor() {
    super("Workflow graph contains a cycle and cannot be executed as a DAG.");
    this.name = "CycleDetectedError";
  }
}

export function sanitizeGraph(graph: WorkflowGraph): WorkflowGraph {
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const seenEdges = new Set<string>();

  const validEdges = graph.edges.filter((edge) => {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) return false;
    if (edge.source === edge.target) return false;
    const key = `${edge.source}->${edge.target}:${edge.sourceHandle ?? ""}`;
    if (seenEdges.has(key)) return false;
    seenEdges.add(key);
    return true;
  });

  return { nodes: graph.nodes, edges: validEdges };
}

export function topologicalSort(graph: WorkflowGraph): WorkflowNode[] {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();

  for (const node of graph.nodes) {
    inDegree.set(node.id, 0);
    adjacency.set(node.id, []);
  }

  for (const edge of graph.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    inDegree.set(edge.target, (inDegree.get(edge.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  inDegree.forEach((degree, id) => {
    if (degree === 0) queue.push(id);
  });

  const ordered: WorkflowNode[] = [];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const currentNode = nodeMap.get(currentId);
    if (currentNode) ordered.push(currentNode);

    for (const neighborId of adjacency.get(currentId) ?? []) {
      const nextDegree = (inDegree.get(neighborId) ?? 0) - 1;
      inDegree.set(neighborId, nextDegree);
      if (nextDegree === 0) queue.push(neighborId);
    }
  }

  if (ordered.length !== graph.nodes.length) {
    throw new CycleDetectedError();
  }

  return ordered;
}
